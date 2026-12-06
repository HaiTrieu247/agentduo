// What a research run holds (docs/superpowers/specs/2026-11-20-agentduo-research-design.md): the brief, the two ledgers
// of evidence (sources and statements), the topics, gaps, ideas, rankings and plans, and the user's decisions. Types
// only, no Node: the ledgers, the board, the ranking and the dossier are pure functions of it.
import type { UsageByCli } from "../events.js";
import type { ClarificationEntry } from "../clarification/clarification.js";
import type { Attachment } from "../inputs/attachment-types.js";
import type { MemberSession } from "../team/state.js";
import type { RunBudget } from "../workflow/state.js";
import type { RoundLimit } from "./config.js";
import type { RevisionAnswer } from "./revisions.js";
import type { CrewProfiles } from "../crew/profiles.js";

export type ResearchPhase = "BRIEF" | "SURVEY" | "GAPS" | "IDEAS" | "PLAN" | "DOSSIER" | "EXPERIMENTS" | "PAPER" | "DONE" | "ABORTED";
export type ResearchRole = "advisor" | "pi" | "scout" | "critic" | "engineer";
export type Cli = "codex" | "claude";
export type Resolver = "arxiv" | "crossref" | "openalex";

export interface Criterion {
  id: string;
  criterion: string;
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
  kind: "brief" | "ideas" | "dossier" | "plans" | "drop_plans" | "contracts" | "fixes" | "gate" | "run_setup" | "batch" | "paper_setup" | "deviation" | "autopilot";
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
  kind: "brief" | "ideas" | "dossier" | "plans" | "drop_plans" | "contracts" | "fixes" | "questions" | "gate" | "run_setup" | "batch" | "upload" | "paper_setup" | "autopilot" | "ssh_key";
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
  notes: string | null;
}

export interface MetricDef {
  /** Its key in metrics.json. */
  key: string;
  description: string;
  better: "higher" | "lower";
}

export interface RequiredRun {
  /** A name the batches use (baseline, idea, idea-no-swap). */
  name: string;
  kind: "baseline" | "idea" | "ablation";
  purpose: string;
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
}

export interface ContractCheck {
  version: number;
  by: string;
  sameCli: boolean;
  verdict: "pass" | "revise";
  issues: Array<{
    id: string; severity: IssueSeverity; kind: "rule" | "metric" | "evaluator" | "runs" | "other"; issue: string;
    /** As a plan's issue (absent in an older run). */
    parts?: string[]; unsettled?: string | null; late?: string | null;
  }>;
}

export interface RunFinding {
  id: string;
  severity: IssueSeverity;
  issue: string;
  /** A file of the experiment (path[:line], relative to its folder) or a log line. */
  evidence: string;
}

/** A critic's review of a batch: of a pilot (go on?) or an audit of the full batch (is the process sound?). */
export interface RunReview {
  kind: "pilot" | "audit";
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
}

export type ExperimentStep = "contract" | "check" | "eval" | "code" | "pilot" | "pilot_review" | "full" | "audit" | "done";

export interface Experiment {
  idea: string;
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
  frozen: { version: number; at: string; digest: string; evalDigest: string } | null;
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
  fixStopped?: "pilot" | "audit";
  /** The fix rounds you allowed when you let its fixes go on (absent: the run's `max_fix_rounds`). */
  fixAllowed?: RoundLimit;
  /** Its `fixRounds` when you were last asked whether the fixes go on. */
  fixAsked?: number;
  /** Your words, given when you let the fixes go on, for its engineer's next turn (null once that turn ran). */
  fixNote?: string | null;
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
  kind: "baseline" | "idea" | "ablation" | "eval" | "env";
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
  kind: "eval" | "pilot" | "full";
  runs: string[];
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
  batches: Batch[];
  runs: ExpRun[];
  /** Seconds of runs on this machine, and the hours they may take in all (raised by /resume once reached). */
  compute: { sec: number; limitHours: number | null };
  deviations: Deviation[];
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
