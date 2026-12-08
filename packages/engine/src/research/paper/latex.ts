// The paper's files agentduo writes itself (pure): refs.bib from the source ledger (keys S12), results.tex from the run
// ledger (\res{I1.idea.acc.mean}, \res{I1.verdict}…), data/<idea>.csv for plots, and main.tex around the PI's sections.
import { aggregated, batchRuns } from "../experiments/contract.js";
import { isCore, latestAttempts, verdictRuns } from "../experiments/develop.js";
import { verdictContract } from "../experiments/evidence.js";
import type { ExpRun, PaperBody, PaperSetup, ResearchState, Source } from "../model.js";

/** A source the paper may cite: agentduo found it, or could not look it up; never one it found missing or another work. */
export const citable = (x: Source): boolean => x.check.status === "verified" || x.check.status === "unchecked";

/** Text for a BibTeX field: braces balanced, LaTeX's specials escaped. */
const bib = (t: string): string => t.replace(/\\/g, "\\textbackslash{}").replace(/([{}&%$#_])/g, "\\$1").replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}");

export function refsBib(sources: readonly Source[]): string {
  const out: string[] = ["% agentduo's, from the source ledger: one entry per source, keyed by its id (S12). Do not edit: it is written again."];
  for (const x of sources.filter(citable)) {
    const rec = x.check.canonical;
    const title = rec?.title ?? x.claimed.title;
    const authors = rec?.authors.length ? rec.authors : x.claimed.authors;
    const year = rec?.year ?? x.claimed.year;
    const fields: string[] = [`  title = {{${bib(title)}}}`];
    if (authors.length) fields.push(`  author = {${authors.map(bib).join(" and ")}}`);
    if (year) fields.push(`  year = {${year}}`);
    if (rec?.venue) fields.push(`  howpublished = {${bib(rec.venue)}}`);
    if (x.ident.kind === "arxiv") fields.push(`  eprint = {${x.ident.value}}`, "  archivePrefix = {arXiv}", `  url = {https://arxiv.org/abs/${x.ident.value}}`);
    else if (x.ident.kind === "doi") fields.push(`  doi = {${x.ident.value}}`, `  url = {https://doi.org/${x.ident.value}}`);
    else fields.push(`  url = {${x.ident.value}}`);
    if (x.check.status === "unchecked") fields.push("  note = {not checked by agentduo}");
    out.push("", `@misc{${x.id},\n${fields.join(",\n")}\n}`);
  }
  return `${out.join("\n")}\n`;
}

const num = (v: number): string => (Number.isInteger(v) ? String(v) : Number(v.toPrecision(4)).toString());

/** Where a value of results.tex comes from (the draft check reads it: a main conclusion rests on core test values). */
export interface ValueOrigin {
  experiment: string;
  /** The method's version (v2), when the develop flow selected one. */
  method: string | null;
  /** The protocol (contract) version it was measured under. */
  protocol: number | null;
  /** test: the confirmation or its extended runs; dev: a development round; null: the older flow's full batch. */
  split: "test" | "dev" | null;
  batches: string[];
  runs: string[];
  /** core: the runs the verdict rests on; extended: run after it; dev: a development round's; verdict: the verdict and its counts. */
  tier: "core" | "extended" | "dev" | "verdict";
  /** An experiment a simulated review's work added: the work item (its values are "added after review"). */
  added?: string;
  /** The verdict it belongs to is exploratory (test information informed what ran on the same held-out observations). */
  exploratory?: boolean;
}

/**
 * Every number the paper may give, by its key, with its origin: each experiment's verdict, seeds and runs, the core
 * runs' aggregated metrics (`I1.idea.acc.mean`, the runs the verdict rests on, follow-ups' values included), its
 * extended runs' (`I1.ablation.acc.mean`, unless their review left them out), and each accepted development round's
 * values on dev (`dev:I1.v2.idea.acc`).
 */
export function resultEntries(s: ResearchState, ideas: readonly string[]): Record<string, { value: string; origin: ValueOrigin }> {
  const out: Record<string, { value: string; origin: ValueOrigin }> = {};
  for (const idea of ideas) {
    const e = s.experiments.find((x) => x.idea === idea);
    if (!e?.verdict) continue;
    const c = verdictContract(e);
    const runs = verdictRuns(e.verdict, (id) => batchRuns(s, id));
    const batches = e.verdict.batch ? [e.verdict.batch, ...(e.verdict.fills ?? []).map((f) => f.batch)] : [];
    const at = (tier: ValueOrigin["tier"], rs: readonly { id: string }[], bs: string[], split: ValueOrigin["split"]): ValueOrigin => ({
      experiment: idea, method: e.method?.version ?? null, protocol: e.method?.contract ?? e.frozen?.version ?? null, split, batches: bs, runs: rs.map((r) => r.id), tier,
      ...(e.review ? { added: e.review.work } : {}), ...(e.verdict?.exploratory && tier !== "dev" ? { exploratory: true } : {}),
    });
    const split = e.flow ? "test" : null;
    out[`${idea}.verdict`] = { value: e.verdict.result, origin: at("verdict", runs, batches, split) };
    if (!c) continue;
    out[`${idea}.seeds`] = { value: String(c.seeds), origin: at("verdict", runs, batches, split) };
    out[`${idea}.runs`] = { value: String(runs.length), origin: at("verdict", runs, batches, split) };
    const put = (tier: "core" | "extended", rs: ExpRun[], bs: string[]) => {
      for (const [run, ms] of Object.entries(aggregated(c, rs))) {
        const of = at(tier, rs.filter((r) => r.name === run), bs, split);
        for (const [m, v] of Object.entries(ms)) {
          out[`${idea}.${run}.${m}.${c.aggregate}`] = { value: num(v.value), origin: of };
          out[`${idea}.${run}.${m}.sd`] = { value: num(v.sd), origin: of };
          out[`${idea}.${run}.${m}.n`] = { value: String(v.n), origin: of };
        }
      }
    };
    put("core", runs.filter((r) => c.runs.some((x) => x.name === r.name && isCore(x))), batches);
    if (!e.extendedNote) {
      const ext = s.batches.filter((b) => b.idea === idea && b.kind === "extended" && b.decision !== "skip" && e.reviews.some((r) => r.kind === "extended" && r.batch === b.id && r.verdict === "good"));
      const er = latestAttempts(ext.flatMap((b) => batchRuns(s, b.id))).filter((r) => c.runs.some((x) => x.name === r.name && !isCore(x)));
      if (er.length) put("extended", er, ext.map((b) => b.id));
    }
    for (const r of e.rounds ?? []) {
      if (r.outcome !== "accepted" || !r.values) continue;
      const of: ValueOrigin = { experiment: idea, method: r.version, protocol: r.contract, split: "dev", batches: [...r.batches], runs: r.batches.flatMap((b) => batchRuns(s, b).map((x) => x.id)), tier: "dev" };
      for (const [run, ms] of Object.entries(r.values)) for (const [m, v] of Object.entries(ms)) out[`dev:${idea}.${r.version}.${run}.${m}`] = { value: num(v), origin: of };
    }
  }
  return out;
}

export function resultValues(s: ResearchState, ideas: readonly string[]): Record<string, string> {
  return Object.fromEntries(Object.entries(resultEntries(s, ideas)).map(([k, v]) => [k, v.value]));
}

export function resultsTex(values: Record<string, string>): string {
  return [
    "% agentduo's, from the run ledger: \\res{<key>} gives a number of the runs. Do not edit: it is written again.",
    "\\newcommand{\\res}[1]{\\ifcsname res@#1\\endcsname\\csname res@#1\\endcsname\\else\\textbf{??#1??}\\fi}",
    "% \\ev{R3, C12, code:I1/code/train.py} points to evidence; it prints nothing.",
    "\\newcommand{\\ev}[1]{}",
    ...Object.entries(values).map(([k, v]) => `\\expandafter\\def\\csname res@${k}\\endcsname{${v}}`),
    "",
  ].join("\n");
}

const csvCell = (v: string | number | null): string => {
  const t = v === null ? "" : String(v);
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** One row per run of the batch the verdict rests on, one column per metric: for pgfplots or a table. */
export function dataCsv(s: ResearchState, idea: string): string | null {
  const e = s.experiments.find((x) => x.idea === idea);
  const c = e ? verdictContract(e) : null;
  if (!e?.verdict?.batch || !c) return null;
  const runs = verdictRuns(e.verdict, (id) => batchRuns(s, id));
  const keys = c.metrics.map((m) => m.key);
  return `${[["run", "name", "seed", ...keys].join(","), ...runs.map((r) => [r.id, r.name, r.seed, ...keys.map((k) => r.metrics?.[k] ?? null)].map(csvCell).join(","))].join("\n")}\n`;
}

const BABEL: Record<string, string> = {
  english: "english", vietnamese: "vietnamese", "tiếng việt": "vietnamese", french: "french", german: "ngerman", spanish: "spanish", italian: "italian", portuguese: "portuguese",
};

export function mainTex(body: PaperBody, u: PaperSetup, o: { documentclass: string }): string {
  const lang = BABEL[u.language.trim().toLowerCase()] ?? null;
  return [
    "% agentduo wrote this file around the PI's sections; every number comes from results.tex, every citation from refs.bib.",
    `\\documentclass{${o.documentclass}}`,
    "\\usepackage[utf8]{inputenc}",
    lang === "vietnamese" ? "\\usepackage[T5]{fontenc}" : "\\usepackage[T1]{fontenc}",
    lang && lang !== "english" ? `\\usepackage[${lang}]{babel}` : "",
    "\\usepackage{amsmath,amssymb,booktabs,graphicx,url}",
    "\\IfFileExists{pgfplots.sty}{\\usepackage{pgfplots}\\pgfplotsset{compat=1.17}}{}",
    "\\usepackage{hyperref}",
    "\\input{results.tex}",
    "",
    `\\title{${body.title}}`,
    u.anonymous ? "\\author{Anonymous}" : "\\author{} % agentduo writes no name: add the authors yourself",
    "\\date{}",
    "",
    "\\begin{document}",
    "\\maketitle",
    "",
    "\\begin{abstract}",
    body.abstract.trim(),
    "\\end{abstract}",
    "",
    ...body.sections.flatMap((x) => [`\\section{${x.title}}`, `\\label{sec:${x.kind}}`, x.latex.trim(), ""]),
    "\\bibliographystyle{plain}",
    "\\bibliography{refs}",
    "",
    "\\end{document}",
    "",
  ].filter((l) => l !== "").join("\n").replace(/\n\\section/g, "\n\n\\section").replace(/\n\\bibliographystyle/, "\n\n\\bibliographystyle");
}
