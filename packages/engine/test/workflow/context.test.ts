import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  acceptRepoNotes, addRepoNotes, MAX_NOTE_CHARS, MAX_NOTES_PER_TURN, MAX_REPO_NOTES, planTurn, rememberSession, sessionSlot, SHARED_SESSION, swapSessions, visibleRepoNotes,
  type TreeChanges,
} from "../../src/workflow/context.js";
import type { Change } from "../../src/git/git.js";
import { newState, type RunState } from "../../src/workflow/state.js";
import { tempDir } from "../helpers/tmp.js";

let t: { path: string; cleanup(): void };
beforeEach(() => {
  t = tempDir();
  mkdirSync(join(t.path, "src", "core"), { recursive: true });
  for (const f of ["src/core/a.ts", "src/core/b.ts", "package.json"]) writeFileSync(join(t.path, f), "x");
});
afterEach(() => t.cleanup());

const state = (): RunState => newState("t1", "task", { planVersions: 4, fixRounds: 5 });
/** Trees as names, and what changed between two of them. */
const changesOf = (diffs: Record<string, Change[]>): TreeChanges => async (from, to) => {
  const key = `${from}>${to}`;
  if (!(key in diffs)) throw new Error(`no tree ${from}`);
  return diffs[key]!;
};

describe("acceptRepoNotes", () => {
  it("keeps a sentence about a file or folder of the workspace, by its relative path, each once", () => {
    const kept = acceptRepoNotes([
      { path: "./src/core/a.ts", note: "Builds   the\nprompts." },
      { path: join(t.path, "src", "core", "b.ts"), note: "Parses streams." },
      { path: "src/core/", note: "Engine." },
      { path: "src\\core\\a.ts", note: "Builds the prompts." },
      { path: "", note: "General." },
      { path: "../outside.ts", note: "Outside." },
      { path: "/etc/hosts", note: "Elsewhere." },
      { path: "src/missing.ts", note: "Does not exist." },
      { path: "package.json", note: "   " },
    ], t.path);
    expect(kept).toEqual([
      { path: "src/core/a.ts", note: "Builds the prompts." },
      { path: "src/core/b.ts", note: "Parses streams." },
      { path: "src/core", note: "Engine." },
    ]);
  });

  it("cuts a long note and a long list", () => {
    const many = Array.from({ length: MAX_NOTES_PER_TURN + 5 }, (_, i) => ({ path: "package.json", note: `fact ${i} ${"y".repeat(MAX_NOTE_CHARS)}` }));
    const kept = acceptRepoNotes(many, t.path);
    expect(kept).toHaveLength(MAX_NOTES_PER_TURN);
    expect(kept[0]!.note).toHaveLength(MAX_NOTE_CHARS);
    expect(kept[0]!.note.endsWith("…")).toBe(true);
    expect(acceptRepoNotes(undefined, t.path)).toEqual([]);
  });
});

describe("repository notes", () => {
  it("numbers the notes and keeps the newest", () => {
    const st = state();
    for (let i = 0; i < MAX_REPO_NOTES + 3; i++) addRepoNotes(st, { role: "planner", backend: "codex", round: 1, tree: "T1" }, [{ path: "package.json", note: `n${i}` }]);
    expect(st.repoNotes).toHaveLength(MAX_REPO_NOTES);
    expect(st.repoNotes![0]!.seq).toBe(4);
    expect(st.repoNotes!.at(-1)).toMatchObject({ seq: MAX_REPO_NOTES + 3, note: `n${MAX_REPO_NOTES + 2}`, tree: "T1" });
  });

  it("gives a role the notes that still hold, never those of the author whose work it judges", async () => {
    const st = state();
    addRepoNotes(st, { role: "planner", backend: "codex", round: 1, tree: "T1" }, [{ path: "src/core", note: "engine" }, { path: "package.json", note: "npm test" }]);
    addRepoNotes(st, { role: "plan_reviewer", backend: "claude", round: 1, tree: "T1" }, [{ path: "src/core/b.ts", note: "parser" }]);
    addRepoNotes(st, { role: "implementer", backend: "claude", round: 1, tree: "T2" }, [{ path: "src/core/a.ts", note: "now exports x" }]);
    const changes = changesOf({ "T1>T2": [["M", "src/core/a.ts"]], "T2>T2": [], "T1>T3": [], "T2>T3": [] });
    const paths = async (role: Parameters<typeof visibleRepoNotes>[1], tree: string) => (await visibleRepoNotes(st, role, tree, changes)).map((n) => `${n.role}:${n.path}`);
    // A change to a file under a folder note takes the folder's note too; the file next to it keeps its own.
    expect(await paths("implementer", "T2")).toEqual(["planner:package.json", "plan_reviewer:src/core/b.ts", "implementer:src/core/a.ts"]);
    // The verifier reviews what the builder planned and built: none of the builder's notes.
    expect(await paths("code_reviewer", "T2")).toEqual(["plan_reviewer:src/core/b.ts"]);
    expect(await paths("plan_reviewer", "T3")).toEqual(["plan_reviewer:src/core/b.ts", "implementer:src/core/a.ts"]);
    // A tree git can no longer diff takes its notes with it.
    expect(await paths("planner", "T4")).toEqual([]);
  });
});

describe("planTurn", () => {
  const session = { backend: "claude" as const, id: "s-1", tree: "T1", notes: 1, repoNotes: 1, planHash: "P1", reviewed: null };
  const changes = changesOf({ "T1>T2": [["M", "app.txt"]] });

  it("continues the role's session with what is new since its last turn", async () => {
    const st = state();
    const file = { id: "f1", name: "x.png" } as never;
    st.humanNotes = [{ at: "a", phase: "PLAN", note: "old" }, { at: "b", phase: "IMPLEMENT", note: "new", attachments: [file, file] }];
    addRepoNotes(st, { role: "planner", backend: "codex", round: 1, tree: "T2" }, [{ path: "package.json", note: "seen" }, { path: "package.json", note: "unseen" }]);
    st.sessions = { implementer: session };
    const turn = await planTurn({ state: st, role: "implementer", backend: "claude", keep: true, tree: "T2", planHash: "P1", changes });
    expect(turn.repoNotes.map((n) => n.note)).toEqual(["seen", "unseen"]);
    expect(turn.notesGiven).toBe(2);
    expect(turn.continuation).toMatchObject({ changed: [["M", "app.txt"]], knowsPlan: true, attachments: [file] });
    expect(turn.continuation!.notes.map((n) => n.note)).toEqual(["new"]);
    expect(turn.continuation!.repoNotes.map((n) => n.note)).toEqual(["unseen"]);
    expect((await planTurn({ state: st, role: "implementer", backend: "claude", keep: true, tree: "T2", planHash: "P2", changes })).continuation!.knowsPlan).toBe(false);
  });

  it("starts fresh when sessions are not kept, the role moved to the other CLI, or the change since cannot be told", async () => {
    const st = state();
    st.sessions = { implementer: session };
    const fresh = (o: { keep?: boolean; backend?: "codex" | "claude"; tree?: string }) =>
      planTurn({ state: st, role: "implementer", backend: o.backend ?? "claude", keep: o.keep ?? true, tree: o.tree ?? "T2", planHash: null, changes })
        .then((turn) => turn.continuation);
    expect(await fresh({})).not.toBeNull();
    expect(await fresh({ keep: false })).toBeNull();
    expect(await fresh({ backend: "codex" })).toBeNull();
    expect(await fresh({ tree: "T9" })).toBeNull();
    expect((await planTurn({ state: st, role: "code_reviewer", backend: "claude", keep: true, tree: "T2", planHash: null, changes })).continuation).toBeNull();
  });

  it("remembers the session a turn ran in, with the notes it now knows, and forgets one it cannot continue", async () => {
    const st = state();
    st.humanNotes = [{ at: "a", phase: "PLAN", note: "n" }];
    const turn = await planTurn({ state: st, role: "planner", backend: "codex", keep: true, tree: "T1", planHash: null, changes });
    // The turn's own notes come in before its session is remembered: its next turn is not given them again.
    addRepoNotes(st, { role: "planner", backend: "codex", round: 1, tree: "T1" }, [{ path: "package.json", note: "mine" }]);
    st.humanNotes.push({ at: "b", phase: "PLAN", note: "added while it ran" });
    rememberSession(st, "planner", { sessionId: "th-1", backend: "codex" }, turn, { tree: "T1b", planHash: "P1" });
    expect(st.sessions?.planner).toEqual({ backend: "codex", id: "th-1", tree: "T1b", notes: 1, repoNotes: 1, planHash: "P1", reviewed: null });
    rememberSession(st, "planner", { sessionId: null, backend: "codex" }, turn, { tree: "T1c", planHash: "P1" });
    expect(st.sessions?.planner).toBeUndefined();
    rememberSession(st, "planner", { sessionId: "th-2", backend: "codex" }, { ...turn, keep: false }, { tree: "T1c", planHash: "P1" });
    expect(st.sessions?.planner).toBeUndefined();
  });
});

describe("the builder's and the verifier's sessions", () => {
  type Step = "planner" | "plan_reviewer" | "implementer" | "code_reviewer";
  const changes = changesOf({ "T1>T2": [["M", "app.txt"]], "T2>T3": [], "T1>T3": [["M", "app.txt"]] });
  /** A turn of `role` against tree `tree`, in the slot of what it does. */
  const turnOf = (st: RunState, role: Step, o: { backend?: "claude" | "codex"; tree?: string; planHash?: string | null; answer?: string | null; keeps?: boolean } = {}) =>
    planTurn({
      state: st, role, backend: o.backend ?? "claude", keep: o.keeps ?? true, slot: sessionSlot(role, o.keeps ?? true), tree: o.tree ?? "T2",
      planHash: o.planHash ?? null, answer: o.answer ?? null, changes,
    });

  it("keeps a session by what its role does, whichever CLI plays it; none when the role's sessions are off", () => {
    expect([sessionSlot("planner", true), sessionSlot("implementer", true)]).toEqual(["builder", "builder"]);
    expect([sessionSlot("plan_reviewer", true), sessionSlot("code_reviewer", true)]).toEqual(["verifier", "verifier"]);
    expect([sessionSlot("implementer", false), sessionSlot("code_reviewer", false)]).toEqual([null, null]);
  });

  it("lets the builder implement in the session it planned in, told only what is new, never its own notes again", async () => {
    const st = state();
    st.humanNotes = [{ at: "a", phase: "PLAN", note: "given to the planner" }];
    const plan = await turnOf(st, "planner", { tree: "T1" });
    expect([plan.slot, plan.continuation]).toEqual(["builder", null]);
    addRepoNotes(st, { role: "planner", backend: "claude", round: 1, tree: "T1" }, [{ path: "package.json", note: "PLANNER-NOTE" }]);
    rememberSession(st, "planner", { sessionId: "b-1", backend: "claude", resumed: false }, plan, { tree: "T1", planHash: "P1", answer: "PLAN-1" });
    expect(st.sessions).toEqual({
      builder: { backend: "claude", id: "b-1", tree: "T1", notes: 1, repoNotes: 1, planHash: "P1", reviewed: null, role: "planner", answers: { planner: "PLAN-1" } },
    });
    st.humanNotes.push({ at: "b", phase: "IMPLEMENT", note: "new to the session" });
    const impl = await turnOf(st, "implementer", { planHash: "P1" });
    expect(impl.continuation).toMatchObject({ from: "planner", knowsPlan: true, knowsAnswer: true, changed: [["M", "app.txt"]], repoNotes: [] });
    expect(impl.continuation!.session.id).toBe("b-1");
    expect(impl.continuation!.notes.map((n) => n.note)).toEqual(["new to the session"]);
    rememberSession(st, "implementer", { sessionId: "b-1", backend: "claude", resumed: true }, impl, { tree: "T3", planHash: "P1", answer: "REPORT-1" });
    expect(st.sessions!.builder).toEqual({
      backend: "claude", id: "b-1", tree: "T3", notes: 2, repoNotes: 1, planHash: "P1", reviewed: null, role: "implementer",
      answers: { planner: "PLAN-1", implementer: "REPORT-1" },
    });
    // A re-plan goes on in it too, and knows when the plan it refers to is not its last one.
    const again = await turnOf(st, "planner", { tree: "T3", answer: "PLAN-1" });
    expect(again.continuation).toMatchObject({ from: "implementer", knowsAnswer: true, changed: [] });
    expect((await turnOf(st, "planner", { tree: "T3", answer: "PLAN-OTHER" })).continuation!.knowsAnswer).toBe(false);
  });

  it("lets the verifier review in the session it checked the plan in, never given the builder's notes", async () => {
    const st = state();
    addRepoNotes(st, { role: "planner", backend: "claude", round: 1, tree: "T1" }, [{ path: "package.json", note: "PLANNER-NOTE" }]);
    const check = await turnOf(st, "plan_reviewer", { backend: "codex", tree: "T1" });
    expect([check.slot, check.repoNotes]).toEqual(["verifier", []]);
    addRepoNotes(st, { role: "plan_reviewer", backend: "codex", round: 1, tree: "T1" }, [{ path: "src/core/b.ts", note: "CRITIC-NOTE" }]);
    rememberSession(st, "plan_reviewer", { sessionId: "v-1", backend: "codex", resumed: false }, check, { tree: "T1", planHash: "P1", answer: "CRITIQUE-1" });
    expect(st.sessions!.verifier).toMatchObject({ id: "v-1", role: "plan_reviewer", withheld: [1] });
    addRepoNotes(st, { role: "implementer", backend: "claude", round: 1, tree: "T1" }, [{ path: "src/core/a.ts", note: "IMPL-NOTE" }]);
    const review = await turnOf(st, "code_reviewer", { backend: "codex", tree: "T2", planHash: "P1" });
    expect(review.continuation).toMatchObject({ from: "plan_reviewer", knowsPlan: true, repoNotes: [] });
    expect(review.continuation!.session.id).toBe("v-1");
    rememberSession(st, "code_reviewer", { sessionId: "v-1", backend: "codex", resumed: true }, review, { tree: "T2", planHash: "P1", reviewed: "R1", answer: "REVIEW-1" });
    expect(st.sessions!.verifier).toMatchObject({ role: "code_reviewer", reviewed: "R1", answers: { plan_reviewer: "CRITIQUE-1", code_reviewer: "REVIEW-1" }, withheld: [1, 3] });
  });

  it("swaps the sessions: the new builder goes on where it verified, with the notes it was withheld; the new verifier starts fresh", async () => {
    const st = state();
    addRepoNotes(st, { role: "planner", backend: "claude", round: 1, tree: "T1" }, [{ path: "package.json", note: "PLANNER-NOTE" }]);
    st.sessions = {
      builder: { backend: "claude", id: "b-1", tree: "T1", notes: 0, repoNotes: 1, planHash: "P1", reviewed: null, role: "implementer", answers: {} },
      verifier: { backend: "codex", id: "v-1", tree: "T1", notes: 0, repoNotes: 1, planHash: "P1", reviewed: "R1", role: "code_reviewer", answers: {}, withheld: [1] },
    };
    swapSessions(st);
    expect(Object.keys(st.sessions!)).toEqual(["builder"]);
    const impl = await turnOf(st, "implementer", { backend: "codex", tree: "T1", planHash: "P1" });
    expect(impl.continuation).toMatchObject({ from: "code_reviewer", knowsPlan: true });
    expect(impl.continuation!.session.id).toBe("v-1");
    expect(impl.continuation!.repoNotes.map((n) => n.note)).toEqual(["PLANNER-NOTE"]);
    expect((await turnOf(st, "code_reviewer", { backend: "claude", tree: "T1" })).continuation).toBeNull();
    // A run with no sessions has nothing to swap.
    const none = state();
    swapSessions(none);
    expect(none.sessions).toBeUndefined();
  });

  it("starts the record over after a fresh session (a lost one), and keeps none when the CLI named none", async () => {
    const st = state();
    st.sessions = { builder: { backend: "claude", id: "gone", tree: "T1", notes: 0, repoNotes: 0, planHash: "P1", reviewed: null, role: "planner", answers: { planner: "P0" } } };
    const impl = await turnOf(st, "implementer", { planHash: "P1" });
    expect(impl.continuation!.session.id).toBe("gone");
    // The CLI lost it: the runner's fresh attempt answered, with the whole prompt.
    rememberSession(st, "implementer", { sessionId: "fresh", backend: "claude", resumed: false }, impl, { tree: "T2", planHash: "P1", answer: "R1" });
    expect(st.sessions!.builder).toEqual({ backend: "claude", id: "fresh", tree: "T2", notes: 0, repoNotes: 0, planHash: "P1", reviewed: null, role: "implementer", answers: { implementer: "R1" } });
    rememberSession(st, "implementer", { sessionId: null, backend: "claude", resumed: false }, impl, { tree: "T2", planHash: "P1", answer: "R1" });
    expect(st.sessions!.builder).toBeUndefined();
  });

  it("leaves the slot's session alone for a role whose sessions are off", async () => {
    const st = state();
    const kept = { backend: "claude" as const, id: "b-1", tree: "T1", notes: 0, repoNotes: 0, planHash: "P1", reviewed: null, role: "planner" as const, answers: {} };
    st.sessions = { builder: kept };
    const alone = await turnOf(st, "implementer", { keeps: false });
    expect([alone.slot, alone.keep, alone.continuation]).toEqual([null, false, null]);
    rememberSession(st, "implementer", { sessionId: "own", backend: "claude", resumed: false }, alone, { tree: "T2", planHash: "P1", answer: "R1" });
    expect(st.sessions).toEqual({ builder: kept });
  });

  it("continues an older run's sessions: the critic's shared one by the implementer, a role's own by that role alone", async () => {
    const st = state();
    addRepoNotes(st, { role: "planner", backend: "codex", round: 1, tree: "T1" }, [{ path: "package.json", note: "PLANNER-NOTE" }]);
    const legacy = (id: string, notes: number) => ({ backend: "claude" as const, id, tree: "T1", notes, repoNotes: 1, planHash: "P1", reviewed: null });
    st.humanNotes = [{ at: "a", phase: "PLAN", note: "one" }];
    st.sessions = { [SHARED_SESSION]: { ...legacy("shared-old", 1), role: "plan_reviewer", answers: { plan_reviewer: "C1" }, withheld: [1] } };
    const impl = await turnOf(st, "implementer", { tree: "T1", planHash: "P1" });
    expect(impl.continuation!.session.id).toBe("shared-old");
    expect(impl.continuation).toMatchObject({ from: "plan_reviewer", knowsPlan: true, notes: [] });
    // The critic was withheld the planner's note; the implementer is given it.
    expect(impl.continuation!.repoNotes.map((n) => n.note)).toEqual(["PLANNER-NOTE"]);
    rememberSession(st, "implementer", { sessionId: "shared-old", backend: "claude", resumed: true }, impl, { tree: "T1", planHash: "P1", answer: "R1" });
    expect(st.sessions).toEqual({ builder: { ...legacy("shared-old", 1), role: "implementer", answers: { plan_reviewer: "C1", implementer: "R1" } } });
    // A role's own session from before is continued by that role alone, with the notes it could not see withheld.
    const old = state();
    addRepoNotes(old, { role: "planner", backend: "codex", round: 1, tree: "T1" }, [{ path: "package.json", note: "PLANNER-NOTE" }]);
    old.sessions = { code_reviewer: { ...legacy("review-old", 0), backend: "codex" } };
    expect((await turnOf(old, "plan_reviewer", { backend: "codex", tree: "T1" })).continuation).toBeNull();
    const review = await turnOf(old, "code_reviewer", { backend: "codex", tree: "T1" });
    expect(review.continuation!.session.id).toBe("review-old");
    rememberSession(old, "code_reviewer", { sessionId: "review-old", backend: "codex", resumed: true }, review, { tree: "T1", planHash: "P1", answer: "V1" });
    expect(old.sessions).toEqual({ verifier: expect.objectContaining({ id: "review-old", role: "code_reviewer", withheld: [1] }) });
  });
});
