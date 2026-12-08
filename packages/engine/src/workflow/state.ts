import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { PermissionDenial } from "../agents/types.js";
import type { BudgetKey, HistoryEntry, HumanReview, Phase, Role, UsageByCli } from "../events.js";
import type { Attachment } from "../inputs/attachment-types.js";
import type { ClarificationEntry, ClarifiedPair } from "../clarification/clarification.js";
import type { AgentRole, Backend, ModeChoice, ModeName, Side } from "../config/config.js";
import type { GateResult } from "../quality/gates.js";
import type { Snapshot } from "../git/git.js";
import type { Approval, Critique, Finding, Origin, Severity } from "./outputs.js";

export const STATE_VERSION = 1;

export interface HumanNote {
  at: string;
  phase: Phase;
  note: string;
  /** Files that came with the note, copied into the run; absent in older runs and for notes without files. */
  attachments?: Attachment[];
}

/** A task given earlier in the same chat, and how it ended; later runs are told about it. */
export interface EarlierTask {
  task: string;
  outcome: string;
  /** The run it was; absent in conversations saved before agentduo recorded it. */
  runId?: string;
}

/**
 * Where a run keeps its snapshots. native: the workspace's own git repository (and its refs/agentduo/…), as runs always
 * did. internal: a bare repository agentduo created for this run under its data root (a folder with no git repository
 * of its own), named by `repositoryId`; `gitDir` and `workspace` are what it was created for, checked on every open.
 */
export type RunGit =
  | { mode: "native" }
  | { mode: "internal"; repositoryId: string; workspace: string; gitDir: string };

/**
 * Where a pipeline session is kept (packages/engine/src/workflow/context.ts, sessionSlot): the builder's (planning and
 * implementing) or the verifier's (plan check and review). Older runs kept one per role, or one the plan critic and the
 * implementer shared.
 */
export type SessionSlot = Side | AgentRole | "plan_reviewer+implementer";

/**
 * A pipeline role's CLI session, which the next call of its slot continues, and how far it has been told about the
 * run: that call's prompt gives only what came after. The shared slot's record also says which role took its last
 * turn, which answers of each role it holds, and which notes it was not given (a role's own record needs none).
 */
export interface RoleSession {
  backend: Backend;
  id: string;
  /** The workspace tree when its last turn ended: the files changed since are listed in its next turn. */
  tree: string;
  /** How many of the run's human notes it was given. */
  notes: number;
  /** The newest repository note (`seq`) it was given; 0: none. */
  repoNotes: number;
  /** The hash of the plan its last turn had (the one it wrote, critiqued or worked from). */
  planHash: string | null;
  /** Code reviewer: the revision it last reviewed, which its next diff starts from. */
  reviewed: string | null;
  /** Shared slot: the role of its last turn; the next turn of the other role switches roles. */
  role?: AgentRole;
  /** Shared slot: a key of each role's latest answer this session holds, so a later prompt points to it rather than repeat it. */
  answers?: Partial<Record<AgentRole, string>>;
  /** Shared slot: repository notes up to `repoNotes` it was not given, because a turn's role may not see their author's. */
  withheld?: number[];
  /** The ids of the answered questions (the run's ledger) it holds; a later prompt gives it the ones not listed. Absent in older runs. */
  clarifications?: string[];
}

/**
 * A fact an agent of the run checked in the repository (its output's `repo_notes`), shared with the roles after it:
 * `tree` is the workspace when the agent's turn ended, and a note whose path changed since is no longer given.
 */
export interface RepoNote {
  seq: number;
  role: AgentRole;
  backend: Backend;
  round: number;
  path: string;
  note: string;
  tree: string;
}

/**
 * A run's budget: its limits (null: none), fixed when the run starts like its round limits, and raised only when you
 * let a run that reached one go on; and the limits it has already warned about (at 80%) since they were last set.
 */
export interface RunBudget {
  limits: Record<BudgetKey, number | null>;
  warned: BudgetKey[];
}

/**
 * What the implementer is given, as far as a blocker depends on it: when none of it changed, running the implementer
 * again would be the same call. Each value is compared, never read: a tree id, a count, or a digest.
 */
export interface ProgressMark {
  /** The workspace's files (the snapshot tree). */
  tree: string;
  /** How many of the run's human notes it was given. */
  notes: number;
  /** The final plan's hash. */
  plan: string | null;
  /** The open review findings, as a digest. */
  findings: string;
  /** The implementer's settings, agentduo's and its CLI's own files (those snapshots leave out), as a digest. */
  settings: string;
  /** What the user answered to the agents' questions so far, as a digest; absent in a mark of an older run (nothing answered). */
  answers?: string;
}

/**
 * The implementer's last blocker, while it holds: a `resume` with nothing new in `mark` does not run the implementer
 * again (packages/engine/src/quality/progress.ts). Cleared when an implementation completes or the run re-plans.
 */
export interface Blocker {
  /** The reason as the implementer gave it, and its identity (case, punctuation and spacing left out). */
  reason: string;
  key: string;
  round: number;
  /** Attempts in a row that reported this blocker, each changing no file. */
  repeats: number;
  /** What the implementer had been given when it reported it. */
  mark: ProgressMark;
}

/** The review the open findings come from: they hold for the revision it reviewed, not necessarily for the code now. */
export interface FindingsSource {
  round: number;
  /** The snapshot commit it reviewed (its `reviewed_commit`). */
  revision: string;
}

/**
 * What the implementer answered about an open finding since the review that raised it: a claim, which the next review
 * verifies. One per finding, the latest; kept from blocked attempts too.
 */
export interface FindingResponse {
  id: string;
  resolution: "fixed" | "disputed" | "not_applicable";
  notes: string;
  /** The implementation round, and how the attempt that answered ended. */
  round: number;
  status: "completed" | "blocked";
}

/**
 * One underlying review finding across the run's reviews (packages/engine/src/quality/findings.ts): reviews may word, order or number it
 * differently, and `key` stays its identity. Only a review resolves it (by leaving it out); the implementer's answers
 * are claims. See docs/superpowers/specs/2026-11-03-agentduo-convergence-design.md.
 */
export interface TrackedFinding {
  /** Its identity: the id it was first raised with (`F2@r3` when that id was taken by another finding already). */
  key: string;
  /** The ids reviews gave it, oldest first. */
  ids: string[];
  /** As the latest review that raised it gave them. */
  file: string;
  issue: string;
  severity: Severity;
  origin: Origin;
  criteria: string[];
  /** The issue as first raised, when a later review worded it differently. */
  firstIssue?: string;
  status: "open" | "resolved";
  /** The reviews that raised it: their round and the revision they were of. */
  seen: Array<{ round: number; revision: string }>;
  /** The review round that last resolved it; null while none did. */
  resolvedRound: number | null;
  /** Times a review raised it again after one resolved it. */
  reopened: number;
}

/**
 * One implementation and review cycle as its review left it (packages/engine/src/quality/progress.ts): what still blocked, and what moved
 * since the review before it. Kept for the stall check and the report.
 */
export interface ReviewCycle {
  round: number;
  /** The revision reviewed, and its tree. */
  revision: string;
  tree: string;
  /** The final plan's hash: a cycle is only compared with one of the same plan. */
  plan: string | null;
  /** The findings the task must still fix after this review (tracked keys), with their files ("" for a general one). */
  blocking: Array<{ key: string; file: string }>;
  /** The required gates the task must still fix. */
  failingGates: string[];
  /** What moved since the review before it; [] nothing (no progress); null when there was nothing to compare with. */
  progress: string[] | null;
  /** The review's findings: new, still open, reopened, and the open ones it resolved. */
  counts: { new: number; open: number; reopened: number; resolved: number };
}

/** Review cycles in a row without progress, while they last; `mark` is what the implementer was given when the run stopped on them. */
export interface Stall {
  count: number;
  /** The round of the first of them, and of the latest. */
  since: number;
  round: number;
  /** The tracked findings that kept blocking. */
  keys: string[];
  mark: ProgressMark | null;
}

/** An agent call whose answers agentduo rejected (packages/engine/src/agents/runner.ts), for the report: the latest reasons, and how it ended. */
export interface RejectedAnswers {
  role: Role;
  round: number;
  count: number;
  errors: string[];
  outcome: "corrected" | "failed";
}

/**
 * A failure that was there before the task and that the plan's scope leaves out, as the review gave its evidence: a
 * required gate (`id` its name) or a blocking finding (`id` its id). The run asks you about these instead of looping.
 */
export interface PreexistingFailure {
  kind: "gate" | "finding";
  id: string;
  text: string;
  evidence: string;
}

/**
 * A change of the task's scope that only you can decide on: a critical review finding outside the scope (`finding`,
 * `evidence` the reviewer's justification), or a suggestion outside it that a revised plan adopted (`suggestion`, a
 * critique or sign-off issue; `evidence` the plan's answer to it). See packages/engine/src/quality/scope.ts.
 */
export interface ScopeItem {
  kind: "finding" | "suggestion";
  id: string;
  text: string;
  evidence: string;
}

/**
 * What you accepted by a decision that the run would otherwise stop on: contradictions in the requirements (the plan
 * was implemented as it was), pre-existing failures outside the task's scope, and your decisions about the scope (the
 * critical findings outside it you kept out, the suggestions you let widen it). DONE and the report say so.
 */
export interface Accepted {
  conflicts: string[];
  failures: PreexistingFailure[];
  /** Absent in older runs: none. */
  scope?: ScopeItem[];
}

/** A quality gate as far as its outcome can depend on agentduo's configuration (packages/engine/src/quality/verification.ts). */
export interface GateSpec {
  name: string;
  command: string;
  required: boolean;
  timeoutSec: number;
}

/**
 * The latest review's approval, while that review leaves nothing for the task to fix (what it leaves is yours to decide
 * on): the code it covers. DONE needs it to cover the code as it is then (packages/engine/src/quality/verification.ts).
 */
export interface ReviewApproval {
  round: number;
  /** The snapshot it reviewed (its `reviewed_commit`), and that snapshot's tree. */
  revision: string;
  tree: string;
  /** The final plan's hash it reviewed against. */
  plan: string | null;
  /** False when the reviewer did not approve and require_codex_approval is off. */
  approved: boolean;
  /**
   * gates: no review ran, because the mode needed none (fast: the required gates verify the code, packages/engine/src/workflow/modes.ts),
   * and the gates' pass on this tree is what DONE rests on. Absent: a review's approval.
   */
  by?: "gates";
}

/** The final verification checkpoint's refreshes in a row: each time it found DONE's evidence out of date, and why. */
export interface FinalCheck {
  refreshes: number;
  reasons: string[];
}

/** A gate's outcome on the code DONE rests on: `accepted` is a failure you accepted as pre-existing, never a pass. */
export type GateOutcome = "passed" | "failed" | "timed_out" | "error" | "accepted";

/**
 * What DONE rests on, as the final verification checkpoint found it (packages/engine/src/quality/verification.ts); also verification.json.
 * verified: every required gate passed on that code; exceptions: it rests on failures you accepted (pre-existing gates
 * or findings, critical findings kept outside the scope); not_enforced: a required gate fails and require_tests_pass is
 * off; no_gates: none configured, so nothing was verified automatically.
 */
export interface Verification {
  status: "verified" | "exceptions" | "not_enforced" | "no_gates";
  /** The snapshot of the workspace DONE checked (dirty and untracked files included), and its tree. */
  commit: string;
  tree: string;
  /** Each configured gate's outcome on that tree. */
  gates: Array<{ name: string; required: boolean; outcome: GateOutcome; exitCode: number | null }>;
  /** The gate configuration they ran with (a digest), and when they finished; null with no gates. */
  config: string | null;
  gatesAt: string | null;
  /** The review whose approval covers that tree; `by: "gates"`: none was needed, and the gates' pass covers it. */
  review: { round: number; revision: string; approved: boolean; by?: "gates" };
  /** The accepted failures DONE rests on, as "gate 'x'" or "finding F2". */
  exceptions: string[];
  at: string;
}

/** Why a run's mode went up (packages/engine/src/workflow/modes.ts): a signal agentduo can name, where it came, and when. */
export interface ModeChange {
  from: ModeName;
  to: ModeName;
  /** The deterministic signal (plan, unplanned_files, critical_finding) and its explanation. */
  signal: string;
  reason: string;
  phase: Phase;
  round: number;
  at: string;
}

/**
 * The run's mode: what it started with (auto, or one you chose), the mode the first plan called for (`initial`; with
 * auto, balanced until `decided`), the one in effect, why, and every change, oldest first.
 */
export interface RunMode {
  choice: ModeChoice;
  name: ModeName;
  initial: ModeName;
  decided: boolean;
  reason: string | null;
  changes: ModeChange[];
}

/** An older run's profile (agentduo 0.19 and before), read as its mode. */
export interface LegacyProfile {
  initial: string;
  name: string;
  changes?: unknown[];
}

/** The verifier's plan of its own (deep): the version it was written as, its hash, and whether the builder merged it. */
export interface Proposal {
  version: number;
  hash: string;
  merged: boolean;
}

/** The switch of the run's builder and verifier, once its fix loop stalled: in which round, why, and when. */
export interface Swap {
  round: number;
  reason: string;
  at: string;
}

/** One role's agent calls in a run, as the CLIs reported them (retries and resumed sessions included). */
export interface RoleUsage {
  calls: number;
  tokens: number;
  costUsd: number;
  /** Calls that reported no cost (Codex never does). */
  unpricedCalls: number;
}

/**
 * One plan critique that sent the plan back (packages/engine/src/quality/progress.ts): what still blocked, by tracked identity, and what
 * moved since the critique before it. Kept for the planning stall check and the report.
 */
export interface PlanCycle {
  round: number;
  /** The hash of the plan critiqued. */
  plan: string | null;
  blocking: string[];
  /** What moved since the critique before; [] nothing; null when there was nothing to compare with. */
  progress: string[] | null;
}

/** One question of the chat and the answer it got. */
export interface Exchange {
  /**
   * The turn (or discussion) it came from, so a view that shows the conversation knows which exchanges it shows already
   * (another agentduo may have continued it). Absent in conversations saved before agentduo recorded it.
   */
  id?: string;
  backend: "codex" | "claude";
  question: string;
  answer: string;
  /**
   * /discuss: the other agent of the discussion this answer came from. The answer is Codex's synthesis of the
   * discussion, or the answerer's latest version when the synthesis failed (before synthesis: its agreed or final one).
   */
  discussedWith?: "codex" | "claude";
  /** The files the question came with: later prompts list them (their paths), never attach them again. */
  attachments?: Attachment[];
  /** What the answering agent asked the user on the way, and what they answered; later prompts carry both. Absent: nothing. */
  clarified?: ClarifiedPair[];
  /**
   * The turn ended without an answer (it failed, was stopped, or its process went) after the user had answered questions the
   * agent asked in it. Only the question and those answers are kept of it; `answer` is empty. Absent: the exchange was answered.
   */
  unfinished?: true;
}

/**
 * The conversation a run was started from, as it stood then: the answered exchanges that fit the context budget,
 * oldest first, and how many older ones were left out.
 */
export interface ConversationContext {
  exchanges: Exchange[];
  omitted: number;
}

export interface RunState {
  version: number;
  taskId: string;
  task: string;
  phase: Phase;
  createdAt: string;
  updatedAt: string;
  limits: { planningRounds: number; reviewRounds: number };
  planningRound: number;
  planVersion: number;
  planHash: string | null;
  finalPlanVersion: number | null;
  finalPlanHash: string | null;
  planFeedback: { critique?: Critique; approval?: Approval } | null;
  implRound: number;
  base: (Snapshot & { head: string | null; branch: string | null }) | null;
  lastSnapshot: Snapshot | null;
  lastGates: GateResult[] | null;
  consecutiveGateFailures: number;
  openFindings: Finding[];
  /** The review `openFindings` come from; absent in older runs (review.json says), null while there are none. */
  findingsSource?: FindingsSource | null;
  /** The implementer's answers to `openFindings` since that review; absent: none. */
  findingResponses?: FindingResponse[];
  /** Every finding the run's reviews raised, by identity; absent in older runs (started from `openFindings`). */
  trackedFindings?: TrackedFinding[];
  /** Each review's cycle, oldest first (at most MAX_CYCLES); absent in older runs. */
  cycles?: ReviewCycle[];
  /** Review cycles in a row without progress; absent or null: none. */
  stall?: Stall | null;
  /** The run's pipeline mode; absent in older runs (their profile says, `modeRecord`). */
  mode?: RunMode;
  /** An older run's profile; never written now. */
  profile?: LegacyProfile;
  /** The verifier's plan of its own, in deep mode; absent: none was asked for. */
  proposal?: Proposal | null;
  /** The switch of builder and verifier after a stalled fix loop; absent or null: they play what the config says. */
  swap?: Swap | null;
  /** Fix rounds that reviews started (rounds that fixed failing gates only are not counted); absent: none. */
  fixRounds?: number;
  /** Agent calls that went on after being stopped (a timeout or silence) in the same session; absent: none. */
  continuations?: number;
  /** Whether the first review approved the code as it was first built; absent: no review yet. */
  firstReview?: { round: number; approved: boolean };
  /** Agent calls, tokens and cost by role; absent in older runs (only the totals). */
  usageByRole?: Partial<Record<Role, RoleUsage>>;
  /** Agent calls, tokens and cost by CLI; absent in older runs (a run resumed since counts its calls from then on). */
  usageByAgent?: UsageByCli;
  /** The plan critiques' issues, by identity across critiques; absent in older runs and before the first critique. */
  planIssues?: TrackedFinding[];
  /** Each critique that sent the plan back, oldest first (at most MAX_CYCLES); absent: none. */
  planCycles?: PlanCycle[];
  /** Critiques in a row that sent the plan back without progress; absent or null: none. */
  planStall?: Stall | null;
  /** The agent calls whose answers were rejected, oldest first (at most MAX_REJECTED); absent: none. */
  rejected?: RejectedAnswers[];
  /**
   * The quality gates as they were before any change (run before the first plan, with the tree they ran on): what failed
   * then is not the task's doing. Absent in older runs; null when no gate is configured.
   */
  baseline?: { tree: string; results: GateResult[] } | null;
  /** Contradictions waiting for your decision (`requirements_conflict`); absent or null: none. */
  conflicts?: string[] | null;
  /** Pre-existing failures waiting for your decision (`preexisting_failures`); absent or null: none. */
  preexisting?: PreexistingFailure[] | null;
  /** Scope decisions waiting for you (`scope_expansion`, `out_of_scope_critical`); absent or null: none. */
  scopePending?: ScopeItem[] | null;
  /** What you accepted; re-planning starts over. Absent: nothing. */
  accepted?: Accepted;
  /** The tree the last quality gates ran on (before any change they made); absent in older runs, null while none ran. */
  gatesTree?: string | null;
  /** The gate configuration they ran with, and when they finished; absent in older runs (unknown), null while none ran. */
  gatesConfig?: GateSpec[] | null;
  gatesAt?: string | null;
  /** The latest review's approval, while it leaves nothing for the task to fix; absent in older runs, null: none. */
  reviewApproval?: ReviewApproval | null;
  /** The final verification checkpoint's refreshes in a row; absent or null: none. */
  finalCheck?: FinalCheck | null;
  /** What DONE rests on; absent before DONE, and in runs that ended before agentduo checked it. */
  verification?: Verification;
  /** The round whose review sent the run back to its gates once, because they ran on an earlier revision. */
  reverifiedRound?: number;
  /** The last implementation attempt; `blockingReason` absent in older runs. */
  lastImplementation: {
    round: number; summary: string | null; status: string | null; blockingReason?: string | null; permissionDenials: PermissionDenial[];
  } | null;
  /** The implementer's blocker while it holds; absent in older runs and while there is none. */
  blocker?: Blocker | null;
  humanReview: HumanReview | null;
  humanNotes: HumanNote[];
  /** Notable things the run saw but did not act on (files changed outside the workspace, permission denials…). */
  warnings: string[];
  /** The directory the run works in; absent in runs created before v2. */
  workspace?: string;
  /** Where its snapshots are; absent until the run first prepares them, and in older runs (which are native). */
  git?: RunGit;
  /** Earlier tasks of the chat this run was started from (empty outside a chat). */
  earlier?: EarlierTask[];
  /** The chat's conversation when this run started; absent outside a chat and in older runs. */
  conversationContext?: ConversationContext;
  /** Files attached to the task, copied into the run (so a resume needs neither the originals nor the chat); absent: none. */
  attachments?: Attachment[];
  /**
   * The conversation that started the run: its /resume continues it, and another conversation's never does unless
   * named. Absent: a run from `duo run`, or from before agentduo recorded it (no conversation's own).
   */
  conversationId?: string;
  /** The sessions the next calls continue, by slot; absent in older runs and while none is kept. Older runs have one per role. */
  sessions?: Partial<Record<SessionSlot, RoleSession>>;
  /** What the agents recorded about the repository, oldest first, at most MAX_REPO_NOTES; absent: none yet. */
  repoNotes?: RepoNote[];
  /**
   * The questions the agents asked the user, with their answers (packages/engine/src/clarification/clarification.ts), oldest first: saved when
   * asked and when answered. The source of truth for prompts and for what a reopened run shows; absent: none was asked.
   */
  clarifications?: ClarificationEntry[];
  /** The cost the CLIs reported (Claude's); calls that reported none are counted in `unpricedCalls`. */
  costUsd: number;
  tokens: number;
  /** Agent CLI processes started, retries and resumed sessions included; absent in older runs (0). */
  agentCalls?: number;
  /** Of those, the calls whose CLI reported no cost (Codex never does): `costUsd` leaves them out. */
  unpricedCalls?: number;
  /** Seconds the run spent in its steps (agents and gates), not waiting for a decision; absent in older runs (0). */
  activeSec?: number;
  /** Absent in runs created before budgets, and in runs with none set. */
  budget?: RunBudget;
  step: number;
  inProgress: { phase: Phase; startedAt: string } | null;
  history: HistoryEntry[];
}

const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");

export function nowIso(d = new Date()): string {
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    + `${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
}

export function stamp(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

export function slugify(text: string, maxLen = 40): string {
  const ascii = text.replace(/đ/g, "d").replace(/Đ/g, "D").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x00-\x7f]/g, "");
  const slug = ascii.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return slug.slice(0, maxLen).replace(/-+$/, "") || "task";
}

export function atomicWrite(path: string, text: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = join(dirname(path), `.${basename(path)}.tmp`);
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

export class LockError extends Error {
  override name = "LockError";
}

/** How long a lock file may hold no pid yet (its creator is writing it) before it counts as left by a crash. */
const UNWRITTEN_LOCK_MS = 5_000;
/** A reclaim guard older than this was left by a process that died while it took a stale lock over. */
const RECLAIM_GUARD_MS = 10_000;
/** How long one acquisition waits, at most, for a lock being created or taken over by another process to settle. */
const SETTLE_MS = 1_000;

/** A short synchronous pause (lock files are taken synchronously, between two writes of the same process). */
function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

type LockOwner =
  | { kind: "gone" }
  | { kind: "live"; pid: number }
  /** Just created: its pid is being written. */
  | { kind: "writing" }
  /** Left by a process that is gone (or half written by one that crashed): `raw` is what it held. */
  | { kind: "stale"; raw: string };

function lockOwner(path: string): LockOwner {
  let raw: string;
  let mtime: number;
  try {
    raw = readFileSync(path, "utf8");
    mtime = statSync(path).mtimeMs;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { kind: "gone" };
    throw e;
  }
  const pid = Number(raw.trim());
  if (Number.isSafeInteger(pid) && pid > 0) return pidAlive(pid) ? { kind: "live", pid } : { kind: "stale", raw };
  return Date.now() - mtime < UNWRITTEN_LOCK_MS ? { kind: "writing" } : { kind: "stale", raw };
}

/** Creates `path` holding our pid, only if it does not exist (it is the lock's whole content, as every agentduo reads it). */
function createLock(path: string): boolean {
  let fd: number;
  try {
    fd = openSync(path, "wx");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw e;
  }
  try {
    writeFileSync(fd, String(process.pid));
  } catch (e) {
    closeSync(fd);
    unlinkSync(path);
    throw e;
  }
  closeSync(fd);
  return true;
}

/**
 * A stale lock goes, under a guard only one process holds at a time, and only if it still holds what was found stale:
 * two processes that both found it stale never both take it (the second sees the first's lock, alive).
 */
function reclaimLock(path: string, stale: string): void {
  const guard = `${path}.reclaim`;
  let fd: number;
  try {
    fd = openSync(guard, "wx");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    // Another process takes it over now; a guard left by one that died doing so is old.
    try {
      if (Date.now() - statSync(guard).mtimeMs > RECLAIM_GUARD_MS) unlinkSync(guard);
    } catch {
      // gone meanwhile
    }
    return;
  }
  closeSync(fd);
  try {
    if (readFileSync(path, "utf8") === stale) unlinkSync(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  } finally {
    try {
      unlinkSync(guard);
    } catch {
      // already gone
    }
  }
}

/**
 * Windows keeps the name of a file another process deleted until the handle that deleted it (with older semantics, every
 * handle on it) is closed: opening, reading or deleting it meanwhile fails with EPERM, or EBUSY while a scanner holds it.
 * A lock being given back or taken over is in that state for a moment.
 */
function deletePending(e: unknown): boolean {
  const code = (e as NodeJS.ErrnoException).code;
  return process.platform === "win32" && (code === "EPERM" || code === "EBUSY");
}

/** One try at `path`: true once it is ours, false to try again; throws LockError naming a live holder. */
function tryLock(path: string, busy: (pid: number | null) => string): boolean {
  if (createLock(path)) return true;
  const owner = lockOwner(path);
  if (owner.kind === "live") throw new LockError(busy(owner.pid));
  if (owner.kind === "stale") reclaimLock(path, owner.raw);
  return owner.kind !== "writing" && createLock(path);
}

/**
 * Creates `path` exclusively, holding our pid. A lock whose process is gone is taken over (never simply ignored); one
 * being created, given back or taken over by another process is waited for briefly. Throws LockError naming the live
 * holder (null: another process is taking it right now), or, once that wait is over, the error a lock whose name stays
 * unusable gave.
 */
function acquireLock(path: string, busy: (pid: number | null) => string): void {
  const deadline = Date.now() + SETTLE_MS;
  for (;;) {
    try {
      if (tryLock(path, busy)) return;
    } catch (e) {
      if (!deletePending(e) || Date.now() > deadline) throw e;
    }
    if (Date.now() > deadline) throw new LockError(busy(lockHolder(path)));
    pause(15);
  }
}

/** Removes a lock this process holds; one that names another process (taken over meanwhile) stays. */
function releaseLock(path: string): void {
  try {
    if (readFileSync(path, "utf8").trim() === String(process.pid)) unlinkSync(path);
  } catch {
    // already removed
  }
}

/** The live process holding the lock at `path`, or null; only looks, never takes or reclaims it. */
export function lockHolder(path: string): number | null {
  try {
    const owner = lockOwner(path);
    return owner.kind === "live" ? owner.pid : null;
  } catch {
    return null;
  }
}

/** Creates the runs dir with a `.gitignore` of `*`, so run data stays out of git (and out of snapshots) wherever it lives. */
export function ensureRunsDir(runsDir: string): void {
  mkdirSync(runsDir, { recursive: true });
  const ignore = join(runsDir, ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "*\n");
}

export const workspaceBusy = (pid: number | null): string => pid
  ? `another agentduo is working in this workspace (pid ${pid}); wait for it to finish or stop it there first`
  : "another agentduo is starting work in this workspace; try again in a moment";

/**
 * One piece of work at a time per workspace, whatever runs it (`duo`, the extension, the desktop): concurrent runs in
 * one directory would review each other's edits. Held only while work runs (packages/engine/src/workflow/lease.ts).
 */
export function acquireWorkspaceLock(runsDir: string): () => void {
  ensureRunsDir(runsDir);
  const path = join(runsDir, ".lock");
  acquireLock(path, workspaceBusy);
  return () => releaseLock(path);
}

/** The live process holding the workspace lock, or null; only looks, never takes or reclaims it. */
export function workspaceLockHolder(runsDir: string): number | null {
  return lockHolder(join(runsDir, ".lock"));
}

/** Takes the lock file at `path` (its directory is created), held by this process until the release. */
export function acquireLockFile(path: string, busy: (pid: number | null) => string): () => void {
  mkdirSync(dirname(path), { recursive: true });
  acquireLock(path, busy);
  return () => releaseLock(path);
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * A new run's state. `limits`: the plan versions the verifier may see and the fix rounds after a review, of the mode the
 * run starts with (a run whose mode is auto takes the chosen mode's once its first plan is in).
 */
export function newState(taskId: string, task: string, limits: { planVersions: number; fixRounds: number }): RunState {
  const ts = nowIso();
  return {
    version: STATE_VERSION, taskId, task, phase: "PLAN", createdAt: ts, updatedAt: ts,
    limits: { planningRounds: limits.planVersions, reviewRounds: limits.fixRounds },
    planningRound: 1, planVersion: 0, planHash: null, finalPlanVersion: null, finalPlanHash: null, planFeedback: null,
    implRound: 0, base: null, lastSnapshot: null, lastGates: null, consecutiveGateFailures: 0, openFindings: [],
    lastImplementation: null, humanReview: null, humanNotes: [], warnings: [], costUsd: 0, tokens: 0, step: 0, inProgress: null, history: [],
  };
}

/** One run's directory: state.json (rewritten atomically after every step) plus all artifacts and logs. */
export class RunStore {
  static readonly LATEST = "LATEST";
  readonly dir: string;
  private locked = false;

  constructor(readonly runsDir: string, readonly taskId: string) {
    this.dir = join(runsDir, taskId);
  }

  static create(runsDir: string, task: string, limits: { planVersions: number; fixRounds: number },
    now = new Date()): { store: RunStore; state: RunState } {
    const base = `${stamp(now)}-${slugify(task)}`;
    let id = base;
    for (let n = 2; existsSync(join(runsDir, id)); n++) id = `${base}-${n}`;
    const store = new RunStore(runsDir, id);
    mkdirSync(join(store.dir, "logs"), { recursive: true });
    const state = newState(id, task, limits);
    store.saveState(state);
    atomicWrite(join(runsDir, RunStore.LATEST), `${id}\n`);
    return { store, state };
  }

  static open(runsDir: string, taskId?: string): RunStore {
    let id = taskId;
    if (!id || id === "latest") {
      const latest = join(runsDir, RunStore.LATEST);
      if (!existsSync(latest)) throw new Error(`no runs found in ${runsDir}`);
      id = readFileSync(latest, "utf8").trim();
    }
    const store = new RunStore(runsDir, id);
    if (!existsSync(store.path("state.json"))) throw new Error(`run '${id}' not found in ${runsDir}`);
    return store;
  }

  static list(runsDir: string): RunState[] {
    if (!existsSync(runsDir)) return [];
    return readdirSync(runsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(runsDir, d.name, "state.json")))
      .map((d) => d.name).sort()
      .flatMap((name) => {
        try {
          return [new RunStore(runsDir, name).loadState()];
        } catch {
          return [];
        }
      });
  }

  lock(): void {
    acquireLock(this.path("lock"), (pid) => pid ? `run ${this.taskId} is already being processed by pid ${pid}` : `run ${this.taskId} is being taken by another process`);
    this.locked = true;
  }

  unlock(): void {
    if (!this.locked) return;
    releaseLock(this.path("lock"));
    this.locked = false;
  }

  loadState(): RunState {
    const state = JSON.parse(readFileSync(this.path("state.json"), "utf8")) as RunState;
    if (state.version !== STATE_VERSION) throw new Error(`unsupported state version ${state.version}`);
    return state;
  }

  saveState(state: RunState): void {
    state.updatedAt = nowIso();
    this.writeJson("state.json", state);
  }

  path(name: string): string {
    return join(this.dir, name);
  }

  exists(name: string): boolean {
    return existsSync(this.path(name));
  }

  writeJson(name: string, data: unknown): string {
    const path = this.path(name);
    atomicWrite(path, `${JSON.stringify(data, null, 2)}\n`);
    return path;
  }

  readJson<T = unknown>(name: string): T {
    return JSON.parse(readFileSync(this.path(name), "utf8")) as T;
  }

  writeText(name: string, text: string): string {
    const path = this.path(name);
    atomicWrite(path, text);
    return path;
  }

  readText(name: string): string {
    return readFileSync(this.path(name), "utf8");
  }

  appendText(name: string, text: string): void {
    mkdirSync(dirname(this.path(name)), { recursive: true });
    appendFileSync(this.path(name), text);
  }

  appendEvent(event: Record<string, unknown>): void {
    this.appendText("events.jsonl", `${JSON.stringify({ at: nowIso(), ...event })}\n`);
  }
}
