import { describe, expect, it } from "vitest";
import { contractRevisionProblems } from "../../src/research/experiments/contract.js";
import type { ContractBody } from "../../src/research/model.js";
import {
  changedParts, changesText, diffUnits, filesDiff, keptIssue, nextKey, partsDiff, PLAN_PARTS, reviewContext, reviewProblems, unitDiff, type ReviewContext,
  type ReviewedIssue,
} from "../../src/research/revisions.js";
import { planProblems, revisedPlan, type PlanOut } from "../../src/research/turns.js";
import { emptyResearch, planBody, researchOut } from "../helpers/research-builders.js";

const s = emptyResearch();
const none = Object.fromEntries(PLAN_PARTS.map((k) => [k, null])) as PlanOut["plan"];
const out = (plan: Partial<PlanOut["plan"]>, answers: PlanOut["answers"] = []): PlanOut => ({ plan: { ...none, ...plan }, answers, sources: [], claims: [] });

describe("what a revision changed", () => {
  it("compares the parts, white space aside", () => {
    const a = planBody();
    expect(changedParts(a, { ...a, hypothesis: `  ${a.hypothesis.replace(" ", "\n ")} ` }, PLAN_PARTS)).toEqual([]);
    expect(changedParts(a, { ...a, risks: [...a.risks, "More"], compute: "Two GPU-days" }, PLAN_PARTS)).toEqual(["compute", "risks"]);
  });

  it("gives the next key in the form of the keys used", () => {
    expect(nextKey(["p1", "p2", "p13", "x7"])).toBe("p14");
    expect(nextKey(["k1"])).toBe("k2");
    expect(nextKey(["rule-a"])).toBeNull();
    expect(nextKey([])).toBeNull();
  });

  it("tells the critic which parts changed, for which issues, and which are as they were", () => {
    expect(changesText(3, ["baselines"], ["hypothesis", "baselines", "risks"], [{ issue: "p2", answer: "Added", parts: ["baselines"] }]))
      .toBe("## What changed from v2\nChanged: baselines (for p2).\nUnchanged, as v2 had them: hypothesis, risks.");
    expect(changesText(2, [], ["hypothesis"], [])).toBe("## What changed from v1\nNothing changed: every part is as v1 had it.");
  });
});

describe("the changes a critic is shown", () => {
  it("cuts a text into sentences and a list into items marked •, numbers kept whole", () => {
    expect(diffUnits("P1 holds at 0.05. P2 does not; it fails.\nP3 is open")).toEqual(["P1 holds at 0.05.", "P2 does not;", "it fails.", "P3 is open"]);
    expect(diffUnits(["Single order. As before.", "MT-Bench judge"])).toEqual(["• Single order.", "As before.", "• MT-Bench judge"]);
    expect(diffUnits(null)).toEqual([]);
  });

  it("shows what was removed and added, and counts what stayed", () => {
    expect(unitDiff(["a", "b", "c", "d"], ["a", "b", "x", "d", "e"])).toBe("  (2 unchanged)\n+ x\n- c\n  (1 unchanged)\n+ e");
    expect(unitDiff(["a"], ["a"])).toBe("");
  });

  it("gives each changed part under its title and the answers that changed it: a criterion loosened in passing shows", () => {
    const v4 = { supports: "Supported when P1 = S. P3 = S. The rest is I.", risks: ["API cost"] };
    const v5 = { supports: "Steps first. Supported when P1 = S. P3a = S, P3b in {S, I}. The rest is I.", risks: ["API cost"] };
    expect(partsDiff(v4, v5, ["supports"], [{ issue: "p4", answer: "Ordered the steps", parts: ["supports"] }], (p) => p.toUpperCase()))
      .toBe("### SUPPORTS (for p4)\n+ Steps first.\n  (1 unchanged)\n+ P3a = S, P3b in {S, I}.\n- P3 = S.\n  (1 unchanged)");
  });

  it("gives the files of a folder line by line, new and removed ones named, binary ones to be read", () => {
    expect(filesDiff({ "score.mjs": "a\nb\n", "old.py": "x", "data.bin": null }, { "score.mjs": "a\nc\n", "new.py": "y\n", "data.bin": null }, "eval/")).toBe(
      "### eval/new.py (new)\n+ y\n### eval/old.py (removed)\n### eval/score.mjs\n  (1 unchanged)\n+ c\n- b");
    expect(filesDiff({}, { "w.bin": null })).toBe("### w.bin (new)\n(binary or large: read it)");
  });
});

describe("a plan's revision", () => {
  const v1 = planBody();

  it("the first version gives every part", () => {
    expect(planProblems(out({ ...v1, risks: null }), [], s, { previous: null, note: false })).toEqual(["plan.risks is null: the first version gives every part"]);
    expect(planProblems(out(v1), [], s, { previous: null, note: false })).toEqual([]);
  });

  it("keeps each part given null word for word, and takes the parts given", () => {
    expect(revisedPlan(v1, { ...none, baselines: ["Single order", "MT-Bench judge"] })).toEqual({ ...v1, baselines: ["Single order", "MT-Bench judge"] });
  });

  it("refuses a part changed that no answer names, and takes it named", () => {
    const changed = out({ baselines: ["Single order", "MT-Bench judge"], risks: ["API cost", "Judge refusals"] }, [researchOut.answer("p1", "Added a judge", ["baselines"])]);
    expect(planProblems(changed, ["p1"], s, { previous: v1, note: false })).toEqual([
      "plan.risks differs from the version before, but no answer names it in parts: give null for risks to keep it as it was, or, when an issue " +
      "needs the change, name it in that issue's answer",
    ]);
    const named = out({ baselines: ["Single order", "MT-Bench judge"], risks: ["API cost", "Judge refusals"] }, [researchOut.answer("p1", "Added a judge", ["baselines", "risks"])]);
    expect(planProblems(named, ["p1"], s, { previous: v1, note: false })).toEqual([]);
    // A part given as it was is no change.
    expect(planProblems(out({ risks: [...v1.risks] }, [researchOut.answer("p1", "Not needed")]), ["p1"], s, { previous: v1, note: false })).toEqual([]);
  });

  it("answers your words for the version as the issue user, and only then", () => {
    const answered = out({}, [researchOut.answer("p1", "Not needed")]);
    expect(planProblems(answered, ["p1"], s, { previous: v1, note: true })).toEqual(["answers: answer what the user asked for this version, as the issue user"]);
    const withUser = out({}, [researchOut.answer("p1", "Not needed"), researchOut.answer("user", "Done")]);
    expect(planProblems(withUser, ["p1"], s, { previous: v1, note: false })).toEqual(["answers: 'user' is not an issue of the critique (p1)"]);
    expect(planProblems(withUser, ["p1"], s, { previous: v1, note: true })).toEqual([]);
  });
});

describe("a review of a revision", () => {
  const issue = (key: string, over: Partial<ReviewedIssue> = {}): ReviewedIssue => ({ key, severity: "high", parts: ["baselines"], unsettled: null, late_reason: null, ...over });
  const second: ReviewContext = { version: 2, previous: ["p1", "p2"], used: ["p1", "p2", "p3"], changed: ["baselines"], blocking: ["critical", "high"] };

  it("names the parts of each issue, the first review too", () => {
    expect(reviewProblems([issue("p1", { parts: [] })], { ...second, previous: null, used: [] })).toEqual(["issues[0] (p1).parts: name the parts the issue is about"]);
    expect(reviewProblems([issue("p1")], { ...second, previous: null, used: [] })).toEqual([]);
  });

  it("keeps an id only with why the answer does not settle it", () => {
    expect(reviewProblems([issue("p1")], second)).toEqual([
      "issues[0] (p1) keeps an issue of your review of v1: say in unsettled why the PI's answer and change do not settle it as you raised it; a " +
      "concern that is left after the fix, or that the fix brings, is a new issue with a new key (p4 or above)",
    ]);
    expect(reviewProblems([issue("p1", { unsettled: "The judge is the same model" })], second)).toEqual([]);
  });

  it("gives a new concern a new key, never one a revision settled", () => {
    expect(reviewProblems([issue("p3")], second)).toEqual(["issues[0] (p3): p3 was an issue of an earlier review that a revision settled; a new concern takes a new key (p4 or above)"]);
  });

  it("takes a new issue only on what the revision changed; on the rest, only a critical one with a late reason", () => {
    const refused = "issues[0] (p4) is a new issue on risks, which v2 did not change: a revision is reviewed on what it changed (baselines). Leave it " +
      "out, unless it is critical (what is there cannot be used as it stands); then say in late_reason why you did not raise it on v1";
    expect(reviewProblems([issue("p4", { parts: ["risks"] })], second)).toEqual([refused]);
    expect(reviewProblems([issue("p4", { parts: ["risks"], severity: "medium" })], second)).toEqual([refused]);
    expect(reviewProblems([issue("p4", { parts: ["risks"], late_reason: "Only the new baseline shows the cost" })], second)).toEqual([refused]);
    expect(reviewProblems([issue("p4", { parts: ["risks"], severity: "critical", late_reason: "The data it needs is gone" })], second)).toEqual([]);
    expect(reviewProblems([issue("p4", { parts: ["risks", "baselines"] })], second)).toEqual([]);
  });

  it("is checked against the review of the version before and the parts that changed, and keeps why only where it counts", () => {
    const v1 = planBody();
    const c = reviewContext([v1, { ...v1, steps: ["Collect", "Judge twice"] }], [{ version: 1, issues: [{ id: "p1" }] }], PLAN_PARTS, ["high"]);
    expect(c).toEqual({ version: 2, previous: ["p1"], used: ["p1"], changed: ["steps"], blocking: ["high"] });
    const x = { key: "p1", severity: "high", kind: "validity", issue: " Still one judge ", parts: ["steps"], unsettled: "Same judge", late_reason: "ignored" };
    expect(keptIssue(x, c)).toEqual({ id: "p1", severity: "high", kind: "validity", issue: "Still one judge", parts: ["steps"], unsettled: "Same judge", late: null });
    expect(keptIssue({ ...x, key: "p2" }, c)).toMatchObject({ id: "p2", unsettled: null, late: "ignored" });
  });
});

describe("a contract's revision", () => {
  const c1 = researchOut.contract({ seeds: 1 }).contract as ContractBody;

  it("refuses a part or a file of eval/ changed that no answer names, and an answer to nothing it owes", () => {
    const d = { contract: { ...c1, seeds: 3 }, answers: [researchOut.answer("k1", "Tightened", ["supports"]), researchOut.answer("k9", "Also")] };
    expect(contractRevisionProblems(c1, 1, d, ["k1"], ["score.mjs", "extra.mjs (new)"])).toEqual([
      "answers: 'k9' is not an issue this version answers (k1)",
      "contract.seeds differs from v1, but no answer names it in parts: keep it as v1 has it, or, when an issue needs the change, name it in that issue's answer",
      "the files of eval/ changed from v1 (score.mjs, extra.mjs (new)), but no answer names evaluator in parts: put them back as v1 had them, or, " +
      "when an issue needs the change, name evaluator in that issue's answer",
    ]);
    const named = { contract: { ...c1, seeds: 3 }, answers: [researchOut.answer("k1", "Tightened", ["seeds", "evaluator"])] };
    expect(contractRevisionProblems(c1, 1, named, ["k1"], ["score.mjs"])).toEqual([]);
    expect(contractRevisionProblems(null, 0, d, [], ["score.mjs"])).toEqual([]);
  });
});
