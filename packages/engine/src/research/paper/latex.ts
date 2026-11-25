// The paper's files agentduo writes itself (pure): refs.bib from the source ledger (keys S12), results.tex from the run
// ledger (\res{I1.idea.acc.mean}, \res{I1.verdict}…), data/<idea>.csv for plots, and main.tex around the PI's sections.
import { aggregated } from "../experiments/contract.js";
import type { PaperBody, PaperSetup, ResearchState, Source } from "../model.js";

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

/** Every number the paper may give, by its key: each experiment's verdict, seeds, runs and aggregated metrics. */
export function resultValues(s: ResearchState, ideas: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const idea of ideas) {
    const e = s.experiments.find((x) => x.idea === idea);
    if (!e?.verdict) continue;
    out[`${idea}.verdict`] = e.verdict.result;
    const c = e.frozen ? e.contracts[e.frozen.version - 1] : null;
    if (!c) continue;
    const runs = s.runs.filter((r) => r.batch === e.verdict!.batch);
    out[`${idea}.seeds`] = String(c.seeds);
    out[`${idea}.runs`] = String(runs.length);
    for (const [run, ms] of Object.entries(aggregated(c, runs))) {
      for (const [m, v] of Object.entries(ms)) {
        out[`${idea}.${run}.${m}.${c.aggregate}`] = num(v.value);
        out[`${idea}.${run}.${m}.sd`] = num(v.sd);
        out[`${idea}.${run}.${m}.n`] = String(v.n);
      }
    }
  }
  return out;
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
  const c = e?.frozen ? e.contracts[e.frozen.version - 1] : null;
  if (!e?.verdict?.batch || !c) return null;
  const runs = s.runs.filter((r) => r.batch === e.verdict!.batch);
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
