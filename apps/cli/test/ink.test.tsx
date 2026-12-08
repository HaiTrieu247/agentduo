import { Box } from "ink";
import { render } from "ink-testing-library";
import { describe, expect, it, vi } from "vitest";
import { rankPaths, type PathEntry } from "@agentduo/engine/inputs/mention-text";
import type { AgentUsage } from "@agentduo/engine/system/usage";
import { EventBus, type Activity, type DuoEvent, type HistoryEntry, type PermissionAnswer, type PermissionRequest, type Phase, type Role } from "@agentduo/engine/events";
import { App } from "../src/ui/ink/App.js";
import { ChatApp, ChatChannel } from "../src/ui/ink/ChatApp.js";
import { HumanReviewPrompt } from "../src/ui/ink/HumanReviewPrompt.js";
import { PermissionPrompt } from "../src/ui/ink/PermissionPrompt.js";
import { QuestionPrompt } from "../src/ui/ink/QuestionPrompt.js";
import { parseQuestions, type ClarificationAnswer, type ClarificationRequest } from "@agentduo/engine/clarification/clarification";
import type { QuestionReply } from "../src/ui/ink/session.js";
import { StaticItemView } from "../src/ui/ink/App.js";
import { StepBlock } from "../src/ui/ink/StepBlock.js";
import { initialView, reduce, type StepView, type ViewState } from "../src/ui/ink/store.js";
import { TeamFooter } from "../src/ui/ink/LiveFooter.js";
import type { TeamTaskView } from "@agentduo/engine/team/model";

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
/**
 * Sends keys until `check` passes. Ink listens for keys from an effect that may run after the frame is drawn, so on a
 * busy machine keys sent to a prompt or panel just shown can come before it and are lost. A key that was handled makes
 * `check` pass, and then nothing more is sent.
 */
const pressUntil = (send: () => void, check: () => void) => vi.waitFor(() => {
  try {
    check();
  } catch (e) {
    send();
    throw e;
  }
}, { timeout: 3000, interval: 50 });
const phase = (p: Phase, role: Role, agent: "codex" | "claude", round = 1): DuoEvent =>
  ({ type: "phase.started", step: 1, phase: p, round, role, agent, planning: { round: 1, limit: 4 }, impl: { round, limit: 5 } });
const act = (id: string, label: string, status: Activity["status"], extra: Partial<Activity> = {}): DuoEvent =>
  ({ type: "agent.activity", role: "implementer", agent: "claude", activity: { id, kind: "edit", label, status, ...extra } });
const entry = (p: Phase, status: string, summary: string, kind: HistoryEntry["kind"] = "ok"): HistoryEntry =>
  ({ step: 1, phase: p, round: 1, agent: "Claude", status, summary, kind, at: "x", artifact: null });
const review = { reason: "max_review_rounds", message: "not approved after 5 rounds", fromPhase: "CODE_REVIEW" as const,
  resumePhase: "IMPLEMENT" as const, details: ["F3 [high] src/auth.ts:42"], at: "x" };
const play = (events: DuoEvent[], s: ViewState = initialView("0.1.0")) => events.reduce((acc, event) => reduce(acc, { type: "event", event, now: 0 }), s);
const lastStep = (s: ViewState): StepView => {
  const item = s.items.at(-1)!;
  if (item.kind !== "step") throw new Error("last item is not a step");
  return item.step;
};
const noop = () => undefined;
const ask = (id: string, rules = ["Bash(npm test:*)"]): PermissionRequest =>
  ({ id, tool: "Bash", label: "Bash  npm test", description: "Run the test suite", blockedPath: null, rules });
const requested = (request: PermissionRequest): DuoEvent => ({ type: "permission.requested", role: "implementer", agent: "claude", request });
const answered = (id: string, answer: PermissionAnswer): DuoEvent => ({ type: "permission.answered", role: "implementer", agent: "claude", id, answer });
const usageOf = (percent: number): AgentUsage => ({
  account: "subscription", email: null, groups: [{ title: null, limits: [{ label: "Current session", usedPercent: percent, resets: "Resets Oct 29 at 3pm (Asia/Saigon)" }] }], notes: [], details: null,
});

describe("view reducer", () => {
  it("collects activities into the current step and finalizes it", () => {
    const s = play([
      { type: "run.started", runId: "r1", task: "t", repo: "/repo", runDir: "/d" },
      phase("IMPLEMENT", "implementer", "claude"),
      act("a", "Edit  src/x.ts", "running"),
      act("a", "Edit  src/x.ts", "ok", { added: 4, removed: 0 }),
      { type: "agent.usage", agent: "claude", costUsd: 0.2 },
      { type: "message", message: { from: "claude", to: "codex", kind: "implementation", headline: "completed · 1 file(s) changed", items: [] } },
      { type: "step.completed", entry: entry("IMPLEMENT", "completed", "1 file(s) changed"), durationSec: 12, costUsd: 0.2 },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(["header", "step"]);
    expect(lastStep(s).activities).toEqual([{ id: "a", kind: "edit", label: "Edit  src/x.ts", status: "ok", added: 4, removed: 0 }]);
    expect(s.totals.costUsd).toBeCloseTo(0.2);
    expect([s.current, s.reached]).toEqual([null, ["IMPLEMENT"]]);
  });

  it("tracks human review and clears it on a decision", () => {
    let s = play([{ type: "human.required", runId: "r1", review }]);
    expect(s.humanReview?.reason).toBe("max_review_rounds");
    s = play([
      { type: "message", message: { from: "human", to: "orchestrator", kind: "decision", headline: "resume", items: [] } },
      { type: "step.completed", entry: { ...entry("HUMAN_REVIEW", "resume", "after max_review_rounds", "info"), agent: "human", round: 3 }, durationSec: 0 },
    ], s);
    expect(s.humanReview).toBeNull();
    const step = lastStep(s);
    expect([step.phase, step.round, step.agent]).toEqual(["HUMAN_REVIEW", 3, "human"]);
  });
});

describe("view reducer additions", () => {
  it("shows retries as activities and keeps the review details when a decision is deferred", () => {
    const s = play([
      phase("PLAN", "planner", "codex"),
      { type: "agent.retry", role: "planner", agent: "codex", attempt: 2, max: 2, reason: "output is not valid JSON\nmore" },
    ]);
    expect(s.current!.activities.map((a) => a.label)).toEqual(["↻ retry 2/2: output is not valid JSON"]);
    const deferred = play([
      { type: "human.required", runId: "r1", review },
      { type: "run.finished", runId: "r1", phase: "HUMAN_REVIEW", reportPath: "/r", exitCode: 2 },
    ]);
    expect(deferred.items.map((i) => i.kind)).toEqual(["review", "finish"]);
  });
});

describe("a team run in the view", () => {
  const members = [
    { name: "pm", role: "pm", kind: "pm", level: "senior", backend: "codex" },
    { name: "techlead", role: "techlead", kind: "lead", level: "senior", backend: "codex" },
    { name: "dev-1", role: "dev", kind: "worker", level: "senior", backend: "claude" },
  ] as const;
  const started: DuoEvent = { type: "team.started", runId: "t1", request: "Add sub", runDir: "/d", members: members.map((m) => ({ ...m })) };
  const task: TeamTaskView = { id: "T1", title: "sub()", status: "coding", assignee: "dev-1", testers: ["qa-1"], attempt: 1, dependsOn: [] };

  it("prints what the PM says and the documents it shows, but not your own words twice", () => {
    const s = play([
      started,
      { type: "team.message", runId: "t1", from: "user", text: "Add sub", seq: 1 },
      { type: "team.message", runId: "t1", from: "pm", text: "Here is what I understood.", seq: 2 },
      { type: "team.document", runId: "t1", kind: "brief", title: "Brief v1: Add sub", text: "- AC1: sub works" },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(["info", "pm", "artifact"]);
    const frame = render(<StaticItemView item={s.items[1]!} />).lastFrame()!;
    expect(frame).toContain("PM");
    expect(frame).toContain("Here is what I understood.");
  });

  it("shows each member at work in the footer, with its task and latest activity", () => {
    const s = play([
      started,
      { type: "team.phase", runId: "t1", phase: "EXECUTION" },
      { type: "team.task", task },
      { type: "team.member", member: "dev-1", state: "busy", job: "work", task: "T1" },
      { type: "team.activity", member: "dev-1", task: "T1", agent: "claude", activity: { id: "a", kind: "edit", label: "Edit  src/sub.ts", status: "ok" } },
    ]);
    expect(s.team?.phase).toBe("EXECUTION");
    const frame = render(<TeamFooter view={s} now={5000} frame={0} />).lastFrame()!;
    for (const text of ["TEAM", "execution", "0/1 task(s) merged", "dev-1", "senior", "coding T1", "Edit  src/sub.ts"]) expect(frame).toContain(text);
    const idle = play([{ type: "team.member", member: "dev-1", state: "idle", job: null, task: null }], s);
    expect(render(<TeamFooter view={idle} now={5000} frame={0} />).lastFrame()!).toContain("waiting for you");
  });

  it("names the PM as the one asking, and forgets the team once it is done", () => {
    const request = { id: "q1", source: "team", callId: "c", agent: "codex", teamRunId: "t1", member: "pm", at: "x",
      questions: [{ id: "decision", header: "Brief", question: "Approve?", multiSelect: false, options: [{ id: "approve", label: "Approve", description: "" }, { id: "change", label: "Ask for changes", description: "" }] }] } as ClarificationRequest;
    const s = play([started, { type: "clarification.requested", request }, { type: "clarification.answered", id: "q1", callId: "c", answers: [{ questionId: "decision", optionIds: ["approve"], otherText: null }] }]);
    expect(render(<StaticItemView item={s.items.at(-1)!} />).lastFrame()!).toContain("PM asked [Brief] — Brief: Approve");
    const done = play([{ type: "team.finished", runId: "t1", phase: "DONE", outcome: "done", summary: "in" }], s);
    expect(done.team).toBeNull();
  });
});

describe("Ink components", () => {
  it("renders a finished step block", () => {
    const s = play([
      phase("PLAN_REVIEW", "plan_reviewer", "claude"),
      { type: "agent.activity", role: "plan_reviewer", agent: "claude", activity: { id: "r", kind: "read", label: "Read  calc.py", status: "ok" } },
      { type: "message", message: { from: "claude", to: "codex", kind: "critique", headline: "approved · 2 suggestion(s)", items: ["[low] C1 add a negative test", "[low] C2 docstring"] } },
      { type: "step.completed", entry: entry("PLAN_REVIEW", "approved", "2 issue(s), 0 blocking"), durationSec: 48, costUsd: 0.17 },
    ]);
    const frame = render(<StepBlock step={lastStep(s)} />).lastFrame()!;
    for (const text of ["PLAN_REVIEW r1", "Claude (verifier · plan check)", "48s · $0.17", "Read  calc.py ✓", "Claude → Codex  approved · 2 suggestion(s)", "[low] C1 add a negative test"]) {
      expect(frame).toContain(text);
    }
  });

  it("truncates long lines in a narrow terminal", () => {
    const s = play([
      phase("IMPLEMENT", "implementer", "claude"),
      act("x", `Edit  ${"very/long/path/".repeat(10)}file.ts`, "ok"),
      { type: "step.completed", entry: entry("IMPLEMENT", "completed", "x".repeat(200), "warn"), durationSec: 1 },
    ]);
    const frame = render(<Box width={40}><StepBlock step={lastStep(s)} /></Box>).lastFrame()!;
    for (const line of frame.split("\n")) expect([...line].length).toBeLessThanOrEqual(40);
  });

  it("right-aligns the step header to the full width even when every line is short", () => {
    const s = play([
      phase("PLAN_REVIEW", "plan_reviewer", "claude"),
      { type: "message", message: { from: "claude", to: "codex", kind: "critique", headline: "approved", items: [] } },
      { type: "step.completed", entry: entry("PLAN_REVIEW", "approved", "0 issue(s)"), durationSec: 1, costUsd: 0.01 },
    ]);
    const header = render(<Box width={60}><StepBlock step={lastStep(s)} /></Box>).lastFrame()!.split("\n")[0]!;
    expect([...header].length).toBe(60);
    expect(header.endsWith("1s · $0.01")).toBe(true);
  });

  it("prints finished steps across the full terminal width", async () => {
    const bus = new EventBus();
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive={false} onStop={noop} onInterrupt={noop} onDecision={noop} views={() => []} readView={async () => null} />);
    bus.emit(phase("PLAN_REVIEW", "plan_reviewer", "claude"));
    bus.emit({ type: "message", message: { from: "claude", to: "codex", kind: "critique", headline: "approved", items: [] } });
    bus.emit({ type: "step.completed", entry: entry("PLAN_REVIEW", "approved", "0 issue(s)"), durationSec: 1, costUsd: 0.01 });
    await wait();
    const header = app.frames.join("\n").split("\n").find((l) => l.includes("PLAN_REVIEW r1"))!;
    expect(header.endsWith("1s · $0.01")).toBe(true);
    expect([...header].length).toBe(100);
    app.unmount();
  });

  it("ends with a line that says how the run finished and what to do next", async () => {
    const cases: Array<[DuoEvent, string[]]> = [
      [{ type: "run.finished", runId: "r1", phase: "DONE", reportPath: "/runs/r1/report.md", exitCode: 0, summary: "the review approved; no quality gates configured" },
        ["DONE the review approved; no quality gates configured. Report: /runs/r1/report.md"]],
      [{ type: "run.finished", runId: "r1", phase: "INTERRUPTED", reportPath: "/x", exitCode: 130 }, ["Stopped", "duo resume r1"]],
      [{ type: "run.finished", runId: "r1", phase: "HUMAN_REVIEW", reportPath: "/x", exitCode: 2 }, ["duo resume r1 --decision resume|revise|abort"]],
      [{ type: "run.finished", runId: "r1", phase: "ABORTED", reportPath: "/x", exitCode: 3 }, ["Aborted"]],
      // A run waiting on the implementer's blocker: a resume needs a note (or changed files).
      [{ type: "run.finished", runId: "r1", phase: "HUMAN_REVIEW", reportPath: "/x", exitCode: 2 }, ['duo resume r1 --decision resume --note "<what the']],
    ];
    for (const [i, [event, texts]] of cases.entries()) {
      const bus = new EventBus();
      const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive={false} onStop={noop} onInterrupt={noop} onDecision={noop} views={() => []} readView={async () => null} />);
      if (i === cases.length - 1) {
        bus.emit({ type: "human.required", runId: "r1", review: { reason: "implementer_blocked", message: "the implementer is blocked: API key needed", fromPhase: "IMPLEMENT", resumePhase: "IMPLEMENT", details: [], at: "x" } });
      }
      bus.emit(event);
      await wait();
      const output = app.frames.join("\n");
      for (const text of texts) expect(output, `${event.type === "run.finished" ? event.phase : ""}: ${text}`).toContain(text);
      app.unmount();
    }
  });

  it("shows the live footer with pipeline, agent, activities and cost", async () => {
    const bus = new EventBus();
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive={false} onStop={noop} onInterrupt={noop} onDecision={noop} views={() => []} readView={async () => null} />);
    bus.emit({ type: "run.started", runId: "r1", task: "t", repo: "/repo", runDir: "/d" });
    bus.emit(phase("PLAN", "planner", "codex"));
    bus.emit({ type: "step.completed", entry: entry("PLAN", "plan created", "v1"), durationSec: 3, tokens: 1234, backend: "codex" });
    bus.emit(phase("IMPLEMENT", "implementer", "claude", 2));
    bus.emit(act("a", "Bash  npm test", "running"));
    bus.emit({ type: "agent.usage", agent: "claude", costUsd: 0.41 });
    await wait();
    const frame = app.lastFrame()!;
    // Each CLI's part named, Claude first, the running call's included.
    for (const text of ["PLAN ✓", "IMPLEMENT ● r2", "plan 1/4 · fix 2/5", "Claude (builder · implement)", "Bash  npm test", "Claude $0.41 · Codex 1k tok"]) expect(frame).toContain(text);
    app.unmount();
  });

  it("queues permission prompts and keeps each answer in scrollback", () => {
    let s = play([requested(ask("p1")), requested(ask("p2"))]);
    expect(s.permissions.map((x) => x.request.id)).toEqual(["p1", "p2"]);
    s = play([answered("p1", { decision: "always" })], s);
    expect(s.permissions.map((x) => x.request.id)).toEqual(["p2"]);
    expect(s.items.at(-1)).toMatchObject({ kind: "permission", label: "Bash  npm test", answer: { decision: "always" }, rules: ["Bash(npm test:*)"] });
    s = play([{ type: "run.finished", runId: "r1", phase: "INTERRUPTED", reportPath: "/r", exitCode: 130 }], s);
    expect(s.permissions).toEqual([]);
  });

  it("asks for permission with once, always (with the rule) and deny, optionally with a message", async () => {
    const answers: unknown[] = [];
    const ui = render(<PermissionPrompt ask={{ role: "implementer", agent: "claude", request: { ...ask("p1"), blockedPath: "build/out.js" } }} onAnswer={(a) => answers.push(a)} />);
    const frame = ui.lastFrame()!;
    for (const text of ["Claude (builder · implement) asks to use Bash", "Bash  npm test", "Run the test suite", "build/out.js", "❯ Allow once",
      "Always allow Bash(npm test:*)", ".claude/settings.local.json", "Deny", "Deny with a message"]) expect(frame).toContain(text);
    await wait();
    ui.stdin.write("\u001B[B");
    await wait();
    ui.stdin.write("\r");
    await wait();
    expect(answers).toEqual([{ decision: "always" }]);
    const quiet = render(<PermissionPrompt ask={{ role: "plan_reviewer", agent: "claude", request: ask("p2", []) }} onAnswer={(a) => answers.push(a)} />);
    expect(quiet.lastFrame()).not.toContain("Always allow");
    await wait();
    for (const key of ["\u001B[B", "\u001B[B", "\r"]) {
      quiet.stdin.write(key);
      await wait();
    }
    quiet.stdin.write("use the npm script");
    await wait();
    quiet.stdin.write("\r");
    await wait();
    expect(answers.at(-1)).toEqual({ decision: "deny", message: "use the npm script" });
  });

  it("shows the oldest pending permission prompt and passes the answer on", async () => {
    const bus = new EventBus();
    const given: Array<[string, PermissionAnswer]> = [];
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive onStop={noop} onInterrupt={noop} onDecision={noop}
      onPermission={(id, a) => given.push([id, a])} views={() => []} readView={async () => null} />);
    bus.emit(phase("IMPLEMENT", "implementer", "claude"));
    bus.emit(requested(ask("p1")));
    bus.emit(requested({ ...ask("p2"), label: "Bash  rm -rf build" }));
    await wait();
    expect(app.lastFrame()).toContain("Bash  npm test");
    expect(app.lastFrame()).not.toContain("rm -rf build");
    await pressUntil(() => app.stdin.write("\r"), () => expect(given).toEqual([["p1", { decision: "once" }]]));
    app.unmount();
  });

  it("chat: sends what you type on Enter, shows your lines and agentduo's, and Esc stops a running step", async () => {
    const bus = new EventBus();
    const channel = new ChatChannel();
    const sent: string[] = [];
    let escapes = 0;
    let ctrlC = 0;
    const app = render(<ChatApp bus={bus} channel={channel} version="0.2.0" workspace="/ws" verbose={false} onSubmit={(text) => sent.push(text)}
      onEscape={() => { escapes += 1; }} onCtrlC={() => { ctrlC += 1; }} onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} />);
    await wait();
    expect(app.lastFrame()).toContain("agentduo 0.2.0 · chat");
    expect(app.lastFrame()).toContain("Ask Codex");
    app.stdin.write("Add JWT auth");
    await wait();
    expect(app.lastFrame()).toContain("› Add JWT auth");
    app.stdin.write("\r");
    await wait();
    expect(sent).toEqual(["Add JWT auth"]);
    channel.user("Add JWT auth");
    channel.status("running");
    bus.emit({ type: "run.started", runId: "r1", task: "Add JWT auth", repo: "/ws", runDir: "/d" });
    bus.emit(phase("PLAN", "planner", "codex"));
    await wait();
    const running = app.lastFrame()!;
    for (const text of ["› Add JWT auth", "── run r1 ──", "Codex (builder · plan)", "next step", "Esc stops"]) expect(running).toContain(text);
    app.stdin.write("\u001B");
    await wait();
    expect(escapes).toBe(1);
    channel.info("Stopped PLAN. Type what to change");
    channel.status("paused");
    await wait();
    expect(app.lastFrame()).toContain("Stopped PLAN. Type what to change");
    app.stdin.write("\u0003");
    await wait();
    expect(ctrlC).toBe(1);
    app.unmount();
  });

  it("chat: shows what was said in a conversation it opens (or another window said), and gives back a line that could not be sent", async () => {
    const channel = new ChatChannel();
    const sent: string[] = [];
    const app = render(<ChatApp bus={new EventBus()} channel={channel} version="0.2.0" workspace="/ws" verbose={false} onSubmit={(text) => sent.push(text)}
      onEscape={noop} onCtrlC={noop} onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} />);
    channel.history([
      { id: "c-t1", backend: "codex", question: "Asked in VS Code", answer: "Codex answered there" },
      { id: "c-d1-1", backend: "codex", question: "Which queue?", answer: "Postgres, as agreed", discussedWith: "claude" },
    ], [{ task: "Fix the queue", outcome: "done; files: queue.ts", runId: "r1" }]);
    await wait();
    const frame = app.lastFrame()!;
    for (const text of ["› Asked in VS Code", "Codex answered there", "› /discuss Which queue?", "Postgres, as agreed", "Pipeline task «Fix the queue»: done; files: queue.ts"]) {
      expect(frame).toContain(text);
    }
    channel.restore("/claude Try again");
    await wait();
    expect(app.lastFrame()).toContain("› /claude Try again");
    app.stdin.write("\r");
    await wait();
    expect(sent).toEqual(["/claude Try again"]);
    app.unmount();
  });

  it("chat: Shift+Tab switches Claude's permission mode, which the hint line shows by Claude Code's name", async () => {
    const channel = new ChatChannel();
    let cycles = 0;
    const app = render(<ChatApp bus={new EventBus()} channel={channel} version="0.3.0" workspace="/ws" verbose={false} onSubmit={noop} onEscape={noop}
      onCtrlC={noop} onCycleMode={() => { cycles += 1; }} onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} />);
    channel.mode("manual");
    await wait();
    expect(app.lastFrame()).toContain("mode: Manual (Shift+Tab)");
    app.stdin.write("\u001B[Z");
    await wait();
    expect(cycles).toBe(1);
    channel.mode("acceptEdits");
    await wait();
    expect(app.lastFrame()).toContain("mode: Edit automatically (Shift+Tab)");
    app.unmount();
  });

  it("chat: an @ lists the workspace's paths for what follows it; Tab opens a folder, Enter puts a path in", async () => {
    const entries: PathEntry[] = [{ path: "docs/", kind: "folder" }, { path: "docs/guide.md", kind: "file" }, { path: "README.md", kind: "file" }];
    const asked: string[] = [];
    const findFiles = async (query: string) => {
      asked.push(query);
      return rankPaths(query, entries);
    };
    const sent: string[] = [];
    const app = render(<ChatApp bus={new EventBus()} channel={new ChatChannel()} version="0.2.0" workspace="/ws" verbose={false} onSubmit={(text) => sent.push(text)}
      onEscape={noop} onCtrlC={noop} onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} findFiles={findFiles} />);
    await wait();
    expect(app.lastFrame()).toContain("@ to tag files");
    app.stdin.write("read @");
    await vi.waitFor(() => expect(app.lastFrame()).toMatch(/❯ docs\/[\s\S]*README\.md/));
    expect(app.lastFrame()).toContain("Tab opens a folder");
    app.stdin.write("do");
    await vi.waitFor(() => expect(asked.at(-1)).toBe("do"));
    app.stdin.write("\t");
    await vi.waitFor(() => expect(app.lastFrame()).toContain("› read @docs/"));
    await vi.waitFor(() => expect(app.lastFrame()).toContain("❯ docs/guide.md"));
    app.stdin.write("\r");
    await vi.waitFor(() => expect(app.lastFrame()).toContain("› read @docs/guide.md "));
    expect(sent).toEqual([]);
    expect(app.lastFrame()).not.toContain("❯");
    app.stdin.write("now\r");
    await vi.waitFor(() => expect(sent).toEqual(["read @docs/guide.md now"]));
    app.unmount();
  });

  it("chat: a pasted line that ends with Enter is sent, and pasted line breaks stay in the message", async () => {
    const sent: string[] = [];
    const app = render(<ChatApp bus={new EventBus()} channel={new ChatChannel()} version="0.2.0" workspace="/ws" verbose={false} onSubmit={(text) => sent.push(text)}
      onEscape={noop} onCtrlC={noop} onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} />);
    await wait();
    app.stdin.write("Add JWT auth\r");
    await wait();
    app.stdin.write("line one\rline two");
    await wait();
    app.stdin.write("\r");
    await wait();
    expect(sent).toEqual(["Add JWT auth", "line one\nline two"]);
    app.unmount();
  });

  it("chat: /usage opens a panel in place of the input, with a bar per limit; r refreshes, Esc only closes it", async () => {
    const bus = new EventBus();
    const channel = new ChatChannel();
    let escapes = 0;
    let refreshes = 0;
    const app = render(<ChatApp bus={bus} channel={channel} version="0.2.0" workspace="/ws" verbose={false} onSubmit={noop} onEscape={() => { escapes += 1; }}
      onCtrlC={noop} onUsageRefresh={() => { refreshes += 1; }} onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} />);
    channel.status("answering");
    channel.usage({ id: 1, claude: { status: "loading" }, codex: { status: "loading" } });
    await wait();
    expect(app.lastFrame()).toContain("Usage");
    expect(app.lastFrame()).toContain("loading…");
    expect(app.lastFrame()).not.toContain("is answering…"); // the input line's placeholder
    channel.usage({ id: 1, claude: { status: "ready", usage: usageOf(46) }, codex: { status: "error", error: "Codex is not signed in: run codex login" } });
    await wait();
    const frame = app.lastFrame()!;
    for (const text of ["Claude Code · subscription", "Current session", `${"█".repeat(18)}${"░".repeat(22)}  46% used`, "Resets Oct 29 at 3pm", "Codex is not signed in", "r refresh · Esc close"]) {
      expect(frame).toContain(text);
    }
    await pressUntil(() => app.stdin.write("r"), () => expect(refreshes).toBe(1));
    app.stdin.write("\u001B");
    await wait();
    expect(escapes).toBe(0);
    expect(app.lastFrame()).not.toContain("Current session");
    expect(app.lastFrame()).toContain("is answering…");
    // What was still on its way for the closed report stays closed; a new /usage opens it again.
    channel.usage({ id: 1, claude: { status: "ready", usage: usageOf(46) }, codex: { status: "loading" } });
    await wait();
    expect(app.lastFrame()).not.toContain("Current session");
    channel.usage({ id: 2, claude: { status: "loading" }, codex: { status: "loading" } });
    await wait();
    expect(app.lastFrame()).toContain("loading…");
    app.unmount();
  });

  it("chat: the usage panel keeps the blank lines Claude prints between its blocks", async () => {
    const channel = new ChatChannel();
    const app = render(<ChatApp bus={new EventBus()} channel={channel} version="0.2.0" workspace="/ws" verbose={false} onSubmit={noop} onEscape={noop} onCtrlC={noop}
      onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} />);
    const usage = { ...usageOf(10), details: { title: "What's contributing to your limits usage?", lines: ["Last 24h · 546 requests", "", "Last 7d · 2636 requests"] } };
    channel.usage({ id: 1, claude: { status: "ready", usage }, codex: { status: "loading" } });
    await wait();
    const lines = app.lastFrame()!.split("\n");
    const at = (text: string) => lines.findIndex((l) => l.includes(text));
    expect(at("Last 7d") - at("Last 24h")).toBe(2);
    app.unmount();
  });

  it("chat: a usage panel taller than the terminal scrolls with ↑↓, and a permission prompt goes before it", async () => {
    const bus = new EventBus();
    const channel = new ChatChannel();
    const app = render(<ChatApp bus={bus} channel={channel} version="0.2.0" workspace="/ws" verbose={false} onSubmit={noop} onEscape={noop} onCtrlC={noop}
      onDecision={noop} onPermission={noop} views={() => []} readView={async () => null} />);
    const usage = { ...usageOf(10), details: { title: "What's contributing to your limits usage?", lines: Array.from({ length: 60 }, (_, i) => `detail line ${i + 1}`) } };
    channel.usage({ id: 1, claude: { status: "ready", usage }, codex: { status: "loading" } });
    await wait();
    expect(app.lastFrame()).toContain("Claude Code · subscription");
    expect(app.lastFrame()).not.toContain("detail line 60");
    expect(app.lastFrame()).toMatch(/↑↓ scroll/);
    // More ↓ than lines: the panel stops at its last one.
    await pressUntil(() => {
      for (let i = 0; i < 80; i++) app.stdin.write("\u001B[B");
    }, () => expect(app.lastFrame()).toContain("detail line 60"));
    expect(app.lastFrame()).not.toContain("Claude Code · subscription");
    bus.emit(requested(ask("p1")));
    await wait();
    expect(app.lastFrame()).toContain("asks to use Bash");
    expect(app.lastFrame()).not.toContain("detail line 60");
    bus.emit(answered("p1", { decision: "once" }));
    await wait();
    expect(app.lastFrame()).toContain("detail line 60");
    app.unmount();
  });

  it("chat: a permission prompt or a decision takes the place of the input line", async () => {
    const bus = new EventBus();
    const given: string[] = [];
    const app = render(<ChatApp bus={bus} channel={new ChatChannel()} version="0.2.0" workspace="/ws" verbose={false} onSubmit={noop} onEscape={noop} onCtrlC={noop}
      onDecision={noop} onPermission={(id) => given.push(id)} views={() => []} readView={async () => null} />);
    bus.emit(requested(ask("p1")));
    await wait();
    expect(app.lastFrame()).toContain("asks to use Bash");
    expect(app.lastFrame()).not.toContain("Type a task…"); // the input line's placeholder
    await pressUntil(() => app.stdin.write("\r"), () => expect(given).toEqual(["p1"]));
    bus.emit(answered("p1", { decision: "once" }));
    bus.emit({ type: "human.required", runId: "r1", review });
    await wait();
    expect(app.lastFrame()).toContain("Your decision is needed");
    app.unmount();
  });

  it("lets the user pick a decision and type a note", async () => {
    const decisions: unknown[] = [];
    const ui = render(<HumanReviewPrompt review={review} views={["plan"]} onDecision={(d) => decisions.push(d)} onView={noop} />);
    expect(ui.lastFrame()).toContain("❯ Resume");
    await wait();
    ui.stdin.write("\u001B[B");
    await wait();
    expect(ui.lastFrame()).toContain("❯ Revise");
    ui.stdin.write("\r");
    await wait();
    ui.stdin.write("use redis");
    await wait();
    expect(ui.lastFrame()).toContain("use redis");
    ui.stdin.write("\r");
    await wait();
    expect(decisions).toEqual([{ decision: "revise", note: "use redis" }]);
  });

  it("offers artifact views and deferring", async () => {
    const views: string[] = [];
    const decisions: unknown[] = [];
    const ui = render(<HumanReviewPrompt review={review} views={["plan", "review"]} onDecision={(d) => decisions.push(d)} onView={(k) => views.push(k)} />);
    expect(ui.lastFrame()).toContain("View final plan");
    await wait();
    for (const key of ["\u001B[B", "\u001B[B", "\r"]) {
      ui.stdin.write(key);
      await wait();
    }
    expect(views).toEqual(["plan"]);
    for (const key of ["\u001B[A", "\u001B[A", "\u001B[A", "\r"]) {
      ui.stdin.write(key);
      await wait();
    }
    expect(decisions).toEqual(["defer"]);
  });

  it("prints the review reason and details when nobody can answer", async () => {
    const bus = new EventBus();
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive={false} onStop={noop} onInterrupt={noop} onDecision={noop} views={() => []} readView={async () => null} />);
    bus.emit({ type: "human.required", runId: "r1", review });
    bus.emit({ type: "run.finished", runId: "r1", phase: "HUMAN_REVIEW", reportPath: "/r", exitCode: 2 });
    await wait();
    const output = app.frames.join("\n");
    for (const s of ["max_review_rounds", "not approved after 5 rounds", "F3 [high] src/auth.ts:42", "duo resume r1 --decision"]) expect(output).toContain(s);
    app.unmount();
  });

  it("treats Ctrl-C at the decision prompt as 'decide later'", async () => {
    const decisions: unknown[] = [];
    let interrupts = 0;
    const bus = new EventBus();
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive onStop={noop} onInterrupt={() => { interrupts += 1; }}
      onDecision={(d) => decisions.push(d)} views={() => []} readView={async () => null} />);
    bus.emit({ type: "human.required", runId: "r1", review });
    await wait();
    app.stdin.write("\u0003");
    await wait();
    expect([decisions, interrupts]).toEqual([["defer"], 0]);
    app.unmount();
  });

  it("reports when the finish line has rendered", async () => {
    let settled = 0;
    const bus = new EventBus();
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive={false} onStop={noop} onInterrupt={noop} onDecision={noop}
      views={() => []} readView={async () => null} onSettled={() => { settled += 1; }} />);
    await wait();
    expect(settled).toBe(0);
    bus.emit({ type: "run.finished", runId: "r1", phase: "DONE", reportPath: "/r", exitCode: 0 });
    await wait();
    expect(settled).toBe(1);
    app.unmount();
  });

  it("handles q when interactive", async () => {
    let stops = 0;
    const bus = new EventBus();
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive onStop={() => { stops += 1; }} onInterrupt={noop} onDecision={noop} views={() => []} readView={async () => null} />);
    bus.emit(phase("PLAN", "planner", "codex"));
    await wait();
    app.stdin.write("q");
    await wait();
    expect(stops).toBe(1);
    expect(app.lastFrame()).toContain("stopping after this step");
    app.unmount();
  });

  it("chat: a discussion shows each turn by its step and verdict, then the final answer whole", () => {
    const model = { backend: "codex", requested: null, configured: null, resolved: "gpt-x", source: "doctor", isDefault: true, status: "resolved", reason: null } as const;
    const started = (id: string, backend: "codex" | "claude", step: "answer" | "critique", round: number): DuoEvent =>
      ({ type: "turn.started", conversationId: "c", turnId: id, backend, question: "Q?", model: { ...model, backend }, discussion: { id: "d", step, round } });
    const finished = (id: string, backend: "codex" | "claude", step: "answer" | "critique", round: number, answer: string, verdict?: "agree"): DuoEvent =>
      ({ type: "turn.finished", conversationId: "c", turnId: id, backend, status: "success", answer, error: null, model: { ...model, backend }, durationSec: 2, logDir: "/l", discussion: { id: "d", step, round, ...(verdict ? { verdict } : {}) } });
    let s = play([{ type: "discussion.started", conversationId: "c", discussionId: "d", question: "Q?", answerer: "codex", critic: "claude", maxRounds: 3 }, started("t1", "codex", "answer", 1)],
      initialView("0.1.0", false, { workspace: "/repo" }));
    expect(s.discussion).toMatchObject({ answerer: "codex", critic: "claude", maxRounds: 3 });
    expect(s.turn?.discussion).toMatchObject({ step: "answer", round: 1 });
    s = play([finished("t1", "codex", "answer", 1, "Use Postgres."), started("t2", "claude", "critique", 1), finished("t2", "claude", "critique", 1, "Right.", "agree"),
      { type: "discussion.finished", conversationId: "c", discussionId: "d", status: "agreed", answerer: "codex", critic: "claude", rounds: 1, answer: "Use Postgres.", error: null, durationSec: 4, costUsd: 0.2, logDir: "/l" }], s);
    expect(s.discussion).toBeNull();
    const frames = s.items.filter((i) => i.kind === "answer" || i.kind === "discussion").map((item) => render(<StaticItemView item={item} />).lastFrame() ?? "");
    expect(frames).toHaveLength(3);
    expect(frames[1]).toContain("review of version 1");
    expect(frames[1]).toContain("AGREE");
    expect(frames[2]).toContain("Discussion: Claude agreed after 1 review");
    expect(frames[2]).toContain("Use Postgres.");
    // The turns' usage counts once: the discussion's total is not added again.
    expect(s.totals.costUsd).toBe(0);
  });

  it("chat: a discussion's synthesis is a turn of its own, and its final answer is Codex's, whoever answered", () => {
    const model = { backend: "codex", requested: null, configured: null, resolved: "gpt-x", source: "doctor", isDefault: true, status: "resolved", reason: null } as const;
    type Step = "answer" | "critique" | "synthesis";
    const started = (id: string, backend: "codex" | "claude", step: Step, round: number): DuoEvent =>
      ({ type: "turn.started", conversationId: "c", turnId: id, backend, question: "Q?", model: { ...model, backend }, discussion: { id: "d", step, round } });
    const finished = (id: string, backend: "codex" | "claude", step: Step, round: number, answer: string, costUsd: number, verdict?: "agree"): DuoEvent =>
      ({ type: "turn.finished", conversationId: "c", turnId: id, backend, status: "success", answer, error: null, model: { ...model, backend }, durationSec: 2, costUsd, logDir: "/l", discussion: { id: "d", step, round, ...(verdict ? { verdict } : {}) } });
    const long = Array.from({ length: 12 }, (_, i) => `synthesis line ${i + 1}`).join("\n");
    let s = play([
      { type: "discussion.started", conversationId: "c", discussionId: "d", question: "Q?", answerer: "claude", critic: "codex", maxRounds: 3 },
      started("t1", "claude", "answer", 1), finished("t1", "claude", "answer", 1, "Use Postgres.", 0.1),
      started("t2", "codex", "critique", 1), finished("t2", "codex", "critique", 1, "Right.", 0.1, "agree"),
      started("t3", "codex", "synthesis", 1),
    ], initialView("0.1.0", false, { workspace: "/repo" }));
    expect(s.turn?.discussion).toMatchObject({ step: "synthesis", round: 1 });
    s = play([finished("t3", "codex", "synthesis", 1, long, 0.1), {
      type: "discussion.finished", conversationId: "c", discussionId: "d", status: "agreed", answerer: "claude", critic: "codex", rounds: 1, answer: long, answerBackend: "codex",
      error: null, durationSec: 6, costUsd: 0.3, logDir: "/l",
    }], s);
    const frames = s.items.filter((i) => i.kind === "answer" || i.kind === "discussion").map((item) => render(<StaticItemView item={item} />).lastFrame() ?? "");
    expect(frames).toHaveLength(4);
    expect(frames[2]).toContain("Codex");
    expect(frames[2]).toContain("final answer (synthesis)");
    expect(frames[2]).not.toContain("synthesis line 9"); // the turn shows its first lines…
    expect(frames[3]).toContain("Discussion: Codex agreed after 1 review");
    expect(frames[3]).toContain("◎ Final answer · Codex");
    expect(frames[3]).toContain("synthesis line 12"); // …the final answer all of them
    expect(s.totals.costUsd).toBeCloseTo(0.3);

    // A discussion that names no author (one from before synthesis) is its answerer's.
    const old = play([{
      type: "discussion.finished", conversationId: "c", discussionId: "e", status: "disputed", answerer: "claude", critic: "codex", rounds: 3, answer: "Old final.", error: null,
      durationSec: 1, logDir: "/l",
    }], initialView("0.1.0", false, { workspace: "/repo" }));
    expect(render(<StaticItemView item={old.items.at(-1)!} />).lastFrame()).toContain("✻ Final answer · Claude");
  });
});


describe("questions from the agents", () => {
  const parsed = parseQuestions([
    { question: "Which database?", header: "Database", multiSelect: false, options: [{ label: "SQLite", description: "one file, no server" }, { label: "Postgres", description: "a server for concurrent writers" }] },
    { question: "Which targets?", header: "Targets", multiSelect: true, options: [{ label: "web", description: "the browser" }, { label: "cli", description: "the terminal" }] },
  ]);
  const questions = "questions" in parsed ? parsed.questions : [];
  const asking = (source: "planner" | "claude" = "claude", id = "clq-1"): ClarificationRequest => ({
    id, source, callId: "call-1", agent: "claude", role: "implementer", questions, at: "t",
  });
  const DOWN = "\u001B[B";
  const RIGHT = "\u001B[C";
  const key = async (ui: { stdin: { write(s: string): void } }, ...keys: string[]) => {
    for (const k of keys) {
      ui.stdin.write(k);
      await wait();
    }
  };

  it("keeps the waiting questions in the view, one request once, and moves each to the scrollback with its outcome", () => {
    const req = asking();
    let s = play([{ type: "clarification.requested", request: req }, { type: "clarification.requested", request: req }]);
    expect(s.questions.map((q) => q.id)).toEqual(["clq-1"]);
    s = play([{ type: "clarification.answered", id: "clq-1", callId: "call-1", answers: [
      { questionId: "q1", optionIds: ["q1o2"], otherText: null }, { questionId: "q2", optionIds: ["q2o1"], otherText: "and the docs" }] }], s);
    expect(s.questions).toEqual([]);
    expect(s.items.at(-1)).toMatchObject({ kind: "question", status: "answered", text: "Database: Postgres; Targets: web, and the docs" });
    // An answer for a request that does not wait changes nothing; neither does a second close.
    const after = play([{ type: "clarification.answered", id: "clq-1", callId: "call-1", answers: [] }, { type: "clarification.closed", id: "clq-1", callId: "call-1", status: "cancelled" }], s);
    expect(after.items).toHaveLength(s.items.length);
    s = play([{ type: "clarification.requested", request: asking("claude", "clq-2") }, { type: "clarification.closed", id: "clq-2", callId: "call-1", status: "interrupted" }], s);
    expect(s.items.at(-1)).toMatchObject({ kind: "question", status: "interrupted", text: "interrupted before it was answered" });
    s = play([{ type: "clarification.requested", request: asking("claude", "clq-3") }, { type: "run.finished", runId: "r", phase: "INTERRUPTED", reportPath: "/r", exitCode: 130 }], s);
    expect(s.questions).toEqual([]);
  });

  it("shows the whole question: header, each option with its description, multiple choice and the way to write your own — and no 'always allow'", () => {
    const ui = render(<QuestionPrompt request={asking()} onSubmit={noop} onLater={noop} onDismiss={noop} />);
    const frame = ui.lastFrame()!;
    for (const text of ["Claude (builder · implement) asks you 2 questions", "1 of 2", "[Database] Which database?", "Choose one; add details, or write your own answer.", "( ) SQLite",
      "one file, no server", "( ) Postgres", "a server for concurrent writers", "Details, or another answer…", "Submit answers", "Answer later", "Don't answer"]) expect(frame).toContain(text);
    expect(frame).not.toMatch(/always allow/i);
    expect(frame).not.toContain("(•)");
    expect(render(<QuestionPrompt request={asking("planner")} onSubmit={noop} onLater={noop} onDismiss={noop} />).lastFrame()).not.toContain("Don't answer");
    // Claude's question that outlived its call, asked again by the run that owes it: no one is left to be told it was dismissed.
    const owed = render(<QuestionPrompt request={{ ...asking(), held: true }} onSubmit={noop} onLater={noop} onDismiss={noop} />).lastFrame()!;
    expect(owed).not.toContain("Don't answer");
    expect(owed).toContain("Answer later");
  });

  it("says what Answer later does: the run keeps a run's question, a chat turn's answer ends", () => {
    const later = (request: ClarificationRequest) => render(<QuestionPrompt request={request} onSubmit={noop} onLater={noop} onDismiss={noop} />).lastFrame()!;
    expect(later({ ...asking(), role: "implementer" })).toContain("the run waits; /resume answers");
    expect(later(asking("planner"))).toContain("the run waits; /resume answers");
    const { role: _role, ...turn } = asking();
    expect(later({ ...turn, turnId: "t1" })).toContain("ends this answer; ask again after");
  });

  it("does not take the focused option for an answer: Enter picks only what is on, Submit waits for every question", async () => {
    const given: ClarificationAnswer[][] = [];
    const ui = render(<QuestionPrompt request={asking()} onSubmit={(a) => given.push(a)} onLater={noop} onDismiss={noop} />);
    await wait();
    // Nothing chosen yet: going to Submit and pressing Enter sends nothing and says what is missing.
    await key(ui, DOWN, DOWN, DOWN, "\r");
    expect(given).toEqual([]);
    expect(ui.lastFrame()).toContain("Not yet: question 1 (Database) has no answer yet; question 2 (Targets) has no answer yet.");
    // Round to the first option (six rows in all): Enter chooses it.
    await key(ui, DOWN, DOWN, DOWN, "\r");
    expect(ui.lastFrame()).toMatch(/❯ \(•\) SQLite/);
    // Choose the other one: only one stays chosen.
    await key(ui, DOWN, "\r");
    expect(ui.lastFrame()).toMatch(/\(•\) Postgres/);
    expect(ui.lastFrame()).toMatch(/\( \) SQLite/);
    // The second question: several options, then Submit.
    await key(ui, RIGHT);
    expect(ui.lastFrame()).toContain("[Targets] Which targets?");
    expect(ui.lastFrame()).toContain("Several may apply");
    await key(ui, "\r", DOWN, "\r");
    expect(ui.lastFrame()).toMatch(/\[x\] web/);
    expect(ui.lastFrame()).toMatch(/\[x\] cli/);
    await key(ui, " ");
    expect(ui.lastFrame()).toMatch(/\[ \] cli/);
    await key(ui, DOWN, DOWN);
    expect(ui.lastFrame()).toMatch(/❯ Submit answers/);
    await pressUntil(() => ui.stdin.write("\r"), () => expect(given).toHaveLength(1));
    expect(given[0]).toEqual([{ questionId: "q1", optionIds: ["q1o2"], otherText: null }, { questionId: "q2", optionIds: ["q2o1"], otherText: null }]);
  });

  it("takes the user's own words: the details of the option chosen, or another answer once it is taken back", async () => {
    const given: ClarificationAnswer[][] = [];
    const ui = render(<QuestionPrompt request={asking()} onSubmit={(a) => given.push(a)} onLater={noop} onDismiss={noop} />);
    await wait();
    await key(ui, "\r"); // SQLite
    await key(ui, DOWN, DOWN, "\r"); // "Details, or another answer…": typing
    ui.stdin.write("in WAL mode");
    await wait();
    expect(ui.lastFrame()).toContain("Type your answer");
    await key(ui, "\r");
    expect(ui.lastFrame()).toContain("Details: in WAL mode");
    expect(ui.lastFrame()).toMatch(/\(•\) SQLite/);
    await key(ui, RIGHT, "\r"); // web
    await key(ui, DOWN, DOWN, DOWN);
    await pressUntil(() => ui.stdin.write("\r"), () => expect(given).toHaveLength(1));
    expect(given[0]![0]).toEqual({ questionId: "q1", optionIds: ["q1o1"], otherText: "in WAL mode" });

    const other = render(<QuestionPrompt request={asking()} onSubmit={noop} onLater={noop} onDismiss={noop} />);
    await wait();
    await key(other, DOWN, DOWN, "\r");
    other.stdin.write("Mongo, please");
    await wait();
    await key(other, "\r");
    expect(other.lastFrame()).toContain("Your own answer: Mongo, please");
  });

  it("asks an open question in words only", async () => {
    const parsed = parseQuestions([{ header: "Cores", question: "How many CPU cores has the server?", options: [] }], { open: true });
    if (!("questions" in parsed)) throw new Error(parsed.error);
    const given: ClarificationAnswer[][] = [];
    const ui = render(<QuestionPrompt request={{ ...asking("planner"), questions: parsed.questions }} onSubmit={(a) => given.push(a)} onLater={noop} onDismiss={noop} />);
    await wait();
    expect(ui.lastFrame()).toContain("Write your answer.");
    expect(ui.lastFrame()).toContain("Your answer…");
    await key(ui, "\r");
    ui.stdin.write("32");
    await wait();
    await key(ui, "\r");
    expect(ui.lastFrame()).toContain("Your answer: 32");
    await key(ui, DOWN);
    await pressUntil(() => ui.stdin.write("\r"), () => expect(given).toHaveLength(1));
    expect(given[0]).toEqual([{ questionId: "q1", optionIds: [], otherText: "32" }]);
  });

  it("puts a question off with Esc or its row, and tells Claude no answer is given with the last one; Esc while typing only goes back", async () => {
    const calls: string[] = [];
    const ui = render(<QuestionPrompt request={asking()} onSubmit={() => calls.push("submit")} onLater={() => calls.push("later")} onDismiss={() => calls.push("dismiss")} />);
    await wait();
    await key(ui, DOWN, DOWN, "\r");
    ui.stdin.write("draft");
    await wait();
    await key(ui, "\u001B");
    expect(calls).toEqual([]);
    expect(ui.lastFrame()).toContain("Details, or another answer…");
    await pressUntil(() => ui.stdin.write("\u001B"), () => expect(calls).toEqual(["later"]));
    const rows = render(<QuestionPrompt request={asking()} onSubmit={noop} onLater={() => calls.push("later2")} onDismiss={() => calls.push("dismiss")} />);
    await wait();
    await key(rows, DOWN, DOWN, DOWN, DOWN, DOWN);
    expect(rows.lastFrame()).toMatch(/❯ Don't answer/);
    await pressUntil(() => rows.stdin.write("\r"), () => expect(calls).toContain("dismiss"));
  });

  it("is shown by the app in place of the decision prompt, and the answer goes back with the request's id", async () => {
    const bus = new EventBus();
    const given: Array<[string, QuestionReply]> = [];
    const app = render(<App bus={bus} version="0.1.0" verbose={false} interactive onStop={noop} onInterrupt={noop} onDecision={noop}
      onQuestion={(id, r) => given.push([id, r])} views={() => []} readView={async () => null} />);
    bus.emit(phase("PLAN", "planner", "codex"));
    // The run waits on the planner's questions: the generic decision prompt is not shown for that.
    bus.emit({ type: "human.required", runId: "r1", review: { ...review, reason: "clarification_required", fromPhase: "PLAN", resumePhase: "PLAN" } });
    bus.emit({ type: "clarification.requested", request: asking("planner") });
    await wait();
    expect(app.lastFrame()).toContain("asks you 2 questions");
    expect(app.lastFrame()).not.toContain("Resume");
    await pressUntil(() => app.stdin.write("\u001B"), () => expect(given).toEqual([["clq-1", { kind: "defer" }]]));
    app.unmount();
  });

  it("shows a deferred planner question in the scrollback with its reason, and does not prompt for a decision", async () => {
    let s = play([
      { type: "human.required", runId: "r1", review: { ...review, reason: "clarification_required", fromPhase: "PLAN", resumePhase: "PLAN", details: ["[Database] Which database? — SQLite / Postgres"] } },
      { type: "clarification.requested", request: asking("planner") },
      { type: "clarification.closed", id: "clq-1", callId: "call-1", status: "deferred" },
      { type: "run.finished", runId: "r1", phase: "HUMAN_REVIEW", reportPath: "/r", exitCode: 2 },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(["question", "review", "finish"]);
    const finish = s.items.at(-1) as { reason?: string };
    expect(finish.reason).toBe("clarification_required");
    const text = render(<StaticItemView item={s.items.at(-1)!} />).lastFrame()!;
    expect(text).toContain("Waiting for your decision");
    expect(text).toContain("answers the questions in the terminal");
    expect(text).toContain("--answers <file>");
    s = reduce(s, { type: "toggleVerbose" });
    expect(s.questions).toEqual([]);
  });
});

describe("a research run in the view", () => {
  const started: DuoEvent = { type: "research.started", runId: "r1", request: "How do judges fail?", runDir: "/d", members: [{ name: "advisor", role: "advisor", backend: "codex" }] };

  it("prints the advisor's words as the advisor's, the documents it shows, and the phases", () => {
    const s = play([
      started,
      { type: "research.phase", runId: "r1", phase: "SURVEY" },
      { type: "research.message", runId: "r1", from: "user", text: "How do judges fail?", seq: 1 },
      { type: "research.message", runId: "r1", from: "advisor", text: "The survey has started.", seq: 2 },
      { type: "research.document", runId: "r1", kind: "brief", title: "Brief v1: Judges", text: "## Brief" },
    ]);
    expect(s.items.map((i) => i.kind)).toEqual(["info", "info", "pm", "artifact"]);
    const frame = render(<StaticItemView item={s.items[2]!} />).lastFrame()!;
    expect(frame).toContain("Advisor");
    expect(frame).toContain("The survey has started.");
  });

  it("prints a line as each job starts and as it ends, never again while it runs", () => {
    const job = {
      id: "005-survey-scout-1-T1", kind: "survey", member: "scout-1", cli: "claude" as const, model: "sonnet", unit: "T1", title: "Survey T1: Judges",
      state: "running" as const, startedAt: "2026-11-25T12:00:00.000Z", endedAt: null, attempt: 1, maxAttempts: 2, retries: [], error: null, result: null,
      tokens: 0, costUsd: null, searches: 0, fetches: 0, reads: 0,
    };
    const s = play([started,
      { type: "research.job", runId: "r1", job },
      { type: "research.job", runId: "r1", job: { ...job, searches: 1 } },
      { type: "research.job", runId: "r1", job: { ...job, state: "done", endedAt: "2026-11-25T12:03:00.000Z", result: "2 sources, 3 statements" } },
      { type: "research.job", runId: "r1", job: { ...job, id: "009-plan-pi-I1", member: "pi", title: "Plan I1, version 2", state: "failed", attempt: 3,
        endedAt: "2026-11-25T13:30:00.000Z", error: "the agent timed out after 1800 s" } },
    ]);
    expect(s.items.filter((i) => i.kind === "note").map((i) => (i as { text: string }).text)).toEqual([
      "▸ scout-1 (Claude Code · Newest Sonnet (sonnet)): Survey T1: Judges",
      "✓ scout-1: Survey T1: Judges: 2 sources, 3 statements (3 min)",
      "✗ pi: Plan I1, version 2 failed (1 h 30 min, 3 attempts): the agent timed out after 1800 s",
    ]);
  });

  it("prints an experiment run as its state changes (not while it waits for approval), and where the phase stands when that changes", () => {
    const r = {
      id: "R3", idea: "I1", batch: "B2", name: "idea", kind: "idea" as const, purpose: "", command: "node run.mjs idea ../runs/R3/outputs 1", cwd: "c", seed: 1, subset: true,
      minutes: 1, where: "local" as const, state: "proposed" as const, dir: "d", pid: null, startedAt: null, endedAt: null, exit: null, error: null, outputsDigest: null,
      metrics: null, scoredWith: null, scoreError: null,
    };
    const s = play([started,
      { type: "research.run", runId: "r1", run: r },
      { type: "research.run", runId: "r1", run: { ...r, state: "running", pid: 42 } },
      { type: "research.progress", runId: "r1", text: "I1: pilot B2 (0/2 ended)" },
      { type: "research.progress", runId: "r1", text: "I1: pilot B2 (0/2 ended)" },
      { type: "research.run", runId: "r1", run: { ...r, state: "running", pid: 42, startedAt: "x" } },
      { type: "research.run", runId: "r1", run: { ...r, state: "done", exit: 0, metrics: { acc: 0.91 } } },
      { type: "research.run", runId: "r1", run: { ...r, id: "R4", name: "baseline", state: "timed_out", error: "it ran past 60 min" } },
    ]);
    expect(s.items.filter((i) => i.kind === "note").map((i) => (i as { text: string }).text)).toEqual([
      "▸ run R3 I1 idea seed 1: `node run.mjs idea ../runs/R3/outputs 1`",
      "· I1: pilot B2 (0/2 ended)",
      "✓ run R3 I1 idea seed 1: acc 0.91",
      "✗ run R4 I1 baseline seed 1: timed out: it ran past 60 min",
    ]);
  });

  it("ends a done run with its line, and forgets the run's questions once it is done", () => {
    const request = { id: "q1", source: "research", callId: "c", agent: "codex", researchRunId: "r1", member: "advisor", at: "x",
      questions: [{ id: "decision", header: "Brief", question: "Approve?", multiSelect: false, options: [{ id: "approve", label: "Approve", description: "" }, { id: "change", label: "Change", description: "" }] }] } as const;
    const s = play([started, { type: "clarification.requested", request: structuredClone(request) as never },
      { type: "research.finished", runId: "r1", phase: "DONE", outcome: "done", summary: "One idea.", dossier: "research/judges" }]);
    // Where the dossier went is the advisor's last answer.
    expect(s.items.at(-1)).toMatchObject({ kind: "info", text: "── research run r1: done ──" });
    expect(s.questions).toEqual([]);
  });
});
