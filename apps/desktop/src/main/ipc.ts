// What main does for each renderer request. The request was checked by parseDesktopRequest (shared/protocol.ts) and
// its sender by trustedSender; here every id is resolved against what main handed out. Errors come back as answers,
// never as exceptions across IPC. No Electron import: the window's dialogs and the shell come in as `DesktopShell`.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { userConfigPath } from "@agentduo/engine/config/config";
import {
  configFiles, filesConfiguration, readResearch, resetResearchMembers, resetTeam, teamMembersSource, updateResearchMembers, updateTeam, type ConfigurationView,
} from "@agentduo/engine/config/configuration";
import {
  builtInIdentity, identityDirs, identityPath, readIdentity, resetIdentity, teamInfo, writeDefaultIdentities, writeIdentity,
} from "@agentduo/engine/team/identity";
import { teamMembers } from "@agentduo/engine/team/config";
import {
  LINKS, parseDesktopRequest, ProtocolError, trustedSender, type Answer, type AppSnapshot, type CliStatus, type DesktopRequest, type DesktopResults,
  type LauncherInfo, type SenderInfo, type UpdateState,
} from "../shared/protocol.js";
import { diagnosticsText, type LogBuffer } from "./diagnostics.js";
import type { PreferencesStore } from "./preferences.js";
import type { ProjectManager } from "./projects.js";
import { cliStatuses, clearSetting, readSettings, updateSetting, type Runner } from "./settings.js";
import { readAccountUsage } from "./usage.js";

export interface DesktopShell {
  chooseFolder(): Promise<string | null>;
  chooseBinary(backend: string): Promise<string | null>;
  saveFile(defaultName: string): Promise<string | null>;
  openPath(path: string): Promise<void>;
  openExternal(url: string): Promise<void>;
}

export interface DispatcherOptions {
  projects: ProjectManager;
  prefs: PreferencesStore;
  shell: DesktopShell;
  logs: LogBuffer;
  env(): NodeJS.ProcessEnv;
  launcher(): LauncherInfo | null;
  snapshot(): AppSnapshot;
  userData: string;
  logsDir: string;
  run?: Runner;
  /** The app's own updates (main/updates.ts). */
  updates?: { check(): Promise<UpdateState>; install(): void };
  /** The close protocol of "Mở" (quit, closing the window): takes the page's answer to a `documentCloseRequest`; false for one it does not know. */
  documentCloseResponse?(requestId: string, outcome: "settled" | "cancelled"): boolean;
  /** Preferences changed: the window's theme, the menu and the update timer follow. */
  prefsChanged?(): void;
}

export class Dispatcher {
  constructor(private readonly o: DispatcherOptions) {}

  /** One request from the renderer, from `sender`: refused unless both are what main expects. */
  async handle(sender: SenderInfo, raw: unknown): Promise<Answer<unknown>> {
    if (!trustedSender(sender)) return { ok: false, error: "refused: not the app's window" };
    let request: DesktopRequest;
    try {
      request = parseDesktopRequest(raw);
    } catch (e) {
      return { ok: false, error: e instanceof ProtocolError ? e.message : "refused: not a request" };
    }
    try {
      return { ok: true, result: await this.answer(request) };
    } catch (e) {
      this.o.logs.add(`${request.method} failed: ${(e as Error).message}`);
      return { ok: false, error: (e as Error).message };
    }
  }

  private target(projectId: string | null) {
    const workspace = projectId ? this.o.projects.path(projectId) : null;
    return { workspace, session: projectId ? this.o.projects.liveSession(projectId) : null, env: this.o.env() };
  }

  private async clis(projectId: string | null): Promise<{ clis: CliStatus[]; launcher: LauncherInfo }> {
    const t = this.target(projectId);
    let view: ConfigurationView | null = null;
    try {
      view = await readSettings(t);
    } catch {
      view = null; // a broken config: the CLIs are still checked, with their default names
    }
    const clis = await cliStatuses({ view, env: t.env, cwd: t.workspace ?? process.cwd(), run: this.o.run });
    return { clis, launcher: this.o.launcher() ?? { sources: ["the app's environment"], shellProblem: null, entries: 0 } };
  }

  private async answer(r: DesktopRequest): Promise<DesktopResults[keyof DesktopResults]> {
    const { projects, prefs } = this.o;
    switch (r.method) {
      case "app.state":
        return this.o.snapshot();
      case "prefs.set": {
        const next = prefs.setPrefs(r.patch);
        this.o.prefsChanged?.();
        return next;
      }
      case "project.open": {
        const folder = await this.o.shell.chooseFolder();
        return folder ? projects.open(folder) : null;
      }
      case "project.select":
        projects.select(r.projectId);
        return this.o.snapshot();
      case "project.forget":
        await projects.forget(r.projectId);
        return this.o.snapshot();
      case "project.restart":
        await projects.restart(r.projectId);
        return { restarted: true };
      case "project.runs":
        await projects.session(r.projectId).start();
        return projects.runs(r.projectId);
      case "conversation.new": {
        const conversationId = projects.newConversation(r.projectId);
        projects.openConversation(r.projectId, conversationId);
        return { conversationId };
      }
      case "conversation.open":
        projects.openConversation(r.projectId, r.conversationId);
        return { conversationId: r.conversationId, draft: projects.draft(r.projectId, r.conversationId) };
      case "conversation.select":
        projects.selectConversation(r.projectId, r.conversationId);
        return { selected: true };
      case "conversation.archive":
        await projects.archiveConversation(r.projectId, r.conversationId);
        return { archived: true };
      case "conversation.archived":
        return projects.archived(r.projectId);
      case "conversation.restore":
        projects.restoreConversation(r.projectId, r.conversationId);
        return { restored: true };
      case "conversation.delete":
        await projects.deleteConversation(r.projectId, r.conversationId);
        return { deleted: true };
      case "chat.message":
        return { accepted: projects.chatMessage(r.projectId, r.conversationId, r.view, r.message) };
      case "chat.draft":
        projects.saveDraft(r.projectId, r.conversationId, r.text);
        return { saved: true };
      case "run.inspect":
        return projects.session(r.projectId).request({ type: "inspectFocusedRun", conversation: r.conversationId });
      case "artifact.read": {
        const content = await projects.session(r.projectId).request({ type: "readArtifact", artifact: r.artifact, conversation: r.conversationId });
        return { ...content, links: projects.artifactLinks(r.projectId, r.conversationId, r.artifact, content.text) };
      }
      case "changes.list": {
        const list = await projects.session(r.projectId).request({ type: "listChanges", conversation: r.conversationId });
        return { listId: projects.registerChanges(r.projectId, list), ...list };
      }
      case "changes.file": {
        const list = projects.changeList(r.projectId, r.listId);
        const change = list.changes[r.index];
        if (!change || !list.base || !list.snapshot) throw new Error("no such change in that list");
        const session = projects.session(r.projectId);
        const side = (s: "base" | "snapshot") => session.request({ type: "readSnapshotFile", runId: list.runId, base: list.base!, snapshot: list.snapshot!, side: s, path: change.path });
        const [before, after] = await Promise.all([side("base"), side("snapshot")]);
        return { path: change.path, status: change.status, before, after };
      }
      case "settings.read":
        return readSettings(this.target(r.projectId));
      case "settings.update": {
        const view = await updateSetting(this.target(r.projectId), r.scope, r.key, r.value);
        await projects.syncConfiguration(r.scope, r.projectId);
        if (r.projectId) projects.publishList(r.projectId);
        return view;
      }
      case "settings.clear": {
        const view = await clearSetting(this.target(r.projectId), r.scope, r.key);
        await projects.syncConfiguration(r.scope, r.projectId);
        return view;
      }
      case "settings.openFile": {
        const t = this.target(r.projectId);
        const files = configFiles({ workspace: t.workspace, configPath: null, env: t.env });
        const file = r.scope === "global" ? files.global : files.project;
        if (!file) throw new Error("no project is open");
        if (!existsSync(file)) {
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, "# agentduo configuration (see README: Configuration)\n");
        }
        await this.o.shell.openPath(file);
        return { opened: file };
      }
      case "team.read": {
        const t = this.target(r.projectId);
        const files = { workspace: t.workspace, env: t.env };
        return teamInfo(filesConfiguration(files).team, identityDirs(t.workspace, t.env), teamMembersSource(files));
      }
      case "team.save": {
        const t = this.target(r.projectId);
        if (!t.workspace && r.scope !== "global") throw new Error("with no project open, only the user config can be changed");
        updateTeam({ workspace: t.workspace, env: t.env, pid: process.pid }, r.scope, r.team);
        // Every live worker the file concerns reads it again (a team run already going keeps the team it started with).
        await projects.syncConfiguration(r.scope, r.projectId);
        const files = { workspace: t.workspace, env: t.env };
        return teamInfo(filesConfiguration(files).team, identityDirs(t.workspace, t.env), teamMembersSource(files));
      }
      case "research.read": {
        const t = this.target(r.projectId);
        return readResearch({ workspace: t.workspace, env: t.env });
      }
      case "research.save":
      case "research.reset": {
        const t = this.target(r.projectId);
        if (!t.workspace && r.scope !== "global") throw new Error("with no project open, only the user config can be changed");
        const o = { workspace: t.workspace, env: t.env, pid: process.pid };
        const info = r.method === "research.save" ? updateResearchMembers(o, r.scope, r.members) : resetResearchMembers(o, r.scope);
        // Every live worker the file concerns reads it again (a research run already going keeps the members it started with).
        await projects.syncConfiguration(r.scope, r.projectId);
        return info;
      }
      case "team.reset": {
        const t = this.target(r.projectId);
        if (!t.workspace && r.scope !== "global") throw new Error("with no project open, only the user config can be changed");
        resetTeam({ workspace: t.workspace, env: t.env, pid: process.pid }, r.scope);
        await projects.syncConfiguration(r.scope, r.projectId);
        const files = { workspace: t.workspace, env: t.env };
        return teamInfo(filesConfiguration(files).team, identityDirs(t.workspace, t.env), teamMembersSource(files));
      }
      case "team.openIdentity":
      case "team.identity.read":
      case "team.identity.write":
      case "team.identity.reset": {
        const t = this.target(r.projectId);
        const team = filesConfiguration({ workspace: t.workspace, env: t.env }).team;
        const dirs = identityDirs(t.workspace, t.env);
        // Only a role, level or member the team has: a name from the renderer never makes a path of its own.
        if (!teamInfo(team, dirs).identities.some((i) => i.kind === r.kind && i.name === r.name)) throw new Error(`the team has no ${r.kind} '${r.name}'`);
        if (!dirs[r.scope]) throw new Error("no project is open");
        if (r.method === "team.identity.read") return readIdentity(team, dirs, r.scope, r.kind, r.name);
        if (r.method === "team.identity.write") {
          writeIdentity(dirs, r.scope, r.kind, r.name, r.text);
          return readIdentity(team, dirs, r.scope, r.kind, r.name);
        }
        if (r.method === "team.identity.reset") {
          resetIdentity(dirs, r.scope, r.kind, r.name);
          return readIdentity(team, dirs, r.scope, r.kind, r.name);
        }
        const file = identityPath(dirs[r.scope]!, r.kind, r.name);
        // A file opened in your editor starts as the text it falls back to, which you then change.
        if (!existsSync(file)) writeIdentity(dirs, r.scope, r.kind, r.name, readIdentity(team, dirs, r.scope, r.kind, r.name).text || builtInIdentity(team, r.kind, r.name));
        await this.o.shell.openPath(file);
        return { opened: file };
      }
      case "team.identity.defaults": {
        const t = this.target(r.projectId);
        const team = filesConfiguration({ workspace: t.workspace, env: t.env }).team;
        const dirs = identityDirs(t.workspace, t.env);
        const problems = teamInfo(team, dirs).errors;
        if (problems.length) throw new Error(`the team's configuration has problems: ${problems[0]}`);
        return { written: writeDefaultIdentities(team, teamMembers(team), dirs).length };
      }
      case "folder.open": {
        let folder: string | null;
        switch (r.folder) {
          case "userData":
            folder = this.o.userData;
            break;
          case "logs":
            folder = this.o.logsDir;
            break;
          case "project":
            folder = r.projectId ? projects.path(r.projectId) : null;
            break;
          case "runs":
            folder = r.projectId ? (await readSettings(this.target(r.projectId))).storage.runsDir : dirname(userConfigPath(this.o.env()));
            break;
        }
        if (!folder) throw new Error("that folder is not known yet");
        mkdirSync(folder, { recursive: true });
        await this.o.shell.openPath(folder);
        return { opened: folder };
      }
      case "cli.status":
        return this.clis(r.projectId);
      case "cli.pick": {
        const bin = await this.o.shell.chooseBinary(r.backend);
        if (!bin) return null;
        await updateSetting(this.target(null), "global", `${r.backend}.bin`, bin);
        await projects.syncConfiguration("global", null);
        return this.clis(null);
      }
      case "doctor.run":
        return projects.session(r.projectId).request({ type: "doctor" });
      case "account.usage":
        if (r.projectId) return projects.session(r.projectId).request({ type: "accountUsage" });
        return readAccountUsage(this.o.env());
      case "diagnostics.collect":
        return { text: await this.diagnostics(r.projectId) };
      case "diagnostics.export": {
        const text = await this.diagnostics(r.projectId);
        const file = await this.o.shell.saveFile(`agentduo-diagnostics-${new Date().toISOString().slice(0, 10)}.txt`);
        if (!file) return null;
        writeFileSync(file, text);
        return { file };
      }
      case "link.open":
        await this.o.shell.openExternal(LINKS[r.link]);
        return { opened: true };
      case "document.open":
        return projects.openDocument(r.projectId, r.conversationId, r.view, r.linkId);
      case "document.openWeb": {
        const page = projects.webPage(r.projectId, r.conversationId, r.view, r.linkId);
        if (!page.ok) return page;
        await this.o.shell.openExternal(page.url);
        return { ok: true, opened: true };
      }
      case "document.openChange":
        return projects.openChange(r.projectId, r.conversationId, r.listId, r.index);
      case "document.follow":
        return projects.documents.follow(r.documentId, r.destination);
      case "document.followWeb": {
        const page = projects.documents.followWeb(r.documentId, r.destination);
        if (!page.ok) return page;
        await this.o.shell.openExternal(page.url);
        return { ok: true, opened: true };
      }
      case "document.base":
        return projects.documents.base(r.documentId, r.base);
      case "document.reload":
        return projects.documents.reload(r.documentId);
      case "document.save":
        return projects.documents.save(r.documentId, r.revision, r.text, r.overwrite);
      case "document.dirty":
        projects.documents.setDirty(r.documentId, r.dirty);
        return { recorded: true };
      case "document.close":
        projects.documents.close(r.documentId);
        return { closed: true };
      case "document.closeResponse":
        return { accepted: this.o.documentCloseResponse?.(r.requestId, r.outcome) ?? false };
      case "update.check":
        return this.o.updates ? this.o.updates.check() : this.o.snapshot().update;
      case "update.install":
        if (!this.o.updates) throw new Error("No update is ready to install.");
        this.o.updates.install();
        return { restarting: true };
    }
  }

  private async diagnostics(projectId: string | null): Promise<string> {
    const snap = this.o.snapshot();
    let config: ConfigurationView | null = null;
    let configError: string | null = null;
    try {
      config = await readSettings(this.target(projectId));
    } catch (e) {
      configError = (e as Error).message;
    }
    const { clis, launcher } = await this.clis(projectId);
    return diagnosticsText({
      versions: snap.versions, platform: snap.platform, arch: process.arch, userData: this.o.userData,
      project: projectId ? this.o.projects.path(projectId) : null, launcher, clis, config, configError, log: this.o.logs.all,
    });
  }
}
