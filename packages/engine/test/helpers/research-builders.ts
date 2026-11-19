// Research runs' records, for tests: a state with every list empty, and the pieces a scenario fills it with.
import type { Claim, Gap, Idea, IdeaPlan, PlanBody, ResearchBrief, ResearchState, Source, Topic } from "../../src/research/model.js";

export const AT = "2026-11-20T10:00:00.000Z";

export function emptyResearch(over: Partial<ResearchState> = {}): ResearchState {
  return {
    version: 1, kind: "research", id: "20261120-100000Z-q", request: "What is known about X?", phase: "BRIEF", createdAt: AT, updatedAt: AT,
    briefs: [], approvedBrief: null, topics: [], sources: [], claims: [], gaps: [], ideas: [], ideaRounds: 0, rankings: [], duels: [],
    chosen: null, plans: [], summary: null, decisions: [], members: [], searchable: {}, outcome: null, written: null, messages: [],
    advisorSeen: 0, sessions: {}, clarifications: [], waiting: null,
    usage: { calls: 0, unpricedCalls: 0, costUsd: 0, tokens: 0, workSec: 0, byMember: {} }, budget: null, warnings: [], seq: 0, ...over,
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
