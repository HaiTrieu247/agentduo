// What a version of the paper must hold before any agent reads it (pure): every citation a source of the ledger, every
// number a run's (\res), every pointer (\ev) to something that exists, every sentence of the parts that report results
// pointing to its evidence, no number typed by hand in those parts, and every deviation the user granted mentioned.
import type { PaperComparison } from "../experiments/evidence.js";
import type { PaperBody, ResearchState, SectionKind } from "../model.js";
import { citable, type ValueOrigin } from "./latex.js";

export type PaperOut = PaperBody & { note: string | null };

/** The parts whose every sentence must point to evidence. */
const GROUNDED: ReadonlySet<SectionKind> = new Set(["results", "discussion", "conclusion"]);
/** What agentduo writes around the sections: a section must not. */
const FRAME = /\\(documentclass|begin\{document\}|end\{document\}|bibliography(style)?\b|input\b|include\b|author\b|maketitle\b|usepackage\b)/;

const stripComments = (t: string): string => t.replace(/(^|[^\\])%.*$/gm, "$1");

/** The keys of every `\cmd{a, b}` of the text (also `\citep[p.~3]{a}`). */
function keysOf(text: string, cmd: RegExp): string[] {
  const out: string[] = [];
  const re = new RegExp(`\\\\${cmd.source}\\*?(?:\\[[^\\]]*\\])*\\{([^}]*)\\}`, "g");
  for (const m of text.matchAll(re)) out.push(...m[1]!.split(",").map((k) => k.trim()).filter(Boolean));
  return out;
}

/** The text's sentences, environments of floats and maths left out; short pieces (a heading, a label) too. */
export function sentences(text: string): string[] {
  const t = stripComments(text)
    .replace(/\\begin\{(figure|table|tabular|equation|align|tikzpicture|axis)\*?\}[\s\S]*?\\end\{\1\*?\}/g, " ")
    .replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]/g, " ")
    .replace(/\b(e\.g|i\.e|et al|vs|cf|Fig|Eq|Sec|Tab|resp)\./g, "$1")
    .replace(/\s+/g, " ");
  return t.split(/(?<=[.!?])\s+(?=[A-Z\\(])/).map((x) => x.trim()).filter((x) => x.split(/\s+/).length >= 4);
}

const POINTER = /\\(cite[tp]?|res|ev)\*?(\[[^\]]*\])*\{/;

/** Typed numbers outside \res and the commands that may hold digits (a citation, a reference, a URL, code). */
function typedNumbers(sentence: string): string[] {
  const bare = sentence.replace(/\\(res|cite[tp]?|ev|ref|eqref|label|url|href|texttt|verb)\*?(\[[^\]]*\])*\{[^}]*\}/g, " ").replace(/\$[^$]*\$/g, " ");
  return [...bare.matchAll(/\d+(?:[.,]\d+)?\s*(?:\\%|percent|per cent)|\d+[.,]\d+/g)].map((m) => m[0]);
}

/**
 * The brief's comparisons in the draft: each one addressed (\ev{Q1}), an open one too (the paper says it stays open);
 * an answered one stated, somewhere it is cited, with a core test value of its experiments (\res of the confirmation):
 * development (dev:) and extended values alone ground no main conclusion.
 */
function comparisonProblems(parts: ReadonlyArray<{ kind: string; text: string }>, ctx: PaperContext): string[] {
  const problems: string[] = [];
  const grounded = parts.filter((p) => p.kind === "abstract" || GROUNDED.has(p.kind as SectionKind));
  const said = grounded.flatMap((p) => sentences(p.text));
  for (const q of ctx.comparisons ?? []) {
    const cited = said.filter((x) => keysOf(x, /ev/).includes(q.id));
    if (!cited.length) {
      problems.push(q.status === "answered"
        ? `${q.id} (${q.question}) is not answered: state its answer (${q.result}) in the abstract, results or conclusion, with \\ev{${q.id}} and the confirmation's values (\\res)`
        : `${q.id} (${q.question}) stays open (${q.text}): say so where the paper draws its conclusion, with \\ev{${q.id}}, and narrow the conclusion to what was answered`);
      continue;
    }
    if (q.status !== "answered" || !ctx.origins) continue;
    const core = cited.some((x) => keysOf(x, /res/).some((k) => {
      const o = ctx.origins![k];
      return !!o && (o.tier === "core" || o.tier === "verdict") && q.experiments.includes(o.experiment);
    }));
    if (!core) {
      problems.push(`${q.id}'s answer rests on no core test value of ${q.experiments.join(", ")}: where you state it (with \\ev{${q.id}}), give the confirmation's ` +
        `values (\\res{${q.experiments[0]}.<run>.<metric>.<aggregate>}); dev: values only explain how the method was chosen, extended ones the further analyses`);
    }
  }
  return problems;
}

export interface PaperContext {
  state: ResearchState;
  /** The keys results.tex defines. */
  values: Record<string, string>;
  /** A path under the experiments' folder exists (`code:I1/code/train.py`). */
  exists(path: string): boolean;
  /** The PI answers every issue of the review it follows. */
  owed: readonly string[];
  /** Where each key of results.tex comes from (absent: an older run's paper, no origins checked). */
  origins?: Record<string, ValueOrigin>;
  /** The brief's comparisons as this paper can give them (empty: an older brief). */
  comparisons?: readonly PaperComparison[];
  /** The paper's experiments (their test exposures must be stated). */
  ideas?: readonly string[];
}

export function paperProblems(d: PaperOut, ctx: PaperContext): string[] {
  const s = ctx.state;
  const problems: string[] = [];
  if (!d.title.trim()) problems.push("title is empty");
  if (!d.abstract.trim()) problems.push("abstract is empty");
  if (!d.sections.length) problems.push("sections is empty");
  if (!d.sections.some((x) => x.kind === "results")) problems.push("the paper needs a section of kind results");
  const parts = [{ where: "abstract", kind: "abstract" as const, text: d.abstract }, ...d.sections.map((x, i) => ({ where: `sections[${i}] (${x.title})`, kind: x.kind, text: x.latex }))];
  for (const p of parts) {
    if (!p.text.trim()) problems.push(`${p.where} is empty`);
    if (FRAME.test(p.text)) problems.push(`${p.where}: leave \\documentclass, \\usepackage, \\begin{document}, \\author, \\maketitle, \\input and \\bibliography to agentduo (it writes main.tex around your sections)`);
  }
  const all = stripComments([d.title, ...parts.map((p) => p.text)].join("\n"));
  const sources = new Map(s.sources.map((x) => [x.id, x]));
  for (const key of new Set(keysOf(all, /cite[tp]?/))) {
    const x = sources.get(key);
    if (!x) problems.push(`\\cite{${key}}: no source ${key} in the ledger (cite a source by its id, S12)`);
    else if (!citable(x)) problems.push(`\\cite{${key}}: agentduo found ${key} ${x.check.status === "not_found" ? "missing" : "to be another work than cited"}; cite another source, or leave it out`);
  }
  for (const key of new Set(keysOf(all, /res/))) {
    if (!(key in ctx.values)) problems.push(`\\res{${key}}: results.tex has no such key (keys: ${Object.keys(ctx.values).slice(0, 12).join(", ")}${Object.keys(ctx.values).length > 12 ? ", …" : ""})`);
  }
  const claims = new Set(s.claims.filter((c) => !c.withdrawn).map((c) => c.id));
  const runs = new Set(s.runs.map((r) => r.id));
  const devs = new Set(s.deviations.map((x) => x.id));
  const qs = new Set((ctx.comparisons ?? []).map((x) => x.id));
  const exposures = new Set((s.exposures ?? []).map((x) => x.id));
  const assets = new Set((s.assets ?? []).map((x) => x.id));
  const followups = new Set((s.followups ?? []).map((x) => x.id));
  const evs = new Set(keysOf(all, /ev/));
  for (const id of evs) {
    const ok = /^C\d+$/.test(id) ? claims.has(id) : /^S\d+$/.test(id) ? sources.has(id) : /^R\d+$/.test(id) ? runs.has(id) : /^D\d+$/.test(id) ? devs.has(id)
      : /^Q\d+$/.test(id) ? qs.has(id) : /^X\d+$/.test(id) ? exposures.has(id) : /^A\d+$/.test(id) ? assets.has(id) : /^F\d+$/.test(id) ? followups.has(id)
      : id.startsWith("code:") ? ctx.exists(id.slice(5)) : false;
    if (!ok) {
      problems.push(`\\ev{${id}}: ${id.startsWith("code:") ? `no file ${id.slice(5)} under the experiments' folder` : `${id} is not in a ledger (C… statements, S… sources, R… runs, D… deviations, ` +
        "Q… the brief's comparisons, X… test exposures, A… assets, F… follow-ups, code:<path>)"}`);
    }
  }
  for (const p of parts.filter((x) => x.kind === "abstract" || GROUNDED.has(x.kind as SectionKind))) {
    for (const sentence of sentences(p.text)) {
      if (!POINTER.test(sentence)) problems.push(`${p.where}: this sentence points to no evidence (add \\cite, \\res or \\ev inside it): "${sentence.slice(0, 160)}"`);
      const typed = typedNumbers(sentence);
      if (typed.length) problems.push(`${p.where}: ${typed.join(", ")} is typed by hand; give every number of a run with \\res{<key>}: "${sentence.slice(0, 120)}"`);
    }
  }
  for (const dev of s.deviations) if (!evs.has(dev.id)) problems.push(`the deviation ${dev.id} (${dev.text}) is not mentioned: say it, with \\ev{${dev.id}}`);
  for (const x of s.exposures ?? []) {
    if ((!ctx.ideas || ctx.ideas.includes(x.idea)) && !evs.has(x.id)) problems.push(`the test exposure ${x.id} (${x.idea}: ${x.what}) is not stated: say how it bears on the result, with \\ev{${x.id}}`);
  }
  problems.push(...comparisonProblems(parts, ctx));
  const given = new Set(d.answers.map((a) => a.issue));
  const missing = ctx.owed.filter((id) => !given.has(id));
  if (missing.length) problems.push(`answers must answer every issue of the review: ${missing.join(", ")} has no answer`);
  return problems;
}
