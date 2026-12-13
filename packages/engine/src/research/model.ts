// What a research run holds (docs/superpowers/specs/2026-11-20-agentduo-research-design.md): the brief, the two ledgers
// of evidence (sources and statements), the topics, gaps, ideas, rankings and plans, and the user's decisions. Types
// only, no Node: the ledgers, the board, the ranking and the dossier are pure functions of it.
import type { Rubric, RubricId } from "./paper/rubrics.js";
import type { UsageByCli } from "../events.js";
import type { ClarificationEntry } from "../clarification/clarification.js";
import type { Attachment } from "../inputs/attachment-types.js";
import type { MemberSession } from "../team/state.js";
import type { RunBudget } from "../workflow/state.js";
import type { RoundLimit } from "./config.js";
import type { RevisionAnswer } from "./revisions.js";
import type { CrewProfiles } from "../crew/profiles.js";

export type ResearchPhase = "BRIEF" | "SURVEY" | "GAPS" | "IDEAS" | "PLAN" | "DOSSIER" | "EXPERIMENTS" | "PAPER" | "DONE" | "ABORTED";
/** `reviewer`: an outside reader of the finished paper (the simulated conference review), never told of the run. */
export type ResearchRole = "advisor" | "pi" | "scout" | "critic" | "engineer" | "reviewer";
export type Cli = "codex" | "claude";
export type Resolver = "arxiv" | "crossref" | "openalex";

export interface Criterion {
  id: string;
  criterion: string;
}

/** A part of the answer the experiments must settle, and the least evidence that settles it: Q1, Q2… within a brief. */
export interface BriefComparison {
  id: string;
  question: string;
  evidence: string;
}

/** What the advisor understood the user wants to know, by version. */
export interface ResearchBrief {
  version: number;
  /** The user asked for changes instead of approving it. */
  declined?: boolean;
  title: string;
  question: string;
  scope: string[];
  out_of_scope: string[];
  /** Sources the user named or attached (identifiers, titles, file names). */
  seeds: string[];
  /** Survey the seeds only, and search nothing. */
  seeds_only: boolean;
  /** What counts as evidence for this question. */
  evidence: string;
  /** What the study should contribute: the answer the paper would give (absent in an older run's brief). */
  contribution?: string;
  /** The comparisons the experiments must make to answer the question (absent in an older run's brief). */
  comparisons?: BriefComparison[];
  /** How to choose between ideas. */
  criteria: Criterion[];
  /** Works after this date (YYYY-MM-DD) are not prior art; null: none. */
  cutoff: string | null;
  notes: string | null;
}

// ------------------------------------------------------------------ sources

export interface Ident {
  kind: "arxiv" | "doi" | "url";
  /** arXiv: the id without its version; DOI: lower case, without a prefix; URL: as written. */
  value: string;
}

/** A work as a bibliographic service records it. */
export interface WorkRecord {
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  abstract: string | null;
}

export type SourceStatus = "verified" | "mismatch" | "not_found" | "unchecked";

export interface SourceCheck {
  status: SourceStatus;
  resolver: Resolver | null;
  canonical: WorkRecord | null;
  /** When it was last looked up; null: never. */
  at: string | null;
  note: string | null;
}

export interface Source {
  /** "S12": agentduo's. */
  id: string;
  ident: Ident;
  /** What the agent wrote about it. */
  claimed: { title: string; authors: string[]; year: number | null };
  addedBy: string;
  check: SourceCheck;
}

// ------------------------------------------------------------------ statements

export interface ClaimSource {
  source: string;
  /** The words of the source the statement rests on, as quoted; null: none given. */
  quote: string | null;
  /** Where in the source (a section, a page, a table). */
  where: string | null;
  /** The quote is in the source's abstract; null: not looked for (no quote, or no abstract). */
  inAbstract: boolean | null;
}

export type SupportVerdict = "supported" | "partly" | "unsupported" | "unchecked";
export type Basis = "full_text" | "abstract" | "none";

export interface ClaimCheck {
  status: SupportVerdict;
  basis: Basis;
  by: string | null;
  /** The critic runs on its author's CLI. */
  sameCli: boolean;
  note: string | null;
}

export interface Claim {
  /** "C31": agentduo's. */
  id: string;
  kind: "reported" | "inference";
  text: string;
  sources: ClaimSource[];
  /** An inference: the statements it rests on. */
  restsOn: string[];
  by: string;
  /** Where it was made: "survey:T2", "gap:G3", "idea:I4", "plan:I4". */
  in: string;
  /** What agentduo's own check found wrong; empty: nothing. */
  mechanical: string[];
  check: ClaimCheck;
  withdrawn: boolean;
  /** Its author had its one turn to fix it. */
  fixTurn: boolean;
}

// ------------------------------------------------------------------ topics, gaps, ideas, plans

export interface Topic {
  /** "T1". */
  id: string;
  title: string;
  questions: string[];
  scout: string;
  /** The gap this topic surveys again (an unclear gap); null: one of the PI's topics. */
  gap: string | null;
  status: "open" | "surveyed";
  summary: string | null;
  queries: string[];
  /** A topic of phase 3: the literature a simulated review asked for (its work item and the feedback it answers). */
  review?: { work: string; feedback: string[] };
}

export type GapKind = "limitation" | "unexplored" | "contradiction" | "evaluation";

export interface Gap {
  /** "G2". */
  id: string;
  statement: string;
  kind: GapKind;
  /** The nearest works (source ids). */
  nearest: string[];
  whyOpen: string;
  /** The statements it rests on. */
  restsOn: string[];
  by: string;
  check: { verdict: "open" | "closed" | "unclear"; counter: string[]; by: string; sameCli: boolean; note: string | null } | null;
  /** It was surveyed again because it was unclear. */
  resurveyed: boolean;
  /** After that survey, a critic checked it again. */
  rechecked?: boolean;
}

export interface Idea {
  /** "I3". */
  id: string;
  gap: string | null;
  title: string;
  hypothesis: string;
  prediction: string;
  approach: string;
  nearest: Array<{ source: string; difference: string }>;
  /** What the user reads when choosing (at most 600 characters). */
  pitch: string;
  by: string;
  round: number;
  origin: "team" | "user";
  novelty: { verdict: "novel" | "incremental" | "known"; closest: string[]; note: string | null; by: string; sameCli: boolean } | null;
  duplicateOf: string | null;
}

/** One critic's ranking of the ideas, best first. */
export interface Ranking {
  by: string;
  cli: Cli;
  /** The order the ideas were shown in was reversed. */
  reversed: boolean;
  order: string[];
  /** Score per idea and criterion (1 to 5). */
  scores: Record<string, Record<string, number>>;
  notes: Record<string, string>;
}

/** A contested pair judged once more by one critic, reading the other's reasons. */
export interface Duel {
  pair: [string, string];
  by: string;
  winner: string;
  reason: string;
}

export interface PlanBody {
  hypothesis: string;
  predictions: string[];
  /** What result would support the hypothesis. */
  supports: string;
  /** What result would refute it. */
  refutes: string;
  baselines: string[];
  data: string[];
  metrics: string[];
  ablations: string[];
  threats: string[];
  steps: string[];
  compute: string;
  risks: string[];
}

export type IssueSeverity = "critical" | "high" | "medium" | "low";

export interface PlanIssue {
  id: string;
  severity: IssueSeverity;
  kind: "validity" | "baseline" | "feasibility" | "scope";
  issue: string;
  /** The plan's parts it is about (absent in an older run). */
  parts?: string[];
  /** An issue the critique before raised too: why the PI's answer does not settle it. */
  unsettled?: string | null;
  /** A new blocking issue on parts the revision left alone: why the critic did not raise it before. */
  late?: string | null;
}

export interface Critique {
  version: number;
  by: string;
  sameCli: boolean;
  verdict: "pass" | "revise";
  issues: PlanIssue[];
}

export interface IdeaPlan {
  idea: string;
  versions: PlanBody[];
  /** The PI's answers to the critique each version follows (by version, from 1), with the parts each changed; absent in a plan of no revision. */
  answers?: RevisionAnswer[][];
  critiques: Critique[];
  /** dropped: you stopped its planning (drop_plans, confirmed), at `dropped`: it is planned no further and goes on to no experiment. */
  status: "drafting" | "frozen" | "contested" | "dropped";
  frozen: { version: number; at: string; digest: string } | null;
  /** When you dropped it, and how many versions it had then. */
  dropped?: { version: number; at: string } | null;
  /** The versions it may reach, as you answered for it when it was contested (absent: research.limits.max_plan_rounds). */
  allowed?: RoundLimit;
  /** The version you were last asked about while it was contested (absent: not asked; a new version asks again). */
  asked?: number;
  /** Your words for its next version, given with the answer that sent it back to the PI (null once that version is written). */
  note?: string | null;
  /** The ledger's statements the PI's last version gave again word for word, which agentduo kept under their ids (`addClaims`'s `reuse`); absent or null: none. */
  repeated?: string[] | null;
}

/** A decision of the user's, for the dossier and the report. */
export interface Decision {
  kind: "brief" | "ideas" | "dossier" | "plans" | "drop_plans" | "contracts" | "fixes" | "develop" | "gate" | "run_setup" | "batch" | "paper_setup" | "deviation" | "autopilot"
    | "revision";
  at: string;
  text: string;
  /** Taken by the autopilot, by its rules, on the user's behalf (absent: the user's own). */
  by?: "autopilot";
}

export interface MemberInfo {
  name: string;
  role: ResearchRole;
  cli: Cli;
  model: string | null;
}

// ------------------------------------------------------------------ the run

/** A line of the conversation with the advisor. */
export interface ResearchMessage {
  seq: number;
  at: string;
  from: "user" | "advisor";
  text: string;
  /** The files the user attached to it: the run's own copies, which every member is given. */
  attachments?: Attachment[];
}

/**
 * What the run waits for from the user: an approval, the contested plans or contracts, the experiments stopped at the fix
 * limit, a gate, a batch, a batch's outputs, the advisor's questions, the autopilot's form, or whether the SSH key to its
 * server is set up.
 */
export interface ResearchWaiting {
  kind: "brief" | "ideas" | "dossier" | "plans" | "drop_plans" | "contracts" | "fixes" | "develop" | "questions" | "gate" | "run_setup" | "batch" | "upload" | "paper_setup"
    | "autopilot" | "ssh_key" | "revision" | "revision_owner" | "correction";
  requestId: string;
  /** What it is about: a batch (B3) for `batch` and `upload`, the stage a gate leads to ("2", "3"). */
  subject?: string;
}

export interface ResearchUsage {
  calls: number;
  unpricedCalls: number;
  costUsd: number;
  tokens: number;
  /** Seconds of agent work (waiting for the user left out), for the budget's minutes. */
  workSec: number;
  byMember: Record<string, { calls: number; costUsd: number; tokens: number }>;
  /** By CLI; absent in older runs (one resumed since counts its calls from then on). */
  byCli?: UsageByCli;
}

/** One member call of the run (a job), as the screens and the final report show it (packages/engine/src/research/jobs.ts). */
export interface ResearchJobRecord {
  /** The call's id, its logs' prefix: 047-plan-pi-I1. */
  id: string;
  /** survey, plan, advisor… */
  kind: string;
  member: string;
  cli: Cli;
  /** The model the member is configured with, until the CLI names the one it runs (null: the CLI's default). */
  model: string | null;
  unit: string | null;
  /** What it was asked to do, in a line of agentduo's. */
  title: string;
  state: "running" | "done" | "failed" | "stopped";
  startedAt: string;
  endedAt: string | null;
  /** The attempt it is on (or ended on), of `maxAttempts` (null: not known yet). */
  attempt: number;
  maxAttempts: number | null;
  /** Why each attempt after the first was made. */
  retries: Array<{ attempt: number; reason: string }>;
  /** Why it failed or stopped (a line). */
  error: string | null;
  /** What came of it, in a line of agentduo's (null: nothing yet, or it failed). */
  result: string | null;
  tokens: number;
  /** What the CLI reported it cost (null: Codex, which reports none). */
  costUsd: number | null;
  /** Searches of the web, pages fetched and files read in its turn. */
  searches: number;
  fetches: number;
  reads: number;
}

/** The final report, written by the advisor after the dossier is signed (REPORT.md). */
export interface ResearchReport {
  /** The advisor's text (null: its turn failed, so the report holds agentduo's numbers only). */
  text: string | null;
  /** Why the advisor's text is missing. */
  missing: string | null;
  at: string;
}

// ------------------------------------------------------------------ phase 2: experiments (2026-11-25-agentduo-research-experiments-paper-design.md)

/** Where a batch runs: this machine, somewhere the user runs it, or a server agentduo reaches over SSH (the autopilot's). */
export type RunPlace = "local" | "elsewhere" | "remote";
export type Handover = "each" | "together";

/** A server agentduo runs batches on over SSH (key login only): its host, the folder there, what prepares each run. */
export interface RemoteHost {
  /** An ssh host: a name of ~/.ssh/config, or user@host. */
  host: string;
  /** The folder there that holds every research run's copy (relative to the home folder, or absolute). */
  dir: string;
  /** A command each run starts with (conda activate exp; source venv/bin/activate); null: none. */
  setup: string | null;
}

/**
 * The autopilot (design: 2026-12-01-agentduo-research-autopilot-design.md): turned on at the gate to phase 2, it answers
 * every later stop by agentduo's rules, through the same path the user's answers take, until the paper is written. It
 * never raises a limit, never grants a deviation and never deletes anything; a limit reached or a job that keeps failing
 * hands the run back to the user (`held`).
 */
export interface Autopilot {
  on: boolean;
  /** When the user turned it on (the form). */
  at: string;
  /** Where every batch runs: this machine, or the server. */
  place: "local" | "remote";
  remote: RemoteHost | null;
  /** Hours of runs in all (on this machine or the server). */
  hours: number;
  /** A run is stopped after this long (null: the run setup's). */
  runMinutes: number | null;
  /** Runs at once (null: research.limits.max_parallel_runs). */
  parallel: number | null;
  /** The budget for the rest of the run, on top of what it used when the form was answered (null: no such limit). */
  budget: { tokens: number | null; cost: number | null };
  /** What the user said of the paper (its language, length, template), for the advisor's paper setup. */
  paper: string;
  /** Times a job that failed twice was started again by the autopilot (at most 3). */
  retries: number;
  /** Why it handed the run back to the user (a limit, a job that kept failing, Esc); null: it drives. */
  held: string | null;
  /** When agentduo last found the server ready (logged in with the key, rsync and timeout there); null: not yet. */
  checked: string | null;
  /**
   * The user said `ssh <host>` logs in from here without a password (the SSH key question, after the form): agentduo then
   * checks it. False: not said yet, or a check found otherwise; until the check passes the autopilot drives nothing.
   */
  keyReady: boolean;
  /** What the last check of the server found wrong (shown with the SSH guide); null: none. */
  serverProblem: string | null;
  /** The SSH guide was shown: the question then offers to check again, to run on this machine, or to turn the autopilot off. */
  guided: boolean;
  /**
   * Who approves a simulated review's revision plan: you, or the autopilot (Approve all). null: not asked yet (asked once
   * the form and the SSH key are settled, when the team has a reviewer); absent: an older autopilot, which leaves it to you.
   */
  revisions?: "user" | "autopilot" | null;
}

/** How and where the experiments run, as the advisor wrote it and the user approved it (by version). */
export interface RunSetup {
  version: number;
  /** The user asked for changes instead of approving it. */
  declined?: boolean;
  /** This machine: its hardware (null when no experiment's run is on it), the environment to run in, notes. */
  local: { hardware: string | null; environment: string; notes: string | null };
  /** Somewhere the user runs things themselves; kind "none": nowhere. */
  elsewhere: { kind: "none" | "colab" | "server" | "cluster"; how: string | null; hardware: string | null };
  /** The server batches run on over SSH (the autopilot's; absent: none). */
  remote?: RemoteHost;
  /** Per idea: where its pilot and full batches run by default, and the form of its code. */
  ideas: Array<{ idea: string; pilot: RunPlace; full: RunPlace; form: "scripts" | "notebook" | "slurm" }>;
  /**
   * How batches run elsewhere reach the user: each on its own, or together (every experiment's pilots at once, then
   * every full batch, with one runbook and one request for their outputs). An older setup has none: each.
   */
  handover?: Handover;
  /** Where the data comes from and where it goes. */
  data: string;
  /** A run on this machine is stopped after this long (null: never, the user set no limit). */
  max_run_minutes: number | null;
  /** Hours of runs on this machine in all (null: research.limits.max_compute_hours). */
  max_compute_hours: number | null;
  /** Runs at once on the server (the autopilot's form; absent or null: none runs there). */
  parallel?: number | null;
  notes: string | null;
}

export interface MetricDef {
  /** Its key in metrics.json. */
  key: string;
  description: string;
  better: "higher" | "lower";
  /** The reference implementation it is computed with, or the test against one (absent or null in the older flow). */
  reference?: string | null;
}

export interface RequiredRun {
  /** A name the batches use (baseline, idea, idea-no-swap). */
  name: string;
  kind: "baseline" | "idea" | "ablation";
  purpose: string;
  /** core: settles the prediction (every run the rule names); extended: run after the verdict (absent in the older flow: core). */
  tier?: "core" | "extended";
  /**
   * false: its result does not depend on the seed (fixed settings, a search done once): it runs once, on the first seed,
   * and its values count for every seed. Absent or null (an older contract): it depends on the seed. A run of kind idea always does.
   */
  per_seed?: boolean | null;
  /** It measures time or memory: no other run runs at its place while it runs (absent or null: it may share). */
  alone?: boolean | null;
  /**
   * true: a core run of the evidence layer (it reports beside the verdict: an external method, a reproduction, a
   * resource measurement no rule names). Its baseline is fetched, and its command written, only once development
   * selected a version, before the confirmation. Absent or null: the decision layer. Every extended run is evidence too.
   */
  evidence?: boolean | null;
}

/** A comparison of the approved brief an experiment settles, mapped to its core runs and metrics. */
export interface ComparisonMap {
  /** The brief's comparison (Q1…). */
  brief: string;
  runs: string[];
  metrics: string[];
  how: string;
}

/** A dataset of the evaluation protocol, with its dev/test split (files relative to the experiment's folder). */
export interface DatasetSpec {
  name: string;
  source: string;
  version: string;
  license: string;
  needs: string;
  dev: string[];
  test: string[];
}

/** Where a baseline run's implementation comes from, and the published number it must reproduce. */
export interface BaselineSpec {
  run: string;
  source: string;
  version: string;
  reproduces: string | null;
}

/** What development follows: a metric, how it aggregates across the datasets, the smallest meaningful gain. */
export interface PrimarySpec {
  metric: string;
  across: string;
  min_gain: number;
}

/** `of`'s metric (aggregated over seeds) compared with `value`, or with `vs`'s same metric plus `margin`. */
export interface RuleClause {
  of: string;
  metric: string;
  op: "<" | "<=" | ">" | ">=";
  value: number | null;
  vs: string | null;
  margin: number | null;
}

/** What an experiment is held to, fixed before any result: the PI's, checked by a critic, frozen with its evaluator. */
export interface ContractBody {
  metrics: MetricDef[];
  runs: RequiredRun[];
  /** Runs of each required run in the full batch (one per seed). */
  seeds: number;
  aggregate: "mean" | "median";
  /** Every clause holds: supported. */
  supports: RuleClause[];
  /** Every clause holds: refuted. */
  refutes: RuleClause[];
  /** The evaluator: its command (run in the frozen copy of eval/; {outputs}, {metrics}), and two output folders of eval/. */
  eval: { command: string; sample: string; wrong: string };
  notes: string | null;
  // The evaluation protocol of the develop flow (docs/superpowers/specs/2026-12-07-agentduo-research-develop-confirm-design.md);
  // absent or empty in the older flow.
  comparisons?: ComparisonMap[];
  datasets?: DatasetSpec[];
  baselines?: BaselineSpec[];
  primary?: PrimarySpec | null;
  /** Secondary constraints a candidate must meet on dev and test. */
  constraints?: RuleClause[];
  /** The seeds of every development round, shared by the method and the baselines. */
  dev_seeds?: number[];
  /** More paired dev seeds a promising candidate runs on before it is selected. */
  check_seeds?: number[];
  tuning?: string;
}

export type ContractIssueKind = "rule" | "metric" | "evaluator" | "runs" | "other" | "comparison" | "data" | "baseline";

export interface ContractCheck {
  version: number;
  by: string;
  sameCli: boolean;
  verdict: "pass" | "revise";
  issues: Array<{
    id: string; severity: IssueSeverity; kind: ContractIssueKind; issue: string;
    /** The field protocol's item it rests on (absent in an older run). */
    protocol?: string | null;
    /** As a plan's issue (absent in an older run). */
    parts?: string[]; unsettled?: string | null; late?: string | null;
  }>;
}

export interface RunFinding {
  id: string;
  severity: IssueSeverity;
  /** The field protocol's item it rests on (absent in an older run). */
  protocol?: string | null;
  issue: string;
  /** A file of the experiment (path[:line], relative to its folder) or a log line. */
  evidence: string;
}

/** A critic's review of a batch: of a pilot (go on?) or an audit of the full batch (is the process sound?). */
export interface RunReview {
  /**
   * Of a pilot, a full batch (audit), an asset batch (assets: the protocol's data, baselines and metrics), a development
   * round (dev), a confirmation (confirm: an audit of the core runs on test, or of a follow-up), the extended runs (extended).
   */
  kind: "pilot" | "audit" | "assets" | "dev" | "confirm" | "extended";
  batch: string;
  by: string;
  sameCli: boolean;
  verdict: "good" | "fix" | "bad";
  findings: RunFinding[];
  note: string | null;
  at: string;
  /** The engineer's answers to its findings, once its fix was proposed. */
  answered?: Array<{ finding: string; answer: string }>;
}

export type VerdictResult = "supported" | "refuted" | "inconclusive";

/** agentduo's verdict on an experiment: the contract's rule applied to the runs' metrics. */
export interface Verdict {
  result: VerdictResult;
  reasons: string[];
  /** Taken on the pilot (the experiment stopped there). */
  pilot: boolean;
  batch: string | null;
  at: string;
  /**
   * Later batches that filled measurements `batch` lacked (a follow-up of the evidence): for each metric they name, their
   * values replace the earlier ones for every run and seed they measured, so each measurement counts once.
   */
  fills?: Array<{ batch: string; metrics: string[] }>;
  /**
   * Why it is exploratory: the held-out observations it rests on were seen before (exposures, by id), and no fresh,
   * disjoint ones confirmed it (absent: an independent result).
   */
  exploratory?: string;
}

/** A core measurement a confirmation lacks: its run, seed and metric. */
export interface MissingMeasure {
  run: string;
  seed: number;
  metric: string;
}

/**
 * Where an experiment stands. An older experiment (no `flow`): contract, check, eval, code (its pilot), pilot_review,
 * full, audit, done. One of the develop flow (2026-12-07-agentduo-research-develop-confirm-design.md): contract, check,
 * eval, assets, asset_review, develop, confirm, confirm_review, extended, done.
 */
export type ExperimentStep =
  | "contract" | "check" | "eval" | "code" | "pilot" | "pilot_review" | "full" | "audit" | "done"
  | "assets" | "asset_review" | "develop" | "confirm" | "confirm_review" | "extended" | "extended_review";

/** An asset of the ledger (A3): a dataset, a baseline, a metric's implementation or a library, as an asset batch found it. */
export interface Asset {
  /** A3: agentduo's. */
  id: string;
  idea: string;
  kind: "dataset" | "baseline" | "metric" | "library";
  name: string;
  source: string;
  /** As the engineer pinned it. */
  version: string;
  /** As the asset batch found it (null: no run's assets.json gave it). */
  found: string | null;
  homemade: boolean;
  /** Its files, relative to the experiment's folder, with their SHA-256 as found. */
  files: Array<{ path: string; sha256: string }>;
  checks: Array<{ check: string; passed: boolean; detail: string }>;
  /** The asset batch that found it, and the contract (protocol) version it was checked for. */
  batch: string;
  contract: number;
}

/** The PI's proposal of a development round (`research_dev_proposal`): the version, and why its change is worth running. */
export interface DevProposal {
  version: string;
  /** What the last round's paired measurements showed, and which errors remain. */
  analysis: string;
  /** The observation that motivates the change (a run, a log, an error case), and where it is. */
  observation: string;
  evidence: string;
  change: string;
  /** What measurement would show whether the change helped. */
  measure: string;
  /** A larger change of the method, as you asked (Change direction). */
  direction: boolean;
  /** Core runs outside the decision runs it asks to run on dev too, each with why (absent: none). */
  diagnostics?: Diagnostic[];
}

/** A core run outside the decision runs that a development round runs too, and why (the PI's or the engineer's). */
export interface Diagnostic {
  run: string;
  why: string;
}

/** A command of the engineer's for one core run: agentduo fills in {seed}, {split} and {out} for each run of it. */
export interface RunTemplate {
  name: string;
  kind: "baseline" | "idea" | "ablation";
  purpose: string;
  template: string;
  minutes: number | null;
}

/**
 * A critic's reading of the code that the PI asked for after a poor round the plan did not explain: what in the code
 * explains it, if anything. The PI's next proposal reads it.
 */
export interface CodeReading {
  /** The closed round whose result it is about. */
  round: number;
  /** What the PI asked to be read, and why. */
  ask: string;
  by: string;
  sameCli: boolean;
  /** good: nothing in the code explains the result; fix: a fault does (its findings). */
  verdict: "good" | "fix" | "bad";
  findings: RunFinding[];
  note: string | null;
  at: string;
}

/** A development round: a version of the method, built by the engineer and run on dev beside the baselines. */
export interface DevRound {
  n: number;
  version: string;
  /** The PI's proposal (null: round 1, the idea as planned). */
  proposal: DevProposal | null;
  /** The protocol (contract) version it runs under. */
  contract: number;
  /** proposed: its engineer builds it; running: its batches run; review: a critic reviews it; closed. */
  state: "proposed" | "running" | "review" | "closed";
  /** Its batches, in order: a first pass, a check pass on the check seeds, those of a fix. */
  batches: string[];
  /** accepted: its review passed it; rejected: its review found its scores unusable (a leak, a broken comparison). */
  outcome: "accepted" | "rejected" | null;
  /** The saved copy its scores came from (its last batch's). */
  copy: SavedCopy | null;
  /** On dev, each run's metrics aggregated over `seeds`, the seeds its candidate was measured on. */
  values: Record<string, Record<string, number>> | null;
  seeds: number[];
  /** 2: the dev target met; 1: the constraints hold; 0: neither (null: not accepted). */
  cls: number | null;
  /** Its paired gain over the incumbent in the primary metric, in its better direction (null: none to compare). */
  gain: number | null;
  /** It replaced the incumbent (a higher class, or a gain of at least min_gain): patience starts again. */
  improved: boolean;
  /** What agentduo found, in a line, for DEVELOPMENT.md and the PI's next proposal. */
  note: string | null;
  at: string;
  /**
   * Core baselines it did not run: their measures come from the latest earlier batch under the same protocol that scored
   * them with the same command (an accepted round's, or an earlier attempt of this one).
   */
  reused?: string[];
  /**
   * The engineer's command for every core run it gave in its last build (absent in an older run: its runs' own). A
   * development batch runs the decision runs and the diagnostics only; the others wait for the rehearsal and the confirmation.
   */
  templates?: RunTemplate[];
  /** The core runs outside the decision runs it runs on dev too, each with why (absent: none). */
  diagnostics?: Diagnostic[];
  /** It measures again, under a revised protocol, the version selected before the revision (that round's number): agentduo's, no engineer turn. */
  remeasure?: number;
}

/** A copy of an experiment's code/ in the run's store, by its digest: what a development batch or a confirmation ran. */
export interface SavedCopy {
  digest: string;
  /** Its folder (absolute, in the run's store). */
  path: string;
  /** Each file (relative to code/) with its SHA-256, checked where the copy runs. */
  files: Array<{ path: string; sha256: string }>;
}

/** Test information that reached development (a leak a review found, a correction informed by test results). */
export interface Exposure {
  /** X2: agentduo's. */
  id: string;
  idea: string;
  /** The held-out files it concerns, by their SHA-256: any experiment on the same observations sees it. */
  files: Array<{ path: string; sha256: string }>;
  what: string;
  /** Who found it: a critic's review (its batch), or a deviation you granted after test results. */
  by: string;
  at: string;
}

/** An asset as the engineer proposed it with an asset batch (`research_assets`). */
export interface AssetPlan {
  name: string;
  kind: Asset["kind"];
  source: string;
  version: string;
  homemade: boolean;
  checks: string;
}

export interface Experiment {
  idea: string;
  /** develop: the protocol, its assets, development on dev, confirmation on test. Absent: an older experiment's contract, pilot, full batch. */
  flow?: "develop";
  /** Its folder, relative to the workspace (research/<slug>/experiments/I1). */
  dir: string;
  engineer: string;
  step: ExperimentStep;
  contracts: ContractBody[];
  /** The PI's answers to the check each contract version follows (by version, from 1), with the parts each changed. */
  answers?: RevisionAnswer[][];
  /** The files of eval/ each contract version changed from the one before (by version, from 1; absent in an older run). */
  evalChanges?: string[][];
  /** Those changes line by line, for the critic's check (by version, from 1). */
  evalDiffs?: string[];
  checks: ContractCheck[];
  /** Why the evaluator check failed, for the PI's next turn (null: it did not). */
  evalFailure: string | null;
  /**
   * Frozen: the contract and its evaluator; in the develop flow, after its assets, with their ids and the files whose
   * SHA-256 every later batch checks where it runs.
   */
  frozen: { version: number; at: string; digest: string; evalDigest: string; assets?: string[]; sums?: Array<{ path: string; sha256: string }> } | null;
  fixRounds: number;
  /** The batch its step works on (null: none proposed yet in this step). */
  batch: string | null;
  /** agentduo warned that eval/ changed after the freeze. */
  evalEdited?: boolean;
  reviews: RunReview[];
  verdict: Verdict | null;
  /** Why it ended before a verdict on a full batch (a contested contract, the fix limit, a skipped batch). */
  ended: string | null;
  /** The engineer's notes of its last turn. */
  notes: string | null;
  /** What you asked to change instead of approving its last batch, for the next turn of its author. */
  asked?: string | null;
  /**
   * Why its last batch's environment step failed (the install, or the check after it), with the steps' logs, for its
   * engineer's next turn (null once that turn proposed a batch again).
   */
  envFailure?: string | null;
  /** Its batches in a row whose environment could not be readied (none since one was ready, or the autopilot handed the run back). */
  envRounds?: number;
  /**
   * The asset review found the protocol unusable as it stands (a baseline that does not reproduce its number, data
   * short of what it needs): its blocking findings, for the PI's next contract (null once that version is written).
   */
  assetFailure?: string | null;
  /** The develop flow's rounds (absent before its first). */
  rounds?: DevRound[];
  /** The round whose version development selected so far (null: none accepted yet). */
  selected?: number | null;
  /** Closed rounds in a row without a higher class or a meaningful gain (the dev patience). */
  patience?: number;
  /** Development reached a stop to ask you about (the target met, or stalled), once the advisor told you. */
  devDue?: { why: "target" | "stalled"; round: number } | null;
  /** The selected round whose met target you were last asked about (asked again only for another). */
  targetAsked?: number | null;
  /** Your Change direction, for the PI's next proposal (null once it was made), and how often you chose it. */
  direction?: { words: string | null } | null;
  directions?: number;
  /** Your words with More rounds, for the PI's next proposal (null once it was made). */
  devNote?: string | null;
  /**
   * The PI found during development that the protocol cannot stand (an unusable dataset, an unsuitable baseline): its
   * reason, for the contract's next version (null once that version is written). The version selected before it is
   * measured again under the new protocol (`DevRound.remeasure`).
   */
  devRevision?: string | null;
  /**
   * The version chosen for confirmation: its round, saved copy and protocol version. Before the confirmation, the
   * rehearsal runs on dev, once, each core run that did not run with this copy in development (`rehearsed`: those that
   * did, or passed the rehearsal); a run it fails goes back to the engineer, whose fix is a new copy (`fixed`: the files
   * it changed from the selected copy) and new commands (`templates`). Absent `rehearsed`: an older run, no rehearsal.
   * `built`: the evidence layer's runs the engineer gave commands to then (their assets frozen after the selection).
   */
  method?: {
    round: number; version: string; copy: SavedCopy; contract: number; at: string;
    templates?: RunTemplate[]; rehearsed?: string[]; fixed?: string[]; built?: string[];
  } | null;
  /** Why the rehearsal before the confirmation failed (the runs, their logs), for the engineer's next turn (null once it ran). */
  rehearsalFailure?: string | null;
  /**
   * agentduo stopped the last development batch: a run gave the same metrics on two different seeds (the seed did not
   * reach it). The runs and seeds, for the engineer's next turn (null once it ran); `seedRuns` are run again whatever
   * the engineer says it affects.
   */
  seedFailure?: string | null;
  seedRuns?: string[];
  /** The PI asked for a reading of the code after a closed round (its words), which a critic answers before the next proposal. */
  readingAsked?: { round: number; ask: string } | null;
  /**
   * "evidence": the experiment is freezing its contract's evidence layer (its assets, a revision of it) after you
   * confirmed a version, before the rehearsal; absent once it is frozen, or when nothing of it was owed.
   */
  layer?: "evidence" | null;
  /** The critic's readings of the code, oldest first. */
  readings?: CodeReading[];
  /** Why the confirmation cannot start (its saved copy missing or changed), for you and the screens. */
  confirmPending?: string | null;
  /**
   * The engineer changes the confirmation's code: the audit asked for a fix and you allowed it (a deviation, after test
   * results), or its environment could not be readied before any run was scored (a deviation only if code changed).
   * Kept while the confirm batch of the changed code waits, is sent back or does not get to run, so the engineer proposes
   * again with it; null once that batch ran (its deviation recorded then, `Batch.deviation`) or was skipped.
   */
  deviating?: { why: "audit" | "environment"; review: string | null; words: string | null } | null;
  /** Scored test batches (confirm, extended, follow-ups): each a look at test. */
  testLooks?: number;
  /** The core measurements its confirmation lacks (run, seed, metric), as agentduo found them in its scored runs. */
  missing?: MissingMeasure[];
  /** The verdicts it had before the latest (a follow-up completed its measurements), oldest first, with their inputs. */
  verdicts?: Verdict[];
  /** The follow-up (F1) its confirmation is filling now, or null. */
  followup?: string | null;
  /** Why its extended runs give no values (their audit found them unsound, or they stopped at the fix limit), or null. */
  extendedNote?: string | null;
  /** Its contract stayed contested (the critic did not pass it, or its evaluator check failed, at its last allowed version). */
  contested?: boolean;
  /** The contract versions you allowed when you sent it back to the PI (absent: the run's `max_contract_rounds`). */
  allowed?: RoundLimit;
  /** How many contract versions it had when you were last asked about it. */
  roundsAsked?: number;
  /** Your words for the contract's next version, for the PI (null once that version is written). */
  contractNote?: string | null;
  /**
   * It stopped because the critic still asked for a fix at its last allowed round, of its pilot or of its full batch's
   * audit: no verdict (absent: it did not; an older run's says so in `ended`: `stoppedAtFixes`).
   */
  fixStopped?: "pilot" | "audit" | "assets" | "dev" | "confirm" | "rehearsal";
  /** The fix rounds you allowed when you let its fixes go on (absent: the run's `max_fix_rounds`). */
  fixAllowed?: RoundLimit;
  /** Its `fixRounds` when you were last asked whether the fixes go on. */
  fixAsked?: number;
  /** Your words, given when you let the fixes go on, for its engineer's next turn (null once that turn ran). */
  fixNote?: string | null;
  /**
   * An experiment the revision after a simulated review added (`I1-RC5`): the idea whose plan it follows, the work item,
   * the feedback, and the comparison it makes for the claim it can settle.
   */
  review?: { parent: string; work: string; feedback: string[]; request: string; comparison: string; claim: string };
  /** Each time a simulated review's work reopened it to correct its code: what it was before, kept on record. */
  reopens?: Reopen[];
  /** The fault the simulated review found in its code, for its engineer's next turn (null once that turn ran). */
  reviewFault?: string | null;
}

/** An experiment reopened by a simulated review's work: its audited verdict and how it was reached, as they were. */
export interface Reopen {
  work: string;
  feedback: string[];
  at: string;
  step: ExperimentStep;
  verdict: Verdict | null;
  ended: string | null;
  method: Experiment["method"] | null;
  /** The protocol (contract) version the verdict was reached under. */
  contract: number | null;
}

export type ExpRunState = "proposed" | "queued" | "running" | "waiting" | "done" | "failed" | "lost" | "timed_out" | "skipped";

/**
 * A run of the ledger: one command of an approved batch, one run of the evaluator on its own outputs, or one step of a
 * batch's environment (kind `env`: its check, its install, its check again), which is not one of the batch's runs.
 */
export interface ExpRun {
  /** R12: agentduo's. */
  id: string;
  idea: string;
  batch: string;
  name: string;
  /** asset: a run of an asset batch (it writes assets.json; nothing scores it). */
  kind: "baseline" | "idea" | "ablation" | "eval" | "env" | "asset";
  /** The develop flow: the command as the engineer wrote it ({out}, {seed}, {split} not replaced), the split it ran on, its attempt (a retry: 2). */
  template?: string;
  split?: "dev" | "test";
  attempt?: number;
  purpose: string;
  /** As approved; {out} stands for its output folder. */
  command: string;
  /** Where it runs from, relative to the workspace (an evaluator check: the frozen copy's folder, absolute). */
  cwd: string;
  seed: number | null;
  subset: boolean;
  /** The engineer's estimate. */
  minutes: number | null;
  where: RunPlace | null;
  /** Its contract run is marked alone (it measures time or memory): nothing else runs at its place beside it. */
  alone?: boolean;
  /**
   * Handed to the server's queue (`experiments/remote.ts`): still `queued` until the server says it started, which its
   * queue runner does without agentduo; a stop takes it out of that queue.
   */
  sent?: boolean;
  state: ExpRunState;
  /** Its folder, relative to the workspace (…/runs/R12). */
  dir: string;
  /** The wrapper's process id while it runs (on this machine, or on the server for a remote run). */
  pid: number | null;
  startedAt: string | null;
  endedAt: string | null;
  exit: number | null;
  error: string | null;
  /** The digest of its outputs (names and contents), once it ended. */
  outputsDigest: string | null;
  metrics: Record<string, number> | null;
  /** The digest of the frozen evaluator that scored it. */
  scoredWith: string | null;
  scoreError: string | null;
}

/**
 * What an experiment's code needs on the machine its runs run on, as its engineer gave it with a batch: the files that
 * list it, a command that passes only when all of it is there, and one that installs what is missing (both run in code/).
 */
export interface BatchEnvironment {
  /** Relative to the experiment's folder (code/requirements.txt). */
  files: string[];
  check: string;
  install: string;
  /** Its steps on the machine the batch was approved for, in order (env runs: check, install, check again). */
  runs: string[];
}

/** A batch of runs the user approves at once. */
export interface Batch {
  /** B3: agentduo's. */
  id: string;
  idea: string;
  kind: "eval" | "pilot" | "full" | "assets" | "dev" | "confirm" | "extended";
  runs: string[];
  /** A confirm batch that fills a follow-up's measurements (F1). */
  followup?: string;
  /**
   * A development batch's round, and which pass of it: the first, on the dev seeds; the check, on the check seeds; the
   * rehearsal before the confirmation (the method's round, the core runs that did not run with its copy, once, on dev).
   */
  round?: number;
  pass?: "first" | "check" | "rehearsal";
  /**
   * A first pass after an earlier attempt of its round: the runs whose earlier results it keeps (their command unchanged,
   * the fix not affecting them), merged into the round's measures (absent: it keeps none).
   */
  keeps?: string[];
  /** Why agentduo stopped it before its runs ended (a run gave the same metrics on two seeds). */
  stopped?: string;
  /** The saved copy its runs run (a development or confirm batch). */
  code?: SavedCopy;
  /** The folder its runs and its environment run in, relative to the workspace (absent: the experiment's code/). */
  cwd?: string;
  /** The engineer that proposed it, or "agentduo" (the evaluator check). */
  by: string;
  at: string;
  /** The user's decision (null: not yet). */
  decision: RunPlace | "skip" | null;
  decidedAt: string | null;
  /** The user wrote about it (or its outputs) instead of deciding: it is asked again once the advisor has seen this many messages. */
  heldUntil?: number;
  /** Run elsewhere, the user answered Done while no run's outputs folder held anything: the next ask says so. */
  nothingBack?: boolean;
  /** Run elsewhere: the batches handed over with it, by id ("B8,B9"; absent: itself alone), asked for their outputs at once. */
  handover?: string;
  /**
   * Its environment: on this machine or the server, its runs start only once its check passed (after an install when
   * the first check failed); elsewhere, the runbook starts with it. Absent: none (code that needs nothing to be installed).
   */
  env?: BatchEnvironment;
  /** The assets its engineer proposed (an asset batch). */
  assets?: AssetPlan[];
  /** What agentduo could not read of its runs' assets.json (an asset batch), for the critic's review. */
  unread?: string[];
  /** Earlier asset runs of the same protocol version whose results it keeps (by id): they passed, and do not run again. */
  kept?: string[];
  /** An asset batch of the contract's evidence layer (its baselines, after development): the freeze adds them to the decision layer's. */
  layer?: "evidence";
  /**
   * The frozen files its runs need unchanged (the experiment's frozen `sums`), written into this file (relative to the
   * workspace) and checked where it runs before its environment (`frozen files check`).
   */
  sums?: string;
  /** The run of that check (an `env` run of the ledger, outside `runs`). */
  filesRun?: string;
  /**
   * A confirm batch of changed code (`Experiment.deviating` when it was proposed) and the files that differ from the
   * selected version's copy. Its deviation (D, and X after test results) is recorded once its runs ran (`recorded`),
   * never for a batch sent back, skipped or whose environment failed.
   */
  deviation?: { why: "audit" | "environment"; review: string | null; words: string | null; changed: string[]; recorded: boolean };
}

/** A measurement the evidence names as missing: the run, the seeds and the metric of an experiment's core runs. */
export interface MissingItem {
  experiment: string;
  run: string;
  seeds: number[];
  metric: string;
  why: string;
}

/** The PI's answer to one comparison of the brief. */
export interface EvidenceEntry {
  /** The brief's comparison (Q1). */
  comparison: string;
  /** answered: audited core results settle it; missing: a measurement is missing; open: it cannot be answered (why in text). */
  status: "answered" | "missing" | "open";
  experiments: string[];
  /** The core test runs it rests on (R12…). */
  runs: string[];
  text: string;
  missing: MissingItem[];
  /** agentduo's: the verdicts of the experiments an answered entry names ("I1 supported"), else null. */
  result: string | null;
}

/** A version of the evidence: the PI's entries, and the critic's check of those it reassessed. */
export interface EvidenceVersion {
  version: number;
  at: string;
  by: string;
  /** Every comparison of the brief: the ones this version reassessed, the others as the version before had them. */
  entries: EvidenceEntry[];
  /** The comparisons this version reassessed (every one, the first time). */
  reassessed: string[];
  /** Why it was written: the first, the critic's issues on the version before, or follow-ups that ended. */
  reason: "first" | "check" | "followup";
  /** Its answers to the critic's issues on the version before. */
  answers: Array<{ issue: string; answer: string }>;
  note: string | null;
  check: EvidenceCheck | null;
}

export interface EvidenceCheck {
  by: string;
  at: string;
  verdict: "agree" | "revise";
  issues: Array<{ id: string; comparison: string; severity: IssueSeverity; issue: string; evidence: string }>;
  note: string | null;
}

/** Work that fills measurements the evidence found missing (F1): one experiment's, asked about and audited as a confirm batch. */
export interface Followup {
  id: string;
  idea: string;
  items: MissingItem[];
  /** The evidence version that asked for it. */
  evidence: number;
  /** open: to be proposed; running: its batch proposed; filled: audited good; closed: declined, stopped or unsound (why in outcome). */
  state: "open" | "running" | "filled" | "closed";
  batch: string | null;
  outcome: string | null;
  at: string;
}

/** A change of a frozen contract the user granted: the paper must mention it. */
export interface Deviation {
  id: string;
  idea: string;
  text: string;
  at: string;
}

// ------------------------------------------------------------------ phase 3: the paper

export interface PaperSetup {
  version: number;
  declined?: boolean;
  /** A folder or class file the user named (relative to the workspace, or absolute); null: LaTeX's article. */
  template: string | null;
  /** The document class to use (null: article, or the template's own .cls). */
  documentclass: string | null;
  language: string;
  /** The page limit (null: none). */
  pages: number | null;
  anonymous: boolean;
  /** agentduo compiles it here with latexmk. */
  compile: boolean;
  notes: string | null;
  /**
   * The criteria the simulated conference review applies (research/paper/rubrics.ts); absent: an older setup, whose
   * paper is not reviewed.
   */
  venue?: RubricId;
  /** The venue the user named when it has no preset: the rubric stands in for it, said so (null: none). */
  proxy?: string | null;
  /** The contribution the paper declares (the rubric's types, NeurIPS's); null: the rubric has none. */
  contribution?: string | null;
  /** Files of the dossier the reviewers get beside the paper (paths in the dossier's folder). */
  supplements?: string[];
}

export type SectionKind = "introduction" | "related_work" | "method" | "setup" | "results" | "discussion" | "limitations" | "conclusion" | "other";

export interface PaperBody {
  title: string;
  abstract: string;
  sections: Array<{ kind: SectionKind; title: string; latex: string }>;
  /** The PI's answers to the review it follows (empty for the first version). */
  answers: Array<{ issue: string; answer: string }>;
}

export interface PaperReview {
  version: number;
  by: string;
  sameCli: boolean;
  scores: { soundness: number; evidence: number; honesty: number; clarity: number };
  overall: number;
  issues: Array<{ id: string; severity: IssueSeverity; issue: string; where: string; evidence: string }>;
  summary: string;
  at: string;
}

export interface Paper {
  ideas: string[];
  versions: PaperBody[];
  reviews: PaperReview[];
  /** The version kept: the best reviewed so far (null: none reviewed yet). */
  best: number | null;
  /** What the last compile of the latest version found wrong, for the PI's next turn (null: nothing, or not compiled). */
  compileErrors: string | null;
  /** Compile failures of the latest version so far. */
  compileFailures: number;
  /** The best version's page count, once compiled. */
  pages: number | null;
  status: "writing" | "reviewing" | "done";
  /** Why the review rounds ended. */
  stopped: string | null;
  /** main.pdf of the best version was made. */
  compiled: boolean;
  /** Why agentduo does not compile it (no latexmk on this machine; the setup said not to: null). */
  compileNote: string | null;
  /** The simulated conference review of the kept version (absent or null: none, as in an older run). */
  rebuttal?: Rebuttal | null;
  /** Why a setup that asked for a review got none (no version was kept: no submission to review). */
  unreviewed?: string | null;
}

// ------------------------------------------------------------------ phase 3: the simulated conference review

/** A piece of the review that is missing: a call that failed after its retries, and why. */
export interface Unavailable {
  unavailable: string;
}

/** A reviewer's comment, with the id agentduo gave it (RC1…) and the key the reviewer wrote. */
export interface ReaderComment {
  id: string;
  key: string;
  kind: "question" | "problem" | "suggestion" | "unverifiable";
  severity: "major" | "minor";
  location: string;
  grounds: string;
  /** It bears on the reviewer's recommendation. */
  affects: boolean;
  /** What would resolve it: for a question the answer that settles it, for a claim it could not verify what was missing. */
  resolve: string;
}

/** A reviewer's first reading of the submission, as it wrote it (its comments with RC ids). */
export interface ReaderReview {
  member: string;
  cli: Cli;
  at: string;
  summary: string;
  criteria: Array<{ id: string; judgment: string; locator: string; score: number | null }>;
  strengths: string[];
  weaknesses: string[];
  comments: ReaderComment[];
  /** Prior work it cites: an identifier, a title and how it bears on a claim. */
  related: Array<{ ident: string; title: string; connection: string }>;
  recommendation: number;
  rationale: string;
  /** The comments (RC ids) that decided its recommendation. */
  decisive: string[];
  confidence: number;
  confidenceReason: string;
  limitations: string[];
  ethics: Array<{ concern: string; basis: string }>;
}

/** A reviewer's final judgment, after the authors' response. */
export interface FinalReading {
  member: string;
  at: string;
  /** Each point the authors owed it: resolved, partly resolved or open, with grounds. */
  points: Array<{ id: string; status: "resolved" | "partly" | "open"; grounds: string }>;
  recommendation: number;
  confidence: number;
  confidenceReason: string;
  /** What kept or changed its recommendation. */
  changed: string;
}

/** The PI's answer to a comment: where the submission already shows it, a clarification, an error it acknowledges, future work, or a disagreement. */
export interface AuthorAnswer {
  id: string;
  kind: "pointer" | "clarification" | "error" | "future_work" | "rebuttal";
  answer: string;
  /** Where in the submission (a section, an appendix, a table, a supplementary file); null: no place. */
  location: string | null;
}

export interface AuthorResponse {
  at: string;
  answers: AuthorAnswer[];
  note: string | null;
}

/** The chair's short initial meta-review, before the authors respond (NeurIPS). */
export interface ChairNote {
  by: string;
  at: string;
  note: string;
  decisive: Array<{ id: string; why: string; change: string }>;
}

export interface MetaReview {
  by: string;
  sameCli: boolean;
  at: string;
  agreement: string;
  disagreements: Array<{ ids: string[]; about: string; weight: string }>;
  decisive: string[];
  unresolved: string[];
  /** The simulated recommendation for the version the reviewers read. */
  recommendation: "accept" | "reject";
  reasoning: string;
}

/** What the reviewers were given: the kept version's paper and the supplements the setup named, each with its SHA-256. */
export interface ReviewPacket {
  version: number;
  /** paper.pdf (the compiled version), or paper.md (agentduo's reader copy of the LaTeX). */
  form: "pdf" | "text";
  files: Array<{ path: string; sha256: string; kind: "paper" | "supplement"; from: string | null }>;
  /** The SHA-256 of the list. */
  digest: string;
  /** What the reader copy could not render (a figure…), said to the reviewers. */
  unrendered: string[];
}

/** The critic's sorting of a simulated review's feedback, with agentduo's ids (W1 work, E1 errors). */
export interface Triage {
  by: string;
  sameCli: boolean;
  at: string;
  /** Every feedback id once: settled by the response, declined (with its reason), or needing action. */
  feedback: Array<{ id: string; disposition: "settled" | "declined" | "action"; reason: string; work: string | null }>;
  work: WorkItem[];
  errors: VerifiedError[];
  note: string | null;
}

/** One action the critic proposes, shared by every feedback id that asks for it. */
export interface WorkItem {
  id: string;
  kind: "text" | "literature" | "code" | "experiment";
  action: string;
  /** The feedback ids it answers. */
  feedback: string[];
  text: { passage: string; convey: string } | null;
  literature: { ident: string; relevance: string; where: string } | null;
  code: { experiment: string; result: string; evidence: string } | null;
  experiment: { parent: string; comparison: string; claim: string } | null;
  /** What came of it once done (the rewrite's answer for text; a topic's, an experiment's outcome); null: not yet. */
  outcome: string | null;
  /** What it started: a review topic, an experiment reopened or added, a batch. */
  links?: { topic?: string; experiment?: string; batch?: string };
  /**
   * Code: a correction after test results were seen is a deviation, which only you allow; asked, then your answer
   * (absent: none was needed, or not asked yet).
   */
  correction?: "asked" | "allowed" | "refused";
}

/** An error the critic verified that affects a scientific claim, and its status in each version of the rewrite. */
export interface VerifiedError {
  id: string;
  feedback: string[];
  claim: string;
  evidence: string;
  location: string;
  /** What a corrected version must show. */
  check: string;
  /** The work item that corrects it. */
  work: string;
  /** By version: what the critic found in that version's text, tables and cited evidence. */
  checks: Record<string, { status: "resolved" | "open"; grounds: string; by: string }>;
}

export interface RevisionApproval {
  at: string;
  /** agentduo: nothing was proposed, so nothing was asked. */
  by: "user" | "autopilot" | "agentduo";
  /** The work approved, and the work left out. */
  work: string[];
  omitted: string[];
  /** The feedback ids the approved work answers. */
  feedback: string[];
  /** You skipped the revision (or approved nothing): the submitted version is kept. */
  skipped: boolean;
  /** No work was proposed: nothing was asked. */
  nothing: boolean;
  note: string | null;
}

export type RebuttalStep = "reading" | "chair_note" | "responding" | "final" | "meta" | "triage" | "deciding" | "working" | "rewriting" | "done";

/** The simulated conference review of one paper's kept version, and what the team did with it. */
export interface Rebuttal {
  /** The paper (P1, P2 after /research continue set the first aside). */
  paper: string;
  /** The version the reviewers read. */
  readVersion: number;
  /** The rubric as it was when the review started (a copy: an update of agentduo never changes it). */
  rubric: Rubric;
  contribution: string | null;
  proxy: string | null;
  packet: ReviewPacket;
  /** The version read, as the PI's rewrite starts from it. */
  source: PaperBody;
  reviewers: string[];
  /** The critic that chairs it, once chosen. */
  chair: { member: string; sameCli: boolean } | null;
  step: RebuttalStep;
  started: string;
  /** Each reviewer's first reading, by member (a reading that failed after its retries: why). */
  initial: Record<string, ReaderReview | Unavailable>;
  /** The next RC number. */
  nextId: number;
  chairNote: ChairNote | Unavailable | null;
  response: AuthorResponse | Unavailable | null;
  finals: Record<string, FinalReading | Unavailable>;
  meta: MetaReview | Unavailable | null;
  /** Why the review ended without its discussion ("review unavailable"); null: it went on. */
  outcome: string | null;
  /** The internal critic's sorting of the feedback (absent until then; a sorting that failed: why). */
  triage?: Triage | Unavailable | null;
  /** The pages of the revision plan answered so far (the work ids chosen, your words for the advisor). */
  selection?: { page: number; chosen: string[]; notes: string[] } | null;
  /** The revision plan decided: the work approved, the work left out, by whom (null: not yet). */
  approved?: RevisionApproval | null;
  /** The first version of the rewrite (null: no rewrite yet). */
  revisionStart?: number | null;
  /** The version exported after the revision (null: none is eligible, or no rewrite: the submitted one is kept). */
  exported?: number | null;
  /** Why the rewrite ended. */
  ended?: string | null;
  /** The verified errors still open in the version kept (its exact version is `Paper.best`): a draft with unresolved issues. */
  unresolved?: string[];
}

/** Whether a member can search: seen in one of its turns ("yes"), refused ("no"), or not known yet (absent). */
export type Searchable = "yes" | "no";

/** `profiles`, `followed`: the members' models, efforts and args taken from the configuration in force (crew/profiles.ts). */
export interface ResearchState extends CrewProfiles {
  version: number;
  kind: "research";
  id: string;
  request: string;
  /** The conversation that started it (its /resume continues it). */
  conversationId?: string;
  phase: ResearchPhase;
  createdAt: string;
  updatedAt: string;
  briefs: ResearchBrief[];
  /** The brief the user approved (its version). */
  approvedBrief: number | null;
  topics: Topic[];
  sources: Source[];
  claims: Claim[];
  gaps: Gap[];
  ideas: Idea[];
  /** Rounds of ideas so far. */
  ideaRounds: number;
  /** Who proposed in which round (`<round>:<member>`): a scout proposes once per round. */
  proposals: string[];
  /** The advisor introduced the ranked ideas to the user. */
  ideasIntroduced: boolean;
  /** Before the dossier, agentduo looked up once more every source it could not check. */
  sourcesRetried: boolean;
  rankings: Ranking[];
  duels: Duel[];
  /** The ideas the user chose (null: not yet; empty: none). */
  chosen: string[] | null;
  plans: IdeaPlan[];
  /** The advisor's summary of the dossier. */
  summary: string | null;
  decisions: Decision[];
  /** Who played which role, on which CLI and model, for the dossier. */
  members: MemberInfo[];
  searchable: Record<string, Searchable>;
  /** Why a member cannot search, as seen in its turn ("its web tools were denied"). */
  searchNotes: Record<string, string>;
  /** The run cannot go on until something changes outside it: no scout can search (the advisor told the user when `told`). */
  blocked: { reason: "search"; told: boolean } | null;
  outcome: "planned" | "no_idea" | null;
  /** Where the dossier went: its folder (relative to the workspace) and each file with its digest at writing. */
  written: { dir: string; files: Array<{ path: string; digest: string }>; at: string } | null;
  messages: ResearchMessage[];
  /** How many of `messages` the advisor has seen. */
  advisorSeen: number;
  sessions: Record<string, MemberSession>;
  clarifications: ClarificationEntry[];
  waiting: ResearchWaiting | null;
  usage: ResearchUsage;
  /** `usage.byCli` when the run last stopped: a usage summary shows what it used since. Absent: it never stopped. */
  usageMark?: UsageByCli;
  budget: RunBudget | null;
  warnings: string[];
  seq: number;
  /** Every member call, in the order they started (absent in a run saved before jobs were recorded). */
  jobs: ResearchJobRecord[];
  /** When the run entered each phase (a phase it went back to appears again). */
  phases: Array<{ phase: ResearchPhase; at: string }>;
  /** The final report, once written (null: not yet). */
  report: ResearchReport | null;
  /** The phase of the work the run is in: 1 (to the dossier), 2 (experiments), 3 (the paper). */
  stage: 1 | 2 | 3;
  /** The user's answers at the gates between the phases (the ideas that go on; none: stop). */
  gates: Array<{ from: 1 | 2; at: string; go: boolean; ideas: string[] }>;
  runSetups: RunSetup[];
  approvedRunSetup: number | null;
  experiments: Experiment[];
  /** The asset ledger (A1…): what every asset batch found (absent in an older run). */
  assets?: Asset[];
  /** Test information that reached development, shared by every experiment on the same observations (absent: none). */
  exposures?: Exposure[];
  batches: Batch[];
  runs: ExpRun[];
  /** Seconds of runs on this machine, and the hours they may take in all (raised by /resume once reached). */
  compute: { sec: number; limitHours: number | null };
  deviations: Deviation[];
  /** The PI's answer to each comparison of the brief at the end of phase 2, by version, each with the critic's check (absent: none yet). */
  evidence?: EvidenceVersion[];
  /** Measurements the evidence found missing, and the work that fills them (F1…; absent: none). */
  followups?: Followup[];
  paperSetups: PaperSetup[];
  approvedPaperSetup: number | null;
  paper: Paper | null;
  /**
   * Papers written before /research continue reopened phase 2 (an experiment stopped at the fix limit): each set aside in
   * its folder of the dossier (paper-1/…) when the next one starts.
   */
  earlierPapers?: Array<{ folder: string; at: string; ideas: string[]; best: number | null }>;
  /** How many gates there were when /research continue last reopened phase 2 after its gate: the gate to the paper is asked again after them. */
  reopenedAfter?: number;
  /** The phases whose end agentduo reached (2, 3): EXPERIMENTS.md or the paper written. */
  answered: number[];
  /**
   * What the advisor told you at the run's milestones: `handover:<ids>` (batches handed over, with their runbook), `phase 2`,
   * `phase 3` (the phase's end). An untold one is the advisor's next turn, and what follows it (the outputs asked for, the
   * gate, the run done) waits for it.
   */
  told: string[];
  /** The autopilot (null: never turned on). */
  autopilot: Autopilot | null;
}
