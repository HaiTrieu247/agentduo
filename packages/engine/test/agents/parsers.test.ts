import { mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ClaudeParser } from "../../src/agents/claude.js";
import { CodexParser, unwrapShell } from "../../src/agents/codex.js";
import { SessionTotals } from "../../src/agents/session-totals.js";
import { extractJson, MAX_COMMAND_CHARS, type ParsedEvent, type StreamParser } from "../../src/agents/types.js";
import { tempDir } from "../helpers/tmp.js";

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8").split("\n").filter(Boolean);
const feedAll = (p: StreamParser, lines: string[]) => lines.flatMap((l) => p.feed(l));
const summary = (events: ParsedEvent[]) => events.map((e) =>
  e.type === "activity" ? `${e.activity.kind}:${e.activity.status}:${e.activity.label}`
    : e.type === "usage" ? `usage:${e.costUsd ?? ""}:${e.tokens ?? ""}` : e.type);

describe("CodexParser", () => {
  it("turns a real codex exec --json stream into activities", () => {
    const p = new CodexParser();
    expect(summary(feedAll(p, fixture("codex-stream.jsonl")))).toEqual([
      "say:ok:I’ll read `a.txt`, then run `ls`.",
      "command:running:exec  cat a.txt",
      "command:ok:exec  cat a.txt",
      "command:running:exec  ls",
      "command:ok:exec  ls",
      "submit:ok:submitting result",
      "usage::30295",
    ]);
    expect(p.lastAgentMessage).toBe('{"answer":"hello\\n","n":2}');
  });

  it("marks failed commands, records errors and ignores noise", () => {
    const p = new CodexParser();
    const events = feedAll(p, [
      "not json", "", "[1,2]", "null",
      JSON.stringify({ type: "item.completed", item: { id: "x", type: "command_execution", command: "bash -lc 'npm test'", exit_code: 1, status: "failed" } }),
      JSON.stringify({ type: "turn.failed", error: { message: "boom" } }),
    ]);
    expect(summary(events)).toEqual(["command:error:exec  npm test"]);
    expect(events[0]).toMatchObject({ activity: { exitCode: 1, command: "npm test" } });
    expect(p.error).toBe("boom");
  });

  it("marks a web search as the web's", () => {
    const p = new CodexParser();
    const events = feedAll(p, [
      JSON.stringify({ type: "item.started", item: { id: "s", type: "web_search", query: "position bias" } }),
      JSON.stringify({ type: "item.completed", item: { id: "s", type: "web_search", query: "position bias" } }),
    ]);
    expect(summary(events)).toEqual(["search:running:search  position bias", "search:ok:search  position bias"]);
    expect(events.every((e) => e.type === "activity" && e.activity.web)).toBe(true);
  });

  it("unwraps shell wrappers", () => {
    expect(unwrapShell("/bin/zsh -lc 'cat a.txt'")).toBe("cat a.txt");
    expect(unwrapShell("/bin/zsh -lc ls")).toBe("ls");
    expect(unwrapShell("bash -lc 'echo '\\''hi'\\'''")).toBe("echo 'hi'");
    expect(unwrapShell("git status")).toBe("git status");
    expect(unwrapShell(`/bin/zsh -lc "pwd && rg --files -g 'AGENTS.md'"`)).toBe("pwd && rg --files -g 'AGENTS.md'");
    expect(unwrapShell('/bin/zsh -lc "echo \\"hi\\" \\$HOME"')).toBe('echo "hi" $HOME');
  });
});

describe("a command's whole text", () => {
  it("is kept for Copy up to MAX_COMMAND_CHARS; a longer one (a script written inline) keeps only its label", () => {
    const codex = (command: string) => new CodexParser().feed(JSON.stringify({ type: "item.started", item: { id: "c", type: "command_execution", command, status: "in_progress" } }));
    const claude = (command: string) => new ClaudeParser("/repo").feed(JSON.stringify({
      type: "assistant", uuid: "a", message: { id: "m", content: [{ type: "tool_use", id: "t", name: "Bash", input: { command } }] },
    }));
    const fits = `cat > a.txt <<'EOF'\n${"x".repeat(MAX_COMMAND_CHARS - 24)}\nEOF`;
    const long = `cat > a.txt <<'EOF'\n${"x".repeat(MAX_COMMAND_CHARS)}\nEOF`;
    for (const parse of [codex, claude]) {
      expect(parse(fits)).toMatchObject([{ activity: { command: fits } }]);
      const [cut] = parse(long);
      expect(cut).toMatchObject({ activity: { label: expect.stringContaining("cat > a.txt <<'EOF'") } });
      expect(cut).not.toHaveProperty("activity.command");
    }
  });
});

describe("ClaudeParser", () => {
  it("turns a real stream-json stream into activities", () => {
    const p = new ClaudeParser("/repo");
    expect(summary(feedAll(p, fixture("claude-stream.jsonl")))).toEqual([
      "model",
      "think:ok:thinking",
      "read:running:Read  a.txt",
      "command:running:Bash  ls",
      "read:ok:Read  a.txt",
      "command:ok:Bash  ls",
      "submit:running:submitting result",
      "submit:ok:submitting result",
      "usage:0.0847458:",
      "end",
    ]);
    expect(p.result?.structured_output).toEqual({ answer: "hello", n: 2 });
  });

  it("counts edited lines, marks denials and errors, and ignores noise", () => {
    const p = new ClaudeParser("/repo");
    const events = feedAll(p, [
      "Warning: something printed on stdout", "{broken",
      JSON.stringify({ type: "assistant", uuid: "a", message: { id: "m", content: [
        { type: "tool_use", id: "t1", name: "Edit", input: { file_path: "/repo/src/x.ts", old_string: "a\nb", new_string: "a\nb\nc" } },
        { type: "tool_use", id: "t2", name: "Bash", input: { command: "git push\nmore" } },
        { type: "text", text: "Done.\nDetails" },
      ] } }),
      JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t2", is_error: true,
        content: "Claude requested permissions to use Bash, but you haven't granted it yet." }] } }),
      JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", is_error: true, content: "String not found in file" }] } }),
      JSON.stringify({ type: "result", subtype: "success", is_error: false, total_cost_usd: 0.5, permission_denials: [{ tool_name: "Bash", tool_use_id: "t2" }] }),
    ]);
    // The path as the platform writes it: src\x.ts on Windows.
    const x = join("src", "x.ts");
    expect(summary(events)).toEqual([
      `edit:running:Edit  ${x}`, "command:running:Bash  git push", "say:ok:Done.",
      "command:denied:Bash  git push", `edit:error:Edit  ${x}`, "usage:0.5:", "end",
    ]);
    expect(events[0]).toMatchObject({ activity: { added: 3, removed: 2 } });
    // The label shows the command's first line; Copy copies all of it.
    expect(events[1]).toMatchObject({ activity: { command: "git push\nmore" } });
  });
  it("turns a real permission prompt (host mode) into a request with the rules Claude suggests", () => {
    const p = new ClaudeParser("/repo");
    const events = feedAll(p, fixture("claude-permission-stream.jsonl"));
    const asks = events.filter((e) => e.type === "permission");
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatchObject({
      request: {
        id: "1d649903-7e84-463c-b533-0782e2f1fb5e", tool: "Bash", label: "Bash  touch probe-made.txt",
        description: "Create probe-made.txt in working directory", blockedPath: "probe-made.txt", rules: ["Bash(touch probe-made.txt)"],
      },
      raw: { request_id: "1d649903-7e84-463c-b533-0782e2f1fb5e", input: { command: "touch probe-made.txt" } },
    });
    // Only the persistent allow rules are kept: "always" must not also switch the session to acceptEdits.
    expect((asks[0] as unknown as { raw: { suggestions: Array<{ type: string }> } }).raw.suggestions.map((x) => x.type)).toEqual(["addRules"]);
    expect(events.at(-1)).toEqual({ type: "end" });
  });

  it("turns a real AskUserQuestion (host mode, Claude Code 2.1.318) into a question of its own, never a permission prompt", () => {
    const p = new ClaudeParser("/repo");
    const events = feedAll(p, fixture("claude-question-stream.jsonl"));
    expect(events.filter((e) => e.type === "permission")).toEqual([]);
    const asks = events.filter((e) => e.type === "question");
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatchObject({
      type: "question",
      questions: [{
        id: "q1", header: "Langs", question: "Which options do you want to select?", multiSelect: true,
        options: [
          { id: "q1o1", label: "Alpha", description: "The first option." },
          { id: "q1o2", label: "Beta", description: "The second option." },
          { id: "q1o3", label: "Gamma", description: "The third option." },
        ],
      }],
      raw: { request_id: "e781c027-2761-4c46-8430-c7ff52a4a035", tool_use_id: "toolu_015EPbKyHxtdZ7TDQht8N1CQ" },
    });
    expect(events.at(-1)).toEqual({ type: "end" });
    // The step shows that Claude asked (running while it waits, ok once answered), around the question itself.
    expect(summary(events).map((x) => x.replace(/^usage:.*/, "usage"))).toEqual(["model", "usage", "other:running:AskUserQuestion", "question", "other:ok:AskUserQuestion", "usage", "say:ok:ANSWER_WAS=Alpha, Gamma", "usage", "end"]);
  });

  it("reports a question it cannot show with why, and keeps the CLI's request to answer", () => {
    const p = new ClaudeParser("/repo");
    const request = (input: unknown) => JSON.stringify({ type: "control_request", request_id: "r1", request: { subtype: "can_use_tool", tool_name: "AskUserQuestion", input, tool_use_id: "t1" } });
    const bad = (input: unknown) => p.feed(request(input))[0] as { type: string; questions: unknown; error?: string; raw: { request_id: string; input: unknown } };
    expect(bad({})).toMatchObject({ type: "question", questions: null, error: "questions must be a non-empty list", raw: { request_id: "r1" } });
    expect(bad({ questions: [{ question: "q", options: [{ label: "a" }] }] }).error).toContain("needs 2 to 6 options");
    expect(bad({ questions: [{ question: "same", options: [{ label: "a" }, { label: "b" }] }, { question: "same", options: [{ label: "a" }, { label: "b" }] }] }).error)
      .toContain("repeats an earlier question's");
    expect(bad({ questions: [{ question: "q", options: [{ label: "a" }, { label: "a" }] }] }).error).toContain("option label 'a' repeats");
    expect(bad({ questions: Array.from({ length: 5 }, (_, i) => ({ question: `q${i}`, options: [{ label: "a" }, { label: "b" }] })) }).error).toContain("at most 4 questions");
    // Without a header or descriptions it is still a question; the user's multiSelect is read as given.
    const fine = bad({ questions: [{ question: "q", multi_select: true, options: [{ label: "a" }, { label: "b", description: "bee" }] }] }) as unknown as { questions: Array<{ header: string; multiSelect: boolean; options: Array<{ description: string }> }> };
    expect(fine.questions[0]).toMatchObject({ header: "", multiSelect: true, options: [{ description: "" }, { description: "bee" }] });
  });

  it("reports that Claude Code compacted the session's context (its compact_boundary), once per boundary", () => {
    const p = new ClaudeParser("/repo");
    const boundary = JSON.stringify({ type: "system", subtype: "compact_boundary", session_id: "s1", compact_metadata: { trigger: "auto", pre_tokens: 221989 } });
    expect(p.feed(boundary)).toEqual([{ type: "compacted" }]);
    expect(p.feed(JSON.stringify({ type: "system", subtype: "status", status: "compacting" }))).toEqual([]);
  });

  it("shows Claude Code's own retries of the API (its api_retry events, as 2.1.31x writes them), each as a failed step", () => {
    const p = new ClaudeParser("/repo");
    const events = feedAll(p, [
      JSON.stringify({ type: "system", subtype: "api_retry", attempt: 1, max_retries: 10, retry_delay_ms: 589, error_status: null, error: "unknown", session_id: "s1", uuid: "u1" }),
      JSON.stringify({ type: "system", subtype: "api_retry", attempt: 2, max_retries: 10, retry_delay_ms: 8717, error_status: 529, error: "overloaded_error", session_id: "s1", uuid: "u2" }),
    ]);
    expect(summary(events)).toEqual([
      "other:error:API retry 1 of 10 (unknown error; next try in 0.6 s)",
      "other:error:API retry 2 of 10 (529 overloaded_error; next try in 8.7 s)",
    ]);
    expect(new Set(events.map((e) => (e.type === "activity" ? e.activity.id : ""))).size).toBe(2);
  });

  it("marks a web search and a page fetch as the web's, and names an MCP tool as Claude does", () => {
    const p = new ClaudeParser("/repo");
    const events = feedAll(p, [
      JSON.stringify({ type: "assistant", uuid: "a", message: { id: "m", content: [
        { type: "tool_use", id: "w1", name: "WebSearch", input: { query: "position bias llm judge\nmore" } },
        { type: "tool_use", id: "w2", name: "WebFetch", input: { url: "https://arxiv.org/abs/2502.18864", prompt: "summarise" } },
        { type: "tool_use", id: "m1", name: "mcp__papers__search", input: { q: "x" } },
      ] } }),
      JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w1", content: "results" }] } }),
      JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w2", is_error: true,
        content: "Claude requested permissions to use WebFetch, but you haven't granted it yet." }] } }),
    ]);
    expect(summary(events)).toEqual([
      "search:running:WebSearch  position bias llm judge", "read:running:WebFetch  https://arxiv.org/abs/2502.18864", "other:running:mcp__papers__search",
      "search:ok:WebSearch  position bias llm judge", "read:denied:WebFetch  https://arxiv.org/abs/2502.18864",
    ]);
    expect(events.filter((e) => e.type === "activity" && e.activity.web).length).toBe(4);
  });

  it("shows repo-relative paths through symlinks and ignores the trailing newline when counting lines", () => {
    const t = tempDir();
    try {
      const real = join(t.path, "real");
      mkdirSync(join(real, "src"), { recursive: true });
      symlinkSync(real, join(t.path, "link"));
      const p = new ClaudeParser(real);
      const events = p.feed(JSON.stringify({ type: "assistant", uuid: "a", message: { content: [
        { type: "tool_use", id: "w", name: "Write", input: { file_path: join(t.path, "link", "src", "new.ts"), content: "a\nb\n" } },
      ] } }));
      expect(events[0]).toMatchObject({ activity: { label: `Write ${join("src", "new.ts")}`, added: 2 } });
    } finally {
      t.cleanup();
    }
  });
});

describe("parser robustness", () => {
  it("never throws on malformed content blocks", () => {
    const p = new ClaudeParser("/repo");
    const lines = [
      JSON.stringify({ type: "assistant", message: { content: [null, 5, "x", { type: "tool_use" }] } }),
      JSON.stringify({ type: "user", message: { content: [null, { type: "tool_result", tool_use_id: null }] } }),
      JSON.stringify({ type: "result", permission_denials: [null, 3] }),
    ];
    expect(() => feedAll(p, lines)).not.toThrow();
    const q = new CodexParser();
    expect(() => feedAll(q, [JSON.stringify({ type: "item.completed", item: null }), JSON.stringify({ type: "turn.completed", usage: { input_tokens: "12", output_tokens: 3 } })])).not.toThrow();
    expect(q.tokens).toBe(15);
  });
});

describe("token accounting", () => {
  it("sums Claude message usage once per message", () => {
    const p = new ClaudeParser("/repo");
    const usage = { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 5 };
    const events = feedAll(p, [
      JSON.stringify({ type: "assistant", uuid: "a", message: { id: "m1", usage, content: [{ type: "text", text: "one" }] } }),
      JSON.stringify({ type: "assistant", uuid: "b", message: { id: "m1", usage, content: [{ type: "text", text: "two" }] } }),
      JSON.stringify({ type: "assistant", uuid: "c", message: { id: "m2", usage: { input_tokens: 1, output_tokens: 1 }, content: [] } }),
    ]);
    expect(p.usage().tokens).toBe(1117);
    expect(events.filter((e) => e.type === "usage").map((e) => (e.type === "usage" ? e.tokens : 0))).toEqual([1115, 1117]);
    expect(new CodexParser().usage()).toEqual({ tokens: undefined });
  });

  it("takes Claude's final count from the result envelope, since the stream reports output tokens only as each message starts", () => {
    const p = new ClaudeParser("/repo");
    const lines = fixture("claude-implement-stream.jsonl");
    const isResult = (l: string) => JSON.parse(l).type === "result";
    feedAll(p, lines.filter((l) => !isResult(l)));
    expect(p.usage().tokens).toBe(218334);
    const events = feedAll(p, lines.filter(isResult));
    expect(p.usage().tokens).toBe(220122);
    expect(events.filter((e) => e.type === "usage").at(-1)).toMatchObject({ type: "usage", tokens: 220122 });
    expect(p.result?.permission_denials).toHaveLength(2);
  });
});

describe("extractJson", () => {
  it("handles fences and surrounding prose", () => {
    expect(extractJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here: {"a": {"b": 2}} done')).toEqual({ a: { b: 2 } });
    expect(() => extractJson("no json here")).toThrow("not valid JSON");
  });
});

describe("Codex thread totals", () => {
  // Codex's turn.completed of a continued thread is the thread's running total, every earlier turn included.
  const thread = (id: string, input: number, output: number) => [
    JSON.stringify({ type: "thread.started", thread_id: id }),
    JSON.stringify({ type: "turn.completed", usage: { input_tokens: input, output_tokens: output } }),
  ];

  it("counts a continued thread's call as the difference from the total its last call reported", () => {
    const dir = tempDir();
    try {
      const totals = new SessionTotals(dir.path);
      const fresh = new CodexParser(totals, { keep: true });
      feedAll(fresh, thread("t-1", 1000, 234));
      expect(fresh.tokens).toBe(1234);
      const continued = new CodexParser(totals, { keep: true, resume: "t-1" });
      const events = feedAll(continued, thread("t-1", 2500, 500));
      expect(continued.tokens).toBe(1766);
      expect(events.filter((e) => e.type === "usage")).toEqual([{ type: "usage", tokens: 1766 }]);
      const again = new CodexParser(new SessionTotals(dir.path), { keep: true, resume: "t-1" });
      feedAll(again, thread("t-1", 3000, 600));
      expect(again.tokens).toBe(600);
    } finally {
      dir.cleanup();
    }
  });

  it("counts the whole total of a thread it has no total for, and keeps none for a session nobody continues", () => {
    const dir = tempDir();
    try {
      const totals = new SessionTotals(dir.path);
      const unknown = new CodexParser(totals, { keep: true, resume: "t-old" });
      feedAll(unknown, thread("t-old", 5000, 100));
      expect(unknown.tokens).toBe(5100);
      const ephemeral = new CodexParser(totals, { keep: false });
      feedAll(ephemeral, thread("t-2", 1000, 234));
      expect(totals.get("t-2")).toBeUndefined();
      expect(totals.get("t-old")).toBe(5100);
    } finally {
      dir.cleanup();
    }
  });

  it("refuses a thread id that is not a plain name, and works without a data root", () => {
    const dir = tempDir();
    try {
      const totals = new SessionTotals(dir.path);
      totals.set("../escape", 10);
      expect(totals.get("../escape")).toBeUndefined();
      const none = new CodexParser(new SessionTotals(null), { keep: true, resume: "t-1" });
      expect(() => feedAll(none, thread("t-1", 1000, 234))).not.toThrow();
      expect(none.tokens).toBe(1234);
    } finally {
      dir.cleanup();
    }
  });
});

describe("Claude session costs", () => {
  // Claude's result after --resume gives the session's running total_cost_usd, every earlier turn included.
  const result = (session: string, total: number) => [
    JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "ok", session_id: session, total_cost_usd: total, usage: { input_tokens: 10, output_tokens: 5 } }),
  ];

  it("counts a continued session's call as what its running total grew since the session's last call", () => {
    const dir = tempDir();
    try {
      const totals = new SessionTotals(dir.path);
      const fresh = new ClaudeParser("/repo", totals, { keep: true });
      expect(feedAll(fresh, result("s-1", 1.97)).find((e) => e.type === "usage")).toEqual({ type: "usage", costUsd: 1.97, tokens: 15 });
      const continued = new ClaudeParser("/repo", totals, { keep: true, resume: "s-1" });
      feedAll(continued, result("s-1", 4.36));
      expect(continued.usage().costUsd).toBe(2.39);
      // A new process reads the total the last one kept.
      const again = new ClaudeParser("/repo", new SessionTotals(dir.path), { keep: true, resume: "s-1" });
      feedAll(again, result("s-1", 4.71));
      expect(again.usage().costUsd).toBe(0.35);
      expect(totals.get("s-1")).toBe(4.71);
    } finally {
      dir.cleanup();
    }
  });

  it("counts whole a session it has no total for and a total that shrank, and keeps none for a session nobody continues or no cost", () => {
    const dir = tempDir();
    try {
      const totals = new SessionTotals(dir.path);
      const unknown = new ClaudeParser("/repo", totals, { keep: true, resume: "s-old" });
      feedAll(unknown, result("s-old", 31.27));
      expect(unknown.usage().costUsd).toBe(31.27);
      const shrank = new ClaudeParser("/repo", totals, { keep: true, resume: "s-old" });
      feedAll(shrank, result("s-old", 2.5));
      expect(shrank.usage().costUsd).toBe(2.5);
      const ephemeral = new ClaudeParser("/repo", totals, { keep: false });
      feedAll(ephemeral, result("s-2", 0.5));
      expect(totals.get("s-2")).toBeUndefined();
      // A session that could not be continued reports no cost: the total it had stays.
      const lost = new ClaudeParser("/repo", totals, { keep: true, resume: "s-old" });
      feedAll(lost, [JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, session_id: "s-old", total_cost_usd: 0, errors: ["No conversation found"] })]);
      expect(lost.usage().costUsd).toBe(0);
      expect(totals.get("s-old")).toBe(2.5);
      // Without a data root, every call counts whole, as before.
      const none = new ClaudeParser("/repo", new SessionTotals(null), { keep: true, resume: "s-old" });
      feedAll(none, result("s-old", 3));
      expect(none.usage().costUsd).toBe(3);
    } finally {
      dir.cleanup();
    }
  });
});
