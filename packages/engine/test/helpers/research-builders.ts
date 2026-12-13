// Research runs' records, for tests: a state with every list empty, and the pieces a scenario fills it with.
import type { Claim, Gap, Idea, IdeaPlan, PlanBody, ResearchBrief, ResearchState, Source, Topic } from "../../src/research/model.js";
import { laterStages } from "../../src/research/state.js";

export const AT = "2026-11-20T10:00:00.000Z";

export function emptyResearch(over: Partial<ResearchState> = {}): ResearchState {
  return {
    version: 1, kind: "research", id: "20261120-100000Z-q", request: "What is known about X?", phase: "BRIEF", createdAt: AT, updatedAt: AT,
    briefs: [], approvedBrief: null, topics: [], sources: [], claims: [], gaps: [], ideas: [], ideaRounds: 0, proposals: [], ideasIntroduced: false, sourcesRetried: false, rankings: [], duels: [],
    chosen: null, plans: [], summary: null, decisions: [], members: [], searchable: {}, searchNotes: {}, blocked: null, outcome: null, written: null, messages: [],
    advisorSeen: 0, sessions: {}, clarifications: [], waiting: null,
    usage: { calls: 0, unpricedCalls: 0, costUsd: 0, tokens: 0, workSec: 0, byMember: {} }, budget: null, warnings: [], seq: 0, jobs: [], phases: [], report: null, ...laterStages(), told: [], autopilot: null, ...over,
  };
}

export const researchBrief = (over: Partial<ResearchBrief> = {}): ResearchBrief => ({
  version: 1, title: "Position bias in LLM judges", question: "How can pairwise LLM judging be made robust to position bias?",
  scope: ["LLM-as-a-judge", "pairwise comparison"], out_of_scope: ["human evaluation studies"], seeds: [], seeds_only: false,
  evidence: "Peer-reviewed papers and arXiv preprints with measured results", criteria: [{ id: "K1", criterion: "Novelty" }, { id: "K2", criterion: "Feasibility on one GPU" }],
  cutoff: null, notes: null, ...over,
});

export const source = (id: string, status: Source["check"]["status"], over: Partial<Source> = {}): Source => ({
  id, ident: { kind: "arxiv", value: `2601.${String(10000 + Number(id.slice(1)))}` }, claimed: { title: `Work ${id}`, authors: ["A. Author"], year: 2026 }, addedBy: "scout-1",
  check: { status, resolver: status === "unchecked" ? null : "arxiv", canonical: status === "verified" || status === "mismatch" ? { title: status === "verified" ? `Work ${id}` : "Another work", authors: ["A. Author"], year: 2026, venue: "arXiv", abstract: null } : null, at: AT, note: null },
  ...over,
});

export const claim = (id: string, over: Partial<Claim> = {}): Claim => ({
  id, kind: "reported", text: `Statement ${id} [S1].`, sources: [{ source: "S1", quote: null, where: null, inAbstract: null }], restsOn: [], by: "scout-1", in: "survey:T1",
  mechanical: [], check: { status: "supported", basis: "abstract", by: "critic-1", sameCli: false, note: null }, withdrawn: false, fixTurn: false, ...over,
});

export const topic = (id: string, over: Partial<Topic> = {}): Topic => ({
  id, title: `Topic ${id}`, questions: ["What is measured?"], scout: "scout-1", gap: null, status: "surveyed", summary: `What ${id} found [C1].`, queries: ["position bias llm judge"], ...over,
});

export const gap = (id: string, verdict: "open" | "closed" | "unclear", over: Partial<Gap> = {}): Gap => ({
  id, statement: `Gap ${id}`, kind: "limitation", nearest: ["S1"], whyOpen: "No work measures it [C1].", restsOn: ["C1"], by: "pi",
  check: { verdict, counter: verdict === "closed" ? ["S2"] : [], by: "critic-1", sameCli: false, note: null }, resurveyed: false, ...over,
});

export const idea = (id: string, over: Partial<Idea> = {}): Idea => ({
  id, gap: "G1", title: `Idea ${id}`, hypothesis: `H(${id}) holds`, prediction: "Bias drops by half", approach: "Swap and average",
  nearest: [{ source: "S1", difference: "S1 swaps only once" }], pitch: `Pitch of ${id}`, by: "scout-1", round: 1, origin: "team",
  novelty: { verdict: "novel", closest: ["S1"], note: null, by: "critic-2", sameCli: false }, duplicateOf: null, ...over,
});

export const planBody = (over: Partial<PlanBody> = {}): PlanBody => ({
  hypothesis: "Swapping and averaging halves position bias", predictions: ["Bias below 5%"], supports: "Bias falls below 5% on both sets",
  refutes: "Bias stays above 10%", baselines: ["Single order"], data: ["MT-Bench pairs"], metrics: ["Position consistency"], ablations: ["No swap"],
  threats: ["Judge drift"], steps: ["Collect pairs", "Judge twice"], compute: "One GPU-day", risks: ["API cost"], ...over,
});

export const plan = (ideaId: string, over: Partial<IdeaPlan> = {}): IdeaPlan => ({
  idea: ideaId, versions: [planBody()], critiques: [{ version: 1, by: "critic-1", sameCli: false, verdict: "pass", issues: [] }],
  status: "frozen", frozen: { version: 1, at: AT, digest: "abc123" }, ...over,
});

// ------------------------------------------------------------------ agents' results (packages/engine/schemas/research_*.schema.json)

/** A contract's runs as the schema wants them: a test that writes its own runs leaves out `per_seed` and `alone`. */
const withRunDefaults = <T extends { runs: Array<Record<string, unknown>> }>(c: T) => ({
  ...c, runs: c.runs.map((r) => ({ per_seed: null, alone: null, evidence: null, ...r })),
});

const briefOut = (over: Record<string, unknown> = {}) => ({
  title: "Position bias in LLM judges", question: "How can pairwise LLM judging be made robust to position bias?",
  scope: ["LLM-as-a-judge"], out_of_scope: ["human studies"], seeds: [], seeds_only: false,
  evidence: "Papers with measured results", contribution: "A way to make pairwise judging robust to position bias",
  comparisons: [{ id: "Q1", question: "Does the method reduce position bias?", evidence: "Accuracy of the method against the single-order baseline, on the same pairs" }], criteria: [{ id: "K1", criterion: "Novelty" }, { id: "K2", criterion: "Feasibility" }], cutoff: null, notes: null, ...over,
});

export const outSource = (key: string, ident: string, title: string) => ({ key, ident, title, authors: [], year: 2025 });
export const outClaim = (key: string, text: string, source: string, over: Record<string, unknown> = {}) => ({
  key, kind: "reported", text, sources: [{ source, quote: null, where: null }], rests_on: [], replaces: null, ...over,
});

export const researchOut = {
  advisor: {
    none: (message: string | null = "Working on it.") => ({ message, action: { kind: "none" as const } }),
    questions: () => ({ message: "Two questions first.", action: { kind: "questions" as const, questions: [
      { header: "Field", question: "Which field?", multi_select: false, options: [{ label: "NLP", description: "" }, { label: "Vision", description: "" }] },
    ] } }),
    brief: (over: Record<string, unknown> = {}) => ({ message: "Here is the brief.", action: { kind: "brief" as const, brief: briefOut(over) } }),
    changeBrief: (over: Record<string, unknown> = {}) => ({ message: "A new question.", action: { kind: "change_brief" as const, brief: briefOut({ title: "A new study", ...over }) } }),
    summary: (text = "One idea is worth trying [C1].") => ({ message: "The dossier is ready.", action: { kind: "summary" as const, summary: text } }),
    report: (text = "The survey found one idea worth testing [C1]; its plan was frozen at version 2.") => ({ message: "The report is ready.", action: { kind: "report" as const, report: text } }),
    runSetup: (ideas: string[] = ["I1"], over: Record<string, unknown> = {}) => ({ message: "Here is how the experiments would run.", action: { kind: "run_setup" as const, run_setup: {
      local: { hardware: "a laptop, CPU only", environment: "a venv the engineer makes in code/", notes: null },
      elsewhere: { kind: "none", how: null, hardware: null },
      ideas: ideas.map((idea) => ({ idea, pilot: "local", full: "local", form: "scripts" })), handover: "each",
      data: "Downloaded into data/ of each experiment", max_run_minutes: 10, max_compute_hours: null, notes: null, ...over,
    } } }),
    paperSetup: (over: Record<string, unknown> = {}) => ({ message: "Here is how the paper would be written.", action: { kind: "paper_setup" as const, paper_setup: {
      template: null, documentclass: null, language: "English", pages: null, anonymous: true, compile: false, notes: null,
      venue: "neurips-2026", proxy: null, contribution: "General", supplements: [], ...over,
    } } }),
  },
  /** An experiment's contract: accuracy (higher is better) of `idea` against `baseline`, two seeds; the evaluator is score.mjs. */
  contract: (over: Record<string, unknown> = {}) => ({
    contract: withRunDefaults({
      metrics: [{ key: "acc", description: "Accuracy on the test pairs", better: "higher", reference: "scikit-learn 1.5.2 accuracy_score" }],
      runs: [
        { name: "baseline", kind: "baseline", purpose: "Single order", tier: "core", per_seed: null, alone: null, evidence: null },
        { name: "idea", kind: "idea", purpose: "Swap and average", tier: "core", per_seed: null, alone: null, evidence: null },
      ],
      comparisons: [{ brief: "Q1", runs: ["idea", "baseline"], metrics: ["acc"], how: "The idea's accuracy against the baseline's, on the same pairs and seeds" }],
      datasets: [{
        name: "pairs", source: "https://example.org/judge-pairs", version: "1.0", license: "CC-BY-4.0", needs: "At least 4 labelled pairs in each split",
        dev: ["data/dev.json"], test: ["data/test.json"],
      }],
      baselines: [{ run: "baseline", source: "the judge-lib package", version: "1.2.0", reproduces: null }],
      primary: { metric: "acc", across: "one dataset", min_gain: 0.01 }, constraints: [], dev_seeds: [1, 2], check_seeds: [], tuning: "Each method with its defaults; no search",
      seeds: 2, aggregate: "mean",
      supports: [{ of: "idea", metric: "acc", op: ">", value: null, vs: "baseline", margin: 0.05 }],
      refutes: [{ of: "idea", metric: "acc", op: "<=", value: null, vs: "baseline", margin: 0 }],
      eval: { command: "node score.mjs {outputs} {metrics}", sample: "sample", wrong: "wrong" }, notes: null, ...over,
    }),
    answers: [], note: null,
  }),
  contractCheck: (verdict: "pass" | "revise" = "pass") => ({
    verdict, issues: verdict === "pass" ? [] : [{
      key: "k1", severity: "high", kind: "rule", protocol: null, issue: "The rule is looser than the plan", parts: ["supports"], unsettled: "The margin is still smaller than the plan's",
      late_reason: null,
    }],
  }),
  engineer: (runs: Array<Record<string, unknown>> = [
    { name: "baseline", kind: "baseline", purpose: "Single order", command: "node run.mjs baseline {out}", seed: 1, subset: true, minutes: 1 },
    { name: "idea", kind: "idea", purpose: "Swap and average", command: "node run.mjs idea {out}", seed: 1, subset: true, minutes: 1 },
  ], over: Record<string, unknown> = {}) => ({ summary: "run.mjs writes predictions", files: ["code/run.mjs"], environment: null, batch: { runs }, reuse: [], diagnostics: [], affected: null, answers: [], note: null, ...over }),
  /** The PI's proposal of development round `version`. */
  devProposal: (version = "v2", over: Record<string, unknown> = {}) => ({
    version, analysis: "The last version lost to the baseline on the hard pairs", observation: "The log shows the state grows each step", evidence: "runs/R5/stdout.log",
    change: "Discard the state after each step", measure: "acc against the incumbent on the dev seeds", note: null, diagnostics: [], code_reading: null, protocol: null, ...over,
  }),
  /** The PI's evidence: each entry as given (`{ comparison, status, experiments, runs, text, missing }`), Q1 answered by I1 when none. */
  evidence: (entries: Array<Record<string, unknown>> = [{ comparison: "Q1", status: "answered", experiments: ["I1"], runs: ["R1"], text: "I1's confirmation settles it", missing: [] }],
    over: Record<string, unknown> = {}) => ({
    entries: entries.map((x) => ({ experiments: [], runs: [], text: "As the runs show", missing: [], ...x })), answers: [], note: null, ...over,
  }),
  /** A critic's check of the evidence. */
  evidenceCheck: (verdict: "agree" | "revise" = "agree", issues: Array<Record<string, unknown>> = []) => ({
    verdict, issues: issues.map((x, i) => ({ key: `e${i + 1}`, comparison: "Q1", severity: "high", issue: "The value is misread", evidence: "I1/runs/R1/metrics.json", ...x })), note: null,
  }),
  /** The engineer's assets: the protocol's dataset and baseline, fetched by one run that writes assets.json. */
  assets: (runs: Array<Record<string, unknown>> = [
    { name: "fetch", purpose: "Fetch the pairs, split them, check the baseline", command: "node assets.mjs {out}", minutes: 1 },
  ], over: Record<string, unknown> = {}) => ({
    summary: "assets.mjs fetches the pairs and checks the baseline", files: ["code/assets.mjs"],
    assets: [
      { name: "pairs", kind: "dataset", source: "https://example.org/pairs", version: "2024-01", homemade: false, checks: "dev and test hold 2 pairs each" },
      { name: "baseline", kind: "baseline", source: "the judge-lib package", version: "1.2.0", homemade: false, checks: "reproduces 0.70 on the pairs" },
    ],
    environment: null, batch: { runs }, keep: [], answers: [], note: null, ...over,
  }),
  runReview: (verdict: "good" | "fix" | "bad" = "good", findings: Array<Record<string, unknown>> = verdict === "good" ? [] : [
    { key: "f1", severity: "high", protocol: null, issue: "The baseline reads the test labels", evidence: "code/run.mjs:3" },
  ]) => ({ verdict, findings, note: null }),
  paper: (over: Record<string, unknown> = {}) => ({
    title: "Swapping twice halves position bias", abstract: "Swapping and averaging changes accuracy to \\res{I1.idea.acc.mean} \\ev{R3}.",
    sections: [
      { kind: "introduction", title: "Introduction", latex: "LLM judges prefer the first answer \\cite{S1}." },
      { kind: "results", title: "Results", latex: "The idea reaches \\res{I1.idea.acc.mean} against \\res{I1.baseline.acc.mean} for the baseline \\ev{R3}." },
      { kind: "conclusion", title: "Conclusion", latex: "The hypothesis is \\res{I1.verdict} \\ev{R3}." },
    ],
    answers: [], note: null, ...over,
  }),
  /** A reviewer's first reading under NeurIPS 2026: every criterion 3, one decisive problem (c1) and a question (c2). */
  reader: (over: Record<string, unknown> = {}) => ({
    summary: "The paper asks whether a streaming predictor can keep less in memory at the same quality, and finds it can on one stream.",
    criteria: ["quality", "clarity", "significance", "originality"].map((id) => ({ id, judgment: `The ${id} is adequate.`, locator: "Section Results", score: 3 })),
    strengths: ["A clear question"], weaknesses: ["One stream only"],
    comments: [
      { key: "c1", kind: "problem", severity: "major", location: "Section Results", grounds: "Only one stream is measured", affects: true, resolve: "Results on a second stream" },
      { key: "c2", kind: "question", severity: "minor", location: "Section Setup", grounds: "", affects: false, resolve: "Whether both runs used the same seeds" },
    ],
    related: [], recommendation: 4, rationale: "Sound but narrow", decisive: ["c1"], confidence: 3, confidence_reason: "I read every section", limitations: [], ethics_concerns: [],
    ...over,
  }),
  /** A reviewer's final reading: each of `points` with its status. */
  readerFinal: (points: Array<[string, "resolved" | "partly" | "open"]>, over: Record<string, unknown> = {}) => ({
    points: points.map(([id, status]) => ({ id, status, grounds: `As the submission shows (${id})` })), recommendation: 4, confidence: 3, confidence_reason: "I reread the results",
    changed: "The response did not change the evidence", ...over,
  }),
  chairNote: (ids: string[] = ["RC1"]) => ({ note: "The decisive question is the breadth of the evidence.", decisive: ids.map((id) => ({ id, why: "It bounds the claim", change: "A second stream" })) }),
  /** The PI's response: each of `answers` as [id, kind, location]. */
  authorResponse: (answers: Array<[string, "pointer" | "clarification" | "error" | "future_work" | "rebuttal", string | null]>) => ({
    answers: answers.map(([id, kind, location]) => ({ id, kind, answer: `Our answer to ${id}`, location })), note: null,
  }),
  metaReview: (over: Record<string, unknown> = {}) => ({
    agreement: "Both find the question clear.", disagreements: [], decisive: ["RC1"], unresolved: [], recommendation: "reject", reasoning: "The evidence is narrower than the claim.", ...over,
  }),
  /** The critic's sorting: each feedback id with its disposition and the work key it leads to. */
  triage: (feedback: Array<[string, "settled" | "declined" | "action", string | null]>, work: Array<Record<string, unknown>> = [], errors: Array<Record<string, unknown>> = []) => ({
    feedback: feedback.map(([id, disposition, w]) => ({ id, disposition, reason: `As the discussion shows for ${id}`, work: w })), work, errors, note: null,
  }),
  textWork: (key: string, action = "Correct the abstract's claim") => ({
    key, kind: "text", action, text: { passage: "The abstract's claim of every stream", convey: "The loss on one stream that Table 2 shows" }, literature: null, code: null, experiment: null,
  }),
  literatureWork: (key: string, ident: string, action = "Cite the work the reviewer named") => ({
    key, kind: "literature", action, text: null, literature: { ident, relevance: "It measures the same bias", where: "Related work" }, code: null, experiment: null,
  }),
  codeWork: (key: string, experiment = "I1", action = "Correct the scoring of the idea's runs") => ({
    key, kind: "code", action, text: null, literature: null, code: { experiment, result: "The idea's accuracy", evidence: "code/run.mjs adds the seed to the score" }, experiment: null,
  }),
  experimentWork: (key: string, parent = "I1", action = "Run the ablation the reviewer asked for") => ({
    key, kind: "experiment", action, text: null, literature: null, code: null,
    experiment: { parent, comparison: "The idea against the baseline with one swap only", claim: "Swapping twice is what removes the bias" },
  }),
  verifiedError: (key: string, feedback: string[], work: string) => ({
    key, feedback, claim: "The method preserves quality on every stream", evidence: "Table 2 shows a loss on blocks", location: "Abstract", check: "The abstract states the loss on blocks", work,
  }),
  /** A review of a revision: the usual review, and each verified error's status in it. */
  revisionReview: (overall = 6, errors: Array<[string, "resolved" | "open"]> = [], over: Record<string, unknown> = {}) => ({
    scores: { soundness: overall, evidence: overall, honesty: overall, clarity: overall }, overall, issues: [], summary: "The revision reads well.",
    errors: errors.map(([id, status]) => ({ id, status, grounds: `What this version shows for ${id}` })), ...over,
  }),
  paperReview: (overall = 6, over: Record<string, unknown> = {}) => ({
    scores: { soundness: overall, evidence: overall, honesty: overall, clarity: overall }, overall,
    issues: [{ key: "p1", severity: "medium", issue: "The related work is thin", where: "Introduction", evidence: "one citation" }], summary: "Sound but thin.", ...over,
  }),
  topics: (scouts = ["scout-1", "scout-2"]) => ({
    topics: scouts.map((scout, i) => ({ title: `Topic ${i + 1}`, questions: ["What is measured?"], scout })), note: null,
  }),
  survey: (over: Record<string, unknown> = {}) => ({
    search: { available: true, tool: null, queries: ["position bias llm judge"] },
    sources: [outSource("s1", "2502.18864", "Accelerating scientific discovery with Co-Scientist")],
    claims: [outClaim("c1", "Debates remove position bias [s1].", "s1")],
    summary: "Debate-style ranking removes most position bias [c1].", withdrawn: [], note: null, ...over,
  }),
  support: (claims: string[], status: "supported" | "partly" | "unsupported" = "supported") => ({
    verdicts: claims.map((claim) => ({ claim, status, basis: "abstract" as const, note: status === "supported" ? null : "not what it says" })),
  }),
  gaps: (over: Record<string, unknown> = {}) => ({
    gaps: [{ key: "g1", statement: "No work measures bias after swapping twice", kind: "unexplored", nearest: ["S1"], why_open: "Only single swaps are measured [c1].", rests_on: ["c1"] }],
    sources: [], claims: [outClaim("c1", "Only single swaps are measured.", "S1")], ...over,
  }),
  gapCheck: (gaps: string[], verdict: "open" | "closed" | "unclear" = "open") => ({
    verdicts: gaps.map((gap) => ({ gap, verdict, counter: [], note: null })), sources: [],
  }),
  ideas: (n = 1, over: Record<string, unknown> = {}) => ({
    ideas: Array.from({ length: n }, (_, i) => ({
      key: `i${i + 1}`, gap: "G1", title: `Idea ${i + 1}`, hypothesis: `Hypothesis ${i + 1}`, prediction: "Bias halves", approach: "Swap and average",
      nearest: [{ source: "S1", difference: "S1 swaps once" }], pitch: `Pitch ${i + 1}`,
    })), sources: [], ...over,
  }),
  novelty: (ideas: string[], verdict: "novel" | "incremental" | "known" = "novel") => ({
    verdicts: ideas.map((idea) => ({ idea, verdict, closest: ["S1"], duplicate_of: null, note: null })), sources: [],
  }),
  ranking: (order: string[], duel: { winner: string; reason: string } | null = null) => ({
    order, scores: order.flatMap((idea, i) => ["K1", "K2"].map((criterion) => ({ idea, criterion, score: Math.max(1, 5 - i) }))), notes: [], duel,
  }),
  plan: (over: Record<string, unknown> = {}) => ({
    plan: {
      hypothesis: "Swapping twice halves bias", predictions: ["Bias below 5%"], supports: "Bias below 5% on both sets", refutes: "Bias above 10%",
      baselines: ["Single order"], data: ["MT-Bench pairs"], metrics: ["Position consistency"], ablations: ["No swap"], threats: ["Judge drift"],
      steps: ["Collect", "Judge"], compute: "One GPU-day", risks: ["API cost"],
    }, answers: [], sources: [], claims: [], ...over,
  }),
  critique: (verdict: "pass" | "revise" = "pass", issues: Array<Record<string, unknown>> = verdict === "pass" ? [] : [
    { key: "p1", severity: "high", kind: "baseline", issue: "No strong baseline", parts: ["baselines"], unsettled: "The answer adds no baseline", late_reason: null },
  ]) => ({ verdict, issues, sources: [] }),
  /** An answer of a revision (a plan's or a contract's): the issue, the words, the parts it changed. */
  answer: (issue: string, answer = "Revised", parts: string[] = []) => ({ issue, answer, parts }),
};
