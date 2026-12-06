// One workspace folder's session in the extension host: its worker, and what each conversation's tab shows. The
// worker outlives the tabs (hiding or recreating a webview never stops a run); a reattached tab gets a snapshot, and a
// tab reopened after a reload gets what it showed then (view.json beside the conversation). Other agentduo windows
// (`duo`, the extension, the desktop) may continue a conversation while its tab is idle here: the tab follows what they
// write (the conversation's record, their view.json), and never saves a view over one that shows more. No `vscode`
// import, so it is tested against a real worker.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { Attachment } from "@agentduo/engine/inputs/attachment-types";
import { attachmentFile } from "@agentduo/engine/inputs/attachments";
import type { Backend } from "@agentduo/engine/chat/commands";
import { conversationFile, readConversation } from "@agentduo/engine/chat/conversation";
import type { PathEntry } from "@agentduo/engine/inputs/mention-text";
import { atomicWrite, workspaceLockHolder } from "@agentduo/engine/workflow/state";
import { conversationHolder } from "@agentduo/engine/workflow/lease";
import type { DuoEvent, PermissionAnswer } from "@agentduo/engine/events";
import { hasPending, initialState, reduce, showsAllOf, uploading, withRecord, type ViewAction, type ViewState } from "./viewState.js";
import type { ClarificationReplyPayload, DecisionChoice, HostMessage, Problem, Route, SettingRequest, WorkerRequest, WorkerResults } from "./protocol.js";
import { WorkerClient, WorkerError, type NodeLookup } from "./workerClient.js";

/** Messages arriving this close together reach the webview in one batch. */
const FLUSH_MS = 16;
/** What a tab shows is saved at most this often while it changes (and when the tab or the session goes). */
const SAVE_MS = 1000;
/** How often idle tabs look at what other agentduo windows wrote, and who holds the workspace. */
const FOLLOW_MS = 1500;
const VIEW_FILE = "view.json";
const PROBLEM_CODES = new Set<string>(["environment", "config", "not_repo", "git", "missing_cli", "locked"]);

export type WorkspaceChoice = { kind: "none" } | { kind: "choose"; folders: string[] } | { kind: "folder"; path: string };

/**
 * One folder is used as is; with several, the user picks (a remembered pick stays while it is still open). With none,
 * agentduo works in the home folder, as `duo` started there does.
 */
export function pickWorkspace(folders: string[], remembered: string | null): WorkspaceChoice {
  if (!folders.length) return { kind: "none" };
  if (folders.length === 1) return { kind: "folder", path: folders[0]! };
  if (remembered && folders.includes(remembered)) return { kind: "folder", path: remembered };
  return { kind: "choose", folders };
}

/** A placeholder state while there is no session to show: the window has several folders, and none is chosen yet. */
export function emptyState(): ViewState {
  return initialState("choose-folder");
}

/** Actions that add to a tab's timeline: a broadcast one reaches every tab, never the workspace's own state. */
const addsToTimeline = (a: ViewAction) => a.type === "note" || a.type === "user" || a.type === "event" || (a.type === "ui" && (a.update.type === "info" || a.update.type === "status" || a.update.type === "recipient"));

/**
 * What a tab showed before a reload, as it can show it now: its timeline and recipient, with the workspace as it is
 * now (worker, models, settings). Nothing that waited on the old worker is pending any more, and nothing runs.
 */
export function restoredView(saved: ViewState, now: ViewState): ViewState {
  return {
    ...saved, generation: now.generation, session: now.session, workspace: now.workspace, version: now.version, pipeline: now.pipeline, mode: now.mode,
    models: now.models, settings: now.settings, catalog: now.catalog, problem: now.problem, status: "idle", current: null, turn: null, discussion: null,
    decision: null, permissions: [], questions: [], usage: null, attachments: [],
  };
}

/**
 * What another window saved of a tab: shown in place of this one's (keeping this window's own workspace state, and the
 * composer's files), as the view of a restored tab is.
 */
export function adoptedView(saved: ViewState, now: ViewState): ViewState {
  return { ...restoredView(saved, now), status: now.status, usage: now.usage, attachments: now.attachments, recipient: now.recipient };
}

/** A conversation's tab as the host keeps it: what it shows, and where that goes while the tab is open. */
interface TabView {
  state: ViewState;
  post: ((message: HostMessage) => void) | null;
  queue: ViewAction[];
  timer: NodeJS.Timeout | null;
  saveTimer: NodeJS.Timeout | null;
  /** Opened before the worker said where conversations live: what it showed before a reload is loaded then. */
  restore: boolean;
  /** The conversation's record and its view.json as this window last read or wrote them (time and size). */
  seenRecord: string | null;
  seenView: string | null;
  /** Its view.json as this window last wrote it: another window's since then is never written over blindly. */
  wroteView: string | null;
}

/** A file's time and size, to tell when another process wrote it; null when there is none. */
function fileStamp(file: string): string | null {
  try {
    const st = statSync(file);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return null;
  }
}

/** The requests and state of one conversation's tab. */
export interface ConversationHandle {
  readonly id: string;
  readonly state: ViewState;
  attach(post: (message: HostMessage) => void): void;
  detach(): void;
  /** `attachments`: the ids of the tab's ready files that go with it. */
  submit(text: string, route?: Route, attachments?: string[]): Promise<void>;
  /**
   * A pasted or dropped file arrived, still to be written for the worker: its chip takes its place among the files now
   * (they keep the order they came in), and a message waits for it.
   */
  uploading(key: string, name: string): void;
  /** A file for the next message, at a path the host chose (picked by the user, or written from a paste or a drop). */
  stage(file: { key: string; path: string; name: string }): Promise<void>;
  /** A file of the composer removed, by its key: a waiting one goes from the worker too. */
  removeFile(key: string): void;
  /** A file the host could not even hand to the worker (too large, not base64…): the composer shows why. */
  failed(key: string, name: string, error: string): void;
  selectRecipient(backend: Backend): Promise<void>;
  applySetting(request: SettingRequest): Promise<void>;
  interrupt(): Promise<void>;
  cycleMode(): Promise<void>;
  /** Looks the usage up again for the tab's usage panel (its Refresh, the title bar's Usage), with no line in the timeline. */
  usage(): Promise<void>;
  /** An @ in the composer: the workspace's paths for `query` go to the tab as `fileMatches` with its `seq` (none if they could not be listed). */
  findFiles(seq: number, query: string): Promise<void>;
  answerDecision(generation: number, id: string, decision: DecisionChoice, note: string | null): Promise<void>;
  answerPermission(generation: number, id: string, answer: PermissionAnswer): Promise<void>;
  /** The reply to an agent's question: applied only while that request of that call still waits in this tab. */
  answerQuestion(generation: number, id: string, callId: string, reply: ClarificationReplyPayload): Promise<void>;
  /** The tab was closed: what it shows is saved, and what runs in it stops. */
  close(): Promise<void>;
}

export interface WorkspaceSessionOptions {
  workspace: string;
  configPath: string | null;
  /** Look the models up once the worker is up (default); false for a session that only answers the Account & Usage view. */
  discover?: boolean;
  workerScript: string;
  env: NodeJS.ProcessEnv;
  resolveNode(): NodeLookup;
  /** Unique across sessions, so an answer meant for an earlier worker is told apart. */
  nextGeneration(): number;
  log(line: string): void;
  /** A tab's state changed (its title, its questions); the host updates the tab, the list and the badge. */
  onChange?(conversation: string, state: ViewState): void;
  /** The workspace's saved conversations changed (another window started or continued one): the host lists them again. */
  onConversationsChanged?(): void;
  /** A question arrived in a tab; the host may tell the user when that tab is not visible. */
  onQuestion?(conversation: string, kind: "decision" | "permission" | "question", text: string): void;
  /**
   * A research run its autopilot drives (research/autopilot.ts) runs in a tab (`running`), or no longer does: it ended
   * (`ended`: what to tell the user: done, or why it stopped), was handed back, or its worker stopped (`ended` null). The
   * host keeps the computer awake while one runs.
   */
  onAutopilot?(conversation: string, running: boolean, ended: string | null): void;
  /** /new in a tab: the host opens a new tab with a new conversation; the old one keeps its own. */
  onNewConversation?(): void;
  /** A chat command wrote the user config (--global); a host with other workspaces' sessions has them read it again. */
  onConfigWritten?(scope: "global"): void;
}

export class WorkspaceSession {
  /** The workspace as every tab shows it (worker, models, settings); a new tab starts from it. */
  private base: ViewState;
  private readonly views = new Map<string, TabView>();
  private readonly handles = new Map<string, ConversationHandle>();
  /** Tabs whose research run its autopilot drives, with the reason it last stopped (its line), for `onAutopilot`. */
  private readonly autopiloted = new Map<string, string | null>();
  /** Where conversations live, once the worker has said: each tab's view.json goes beside its conversation. */
  private runsDir: string | null = null;
  /**
   * What the worker said as it started (warnings, the hint) while no tab was open, because the Account & Usage view or
   * the list started it: the first tab to open shows it, as it would have had it started the worker.
   */
  private greeting: string[] = [];
  /** The worker a start has forked, until that start is over: restart and dispose shut it down without waiting for it. */
  private launching: WorkerClient | null = null;
  /** The worker this session owns, from its hello on, initialized or not; its messages and exit are ours. */
  private spawned: WorkerClient | null = null;
  /** The same worker once `initialize` has answered: only then does it take other requests. */
  private client: WorkerClient | null = null;
  private starting: Promise<WorkerClient | null> | null = null;
  /** Shutdowns of workers let go of; a restart starts the next worker only once they are over (one lock holder). */
  private stopping: Promise<void> = Promise.resolve();
  private disposed = false;
  /** Conversations whose worker named an attachment root other than their own: their tab is granted none. */
  private readonly untrusted = new Set<string>();
  /** This window's name in the view.json files it writes, so it knows those another window wrote. */
  private readonly writer = randomBytes(6).toString("hex");
  /** Looks at what other windows wrote, while there are tabs. */
  private following: NodeJS.Timeout | null = null;
  /** Another live process working in the workspace (its pid), as last seen. */
  private elsewhere: number | null = null;
  /** The saved conversations as last listed (names, times), to tell when another window changed them. */
  private listed = "";

  constructor(private readonly o: WorkspaceSessionOptions) {
    this.base = initialState("starting", o.workspace, 0);
  }

  get workspace(): string {
    return this.o.workspace;
  }

  /** The workspace's own state, as a new tab would start from it. */
  get workspaceState(): ViewState {
    return this.base;
  }

  /** Where the workspace's conversations live, once the worker has said (null before). */
  get runsDirectory(): string | null {
    return this.runsDir;
  }

  /**
   * Where the tab of `id` may show attached images from: its conversation's copies, under the runs directory the
   * worker said; null before it said, or once the worker named another place for them (never trusted then).
   */
  attachmentRoot(id: string): string | null {
    return this.runsDir && !this.untrusted.has(id) ? join(this.runsDir, "conversations", id, "attachments") : null;
  }

  /** The copy of `a` the tab of `id` may show: inside its root, and still there; null otherwise. */
  attachmentPath(id: string, a: Attachment): string | null {
    const root = this.attachmentRoot(id);
    const file = this.runsDir ? attachmentFile(this.runsDir, a) : null;
    const rel = root && file ? relative(resolve(root), resolve(file)) : "";
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) return null;
    return existsSync(file!) ? file : null;
  }

  /** The conversations that have a tab in this session. */
  get conversations(): string[] {
    return [...this.views.keys()];
  }

  get workerPid(): number | undefined {
    return this.spawned?.pid;
  }

  /** The tab of `id`, its requests and its state; opening a tab that showed something before a reload restores it. */
  conversation(id: string): ConversationHandle {
    const known = this.handles.get(id);
    if (known) return known;
    const handle: ConversationHandle = {
      id,
      get state() {
        return session.view(id).state;
      },
      attach: (post) => this.attach(id, post),
      detach: () => this.detach(id),
      submit: (text, route, attachments) => this.submit(id, text, route, attachments),
      uploading: (key, name) => this.dispatch({ type: "attachment.uploading", key, name }, id),
      stage: (file) => this.stage(id, file),
      removeFile: (key) => this.removeFile(id, key),
      failed: (key, name, error) => this.dispatch({ type: "attachment.failed", key, name, error }, id),
      selectRecipient: (backend) => this.send({ type: "recipient", conversation: id, backend }, id).then(() => undefined),
      applySetting: (request) => this.send({ type: "setting", conversation: id, ...request }, id).then(() => undefined),
      interrupt: async () => {
        if (this.client?.running) await this.send({ type: "interrupt", conversation: id }, id);
      },
      cycleMode: () => this.send({ type: "cycleMode", conversation: id }, id).then(() => undefined),
      usage: () => this.send({ type: "usage", conversation: id }, id).then(() => undefined),
      findFiles: (seq, query) => this.findFiles(id, seq, query),
      answerDecision: (generation, requestId, decision, note) => this.answerDecision(id, generation, requestId, decision, note),
      answerPermission: (generation, requestId, answer) => this.answerPermission(id, generation, requestId, answer),
      answerQuestion: (generation, requestId, callId, reply) => this.answerQuestion(id, generation, requestId, callId, reply),
      close: () => this.close(id),
    };
    const session = this;
    this.handles.set(id, handle);
    return handle;
  }

  private view(id: string): TabView {
    let view = this.views.get(id);
    if (view) return view;
    view = { state: this.base, post: null, queue: [], timer: null, saveTimer: null, restore: !this.runsDir, seenRecord: null, seenView: null, wroteView: null };
    if (this.runsDir) view.state = this.restored(id, view);
    this.views.set(id, view);
    this.startFollowing();
    return view;
  }

  private viewFile(id: string): string | null {
    return this.runsDir ? join(this.runsDir, "conversations", id, VIEW_FILE) : null;
  }

  /**
   * What the tab of `id` shows as it opens (`now`: what it shows so far, its composer's files included): what it (or
   * another window) showed before, as it can show it now, with what its conversation's record holds that this does not
   * show (the questions asked, exchanges said in `duo` or elsewhere).
   */
  private restored(id: string, view: TabView, now: ViewState = this.base): ViewState {
    const saved = this.loadView(id, view);
    const base = saved ? { ...restoredView(saved.state, now), attachments: now.attachments } : now;
    return this.withRecordOf(id, view, base);
  }

  /** `state`, with what the conversation's record holds that it does not show yet (withRecord). */
  private withRecordOf(id: string, view: TabView, state: ViewState): ViewState {
    if (!this.runsDir) return state;
    view.seenRecord = fileStamp(conversationFile(this.runsDir, id));
    const record = readConversation(this.runsDir, id);
    return record ? withRecord(state, record) : state;
  }

  /** The tab's saved view, and which window saved it (none: an older agentduo). */
  private loadView(id: string, view: TabView): { state: ViewState; writer: string | null } | null {
    const file = this.viewFile(id);
    if (!file) return null;
    view.seenView = fileStamp(file);
    try {
      if (!existsSync(file)) return null;
      const { writer, ...state } = JSON.parse(readFileSync(file, "utf8")) as ViewState & { writer?: unknown };
      return { state: state as ViewState, writer: typeof writer === "string" ? writer : null };
    } catch (e) {
      this.o.log(`could not read ${file}: ${(e as Error).message}`);
      return null;
    }
  }

  /**
   * Saves what a tab shows, once it shows something: an empty tab leaves no file. Another window may have saved the
   * conversation's view since this one last did: one that shows every exchange, discussion and run this tab shows stays
   * (it is as new as this, or newer), so closing an idle tab never puts an older view over it.
   */
  private saveView(id: string): void {
    const view = this.views.get(id);
    if (!view) return;
    if (view.saveTimer) clearTimeout(view.saveTimer);
    view.saveTimer = null;
    const file = this.viewFile(id);
    if (!file || !view.state.timeline.length) return;
    // This window saw the conversation on disk, and it is gone: another window deleted it. Nothing writes it back.
    if ((view.seenRecord || view.wroteView) && this.runsDir && !existsSync(conversationFile(this.runsDir, id))) return;
    try {
      if (fileStamp(file) !== view.wroteView) {
        const disk = this.loadView(id, view);
        if (disk && disk.writer !== this.writer && showsAllOf(disk.state, view.state)) return;
      }
      mkdirSync(join(file, ".."), { recursive: true });
      atomicWrite(file, JSON.stringify({ ...view.state, writer: this.writer }));
      view.seenView = view.wroteView = fileStamp(file);
    } catch (e) {
      this.o.log(`could not save ${file}: ${(e as Error).message}`);
    }
  }

  /** The worker said where conversations live: tabs opened before that get what they showed before a reload. */
  private restoreViews(): void {
    for (const [id, view] of this.views) {
      if (!view.restore) continue;
      view.restore = false;
      if (view.state.timeline.length) continue;
      const restored = this.restored(id, view, view.state);
      if (restored === view.state) continue;
      this.replace(id, view, restored);
    }
    this.startFollowing();
  }

  /** The tab shows `state` from now on: its page gets it whole. */
  private replace(id: string, view: TabView, state: ViewState): void {
    view.state = state;
    view.queue = [];
    view.post?.({ type: "snapshot", state: view.state, conversation: id });
    this.o.onChange?.(id, view.state);
  }

  // ------------------------------------------------------------------ other agentduo windows
  private startFollowing(): void {
    if (this.following || this.disposed || !this.runsDir || !this.views.size) return;
    this.following = setInterval(() => this.lookAround(), FOLLOW_MS);
    this.following.unref?.();
  }

  /** Who works in the workspace, what other windows wrote to the open conversations, and whether the list changed. */
  private lookAround(): void {
    if (this.disposed || !this.runsDir) return;
    try {
      this.checkHolder();
      for (const [id, view] of this.views) this.follow(id, view);
      this.checkList();
    } catch (e) {
      this.o.log(`could not follow the workspace's conversations: ${(e as Error).message}`);
    }
  }

  /**
   * Another agentduo works in the workspace now: every tab says so (what is sent here is refused until it is done, and
   * nothing there is interrupted from here); the banner goes once it is done. Other problems are left as they are.
   */
  private checkHolder(): void {
    const pid = workspaceLockHolder(this.runsDir!);
    const other = pid && pid !== this.spawned?.pid ? pid : null;
    if (other === this.elsewhere) return;
    this.elsewhere = other;
    const problem = this.base.problem;
    if (other) {
      if (problem && problem.kind !== "locked") return;
      const where = this.workingIn(other);
      this.dispatch({
        type: "problem", problem: {
          kind: "locked",
          message: `Another agentduo (pid ${other}) is working in this workspace${where ? `, in «${where}»` : ""}. You can read and write here meanwhile; ` +
            "a message sent now is given back to you, to send again once that work is done. Nothing there is interrupted from here.",
        },
      }, null);
    } else if (problem?.kind === "locked") this.dispatch({ type: "problem", problem: null }, null);
  }

  /** The title of the conversation process `pid` works in, if it says. */
  private workingIn(pid: number): string | null {
    const dir = join(this.runsDir!, "conversations");
    try {
      for (const id of readdirSync(dir)) {
        if (conversationHolder(this.runsDir!, id) !== pid) continue;
        return readConversation(this.runsDir!, id)?.title || "a new conversation";
      }
    } catch {
      // no conversations yet: a run started by `duo run`
    }
    return null;
  }

  /**
   * An idle tab takes what another window wrote to its conversation: a view it saved that shows all this tab shows (and
   * more) in place of this one's, and what the record holds that the tab does not show. A tab whose own work runs (or
   * waits for the user) follows its own events instead. `force`: look even if the files seem unchanged.
   */
  private follow(id: string, view: TabView, force = false): void {
    const st = view.state;
    if (!this.runsDir || st.status === "running" || st.status === "answering" || st.turn || st.discussion || st.current || hasPending(st)) return;
    const viewFile = this.viewFile(id)!;
    const viewChanged = fileStamp(viewFile) !== view.seenView;
    const recordChanged = fileStamp(conversationFile(this.runsDir, id)) !== view.seenRecord;
    if (!force && !viewChanged && !recordChanged) return;
    let next = st;
    if (viewChanged) {
      const disk = this.loadView(id, view);
      if (disk && disk.writer !== this.writer && showsAllOf(disk.state, st)) next = adoptedView(disk.state, st);
    }
    next = this.withRecordOf(id, view, next);
    if (next !== st) this.replace(id, view, next);
  }

  /** The saved conversations changed (another window started one, or continued one): the host lists them again. */
  private checkList(): void {
    if (!this.o.onConversationsChanged) return;
    const dir = join(this.runsDir!, "conversations");
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      names = [];
    }
    const listed = names.sort().map((n) => `${n}:${fileStamp(join(dir, n, "conversation.json")) ?? "-"}:${conversationHolder(this.runsDir!, n) ?? ""}`).join("|");
    if (listed === this.listed) return;
    const first = !this.listed;
    this.listed = listed;
    if (!first) this.o.onConversationsChanged();
  }

  /** The tab (re)appeared: it gets its whole state, then batches of actions. */
  private attach(id: string, post: (message: HostMessage) => void): void {
    const view = this.view(id);
    for (const text of this.greeting.splice(0)) this.apply(id, view, { type: "note", text, tone: "info" });
    view.post = post;
    view.queue = [];
    post({ type: "snapshot", state: view.state, conversation: id });
  }

  private detach(id: string): void {
    const view = this.views.get(id);
    if (!view) return;
    view.post = null;
    view.queue = [];
  }

  private async close(id: string): Promise<void> {
    const view = this.views.get(id);
    if (!view) return;
    this.saveView(id);
    if (view.timer) clearTimeout(view.timer);
    this.views.delete(id);
    this.handles.delete(id);
    if (this.client?.running) await this.send({ type: "closeConversation", conversation: id }, null);
  }

  /**
   * A tab's research run its autopilot drives: told to the host when it starts driving, and when it stops (done, or why:
   * the reason its last line gave). A stop you made yourself (Esc, /research abort) is not told.
   */
  private autopilotEvent(conversation: string, e: DuoEvent): void {
    if (e.type === "research.started" && e.autopilot) return this.autopilotOn(conversation);
    if (e.type === "research.autopilot") {
      if (!e.on) return this.autopilotOff(conversation, null);
      if (!e.held) return this.autopilotOn(conversation);
      if (this.autopiloted.has(conversation)) this.autopiloted.set(conversation, e.held);
      return;
    }
    if (e.type !== "research.finished" || !this.autopiloted.has(conversation)) return;
    const held = this.autopiloted.get(conversation);
    this.autopilotOff(conversation, e.outcome === "done" ? `Research run ${e.runId} is done.`
      : e.outcome === "waiting" || e.outcome === "error" ? `Research run ${e.runId} stopped${held ? `: ${held}` : ""}. /resume goes on.` : null);
  }

  private autopilotOn(conversation: string): void {
    if (this.autopiloted.has(conversation)) return;
    this.autopiloted.set(conversation, null);
    this.o.onAutopilot?.(conversation, true, null);
  }

  private autopilotOff(conversation: string, ended: string | null): void {
    if (!this.autopiloted.delete(conversation)) return;
    this.o.onAutopilot?.(conversation, false, ended);
  }

  /** The worker is gone: no run of it goes on. */
  private autopilotsGone(): void {
    for (const conversation of [...this.autopiloted.keys()]) this.autopilotOff(conversation, null);
  }

  /** An action for one tab, or with `to` null for the whole workspace: every tab, and the state new tabs start from. */
  private dispatch(action: ViewAction, to: string | null): void {
    if (to !== null) return this.apply(to, this.view(to), action);
    if (!addsToTimeline(action)) this.base = reduce(this.base, action);
    for (const [id, view] of this.views) this.apply(id, view, action);
  }

  private apply(id: string, view: TabView, action: ViewAction): void {
    view.state = reduce(view.state, action);
    this.o.onChange?.(id, view.state);
    view.saveTimer ??= setTimeout(() => this.saveView(id), SAVE_MS);
    if (!view.post) return;
    view.queue.push(action);
    view.timer ??= setTimeout(() => this.flush(view), FLUSH_MS);
  }

  private flush(view: TabView): void {
    view.timer = null;
    const actions = view.queue;
    view.queue = [];
    if (actions.length && view.post) view.post({ type: "actions", actions });
  }

  /** Paths for a tab's @: a failure is only logged (a line in the tab for each keystroke would say too much), and the list comes back empty. */
  private async findFiles(id: string, seq: number, query: string): Promise<void> {
    let matches: PathEntry[] = [];
    try {
      matches = (await this.request({ type: "findFiles", query })).matches;
    } catch (e) {
      this.o.log(`could not list the workspace's files: ${(e as Error).message}`);
    }
    this.views.get(id)?.post?.({ type: "fileMatches", seq, matches });
  }

  /** A line from agentduo itself, in one tab, or with no conversation in every tab. */
  note(text: string, tone: "info" | "error" = "info", conversation: string | null = null): void {
    this.dispatch({ type: "note", text, tone }, conversation);
  }

  /**
   * The initialized worker, starting one if none runs. It only reads the workspace: no lock, no run, no agent.
   * A request made while a start is under way waits for it, so nothing reaches the worker before `initialize`.
   */
  start(): Promise<WorkerClient | null> {
    if (this.disposed) return Promise.resolve(null);
    if (this.starting) return this.starting;
    if (this.client?.running) return Promise.resolve(this.client);
    return this.begin(() => this.spawn());
  }

  /**
   * Makes `run` the start under way; `current()` tells it whether it still is. When restart gives it up, whoever
   * waits on it gets the start that replaced it.
   */
  private begin(run: (current: () => boolean) => Promise<WorkerClient | null>): Promise<WorkerClient | null> {
    const starting: Promise<WorkerClient | null> = run(() => this.starting === starting)
      .then((client) => client ?? (this.starting && this.starting !== starting ? this.starting : null))
      .finally(() => {
        if (this.starting === starting) this.starting = null;
      });
    this.starting = starting;
    return starting;
  }

  private async spawn(): Promise<WorkerClient | null> {
    const node = this.o.resolveNode();
    if (!node.ok) {
      this.dispatch({ type: "workspace", session: "stopped", workspace: this.o.workspace, generation: this.base.generation }, null);
      this.dispatch({ type: "problem", problem: { kind: "node", message: node.message } }, null);
      return null;
    }
    const generation = this.o.nextGeneration();
    this.dispatch({ type: "workspace", session: "starting", workspace: this.o.workspace, generation }, null);
    const client = new WorkerClient({
      node: node.path, script: this.o.workerScript, cwd: this.o.workspace, env: this.o.env, generation, log: this.o.log, launch: node.launch ?? "node",
    });
    client.onMessage((m) => {
      if (this.spawned !== client) return;
      switch (m.kind) {
        case "event":
          this.dispatch({ type: "event", event: m.event, now: Date.now() }, m.conversation);
          if (m.event.type === "permission.requested") this.o.onQuestion?.(m.conversation, "permission", `${m.event.request.tool}: ${m.event.request.label}`);
          else if (m.event.type === "clarification.requested") this.o.onQuestion?.(m.conversation, "question", m.event.request.questions[0]?.question ?? "");
          else if (m.conversation) this.autopilotEvent(m.conversation, m.event);
          break;
        case "ui":
          this.dispatch({ type: "ui", update: m.update }, m.conversation);
          // Not sent: another agentduo works here. The message goes back to the composer, to send again.
          if (m.update.type === "refused" && m.conversation) this.views.get(m.conversation)?.post?.({ type: "restoreDraft", text: m.update.text });
          break;
        case "decision":
          this.dispatch({ type: "decision.open", id: m.requestId, review: m.review, views: m.views }, m.conversation);
          this.o.onQuestion?.(m.conversation, "decision", m.review.message);
          break;
        case "decisionClosed":
          this.dispatch({ type: "decision.closed", id: m.requestId }, m.conversation);
          break;
        case "configWritten":
          this.o.onConfigWritten?.(m.scope);
          break;
      }
    });
    client.onExit((code, signal) => {
      if (this.spawned !== client) return;
      this.spawned = null;
      this.client = null;
      this.autopilotsGone();
      if (this.disposed) return;
      this.dispatch({ type: "workspace", session: "stopped", workspace: this.o.workspace, generation }, null);
      this.note(`The agentduo worker stopped (${signal ?? `exit code ${code}`}). A run that was going stays resumable: send a message or /resume to start again.`, "error");
    });
    this.launching = client;
    try {
      return await this.launch(client, node, generation);
    } finally {
      if (this.launching === client) this.launching = null;
    }
  }

  /** Waits for the hello, then for `initialize`; once restart or dispose has let go of the worker, it gives up quietly. */
  private async launch(client: WorkerClient, node: Extract<NodeLookup, { ok: true }>, generation: number): Promise<WorkerClient | null> {
    const released = () => this.launching !== client;
    this.o.log(`starting the worker with ${node.launch === "electron" ? "Electron's own" : ""} Node ${node.version} (${node.path}) in ${this.o.workspace}`.replace("  ", " "));
    try {
      const hello = await client.start();
      this.o.log(`worker ${hello.pid} up: agentduo ${hello.version} on Node ${hello.node}`);
    } catch (e) {
      if (released()) return null;
      this.dispatch({ type: "workspace", session: "stopped", workspace: this.o.workspace, generation }, null);
      this.dispatch({ type: "problem", problem: { kind: "worker", message: (e as Error).message } }, null);
      return null;
    }
    if (released()) return null;
    this.spawned = client;
    try {
      const init = await client.request({ type: "initialize", workspace: this.o.workspace, configPath: this.o.configPath, discover: this.o.discover !== false });
      if (this.spawned === client) {
        this.dispatch({
          type: "initialized", version: init.version, workspace: init.workspace, pipeline: init.pipeline, mode: init.mode, recipient: init.recipient,
          models: init.models, settings: init.settings,
        }, null);
        this.dispatch({ type: "problem", problem: init.problem }, null);
        this.runsDir = init.runsDir;
        this.restoreViews();
        const greeting = [...init.warnings.map((warning) => `warning: ${warning}`), ...(init.hint ? [init.hint] : [])];
        if (this.views.size) for (const text of greeting) this.note(text);
        else this.greeting = greeting;
      }
    } catch (e) {
      if (this.spawned === client) this.fail(e, null);
    }
    // Gone meanwhile (it exited, or restart or dispose let go of it): there is no worker to hand out.
    if (this.spawned !== client) return null;
    this.client = client;
    return client;
  }

  /** A request failed: the problem is the workspace's, the message goes to the tab that asked (or every tab). */
  private fail(e: unknown, to: string | null = null): void {
    const message = e instanceof Error ? e.message : String(e);
    if (e instanceof WorkerError && PROBLEM_CODES.has(e.code)) this.dispatch({ type: "problem", problem: { kind: e.code as Problem["kind"], message } }, null);
    this.note(message, "error", to);
  }

  /**
   * A question for the recipient, a note for the running run, or a slash command; with the Pipeline route, a task for
   * the pipeline, and with the Discuss route a question to discuss (a slash command still goes as typed). Resolves once
   * the worker has started it, not when it is done.
   */
  private async submit(conversation: string, text: string, route: Route = "message", attachments: string[] = []): Promise<void> {
    const typed = text.trim();
    // /new keeps this tab's conversation and starts another in a new tab (the terminal chat starts over instead).
    if (/^\/new$/.test(typed) && this.o.onNewConversation) return this.o.onNewConversation();
    if (uploading(this.view(conversation).state)) {
      this.note("Some files are still being attached: send once they are ready (or remove them).", "error", conversation);
      return;
    }
    const command = typed.startsWith("/");
    // What another window said in this conversation meanwhile comes first, so the message follows it.
    this.follow(conversation, this.view(conversation), true);
    // Files alone are a message too; the worker says which went with it (`sent`), and they join it then.
    if (typed || attachments.length) {
      this.dispatch({
        type: "user", text: typed, ...(route === "pipeline" && !command ? { pipeline: true } : {}), ...(route === "discuss" && !command ? { discuss: true } : {}),
        ...(route === "team" && !command ? { team: true } : {}), ...(route === "research" && !command ? { research: true } : {}),
      }, conversation);
    }
    await this.send({ type: "submit", conversation, text, route, attachments }, conversation);
  }

  /**
   * A file goes to the worker, which copies it into the conversation. Its answer counts only for the tab, the key and
   * the worker that asked: a tab closed meanwhile, a file removed meanwhile, or a worker started over drop it.
   */
  private async stage(conversation: string, file: { key: string; path: string; name: string }): Promise<void> {
    this.dispatch({ type: "attachment.uploading", key: file.key, name: file.name }, conversation);
    const fail = (error: string) => {
      if (this.views.has(conversation)) this.dispatch({ type: "attachment.failed", key: file.key, name: file.name, error }, conversation);
    };
    let r: WorkerResults["stageAttachment"];
    let generation: number;
    try {
      // The first file of a tab may start the worker: what counts is the worker that took the file.
      const client = await this.start();
      if (!client) throw new WorkerError("exited", this.base.problem?.message ?? "the agentduo worker is not running");
      generation = this.base.generation;
      r = await client.request({ type: "stageAttachment", conversation, key: file.key, path: file.path, name: file.name });
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
    if (!this.views.has(conversation)) return;
    if (r.conversation !== conversation || r.key !== file.key || this.base.generation !== generation) return fail("agentduo started over meanwhile: attach the file again");
    const root = this.attachmentRoot(conversation);
    if (!root || resolve(r.root) !== resolve(root)) {
      this.untrusted.add(conversation);
      this.o.log(`the worker keeps the attachments of ${conversation} in ${r.root}, not ${root ?? "(unknown)"}: its images are not shown`);
    }
    if (!this.view(conversation).state.attachments.some((c) => c.key === file.key)) {
      await this.send({ type: "removeAttachment", conversation, id: r.attachment.id }, conversation);
      return;
    }
    this.dispatch({ type: "attachment.ready", key: file.key, attachment: r.attachment }, conversation);
  }

  private removeFile(conversation: string, key: string): void {
    const chip = this.view(conversation).state.attachments.find((c) => c.key === key);
    if (!chip) return;
    this.dispatch({ type: "attachment.dismissed", key }, conversation);
    if (chip.status === "ready" && chip.attachment) void this.send({ type: "removeAttachment", conversation, id: chip.attachment.id }, conversation);
  }

  private async answerDecision(conversation: string, generation: number, id: string, decision: DecisionChoice, note: string | null): Promise<void> {
    const st = this.view(conversation).state;
    if (generation !== st.generation || st.decision?.id !== id) {
      this.note("That decision is no longer pending.", "error", conversation);
      return;
    }
    await this.send({ type: "decision", requestId: id, answer: { decision, note } }, conversation);
  }

  private async answerPermission(conversation: string, generation: number, id: string, answer: PermissionAnswer): Promise<void> {
    const st = this.view(conversation).state;
    if (generation !== st.generation || !st.permissions.some((p) => p.request.id === id)) {
      this.note("That permission prompt is no longer pending.", "error", conversation);
      return;
    }
    await this.send({ type: "permissionAnswer", requestId: id, answer }, conversation);
  }

  /** Questions whose reply is on its way to the worker: a second click on the same one is dropped, not sent twice. */
  private readonly answering = new Set<string>();

  private async answerQuestion(conversation: string, generation: number, id: string, callId: string, reply: ClarificationReplyPayload): Promise<void> {
    const st = this.view(conversation).state;
    const asked = (st.questions ?? []).find((q) => q.id === id && q.callId === callId);
    if (generation !== st.generation || !asked) {
      this.note("That question is no longer pending.", "error", conversation);
      return;
    }
    const key = `${conversation}\u0000${id}`;
    if (this.answering.has(key)) return;
    this.answering.add(key);
    try {
      await this.send({ type: "clarificationAnswer", conversation, requestId: id, callId, reply }, conversation);
    } finally {
      this.answering.delete(key);
    }
  }

  /** A request of a tab (`to`), whose failure that tab shows. */
  private async send<T extends WorkerRequest["type"]>(request: WorkerRequestOf<T>, to: string | null): Promise<WorkerResults[T] | null> {
    const client = await this.start();
    if (!client) return null;
    try {
      return await client.request(request);
    } catch (e) {
      this.fail(e, to);
      return null;
    }
  }

  /** For artifacts, changes and doctor: errors come back to the caller, which shows them where they were asked for. */
  async request<T extends WorkerRequest["type"]>(request: WorkerRequestOf<T>): Promise<WorkerResults[T]> {
    const client = await this.start();
    if (!client) throw new WorkerError("exited", this.base.problem?.message ?? "the agentduo worker is not running");
    return client.request(request);
  }

  /**
   * Stops the worker (it settles open questions, stops the run, frees the lock) and starts a fresh one. A worker
   * still starting is stopped the same way, so this never waits on a start that hangs; requests waiting on that
   * start go to the fresh worker.
   */
  async restart(): Promise<void> {
    if (this.disposed) return;
    const stopped = this.stop();
    await this.begin(async (current) => {
      await stopped;
      // Given up meanwhile, by dispose or by another restart: that one decides what runs next.
      return current() ? this.spawn() : null;
    });
  }

  /** Bounded by the worker's shutdown grace, whatever the worker is doing, starting included. */
  async dispose(): Promise<void> {
    this.disposed = true;
    if (this.following) clearInterval(this.following);
    this.following = null;
    for (const [id, view] of this.views) {
      this.saveView(id);
      if (view.timer) clearTimeout(view.timer);
      view.timer = null;
      view.post = null;
    }
    await this.stop();
  }

  /**
   * Lets go of the worker, started or still starting, and shuts it down: its exit is no longer reported, and its
   * start gives up. Resolves once every worker this session let go of has exited.
   */
  private stop(): Promise<void> {
    this.autopilotsGone();
    const client = this.spawned ?? this.launching;
    this.launching = null;
    this.spawned = null;
    this.client = null;
    this.starting = null;
    if (client) this.stopping = Promise.all([this.stopping, client.shutdown()]).then(() => undefined);
    return this.stopping;
  }
}

type WorkerRequestOf<T extends WorkerRequest["type"]> = Extract<WorkerRequest, { type: T }>;
