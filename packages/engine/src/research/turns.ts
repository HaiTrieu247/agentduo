// What each research turn answers (packages/engine/schemas/research_*.schema.json), and what agentduo checks in it before
// taking it. A problem says exactly what to correct: the retry sees only the messages and its own answer.
import { parseQuestions } from "../clarification/clarification.js";
import { claimProblems, markerProblems, type IncomingClaim } from "./claims.js";
import type { IssueSeverity, PaperSetup, PlanBody, PlanIssue, ResearchState, RunSetup } from "./model.js";
import { changedParts, PLAN_PARTS, reviewProblems, unnamedChanges, USER_REQUEST, type ReviewContext, type ReviewIssueOut, type RevisionOut } from "./revisions.js";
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
  contribution: string;
  comparisons: Array<{ id: string; question: string; evidence: string }>;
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
    | { kind: "summary"; summary: string }
    | { kind: "report"; report: string }
    | { kind: "run_setup"; run_setup: Omit<RunSetup, "version" | "declined"> }
    | { kind: "send_back"; send_back: { batch: string; change: string } }
    | { kind: "drop_plans"; drop_plans: { ideas: string[] } }
    | { kind: "paper_setup"; paper_setup: Omit<PaperSetup, "version" | "declined"> };
};

export const toQuestions = (raw: RawQuestion[]) => parseQuestions(raw.map((q) => ({ header: q.header, question: q.question, multiSelect: q.multi_select, options: q.options })), { open: true });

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
  const qs = new Set<string>();
  b.comparisons.forEach((c, i) => {
    if (!/^Q\d+$/.test(c.id)) problems.push(`brief.comparisons[${i}].id must be Q1, Q2…`);
    else if (qs.has(c.id)) problems.push(`brief.comparisons[${i}].id '${c.id}' is used twice`);
    qs.add(c.id);
    if (!c.question.trim()) problems.push(`brief.comparisons[${i}].question is empty`);
    if (!c.evidence.trim()) problems.push(`brief.comparisons[${i}].evidence is empty: say what is measured, against what, on what`);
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
  if (a.kind === "report") {
    if (!a.report.trim()) return ["action.report is empty"];
    return markerProblems(a.report, { local: new Set(), sources: s.sources, claims: s.claims }, "action.report");
  }
  if (a.kind === "drop_plans") {
    const open = droppablePlans(s).map((p) => p.idea);
    const ideas = a.drop_plans.ideas.map((x) => x.trim());
    if (!ideas.length) return ["action.drop_plans.ideas is empty: name the ideas whose plans the user asked to stop"];
    return ideas.flatMap((id, i) => {
      const plan = s.plans.find((p) => p.idea === id);
      if (ideas.indexOf(id) !== i) return [`action.drop_plans.ideas: ${id} is named twice`];
      if (open.includes(id)) return [];
      const why = !plan ? "has no plan" : plan.status === "frozen" ? "is frozen" : "is dropped already";
      return [`action.drop_plans.ideas: ${id} ${why}; only a plan not frozen can be dropped (${open.join(", ") || "none now"})`];
    });
  }
  return [];
}

/** The plans you may drop: the ones not frozen and not dropped yet (drafting, or contested). */
export const droppablePlans = (s: ResearchState) => s.plans.filter((p) => p.status === "drafting" || p.status === "contested");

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

// ------------------------------------------------------------------ gaps and ideas

export type GapsOut = {
  gaps: Array<{ key: string; statement: string; kind: "limitation" | "unexplored" | "contradiction" | "evaluation"; nearest: string[]; why_open: string; rests_on: string[] }>;
  sources: IncomingSource[];
  claims: ClaimOut[];
};
export type GapCheckOut = { verdicts: Array<{ gap: string; verdict: "open" | "closed" | "unclear"; counter: string[]; note: string | null }>; sources: IncomingSource[] };
export type IdeaOut = { key: string; gap: string | null; title: string; hypothesis: string; prediction: string; approach: string; nearest: Array<{ source: string; difference: string }>; pitch: string };
export type IdeasOut = { ideas: IdeaOut[]; sources: IncomingSource[] };
export type NoveltyOut = { verdicts: Array<{ idea: string; verdict: "novel" | "incremental" | "known"; closest: string[]; duplicate_of: string | null; note: string | null }>; sources: IncomingSource[] };
export type RankingOut = { order: string[]; scores: Array<{ idea: string; criterion: string; score: number }>; notes: Array<{ idea: string; note: string }>; duel: { winner: string; reason: string } | null };

/** A source a result names: its own key (from its `sources`) or the ledger's id. */
const sourceRef = (ref: string, keys: ReadonlySet<string>, s: Pick<ResearchState, "sources">): boolean => (/^s\d+$/.test(ref) ? keys.has(ref) : s.sources.some((x) => x.id === ref));

const keysOf = (items: ReadonlyArray<{ key: string }>, pattern: RegExp, form: string, where: string): string[] => {
  const problems: string[] = [];
  const seen = new Set<string>();
  items.forEach((x, i) => {
    if (!pattern.test(x.key)) problems.push(`${where}[${i}]: the key '${x.key}' is not of the form ${form}`);
    else if (seen.has(x.key)) problems.push(`${where}[${i}]: the key '${x.key}' is used twice`);
    seen.add(x.key);
  });
  return problems;
};

const verdictsCover = (got: readonly string[], ids: readonly string[], what: string): string[] => {
  const problems: string[] = [];
  const seen = new Set<string>();
  got.forEach((id, i) => {
    if (!ids.includes(id)) problems.push(`verdicts[${i}]: '${id}' is not one of the ${what}s you were given (${ids.join(", ")})`);
    else if (seen.has(id)) problems.push(`verdicts[${i}]: ${id} has two verdicts`);
    seen.add(id);
  });
  for (const id of ids) if (!seen.has(id)) problems.push(`${id} has no verdict: give one for every ${what}`);
  return problems;
};

export function gapsProblems(d: GapsOut, s: Pick<ResearchState, "sources" | "claims">): string[] {
  const problems = evidenceProblems(d, d.gaps.map((g, i) => [`gaps[${i}].why_open`, g.why_open] as [string, string]), s);
  if (!d.gaps.length) problems.push("gaps: name at least one gap the survey leaves open");
  problems.push(...keysOf(d.gaps, /^g\d+$/, "g1, g2…", "gaps"));
  const keys = new Set(d.sources.map((x) => x.key));
  const claimKeys = new Set(d.claims.map((c) => c.key));
  d.claims.forEach((c, i) => c.replaces && problems.push(`claims[${i}].replaces: use null`));
  d.gaps.forEach((g, i) => {
    if (!g.statement.trim()) problems.push(`gaps[${i}].statement is empty`);
    if (!g.nearest.length) problems.push(`gaps[${i}].nearest: name the nearest works`);
    for (const ref of g.nearest) if (!sourceRef(ref, keys, s)) problems.push(`gaps[${i}].nearest: '${ref}' is not among your sources nor in the ledger`);
    if (!g.rests_on.length) problems.push(`gaps[${i}].rests_on: a gap rests on statements (C… or your c keys)`);
    for (const ref of g.rests_on) {
      const ok = /^c\d+$/.test(ref) ? claimKeys.has(ref) : s.claims.some((c) => c.id === ref);
      if (!ok) problems.push(`gaps[${i}].rests_on: '${ref}' is not among your statements nor in the ledger`);
    }
  });
  return problems;
}

export function gapCheckProblems(d: GapCheckOut, ids: readonly string[], s: Pick<ResearchState, "sources">): string[] {
  const problems = [...sourceProblems(d.sources), ...verdictsCover(d.verdicts.map((v) => v.gap), ids, "gap")];
  const keys = new Set(d.sources.map((x) => x.key));
  d.verdicts.forEach((v, i) => {
    if (v.verdict === "closed" && !v.counter.length) problems.push(`verdicts[${i}]: a closed gap names the work that closes it (counter)`);
    for (const ref of v.counter) if (!sourceRef(ref, keys, s)) problems.push(`verdicts[${i}].counter: '${ref}' is not among your sources nor in the ledger`);
  });
  return problems;
}

export const PITCH_MAX = 600;

export function ideasProblems(d: IdeasOut, s: Pick<ResearchState, "sources">, gaps: readonly string[], max: number): string[] {
  const problems = [...sourceProblems(d.sources), ...keysOf(d.ideas, /^i\d+$/, "i1, i2…", "ideas")];
  if (!d.ideas.length || d.ideas.length > max) problems.push(`ideas: propose 1 to ${max} ideas (got ${d.ideas.length})`);
  const keys = new Set(d.sources.map((x) => x.key));
  d.ideas.forEach((x, i) => {
    if (x.gap !== null && !gaps.includes(x.gap)) problems.push(`ideas[${i}].gap '${x.gap}' is not an open gap (${gaps.join(", ") || "none"})`);
    if (!x.title.trim()) problems.push(`ideas[${i}].title is empty`);
    if (!x.hypothesis.trim()) problems.push(`ideas[${i}].hypothesis is empty`);
    if (!x.pitch.trim()) problems.push(`ideas[${i}].pitch is empty`);
    if (x.pitch.length > PITCH_MAX) problems.push(`ideas[${i}].pitch is ${x.pitch.length} characters; at most ${PITCH_MAX}`);
    if (!x.nearest.length) problems.push(`ideas[${i}].nearest: name the nearest works and how the idea differs from each`);
    for (const n of x.nearest) if (!sourceRef(n.source, keys, s)) problems.push(`ideas[${i}].nearest: '${n.source}' is not among your sources nor in the ledger`);
  });
  return problems;
}

export function noveltyProblems(d: NoveltyOut, ids: readonly string[], round: readonly string[], s: Pick<ResearchState, "sources">): string[] {
  const problems = [...sourceProblems(d.sources), ...verdictsCover(d.verdicts.map((v) => v.idea), ids, "idea")];
  const keys = new Set(d.sources.map((x) => x.key));
  d.verdicts.forEach((v, i) => {
    if (v.verdict === "known" && !v.closest.length) problems.push(`verdicts[${i}]: a known idea names the work that did it (closest)`);
    for (const ref of v.closest) if (!sourceRef(ref, keys, s)) problems.push(`verdicts[${i}].closest: '${ref}' is not among your sources nor in the ledger`);
    if (v.duplicate_of !== null && (v.duplicate_of === v.idea || !round.includes(v.duplicate_of))) {
      problems.push(`verdicts[${i}].duplicate_of '${v.duplicate_of}' is not another idea of the list (${round.filter((x) => x !== v.idea).join(", ")})`);
    }
  });
  return problems;
}

export function rankingProblems(d: RankingOut, ids: readonly string[], criteria: readonly string[], duel: readonly [string, string] | null): string[] {
  const problems: string[] = [];
  const want = duel ? [...duel] : ids;
  if ([...d.order].sort().join(",") !== [...want].sort().join(",")) problems.push(`order must list every idea you were given once: ${want.join(", ")}`);
  const seen = new Set<string>();
  d.scores.forEach((x, i) => {
    const key = `${x.idea}|${x.criterion}`;
    if (!want.includes(x.idea) || !criteria.includes(x.criterion)) problems.push(`scores[${i}]: ${x.idea} on ${x.criterion} is not an idea and criterion you were given`);
    else if (seen.has(key)) problems.push(`scores[${i}]: ${x.idea} on ${x.criterion} is scored twice`);
    if (!Number.isInteger(x.score) || x.score < 1 || x.score > 5) problems.push(`scores[${i}].score must be a whole number from 1 to 5`);
    seen.add(key);
  });
  for (const idea of want) for (const c of criteria) if (!seen.has(`${idea}|${c}`)) problems.push(`score ${idea} on ${c}`);
  if (duel && (!d.duel || !duel.includes(d.duel.winner))) problems.push(`duel: say which of ${duel.join(" and ")} you prefer, and why`);
  if (!duel && d.duel) problems.push("duel: use null (you were asked for a ranking, not a duel)");
  return problems;
}

// ------------------------------------------------------------------ plans

/** A plan as the PI gives it: in a revision, null keeps the part as the version before has it. */
export type PlanOut = { plan: { [K in keyof PlanBody]: PlanBody[K] | null }; answers: RevisionOut[]; sources: IncomingSource[]; claims: ClaimOut[] };
export type CritiqueOut = { verdict: "pass" | "revise"; issues: Array<ReviewIssueOut<IssueSeverity> & { kind: PlanIssue["kind"] }>; sources: IncomingSource[] };

/** The plan a PI's answer makes: each part it gives, the version before's for each it leaves null. */
export function revisedPlan(previous: PlanBody | null, given: PlanOut["plan"]): PlanBody {
  const body = { ...(previous ?? {}) } as Record<string, unknown>;
  for (const k of PLAN_PARTS) if (given[k] !== null) body[k] = given[k];
  return structuredClone(body) as unknown as PlanBody;
}

/**
 * A plan. A revision (of `previous`) answers every issue of the critique it follows (`issues`) and, when you gave words
 * for it (`note`), your request as the issue `user`; every part it changes is named by an answer, so it adds nothing
 * no issue asked for.
 */
export function planProblems(d: PlanOut, issues: readonly string[], s: Pick<ResearchState, "sources" | "claims">, o: { previous: PlanBody | null; note: boolean }): string[] {
  const given = d.plan;
  const b = revisedPlan(o.previous, given);
  const problems = evidenceProblems(d, ([["plan.supports", given.supports], ["plan.refutes", given.refutes]] as Array<[string, string | null]>)
    .filter((x): x is [string, string] => x[1] !== null), s);
  d.claims.forEach((c, i) => c.replaces && problems.push(`claims[${i}].replaces: use null`));
  if (!o.previous) for (const k of PLAN_PARTS) if (given[k] === null) problems.push(`plan.${k} is null: the first version gives every part`);
  if (!b.hypothesis?.trim()) problems.push("plan.hypothesis is empty");
  if (!b.supports?.trim()) problems.push("plan.supports: say what result would support the hypothesis");
  if (!b.refutes?.trim()) problems.push("plan.refutes: say what result would refute it");
  if (!b.baselines?.length) problems.push("plan.baselines: name what the result is compared with");
  if (!b.metrics?.length) problems.push("plan.metrics: name how the result is measured");
  if (!b.steps?.length) problems.push("plan.steps: say how the work goes, step by step");
  const owed = o.note ? [...issues, USER_REQUEST] : issues;
  const answered = new Set(d.answers.map((a) => a.issue));
  for (const id of owed) {
    if (!answered.has(id)) problems.push(id === USER_REQUEST ? `answers: answer what the user asked for this version, as the issue ${USER_REQUEST}` : `answers: answer issue ${id} (what you changed, or why not)`);
  }
  for (const a of d.answers) if (!owed.includes(a.issue)) problems.push(`answers: '${a.issue}' is not an issue of the critique (${owed.join(", ") || "none"})`);
  if (o.previous) {
    for (const part of unnamedChanges(changedParts(o.previous, b, PLAN_PARTS), d.answers)) {
      problems.push(`plan.${part} differs from the version before, but no answer names it in parts: give null for ${part} to keep it as it was, ` +
        "or, when an issue needs the change, name it in that issue's answer");
    }
  }
  return problems;
}

/** A critique: its keys, its verdict, and (of a revision) its issues against the critique before and what the revision changed (`review`). */
export function critiqueProblems(d: CritiqueOut, blocking: readonly string[], s: Pick<ResearchState, "sources">, review: ReviewContext): string[] {
  const problems = [...sourceProblems(d.sources), ...keysOf(d.issues, /^p\d+$/, "p1, p2…", "issues")];
  if (d.verdict === "pass" && d.issues.some((x) => blocking.includes(x.severity))) problems.push(`a plan with an issue of severity ${blocking.join(" or ")} is not a pass: say revise`);
  if (d.verdict === "revise" && !d.issues.length) problems.push("issues: say what to revise");
  d.issues.forEach((x, i) => !x.issue.trim() && problems.push(`issues[${i}].issue is empty`));
  problems.push(...reviewProblems(d.issues, review));
  return problems;
}
