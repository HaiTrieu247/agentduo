// A research run (docs/superpowers/specs/2026-11-20-agentduo-research-design.md): the advisor talks with the user and
// writes the brief, the PI splits the survey and writes the gaps and the plans, the scouts survey and propose ideas,
// the critics (on the other CLI than each piece's author) check every piece, and agentduo keeps the two ledgers and
// looks every source up itself. Everything the user decides comes through the decider (the chat's broker); everything
// an agent says to the user is the advisor's (`research.message`).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { AgentRunner, type CallBudget } from "../agents/runner.js";
import type { SchemaName } from "../agents/schema.js";
import {
  answerText, ledgerAnswer, ledgerClose, ledgerOpen, MAX_OPTIONS, type ClarificationAnswer, type ClarificationQuestion, type ClarificationRequest, type ClarificationResponse,
} from "../clarification/clarification.js";
import { configFromSaved, type ConfigData } from "../config/config.js";
import { Approvals } from "../crew/approvals.js";
import { Interrupted, JobLoop } from "../crew/loop.js";
import { callMember, type CrewHost } from "../crew/member-call.js";
import { digest, type SessionPrompt } from "../crew/parts.js";
import { applyProfiles, followConfiguration } from "../crew/profiles.js";
import type { Activity, ClarificationDecider, EventBus, PermissionDecider } from "../events.js";
import { hasUsage, stretchOf } from "../cli-usage.js";
import type { Attachment } from "../inputs/attachment-types.js";
import { AttachmentStore, attachmentFile } from "../inputs/attachments.js";
import { packageVersion } from "../paths.js";
import { configLimits, describeLimit, reachedLimits, type BudgetUsage } from "../workflow/budget.js";
import { attachmentLines } from "../workflow/prompts.js";
import { slugify } from "../workflow/state.js";
import { gapsDone, ideasChecked, liveIdea, rankable, researchJobKey, researchJobs, surveyDone, toCheck, toFix, type ResearchJob } from "./board.js";
import { addClaims, recheckClaims, refuteMechanical, rewriteMarkers } from "./claims.js";
import { keptIssue, PLAN_PARTS, reviewContext } from "./revisions.js";
import { researchConfigErrors, researchMembers, researchProfile, UNTIL_AGREED, type ResearchMember } from "./config.js";
import { ROLE_IDENTITIES } from "./defaults.js";
import { checkTable, renderDossier } from "./dossier.js";
import { researchIdentities, researchIdentityDirs, type ResearchIdentities } from "./identity.js";
import { ADVISOR_TITLE, countActivity, jobError, jobResult, jobTitle } from "./jobs.js";
import { finalAnswer, processRecord, renderReport, revisionAnswer } from "./report.js";
import type { Cli, Gap, Idea, IdeaPlan, PlanIssue, ResearchBrief, ResearchJobRecord, ResearchPhase, ResearchState, ResearchWaiting, Topic } from "./model.js";
import { RESEARCH_ROLES } from "./config.js";
import { aggregate } from "./ranking.js";
import {
  advisorActions, advisorPrompt, autopiloted, briefSection, critiquePrompt, dossierSection, frozenPlansSection, gapCheckPrompt, gapsPrompt, ideasPrompt, isMilestone, MILESTONES, noveltyPrompt,
  planPrompt, rankedSection, rankingPrompt, searchSection, supportPrompt, surveyPrompt, topicsPrompt, type AdvisorOccasion, type JobFailure, type ResearchParts,
} from "./prompts.js";
import { batchRuns, stoppedAtFixes } from "./experiments/contract.js";
import { awayText, batchLines, envLines, experimentsAnswer, experimentsFacts, verdictsSection } from "./experiments/render.js";
import { paperAnswer, paperFacts, reviewInFacts, reviewInSection, reviewInWords } from "./paper/review.js";
import { approvedSetup, contractContested, Experiments, handoverKey, killRuns, latestSetup, stepLine, thisMachine, type StageHost } from "./experiments/stage.js";
import { latestPaperSetup, PaperStage, reviewInKey } from "./paper/stage.js";
import { ReviewWork } from "./paper/work.js";
import { outOfRounds } from "./rounds.js";
import { addSources, resolveSources } from "./sources.js";
import { approvedBrief, latestBrief, nextSeq, nowIso, ResearchStore } from "./state.js";
import {
  AUTOPILOT, autopilotAnswers, autopilotOption, autopilotSection, autopilotSetup, autopilotText, awaitsServer, formQuestions, guideSystem, KEY_GUIDE, KEY_LOCAL,
  KEY_OFF, keyQuestion, OWNER_AUTOPILOT, parseForm, parseRemote, placeText, RETRY_MINUTES, revisionsQuestion, sshGuide,
} from "./autopilot.js";
import {
  advisorProblems, critiqueProblems, gapCheckProblems, gapsProblems, ideasProblems, noveltyProblems, PITCH_MAX, planProblems, rankingProblems, revisedPlan, supportProblems, surveyProblems,
  topicsProblems, toQuestions, type AdvisorOut, type BriefOut, type CritiqueOut, type GapCheckOut, type GapsOut, type IdeasOut, type NoveltyOut, type PlanOut, type RankingOut,
  type RawQuestion, type SupportOut, type SurveyOut, type TopicsOut,
} from "./turns.js";

export type ResearchOutcome = "done" | "waiting" | "stopped" | "aborted" | "error";

export interface ResearchRunOptions {
  store: ResearchStore;
  state: ResearchState;
  /** The run's configuration, as it started (config.json). */
  cfg: ConfigData;
  workspace: string;
  bus: EventBus;
  /** Who answers the approvals and the advisor's questions; absent when nobody can (the run stops when it needs you). */
  decider?: ClarificationDecider;
  permissions?: PermissionDecider;
  runner?: AgentRunner;
  env?: NodeJS.ProcessEnv;
  /** How agentduo reaches arXiv and Crossref (tests give recorded answers). */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** How often a wait for a run on this machine looks again (ms; tests make it short). */
  pollMs?: number;
  /** How often runs on the autopilot's server are looked at (ms; tests make it short). */
  remotePollMs?: number;
  /** Whether latexmk is on this machine (tests say). */
  latexmk?: (env: NodeJS.ProcessEnv) => boolean;
  /** New experiments start as an older run's did (contract, pilot, full batch): the tests of that flow. Absent: the develop flow. */
  flow?: "contract";
}

type Job = { kind: "advisor"; occasion: AdvisorOccasion } | ResearchJob;

const APPROVE = "approve";
const CHANGE = "change";
/** The option of a gate that ends the run. */
const STOP = "stop";
/** The option of the ideas' question that chooses none of them. */
const NONE = "none";
/** The options of the question about the plans the critic did not pass. */
const ONE_MORE = "one_more";
const UNTIL = "until_agreed";
const LEAVE = "leave";
const DROP = "drop";
const KEEP = "keep";
/** What a message of files alone says. */
const FILES_ALONE = "Look at the attached file(s).";

const jobKey = (job: Job): string => (job.kind === "advisor" ? "advisor::" : researchJobKey(job));
/** Jobs that are not members' calls (the advisor's, agentduo's own): they do not count against max_parallel. */
const OWN_JOB = /^(advisor|resolve|watch|score|server|remote):/;

/** What a run waits for, in a few words ("for your …"). */
export function waitingText(kind: ResearchWaiting["kind"]): string {
  switch (kind) {
    case "questions": return "answers";
    case "dossier": return "signature on the dossier";
    case "ideas": return "choice of ideas";
    case "plans": return "decision on the plans the critic did not pass";
    case "drop_plans": return "confirmation of the plans to drop";
    case "contracts": return "decision on the contracts the checks did not pass";
    case "fixes": return "decision on the experiments the critic still sent back at the fix limit";
    case "develop": return "decision on how development goes on";
    case "brief": return "approval of the brief";
    case "gate": return "decision to go on to the next phase";
    case "run_setup": return "approval of the run setup";
    case "batch": return "approval of a batch of runs";
    case "upload": return "outputs of a batch run elsewhere";
    case "paper_setup": return "approval of the paper setup";
    case "autopilot": return "answers to the autopilot's form";
    case "ssh_key": return "answer about the SSH key to the autopilot's server";
    case "revision": return "decision on the revision plan after the simulated review";
    case "revision_owner": return "answer about who approves the revision plan";
    case "correction": return "decision on correcting an experiment's code after its test results were seen";
  }
}

const RESEARCH_FILES = "The user attached these files to their messages to the team. agentduo keeps a copy of each at the path given, outside " +
  "your folder. The images your CLI can take are also attached to this message as images; read any other file (text, PDF…) at its path. If you " +
  "cannot read a file, say so.";

/** The user's answers to the advisor's questions, as a message of the conversation. */
function answersText(questions: ClarificationQuestion[], answers: ClarificationAnswer[]): string {
  return ["My answers to your questions:", ...questions.map((q) => {
    const a = answers.find((x) => x.questionId === q.id);
    return `- ${q.question} → ${a ? answerText(q, a) : "(no answer)"}`;
  })].join("\n");
}

export class ResearchRun {
  readonly members: ResearchMember[];
  readonly advisor: ResearchMember;
  private identities: ResearchIdentities | null = null;
  private readonly runner: AgentRunner;
  private readonly loop: JobLoop<Job>;
  private readonly approvals: Approvals;
  /** Why nothing more may start in this process: a budget limit reached, or the advisor failing again and again. */
  private budgetReached: string | null = null;
  /** Each plan's own stop (by idea), which its plan and critique calls listen to beside Esc: dropping it ends them at once. */
  private readonly planStops = new Map<string, AbortController>();
  /** A job that failed twice in this process, and whether the advisor's turn about it has started. */
  private failure: { failure: JobFailure; told: boolean } | null = null;
  /** The key of the job whose failures stopped the run (null: none, or a limit stopped it): what the autopilot starts again. */
  private failedKey: string | null = null;
  /** Requests the autopilot answered in this process (their decisions are marked as its own). */
  private readonly autoIds = new Set<string>();
  /** You stopped the run (Esc), as opposed to its process ending: the autopilot then waits for /resume. */
  private stoppedByUser = false;
  private readonly env: NodeJS.ProcessEnv;
  private readonly experiments: Experiments;
  private readonly paper: PaperStage;
  /** The work a simulated review's revision plan approved, beyond text (phase 3). */
  private readonly work: ReviewWork;

  constructor(private readonly o: ResearchRunOptions) {
    this.env = o.env ?? process.env;
    this.members = researchMembers(o.cfg.research, o.cfg.team.levels);
    // The models, efforts and args the run took from a configuration since it started (followConfig).
    applyProfiles(this.members, o.state);
    this.advisor = this.members.find((m) => m.role === "advisor")!;
    this.runner = o.runner ?? new AgentRunner(o.cfg, o.workspace, join(o.store.dir, "logs"), o.bus, { permissions: o.permissions, runsDir: o.store.runsDir });
    this.loop = new JobLoop<Job>({
      key: jobKey,
      member: (job) => (job.kind === "advisor" ? this.advisor.name : "member" in job ? String(job.member) : null),
      busy: (member, job) => o.bus.emit({ type: "research.member", member, state: "busy", job: job.kind, unit: "unit" in job ? String(job.unit) : null }),
      idle: (member) => o.bus.emit({ type: "research.member", member, state: "idle", job: null, unit: null }),
      failed: (job, member, e, n) => this.jobFailed(job, member, e, n),
    });
    this.approvals = new Approvals({ bus: o.bus, decider: o.decider, wake: () => this.loop.wake(), auto: (request) => this.autoAnswer(request) });
    const host = this.stageHost();
    this.experiments = new Experiments(host);
    this.paper = new PaperStage(host, o.latexmk ? { latexmk: o.latexmk } : {});
    this.work = new ReviewWork(host, this.experiments);
  }

  /** What phases 2 and 3 get of the run. */
  private stageHost(): StageHost {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const run = this;
    return {
      get state() {
        return run.state;
      },
      cfg: this.o.cfg, members: this.members, workspace: this.o.workspace, storeDir: this.o.store.dir, bus: this.o.bus, env: this.env, pollMs: this.o.pollMs ?? 1000,
      remotePollMs: this.o.remotePollMs ?? 60_000, flow: this.o.flow ?? "develop",
      get signal() {
        return run.loop.signal;
      },
      call: (m, kind, schemaName, build, o) => this.call(m, kind, schemaName, build, o),
      parts: (m) => this.parts(m),
      save: () => this.save(),
      ask: (kind, question, subject) => this.ask(kind, question, subject),
      userWords: (text) => this.userWords(text),
      say: (text) => this.say(text),
      warn: (text) => {
        this.state.warnings.push(text);
        this.o.bus.emit({ type: "warning", text });
      },
      writeDossierFile: (path, content) => this.writeDossierFile(path, content),
      moveDossierFolder: (from, to) => this.moveDossierFolder(from, to),
      refreshReport: () => this.writeReportFile(),
      busy: (member) => this.loop.busy.has(member),
      halt: (reason) => {
        this.budgetReached = reason;
        this.holdAutopilot(reason);
      },
      hold: (reason) => this.holdAutopilot(reason),
      keyRefuted: (problem) => this.keyRefuted(problem),
      autopilotLine: (text) => this.autopilotLine(text),
    };
  }

  /**
   * A new research run in `runsDir` for the user's `request`: its state, the configuration and the identities it keeps.
   * `attachments` (kept elsewhere in `runsDir`, a conversation's) go with the request: the run keeps copies of its own.
   */
  static create(o: Omit<ResearchRunOptions, "store" | "state"> & { runsDir: string; request: string; attachments?: Attachment[]; conversationId?: string }): ResearchRun {
    const { store, state } = ResearchStore.create(o.runsDir, o.request);
    if (o.conversationId) state.conversationId = o.conversationId;
    state.members = researchMembers(o.cfg.research, o.cfg.team.levels).map((m) => ({ name: m.name, role: m.role, cli: m.backend, model: m.model }));
    if (o.attachments?.length) {
      const files = new AttachmentStore(o.runsDir, store.dir);
      try {
        state.messages[0]!.attachments = o.attachments.map((a) => files.adopt(a));
      } catch (e) {
        // No run is left behind for /resume to find: the request was not taken.
        rmSync(store.dir, { recursive: true, force: true });
        throw e;
      }
    }
    store.save(state);
    store.writeJson("config.json", o.cfg);
    return new ResearchRun({ ...o, store, state });
  }

  /** A research run of `runsDir` again (by id, or "latest"), with the configuration it started with. */
  static resume(o: Omit<ResearchRunOptions, "store" | "state" | "cfg"> & { runsDir: string; id: string; cfg?: ConfigData }): ResearchRun {
    const store = ResearchStore.open(o.runsDir, o.id);
    const state = store.load();
    const cfg = o.cfg ?? configFromSaved(store.readJson("config.json"));
    return new ResearchRun({ ...o, store, state, cfg });
  }

  get state(): ResearchState {
    return this.o.state;
  }

  get store(): ResearchStore {
    return this.o.store;
  }

  get id(): string {
    return this.state.id;
  }

  private get interactive(): boolean {
    return !!this.o.decider;
  }

  // ------------------------------------------------------------------ the user's side

  /** A message from the user, for the advisor, whatever the team is doing; its files are copied into the run first. */
  message(text: string, attachments: Attachment[] = []): void {
    const trimmed = text.trim() || (attachments.length ? FILES_ALONE : "");
    if (!trimmed) return;
    const files = new AttachmentStore(this.o.store.runsDir, this.o.store.dir);
    const copies = attachments.map((a) => files.adopt(a));
    this.userWords(trimmed, copies);
    this.save();
    this.loop.wake();
  }

  /** Esc (`byUser`), or its process ending: the running calls stop; the run returns "stopped" and a later run continues it. */
  stop(byUser = false): void {
    if (byUser) this.stoppedByUser = true;
    this.loop.stop();
  }

  /**
   * /research autopilot on|off. Off: every later stop is asked of you again. On: the autopilot it had drives again (what
   * waits for you now is asked again, and it answers), or its form is asked first. Returns what happened, in a line.
   */
  autopilot(on: boolean): string {
    const s = this.state;
    const ap = s.autopilot;
    if (s.phase === "DONE" || s.phase === "ABORTED") return `Research run ${s.id} is over: the autopilot has nothing to drive.`;
    if (!on) {
      if (!ap?.on) return "The autopilot is off: the run asks you at each step.";
      ap.on = false;
      // The SSH key to its server is asked no more: the run asks you where each batch runs.
      this.closeRequest((w) => w.kind === "ssh_key");
      s.decisions.push({ kind: "autopilot", at: nowIso(), text: "turned the autopilot off" });
      this.save();
      this.loop.wake();
      return "Autopilot off: the run asks you again at each step.";
    }
    if (s.stage === 1) return "The autopilot starts at the gate to the experiments: choose “Autopilot to the paper” there.";
    // What waits for you now is asked again after the form, or at once, and the autopilot answers it.
    if (ap) {
      Object.assign(ap, { on: true, held: null, retries: 0 });
      s.decisions.push({ kind: "autopilot", at: nowIso(), text: `turned the autopilot on again: ${autopilotText(ap)}` });
      this.closeRequest((w) => w.kind !== "upload" && w.kind !== "autopilot" && w.kind !== "ssh_key");
      this.save();
      this.loop.wake();
      // A server it has not logged in to yet: the SSH key question first (asked as the run goes on).
      const waits = awaitsServer(s) && ap.remote ? ` It first asks whether your SSH key logs in to ${ap.remote.host}.` : "";
      return `Autopilot on again: ${autopilotText(ap)}.${waits} /research autopilot off hands the decisions back to you.`;
    }
    if (s.waiting?.kind !== "autopilot") {
      this.closeRequest(() => true);
      this.askForm(null);
    }
    this.loop.wake();
    return "The autopilot's form is asked: where the runs go, their hours, the budget and the paper.";
  }

  /** Ends the run for good: its runs on this machine are stopped too. */
  abortRun(): void {
    this.experiments.abort();
    this.save();
    this.loop.abortRun();
  }

  /**
   * /research continue: a run that ended at a gate (or ended phase 1 before phases 2 and 3 existed) asks the gate again.
   * Returns why it cannot, or null (a run not over simply goes on).
   */
  continueStage(): string | null {
    const s = this.state;
    if (s.phase === "ABORTED") return "it was aborted";
    if (s.phase !== "DONE") return null;
    // Experiments the critic still sent back at the fix limit: you are asked again whether their engineers go on fixing
    // them, also once the paper is written (the next paper is written after them, the earlier one set aside).
    if (this.experiments.fixable()) {
      if (this.experiments.revisable()) this.experiments.reopenContested();
      this.experiments.reopenFixes();
      this.setPhase("EXPERIMENTS");
      this.save();
      return null;
    }
    // Its paper written: the gate to the paper is asked again, for a new paper (the one written is set aside when it
    // starts, and you approve its setup again or ask the advisor to change it: anonymous authors, a venue's template…).
    if (s.stage === 3) {
      if (!this.gateable(2)) return "none of its experiments has a verdict, or its dossier is no longer in your folder";
      this.paper.reopen();
      this.setPhase("EXPERIMENTS");
      this.save();
      return null;
    }
    const from = s.stage;
    // Plans the critic did not pass: you are asked again whether to revise them, then the gate (when a plan is frozen).
    if (from === 1 && this.revisable()) {
      for (const p of s.plans) if (p.status === "contested") delete p.asked;
      this.setPhase("PLAN");
      this.save();
      return null;
    }
    // Contracts the checks did not pass: you are asked again whether to revise them; the experiments' end and the gate come after.
    if (from === 2 && this.experiments.revisable()) {
      this.experiments.reopenContested();
      this.setPhase("EXPERIMENTS");
      this.save();
      return null;
    }
    if (!this.gateable(from)) {
      return from === 1 ? "no plan of it was frozen, or its dossier is no longer in your folder" : "none of its experiments has a verdict, or its dossier is no longer in your folder";
    }
    this.setPhase(from === 1 ? "DOSSIER" : "EXPERIMENTS");
    this.save();
    return null;
  }

  /**
   * The configuration in force (`cfg`: Settings, the files) for the members: each takes its model, effort and args from
   * it from its next call on, while the run keeps who plays which role on which CLI (crew/profiles.ts). Once per
   * configuration; returns what to tell the user, or null.
   */
  followConfig(cfg: ConfigData): string | null {
    if (researchConfigErrors(cfg.research, cfg.team.levels).length) return null;
    const s = this.state;
    const { text, changed } = followConfiguration(this.members, researchMembers(cfg.research, cfg.team.levels), s, "This research run");
    if (!changed) return null;
    for (const info of s.members) {
      const m = this.members.find((x) => x.name === info.name);
      if (m) info.model = m.model;
    }
    this.save();
    return text;
  }

  /** A reached budget limit raised by one more allowance (the user decided to go on). */
  raiseBudget(): string[] {
    const budget = this.state.budget;
    if (!budget) {
      const compute = this.experiments.raiseCompute();
      if (compute) this.save();
      return compute ? [compute] : [];
    }
    const used = this.used();
    const allowance = configLimits(this.o.cfg);
    const changes: string[] = [];
    for (const key of reachedLimits(budget, used)) {
      const add = allowance[key];
      budget.limits[key] = add === null ? null : Math.ceil((used[key] + add) * (key === "cost" ? 100 : 1)) / (key === "cost" ? 100 : 1);
      changes.push(add === null ? `${key}: no limit` : `${key} limit raised to ${budget.limits[key]}`);
    }
    const compute = this.experiments.raiseCompute();
    if (compute) changes.push(compute);
    this.save();
    return changes;
  }

  // ------------------------------------------------------------------ the loop

  async run(): Promise<ResearchOutcome> {
    this.prepareIdentities();
    // You went on (/resume, a raised limit): an autopilot that handed the run back to you drives again.
    const ap = this.state.autopilot;
    if (ap?.on && ap.held) {
      Object.assign(ap, { held: null, retries: 0 });
      this.save();
    }
    // A job a process left running when it ended (a closed window, a crash) stopped with it.
    const left = this.state.jobs.filter((job) => job.state === "running");
    for (const job of left) Object.assign(job, { state: "stopped", endedAt: this.state.updatedAt, error: "agentduo stopped while it ran" });
    // A run that stopped because no scout could search tries again: something may have changed outside it.
    if (this.state.blocked?.reason === "search") {
      this.state.blocked = null;
      for (const [name, v] of Object.entries(this.state.searchable)) if (v === "no") delete this.state.searchable[name];
      this.state.searchNotes = {};
      this.save();
    }
    this.o.bus.emit({
      type: "research.started", runId: this.id, request: this.state.request, runDir: this.o.store.dir,
      members: this.members.map((m) => ({ name: m.name, role: m.role, backend: m.backend })),
      ...(autopiloted(this.state) ? { autopilot: true } : {}),
    });
    this.o.bus.emit({ type: "research.phase", runId: this.id, phase: this.state.phase });
    for (const job of left) this.o.bus.emit({ type: "research.job", runId: this.id, job: structuredClone(job) });
    try {
      for (;;) {
        if (this.loop.aborting) {
          await this.loop.settle();
          return this.finish("aborted");
        }
        if (this.state.phase === "DONE") return this.finish("done");
        if (this.loop.stopping) {
          await this.loop.settle();
          return this.finish("stopped");
        }
        if (await this.advance()) continue;
        this.schedule();
        if (!this.loop.running.size) {
          if (this.budgetReached && this.state.written && !this.state.report) {
            // Signed, but nothing more may run: the report is agentduo's numbers alone.
            this.writeReport(null, `the run stopped before it: ${this.budgetReached}`);
            this.save();
            continue;
          }
          if (this.budgetReached) {
            // A job that failed twice: the autopilot starts it again after a while, a few times; a limit it never raises.
            if (await this.autoRetry()) continue;
            this.holdAutopilot(this.budgetReached);
            this.o.bus.emit({ type: "warning", text: `The research run stopped: ${this.budgetReached}. /resume goes on${this.state.budget && reachedLimits(this.state.budget, this.used()).length ? " (and raises the limit)" : ""}.` });
            return this.finish("waiting");
          }
          if (this.experiments.heldByCompute()) {
            this.holdAutopilot(this.experiments.computeStop()!);
            this.o.bus.emit({ type: "warning", text: `The research run stopped: ${this.experiments.computeStop()}. /resume goes on (and raises the limit).` });
            return this.finish("waiting");
          }
          const confirm = this.experiments.heldByConfirm();
          if (confirm) {
            this.o.bus.emit({ type: "warning", text: `The research run stopped: ${confirm}. /resume looks again.` });
            return this.finish("waiting");
          }
          if (this.state.blocked?.told) {
            this.o.bus.emit({ type: "warning", text: "The research run stopped: no scout could search the web. /resume tries again." });
            return this.finish("waiting");
          }
          if (!this.interactive || this.approvals.allDeferred(this.state.waiting ? [this.state.waiting.requestId] : [])) return this.finish("waiting");
        }
        await this.loop.nextWake();
      }
    } catch (e) {
      this.loop.abortCalls();
      await this.loop.settle();
      if (e instanceof Interrupted) return this.finish("stopped");
      const message = (e as Error).stack ?? String(e);
      this.o.bus.emit({ type: "warning", text: `The research run failed: ${message}` });
      this.state.warnings.push(message.split("\n")[0]!);
      return this.finish("error");
    }
  }

  private finish(outcome: ResearchOutcome): ResearchOutcome {
    if (outcome === "aborted") this.setPhase("ABORTED");
    // Esc stops the autopilot too: the run goes on at /resume, not by itself when agentduo opens again.
    if (outcome === "stopped" && this.stoppedByUser) this.holdAutopilot("you stopped it (Esc)");
    this.stoppedByUser = false;
    // What it used since it last stopped (a phase ends at its gate); the mark moves on whether or not the summary is shown.
    const used = this.state.usage.byCli ?? {};
    const stretch = stretchOf(used, this.state.usageMark);
    this.state.usageMark = structuredClone(used);
    this.save();
    this.o.bus.emit({
      type: "research.finished", runId: this.id, phase: this.state.phase, outcome, summary: this.state.summary, dossier: this.state.written?.dir ?? null,
      ...(this.state.autopilot?.on ? { autopilot: true } : {}),
    });
    if (this.o.cfg.display?.usage_summary && hasUsage(stretch.usage)) this.o.bus.emit({ type: "usage.summary", of: "research", id: this.id, ...stretch });
    this.loop.reset();
    return outcome;
  }

  private save(): void {
    this.o.store.save(this.state);
  }

  private setPhase(phase: ResearchPhase): void {
    if (this.state.phase === phase) return;
    this.state.phase = phase;
    this.state.phases.push({ phase, at: nowIso() });
    this.o.bus.emit({ type: "research.phase", runId: this.id, phase });
  }

  private ledger(): void {
    this.o.bus.emit({ type: "research.ledger", runId: this.id, counts: checkTable(this.state) });
  }

  private member(name: string): ResearchMember {
    const m = this.members.find((x) => x.name === name);
    if (!m) throw new Error(`no member '${name}' in this research team`);
    return m;
  }

  private prepareIdentities(): void {
    if (this.identities) return;
    try {
      this.identities = this.o.store.readJson<ResearchIdentities>("identities.json");
      // A run saved before a role existed (the engineer) takes that role's identity as it is now, once.
      const missing = RESEARCH_ROLES.filter((r) => !this.identities!.roles[r]);
      if (missing.length) {
        const now = researchIdentities(researchIdentityDirs(this.o.workspace, this.env));
        for (const r of missing) this.identities.roles[r] = now.roles[r] ?? { text: ROLE_IDENTITIES[r], source: "default" };
        this.o.store.writeJson("identities.json", this.identities);
      }
    } catch {
      this.identities = researchIdentities(researchIdentityDirs(this.o.workspace, this.env));
      this.o.store.writeJson("identities.json", this.identities);
    }
  }

  // ------------------------------------------------------------------ deterministic steps

  /** One step agentduo takes by itself (an approval to ask, a phase change); true when it took one. */
  private async advance(): Promise<boolean> {
    const s = this.state;
    if (s.stage >= 2) return this.advanceLater();
    const b = latestBrief(s);
    if (b && !b.declined && b.version !== s.approvedBrief && !s.waiting && !this.loop.busy.has(this.advisor.name)) return this.ask("brief");
    if (s.approvedBrief === null) return false;
    // A statement whose pointers agentduo's own check refutes (a source that does not exist, another work) is unsupported
    // without a critic: its author gets its turn to fix it.
    if (refuteMechanical(s.claims, s.sources)) {
      this.save();
      this.ledger();
      return true;
    }
    const brief = approvedBrief(s)!;
    const scouts = this.members.filter((m) => m.role === "scout");
    if (!s.blocked && !brief.seeds_only && s.topics.some((t) => t.status === "open") && scouts.every((m) => s.searchable[m.name] === "no")) {
      s.blocked = { reason: "search", told: false };
      this.save();
      return true;
    }
    if (s.phase === "SURVEY" && surveyDone(s) && !this.loop.running.size) {
      this.refreshDossier();
      this.setPhase("GAPS");
      this.save();
      return true;
    }
    if (s.phase === "GAPS") return this.advanceGaps();
    if (s.phase === "IDEAS") return this.advanceIdeas();
    if (s.phase === "PLAN" && s.plans.length && s.plans.every((x) => x.status !== "drafting") && !this.loop.running.size) {
      // A plan the critic did not pass: you decide whether the PI revises it (a version more, or until the critic agrees).
      if (this.contestedToAsk().length) return s.waiting ? false : this.askPlans();
      // A signed dossier (/research continue): your folder gets the revised plans, then the gate or the end.
      if (s.written) return this.revisedSigned();
      this.refreshDossier();
      this.setPhase("DOSSIER");
      this.save();
      return true;
    }
    if (s.phase === "DOSSIER" && s.sourcesRetried && s.summary !== null && !s.waiting && !s.written && !this.loop.running.size) return this.ask("dossier");
    // Signed and reported: the gate to the experiments, when a plan is frozen and the dossier is in your folder; else done.
    if (s.phase === "DOSSIER" && s.written && s.report && !s.waiting && !this.loop.running.size) return this.gateOrDone(1);
    return false;
  }

  /** Phases 2 and 3: their own steps, then the phase's end (its last answer), then the gate to the next one, or done. */
  private advanceLater(): boolean {
    const s = this.state;
    const advisorBusy = this.loop.busy.has(this.advisor.name);
    // While the autopilot waits for its server (your SSH key, then the check), phase 2 asks and proposes nothing: what
    // would be asked now is the autopilot's to answer once agentduo has logged in.
    if (awaitsServer(s)) return false;
    if (s.stage === 2) {
      if (this.experiments.advance(advisorBusy)) return true;
      if (this.loop.running.size) return false;
      if (this.experiments.finish()) {
        this.save();
        return true;
      }
      return s.answered.includes(2) && s.told.includes("phase 2") && !s.waiting ? this.gateOrDone(2) : false;
    }
    // A simulated review's approved work: its items start, the experiments it reopened or added take phase 2's steps, and
    // each item's outcome is recorded once its work ended (the rewrite starts after the last).
    if (this.work.active()) {
      if (this.work.start()) return true;
      if (this.experiments.advance(advisorBusy)) return true;
      if (this.work.settle(new Set(this.loop.running.keys()))) return true;
    }
    // Your words not yet read by the advisor (at the gate, or on the setup) may change the paper setup: it is asked after them.
    const unread = s.messages.length > s.advisorSeen && s.messages.at(-1)!.from === "user";
    if (this.paper.advance(advisorBusy || unread)) return true;
    if (!this.loop.running.size && this.paper.finish()) {
      this.save();
      return true;
    }
    // Done once the advisor told you (or agentduo, when its turn failed).
    if (s.answered.includes(3) && s.told.includes("phase 3")) {
      this.setPhase("DONE");
      this.save();
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ the gates between the phases

  /** What may go on after phase `from`: the frozen plans (1), the experiments with a verdict (2); empty when the dossier is gone. */
  private gateChoices(from: 1 | 2): Array<{ id: string; label: string; description: string }> {
    const s = this.state;
    if (!s.written || !existsSync(join(this.o.workspace, s.written.dir))) return [];
    const title = (id: string) => s.ideas.find((i) => i.id === id)?.title ?? "";
    if (from === 1) {
      return s.plans.filter((p) => p.status === "frozen").map((p) => ({
        id: p.idea, label: `${p.idea} · ${title(p.idea)}`.slice(0, 200), description: `Its plan was frozen at version ${p.frozen!.version}: test it`.slice(0, 1000),
      }));
    }
    // Which of the brief's comparisons each experiment answers: leaving it out leaves them open in the paper.
    const answers = (idea: string) => (s.evidence?.at(-1)?.entries ?? []).filter((x) => x.status === "answered" && x.experiments.includes(idea)).map((x) => x.comparison);
    return s.experiments.filter((e) => e.verdict).map((e) => ({
      id: e.idea, label: `${e.idea} · ${e.verdict!.result}${e.verdict!.pilot ? " (on the pilot)" : ""}`.slice(0, 200),
      description: `${title(e.idea)}${answers(e.idea).length ? ` (answers ${answers(e.idea).join(", ")})` : ""}${e.verdict!.reasons[0] ? ` — ${e.verdict!.reasons[0]}` : ""}`.slice(0, 1000),
    }));
  }

  private gateable(from: 1 | 2): boolean {
    return this.gateChoices(from).length > 0;
  }

  /** Asks the gate after phase `from`, unless you already went on through it; with nothing to go on with, the run is done. */
  private gateOrDone(from: 1 | 2): boolean {
    const s = this.state;
    // Phase 2 reopened after its gate (/research continue): the gate to the paper is asked again.
    const last = s.gates.slice(from === 2 ? s.reopenedAfter ?? 0 : 0).filter((g) => g.from === from).at(-1);
    if (last?.go) return false;
    if (this.gateable(from)) {
      // At the gate to the experiments you also choose who answers what comes after it: you, or the autopilot.
      const choices = this.gateChoices(from).slice(0, from === 1 ? 4 : 5);
      // A paper already written (/research continue): the new one is written beside it, and its setup is asked again.
      const again = from === 2 && !!s.paper;
      const decision: ClarificationQuestion = {
        id: "decision", header: "Next phase", multiSelect: true,
        question: from === 1
          ? "Go on to the experiments? Choose the frozen plans to test: each gets a contract and an evaluator fixed before any result, code, and batches of " +
            "runs you approve one by one, on this machine or elsewhere. Or stop here: the dossier stays as it is, and /research continue asks again."
          : again
            ? "Write the paper again? Choose the results it reports: the paper written so far moves to a folder of its own in the dossier (paper-1/, " +
              "paper-2/…), and you approve the paper setup again before the PI writes, or ask the advisor to change it (anonymous authors, a venue's " +
              "template, a page limit, the language). Or stop here: the paper stays as it is, and /research continue asks again."
            : "Go on to the paper? Choose the results it reports (a refuted result is a result too): the PI writes it in LaTeX from the ledgers, and a critic on " +
              "the other CLI reviews each version. Or stop here: the experiments stay as they are, and /research continue asks again.",
        options: [
          ...choices, ...(from === 1 ? [autopilotOption()] : []),
          { id: STOP, label: "Stop here", description: from === 1 ? "The run ends with the dossier" : again ? "The paper written so far stays as it is" : "The run ends with the experiments" },
        ],
      };
      this.ask("gate", decision, String(from + 1));
      return true;
    }
    this.setPhase("DONE");
    this.save();
    return true;
  }

  private gateDecided(from: 1 | 2, ids: string[], words: string | null): void {
    const s = this.state;
    const allowed = new Set(this.gateChoices(from).map((c) => c.id));
    const autopilot = from === 1 && ids.includes(AUTOPILOT) && !ids.includes(STOP);
    const chosen = ids.filter((id) => id !== STOP && allowed.has(id));
    // The autopilot alone goes on with every frozen plan.
    const ideas = autopilot && !chosen.length ? [...allowed] : chosen;
    const go = ideas.length > 0 && !ids.includes(STOP);
    s.gates.push({ from, at: nowIso(), go, ideas: go ? ideas : [] });
    const next = from === 1 ? "the experiments" : "the paper";
    // A paper written before (phase 2 reopened, or the paper itself): set aside, beside the one this gate starts, whose
    // setup you approve again (or ask the advisor to change).
    const aside = go && from === 2 && s.paper ? ` (the earlier paper moved to ${this.paper.setAside()}/)` : "";
    s.decisions.push({ kind: "gate", at: nowIso(), text: go ? `went on to ${next} with ${ideas.join(", ")}${autopilot ? ", the autopilot driving" : ""}${aside}${words ? `: ${words}` : ""}` : `stopped before ${next}${words ? `: ${words}` : ""}` });
    if (!go) {
      this.setPhase("DONE");
      return;
    }
    if (words) this.userWords(`(going on to ${next}) ${words}`);
    if (from === 1) {
      this.experiments.start(ideas);
      this.setPhase("EXPERIMENTS");
      if (autopilot) this.askForm(null);
    } else {
      this.paper.start(ideas);
      this.setPhase("PAPER");
    }
  }

  // ------------------------------------------------------------------ the plans the critic did not pass

  /** Contested plans of a signed run whose dossier is still in your folder, before any gate let it go on: /research continue revises them. */
  private revisable(): boolean {
    const s = this.state;
    return s.stage === 1 && s.plans.some((p) => p.status === "contested") && !!s.written && existsSync(join(this.o.workspace, s.written.dir)) &&
      !s.gates.some((g) => g.from === 1 && g.go);
  }

  /** The contested plans you were not asked about at their latest version. */
  private contestedToAsk(): IdeaPlan[] {
    return this.state.plans.filter((p) => p.status === "contested" && p.asked !== p.versions.length);
  }

  /**
   * Asks what becomes of the contested plans: one more version, versions until the critic agrees (`research/rounds.ts`
   * ends them once they stop improving), or left contested; with several, which of them. The plans asked about are the
   * request's subject, so the answer applies to them whatever happens in between.
   */
  private askPlans(): boolean {
    const s = this.state;
    const plans = this.contestedToAsk().slice(0, MAX_OPTIONS);
    const blocking = this.o.cfg.quality_gates.blocking_severities;
    const title = (id: string) => s.ideas.find((i) => i.id === id)?.title ?? "";
    const open = (p: IdeaPlan) => (p.critiques.at(-1)?.issues ?? []).filter((x) => blocking.includes(x.severity));
    const state = (p: IdeaPlan) => `version ${p.versions.length}, ${open(p).length} blocking issue(s) open: ${open(p).map((x) => `${x.id} ${x.issue}`).join("; ")}`;
    const one = plans.length === 1 ? plans[0]! : null;
    const names = plans.map((p) => p.idea);
    const named = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    const after = s.written ? "the gate to the experiments" : "the dossier";
    const rounds: ClarificationQuestion = {
      id: "rounds", header: "Plans", multiSelect: false,
      question: (one
        ? `The critic did not pass the plan of ${one.idea} (${title(one.idea)}) at ${state(one)}.`.slice(0, 700)
        : `The critic did not pass the plans of ${named}.`) +
        ` Revise ${one ? "it" : "them"} before ${after}? Each new version answers the last critique and the critic checks it again; only a frozen plan can go on to the experiments.`,
      options: [
        { id: ONE_MORE, label: "One more version", description: "The PI writes one more version; still blocked, you are asked again" },
        { id: UNTIL, label: "Until agreed", description: "Versions go on until the critic passes one, or stop once two in a row leave no fewer blocking issues" },
        { id: LEAVE, label: "Leave contested", description: s.written ? "The run goes on with the frozen plans, if any" : "The dossier records them as contested" },
      ],
    };
    const which: ClarificationQuestion | null = one ? null : {
      id: "which", header: "Which plans", multiSelect: true, question: "Which of them should the PI revise?",
      options: plans.map((p) => ({ id: p.idea, label: `${p.idea} · ${title(p.idea)}`.slice(0, 200), description: state(p).slice(0, 1000) })),
    };
    return this.ask("plans", which ? [rounds, which] : rounds, names.join(","));
  }

  /** Your answer about the contested plans: the chosen ones go back to the PI with the versions you allowed, the rest stay contested. */
  private plansDecided(answers: ClarificationAnswer[], subject: string | undefined): void {
    const s = this.state;
    const asked = (subject ?? "").split(",").map((id) => s.plans.find((p) => p.idea === id && p.status === "contested")).filter((p): p is IdeaPlan => !!p);
    const rounds = answers.find((a) => a.questionId === "rounds");
    const which = answers.find((a) => a.questionId === "which");
    const words = rounds?.otherText?.trim() || null;
    const ids = rounds?.optionIds ?? [];
    // Your own words alone ask for one more version, with them.
    const mode = ids.includes(UNTIL) ? "until" : ids.includes(ONE_MORE) || (words && !ids.includes(LEAVE)) ? "one" : "leave";
    const picked = mode === "leave" ? [] : which ? asked.filter((p) => which.optionIds.includes(p.idea)) : asked;
    for (const p of asked) p.asked = p.versions.length;
    for (const p of picked) {
      p.status = "drafting";
      p.allowed = mode === "until" ? UNTIL_AGREED : p.versions.length + 1;
      p.note = words;
    }
    const left = asked.filter((p) => !picked.includes(p)).map((p) => p.idea);
    const text = [
      picked.length ? `sent ${picked.map((p) => p.idea).join(", ")} back to the PI ${mode === "until" ? "until the critic agrees" : "for one more version"}` : "",
      left.length ? `left ${left.join(", ")} contested` : "",
    ].filter(Boolean).join("; ");
    s.decisions.push({ kind: "plans", at: nowIso(), text: `${text}${words ? `: ${words}` : ""}` });
  }

  /** The stop of a plan's calls (`planStops`); one you dropped stays stopped. */
  private planStop(idea: string): AbortController {
    let stop = this.planStops.get(idea);
    if (!stop) this.planStops.set(idea, (stop = new AbortController()));
    return stop;
  }

  /**
   * The advisor took drop_plans on your words: you are asked to confirm, by idea, before anything stops (the advisor
   * never decides it). A question about contested plans waiting now is closed: it is asked again of the ones left.
   */
  private askDrop(ideas: string[]): void {
    const s = this.state;
    const title = (id: string) => s.ideas.find((i) => i.id === id)?.title ?? "";
    const line = (id: string) => {
      const p = s.plans.find((x) => x.idea === id)!;
      return `${id} (${title(id)}): ${p.status}, ${p.versions.length} version(s)`.slice(0, 300);
    };
    const kept = s.plans.filter((p) => !ideas.includes(p.idea) && p.status !== "dropped").map((p) => `${p.idea} (${p.status})`);
    this.closeRequest((w) => w.kind === "plans");
    this.ask("drop_plans", {
      id: "drop", header: "Drop plans", multiSelect: false,
      question: `Stop planning ${ideas.length === 1 ? "this idea" : `these ${ideas.length} ideas`}? ${ideas.map(line).join("; ")}. ` +
        "Their work running now stops at once; they are planned no further, stay in the dossier as dropped, and go on to no experiment." +
        (kept.length ? ` Kept: ${kept.join(", ")}.` : " No plan is left."),
      options: [
        { id: DROP, label: "Drop them", description: "Stop their planning now" },
        { id: KEEP, label: "Keep planning", description: "Nothing changes; your words, if any, go to the advisor" },
      ],
    }, ideas.join(","));
  }

  /** Your answer: the plans asked about that are still open are dropped, and their calls running now end. */
  private dropDecided(a: ClarificationAnswer, subject: string | undefined): void {
    const s = this.state;
    const words = a.otherText?.trim() || null;
    const asked = (subject ?? "").split(",").filter(Boolean);
    if (!a.optionIds.includes(DROP)) {
      s.decisions.push({ kind: "drop_plans", at: nowIso(), text: `kept planning ${asked.join(", ")}${words ? `: ${words}` : ""}` });
      if (words) this.userWords(`(about dropping plans) ${words}`);
      return;
    }
    const dropped = asked.map((id) => s.plans.find((p) => p.idea === id && (p.status === "drafting" || p.status === "contested"))).filter((p): p is IdeaPlan => !!p);
    for (const p of dropped) {
      p.status = "dropped";
      p.dropped = { version: p.versions.length, at: nowIso() };
      p.note = null;
      this.planStop(p.idea).abort();
    }
    s.decisions.push({ kind: "drop_plans", at: nowIso(), text: `dropped the plans of ${dropped.map((p) => p.idea).join(", ") || "none (none was open still)"}${words ? `: ${words}` : ""}` });
    if (words) this.userWords(`(dropping plans) ${words}`);
  }

  /**
   * The contested plans of a signed run were revised or left (/research continue): the dossier in your folder gets the
   * files that changed (a file you changed since the run wrote it is left as you made it, and only the run's copy is
   * updated), REPORT.md its new numbers, and the chat where the plans stand; then the gate, or the end.
   */
  private revisedSigned(): boolean {
    const s = this.state;
    const w = s.written!;
    const files = renderDossier(s, { shortlist: this.o.cfg.research.limits.shortlist });
    const yours: string[] = [];
    let changed = false;
    for (const [path, text] of Object.entries(files)) {
      const was = w.files.find((f) => f.path === path);
      if (was?.digest === digest(text)) continue;
      changed = true;
      const abs = join(this.o.workspace, w.dir, ...path.split("/"));
      if (was && existsSync(abs) && digest(readFileSync(abs, "utf8")) !== was.digest) {
        yours.push(path);
        this.o.store.writeDossier({ [path]: text });
      } else this.writeDossierFile(path, text);
    }
    if (changed) this.writeReportFile();
    if (yours.length) {
      const text = `${yours.join(", ")} changed in ${w.dir} since the run wrote ${yours.length === 1 ? "it" : "them"}: left as you made ${yours.length === 1 ? "it" : "them"}; ` +
        `the run's own dossier has the revised plans.`;
      s.warnings.push(text);
      this.o.bus.emit({ type: "warning", text });
    }
    this.say(revisionAnswer(s, changed));
    this.setPhase("DOSSIER");
    this.save();
    return true;
  }

  /** An unclear gap is surveyed again, then checked again; a finished gap map opens the ideas. */
  private advanceGaps(): boolean {
    const s = this.state;
    for (const g of s.gaps) {
      if (g.check?.verdict !== "unclear") continue;
      if (!g.resurveyed) {
        const scout = this.otherScout("") ?? this.members.find((m) => m.role === "scout")!.name;
        s.topics.push({
          id: `T${s.topics.length + 1}`, title: `Again, for ${g.id}: ${g.statement}`, scout, gap: g.id, status: "open", summary: null, queries: [],
          questions: [`Has any work already done this: ${g.statement}?`, `What do the nearest works (${g.nearest.join(", ")}) leave open?`],
        });
        g.resurveyed = true;
        this.save();
        return true;
      }
      const t = s.topics.find((x) => x.gap === g.id);
      if (!g.rechecked && t && t.status === "surveyed" && !toCheck(s, t).length && !toFix(s, t).length && !this.loop.running.size) {
        g.check = null;
        g.rechecked = true;
        this.save();
        return true;
      }
    }
    if (gapsDone(s) && !this.loop.running.size) {
      this.refreshDossier();
      s.ideaRounds = 1;
      this.setPhase("IDEAS");
      this.save();
      return true;
    }
    return false;
  }

  /** Too few ideas left: another round; then the ranking, the advisor's introduction and your choice; then the plans, or the dossier. */
  private advanceIdeas(): boolean {
    const s = this.state;
    const scouts = this.members.filter((m) => m.role === "scout").map((m) => m.name);
    const limits = this.o.cfg.research.limits;
    if (s.chosen === null) {
      if (!ideasChecked(s, scouts) || this.loop.running.size) return false;
      const ranked = rankable(s);
      if (ranked.length < 3 && s.ideaRounds < limits.max_idea_rounds) {
        s.ideaRounds++;
        this.save();
        return true;
      }
      if (!ranked.length) {
        s.chosen = [];
        s.outcome = "no_idea";
        s.decisions.push({ kind: "ideas", at: nowIso(), text: "no idea to choose from: none was new enough" });
        this.refreshDossier();
        this.setPhase("DOSSIER");
        this.save();
        return true;
      }
      if (ranked.length >= 2 && !this.rankingSettled()) return false;
      if (!s.ideasIntroduced || s.waiting || this.loop.busy.has(this.advisor.name)) return false;
      return this.ask("ideas");
    }
    // Your own idea is checked for novelty before the plans start.
    if (s.ideas.some((i) => s.chosen!.includes(i.id) && i.novelty === null) || this.loop.running.size) return false;
    if (!s.chosen.length) {
      s.outcome = "no_idea";
      this.refreshDossier();
      this.setPhase("DOSSIER");
    } else {
      for (const id of s.chosen) if (!s.plans.some((p) => p.idea === id)) s.plans.push({ idea: id, versions: [], critiques: [], status: "drafting", frozen: null });
      s.outcome = "planned";
      this.refreshDossier();
      this.setPhase("PLAN");
    }
    this.save();
    return true;
  }

  /** Both rankings are in, and every contested pair the critics could judge again was judged. */
  private rankingSettled(): boolean {
    const s = this.state;
    if (!s.rankings.some((r) => !r.reversed) || !s.rankings.some((r) => r.reversed)) return false;
    const jobs = researchJobs(s, this.boardContext(new Set(), new Set()));
    return !jobs.some((j) => j.kind === "duel" || j.kind === "ranking");
  }

  /** The ideas in the order the critics put them, with what is still contested. */
  private ranked(): { rows: Array<{ idea: Idea; meanRank: number; contested: boolean }>; contested: Array<[string, string]> } {
    const s = this.state;
    const ideas = rankable(s);
    const { order, contested } = aggregate(ideas.map((i) => i.id), s.rankings, s.duels, this.o.cfg.research.limits.shortlist);
    return { rows: order.map((r) => ({ idea: ideas.find((i) => i.id === r.idea)!, meanRank: r.meanRank, contested: r.contested })), contested };
  }

  /** The dossier as it stands, in the run's folder. */
  private refreshDossier(): void {
    this.o.store.writeDossier(renderDossier(this.state, { shortlist: this.o.cfg.research.limits.shortlist }));
  }

  // ------------------------------------------------------------------ approvals and questions

  private request(kind: ResearchWaiting["kind"], questions: ClarificationQuestion[]): ClarificationRequest {
    const a = this.advisor;
    return {
      id: `rq-${this.id.slice(-6)}-${nextSeq(this.state)}`, source: "research", callId: `${this.id}:${kind}:${this.state.seq}`, agent: a.backend,
      researchRunId: this.id, member: a.name, questions, at: nowIso(),
    };
  }

  private approvalQuestion(kind: "brief" | "ideas" | "dossier"): ClarificationQuestion {
    if (kind === "dossier") {
      const t = checkTable(this.state);
      const n = t.claims.supported + t.claims.partly + t.claims.unsupported + t.claims.unchecked;
      return {
        id: "decision", header: "Dossier", multiSelect: false,
        question: `Sign the dossier? ${t.sources.verified} of ${this.state.sources.length} sources verified; ${t.claims.supported} of ${n} statements supported ` +
          `(${t.basis.full_text} checked against full texts, ${t.basis.abstract} against abstracts only). It is written into research/ in your folder; /research undo removes it.`,
        options: [{ id: APPROVE, label: "Sign", description: "Write the dossier into my folder" }, { id: CHANGE, label: "Ask for changes", description: "Tell the advisor what to change, in your own words" }],
      };
    }
    if (kind === "ideas") {
      const { rows } = this.ranked();
      const shown = rows.slice(0, this.o.cfg.research.limits.shortlist);
      const flag = (r: (typeof rows)[number]) => [r.idea.novelty?.verdict === "incremental" ? "incremental" : "", r.contested ? "contested" : ""].filter(Boolean);
      return {
        id: "decision", header: "Ideas", multiSelect: true,
        question: "Which ideas should the team plan? Choose any (by the critics' ranking), or none; your own words are an idea of yours, checked and planned too.",
        options: [
          ...shown.map((r) => ({ id: r.idea.id, label: `${r.idea.id} · ${r.idea.title}`.slice(0, 200), description: `${r.idea.pitch}${flag(r).length ? ` (${flag(r).join(", ")})` : ""}`.slice(0, 1000) })),
          { id: NONE, label: "None of these", description: "Nothing is planned: the dossier holds the survey, the gaps and the ideas" },
        ],
      };
    }
    const b = latestBrief(this.state)!;
    return {
      id: "decision", header: "Brief", multiSelect: false,
      question: `Approve the advisor's brief v${b.version} ("${b.title}")? The team then surveys the literature on it.`,
      options: [{ id: APPROVE, label: "Approve", description: "The survey starts" }, { id: CHANGE, label: "Ask for changes", description: "Tell the advisor what to change, in your own words" }],
    };
  }

  /** Opens an approval with the decider; its answer comes back through `decided`. */
  private ask(kind: ResearchWaiting["kind"], question?: ClarificationQuestion | ClarificationQuestion[], subject?: string): boolean {
    const questions = Array.isArray(question) ? question : [question ?? this.approvalQuestion(kind as "brief" | "ideas" | "dossier")];
    const request = this.request(kind, questions);
    ledgerOpen(this.state.clarifications, request);
    this.state.waiting = { kind, requestId: request.id, ...(subject ? { subject } : {}) };
    this.save();
    this.approvals.listen(request, (response) => this.decided(kind, request, response, subject));
    return true;
  }

  /** Asks again what this run asked and nobody answered yet (a run that continues an earlier one). */
  private reopen(): void {
    const w = this.state.waiting;
    if (!w || this.approvals.handled(w.requestId) || this.approvals.announced.has(w.requestId)) return;
    const request = Approvals.pending(this.state.clarifications, w.requestId);
    if (!request) return;
    if (w.kind === "questions") this.approvals.listen(request, (response) => this.answered(request, response));
    else this.approvals.listen(request, (response) => this.decided(w.kind, request, response, w.subject));
  }

  private decided(kind: ResearchWaiting["kind"], request: ClarificationRequest, response: ClarificationResponse, subject?: string): void {
    const s = this.state;
    if (response.kind !== "answered") {
      ledgerClose(s.clarifications, request.id, "cancelled", nowIso(), request.callId);
      this.approvals.deferred.add(request.id);
      this.save();
      return;
    }
    // An answer the ledger refuses (not this request's, or not a whole answer) decides nothing: the request is put off.
    if (!ledgerAnswer(s.clarifications, request.id, request.callId, response.answers, nowIso())) {
      this.approvals.deferred.add(request.id);
      return;
    }
    this.o.bus.emit({ type: "clarification.answered", id: request.id, callId: request.callId, answers: response.answers });
    const a = response.answers[0]!;
    const approve = a.optionIds.includes(APPROVE);
    const words = a.otherText?.trim() || null;
    s.waiting = null;
    const mark = s.decisions.length;
    if (kind === "gate") this.gateDecided(subject === "3" ? 2 : 1, a.optionIds, words);
    else if (kind === "autopilot") this.formAnswered(response.answers);
    else if (kind === "ssh_key") this.keyAnswered(a);
    else if (kind === "plans") this.plansDecided(response.answers, subject);
    else if (kind === "drop_plans") this.dropDecided(a, subject);
    else if (kind === "contracts") this.experiments.contractsDecided(response.answers, subject);
    else if (kind === "fixes") this.experiments.fixesDecided(response.answers, subject);
    else if (kind === "develop") this.experiments.developDecided(subject, a);
    else if (kind === "run_setup" || kind === "batch" || kind === "upload") this.experiments.decide(kind, subject, a);
    else if (kind === "paper_setup") this.paper.decide(kind, a);
    else if (kind === "revision") this.paper.revisionDecided(response.answers, this.autoIds.has(request.id));
    else if (kind === "revision_owner") this.revisionOwnerAnswered(a);
    else if (kind === "correction") this.work.decide(subject, response.answers);
    else if (kind === "dossier") {
      if (approve) {
        this.writeIntoWorkspace();
        s.decisions.push({ kind: "dossier", at: nowIso(), text: `signed the dossier (written into ${s.written!.dir})${words ? `: ${words}` : ""}` });
        if (words) this.userWords(`(signing the dossier) ${words}`);
        // The advisor's report of the run comes next (advisorOccasion); the run is done once it is written.
      } else {
        // The advisor answers, then writes its summary again: the dossier is asked again after it.
        s.summary = null;
        this.userWords(`(about the dossier) ${words ?? "Please change the dossier."}`);
      }
    } else if (kind === "ideas") {
      const chosen = a.optionIds.filter((id) => id !== NONE && s.ideas.some((i) => i.id === id));
      if (words) chosen.push(this.userIdea(words).id);
      s.chosen = chosen;
      s.decisions.push({ kind: "ideas", at: nowIso(), text: chosen.length ? `chose ${chosen.join(", ")}${words ? ` (your own: ${chosen.at(-1)})` : ""}` : "chose none of the ideas" });
    } else if (kind === "brief") {
      const b = latestBrief(s)!;
      if (approve) {
        const again = s.approvedBrief !== null;
        s.approvedBrief = b.version;
        s.decisions.push({ kind: "brief", at: nowIso(), text: `approved brief v${b.version} ("${b.title}")${words ? `: ${words}` : ""}` });
        if (words) this.userWords(`(approving brief v${b.version}) ${words}`);
        if (again) this.restartSurvey();
        this.setPhase("SURVEY");
      } else {
        b.declined = true;
        this.userWords(`(about brief v${b.version}) ${words ?? "Please change the brief."}`);
      }
    }
    if (this.autoIds.delete(request.id)) this.autopilotDecided(kind, mark);
    this.save();
  }

  // ------------------------------------------------------------------ the autopilot (research/autopilot.ts)

  /** The autopilot's answer to a request the run waits on, if it has one (it is then never shown to you). */
  private autoAnswer(request: ClarificationRequest): ClarificationAnswer[] | "dismiss" | null {
    const w = this.state.waiting;
    if (!w || w.requestId !== request.id) return null;
    const answers = autopilotAnswers(this.state, w, request);
    if (answers) this.autoIds.add(request.id);
    return answers;
  }

  /** The decisions the autopilot's answer took are marked as its own, and said in a line. */
  private autopilotDecided(kind: ResearchWaiting["kind"], mark: number): void {
    const taken = this.state.decisions.slice(mark);
    for (const d of taken) d.by = "autopilot";
    this.autopilotLine(taken.length ? taken.map((d) => d.text).join("; ") : `answered the ${waitingText(kind)}`);
  }

  /** A line of the autopilot's in the chat (what it decided, why it waits or stopped). */
  private autopilotLine(text: string): void {
    const ap = this.state.autopilot;
    this.o.bus.emit({ type: "research.autopilot", runId: this.id, text, on: !!ap?.on, held: ap?.held ?? null });
  }

  /** The autopilot's form, asked (again, with what was wrong with the last answer). */
  private askForm(problem: string | null): void {
    this.ask("autopilot", formQuestions(problem));
  }

  /** The form answered: the autopilot drives from here, with the budget and the hours it gives; a wrong answer asks again. */
  private formAnswered(answers: ClarificationAnswer[]): void {
    const s = this.state;
    const ap = parseForm(answers, nowIso());
    if ("problem" in ap) {
      this.askForm(ap.problem);
      return;
    }
    // The budget from here: what the run used so far, and the form's on top; calls and minutes get the configuration's allowance again.
    s.budget ??= { limits: configLimits(this.o.cfg), warned: [] };
    const used = this.used();
    const allowance = configLimits(this.o.cfg);
    s.budget.limits.tokens = ap.budget.tokens === null ? null : Math.ceil(used.tokens + ap.budget.tokens);
    s.budget.limits.cost = ap.budget.cost === null ? null : Math.ceil((used.cost + ap.budget.cost) * 100) / 100;
    for (const key of ["calls", "minutes"] as const) s.budget.limits[key] = allowance[key] === null ? null : Math.ceil(used[key] + allowance[key]!);
    s.budget.warned = [];
    s.compute.limitHours = Math.ceil((s.compute.sec / 3600 + ap.hours) * 100) / 100;
    s.autopilot = ap;
    s.decisions.push({ kind: "autopilot", at: nowIso(), text: `turned the autopilot on: ${autopilotText(ap)}` });
    if (ap.remote) {
      // A server: whether your key logs in there first; until agentduo has logged in, the autopilot decides nothing.
      this.autopilotLine(`on: ${autopilotText(ap)}. One question first: whether your SSH key logs in to ${ap.remote.host}; until agentduo has logged in there, the autopilot decides nothing.`);
      this.askKey();
      return;
    }
    this.autopilotLine(`on: ${autopilotText(ap)}. You are asked nothing more until the paper is written; /research autopilot off hands the decisions back to you.`);
  }

  /** The SSH key question (yours, never the autopilot's), with what was wrong last (the check's finding, or your answer). */
  private askKey(problem: string | null = null): void {
    const ap = this.state.autopilot;
    if (!ap?.remote) return;
    this.ask("ssh_key", keyQuestion(ap.remote.host, problem ?? ap.serverProblem, ap.guided));
  }

  /** The SSH key question is owed: the autopilot waits for its server, the key is not said ready, and nothing else waits. */
  /** Who approves a simulated review's revision plan is owed: the form (and the SSH key) settled, a reviewer in the team, nothing waiting. */
  private ownerOwed(): boolean {
    const s = this.state;
    const ap = s.autopilot;
    return !!ap?.on && ap.revisions === null && !awaitsServer(s) && !s.waiting && this.members.some((m) => m.role === "reviewer");
  }

  /** Your answer: you approve the revision plan, or the autopilot does (Approve all). */
  private revisionOwnerAnswered(a: ClarificationAnswer): void {
    const ap = this.state.autopilot;
    if (!ap) return;
    ap.revisions = a.optionIds[0] === OWNER_AUTOPILOT ? "autopilot" : "user";
    this.state.decisions.push({ kind: "autopilot", at: nowIso(), text: ap.revisions === "autopilot" ? "let the autopilot approve the revision plan" : "kept the revision plan yours to approve" });
    if (a.otherText?.trim()) this.userWords(`(about the revision plan's approval) ${a.otherText.trim()}`);
  }

  private keyOwed(): boolean {
    const s = this.state;
    return awaitsServer(s) && !s.autopilot!.held && !s.autopilot!.keyReady && !s.waiting;
  }

  /**
   * Your answer about the SSH key: checked now (yes, done), the guide, this machine instead, or the autopilot off. Your
   * words name another server (host:folder; setup), checked in its place.
   */
  private keyAnswered(a: ClarificationAnswer): void {
    const s = this.state;
    const ap = s.autopilot;
    if (!ap?.remote) return;
    const id = a.optionIds[0] ?? null;
    const at = nowIso();
    if (id === KEY_OFF) {
      ap.on = false;
      s.decisions.push({ kind: "autopilot", at, text: `turned the autopilot off (before agentduo logged in to ${ap.remote.host})` });
      this.autopilotLine("off: the run asks you at each step again, where each batch runs too. /research autopilot on turns it back on.");
      return;
    }
    if (id === KEY_LOCAL) {
      const host = ap.remote.host;
      Object.assign(ap, { place: "local", remote: null, keyReady: false, serverProblem: null });
      s.decisions.push({ kind: "autopilot", at, text: `runs every batch on this machine instead of ${host}` });
      this.autopilotLine(`on: ${autopilotText(ap)}. You are asked nothing more until the paper is written; /research autopilot off hands the decisions back to you.`);
      return;
    }
    const words = a.otherText?.trim();
    if (words) {
      const r = parseRemote(words);
      if (typeof r === "string") {
        this.askKey(`Your words could not be used as a server: ${r}`);
        return;
      }
      Object.assign(ap, { remote: r, checked: null, serverProblem: null });
      s.decisions.push({ kind: "autopilot", at, text: `runs every batch ${placeText(ap)} instead` });
    }
    if (id === KEY_GUIDE) {
      ap.guided = true;
      this.guide(sshGuide(ap.remote.host, guideSystem(process.platform), null));
      this.askKey();
      return;
    }
    // Set up (or done, or another server): agentduo logs in now (the stage's server job), and the autopilot goes on once it has.
    Object.assign(ap, { keyReady: true, serverProblem: null });
    s.decisions.push({ kind: "autopilot", at, text: `said the SSH key to ${ap.remote.host} is set up` });
    this.autopilotLine(`checking ${ap.remote.host}: agentduo logs in with your SSH key and looks for what it needs there.`);
  }

  /** The check of the server failed: the guide, with what it got, and the SSH key question again. Nothing runs there meanwhile. */
  private keyRefuted(problem: string): void {
    const s = this.state;
    const ap = s.autopilot;
    if (!ap?.remote) return;
    Object.assign(ap, { keyReady: false, serverProblem: problem, guided: true });
    this.autopilotLine(`could not use ${ap.remote.host}: ${problem}. It waits for you; the guide below says how to set the key up.`);
    this.guide(sshGuide(ap.remote.host, guideSystem(process.platform), problem));
    if (!s.waiting) this.askKey();
    this.save();
  }

  /** The autopilot hands the run back to you (a limit reached, a job that kept failing, Esc): it waits for /resume. */
  private holdAutopilot(reason: string): void {
    const ap = this.state.autopilot;
    if (!ap?.on || ap.held) return;
    ap.held = reason;
    this.autopilotLine(`stopped: ${reason}. It never raises a limit; /resume goes on, and it drives again.`);
    this.save();
  }

  /**
   * A job failed twice while the autopilot drives: started again after 5, 15, then 45 minutes (Esc ends the wait); true
   * when it was. A limit reached is never retried, and neither is a job once its retries are spent.
   */
  private async autoRetry(): Promise<boolean> {
    const ap = this.state.autopilot;
    const key = this.failedKey;
    if (!this.canRetry() || !ap || !key) return false;
    const minutes = RETRY_MINUTES[ap.retries]!;
    ap.retries += 1;
    this.autopilotLine(`${this.budgetReached}: it starts it again in ${minutes} min (${ap.retries} of ${RETRY_MINUTES.length}).`);
    this.save();
    await this.pause(minutes * 60_000);
    if (this.loop.stopping) return true;
    this.budgetReached = null;
    this.failure = null;
    this.failedKey = null;
    this.loop.forgetFailures((k) => k === key);
    return true;
  }

  private canRetry(): boolean {
    const ap = this.state.autopilot;
    return !!ap?.on && !ap.held && !!this.failedKey && ap.retries < RETRY_MINUTES.length;
  }

  /** Waits `ms`, or until the run stops. */
  private pause(ms: number): Promise<void> {
    if (this.o.sleep) return this.o.sleep(ms);
    const signal = this.loop.signal;
    return new Promise((resolve) => {
      const t = setTimeout(done, ms);
      function done() {
        clearTimeout(t);
        signal.removeEventListener("abort", done);
        resolve();
      }
      signal.addEventListener("abort", done);
    });
  }

  /** A new research question: the survey starts again; a verified source stays verified, so the source ledger is kept. */
  private restartSurvey(): void {
    const s = this.state;
    s.topics = [];
    s.claims = [];
    s.gaps = [];
    s.ideas = [];
    s.ideaRounds = 0;
    s.rankings = [];
    s.duels = [];
    s.chosen = null;
    s.plans = [];
    s.summary = null;
    s.outcome = null;
    this.ledger();
  }

  /** What the user wrote (a message, or the words that came with a decision) goes into the conversation, for the advisor. */
  private userWords(text: string, attachments: Attachment[] = []): void {
    const seq = nextSeq(this.state);
    this.state.messages.push({ seq, at: nowIso(), from: "user", text, ...(attachments.length ? { attachments } : {}) });
    this.o.bus.emit({ type: "research.message", runId: this.id, from: "user", text, seq });
  }

  private advisorQuestions(raw: RawQuestion[]): void {
    const parsed = toQuestions(raw);
    if ("error" in parsed) return;
    const request = this.request("questions", parsed.questions);
    ledgerOpen(this.state.clarifications, request);
    this.state.waiting = { kind: "questions", requestId: request.id };
    this.save();
    this.approvals.listen(request, (response) => this.answered(request, response));
  }

  /** The user's answers to the advisor's questions become their message; a dismissed question leaves the advisor to go on. */
  private answered(request: ClarificationRequest, response: ClarificationResponse): void {
    const s = this.state;
    if (s.waiting?.requestId === request.id) s.waiting = null;
    if (response.kind !== "answered") {
      ledgerClose(s.clarifications, request.id, "cancelled", nowIso(), request.callId);
      if (this.autoIds.delete(request.id)) this.autopilotLine("left the advisor's questions unanswered: while it drives, the advisor decides what it cannot know");
      this.save();
      return;
    }
    if (!ledgerAnswer(s.clarifications, request.id, request.callId, response.answers, nowIso())) {
      this.approvals.deferred.add(request.id);
      return;
    }
    this.o.bus.emit({ type: "clarification.answered", id: request.id, callId: request.callId, answers: response.answers });
    this.userWords(answersText(request.questions, response.answers));
    this.save();
  }

  /** The advisor moved on without the answers: its open questions are closed, so the run does not wait for them. */
  private closeQuestions(): void {
    this.closeRequest((w) => w.kind === "questions");
  }

  /** The request the run waits on, closed when `which` (the advisor's action made it moot); asked again later if still due. */
  private closeRequest(which: (w: NonNullable<ResearchState["waiting"]>) => boolean): void {
    const s = this.state;
    const w = s.waiting;
    if (!w || !which(w)) return;
    const entry = s.clarifications.find((c) => c.id === w.requestId);
    if (entry?.status === "pending") {
      ledgerClose(s.clarifications, w.requestId, "cancelled", nowIso(), entry.callId);
      this.o.bus.emit({ type: "clarification.closed", id: w.requestId, callId: entry.callId, status: "cancelled" });
    }
    s.waiting = null;
  }

  // ------------------------------------------------------------------ scheduling

  private used(extra: Partial<BudgetUsage> = {}): BudgetUsage {
    const u = this.state.usage;
    return {
      tokens: u.tokens + (extra.tokens ?? 0), cost: u.costUsd + (extra.cost ?? 0), calls: u.calls + (extra.calls ?? 0),
      minutes: (u.workSec + (extra.minutes ?? 0) * 60) / 60,
    };
  }

  private budgetStop(extra: Partial<BudgetUsage> = {}): string | null {
    const s = this.state;
    s.budget ??= { limits: configLimits(this.o.cfg), warned: [] };
    const used = this.used(extra);
    const reached = reachedLimits(s.budget, used);
    return reached.length ? reached.map((k) => describeLimit(k, used[k], s.budget!.limits[k]!)).join("; ") : null;
  }

  private callBudget(): CallBudget {
    return { stop: (call) => this.budgetStop({ tokens: call.tokens, cost: call.costUsd, calls: call.calls }), costCap: () => null };
  }

  /** The advisor's next turn, if it has one now. */
  private advisorOccasion(): AdvisorOccasion | null {
    const s = this.state;
    if (s.phase === "ABORTED" || s.phase === "DONE") return null;
    if (s.messages.length > s.advisorSeen && s.messages.at(-1)!.from === "user") return { kind: "conversation" };
    if (s.blocked?.reason === "search" && !s.blocked.told) return { kind: "search" };
    if (s.stage === 2) {
      // The milestones: batches handed over (their runbook), the phase's end. What follows each waits for it.
      const handed = this.experiments.untold();
      if (handed) return { kind: "handover", batches: handed };
      const developed = this.experiments.untoldDevelopment();
      if (developed) return { kind: "development", idea: developed };
      if (s.answered.includes(2) && !s.told.includes("phase 2")) return { kind: "experiments_done" };
      // While the autopilot waits for its server, the run setup waits too (it would put every batch there).
      return !s.runSetups.length && !s.waiting && !awaitsServer(s) ? { kind: "run_setup" } : null;
    }
    if (s.stage === 3) {
      if (s.answered.includes(3) && !s.told.includes("phase 3")) return { kind: "paper_done" };
      // The experiments a simulated review's work reopened or added have phase 2's milestones.
      if (this.work.active()) {
        const handed = this.experiments.untold();
        if (handed) return { kind: "handover", batches: handed };
        const developed = this.experiments.untoldDevelopment();
        if (developed) return { kind: "development", idea: developed };
      }
      const r = s.paper?.rebuttal;
      if (r?.step === "deciding" && !s.told.includes(reviewInKey(r))) return { kind: "review_in" };
      return !s.paperSetups.length && !s.waiting ? { kind: "paper_setup" } : null;
    }
    if (s.phase === "IDEAS" && s.chosen === null && !s.ideasIntroduced && rankable(s).length && ideasChecked(s, this.members.filter((m) => m.role === "scout").map((m) => m.name)) &&
      (rankable(s).length < 2 || this.rankingSettled()) && !(rankable(s).length < 3 && s.ideaRounds < this.o.cfg.research.limits.max_idea_rounds)) {
      return { kind: "ideas" };
    }
    if (s.phase === "DOSSIER" && s.written && !s.report && !s.waiting && !this.loop.running.size) return { kind: "report" };
    if (s.phase === "DOSSIER" && s.sourcesRetried && s.summary === null && !s.waiting && !this.loop.running.size) return { kind: "summary" };
    return null;
  }

  private schedule(): void {
    this.reopen();
    if (this.budgetReached) {
      // A job failed twice: the advisor tells the user what happened before the run stops (once; its own failure is only warned).
      // While the autopilot will start the job again, the advisor tells nothing yet.
      const f = this.failure;
      if (f && !f.told && !this.loop.busy.has(this.advisor.name) && !this.canRetry()) {
        f.told = true;
        const occasion: AdvisorOccasion = { kind: "failure", failure: f.failure };
        this.loop.start({ kind: "advisor", occasion }, () => this.advisorTurn(occasion));
      }
      return;
    }
    // The autopilot waits for its server: the SSH key question comes before anything else is asked.
    if (this.keyOwed()) this.askKey();
    else if (this.ownerOwed()) this.ask("revision_owner", revisionsQuestion());
    if (!this.loop.busy.has(this.advisor.name)) {
      const occasion = this.advisorOccasion();
      if (occasion) this.loop.start({ kind: "advisor", occasion }, () => this.advisorTurn(occasion));
    }
    if (this.state.blocked) return;
    // The advisor's turns and agentduo's own lookups do not count against max_parallel.
    const agents = () => [...this.loop.running.keys()].filter((k) => !OWN_JOB.test(k)).length;
    const running = new Set(this.loop.running.keys());
    const s = this.state;
    const jobs = s.stage === 2 ? this.experiments.jobs(this.loop.busy, running)
      : s.stage === 3 ? [...this.paper.jobs(this.loop.busy, running), ...(this.work.active() ? [...this.work.jobs(this.loop.busy, running), ...this.experiments.jobs(this.loop.busy, running)] : [])]
      : researchJobs(s, this.boardContext(this.loop.busy, running));
    for (const job of jobs) {
      if (this.loop.failuresOf(jobKey(job)) >= 2) continue;
      if (!OWN_JOB.test(jobKey(job)) && agents() >= this.o.cfg.research.max_parallel) continue;
      if ("member" in job && this.loop.busy.has(job.member)) continue;
      this.loop.start(job, () => this.timed(job, () => this.execute(job)));
    }
  }

  private boardContext(busy: ReadonlySet<string>, running: ReadonlySet<string>) {
    const limits = this.o.cfg.research.limits;
    return { members: this.members, busy, running, shortlist: limits.shortlist, maxDuels: limits.max_duels };
  }

  private execute(job: ResearchJob): Promise<void> {
    switch (job.kind) {
      case "topics": return this.topicsTurn();
      case "survey": return this.surveyTurn(job.member, job.unit, false);
      case "fix": return this.surveyTurn(job.member, job.unit, true);
      case "support": return this.supportTurn(job.member, job.unit);
      case "resolve": return this.resolveRun();
      case "gaps": return this.gapsTurn();
      case "gap_check": return this.gapCheckTurn(job.member);
      case "ideas": return this.ideasTurn(job.member);
      case "novelty": return this.noveltyTurn(job.member, job.unit);
      case "ranking": return this.rankingTurn(job.member, job.unit);
      case "duel": return this.duelTurn(job.member, job.unit);
      case "plan": return this.planTurn(job.unit);
      case "critique": return this.critiqueTurn(job.member, job.unit);
      case "recheck": return this.resolveRun(true).then(() => {
        this.state.sourcesRetried = true;
        this.save();
      });
      case "contract": case "contract_check": case "code": case "assets": case "dev": case "run_review": case "evidence": case "evidence_check": case "watch": case "score": case "server":
      case "remote": return this.experiments.execute(job);
      case "paper": case "paper_review": case "read": case "chair_note": case "response": case "read_final": case "meta_review": case "triage": return this.paper.execute(job);
    }
  }

  /** Seconds each job's attempts took in this process (by job key), for what a failure cost. */
  private readonly spent = new Map<string, number>();

  private async timed(job: Job, work: () => Promise<void>): Promise<void> {
    const start = Date.now();
    try {
      await work();
    } finally {
      const key = jobKey(job);
      this.spent.set(key, (this.spent.get(key) ?? 0) + (Date.now() - start) / 1000);
    }
  }

  private failedSeconds(job: Job): number {
    return this.spent.get(jobKey(job)) ?? 0;
  }

  /** A job failed (`n`: its failures in this process): told; the second time, the run stops starting work and says why. */
  private jobFailed(job: Job, member: string | null, e: Error, n: number): void {
    // Its first line, with the first of the problems that line introduces (…, so no further attempt was made:).
    const [first = "", next] = e.message.split("\n");
    const text = first.endsWith(":") && next ? `${first} ${next.replace(/^- /, "")}` : first;
    this.o.bus.emit({ type: "warning", text: `${member ?? "agentduo"} (${job.kind}) failed: ${e.message}` });
    if (n < 2) return;
    this.budgetReached = job.kind === "advisor" ? `the advisor failed twice (${text})` : `${member ?? "agentduo"} could not do its ${job.kind} job (${text})`;
    this.failedKey = jobKey(job);
    if (job.kind !== "advisor" && !this.failure) {
      this.failure = { told: false, failure: { job: job.kind, unit: "unit" in job ? String(job.unit) : null, member, error: text, spentSec: this.failedSeconds(job) } };
    }
  }

  // ------------------------------------------------------------------ member calls

  private files(): Attachment[] {
    return this.state.messages.flatMap((m) => m.attachments ?? []);
  }

  private crewHost(signal: AbortSignal = this.loop.signal): CrewHost {
    return {
      runner: this.runner, cfg: this.o.cfg, state: this.state, files: () => this.files(),
      filesText: (list, continued) => (list.length
        ? `## ${continued ? "New files the user attached" : "Files the user attached"}\n${RESEARCH_FILES}\n${attachmentLines(list, (a) => attachmentFile(this.o.store.runsDir, a))}`
        : ""),
      signal, budget: this.callBudget(), save: () => this.save(),
      budgetReached: (reason) => {
        this.budgetReached = reason;
      },
    };
  }

  /**
   * One call of a member in its session for `unit` (null: the member's own thread), every Codex call outside a repository
   * too. It is recorded as a job (`state.jobs`, `research.job`): its model, attempts, what it searched and read, its usage,
   * and what came of it, in agentduo's words (`title`: what it was asked, else `jobTitle`).
   */
  private async call<T>(m: ResearchMember, kind: string, schemaName: SchemaName, build: (session: SessionPrompt) => string,
    o: { unit: string | null; check?: (data: T) => string[]; onActivity?: (a: Activity) => void; purpose?: string; title?: string; cwd?: string; fresh?: boolean; identity?: string }): Promise<T> {
    const s = this.state;
    const before = { ...(s.usage.byMember[m.name] ?? { calls: 0, costUsd: 0, tokens: 0 }) };
    const unpriced = s.usage.unpricedCalls;
    let job: ResearchJobRecord | null = null;
    const seen = new Set<string>();
    const emit = () => job && this.o.bus.emit({ type: "research.job", runId: this.id, job: structuredClone(job) });
    // The CLI's model and the runner's retries reach the bus by member: one job per member runs at a time.
    const off = this.o.bus.on((e) => {
      if (!job || job.state !== "running") return;
      if (e.type === "research.model" && e.member === m.name && e.model !== job.model) {
        job.model = e.model;
        emit();
      } else if (e.type === "research.retry" && e.member === m.name) {
        job.attempt = e.attempt;
        job.maxAttempts = e.max;
        job.retries.push({ attempt: e.attempt, reason: jobError(e.reason || "no reason given") });
        emit();
      }
    });
    const end = (state: ResearchJobRecord["state"], over: Partial<ResearchJobRecord>) => {
      if (!job) return;
      const by = s.usage.byMember[m.name] ?? before;
      Object.assign(job, {
        state, endedAt: nowIso(), tokens: by.tokens - before.tokens,
        costUsd: s.usage.unpricedCalls > unpriced ? (by.costUsd - before.costUsd || null) : by.costUsd - before.costUsd, ...over,
      });
      emit();
    };
    // A plan's calls stop with Esc, and with the plan when you drop it.
    const stop = o.unit && (kind === "plan" || kind === "critique") ? this.planStop(o.unit) : null;
    try {
      const { data } = await callMember<T>(this.crewHost(stop ? AbortSignal.any([this.loop.signal, stop.signal]) : this.loop.signal), {
        member: { name: m.name, backend: m.backend, profile: researchProfile(m) }, kind, schemaName, task: o.unit,
        sessionKey: o.unit ? `${m.name}@${o.unit}${o.purpose ? `:${o.purpose}` : ""}` : m.name, cwd: o.cwd ?? this.o.workspace,
        identity: o.identity ?? this.identities!.roles[m.role].text, build, ...(o.check ? { check: o.check } : {}), crew: "research", ...(o.fresh ? { persist: false as const } : {}),
        onActivity: (a) => {
          o.onActivity?.(a);
          if (job && countActivity(job, a, seen)) emit();
        },
        onStart: (callId) => {
          job = {
            id: callId, kind, member: m.name, cli: m.backend, model: m.model, unit: o.unit, title: o.title ?? jobTitle(s, kind, o.unit),
            state: "running", startedAt: nowIso(), endedAt: null, attempt: 1, maxAttempts: this.o.cfg.limits.max_retries + 1, retries: [],
            error: null, result: null, tokens: 0, costUsd: null, searches: 0, fetches: 0, reads: 0,
          };
          s.jobs.push(job);
          this.save();
          emit();
        },
        skipGitRepoCheck: true,
      });
      end("done", { result: jobResult(kind, data) });
      this.save();
      return data;
    } catch (e) {
      if (e instanceof Interrupted) end("stopped", { error: this.budgetReached ? jobError(this.budgetReached) : stop?.signal.aborted && !this.loop.signal.aborted ? "dropped at your request" : "stopped" });
      else end("failed", { error: jobError((e as Error).message) });
      this.save();
      throw e;
    } finally {
      off();
    }
  }

  private parts(m: ResearchMember): Omit<ResearchParts, keyof SessionPrompt> {
    return { member: m, members: this.members, state: this.state };
  }

  private status(): string {
    const s = this.state;
    const b = latestBrief(s);
    const brief = !b ? "no brief yet" : s.approvedBrief === b.version ? `brief v${b.version} approved` : b.declined ? `brief v${b.version}: the user asked for changes` : `brief v${b.version} waits for the user's approval`;
    const t = checkTable(s);
    return [
      `Phase: ${s.phase}; ${brief}.`,
      s.plans.length ? `Plans: ${s.plans.map((x) => `${x.idea} ${x.status}`).join(", ")}.` : "",
      s.sources.length ? `Sources: ${s.sources.length} (${t.sources.verified} verified, ${t.sources.mismatch} another work, ${t.sources.not_found} not found, ${t.sources.unchecked} unchecked).` : "",
      s.claims.length ? `Statements: ${s.claims.length - t.withdrawn} in force (${t.claims.supported} supported, ${t.claims.partly} partly, ${t.claims.unsupported} unsupported, ${t.claims.unchecked} not checked yet).` : "",
      s.claims.length ? `Statements checked against: ${t.basis.full_text} full text, ${t.basis.abstract} abstract only, ${t.basis.none} not read (no critic read a source of it).` : "",
    ].filter(Boolean).join("\n");
  }

  private async advisorTurn(occasion: AdvisorOccasion): Promise<void> {
    const s = this.state;
    const a = this.advisor;
    const seen = s.advisorSeen;
    const now = s.messages.length;
    const actions = advisorActions(s, occasion);
    const ranked = occasion.kind === "ideas" ? this.ranked() : null;
    const extra = occasion.kind === "search" ? searchSection(s, this.members.filter((m) => m.role === "scout")) : ranked ? rankedSection(ranked.rows, ranked.contested)
      : occasion.kind === "summary" ? [dossierSection(s, this.status()), frozenPlansSection(s), this.dossierChanges()].filter(Boolean).join("\n\n")
        : occasion.kind === "report" ? [processRecord(s, nowIso()), dossierSection(s, this.status()), s.summary ? `## Your summary of the dossier\n${s.summary}` : ""].filter(Boolean).join("\n\n")
          : occasion.kind === "handover" ? this.experiments.handoverSection(occasion.batches)
            : occasion.kind === "development" ? [this.experimentsSection(), this.experiments.developmentSection(occasion.idea)].join("\n\n")
            : occasion.kind === "experiments_done" ? [this.experimentsSection(), verdictsSection(s)].join("\n\n")
            : occasion.kind === "review_in" ? reviewInSection(s)
              : s.stage === 2 ? this.experimentsSection() : s.stage === 3 ? this.paperSection() : "";
    const ap = s.autopilot;
    const extraAll = ap?.on && !ap.held && s.stage >= 2 ? [extra, autopilotSection(ap)].filter(Boolean).join("\n\n") : extra;
    const turn = () => this.call<AdvisorOut>(a, "advisor", "research_advisor", (session) => advisorPrompt({
      ...this.parts(a), ...session, occasion, seenMessages: session.identity ? 0 : seen, status: this.status(), extra: extraAll,
    }), {
      unit: null, title: ADVISOR_TITLE[occasion.kind] ?? "The advisor's turn",
      check: (d) => [
        ...advisorProblems(d, actions, s), ...(occasion.kind === "failure" && !d.message?.trim() ? ["message is empty: tell the user what failed and what they can do"] : []),
        ...(isMilestone(occasion) && !d.message?.trim() ? ["message is empty: write what the user is told now (What to do now)"] : []),
        ...(d.action.kind === "run_setup" && actions.includes("run_setup") ? this.experiments.setupProblems(d.action.run_setup) : []),
        ...(d.action.kind === "send_back" && actions.includes("send_back") ? this.experiments.sendBackProblems(d.action.send_back) : []),
        ...(d.action.kind === "paper_setup" && actions.includes("paper_setup") ? this.paper.setupProblems(d.action.paper_setup) : []),
      ],
    });
    let out: AdvisorOut;
    try {
      out = await turn();
    } catch (e) {
      if (e instanceof Interrupted) throw e;
      // A milestone is told in agentduo's words when the advisor's turn failed, so what waits for it goes on.
      if (isMilestone(occasion)) {
        this.o.bus.emit({ type: "warning", text: `The advisor could not tell you this (${jobError((e as Error).message)}): agentduo says it instead.` });
        this.tell(occasion, null);
        this.save();
        return;
      }
      // The report is the run's last step: without the advisor's text, agentduo's numbers are the report, and it says so.
      if (occasion.kind !== "report") throw e;
      this.writeReport(null, `its turn failed: ${jobError((e as Error).message)}`);
      this.save();
      return;
    }
    if (occasion.kind === "search" && s.blocked) s.blocked.told = true;
    if (occasion.kind === "ideas") s.ideasIntroduced = true;
    s.advisorSeen = Math.max(s.advisorSeen, now);
    // The report turn's words are not posted: the chat ends with the run's last answer (`writeReport`).
    if (isMilestone(occasion)) this.tell(occasion, out.message?.trim() || null);
    else if (out.message?.trim() && occasion.kind !== "report") this.say(out.message.trim());
    const act = out.action;
    if (act.kind !== "none") this.closeQuestions();
    switch (act.kind) {
      case "questions": this.advisorQuestions(act.questions); break;
      case "brief": case "change_brief": this.newBrief(act.brief); break;
      case "summary":
        s.summary = act.summary.trim();
        this.refreshDossier();
        break;
      case "report":
        this.writeReport(act.report.trim(), null);
        break;
      case "run_setup":
        // A batch or its outputs asked about now are asked again under the setup you approve.
        this.closeRequest((w) => w.kind === "batch" || w.kind === "upload");
        // The autopilot's place, hours and time per run, whatever the advisor wrote of them.
        this.experiments.newSetup(s.autopilot?.on ? autopilotSetup(act.run_setup, s.autopilot) : act.run_setup);
        break;
      case "drop_plans":
        this.askDrop(act.drop_plans.ideas.map((x) => x.trim()));
        break;
      case "send_back":
        this.closeRequest((w) => w.kind === "batch" && (w.subject ?? "").split(",").includes(act.send_back.batch.trim()));
        this.experiments.advisorSendsBack(act.send_back);
        break;
      case "paper_setup":
        this.paper.newSetup(act.paper_setup);
        break;
      case "none": break;
    }
    this.save();
  }

  /**
   * A milestone told: the advisor's words (agentduo's own when its turn failed), then agentduo's facts and links below
   * them, in one message; then what waited for it goes on (the outputs asked for, the gate, the run done).
   */
  private tell(occasion: Extract<AdvisorOccasion, { kind: (typeof MILESTONES)[number] }>, words: string | null): void {
    const s = this.state;
    if (occasion.kind === "review_in") {
      const r = s.paper!.rebuttal!;
      this.say([words ?? reviewInWords(s), reviewInFacts(s)].join("\n\n"));
      s.told.push(reviewInKey(r));
    } else if (occasion.kind === "development") {
      this.say([words ?? this.experiments.developmentWords(occasion.idea), this.experiments.developmentFacts(occasion.idea)].join("\n\n"));
      s.told.push(this.experiments.developmentKeyOf(occasion.idea));
    } else if (occasion.kind === "handover") {
      const facts = this.experiments.handoverFacts();
      this.say([words ?? `RUNBOOK.md lists every run of ${occasion.batches.split(",").join(", ")}, what each is for, and how to run them all with run_all.sh.`, facts].join("\n\n"));
      s.told.push(handoverKey(occasion.batches));
    } else if (occasion.kind === "experiments_done") {
      this.say(words ? `${words}\n\n${experimentsFacts(s)}` : experimentsAnswer(s));
      s.told.push("phase 2");
    } else {
      this.say(words ? `${words}\n\n${paperFacts(s)}` : paperAnswer(s));
      s.told.push("phase 3");
    }
  }

  /** What the advisor is told of the experiments: the chosen plans, each experiment's step, the run setup. */
  private experimentsSection(): string {
    const s = this.state;
    const setup = latestSetup(s);
    return [
      "## The experiments",
      ...s.experiments.map((e) => {
        const p = s.plans.find((x) => x.idea === e.idea);
        const body = p?.frozen ? p.versions[p.frozen.version - 1] : null;
        return `- ${e.idea} · ${s.ideas.find((i) => i.id === e.idea)?.title ?? ""}: ${e.step}${e.verdict ? ` (${e.verdict.result})` : ""}${body ? `; the plan's data: ${body.data.join("; ")}; its compute: ${body.compute}` : ""}`;
      }),
      setup ? `Run setup v${setup.version}: ${setup.version === s.approvedRunSetup ? "approved" : setup.declined ? "the user asked for changes" : "waits for the user's approval"}.` : "No run setup yet.",
      thisMachine(),
      ...s.batches.filter((b) => b.decision === null).map((b) => `Waiting for the user's decision: ${b.id}, ${b.kind === "eval" ? `the check of ${b.idea}'s evaluator (only the ` +
        "evaluator runs, on the PI's sample and wrong outputs)" : `${b.idea}'s ${b.kind} batch`}:\n${envLines(b)}${batchLines(batchRuns(s, b.id))}`),
      ...s.batches.filter((b) => b.decision === "elsewhere").map((b) => {
        const runs = batchRuns(s, b.id).filter((r) => r.state === "waiting");
        const at = (rel: string) => join(this.o.workspace, rel).replace(/\\/g, "/");
        const dir = s.experiments.find((e) => e.idea === b.idea)?.dir;
        return runs.length ? `Waiting for the outputs of ${b.id}, ${b.idea}'s ${b.kind} batch, run ${awayText(approvedSetup(s))}: the user copies the experiment's ` +
          `folder${dir ? ` ${at(dir)}` : ""} there, runs each command in its code/ folder as it is, puts each run's outputs back into its folder on this machine ` +
          `(what it printed into log.txt beside it), and answers Done; agentduo then scores them:\n${runs.map((r) => `- ${r.id} ${r.name}: \`${r.command}\` → ${at(r.dir)}/outputs/`).join("\n")}` : "";
      }),
    ].filter(Boolean).join("\n");
  }

  /** What the advisor is told of the paper: the results it reports, where it stands, its setup, and the papers set aside. */
  private paperSection(): string {
    const s = this.state;
    const p = s.paper;
    const u = latestPaperSetup(s);
    const setupState = !u ? "" : u.version === s.approvedPaperSetup ? "approved" : u.declined ? "the user asked for changes" : "waiting for the user's approval";
    return [
      "## The paper",
      `On: ${(p?.ideas ?? []).map((id) => `${id} (${s.experiments.find((e) => e.idea === id)?.verdict?.result ?? "no verdict"})`).join(", ")}.`,
      p ? `Versions: ${p.versions.length}; reviews: ${p.reviews.map((r) => `v${r.version} ${r.overall}/10`).join(", ") || "none"}; ${p.status}.` : "",
      u ? `Paper setup v${u.version} (${setupState}): ${u.template ?? "LaTeX's article"}${u.documentclass ? `, document class ${u.documentclass}` : ""}, in ${u.language}, ` +
        `${u.pages ? `at most ${u.pages} pages` : "no page limit"}, ${u.anonymous ? "anonymous authors" : "no author written"}, ${u.compile ? "compiled here" : "not compiled"}.` : "",
      s.earlierPapers?.length
        ? `Papers written before, set aside in the dossier: ${s.earlierPapers.map((x) => `${x.folder}/ (on ${x.ideas.join(", ")})`).join(", ")}. The paper now is a new one: ` +
          "a change the user asks of its setup (anonymous authors, a venue's template, a page limit, the language) is a new paper setup (action paper_setup)."
        : "",
    ].filter(Boolean).join("\n");
  }

  /** Posts the advisor's words to the chat. */
  /** agentduo's own guide in the chat (shown where the advisor speaks, as Markdown); not the advisor's words, so in none of its prompts. */
  private guide(text: string): void {
    this.o.bus.emit({ type: "research.message", runId: this.id, from: "advisor", text, seq: nextSeq(this.state) });
  }

  private say(text: string): void {
    const s = this.state;
    const seq = nextSeq(s);
    s.messages.push({ seq, at: nowIso(), from: "advisor", text });
    s.advisorSeen = s.messages.length;
    this.o.bus.emit({ type: "research.message", runId: this.id, from: "advisor", text, seq });
  }

  private newBrief(out: BriefOut): void {
    const s = this.state;
    const b: ResearchBrief = { version: s.briefs.length + 1, ...structuredClone(out), title: out.title.trim(), question: out.question.trim() };
    s.briefs.push(b);
    this.o.bus.emit({ type: "research.document", runId: this.id, kind: "brief", title: `Brief v${b.version}: ${b.title}`, text: briefSection(b, "Brief") });
  }

  // ------------------------------------------------------------------ the survey

  private topic(id: string): Topic {
    const t = this.state.topics.find((x) => x.id === id);
    if (!t) throw new Error(`no topic '${id}' in this run`);
    return t;
  }

  private cliOf(name: string): Cli {
    return this.members.find((m) => m.name === name)?.backend ?? "claude";
  }

  /** A scout for a topic its scout cannot search: one that searched, else one not tried yet, the least loaded first; null: none. */
  private otherScout(except: string): string | null {
    const s = this.state;
    const scouts = this.members.filter((m) => m.role === "scout" && m.name !== except && s.searchable[m.name] !== "no");
    const load = (name: string) => s.topics.filter((t) => t.status === "open" && t.scout === name).length;
    scouts.sort((a, b) => Number(s.searchable[b.name] === "yes") - Number(s.searchable[a.name] === "yes") || load(a.name) - load(b.name));
    return scouts[0]?.name ?? null;
  }

  private async topicsTurn(): Promise<void> {
    const s = this.state;
    const pi = this.members.find((m) => m.role === "pi")!;
    const scouts = this.members.filter((m) => m.role === "scout");
    const brief = approvedBrief(s)!;
    const max = this.o.cfg.research.limits.max_topics;
    const out = await this.call<TopicsOut>(pi, "topics", "research_topics", (session) => topicsPrompt({ ...this.parts(pi), ...session, brief, scouts, max }), {
      unit: null, check: (d) => topicsProblems(d, scouts.map((m) => m.name), max),
    });
    if (s.topics.length || s.approvedBrief !== brief.version) return;
    s.topics = out.topics.map((x, i) => ({
      id: `T${i + 1}`, title: x.title.trim(), questions: x.questions.filter((q) => q.trim()), scout: x.scout, gap: null, status: "open", summary: null, queries: [],
    }));
    for (const t of s.topics) if (s.searchable[t.scout] === "no") t.scout = this.otherScout(t.scout) ?? t.scout;
    this.save();
  }

  /**
   * A scout's survey of a topic, or its turn to fix the topic's unsupported statements (`fix`). A survey that did not search
   * (when the brief asks for a search) is not taken: the scout cannot search, and its topic goes to one that can.
   */
  private async surveyTurn(name: string, unit: string, fix: boolean): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const t = this.topic(unit);
    const brief = approvedBrief(s)!;
    const fixing = fix ? toFix(s, t) : null;
    const fixIds = fixing?.map((c) => c.id) ?? null;
    const web: Array<{ status: string; label: string; web: boolean }> = [];
    const out = await this.call<SurveyOut>(m, fix ? "fix" : "survey", "research_survey", (session) => surveyPrompt({ ...this.parts(m), ...session, brief, topic: t, fix: fixing }), {
      unit: t.id, check: (d) => surveyProblems(d, s, fixIds), onActivity: (a) => web.push({ status: a.status, label: a.label, web: !!a.web }),
    });
    if (s.approvedBrief !== brief.version || t.scout !== m.name || (!fix && t.status !== "open")) return;
    if (!fix && !brief.seeds_only) {
      const searched = web.some((a) => a.web && a.status === "ok") || (!!out.search.tool && web.some((a) => a.status === "ok" && a.label.includes(out.search.tool!)));
      if (!searched) {
        const note = web.some((a) => a.web && a.status === "denied") ? "its web tools were denied" : "it ran no web search";
        s.searchable[m.name] = "no";
        s.searchNotes[m.name] = note;
        this.o.bus.emit({ type: "warning", text: `${m.name} could not search (${note}): its survey of ${t.id} is not used.` });
        for (const x of s.topics) if (x.status === "open" && x.scout === m.name) x.scout = this.otherScout(m.name) ?? x.scout;
        this.save();
        return;
      }
      s.searchable[m.name] = "yes";
    }
    const { map: sourceMap } = addSources(s.sources, out.sources, m.name);
    const { map: claimMap } = addClaims(s.claims, out.claims.map(({ replaces: _r, ...c }) => c), { by: m.name, in: `survey:${t.id}`, sourceMap, sources: s.sources });
    if (fixing) {
      const replaced = new Set([...out.withdrawn, ...out.claims.flatMap((c) => (c.replaces ? [c.replaces] : []))]);
      for (const c of fixing) {
        c.fixTurn = true;
        if (replaced.has(c.id)) c.withdrawn = true;
      }
      recheckClaims(s.claims, s.sources);
    } else {
      t.status = "surveyed";
      t.queries = out.search.queries;
    }
    t.summary = rewriteMarkers(out.summary.trim(), { ...sourceMap, ...claimMap });
    this.save();
    this.ledger();
  }

  /** A critic's check of a topic's statements against what they rest on. */
  private async supportTurn(name: string, unit: string): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const brief = approvedBrief(s)!;
    const claims = toCheck(s, unit === "gaps" ? unit : this.topic(unit));
    if (!claims.length) return;
    const ids = claims.map((c) => c.id);
    const out = await this.call<SupportOut>(m, "support", "research_support", (session) => supportPrompt({ ...this.parts(m), ...session, brief, claims }), {
      unit, purpose: "check", check: (d) => supportProblems(d, ids),
    });
    for (const v of out.verdicts) {
      const c = s.claims.find((x) => x.id === v.claim);
      if (!c || c.check.status !== "unchecked") continue;
      c.check = { status: v.status, basis: v.basis, by: m.name, sameCli: this.cliOf(c.by) === m.backend, note: v.note?.trim() || null };
    }
    this.save();
    this.ledger();
  }

  /** agentduo's own lookup of every source nobody looked up (and, before the dossier, of the unchecked ones again). */
  private async resolveRun(retry = false): Promise<void> {
    const s = this.state;
    const src = this.o.cfg.research.sources;
    const r = await resolveSources(s.sources, {
      fetch: this.o.fetch ?? fetch, resolvers: src.resolvers, openalexKey: src.openalex_key_env ? this.env[src.openalex_key_env] ?? null : null,
      userAgent: `agentduo/${packageVersion()}`, signal: this.loop.signal, retry, ...(this.o.sleep ? { sleep: this.o.sleep } : {}),
    }).catch((e) => {
      if (this.loop.signal.aborted) throw new Interrupted();
      throw e;
    });
    recheckClaims(s.claims, s.sources);
    for (const w of r.warnings) this.o.bus.emit({ type: "warning", text: `Looking sources up: ${w}` });
    this.save();
    this.ledger();
  }

  // ------------------------------------------------------------------ gaps and ideas

  private async gapsTurn(): Promise<void> {
    const s = this.state;
    const pi = this.members.find((m) => m.role === "pi")!;
    const brief = approvedBrief(s)!;
    const out = await this.call<GapsOut>(pi, "gaps", "research_gaps", (session) => gapsPrompt({ ...this.parts(pi), ...session, brief }), {
      unit: null, check: (d) => gapsProblems(d, s),
    });
    if (s.gaps.length || s.approvedBrief !== brief.version) return;
    const { map: sourceMap } = addSources(s.sources, out.sources, pi.name);
    const ids = new Map(out.gaps.map((g, i) => [g.key, `G${i + 1}`]));
    // A statement of the map belongs to the first gap that rests on it.
    const owner = (key: string) => ids.get(out.gaps.find((g) => g.rests_on.includes(key))?.key ?? out.gaps[0]!.key)!;
    const { map: claimMap } = addClaims(s.claims, out.claims.map(({ replaces: _r, ...c }) => c), { by: pi.name, in: "gap:", sourceMap, sources: s.sources });
    for (const c of out.claims) s.claims.find((x) => x.id === claimMap[c.key])!.in = `gap:${owner(c.key)}`;
    const all = { ...sourceMap, ...claimMap };
    s.gaps = out.gaps.map((g) => ({
      id: ids.get(g.key)!, statement: g.statement.trim(), kind: g.kind, nearest: g.nearest.map((r) => sourceMap[r] ?? r), whyOpen: rewriteMarkers(g.why_open.trim(), all),
      restsOn: g.rests_on.map((r) => claimMap[r] ?? r), by: pi.name, check: null, resurveyed: false,
    }));
    this.save();
    this.ledger();
  }

  private async gapCheckTurn(name: string): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const brief = approvedBrief(s)!;
    const gaps = s.gaps.filter((g) => g.check === null);
    if (!gaps.length) return;
    const ids = gaps.map((g) => g.id);
    const out = await this.call<GapCheckOut>(m, "gap-check", "research_gap_check", (session) => gapCheckPrompt({ ...this.parts(m), ...session, brief, gaps }), {
      unit: "gaps", purpose: "gap-check", check: (d) => gapCheckProblems(d, ids, s),
    });
    const { map } = addSources(s.sources, out.sources, m.name);
    const pi = this.members.find((x) => x.role === "pi")!;
    for (const v of out.verdicts) {
      const g = s.gaps.find((x) => x.id === v.gap);
      if (!g || g.check !== null) continue;
      g.check = { verdict: v.verdict, counter: v.counter.map((r) => map[r] ?? r), by: m.name, sameCli: m.backend === pi.backend, note: v.note?.trim() || null };
    }
    this.save();
    this.ledger();
  }

  /** The gaps an idea may come from: open ones, and unclear ones surveyed again (their ideas are flagged). */
  private ideaGaps(): Gap[] {
    return this.state.gaps.filter((g) => g.check?.verdict === "open" || (g.check?.verdict === "unclear" && g.rechecked));
  }

  private async ideasTurn(name: string): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const brief = approvedBrief(s)!;
    const round = s.ideaRounds;
    const gaps = this.ideaGaps();
    const scouts = this.members.filter((x) => x.role === "scout").length;
    const count = Math.max(1, Math.ceil(this.o.cfg.research.limits.max_ideas / scouts));
    const out = await this.call<IdeasOut>(m, "ideas", "research_ideas", (session) => ideasPrompt({ ...this.parts(m), ...session, brief, gaps, round, count }), {
      unit: `r${round}`, check: (d) => ideasProblems(d, s, gaps.map((g) => g.id), count),
    });
    if (s.ideaRounds !== round || s.proposals.includes(`${round}:${m.name}`)) return;
    const { map } = addSources(s.sources, out.sources, m.name);
    for (const x of out.ideas) {
      s.ideas.push({
        id: `I${s.ideas.length + 1}`, gap: x.gap, title: x.title.trim(), hypothesis: x.hypothesis.trim(), prediction: x.prediction.trim(), approach: x.approach.trim(),
        nearest: x.nearest.map((n) => ({ source: map[n.source] ?? n.source, difference: n.difference.trim() })), pitch: x.pitch.trim(), by: m.name, round, origin: "team",
        novelty: null, duplicateOf: null,
      });
    }
    s.proposals.push(`${round}:${m.name}`);
    this.save();
    this.ledger();
  }

  private async noveltyTurn(name: string, unit: string): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const brief = approvedBrief(s)!;
    const ideas = s.ideas.filter((i) => i.novelty === null && (unit === "user" ? i.origin === "user" : `r${i.round}-${i.by}` === unit));
    if (!ideas.length) return;
    const all = s.ideas.filter((i) => i.round === ideas[0]!.round || i.origin === "user");
    const ids = ideas.map((i) => i.id);
    const out = await this.call<NoveltyOut>(m, "novelty", "research_novelty", (session) => noveltyPrompt({ ...this.parts(m), ...session, brief, ideas, all }), {
      unit, purpose: "novelty", check: (d) => noveltyProblems(d, ids, all.map((i) => i.id), s),
    });
    const { map } = addSources(s.sources, out.sources, m.name);
    const pi = this.members.find((x) => x.role === "pi")!;
    for (const v of out.verdicts) {
      const i = s.ideas.find((x) => x.id === v.idea);
      if (!i || i.novelty !== null) continue;
      const author = i.origin === "user" ? pi.backend : this.cliOf(i.by);
      i.novelty = { verdict: v.verdict, closest: v.closest.map((r) => map[r] ?? r), note: v.note?.trim() || null, by: m.name, sameCli: m.backend === author };
      // The user's own idea is never dropped: the user decided.
      if (i.origin === "team" && v.duplicate_of && s.ideas.some((x) => x.id === v.duplicate_of && liveIdea(x))) i.duplicateOf = v.duplicate_of;
    }
    this.save();
    this.ledger();
  }

  private async rankingTurn(name: string, unit: "forward" | "reverse"): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const brief = approvedBrief(s)!;
    const sorted = [...rankable(s)].sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    const ideas = unit === "reverse" ? sorted.reverse() : sorted;
    const ids = ideas.map((i) => i.id);
    const criteria = brief.criteria.map((c) => c.id);
    const out = await this.call<RankingOut>(m, "ranking", "research_ranking", (session) => rankingPrompt({ ...this.parts(m), ...session, brief, ideas, duel: null }), {
      unit: `ranking-${unit}`, purpose: "rank", check: (d) => rankingProblems(d, ids, criteria, null),
    });
    if (s.rankings.some((r) => r.reversed === (unit === "reverse"))) return;
    const scores: Record<string, Record<string, number>> = {};
    for (const x of out.scores) (scores[x.idea] ??= {})[x.criterion] = x.score;
    s.rankings.push({ by: m.name, cli: m.backend, reversed: unit === "reverse", order: out.order, scores, notes: Object.fromEntries(out.notes.map((n) => [n.idea, n.note])) });
    this.save();
  }

  private async duelTurn(name: string, unit: string): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const brief = approvedBrief(s)!;
    const pair = unit.split("|") as [string, string];
    const ideas = rankable(s).filter((i) => pair.includes(i.id));
    const notes = s.rankings.flatMap((r) => [`- ${r.by} put ${r.order.indexOf(pair[0]) < r.order.indexOf(pair[1]) ? `${pair[0]} before ${pair[1]}` : `${pair[1]} before ${pair[0]}`}` +
      pair.map((id) => (r.notes[id] ? `; on ${id}: ${r.notes[id]}` : "")).join("")]);
    const criteria = brief.criteria.map((c) => c.id);
    const out = await this.call<RankingOut>(m, "duel", "research_ranking", (session) => rankingPrompt({ ...this.parts(m), ...session, brief, ideas, duel: { pair, notes } }), {
      unit: `duel-${unit}`, purpose: "rank", check: (d) => rankingProblems(d, ideas.map((i) => i.id), criteria, pair),
    });
    if (s.duels.some((d) => d.by === m.name && d.pair.join("|") === unit)) return;
    s.duels.push({ pair, by: m.name, winner: out.duel!.winner, reason: out.duel!.reason.trim() });
    this.save();
  }

  /** The user's own idea, from their words when choosing: checked for novelty like the team's, and planned whatever the check finds. */
  private userIdea(words: string): Idea {
    const s = this.state;
    const idea: Idea = {
      id: `I${s.ideas.length + 1}`, gap: null, title: words.split("\n")[0]!.slice(0, 80), hypothesis: words, prediction: "", approach: "", nearest: [],
      pitch: words.slice(0, PITCH_MAX), by: "user", round: s.ideaRounds, origin: "user", novelty: null, duplicateOf: null,
    };
    s.ideas.push(idea);
    return idea;
  }

  // ------------------------------------------------------------------ plans and the dossier

  private async planTurn(unit: string): Promise<void> {
    const s = this.state;
    const pi = this.members.find((m) => m.role === "pi")!;
    const brief = approvedBrief(s)!;
    const plan = s.plans.find((x) => x.idea === unit)!;
    const idea = s.ideas.find((x) => x.id === unit)!;
    const gap = s.gaps.find((g) => g.id === idea.gap) ?? null;
    const last = plan.critiques.at(-1);
    const issues = last && last.version === plan.versions.length ? last.issues.map((x) => x.id) : [];
    const previous = plan.versions.at(-1) ?? null;
    const out = await this.call<PlanOut>(pi, "plan", "research_plan", (session) => planPrompt({ ...this.parts(pi), ...session, brief, idea, plan, gap }), {
      unit, check: (d) => planProblems(d, issues, s, { previous, note: !!plan.note }),
    });
    if (plan.status !== "drafting" || plan.versions.length !== plan.critiques.length) return;
    const { map: sourceMap } = addSources(s.sources, out.sources, pi.name);
    // A statement an earlier version gave is the ledger's already: given again, it keeps its id and adds nothing.
    const { map: claimMap, reused } = addClaims(s.claims, out.claims.map(({ replaces: _r, ...c }) => c), {
      by: pi.name, in: `plan:${unit}`, sourceMap, sources: s.sources, reuse: true,
    });
    plan.repeated = reused.length ? reused : null;
    const all = { ...sourceMap, ...claimMap };
    // A part given null is the version before's, word for word; only the parts given are the PI's new words.
    const body = revisedPlan(previous, out.plan);
    if (out.plan.supports !== null) body.supports = rewriteMarkers(body.supports, all);
    if (out.plan.refutes !== null) body.refutes = rewriteMarkers(body.refutes, all);
    plan.versions.push(body);
    (plan.answers ??= [])[plan.versions.length - 1] = out.answers;
    if (plan.note) plan.note = null;
    this.save();
    this.ledger();
  }

  /** A critic's critique of a plan's new version: passed, it is frozen; its blocking issues unchanged, or its rounds over (`outOfRounds`), contested. */
  private async critiqueTurn(name: string, unit: string): Promise<void> {
    const s = this.state;
    const m = this.member(name);
    const pi = this.members.find((x) => x.role === "pi")!;
    const brief = approvedBrief(s)!;
    const plan = s.plans.find((x) => x.idea === unit)!;
    const idea = s.ideas.find((x) => x.id === unit)!;
    const blocking = this.o.cfg.quality_gates.blocking_severities;
    const version = plan.versions.length;
    const previous = plan.critiques.at(-1);
    const review = reviewContext(plan.versions, plan.critiques, PLAN_PARTS, blocking);
    const out = await this.call<CritiqueOut>(m, "critique", "research_critique", (session) => critiquePrompt({ ...this.parts(m), ...session, brief, idea, plan, blocking }), {
      unit, purpose: "critique", check: (d) => critiqueProblems(d, blocking, s, review),
    });
    if (plan.critiques.length >= version || plan.status !== "drafting") return;
    addSources(s.sources, out.sources, m.name);
    const issues: PlanIssue[] = out.issues.map((x) => keptIssue(x, review));
    plan.critiques.push({ version, by: m.name, sameCli: m.backend === pi.backend, verdict: out.verdict, issues });
    const blockers = (list: typeof issues) => list.filter((x) => blocking.includes(x.severity)).map((x) => x.id).sort().join(",");
    // The versions you allowed it when it was contested, else the run's limit (a number, or until the critic agrees).
    const limit = plan.allowed ?? this.o.cfg.research.limits.max_plan_rounds;
    const counts = plan.critiques.map((c) => c.issues.filter((x) => blocking.includes(x.severity)).length);
    if (!blockers(issues)) {
      plan.status = "frozen";
      plan.frozen = { version, at: nowIso(), digest: digest(JSON.stringify(plan.versions[version - 1])) };
    } else if (outOfRounds(limit, version, counts) || (previous && blockers(previous.issues) === blockers(issues))) {
      plan.status = "contested";
    }
    this.save();
  }

  /** What the user asked to change in the dossier, for the advisor's summary. */
  private dossierChanges(): string {
    const asked = this.state.messages.filter((m) => m.from === "user" && m.text.startsWith("(about the dossier)")).map((m) => `- ${m.text.replace("(about the dossier) ", "")}`);
    return asked.length ? `## What the user asked to change
${asked.join("\n")}` : "";
  }

  /** Writes the dossier into research/<slug>/ of the workspace (another name when that folder exists), with each file's digest. */
  private writeIntoWorkspace(): void {
    const s = this.state;
    const base = slugify(approvedBrief(s)?.title ?? s.request);
    let rel = join("research", base);
    for (let n = 2; existsSync(join(this.o.workspace, rel)); n++) rel = join("research", `${base}-${n}`);
    const files = renderDossier(s, { shortlist: this.o.cfg.research.limits.shortlist });
    const written: Array<{ path: string; digest: string }> = [];
    for (const [path, text] of Object.entries(files)) {
      const abs = join(this.o.workspace, rel, ...path.split("/"));
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, text);
      written.push({ path, digest: digest(text) });
    }
    s.written = { dir: rel, files: written, at: nowIso() };
    this.o.store.writeDossier(files);
  }

  /**
   * The final report (REPORT.md): into the run's dossier and, unless /research undo removed it, the dossier's folder in
   * the workspace, with its digest (undo checks it too). It is a file, not a part of the chat: the chat ends with the
   * advisor's answer (`finalAnswer`: its signed summary, and where the dossier and the report are). Then the run is done.
   */
  private writeReport(text: string | null, missing: string | null): void {
    const s = this.state;
    s.report = { text, missing, at: nowIso() };
    this.writeReportFile();
    if (missing) this.o.bus.emit({ type: "warning", text: `The advisor's report is missing (${missing}): REPORT.md holds agentduo's numbers only.` });
    this.say(finalAnswer(s));
    // Next: the gate to the experiments, or done (advance).
  }

  /** REPORT.md as the run stands (phase 2 and 3 add their numbers), into the run's dossier and the workspace's. */
  private writeReportFile(): void {
    this.writeDossierFile("REPORT.md", renderReport(this.state));
  }

  /** A folder of the dossier renamed, in the run's copy and in your folder, its files' digests with it (undo checks them). */
  private moveDossierFolder(from: string, to: string): void {
    const s = this.state;
    const roots = [join(this.o.store.dir, "dossier"), ...(s.written ? [join(this.o.workspace, s.written.dir)] : [])];
    for (const root of roots) if (existsSync(join(root, from))) renameSync(join(root, from), join(root, to));
    if (s.written) s.written.files = s.written.files.map((f) => f.path.startsWith(`${from}/`) ? { ...f, path: `${to}${f.path.slice(from.length)}` } : f);
  }

  /**
   * A file of the dossier: into the run's copy and, unless /research undo removed it, the dossier's folder in the
   * workspace, with its digest (undo checks it).
   */
  private writeDossierFile(path: string, content: string | Uint8Array): void {
    const s = this.state;
    this.o.store.writeDossier({ [path]: content });
    if (!s.written || !existsSync(join(this.o.workspace, s.written.dir))) return;
    const abs = join(this.o.workspace, s.written.dir, ...path.split("/"));
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
    const text = typeof content === "string" ? content : Buffer.from(content).toString("utf8");
    s.written.files = [...s.written.files.filter((f) => f.path !== path), { path, digest: digest(text) }];
  }
}

/**
 * Removes the dossier a research run wrote into the workspace, when no file of it changed since (a file you deleted is
 * left deleted); refuses otherwise, and leaves files of your own in its folder. experiments/ stays: its code and outputs
 * are the agents' and the runs', not files agentduo wrote. Returns what it did.
 */
export function undoResearch(runsDir: string, id: string, workspace: string): string {
  const store = ResearchStore.open(runsDir, id);
  const state = store.load();
  const w = state.written;
  if (!w) throw new Error(`research run ${state.id} wrote nothing into the workspace`);
  const at = (path: string) => join(workspace, w.dir, ...path.split("/"));
  const changed = w.files.filter((f) => existsSync(at(f.path)) && digest(readFileSync(at(f.path), "utf8")) !== f.digest).map((f) => f.path);
  if (changed.length) throw new Error(`not undone: ${changed.join(", ")} changed since the run wrote ${changed.length === 1 ? "it" : "them"}`);
  for (const f of w.files) rmSync(at(f.path), { force: true });
  // Folders the dossier made, deepest first, once they are empty (files of your own keep theirs).
  const dirs = [...new Set(w.files.map((f) => dirname(at(f.path))))].sort((a, b) => b.length - a.length);
  for (const dir of [...dirs, join(workspace, w.dir)]) {
    if (existsSync(dir) && !readdirSync(dir).length) rmdirSync(dir);
  }
  state.written = null;
  store.save(state);
  const kept = existsSync(join(workspace, w.dir, "experiments")) ? `; ${join(w.dir, "experiments")} stays (the experiments' code and runs)` : "";
  return `removed ${w.dir} (${w.files.length} files)${kept}`;
}

/**
 * Aborts a saved research run whose process is gone (a paused one): its runs still running on this machine, or on the
 * autopilot's server, are stopped (`workspace`: where its dossier is).
 */
export function abortResearch(runsDir: string, id: string, workspace: string): void {
  const store = ResearchStore.open(runsDir, id);
  const state = store.load();
  killRuns(state, workspace);
  state.phase = "ABORTED";
  state.phases.push({ phase: "ABORTED", at: nowIso() });
  store.save(state);
}

/** This conversation's latest research run, finished or not (what /research continue goes on with). */
export function conversationLatestResearch(runsDir: string, conversationId: string): ResearchState | null {
  return ResearchStore.list(runsDir).filter((s) => s.conversationId === conversationId).at(-1) ?? null;
}

/** The latest research run conversation `conversationId` started that is not over, or null. */
export function conversationResearch(runsDir: string, conversationId: string): ResearchState | null {
  return ResearchStore.list(runsDir).filter((s) => s.conversationId === conversationId && s.phase !== "DONE" && s.phase !== "ABORTED").at(-1) ?? null;
}

/** Where a research run stands, for /research status. */
export function researchStatusText(s: ResearchState): string {
  const t = checkTable(s);
  const b = s.briefs.find((x) => x.version === s.approvedBrief) ?? s.briefs.at(-1);
  return [
    `Research run ${s.id}: ${s.phase}${s.waiting ? ` (waiting for your ${waitingText(s.waiting.kind)})` : ""}.`,
    b ? `Question: ${b.question}` : `Request: ${s.request}`,
    s.topics.length ? `Topics: ${s.topics.map((x) => `${x.id} ${x.status} (${x.scout})`).join(", ")}.` : "",
    s.sources.length ? `Sources: ${t.sources.verified} verified, ${t.sources.mismatch} another work, ${t.sources.not_found} not found, ${t.sources.unchecked} unchecked.` : "",
    s.claims.length ? `Statements: ${t.claims.supported} supported, ${t.claims.partly} partly, ${t.claims.unsupported} unsupported, ${t.claims.unchecked} not checked.` : "",
    s.gaps.length ? `Gaps: ${s.gaps.map((g) => `${g.id} ${g.check?.verdict ?? "not checked"}`).join(", ")}.` : "",
    s.ideas.length ? `Ideas: ${s.ideas.length} (${s.ideas.filter(liveIdea).length} in the running)${s.chosen?.length ? `; chosen ${s.chosen.join(", ")}` : ""}.` : "",
    s.plans.length ? `Plans: ${s.plans.map((p) => `${p.idea} ${p.status}`).join(", ")}.` : "",
    s.written ? `The dossier is in ${s.written.dir}.` : "",
    s.experiments.length ? `Experiments: ${s.experiments.map((e) => stepLine(s, e)).join("; ")}.` : "",
    s.runs.length ? `Runs: ${s.runs.length} (${s.runs.filter((r) => r.state === "running").length} running, ${s.runs.filter((r) => r.state === "done").length} done, ` +
      `${s.runs.filter((r) => r.state === "failed" || r.state === "lost" || r.state === "timed_out").length} failed or lost); ${(s.compute.sec / 3600).toFixed(2)} h on this machine.` : "",
    s.paper ? `Paper: ${s.paper.status}; ${s.paper.versions.length} version(s)${s.paper.reviews.length ? `, scored ${s.paper.reviews.map((r) => `v${r.version} ${r.overall}/10`).join(", ")}` : ""}${s.paper.best ? `; v${s.paper.best} kept` : ""}.` : "",
    s.phase === "DONE" && s.stage < 3 && s.gates.at(-1)?.go === false ? "It stopped at a gate: /research continue asks again." : "",
    s.phase === "DONE" && s.stage === 1 && s.plans.some((p) => p.status === "contested")
      ? "Plans the critic did not pass are contested: /research continue asks whether the PI should revise them." : "",
    s.phase === "DONE" && s.stage === 2 && s.experiments.some(contractContested)
      ? "Contracts the checks did not pass ended their experiments without a verdict: /research continue asks whether the PI should revise them." : "",
    s.phase === "DONE" && s.stage >= 2 && s.experiments.some((e) => stoppedAtFixes(e))
      ? "Experiments the critic still sent back at the fix limit ended without a verdict: /research continue asks whether their engineers go on fixing them." : "",
  ].filter(Boolean).join("\n");
}
