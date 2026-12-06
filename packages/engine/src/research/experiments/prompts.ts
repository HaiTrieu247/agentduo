// The prompts of phase 2's turns: the PI's contract, a critic's check of it, the engineer's code and batch, a critic's
// review of a pilot and audit of a full batch. Each turn runs in the experiment's folder (research/<slug>/experiments/I1).
import { digest, goesOn, render } from "../../crew/parts.js";
import type { Batch, ContractBody, Experiment, ExpRun, IdeaPlan, PlanBody, ResearchBrief, RunPlace, RunReview, RunSetup, Verdict } from "../model.js";
import { frame, json, planBodyText, type ResearchParts } from "../prompts.js";
import type { RoundLimit } from "../config.js";
import { versionOf } from "../rounds.js";
import { answerLine, changesText, CONTRACT_PARTS, EVALUATOR_CHECK, nextKey, reviewIssueLine, unitDiff, USER_REQUEST } from "../revisions.js";
import { clauseText, contractReview } from "./contract.js";
import { contractText, localLine, stopsText } from "./render.js";

const posix = (p: string): string => p.replace(/\\/g, "/");

export const frozenBody = (plan: IdeaPlan): PlanBody => plan.versions[(plan.frozen?.version ?? plan.versions.length) - 1]!;

/** The contract version a session was given, found by the digest its view kept (0: none of them). */
const contractSeen = (e: Experiment, seen: string): number => e.contracts.findIndex((c) => digest(contractText(c)) === seen) + 1;

function folderSection(e: Experiment, dossier: string): string {
  return `## Your folder\nYou run in ${posix(e.dir)}, the experiment's folder in the user's workspace. The dossier is in ${posix(dossier)} ` +
    "(../../ from here: README.md, plans/). Inside this folder: eval/ is the PI's evaluator, code/ the engineer's code, runs/ agentduo's runs " +
    "(runs/R12/: run.json, stdout.log, stderr.log, exit.json, outputs/, metrics.json).";
}

/** Where a batch runs, in an agent's words: this machine, the server (its host, what each run starts with), or elsewhere. */
function placeWords(u: RunSetup, place: RunPlace): string {
  if (place === "local") return "this machine";
  if (place === "remote" && u.remote) return `the server ${u.remote.host} (over SSH, in ${u.remote.dir}${u.remote.setup ? `; each command there starts with \`${u.remote.setup}\`` : ""})`;
  return "elsewhere";
}

function setupSection(u: RunSetup | null, idea: string): string {
  if (!u) return "";
  const x = u.ideas.find((i) => i.idea === idea);
  return [
    "## How the runs run (the run setup the user approved)",
    localLine(u),
    u.elsewhere.kind !== "none" ? `Elsewhere: ${u.elsewhere.kind}${u.elsewhere.hardware ? `, ${u.elsewhere.hardware}` : ""}${u.elsewhere.how ? `: ${u.elsewhere.how}` : ""}.` : "",
    x ? `This idea: the pilot runs on ${placeWords(u, x.pilot)}, the full batch on ${placeWords(u, x.full)}; the code is ${x.form}.` : "",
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
    // A session that goes on has the latest version: its own last answer.
    last ? {
      key: `contract-version:${e.idea}`, digest: digest(contractText(last)),
      text: goesOn(p) ? `## Your contract v${e.contracts.length}\nAs your last answer gave it.` : `## Your contract v${e.contracts.length}\n${contractText(last)}`,
      delta: (seen) => (contractSeen(e, seen) >= e.contracts.length - 1 && contractSeen(e, seen) > 0 ? `## Your contract v${e.contracts.length}\nAs your last answer gave it.` : null),
    } : "",
    check && check.version === e.contracts.length && check.verdict === "revise"
      ? `## The critic's check of v${check.version} (revise)\n${check.issues.map(reviewIssueLine).join("\n")}\nAnswer every issue in \`answers\`: what you ` +
        "changed, or why not, and in `parts` the parts you changed for it (`evaluator` for the files of eval/; none when you changed nothing)."
      : "",
    e.evalFailure ? `## The evaluator check failed\nagentduo ran your evaluator on eval/${last?.eval.sample} and eval/${last?.eval.wrong}:\n${e.evalFailure}\n` +
      `Answer it in \`answers\` as the issue \`${EVALUATOR_CHECK}\`, with the parts you changed for it.` : "",
    e.contractNote ? `## What the user asked for this version\n${e.contractNote}\nAnswer it in \`answers\` as the issue \`${USER_REQUEST}\`, with the parts you changed for it.` : "",
    "## What to do now\n" + (revising ? `Revise the contract and the evaluator (${versionOf(e.contracts.length + 1, p.maxRounds)}): fix only what ` +
      "the issues find wrong, with the smallest change that settles each. Keep every other part of the contract, and every line of eval/'s files, " +
      `as v${e.contracts.length} has them, and name in each answer's \`parts\` the parts you changed for it: agentduo compares the versions and the ` +
      "files of eval/, and takes no revision that changes a part no answer names. Add nothing no issue asks for: no new metric, run, clause or " +
      "check beyond what settles an issue, and no rule loosened or tightened unless an issue asks for it. The critic is shown only your changes, " +
      "line by line, under the answers that made them, and reviews them, not the contract anew. What follows is what any version must be. " : "") +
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
  const n = e.contracts.length;
  const c = e.contracts.at(-1)!;
  const previous = e.checks.at(-1);
  const answers = e.answers?.[n - 1] ?? [];
  const review = contractReview(e, p.blocking);
  const before = n >= 2 ? e.contracts[n - 2]! : null;
  const evalDiff = e.evalDiffs?.[n - 1] ?? (e.evalChanges?.[n - 1]?.length ? `Files of eval/ changed: ${e.evalChanges[n - 1]!.join(", ")}.` : "");
  const next = (() => { const k = nextKey(review.used); return k ? `${k} or above` : "one no check used"; })();
  const lines = (x: ContractBody) => contractText(x).split("\n");
  return render([
    ...frame("contract_check", p, p.brief),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${e.idea}\n${planBodyText(frozenBody(p.plan))}` },
    // The whole contract only to a session that was not given the version before; to one that was, only the changes below.
    {
      key: `contract-version:${e.idea}`, digest: digest(contractText(c)),
      text: before ? `## The contract as it stands, v${n}, for reference (review what changed, below)\n${contractText(c)}` : `## The contract, v${n}\n${contractText(c)}`,
      delta: (seen) => {
        const k = contractSeen(e, seen);
        if (k === n) return `## The contract, v${n}\nAs in your last turn.`;
        return before && k === n - 1 ? `## The contract, v${n}\nThe contract of your last check (v${k}), changed as shown below.` : null;
      },
    },
    `## The evaluator's files (read them in eval/)\n${p.evalFiles.map((f) => `- eval/${f}`).join("\n") || "(none)"}`,
    previous ? `## Your check of v${previous.version}\n${previous.issues.map(reviewIssueLine).join("\n") || "(no issue)"}` : "",
    answers.length ? `## The PI's answers\n${answers.map(answerLine).join("\n")}` : "",
    before ? changesText(n, review.changed, CONTRACT_PARTS, answers, [
      review.changed.some((x) => x !== "evaluator") ? `### The contract\n${unitDiff(lines(before), lines(c)) || "(white space only)"}` : "",
      evalDiff,
    ].filter(Boolean).join("\n")) : "",
    "## What to do now\n" + (before
      ? `Review the revision, not the contract anew: you checked v${n - 1}, and what v${n} did not change stands as you checked it. First, for each ` +
        `issue of your check of v${n - 1}: drop it when the PI's answer and change settle it as you raised it; keep its id only while that same ` +
        "concern stands, and say in `unsettled` why the answer does not settle it. Then check each change shown above against the frozen plan: a " +
        "change no issue (or the user's request, or the failed evaluator check) asked for, or more than its issue needs (a new metric, run, clause or " +
        "check no issue called for, or a rule loosened or tightened), is an issue that asks for it to be taken out, of severity high when it changes " +
        `what counts as a result. A problem a change brings is a new issue with a new key (${next}), never an old id with a new demand. Raise ` +
        `nothing on the parts v${n} did not change: agentduo refuses it, unless it is critical (the contract cannot test the plan as it stands) and ` +
        `says in \`late_reason\` why you did not raise it on v${n - 1}. `
      : "Check the contract against the frozen plan, before any result exists. Does the rule say what the plan's *supports it* and " +
        "*refutes it* say, no looser (a margin smaller than the plan's, a baseline or a metric left out, a clause that chance alone could meet)? Does the " +
        "evaluator (read its files) compute each metric as the plan defines it, from a run's outputs alone? Are the required runs and the seeds enough to " +
        "test the plan? ") +
      "Name in `parts` the parts each issue is about (`evaluator` for the files of eval/). " +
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
  const env = e.envFailure ?? null;
  return render([
    ...frame("code", p, p.brief, "into code/ of your folder"),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${e.idea}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}`, text: `## The contract (frozen; the evaluator in eval/ is not yours)\n${contractText(c)}` },
    setupSection(p.setup, e.idea),
    p.earlier.length ? `## Runs so far\n${p.earlier.map(runLine).join("\n")}` : "",
    fix ? `## The ${fix.kind === "pilot" ? "pilot review" : "audit"} of ${fix.batch} (fix), by ${fix.by}\n${fix.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue} (evidence: ${f.evidence})`).join("\n")}` +
      `${fix.note ? `\nNote: ${fix.note}` : ""}\nFix what it found, and answer every finding in \`answers\` (finding: its id): what you changed, or why not.` : "",
    env ? `## The environment was not ready\n${env}\nMend the environment (its files, its check or its install) so that its check passes after the install there, then ` +
      "propose the batch again." : "",
    "## What to do now\n" + (p.kind === "pilot"
      ? `${fix ? "Fix the code" : env ? "Mend the environment" : `Write the experiment's code into code/ (as ${form})`}, then propose the pilot batch: runs on a subset of the data (subset ` +
        "true), at least the idea's own run and a baseline, each named by the contract's runs. "
      : `${fix ? "Fix the code, then propose" : env ? "Mend the environment, then propose" : "Propose"} the full batch: every required run of the contract × ${c.seeds} seed(s) (seed 1 to ${c.seeds}), on the whole data (subset false). `) +
      "Each run is one command, run in code/, that writes its outputs into {out} (agentduo puts the run's output folder there); give the seed in the " +
      "command when the code takes one, and an estimate of its minutes. agentduo shows the batch to the user, who approves it and chooses where it runs; " +
      "only the listed commands run, and the frozen evaluator scores their outputs. summary says what the code does; files lists the files you wrote.\n" +
      "What the code needs goes into `environment`: write the files that list it into code/ (requirements.txt, environment.yml), a `check` that exits 0 " +
      "only when everything the runs need is there (the language's version, each package the code imports, each tool it calls), and an `install` that " +
      "installs what is missing, into code/.venv unless the run setup names an environment. agentduo runs them in code/ on the machine the batch is " +
      "approved for, before any of its runs: the check; when it fails, the install, then the check again; the runs start only once the check passes. " +
      "There nobody types a password or answers a prompt, agentduo never copies a .venv between machines, and a language version your packages publish " +
      "builds for avoids compiling them (uv can install one). Every run uses that environment (code/.venv/bin/python, not the system's) and installs " +
      "nothing itself: a batch's runs start at once. A run that failed for something missing means the check missed it: add it to the files and to the " +
      "check. environment is null only when the code needs nothing beyond what the language itself comes with.",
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
