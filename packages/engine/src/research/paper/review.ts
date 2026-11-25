// The paper's review rounds (pure): which version agentduo keeps (PaperOrchestra's rule: the overall score rises, or
// stays equal with no axis lower), what a review must hold, REVIEW.md, the phase's last answer and its numbers.
import type { IssueSeverity, Paper, PaperReview, ResearchState } from "../model.js";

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
  for (const r of p.reviews) {
    out.push(`## Version ${r.version}: ${scoreLine(r)}${p.best === r.version ? " — kept" : ""}`, "", `Reviewed by ${r.by}${r.sameCli ? " (on the PI's CLI)" : ""}, ${r.at.slice(0, 16).replace("T", " ")} UTC.`, "", r.summary.trim(), "");
    if (r.issues.length) out.push(...r.issues.map((x) => `- ${x.id} [${x.severity}] ${x.where}: ${x.issue}${x.evidence ? ` (evidence: ${x.evidence})` : ""}`), "");
    const answers = p.versions[r.version]?.answers ?? [];
    if (answers.length) out.push(`The PI's answers in version ${r.version + 1}:`, ...answers.map((a) => `- ${a.issue}: ${a.answer}`), "");
  }
  if (p.stopped) out.push(`**The rounds ended:** ${p.stopped}`, "");
  return `${out.join("\n").trimEnd()}\n`;
}

/** The phase's last answer, posted as the advisor's: the abstract, the links, the scores round by round, what to check. */
export function paperAnswer(s: ResearchState): string {
  const p = s.paper!;
  const dir = `${(s.written?.dir ?? "").replace(/\\/g, "/")}/paper`;
  const best = p.best ? p.versions[p.best - 1] : null;
  if (!best) return `The paper was not finished: ${p.stopped ?? "no version passed agentduo's checks"}. What the PI wrote is in the run's own folder.`;
  const rounds = p.reviews.map((r) => `- v${r.version}: ${scoreLine(r)}${r.version === p.best ? " (kept)" : ""}`).join("\n");
  return [
    `The paper is written: **${best.title}** (version ${p.best}${p.pages ? `, ${p.pages} page${p.pages === 1 ? "" : "s"}` : ""}).`,
    `> ${best.abstract.trim().replace(/\n+/g, " ")}`,
    `Files: [main.tex](${dir}/main.tex)${p.compiled ? `, [main.pdf](${dir}/main.pdf)` : ""}, [refs.bib](${dir}/refs.bib), [results.tex](${dir}/results.tex), and the review rounds in [REVIEW.md](${dir}/REVIEW.md).`,
    `The rounds:\n${rounds}${p.stopped ? `\nThey ended because ${p.stopped}.` : ""}`,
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
    `Versions: ${p.versions.length}; kept: ${p.best ? `v${p.best}` : "none"}; compiled: ${p.compiled ? `yes${p.pages ? ` (${p.pages} pages)` : ""}` : "no"}.`,
    p.reviews.length ? ["| Version | Overall | Soundness | Evidence | Honesty | Clarity | Issues |", "|---|---|---|---|---|---|---|",
      ...p.reviews.map((r) => `| ${r.version} | ${r.overall} | ${r.scores.soundness} | ${r.scores.evidence} | ${r.scores.honesty} | ${r.scores.clarity} | ${r.issues.length} |`)].join("\n") : "",
    p.stopped ? `The rounds ended: ${p.stopped}.` : "",
  ].filter(Boolean).join("\n\n");
}
