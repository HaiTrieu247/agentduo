// The prompts of phase 2's turns: the PI's contract, a critic's check of it, the engineer's code and batch, a critic's
// review of a pilot and audit of a full batch. Each turn runs in the experiment's folder (research/<slug>/experiments/I1).
import { digest, goesOn, render } from "../../crew/parts.js";
import type {
  Asset, Batch, CodeReading, ContractBody, Deviation, DevRound, EvidenceCheck, EvidenceVersion, Experiment, Exposure, ExpRun, Followup, IdeaPlan, MissingItem, PlanBody, ResearchBrief, RunPlace,
  RunReview, RunSetup, Verdict,
} from "../model.js";
import { frame, json, planBodyText, type ResearchParts } from "../prompts.js";
import type { RoundLimit } from "../config.js";
import { versionOf } from "../rounds.js";
import { planIdea } from "../state.js";
import { answerLine, ASSET_REVIEW, changesText, CONTRACT_PARTS, DEV_REVISION, EVALUATOR_CHECK, nextKey, reviewIssueLine, unitDiff, USER_REQUEST } from "../revisions.js";
import { protocolPart, type FieldProtocol } from "../protocol.js";
import { assetLine } from "./assets.js";
import { clauseText, contractReview } from "./contract.js";
import { coreContract, decisionRuns, devSeeds, evidenceBaselines, evidenceRuns, minGain, roundLine, testNames, testSeeds } from "./develop.js";
import { contractText, localLine, stopsText } from "./render.js";

const posix = (p: string): string => p.replace(/\\/g, "/");

export const frozenBody = (plan: IdeaPlan): PlanBody => plan.versions[(plan.frozen?.version ?? plan.versions.length) - 1]!;

/** The contract version a session was given, found by the digest its view kept (0: none of them). */
const contractSeen = (e: Experiment, seen: string): number => e.contracts.findIndex((c) => digest(contractText(c)) === seen) + 1;

function folderSection(e: Experiment, dossier: string): string {
  return `## Your folder\nYou run in ${posix(e.dir)}, the experiment's folder in the user's workspace. The dossier is in ${posix(dossier)} ` +
    "(../../ from here: README.md, plans/). Inside this folder: eval/ is the PI's evaluator, code/ the engineer's code, runs/ agentduo's runs " +
    "(runs/R12/: run.json, stdout.log, stderr.log, exit.json, outputs/, metrics.json)" +
    (e.flow ? "; data/ the protocol's datasets as the asset batch fetched them, frozen/ the SHA-256 of the files agentduo froze." : ".") + requestText(e);
}

/**
 * What an experiment a simulated review added answers ("": one of the plans'): the reviewers' request, the comparison it
 * makes and the claim it can settle, on its parent's plan; its protocol maps that comparison alone.
 */
function requestText(e: Experiment): string {
  const r = e.review;
  if (!r) return "";
  return `\n\n## What this experiment answers (added after the simulated review)\n${r.request} (${r.work}, for ${r.feedback.join(", ")}). The ` +
    `comparison it makes: ${r.comparison}. The claim it can settle: ${r.claim}. It follows ${r.parent}'s frozen plan, below, in a protocol of its own; ` +
    `${r.parent}'s verdict stays as it was. Its contract maps this one comparison, as \`${reviewComparison(e)}\` (not the brief's comparisons), to the ` +
    "core runs and metrics that settle it.";
}

/** The comparison an experiment a simulated review added makes, by the first feedback id it answers (RC5). */
export const reviewComparison = (e: Experiment): string => e.review!.feedback[0] ?? e.review!.work;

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

export function contractPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; setup: RunSetup | null; maxRounds: RoundLimit; protocol: FieldProtocol;
}): string {
  const e = p.exp;
  const last = e.contracts.at(-1);
  const check = e.checks.at(-1);
  const revising = !!last && (check?.version === e.contracts.length && check.verdict === "revise" || !!e.evalFailure || !!e.assetFailure || !!e.devRevision);
  return render([
    ...frame("contract", p, p.brief, "into eval/ of your folder"),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    setupSection(p.setup, planIdea(e)),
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
    e.assetFailure ? `## The asset review sent the protocol back\n${e.assetFailure}\nA protocol its assets cannot meet must change: a dataset that holds ` +
      "what the protocol needs, a baseline that can be reproduced (or one that is, in its place), or what the protocol asks of them, within the " +
      `approved question. Answer it in \`answers\` as the issue \`${ASSET_REVIEW}\`, with the parts you changed for it.` +
      (e.layer === "evidence" ? `\nThis was the evidence layer's asset batch, after development selected ${e.method?.version ?? "a version"}: change only the ` +
        "evidence layer (its runs, their baselines, the comparisons they settle). The decision layer and eval/ stay exactly as they are: agentduo " +
        "refuses a change there, since the selection rests on them." : "") : "",
    e.devRevision ? `## Development found the protocol cannot stand\nYou wrote, during development: ${e.devRevision}\nRevise the protocol for ` +
      "that only (a dataset, a baseline, what the protocol asks of them), within the approved question; the method is not part of it. The critic " +
      "checks it, its assets are fetched and checked again, and the version selected so far is measured again under it before development goes on. " +
      `Answer it in \`answers\` as the issue \`${DEV_REVISION}\`, with the parts you changed for it.` : "",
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
      "not satisfy `supports`). agentduo runs the evaluator on both before any experiment runs, and every result is scored by that frozen copy." +
      (e.flow ? `\n\n${DEVELOP_CONTRACT}` : ""),
    json,
  ], p);
}

/** What a contract of the develop flow is, beyond an older one: the evaluation protocol, frozen before the method is developed. */
const DEVELOP_CONTRACT = "This contract is the evaluation protocol, fixed before the method is developed; the method itself is not part of it: " +
  "the engineer builds it after the protocol is frozen, round by round on dev, and the confirmation runs the version chosen on test. So:\n" +
  "- `comparisons`: each comparison of the approved brief (Q1, Q2…, each once) with the core runs and metrics that settle it, and how. An older " +
  "brief without comparisons: derive them from its question and evidence, and give none only when it has no question to measure.\n" +
  "- `datasets`: each with its source, version and license, what the protocol needs of it (`needs`: counts, labels, order, as checks the asset " +
  "batch can run), and its split: `dev` and `test`, the split's files from your folder (data/…), disjoint, fixed by the field's practice (time " +
  "order for a stream; by group when samples share a source). Development sees dev only; test is for the confirmation.\n" +
  "- `baselines`: for every baseline run, its implementation: the authors' code or a maintained library, at a pinned version (a package's version, " +
  "a repository's commit), and `reproduces`: the published number it must give, and where (null when none is published). Each metric's " +
  "`reference`: its reference implementation, or the known case it is tested on.\n" +
  "- Each required run's `tier`: `core`, the smallest set that settles the prediction (the method and the strongest baselines on the main " +
  "datasets), or `extended` (ablations, more datasets), which never changes the verdict. Every run `supports` or `refutes` names is core. No " +
  "required run depends on a proof: theory belongs to the paper.\n" +
  "- `primary`: the metric development follows, how it is aggregated across the datasets, and `min_gain`, the smallest improvement that counts " +
  "(in the metric's units, positive). `constraints`: the clauses that must hold beside it (the quality a memory saving may not lose), on dev and " +
  "on test; the rule includes every condition the joint claim needs.\n" +
  "- `dev_seeds`: the seed ids every development run uses, the method's and the baselines' alike; one seed for a cheap round, and then " +
  "`check_seeds`, other seeds a promising candidate is checked on before it is chosen. `seeds`: how many per run on test.\n" +
  "- `tuning`: the search and budget each method gets, the same for all, on dev only.\n" +
  "- Each run's `per_seed`: false when its result does not depend on the seed (fixed settings, a search done once, a deterministic " +
  "method): agentduo runs it once, on the first seed, and counts its values for every seed; true otherwise. The method's own runs (kind " +
  "idea) always depend on the seed. `alone`: true for a run that measures time or memory, so that nothing else runs beside it.\n" +
  "Development runs the decision runs only: the method's own core runs and every run `supports` or `constraints` names; the other core " +
  "runs run once on dev before the confirmation, then on test.\n" +
  "- Each run's `evidence`: true for a core run that only reports beside the verdict (an external method or a published system to " +
  "reproduce, a resource measurement no rule names): the contract has two layers. The decision layer (every other run, the datasets, " +
  "metrics, evaluator and rule) is frozen with its assets before any code of the method; the evidence layer (these runs and every extended " +
  "run, with their baselines) is fetched and built only once development selected a version, and frozen before the first look at test, so " +
  "an idea that loses on dev never pays for it. Never true for the method's own run or one the rule or a constraint names; null otherwise.\n" +
  "Every run's command, and the evaluator's, may take {split} (dev or test): agentduo gives dev in development and test only to the confirmation.";

export function contractCheckPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; evalFiles: string[]; blocking: readonly string[]; protocol: FieldProtocol;
}): string {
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
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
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
        "test the plan? " + (e.flow ? "It is the evaluation protocol of the develop flow: do its comparisons cover every comparison of the approved " +
          "brief that this plan serves, with core runs and metrics that settle it (several plans may share one answer)? Is every run the rule names " +
          "core (an extended run in the rule is an issue of kind comparison)? Does the rule hold every condition the joint claim needs, and the " +
          "constraints the quality it must keep? Are the datasets' dev and test split by the field's practice, disjoint, with what the protocol needs " +
          "of them (kind data)? Is each baseline an established implementation at a pinned version, with the number it must reproduce (kind " +
          "baseline)? Are the dev seeds, the check seeds and the tuning the same for every method? " : "")) +
      "Name in `parts` the parts each issue is about (`evaluator` for the files of eval/). " +
      `pass when nothing of severity ${p.blocking.join(" or ")} is left, else revise.`,
    json,
  ], p);
}

export function engineerPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; setup: RunSetup | null; kind: "pilot" | "full"; review: RunReview | null; earlier: ExpRun[];
  protocol: FieldProtocol;
}): string {
  const e = p.exp;
  const c = e.contracts[(e.frozen?.version ?? e.contracts.length) - 1]!;
  const form = p.setup?.ideas.find((x) => x.idea === e.idea)?.form ?? "scripts";
  const fix = p.review && p.review.verdict === "fix" ? p.review : null;
  const env = e.envFailure ?? null;
  return render([
    ...frame("code", p, p.brief, "into code/ of your folder"),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}`, text: `## The contract (frozen; the evaluator in eval/ is not yours)\n${contractText(c)}` },
    setupSection(p.setup, planIdea(e)),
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

/** The engineer's assets: the scripts that fetch and check the protocol's data, baselines and metrics, and the batch that runs them. */
export function assetsPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; setup: RunSetup | null; review: RunReview | null; earlier: ExpRun[]; protocol: FieldProtocol;
  place: RunPlace; ledger: readonly Asset[];
  /** Earlier asset runs of this protocol version that passed, which the review found nothing wanting in (by id). */
  keepable?: readonly string[];
}): string {
  const e = p.exp;
  const c = e.contracts.at(-1)!;
  const fix = p.review;
  const env = e.envFailure ?? null;
  const where = p.setup ? placeWords(p.setup, p.place) : "this machine";
  const later = evidenceBaselines(c);
  const evidence = e.layer === "evidence";
  return render([
    ...frame("assets", p, p.brief, "into code/ of your folder"),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}:${e.contracts.length}`, text: `## The protocol (contract v${e.contracts.length}; checked, frozen once its assets pass; eval/ is the PI's)\n${contractText(c)}` },
    setupSection(p.setup, planIdea(e)),
    p.earlier.length ? `## Asset runs so far\n${p.earlier.map(runLine).join("\n")}` : "",
    p.ledger.length ? `## The asset ledger, as your last asset batch left it\n${p.ledger.map(assetLine).join("\n")}` : "",
    fix ? `## The asset review of ${fix.batch} (fix), by ${fix.by}\n${fix.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue} (evidence: ${f.evidence})`).join("\n")}` +
      `${fix.note ? `\nNote: ${fix.note}` : ""}\nFix what it found, and answer every finding in \`answers\` (finding: its id): what you changed, or why not.` : "",
    env ? `## The environment was not ready\n${env}\nMend the environment (its files, its check or its install) so that its check passes after the install there, then ` +
      "propose the batch again." : "",
    p.keepable?.length ? `## Asset runs that need not run again\n${p.keepable.join(", ")} passed every check, and the review found nothing wanting in them. ` +
      "Name in `keep` each whose command and scripts you did not change: it does not run again, and agentduo reads its assets.json as it was. " +
      "Give in batch.runs only the runs that failed, that the review found wanting, or whose command or scripts changed." : "",
    evidence ? `## What to do now\nDevelopment selected ${e.method?.version ?? "a version"}; before its confirmation, fetch the contract's evidence layer: ` +
      `its baselines ${later.join(", ")}. The decision layer's assets (the datasets and its baselines) are frozen in the ledger above: do not fetch ` +
      "them again, and name no dataset. Install each of these baselines at its pinned version (in the batch's environment), and run each check the " +
      "protocol needs: a baseline reproduces its published number where one is given. Never write a baseline from memory: use the authors' code " +
      "or a maintained library at the pinned version; a homemade one only when none exists, marked homemade. Name each in `assets` (kind " +
      "baseline, by its run's name), with each library it relies on.\nThen propose the asset batch: runs, each one command run in code/, that do " +
      'it and write into {out}/assets.json what they found (`{"assets": [{"name": …, "version": …, "files": [], "checks": [{"check": …, ' +
      '"passed": true, "detail": …}]}]}`), each check as measured. ' +
      `The batch runs on ${where} without a question to the user. agentduo records it in the asset ledger, a critic reviews it, and the ` +
      "freeze adds it to the decision layer's. What the scripts need goes into `environment`, as for any batch. `keep` names earlier asset runs " +
      "of this layer that need not run again, if any." : "",
    evidence ? "" : "## What to do now\n" +
      (later.length ? `The evidence layer's baselines (${later.join(", ")}) are fetched after development, once a version is selected: leave ` +
        "them out of this batch.\n" : "") +
      "Fetch the protocol's assets and check them, before any development: the method is not built yet. Write into code/ the scripts that fetch " +
      "each dataset from its source at its version into data/ of your folder (../data from code/), prepare its dev and test split as the protocol's " +
      "datasets name them, install each baseline at its pinned version (in the batch's environment), and run each check the protocol needs: a " +
      "baseline reproduces its published number, a metric matches its reference on a small known case, a dataset holds what its `needs` say. Never " +
      "write a baseline or a metric from memory: use the authors' code or a maintained library at the pinned version; a homemade one only when none " +
      "exists, marked homemade, and checked against its paper's description. Name every asset in `assets` (each dataset and baseline of the " +
      "protocol by its name there, each metric's implementation, each library the code relies on).\n" +
      "Then propose the asset batch: runs, each one command run in code/, that do it and write into {out}/assets.json what they found: " +
      '`{"assets": [{"name": "<as in assets>", "version": "<as found>", "files": [{"path": "data/dev.jsonl", "sha256": "<64 hex digits>"}], ' +
      '"checks": [{"check": "<what was checked>", "passed": true, "detail": "<the numbers measured>"}]}]}`: each asset by its name, its version ' +
      "as installed or fetched (a package's installed version, a repository's commit), every file of each dataset's dev and test split with its " +
      "SHA-256 (paths from your folder), and each check as measured: a check that did not pass says so. Preparing the split may read test to split " +
      "and hash it; nothing else looks at test. " +
      `The batch runs on ${where} without a question to the user: the run setup they approved covers it. agentduo records assets.json in the asset ` +
      "ledger, a critic reviews it, and the protocol is then frozen with these files' SHA-256, which every later batch checks where it runs.\n" +
      "What the scripts need goes into `environment`, as for any batch: its files in code/ (requirements.txt pinning each baseline's version), a " +
      "`check` that exits 0 only when all of it is there, and an `install`, run in code/ before the batch's runs on the machine it runs on. " +
      "environment is null only when nothing beyond the language itself is needed. `keep` is empty on a first asset batch.",
    json,
  ], p);
}

export function runReviewPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; kind: RunReview["kind"]; batch: Batch; runs: ExpRun[]; verdict: Verdict | null; blocking: readonly string[];
  approved: string; protocol: FieldProtocol; ledger?: readonly Asset[]; found?: readonly string[];
  /** A development round under review, and agentduo's comparison of it (its values on dev, its class, its gain). */
  round?: DevRound | null; comparison?: string;
  /** Of a round: the runs its last attempt kept from the one before, and the code since the copy the critic last reviewed. */
  kept?: readonly string[]; codeDiff?: { from: string; to: string; diff: string } | null;
  /** Of an asset batch: the earlier asset runs it kept. */
  keptRuns?: readonly ExpRun[];
  /** After the confirmation: the files of the batch's copy that differ from the confirmed method's. */
  changed?: string;
  /** Of a confirmation: the files the engineer's fix of the rehearsal changed from the copy selected on dev. */
  rehearsalFix?: readonly string[] | null;
  /** Of a confirmation: the evidence layer's runs the engineer built into the copy before the rehearsal. */
  rehearsalBuilt?: readonly string[] | null;
}): string {
  const e = p.exp;
  const c = e.contracts[(e.frozen?.version ?? e.contracts.length) - 1]! as ContractBody;
  const earlier = e.reviews.filter((r) => r.kind === p.kind).at(-1);
  if (p.kind === "assets") return assetReviewPrompt(p, c, earlier);
  if (p.kind === "dev" || p.kind === "confirm" || p.kind === "extended") return developReviewPrompt(p, c, earlier);
  return render([
    ...frame("run_review", p, p.brief),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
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

/** A critic's review of an asset batch: the ledger against the field protocol, before the protocol is frozen. */
function assetReviewPrompt(p: Parameters<typeof runReviewPrompt>[0], c: ContractBody, earlier: RunReview | undefined): string {
  const e = p.exp;
  return render([
    ...frame("run_review", p, p.brief),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}:${e.contracts.length}`, text: `## The protocol (contract v${e.contracts.length}, to be frozen with these assets)\n${contractText(c)}` },
    `## ${p.batch.id}: the asset batch, as the run setup approved it (${p.approved})\n${p.runs.map(runLine).join("\n")}`,
    p.keptRuns?.length ? `## Kept from earlier asset batches (they passed, and did not run again)\n${p.keptRuns.map(runLine).join("\n")}` : "",
    `## The asset ledger: what its runs' assets.json reported\n${(p.ledger ?? []).map(assetLine).join("\n") || "(nothing)"}`,
    p.found?.length ? `## agentduo's findings\nWhat a freeze needs and the batch did not give:\n${p.found.map((x) => `- ${x}`).join("\n")}` : "",
    earlier ? `## Your earlier asset review (${earlier.batch}, ${earlier.verdict})\n${earlier.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue}`).join("\n") || "(no finding)"}` : "",
    p.batch.layer === "evidence"
      ? `## The evidence layer\nDevelopment selected ${e.method?.version ?? "a version"}. This batch fetches the contract's evidence layer only (its baselines ` +
        `${evidenceBaselines(c).join(", ")}); the decision layer's assets above were frozen before development and are not reviewed again. bad here ` +
        "sends the evidence layer back to the PI: the decision layer stays as it is."
      : evidenceBaselines(c).length ? `## Not in this batch\nThe evidence layer's baselines (${evidenceBaselines(c).join(", ")}) are fetched once development ` +
        "selected a version, before the confirmation: their absence here is no finding." : "",
    "## What to do now\n" +
      "Review the asset batch against the field protocol, before the protocol is frozen: read the scripts (code/), the runs' logs and assets.json " +
      "(runs/), and the data (data/). Provenance: each asset from its source at its pinned version, nothing written from memory, a homemade one " +
      "checked against its paper. The checks: each one the protocol needs was run, and passed as measured (a baseline reproducing its published " +
      "number, a metric against its reference). The data: each dataset holds what its `needs` say, its dev and test split as the protocol fixes " +
      "them. good: the protocol can be frozen with these assets; fix: a wrong download, install or check the engineer must redo; bad: the protocol " +
      "itself cannot be met (a baseline that does not reproduce its number, a dataset short of what the protocol needs): it goes back to the PI as a " +
      `protocol revision. good waits until agentduo's findings are settled. A fix or bad needs a finding of severity ${p.blocking.join(" or ")}. Each ` +
      "finding's evidence starts with a file of this folder, with its line when it has one (`runs/R3/outputs/assets.json`, `code/fetch.py:12`): " +
      "agentduo checks that the file exists.",
    json,
  ], p);
}

/** The asset ledger and the exposures to test an experiment's turn of the develop flow sees. */
function ledgerPart(e: Experiment, ledger: readonly Asset[], exposures: readonly Exposure[] = []): string {
  return [
    ledger.length ? `## The asset ledger (frozen with the protocol)\n${ledger.map(assetLine).join("\n")}\nUse these implementations, at these versions.` : "",
    exposures.length ? `## Test information that reached development\n${exposures.map((x) => `- ${x.id} (${x.idea}, ${x.by}): ${x.what}`).join("\n")}\n` +
      `A confirmation on the same held-out observations is exploratory: say so, and never let these results choose anything${e.flow ? "" : ""}.` : "",
  ].filter(Boolean).join("\n\n");
}

const roundsPart = (e: Experiment, c: ContractBody): string =>
  e.rounds?.length ? `## Development so far (on dev)\n${e.rounds.map((r) => roundLine(c, r, e.selected)).join("\n")}\n` +
    `Patience: ${e.patience ?? 0} closed round(s) in a row without a higher class or a gain of ${minGain(c)}.` : "";

/** The PI's proposal of the next development round: what the last one showed, and the change worth running next. */
export function devProposalPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; protocol: FieldProtocol; ledger: readonly Asset[]; exposures: readonly Exposure[]; runs: ExpRun[];
  patience: number;
  /** The critic's reading of the code you asked for after the last round (null: none asked, or not yet). */
  reading?: CodeReading | null;
}): string {
  const e = p.exp;
  const c = e.contracts[(e.frozen?.version ?? e.contracts.length) - 1]!;
  const last = e.rounds?.at(-1);
  const used = (e.rounds ?? []).map((r) => r.version);
  const decision = decisionRuns(c);
  const others = coreContract(c).runs.map((x) => x.name).filter((n) => !decision.includes(n) && !evidenceRuns(c).includes(n));
  const reading = p.reading ?? null;
  return render([
    ...frame("dev", p, p.brief),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}:${e.frozen?.version}`, text: `## The protocol (frozen)\n${contractText(c)}` },
    ledgerPart(e, p.ledger, p.exposures),
    roundsPart(e, c),
    last ? `## The runs of round ${last.n} (${last.version})\n${p.runs.map(runLine).join("\n")}` : "",
    e.direction ? `## The user asked for a change of direction\n${e.direction.words ?? "(no words of their own)"}\nPropose a larger change of the method ` +
      "this time: another way to reach the same comparisons. The protocol stays as it is." : "",
    reading ? `## The critic's reading of the code (round ${reading.round}, by ${reading.by}: ${reading.verdict === "good" ? "nothing in the code explains the result" : "a fault in the code"})\n` +
      `You asked: ${reading.ask}\n${reading.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue} (evidence: ${f.evidence})`).join("\n") || "(no finding)"}` +
      `${reading.note ? `\nNote: ${reading.note}` : ""}\nPropose the next round with it: a fault it found is fixed in the next version (say so in \`change\`). ` +
      "No second reading for this round." : "",
    "## What to do now\n" +
      `First the analysis of round ${last?.n ?? 1} (${last?.version ?? "v1"}): what its paired measurements on dev showed against the incumbent and ` +
      "the baselines, which errors remain and why. When the result is poor (no gain, or the method behind a baseline), look for the cause in " +
      "the plan first: what it assumes about the data or the method, a setting it fixes, a step it leaves out. When the plan explains it, " +
      "propose the change of the plan that answers it, and the engineer changes the code to follow it. Only when the plan does not explain it " +
      `${reading ? "(the critic has read the code since: its reading is above)" : "ask for a reading of the code instead of a round: write in `code_reading` what a critic should read and why the plan does not explain the result, with the other fields of a round empty; the critic reads it and you propose again with its reading"}. ` +
      "Then propose the next version: the observation that motivates its change (what a run, a log " +
      "or an error case shows, and where: `evidence` starts with a file of your folder), the change itself, and what measurement would show " +
      `whether it helped. One change a round, so the paired comparison says what it did. A new version name (${used.join(", ")} are taken). ` +
      `A round runs on dev the decision runs (${decision.join(", ")}: what the selection reads)` +
      (others.length ? `; the other core runs (${others.join(", ")}) wait for the rehearsal before the confirmation. When this change needs one of them on dev ` +
        "to be understood, name it in `diagnostics` with why; otherwise leave diagnostics empty. " : ". ") +
      (evidenceRuns(c).length ? `The evidence layer's runs (${evidenceRuns(c).join(", ")}) are fetched and built only once development selected a version: ` +
        "never a diagnostic. " : "") +
      `The engineer builds it, agentduo runs it beside the baselines on the dev seeds (${devSeeds(c).join(", ")}${c.check_seeds?.length ? `, then a ` +
      `promising one on the check seeds ${c.check_seeds.join(", ")}` : ""}) and compares it, paired by seed, with the incumbent: it replaces it only ` +
      `with a higher class (the dev target met, then the constraints held) or a gain of at least ${minGain(c)} in ${c.primary?.metric ?? "the primary metric"}. ` +
      `After ${p.patience} closed rounds without that, or once a version meets the dev target, the user is asked what next. Development ` +
      "never looks at test: nothing you propose may use test examples, labels or results. `protocol` and `code_reading` are null for a round. Only when development " +
      "showed that the frozen protocol itself cannot stand (a dataset unusable as it is, a baseline unsuitable for the comparison) write why in " +
      "`protocol` instead, with the other fields empty: you then revise the protocol, a critic checks it, its assets are checked again, and the " +
      "version selected so far is measured again under it.",
    json,
  ], p);
}

/** The engineer builds a development round's version (or fixes a confirmation, as the user allowed), and gives its runs. */
export function developCodePrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; setup: RunSetup | null; review: RunReview | null; earlier: ExpRun[]; protocol: FieldProtocol;
  ledger: readonly Asset[]; exposures: readonly Exposure[]; round: DevRound | null; reusable: readonly string[];
  /** After the confirmation: the extended runs, or a follow-up (F1) measuring what the confirmation lacks. */
  later?: { kind: "extended" | "followup"; id: string | null; method: string; folder: string; runs: string[]; seeds: number[]; items: readonly MissingItem[] } | null;
  /** A round built again: the runs its earlier attempt scored, which keep their results unless the change affects them (null: its first build). */
  again?: readonly string[] | null;
  /** agentduo stopped the round's last batch: a run gave the same metrics on two seeds. */
  seedFailure?: string | null;
  /**
   * Before the confirmation: the rehearsal on dev failed, and the engineer fixes it (no deviation); `build`: the core
   * runs the selected copy has no command for yet (the evidence layer's, once its assets are frozen), to add.
   */
  rehearsal?: { method: string; folder: string; failure: string; fixed: readonly string[]; build?: readonly string[] } | null;
}): string {
  const e = p.exp;
  const later = p.later ?? null;
  const rehearsal = p.rehearsal ?? null;
  // The rehearsal runs under the protocol the method was selected under.
  const c = e.contracts[((rehearsal ? e.method?.contract : null) ?? e.frozen?.version ?? e.contracts.length) - 1]!;
  const fix = p.review && p.review.verdict === "fix" ? p.review : null;
  const env = e.envFailure ?? null;
  const r = p.round;
  const form = p.setup?.ideas.find((x) => x.idea === e.idea)?.form ?? "scripts";
  const core = coreContract(c).runs;
  const tests = testNames(c);
  const decision = decisionRuns(c);
  const evidence = evidenceRuns(c).filter((n) => core.some((x) => x.name === n));
  const others = core.map((x) => x.name).filter((n) => !decision.includes(n) && !evidence.includes(n));
  const once = core.filter((x) => x.kind !== "idea" && x.per_seed === false).map((x) => x.name);
  const asked = r?.proposal?.diagnostics ?? [];
  const build = rehearsal?.build ?? [];
  return render([
    ...frame("code", p, p.brief, "into code/ of your folder"),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}:${e.frozen?.version}`, text: `## The protocol (frozen; the evaluator in eval/ is not yours)\n${contractText(c)}` },
    ledgerPart(e, p.ledger, p.exposures),
    setupSection(p.setup, planIdea(e)),
    roundsPart(e, c),
    r ? `## Round ${r.n}: ${r.version}\n` + (r.proposal
      ? `The PI's proposal: ${r.proposal.change}\nWhy: ${r.proposal.observation} (${r.proposal.evidence})\nWhat would show it helped: ${r.proposal.measure}`
      : "The idea as the frozen plan describes it: build the method, and wrap each baseline of the asset ledger.") : "",
    p.earlier.length ? `## Runs so far\n${p.earlier.map(runLine).join("\n")}` : "",
    fix ? `## The ${fix.kind === "confirm" ? "audit of the confirmation" : fix.kind === "extended" ? "review of the extended runs" : "review of the round"} (${fix.batch}, fix), by ${fix.by}\n` +
      `${fix.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue} (evidence: ${f.evidence})`).join("\n")}${fix.note ? `\nNote: ${fix.note}` : ""}\n` +
      "Fix what it found, and answer every finding in `answers` (finding: its id): what you changed, or why not." : "",
    env ? `## The environment was not ready\n${env}\nMend it (its files, its check or its install, or the files the protocol froze), then give the runs again.` : "",
    p.seedFailure ? `## agentduo stopped the last batch\n${p.seedFailure}` : "",
    rehearsal ? `## ${build.length ? "Before the rehearsal: runs to build" : "The rehearsal before the confirmation failed"}\n${rehearsal.failure}` +
      (rehearsal.fixed.length ? `\nFiles your earlier fixes of the rehearsal changed from the selected copy: ${rehearsal.fixed.join(", ")}.` : "") : "",
    "## What to do now\n" + (rehearsal && build.length
      ? `Build ${build.join(", ")} on ${rehearsal.method}, the version development selected: its saved copy's code is in ${rehearsal.folder}/ (leave that ` +
        "folder as it is). Start code/ from it (copy its files into code/ when code/ holds a later version), add only what these runs need (their " +
        "baselines are in the asset ledger above, installed at their pinned versions), and change nothing of the method the selection on dev rests on. " +
        `Then give every core run's command (${core.map((x) => x.name).join(", ")}), as for a round; \`reuse\` and \`diagnostics\` empty. Name in ` +
        "`affected` the runs your change affects besides these (null: every one). agentduo saves a copy of code/, which becomes the version the " +
        "confirmation runs (the files you changed are recorded and shown to its audit; not a deviation, since no test result was seen), and the " +
        "rehearsal runs them once on dev before the confirmation. "
      : rehearsal
      ? `Fix what the rehearsal found. It ran ${rehearsal.method}'s saved copy (its code in ${rehearsal.folder}/; leave that folder as it is) once on dev, ` +
        "before the confirmation, for the core runs that never ran with it in development. Start code/ from it (copy its files into code/ when code/ " +
        "holds a later version), fix only what makes these runs fail, and change nothing of the method the selection on dev rests on. Then give every " +
        `core run's command again (${core.map((x) => x.name).join(", ")}), as for a round; \`reuse\` and \`diagnostics\` empty. Name in \`affected\` the runs ` +
        "your fix affects besides those that failed (null: every one). agentduo saves a copy of code/, which becomes the version the confirmation runs " +
        "(the files you changed are recorded; not a deviation, since no test result was seen), and the rehearsal runs again for what failed and what " +
        "you affected. "
      : later
      ? (later.kind === "extended"
        ? `${fix ? "Fix the extended runs" : env ? "Mend the environment of the extended runs" : `Build the protocol's extended runs (${later.runs.join(", ")})`} on ` +
          `the confirmed method, ${later.method}: its code ran in ${later.folder}/ (leave that folder as it is). Start code/ from it (copy its files into code/ ` +
          `when code/ holds a later version), add only what the extended runs need, and give each extended run once, as one command run in code/ that takes ` +
          `{seed} and {split} and writes into {out}; seed null, subset false, \`reuse\` empty. agentduo saves a copy of code/ and runs each on the test ` +
          `seeds (${later.seeds.join(", ")}) with {split} = test once the user approves the batch; the critic sees every file that differs from ` +
          `${later.method}'s. Their values are reported beside the verdict and never change it. `
        : `${env ? "Mend the environment, then measure" : "Measure"} what ${later.id} names, which the confirmation of ${later.method} lacks:\n` +
          `${later.items.map((x) => `- ${x.run}, seed(s) ${x.seeds.join(", ")}: ${x.metric} (${x.why})`).join("\n")}\n` +
          `Start code/ from ${later.method} (its code ran in ${later.folder}/) and change only what measures it: the method, its settings and the data stay as ` +
          `they were (a change there would be a deviation). Give the runs it needs (${later.runs.join(", ")}, and the pair they are compared with when equal ` +
          `measurement conditions need it), each once, as one command run in code/ that takes {seed} and {split} and writes into {out}; seed null, subset ` +
          `false, \`reuse\` empty. agentduo runs each on seed(s) ${later.seeds.join(", ")} with {split} = test once the user approves the batch; for the ` +
          "metrics it names, its values replace the confirmation's for every run and seed it measured, and the verdict is computed again from them. ")
      : r
      ? `${fix ? "Fix the code" : env ? "Mend the environment" : p.seedFailure ? "Fix where the seed is lost" : `Build ${r.version} in code/ (as ${form})`}, then give the ` +
        `round's commands: each core run of the protocol once (${core.map((x) => x.name).filter((n) => !evidence.includes(n)).join(", ")}), as one command run in code/ that takes {split} and ` +
        `writes into {out}, and {seed} when its result depends on the seed; seed null, subset false. agentduo keeps every command with the round, and runs ` +
        `on the dev seeds (${devSeeds(c).join(", ")}) with {split} = dev only the decision runs (${decision.join(", ")}: what the selection reads)` +
        `${c.check_seeds?.length ? `, a promising version's again on the check seeds (${c.check_seeds.join(", ")})` : ""}, from a copy of code/ it saves (the ` +
        "copy is what ran, and what the confirmation runs again). " +
        (others.length ? `The other core runs (${others.join(", ")}) run once on dev in the rehearsal before the confirmation, then on test: write their ` +
          "commands with the same care. " : "") +
        (evidence.length ? `The evidence layer's runs (${evidence.join(", ")}) need no command now: their baselines are fetched once development ` +
          "selected a version, and you build them then. " : "") +
        (once.length ? `${once.join(", ")} ${once.length > 1 ? "do" : "does"} not depend on the seed: agentduo runs ${once.length > 1 ? "each" : "it"} once, on the first seed. ` : "") +
        (asked.length ? `The PI asks to run on dev too: ${asked.map((d) => `${d.run} (${d.why})`).join("; ")}. ` : "") +
        "To run another core run on dev this round, name it in `diagnostics` with why; otherwise leave diagnostics empty. " +
        (p.reusable.length ? `A baseline whose earlier runs still hold (${p.reusable.join(", ")}: the same command, protocol and seeds) need not run again: ` +
          "name it in `reuse` instead. " : "") +
        (p.again ? `Built again: the earlier attempt scored ${p.again.join(", ")}. Name in \`affected\` the runs of batch.runs your change affects: they run ` +
          "again; a run you leave out, whose command you did not change, keeps its earlier results (the critic sees which). null runs every one again. "
          : "`affected` is null: the round has not run yet. ")
      : `${fix ? "Fix the code" : "Mend the environment"} of the confirmation, as the user allowed: a deviation the paper states. Then give every core run of the ` +
        `protocol once (${core.map((x) => x.name).join(", ")}), as above; agentduo runs each on the test seeds (${testSeeds(c).join(", ")}) from a new saved copy, once ` +
        "the user approves the batch; `reuse` stays empty. ") +
      (later ? "" : "Development never reads test: agentduo refuses a command that names a test file of the protocol" + (tests.length ? ` (${tests.join(", ")})` : "") +
      ", and the critic reads the code for any other way in. ") + "Use the asset ledger's implementations at their versions; never write a baseline or a " +
      "metric from memory. What the code needs goes into `environment`, as before (its files in code/, a `check`, an `install`, run in the folder the " +
      "batch runs in); environment is null only when nothing beyond the language is needed.",
    json,
  ], p);
}

/** A critic's review of a development round, or audit of a confirmation. */
function developReviewPrompt(p: Parameters<typeof runReviewPrompt>[0], c: ContractBody, earlier: RunReview | undefined): string {
  const e = p.exp;
  const dev = p.kind === "dev";
  const r = p.round ?? null;
  const decision = decisionRuns(c);
  const others = coreContract(c).runs.map((x) => x.name).filter((n) => !decision.includes(n) && !(r?.diagnostics ?? []).some((d) => d.run === n));
  const diff = dev ? p.codeDiff ?? null : null;
  return render([
    ...frame("run_review", p, p.brief),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}:${e.frozen?.version}`, text: `## The protocol (frozen)\n${contractText(c)}` },
    ledgerPart(e, p.ledger ?? []),
    dev ? roundsPart(e, c) : "",
    dev && r ? `## Round ${r.n}: ${r.version}\n${r.proposal ? `Proposed: ${r.proposal.change} (why: ${r.proposal.observation}, ${r.proposal.evidence})` : "The idea as planned."}` : "",
    `## ${dev ? `Round ${r?.n}'s runs on dev` : `${p.batch.id}: ${p.kind === "extended" ? "the extended runs" : p.batch.followup ? `the follow-up ${p.batch.followup}` : "the confirmation"} on test, as approved (${p.approved})`}\n${p.runs.map(runLine).join("\n")}`,
    dev && r ? "## What ran, and what did not run again\n" + [
      `Decision runs (what the selection reads), run on dev: ${decision.join(", ")}.`,
      r.diagnostics?.length ? `Diagnostics, run on dev too: ${r.diagnostics.map((d) => `${d.run} (${d.why})`).join("; ")}.` : "",
      others.length ? `Not run in development (their commands wait for the rehearsal before the confirmation): ${others.filter((n) => !evidenceRuns(c).includes(n)).join(", ") || "none"}.` +
        (others.some((n) => evidenceRuns(c).includes(n)) ? ` The evidence layer (${others.filter((n) => evidenceRuns(c).includes(n)).join(", ")}) is fetched and built after development.` : "") : "",
      r.reused?.length ? `Reused from an earlier round, not run again: ${r.reused.join(", ")}.` : "",
      p.kept?.length ? `Kept from this round's earlier attempt (the engineer says the fix does not affect them, their commands unchanged): ${p.kept.join(", ")}.` : "",
    ].filter(Boolean).join("\n") : "",
    diff ? `## The code since your last review (${diff.from}'s copy → ${diff.to}'s)\n${diff.diff || "(no file changed)"}` : "",
    p.changed ? `## Files that differ from the confirmed method's code\n${p.changed}` : "",
    p.rehearsalFix?.length && p.rehearsalBuilt?.length
      ? `## Files changed in the rehearsal from the copy selected on dev\n${p.rehearsalFix.map((x) => `- ${x}`).join("\n")}\n` +
        `The engineer changed them before the confirmation, to build the evidence layer's ${p.rehearsalBuilt.join(", ")} (or to fix a run that failed ` +
        "in the rehearsal on dev; no test result was seen): not a deviation, but read them, and check that the decision layer's runs still run as " +
        "development selected them."
      : p.rehearsalFix?.length ? `## Files the rehearsal's fix changed from the copy selected on dev\n${p.rehearsalFix.map((x) => `- ${x}`).join("\n")}\n` +
      "The engineer changed them before the confirmation, when a run failed in the rehearsal on dev (no test result was seen): not a deviation, but read them." : "",
    !dev && p.found?.length ? `## agentduo's findings\n${p.found.map((x) => `- ${x}`).join("\n")}` : "",
    p.comparison ? `## agentduo's comparison\n${p.comparison}` : "",
    p.verdict ? `## agentduo's verdict on ${p.batch.id}: ${p.verdict.result}\n${p.verdict.reasons.map((x) => `- ${x}`).join("\n")}` : "",
    earlier ? `## Your earlier ${dev ? "round review" : "audit"} (${earlier.batch}, ${earlier.verdict})\n${earlier.findings.map((f) => `- ${f.id} [${f.severity}] ${f.issue}`).join("\n") || "(no finding)"}` : "",
    "## What to do now\n" + (dev
      ? `Review the round against the field protocol: ${diff ? "read the changes above (the rest of code/ you read in an earlier review: read it again only " +
        "where a change leads you)" : "read the code (code/)"}, the runs' logs and outputs (runs/). Is the comparison fair (the same split, ` +
        "seeds, tuning budget and measurement for the method and every baseline; a reused or kept result still the same)? Did anything from test reach " +
        "development (a file read, a statistic, a choice): that is a finding of item leakage and the round's verdict is bad, its scores unusable. " +
        "good: the round's scores can be compared; fix: a bug or an unfair comparison the engineer must fix and run again; bad: its scores cannot be used."
      : p.kind === "extended"
      ? "Review the extended runs: each command against the approved batch above and the protocol's extended runs, the copy it ran (its folder), the " +
        "logs, the outputs, and every file that differs from the confirmed method's code: only what the extended runs need may differ, never the method " +
        "the core runs measured. good: their values can be reported beside the verdict; fix: the engineer must change something and run them again; bad: " +
        "they cannot be reported. They never change the verdict."
      : p.batch.followup
      ? `Audit the follow-up ${p.batch.followup}: does it measure what it names under the confirmation's conditions (the same method, settings, data and ` +
        "seeds; the pair compared measured alike), and does every file that differs from the confirmed method's code only measure? good: its values fill " +
        "the confirmation's and agentduo's verdict above stands; fix or bad: it fills nothing, and the verdict before it stays."
      : "Audit the confirmation: read the process, not only the numbers: each command against the approved batch above, the copy it ran (its folder), " +
        "the logs, the outputs. good: the process holds and agentduo's verdict stands; fix: something must change in the code, which the user may allow " +
        "as a deviation (the paper states it, and the test results informed it); bad: the process cannot support a verdict. An audit never makes a " +
        "result supported.") +
      ` A fix or bad needs a finding of severity ${p.blocking.join(" or ")}. Each finding's evidence starts with a file of this folder, with its line when ` +
      "it has one (`code/train.py:42`, `runs/R3/stderr.log:12`): agentduo checks that the file exists.",
    json,
  ], p);
}

/**
 * A critic reads the code the PI asked about, after a round whose poor result the plan did not explain: what in the code
 * explains it, if anything (`research_run_review`: good, nothing does; fix, a fault does). It changes nothing.
 */
export function codeReadingPrompt(p: ResearchParts & {
  brief: ResearchBrief; plan: IdeaPlan; exp: Experiment; dossier: string; protocol: FieldProtocol; ledger: readonly Asset[]; round: DevRound; runs: ExpRun[]; ask: string;
  blocking: readonly string[];
  /** The round's saved copy, from the experiment's folder (null: none saved). */
  copy: string | null;
}): string {
  const e = p.exp;
  const r = p.round;
  const c = e.contracts[r.contract - 1]!;
  return render([
    ...frame("run_review", p, p.brief),
    protocolPart(p.protocol),
    folderSection(e, p.dossier),
    { key: `plan:${e.idea}`, text: `## The frozen plan of ${planIdea(e)}\n${planBodyText(frozenBody(p.plan))}` },
    { key: `contract:${e.idea}:${r.contract}`, text: `## The protocol (frozen)\n${contractText(c)}` },
    ledgerPart(e, p.ledger),
    roundsPart(e, c),
    `## Round ${r.n}: ${r.version}\n${r.proposal ? `Proposed: ${r.proposal.change} (why: ${r.proposal.observation}, ${r.proposal.evidence})` : "The idea as planned."}`,
    `## Round ${r.n}'s runs on dev\n${p.runs.map(runLine).join("\n")}`,
    `## What the PI asks you to read\n${p.ask}`,
    "## What to do now\n" +
      `The PI found round ${r.n}'s result poor, and the plan does not explain it. Read the code the round ran (${p.copy ? `its saved copy, ${p.copy}/; ` : ""}code/ ` +
      "holds it unless it changed since) where the PI points, and the runs' logs, for a fault that explains the result: the method not doing what the " +
      "plan and the round's proposal say, a setting the protocol fixes left at another value, a bug in how a run reads its data or writes its output. " +
      "You change nothing, and you judge no idea: only whether the code does what the plan says. good: nothing in the code explains the result (the " +
      "cause is in the plan or the method itself); fix: a fault does, each one a finding with its evidence; bad is not used here. A fix needs a finding of " +
      `severity ${p.blocking.join(" or ")}. Each finding's evidence starts with a file of this folder, with its line (\`code/train.py:42\`): agentduo checks ` +
      "that the file exists. The PI proposes the next round with your reading.",
    json,
  ], p);
}

/** An experiment as the evidence turns show it: its verdict, the runs it rests on, what is missing, its extended runs, deviations and follow-ups. */
function evidenceExperiment(e: Experiment, runs: readonly ExpRun[], extended: readonly ExpRun[], followups: readonly Followup[]): string {
  const v = e.verdict;
  const c = e.contracts[(e.method?.contract ?? e.frozen?.version ?? e.contracts.length) - 1];
  return [
    `### ${e.idea}${e.flow ? "" : " (the older flow: contract, pilot, full batch)"}`,
    v ? `Verdict: ${v.result}${v.pilot ? " (on the pilot)" : ""} (${v.batch}${v.fills?.length ? `, filled by ${v.fills.map((f) => `${f.batch}: ${f.metrics.join(", ")}`).join("; ")}` : ""})\n${v.reasons.map((x) => `- ${x}`).join("\n")}`
      : `No verdict${e.ended ? `: ${e.ended}` : ""}.`,
    e.verdicts?.length ? `Verdicts before: ${e.verdicts.map((x) => `${x.result} (${x.batch})`).join(", ")}` : "",
    e.method ? `Method: ${e.method.version} (round ${e.method.round}), protocol version ${e.method.contract}.` : "",
    c ? `Its protocol's metrics: ${c.metrics.map((k) => k.key).join(", ")}; core runs: ${c.runs.filter((r) => (r.tier ?? "core") === "core").map((r) => r.name).join(", ")}; test seeds 1–${c.seeds}.` : "",
    runs.length ? `The core test runs its verdict rests on:\n${runs.map(runLine).join("\n")}` : "",
    e.missing?.length ? `Measurements missing (agentduo's): ${e.missing.map((x) => `${x.run} seed ${x.seed}: ${x.metric}`).join("; ")}` : "",
    extended.length ? `Its extended runs (reported beside the verdict, never settling a comparison):\n${extended.map(runLine).join("\n")}` : "",
    e.extendedNote ? `Its extended runs give no values: ${e.extendedNote}` : "",
    followups.length ? `Follow-ups: ${followups.map((f) => `${f.id} ${f.state}${f.outcome ? ` (${f.outcome})` : ""}`).join("; ")}` : "",
  ].filter(Boolean).join("\n");
}

export interface EvidenceTurn extends ResearchParts {
  brief: ResearchBrief;
  dossier: string;
  experiments: ReadonlyArray<{ exp: Experiment; runs: ExpRun[]; extended: ExpRun[] }>;
  followups: readonly Followup[];
  deviations: readonly Deviation[];
  exposures: readonly Exposure[];
  /** The comparisons to assess now. */
  asked: readonly string[];
  last: EvidenceVersion | null;
}

const experimentsPart = (p: EvidenceTurn): string =>
  `## The experiments\n${p.experiments.map((x) => evidenceExperiment(x.exp, x.runs, x.extended, p.followups.filter((f) => f.idea === x.exp.idea))).join("\n\n")}` +
  (p.deviations.length ? `\n\n## Deviations\n${p.deviations.map((d) => `- ${d.id} (${d.idea}): ${d.text}`).join("\n")}` : "") +
  (p.exposures.length ? `\n\n## Test information that reached development\n${p.exposures.map((x) => `- ${x.id} (${x.idea}, ${x.by}): ${x.what}`).join("\n")}` : "");

/** The PI answers each comparison of the brief from the audited core results, or names what is missing. */
export function evidencePrompt(p: EvidenceTurn & { owed: EvidenceCheck["issues"]; reason: EvidenceVersion["reason"] }): string {
  const qs = (p.brief.comparisons ?? []).filter((q) => p.asked.includes(q.id));
  return render([
    ...frame("evidence", p, p.brief),
    `## Your folder\nYou run in the experiments' folder of the dossier (${posix(p.dossier)}/experiments/): each experiment's folder (I1/) holds eval/, code/, runs/.`,
    experimentsPart(p),
    p.last ? `## Your last version (v${p.last.version})\n${p.last.entries.map((x) => `- ${x.comparison}: ${x.status}${x.result ? ` (${x.result})` : ""}; ${x.text}`).join("\n")}` : "",
    p.owed.length ? `## The critic's check of v${p.last?.version}: revise\n${p.owed.map((x) => `- ${x.id} [${x.severity}] ${x.comparison}: ${x.issue} (${x.evidence})`).join("\n")}\n` +
      "Answer each in `answers` (issue: its id): what you changed, or why not." : "",
    "## What to do now\n" +
      `${p.reason === "followup" ? "Follow-ups ended since your last version: assess again" : p.reason === "check" ? "Assess again" : "Answer"} each of these comparisons of the brief:\n` +
      `${qs.map((q) => `- ${q.id}: ${q.question} — the least evidence: ${q.evidence}`).join("\n")}\n` +
      "answered: audited core test runs of an experiment's confirmation settle it; name the experiments and the runs (R…) it rests on, and give the " +
      "values in text with the protocol version. agentduo states the result from the experiments' verdicts (supported, refuted or inconclusive: all " +
      "three are reportable). missing: a measurement it needs is missing and can be taken (a metric not written, a seed lost): name each (experiment, " +
      "core run, test seeds, metric, why); agentduo asks the user to approve the batch that measures it and audits it, then you assess the comparison " +
      "again. open: it cannot be answered (no experiment tested it, the user left it out, a measurement cannot be had, a follow-up was closed): say " +
      "what stays unanswered. Never answer from development (dev:) values or extended runs, and never ask to improve a score: a sound negative result " +
      "is a result.",
    json,
  ], p);
}

/** A critic checks the PI's entries against the artifacts. */
export function evidenceCheckPrompt(p: EvidenceTurn & { version: EvidenceVersion; blocking: readonly string[] }): string {
  const shown = p.version.entries.filter((x) => p.version.reassessed.includes(x.comparison));
  return render([
    ...frame("evidence_check", p, p.brief),
    `## Your folder\nYou run in the experiments' folder of the dossier (${posix(p.dossier)}/experiments/): each experiment's folder (I1/) holds eval/, code/, runs/.`,
    experimentsPart(p),
    `## The PI's evidence, v${p.version.version} (the comparisons to check)\n` +
      `${shown.map((x) => `- ${x.comparison}: ${x.status}${x.result ? ` (agentduo: ${x.result})` : ""}; experiments ${x.experiments.join(", ") || "none"}; runs ${x.runs.join(", ") || "none"}\n  ${x.text}` +
        `${x.missing.map((m) => `\n  - missing: ${m.experiment} ${m.run}, seeds ${m.seeds.join(", ")}: ${m.metric} (${m.why})`).join("")}`).join("\n")}` +
      (p.version.answers.length ? `\nIts answers to your last check: ${p.version.answers.map((a) => `${a.issue}: ${a.answer}`).join("; ")}` : ""),
    "## What to do now\nCheck each entry against the artifacts: do its runs hold the values it gives (runs/R…/metrics.json, outputs/), are they the " +
      "audited core runs on test, does the answer follow from them and from the protocol's rule, is a measurement it relies on missing or invalid, is " +
      "a missing measurement really needed? agree: every entry stands; revise: an entry must change, with an issue of severity " +
      `${p.blocking.join(" or ")}. Each issue names its comparison and its evidence (a run, or a file of this folder).`,
    json,
  ], p);
}
