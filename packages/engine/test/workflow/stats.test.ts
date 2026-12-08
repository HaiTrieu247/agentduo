import { describe, expect, it } from "vitest";
import type { ModeName } from "../../src/config/config.js";
import { newState, type RunState, type Verification } from "../../src/workflow/state.js";
import { runStats, statsLines } from "../../src/workflow/stats.js";

/** A run that ended in `phase` in `mode`, with what `runMetrics` reads. */
function run(mode: ModeName, phase: RunState["phase"], o: {
  calls?: number; tokens?: number; cost?: number; minutes?: number; firstReview?: boolean; fixRounds?: number; decisions?: number;
  verified?: boolean; unpriced?: number; raisedFrom?: ModeName; swapped?: boolean;
} = {}): RunState {
  const st = newState(`r-${mode}-${Math.random()}`, "task", { planVersions: 2, fixRounds: 2 });
  st.phase = phase;
  st.mode = {
    choice: "auto", name: mode, initial: o.raisedFrom ?? mode, decided: true, reason: "x",
    changes: o.raisedFrom ? [{ from: o.raisedFrom, to: mode, signal: "plan", reason: "y", phase: "PLAN", round: 1, at: "" }] : [],
  };
  st.agentCalls = o.calls ?? 3;
  st.tokens = o.tokens ?? 1000;
  st.costUsd = o.cost ?? 0;
  st.activeSec = (o.minutes ?? 1) * 60;
  st.unpricedCalls = o.unpriced ?? 0;
  st.fixRounds = o.fixRounds ?? 0;
  if (o.firstReview !== undefined) st.firstReview = { round: 1, approved: o.firstReview };
  if (o.swapped) st.swap = { round: 2, reason: "stalled", at: "" } as RunState["swap"];
  st.history = Array.from({ length: o.decisions ?? 0 }, (_, i) => ({
    step: i + 1, phase: "HUMAN_REVIEW" as const, round: 1, agent: "orchestrator", status: "plan_ready", summary: "", kind: "warn" as const, at: "", artifact: null,
  }));
  if (phase === "DONE") st.verification = { status: o.verified === false ? "not_enforced" : "verified", gates: [] } as unknown as Verification;
  return st;
}

describe("duo stats: the pipeline's runs by mode", () => {
  it("sums each mode the runs ended in, then every run, with the rates over the runs they apply to", () => {
    const stats = runStats([
      run("fast", "DONE", { calls: 2, tokens: 1000, cost: 0.1, minutes: 2, firstReview: true }),
      run("fast", "DONE", { calls: 4, tokens: 3000, cost: 0.3, minutes: 4 }),
      run("balanced", "DONE", { calls: 6, cost: 1, minutes: 10, firstReview: false, fixRounds: 1, verified: false, unpriced: 3 }),
      run("balanced", "HUMAN_REVIEW", { calls: 8, cost: 1, firstReview: false, fixRounds: 2, decisions: 2, unpriced: 4 }),
      run("deep", "ABORTED", { calls: 9, decisions: 1, raisedFrom: "balanced", swapped: true }),
    ]);
    expect(stats.map((s) => s.mode)).toEqual(["fast", "balanced", "deep", "all"]);
    const [fast, balanced, deep, all] = stats;
    expect(fast).toMatchObject({
      runs: 2, done: 2, open: 0, aborted: 0, agentCallsPerRun: 3, tokensPerRun: 2000, minutes: { p50: 2, p95: 4 },
      // Only one of them was reviewed, and its first review approved.
      firstPassRate: 1, fixRate: 0, decisionsPerRun: 0, verifiedRate: 1, costPerDone: 0.2,
    });
    expect(balanced).toMatchObject({
      runs: 2, done: 1, open: 1, firstPassRate: 0, fixRate: 1, decisionsPerRun: 1, verifiedRate: 0, costPerDone: 2, unpricedCalls: 7, minutes: { p50: 10, p95: 10 },
    });
    // No run ended DONE: nothing to time or to divide the cost by.
    expect(deep).toMatchObject({ runs: 1, done: 0, aborted: 1, minutes: null, firstPassRate: null, verifiedRate: null, costPerDone: null, raised: 1, swapped: 1 });
    expect(all).toMatchObject({ runs: 5, done: 3, open: 1, aborted: 1, agentCallsPerRun: 5.8, firstPassRate: 1 / 3, raised: 1, swapped: 1 });
  });

  it("reads a run from before modes by its profile, and has only the total with no run", () => {
    const old = newState("old", "task", { planVersions: 4, fixRounds: 5 });
    delete (old as Partial<RunState>).mode;
    old.profile = { initial: "thorough", name: "thorough", changes: [] };
    expect(runStats([old]).map((s) => [s.mode, s.runs])).toEqual([["deep", 1], ["all", 1]]);
    expect(runStats([]).map((s) => [s.mode, s.runs])).toEqual([["all", 0]]);
  });

  it("prints a row per mode under a header, and what the numbers leave out", () => {
    const lines = statsLines(runStats([run("fast", "DONE", { calls: 2, cost: 0.1, minutes: 2, firstReview: true, unpriced: 1 }), run("deep", "ABORTED", { raisedFrom: "fast" })]));
    expect(lines[0]).toMatch(/^mode\s+runs\s+done\s+open\s+calls\/run\s+tokens\/run\s+P50 min\s+P95 min\s+first pass\s+fixed\s+decisions\/run\s+verified\s+cost\/done$/);
    expect(lines[1]).toMatch(/^fast\s+1\s+1\s+0\s+2\s+1000\s+2\s+2\s+100%\s+0%\s+0\s+100%\s+\$0\.10$/);
    expect(lines[2]).toMatch(/^deep\s+1\s+0\s+0\s+3\s+1000\s+–\s+–\s+–\s+0%\s+0\s+–\s+–$/);
    expect(lines[3]).toMatch(/^all\s+2\s+1\s+0/);
    expect(lines).toContain("cost/done counts the cost the CLIs reported: 1 Codex call(s) reported none.");
    expect(lines).toContain("1 run(s) raised their mode (counted in the mode they ended in); 0 switched builder and verifier.");
  });
});
