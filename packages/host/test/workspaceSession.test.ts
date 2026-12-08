// The extension host's per-folder session, against the real worker: presentation state, snapshots for a view that
// comes and goes, questions that survive it, and a worker that dies.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PROTOCOL_VERSION, type ClarificationReplyPayload, type HostMessage } from "../src/protocol.js";
import { SHUTDOWN_GRACE_MS, WorkerClient } from "../src/workerClient.js";
import { emptyState, pickWorkspace, WorkspaceSession } from "../src/workspaceSession.js";
import { reduce, type ViewState } from "../src/viewState.js";
import { NOT_REPO_NOTE } from "@agentduo/engine/chat/chat";
import { deleteConversation } from "@agentduo/engine/chat/conversation";
import { acquireLockFile, acquireWorkspaceLock, RunStore } from "@agentduo/engine/workflow/state";
import { conversationBusy, conversationLockPath } from "@agentduo/engine/workflow/lease";
import { critique, finding, impl, plan, plannerAsk, review } from "@agentduo/engine/testing/builders";
import { type ConfigOverrides, userConfigEnv, fixRounds } from "@agentduo/engine/testing/config";
import { FakeClis } from "@agentduo/engine/testing/fake-clis";
import { png } from "@agentduo/engine/testing/images";
import { makeRepo } from "@agentduo/engine/testing/repo";
import { tempDir } from "@agentduo/engine/testing/tmp";
import { pidAlive, waitUntil } from "@agentduo/engine/testing/wait";
import { buildWorker, writeWorkspaceConfig } from "./helpers/worker.js";

let worker: { script: string; cleanup(): void };
let t: { path: string; cleanup(): void };
let fake: FakeClis;
let repo: string;
let generation = 0;
const sessions: WorkspaceSession[] = [];

beforeAll(() => {
  worker = buildWorker();
}, 120_000);
afterAll(() => worker.cleanup());
beforeEach(() => {
  t = tempDir();
  repo = makeRepo(t.path);
  fake = new FakeClis(t.path).install();
});
afterEach(async () => {
  for (const s of sessions.splice(0)) await s.dispose();
  fake.restore();
  t.cleanup();
});

/** The conversation (the extension tab) a test talks in. */
const C = "conv-test";

const happy = () => ({
  planner: [{ output: plan() }],
  plan_reviewer: [{ output: critique(true) }],
  implementer: [{ write: { "app.txt": "fixed\n" }, output: impl() }],
  code_reviewer: [{ output: review(true) }],
});

function session(o: {
  overrides?: ConfigOverrides; node?: boolean; script?: string; env?: NodeJS.ProcessEnv; onNewConversation?: () => void;
  onAutopilot?: (conversation: string, running: boolean, ended: string | null) => void;
} = {}): WorkspaceSession {
  writeWorkspaceConfig(repo, fake, o.overrides);
  const s = new WorkspaceSession({
    workspace: repo, configPath: null, workerScript: o.script ?? worker.script, env: { ...process.env, ...userConfigEnv(join(t.path, "xdg")), ...o.env },
    resolveNode: () => (o.node === false ? { ok: false, message: "agentduo needs Node >= 22.12; found only /usr/bin/node (18.0.0)" } : { ok: true, path: process.execPath, version: process.versions.node }),
    nextGeneration: () => ++generation, log: () => undefined, onNewConversation: o.onNewConversation, onAutopilot: o.onAutopilot,
  });
  sessions.push(s);
  return s;
}

/** A webview: applies the snapshot and then the action batches, as webview/main.ts does. */
class FakeView {
  state: ViewState | null = null;
  /** What came back to its composer (a message that could not be sent). */
  readonly drafts: string[] = [];
  readonly post = (m: HostMessage) => {
    if (m.type === "snapshot") this.state = m.state;
    else if (m.type === "actions" && this.state) for (const a of m.actions) this.state = reduce(this.state, a);
    else if (m.type === "restoreDraft") this.drafts.push(m.text);
  };
}

const until = (s: WorkspaceSession, check: (st: ViewState) => boolean, what: string, ms = 25_000) => waitUntil(() => check(s.conversation(C).state), ms, what);
const finishes = (st: ViewState) => st.timeline.flatMap((i) => (i.kind === "finish" ? [i.phase] : []));

describe("WorkspaceSession: a tab per conversation", () => {
  const said = (st: ViewState | null) => (st?.timeline ?? []).flatMap((i) => (i.kind === "user" ? [i.text] : i.kind === "answer" ? [i.turn.answer ?? ""] : []));

  it("shows each tab its own conversation, and the workspace's updates in every tab", async () => {
    const s = session();
    const a = new FakeView();
    const b = new FakeView();
    s.conversation("tab-a").attach(a.post);
    s.conversation("tab-b").attach(b.post);
    fake.setScenario({ chat_codex: [{ answer: "for A" }], chat_claude: [{ answer: "for B" }] });
    await s.conversation("tab-a").submit("Question A");
    await s.conversation("tab-b").submit("/claude Question B");
    await waitUntil(() => said(a.state).length === 2 && said(b.state).length === 2, 25_000, "both answers");
    expect([said(a.state), said(b.state)]).toEqual([["Question A", "for A"], ["/claude Question B", "for B"]]);
    // The workspace lock goes back once both answers are in (just after they show: the chat saves first, then lets
    // go): other windows can work here now.
    await waitUntil(() => a.state?.session === "dormant" && b.state?.session === "dormant", 10_000, "the workspace given back");
    expect([a.state!.session, b.state!.session]).toEqual(["dormant", "dormant"]);
    expect(a.state!.settings).toEqual(b.state!.settings);
    expect([a.state!.recipient, b.state!.recipient]).toEqual(["codex", "claude"]);
    expect(s.conversations.sort()).toEqual(["tab-a", "tab-b"]);
  });

  it("gives a tab reopened after a reload what it showed, with nothing left pending", async () => {
    fake.setScenario({ chat_codex: [{ answer: "The answer is 42." }] });
    let s = session();
    await s.conversation("tab-a").submit("What is the answer?");
    await waitUntil(() => said(s.conversation("tab-a").state).length === 2, 25_000, "the answer");
    await s.dispose();

    s = session();
    const view = new FakeView();
    s.conversation("tab-a").attach(view.post); // before the worker has said where conversations live
    expect(view.state!.timeline).toEqual([]);
    await s.start();
    await waitUntil(() => said(view.state).length === 2, 10_000, "the restored tab");
    expect(said(view.state)).toEqual(["What is the answer?", "The answer is 42."]);
    expect(view.state).toMatchObject({ session: "dormant", status: "idle", decision: null, permissions: [], turn: null });
    expect(s.conversation("tab-new").state.timeline).toEqual([]);
  });

  it("shows the first tab what the worker said as it started for no tab (the Account & Usage view or the list started it)", async () => {
    repo = join(t.path, "plain"); // not a repository, so the worker's hint is the not-a-repository note
    mkdirSync(repo);
    const s = session();
    await s.start();
    const first = new FakeView();
    s.conversation("tab-a").attach(first.post);
    expect(first.state!.timeline).toEqual([expect.objectContaining({ kind: "info", text: NOT_REPO_NOTE })]);
    const second = new FakeView();
    s.conversation("tab-b").attach(second.post);
    expect(second.state!.timeline).toEqual([]);
  });

  it("opens a new tab for /new and keeps this one's conversation", async () => {
    let opened = 0;
    const s = session({ onNewConversation: () => opened++ });
    await s.conversation("tab-a").submit("/new");
    expect(opened).toBe(1);
    expect(s.conversation("tab-a").state.timeline).toEqual([]);
  });
});

describe("WorkspaceSession", () => {
  it("answers a tab's @ query with the workspace's paths, in that tab only, and with its seq", async () => {
    const s = session();
    const a = new FakeView();
    const b = new FakeView();
    const posted: HostMessage[] = [];
    s.conversation("tab-a").attach((m) => {
      posted.push(m);
      a.post(m);
    });
    s.conversation("tab-b").attach((m) => {
      posted.push(m);
      b.post(m);
    });
    await s.conversation("tab-a").findFiles(7, "READ");
    expect(posted.filter((m) => m.type === "fileMatches")).toEqual([{ type: "fileMatches", seq: 7, matches: [{ path: "README.md", kind: "file" }] }]);
  });

  it("opens without a lock or a run, then shows a whole run: steps, gates, usage, DONE", async () => {
    const s = session();
    const view = new FakeView();
    s.conversation(C).attach(view.post);
    await s.start();
    expect(s.conversation(C).state.session).toBe("dormant");
    expect(s.conversation(C).state.pipeline.map((p) => p.phase)).toContain("VERIFY");
    expect(existsSync(join(repo, ".agentduo", "runs"))).toBe(false);
    fake.setScenario(happy());
    await s.conversation(C).submit("Make app.txt fixed", "pipeline");
    await until(s, (st) => finishes(st).includes("DONE") && st.status === "idle", "DONE");
    // The run is over: the workspace lock goes back with it (once the chat has saved what it wrote).
    await until(s, (st) => st.session === "dormant", "the workspace given back", 10_000);
    const st = s.conversation(C).state;
    expect(st.session).toBe("dormant");
    expect(st.timeline.map((i) => i.kind)).toEqual(expect.arrayContaining(["user", "run", "step", "finish"]));
    const steps = st.timeline.flatMap((i) => (i.kind === "step" ? [i.step] : []));
    // The first step runs the gates before any change (the baseline), then the planner's turn is a step of its own, and
    // so is the mode the first plan chose.
    expect(steps.map((x) => x.phase)).toEqual(["PLAN", "PLAN", "PLAN", "PLAN_REVIEW", "IMPLEMENT", "VERIFY", "CODE_REVIEW"]);
    expect(steps[0]!.activities).toEqual([expect.objectContaining({ id: "gate-check", status: "error" })]);
    expect(steps[1]!.entry?.status).toBe("plan created");
    expect(steps[2]!.entry?.status).toBe("mode chosen");
    expect(steps.find((x) => x.phase === "VERIFY")!.activities).toEqual([expect.objectContaining({ id: "gate-check", status: "ok" })]);
    expect(st.totals.tokens).toBeGreaterThan(0);
    expect(st.totals.costUsd).toBeGreaterThan(0);
    // The last actions may still be in a batch on its way: wait for all of them, not just the timeline.
    await waitUntil(() => isDeepStrictEqual(view.state, st), 2000, "the view to catch up").catch(() => undefined);
    expect(view.state).toEqual(st);
  });

  it("keeps a decision across hiding and reopening the view, and refuses a stale answer", async () => {
    const s = session({ overrides: { pipeline: fixRounds(1) } });
    fake.setScenario({ ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }] });
    s.conversation(C).attach(new FakeView().post);
    await s.conversation(C).submit("Make app.txt fixed", "pipeline");
    await until(s, (st) => !!st.decision, "the decision");
    s.conversation(C).detach();
    const reopened = new FakeView();
    s.conversation(C).attach(reopened.post);
    expect(reopened.state?.decision?.review.reason).toBe("fix_rounds");
    const { id } = s.conversation(C).state.decision!;
    await s.conversation(C).answerDecision(s.conversation(C).state.generation - 1, id, "abort", null);
    expect(s.conversation(C).state.decision?.id).toBe(id);
    expect(s.conversation(C).state.timeline.at(-1)).toMatchObject({ kind: "info", tone: "error", text: expect.stringContaining("no longer pending") });
    await s.conversation(C).answerDecision(s.conversation(C).state.generation, id, "revise", "smaller steps");
    await until(s, (st) => fake.calls("planner").length === 2, "the re-plan");
    expect(fake.calls("planner")[1]!.prompt).toContain("smaller steps");
  });

  it("keeps a permission prompt across hiding the view, and answers it", async () => {
    const s = session();
    fake.setScenario({ ...happy(), implementer: [{ write: { "app.txt": "fixed\n" }, permissions: [{ tool: "Bash", input: { command: "npm test" }, rules: [] }], output: impl() }] });
    await s.conversation(C).submit("Make app.txt fixed", "pipeline");
    await until(s, (st) => st.permissions.length === 1, "the prompt");
    const view = new FakeView();
    s.conversation(C).attach(view.post);
    expect(view.state?.permissions[0]?.request.label).toBe("Bash  npm test");
    await s.conversation(C).answerPermission(s.conversation(C).state.generation, s.conversation(C).state.permissions[0]!.request.id, { decision: "once" });
    await until(s, (st) => finishes(st).includes("DONE"), "DONE");
    expect(s.conversation(C).state.timeline.some((i) => i.kind === "permission" && i.answer.decision === "once")).toBe(true);
  });

  it("shows a planner's question as a form that survives hiding the view, refuses a stale or wrong answer, and plans on the reply", async () => {
    const s = session();
    fake.setScenario({ ...happy(), planner: [{ output: plannerAsk() }, { output: plan() }] });
    await s.conversation(C).submit("Make app.txt fixed", "pipeline");
    await until(s, (st) => st.questions.length === 1, "the question");
    // Before the critic, the sign-off or the implementer.
    expect(fake.calls("plan_reviewer")).toHaveLength(0);
    s.conversation(C).detach();
    const reopened = new FakeView();
    s.conversation(C).attach(reopened.post);
    const asked = reopened.state!.questions[0]!;
    expect(asked.questions[0]).toMatchObject({ header: "Database", multiSelect: false, options: [{ label: "SQLite", description: "one file, no server" }, { label: "Postgres" }] });
    const generation = s.conversation(C).state.generation;
    const pick: ClarificationReplyPayload = { kind: "answered", answers: [{ questionId: asked.questions[0]!.id, optionIds: [asked.questions[0]!.options[1]!.id], otherText: null }] };
    // Another generation, another call and an answer that fits no option change nothing: the question keeps waiting.
    await s.conversation(C).answerQuestion(generation - 1, asked.id, asked.callId, pick);
    await s.conversation(C).answerQuestion(generation, asked.id, "call-of-an-earlier-attempt", pick);
    await s.conversation(C).answerQuestion(generation, asked.id, asked.callId, { kind: "answered", answers: [{ questionId: asked.questions[0]!.id, optionIds: ["q1o9"], otherText: null }] });
    expect(s.conversation(C).state.questions.map((q) => q.id)).toEqual([asked.id]);
    expect(fake.calls("planner")).toHaveLength(1);
    // The reply: sent twice, applied once.
    await Promise.all([s.conversation(C).answerQuestion(generation, asked.id, asked.callId, pick), s.conversation(C).answerQuestion(generation, asked.id, asked.callId, pick)]);
    await until(s, (st) => finishes(st).includes("DONE"), "DONE");
    expect(fake.calls("planner")).toHaveLength(2);
    expect(fake.calls("planner")[1]!.prompt).toContain("Postgres");
    const st = s.conversation(C).state;
    expect(st.questions).toEqual([]);
    expect(st.timeline.filter((i) => i.kind === "question")).toMatchObject([{ status: "answered", answers: [{ optionIds: [asked.questions[0]!.options[1]!.id] }] }]);
    await s.conversation(C).answerQuestion(generation, asked.id, asked.callId, pick);
    expect(s.conversation(C).state.timeline.at(-1)).toMatchObject({ tone: "error", text: expect.stringContaining("no longer pending") });
  });

  it("survives a dead worker: says so, forgets its questions, and starts a new one that resumes the run", async () => {
    const s = session();
    fake.setScenario({ ...happy(), implementer: [{ permissions: [{ tool: "Bash", input: { command: "npm test" }, rules: [] }], output: impl() }, { write: { "app.txt": "fixed\n" }, output: impl() }] });
    await s.conversation(C).submit("Make app.txt fixed", "pipeline");
    await until(s, (st) => st.permissions.length === 1, "the prompt");
    const first = s.conversation(C).state.generation;
    process.kill(s.workerPid!, "SIGKILL");
    await until(s, (st) => st.session === "stopped", "stopped");
    expect(s.conversation(C).state.permissions).toEqual([]);
    expect(s.conversation(C).state.timeline.at(-1)).toMatchObject({ tone: "error", text: expect.stringContaining("worker stopped") });
    await s.conversation(C).submit("/resume");
    await until(s, (st) => finishes(st).includes("DONE"), "DONE after resume", 30_000);
    expect(s.conversation(C).state.generation).toBeGreaterThan(first);
    expect(RunStore.open(join(repo, ".agentduo", "runs")).loadState().phase).toBe("DONE");
  });

  it("sends nothing but initialize until the worker has answered it, so a slow start loses no state", async () => {
    // The real worker, whose answer to initialize is held back; it logs each request it gets and when that answer leaves.
    const log = join(t.path, "worker-requests.log");
    const script = join(t.path, "slow-initialize.mjs");
    writeFileSync(script, [
      `import { appendFileSync } from "node:fs";`,
      `const send = process.send.bind(process);`,
      `let initialize = null;`,
      `process.send = (message, ...rest) => {`,
      `  if (message?.kind !== "response" || message.id !== initialize) return send(message, ...rest);`,
      `  setTimeout(() => { appendFileSync(${JSON.stringify(log)}, "(initialized)\\n"); send(message, ...rest); }, 600);`,
      `  return true;`,
      `};`,
      `process.on("message", (m) => {`,
      `  if (m?.request?.type === "initialize") initialize = m.id;`,
      `  appendFileSync(${JSON.stringify(log)}, m?.request?.type + "\\n");`,
      `});`,
      `await import(${JSON.stringify(pathToFileURL(worker.script).href)});`,
    ].join("\n"));
    const s = session({ script });
    fake.setScenario(happy());
    const started = s.start();
    await waitUntil(() => s.workerPid !== undefined, 10_000, "the worker's hello");
    await Promise.all([s.conversation(C).submit("Make app.txt fixed", "pipeline"), s.conversation(C).cycleMode(), started]);
    await until(s, (st) => finishes(st).includes("DONE") && st.status === "idle", "DONE");
    expect(readFileSync(log, "utf8").trim().split("\n")).toEqual(["initialize", "(initialized)", "submit", "cycleMode"]);
    await until(s, (st) => st.session === "dormant", "the workspace given back", 10_000);
    expect(s.conversation(C).state.mode).toBe("acceptEdits");
    expect(s.conversation(C).state.timeline.filter((i) => i.kind === "info" && i.tone === "error")).toEqual([]);
  });

  it("shows how to fix a missing Node instead of starting the worker", async () => {
    const s = session({ node: false });
    await s.conversation(C).submit("Fix it", "pipeline");
    expect(s.conversation(C).state.problem).toMatchObject({ kind: "node", message: expect.stringContaining("Node >= 22.12") });
    expect(s.conversation(C).state.session).toBe("stopped");
    expect(s.workerPid).toBeUndefined();
  });

  describe("a start that hangs", () => {
    /** The real worker, which never answers the first worker's initialize (later workers answer); it logs what it gets. */
    function withholdingInitialize(): { script: string; requests(): string[] } {
      const log = join(t.path, "worker-requests.log");
      const flag = join(t.path, "withheld-once");
      const script = join(t.path, "withhold-initialize.mjs");
      writeFileSync(script, [
        `import { appendFileSync, existsSync, writeFileSync } from "node:fs";`,
        `const hold = !existsSync(${JSON.stringify(flag)});`,
        `if (hold) writeFileSync(${JSON.stringify(flag)}, "");`,
        `const send = process.send.bind(process);`,
        `let initialize = null;`,
        `process.send = (message, ...rest) => (hold && message?.kind === "response" && message.id === initialize ? true : send(message, ...rest));`,
        `process.on("message", (m) => {`,
        `  if (m?.request?.type === "initialize") initialize = m.id;`,
        `  appendFileSync(${JSON.stringify(log)}, process.pid + " " + m?.request?.type + "\\n");`,
        `});`,
        `await import(${JSON.stringify(pathToFileURL(worker.script).href)});`,
      ].join("\n"));
      return { script, requests: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []) };
    }

    /** A worker that answers nothing at all, with or without saying hello first; it writes its pid down. */
    function unresponsive(hello: boolean): { script: string; pid(): number | null } {
      const pidFile = join(t.path, "unresponsive.pid");
      const script = join(t.path, "unresponsive.mjs");
      writeFileSync(script, [
        `import { writeFileSync } from "node:fs";`,
        `writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));`,
        `process.on("message", () => undefined);`,
        `setInterval(() => undefined, 1000);`,
        hello ? `process.send({ kind: "hello", protocol: ${PROTOCOL_VERSION}, pid: process.pid, node: process.versions.node, version: "0.0.0" });` : ``,
      ].join("\n"));
      // The file exists, empty, before the worker writes its pid in it: an empty one is no pid (Number("") is 0, and
      // pidAlive(0) asks about the test's own process group).
      const pid = () => {
        const n = existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8")) : 0;
        return Number.isInteger(n) && n > 0 ? n : null;
      };
      return { script, pid };
    }

    it("is stopped at once by dispose while initialize goes unanswered", async () => {
      const worker = withholdingInitialize();
      const s = session({ script: worker.script });
      const started = s.start();
      await waitUntil(() => worker.requests().some((r) => r.endsWith(" initialize")), 10_000, "initialize to reach the worker");
      const pid = s.workerPid!;
      const t0 = Date.now();
      await s.dispose();
      // The worker got the shutdown and left by itself, long before it would have been killed.
      expect(Date.now() - t0).toBeLessThan(SHUTDOWN_GRACE_MS - 1000);
      expect(worker.requests()).toEqual([`${pid} initialize`, `${pid} shutdown`]);
      expect(pidAlive(pid)).toBe(false);
      await expect(started).resolves.toBeNull();
      sessions.splice(sessions.indexOf(s), 1);
    });

    it("is replaced by restart while initialize goes unanswered, and the new worker takes the requests", async () => {
      const worker = withholdingInitialize();
      const s = session({ script: worker.script });
      fake.setScenario(happy());
      const started = s.start();
      await waitUntil(() => worker.requests().some((r) => r.endsWith(" initialize")), 10_000, "initialize to reach the worker");
      const first = s.workerPid!;
      // Waits for the start that hangs.
      const submitted = s.conversation(C).submit("Make app.txt fixed", "pipeline");
      const t0 = Date.now();
      await s.restart();
      expect(Date.now() - t0).toBeLessThan(SHUTDOWN_GRACE_MS);
      expect(pidAlive(first)).toBe(false);
      const second = s.workerPid!;
      expect(second).not.toBe(first);
      // Whoever waited on the start that was given up gets the new worker.
      await expect(started).resolves.not.toBeNull();
      await submitted;
      await until(s, (st) => finishes(st).includes("DONE") && st.status === "idle", "DONE");
      expect(worker.requests()).toEqual([`${first} initialize`, `${first} shutdown`, `${second} initialize`, `${second} submit`]);
      await until(s, (st) => st.session === "dormant", "the workspace given back", 10_000);
      expect(s.conversation(C).state.problem).toBeNull();
      expect(s.conversation(C).state.timeline.filter((i) => i.kind === "info" && i.tone === "error")).toEqual([]);
    });

    it("starts one worker when a second restart comes while the first is still stopping the old one", async () => {
      const worker = withholdingInitialize();
      const s = session({ script: worker.script });
      void s.start();
      await waitUntil(() => worker.requests().some((r) => r.endsWith(" initialize")), 10_000, "initialize to reach the worker");
      const first = s.workerPid!;
      await Promise.all([s.restart(), s.restart()]);
      const second = s.workerPid!;
      expect(pidAlive(first)).toBe(false);
      expect(worker.requests()).toEqual([`${first} initialize`, `${first} shutdown`, `${second} initialize`]);
      expect(s.conversation(C).state.session).toBe("dormant");
      expect(s.conversation(C).state.problem).toBeNull();
    });

    for (const hello of [false, true]) {
      it(`kills a worker that answers nothing${hello ? " after its hello" : ", not even hello"}, once the grace is over`, async () => {
        const worker = unresponsive(hello);
        const s = session({ script: worker.script });
        const started = s.start();
        await waitUntil(() => worker.pid() !== null, 10_000, "the worker to run");
        if (hello) await waitUntil(() => s.workerPid !== undefined, 10_000, "the worker's hello");
        const pid = worker.pid()!;
        const t0 = Date.now();
        await s.dispose();
        const took = Date.now() - t0;
        expect(took).toBeGreaterThanOrEqual(SHUTDOWN_GRACE_MS - 50);
        expect(took).toBeLessThan(SHUTDOWN_GRACE_MS + 1000);
        expect(pidAlive(pid)).toBe(false);
        await expect(started).resolves.toBeNull();
        sessions.splice(sessions.indexOf(s), 1);
      });
    }
  });

  it("stops within the grace period on dispose, leaving the run resumable", async () => {
    const s = session();
    fake.setScenario({ ...happy(), implementer: [{ activities: [{ tool: "Read", input: { file_path: "app.txt" } }], sleep: 60_000, output: impl() }] });
    await s.conversation(C).submit("Make app.txt fixed", "pipeline");
    await until(s, (st) => st.current?.phase === "IMPLEMENT" && st.current.activities.length > 0, "the implementer");
    const started = Date.now();
    await s.dispose();
    expect(Date.now() - started).toBeLessThan(4500);
    sessions.splice(sessions.indexOf(s), 1);
    expect(RunStore.open(join(repo, ".agentduo", "runs")).loadState().inProgress?.phase).toBe("IMPLEMENT");
    expect(existsSync(join(repo, ".agentduo", "runs", ".lock"))).toBe(false);
  });
});

describe("WorkspaceSession: a research run its autopilot drives", () => {
  it("tells the host while one runs in a tab, and when it ends: done, or why it stopped; a stopped worker ends the rest", async () => {
    // The real worker, which also sends a few tabs' research events as soon as it is up.
    const script = join(t.path, "autopilot-events.mjs");
    const started = (runId: string, autopilot: boolean) => ({ type: "research.started", runId, request: "q", runDir: "/runs/x", members: [], ...(autopilot ? { autopilot } : {}) });
    const finished = (runId: string, outcome: string) => ({ type: "research.finished", runId, phase: "EXPERIMENTS", outcome, summary: null, dossier: null, autopilot: true });
    const events: [string, unknown][] = [
      ["tab-a", started("R-a", true)], ["tab-b", started("R-b", true)], ["tab-c", started("R-c", false)], ["tab-e", started("R-e", true)],
      ["tab-a", finished("R-a", "done")], ["tab-c", finished("R-c", "done")],
      ["tab-b", { type: "research.autopilot", runId: "R-b", text: "stopped: the token limit was reached.", on: true, held: "the token limit (20M) was reached" }],
      ["tab-b", finished("R-b", "waiting")],
      ["tab-e", { type: "research.autopilot", runId: "R-e", text: "stopped: you stopped it (Esc).", on: true, held: "you stopped it (Esc)" }],
      ["tab-e", finished("R-e", "stopped")],
      ["tab-d", started("R-d", true)],
    ];
    writeFileSync(script, [
      `const send = process.send.bind(process);`,
      `process.on("message", (m) => {`,
      `  if (m?.request?.type !== "initialize") return;`,
      `  setTimeout(() => {`,
      `    for (const [conversation, event] of ${JSON.stringify(events)}) send({ kind: "event", protocol: ${PROTOCOL_VERSION}, generation: m.generation, conversation, event });`,
      `  }, 200);`,
      `});`,
      `await import(${JSON.stringify(pathToFileURL(worker.script).href)});`,
    ].join("\n"));
    const told: [string, boolean, string | null][] = [];
    const s = session({ script, onAutopilot: (conversation, running, ended) => void told.push([conversation, running, ended]) });
    await s.start();
    await waitUntil(() => told.length === 7, 10_000, "the autopilot's events");
    expect(told).toEqual([
      ["tab-a", true, null], ["tab-b", true, null], ["tab-e", true, null],
      ["tab-a", false, "Research run R-a is done."],
      ["tab-b", false, "Research run R-b stopped: the token limit (20M) was reached. /resume goes on."],
      // You stopped it yourself: nothing to tell.
      ["tab-e", false, null],
      ["tab-d", true, null],
    ]);
    await s.dispose();
    expect(told.at(-1)).toEqual(["tab-d", false, null]);
  });
});

describe("pickWorkspace", () => {
  it("uses the only folder, asks among several, and keeps a remembered pick while it is open", () => {
    expect(pickWorkspace([], null)).toEqual({ kind: "none" });
    expect(pickWorkspace(["/a"], "/b")).toEqual({ kind: "folder", path: "/a" });
    expect(pickWorkspace(["/a", "/b"], null)).toEqual({ kind: "choose", folders: ["/a", "/b"] });
    expect(pickWorkspace(["/a", "/b"], "/b")).toEqual({ kind: "folder", path: "/b" });
    expect(pickWorkspace(["/a", "/b"], "/c")).toEqual({ kind: "choose", folders: ["/a", "/b"] });
    expect(emptyState().session).toBe("choose-folder");
  });
});

describe("WorkspaceSession: attached files", () => {
  const userFile = (name: string, data: Buffer | string = png(64, 32)) => {
    mkdirSync(join(t.path, "home"), { recursive: true });
    writeFileSync(join(t.path, "home", name), data);
    return join(t.path, "home", name);
  };

  it("stages files through the worker by path only, sends the ready ones with a message, and keeps no bytes in the view", async () => {
    const requests: string[] = [];
    const request = WorkerClient.prototype.request;
    WorkerClient.prototype.request = function (this: WorkerClient, r: never, ms?: number) {
      requests.push(JSON.stringify(r));
      return request.call(this, r, ms);
    } as typeof request;
    try {
      fake.setScenario({ chat_codex: [{ answer: "A red square." }] });
      const s = session();
      const view = new FakeView();
      const tab = s.conversation(C);
      tab.attach(view.post);
      await tab.stage({ key: "w1", path: userFile("shot.png"), name: "shot.png" });
      await tab.stage({ key: "w2", path: join(t.path, "home", "nope.png"), name: "nope.png" });
      const st = tab.state;
      expect(st.attachments.map((c) => [c.key, c.status, c.name])).toEqual([["w1", "ready", "shot.png"], ["w2", "error", "nope.png"]]);
      expect(st.attachments[1]!.error).toMatch(/no such file/);
      const a = st.attachments[0]!.attachment!;
      expect(realpathSync(s.attachmentRoot(C)!)).toBe(realpathSync(join(repo, ".agentduo", "runs", "conversations", C, "attachments")));
      expect(s.attachmentPath(C, a)).toBe(join(s.attachmentRoot(C)!, a.id, "shot.png"));
      expect(s.attachmentPath(C, { ...a, path: "../../outside.png" })).toBeNull();
      expect(s.attachmentPath("another-tab", a)).toBeNull();
      tab.removeFile("w2");
      await tab.submit("", "message", [a.id]);
      await until(s, (x) => x.timeline.some((i) => i.kind === "answer"), "the answer");
      const user = tab.state.timeline.find((i) => i.kind === "user");
      expect(user).toMatchObject({ kind: "user", text: "", attachments: [expect.objectContaining({ id: a.id, name: "shot.png" })] });
      expect(tab.state.attachments).toEqual([]);
      expect(view.state!.attachments).toEqual([]);
      expect(fake.calls("chat_codex")[0]!.images).toHaveLength(1);
      // Requests name files by path or id; no file content crosses IPC, and the view keeps none.
      const b64 = png(64, 32).toString("base64");
      expect(requests.some((r) => r.includes('"type":"stageAttachment"') && r.includes("shot.png"))).toBe(true);
      expect(requests.every((r) => !r.includes(b64.slice(0, 40)) && !r.includes("data:"))).toBe(true);
      expect(JSON.stringify(tab.state)).not.toContain(b64.slice(0, 40));
    } finally {
      WorkerClient.prototype.request = request;
    }
  });

  it("holds a message back while a file is being attached, and lets go of a file removed before it was stored", async () => {
    const s = session();
    const tab = s.conversation(C);
    tab.attach(new FakeView().post);
    await s.start();
    const staging = tab.stage({ key: "w1", path: userFile("a.png"), name: "a.png" });
    await tab.submit("now", "message", []);
    expect(tab.state.timeline.at(-1)).toMatchObject({ kind: "info", tone: "error", text: expect.stringContaining("still being attached") });
    tab.removeFile("w1");
    await staging;
    await waitUntil(() => tab.state.attachments.length === 0, 10_000, "the file removed");
    expect(tab.state.timeline.some((i) => i.kind === "user")).toBe(false);
    expect(fake.calls()).toEqual([]);
  });

  it("keeps pasted files in the order they came in, whichever is stored first, and holds a message back meanwhile", async () => {
    fake.setScenario({ chat_codex: [{ answer: "Two squares." }] });
    const s = session();
    const tab = s.conversation(C);
    tab.attach(new FakeView().post);
    await s.start();
    // The host has both files and still writes them for the worker.
    tab.uploading("w1", "one.png");
    tab.uploading("w2", "two.png");
    await tab.submit("now", "message", []);
    expect(tab.state.timeline.at(-1)).toMatchObject({ kind: "info", tone: "error", text: expect.stringContaining("still being attached") });
    await tab.stage({ key: "w2", path: userFile("two.png", png(8, 8)), name: "two.png" });
    await tab.stage({ key: "w1", path: userFile("one.png", png(16, 16)), name: "one.png" });
    expect(tab.state.attachments.map((c) => [c.key, c.status])).toEqual([["w1", "ready"], ["w2", "ready"]]);
    await tab.submit("", "message", tab.state.attachments.map((c) => c.attachment!.id));
    await until(s, (x) => x.timeline.some((i) => i.kind === "answer"), "the answer");
    const user = tab.state.timeline.find((i) => i.kind === "user");
    expect(user?.kind === "user" && user.attachments?.map((a) => a.name)).toEqual(["one.png", "two.png"]);
    expect(fake.calls("chat_codex")[0]!.images!.map((i) => basename(i.file!))).toEqual(["one.png", "two.png"]);
  });

  it("finds a tab's attachments under a runs_dir outside the workspace", async () => {
    const outside = join(t.path, "elsewhere", "runs");
    const s = session({ overrides: { paths: { runs_dir: outside } } });
    const tab = s.conversation(C);
    tab.attach(new FakeView().post);
    await tab.stage({ key: "w1", path: userFile("a.png"), name: "a.png" });
    const a = tab.state.attachments[0]!.attachment!;
    expect(realpathSync(s.attachmentRoot(C)!)).toBe(realpathSync(join(outside, "conversations", C, "attachments")));
    expect(s.attachmentPath(C, a) && existsSync(s.attachmentPath(C, a)!)).toBe(true);
  });
});

describe("WorkspaceSession: other agentduo windows on the workspace", () => {
  /** What a tab shows of its conversation: messages and answers, in order. */
  const said = (st: ViewState | null) => (st?.timeline ?? []).flatMap((i) => (i.kind === "user" ? [i.text] : i.kind === "answer" ? [i.turn.answer ?? ""] : []));
  const userFile = (name: string) => {
    mkdirSync(join(t.path, "home"), { recursive: true });
    writeFileSync(join(t.path, "home", name), png(8, 8));
    return join(t.path, "home", name);
  };
  const viewFile = () => join(repo, ".agentduo", "runs", "conversations", C, "view.json");

  it("follows a conversation another window continues while its tab is idle, keeps its composer's files, and shows nothing twice", async () => {
    fake.setScenario({ chat_codex: [{ answer: "ANS-1" }, { answer: "ANS-2" }, { answer: "ANS-3" }] });
    const a = session();
    const b = session();
    const [va, vb] = [new FakeView(), new FakeView()];
    a.conversation(C).attach(va.post);
    b.conversation(C).attach(vb.post);
    await Promise.all([a.start(), b.start()]);
    await a.conversation(C).submit("Q1");
    await waitUntil(() => said(b.conversation(C).state).includes("ANS-1"), 10_000, "the other window to follow");
    // A file waits in the idle window's composer while the other one goes on.
    await b.conversation(C).stage({ key: "w1", path: userFile("shot.png"), name: "shot.png" });
    await a.conversation(C).submit("Q2");
    await waitUntil(() => said(b.conversation(C).state).includes("ANS-2"), 10_000, "the other window to follow again");
    expect(b.conversation(C).state.attachments.map((c) => [c.key, c.status])).toEqual([["w1", "ready"]]);
    // The idle window sends next, with its file; the first one follows it in turn.
    const file = b.conversation(C).state.attachments[0]!.attachment!.id;
    await b.conversation(C).submit("Q3", "message", [file]);
    await waitUntil(() => said(a.conversation(C).state).includes("ANS-3"), 15_000, "the first window to follow");
    for (const [s, v] of [[a, va], [b, vb]] as const) {
      expect(said(s.conversation(C).state)).toEqual(["Q1", "ANS-1", "Q2", "ANS-2", "Q3", "ANS-3"]);
      expect(said(v.state)).toEqual(["Q1", "ANS-1", "Q2", "ANS-2", "Q3", "ANS-3"]);
    }
    expect(fake.calls("chat_codex")[2]!.images?.map((i) => basename(i.file!))).toEqual(["shot.png"]);
  });

  it("closing an idle tab never puts its older view over the one another window saved", async () => {
    fake.setScenario({ chat_codex: [{ answer: "NEWER" }] });
    const a = session();
    const b = session();
    a.conversation(C).attach(new FakeView().post);
    b.conversation(C).attach(new FakeView().post);
    await Promise.all([a.start(), b.start()]);
    await b.conversation(C).submit("/help");
    await a.conversation(C).submit("A question");
    await until(a, (st) => said(st).includes("NEWER"), "the answer");
    await waitUntil(() => existsSync(viewFile()) && readFileSync(viewFile(), "utf8").includes("NEWER"), 5000, "the view to be saved");
    await b.conversation(C).close();
    const saved = JSON.parse(readFileSync(viewFile(), "utf8")) as ViewState;
    expect(said(saved)).toEqual(["A question", "NEWER"]);
    // Opened again in the window that closed it, the conversation has it all, once.
    const again = b.conversation(C);
    expect(said(again.state)).toEqual(["A question", "NEWER"]);
  });

  it("never writes back a conversation another window deleted, even closing its tab", async () => {
    fake.setScenario({ chat_codex: [{ answer: "SAID" }] });
    const a = session();
    a.conversation(C).attach(new FakeView().post);
    await a.start();
    await a.conversation(C).submit("A question");
    await until(a, (st) => said(st).includes("SAID"), "the answer");
    await waitUntil(() => existsSync(viewFile()), 5000, "the view to be saved");
    deleteConversation(join(repo, ".agentduo", "runs"), C);
    await a.conversation(C).submit("Another");
    await a.conversation(C).close();
    expect(existsSync(join(repo, ".agentduo", "runs", "conversations", C))).toBe(false);
  });

  it("opens a conversation `duo` had, with no view of its own, with what was said in it", async () => {
    const dir = join(repo, ".agentduo", "runs", "conversations", "from-cli");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "conversation.json"), JSON.stringify({
      version: 1, id: "from-cli", title: "From the terminal", createdAt: "2026-11-07T00:00:00.000Z", updatedAt: "2026-11-07T00:00:00.000Z", recipient: "claude", turns: 2,
      exchanges: [
        { id: "from-cli-t1", backend: "codex", question: "Asked in duo", answer: "Answered in duo" },
        { id: "from-cli-d1-1", backend: "codex", question: "Discussed in duo", answer: "Synthesis in duo", discussedWith: "claude" },
      ],
      earlier: [{ task: "A task", outcome: "done; fixed it", runId: "20261107-000000-a-task" }], sessions: {},
    }));
    const s = session();
    const view = new FakeView();
    await s.start();
    s.conversation("from-cli").attach(view.post);
    expect(said(view.state)).toEqual(["Asked in duo", "Answered in duo", "Discussed in duo", "Synthesis in duo"]);
    expect(view.state!.recipient).toBe("claude");
    expect(view.state!.timeline.some((i) => i.kind === "run" && i.runId === "20261107-000000-a-task")).toBe(true);
    expect(view.state!.timeline.find((i) => i.kind === "user" && i.text === "Discussed in duo")).toMatchObject({ discuss: true });
  });

  it("says when another agentduo works in the workspace, gives a message sent meanwhile back, and sends it once that is done", async () => {
    fake.setScenario({ chat_codex: [{ answer: "Now it went." }] });
    const s = session();
    const view = new FakeView();
    s.conversation(C).attach(view.post);
    await s.start();
    // As `duo` holds them while it answers in another conversation.
    const runsDir = join(repo, ".agentduo", "runs");
    const release = acquireWorkspaceLock(runsDir);
    const conversation = acquireLockFile(conversationLockPath(runsDir, "in-duo"), conversationBusy);
    try {
      await until(s, (st) => st.problem?.kind === "locked", "the banner", 10_000);
      expect(s.conversation(C).state.problem!.message).toContain(`Another agentduo (pid ${process.pid}) is working in this workspace`);
      await s.conversation(C).submit("Hello there");
      await waitUntil(() => view.drafts.includes("Hello there"), 10_000, "the message back in the composer");
      expect(said(s.conversation(C).state)).toEqual([]);
      expect(s.conversation(C).state.timeline.some((i) => i.kind === "info" && i.tone === "error" && i.text.includes("Nothing was sent"))).toBe(true);
    } finally {
      conversation();
      release();
    }
    await until(s, (st) => st.problem === null, "the banner to go", 10_000);
    await s.conversation(C).submit("Hello there");
    await until(s, (st) => said(st).includes("Now it went."), "the answer");
    expect(said(s.conversation(C).state)).toEqual(["Hello there", "Now it went."]);
  });
});
