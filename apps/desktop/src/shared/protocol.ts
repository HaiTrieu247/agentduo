// What crosses between the desktop's renderer and its main process, and how main checks it. The renderer is isolated
// (no Node, a sandboxed preload): it names projects, conversations, artifacts and listed changes by the ids main gave
// it, never by a path, and every request is checked here before main acts on it. Pure, so it is tested as is.
import type { ConfigScope, ConfigurationView } from "@agentduo/engine/config/configuration";
import type { Backend } from "@agentduo/engine/chat/commands";
import {
  ARTIFACTS, BACKENDS, CONFIG_SCOPES, isConversationId, parseWebviewMessage, ProtocolError, type ArtifactContent, type ArtifactName, type Change, type FocusedRun,
  type HostMessage, type SnapshotFile, type WebviewMessage,
} from "@agentduo/host/protocol";
import type { AccountUsage } from "@agentduo/host/protocol";
import type { Check } from "@agentduo/engine/system/doctor";
import type { TeamIdentityFile, TeamInfo } from "@agentduo/engine/team/model";
import type { ResearchInfo, TeamEdit } from "@agentduo/engine/config/configuration";
import { RESEARCH_ROLES, type ResearchMemberEntry } from "@agentduo/engine/research/config";
import {
  DOCUMENT_BASES, DOCUMENT_CLOSE_OUTCOMES, DOCUMENT_ID, DOCUMENT_LINK_ID, DOCUMENT_REQUEST_ID, DOCUMENT_REVISION, MAX_DOCUMENT_CHARS, isWritableText,
  type ArtifactLinks, type DocumentBase, type DocumentBaseKind, type DocumentCloseOutcome, type DocumentCloseReason, type DocumentInfo, type DocumentLinkGrant,
  type DocumentOpened, type DocumentSaved, type DocumentWebOpened,
} from "./documents.js";

export { ProtocolError };

/** renderer → main: one request, answered (ipcRenderer.invoke / ipcMain.handle). */
export const INVOKE_CHANNEL = "agentduo:invoke";
/** main → renderer: what the host pushes (webContents.send). */
export const EVENT_CHANNEL = "agentduo:event";

export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const FONT_SIZES = { min: 11, max: 20, default: 14 } as const;
/** The conversations sidebar's width in px, as its edge is dragged; `step` is an arrow key's. */
export const SIDEBAR_WIDTHS = { min: 180, max: 480, default: 248, step: 16 } as const;
/** The right-hand panel's width in px (its run tabs and the files opened there), as its edge is dragged. */
export const PANEL_WIDTHS = { min: 300, max: 1600, default: 480, step: 16 } as const;
/** Settings → Team: the Team column's share (%) beside Roles, as the divider between them was set. */
export const TEAM_SPLIT = { min: 35, max: 75, default: 60, step: 5 } as const;
/** Settings → Team: which of its two panels show. */
export const TEAM_PANELS = ["both", "team", "roles"] as const;
export type TeamPanels = (typeof TEAM_PANELS)[number];

/** The desktop's own preferences (userData/preferences.json); agentduo's engine settings live in its config files. */
export interface Preferences {
  theme: Theme;
  fontSize: number;
  /** The right-hand panel (plan, changes, checks, and the files opened from the chat) is open. */
  inspector: boolean;
  /** The right-hand panel's width (px), as the user dragged its edge; a narrow window may show it narrower. */
  panelWidth: number;
  /** Who a new conversation's plain messages go to; a desktop preference, not the engine's role mapping. */
  defaultRecipient: Backend;
  /** The first-run setup was finished (or skipped) once. */
  onboarded: boolean;
  /** The sidebar's Account & Usage box is open (its limits shown, and looked up). */
  accountOpen: boolean;
  /** Look for a new version of the app on a timer (main/updates.ts); a check can always be asked for. */
  autoUpdate: boolean;
  /** The conversations sidebar's width (px), as the user dragged it; a narrow window may show it narrower. */
  sidebarWidth: number;
  /** Settings → Team: the Team column's share (%) of the two, as the user dragged the divider. */
  teamSplit: number;
  /** Settings → Team: the panels shown (one may be hidden, never both). */
  teamPanels: TeamPanels;
}

export const DEFAULT_PREFERENCES: Preferences = { theme: "system", fontSize: FONT_SIZES.default, inspector: true, defaultRecipient: "codex", onboarded: false, accountOpen: true, autoUpdate: true,
  sidebarWidth: SIDEBAR_WIDTHS.default, panelWidth: PANEL_WIDTHS.default, teamSplit: TEAM_SPLIT.default, teamPanels: "both" };

/** The persistent conversation group used before a project is opened. */
export const CONVERSATIONS_PROJECT_ID = "0000000000000000";

export interface ProjectSummary {
  id: string;
  name: string;
  path: string;
  /** Its folder is gone (moved, deleted, an unplugged drive). */
  missing: boolean;
}

export interface ConversationItem {
  id: string;
  title: string;
  updatedAt: string | null;
  running: boolean;
  /** Questions waiting for the user: decisions and permission prompts. */
  waiting: number;
  /** What is going on, in a few words ("Claude implementing · round 2"), or null. */
  activity: string | null;
  /** Something was said in it (it has a record): it can be archived. */
  saved: boolean;
}

/** A run of the project that is stopped or waiting, which /resume <id> continues. */
/** An archived conversation, as the sidebar's archived list shows it. */
export interface ArchivedConversation {
  id: string;
  title: string;
  archivedAt: string | null;
  updatedAt: string | null;
}

export interface RunItem {
  id: string;
  task: string;
  phase: string;
  updatedAt: string | null;
  /** The conversation that started it, when it is still there: resuming the run goes on in it. */
  conversationId: string | null;
}

/** Where the app's own update is (main/updates.ts). */
export type UpdateState =
  /** This build never looks: a development build, a test profile, a copy no AgentDuo installer put there. */
  | { status: "off"; reason: string }
  /** Not checked yet. */
  | { status: "idle" }
  | { status: "checking" }
  | { status: "latest"; checkedAt: string }
  | { status: "downloading"; version: string; percent: number }
  /** Downloaded: a restart installs it (so does quitting). */
  | { status: "ready"; version: string }
  /** A newer version is out, but this build cannot install it itself: the user downloads it from the release page. */
  | { status: "manual"; version: string; reason: string }
  | { status: "error"; message: string; checkedAt: string };

export interface AppSnapshot {
  prefs: Preferences;
  projects: ProjectSummary[];
  active: { projectId: string | null; conversationId: string | null };
  platform: NodeJS.Platform;
  arch: string;
  versions: { app: string; electron: string; chrome: string; node: string };
  userData: string;
  /** What "system" resolves to now. */
  dark: boolean;
  update: UpdateState;
}

export type CliState = "missing" | "installed" | "signed-in" | "signed-out" | "unknown" | "error";

/** How a signed-in CLI signs in: the agent's own account (claude.ai, ChatGPT) or an API (a key, a cloud provider). */
export interface CliAuth {
  kind: "account" | "api";
  /** The plan, or what it signs in with ("Max", "ChatGPT", "API key", "Amazon Bedrock"); never a key. */
  plan: string | null;
  /** The email it signs in with, when the check says it (`codex login status` does not: the usage lookup does). */
  email: string | null;
}

export interface CliStatus {
  backend: Backend;
  /** The binary agentduo is configured with (claude.bin / codex.bin) and where that resolved; null: not found. */
  configured: string;
  path: string | null;
  version: string | null;
  state: CliState;
  /** Signed in, and the CLI said how; null otherwise. */
  auth: CliAuth | null;
  /** What went wrong, or what to know (a CLI installed with npm that needs a Node on the PATH). */
  detail: string | null;
  /** Where its bin setting comes from: the default name, the user config, or a project. */
  source: "default" | "global" | "project" | "session";
  /** How it was installed, and what Update (Install, when it is missing) runs. */
  setup: CliSetup;
}

/** How a CLI was installed (from where its binary really is), and what the app runs to update or install it. */
export interface CliSetup {
  /** `native`: Claude Code's own installer; `npm`: a global npm install; `brew`: Homebrew; `none`: not installed. */
  method: "native" | "npm" | "brew" | "unknown" | "none";
  /** In words, for the card: "Claude Code's installer", "npm, in /Users/…/node/v24.20.0", "Homebrew (cask codex)". */
  how: string;
  /** What Update (Install, when the CLI is missing) runs, program first, without a shell; null: nothing to offer, see `hint`. */
  command: string[] | null;
  /** What to do when there is no command (how to update it by hand), or what to know about the one there is. */
  hint: string | null;
}

/** The latest version of a CLI on npm, or why it is not known. */
export interface LatestVersion {
  version: string | null;
  error: string | null;
}

/** An update or install the app ran: its command, how it ended and the tail of what it printed. */
export interface CliRun {
  command: string[];
  code: number | null;
  timedOut: boolean;
  output: string;
}

/** After an update or install: the run, both CLIs checked again, and the Doctor of the one that changed. */
export interface CliRunResult {
  ran: CliRun;
  clis: CliStatus[];
  launcher: LauncherInfo;
  checks: Check[];
}

export interface LauncherInfo {
  /** Where the PATH the agents get came from: as the app was started, plus the login shell's, plus common install dirs. */
  sources: string[];
  /** The login shell did not answer in time or failed; the PATH is the app's own plus the common dirs. */
  shellProblem: string | null;
  entries: number;
}

export interface ChangeListView {
  /** Names this list: a file is asked for by the list and its index, never by path. */
  listId: string;
  runId: string;
  hasSnapshots: boolean;
  base: string | null;
  snapshot: string | null;
  changes: Change[];
}

export interface ChangeFile {
  path: string;
  status: string;
  before: SnapshotFile;
  after: SnapshotFile;
}

export interface Diagnostics {
  /** What the export holds, exactly as it is written: shown first, so nothing leaves without being seen. */
  text: string;
}

/** Links the host opens in the user's browser: only these, by name. */
export const LINKS = {
  "claude-install": "https://code.claude.com/docs/en/setup",
  "codex-install": "https://developers.openai.com/codex/cli",
  "agentduo-website": "https://agentduo.netlify.app/",
  "agentduo-github": "https://github.com/HaiTrieu247/agentduo",
  "agentduo-issues": "https://github.com/HaiTrieu247/agentduo/issues",
  "agentduo-readme": "https://github.com/HaiTrieu247/agentduo#readme",
  "agentduo-desktop": "https://github.com/HaiTrieu247/agentduo/tree/main/apps/desktop#readme",
  /** The latest release's page, where a build that cannot update itself gets the new version. */
  "agentduo-releases": "https://github.com/HaiTrieu247/agentduo/releases/latest",
} as const;
export type LinkName = keyof typeof LINKS;

export type Folder = "runs" | "userData" | "logs" | "project";

/** renderer → main. Every request names what it acts on by ids main handed out. */
export type DesktopRequest =
  | { method: "app.state" }
  | { method: "prefs.set"; patch: Partial<Preferences> }
  /** The native folder picker; the project chosen becomes the active one. */
  | { method: "project.open" }
  | { method: "project.select"; projectId: string }
  | { method: "project.forget"; projectId: string }
  | { method: "project.restart"; projectId: string }
  | { method: "project.runs"; projectId: string }
  | { method: "conversation.new"; projectId: string }
  | { method: "conversation.open"; projectId: string; conversationId: string }
  /** A conversation the window shows already becomes the selected one again (kept as it is: same view, same chat). */
  | { method: "conversation.select"; projectId: string; conversationId: string }
  /** One of the project's conversations leaves the list, whole (main closes its chat); restore brings it back. */
  | { method: "conversation.archive"; projectId: string; conversationId: string }
  | { method: "conversation.archived"; projectId: string }
  | { method: "conversation.restore"; projectId: string; conversationId: string }
  /** An archived conversation is deleted with its logs and files (the renderer asked the user first). */
  | { method: "conversation.delete"; projectId: string; conversationId: string }
  /** What a conversation's chat sends, as the VS Code webview sends it (`view`: the attachment it was shown by). */
  | { method: "chat.message"; projectId: string; conversationId: string; view: number; message: WebviewMessage }
  | { method: "chat.draft"; projectId: string; conversationId: string; text: string }
  | { method: "run.inspect"; projectId: string; conversationId: string | null }
  | { method: "artifact.read"; projectId: string; conversationId: string | null; artifact: ArtifactName }
  | { method: "changes.list"; projectId: string; conversationId: string | null }
  | { method: "changes.file"; projectId: string; listId: string; index: number }
  | { method: "settings.read"; projectId: string | null }
  | { method: "settings.update"; projectId: string | null; scope: ConfigScope; key: string; value: unknown }
  | { method: "settings.clear"; projectId: string | null; scope: ConfigScope; key: string }
  /** Opens that config file in the user's editor (creating an empty one when there is none). */
  | { method: "settings.openFile"; projectId: string | null; scope: "global" | "project" }
  /** The team (team: in the config) of the project, or of the user config with no project: its members, roles, levels and identity files. */
  | { method: "team.read"; projectId: string | null }
  /** Opens one identity file of that team in the user's editor (creating it with agentduo's text when there is none), by kind and name, never by path. */
  | { method: "team.openIdentity"; projectId: string | null; scope: "global" | "project"; kind: TeamIdentityFile["kind"]; name: string }
  /** Saves the team (members, roles, levels, how many work at once) into the user config or the project's file. */
  | { method: "team.save"; projectId: string | null; scope: "global" | "project"; team: TeamEdit }
  /** The team Settings saved into that file is taken out of it: the other file's (or agentduo's own) holds again. */
  | { method: "team.reset"; projectId: string | null; scope: "global" | "project" }
  /** One identity's whole text in a scope, as it is or as it falls back (the user config's, agentduo's). */
  | { method: "team.identity.read"; projectId: string | null; scope: "global" | "project"; kind: TeamIdentityFile["kind"]; name: string }
  | { method: "team.identity.write"; projectId: string | null; scope: "global" | "project"; kind: TeamIdentityFile["kind"]; name: string; text: string }
  /** Removes the scope's file: what it fell back to holds again. */
  | { method: "team.identity.reset"; projectId: string | null; scope: "global" | "project"; kind: TeamIdentityFile["kind"]; name: string }
  /** Writes agentduo's text of every role and level the team uses into the project's .agentduo/team, where there is no file yet. */
  | { method: "team.identity.defaults"; projectId: string }
  /** Who plays each research role (research.members) for the project, or the user config with none, and the levels they run at. */
  | { method: "research.read"; projectId: string | null }
  /** Saves research.members whole into the user config or the project's file; research runs started after it use it. */
  | { method: "research.save"; projectId: string | null; scope: "global" | "project"; members: ResearchMemberEntry[] }
  /** Takes research.members out of that file: the other file's (or agentduo's) hold again. */
  | { method: "research.reset"; projectId: string | null; scope: "global" | "project" }
  | { method: "folder.open"; projectId: string | null; folder: Folder }
  | { method: "cli.status"; projectId: string | null }
  /** A binary picked with the native file dialog becomes `<backend>.bin` in the user config. */
  | { method: "cli.pick"; backend: Backend }
  /** The latest version of each CLI on npm: only the package names go out. */
  | { method: "cli.latest" }
  /**
   * Updates a CLI (installs it with `cli.install`, when it is missing): main finds the command again from the CLI's
   * install and runs it only when it is the `command` the page showed and the user confirmed.
   */
  | { method: "cli.update" | "cli.install"; projectId: string | null; backend: Backend; command: string[] }
  /** One CLI's checks (found, version, the flags agentduo passes it), with the bin this project's config gives it: no model call. */
  | { method: "cli.doctor"; projectId: string | null; backend: Backend }
  | { method: "doctor.run"; projectId: string }
  | { method: "account.usage"; projectId: string | null }
  | { method: "diagnostics.collect"; projectId: string | null }
  | { method: "diagnostics.export"; projectId: string | null }
  | { method: "link.open"; link: LinkName }
  // "Mở": documents opened from a link in the chat (shared/documents.ts, design docs/superpowers/specs/2026-11-18-desktop-open-markdown-design.md).
  // The renderer names a link by the id main granted for that view and a document by the id main gave its session, and
  // never sends a path to read or write.
  /** Opens the file a link of the chat's text points to. `view`: the attachment the page was shown by, as chat.message's. */
  | { method: "document.open"; projectId: string; conversationId: string; view: number; linkId: string }
  /** Opens the web page (http or https) a link of the chat's text points to, in the browser: by the id main granted, never a URL. */
  | { method: "document.openWeb"; projectId: string; conversationId: string; view: number; linkId: string }
  /** A link of an open Markdown document, by its destination as the saved file writes it (main checks the file has it). */
  | { method: "document.follow"; documentId: string; destination: string }
  | { method: "document.followWeb"; documentId: string; destination: string }
  /**
   * Opens the workspace's file of a change a run made, by the list main handed out and its index (as `changes.file`),
   * for the conversation whose run it is.
   */
  | { method: "document.openChange"; projectId: string; conversationId: string; listId: string; index: number }
  /**
   * The session's file as it is on one side (the last commit of its repository, or the start of its conversation's run):
   * the editor marks what changed since. Main finds that side from the session's own path, never from the request.
   */
  | { method: "document.base"; documentId: string; base: DocumentBaseKind }
  /** Reads the session's file again (after a conflict, or the user's choice); the answer is the whole document as `document.open`'s. */
  | { method: "document.reload"; documentId: string }
  /**
   * Writes `text` to the session's file, only when its content still is the `revision` the renderer holds (the one the
   * session read or last wrote), unless `overwrite`: the user chose to replace what is there now.
   */
  | { method: "document.save"; documentId: string; revision: string; text: string; overwrite: boolean }
  /** Tells main whether the page holds unsaved edits of the document (so quitting asks only when there are some). */
  | { method: "document.dirty"; documentId: string; dirty: boolean }
  /** The session ends (idempotent); edits not saved are the renderer's to have settled first. */
  | { method: "document.close"; documentId: string }
  /** The answer to a `documentCloseRequest` event. */
  | { method: "document.closeResponse"; requestId: string; outcome: DocumentCloseOutcome }
  /** Looks for a new version of the app now. */
  | { method: "update.check" }
  /** Quits (as Quit does: runs stopped, locks freed) and restarts into the downloaded version. */
  | { method: "update.install" };

export type DesktopMethod = DesktopRequest["method"];

export interface DesktopResults {
  "app.state": AppSnapshot;
  "prefs.set": Preferences;
  "project.open": ProjectSummary | null;
  "project.select": AppSnapshot;
  "project.forget": AppSnapshot;
  "project.restart": { restarted: true };
  "project.runs": RunItem[];
  "conversation.new": { conversationId: string };
  "conversation.open": { conversationId: string; draft: string };
  "conversation.select": { selected: true };
  "conversation.archive": { archived: true };
  "conversation.archived": ArchivedConversation[];
  "conversation.restore": { restored: true };
  "conversation.delete": { deleted: true };
  "chat.message": { accepted: boolean };
  "chat.draft": { saved: true };
  "run.inspect": FocusedRun | null;
  /** With the ids of its links that open, for the conversation's view (null: none are granted, they are drawn as text). */
  "artifact.read": ArtifactContent & { links: ArtifactLinks | null };
  "changes.list": ChangeListView;
  "changes.file": ChangeFile;
  "settings.read": ConfigurationView;
  "settings.update": ConfigurationView;
  "settings.clear": ConfigurationView;
  "settings.openFile": { opened: string };
  "team.read": TeamInfo;
  "team.openIdentity": { opened: string };
  "team.save": TeamInfo;
  "team.reset": TeamInfo;
  "team.identity.read": { text: string; source: "project" | "global" | "default" | "none" };
  "team.identity.write": { text: string; source: "project" | "global" | "default" | "none" };
  "team.identity.reset": { text: string; source: "project" | "global" | "default" | "none" };
  "team.identity.defaults": { written: number };
  "research.read": ResearchInfo;
  "research.save": ResearchInfo;
  "research.reset": ResearchInfo;
  "folder.open": { opened: string };
  "cli.status": { clis: CliStatus[]; launcher: LauncherInfo };
  "cli.pick": { clis: CliStatus[]; launcher: LauncherInfo } | null;
  "cli.latest": Record<Backend, LatestVersion>;
  "cli.update": CliRunResult;
  "cli.install": CliRunResult;
  "cli.doctor": { checks: Check[] };
  "doctor.run": { checks: Check[] };
  "account.usage": AccountUsage;
  "diagnostics.collect": Diagnostics;
  "diagnostics.export": { file: string } | null;
  "link.open": { opened: true };
  "document.open": DocumentOpened;
  "document.openWeb": DocumentWebOpened;
  "document.follow": DocumentOpened;
  "document.followWeb": DocumentWebOpened;
  "document.openChange": DocumentOpened;
  "document.base": DocumentBase;
  "document.reload": DocumentOpened;
  "document.save": DocumentSaved;
  "document.dirty": { recorded: true };
  "document.close": { closed: true };
  "document.closeResponse": { accepted: boolean };
  "update.check": UpdateState;
  "update.install": { restarting: true };
}

/** What main answers: a result, or an error the renderer shows (never an exception crossing IPC). */
export type Answer<T> = { ok: true; result: T } | { ok: false; error: string };

/** main → renderer. */
export type DesktopEvent =
  | { type: "app"; snapshot: AppSnapshot }
  | { type: "conversations"; projectId: string; items: ConversationItem[] }
  /** A conversation's chat, as the VS Code host feeds its webview: a snapshot, then batches of actions. */
  | { type: "host"; projectId: string; conversationId: string; view: number; message: HostMessage }
  | { type: "theme"; dark: boolean }
  /** The application menu: what the renderer does for it. */
  | { type: "menu"; command: MenuCommand }
  | { type: "update"; state: UpdateState }
  /**
   * Links of a conversation's chat that have an id (`DocumentLinkTable`): `links` are new (or, after a snapshot, all of
   * them) and `revoked` are ids that stopped being valid. Ids of an earlier `view` are revoked by the view changing.
   */
  | { type: "documentLinks"; projectId: string; conversationId: string; view: number; links: DocumentLinkGrant[]; revoked: string[] }
  /** Main is about to quit or close the window: the page settles these documents (save, discard or keep editing) and answers with `document.closeResponse`. */
  | { type: "documentCloseRequest"; requestId: string; reason: DocumentCloseReason; documentIds: string[] }
  /** Main ended a session (a request it settled, or its file went with the project's data): the page drops the document. */
  | { type: "documentClosed"; documentId: string };

export const MENU_COMMANDS = ["newConversation", "openProject", "settings", "toggleInspector", "stop", "diagnostics", "checkUpdates", "about"] as const;
export type MenuCommand = (typeof MENU_COMMANDS)[number];

// ------------------------------------------------------------------ validation
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Projects use a hash of their canonical path; Conversations uses its reserved id above. */
export const PROJECT_ID = /^[a-f0-9]{16}$/;
const LIST_ID = /^l[0-9]{1,9}$/;
/** A link's destination as a document writes it: main compares it with the saved file's links, so it is never longer than one. */
const MAX_DESTINATION = 4096;

function obj(v: unknown, what: string): Obj {
  if (!isObj(v)) throw new ProtocolError(`${what} must be an object`);
  return v;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], what: string): T {
  if (typeof v !== "string" || !(allowed as readonly string[]).includes(v)) throw new ProtocolError(`${what} must be one of ${allowed.join(", ")}`);
  return v as T;
}

function projectId(v: unknown): string {
  if (typeof v !== "string" || !PROJECT_ID.test(v)) throw new ProtocolError("projectId is not a project id");
  return v;
}

const maybeProject = (v: unknown): string | null => (v === null || v === undefined ? null : projectId(v));

function conversationId(v: unknown): string {
  if (!isConversationId(v)) throw new ProtocolError("conversationId is not a conversation id");
  return v;
}

const maybeConversation = (v: unknown): string | null => (v === null || v === undefined ? null : conversationId(v));

function documentId(v: unknown): string {
  if (typeof v !== "string" || !DOCUMENT_ID.test(v)) throw new ProtocolError("documentId is not a document id");
  return v;
}

function int(v: unknown, what: string, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(v) || (v as number) < 0 || (v as number) > max) throw new ProtocolError(`${what} must be a non-negative integer`);
  return v as number;
}

const SETTING_KEY = /^[a-z_]+(\.[a-z_]+){1,2}$/;

function settingKey(v: unknown): string {
  if (typeof v !== "string" || v.length > 200 || !SETTING_KEY.test(v)) throw new ProtocolError("key is not a setting key");
  return v;
}

function settingValue(v: unknown): unknown {
  if (v === null || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return v;
  if (typeof v === "string" && v.length <= 4096) return v;
  if (Array.isArray(v) && v.length <= 200 && v.every((x) => typeof x === "string" && x.length <= 4096)) return [...v];
  throw new ProtocolError("value must be a string, a number, a boolean, null or a list of strings");
}

/** The preferences a request may change, each checked; unknown keys are refused, not ignored. */
export function parsePreferences(v: unknown): Partial<Preferences> {
  const o = obj(v, "patch");
  const out: Partial<Preferences> = {};
  for (const [key, value] of Object.entries(o)) {
    switch (key) {
      case "theme":
        out.theme = oneOf(value, THEMES, "theme");
        break;
      case "fontSize":
        if (!Number.isInteger(value) || (value as number) < FONT_SIZES.min || (value as number) > FONT_SIZES.max) throw new ProtocolError(`fontSize must be ${FONT_SIZES.min} to ${FONT_SIZES.max}`);
        out.fontSize = value as number;
        break;
      case "sidebarWidth":
        if (!Number.isInteger(value) || (value as number) < SIDEBAR_WIDTHS.min || (value as number) > SIDEBAR_WIDTHS.max) {
          throw new ProtocolError(`sidebarWidth must be ${SIDEBAR_WIDTHS.min} to ${SIDEBAR_WIDTHS.max}`);
        }
        out.sidebarWidth = value as number;
        break;
      case "panelWidth":
        if (!Number.isInteger(value) || (value as number) < PANEL_WIDTHS.min || (value as number) > PANEL_WIDTHS.max) {
          throw new ProtocolError(`panelWidth must be ${PANEL_WIDTHS.min} to ${PANEL_WIDTHS.max}`);
        }
        out.panelWidth = value as number;
        break;
      case "teamSplit":
        if (!Number.isInteger(value) || (value as number) < TEAM_SPLIT.min || (value as number) > TEAM_SPLIT.max) {
          throw new ProtocolError(`teamSplit must be ${TEAM_SPLIT.min} to ${TEAM_SPLIT.max}`);
        }
        out.teamSplit = value as number;
        break;
      case "teamPanels":
        out.teamPanels = oneOf(value, TEAM_PANELS, "teamPanels");
        break;
      case "inspector":
      case "onboarded":
      case "accountOpen":
      case "autoUpdate":
        if (typeof value !== "boolean") throw new ProtocolError(`${key} must be true or false`);
        out[key] = value;
        break;
      case "defaultRecipient":
        out.defaultRecipient = oneOf(value, BACKENDS, "defaultRecipient");
        break;
      default:
        throw new ProtocolError(`${key} is not a preference`);
    }
  }
  return out;
}

const METHODS: readonly DesktopMethod[] = [
  "app.state", "prefs.set", "project.open", "project.select", "project.forget", "project.restart", "project.runs", "conversation.new", "conversation.open",
  "conversation.select", "conversation.archive", "conversation.archived", "conversation.restore", "conversation.delete", "chat.message", "chat.draft", "run.inspect", "artifact.read", "changes.list", "changes.file", "settings.read", "settings.update",
  "settings.clear", "settings.openFile", "team.read", "team.openIdentity", "team.save", "team.reset", "team.identity.read", "team.identity.write", "team.identity.reset",
  "team.identity.defaults", "research.read", "research.save", "research.reset", "folder.open", "cli.status", "cli.pick", "cli.latest", "cli.update", "cli.install", "cli.doctor", "doctor.run", "account.usage", "diagnostics.collect", "diagnostics.export",
  "link.open", "document.open", "document.openWeb", "document.follow", "document.followWeb", "document.openChange", "document.base", "document.reload", "document.save", "document.dirty", "document.close", "document.closeResponse", "update.check", "update.install",
];

/** A message the chat may send main: the VS Code webview's, without what has no meaning here. */
function chatMessage(v: unknown): WebviewMessage {
  const m = parseWebviewMessage(v);
  if (m.type === "ready" || m.type === "readyToReload") throw new ProtocolError(`${m.type} is not a chat message here`);
  return m;
}

/** The command a CLI's card showed (main compares it with its own and runs only its own): a few bounded words. */
function shownCommand(v: unknown): string[] {
  if (!Array.isArray(v) || !v.length || v.length > 8 || !v.every((w) => typeof w === "string" && w && w.length <= 4096 && !/[\u0000-\u001f\u007f]/.test(w))) {
    throw new ProtocolError("command is not the command the card showed");
  }
  return v as string[];
}

const MAX_DRAFT = 100_000;
const MAX_IDENTITY = 50_000;
/** A role's, a level's, a member's or a group's name, as the team's config writes them: it becomes a folder name. */
const TEAM_NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function identityRef(o: Record<string, unknown>) {
  if (typeof o.name !== "string" || !TEAM_NAME.test(o.name)) throw new ProtocolError("name is not a team name");
  return {
    projectId: maybeProject(o.projectId), scope: oneOf(o.scope, ["global", "project"] as const, "scope"),
    kind: oneOf(o.kind, ["role", "level", "agent"] as const, "kind"), name: o.name,
  };
}

const short = (v: unknown, what: string, max = 200): string => {
  if (typeof v !== "string" || v.length > max || /[\u0000-\u001f]/.test(v)) throw new ProtocolError(`${what} must be a short string`);
  return v;
};
const name = (v: unknown, what: string): string => {
  if (typeof v !== "string" || !TEAM_NAME.test(v)) throw new ProtocolError(`${what} is not a team name`);
  return v;
};
const optional = <T>(v: unknown, read: (x: unknown) => T): T | undefined => (v === undefined ? undefined : read(v));
const modelOrNull = (v: unknown, what: string): string | null | undefined => (v === null ? null : optional(v, (x) => short(x, what)));

/**
 * The team Settings saves: only its shape and sizes are checked here (names that make folders, short strings, bounded
 * lists); whether it is a team that can start is the configuration's check, in main, before anything is written.
 */
function teamEdit(v: unknown): TeamEdit {
  const t = obj(v, "team");
  if (!Array.isArray(t.members) || t.members.length > 100) throw new ProtocolError("team.members must be a list of at most 100");
  const members = t.members.map((m, i) => {
    const e = obj(m, `team.members[${i}]`);
    const entry: TeamEdit["members"][number] = { role: name(e.role, "role"), level: name(e.level, "level"), cli: oneOf(e.cli, BACKENDS, "cli") };
    if (e.count !== undefined) entry.count = int(e.count, "count", 20);
    if (e.name !== undefined) entry.name = name(e.name, "name");
    if (e.group !== undefined) entry.group = name(e.group, "group");
    const model = modelOrNull(e.model, "model");
    if (model !== undefined) entry.model = model;
    const effort = modelOrNull(e.effort, "effort");
    if (effort !== undefined) entry.effort = effort;
    if (e.args !== undefined) {
      if (!Array.isArray(e.args) || e.args.length > 40) throw new ProtocolError("args must be a list of at most 40");
      entry.args = e.args.map((a) => short(a, "an argument", 2000));
    }
    return entry;
  });
  const roles = obj(t.roles, "team.roles");
  if (Object.keys(roles).length > 50) throw new ProtocolError("team.roles has at most 50 roles");
  const levels = obj(t.levels, "team.levels");
  if (Object.keys(levels).length > 20) throw new ProtocolError("team.levels has at most 20 levels");
  const cliOf = (v: unknown) => {
    if (v === undefined) return undefined;
    const c = obj(v, "a level's CLI");
    const out: { model?: string | null; effort?: string | null } = {};
    const model = modelOrNull(c.model, "model");
    if (model !== undefined) out.model = model;
    const effort = modelOrNull(c.effort, "effort");
    if (effort !== undefined) out.effort = effort;
    return out;
  };
  return {
    members,
    roles: Object.fromEntries(Object.entries(roles).map(([k, r]) => {
      // null: a role the team does without (one of agentduo's own, or one another file has), dropped when merged.
      if (r === null) return [name(k, "role"), null];
      const role = obj(r, "role");
      const out: TeamEdit["roles"][string] = { kind: oneOf(role.kind, ["pm", "lead", "worker", "checker"] as const, "kind") };
      // What the role does (the techlead reads it): kept, so saving the team never drops it.
      if (role.description !== undefined) out.description = short(role.description, "a role's description", 300);
      return [name(k, "role"), out];
    })),
    levels: Object.fromEntries(Object.entries(levels).map(([k, l]) => {
      const level = obj(l, "level");
      const out: TeamEdit["levels"][string] = {};
      if (level.can_review !== undefined) {
        if (typeof level.can_review !== "boolean") throw new ProtocolError("can_review must be true or false");
        out.can_review = level.can_review;
      }
      const claude = cliOf(level.claude);
      if (claude) out.claude = claude;
      const codex = cliOf(level.codex);
      if (codex) out.codex = codex;
      return [name(k, "level"), out];
    })),
    max_parallel: int(t.max_parallel, "max_parallel", 50),
  };
}

/**
 * The research members Settings saves: only their shape and sizes are checked here; whether research can start with
 * them (one advisor and one PI, known levels, efforts the CLI takes) is the configuration's check, in main, before
 * anything is written.
 */
function researchMembers(v: unknown): ResearchMemberEntry[] {
  if (!Array.isArray(v) || v.length > 50) throw new ProtocolError("members must be a list of at most 50");
  return v.map((m, i) => {
    const e = obj(m, `members[${i}]`);
    const entry: ResearchMemberEntry = { role: oneOf(e.role, RESEARCH_ROLES, "role"), level: name(e.level, "level"), cli: oneOf(e.cli, BACKENDS, "cli") };
    if (e.count !== undefined) entry.count = int(e.count, "count", 20);
    if (e.name !== undefined) entry.name = name(e.name, "name");
    const model = modelOrNull(e.model, "model");
    if (model !== undefined) entry.model = model;
    const effort = modelOrNull(e.effort, "effort");
    if (effort !== undefined) entry.effort = effort;
    if (e.args !== undefined) {
      if (!Array.isArray(e.args) || e.args.length > 40) throw new ProtocolError("args must be a list of at most 40");
      entry.args = e.args.map((a) => short(a, "an argument", 2000));
    }
    return entry;
  });
}

/** Checks a request from the renderer; anything else throws ProtocolError and is refused. */
export function parseDesktopRequest(v: unknown): DesktopRequest {
  const o = obj(v, "request");
  const method = oneOf(o.method, METHODS, "method");
  switch (method) {
    case "app.state":
    case "project.open":
    case "update.check":
    case "update.install":
      return { method };
    case "prefs.set":
      return { method, patch: parsePreferences(o.patch) };
    case "project.select":
    case "project.forget":
    case "project.restart":
    case "project.runs":
    case "conversation.new":
    case "conversation.archived":
      return { method, projectId: projectId(o.projectId) };
    case "conversation.open":
    case "conversation.select":
    case "conversation.archive":
    case "conversation.restore":
    case "conversation.delete":
      return { method, projectId: projectId(o.projectId), conversationId: conversationId(o.conversationId) };
    case "chat.message":
      return { method, projectId: projectId(o.projectId), conversationId: conversationId(o.conversationId), view: int(o.view, "view"), message: chatMessage(o.message) };
    case "chat.draft": {
      if (typeof o.text !== "string" || o.text.length > MAX_DRAFT) throw new ProtocolError("text must be a string");
      return { method, projectId: projectId(o.projectId), conversationId: conversationId(o.conversationId), text: o.text };
    }
    case "run.inspect":
    case "changes.list":
      return { method, projectId: projectId(o.projectId), conversationId: maybeConversation(o.conversationId) };
    case "artifact.read":
      return { method, projectId: projectId(o.projectId), conversationId: maybeConversation(o.conversationId), artifact: oneOf(o.artifact, ARTIFACTS, "artifact") };
    case "changes.file": {
      if (typeof o.listId !== "string" || !LIST_ID.test(o.listId)) throw new ProtocolError("listId is not a change list id");
      return { method, projectId: projectId(o.projectId), listId: o.listId, index: int(o.index, "index", 100_000) };
    }
    case "settings.read":
    case "cli.status":
    case "account.usage":
    case "diagnostics.collect":
    case "diagnostics.export":
      return { method, projectId: maybeProject(o.projectId) };
    case "settings.update":
      return { method, projectId: maybeProject(o.projectId), scope: oneOf(o.scope, CONFIG_SCOPES, "scope"), key: settingKey(o.key), value: settingValue(o.value) };
    case "settings.clear":
      return { method, projectId: maybeProject(o.projectId), scope: oneOf(o.scope, CONFIG_SCOPES, "scope"), key: settingKey(o.key) };
    case "settings.openFile":
      return { method, projectId: maybeProject(o.projectId), scope: oneOf(o.scope, ["global", "project"] as const, "scope") };
    case "team.read":
      return { method, projectId: maybeProject(o.projectId) };
    case "team.openIdentity":
    case "team.identity.read":
    case "team.identity.reset":
      return { method, ...identityRef(o) };
    case "team.identity.write": {
      if (typeof o.text !== "string" || o.text.length > MAX_IDENTITY) throw new ProtocolError(`text must be a string of at most ${MAX_IDENTITY} characters`);
      return { method, ...identityRef(o), text: o.text };
    }
    case "team.identity.defaults":
      return { method, projectId: projectId(o.projectId) };
    case "team.save":
      return { method, projectId: maybeProject(o.projectId), scope: oneOf(o.scope, ["global", "project"] as const, "scope"), team: teamEdit(o.team) };
    case "team.reset":
      return { method, projectId: maybeProject(o.projectId), scope: oneOf(o.scope, ["global", "project"] as const, "scope") };
    case "research.read":
      return { method, projectId: maybeProject(o.projectId) };
    case "research.save":
      return { method, projectId: maybeProject(o.projectId), scope: oneOf(o.scope, ["global", "project"] as const, "scope"), members: researchMembers(o.members) };
    case "research.reset":
      return { method, projectId: maybeProject(o.projectId), scope: oneOf(o.scope, ["global", "project"] as const, "scope") };
    case "folder.open":
      return { method, projectId: maybeProject(o.projectId), folder: oneOf(o.folder, ["runs", "userData", "logs", "project"] as const, "folder") };
    case "cli.pick":
      return { method, backend: oneOf(o.backend, BACKENDS, "backend") };
    case "cli.latest":
      return { method };
    case "cli.update":
    case "cli.install":
      return { method, projectId: maybeProject(o.projectId), backend: oneOf(o.backend, BACKENDS, "backend"), command: shownCommand(o.command) };
    case "cli.doctor":
      return { method, projectId: maybeProject(o.projectId), backend: oneOf(o.backend, BACKENDS, "backend") };
    case "doctor.run":
      return { method, projectId: projectId(o.projectId) };
    case "link.open":
      return { method, link: oneOf(o.link, Object.keys(LINKS) as LinkName[], "link") };
    case "document.open":
    case "document.openWeb": {
      if (typeof o.linkId !== "string" || !DOCUMENT_LINK_ID.test(o.linkId)) throw new ProtocolError("linkId is not a link id");
      return { method, projectId: projectId(o.projectId), conversationId: conversationId(o.conversationId), view: int(o.view, "view"), linkId: o.linkId };
    }
    case "document.openChange": {
      if (typeof o.listId !== "string" || !LIST_ID.test(o.listId)) throw new ProtocolError("listId is not a change list id");
      return { method, projectId: projectId(o.projectId), conversationId: conversationId(o.conversationId), listId: o.listId, index: int(o.index, "index", 100_000) };
    }
    case "document.follow":
    case "document.followWeb": {
      if (typeof o.destination !== "string" || !o.destination || o.destination.length > MAX_DESTINATION || /[\u0000-\u001f\u007f]/.test(o.destination)) {
        throw new ProtocolError("destination is not a link destination");
      }
      return { method, documentId: documentId(o.documentId), destination: o.destination };
    }
    case "document.base":
      return { method, documentId: documentId(o.documentId), base: oneOf(o.base, DOCUMENT_BASES, "base") };
    case "document.reload":
    case "document.close":
      return { method, documentId: documentId(o.documentId) };
    case "document.save": {
      // The revision is required: a save never means "whatever is there now" unless `overwrite` says the user chose it.
      if (typeof o.revision !== "string" || !DOCUMENT_REVISION.test(o.revision)) throw new ProtocolError("revision is not a document revision");
      if (typeof o.text !== "string" || o.text.length > MAX_DOCUMENT_CHARS) throw new ProtocolError("text must be a string within the size limit");
      if (!isWritableText(o.text)) throw new ProtocolError("text cannot be written as it is (NUL or a broken character)");
      if (o.overwrite !== undefined && typeof o.overwrite !== "boolean") throw new ProtocolError("overwrite must be true or false");
      return { method, documentId: documentId(o.documentId), revision: o.revision, text: o.text, overwrite: o.overwrite === true };
    }
    case "document.dirty": {
      if (typeof o.dirty !== "boolean") throw new ProtocolError("dirty must be true or false");
      return { method, documentId: documentId(o.documentId), dirty: o.dirty };
    }
    case "document.closeResponse": {
      if (typeof o.requestId !== "string" || !DOCUMENT_REQUEST_ID.test(o.requestId)) throw new ProtocolError("requestId is not a close request id");
      return { method, requestId: o.requestId, outcome: oneOf(o.outcome, DOCUMENT_CLOSE_OUTCOMES, "outcome") };
    }
  }
}

/** Who may talk to main: the app's own window, from its top frame, on the app's own origin. */
export interface SenderInfo {
  /** webContents id of the sender, and of the window main created. */
  senderId: number;
  windowId: number | null;
  /** The frame that sent it is the page's top frame (no iframe, no other page). */
  mainFrame: boolean;
  url: string;
}

export const APP_ORIGIN = "agentduo://app";

export function trustedSender(s: SenderInfo): boolean {
  if (s.windowId === null || s.senderId !== s.windowId || !s.mainFrame) return false;
  try {
    const u = new URL(s.url);
    return `${u.protocol}//${u.host}` === APP_ORIGIN;
  } catch {
    return false;
  }
}

export type { ArtifactLinks, DocumentBase, DocumentBaseKind, DocumentCloseOutcome, DocumentCloseReason, DocumentInfo, DocumentLinkGrant, DocumentOpened, DocumentSaved, DocumentWebOpened };
export type { ArtifactName, ConfigScope, ConfigurationView, HostMessage, WebviewMessage };
