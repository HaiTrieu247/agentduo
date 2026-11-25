// What a research run holds (docs/superpowers/specs/2026-11-20-agentduo-research-design.md): the brief, the two ledgers
// of evidence (sources and statements), the topics, gaps, ideas, rankings and plans, and the user's decisions. Types
// only, no Node: the ledgers, the board, the ranking and the dossier are pure functions of it.
import type { ClarificationEntry } from "../clarification/clarification.js";
import type { Attachment } from "../inputs/attachment-types.js";
import type { MemberSession } from "../team/state.js";
import type { RunBudget } from "../workflow/state.js";

export type ResearchPhase = "BRIEF" | "SURVEY" | "GAPS" | "IDEAS" | "PLAN" | "DOSSIER" | "DONE" | "ABORTED";
export type ResearchRole = "advisor" | "pi" | "scout" | "critic";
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
  /** The PI's answers to the critique each version follows (by version, from 1); absent in a plan of no revision. */
  answers?: Array<Array<{ issue: string; answer: string }>>;
  critiques: Critique[];
  status: "drafting" | "frozen" | "contested";
  frozen: { version: number; at: string; digest: string } | null;
}

/** A decision of the user's, for the dossier. */
export interface Decision {
  kind: "brief" | "ideas" | "dossier";
  at: string;
  text: string;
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

/** What the run waits for from the user: one of the three approvals. */
export interface ResearchWaiting {
  /** One of the three approvals, or the advisor's questions. */
  kind: "brief" | "ideas" | "dossier" | "questions";
  requestId: string;
}

export interface ResearchUsage {
  calls: number;
  unpricedCalls: number;
  costUsd: number;
  tokens: number;
  /** Seconds of agent work (waiting for the user left out), for the budget's minutes. */
  workSec: number;
  byMember: Record<string, { calls: number; costUsd: number; tokens: number }>;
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

/** Whether a member can search: seen in one of its turns ("yes"), refused ("no"), or not known yet (absent). */
export type Searchable = "yes" | "no";

export interface ResearchState {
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
  budget: RunBudget | null;
  warnings: string[];
  seq: number;
  /** Every member call, in the order they started (absent in a run saved before jobs were recorded). */
  jobs: ResearchJobRecord[];
  /** When the run entered each phase (a phase it went back to appears again). */
  phases: Array<{ phase: ResearchPhase; at: string }>;
  /** The final report, once written (null: not yet). */
  report: ResearchReport | null;
}
