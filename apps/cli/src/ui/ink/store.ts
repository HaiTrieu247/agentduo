import type {
  Activity, Agent, BudgetView, DiscussionPlace, DiscussionStatus, DuoEvent, HistoryEntry, HumanReview, Message, ModelIdentity, Party, PermissionAnswer, Phase, Role, RoundInfo, TurnStatus,
  UsageByCli, Verdict,
} from "@agentduo/engine/events";
import { answerSummary, type ClarificationAnswer, type ClarificationRequest, type ClarificationStatus } from "@agentduo/engine/clarification/clarification";
import { modelName, type PipelineMode } from "@agentduo/engine/chat/commands";
import { answerActivities, PROVIDERS, withObserved } from "@agentduo/engine/format";
import { addCliAmount, cliTokensText, usageSummaryText, type CliAmounts } from "@agentduo/engine/cli-usage";
import { duration, jobSeconds } from "@agentduo/engine/research/jobs";
import type { PermissionAsk } from "./PermissionPrompt.js";
import type { EarlierTask, Exchange } from "@agentduo/engine/workflow/state";
import type { TeamMemberView, TeamPhase, TeamTaskView } from "@agentduo/engine/team/model";

/** A team run as the footer shows it: its phase, its members and what each does now, its tasks. */
export interface TeamView {
  runId: string;
  phase: TeamPhase;
  members: TeamMemberView[];
  tasks: TeamTaskView[];
  working: Record<string, { job: string; task: string | null; since: number; last: string | null }>;
}

/** A question of the chat and its answer: live while the agent works, then printed once, whole. */
export interface TurnView {
  turnId: string;
  backend: Agent;
  /** Fixed when the turn starts; only the agent's own stream for this call may confirm it. */
  model: ModelIdentity;
  activities: Activity[];
  startedAt: number;
  verbose: boolean;
  status?: TurnStatus;
  answer?: string | null;
  error?: string | null;
  durationSec?: number;
  costUsd?: number;
  tokens?: number;
  /** A /discuss turn: its step, and a review's verdict. */
  discussion?: DiscussionPlace & { verdict?: Verdict | null };
}

/** A /discuss once it is over: how it ended, and its answer (Codex's synthesis, or the latest version), printed whole. */
export interface DiscussionView {
  status: DiscussionStatus;
  answerer: Agent;
  critic: Agent;
  rounds: number;
  answer: string | null;
  /** Who wrote `answer`; absent: the answerer. */
  answerBackend?: Agent;
  error: string | null;
  durationSec: number;
  costUsd?: number;
  tokens?: number;
  /** Its usage by the CLI of each turn. */
  byCli?: UsageByCli;
}

export interface StepView {
  phase: Phase;
  round: number;
  role?: Role;
  agent?: Party;
  activities: Activity[];
  message?: Message;
  entry?: HistoryEntry;
  durationSec?: number;
  costUsd?: number;
  tokens?: number;
  /** The CLI whose call the step was (its tokens are that CLI's). */
  backend?: Agent;
  startedAt: number;
  verbose: boolean;
}

type StaticContent =
  | { kind: "header"; runId: string; repo: string; version: string; chat?: boolean }
  /** Chat mode: what the user typed, and agentduo's own lines (command output, hints). */
  | { kind: "user"; text: string }
  | { kind: "info"; text: string }
  | { kind: "step"; step: StepView }
  | { kind: "note"; text: string }
  | { kind: "artifact"; title: string; body: string }
  /** reason: what a run that waits for a decision waits on, which says how to answer it. */
  | { kind: "finish"; phase: string; runId: string; reportPath: string; summary?: string; chat?: boolean; reason?: string }
  | { kind: "review"; review: HumanReview }
  | { kind: "answer"; turn: TurnView }
  | { kind: "discussion"; discussion: DiscussionView }
  | { kind: "permission"; agent: Party; role?: Role; label: string; rules: string[]; answer: PermissionAnswer }
  /** A question an agent asked the user, once it is over: what was answered, or how it ended. `member`: a team's (its PM). */
  | { kind: "question"; agent: Party; role?: Role; member?: string; header: string; text: string; status: ClarificationStatus | "deferred" }
  /** What a team's PM (or a research run's advisor: `who`) says to the user. */
  | { kind: "pm"; text: string; who?: string };
export type StaticItem = { id: string } & StaticContent;

export interface ViewState {
  version: string;
  items: StaticItem[];
  current: StepView | null;
  /** The chat question being answered now. */
  turn: TurnView | null;
  /** The /discuss under way, whose turns come one after another. */
  discussion: { id: string; answerer: Agent; critic: Agent; maxRounds: number } | null;
  planning: RoundInfo;
  impl: RoundInfo;
  /** The run's budget when its current step started; null: it has none. */
  budget: BudgetView | null;
  /** The run's pipeline mode as its current step started; absent: none said (auto before its first plan). */
  runMode?: PipelineMode;
  reached: Phase[];
  totals: { costUsd: number; tokens: number };
  live: { costUsd: number; tokens: number };
  /** `totals` and `live` by CLI, so no line hides which CLI spent them. */
  totalsBy: CliAmounts;
  liveBy: CliAmounts;
  humanReview: HumanReview | null;
  /** Permission prompts waiting for an answer, oldest first (an agent may ask for several tools at once). */
  permissions: PermissionAsk[];
  /** Questions of the agents waiting for an answer, oldest first. */
  questions: ClarificationRequest[];
  finished: { phase: string; reportPath: string; exitCode: number } | null;
  verbose: boolean;
  stopping: boolean;
  seq: number;
  /** One chat session hosts many runs: one header, a separator per run, chat-style finish lines. */
  chat: boolean;
  /** The team run going in this chat (packages/engine/src/team), while it runs or waits for you. */
  team: TeamView | null;
  /** A research run's jobs, by id: the state each was last printed in (a job is printed as it starts and as it ends). */
  jobs?: Record<string, string>;
  /** An experiment's runs, by id: the state each was last printed in (the batch's approval lists the proposed ones). */
  expRuns?: Record<string, string>;
  /** The last line printed of where research phase 2 or 3 stands. */
  progress?: string;
}

export type ViewAction =
  | { type: "event"; event: DuoEvent; now: number }
  | { type: "toggleVerbose" }
  | { type: "stopping" }
  | { type: "artifact"; title: string; body: string }
  | { type: "chat"; kind: "user" | "info"; text: string }
  /** What was said in the conversation before this screen showed it (a saved one, or another window's), oldest first. */
  | { type: "history"; exchanges: Exchange[]; earlier: EarlierTask[] };

export function initialView(version: string, verbose = false, chat?: { workspace: string }): ViewState {
  const s: ViewState = {
    version, items: [], current: null, turn: null, discussion: null, planning: { round: 1, limit: 0 }, impl: { round: 0, limit: 0 }, budget: null, reached: [],
    totals: { costUsd: 0, tokens: 0 }, live: { costUsd: 0, tokens: 0 }, totalsBy: {}, liveBy: {}, humanReview: null, permissions: [], questions: [], finished: null, verbose, stopping: false, seq: 0,
    chat: !!chat, team: null,
  };
  return chat ? push(s, { kind: "header", runId: "", repo: chat.workspace, version, chat: true }) : s;
}

/** A CLI's running totals for its current call (each report replaces the last; a missing figure keeps the one before). */
function liveOf(by: CliAmounts, cli: Agent, costUsd?: number, tokens?: number): CliAmounts {
  const was = by[cli] ?? { costUsd: 0, tokens: 0 };
  return { ...by, [cli]: { costUsd: costUsd ?? was.costUsd, tokens: tokens ?? was.tokens } };
}

function push(s: ViewState, item: StaticContent): ViewState {
  return { ...s, items: [...s.items, { ...item, id: `${item.kind}-${s.seq}` } as StaticItem], seq: s.seq + 1 };
}

function newStep(s: ViewState, phase: Phase, round: number, now: number, role?: Role, agent?: Party): StepView {
  return { phase, round, role, agent, activities: [], startedAt: now, verbose: s.verbose };
}

function upsert(list: Activity[], activity: Activity): Activity[] {
  const i = list.findIndex((a) => a.id === activity.id);
  if (i === -1) return [...list, activity];
  const copy = list.slice();
  copy[i] = activity;
  return copy;
}

function withActivity(s: ViewState, activity: Activity): ViewState {
  return s.current ? { ...s, current: { ...s.current, activities: upsert(s.current.activities, activity) } } : s;
}

/** The question `id` is over: it leaves the waiting list and its outcome stays in the scrollback. A late event for one not waiting changes nothing. */
function endQuestion(s: ViewState, id: string, status: ClarificationStatus | "deferred", answers?: ClarificationAnswer[]): ViewState {
  const request = s.questions.find((r) => r.id === id);
  if (!request) return s;
  const rest = { ...s, questions: s.questions.filter((r) => r.id !== id) };
  const text = status === "deferred" ? "answer later" : answerSummary({ questions: request.questions, answers, status: status as ClarificationStatus });
  return push(rest, {
    kind: "question", agent: request.agent, role: request.role, ...(request.member ? { member: request.member } : {}),
    header: request.questions.length === 1 ? request.questions[0]!.header : "", text, status,
  });
}

export function reduce(s: ViewState, action: ViewAction): ViewState {
  switch (action.type) {
    case "toggleVerbose":
      return { ...s, verbose: !s.verbose };
    case "stopping":
      return { ...s, stopping: true };
    case "artifact":
      return push(s, { kind: "artifact", title: action.title, body: action.body });
    case "chat":
      return push(s, { kind: action.kind, text: action.text });
    case "history":
      return withHistory(s, action.exchanges, action.earlier);
    case "event":
      return onEvent(s, action.event, action.now);
  }
}

/** The model of an answer the conversation kept: its record does not say which. */
const keptModel = (backend: Agent): ModelIdentity => ({
  backend, requested: null, configured: null, resolved: null, source: null, isDefault: true, status: "unresolved", reason: "answered earlier",
});

/** What was said in the conversation, printed as it would have been: each message, then its answer; then the pipeline tasks. */
function withHistory(s: ViewState, exchanges: Exchange[], earlier: EarlierTask[]): ViewState {
  let next = s;
  for (const e of exchanges) {
    next = push(next, { kind: "user", text: e.discussedWith ? `/discuss ${e.question}` : e.question });
    next = push(next, {
      kind: "answer", turn: { turnId: e.id ?? `kept-${next.seq}`, backend: e.backend, model: keptModel(e.backend), activities: [], startedAt: 0, verbose: s.verbose, status: "success", answer: e.answer },
    });
  }
  for (const t of earlier) next = push(next, { kind: "info", text: `Pipeline task «${t.task.split("\n")[0]}»: ${t.outcome}` });
  return next;
}

function onEvent(s: ViewState, e: DuoEvent, now: number): ViewState {
  switch (e.type) {
    case "run.started": {
      const next = { ...s, finished: null, stopping: false, reached: s.chat ? [] : s.reached };
      if (s.chat) return push(next, { kind: "info", text: `── run ${e.runId} ──` });
      return s.items.some((i) => i.kind === "header") ? next : push(next, { kind: "header", runId: e.runId, repo: e.repo, version: s.version });
    }
    case "phase.started":
      return {
        ...s, current: newStep(s, e.phase, e.round, now, e.role, e.agent), planning: e.planning, impl: e.impl, budget: e.budget ?? null,
        reached: s.reached.includes(e.phase) ? s.reached : [...s.reached, e.phase], live: { costUsd: 0, tokens: 0 }, liveBy: {}, runMode: e.mode,
      };
    case "agent.activity":
      return withActivity(s, e.activity);
    case "agent.retry":
      return withActivity(s, { id: `retry-${e.role}-${e.attempt}`, kind: "other", label: `↻ retry ${e.attempt}/${e.max}: ${e.reason.split("\n")[0]}`, status: "error" });
    case "agent.usage":
      return {
        ...s, live: { costUsd: e.costUsd ?? s.live.costUsd, tokens: e.tokens ?? s.live.tokens },
        ...(e.agent === "claude" || e.agent === "codex" ? { liveBy: liveOf(s.liveBy, e.agent, e.costUsd, e.tokens) } : {}),
      };
    case "gate.started":
      return withActivity(s, { id: `gate-${e.name}`, kind: "command", label: `gate  ${e.name}: ${e.command}`, status: "running" });
    case "gate.completed":
      return withActivity(s, { id: `gate-${e.name}`, kind: "command", label: `gate  ${e.name}: ${e.command}`, status: e.passed ? "ok" : "error", exitCode: e.exitCode ?? undefined });
    case "message": {
      const current = s.current ?? newStep(s, "HUMAN_REVIEW", 0, now, undefined, e.message.from);
      return { ...s, current: { ...current, message: e.message }, humanReview: e.message.kind === "decision" ? null : s.humanReview };
    }
    case "step.completed": {
      const base = s.current ?? newStep(s, e.entry.phase, e.entry.round, now);
      const step: StepView = { ...base, round: base.round || e.entry.round, entry: e.entry, durationSec: e.durationSec, costUsd: e.costUsd, tokens: e.tokens, verbose: s.verbose, ...(e.backend ? { backend: e.backend } : {}) };
      return {
        ...push({ ...s, current: null }, { kind: "step", step }),
        totals: { costUsd: s.totals.costUsd + (e.costUsd ?? 0), tokens: s.totals.tokens + (e.tokens ?? 0) },
        live: { costUsd: 0, tokens: 0 }, liveBy: {},
        ...(e.backend ? { totalsBy: addCliAmount(s.totalsBy, e.backend, e.costUsd, e.tokens) } : {}),
      };
    }
    case "warning":
      return push(s, { kind: "note", text: e.text });
    case "human.required":
      return { ...s, humanReview: e.review, current: null };
    case "turn.started":
      return {
        ...s, turn: { turnId: e.turnId, backend: e.backend, model: e.model, activities: [], startedAt: now, verbose: s.verbose, ...(e.discussion ? { discussion: e.discussion } : {}) },
        live: { costUsd: 0, tokens: 0 }, liveBy: {},
      };
    case "turn.activity":
      return s.turn?.turnId === e.turnId ? { ...s, turn: { ...s.turn, activities: upsert(s.turn.activities, e.activity) } } : s;
    case "turn.usage":
      return s.turn?.turnId === e.turnId
        ? { ...s, live: { costUsd: e.costUsd ?? s.live.costUsd, tokens: e.tokens ?? s.live.tokens }, liveBy: liveOf(s.liveBy, e.backend, e.costUsd, e.tokens) } : s;
    case "turn.model":
      return s.turn?.turnId === e.turnId ? { ...s, turn: { ...s.turn, model: withObserved(s.turn.model, e.model) } } : s;
    case "turn.finished": {
      const base = s.turn?.turnId === e.turnId ? s.turn : { turnId: e.turnId, backend: e.backend, model: e.model, activities: [], startedAt: now, verbose: s.verbose };
      const turn: TurnView = {
        ...base, model: e.model, activities: answerActivities(base.activities, e.answer), status: e.status, answer: e.answer, error: e.error,
        durationSec: e.durationSec, costUsd: e.costUsd, tokens: e.tokens, verbose: s.verbose, ...(e.discussion ? { discussion: e.discussion } : {}),
      };
      return {
        ...push({ ...s, turn: s.turn?.turnId === e.turnId ? null : s.turn }, { kind: "answer", turn }),
        totals: { costUsd: s.totals.costUsd + (e.costUsd ?? 0), tokens: s.totals.tokens + (e.tokens ?? 0) }, live: { costUsd: 0, tokens: 0 }, liveBy: {},
        totalsBy: addCliAmount(s.totalsBy, e.backend, e.costUsd, e.tokens),
      };
    }
    case "discussion.started":
      return {
        ...push(s, { kind: "info", text: `── discussion: ${PROVIDERS[e.answerer].agent} answers, ${PROVIDERS[e.critic].agent} reviews (at most ${e.maxRounds} review${e.maxRounds === 1 ? "" : "s"}) ──` }),
        discussion: { id: e.discussionId, answerer: e.answerer, critic: e.critic, maxRounds: e.maxRounds },
      };
    case "discussion.finished": {
      // Its turns have counted their usage already.
      const { status, answerer, critic, rounds, answer, answerBackend, error, durationSec, costUsd, tokens, byCli } = e;
      const view: DiscussionView = { status, answerer, critic, rounds, answer, ...(answerBackend ? { answerBackend } : {}), error, durationSec, costUsd, tokens, ...(byCli ? { byCli } : {}) };
      return { ...push(s, { kind: "discussion", discussion: view }), discussion: null };
    }
    case "permission.requested":
      return { ...s, permissions: [...s.permissions, { role: e.role, ...(e.member ? { member: e.member } : {}), agent: e.agent, request: e.request }] };
    case "permission.answered": {
      const ask = s.permissions.find((p) => p.request.id === e.id);
      const rest = { ...s, permissions: s.permissions.filter((p) => p.request.id !== e.id) };
      return ask ? push(rest, { kind: "permission", agent: ask.agent, role: ask.role, label: ask.request.label, rules: ask.request.rules, answer: e.answer }) : rest;
    }
    case "clarification.requested":
      // One request waits once, whatever asks twice (a resumed run shows its saved question again).
      return s.questions.some((r) => r.id === e.request.id) ? s : { ...s, questions: [...s.questions, e.request] };
    case "clarification.answered":
      return endQuestion(s, e.id, "answered", e.answers);
    case "clarification.closed":
      return endQuestion(s, e.id, e.status);
    case "team.started":
      return {
        ...push(s, { kind: "info", text: `── team run ${e.runId}: ${e.members.map((m) => m.name).join(", ")} ──` }),
        team: { runId: e.runId, phase: "INTAKE", members: e.members, tasks: [], working: {} },
      };
    case "team.phase":
      if (!s.team || s.team.runId !== e.runId) return s;
      return s.team.phase === e.phase ? s : { ...push(s, { kind: "info", text: `── team: ${e.phase.toLowerCase()} ──` }), team: { ...s.team, phase: e.phase } };
    case "team.task": {
      if (!s.team) return s;
      const tasks = s.team.tasks.some((x) => x.id === e.task.id) ? s.team.tasks.map((x) => (x.id === e.task.id ? e.task : x)) : [...s.team.tasks, e.task];
      return { ...s, team: { ...s.team, tasks } };
    }
    case "team.member": {
      if (!s.team) return s;
      const working = { ...s.team.working };
      if (e.state === "busy") working[e.member] = { job: e.job ?? "work", task: e.task, since: now, last: null };
      else delete working[e.member];
      return { ...s, team: { ...s.team, working } };
    }
    case "team.activity": {
      const w = s.team?.working[e.member];
      if (!s.team || !w || e.activity.kind === "think") return s;
      return { ...s, team: { ...s.team, working: { ...s.team.working, [e.member]: { ...w, last: e.activity.label } } } };
    }
    case "team.retry":
      return push(s, { kind: "note", text: `${e.member} retries (${e.attempt}/${e.max}): ${e.reason.split("\n")[0]}` });
    case "team.message":
      // Your own words are on the screen already; a decision's words come with its answer.
      return e.from === "pm" ? push(s, { kind: "pm", text: e.text }) : s;
    case "team.document":
      return push(s, { kind: "artifact", title: e.title, body: e.text });
    case "team.finished":
      return {
        ...push(s, { kind: "info", text: e.outcome === "done" ? `── team run ${e.runId}: done ──` : `── team run ${e.runId}: ${e.outcome} ──` }),
        team: e.outcome === "done" || e.outcome === "aborted" ? null : s.team ? { ...s.team, working: {} } : null,
        questions: s.questions.filter((r) => r.teamRunId !== e.runId || e.outcome === "waiting"),
      };
    case "research.started":
      return push(s, { kind: "info", text: `── research run ${e.runId}: ${e.members.map((m) => m.name).join(", ")} ──` });
    case "research.phase":
      return push(s, { kind: "info", text: `── research: ${e.phase.toLowerCase()} ──` });
    case "research.retry":
      return push(s, { kind: "note", text: `${e.member} retries (${e.attempt}/${e.max}): ${e.reason.split("\n")[0]}` });
    case "research.job": {
      const j = e.job;
      if (s.jobs?.[j.id] === j.state) return s;
      const jobs = { ...s.jobs, [j.id]: j.state };
      const took = duration(jobSeconds(j));
      const attempts = j.attempt > 1 ? `, ${j.attempt} attempts` : "";
      const text = j.state === "running" ? `▸ ${j.member} (${j.cli === "claude" ? "Claude Code" : "Codex"}${j.model ? ` · ${modelName(j.model)}` : ""}): ${j.title}`
        : j.state === "done" ? `✓ ${j.member}: ${j.title}: ${j.result ?? "done"} (${[took + attempts, cliTokensText(j.cli, j.costUsd, j.tokens)].filter(Boolean).join(", ")})`
          : j.state === "failed" ? `✗ ${j.member}: ${j.title} failed (${took}${attempts}): ${j.error ?? "no reason given"}`
            : `■ ${j.member}: ${j.title} stopped (${took})`;
      return { ...push(s, { kind: "note", text }), jobs };
    }
    case "research.run": {
      const r = e.run;
      if (r.state === "proposed" || s.expRuns?.[r.id] === r.state) return s;
      const expRuns = { ...s.expRuns, [r.id]: r.state };
      const what = `${r.id} ${r.idea} ${r.kind === "eval" ? `evaluator on ${r.name}` : r.name}${r.seed !== null ? ` seed ${r.seed}` : ""}`;
      const metrics = r.metrics ? `: ${Object.entries(r.metrics).map(([k, v]) => `${k} ${Number(v.toPrecision(4))}`).join(", ")}` : "";
      const text = r.state === "running" ? `▸ run ${what}: \`${r.command}\``
        : r.state === "done" ? `✓ run ${what}${metrics}`
          : r.state === "queued" || r.state === "waiting" ? `· run ${what}: ${r.state === "queued" ? "queued" : "waiting for its outputs"}`
            : r.state === "skipped" ? `■ run ${what}: skipped`
              : `✗ run ${what}: ${r.state.replace("_", " ")}${r.error ? `: ${r.error}` : ""}`;
      return { ...push(s, { kind: "note", text }), expRuns };
    }
    case "research.progress":
      return s.progress === e.text ? s : { ...push(s, { kind: "note", text: `· ${e.text}` }), progress: e.text };
    case "research.message":
      // Your own words are on the screen already; a decision's words come with its answer.
      return e.from === "advisor" ? push(s, { kind: "pm", text: e.text, who: "Advisor" }) : s;
    case "research.document":
      return push(s, { kind: "artifact", title: e.title, body: e.text });
    case "research.autopilot":
      return push(s, { kind: "info", text: `Autopilot: ${e.text}` });
    case "research.finished":
      return {
        // Where the dossier went is the advisor's last answer, just above.
        ...push(s, { kind: "info", text: `── research run ${e.runId}: ${e.outcome} ──` }),
        questions: s.questions.filter((r) => r.researchRunId !== e.runId || e.outcome === "waiting"),
      };
    case "usage.summary":
      return push(s, { kind: "info", text: usageSummaryText(e.of, e.usage, e.total) });
    case "run.finished": {
      // A deferred decision (non-interactive, or "Decide later") keeps the reason in scrollback.
      const withReview = e.phase === "HUMAN_REVIEW" && s.humanReview ? push(s, { kind: "review", review: s.humanReview }) : s;
      return {
        ...push(withReview, {
          kind: "finish", phase: e.phase, runId: e.runId, reportPath: e.reportPath, summary: e.summary, chat: s.chat,
          ...(e.phase === "HUMAN_REVIEW" && s.humanReview ? { reason: s.humanReview.reason } : {}),
        }),
        finished: { phase: e.phase, reportPath: e.reportPath, exitCode: e.exitCode }, current: null, humanReview: null, permissions: [], questions: [],
      };
    }
    default:
      return s;
  }
}
