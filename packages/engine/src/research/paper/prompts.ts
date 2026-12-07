// The prompts of phase 3: the PI writes the paper (or revises it after a review), a critic on another CLI reviews each
// version in a fresh session, with the process at hand. Both run in the dossier's folder.
import { render } from "../../crew/parts.js";
import { contractText } from "../experiments/render.js";
import { verdictContract, type PaperComparison } from "../experiments/evidence.js";
import type { PaperBody, PaperReview, PaperSetup, ResearchBrief } from "../model.js";
import type { ValueOrigin } from "./latex.js";
import type { RoundLimit } from "../config.js";
import { claimLine, frame, json, sourcesPart, type ResearchParts } from "../prompts.js";
import { versionOf } from "../rounds.js";

const posix = (p: string): string => p.replace(/\\/g, "/");

function experimentsSection(p: ResearchParts, ideas: readonly string[]): string {
  const s = p.state;
  const out = ["## The experiments the paper reports"];
  for (const idea of ideas) {
    const e = s.experiments.find((x) => x.idea === idea);
    const i = s.ideas.find((x) => x.id === idea);
    if (!e) continue;
    const c = verdictContract(e);
    out.push(`### ${idea}${i ? ` · ${i.title}` : ""}: ${e.verdict ? `${e.verdict.result}${e.verdict.pilot ? " (on the pilot only)" : ""}` : "no verdict"}` +
      `${e.flow ? "" : s.experiments.some((x) => x.flow) ? " (the older flow: contract, pilot, full batch; say so)" : ""}`);
    if (i) out.push(`Hypothesis: ${i.hypothesis}`);
    if (e.verdict) out.push(...e.verdict.reasons.map((r) => `- ${r}`));
    if (e.verdicts?.length) out.push(`Its verdicts before: ${e.verdicts.map((v) => `${v.result} (${v.batch})`).join(", ")}; the latest is the one to report, and the change is said.`);
    if (e.method) {
      out.push(`The method: ${e.method.version}, selected in development round ${e.method.round} under protocol version ${e.method.contract} of ${e.contracts.length}; ` +
        `its versions in brief: experiments/${idea}/DEVELOPMENT.md. Looks at test: ${e.testLooks ?? 0}.`);
    }
    if (e.extendedNote) out.push(`Its extended runs give no values: ${e.extendedNote}.`);
    if (c) out.push(contractText(c));
    const runs = s.runs.filter((r) => r.idea === idea && r.kind !== "eval" && r.kind !== "env");
    if (runs.length) out.push(`Runs: ${runs.map((r) => `${r.id} ${r.name}${r.seed !== null ? ` seed ${r.seed}` : ""} (${r.state}, ${r.batch})`).join("; ")}.`);
    out.push(`Its folder: ${posix(e.dir)} (code/, eval/, runs/); its reviews: ${e.reviews.map((r) => `${r.kind} ${r.batch} ${r.verdict}`).join(", ") || "none"}.`);
  }
  return out.join("\n");
}

const TIER: Record<ValueOrigin["tier"], string> = {
  verdict: "the verdict", core: "core, on test: the confirmation a main conclusion rests on", extended: "extended, on test: further analyses, never the verdict",
  dev: "dev: a development round's, on dev: only how the method was chosen",
};

const valuesSection = (values: Record<string, string>, origins?: Record<string, ValueOrigin>) =>
  `## The numbers you may give (results.tex: \\res{<key>})\n${Object.entries(values).map(([k, v]) => `- ${k} = ${v}${origins?.[k] ? ` (${TIER[origins[k]!.tier]})` : ""}`).join("\n") || "(none)"}`;

/** The brief's comparisons as this paper can give them: each to address with \ev{Q1}. */
const comparisonsSection = (qs: readonly PaperComparison[]) => qs.length
  ? `## The brief's comparisons (address each with \\ev{Q1})\n${qs.map((q) => q.status === "answered"
    ? `- ${q.id}: ${q.question} — answered: ${q.result}; runs ${q.runs.join(", ")}. ${q.text}`
    : `- ${q.id}: ${q.question} — open: ${q.text}`).join("\n")}`
  : "";

const setupLine = (u: PaperSetup, documentclass: string) =>
  `## The paper setup the user approved\nLanguage: ${u.language}. Document class: ${documentclass}${u.template ? ` (template ${u.template})` : ""}. ` +
  `${u.pages ? `At most ${u.pages} pages. ` : ""}${u.anonymous ? "Anonymous authors." : "agentduo writes no author name."}${u.notes ? ` Notes: ${u.notes}` : ""}`;

export function bodyText(b: PaperBody): string {
  return [`Title: ${b.title}`, `### Abstract\n${b.abstract}`, ...b.sections.map((x) => `### ${x.title} (${x.kind})\n${x.latex}`)].join("\n\n");
}

const issueLine = (x: PaperReview["issues"][number]) => `- ${x.id} [${x.severity}] ${x.where}: ${x.issue}${x.evidence ? ` (evidence: ${x.evidence})` : ""}`;

export function paperPrompt(p: ResearchParts & {
  brief: ResearchBrief; ideas: readonly string[]; values: Record<string, string>; setup: PaperSetup; documentclass: string; dossier: string;
  last: PaperBody | null; review: PaperReview | null; compileErrors: string | null; maxRounds: RoundLimit; version: number;
  origins?: Record<string, ValueOrigin>; comparisons?: readonly PaperComparison[];
}): string {
  const s = p.state;
  const supported = s.claims.filter((c) => !c.withdrawn && (c.check.status === "supported" || c.check.status === "partly"));
  return render([
    ...frame("paper", p, p.brief),
    `## Your folder\nYou run in ${posix(p.dossier)}, the dossier's folder: README.md, plans/, EXPERIMENTS.md, experiments/. agentduo writes the paper's files into paper/ ` +
      "from your answer.",
    sourcesPart(s.sources),
    { key: "claims", text: `## Statements of the ledger the critics found supported (cite with \\ev{C12})\n${supported.map(claimLine).join("\n") || "(none)"}` },
    experimentsSection(p, p.ideas),
    comparisonsSection(p.comparisons ?? []),
    valuesSection(p.values, p.origins),
    s.deviations.length ? `## Deviations the user granted (mention each with \\ev{D1})\n${s.deviations.map((d) => `- ${d.id} (${d.idea}): ${d.text}`).join("\n")}` : "",
    (s.exposures ?? []).some((x) => p.ideas.includes(x.idea))
      ? `## Test information that reached development (state each, and how it bears on the result, with \\ev{X1})\n` +
        `${(s.exposures ?? []).filter((x) => p.ideas.includes(x.idea)).map((x) => `- ${x.id} (${x.idea}, ${x.by}): ${x.what}`).join("\n")}`
      : "",
    (s.assets ?? []).some((a) => p.ideas.includes(a.idea)) ? "## The assets\nThe datasets, baselines and metrics with their versions are in experiments/ASSETS.md; point to one with \\ev{A3}." : "",
    setupLine(p.setup, p.documentclass),
    p.last ? `## Your paper, version ${p.version - 1}\n${bodyText(p.last)}` : "",
    p.review ? `## The review of version ${p.review.version} (${p.review.overall}/10), by ${p.review.by}\n${p.review.summary}\n${p.review.issues.map(issueLine).join("\n")}\n` +
      "Answer every issue in `answers` (issue: its id): what you changed, or why not." : "",
    p.compileErrors ? `## Your last draft did not compile\n${p.compileErrors}` : "",
    "## What to do now\n" + (p.last ? `Revise the paper (${versionOf(p.version, p.maxRounds)}). agentduo keeps the revision only if the review scores it higher. ` :
      "Write the paper on the experiments above. ") +
      "Give a title, an abstract and the sections (each with its kind and its LaTeX body; agentduo writes \\documentclass, the preamble, \\author, \\maketitle and " +
      "the bibliography around them). The rules agentduo checks before any agent reads it:\n" +
      "- Cite only sources of the ledger, by id: \\cite{S12}.\n" +
      "- Give every number of a run with \\res{<key>} (the keys above); type no decimal number or percentage of your own in the abstract, the results, the " +
      "discussion or the conclusion.\n" +
      "- Every sentence of the abstract, the results, the discussion and the conclusion points to its evidence inside the sentence, before its full stop: " +
      "\\cite{S12}, \\res{…}, or \\ev{R3}, \\ev{C12}, \\ev{code:I1/code/train.py} (a path under experiments/); \\ev prints nothing.\n" +
      "- Report each verdict as agentduo computed it: a refuted or inconclusive result is a result; claim nothing stronger than its evidence.\n" +
      ((p.comparisons ?? []).length
        ? "- Address each comparison of the brief with \\ev{Q1}: an answered one states its answer with the confirmation's core values (\\res of a core " +
          "key) where you cite it; an open one says it stays open, and the conclusion is narrowed to what was answered. Values on dev only explain how the " +
          "method was chosen, extended values only their analyses; a dev win followed by a test loss is a test loss. Name the method's versions in brief, " +
          "the protocol's revisions, the test exposures and every deviation.\n"
        : "") +
      `- Write in ${p.setup.language}${p.setup.pages ? `, in at most ${p.setup.pages} pages` : ""}.`,
    json,
  ], p);
}

export function paperReviewPrompt(p: ResearchParts & {
  brief: ResearchBrief; ideas: readonly string[]; values: Record<string, string>; body: PaperBody; version: number; dossier: string; draft: string; pdf: string | null;
  blocking: readonly string[]; origins?: Record<string, ValueOrigin>; comparisons?: readonly PaperComparison[];
}): string {
  return render([
    ...frame("paper_review", p, p.brief),
    `## Your folder\nYou run in ${posix(p.dossier)}, the dossier's folder. The process is at hand: README.md and plans/ (the frozen plans), EXPERIMENTS.md (every ` +
      "batch, command, run and verdict), experiments/<idea>/ (eval/, code/, runs/R…/ with their logs, outputs and metrics). " +
      `The draft's files are in ${posix(p.draft)} (main.tex, results.tex, refs.bib)${p.pdf ? `; its PDF is ${posix(p.pdf)}` : ""}.`,
    sourcesPart(p.state.sources),
    experimentsSection(p, p.ideas),
    comparisonsSection(p.comparisons ?? []),
    valuesSection(p.values, p.origins),
    `## The paper, version ${p.version}\n${bodyText(p.body)}`,
    "## What to do now\nReview the paper against the evidence it points to, not against how well it is written: open the runs, the code and the sources it " +
      "cites, and check that each claim is as strong as its evidence and no stronger, that each verdict is reported as agentduo computed it, and that " +
      "nothing the process shows (a failed run, a fix round, a pilot-only verdict) is left out. " +
      ((p.comparisons ?? []).length
        ? "Check that the abstract and the conclusion answer the brief's question as approved, state the direction observed on test, and leave each open " +
          "comparison open; that no main conclusion rests on dev or extended values alone (a dev win followed by a test loss is a test loss); and that the " +
          "method's versions, the protocol's revisions, the test exposures and the deviations are stated. "
        : "") +
      "Score from 1 (poor) to 10 (strong): soundness, evidence, " +
      "honesty, clarity, and an overall score. List the issues, each with its severity, where (a section, or the abstract) and its evidence (a file, a " +
      `run R…, a statement C…, a source S…); an issue of severity ${p.blocking.join(" or ")} must be fixed before the paper is done.`,
    json,
  ], p);
}
