// What each research turn answers (packages/engine/schemas/research_*.schema.json), and what agentduo checks in it before
// taking it. A problem says exactly what to correct: the retry sees only the messages and its own answer.
import { parseQuestions } from "../clarification/clarification.js";
import { markerProblems } from "./claims.js";
import type { ResearchState } from "./model.js";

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
