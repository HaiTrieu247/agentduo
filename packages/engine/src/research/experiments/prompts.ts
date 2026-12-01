// The prompts of phase 2's turns: the PI's contract, a critic's check of it, the engineer's code and batch, a critic's
// review of a pilot and audit of a full batch. Each turn runs in the experiment's folder (research/<slug>/experiments/I1).
import { render } from "../../crew/parts.js";
import type { Batch, ContractBody, Experiment, ExpRun, IdeaPlan, PlanBody, ResearchBrief, RunReview, RunSetup, Verdict } from "../model.js";
import { frame, json, planBodyText, type ResearchParts } from "../prompts.js";
import type { RoundLimit } from "../config.js";
import { versionOf } from "../rounds.js";
import { clauseText } from "./contract.js";
import { contractText, localLine, stopsText } from "./render.js";

const posix = (p: string): string => p.replace(/\\/g, "/");

export const frozenBody = (plan: IdeaPlan): PlanBody => plan.versions[(plan.frozen?.version ?? plan.versions.length) - 1]!;

function folderSection(e: Experiment, dossier: string): string {
  return `## Your folder\nYou run in ${posix(e.dir)}, the experiment's folder in the user's workspace. The dossier is in ${posix(dossier)} ` +
    "(../../ from here: README.md, plans/). Inside this folder: eval/ is the PI's evaluator, code/ the engineer's code, runs/ agentduo's runs " +
    "(runs/R12/: run.json, stdout.log, stderr.log, exit.json, outputs/, metrics.json).";
}

function setupSection(u: RunSetup | null, idea: string): string {
  if (!u) return "";
  const x = u.ideas.find((i) => i.idea === idea);
  return [
    "## How the runs run (the run setup the user approved)",
    localLine(u),
    u.elsewhere.kind !== "none" ? `Elsewhere: ${u.elsewhere.kind}${u.elsewhere.hardware ? `, ${u.elsewhere.hardware}` : ""}${u.elsewhere.how ? `: ${u.elsewhere.how}` : ""}.` : "",
    x ? `This idea: the pilot runs on ${x.pilot === "local" ? "this machine" : "elsewhere"}, the full batch on ${x.full === "local" ? "this machine" : "elsewhere"}; the code is ${x.form}.` : "",
    `Data: ${u.data}`,
    `A run on this machine ${stopsText(u)}.`,
    u.notes ? `Notes: ${u.notes}` : "",
  ].filter(Boolean).join("\n");
}

const runLine = (r: ExpRun): string => `- ${r.id} ${r.name}${r.seed !== null ? ` seed ${r.seed}` : ""}${r.subset ? " (subset)" : ""}: \`${r.command}\` — ${r.state}` +
  `${r.exit !== null ? `, exit ${r.exit}` : ""}${r.error ? ` (${r.error})` : ""}; ${r.metrics ? `metrics ${JSON.stringify(r.metrics)}` : r.scoreError ? `not scored: ${r.scoreError}` : "no metrics"}; folder ${posix(r.dir)}`;

export function contractPrompt(p: ResearchParts & { brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; setup: RunSetup | null; maxRounds: RoundLimit }): string {
  const e = p.exp;
  const last = e.contracts.at(-1);
  const check = e.checks.at(-1);
  const revising = !!last && (check?.version === e.contracts.length && check.verdict === "revise" || !!e.evalFailure);
  return render([
    ...frame("contract", p, p.brief, "into eval/ of your folder"),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${e.idea}\n${planBodyText(frozenBody(p.plan))}` },
    setupSection(p.setup, e.idea),
    last ? `## Your contract v${e.contracts.length}\n${contractText(last)}` : "",
    check && check.version === e.contracts.length && check.verdict === "revise"
      ? `## The critic's check of v${check.version} (revise)\n${check.issues.map((x) => `- ${x.id} [${x.severity}, ${x.kind}] ${x.issue}`).join("\n")}\nAnswer every issue in \`answers\`: what you changed, or why not.`
      : "",
    e.evalFailure ? `## The evaluator check failed\nagentduo ran your evaluator on eval/${last?.eval.sample} and eval/${last?.eval.wrong}:\n${e.evalFailure}` : "",
    e.contractNote ? `## What the user asked for this version\n${e.contractNote}` : "",
    "## What to do now\n" + (revising ? `Revise the contract and the evaluator (${versionOf(e.contracts.length + 1, p.maxRounds)}). ` : "") +
      "Turn the frozen plan into a contract and an evaluator, before any result exists, saying exactly what the plan says and no looser. The contract " +
      "names the metrics (each one's key in metrics.json, what it measures, which way is better), the required runs (a baseline, the idea's own run, the " +
      "ablations the plan names), the seeds per run, how seeds aggregate, and the verdict rule: `supports` and `refutes`, each a list of clauses that must " +
      "all hold, each `of.metric op value` (value a number, vs and margin null) or `of.metric op vs.metric + margin` (value null). Write the evaluator " +
      "into eval/: its command runs in a frozen copy of eval/ with {outputs} (a run's output folder) and {metrics} (the metrics.json it must write, one " +
      "number per metric key), and two output folders of eval/ that you make: `sample` (what a run's output looks like) and `wrong` (an output that must " +
      "not satisfy `supports`). agentduo runs the evaluator on both before any experiment runs, and every result is scored by that frozen copy.",
    json,
  ], p);
}

export function contractCheckPrompt(p: ResearchParts & { brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; evalFiles: string[]; blocking: readonly string[] }): string {
  const e = p.exp;
  const c = e.contracts.at(-1)!;
  const previous = e.checks.at(-1);
  const answers = e.answers?.[e.contracts.length - 1] ?? [];
  return render([
    ...frame("contract_check", p, p.brief),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${e.idea}\n${planBodyText(frozenBody(p.plan))}` },
    `## The contract, v${e.contracts.length}\n${contractText(c)}`,
    `## The evaluator's files (read them in eval/)\n${p.evalFiles.map((f) => `- eval/${f}`).join("\n") || "(none)"}`,
    previous ? `## Your check of v${previous.version}\n${previous.issues.map((x) => `- ${x.id} [${x.severity}, ${x.kind}] ${x.issue}`).join("\n") || "(no issue)"}` : "",
    answers.length ? `## The PI's answers\n${answers.map((a) => `- ${a.issue}: ${a.answer}`).join("\n")}` : "",
    "## What to do now\nCheck the contract against the frozen plan, before any result exists. Does the rule say what the plan's *supports it* and " +
      "*refutes it* say, no looser (a margin smaller than the plan's, a baseline or a metric left out, a clause that chance alone could meet)? Does the " +
      "evaluator (read its files) compute each metric as the plan defines it, from a run's outputs alone? Are the required runs and the seeds enough to " +
      "test the plan? An issue your earlier check raised keeps its id; drop it when the revision settles it. " +
      `pass when nothing of severity ${p.blocking.join(" or ")} is left, else revise.`,
    json,
  ], p);
}

export function engineerPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; setup: RunSetup | null; kind: "pilot" | "full"; review: RunReview | null; earlier: ExpRun[];
}): string {
  const e = p.exp;
  const c = e.contracts[(e.frozen?.version ?? e.contracts.length) - 1]!;
  const form = p.setup?.ideas.find((x) => x.idea === e.idea)?.form ?? "scripts";
  const fix = p.review && p.review.verdict === "fix" ? p.review : null;
  return render([
    ...frame("code", p, p.brief, "into code/ of your folder"),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${e.idea}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}`, text: `## The contract (frozen; the evaluator in eval/ is not yours)\n${contractText(c)}` },
    setupSection(p.setup, e.idea),
    p.earlier.length ? `## Runs so far\n${p.earlier.map(runLine).join("\n")}` : "",
    fix ? `## The ${fix.kind === "pilot" ? "pilot review" : "audit"} of ${fix.batch} (fix), by ${fix.by}\n${fix.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue} (evidence: ${f.evidence})`).join("\n")}` +
      `${fix.note ? `\nNote: ${fix.note}` : ""}\nFix what it found, and answer every finding in \`answers\` (finding: its id): what you changed, or why not.` : "",
    "## What to do now\n" + (p.kind === "pilot"
      ? `${fix ? "Fix the code" : `Write the experiment's code into code/ (as ${form})`}, then propose the pilot batch: runs on a subset of the data (subset ` +
        "true), at least the idea's own run and a baseline, each named by the contract's runs. "
      : `${fix ? "Fix the code, then propose" : "Propose"} the full batch: every required run of the contract × ${c.seeds} seed(s) (seed 1 to ${c.seeds}), on the whole data (subset false). `) +
      "Each run is one command, run in code/, that writes its outputs into {out} (agentduo puts the run's output folder there); give the seed in the " +
      "command when the code takes one, and an estimate of its minutes. agentduo shows the batch to the user, who approves it and chooses where it runs; " +
      "only the listed commands run, and the frozen evaluator scores their outputs. summary says what the code does; files lists the files you wrote.",
    json,
  ], p);
}

export function runReviewPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; kind: "pilot" | "audit"; batch: Batch; runs: ExpRun[]; verdict: Verdict | null; blocking: readonly string[];
  approved: string;
}): string {
  const e = p.exp;
  const c = e.contracts[(e.frozen?.version ?? e.contracts.length) - 1]! as ContractBody;
  const earlier = e.reviews.filter((r) => r.kind === p.kind).at(-1);
  return render([
    ...frame("run_review", p, p.brief),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${e.idea}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}`, text: `## The contract (frozen)\n${contractText(c)}` },
    `## ${p.batch.id}: the ${p.kind === "pilot" ? "pilot" : "full"} batch, as approved (${p.approved})\n${p.runs.map(runLine).join("\n")}`,
    p.verdict ? `## agentduo's verdict on ${p.batch.id}: ${p.verdict.result}\n${p.verdict.reasons.map((r) => `- ${r}`).join("\n")}\nThe rule: supported when ${c.supports.map(clauseText).join(" and ")}; refuted when ${c.refutes.map(clauseText).join(" and ")}.` : "",
    earlier ? `## Your earlier ${p.kind === "pilot" ? "review" : "audit"} (${earlier.batch}, ${earlier.verdict})\n${earlier.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue}`).join("\n") || "(no finding)"}` : "",
    "## What to do now\n" + (p.kind === "pilot"
      ? "Review the pilot: read the code (code/), the runs' logs and outputs (runs/), and their metrics. good: the code does what the contract measures and " +
        "the full batch can go on; fix: a bug or a mismatch the engineer must fix first; bad: the experiment as built cannot test the plan."
      : "Audit the full batch: read the process, not only the numbers — the code, the logs, each command against the approved batch above, the outputs. " +
        "good: the process holds and agentduo's verdict stands; fix: something the engineer must fix and run again; bad: the process cannot support a " +
        "verdict. An audit never makes a result supported.") +
      ` A fix or bad needs a finding of severity ${p.blocking.join(" or ")}. Each finding's evidence starts with a file of this folder, with its line when it ` +
      "has one (`code/train.py:42`, `runs/R3/stderr.log:12`): agentduo checks that the file exists.",
    json,
  ], p);
}
