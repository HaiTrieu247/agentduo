// The VS Code extension's engine worker, built and copied outside the repository, driven over real IPC with the
// fake codex/claude CLIs as subprocesses.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PROTOCOL_VERSION } from "../src/protocol.js";
import { WorkerError } from "../src/workerClient.js";
import { HOME_NOTE, NOT_REPO_NOTE } from "@agentduo/engine/chat/chat";
import { acquireWorkspaceLock, RunStore } from "@agentduo/engine/workflow/state";
import type { Attachment } from "@agentduo/engine/inputs/attachment-types";
import { approval, critique, finding, impl, plan, review } from "@agentduo/engine/testing/builders";
import { brief, task, teamCheck, teamPlan, teamPm, teamReview, teamTests, teamWork } from "@agentduo/engine/testing/team-builders";
import { type ConfigOverrides, testConfig, userConfigEnv, userDataEnv } from "@agentduo/engine/testing/config";
import { FakeClis } from "@agentduo/engine/testing/fake-clis";
import { png } from "@agentduo/engine/testing/images";
import { makeRepo } from "@agentduo/engine/testing/repo";
import { tempDir } from "@agentduo/engine/testing/tmp";
import { pidAlive, waitUntil } from "@agentduo/engine/testing/wait";
import { buildWorker, finished, isEvent, WorkerHarness, writeWorkspaceConfig } from "./helpers/worker.js";

let worker: { script: string; cleanup(): void };
let t: { path: string; cleanup(): void };
let fake: FakeClis;
let repo: string;
let runsDir: string;
const harnesses: WorkerHarness[] = [];

beforeAll(() => {
  worker = buildWorker();
}, 120_000);
afterAll(() => worker.cleanup());
beforeEach(() => {
  t = tempDir();
  repo = makeRepo(t.path);
  runsDir = join(repo, ".agentduo", "runs");
  fake = new FakeClis(t.path).install();
});
afterEach(async () => {
  // Not a kill: a worker killed outright leaves its agents running (each has its own process group), and the model
  // lookups it starts unasked would still be writing to the directory being removed.
  for (const h of harnesses.splice(0)) await h.client.shutdown();
  fake.restore();
  t.cleanup();
});

/** The conversation (the extension tab) a test talks in, unless it says otherwise. */
const C = "conv-test";

const happy = () => ({
  planner: [{ output: plan() }],
  plan_reviewer: [{ output: critique(true) }],
  plan_finalizer: [{ output: approval(true) }],
  implementer: [{ write: { "app.txt": "fixed\n" }, output: impl() }],
  code_reviewer: [{ output: review(true) }],
});

async function open(o: { overrides?: ConfigOverrides; config?: boolean; generation?: number; discover?: boolean } = {}) {
  if (o.config !== false) writeWorkspaceConfig(repo, fake, o.overrides);
  const h = new WorkerHarness({ script: worker.script, workspace: repo, env: { ...process.env, ...userConfigEnv(join(t.path, "xdg")) }, generation: o.generation });
  harnesses.push(h);
  await h.client.start();
  const init = await h.client.request({ type: "initialize", workspace: repo, configPath: null, discover: o.discover ?? true });
  return { h, init };
}

const lockFile = () => join(runsDir, ".lock");
const latest = () => RunStore.open(runsDir).loadState();

describe("vscode worker: one conversation per tab", () => {
  const say = (h: WorkerHarness, conversation: string, text: string, route: "message" | "pipeline" = "message") =>
    h.client.request({ type: "submit", conversation, text, route });

  it("keeps each tab's conversation apart and answers them side by side", async () => {
    fake.setScenario({ chat_codex: [{ sleep: 2500, answer: "slow answer for A" }], chat_claude: [{ answer: "quick answer for B" }] });
    const { h } = await open();
    await say(h, "tab-a", "Question A");
    await say(h, "tab-b", "/claude Question B");
    const b = await h.waitFor(isEvent("turn.finished", (e) => e.answer === "quick answer for B"));
    // B answered while A was still at it.
    expect(h.events().some((e) => e.type === "turn.finished" && e.answer === "slow answer for A")).toBe(false);
    const a = await h.waitFor(isEvent("turn.finished", (e) => e.answer === "slow answer for A"));
    expect([a.conversation, b.conversation]).toEqual(["tab-a", "tab-b"]);
    expect(fake.calls("chat_claude")[0]!.prompt).not.toContain("Question A");
    // Each tab has its own status, and goes idle once its own answer is in.
    for (const c of ["tab-a", "tab-b"]) await h.waitFor((m) => m.kind === "ui" && m.conversation === c && m.update.type === "status" && m.update.status === "idle");
  });

  it("runs one pipeline at a time in the workspace, and tells the other tab where it runs", async () => {
    fake.setScenario({ ...happy(), planner: [{ sleep: 3000, output: plan() }] });
    const { h } = await open();
    await say(h, "tab-a", "Make app.txt fixed", "pipeline");
    await h.waitFor(isEvent("phase.started"));
    await say(h, "tab-b", "Another task", "pipeline");
    await h.waitFor((m) => m.kind === "ui" && m.conversation === "tab-b" && m.update.type === "info" && m.update.text.includes("A pipeline run is going in the conversation «Make app.txt fixed»"));
    await h.waitFor(finished("DONE"));
    expect(h.events().filter((e) => e.type === "run.started")).toHaveLength(1);
  });

  it("has every tab follow a setting one of them changed, and the mode another one switched", async () => {
    fake.setScenario({ chat_claude: [{ answer: "one" }, { answer: "two" }, { answer: "three" }] });
    const { h } = await open();
    await say(h, "tab-a", "/claude hello");
    await h.waitFor(isEvent("turn.finished"));
    await h.client.request({ type: "setting", conversation: "tab-b", setting: { target: "claude.model", model: "opus" }, save: false, global: false, yes: false });
    await say(h, "tab-a", "/claude again");
    await h.nth(isEvent("turn.finished"), 1);
    const args = fake.calls("chat_claude")[1]!.args;
    expect(args[args.indexOf("--model") + 1]).toBe("opus");
    // Shift+Tab in tab B, then the menu's Auto in tab C: tab A's next question runs in auto.
    await h.client.request({ type: "cycleMode", conversation: "tab-b" });
    await h.waitFor((m) => m.kind === "ui" && m.update.type === "mode" && m.update.mode === "acceptEdits");
    await h.client.request({ type: "setting", conversation: "tab-c", setting: { target: "mode", mode: "auto" }, save: false, global: false, yes: false });
    await say(h, "tab-a", "/claude once more");
    await h.nth(isEvent("turn.finished"), 2);
    const third = fake.calls("chat_claude")[2]!.args;
    expect(third[third.indexOf("--permission-mode") + 1]).toBe("auto");
  });

  it("has every tab follow a command typed in one of them, and tells the host when it wrote the user config", async () => {
    fake.setScenario({ chat_codex: [{ answer: "one" }, { answer: "two" }, { answer: "three" }] });
    const { h } = await open();
    await say(h, "tab-a", "hello");
    await h.waitFor(isEvent("turn.finished"));
    const written = () => h.messages.filter((m) => m.kind === "configWritten");
    // Typed in tab B, this chat only: tab A's next question gets it; no file was written.
    await say(h, "tab-b", "/codex model typed-model");
    await say(h, "tab-a", "again");
    await h.nth(isEvent("turn.finished"), 1);
    expect(fake.calls("chat_codex")[1]!.args.join(" ")).toContain("typed-model");
    // --save writes the workspace's file: only this worker reads it, so the host is not told.
    await say(h, "tab-b", "/codex model saved-model --save");
    expect(written()).toHaveLength(0);
    // --global writes the user config: the host is told (other workspaces read it), and tab A follows here.
    await say(h, "tab-b", "/codex model global-model --global");
    await h.waitFor((m) => m.kind === "configWritten" && m.scope === "global");
    expect(written()).toHaveLength(1);
    const user = readFileSync(join(t.path, "xdg", "agentduo", "config.yaml"), "utf8");
    expect(user).toContain("global-model");
    await say(h, "tab-a", "once more");
    await h.nth(isEvent("turn.finished"), 2);
    expect(fake.calls("chat_codex")[2]!.args.join(" ")).toContain("global-model");
    // What the session reads of the files is what it wrote: the host's sync after it changes nothing.
    await h.client.request({ type: "syncConfiguration", workspace: repo, configPath: null });
    const view = await h.client.request({ type: "readConfiguration", workspace: repo, configPath: null });
    expect(view.entries.find((e) => e.key === "codex.model")).toMatchObject({ effective: "global-model", session: { value: "global-model" } });
  });

  it("stops what runs in a tab that is closed, and lets its conversation go", async () => {
    fake.setScenario({ chat_codex: [{ sleep: 20_000, answer: "too late" }, { answer: "fresh" }] });
    const { h } = await open();
    await say(h, "tab-a", "A long question");
    await h.waitFor(isEvent("turn.started"));
    await h.client.request({ type: "closeConversation", conversation: "tab-a" });
    const m = await h.waitFor(isEvent("turn.finished"));
    expect(m.kind === "event" && m.event).toMatchObject({ status: "interrupted" });
  });

  it("carries a tab's conversation on in a new worker, as after a reload", async () => {
    fake.setScenario({ chat_codex: [{ answer: "The answer is 42." }, { answer: "Still 42." }] });
    let { h } = await open();
    await say(h, "tab-a", "What is the answer?");
    await h.waitFor(isEvent("turn.finished"));
    await h.client.request({ type: "shutdown" });
    await h.client.whenExited();
    ({ h } = await open({ generation: 2 }));
    await say(h, "tab-a", "Are you sure?");
    await h.waitFor(isEvent("turn.finished"));
    expect(fake.calls("chat_codex")[1]!.prompt).not.toContain("The answer is 42.");
    expect(fake.calls("chat_codex")[1]!.resumed).toBe(fake.calls("chat_codex")[0]!.session);
  });
});

describe("vscode worker", () => {
  it("only reads the workspace when the sidebar opens: no lock, no run, no agent", async () => {
    const { init } = await open();
    expect(init.problem).toBeNull();
    expect(init.pipeline.map((p) => `${p.label}:${p.agent}`)).toEqual(["PLAN:codex", "CRITIQUE:claude", "FINALIZE:codex", "IMPLEMENT:claude", "VERIFY:gates", "REVIEW:codex"]);
    expect([init.mode, init.hint, init.workspace]).toEqual(["manual", null, repo]);
    expect(existsSync(runsDir)).toBe(false);
    expect(fake.calls()).toEqual([]);
  });

  it("sends Codex's model catalog for the settings' model picker once it has read it", async () => {
    fake.setScenario({ catalog: { models: [{ slug: "gpt-two", display_name: "Two", priority: 2 }, { slug: "gpt-one", display_name: "One", priority: 1, supported_reasoning_levels: [{ effort: "low" }] }] } });
    const { h } = await open();
    const m = await h.waitFor((x) => x.kind === "ui" && x.update.type === "catalog");
    expect(m.kind === "ui" && m.update.type === "catalog" && m.update.codex).toEqual({
      models: [
        { id: "gpt-one", label: "One", description: "", efforts: ["low"], defaultEffort: null },
        { id: "gpt-two", label: "Two", description: "", efforts: null, defaultEffort: null },
      ],
      reason: null,
    });
  });

  it("discusses a question sent with the Discuss route: the recipient answers, the other reviews, Codex synthesizes, no run", async () => {
    fake.setScenario({
      discuss_answer: [{ answer: "Use Postgres." }], discuss_critique: [{ answer: "Agreed.\nVERDICT: AGREE" }], discuss_synthesis: [{ answer: "Postgres, as agreed." }],
    });
    const { h } = await open();
    await h.client.request({ type: "submit", conversation: C, text: "Redis or Postgres?", route: "discuss" });
    const m = await h.waitFor(isEvent("discussion.finished"));
    expect(m.kind === "event" && m.event).toMatchObject({ status: "agreed", answerer: "codex", critic: "claude", answer: "Postgres, as agreed.", answerBackend: "codex", rounds: 1 });
    expect(fake.calls().map((c) => `${c.role}:${c.backend}`)).toEqual(["discuss_answer:codex", "discuss_critique:claude", "discuss_synthesis:codex"]);
    expect(h.events().filter((e) => e.type === "turn.finished").map((e) => e.type === "turn.finished" && e.discussion?.step)).toEqual(["answer", "critique", "synthesis"]);
    // The discussion held the workspace while it ran, and gave it back once it was over: `duo` and other windows can work.
    await h.waitFor((m) => m.kind === "ui" && m.update.type === "session" && m.update.session === "dormant");
    expect(h.messages.some((m) => m.kind === "ui" && m.update.type === "session" && m.update.session === "active")).toBe(true);
    expect(existsSync(join(runsDir, ".lock"))).toBe(false);
    expect(readdirSync(runsDir).filter((d) => ![".gitignore", "conversations"].includes(d))).toEqual([]); // no run
  });

  it("shows a tab's /usage in its usage panel, part by part, and looks it up again on a refresh; no agent answers", async () => {
    const { h } = await open();
    await h.client.request({ type: "submit", conversation: C, text: "/usage", route: "message" });
    const usage = () => h.messages.flatMap((m) => (m.kind === "ui" && m.update.type === "usage" ? [{ conversation: m.conversation, report: m.update.report }] : []));
    await waitUntil(() => usage().some((u) => u.report.claude.status !== "loading" && u.report.codex.status !== "loading"), 10_000, "the usage");
    const first = usage()[0]!.report.id;
    expect(usage()[0]).toEqual({ conversation: C, report: { id: first, claude: { status: "loading" }, codex: { status: "loading" } } });
    expect(usage().at(-1)!.report).toMatchObject({ id: first, claude: { status: "ready", usage: { account: "Max", email: "fake@anthropic.example" } }, codex: { status: "ready" } });
    await h.client.request({ type: "usage", conversation: C });
    await waitUntil(() => usage().some((u) => u.report.id > first && u.report.codex.status === "ready" && u.report.claude.status === "ready"), 10_000, "the refreshed usage");
    expect(fake.calls()).toEqual([]);
    expect(h.messages.some((m) => m.kind === "ui" && m.update.type === "info")).toBe(false);
  });

  it("answers the Account & Usage view with both agents' accounts and limits, for no tab, with no lock and no agent call", async () => {
    const { h } = await open();
    const r = await h.client.request({ type: "accountUsage" });
    expect(r.claude).toMatchObject({ status: "ready", usage: { account: "Max", email: "fake@anthropic.example", groups: [{ limits: [{ label: "Current session", usedPercent: 10 }] }] } });
    expect(r.codex).toMatchObject({ status: "ready", usage: { account: "ChatGPT Plus", email: "fake@example.com", groups: [{ limits: [{ label: "5h limit" }, { label: "Weekly limit" }] }] } });
    expect(fake.usageCalls().map((c) => `${c.backend} ${c.args.slice(0, 2).join(" ")}`).sort()).toEqual(["claude -p /usage", "claude auth status", "codex app-server"]);
    expect(fake.calls()).toEqual([]);
    expect(existsSync(lockFile())).toBe(false);
    expect(h.messages.some((m) => m.kind === "ui" && (m.update.type === "usage" || m.update.type === "info"))).toBe(false);
  });

  it("finds the workspace's paths for an @ in a composer, best first, for no tab, with no lock and no agent call", async () => {
    mkdirSync(join(repo, "src", "core"), { recursive: true });
    writeFileSync(join(repo, "src", "chat.ts"), "x\n");
    writeFileSync(join(repo, "src", "core", "chat-state.ts"), "x\n");
    const { h } = await open();
    const find = async (query: string) => (await h.client.request({ type: "findFiles", query })).matches.map((e) => e.path);
    expect(await find("chat")).toEqual(["src/chat.ts", "src/core/chat-state.ts"]);
    expect(await find("")).toEqual([".agentduo/", "src/", ".gitignore", "check.mjs", "README.md"]);
    expect(fake.calls()).toEqual([]);
    expect(existsSync(lockFile())).toBe(false);
  });

  it("looks no model up when initialized only for the Account & Usage view, and still answers it", async () => {
    fake.setScenario({ catalog: { models: [{ slug: "gpt-one", display_name: "One", priority: 1 }] } });
    const { h } = await open({ discover: false });
    const r = await h.client.request({ type: "accountUsage" });
    expect([r.claude.status, r.codex.status]).toEqual(["ready", "ready"]);
    await new Promise((done) => setTimeout(done, 800));
    expect(h.messages.some((m) => m.kind === "ui" && (m.update.type === "catalog" || m.update.type === "models"))).toBe(false);
  });

  it("says which agent could not answer the Account & Usage view, and still gives the other", async () => {
    fake.setScenario({ usage: { claude: { auth: { loggedIn: false, authMethod: "none", apiProvider: "firstParty" }, exit: 1, stderr: "Not logged in" } } });
    const { h } = await open();
    const r = await h.client.request({ type: "accountUsage" });
    expect(r).toMatchObject({ claude: { status: "error", error: "Claude Code is not signed in: run claude auth login" }, codex: { status: "ready", usage: { account: "ChatGPT Plus" } } });
  });

  it("leaves VERIFY out of the flow without gates", async () => {
    const { init } = await open({ overrides: { gates: [] } });
    expect(init.pipeline.map((p) => p.phase)).not.toContain("VERIFY");
  });

  it("runs a task to DONE with gates, usage and the report, holding the workspace lock until shutdown", async () => {
    const { h } = await open();
    fake.setScenario(happy());
    await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
    expect(readFileSync(lockFile(), "utf8").trim()).toBe(String(h.client.pid));
    const done = await h.waitFor(finished());
    expect(done.event).toMatchObject({ phase: "DONE", summary: "quality gates passed on the final code and the review approved" });
    const events = h.events();
    expect(events.some((e) => e.type === "gate.completed" && e.passed)).toBe(true);
    expect(events.filter((e) => e.type === "step.completed").every((e) => e.type === "step.completed")).toBe(true);
    expect(events.some((e) => e.type === "step.completed" && (e.tokens ?? 0) > 0)).toBe(true);
    await waitUntil(() => h.statuses().at(-1) === "idle", 5000, "idle");
    expect(h.statuses()).toEqual(["running", "idle"]);
    expect(latest().phase).toBe("DONE");
    expect(existsSync(RunStore.open(runsDir).path("report.md"))).toBe(true);
    await h.client.shutdown();
    expect(existsSync(lockFile())).toBe(false);
  });

  it("turns a message sent during a run into a note for the next step", async () => {
    const { h } = await open();
    fake.setScenario({ ...happy(), planner: [{ sleep: 1500, output: plan() }] });
    await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
    await h.waitFor(isEvent("phase.started", (e) => e.phase === "PLAN"));
    await h.client.request({ type: "submit", conversation: C, text: "keep it short", route: "message" });
    await h.waitFor(finished("DONE"));
    expect(fake.calls("planner")).toHaveLength(1);
    expect(fake.calls("plan_reviewer")[0]!.prompt).toContain("keep it short");
    expect(h.infos().some((l) => l.includes("from the next step"))).toBe(true);
  });

  it("stops the step on interrupt and re-runs it on /resume with a note", async () => {
    const { h } = await open();
    fake.setScenario({
      ...happy(),
      implementer: [{ activities: [{ tool: "Read", input: { file_path: "app.txt" } }], sleep: 20_000, output: impl() }, { write: { "app.txt": "fixed\n" }, output: impl() }],
    });
    await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
    await h.waitFor(isEvent("agent.activity", (e) => e.role === "implementer"));
    await h.client.request({ type: "interrupt", conversation: C });
    await h.waitFor(finished("INTERRUPTED"));
    await waitUntil(() => h.statuses().at(-1) === "paused", 5000, "paused");
    await h.client.request({ type: "submit", conversation: C, text: "/resume only touch app.txt", route: "message" });
    await waitUntil(() => h.events().filter((e) => e.type === "run.finished").length === 2, 25_000, "second finish");
    expect(fake.calls("implementer")).toHaveLength(2);
    expect(fake.calls("implementer")[1]!.prompt).toContain("only touch app.txt");
    expect(latest().phase).toBe("DONE");
  });

  it("asks for a HUMAN_REVIEW decision, applies each answer once, and asks again on /resume after a deferral", async () => {
    const { h } = await open({ overrides: { limits: { max_review_rounds: 1 } } });
    fake.setScenario({ ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }] });
    await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
    const asked = await h.waitFor((m) => m.kind === "decision");
    if (asked.kind !== "decision") throw new Error("unreachable");
    expect(asked.review.reason).toBe("max_review_rounds");
    expect(asked.views).toEqual(expect.arrayContaining(["plan", "review", "feedback"]));
    await expect(h.client.request({ type: "decision", requestId: "decision-0-bogus", answer: { decision: "abort", note: null } })).rejects.toMatchObject({ code: "stale" });
    await h.client.request({ type: "decision", requestId: asked.requestId, answer: { decision: "defer", note: null } });
    await expect(h.client.request({ type: "decision", requestId: asked.requestId, answer: { decision: "abort", note: null } })).rejects.toMatchObject({ code: "stale" });
    await h.waitFor(finished("HUMAN_REVIEW"));
    expect(h.messages.some((m) => m.kind === "decisionClosed" && m.requestId === asked.requestId)).toBe(true);
    expect(latest().phase).toBe("HUMAN_REVIEW");
    await waitUntil(() => h.statuses().at(-1) === "idle", 5000, "idle");
    await h.client.request({ type: "submit", conversation: C, text: "/resume", route: "message" });
    const again = await h.nth((m) => m.kind === "decision", 1);
    if (again.kind !== "decision") throw new Error("unreachable");
    expect(again.requestId).not.toBe(asked.requestId);
    await h.client.request({ type: "decision", requestId: again.requestId, answer: { decision: "abort", note: "not now" } });
    await h.waitFor(finished("ABORTED"));
    expect(latest().humanNotes.map((n) => n.note)).toContain("not now");
  });

  it("relays Claude's permission prompts and answers each once: once, always, deny with a message", async () => {
    const { h } = await open();
    fake.setScenario({
      ...happy(),
      implementer: [{
        write: { "app.txt": "fixed\n" },
        permissions: [
          { tool: "Bash", input: { command: "npm test" }, rules: [] },
          { tool: "Bash", input: { command: "npm run lint" }, rules: [{ toolName: "Bash", ruleContent: "npm run lint:*" }] },
          { tool: "Bash", input: { command: "rm -rf build" }, rules: [] },
        ],
        output: impl(),
      }],
    });
    await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
    const answers = [{ decision: "once" }, { decision: "always" }, { decision: "deny", message: "use the npm script" }] as const;
    for (const [i, answer] of answers.entries()) {
      const asked = await h.nth(isEvent("permission.requested"), i);
      if (asked.kind !== "event" || asked.event.type !== "permission.requested") throw new Error("unreachable");
      if (i === 1) expect(asked.event.request.rules).toEqual(["Bash(npm run lint:*)"]);
      await h.client.request({ type: "permissionAnswer", requestId: asked.event.request.id, answer });
      await expect(h.client.request({ type: "permissionAnswer", requestId: asked.event.request.id, answer: { decision: "once" } })).rejects.toMatchObject({ code: "stale" });
    }
    await h.waitFor(finished("DONE"));
    expect(fake.permissionAnswers().map((a) => [a.behavior, a.message ?? null, !!a.updatedPermissions])).toEqual([
      ["allow", null, false], ["allow", null, true], ["deny", "use the npm script", false],
    ]);
    const args = fake.calls("implementer")[0]!.args;
    expect(args[args.indexOf("--permission-prompts") + 1]).toBe("host");
  });

  it("refuses requests meant for an earlier worker, from another protocol, or naming paths outside the workspace", async () => {
    const { h } = await open({ generation: 5 });
    await expect(h.client.request({ type: "submit", conversation: C, text: "/help", route: "message" })).resolves.toEqual({ accepted: true });
    expect(await h.raw({ protocol: PROTOCOL_VERSION, generation: 4, id: 999, request: { type: "interrupt", conversation: C } })).toMatchObject({ ok: false, error: { code: "stale" } });
    expect(await h.raw({ protocol: 1, generation: 5, id: 1000, request: { type: "interrupt", conversation: C } })).toMatchObject({ ok: false, error: { code: "protocol" } });
    expect(await h.raw({ protocol: PROTOCOL_VERSION, generation: 5, id: 1001, request: { type: "readSnapshotFile", runId: "x", base: "a".repeat(40), snapshot: "b".repeat(40), side: "base", path: "../etc/passwd" } }))
      .toMatchObject({ ok: false, error: { code: "bad_request" } });
    expect(await h.raw({ protocol: PROTOCOL_VERSION, generation: 5, id: 1002, request: { type: "exec", command: "rm -rf /" } })).toMatchObject({ ok: false, error: { code: "bad_request" } });
  });

  describe("shutdown", () => {
    const within = async (h: WorkerHarness) => {
      const started = Date.now();
      await h.client.shutdown();
      return Date.now() - started;
    };

    it("stops a running agent within the grace period; the run stays resumable and the lock is freed", async () => {
      const { h } = await open();
      fake.setScenario({ ...happy(), implementer: [{ pid: "agent.pid", activities: [{ tool: "Read", input: { file_path: "app.txt" } }], sleep: 60_000, output: impl() }] });
      await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
      await h.waitFor(isEvent("agent.activity", (e) => e.role === "implementer"));
      const agent = Number(readFileSync(join(repo, "agent.pid"), "utf8"));
      expect(pidAlive(agent)).toBe(true);
      expect(await within(h)).toBeLessThan(4000);
      await waitUntil(() => !pidAlive(agent), 3000, "the agent to die");
      expect(latest().inProgress?.phase).toBe("IMPLEMENT");
      expect(existsSync(lockFile())).toBe(false);
      expect(existsSync(RunStore.open(runsDir).path("lock"))).toBe(false);
    });

    it("stops a running gate", async () => {
      const gate = { name: "slow", command: `"${process.execPath}" -e "require('fs').writeFileSync('gate.pid', String(process.pid)); setTimeout(() => {}, 60000)"`, required: true };
      const { h } = await open({ overrides: { gates: [gate] } });
      fake.setScenario(happy());
      await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
      await h.waitFor(isEvent("gate.started"));
      // The file exists, empty, before the gate writes its pid in it (Number("") is 0, which pidAlive takes for the test's own group).
      const gatePid = () => (existsSync(join(repo, "gate.pid")) ? Number(readFileSync(join(repo, "gate.pid"), "utf8")) : 0);
      await waitUntil(() => gatePid() > 0, 5000, "the gate to start");
      const pid = gatePid();
      expect(await within(h)).toBeLessThan(4000);
      await waitUntil(() => !pidAlive(pid), 3000, "the gate to die");
      // The first gate to run is the baseline, before the first plan.
      expect(latest().inProgress?.phase).toBe("PLAN");
      expect(latest().baseline).toBeUndefined();
    });

    it("denies a permission prompt nobody answered", async () => {
      const { h } = await open();
      fake.setScenario({ ...happy(), implementer: [{ permissions: [{ tool: "Bash", input: { command: "npm test" }, rules: [] }], sleep: 60_000, output: impl() }] });
      await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
      const asked = await h.waitFor(isEvent("permission.requested"));
      expect(await within(h)).toBeLessThan(4000);
      // Answered before the agent was stopped: Claude never waits on a prompt nobody will answer.
      expect(h.events().find((e) => e.type === "permission.answered")).toMatchObject({ answer: { decision: "deny" } });
      const logs = join(RunStore.open(runsDir).dir, "logs");
      const answers = readFileSync(join(logs, readdirSync(logs).find((f) => f.endsWith(".answers.jsonl"))!), "utf8");
      expect(JSON.parse(answers).response).toMatchObject({ request_id: (asked.event as { request: { id: string } }).request.id, response: { behavior: "deny" } });
      expect(latest().inProgress?.phase).toBe("IMPLEMENT");
    });

    it("defers a decision nobody made", async () => {
      const { h } = await open({ overrides: { limits: { max_review_rounds: 1 } } });
      fake.setScenario({ ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }] });
      await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
      await h.waitFor((m) => m.kind === "decision");
      expect(await within(h)).toBeLessThan(4000);
      expect(latest().phase).toBe("HUMAN_REVIEW");
      expect(existsSync(lockFile())).toBe(false);
    });

    it("cleans up on its own when the extension host goes away", async () => {
      const { h } = await open();
      fake.setScenario({ ...happy(), implementer: [{ pid: "agent.pid", activities: [{ tool: "Read", input: { file_path: "app.txt" } }], sleep: 60_000, output: impl() }] });
      await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
      await h.waitFor(isEvent("agent.activity", (e) => e.role === "implementer"));
      const agent = Number(readFileSync(join(repo, "agent.pid"), "utf8"));
      const started = Date.now();
      h.client.disconnect();
      await h.client.whenExited();
      expect(Date.now() - started).toBeLessThan(4000);
      await waitUntil(() => !pidAlive(agent), 3000, "the agent to die");
      expect(existsSync(lockFile())).toBe(false);
      expect(latest().inProgress?.phase).toBe("IMPLEMENT");
    });
  });

  it("after a worker crash, a new worker reclaims the stale lock and resumes the run", async () => {
    const { h } = await open();
    fake.setScenario({ ...happy(), implementer: [{ activities: [{ tool: "Read", input: { file_path: "app.txt" } }], sleep: 3000, output: impl() }, { write: { "app.txt": "fixed\n" }, output: impl() }] });
    await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
    await h.waitFor(isEvent("agent.activity", (e) => e.role === "implementer"));
    h.client.kill();
    await h.client.whenExited();
    expect(existsSync(lockFile())).toBe(true); // left behind by the killed worker
    await expect(h.client.request({ type: "interrupt", conversation: C })).rejects.toBeInstanceOf(WorkerError);
    await new Promise((r) => setTimeout(r, 3500)); // the orphaned fake agent finishes on its own
    const next = await open({ generation: 2, config: false });
    expect(next.init.hint).toContain("/resume");
    await next.h.client.request({ type: "submit", conversation: C, text: "/resume", route: "message" });
    await next.h.waitFor(finished("DONE"));
    expect(latest().phase).toBe("DONE");
  });

  it("opens in a folder outside a git repository: questions are answered, and a pipeline runs with agentduo's own snapshots", async () => {
    const plain = join(t.path, "plain");
    mkdirSync(plain);
    writeWorkspaceConfig(plain, fake, { gates: [] });
    const data = join(t.path, "data");
    const h = new WorkerHarness({ script: worker.script, workspace: plain, env: { ...process.env, ...userConfigEnv(join(t.path, "xdg")), ...userDataEnv(data) } });
    harnesses.push(h);
    await h.client.start();
    const init = await h.client.request({ type: "initialize", workspace: plain, configPath: null, discover: true });
    expect([init.problem, init.hint]).toEqual([null, NOT_REPO_NOTE]);
    // The home folder (VS Code with no folder open) says so, and no `git init` there.
    const home = new WorkerHarness({ script: worker.script, workspace: plain, env: { ...process.env, ...userConfigEnv(join(t.path, "xdg")), HOME: plain } });
    harnesses.push(home);
    await home.client.start();
    expect((await home.client.request({ type: "initialize", workspace: plain, configPath: null, discover: false })).hint).toBe(HOME_NOTE);
    await home.client.shutdown();
    fake.setScenario({ chat_codex: [{ answer: "Hi." }] });
    await h.client.request({ type: "submit", conversation: C, text: "Hello?", route: "message" });
    const answered = await h.waitFor(isEvent("turn.finished"));
    expect(answered.kind === "event" && answered.event).toMatchObject({ status: "success", answer: "Hi." });
    fake.setScenario(happy());
    await h.client.request({ type: "submit", conversation: C, text: "Make app.txt fixed", route: "pipeline" });
    await h.waitFor(finished("DONE"));
    const st = RunStore.open(join(plain, ".agentduo", "runs")).loadState();
    expect(st.git).toMatchObject({ mode: "internal", gitDir: expect.stringContaining(join(data, "agentduo", "repositories")) });
    expect(existsSync(join(plain, ".git"))).toBe(false);
    expect(fake.calls("code_reviewer")[0]!.args).toContain("--skip-git-repo-check");
  });

  it("reports a missing CLI, a broken config and a lock held by the CLI, without calling an agent", async () => {
    const missing = await open({ overrides: { codex: { bin: join(t.path, "missing") } } });
    expect(missing.init.problem).toMatchObject({ kind: "missing_cli" });
    await expect(missing.h.client.request({ type: "submit", conversation: C, text: "Fix", route: "pipeline" })).rejects.toMatchObject({ code: "missing_cli", message: expect.stringContaining("CLI not found: codex") });
    expect(existsSync(lockFile())).toBe(false);
    await missing.h.client.shutdown();

    writeFileSync(join(repo, ".agentduo", "config.yaml"), "codex:\n  bin: 5\n");
    const invalid = await open({ config: false });
    expect(invalid.init.problem).toMatchObject({ kind: "config", message: expect.stringContaining("codex.bin must be a non-empty string") });
    await invalid.h.client.shutdown();

    writeFileSync(join(repo, ".agentduo", "config.yaml"), "codex: [unclosed\n");
    const unreadable = await open({ config: false });
    expect(unreadable.init.problem).toMatchObject({ kind: "config" });
    await unreadable.h.client.shutdown();

    writeWorkspaceConfig(repo, fake);
    const release = acquireWorkspaceLock(runsDir); // as `duo` holds it
    try {
      const busy = await open({ config: false });
      expect(busy.init.problem).toMatchObject({ kind: "locked", message: expect.stringContaining(`pid ${process.pid}`) });
      // Not sent, and given back to send again; nothing of `duo`'s is interrupted, and no run is made.
      await busy.h.client.request({ type: "submit", conversation: C, text: "Fix", route: "pipeline" });
      await busy.h.waitFor((m) => m.kind === "ui" && m.conversation === C && m.update.type === "refused" && m.update.text === "/pipeline Fix");
      expect(busy.h.messages.some((m) => m.kind === "ui" && m.update.type === "info" && m.update.tone === "error" && m.update.text.includes(`pid ${process.pid}`))).toBe(true);
      expect(RunStore.list(runsDir)).toEqual([]);
      await busy.h.client.shutdown();
    } finally {
      release();
    }
    expect(fake.calls()).toEqual([]);
  });
});

describe("vscode worker: attached files", () => {
  const files = (h: WorkerHarness, conversation: string) => h.messages.flatMap((m) => (m.kind === "ui" && m.conversation === conversation && m.update.type === "attachments" ? [m.update.files] : []));

  it("copies a file the host names into its tab's conversation, and sends it only with that tab's message", async () => {
    const { h } = await open();
    const file = join(t.path, "Ảnh chụp.png");
    writeFileSync(file, png(64, 32));
    const r = await h.client.request({ type: "stageAttachment", conversation: "tab-a", key: "w1", path: file, name: "Ảnh chụp.png" });
    expect(r).toMatchObject({ key: "w1", conversation: "tab-a", attachment: { name: "Ảnh chụp.png", mediaType: "image/png", image: { format: "png", width: 64, height: 32 } } });
    expect(r.root.endsWith(join("conversations", "tab-a", "attachments"))).toBe(true);
    expect(r.attachment.path).toBe(`conversations/tab-a/attachments/${r.attachment.id}/Ảnh chụp.png`);
    expect(files(h, "tab-a").at(-1)!.map((a: Attachment) => a.id)).toEqual([r.attachment.id]);
    // Another tab names it: not its file, so nothing is sent.
    await h.client.request({ type: "submit", conversation: "tab-b", text: "What is it?", route: "message", attachments: [r.attachment.id] });
    await h.waitFor((m) => m.kind === "ui" && m.conversation === "tab-b" && m.update.type === "info" && m.update.text.includes("no longer waiting"));
    expect(fake.calls()).toEqual([]);
    await h.client.request({ type: "submit", conversation: "tab-a", text: "", route: "message", attachments: [r.attachment.id] });
    await h.waitFor((m) => m.kind === "event" && m.conversation === "tab-a" && m.event.type === "turn.finished");
    const call = fake.calls("chat_codex")[0]!;
    expect(call.args.at(-2)).toBe(`--image=${join(runsDir, ...r.attachment.path.split("/"))}`);
    expect(call.prompt).toContain("Look at the attached file(s).");
    expect(h.messages.some((m) => m.kind === "ui" && m.conversation === "tab-a" && m.update.type === "sent" && m.update.files.length === 1)).toBe(true);
    expect(files(h, "tab-a").at(-1)).toEqual([]);
  });

  it("refuses what is not a regular file, removes a file on request, and drops the waiting ones when the tab closes", async () => {
    const { h } = await open();
    await expect(h.client.request({ type: "stageAttachment", conversation: "tab-a", key: "w1", path: t.path, name: "dir" })).rejects.toMatchObject({ code: "bad_request", message: expect.stringMatching(/is a directory/) });
    const file = join(t.path, "a.txt");
    writeFileSync(file, "a");
    const a = await h.client.request({ type: "stageAttachment", conversation: "tab-a", key: "w2", path: file, name: "a.txt" });
    const b = await h.client.request({ type: "stageAttachment", conversation: "tab-a", key: "w3", path: file, name: "b.txt" });
    await h.client.request({ type: "removeAttachment", conversation: "tab-a", id: a.attachment.id });
    expect(files(h, "tab-a").at(-1)!.map((x: Attachment) => x.name)).toEqual(["b.txt"]);
    expect(existsSync(join(b.root, a.attachment.id))).toBe(false);
    expect(existsSync(join(b.root, b.attachment.id))).toBe(true);
    await h.client.request({ type: "closeConversation", conversation: "tab-a" });
    expect(existsSync(join(b.root, b.attachment.id))).toBe(false);
  });
});

describe("vscode worker: configuration (the desktop's Settings)", () => {
  const env = () => ({ ...process.env, ...userConfigEnv(join(t.path, "xdg")) });
  const entry = (v: { entries: Array<{ key: string }> }, key: string) => v.entries.find((e) => e.key === key) as Record<string, unknown>;

  it("reads and writes the config files before initialize and with no project, taking no lock and opening no chat", async () => {
    writeWorkspaceConfig(repo, fake);
    const h = new WorkerHarness({ script: worker.script, workspace: repo, env: env() });
    harnesses.push(h);
    await h.client.start();
    const global = await h.client.request({ type: "updateConfiguration", workspace: null, configPath: null, scope: "global", key: "limits.max_retries", value: 2 });
    expect(entry(global, "limits.max_retries")).toMatchObject({ effective: 2, source: "global" });
    expect(readFileSync(join(t.path, "xdg", "agentduo", "config.yaml"), "utf8")).toContain("max_retries: 2");
    const project = await h.client.request({ type: "updateConfiguration", workspace: repo, configPath: null, scope: "project", key: "claude.model", value: "opus" });
    expect(entry(project, "claude.model")).toMatchObject({ effective: "opus", source: "project" });
    await expect(h.client.request({ type: "updateConfiguration", workspace: repo, configPath: null, scope: "session", key: "claude.model", value: "x" }))
      .rejects.toMatchObject({ code: "bad_request" });
    await expect(h.client.request({ type: "updateConfiguration", workspace: repo, configPath: null, scope: "project", key: "agents.planner", value: "gemini" }))
      .rejects.toMatchObject({ code: "config", message: expect.stringContaining("agents.planner") });
    expect(existsSync(lockFile())).toBe(false);
    expect(fake.calls()).toEqual([]);
  });

  it("changes the config while another process holds the workspace, and says that process reads it after a restart", async () => {
    writeWorkspaceConfig(repo, fake);
    const release = acquireWorkspaceLock(runsDir);
    try {
      const { h, init } = await open({ config: false });
      expect(init.problem).toMatchObject({ kind: "locked" });
      const v = await h.client.request({ type: "updateConfiguration", workspace: null, configPath: null, scope: "project", key: "limits.max_review_rounds", value: 7 });
      expect(v.lockedBy).toBe(process.pid);
      expect(entry(v, "limits.max_review_rounds")).toMatchObject({ effective: 7, source: "project" });
    } finally {
      release();
    }
  });

  it("has every tab follow a file change and a session value, unless the session set the key itself; reset brings the file's back", async () => {
    fake.setScenario({ chat_claude: [{ answer: "one" }] });
    const { h } = await open();
    const ask = async (n: number) => {
      await h.client.request({ type: "submit", conversation: C, text: "/claude hi", route: "message" });
      await h.nth(isEvent("turn.finished"), n);
      const args = fake.calls("chat_claude")[n]!.args;
      return args.includes("--model") ? args[args.indexOf("--model") + 1] : null;
    };
    const set = (scope: "project" | "session", value: unknown) =>
      h.client.request({ type: "updateConfiguration", workspace: repo, configPath: null, scope, key: "claude.model", value });
    await ask(0);
    let v = await set("project", "haiku");
    expect(entry(v, "claude.model")).toMatchObject({ effective: "haiku", source: "project", session: null });
    expect(await ask(1)).toBe("haiku");
    v = await set("session", "opus");
    expect(entry(v, "claude.model")).toMatchObject({ effective: "opus", source: "session", project: { value: "haiku" } });
    expect(await ask(2)).toBe("opus");
    // The file changes again: the session's own value still wins.
    await set("project", "sonnet");
    expect(await ask(3)).toBe("opus");
    v = await h.client.request({ type: "clearConfiguration", workspace: repo, configPath: null, scope: "session", key: "claude.model" });
    expect(entry(v, "claude.model")).toMatchObject({ effective: "sonnet", source: "project", session: null });
    expect(await ask(4)).toBe("sonnet");
    // Reset to inherit: the key leaves the file, and the default (no --model) applies again.
    v = await h.client.request({ type: "clearConfiguration", workspace: repo, configPath: null, scope: "project", key: "claude.model" });
    expect(entry(v, "claude.model")).toMatchObject({ effective: null, source: "default", project: null });
    expect(await ask(5)).toBeNull();
  });

  it("has a team run going in a tab take a team saved in Settings: its members' next calls, and a line in the tab", async () => {
    fake.setScenario({
      team_pm_conversation: [{ output: teamPm.brief(brief()) }],
      team_plan: [{ output: teamPlan([task("T1")]) }],
      team_pm_plan_review: [{ output: teamPm.planReview(true) }],
      team_pm_reports: [{ output: teamPm.none("Progress.") }],
      team_pm_acceptance: [{ output: teamPm.acceptance() }],
      team_work: [{ output: teamWork(), write: { "app.txt": "fixed\n" }, sleep: 1500 }],
      team_tests: [{ output: teamTests(), write: { "test/qa.txt": "tests\n" } }],
      team_review: [{ output: teamReview("approve") }],
      team_check: [{ output: teamCheck("pass") }],
    });
    const { h } = await open({ overrides: { gates: [] } });
    // You approve what the PM asks (the brief, the plan, the result) with its first option.
    const answered = new Set<string>();
    const approving = (async () => {
      for (;;) {
        const m = await h.waitFor((x) => x.kind === "event" &&
          (x.event.type === "team.finished" || (x.event.type === "clarification.requested" && !answered.has(x.event.request.id))), 60_000);
        if (m.kind !== "event" || m.event.type !== "clarification.requested") return;
        const r = m.event.request;
        answered.add(r.id);
        await h.client.request({
          type: "clarificationAnswer", conversation: C, requestId: r.id, callId: r.callId,
          reply: { kind: "answered", answers: r.questions.map((q) => ({ questionId: q.id, optionIds: q.options.length ? [q.options[0]!.id] : [], otherText: q.options.length ? null : "ok" })) },
        });
      }
    })();
    await h.client.request({ type: "submit", conversation: C, text: "/team Make app.txt fixed", route: "message" });
    await h.waitFor(isEvent("team.member", (e) => e.member === "dev-1" && e.job === "work"));
    // Settings → Team saved the PM on another model; the host has the worker read the files again.
    const members = testConfig(fake).team.members.map((e) => (e.role === "pm" ? { ...e, model: "gpt-next" } : e));
    writeWorkspaceConfig(repo, fake, { gates: [], team: { members } });
    await h.client.request({ type: "syncConfiguration", workspace: repo, configPath: null });
    await h.waitFor((m) => m.kind === "ui" && m.conversation === C && m.update.type === "info" &&
      m.update.text === "This team run takes the new configuration from each member's next call: pm: model the CLI's default → gpt-next.");
    await approving;
    expect(h.events().find((e) => e.type === "team.finished")).toMatchObject({ outcome: "done" });
    const args = fake.calls("team_pm_acceptance").at(-1)!.args;
    expect(args[args.indexOf("--model") + 1]).toBe("gpt-next");
  });
});

describe("vscode worker: what its agents inherit", () => {
  it("keeps its IPC channel's variables (and Electron's run-as-Node switch) from the agents it starts", async () => {
    fake.setScenario({ chat_claude: [{ answer: "hi" }] });
    const { h } = await open();
    await h.client.request({ type: "submit", conversation: C, text: "/claude hello", route: "message" });
    await h.waitFor(isEvent("turn.finished"));
    expect(fake.calls("chat_claude")).toHaveLength(1);
    expect(fake.calls("chat_claude")[0]!.leaked).toBeUndefined();
  });
});
