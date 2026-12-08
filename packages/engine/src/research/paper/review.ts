// The paper's review rounds (pure): which version agentduo keeps (PaperOrchestra's rule: the overall score rises, or
// stays equal with no axis lower), what a review must hold, REVIEW.md, the phase's last answer and its numbers.
import type { IssueSeverity, Paper, PaperReview, ResearchState } from "../model.js";
import { available, verdictLine } from "./panel.js";
import { revisionDoc, revisionLine } from "./revision.js";

export type PaperReviewOut = {
  scores: PaperReview["scores"];
  overall: number;
  issues: Array<{ key: string; severity: IssueSeverity; issue: string; where: string; evidence: string }>;
  summary: string;
};

const AXES = ["soundness", "evidence", "honesty", "clarity"] as const;

/** The revision is kept over the best so far. */
export function keepRevision(best: PaperReview | null, next: PaperReview): boolean {
  if (!best) return true;
  if (next.overall !== best.overall) return next.overall > best.overall;
  return AXES.every((k) => next.scores[k] >= best.scores[k]);
}

export function paperReviewProblems(d: PaperReviewOut, blocking: readonly string[]): string[] {
  const problems: string[] = [];
  const score = (v: number) => Number.isInteger(v) && v >= 1 && v <= 10;
  for (const k of AXES) if (!score(d.scores[k])) problems.push(`scores.${k} must be a whole number from 1 to 10`);
  if (!score(d.overall)) problems.push("overall must be a whole number from 1 to 10");
  if (!d.summary.trim()) problems.push("summary is empty");
  d.issues.forEach((x, i) => {
    if (!x.where.trim()) problems.push(`issues[${i}].where is empty: name the section (or the abstract)`);
    if (blocking.includes(x.severity) && !x.evidence.trim()) problems.push(`issues[${i}] is ${x.severity}: give its evidence (a file, a run R…, a statement C…, a source S…)`);
  });
  const keys = d.issues.map((x) => x.key);
  if (new Set(keys).size !== keys.length) problems.push("issues: a key is used twice");
  return problems;
}

const scoreLine = (r: PaperReview): string => `${r.overall}/10 (soundness ${r.scores.soundness}, evidence ${r.scores.evidence}, honesty ${r.scores.honesty}, clarity ${r.scores.clarity})`;

export function reviewDoc(p: Paper): string {
  const out = ["# Review rounds", "", "_agentduo keeps a revision only when its overall score rises, or stays equal with no axis lower._", ""];
  const start = p.rebuttal?.revisionStart ?? null;
  for (const r of p.reviews) {
    if (start && r.version === start) out.push(`_From version ${start}: the revision of version ${p.rebuttal!.readVersion} after the simulated conference review (READER.md)._`, "");
    out.push(`## Version ${r.version}: ${scoreLine(r)}${p.best === r.version ? " — kept" : ""}`, "", `Reviewed by ${r.by}${r.sameCli ? " (on the PI's CLI)" : ""}, ${r.at.slice(0, 16).replace("T", " ")} UTC.`, "", r.summary.trim(), "");
    if (r.issues.length) out.push(...r.issues.map((x) => `- ${x.id} [${x.severity}] ${x.where}: ${x.issue}${x.evidence ? ` (evidence: ${x.evidence})` : ""}`), "");
    const answers = p.versions[r.version]?.answers ?? [];
    if (answers.length) out.push(`The PI's answers in version ${r.version + 1}:`, ...answers.map((a) => `- ${a.issue}: ${a.answer}`), "");
  }
  if (p.stopped) out.push(`**The rounds ended:** ${p.stopped}`, "");
  if (p.rebuttal?.ended) out.push(`**The revision ended:** ${p.rebuttal.ended}`, "");
  return `${out.join("\n").trimEnd()}\n`;
}

const paperDir = (s: ResearchState): string => `${(s.written?.dir ?? "").replace(/\\/g, "/")}/paper`;

/** The simulated conference review's sentence (empty when the run had none), with what the revision left. */
function readerSentence(p: Paper, dir: string): string {
  if (p.unreviewed) return ` No simulated conference review: ${p.unreviewed}.`;
  const r = p.rebuttal;
  if (!r || r.step !== "done") return "";
  const line = revisionLine(p);
  return ` The simulated conference review is in [READER.md](${dir}/READER.md): ${verdictLine(r)}.${line ? ` ${line}.` : ""}`;
}

/** What the advisor is told when the review is in: the panel's verdict, the chair's reasoning, the critic's sorting. */
export function reviewInSection(s: ResearchState): string {
  const p = s.paper!;
  const r = p.rebuttal!;
  return [
    `## The simulated review\n${verdictLine(r)}.`,
    available(r.meta) ? `The chair's reasoning: ${r.meta.reasoning}\nDecisive: ${r.meta.decisive.join(", ") || "none"}; unresolved: ${r.meta.unresolved.join(", ") || "none"}.` : "",
    revisionDoc(p),
  ].filter(Boolean).join("\n\n");
}

/** agentduo's own words for the review_in milestone, when the advisor's turn failed. */
export function reviewInWords(s: ResearchState): string {
  const r = s.paper!.rebuttal!;
  return `The simulated review of version ${r.readVersion} is in: ${verdictLine(r)}.`;
}

/** What agentduo adds below the advisor's words when the review is in: READER.md, the work proposed, the errors. */
export function reviewInFacts(s: ResearchState): string {
  const p = s.paper!;
  const r = p.rebuttal!;
  const t = available(r.triage) ? r.triage : null;
  return [
    `The reviews, the discussion and the critic's sorting are in [READER.md](${paperDir(s)}/READER.md).`,
    t?.work.length ? `The work the critic proposes:\n${t.work.map((w) => `- ${w.id} ${w.kind}: ${w.action} (${w.feedback.join(", ")})`).join("\n")}` : "The critic proposes no work.",
    t?.errors.length ? `Verified errors affecting a claim:\n${t.errors.map((e) => `- ${e.id} (${e.feedback.join(", ")}): ${e.claim}; corrected by ${e.work}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** What agentduo adds below the advisor's words at the run's end: the paper to read, and where the rest is. */
export function paperFacts(s: ResearchState): string {
  const p = s.paper!;
  const dir = paperDir(s);
  const report = `${(s.written?.dir ?? "").replace(/\\/g, "/")}/REPORT.md`;
  if (!p.best) return `What the PI wrote is in the run's own folder; the review rounds are in [REVIEW.md](${dir}/REVIEW.md).${readerSentence(p, dir)}`;
  return `The paper: [${p.compiled ? "main.pdf" : "main.tex"}](${dir}/${p.compiled ? "main.pdf" : "main.tex"}). The review rounds are in ` +
    `[REVIEW.md](${dir}/REVIEW.md), and what to check yourself in [REPORT.md](${report}).${readerSentence(p, dir)}`;
}

/** The run's last answer when the advisor's turn failed: agentduo's words alone. */
export function paperAnswer(s: ResearchState): string {
  const p = s.paper!;
  const best = p.best ? p.versions[p.best - 1] : null;
  if (!best) return `The paper was not finished: ${p.stopped ?? "no version passed agentduo's checks"}. ${paperFacts(s)}`;
  return `Everything is done: the paper is written. Read it.\n\n${paperFacts(s)}`;
}

/** The paper's part of REPORT.md that is not a number: its title and abstract, its files (beside REPORT.md), and what to check yourself. */
function paperRecord(s: ResearchState): string {
  const p = s.paper!;
  const dir = "paper";
  const best = p.best ? p.versions[p.best - 1] : null;
  if (!best) return "";
  return [
    `**${best.title}** (version ${p.best}${p.pages ? `, ${p.pages} page${p.pages === 1 ? "" : "s"}` : ""})`,
    `> ${best.abstract.trim().replace(/\n+/g, " ")}`,
    `Files: [main.tex](${dir}/main.tex)${p.compiled ? `, [main.pdf](${dir}/main.pdf)` : ""}, [refs.bib](${dir}/refs.bib), [results.tex](${dir}/results.tex), and the review rounds in [REVIEW.md](${dir}/REVIEW.md).`,
    "What to check yourself: that each cited work says what the paper says it does (the critic read them, not you); each number against EXPERIMENTS.md " +
      `(every \\res comes from the run ledger); the framing of a refuted or inconclusive result; ${p.compiled ? "the PDF's layout" : "that it compiles (agentduo did not compile it)"}; ` +
      "and the authors, which agentduo never writes.",
  ].join("\n\n");
}

export function paperNumbers(s: ResearchState): string {
  const p = s.paper;
  if (!p) return "";
  return [
    "### The paper",
    paperRecord(s),
    `Versions: ${p.versions.length}; kept: ${p.best ? `v${p.best}` : "none"}; compiled: ${p.compiled ? `yes${p.pages ? ` (${p.pages} pages)` : ""}` : "no"}.`,
    p.reviews.length ? ["| Version | Overall | Soundness | Evidence | Honesty | Clarity | Issues |", "|---|---|---|---|---|---|---|",
      ...p.reviews.map((r) => `| ${r.version} | ${r.overall} | ${r.scores.soundness} | ${r.scores.evidence} | ${r.scores.honesty} | ${r.scores.clarity} | ${r.issues.length} |`)].join("\n") : "",
    p.stopped ? `The rounds ended: ${p.stopped}.` : "",
    p.rebuttal?.step === "done" ? `Simulated conference review ([READER.md](paper/READER.md)): ${verdictLine(p.rebuttal)}.${revisionLine(p) ? ` ${revisionLine(p)}.` : ""}` : "",
    p.unreviewed ? `No simulated conference review: ${p.unreviewed}.` : "",
  ].filter(Boolean).join("\n\n");
}
