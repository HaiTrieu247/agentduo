// What the sidebar shows, as plain data. The extension host keeps one copy (so a hidden or reloaded view gets a
// snapshot) and the webview another, both driven by the same actions through `reduce`. No DOM here.
import type { ChatStatus } from "@agentduo/engine/chat/chat";
import type { Attachment } from "@agentduo/engine/inputs/attachment-types";
import type { ClarificationAnswer, ClarificationEntry, ClarificationQuestion, ClarificationRequest, ClarificationStatus } from "@agentduo/engine/clarification/clarification";
import { AGENT_NAMES, CLAUDE_EFFORTS, CLAUDE_MODELS, CODEX_EFFORTS, modelName, type Backend, type PipelineMode } from "@agentduo/engine/chat/commands";
import type { CodexCatalog } from "@agentduo/engine/config/models";
import type { SettingsView } from "@agentduo/engine/config/settings";
import type { UsageReport } from "@agentduo/engine/system/usage";
import type { EarlierTask, Exchange } from "@agentduo/engine/workflow/state";
import type {
  Activity, Agent, BudgetView, DiscussionPlace, DiscussionStatus, DuoEvent, HistoryEntry, HumanReview, Message, ModelIdentity, ModelMap, Party, PermissionAnswer, PermissionRequest,
  Phase, Role, RoundInfo, TurnStatus, UsageByCli, Verdict,
} from "@agentduo/engine/events";
import { answerActivities, resumeHint, resumeLabel, withObserved } from "@agentduo/engine/format";
import { addCliAmount, type CliAmounts } from "@agentduo/engine/cli-usage";
import type { ArtifactName, DecisionChoice, PipelineStep, Problem, UiUpdate } from "./protocol.js";
import type { TeamMemberView, TeamPhase, TeamTaskView } from "@agentduo/engine/team/model";
import type { CheckTable } from "@agentduo/engine/research/dossier";
import type { ExpRun, ResearchJobRecord, ResearchPhase } from "@agentduo/engine/research/model";
import type { ResearchMemberView } from "@agentduo/engine/events";

/** A team run of this tab (packages/engine/src/team): its phase, members and tasks, and what each member does now. */
export interface TeamCard {
  runId: string;
  request: string;
  phase: TeamPhase;
  members: TeamMemberView[];
  tasks: TeamTaskView[];
  working: Array<{ member: string; job: string; task: string | null; since: number; last: string | null }>;
  /** How it last ended in this tab (stopped, waiting…); null while it runs. */
  outcome: string | null;
}

/** A research run of this tab (packages/engine/src/research): its phase, members, who works now, and the ledgers' counts. */
export interface ResearchCard {
  runId: string;
  request: string;
  phase: ResearchPhase;
  members: ResearchMemberView[];
  working: Array<{ member: string; job: string; unit: string | null; since: number; last: string | null }>;
  counts: CheckTable | null;
  /** Where phase 2 or 3 stands, in a line (each experiment's step; the paper's version); absent before phase 2. */
  progress?: string | null;
  /** How it last ended in this tab (stopped, waiting…); null while it runs. */
  outcome: string | null;
}

/** Kept in the view; older items stay in the run's files (events.jsonl, report.md, logs/). */
export const MAX_TIMELINE = 400;
export const MAX_ACTIVITIES = 150;
/** What a research job's row keeps of what it did: the latest ones (its logs keep every one). */
export const MAX_JOB_ACTIVITIES = 30;
/**
 * The answers' text the view keeps, apart from MAX_TIMELINE: past it the oldest turns go, whole, but never the latest
 * answer and its question, however long (no answer is ever cut). The conversation's logs keep every answer in full.
 */
export const MAX_ANSWER_CHARS = 2_000_000;

/**
 * choose-folder: the window has several folders and none is chosen, so nothing runs yet (with no folder open, agentduo
 * works in the home folder); starting: the worker is coming up; dormant: ready, no lock held; active: a chat session
 * holds the workspace lock; ended: /quit gave it back; stopped: the worker is gone.
 */
export type SessionState = "choose-folder" | "starting" | "dormant" | "active" | "ended" | "stopped";

export interface StepCard {
  phase: Phase;
  round: number;
  role?: Role;
  agent?: Party;
  startedAt: number;
  activities: Activity[];
  /** Activities dropped from the view to keep it light (the run's logs keep them all). */
  dropped: number;
  message?: Message;
  entry?: HistoryEntry;
  durationSec?: number;
  costUsd?: number;
  tokens?: number;
  /** The CLI whose call the step was (its tokens are that CLI's); absent: no agent call, or a view saved before. */
  backend?: Agent;
}

/** A question of the chat and its answer; `model` is fixed when it starts, and only this call's own stream confirms it. */
export interface TurnCard {
  turnId: string;
  backend: Agent;
  model: ModelIdentity;
  startedAt: number;
  activities: Activity[];
  dropped: number;
  status?: TurnStatus;
  answer?: string | null;
  error?: string | null;
  durationSec?: number;
  costUsd?: number;
  tokens?: number;
  /** A /discuss turn: its step, and a review's verdict. */
  discussion?: DiscussionPlace & { verdict?: Verdict | null };
}

/** A /discuss: its turns as they finish, then how it ended and its answer (Codex's synthesis, or the latest version). */
export interface DiscussionCard {
  id: string;
  question: string;
  answerer: Agent;
  critic: Agent;
  maxRounds: number;
  startedAt: number;
  turns: TurnCard[];
  status?: DiscussionStatus;
  rounds?: number;
  answer?: string | null;
  /** Who wrote `answer`; absent (a card saved before synthesis): the answerer. */
  answerBackend?: Agent;
  error?: string | null;
  durationSec?: number;
  costUsd?: number;
  tokens?: number;
}

export type TimelineItem = { id: string } & (
  /** `to`: the agent the message went to as a question; `pipeline`: sent as a task with the Pipeline button; `discuss`: a question to discuss. */
  | { kind: "user"; text: string; to?: Backend; pipeline?: boolean; discuss?: boolean; attachments?: Attachment[]; pm?: boolean; team?: boolean; research?: boolean; advisor?: boolean }
  | { kind: "info"; text: string; tone: "info" | "error" }
  | { kind: "run"; runId: string; task: string }
  | { kind: "step"; step: StepCard }
  | { kind: "answer"; turn: TurnCard }
  | { kind: "discussion"; discussion: DiscussionCard }
  | { kind: "warning"; text: string }
  | { kind: "permission"; agent: Party; role?: Role; label: string; rules: string[]; answer: PermissionAnswer }
  | { kind: "review"; review: HumanReview }
  /** A question an agent asked the user, once over: the questions, and what was answered (or how it ended). `member`: a team's PM. */
  | {
    kind: "question"; requestId: string; agent: Party; role?: Role; member?: string; questions: ClarificationQuestion[]; answers?: ClarificationAnswer[];
    status: ClarificationStatus | "deferred";
  }
  /** What a team's PM (or a research run's advisor: `who`) says to the user, and what it shows beside it. */
  | { kind: "pm"; text: string; who?: string }
  | { kind: "document"; docKind: "brief" | "plan" | "acceptance" | "ideas" | "dossier" | "setup" | "batch" | "experiments" | "paper"; title: string; text: string }
  /** A run of a research experiment (phase 2): its record as the run last sent it (its command, where, state, metrics). */
  | { kind: "exprun"; run: ExpRun }
  /**
   * A research run's member call (a job): its record as the run last sent it, the latest of what it did, when it last
   * showed output (`lastAt`, this tab's clock) and its tokens so far while it runs.
   */
  | { kind: "job"; job: ResearchJobRecord; activities: Activity[]; dropped: number; lastAt: number | null; tokens: number | null }
  | { kind: "finish"; phase: string; runId: string; summary?: string }
  /** What a run, a /discuss or a team or research stretch used by CLI, once it was over (only while display.usage_summary is on). */
  | { kind: "usage"; of: "run" | "discussion" | "team" | "research"; usage: UsageByCli; total?: UsageByCli }
);

/** A file of the composer: being stored, waiting to go with the next message, or one that could not be attached. */
export interface AttachmentChip {
  /** The tab's name for it: its upload's key, or the attachment's id when the worker named it first (/attach). */
  key: string;
  status: "uploading" | "ready" | "error";
  name: string;
  /** What the worker stored; null until then. */
  attachment: Attachment | null;
  error: string | null;
}

export interface PendingPermission {
  /** A team member asking (packages/engine/src/team). */
  member?: string;
  /** Absent when Claude asks while answering a question of the chat. */
  role?: Role;
  agent: Party;
  request: PermissionRequest;
}

export interface PendingDecision {
  id: string;
  review: HumanReview;
  views: ArtifactName[];
}

export interface ViewState {
  /** The worker the pending questions belong to; answers carry it back so a stale one is refused. */
  generation: number;
  session: SessionState;
  workspace: string | null;
  version: string | null;
  pipeline: PipelineStep[];
  status: ChatStatus;
  /** Claude's permission mode: manual, acceptEdits, auto, or another one Claude Code has. */
  mode: string;
  /** Who a plain message goes to. */
  recipient: Backend;
  /** Null until the worker has said (a new worker starts over). */
  models: ModelMap | null;
  settings: SettingsView | null;
  /** The models Codex offers, for the settings' picker; null until the worker has read them. */
  catalog: { codex: CodexCatalog } | null;
  /** The tab's latest /usage, for its usage panel (which the webview opens for a new report); null until there is one. */
  usage: UsageReport | null;
  problem: Problem | null;
  run: { id: string; task: string } | null;
  /** The phase the run finished in (DONE, ABORTED, HUMAN_REVIEW, INTERRUPTED); null while it runs. */
  ended: string | null;
  current: StepCard | null;
  /** The question being answered now (in a discussion, its turn under way). */
  turn: TurnCard | null;
  /** The /discuss under way. */
  discussion: DiscussionCard | null;
  /** Where the conversation's logs (every answer in full) are, once there is one. */
  logs: string | null;
  reached: Phase[];
  /** The phase whose step was stopped (Esc, /stop): reached, but not done. */
  stopped: Phase | null;
  planning: RoundInfo;
  impl: RoundInfo;
  /** The run's budget when its current step started; absent or null: it has none (or a view saved before budgets). */
  budget?: BudgetView | null;
  /** The run's pipeline mode as its current step started; absent: none said (auto before its first plan, or a view saved before modes). */
  runMode?: PipelineMode;
  totals: { costUsd: number; tokens: number };
  live: { costUsd: number; tokens: number };
  /** `totals` and `live` by CLI, so no line hides which CLI spent them. Absent in a view saved before: only the totals show. */
  totalsBy?: CliAmounts;
  liveBy?: CliAmounts;
  decision: PendingDecision | null;
  permissions: PendingPermission[];
  /** The agents' questions waiting for an answer, oldest first. Absent in a view saved before questions (none were waiting). */
  questions: ClarificationRequest[];
  /** The composer's files: the worker's waiting ones, those being stored, and those that failed. */
  attachments: AttachmentChip[];
  timeline: TimelineItem[];
  /** Timeline items dropped from the front. */
  dropped: number;
  seq: number;
  /** The tab's team run; absent in a view saved before teams. */
  team?: TeamCard | null;
  /** The tab's research run; absent in a view saved before research runs. */
  research?: ResearchCard | null;
}

export type ViewAction =
  | { type: "event"; event: DuoEvent; now: number }
  | { type: "ui"; update: UiUpdate }
  | { type: "user"; text: string; pipeline?: boolean; discuss?: boolean; team?: boolean; research?: boolean }
  | { type: "note"; text: string; tone: "info" | "error" }
  | { type: "workspace"; session: SessionState; workspace: string | null; generation: number }
  | {
    type: "initialized"; version: string; workspace: string; pipeline: PipelineStep[]; mode: string; recipient?: Backend; models?: ModelMap;
    settings?: SettingsView | null;
  }
  | { type: "problem"; problem: Problem | null }
  | { type: "decision.open"; id: string; review: HumanReview; views: ArtifactName[] }
  | { type: "decision.closed"; id: string }
  /** A file of the composer goes to the worker (key: the upload's), is stored, fails, or is let go. */
  | { type: "attachment.uploading"; key: string; name: string }
  | { type: "attachment.ready"; key: string; attachment: Attachment }
  | { type: "attachment.failed"; key: string; name: string; error: string }
  | { type: "attachment.dismissed"; key: string };

export function initialState(session: SessionState = "starting", workspace: string | null = null, generation = 0): ViewState {
  return {
    generation, session, workspace, version: null, pipeline: [], status: "idle", mode: "manual", recipient: "codex", models: null, settings: null, catalog: null, usage: null, problem: null,
    run: null, ended: null, current: null, turn: null, discussion: null, logs: null, reached: [], stopped: null,
    planning: { round: 1, limit: 0 }, impl: { round: 0, limit: 0 }, totals: { costUsd: 0, tokens: 0 }, live: { costUsd: 0, tokens: 0 }, totalsBy: {}, liveBy: {},
    decision: null, permissions: [], questions: [], attachments: [], timeline: [], dropped: 0, seq: 0, team: null, research: null,
  };
}

/** The job `member` runs now (one at a time), changed by `change`; the view as it was when it runs none. */
function withJobItem(s: ViewState, member: string, change: (item: Extract<TimelineItem, { kind: "job" }>) => TimelineItem): ViewState {
  const i = s.timeline.findLastIndex((x) => x.kind === "job" && x.job.member === member && x.job.state === "running");
  if (i < 0) return s;
  const timeline = s.timeline.slice();
  timeline[i] = change(timeline[i] as Extract<TimelineItem, { kind: "job" }>);
  return { ...s, timeline };
}

/** A job's activities, updated in place by id, keeping the latest MAX_JOB_ACTIVITIES. */
function jobActivity(item: { activities: Activity[]; dropped: number }, activity: Activity): { activities: Activity[]; dropped: number } {
  const i = item.activities.findIndex((a) => a.id === activity.id);
  if (i >= 0) {
    const activities = item.activities.slice();
    activities[i] = activity;
    return { activities, dropped: item.dropped };
  }
  const activities = [...item.activities, activity];
  const over = Math.max(0, activities.length - MAX_JOB_ACTIVITIES);
  return { activities: over ? activities.slice(over) : activities, dropped: item.dropped + over };
}

/**
 * A research or team run's divider, once (a resumed run starts again): it is how the view knows the run as one it showed,
 * so a conversation's record never brings it back as another window's (withRecord).
 */
function runDivider(s: ViewState, runId: string, request: string): ViewState {
  return s.timeline.some((i) => i.kind === "run" && i.runId === runId) ? s : push(s, { kind: "run", runId, task: request });
}

function onResearch(s: ViewState, e: Extract<DuoEvent, { type: `research.${string}` }>, now: number): ViewState {
  const r = s.research ?? null;
  switch (e.type) {
    case "research.started":
      return { ...runDivider(s, e.runId, e.request), research: { runId: e.runId, request: e.request, phase: "BRIEF", members: e.members, working: [], counts: null, progress: null, outcome: null } };
    case "research.phase":
      return r && r.runId === e.runId ? { ...s, research: { ...r, phase: e.phase } } : s;
    case "research.member": {
      if (!r) return s;
      const working = r.working.filter((w) => w.member !== e.member);
      if (e.state === "busy") working.push({ member: e.member, job: e.job ?? "", unit: e.unit, since: now, last: null });
      return { ...s, research: { ...r, working } };
    }
    case "research.activity": {
      if (e.activity.kind === "think") return s;
      const next = withJobItem(s, e.member, (item) => ({ ...item, ...jobActivity(item, e.activity), lastAt: now }));
      return r ? { ...next, research: { ...r, working: r.working.map((w) => (w.member === e.member ? { ...w, last: e.activity.label } : w)) } } : next;
    }
    case "research.usage":
      return withJobItem(s, e.member, (item) => ({ ...item, lastAt: now, ...(e.tokens !== undefined ? { tokens: e.tokens } : {}) }));
    case "research.job": {
      const i = s.timeline.findLastIndex((x) => x.kind === "job" && x.job.id === e.job.id);
      if (i < 0) return push(s, { kind: "job", job: e.job, activities: [], dropped: 0, lastAt: now, tokens: null });
      const timeline = s.timeline.slice();
      const item = timeline[i] as Extract<TimelineItem, { kind: "job" }>;
      timeline[i] = { ...item, job: e.job, ...(e.job.state !== "running" ? { tokens: null } : {}) };
      return { ...s, timeline };
    }
    case "research.ledger":
      return r && r.runId === e.runId ? { ...s, research: { ...r, counts: e.counts } } : s;
    case "research.progress":
      return r && r.runId === e.runId ? { ...s, research: { ...r, progress: e.text } } : s;
    case "research.run": {
      // One row per run, drawn anew as it changes; the evaluator's own runs too (they are commands you approved).
      const i = s.timeline.findLastIndex((x) => x.kind === "exprun" && x.run.id === e.run.id);
      if (i < 0) return push(s, { kind: "exprun", run: e.run });
      const timeline = s.timeline.slice();
      timeline[i] = { ...(timeline[i] as Extract<TimelineItem, { kind: "exprun" }>), run: e.run };
      return { ...s, timeline };
    }
    case "research.retry":
      // The job's row shows it (its attempts and why), from the run's research.job.
      return s;
    case "research.message":
      // Your own words are in the timeline already (the composer put them there).
      return e.from === "advisor" ? push(s, { kind: "pm", text: e.text, who: "Advisor" }) : s;
    case "research.document":
      return push(s, { kind: "document", docKind: e.kind, title: e.title, text: e.text });
    case "research.autopilot":
      return push(s, { kind: "info", text: `Autopilot: ${e.text}`, tone: "info" });
    case "research.finished": {
      // A done run's last word is the advisor's answer (its summary, and where the dossier is): nothing more to add.
      const over = e.outcome === "done" || e.outcome === "aborted";
      return { ...s, research: over ? null : r ? { ...r, working: [], outcome: e.outcome } : null };
    }
    default:
      return s;
  }
}

function onTeam(s: ViewState, e: Extract<DuoEvent, { type: `team.${string}` }>, now: number): ViewState {
  const team = s.team ?? null;
  switch (e.type) {
    case "team.started":
      return {
        ...push(runDivider(s, e.runId, e.request), { kind: "info", text: `Team run ${e.runId}: ${e.members.map((m) => m.name).join(", ")}. You talk to the PM.`, tone: "info" }),
        team: { runId: e.runId, request: e.request, phase: "INTAKE", members: e.members, tasks: [], working: [], outcome: null },
      };
    case "team.phase":
      return team && team.runId === e.runId ? { ...s, team: { ...team, phase: e.phase } } : s;
    case "team.task": {
      if (!team) return s;
      const tasks = team.tasks.some((t) => t.id === e.task.id) ? team.tasks.map((t) => (t.id === e.task.id ? e.task : t)) : [...team.tasks, e.task];
      return { ...s, team: { ...team, tasks } };
    }
    case "team.member": {
      if (!team) return s;
      const working = team.working.filter((w) => w.member !== e.member);
      if (e.state === "busy") working.push({ member: e.member, job: e.job ?? "work", task: e.task, since: now, last: null });
      return { ...s, team: { ...team, working } };
    }
    case "team.activity": {
      if (!team || e.activity.kind === "think") return s;
      return { ...s, team: { ...team, working: team.working.map((w) => (w.member === e.member ? { ...w, last: e.activity.label } : w)) } };
    }
    case "team.retry":
      return push(s, { kind: "warning", text: `${e.member} retries (${e.attempt}/${e.max}): ${e.reason.split("\n")[0]}` });
    case "team.message":
      // Your own words are in the timeline already (the composer put them there).
      return e.from === "pm" ? push(s, { kind: "pm", text: e.text }) : s;
    case "team.document":
      return push(s, { kind: "document", docKind: e.kind, title: e.title, text: e.text });
    case "team.finished": {
      const over = e.outcome === "done" || e.outcome === "aborted";
      const next = e.summary && e.outcome === "done" ? push(s, { kind: "info", text: e.summary, tone: "info" }) : s;
      return { ...next, team: over ? null : team ? { ...team, working: [], outcome: e.outcome } : null };
    }
    default:
      return s;
  }
}

/**
 * The worker's waiting files, as the composer shows them: a stored file stays only while it waits; one the worker has
 * that the tab did not store (an /attach typed in it) is added; files being stored, and failed ones, stay as they are.
 */
function reconcile(chips: AttachmentChip[], files: Attachment[]): AttachmentChip[] {
  const kept = chips.filter((c) => c.status !== "ready" || files.some((f) => f.id === c.attachment?.id));
  const known = new Set(kept.flatMap((c) => (c.attachment ? [c.attachment.id] : [])));
  return [...kept, ...files.filter((f) => !known.has(f.id)).map((f): AttachmentChip => ({ key: f.id, status: "ready", name: f.name, attachment: f, error: null }))];
}

/** The files that went with the message just sent join it, its last message in the timeline. */
function sentWith(s: ViewState, files: Attachment[]): ViewState {
  const i = s.timeline.findLastIndex((x) => x.kind === "user");
  const item = s.timeline[i];
  if (!item || item.kind !== "user" || !files.length) return s;
  const timeline = s.timeline.slice();
  timeline[i] = { ...item, attachments: files };
  return { ...s, timeline };
}

function onAttachment(s: ViewState, a: Extract<ViewAction, { type: `attachment.${string}` }>): ViewState {
  const chips = s.attachments;
  switch (a.type) {
    case "attachment.uploading":
      return chips.some((c) => c.key === a.key) ? s : { ...s, attachments: [...chips, { key: a.key, status: "uploading", name: a.name, attachment: null, error: null }] };
    case "attachment.ready":
      // The worker may have said first (its list of waiting files): that chip gives way to the tab's own.
      if (!chips.some((c) => c.key === a.key)) return s;
      return {
        ...s, attachments: chips.filter((c) => c.key === a.key || c.attachment?.id !== a.attachment.id)
          .map((c) => (c.key === a.key ? { ...c, status: "ready", name: a.attachment.name, attachment: a.attachment, error: null } : c)),
      };
    case "attachment.failed": {
      const chip: AttachmentChip = { key: a.key, status: "error", name: a.name, attachment: null, error: a.error };
      return { ...s, attachments: chips.some((c) => c.key === a.key) ? chips.map((c) => (c.key === a.key ? chip : c)) : [...chips, chip] };
    }
    case "attachment.dismissed":
      return { ...s, attachments: chips.filter((c) => c.key !== a.key) };
  }
}

type ItemContent = TimelineItem extends infer T ? (T extends { id: string } ? Omit<T, "id"> : never) : never;

const answerChars = (item: TimelineItem) => item.kind === "answer" ? item.turn.answer?.length ?? 0
  : item.kind === "discussion" ? item.discussion.turns.reduce((n, t) => n + (t.answer?.length ?? 0), item.discussion.answer?.length ?? 0) : 0;

/** The items the view never drops: the latest answer (or discussion) and the message it answers. */
function keptItems(timeline: TimelineItem[]): Set<number> {
  const answer = timeline.findLastIndex((i) => i.kind === "answer" || i.kind === "discussion");
  if (answer < 0) return new Set();
  const question = timeline.findLastIndex((i, n) => n < answer && i.kind === "user");
  return new Set(question < 0 ? [answer] : [question, answer]);
}

/**
 * Appends, then keeps the view within MAX_TIMELINE items and MAX_ANSWER_CHARS of answers. Each message of the user
 * starts a turn: the oldest turns go whole, but never the last one nor the one holding the latest answer, which stays
 * with its question whatever its size. Only if that is not enough do single items go, oldest first.
 */
/** A CLI's running totals for its current call (each report replaces the last; a missing figure keeps the one before). */
function liveOf(by: CliAmounts | undefined, cli: Agent, costUsd?: number, tokens?: number): CliAmounts {
  const was = by?.[cli] ?? { costUsd: 0, tokens: 0 };
  return { ...by, [cli]: { costUsd: costUsd ?? was.costUsd, tokens: tokens ?? was.tokens } };
}

function push(s: ViewState, item: ItemContent): ViewState {
  const timeline = [...s.timeline, { ...item, id: `${item.kind}-${s.seq}` } as TimelineItem];
  const kept = keptItems(timeline);
  const gone = new Set<number>();
  let count = timeline.length;
  let chars = timeline.reduce((n, i) => n + answerChars(i), 0);
  // Answer text that dropping can give back: a kept answer over the budget alone drops nothing.
  let loose = timeline.reduce((n, it, i) => n + (kept.has(i) ? 0 : answerChars(it)), 0);
  const over = () => count > MAX_TIMELINE || (chars > MAX_ANSWER_CHARS && loose > 0);
  const drop = (i: number) => {
    gone.add(i);
    count--;
    chars -= answerChars(timeline[i]!);
    loose -= answerChars(timeline[i]!);
  };
  const starts = timeline.flatMap((it, i) => (i === 0 || it.kind === "user" ? [i] : []));
  for (let t = 0; t + 1 < starts.length && over(); t++) {
    const [from, to] = [starts[t]!, starts[t + 1]!];
    if ([...kept].some((k) => k >= from && k < to)) continue;
    for (let i = from; i < to; i++) drop(i);
  }
  for (let i = 0; i < timeline.length && over(); i++) if (!gone.has(i) && !kept.has(i)) drop(i);
  return { ...s, timeline: gone.size ? timeline.filter((_, i) => !gone.has(i)) : timeline, dropped: s.dropped + gone.size, seq: s.seq + 1 };
}

function newTurn(e: Extract<DuoEvent, { type: "turn.started" | "turn.finished" }>, now: number): TurnCard {
  return { turnId: e.turnId, backend: e.backend, model: e.model, startedAt: now, activities: [], dropped: 0, ...(e.discussion ? { discussion: e.discussion } : {}) };
}

/** The message a discussion answers is one to discuss: typed as /discuss, or sent with the Discuss route. */
function discussed(s: ViewState, question: string): ViewState {
  const i = s.timeline.findLastIndex((x) => x.kind === "user");
  const item = s.timeline[i];
  if (!item || item.kind !== "user" || item.discuss || item.text.replace(/^\/discuss\s+/, "").trim() !== question.trim()) return s;
  const timeline = s.timeline.slice();
  timeline[i] = { ...item, discuss: true };
  return { ...s, timeline };
}

/** The turn's activities, updated in place by id (as a step's are), keeping only the latest ones. */
function turnActivity(t: TurnCard, activity: Activity): TurnCard {
  const i = t.activities.findIndex((a) => a.id === activity.id);
  if (i >= 0) {
    const activities = t.activities.slice();
    activities[i] = activity;
    return { ...t, activities };
  }
  const activities = [...t.activities, activity];
  const over = Math.max(0, activities.length - MAX_ACTIVITIES);
  return { ...t, activities: over ? activities.slice(over) : activities, dropped: t.dropped + over };
}

/** The user's message the turn answers learns where it went (the worker decided, not the view). */
function addressed(s: ViewState, question: string, to: Backend): ViewState {
  const i = s.timeline.findLastIndex((x) => x.kind === "user");
  const item = s.timeline[i];
  if (!item || item.kind !== "user" || item.to || item.pipeline || item.text.replace(/^\/(claude|codex)(\s+--)?\s+/, "").trim() !== question.trim()) return s;
  const timeline = s.timeline.slice();
  timeline[i] = { ...item, to };
  return { ...s, timeline };
}

function newStep(phase: Phase, round: number, now: number, role?: Role, agent?: Party): StepCard {
  return { phase, round, role, agent, startedAt: now, activities: [], dropped: 0 };
}

/** Activities are re-sent with the same id when their status changes: update in place, never append twice. */
function withActivity(s: ViewState, activity: Activity): ViewState {
  const cur = s.current;
  if (!cur) return s;
  const i = cur.activities.findIndex((a) => a.id === activity.id);
  let activities: Activity[];
  let dropped = cur.dropped;
  if (i >= 0) {
    activities = cur.activities.slice();
    activities[i] = activity;
  } else {
    activities = [...cur.activities, activity];
    if (activities.length > MAX_ACTIVITIES) {
      dropped += activities.length - MAX_ACTIVITIES;
      activities = activities.slice(-MAX_ACTIVITIES);
    }
  }
  return { ...s, current: { ...cur, activities, dropped } };
}

function onEvent(s: ViewState, e: DuoEvent, now: number): ViewState {
  switch (e.type) {
    case "run.started":
      return push({ ...s, run: { id: e.runId, task: e.task }, ended: null, reached: [], stopped: null, current: null }, { kind: "run", runId: e.runId, task: e.task });
    case "team.started": case "team.phase": case "team.task": case "team.member": case "team.activity": case "team.retry": case "team.message":
    case "team.document": case "team.finished":
      return onTeam(s, e, now);
    case "research.started": case "research.phase": case "research.member": case "research.activity": case "research.ledger": case "research.retry":
    case "research.usage": case "research.job": case "research.run": case "research.progress":
    case "research.message": case "research.document": case "research.autopilot": case "research.finished":
      return onResearch(s, e, now);
    case "phase.started":
      return {
        ...s, current: newStep(e.phase, e.round, now, e.role, e.agent), stopped: null, planning: e.planning, impl: e.impl, budget: e.budget ?? null,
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
      return withActivity(s, { id: `gate-${e.name}`, kind: "command", label: `gate  ${e.name}: ${e.command}`, command: e.command, status: "running" });
    case "gate.completed":
      return withActivity(s, {
        id: `gate-${e.name}`, kind: "command", label: `gate  ${e.name}: ${e.command}`, command: e.command, status: e.passed ? "ok" : "error", exitCode: e.exitCode ?? undefined,
      });
    case "message": {
      const current = s.current ?? newStep("HUMAN_REVIEW", 0, now, undefined, e.message.from);
      return { ...s, current: { ...current, message: e.message } };
    }
    case "step.completed": {
      const base = s.current ?? newStep(e.entry.phase, e.entry.round, now);
      const step: StepCard = { ...base, round: base.round || e.entry.round, entry: e.entry, durationSec: e.durationSec, costUsd: e.costUsd, tokens: e.tokens, ...(e.backend ? { backend: e.backend } : {}) };
      return {
        ...push({ ...s, current: null }, { kind: "step", step }),
        // Per-step usage is final for its agent call; the live figures were running totals of that same call.
        totals: { costUsd: s.totals.costUsd + (e.costUsd ?? 0), tokens: s.totals.tokens + (e.tokens ?? 0) },
        live: { costUsd: 0, tokens: 0 }, liveBy: {},
        ...(e.backend ? { totalsBy: addCliAmount(s.totalsBy, e.backend, e.costUsd, e.tokens) } : {}),
      };
    }
    case "warning":
      return push(s, { kind: "warning", text: e.text });
    case "human.required":
      return { ...s, current: null };
    case "turn.started":
      return { ...(e.discussion ? s : addressed(s, e.question, e.backend)), turn: newTurn(e, now), live: { costUsd: 0, tokens: 0 }, liveBy: {} };
    case "turn.activity":
      return s.turn?.turnId === e.turnId ? { ...s, turn: turnActivity(s.turn, e.activity) } : s;
    case "turn.usage":
      return s.turn?.turnId === e.turnId
        ? { ...s, live: { costUsd: e.costUsd ?? s.live.costUsd, tokens: e.tokens ?? s.live.tokens }, liveBy: liveOf(s.liveBy, e.backend, e.costUsd, e.tokens) } : s;
    case "turn.model":
      return s.turn?.turnId === e.turnId ? { ...s, turn: { ...s.turn, model: withObserved(s.turn.model, e.model) } } : s;
    case "turn.finished": {
      const mine = s.turn?.turnId === e.turnId;
      const base = mine ? s.turn! : newTurn(e, now);
      const turn: TurnCard = {
        ...base, model: e.model, activities: answerActivities(base.activities, e.answer), status: e.status, answer: e.answer, error: e.error,
        durationSec: e.durationSec, costUsd: e.costUsd, tokens: e.tokens, ...(e.discussion ? { discussion: e.discussion } : {}),
      };
      const totals = { costUsd: s.totals.costUsd + (e.costUsd ?? 0), tokens: s.totals.tokens + (e.tokens ?? 0) };
      const totalsBy = addCliAmount(s.totalsBy, e.backend, e.costUsd, e.tokens);
      // A discussion's turn joins it; the discussion reaches the timeline whole, once it is over.
      if (e.discussion && s.discussion?.id === e.discussion.id) {
        return { ...s, turn: mine ? null : s.turn, logs: e.logDir, discussion: { ...s.discussion, turns: [...s.discussion.turns, turn] }, totals, totalsBy, live: { costUsd: 0, tokens: 0 }, liveBy: {} };
      }
      return {
        ...push({ ...s, turn: mine ? null : s.turn, logs: e.logDir }, { kind: "answer", turn }),
        // The final usage of the call is its total; the live figures were running totals of the same call.
        totals, totalsBy, live: { costUsd: 0, tokens: 0 }, liveBy: {},
      };
    }
    case "discussion.started":
      return {
        ...discussed(s, e.question),
        discussion: { id: e.discussionId, question: e.question, answerer: e.answerer, critic: e.critic, maxRounds: e.maxRounds, startedAt: now, turns: [] },
      };
    case "discussion.finished": {
      const base = s.discussion?.id === e.discussionId ? s.discussion
        : { id: e.discussionId, question: "", answerer: e.answerer, critic: e.critic, maxRounds: e.rounds, startedAt: now, turns: [] };
      const discussion: DiscussionCard = {
        ...base, status: e.status, rounds: e.rounds, answer: e.answer, ...(e.answerBackend ? { answerBackend: e.answerBackend } : {}), error: e.error,
        durationSec: e.durationSec, costUsd: e.costUsd, tokens: e.tokens,
      };
      // Its turns have counted their usage already.
      return push({ ...s, discussion: null, logs: e.logDir }, { kind: "discussion", discussion });
    }
    case "permission.requested":
      if (s.permissions.some((p) => p.request.id === e.request.id)) return s;
      return { ...s, permissions: [...s.permissions, { role: e.role, ...(e.member ? { member: e.member } : {}), agent: e.agent, request: e.request }] };
    case "permission.answered": {
      const ask = s.permissions.find((p) => p.request.id === e.id);
      const rest = { ...s, permissions: s.permissions.filter((p) => p.request.id !== e.id) };
      return ask ? push(rest, { kind: "permission", agent: ask.agent, role: ask.role, label: ask.request.label, rules: ask.request.rules, answer: e.answer }) : rest;
    }
    case "clarification.requested":
      // One request waits once, whatever shows it twice (a resumed run shows its saved question again).
      if ((s.questions ?? []).some((q) => q.id === e.request.id)) return s;
      return { ...s, questions: [...(s.questions ?? []), e.request] };
    case "clarification.answered":
      return endQuestion(s, e.id, "answered", e.answers);
    case "clarification.closed":
      return endQuestion(s, e.id, e.status);
    case "usage.summary":
      return push(s, { kind: "usage", of: e.of, usage: e.usage, ...(e.total ? { total: e.total } : {}) });
    case "run.finished": {
      // A deferred decision keeps its reason in the timeline.
      const review = e.phase === "HUMAN_REVIEW" && s.decision ? push(s, { kind: "review", review: s.decision.review }) : s;
      return {
        ...push(review, { kind: "finish", phase: e.phase, runId: e.runId, summary: e.summary }),
        current: null, stopped: e.phase === "INTERRUPTED" ? s.current?.phase ?? null : null, permissions: [], questions: [], decision: null, live: { costUsd: 0, tokens: 0 }, liveBy: {},
        ended: e.phase,
      };
    }
    default:
      return s;
  }
}

/** The question `id` is over: it leaves the waiting list and stays in the timeline with its outcome. One not waiting changes nothing. */
function endQuestion(s: ViewState, id: string, status: ClarificationStatus | "deferred", answers?: ClarificationAnswer[]): ViewState {
  const request = (s.questions ?? []).find((q) => q.id === id);
  if (!request) return s;
  const rest = { ...s, questions: s.questions.filter((q) => q.id !== id) };
  return push(rest, {
    kind: "question", requestId: id, agent: request.agent, ...(request.role ? { role: request.role } : {}), ...(request.member ? { member: request.member } : {}),
    questions: request.questions, ...(answers ? { answers } : {}), status,
  });
}

/**
 * A tab reopened: the questions of its conversation's ledger (packages/engine/src/clarification/clarification.ts) that its timeline does not show
 * yet are added, as they ended. A question still open belonged to a process that is gone: it is shown interrupted, never
 * as a form to answer.
 */
export function withLedger(s: ViewState, entries: readonly ClarificationEntry[]): ViewState {
  const shown = new Set(s.timeline.flatMap((t) => (t.kind === "question" ? [t.requestId] : [])));
  let next = s;
  for (const e of entries) {
    if (shown.has(e.id)) continue;
    next = push(next, {
      kind: "question", requestId: e.id, agent: e.agent, ...(e.role ? { role: e.role } : {}), questions: e.questions, ...(e.answers ? { answers: e.answers } : {}),
      status: e.status === "pending" ? "interrupted" : e.status,
    });
  }
  return next;
}

function onUi(s: ViewState, u: UiUpdate): ViewState {
  switch (u.type) {
    case "info":
      return push(s, { kind: "info", text: u.text, tone: u.tone ?? "info" });
    case "status":
      return { ...s, status: u.status };
    case "mode":
      return { ...s, mode: u.mode };
    case "recipient":
      return { ...s, recipient: u.backend };
    case "models":
      return { ...s, models: u.models };
    case "settings":
      return { ...s, settings: u.settings, mode: u.settings.claude.mode };
    case "catalog":
      return { ...s, catalog: { codex: u.codex } };
    case "usage":
      return { ...s, usage: u.report };
    case "attachments":
      return { ...s, attachments: reconcile(s.attachments, u.files) };
    case "sent":
      return sentWith(s, u.files);
    case "pipeline":
      return { ...s, pipeline: u.pipeline };
    case "session":
      return { ...s, session: u.session, ...(u.session === "active" ? { problem: null } : {}) };
    case "refused":
      return unsent(s, u.text);
  }
}

/** What a line says, whichever way it was sent: typed as /pipeline or /discuss, or with the composer's route. */
const said = (text: string) => text.trim().replace(/^\/(pipeline|discuss)(\s+|$)/, "").trim();

/**
 * The message that could not run (another agentduo works here) leaves the timeline: nothing was sent, and it goes back
 * to the composer. Only the last message, as sent, with nothing after it that answered it.
 */
function unsent(s: ViewState, text: string): ViewState {
  const i = s.timeline.findLastIndex((x) => x.kind === "user");
  const item = s.timeline[i];
  if (!item || item.kind !== "user" || item.attachments?.length || said(item.text) !== said(text)) return s;
  if (s.timeline.slice(i + 1).some((x) => x.kind === "answer" || x.kind === "discussion" || x.kind === "run")) return s;
  return { ...s, timeline: s.timeline.filter((_, n) => n !== i) };
}

// ------------------------------------------------------------------ a conversation another window continued
/** The exchanges, discussions and runs a view shows, by id (packages/engine/src/chat/conversation.ts gives each exchange its turn's). */
export function shownIds(s: ViewState): Set<string> {
  const ids = new Set<string>();
  for (const i of s.timeline) {
    if (i.kind === "answer") ids.add(i.turn.turnId);
    else if (i.kind === "discussion") ids.add(i.discussion.id);
    else if (i.kind === "run") ids.add(i.runId);
  }
  return ids;
}

/** `a` shows every exchange, discussion and run `b` shows (and maybe more). */
export function showsAllOf(a: ViewState, b: ViewState): boolean {
  const ids = shownIds(a);
  return [...shownIds(b)].every((id) => ids.has(id));
}

/** The model of an answer given in another window: its record does not say which. */
const modelElsewhere = (backend: Backend): ModelIdentity => ({
  backend, requested: null, configured: null, resolved: null, source: null, isDefault: true, status: "unresolved", reason: "answered in another agentduo window",
});

/** The record of a conversation, as far as a view shows it (ConversationRecord). */
export interface RecordView {
  recipient: Backend | null;
  exchanges: Exchange[];
  earlier: EarlierTask[];
  clarifications?: ClarificationEntry[];
}

/**
 * The view with what its conversation's record holds that it does not show: answers and discussions given in another
 * window (`duo`, the extension, the desktop), as a message and its answer, and pipeline runs started there, after the
 * last one it shows, in the record's order; the questions asked (withLedger), and the recipient. By id only: what has
 * none (saved before ids), or scrolled out of a view that dropped items, is never added again, so nothing shows twice.
 */
export function withRecord(s: ViewState, record: RecordView): ViewState {
  const shown = shownIds(s);
  const after = <T>(list: T[], id: (x: T) => string | undefined): T[] => {
    const last = list.findLastIndex((x) => { const k = id(x); return !!k && shown.has(k); });
    if (last < 0 && s.dropped > 0) return [];
    return list.slice(last + 1).filter((x) => { const k = id(x); return !!k && !shown.has(k); });
  };
  let next = s;
  for (const e of after(record.exchanges.filter((x) => !x.unfinished), (x) => x.id)) {
    next = push(next, { kind: "user", text: e.question, ...(e.discussedWith ? { discuss: true } : { to: e.backend }), ...(e.attachments?.length ? { attachments: e.attachments } : {}) });
    next = push(next, {
      kind: "answer", turn: { turnId: e.id!, backend: e.backend, model: modelElsewhere(e.backend), startedAt: 0, activities: [], dropped: 0, status: "success", answer: e.answer },
    });
  }
  for (const t of after(record.earlier, (x) => x.runId)) {
    next = push(next, { kind: "run", runId: t.runId!, task: t.task });
    next = push(next, { kind: "info", text: `Run ${t.runId} ran in another agentduo window: ${t.outcome}.`, tone: "info" });
  }
  next = withLedger(next, record.clarifications ?? []);
  if (record.recipient && record.recipient !== next.recipient) next = { ...next, recipient: record.recipient };
  return next;
}

export function reduce(s: ViewState, a: ViewAction): ViewState {
  switch (a.type) {
    case "event":
      return onEvent(s, a.event, a.now);
    case "ui":
      return onUi(s, a.update);
    case "user": {
      // While a team runs, a plain message is for its PM.
      const plain = !a.pipeline && !a.discuss && !a.team && !a.research && !a.text.trim().startsWith("/");
      const pm = plain && !!s.team && !s.team.outcome;
      // While a research run runs, a plain message is for its advisor.
      const advisor = plain && !pm && !!s.research && !s.research.outcome;
      return push(s, {
        kind: "user", text: a.text, ...(a.pipeline ? { pipeline: true } : {}), ...(a.discuss ? { discuss: true } : {}), ...(a.team ? { team: true } : {}), ...(pm ? { pm: true } : {}),
        ...(a.research ? { research: true } : {}), ...(advisor ? { advisor: true } : {}),
      });
    }
    case "note":
      return push(s, { kind: "info", text: a.text, tone: a.tone });
    case "workspace": {
      // A new worker: whatever the old one was asking or answering is gone, and it says again what it knows.
      // Its files waiting to be sent went with it; a file still on its way goes to the new one.
      const attachments = a.generation === s.generation ? s.attachments : s.attachments.filter((c) => c.status === "uploading");
      const next = { ...s, session: a.session, generation: a.generation, decision: null, permissions: [], questions: [], current: null, turn: null, discussion: null, models: null, attachments };
      if (a.workspace === s.workspace) return a.session === "stopped" ? { ...next, status: "idle" } : next;
      return initialState(a.session, a.workspace, a.generation);
    }
    case "initialized":
      // A models update can overtake the initialize answer it follows; the newer one stays.
      return {
        ...s, session: "dormant", version: a.version, workspace: a.workspace, pipeline: a.pipeline, mode: a.mode, recipient: a.recipient ?? s.recipient,
        models: s.models ?? a.models ?? null, settings: a.settings ?? s.settings,
      };
    case "problem":
      return { ...s, problem: a.problem };
    case "decision.open":
      return { ...s, decision: { id: a.id, review: a.review, views: a.views } };
    case "decision.closed":
      return s.decision?.id === a.id ? { ...s, decision: null } : s;
    case "attachment.uploading":
    case "attachment.ready":
    case "attachment.failed":
    case "attachment.dismissed":
      return onAttachment(s, a);
  }
}

/** The attached images the tab shows (in its messages and its composer), whose copies it needs URIs for. */
export function shownImages(s: ViewState): Attachment[] {
  const all = [...s.timeline.flatMap((i) => (i.kind === "user" ? i.attachments ?? [] : [])), ...s.attachments.flatMap((c) => (c.attachment ? [c.attachment] : []))];
  return all.filter((a, i) => a.image && all.findIndex((b) => b.id === a.id) === i);
}

/** Files are still being stored: the message waits for them. */
export const uploading = (s: ViewState): boolean => s.attachments.some((c) => c.status === "uploading");

/** The ids of the files a message sent now takes: those stored and waiting. */
export const readyAttachments = (s: ViewState): string[] => s.attachments.flatMap((c) => (c.status === "ready" && c.attachment ? [c.attachment.id] : []));

// ------------------------------------------------------------------ view model (pure, shared by render.ts and tests)
/** `next`: the composer's next message is a task for the pipeline, or a question to discuss (picked in its recipient menu). */
/** A team runs in this tab now: plain messages go to its PM. */
export const teamActive = (s: ViewState): boolean => !!s.team && !s.team.outcome && s.status === "running";
/** A research run runs in this tab now: plain messages go to its advisor. */
export const researchActive = (s: ViewState): boolean => !!s.research && !s.research.outcome && s.status === "running";

export function placeholder(s: ViewState, next: "pipeline" | "discuss" | "team" | "research" | null = null): string {
  if (s.session === "choose-folder") return "Choose a workspace folder first";
  const name = AGENT_NAMES[s.recipient];
  if (next === "pipeline" && s.status !== "running") return "A task for the pipeline: Claude plans and implements, Codex checks the plan and reviews";
  if (next === "team" && s.status !== "running") return "A request for the team: its PM asks what it needs, then the team plans, builds and tests it";
  if (next === "research" && s.status !== "running") return "A research question: its advisor asks what it needs, then the team surveys, maps the gaps, ranks ideas and plans them";
  if (next === "discuss" && s.status !== "running") {
    return `A question to discuss: ${name} answers, ${AGENT_NAMES[s.recipient === "codex" ? "claude" : "codex"]} reviews, until they agree`;
  }
  if (teamActive(s)) return "A message for the PM… (/team status shows the board; Esc stops the team)";
  if (researchActive(s)) return "A message for the advisor… (/research status shows where it stands; Esc stops it)";
  switch (s.status) {
    case "idle":
      return `Ask ${name}… (/ for commands, @ to tag files)`;
    case "running":
      return "A note for the agents: they get it from the next step";
    case "answering":
      return s.discussion
        ? `${AGENT_NAMES[s.discussion.answerer]} and ${AGENT_NAMES[s.discussion.critic]} are discussing… (Esc stops it)`
        : `${name} is answering… (Esc stops it)`;
    case "paused":
      return `Ask ${name}… (/resume continues the stopped run)`;
  }
}

/** Something runs that Esc or Stop can stop: a pipeline step, or an answer. */
export const isBusy = (s: ViewState): boolean => s.status === "running" || s.status === "answering";

/**
 * The send control stops what runs instead of sending: something runs, and the composer has nothing for it, neither
 * text nor files (waiting, or still being read or attached), which Enter would send as a note or wait for.
 * `reading`: the files the webview is still reading or handing to the host.
 */
export function sendStops(s: ViewState, text: string, reading: number): boolean {
  return isBusy(s) && !text.trim() && !reading && !uploading(s) && !readyAttachments(s).length;
}

export function canSubmit(s: ViewState): boolean {
  return s.session !== "choose-folder";
}

export interface Choice<K extends string> {
  key: K;
  label: string;
  hint: string;
}

export function decisionChoices(review: HumanReview): Array<Choice<DecisionChoice>> {
  return [
    { key: "resume", label: resumeLabel(review.reason), hint: resumeHint(review.reason) },
    { key: "revise", label: "Revise", hint: "re-plan with your note" },
    { key: "abort", label: "Abort", hint: "end the run" },
    { key: "defer", label: "Decide later", hint: "/resume asks again" },
  ];
}

/** "Always allow" only when Claude suggested a rule to save; otherwise it would mean the same as "once". */
export function permissionChoices(request: PermissionRequest): Array<Choice<PermissionAnswer["decision"]>> {
  return [
    { key: "once", label: "Allow once", hint: "" },
    ...(request.rules.length
      ? [{ key: "always" as const, label: `Always allow ${request.rules.join(", ")}`, hint: "saved by Claude to .claude/settings.local.json" }]
      : []),
    { key: "deny", label: "Deny", hint: "the note below, if any, tells the agent what to do instead" },
  ];
}

export type StageStatus = "done" | "active" | "stopped" | "pending";

/** The step a reached phase goes before, the first of these the flow has. */
const PLACE: Partial<Record<Phase, Phase[]>> = {
  VERIFY: ["CODE_REVIEW"], PLAN_PROPOSAL: ["PLAN_REVIEW", "IMPLEMENT"], PLAN_REVIEW: ["IMPLEMENT"], PLAN_FINALIZE: ["IMPLEMENT"],
};
const KNOWN_STEPS: Partial<Record<Phase, { label: string; role: PipelineStep["role"] }>> = {
  VERIFY: { label: "VERIFY", role: null }, PLAN_PROPOSAL: { label: "PROPOSAL", role: "plan_proposer" }, PLAN_REVIEW: { label: "PLAN CHECK", role: "plan_reviewer" },
  PLAN_FINALIZE: { label: "FINALIZE", role: "plan_finalizer" },
};

/** The configured flow plus any phase the run actually reached (a resumed run may have gates the config no longer has). */
export function pipelineView(s: ViewState): Array<PipelineStep & { status: StageStatus }> {
  const steps = [...s.pipeline];
  for (const phase of s.reached) {
    if (steps.some((p) => p.phase === phase) || phase === "HUMAN_REVIEW" || phase === "DONE" || phase === "ABORTED") continue;
    // Where it goes in the flow: gates before the review; the verifier's plan (a run auto or a rise made deep) and the plan
    // check (a fast run raised) before implementing, the plan before its check; an older run's sign-off before implementing.
    const before = (PLACE[phase] ?? []).find((b) => steps.some((p) => p.phase === b));
    const at = before ? steps.findIndex((p) => p.phase === before) : -1;
    const known = KNOWN_STEPS[phase];
    const step: PipelineStep = { phase, label: known?.label ?? phase, role: known?.role ?? null, agent: phase === "VERIFY" ? "gates" : null };
    if (at >= 0) steps.splice(at, 0, step);
    else steps.push(step);
  }
  const active = s.current?.phase;
  const status = (phase: Phase): StageStatus =>
    phase === active ? "active" : phase === s.stopped ? "stopped" : s.reached.includes(phase) ? "done" : "pending";
  return steps.map((p) => ({ ...p, status: status(p.phase) }));
}

/** The run's progress is worth showing: it runs, or it stopped or waits for you and can go on. */
export function runInProgress(s: ViewState): boolean {
  return !!s.run && (s.ended === null || s.ended === "HUMAN_REVIEW" || s.ended === "INTERRUPTED");
}

/** The words some tools go by in the agents' labels, as the sidebar names them. */
const TOOL_NAMES: Record<string, string> = { exec: "Run" };

/**
 * An activity as the sidebar shows it: the tool apart ("Bash", "Read", "Edit"…) when the label starts with it, as
 * the agents' parsers write them ("Bash  npm test"), then what it worked on, and an edit's line counts.
 */
export function activityParts(a: Activity): { tool: string | null; text: string; diff: { added: number; removed: number } | null } {
  const m = a.kind === "read" || a.kind === "search" || a.kind === "edit" || a.kind === "command" ? /^(\S+) {1,2}(\S[\s\S]*)$/.exec(a.label) : null;
  const tool = m ? TOOL_NAMES[m[1]!] ?? m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1) : null;
  const exit = a.status === "error" && a.exitCode !== undefined ? ` (exit ${a.exitCode})` : "";
  return {
    tool, text: `${m ? m[2]! : a.label}${exit}${a.status === "denied" ? " denied" : ""}`,
    diff: a.added !== undefined || a.removed !== undefined ? { added: a.added ?? 0, removed: a.removed ?? 0 } : null,
  };
}

/** One entry of a settings picker: the value it sets, and what it is. */
export interface PickOption {
  value: string;
  label: string;
  detail: string;
}

/** The model the agent runs with when its setting is "default", as far as agentduo knows it. */
function defaultModel(s: ViewState, backend: Backend): string | null {
  const m = s.models?.[backend];
  return m?.isDefault ? m.resolved ?? m.configured : null;
}

/**
 * The models the settings offer an agent: Default, then what its CLI lists (Codex's catalog, Claude Code's aliases),
 * with the model set now even when it is not among them. `note` says why Codex's list is missing.
 */
export function modelOptions(s: ViewState, backend: Backend): { value: string; options: PickOption[]; note: string | null } {
  const set = s.settings?.[backend].model ?? null;
  const known = defaultModel(s, backend);
  const own = backend === "claude" ? "Claude Code's own setting" : "Codex's own setting (~/.codex/config.toml)";
  const codex = s.catalog?.codex ?? null;
  const listed = backend === "claude" ? CLAUDE_MODELS : codex?.models ?? [];
  const options: PickOption[] = [
    { value: "default", label: "Default", detail: known ? `${own} · ${known}` : own },
    ...(set && !listed.some((m) => m.id === set) ? [{ value: set, label: modelName(set), detail: set === modelName(set) ? "set in the configuration" : `${set}, set in the configuration` }] : []),
    ...listed.map((m) => ({ value: m.id, label: m.label, detail: m.description })),
  ];
  const note = backend === "claude" ? null : !codex ? "Reading Codex's models…" : codex.reason ? `Codex's models: ${codex.reason}` : null;
  return { value: set ?? "default", options, note };
}

/**
 * The efforts the settings offer: Claude's, or those the Codex model takes (its catalog says) that agentduo can set.
 * Codex keeps an effort once one is set (`/codex model` only replaces it), so Default is offered only while none is.
 */
export function effortOptions(s: ViewState, backend: Backend): { value: string; options: PickOption[] } {
  const set = s.settings?.[backend].effort ?? null;
  if (backend === "claude") {
    return { value: set ?? "default", options: [{ value: "default", label: "Default", detail: "Claude Code's own default" }, ...CLAUDE_EFFORTS.map((e) => ({ value: e, label: e, detail: "" }))] };
  }
  const model = s.settings?.codex.model ?? defaultModel(s, "codex");
  const entry = s.catalog?.codex.models.find((m) => m.id === model) ?? null;
  const efforts = (entry?.efforts ?? [...CODEX_EFFORTS]).filter((e) => (CODEX_EFFORTS as readonly string[]).includes(e));
  if (set && !efforts.includes(set)) efforts.push(set);
  const ownDefault = entry?.defaultEffort ? `${entry.label}'s default: ${entry.defaultEffort}` : "Codex's own setting";
  return {
    value: set ?? "default",
    options: [
      ...(set ? [] : [{ value: "default", label: "Default", detail: ownDefault }]),
      ...efforts.map((e) => ({ value: e, label: e, detail: e === entry?.defaultEffort ? "the model's default" : "" })),
    ],
  };
}

export function hasPending(s: ViewState): boolean {
  return !!s.decision || s.permissions.length > 0 || (s.questions ?? []).length > 0;
}
