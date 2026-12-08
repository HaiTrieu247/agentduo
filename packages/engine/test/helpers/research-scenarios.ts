// Research runs' scripted scenarios, shared by the research tests: a decider that answers the approvals, arXiv and
// Crossref as recorded, and the fake agents' turns of phase 1 up to the signed dossier.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ClarificationRequest, ClarificationResponse } from "../../src/clarification/clarification.js";
import type { ClarificationDecider } from "../../src/events.js";
import { outClaim, outSource, researchOut } from "./research-builders.js";

/**
 * Answers every request with its first option (approve), or with `script`'s answer for its header: options (`[]`: none),
 * with your own words or not (an option and its details, or words alone, as the screens send them). A gate between two
 * phases is answered "Stop here" (its last option) unless the script says otherwise; an open question, "an answer".
 */
export function decider(script: Record<string, Array<{ option: number | number[]; text?: string; first?: () => void }>> = {}): ClarificationDecider & { asked: ClarificationRequest[] } {
  const asked: ClarificationRequest[] = [];
  return {
    asked,
    askClarification: async ({ request }): Promise<ClarificationResponse> => {
      asked.push(request);
      const q = request.questions[0]!;
      const next = script[q.header]?.shift() ?? (q.options.length ? { option: q.header === "Next phase" ? q.options.length - 1 : 0 } : { option: [], text: "an answer" });
      next.first?.();
      // An index from the end when negative (-2: a batch's "Send it back", before "Skip").
      const picked = (Array.isArray(next.option) ? next.option : [next.option]).map((i) => q.options.at(i)!.id);
      return {
        kind: "answered", answers: request.questions.map((qq) => qq === q
          ? { questionId: qq.id, optionIds: picked, otherText: next.text ?? null }
          : { questionId: qq.id, optionIds: qq.options.length ? [qq.options[0]!.id] : [], otherText: qq.options.length ? null : "an answer" }),
      };
    },
  };
}

export const fixture = (name: string) => readFileSync(join(import.meta.dirname, "..", "fixtures", "research", name), "utf8");
/** arXiv and Crossref as recorded (packages/engine/test/fixtures/research): every other request fails, as with no network. */
export const recorded = (async (input: string | URL | Request) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.includes("export.arxiv.org")) return new Response(fixture("arxiv-batch.xml"));
  return new Response("not recorded", { status: 503 });
}) as typeof fetch;

export const CO_SCIENTIST = outSource("s1", "arXiv:2502.18864", "Accelerating scientific discovery with Co-Scientist");
export const SCIENTIST_TWO = outSource("s1", "https://arxiv.org/abs/2609.19644", "ScientistTwo: Pioneering the Human Knowledge Frontier with Autonomous AI");
export const webSearch = (query = "position bias llm judge") => ({ tool: "WebSearch", input: { query } });
/** The brief approved and two topics, one per scout: scout-1 on Claude, scout-2 on Codex. */
export const surveyStart = (over: Record<string, unknown[]> = {}) => ({
  research_advisor_conversation: [{ output: researchOut.advisor.brief() }],
  research_topics: [{ output: researchOut.topics() }],
  "research_survey:scout-1": [{ activities: [webSearch()], output: researchOut.survey({ sources: [CO_SCIENTIST], claims: [outClaim("c1", "Debates remove position bias [s1].", "s1")] }) }],
  "research_survey:scout-2": [{ activities: [{ web: "autonomous research agents" }], output: researchOut.survey({
    sources: [SCIENTIST_TWO], claims: [outClaim("c1", "ScientistTwo writes papers with their code [s1].", "s1")], summary: "Systems now write whole papers [c1].",
  }) }],
  "research_support:critic-1": [{ output: researchOut.support(["C1"]) }],
  "research_support:critic-2": [{ output: researchOut.support(["C2"]) }],
  ...over,
});

export const gapsStart = (over: Record<string, unknown[]> = {}) => surveyStart({
  research_gaps: [{ output: {
    gaps: [
      { key: "g1", statement: "No judge is debiased by swapping twice", kind: "unexplored", nearest: ["S1"], why_open: "Only one swap is measured [c1].", rests_on: ["c1"] },
      { key: "g2", statement: "Agents do not write papers", kind: "limitation", nearest: ["S2"], why_open: "So it seems [c1].", rests_on: ["c1"] },
    ],
    sources: [], claims: [outClaim("c1", "Only one swap is measured.", "S1", { kind: "reported" })],
  } }],
  "research_support:critic-1": [{ output: researchOut.support(["C1"]) }, { output: researchOut.support(["C3"]) }],
  research_gap_check: [{ output: { verdicts: [{ gap: "G1", verdict: "open", counter: [], note: null }, { gap: "G2", verdict: "closed", counter: ["S2"], note: "S2 writes papers" }], sources: [] } }],
  ...over,
});

export const ideaOut = (key: string, title: string, gap = "G1") => ({
  key, gap, title, hypothesis: `${title} works`, prediction: "Bias halves", approach: "Swap and average", nearest: [{ source: "S1", difference: "S1 swaps once" }], pitch: `Pitch: ${title}`,
});
export const verdict = (idea: string, v: "novel" | "incremental" | "known", duplicate: string | null = null) => ({ idea, verdict: v, closest: ["S1"], duplicate_of: duplicate, note: null });

/** Two rounds of ideas: in the first, I2 is known and I4 duplicates I1 (two left); the second adds I5 and I6. */
export const ideasStart = (over: Record<string, unknown[]> = {}) => gapsStart({
  "research_ideas:scout-1": [{ output: { ideas: [ideaOut("i1", "Double swap"), ideaOut("i2", "Single swap")], sources: [] } }, { output: { ideas: [ideaOut("i1", "Swap and vote")], sources: [] } }],
  "research_ideas:scout-2": [{ output: { ideas: [ideaOut("i1", "Calibrated swap"), ideaOut("i2", "Double swapping")], sources: [] } }, { output: { ideas: [ideaOut("i1", "Debate judge")], sources: [] } }],
  "research_novelty:critic-1": [{ output: { verdicts: [verdict("I1", "novel"), verdict("I2", "known")], sources: [] } }, { output: { verdicts: [verdict("I5", "novel")], sources: [] } }],
  "research_novelty:critic-2": [{ output: { verdicts: [verdict("I3", "novel"), verdict("I4", "novel", "I1")], sources: [] } }, { output: { verdicts: [verdict("I6", "incremental")], sources: [] } }],
  "research_ranking:critic-1": [{ output: researchOut.ranking(["I1", "I3", "I5", "I6"]) }],
  "research_ranking:critic-2": [{ output: researchOut.ranking(["I1", "I3", "I5", "I6"]) }],
  research_advisor_ideas: [{ output: researchOut.advisor.none("Four ideas are worth a look; the critics agree on the order.") }],
  ...over,
});

export const plansStart = (over: Record<string, unknown[]> = {}) => ideasStart({
  research_plan: [{ output: researchOut.plan() }, { output: researchOut.plan({ answers: [researchOut.answer("p1", "Added MT-Bench's judge as a baseline")] }) }],
  research_critique: [{ output: researchOut.critique("revise") }, { output: researchOut.critique("pass") }],
  research_advisor_summary: [{ output: researchOut.advisor.summary("One idea is worth testing: debates remove position bias [C1].") }],
  research_advisor_report: [{ output: researchOut.advisor.report() }],
  ...over,
});

