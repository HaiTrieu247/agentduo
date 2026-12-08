// The simulated conference review's discussion (2026-12-07-agentduo-research-reviewer-design.md, "Independent
// reviews" and "Author response, final reviews and meta-review"), pure: what each call returns, what agentduo refuses in
// it, the ids it gives the comments (RC1…), what the authors owe each reviewer, and the panel's part of READER.md.
import type { AuthorAnswer, Cli, FinalReading, MetaReview, Rebuttal, ReaderComment, ReaderReview, Unavailable } from "../model.js";
import { recommendationText, type Rubric } from "./rubrics.js";

export type ReaderOut = {
  summary: string;
  criteria: Array<{ id: string; judgment: string; locator: string; score: number | null }>;
  strengths: string[];
  weaknesses: string[];
  comments: Array<Omit<ReaderComment, "id">>;
  related: Array<{ ident: string; title: string; connection: string }>;
  recommendation: number;
  rationale: string;
  decisive: string[];
  confidence: number;
  confidence_reason: string;
  limitations: string[];
  ethics_concerns: Array<{ concern: string; basis: string }>;
};

export type ChairNoteOut = { note: string; decisive: Array<{ id: string; why: string; change: string }> };
export type ResponseOut = { answers: AuthorAnswer[]; note: string | null };
export type FinalOut = { points: FinalReading["points"]; recommendation: number; confidence: number; confidence_reason: string; changed: string };
export type MetaOut = Omit<MetaReview, "by" | "sameCli" | "at">;

export const available = <T extends object>(x: T | Unavailable | null | undefined): x is T => !!x && !("unavailable" in x);

/** An identifier of a work: an arXiv id, a DOI, or a URL. */
export const IDENT = /^(arxiv:\s*)?\d{4}\.\d{4,5}(v\d+)?$|^(doi:\s*)?10\.\d{4,9}\/\S+$|^https?:\/\/\S+$/i;

function scaleProblems(at: string, v: number, min: number, max: number): string[] {
  return Number.isInteger(v) && v >= min && v <= max ? [] : [`${at} must be a whole number from ${min} to ${max}`];
}

/** What a first reading gets wrong: the rubric's criteria once each, the scales, the keys it refers to, the reasons it owes. */
export function readerProblems(d: ReaderOut, r: Rubric): string[] {
  const problems: string[] = [];
  if (!d.summary.trim()) problems.push("summary is empty: the question, the claimed contribution and the main finding in your words");
  const ids = r.criteria.map((c) => c.id);
  for (const c of r.criteria) {
    const n = d.criteria.filter((x) => x.id === c.id).length;
    if (n === 0) problems.push(`criteria has no entry for ${c.id}: assess each of ${ids.join(", ")} once`);
    else if (n > 1) problems.push(`criteria gives ${c.id} ${n} times: once each`);
  }
  d.criteria.forEach((x, i) => {
    const c = r.criteria.find((y) => y.id === x.id);
    if (!c) {
      problems.push(`criteria[${i}].id '${x.id}' is not a criterion of ${r.venue} (${ids.join(", ")})`);
      return;
    }
    if (!x.judgment.trim()) problems.push(`criteria[${i}] (${x.id}).judgment is empty: say why`);
    if (!x.locator.trim()) problems.push(`criteria[${i}] (${x.id}).locator is empty: where in the submission you checked it (a section, a table, an appendix, a file)`);
    if (c.scale) {
      if (x.score === null) problems.push(`criteria[${i}] (${x.id}).score is null: score it from ${c.scale.min} to ${c.scale.max}`);
      else problems.push(...scaleProblems(`criteria[${i}] (${x.id}).score`, x.score, c.scale.min, c.scale.max));
    } else if (x.score !== null) problems.push(`criteria[${i}] (${x.id}).score must be null: ${c.name} is judged in words`);
  });
  const keys = d.comments.map((x) => x.key.trim());
  d.comments.forEach((x, i) => {
    const at = `comments[${i}]${x.key.trim() ? ` (${x.key.trim()})` : ""}`;
    if (!x.key.trim()) problems.push(`comments[${i}].key is empty`);
    else if (keys.indexOf(x.key.trim()) !== i) problems.push(`${at}: the key is used twice`);
    if (!x.location.trim()) problems.push(`${at}.location is empty: where in the submission`);
    if ((x.severity === "major" || x.kind === "problem") && !x.grounds.trim()) problems.push(`${at}.grounds is empty: a ${x.severity === "major" ? "major concern" : "problem"} rests on a specific argument in the submission or in a prior work you identify`);
    if (x.kind === "question" && !x.resolve.trim()) problems.push(`${at}.resolve is empty: say what answer would settle the question`);
    if (x.kind === "unverifiable" && !x.resolve.trim()) problems.push(`${at}.resolve is empty: say what information was missing to verify the claim`);
  });
  d.related.forEach((x, i) => {
    if (!IDENT.test(x.ident.trim())) problems.push(`related[${i}].ident '${x.ident}' is no arXiv id, DOI or URL`);
    if (!x.connection.trim()) problems.push(`related[${i}].connection is empty: how the work bears on a claim of the paper`);
  });
  if (!r.recommendation.values.includes(d.recommendation)) problems.push(`recommendation must be one of ${r.recommendation.values.join(", ")} (${r.venue})`);
  if (!d.rationale.trim()) problems.push("rationale is empty: the decisive reasons for your recommendation");
  for (const k of d.decisive) if (!keys.includes(k.trim())) problems.push(`decisive names '${k}', no key of your comments`);
  if (r.recommendation.values.includes(d.recommendation) && d.recommendation < r.recommendation.accept && !d.decisive.length) {
    problems.push(`decisive is empty: a recommendation below ${recommendationText(r, r.recommendation.accept)} names the comments that decided it`);
  }
  problems.push(...scaleProblems("confidence", d.confidence, r.confidence.min, r.confidence.max));
  if (!d.confidence_reason.trim()) problems.push("confidence_reason is empty: what you actually checked");
  d.ethics_concerns.forEach((x, i) => {
    if (!x.basis.trim()) problems.push(`ethics_concerns[${i}].basis is empty: what in the paper raises it`);
  });
  return problems;
}

/** A first reading committed: its comments get the next RC ids (in its order), and its decisive keys become them. */
export function commitReading(r: Rebuttal, m: { name: string; backend: Cli }, d: ReaderOut, at: string): ReaderReview {
  const ids = new Map<string, string>();
  const comments: ReaderComment[] = d.comments.map((x) => {
    const id = `RC${r.nextId++}`;
    ids.set(x.key.trim(), id);
    return { ...x, id, key: x.key.trim() };
  });
  return {
    member: m.name, cli: m.backend, at, summary: d.summary, criteria: d.criteria, strengths: d.strengths, weaknesses: d.weaknesses, comments,
    related: d.related, recommendation: d.recommendation, rationale: d.rationale, decisive: d.decisive.map((k) => ids.get(k.trim())!).filter(Boolean),
    confidence: d.confidence, confidenceReason: d.confidence_reason, limitations: d.limitations, ethics: d.ethics_concerns,
  };
}

/** The readings committed, by member, in the panel's order. */
export const readings = (r: Rebuttal): ReaderReview[] => r.reviewers.map((n) => r.initial[n]).filter((x): x is ReaderReview => available(x));

/** Every comment of the panel (RC ids). */
export const allComments = (r: Rebuttal): ReaderComment[] => readings(r).flatMap((x) => x.comments);

/** What the authors owe a reviewer an answer to: its comments that bear on its recommendation, its decisive ones, its questions. */
export const owedOf = (x: ReaderReview): string[] =>
  x.comments.filter((c) => c.affects || c.kind === "question" || x.decisive.includes(c.id)).map((c) => c.id);

export const owedAll = (r: Rebuttal): string[] => readings(r).flatMap(owedOf);

export function chairNoteProblems(d: ChairNoteOut, r: Rebuttal): string[] {
  const ids = allComments(r).map((c) => c.id);
  const problems: string[] = [];
  if (!d.note.trim()) problems.push("note is empty");
  if (!d.decisive.length && ids.length) problems.push("decisive is empty: name the feedback that decides the assessment (RC ids)");
  d.decisive.forEach((x, i) => {
    if (!ids.includes(x.id)) problems.push(`decisive[${i}].id '${x.id}' is not a comment of the reviews (${ids.join(", ")})`);
    if (!x.why.trim()) problems.push(`decisive[${i}].why is empty: why it matters`);
    if (!x.change.trim()) problems.push(`decisive[${i}].change is empty: what could change the assessment`);
  });
  return problems;
}

/**
 * What a response gets wrong: an id no reviewer wrote, an id answered twice, an owed comment left unanswered, a pointer
 * with no place, or a place the submission does not have (`inSubmission`).
 */
export function responseProblems(d: ResponseOut, r: Rebuttal, inSubmission: (where: string) => boolean): string[] {
  const problems: string[] = [];
  const ids = allComments(r).map((c) => c.id);
  const seen = new Set<string>();
  d.answers.forEach((a, i) => {
    if (!ids.includes(a.id)) problems.push(`answers[${i}].id '${a.id}' is not a comment of the reviews`);
    else if (seen.has(a.id)) problems.push(`answers[${i}]: ${a.id} is answered twice: one answer per comment`);
    seen.add(a.id);
    if (!a.answer.trim()) problems.push(`answers[${i}] (${a.id}).answer is empty`);
    if (a.kind === "pointer" && !a.location?.trim()) problems.push(`answers[${i}] (${a.id}) is a pointer: give its location in the submission`);
    else if (a.location?.trim() && !inSubmission(a.location)) {
      problems.push(`answers[${i}] (${a.id}).location '${a.location}' is not in the submission as the reviewers read it: only what it shows counts as submitted (a section title, an appendix, a table, a supplementary file)`);
    }
  });
  const missing = owedAll(r).filter((id) => !seen.has(id));
  if (missing.length) problems.push(`answers has none for ${missing.join(", ")}: answer every comment that bears on a recommendation, and every question`);
  return problems;
}

export function finalProblems(d: FinalOut, own: ReaderReview, r: Rubric): string[] {
  const problems: string[] = [];
  const owed = owedOf(own);
  const seen = new Set<string>();
  d.points.forEach((x, i) => {
    if (!owed.includes(x.id)) problems.push(`points[${i}].id '${x.id}' is not one of your points the authors owed an answer (${owed.join(", ") || "none"})`);
    else if (seen.has(x.id)) problems.push(`points[${i}]: ${x.id} is given twice`);
    seen.add(x.id);
    if (!x.grounds.trim()) problems.push(`points[${i}] (${x.id}).grounds is empty: why it is ${x.status}, in the submission as submitted`);
  });
  const missing = owed.filter((id) => !seen.has(id));
  if (missing.length) problems.push(`points has none for ${missing.join(", ")}: say for each of your owed points whether it is resolved, partly resolved or open`);
  if (!r.recommendation.values.includes(d.recommendation)) problems.push(`recommendation must be one of ${r.recommendation.values.join(", ")} (${r.venue})`);
  problems.push(...scaleProblems("confidence", d.confidence, r.confidence.min, r.confidence.max));
  if (!d.confidence_reason.trim()) problems.push("confidence_reason is empty");
  if (!d.changed.trim()) problems.push("changed is empty: what kept or changed your recommendation");
  return problems;
}

export function metaProblems(d: MetaOut, r: Rebuttal): string[] {
  const problems: string[] = [];
  const ids = allComments(r).map((c) => c.id);
  const bad = (list: string[], at: string) => list.forEach((id, i) => {
    if (!ids.includes(id)) problems.push(`${at}[${i}] '${id}' is not a comment of the reviews`);
  });
  if (!d.agreement.trim()) problems.push("agreement is empty: where the reviewers agree");
  d.disagreements.forEach((x, i) => {
    bad(x.ids, `disagreements[${i}].ids`);
    if (!x.about.trim() || !x.weight.trim()) problems.push(`disagreements[${i}]: say what it is about and the weight you give each side`);
  });
  bad(d.decisive, "decisive");
  bad(d.unresolved, "unresolved");
  if (ids.length && !d.decisive.length) problems.push("decisive is empty: the evidence that decides the recommendation, by id");
  if (!d.reasoning.trim()) problems.push("reasoning is empty: the weight of the arguments, especially where you depart from the reviewers");
  return problems;
}

// ------------------------------------------------------------------ READER.md: what the panel knew

const label = (r: Rebuttal, v: number) => recommendationText(r.rubric, v);

function readingText(r: Rebuttal, x: ReaderReview): string[] {
  const crit = (id: string) => r.rubric.criteria.find((c) => c.id === id)?.name ?? id;
  return [
    `### ${x.member} (${x.cli === "codex" ? "Codex" : "Claude"}): ${label(r, x.recommendation)}, confidence ${x.confidence}`, "",
    x.summary.trim(), "",
    "| Criterion | Score | Judgment | Where |", "|---|---|---|---|",
    ...x.criteria.map((c) => `| ${crit(c.id)} | ${c.score ?? "—"} | ${c.judgment.replace(/\|/g, "\\|").replace(/\n+/g, " ")} | ${c.locator.replace(/\|/g, "\\|")} |`), "",
    x.strengths.length ? `Strengths:\n${x.strengths.map((y) => `- ${y}`).join("\n")}\n` : "",
    x.weaknesses.length ? `Weaknesses:\n${x.weaknesses.map((y) => `- ${y}`).join("\n")}\n` : "",
    x.comments.length ? `Comments:\n${x.comments.map((c) => `- ${c.id} [${c.severity} ${c.kind}${c.affects ? ", bears on the recommendation" : ""}] ${c.location}: ${c.grounds}` +
      `${c.resolve.trim() ? ` To resolve: ${c.resolve}` : ""}`).join("\n")}\n` : "",
    x.related.length ? `Related work it cites:\n${x.related.map((w) => `- ${w.ident} ${w.title}: ${w.connection}`).join("\n")}\n` : "",
    `Rationale: ${x.rationale}${x.decisive.length ? ` (decisive: ${x.decisive.join(", ")})` : ""}`, "",
    `Confidence ${x.confidence}: ${x.confidenceReason}`, "",
    x.limitations.length ? `Limitations:\n${x.limitations.map((y) => `- ${y}`).join("\n")}\n` : "",
    x.ethics.length ? `Ethics concerns:\n${x.ethics.map((y) => `- ${y.concern} (${y.basis})`).join("\n")}\n` : "",
  ].filter((l) => l !== "");
}

/** The panel's part of READER.md: the rubric and its sources, the packet, each reading as written, the discussion, the chair. */
export function panelDoc(r: Rebuttal): string {
  const out: string[] = [
    "# The simulated conference review", "",
    `_agentduo's simulation of the published criteria of ${r.rubric.venue} (preset revision ${r.rubric.revision}), not a review by the venue.` +
      `${r.proxy ? ` It stands in for ${r.proxy}, which has no preset.` : ""}_`, "",
    `Recommendation scale: ${r.rubric.recommendation.values.map((v) => label(r, v)).join(", ")}; confidence ${r.rubric.confidence.min}–${r.rubric.confidence.max}. ` +
      `Criteria: ${r.rubric.criteria.map((c) => c.name).join(", ")}.${r.contribution ? ` Declared contribution: ${r.contribution}.` : ""}`, "",
    `Sources: ${r.rubric.sources.map((x) => `[${x.title}](${x.url})`).join(", ")}.`, "",
    "## The submission", "",
    `Paper ${r.paper}, version ${r.readVersion} (the version the internal critic kept), as ${r.packet.form === "pdf" ? "its compiled PDF" : "agentduo's reader copy of its LaTeX (it was not compiled)"}. ` +
      `Every reviewer got the same files (digest \`${r.packet.digest.slice(0, 16)}\`):`, "",
    ...r.packet.files.map((f) => `- \`${f.path}\`${f.from ? ` (from ${f.from})` : ""}: \`${f.sha256.slice(0, 16)}\``), "",
    r.packet.unrendered.length ? `Not rendered in the reader copy: ${r.packet.unrendered.join("; ")}.\n` : "",
    "## The reviews, as first written", "",
  ].filter((l) => l !== "");
  for (const n of r.reviewers) {
    const x = r.initial[n];
    if (available(x)) out.push(...readingText(r, x), "");
    else if (x) out.push(`### ${n}: unavailable`, "", `Its reading failed after its retries: ${x.unavailable}`, "");
  }
  if (r.outcome) {
    out.push(`**Review unavailable:** ${r.outcome}`, "");
    return `${out.join("\n").trimEnd()}\n`;
  }
  if (r.rubric.chairNote) {
    out.push("## The chair's initial note", "");
    if (available(r.chairNote)) out.push(`By ${r.chairNote.by}.`, "", r.chairNote.note.trim(), "", ...r.chairNote.decisive.map((x) => `- ${x.id}: ${x.why} What could change it: ${x.change}`), "");
    else if (r.chairNote) out.push(`Unavailable: ${r.chairNote.unavailable}`, "");
  }
  out.push("## The authors' response", "");
  if (available(r.response)) {
    out.push(...r.response.answers.map((a) => `- ${a.id} (${a.kind.replace("_", " ")}${a.location ? `, ${a.location}` : ""}): ${a.answer}`), "");
    if (r.response.note) out.push(r.response.note, "");
  } else if (r.response) out.push(`Unavailable: ${r.response.unavailable}`, "");
  out.push("## The final reviews", "");
  for (const x of readings(r)) {
    const f = r.finals[x.member];
    if (available(f)) {
      out.push(`### ${x.member}: ${label(r, x.recommendation)} → ${label(r, f.recommendation)}; confidence ${x.confidence} → ${f.confidence}`, "",
        ...f.points.map((p) => `- ${p.id} ${p.status === "partly" ? "partly resolved" : p.status}: ${p.grounds}`), "", `What kept or changed it: ${f.changed}`, "");
    } else if (f) out.push(`### ${x.member}: ${label(r, x.recommendation)} (initial)`, "", `Its final reading is missing (${f.unavailable}): its initial recommendation stands, as initial.`, "");
  }
  out.push(`## The meta-review: a simulated recommendation for version ${r.readVersion}`, "");
  if (available(r.meta)) {
    const m = r.meta;
    out.push(`**${m.recommendation === "accept" ? "Accept" : "Reject"}** (simulated), by ${m.by}${m.sameCli ? " (on the PI's CLI)" : ""}.`, "", `Agreement: ${m.agreement}`, "",
      ...(m.disagreements.length ? ["Disagreements:", ...m.disagreements.map((x) => `- ${x.ids.join(", ")}: ${x.about} — ${x.weight}`), ""] : []),
      `Decisive: ${m.decisive.join(", ") || "none"}. Unresolved: ${m.unresolved.join(", ") || "none"}.`, "", m.reasoning.trim(), "");
  } else if (r.meta) out.push(`Unavailable: ${r.meta.unavailable}`, "");
  return `${out.join("\n").trimEnd()}\n`;
}

/** The simulated recommendation in a line, for REPORT.md and the last answer. */
export function verdictLine(r: Rebuttal): string {
  if (r.outcome) return `the simulated review was unavailable (${r.outcome})`;
  const finals = readings(r).map((x) => {
    const f = r.finals[x.member];
    return available(f) ? `${x.member} ${label(r, x.recommendation)} → ${label(r, f.recommendation)}` : `${x.member} ${label(r, x.recommendation)} (initial)`;
  });
  const meta = available(r.meta) ? `the chair's simulated recommendation: ${r.meta.recommendation}` : "the meta-review was unavailable";
  return `${r.rubric.venue} (simulated), version ${r.readVersion}: ${finals.join("; ")}; ${meta}`;
}

