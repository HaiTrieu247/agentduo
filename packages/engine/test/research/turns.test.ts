import { describe, expect, it } from "vitest";
import type { IdeaPlan, ResearchState, ResearchWaiting } from "../../src/research/model.js";
import { advisorActions } from "../../src/research/prompts.js";
import { newResearchState } from "../../src/research/state.js";
import { advisorProblems, briefProblems, type AdvisorOut } from "../../src/research/turns.js";

const plan = (idea: string, status: IdeaPlan["status"]): IdeaPlan => ({ idea, versions: [], critiques: [], status, frozen: null });

/** A run in PLAN with I1 frozen, I3 drafting, I5 contested and I6 dropped. */
function planning(waiting: ResearchWaiting["kind"] | null = null): ResearchState {
  const s = newResearchState("r1", "q");
  s.approvedBrief = 1;
  s.phase = "PLAN";
  s.plans = [plan("I1", "frozen"), plan("I3", "drafting"), plan("I5", "contested"), plan("I6", "dropped")];
  s.waiting = waiting ? { kind: waiting, requestId: "q1" } : null;
  return s;
}

const drop = (...ideas: string[]): AdvisorOut => ({ message: null, action: { kind: "drop_plans", drop_plans: { ideas } } });

describe("drop_plans", () => {
  it("is offered in a conversation while a plan is not frozen and nothing but the advisor's questions or the contested plans wait for you", () => {
    expect(advisorActions(planning(), { kind: "conversation" })).toContain("drop_plans");
    expect(advisorActions(planning("questions"), { kind: "conversation" })).toContain("drop_plans");
    expect(advisorActions(planning("plans"), { kind: "conversation" })).toContain("drop_plans");
    // Another request waits: the run asks one thing at a time.
    expect(advisorActions(planning("dossier"), { kind: "conversation" })).not.toContain("drop_plans");
    expect(advisorActions(planning("drop_plans"), { kind: "conversation" })).not.toContain("drop_plans");
    // Not on another occasion, before the brief, or with no plan left to drop.
    expect(advisorActions(planning(), { kind: "ideas" })).not.toContain("drop_plans");
    const before = planning();
    before.approvedBrief = null;
    expect(advisorActions(before, { kind: "conversation" })).not.toContain("drop_plans");
    const settled = planning();
    settled.plans = settled.plans.filter((p) => p.status === "frozen" || p.status === "dropped");
    expect(advisorActions(settled, { kind: "conversation" })).not.toContain("drop_plans");
  });

  it("names only plans not frozen, each once, and says what to correct otherwise", () => {
    const s = planning();
    const actions = advisorActions(s, { kind: "conversation" });
    expect(advisorProblems(drop("I3", "I5"), actions, s)).toEqual([]);
    expect(advisorProblems(drop(), actions, s)).toEqual(["action.drop_plans.ideas is empty: name the ideas whose plans the user asked to stop"]);
    expect(advisorProblems(drop("I1", "I3", "I3", "I6", "I9"), actions, s)).toEqual([
      "action.drop_plans.ideas: I1 is frozen; only a plan not frozen can be dropped (I3, I5)",
      "action.drop_plans.ideas: I3 is named twice",
      "action.drop_plans.ideas: I6 is dropped already; only a plan not frozen can be dropped (I3, I5)",
      "action.drop_plans.ideas: I9 has no plan; only a plan not frozen can be dropped (I3, I5)",
    ]);
    expect(advisorProblems(drop("I3"), advisorActions(s, { kind: "ideas" }), s)).toEqual(["action.kind 'drop_plans' is not allowed now; allowed: none"]);
  });
});

describe("the brief's comparisons", () => {
  const brief = (comparisons: Array<{ id: string; question: string; evidence: string }>) => ({
    title: "Memory in stream clustering", question: "Can peak memory drop while quality holds?", scope: [], out_of_scope: [], seeds: [], seeds_only: false,
    evidence: "Measured runs", contribution: "A method that uses less memory at the same quality", comparisons, criteria: [{ id: "K1", criterion: "Feasibility" }],
    cutoff: null, notes: null,
  });

  it("are Q1, Q2…, each once, each a part of the answer with the least evidence that settles it", () => {
    expect(briefProblems(brief([
      { id: "Q1", question: "Does peak memory drop?", evidence: "Peak memory of the method against the baseline on the same streams" },
      { id: "Q2", question: "Does quality hold?", evidence: "NMI of both on the same streams, within the allowed loss" },
    ]))).toEqual([]);
    // A study that tests nothing may have none.
    expect(briefProblems(brief([]))).toEqual([]);
    expect(briefProblems(brief([
      { id: "C1", question: "Memory?", evidence: "Peak memory" },
      { id: "Q2", question: "", evidence: "NMI" },
      { id: "Q2", question: "Quality?", evidence: " " },
    ]))).toEqual([
      "brief.comparisons[0].id must be Q1, Q2…",
      "brief.comparisons[1].question is empty",
      "brief.comparisons[2].id 'Q2' is used twice",
      "brief.comparisons[2].evidence is empty: say what is measured, against what, on what",
    ]);
  });
});
