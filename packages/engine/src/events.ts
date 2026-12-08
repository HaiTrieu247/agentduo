import { EventEmitter } from "node:events";
import type { ClarificationAnswer, ClarificationRequest, ClarificationResponse, ClarificationStatus } from "./clarification/clarification.js";
import type { ModeName } from "./config/config.js";
import type { CheckTable } from "./research/dossier.js";
import type { ExpRun, ResearchJobRecord, ResearchPhase, ResearchRole } from "./research/model.js";
import type { TeamMemberView, TeamPhase, TeamTaskView } from "./team/model.js";

/** PLAN_PROPOSAL: the verifier's plan of its own (deep mode). PLAN_FINALIZE: an older run's plan sign-off, never entered now. */
export type Phase =
  | "PLAN" | "PLAN_PROPOSAL" | "PLAN_REVIEW" | "PLAN_FINALIZE" | "IMPLEMENT" | "VERIFY" | "CODE_REVIEW"
  | "HUMAN_REVIEW" | "DONE" | "ABORTED";
/** The builder plans (planner) and implements; the verifier proposes a plan (deep), checks the plan and reviews. plan_finalizer: older runs'. */
export type Role = "planner" | "plan_proposer" | "plan_reviewer" | "plan_finalizer" | "implementer" | "code_reviewer";
export type Party = "codex" | "claude" | "gates" | "human" | "orchestrator";

/** One thing an agent did, as seen in its output stream. Re-emitted with the same id when its status changes. */
export interface Activity {
  id: string;
  kind: "read" | "search" | "edit" | "command" | "say" | "think" | "submit" | "other";
  label: string;
  status: "running" | "ok" | "error" | "denied";
  /** A command's whole text, which its label shows only the first line of: what Copy copies. */
  command?: string;
  exitCode?: number;
  added?: number;
  removed?: number;
  /** A search of the web or a fetch of a page (Claude's WebSearch and WebFetch, Codex's web search). */
  web?: true;
}

/** A member of a research run as the screens show it. */
export interface ResearchMemberView {
  name: string;
  role: ResearchRole;
  backend: "codex" | "claude";
}

/** What one party handed to another at the end of a step (relayed by the orchestrator). */
export interface Message {
  from: Party;
  to: Party;
  kind: "plan" | "critique" | "approval" | "implementation" | "gates" | "review" | "decision";
  headline: string;
  items: string[];
  artifact?: string;
}

export interface HistoryEntry {
  step: number;
  phase: Phase;
  round: number;
  agent: string;
  status: string;
  summary: string;
  kind: "info" | "ok" | "warn";
  at: string;
  artifact: string | null;
}

export interface HumanReview {
  reason: string;
  message: string;
  fromPhase: Phase;
  resumePhase: Phase;
  details: string[];
  at: string;
}

/** A tool call the agent's own settings do not allow, waiting for the human (Claude in host mode). */
export interface PermissionRequest {
  id: string;
  tool: string;
  /** What the call does, as an activity label ("Bash  npm test"). */
  label: string;
  description: string | null;
  blockedPath: string | null;
  /** The rules "Always allow" saves, as Claude spells them ("Bash(npm test:*)"); empty when Claude suggests none. */
  rules: string[];
}

export type PermissionAnswer = { decision: "once" } | { decision: "always" } | { decision: "deny"; message?: string };

export interface RoundInfo {
  round: number;
  limit: number;
}

/**
 * What a pipeline run may use in all (limits.max_run_*): tokens, the cost the CLIs report, agent CLI calls, and minutes
 * of work (steps that ran, not time spent waiting for a decision).
 */
export type BudgetKey = "tokens" | "cost" | "calls" | "minutes";

/** One configured limit of a run's budget, and how much of it is used. */
export interface BudgetLine {
  key: BudgetKey;
  used: number;
  limit: number;
}

/** A run's budget as the screen shows it: only the limits that are set. */
export interface BudgetView {
  lines: BudgetLine[];
  /** Agent calls whose CLI reported no cost (every Codex call): their cost is not in `cost`, which is a lower bound. */
  unpricedCalls: number;
}

export type Agent = "codex" | "claude";

/** What one CLI used: its calls, and the tokens and cost they reported (Codex reports no cost: its calls are `unpricedCalls`). */
export interface CliUsage {
  calls: number;
  tokens: number;
  costUsd: number;
  unpricedCalls: number;
}

/** Usage by the CLI that made it (packages/engine/src/cli-usage.ts); a CLI that made no call is absent. */
export type UsageByCli = Partial<Record<Agent, CliUsage>>;

/**
 * Which model a backend runs with, and how sure agentduo is: `requested` is an explicit choice (config or args),
 * `configured` a name or alias from the CLI's own settings, `resolved` a concrete name its doctor or its own stream
 * confirmed. "default" means agentduo passes no model, so the CLI picks one.
 */
export interface ModelIdentity {
  backend: Agent;
  requested: string | null;
  configured: string | null;
  resolved: string | null;
  /** Where the name shown comes from. */
  source: "config" | "args" | "env" | "settings" | "doctor" | "observed" | null;
  isDefault: boolean;
  status: "resolving" | "resolved" | "configured" | "unresolved";
  /** Why the model is not known (yet). */
  reason: string | null;
}

export type ModelMap = Record<Agent, ModelIdentity>;

export type TurnStatus = "success" | "error" | "interrupted";

/**
 * /discuss: one agent answers, the other reviews it, and the first revises until the reviewer agrees or the rounds
 * run out; then Codex, in a call of its own, synthesizes the discussion into the final answer. `final` (the answerer's
 * own last version after the rounds ran out) is what discussions did before; new ones never take that step, but
 * discussions saved by then (an extension tab's view.json) still show it.
 */
export type DiscussionStep = "answer" | "critique" | "revise" | "synthesis" | "final";
export type Verdict = "agree" | "revise";
/**
 * A turn's place in a discussion: an answer step writes version `round`; a critique reviews version `round`; the
 * synthesis comes after `round` reviews.
 */
export interface DiscussionPlace {
  id: string;
  step: DiscussionStep;
  round: number;
}
/** agreed: the reviewer agreed; disputed: the last review still asked for changes. Either way the reviews are over. */
export type DiscussionStatus = "agreed" | "disputed" | "interrupted" | "error";

/**
 * Who a permission prompt or an activity belongs to: a pipeline role, or a turn of the conversation. A conversation
 * turn is not a pipeline role, so it has none.
 */
export type CallContext =
  | { role: Role; turnId?: undefined; member?: undefined }
  | { role?: undefined; turnId: string; member?: undefined }
  /** A team member's call (packages/engine/src/team), by the member's name. */
  | { role?: undefined; turnId?: undefined; member: string };

export type DuoEvent =
  /** `mode`: the pipeline mode in effect (packages/engine/src/workflow/modes.ts); absent while auto has not chosen one yet, and from older emitters. */
  | { type: "run.started"; runId: string; task: string; repo: string; runDir: string; mode?: ModeName }
  /** planning: the planning round and the plan versions the verifier may see; impl: the fix rounds reviews started, and their limit. */
  | {
    type: "phase.started"; step: number; phase: Phase; round: number; role?: Role; agent?: Party; planning: RoundInfo; impl: RoundInfo; budget?: BudgetView;
    mode?: ModeName;
  }
  | { type: "agent.activity"; role: Role; agent: Party; activity: Activity }
  | { type: "agent.retry"; role: Role; agent: Party; attempt: number; max: number; reason: string }
  | ({ type: "permission.requested"; agent: Party; request: PermissionRequest } & CallContext)
  | ({ type: "permission.answered"; agent: Party; id: string; answer: PermissionAnswer } & CallContext)
  /**
   * An agent asks the user structured questions (packages/engine/src/clarification/clarification.ts): Claude inside a turn, or the planner between
   * its turns. Saved by the run or the conversation when it is asked, before anyone can answer. `answered` carries the
   * answers; `closed` ends a request that got none (dismissed, or its call ended first); `deferred`: a planner's request stays
   * pending, saved, to be answered later, and only its form goes away.
   */
  | { type: "clarification.requested"; request: ClarificationRequest }
  | { type: "clarification.answered"; id: string; callId: string; answers: ClarificationAnswer[] }
  | { type: "clarification.closed"; id: string; callId: string; status: Exclude<ClarificationStatus, "pending" | "answered"> | "deferred" }
  /** A question of the conversation went to one agent; `model` is what it runs with as the turn starts. */
  | { type: "turn.started"; conversationId: string; turnId: string; backend: Agent; question: string; model: ModelIdentity; discussion?: DiscussionPlace }
  | { type: "turn.activity"; conversationId: string; turnId: string; backend: Agent; activity: Activity }
  | { type: "turn.usage"; turnId: string; backend: Agent; costUsd?: number; tokens?: number }
  /** The agent's own stream named the model of this turn. */
  | { type: "turn.model"; turnId: string; backend: Agent; model: string }
  | {
    type: "turn.finished"; conversationId: string; turnId: string; backend: Agent; status: TurnStatus; answer: string | null; error: string | null;
    model: ModelIdentity; durationSec: number; costUsd?: number; tokens?: number; logDir: string;
    /** A critique's answer comes without its VERDICT line; `verdict` is null when it had none. */
    discussion?: DiscussionPlace & { verdict?: Verdict | null };
  }
  /** A /discuss began; its turns follow, each with its place in it. */
  | { type: "discussion.started"; conversationId: string; discussionId: string; question: string; answerer: Agent; critic: Agent; maxRounds: number }
  /**
   * The discussion is over. `answer` is the response: Codex's synthesis, or the latest version when the synthesis
   * failed; null when it was stopped or failed before. `answerBackend` wrote it (absent before synthesis existed: the
   * answerer did). `rounds` counts the reviews; usage and duration add up its turns, which already reported theirs
   * (`byCli`: the same, by the CLI of each turn).
   */
  | {
    type: "discussion.finished"; conversationId: string; discussionId: string; status: DiscussionStatus; answerer: Agent; critic: Agent; rounds: number;
    answer: string | null; answerBackend?: Agent; error: string | null; durationSec: number; costUsd?: number; tokens?: number; logDir: string;
    byCli?: UsageByCli;
  }
  /** Running totals for the current agent call (all attempts so far). */
  | { type: "agent.usage"; agent: Party; costUsd?: number; tokens?: number }
  /** A team run (packages/engine/src/team): its members, phases, tasks, what the PM tells the user, and how it ended. */
  | { type: "team.started"; runId: string; request: string; runDir: string; members: TeamMemberView[] }
  | { type: "team.phase"; runId: string; phase: TeamPhase }
  | { type: "team.member"; member: string; state: "idle" | "busy"; job: string | null; task: string | null }
  | { type: "team.task"; task: TeamTaskView }
  /** What the PM says to the user (the only agent the user hears from), or the user's message to the PM. */
  | { type: "team.message"; runId: string; from: "pm" | "user"; text: string; seq: number }
  /** Something the PM shows the user beside its message: the brief, the plan as the PM summed it up, the acceptance report. */
  | { type: "team.document"; runId: string; kind: "brief" | "plan" | "acceptance"; title: string; text: string }
  | { type: "team.finished"; runId: string; phase: TeamPhase; outcome: "done" | "waiting" | "stopped" | "aborted" | "error"; summary: string | null }
  /** A team member's call (packages/engine/src/team): what it does, its usage so far, its model, its retries. */
  | { type: "team.activity"; member: string; task: string | null; agent: Party; activity: Activity }
  | { type: "team.usage"; member: string; agent: Party; costUsd?: number; tokens?: number }
  | { type: "team.model"; member: string; model: string }
  | { type: "team.retry"; member: string; agent: Party; attempt: number; max: number; reason: string }
  /** A research run (packages/engine/src/research): its members, phases, what the advisor tells the user, its ledgers, and how it ended. */
  /** `autopilot`: its autopilot drives it (research/autopilot.ts). */
  | { type: "research.started"; runId: string; request: string; runDir: string; members: ResearchMemberView[]; autopilot?: boolean }
  | { type: "research.phase"; runId: string; phase: ResearchPhase }
  | { type: "research.member"; member: string; state: "idle" | "busy"; job: string | null; unit: string | null }
  /** What the advisor says to the user (the only agent the user hears from), or the user's message to the advisor. */
  | { type: "research.message"; runId: string; from: "advisor" | "user"; text: string; seq: number }
  /** Something the advisor shows beside its message: the brief, the ranked ideas, the dossier's summary. */
  | { type: "research.document"; runId: string; kind: "brief" | "ideas" | "dossier" | "setup" | "batch" | "experiments" | "paper"; title: string; text: string }
  /** A run of an experiment (phase 2), whole, each time it changes (proposed, queued, running, ended, scored). */
  | { type: "research.run"; runId: string; run: ExpRun }
  /** Where phase 2 or 3 stands, in a line (each experiment's step; the paper's version and score). */
  | { type: "research.progress"; runId: string; text: string }
  /** A member call of the run, whole, each time it changes (started, its model known, retried, ended). */
  | { type: "research.job"; runId: string; job: ResearchJobRecord }
  /** The ledgers' counts, after a change: what was checked so far. */
  | { type: "research.ledger"; runId: string; counts: CheckTable }
  | {
    type: "research.finished"; runId: string; phase: ResearchPhase; outcome: "done" | "waiting" | "stopped" | "aborted" | "error"; summary: string | null; dossier: string | null;
    /** The autopilot drove it (research/autopilot.ts): a desktop tells you it ended. */
    autopilot?: boolean;
  }
  /** A line of a research run's autopilot: what it decided, why it waits or stopped (`held`), and whether it is on. */
  | { type: "research.autopilot"; runId: string; text: string; on: boolean; held: string | null }
  /** A research member's call: what it does, its usage so far, its model, its retries. */
  | { type: "research.activity"; member: string; unit: string | null; agent: Party; activity: Activity }
  | { type: "research.usage"; member: string; agent: Party; costUsd?: number; tokens?: number }
  | { type: "research.model"; member: string; model: string }
  | { type: "research.retry"; member: string; agent: Party; attempt: number; max: number; reason: string }
  | { type: "gate.started"; name: string; command: string }
  | { type: "gate.completed"; name: string; command: string; passed: boolean; exitCode: number | null }
  | { type: "message"; message: Message }
  /** `backend`: the CLI whose call the step was, when it was one (its usage is that CLI's). */
  | { type: "step.completed"; entry: HistoryEntry; durationSec: number; costUsd?: number; tokens?: number; backend?: Agent }
  /**
   * What a stretch of work used, by CLI, once it is over: a pipeline run as it finishes or stops, a /discuss, a team or a
   * research run as it stops (`usage` that stretch, `total` the run's so far when an earlier stretch counts too). Sent only
   * while `display.usage_summary` is on.
   */
  | { type: "usage.summary"; of: "run" | "discussion" | "team" | "research"; id: string; usage: UsageByCli; total?: UsageByCli }
  | { type: "warning"; text: string }
  | { type: "human.required"; runId: string; review: HumanReview }
  /**
   * `summary` says, on DONE, what the run actually checked on the final code ("quality gates passed on the final code and
   * the review approved", "with accepted exceptions: …", "…; no quality gates configured").
   */
  | { type: "run.finished"; runId: string; phase: "DONE" | "ABORTED" | "HUMAN_REVIEW" | "INTERRUPTED"; reportPath: string; exitCode: number; summary?: string };

export interface Decision {
  decision: "resume" | "revise" | "abort";
  note?: string;
}

export interface Decider {
  decide(review: HumanReview): Promise<Decision | "defer">;
}

/** Answers an agent's permission prompt; only given to the runner when someone can answer. */
export interface PermissionDecider {
  askPermission(ask: { agent: Party; request: PermissionRequest } & CallContext, signal?: AbortSignal): Promise<PermissionAnswer>;
}

/**
 * Answers an agent's structured questions. Only given to the runner when someone can answer; `defer` (or an abort) ends a
 * turn's call and leaves a pipeline request pending. A response is applied once, to the request it was given for.
 */
export interface ClarificationDecider {
  askClarification(ask: { request: ClarificationRequest }, signal?: AbortSignal): Promise<ClarificationResponse>;
}

export class EventBus {
  private readonly emitter = new EventEmitter();

  emit(event: DuoEvent): void {
    this.emitter.emit("event", event);
  }

  on(listener: (event: DuoEvent) => void): () => void {
    this.emitter.on("event", listener);
    return () => {
      this.emitter.off("event", listener);
    };
  }
}
