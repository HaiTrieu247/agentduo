// What each research turn answers (packages/engine/schemas/research_*.schema.json), and what agentduo checks in it before
// taking it. A problem says exactly what to correct: the retry sees only the messages and its own answer.
import { parseQuestions } from "../clarification/clarification.js";
import { claimProblems, markerProblems, type IncomingClaim } from "./claims.js";
import type { ResearchState } from "./model.js";
import { sourceProblems, type IncomingSource } from "./sources.js";

export type RawQuestion = { header: string; question: string; multi_select: boolean; options: Array<{ label: string; description: string }> };

export interface BriefOut {
  title: string;
  question: string;
  scope: string[];
  out_of_scope: string[];
  seeds: string[];
  seeds_only: boolean;
  evidence: string;
  criteria: Array<{ id: string; criterion: string }>;
  cutoff: string | null;
  notes: string | null;
}

export type AdvisorOut = {
  message: string | null;
  action:
    | { kind: "none" }
    | { kind: "questions"; questions: RawQuestion[] }
    | { kind: "brief"; brief: BriefOut }
    | { kind: "change_brief"; brief: BriefOut }
    | { kind: "summary"; summary: string };
};

export const toQuestions = (raw: RawQuestion[]) => parseQuestions(raw.map((q) => ({ header: q.header, question: q.question, multiSelect: q.multi_select, options: q.options })));

export function briefProblems(b: BriefOut): string[] {
  const problems: string[] = [];
  if (!b.title.trim()) problems.push("brief.title is empty");
  if (!b.question.trim()) problems.push("brief.question is empty");
  if (!b.criteria.length) problems.push("brief.criteria: give at least one criterion for choosing between ideas (K1, K2…)");
  const ids = new Set<string>();
  b.criteria.forEach((c, i) => {
    if (!/^K\d+$/.test(c.id)) problems.push(`brief.criteria[${i}].id must be K1, K2…`);
    else if (ids.has(c.id)) problems.push(`brief.criteria[${i}].id '${c.id}' is used twice`);
    ids.add(c.id);
    if (!c.criterion.trim()) problems.push(`brief.criteria[${i}].criterion is empty`);
  });
  if (b.cutoff !== null && !/^\d{4}-\d{2}-\d{2}$/.test(b.cutoff)) problems.push("brief.cutoff must be YYYY-MM-DD or null");
  if (b.seeds_only && !b.seeds.length) problems.push("brief.seeds_only needs seeds: name the sources to survey");
  return problems;
}

export function advisorProblems(d: AdvisorOut, actions: readonly string[], s: ResearchState): string[] {
  if (!actions.includes(d.action.kind)) return [`action.kind '${d.action.kind}' is not allowed now; allowed: ${actions.join(", ")}`];
  const a = d.action;
  if (a.kind === "questions") {
    const parsed = toQuestions(a.questions);
    return "error" in parsed ? [`action.questions: ${parsed.error}`] : [];
  }
  if (a.kind === "brief" || a.kind === "change_brief") return briefProblems(a.brief);
  if (a.kind === "summary") {
    if (!a.summary.trim()) return ["action.summary is empty"];
    return markerProblems(a.summary, { local: new Set(), sources: s.sources, claims: s.claims }, "action.summary");
  }
  return [];
}

// ------------------------------------------------------------------ the survey

export interface ClaimOut extends IncomingClaim {
  /** A fix turn: the ledger id of the statement this one corrects. */
  replaces: string | null;
}

export type TopicsOut = { topics: Array<{ title: string; questions: string[]; scout: string }>; note: string | null };

export type SurveyOut = {
  search: { available: boolean; tool: string | null; queries: string[] };
  sources: IncomingSource[];
  claims: ClaimOut[];
  summary: string;
  withdrawn: string[];
  note: string | null;
};

export type SupportOut = { verdicts: Array<{ claim: string; status: "supported" | "partly" | "unsupported"; basis: "full_text" | "abstract" | "none"; note: string | null }> };

export function topicsProblems(d: TopicsOut, scouts: readonly string[], max: number): string[] {
  const problems: string[] = [];
  if (!d.topics.length || d.topics.length > max) problems.push(`topics: name 1 to ${max} topics (got ${d.topics.length})`);
  d.topics.forEach((t, i) => {
    if (!t.title.trim()) problems.push(`topics[${i}].title is empty`);
    if (!t.questions.some((q) => q.trim())) problems.push(`topics[${i}].questions: give at least one question its survey must answer`);
    if (!scouts.includes(t.scout)) problems.push(`topics[${i}].scout '${t.scout}' is not a scout of the team (scouts: ${scouts.join(", ")})`);
  });
  return problems;
}

/** The sources, statements and prose of a result that takes sources and statements (a survey, a gap map, a plan). */
export function evidenceProblems(d: { sources: IncomingSource[]; claims: IncomingClaim[] }, prose: Array<[string, string]>, s: Pick<ResearchState, "sources" | "claims">): string[] {
  const problems = [...sourceProblems(d.sources), ...claimProblems(d.claims, { sourceKeys: new Set(d.sources.map((x) => x.key)), sources: s.sources, claims: s.claims })];
  const local = new Set([...d.sources.map((x) => x.key), ...d.claims.map((c) => c.key)]);
  d.claims.forEach((c, i) => problems.push(...markerProblems(c.text, { local, sources: s.sources, claims: s.claims }, `claims[${i}].text`)));
  for (const [where, text] of prose) problems.push(...markerProblems(text, { local, sources: s.sources, claims: s.claims }, where));
  return problems;
}

/** A survey (or, with `fix`, a fix turn: the statements under fix by id): what to correct before agentduo takes it. */
export function surveyProblems(d: SurveyOut, s: Pick<ResearchState, "sources" | "claims">, fix: readonly string[] | null): string[] {
  const problems = evidenceProblems(d, [["summary", d.summary]], s);
  if (!d.summary.trim()) problems.push("summary is empty");
  if (!fix) {
    if (!d.claims.length) problems.push("claims: report at least one statement of what the literature says (or say in note why there is none)");
    d.claims.forEach((c, i) => c.replaces && problems.push(`claims[${i}].replaces: only a fix turn corrects statements; use null`));
    if (d.withdrawn.length) problems.push("withdrawn: only a fix turn withdraws statements; leave it empty");
    return d.claims.length || !d.note?.trim() ? problems : problems.filter((p) => !p.startsWith("claims: report"));
  }
  const handled = new Set<string>();
  d.claims.forEach((c, i) => {
    if (c.replaces === null) return;
    if (!fix.includes(c.replaces)) problems.push(`claims[${i}].replaces '${c.replaces}' is not one of the statements to fix (${fix.join(", ")})`);
    handled.add(c.replaces);
  });
  for (const id of d.withdrawn) {
    if (!fix.includes(id)) problems.push(`withdrawn: '${id}' is not one of the statements to fix (${fix.join(", ")})`);
    handled.add(id);
  }
  for (const id of fix) if (!handled.has(id)) problems.push(`${id}: correct it (a statement with replaces: "${id}") or withdraw it (withdrawn)`);
  return problems;
}

export function supportProblems(d: SupportOut, ids: readonly string[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  d.verdicts.forEach((v, i) => {
    if (!ids.includes(v.claim)) problems.push(`verdicts[${i}].claim '${v.claim}' is not one of the statements you were given (${ids.join(", ")})`);
    else if (seen.has(v.claim)) problems.push(`verdicts[${i}]: ${v.claim} has two verdicts`);
    seen.add(v.claim);
  });
  for (const id of ids) if (!seen.has(id)) problems.push(`${id} has no verdict: give one for every statement`);
  return problems;
}
