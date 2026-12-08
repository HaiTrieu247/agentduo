import { describe, expect, it } from "vitest";
import { loadSchema, SCHEMA_NAMES, strictProblems, validateOutput } from "../../src/agents/schema.js";
import { approval, critique, finding, impl, issue, plan, plannerAsk, plannerPlan, plannerQuestion, review } from "../helpers/builders.js";
import { askException, governance, reportIssue, teamAnswer, teamCheck, teamPm, teamPlan, teamReview, teamTests, teamTriage, teamWork } from "../helpers/team-builders.js";
import { researchOut } from "../helpers/research-builders.js";

describe("schemas", () => {
  it("are compatible with OpenAI strict structured outputs", () => {
    for (const name of SCHEMA_NAMES) expect(strictProblems(loadSchema(name)), name).toEqual([]);
  });

  it("accept the builders' outputs", () => {
    const samples = {
      plan: plan(), planner: plannerPlan(), plan_critique: critique(false, [issue("C1")]), plan_approval: approval(true),
      implementation: impl("completed", ["F1"]), review: review(false, [finding("F1")], [], "a".repeat(40)),
      team_pm: teamPm.brief(), team_plan: teamPlan(), team_work: teamWork(), team_review: teamReview("changes"), team_tests: teamTests(),
      team_check: teamCheck("fail"), team_triage: teamTriage("add_tasks"), team_answer: teamAnswer(),
      research_advisor: researchOut.advisor.brief(), research_topics: researchOut.topics(), research_survey: researchOut.survey(),
      research_support: researchOut.support(["C1"]), research_gaps: researchOut.gaps(), research_gap_check: researchOut.gapCheck(["G1"]),
      research_ideas: researchOut.ideas(), research_novelty: researchOut.novelty(["I1"]), research_ranking: researchOut.ranking(["I1", "I2"]),
      research_plan: researchOut.plan(), research_critique: researchOut.critique("revise"),
      research_contract: researchOut.contract(), research_contract_check: researchOut.contractCheck("revise"), research_engineer: researchOut.engineer(), research_assets: researchOut.assets(), research_dev_proposal: researchOut.devProposal(),
      research_evidence: researchOut.evidence(), research_evidence_check: researchOut.evidenceCheck("revise", [{}]),
      research_run_review: researchOut.runReview("fix"), research_paper: researchOut.paper(), research_paper_review: researchOut.paperReview(),
      research_reader: researchOut.reader(), research_reader_final: researchOut.readerFinal([["RC1", "partly"]]), research_chair_note: researchOut.chairNote(),
      research_author_response: researchOut.authorResponse([["RC1", "pointer", "Appendix A"], ["RC2", "future_work", null]]), research_meta_review: researchOut.metaReview(),
      research_review_triage: researchOut.triage([["RC1", "action", "w1"], ["RC2", "settled", null]], [researchOut.textWork("w1")], [researchOut.verifiedError("e1", ["RC1"], "w1")]),
      research_revision_review: researchOut.revisionReview(7, [["E1", "resolved"]]),
    } as const;
    for (const sample of [researchOut.advisor.runSetup(), researchOut.advisor.paperSetup()]) expect(validateOutput("research_advisor", sample)).toEqual([]);
    for (const name of SCHEMA_NAMES) expect(validateOutput(name, samples[name]), name).toEqual([]);
  });

  it("accept every action of the PM's turn", () => {
    const turns = [teamPm.none(), teamPm.questions(), teamPm.brief(), teamPm.planReview(true), teamPm.planReview(false), teamPm.leadNote(),
      teamPm.teamAnswer("q1"), teamPm.changeRequest(), teamPm.acceptance("partly"), teamPm.escalate("T1-E1"), teamPm.areas([{ group: "web", criteria: ["AC1"] }]),
      teamPm.ruleLesson("I1"), teamPm.ruleLesson("I1", null), teamPm.exceptionProposal("X1"), teamPm.exceptionProposal("X2", { unit: { kind: "integration", id: "run" } }),
      teamPm.exceptionDecline("X1"), teamPm.ruleQuestion({ exceptionId: "X1" }), teamPm.ruleQuestion({ incidentId: "I1" })];
    for (const turn of turns) expect(validateOutput("team_pm", turn), turn.action.kind).toEqual([]);
    expect(validateOutput("team_pm", { message: null, action: { kind: "brief" } })).not.toEqual([]);
  });

  it("accept every action of the research advisor's turn, and a ranking's duel", () => {
    for (const turn of [researchOut.advisor.none(), researchOut.advisor.questions(), researchOut.advisor.brief(), researchOut.advisor.changeBrief(), researchOut.advisor.summary()]) {
      expect(validateOutput("research_advisor", turn), turn.action.kind).toEqual([]);
    }
    expect(validateOutput("research_ranking", researchOut.ranking(["I1", "I2"], { winner: "I2", reason: "simpler" }))).toEqual([]);
    expect(validateOutput("research_advisor", { message: null, action: { kind: "brief" } })).not.toEqual([]);
  });

  describe("rules governance", () => {
    const member = ["team_plan", "team_work", "team_review", "team_tests", "team_check", "team_triage", "team_answer"] as const;
    const outputs = {
      team_plan: teamPlan, team_work: (g: ReturnType<typeof governance>) => teamWork("done", null, g), team_review: (g: ReturnType<typeof governance>) => teamReview("approve", g),
      team_tests: teamTests, team_check: (g: ReturnType<typeof governance>) => teamCheck("pass", "code", g), team_triage: (g: ReturnType<typeof governance>) => teamTriage("retry", { governance: g }),
      team_answer: (g: ReturnType<typeof governance>) => teamAnswer("ok", null, g),
    } as const;
    const withGov = (name: (typeof member)[number], g: ReturnType<typeof governance>) => name === "team_plan" ? teamPlan(undefined, g) : (outputs[name] as (g: ReturnType<typeof governance>) => unknown)(g);

    it("lets every member's result report an issue or ask for an exception, in one shared shape", () => {
      const shape = (loadSchema("team_work").properties as Record<string, unknown>).governance;
      for (const name of member) {
        expect((loadSchema(name).properties as Record<string, unknown>).governance, name).toEqual(shape);
        expect(validateOutput(name, withGov(name, governance())), name).toEqual([]);
        expect(validateOutput(name, withGov(name, askException())), name).toEqual([]);
        expect(validateOutput(name, withGov(name, reportIssue("disagreement", "x", ["R1"]))), name).toEqual([]);
        expect(validateOutput(name, withGov(name, { issues: [], exception: { rule_ids: ["R1"], reason: "x", alternative: null } })), name).toEqual([]);
      }
    });

    it("requires the field, and refuses a scope or a decision an agent might try to give itself", () => {
      for (const name of member) {
        const out = withGov(name, governance()) as Record<string, unknown>;
        delete out.governance;
        expect(validateOutput(name, out), name).toContain("$: missing required property 'governance'");
        const grant = withGov(name, { issues: [], exception: { rule_ids: ["R1"], reason: "x", alternative: null, approved: true, task_ids: ["T9"] } as never });
        expect(validateOutput(name, grant).join(" "), name).toContain("unexpected property 'approved'");
      }
    });

    it("gives the PM no way to approve: its actions only propose, decline, ask or write a lesson", () => {
      const kinds = ((loadSchema("team_pm").properties as { action: { anyOf: Array<{ properties: { kind: { enum: string[] } } }> } }).action.anyOf).map((a) => a.properties.kind.enum[0]);
      expect(kinds).toEqual(expect.arrayContaining(["rule_lesson", "exception_proposal", "exception_decline", "rule_question"]));
      expect(kinds.filter((k) => /approv|grant|allow/.test(k!))).toEqual([]);
      const bad = teamPm.exceptionProposal("X1") as { action: Record<string, unknown> };
      bad.action.approved = true;
      expect(validateOutput("team_pm", bad)).not.toEqual([]);
    });
  });

  it("report readable errors", () => {
    const bad: Record<string, unknown> = { ...review(true, [{ ...finding("F1"), severity: "urgent" as never, line: "7" as never }], [], "x") };
    bad.extra = 1;
    delete bad.summary;
    const errors = validateOutput("review", bad).join(" | ");
    expect(errors).toContain("$: missing required property 'summary'");
    expect(errors).toContain("$: unexpected property 'extra'");
    expect(errors).toContain("$.findings[0].severity: must be one of");
    expect(errors).toContain("$.findings[0].line: must be integer,null");
  });

  it("flags non-strict schemas", () => {
    const loose = { type: "object", properties: { a: { type: "string" } }, required: [] };
    expect(strictProblems(loose)).toEqual(["$: additionalProperties must be false", "$: required must list every property"]);
  });

  it("check inside anyOf and $defs, and keep a choice between shapes out of the root", () => {
    const loose = { type: "object", additionalProperties: false, required: ["a"], properties: { a: { anyOf: [{ type: "object", properties: { b: { type: "string" } }, required: [] }] } } };
    expect(strictProblems(loose)).toEqual(["$.a.anyOf[0]: additionalProperties must be false", "$.a.anyOf[0]: required must list every property"]);
    const defs = { type: "object", additionalProperties: false, required: [], properties: {}, $defs: { x: { type: "object", properties: { c: { type: "string" } }, required: [] } } };
    expect(strictProblems(defs)).toContain("$.$defs.x: additionalProperties must be false");
    expect(strictProblems({ anyOf: [{ type: "object", additionalProperties: false, required: [], properties: {} }] })).toContain("$: the root must not be anyOf/oneOf");
  });

  describe("planner", () => {
    it("is strict, keeps the plan's own schema inside, and has no root anyOf", () => {
      const planner = loadSchema("planner") as { properties: { result: { anyOf: Array<{ properties: { plan?: unknown } }> } }; anyOf?: unknown };
      expect(planner.anyOf).toBeUndefined();
      // The plan branch is plan.schema.json itself (one definition of a plan, not a copy that can drift).
      expect(planner.properties.result.anyOf[1]!.properties.plan).toEqual(loadSchema("plan"));
    });

    it("accepts the question branch with nothing of a plan, and the plan branch", () => {
      expect(validateOutput("planner", plannerAsk())).toEqual([]);
      expect(validateOutput("planner", plannerAsk([plannerQuestion("A?"), plannerQuestion("B?", true)]))).toEqual([]);
      expect(validateOutput("planner", plannerPlan())).toEqual([]);
    });

    it("rejects with the errors of the branch the planner chose, never the other's", () => {
      const noOptions = { result: { kind: "needs_clarification", questions: [{ header: "x", question: "q", options: [] }] } };
      const errors = validateOutput("planner", noOptions);
      expect(errors).toEqual(["$.result.questions[0]: missing required property 'multi_select'"]);
      const brokenPlan = plannerPlan(plan()) as unknown as { result: { plan: Record<string, unknown> } };
      delete brokenPlan.result.plan.title;
      expect(validateOutput("planner", brokenPlan)).toEqual(["$.result.plan: missing required property 'title'"]);
      expect(validateOutput("planner", { result: { kind: "maybe" } })).toEqual(['$.result.kind: must be one of ["needs_clarification","plan"]']);
      expect(validateOutput("planner", { result: { kind: "plan", plan: plan(), questions: [] } })).toEqual(["$.result: unexpected property 'questions'"]);
      expect(validateOutput("planner", plan())).toContain("$.result: must be an object with a 'kind'");
      expect(validateOutput("planner", null)).toEqual(["$: must be an object with a 'result'"]);
    });
  });
});
