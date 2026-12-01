// "Mở" (Open): the page's side of opening files from links in the chat (design docs/superpowers/specs/
// 2026-11-18-desktop-open-markdown-design.md, sections 5, 6, 8 and 10). It names a link by the id main granted and a
// document by the id main gave its session; it never sends a path.
//
//  - `DocumentController` holds the open files, one tab each, and every decision about them, with no DOM: opening (a
//    link id: a tab of its own, or the file's tab when it is open already), the unsaved state of each (`dirty`, told to
//    main with `document.dirty`), saving (only when the user asks; a later answer never marks clean what was typed
//    meanwhile, and a failure keeps the text), and closing (the one question with three answers, Save, Discard or Keep
//    editing, for every way out: closing a tab, a project removed, quitting or closing the window).
//  - `DocumentPane` draws the shown tab in the right-hand panel, beside the chat: the file's name and where it is, its
//    state, Save, what went wrong, and the format's viewer. The panel (renderer/panel.ts) draws the tabs.
//  - The viewer is picked by the document's format (`VIEWERS`): a new type is one more entry, and a format with none is
//    shown as an error, never a blank page. Nothing else here knows a format.
import { formatById, webLink, type DocumentError, type DocumentErrorCode, type DocumentInfo, type DocumentOpened, type DocumentSaved } from "../shared/documents.js";
import type { DesktopEvent, DesktopRequest, DesktopResults } from "../shared/protocol.js";
import type { CodeHost } from "./code-host.js";
import { createCodeViewer } from "./code-viewer.js";
import type { DocumentViewer, ViewerContext } from "./markdown-editor.js";
import { createMarkdownModes } from "./markdown-modes.js";

export type ViewerFactory = (ctx: ViewerContext) => DocumentViewer;

/** Each format's viewer, keyed by `DocumentFormat.id` (shared/documents.ts). */
export const VIEWERS: Readonly<Record<string, ViewerFactory>> = { markdown: createMarkdownModes, code: createCodeViewer };

/** The three answers to leaving documents with unsaved edits. */
export type LeaveChoice = "save" | "discard" | "keep";
/** Why the page asks: the user closes them, or main is about to quit or close the window. */
export type LeaveReason = "leave" | "quit" | "window";

export type SaveStatus = "clean" | "dirty" | "saving" | "saved" | "error" | "read-only";

/**
 * A problem the page shows: main's errors, and the page's own `reload-superseded` (a reload answered after the user typed
 * again: the page keeps what they typed and nothing is replaced).
 */
export type PageError = Omit<DocumentError, "code"> & { code: DocumentErrorCode | "reload-superseded" };

/** What went wrong with an open document, and what the user can do about it. */
export interface Problem {
  error: PageError;
  /** The model's reasons, one per line, when the text could not be written safely. */
  details: string[];
  actions: Array<"retry" | "reload" | "overwrite">;
  /** What failed: saving or reading the document. */
  context: "save" | "reload" | "open";
}

export interface OpenLink {
  projectId: string;
  conversationId: string;
  view: number;
  linkId: string;
  /** The link's text, shown while it opens and when it cannot. */
  label: string;
}

/** A tab as the panel draws it. */
export interface DocumentTab {
  key: string;
  /** The file's name, or the link's text while it opens or when it could not. */
  name: string;
  /** Where the file is (the tab's tooltip); null until it opened. */
  location: string | null;
  state: "loading" | "error" | "open";
  dirty: boolean;
}

type Request = <R extends DesktopRequest>(request: R) => Promise<DesktopResults[R["method"]]>;

export interface ControllerDeps {
  request: Request;
  /** The Save / Discard / Keep editing question, about one document or several. */
  ask(question: { names: string[]; reason: LeaveReason }): Promise<LeaveChoice>;
  /** A yes or no before something that loses work (reload over edits, overwrite what is on disk). */
  confirm(question: { title: string; message: string; confirm: string; destructive: boolean }): Promise<boolean>;
  viewers?: Readonly<Record<string, ViewerFactory>>;
  doc?: Document;
  /** The code editor's frame, for the viewers that show code. */
  code?: CodeHost;
  /** Says why something the user did could not be done, where no tab shows it (a document's link to a web page). */
  notify?(message: string): void;
}

interface Open {
  info: DocumentInfo;
  revision: string;
  viewer: DocumentViewer | null;
  /** Edits the viewer reported; `savedAt` is how many there were when the last successful save took its text. */
  edits: number;
  savedAt: number | null;
  saving: Promise<boolean> | null;
  problem: Problem | null;
  /** What main was last told about unsaved edits. */
  told: boolean;
  /** The format has no viewer here. */
  unsupported: boolean;
}

interface Entry {
  key: string;
  label: string;
  state: "loading" | "error" | "open";
  /** Why it could not be opened, and how to try again. */
  error: DocumentError | null;
  retry: (() => void) | null;
  doc: Open | null;
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * The open files, one tab each, and the sessions main gave them:
 *  - Every click on a link shows a tab at once: the file's own when it is open already, else a new one that says it is
 *    opening until main answers. The latest click is the tab shown; an answer that comes later fills its tab where it
 *    is, and a tab closed before its answer came shows nothing.
 *  - Main gives one session per file (design section 6), so two opens may hold the same `documentId`: the second answer
 *    finds the file's tab and its own goes. A session no tab shows any more is not closed at once: it is `abandoned`,
 *    and closed (`sweep`) only when no open is still waiting for main (any of them may come back with it) and no tab
 *    holds it. Once every request has ended, every abandoned session has been closed.
 */
export class DocumentController {
  private entries: Entry[] = [];
  private activeKey: string | null = null;
  private seq = 0;
  /** Opens sent to main and not answered yet. */
  private inflight = 0;
  /** Sessions nothing shows any more, to close once nothing may still hold them. */
  private readonly abandoned = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly openers = new Set<() => void>();

  constructor(private readonly deps: ControllerDeps) {}

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** The user opened a file (a link clicked): the panel shows its tab. */
  onOpen(fn: () => void): () => void {
    this.openers.add(fn);
    return () => this.openers.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  // ---------------------------------------------------------------- tabs
  /** The tabs, in order. */
  tabs(): DocumentTab[] {
    return this.entries.map((e) => ({
      key: e.key,
      name: e.doc?.info.name ?? e.label,
      location: e.doc?.info.location ?? null,
      state: e.state,
      dirty: !!e.doc && this.dirtyOf(e.doc),
    }));
  }

  /** The tab shown (null when none is open). */
  get active(): string | null {
    return this.activeKey;
  }

  /** Shows another tab; its edits and its state stay as they were. */
  activate(key: string): void {
    if (!this.entries.some((e) => e.key === key) || this.activeKey === key) return;
    this.activeKey = key;
    this.emit();
  }

  private get entry(): Entry | null {
    return this.entries.find((e) => e.key === this.activeKey) ?? null;
  }

  private get current(): Open | null {
    return this.entry?.doc ?? null;
  }

  private holds(o: Open): Entry | null {
    return this.entries.find((e) => e.doc === o) ?? null;
  }

  get document(): DocumentInfo | null {
    return this.current?.info ?? null;
  }

  get viewer(): DocumentViewer | null {
    return this.current?.viewer ?? null;
  }

  /** Every open document's viewer, by tab (the pane keeps each mounted while it is open). */
  viewers(): Array<{ key: string; viewer: DocumentViewer }> {
    return this.entries.flatMap((e) => (e.doc?.viewer ? [{ key: e.key, viewer: e.doc.viewer }] : []));
  }

  get problem(): Problem | null {
    return this.current?.problem ?? null;
  }

  get unsupported(): boolean {
    return this.current?.unsupported ?? false;
  }

  /** The shown tab's link while it opens. */
  get loading(): { label: string } | null {
    const e = this.entry;
    return e?.state === "loading" ? { label: e.label } : null;
  }

  /** Why the shown tab's link could not be opened. */
  get openError(): { error: DocumentError; retry: (() => void) | null } | null {
    const e = this.entry;
    return e?.state === "error" && e.error ? { error: e.error, retry: e.retry } : null;
  }

  /** A tab is open. */
  get shown(): boolean {
    return this.entries.length > 0;
  }

  /** The shown document holds edits the file does not have. */
  dirty(): boolean {
    const o = this.current;
    return !!o && this.dirtyOf(o);
  }

  /** Some open document holds edits its file does not have. */
  anyDirty(): boolean {
    return this.entries.some((e) => !!e.doc && this.dirtyOf(e.doc));
  }

  private dirtyOf(o: Open): boolean {
    if (!o.viewer) return false;
    return o.savedAt === null ? o.viewer.edited() : o.edits !== o.savedAt;
  }

  get status(): SaveStatus {
    const o = this.current;
    if (!o) return "clean";
    if (o.saving) return "saving";
    if (o.problem && o.problem.context !== "open" && o.problem.error.code !== "reload-superseded") return "error";
    if (!o.info.save.allowed) return "read-only";
    if (this.dirtyOf(o)) return "dirty";
    return o.savedAt !== null ? "saved" : "clean";
  }

  get canSave(): boolean {
    const o = this.current;
    return !!o?.viewer && o.info.save.allowed && !o.saving && (this.dirtyOf(o) || o.problem !== null);
  }

  // ---------------------------------------------------------------- opening
  /** The user clicked a link in the chat. */
  openLink(link: OpenLink): Promise<void> {
    return this.open(link.label, () => this.deps.request({ method: "document.open", projectId: link.projectId, conversationId: link.conversationId, view: link.view, linkId: link.linkId }));
  }

  /**
   * The user followed a link of an open document (⌘/Ctrl+click, or the link bar's Open): one to a heading of its own text
   * (`#…`) is brought into view; one to a web page goes to the browser; any other opens in a tab of its own, as a chat
   * link does. Main finds the link in the file as it is saved (`document.follow`) and reads a relative path from the
   * document's folder: the page sends the destination as the document writes it, never a path of its own.
   */
  private follow(o: Open, destination: string, label: string): void {
    if (!this.holds(o)) return;
    if (destination.startsWith("#")) {
      let anchor = destination.slice(1);
      try {
        anchor = decodeURIComponent(anchor);
      } catch {
        // Kept as written: a heading's anchor with a lone % is matched as it is.
      }
      o.viewer?.reveal(null, anchor);
      return;
    }
    const documentId = o.info.documentId;
    if (webLink(destination)) {
      const fail = (message: string) => this.deps.notify?.(message);
      void this.deps.request({ method: "document.followWeb", documentId, destination })
        .then((r) => {
          if (!r.ok) fail(r.error.message);
        })
        .catch((e) => fail(errorText(e)));
      return;
    }
    void this.open(label, () => this.deps.request({ method: "document.follow", documentId, destination }));
  }

  /** The user opened a file the run changed, from the Changes tab: by the list's id and its place in it, never a path. */
  openChange(change: { projectId: string; conversationId: string; listId: string; index: number; label: string }): Promise<void> {
    return this.open(change.label, () => this.deps.request({ method: "document.openChange", projectId: change.projectId, conversationId: change.conversationId, listId: change.listId, index: change.index }));
  }

  private async open(label: string, ask: () => Promise<DocumentOpened>): Promise<void> {
    const entry: Entry = { key: `t${++this.seq}`, label, state: "loading", error: null, retry: null, doc: null };
    this.entries.push(entry);
    this.activeKey = entry.key;
    this.emit();
    for (const fn of this.openers) fn();
    await this.fill(entry, label, ask);
  }

  private async fill(entry: Entry, label: string, ask: () => Promise<DocumentOpened>): Promise<void> {
    this.inflight++;
    let r: DocumentOpened;
    try {
      r = await ask();
    } catch (e) {
      r = { ok: false, error: { code: "unreadable", retryable: true, message: `Không mở được “${label}”: ${errorText(e)}` } };
    } finally {
      this.inflight--;
    }
    if (!this.entries.includes(entry)) {
      // Closed while it opened (or the window is going): the session this answer holds may be another tab's too.
      if (r.ok) this.abandon(r.document.documentId);
      else this.sweep();
      return;
    }
    if (!r.ok) {
      entry.state = "error";
      entry.error = r.error;
      entry.retry = r.error.retryable ? () => this.retry(entry, label, ask) : null;
      this.emit();
      return this.sweep();
    }
    const id = r.document.documentId;
    const same = this.entries.find((e) => e !== entry && e.doc?.info.documentId === id);
    if (same) {
      // The file is open in a tab already: that tab stays as it is, with its edits, and is shown if this one was.
      const wasShown = this.activeKey === entry.key;
      this.entries = this.entries.filter((e) => e !== entry);
      if (wasShown) this.activeKey = same.key;
      this.emit();
      if (wasShown) same.doc!.viewer?.reveal(r.document.position, r.document.anchor);
      return this.sweep();
    }
    entry.state = "open";
    entry.doc = this.make(r.document);
    this.emit();
    entry.doc.viewer?.reveal(r.document.position, r.document.anchor);
    this.sweep();
  }

  private retry(entry: Entry, label: string, ask: () => Promise<DocumentOpened>): void {
    if (!this.entries.includes(entry)) return;
    entry.state = "loading";
    entry.error = null;
    entry.retry = null;
    this.emit();
    void this.fill(entry, label, ask);
  }

  /** A session nothing shows any more: closed once nothing may still hold it. */
  private abandon(documentId: string): void {
    this.abandoned.add(documentId);
    this.sweep();
  }

  /** Closes the abandoned sessions, once no open is waiting for main, but never one a tab holds. */
  private sweep(): void {
    if (this.inflight > 0) return;
    const held = new Set(this.entries.flatMap((e) => (e.doc ? [e.doc.info.documentId] : [])));
    for (const id of Array.from(this.abandoned)) {
      this.abandoned.delete(id);
      if (!held.has(id)) void this.endSession(id);
    }
  }

  private make(info: DocumentInfo): Open {
    const factory = (this.deps.viewers ?? VIEWERS)[info.format];
    const o: Open = { info, revision: info.revision, viewer: null, edits: 0, savedAt: null, saving: null, problem: null, told: false, unsupported: !factory };
    if (factory) {
      o.viewer = factory({
        info,
        readOnly: !info.save.allowed,
        doc: this.deps.doc,
        code: this.deps.code,
        changed: () => this.edited(o),
        reshaped: () => {
          if (this.holds(o)) this.emit();
        },
        base: (kind) => this.deps.request({ method: "document.base", documentId: o.info.documentId, base: kind }),
        save: () => {
          if (this.current === o && this.canSave) void this.save();
        },
        follow: (destination, label) => this.follow(o, destination, label),
      });
    } else {
      const label = formatById(info.format)?.label ?? info.format;
      o.problem = { error: { code: "format-unsupported", retryable: false, message: `${info.name} là ${label}, loại tài liệu mà “Mở” chưa hiển thị được.` }, details: [], actions: [], context: "open" };
    }
    return o;
  }

  private edited(o: Open): void {
    if (!this.holds(o)) return;
    o.edits++;
    this.tell(o);
    this.emit();
  }

  /** Main learns whether the page holds unsaved edits of a document (so quitting asks only then). */
  private tell(o: Open): void {
    const dirty = !!this.holds(o) && this.dirtyOf(o);
    if (dirty === o.told) return;
    o.told = dirty;
    void this.deps.request({ method: "document.dirty", documentId: o.info.documentId, dirty }).catch(() => undefined);
  }

  /** Hides the shown document's problem; a tab that could not open is closed. */
  dismissProblem(): void {
    const e = this.entry;
    if (!e) return;
    if (e.doc) {
      e.doc.problem = null;
      this.emit();
    } else void this.close(e.key);
  }

  // ---------------------------------------------------------------- saving and reading again
  /** Writes the shown document's text into its file, only now (the user asked). True when it is on disk. */
  async save(overwrite = false): Promise<boolean> {
    const o = this.current;
    return o ? this.saveDoc(o, overwrite) : false;
  }

  private async saveDoc(o: Open, overwrite = false): Promise<boolean> {
    if (!o.viewer) return false;
    if (o.saving) {
      await o.saving;
      if (!this.holds(o) || !this.dirtyOf(o)) return !!this.holds(o);
    }
    if (!o.info.save.allowed) {
      o.problem = { error: { code: "save-failed", retryable: false, message: `${o.info.name} chỉ mở để đọc: ${o.info.save.reason}` }, details: [], actions: [], context: "save" };
      this.emit();
      return false;
    }
    const text = o.viewer.text();
    if (!text.ok) {
      // AC5: nothing is written; the edits stay; the reasons are shown.
      o.problem = {
        error: { code: "unsafe-to-save", retryable: false, message: `${o.info.name} chưa được lưu: ghi lúc này sẽ làm đổi hoặc mất nội dung. File trên đĩa không bị đổi và nội dung bạn sửa vẫn còn; hãy hoàn tác thay đổi ở chỗ được nêu dưới đây.` },
        details: text.reasons,
        actions: [],
        context: "save",
      };
      this.emit();
      return false;
    }
    const at = o.edits;
    o.problem = null;
    const run = (async (): Promise<boolean> => {
      let r: DocumentSaved;
      try {
        r = await this.deps.request({ method: "document.save", documentId: o.info.documentId, revision: o.revision, text: text.text, overwrite });
      } catch (e) {
        r = { ok: false, error: { code: "save-failed", retryable: true, message: `Không lưu được ${o.info.name}: ${errorText(e)}. Nội dung bạn sửa vẫn còn: hãy thử lại.` } };
      }
      // An answer for a document that was closed or opened again meanwhile changes nothing.
      if (!this.holds(o)) return r.ok;
      if (r.ok) {
        o.revision = r.revision;
        o.savedAt = at;
      } else {
        const actions: Problem["actions"] = r.error.code === "changed-on-disk" ? ["reload", "overwrite"] : r.error.retryable ? ["retry"] : [];
        o.problem = { error: r.error, details: [], actions, context: "save" };
      }
      return r.ok;
    })();
    o.saving = run;
    this.emit();
    const ok = await run;
    if (o.saving === run) o.saving = null;
    this.tell(o);
    this.emit();
    return ok;
  }

  /** Replaces what is on disk now (after `changed-on-disk`), once the user says so. */
  async overwrite(): Promise<boolean> {
    const o = this.current;
    if (!o) return false;
    const yes = await this.deps.confirm({
      title: `Ghi đè ${o.info.name}?`,
      message: "File trên đĩa đã đổi sau khi bạn mở. Ghi đè sẽ thay nội dung đó bằng bản bạn đang sửa.",
      confirm: "Ghi đè",
      destructive: true,
    });
    return yes && this.holds(o) ? this.saveDoc(o, true) : false;
  }

  /** Reads the shown file again, dropping its edits (asked first when there are some). */
  async reload(): Promise<boolean> {
    const o = this.current;
    if (!o) return false;
    if (this.dirtyOf(o)) {
      const yes = await this.deps.confirm({
        title: `Tải lại ${o.info.name} từ đĩa?`,
        message: "Những thay đổi chưa lưu sẽ bị bỏ.",
        confirm: "Bỏ thay đổi và tải lại",
        destructive: true,
      });
      if (!yes || !this.holds(o)) return false;
    }
    // The user agreed to drop the edits made until now, not those typed while the file is read: the answer replaces the
    // page only if nothing was edited since (`edits` counts every change, undo included).
    const at = o.edits;
    let r: DocumentOpened;
    try {
      r = await this.deps.request({ method: "document.reload", documentId: o.info.documentId });
    } catch (e) {
      r = { ok: false, error: { code: "unreadable", retryable: true, message: `Không đọc lại được ${o.info.name}: ${errorText(e)}` } };
    }
    const entry = this.holds(o);
    if (!entry) return false;
    if (o.edits !== at) {
      // Kept as typed, and still unsaved: the user decides again (reload once more, or save over the disk's text, which
      // the revision this page was opened at protects).
      o.problem = {
        error: { code: "reload-superseded", retryable: true, message: `${o.info.name} chưa được tải lại: bạn đã sửa thêm trong lúc đọc file. Nội dung đang sửa vẫn giữ nguyên; bấm “Tải lại từ đĩa” nếu vẫn muốn bỏ nó.` },
        details: [],
        actions: ["reload"],
        context: "reload",
      };
      this.emit();
      return false;
    }
    if (!r.ok) {
      o.problem = { error: r.error, details: [], actions: r.error.retryable ? ["reload"] : [], context: "reload" };
      this.emit();
      return false;
    }
    o.viewer?.destroy();
    if (o.told) void this.deps.request({ method: "document.dirty", documentId: o.info.documentId, dirty: false }).catch(() => undefined);
    entry.doc = this.make(r.document);
    this.emit();
    entry.doc.viewer?.reveal(r.document.position, r.document.anchor);
    return true;
  }

  // ---------------------------------------------------------------- closing
  /**
   * Closes a tab (the shown one by default): with unsaved edits the user chooses Save, Discard or Keep editing. True when
   * it is closed; false when it stays (Keep editing, a failed save), with its edits.
   */
  async close(key: string | null = this.activeKey, reason: LeaveReason = "leave"): Promise<boolean> {
    const e = this.entries.find((x) => x.key === key);
    return e ? this.closeEntries([e], reason) : true;
  }

  /** The shown tab is closed (asked first when it has unsaved edits). */
  leave(reason: LeaveReason = "leave"): Promise<boolean> {
    return this.close(this.activeKey, reason);
  }

  /** Closes every tab of a project's files (the project leaves the list), asked once about those with unsaved edits. */
  closeProject(projectId: string): Promise<boolean> {
    return this.closeEntries(this.entries.filter((e) => e.doc?.info.origin.projectId === projectId), "leave");
  }

  private async closeEntries(list: Entry[], reason: LeaveReason): Promise<boolean> {
    if (!list.length) return true;
    if (!(await this.settle(list.flatMap((e) => (e.doc ? [e.doc] : [])), reason))) return false;
    for (const e of list) this.drop(e);
    return true;
  }

  /**
   * The documents' unsaved edits are dealt with: the user is asked once (Save, Discard or Keep editing) about those that
   * have some. True when every one of them is saved or discarded; false when the user keeps editing or a save failed.
   */
  private async settle(docs: Open[], reason: LeaveReason): Promise<boolean> {
    for (const o of docs) if (o.saving) await o.saving;
    const dirty = docs.filter((o) => this.holds(o) && this.dirtyOf(o));
    if (!dirty.length) return true;
    const choice = await this.deps.ask({ names: dirty.map((o) => o.info.name), reason });
    const live = dirty.filter((o) => this.holds(o));
    if (choice === "keep") {
      this.focusOn(live[0]);
      return false;
    }
    if (choice === "save") {
      for (const o of live) {
        if (!(await this.saveDoc(o)) || this.dirtyOf(o)) {
          this.focusOn(o);
          return false;
        }
      }
    }
    return true;
  }

  private focusOn(o: Open | undefined): void {
    const e = o && this.holds(o);
    if (!e) return;
    if (this.activeKey !== e.key) {
      this.activeKey = e.key;
      this.emit();
    }
    o.viewer?.focus();
  }

  /** The tab goes: its session is let go (closed in main once nothing may still hold it); a neighbour is shown. */
  private drop(e: Entry): void {
    const i = this.entries.indexOf(e);
    if (i < 0) return;
    this.entries.splice(i, 1);
    if (this.activeKey === e.key) this.activeKey = (this.entries[i] ?? this.entries[i - 1])?.key ?? null;
    e.doc?.viewer?.destroy();
    this.emit();
    if (e.doc) this.abandon(e.doc.info.documentId);
  }

  private async endSession(documentId: string): Promise<void> {
    await this.deps.request({ method: "document.close", documentId }).catch(() => undefined);
  }

  /** Main is about to quit or close the window: the documents it names are settled, and main is answered. */
  async closeRequest(e: Extract<DesktopEvent, { type: "documentCloseRequest" }>): Promise<void> {
    const named = new Set(e.documentIds);
    const docs = this.entries.flatMap((x) => (x.doc && named.has(x.doc.info.documentId) ? [x.doc] : []));
    const held = new Set(docs.map((o) => o.info.documentId));
    // The page holds no edits of the others (it was reloaded since they were opened): main may end them.
    await Promise.all(e.documentIds.filter((id) => !held.has(id)).map((documentId) => this.deps.request({ method: "document.dirty", documentId, dirty: false }).catch(() => undefined)));
    const outcome: "settled" | "cancelled" = (await this.settle(docs, e.reason)) ? "settled" : "cancelled";
    if (outcome === "settled") {
      // Saved or discarded: main is told before it is answered, and checks it.
      for (const o of docs) {
        if (!this.holds(o)) continue;
        o.told = false;
        await this.deps.request({ method: "document.dirty", documentId: o.info.documentId, dirty: false }).catch(() => undefined);
      }
      // The window or the app is going: a tab still opening shows nothing now (main ends its sessions).
      for (const x of this.entries.filter((x) => x.state === "loading")) this.drop(x);
    }
    await this.deps.request({ method: "document.closeResponse", requestId: e.requestId, outcome }).catch(() => undefined);
  }

  /** Main ended a session (it settled a close request, or the project went): its tab goes, and says so if it had edits. */
  closedByMain(documentId: string): void {
    const e = this.entries.find((x) => x.doc?.info.documentId === documentId);
    if (!e?.doc) return;
    const o = e.doc;
    const lost = this.dirtyOf(o);
    o.viewer?.destroy();
    if (!lost) {
      e.doc = null;
      this.drop(e);
      return;
    }
    e.doc = null;
    e.state = "error";
    e.label = o.info.name;
    e.error = { code: "session-unknown", retryable: false, message: `${o.info.name} đã được đóng và không còn mở để lưu.` };
    e.retry = null;
    this.emit();
  }
}

// ------------------------------------------------------------------ the pane
const STATUS_TEXT: Record<SaveStatus, string> = {
  clean: "",
  dirty: "Chưa lưu",
  saving: "Đang lưu…",
  saved: "Đã lưu",
  error: "Có lỗi",
  "read-only": "Chỉ đọc",
};

/** "Mở" in the right-hand panel: the shown tab's file, its name, where it is, its state and Save, and its viewer. */
export class DocumentPane {
  private readonly name: HTMLElement;
  private readonly location: HTMLElement;
  private readonly locationText: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly saveBtn: HTMLButtonElement;
  private readonly head: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly notices: HTMLElement;
  private readonly body: HTMLElement;
  private readonly pages: HTMLElement;
  private readonly placeholder: HTMLElement;
  private readonly mounted = new Set<DocumentViewer>();
  private shownViewer: DocumentViewer | null = null;
  private shownInFrame = false;
  private noticeFor: string | null = null;

  constructor(readonly root: HTMLElement, private readonly c: DocumentController, private readonly code: CodeHost | null, private readonly doc: Document = document) {
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
      const n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined) n.textContent = text;
      return n;
    };
    root.classList.add("doc-view");
    // The region is named after the feature and the file ("Mở: notes.md").
    root.setAttribute("aria-label", "Mở");
    this.name = make("h2", "doc-name");
    this.name.id = "doc-name";
    this.name.tabIndex = -1;
    this.location = make("div", "doc-location");
    this.locationText = make("span", "doc-location-text");
    this.locationText.dir = "ltr";
    this.location.append(this.locationText);
    const titles = make("div", "doc-titles");
    titles.append(this.name, this.location);
    this.statusEl = make("span", "doc-status");
    this.statusEl.setAttribute("role", "status");
    this.statusEl.setAttribute("aria-live", "polite");
    this.saveBtn = make("button", "btn small primary doc-save");
    this.saveBtn.type = "button";
    this.saveBtn.append(this.icon("save"), make("span", undefined, "Lưu"));
    this.saveBtn.setAttribute("aria-keyshortcuts", "Control+S Meta+S");
    this.saveBtn.addEventListener("click", () => void c.save());
    this.head = make("header", "doc-head");
    this.head.append(titles, this.statusEl, this.saveBtn);
    this.banner = make("div", "doc-banner");
    this.notices = make("div", "doc-notices");
    this.pages = make("div", "doc-pages");
    this.placeholder = make("div", "doc-placeholder");
    this.body = make("div", "doc-body");
    this.body.append(this.pages, this.placeholder);
    if (code) this.body.append(code.frame);
    root.replaceChildren(this.head, this.banner, this.notices, this.body);
    root.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (c.canSave) void c.save();
      }
    });
    c.onChange(() => this.draw());
    this.draw();
  }

  private icon(name: string): HTMLElement {
    const s = this.doc.createElement("span");
    s.className = `codicon codicon-${name}`;
    s.setAttribute("aria-hidden", "true");
    return s;
  }

  /** The name of the shown file gets the focus (a link was just opened). */
  focusTitle(): void {
    this.name.focus({ preventScroll: true });
  }

  /** The panel shows this pane (true) or another of its tabs (false): the viewer shown follows. */
  setVisible(visible: boolean): void {
    if (this.root.hidden === !visible) return;
    this.root.hidden = !visible;
    this.draw();
  }

  draw(): void {
    const c = this.c;
    const info = c.document;
    if (info) {
      this.name.textContent = info.name;
      this.locationText.textContent = info.location;
      this.location.title = info.location;
      this.location.hidden = false;
    } else {
      // The tab's own label (the link's words while it opens, or when it could not open): the banner says what went wrong.
      this.name.textContent = c.tabs().find((t) => t.key === c.active)?.name ?? (c.loading ? c.loading.label : "");
      this.location.hidden = true;
      this.locationText.textContent = "";
    }
    this.root.setAttribute("aria-label", this.name.textContent ? `Mở: ${this.name.textContent}` : "Mở");
    const status = c.status;
    this.statusEl.textContent = info ? STATUS_TEXT[status] : "";
    this.statusEl.className = `doc-status status-${status}`;
    this.statusEl.hidden = !info || STATUS_TEXT[status] === "";
    this.saveBtn.hidden = !info || c.unsupported;
    this.saveBtn.disabled = !c.canSave;
    this.saveBtn.title = info && !info.save.allowed ? info.save.reason : "Lưu vào file (Ctrl/⌘+S)";
    const label = this.saveBtn.querySelector("span:not(.codicon)");
    if (label) label.textContent = status === "saving" ? "Đang lưu…" : "Lưu";
    this.root.setAttribute("aria-busy", String(!!c.loading || status === "saving"));
    this.drawBanner();
    this.drawNotices();
    this.drawBody();
  }

  private drawBanner(): void {
    const c = this.c;
    const p: Problem | null = c.problem ?? (c.document ? null : c.openError ? { error: c.openError.error, details: [], actions: [], context: "open" } : null);
    const info = c.document;
    if (!p) {
      this.banner.hidden = true;
      this.banner.replaceChildren();
      this.banner.removeAttribute("role");
      return;
    }
    const d = this.doc;
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
      const n = d.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined) n.textContent = text;
      return n;
    };
    const title = !info ? "Không mở được tài liệu"
      : c.unsupported ? "Không hiển thị được tài liệu này"
        : p.error.code === "reload-superseded" ? "Chưa tải lại: bạn đã sửa thêm trong lúc đọc file"
          : p.context === "reload" ? "Không đọc lại được file"
            : p.error.code === "unsafe-to-save" ? "Chưa lưu: có phần không thể ghi an toàn"
              : p.error.code === "changed-on-disk" ? "File đã đổi trên đĩa"
                : "Không lưu được";
    const text = make("div", "doc-banner-text");
    text.append(make("strong", "doc-banner-title", title), make("p", "doc-banner-message", p.error.message));
    if (p.details.length) {
      const list = make("ul", "doc-banner-details");
      for (const line of p.details) list.append(make("li", undefined, line));
      text.append(list);
    }
    const actions = make("div", "doc-banner-actions");
    const action = (label: string, fn: () => void, primary = false) => {
      const b = make("button", `btn small${primary ? " primary" : ""}`, label);
      b.type = "button";
      b.addEventListener("click", fn);
      actions.append(b);
    };
    if (!info && c.openError?.retry) action("Thử lại", c.openError.retry, true);
    if (p.actions.includes("retry")) action("Thử lưu lại", () => void c.save(), true);
    if (p.actions.includes("reload")) action("Tải lại từ đĩa", () => void c.reload());
    if (p.actions.includes("overwrite")) action("Ghi đè", () => void c.overwrite());
    if (info) action("Ẩn", () => c.dismissProblem());
    else action("Đóng", () => void c.leave("leave"));
    const warn = p.error.code === "changed-on-disk" || p.error.code === "reload-superseded";
    this.banner.replaceChildren(this.icon(info && warn ? "warning" : "error"), text, actions);
    this.banner.className = `doc-banner ${warn ? "tone-warn" : "tone-err"}`;
    this.banner.setAttribute("role", "alert");
    this.banner.hidden = false;
  }

  private drawNotices(): void {
    const v = this.c.viewer;
    const info = this.c.document;
    const key = info ? `${info.documentId}@${info.revision}` : null;
    if (key === this.noticeFor) return;
    this.noticeFor = key;
    const list = v?.notices() ?? [];
    if (!v || !list.length) {
      this.notices.hidden = true;
      this.notices.replaceChildren();
      return;
    }
    const d = this.doc;
    const details = d.createElement("details");
    details.className = "doc-notice";
    const summary = d.createElement("summary");
    // One quiet line: what is kept, and a chevron that opens the list (each part, where it is).
    summary.title = "Hiển thị như trong file, không sửa ở đây, lưu lại y nguyên";
    summary.append(this.icon("lock"), d.createTextNode(`${list.length} phần giữ nguyên như trong file`), this.icon("chevron-down"));
    const ul = d.createElement("ul");
    for (const line of list) {
      const li = d.createElement("li");
      li.textContent = line;
      ul.append(li);
    }
    details.append(summary, ul);
    this.notices.replaceChildren(details);
    this.notices.setAttribute("role", "note");
    this.notices.hidden = false;
  }

  /**
   * Every open file's viewer stays in the pane while its tab is open (its scroll, its caret, its undo), and only the shown
   * tab's is visible; a viewer whose text is in the code frame shows its controls above the frame.
   */
  private drawBody(): void {
    const c = this.c;
    const live = new Set(c.viewers().map((x) => x.viewer));
    for (const v of Array.from(this.mounted)) {
      if (live.has(v)) continue;
      this.mounted.delete(v);
      v.element.remove();
      if (this.shownViewer === v) this.shownViewer = null;
    }
    for (const v of live) {
      if (this.mounted.has(v)) continue;
      this.mounted.add(v);
      v.element.hidden = true;
      this.pages.append(v.element);
    }
    const visible = !this.root.hidden;
    const active = visible ? c.viewer : null;
    const inFrame = !!active?.inFrame?.();
    // The frame first, so a viewer told it is shown can measure its box.
    if (this.code) this.code.frame.hidden = !inFrame;
    this.body.classList.toggle("in-frame", inFrame);
    for (const v of this.mounted) v.element.hidden = v !== c.viewer;
    // A viewer is told when its tab is shown or hidden, and again when its text moved into or out of the frame.
    if (this.shownViewer !== active || this.shownInFrame !== inFrame) {
      if (this.shownViewer !== active) this.shownViewer?.shown?.(false);
      this.shownViewer = active;
      this.shownInFrame = inFrame;
      active?.shown?.(true);
    }
    this.pages.hidden = !c.viewer;
    const d = this.doc;
    if (!c.viewer && c.loading) {
      const box = d.createElement("div");
      box.className = "doc-loading";
      const spin = this.icon("loading");
      spin.classList.add("codicon-modifier-spin");
      box.append(spin, d.createTextNode(` Đang mở “${c.loading.label}”…`));
      this.placeholder.replaceChildren(box);
      this.placeholder.hidden = false;
    } else {
      this.placeholder.replaceChildren();
      this.placeholder.hidden = true;
    }
  }
}

/** The question asked before closing documents with unsaved edits, by why they are closed. */
export function leaveQuestion(names: string[], reason: LeaveReason): { title: string; message: string } {
  const when = reason === "quit" ? "trước khi thoát AgentDuo" : reason === "window" ? "trước khi đóng cửa sổ" : "trước khi đóng";
  if (names.length === 1) {
    const name = names[0]!;
    return {
      title: `Lưu thay đổi của ${name}?`,
      message: `${name} có thay đổi chưa lưu. Lưu chúng vào file ${when}, bỏ chúng, hoặc tiếp tục chỉnh sửa.`,
    };
  }
  return {
    title: `Lưu thay đổi của ${names.length} tài liệu?`,
    message: `${names.join(", ")} có thay đổi chưa lưu. Lưu tất cả vào file ${when}, bỏ chúng, hoặc tiếp tục chỉnh sửa.`,
  };
}
