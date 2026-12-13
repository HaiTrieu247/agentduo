// Phase 2 of a research run (2026-11-25-agentduo-research-experiments-paper-design.md): the run setup the user approves,
// then for each chosen idea a contract and an evaluator (the PI's, checked by a critic and by agentduo's own run of the
// evaluator), its freeze, the engineer's code and batches (each approved by the user, run on this machine or elsewhere),
// the scores the frozen evaluator gives, reviews by a critic, and agentduo's verdict. ResearchRun lends it a host.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { arch, cpus, totalmem, type } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import type { SchemaName } from "../../agents/schema.js";
import { MAX_OPTIONS, type ClarificationAnswer, type ClarificationQuestion } from "../../clarification/clarification.js";
import type { ConfigData } from "../../config/config.js";
import type { SessionPrompt } from "../../crew/parts.js";
import { digest } from "../../crew/parts.js";
import type { EventBus } from "../../events.js";
import { chooseCritic, researchJobKey, type ResearchJob } from "../board.js";
import { engineersOf, NO_ENGINEER, UNTIL_AGREED, type ResearchMember, type RoundLimit } from "../config.js";
import type {
  Asset, Batch, BatchEnvironment, BriefComparison, ContractBody, DevRound, Diagnostic, EvidenceCheck, EvidenceEntry, EvidenceVersion, Experiment, Exposure, ExpRun, Followup, Handover, MissingItem, RemoteHost, RequiredRun, ResearchState, ResearchWaiting, RunPlace, RunReview, RunSetup,
  RunTemplate, SavedCopy, Verdict, WorkItem,
} from "../model.js";
import { autopilotSetup, awaitsServer, fitsAutopilot, placeText, UNREACHABLE_MS } from "../autopilot.js";
import { autopiloted, type ResearchParts } from "../prompts.js";
import { ASSET_REVIEW, DEV_REVISION, EVALUATOR_CHECK, filesDiff, keptIssue, USER_REQUEST } from "../revisions.js";
import { outOfRounds, stalled } from "../rounds.js";
import { researchIdentityDirs } from "../identity.js";
import { protocolRefProblems, readProtocol, type FieldProtocol } from "../protocol.js";
import { approvedBrief, nowIso, planIdea, planOf, reworking } from "../state.js";
import {
  answersProblems, batchProblems, batchRuns, contractCheckProblems, contractProblems, contractReview, contractRevisionProblems, environmentProblems, evalCheckProblems, runReviewProblems, stoppedAtFixes, verdictOf,
  type ContractCheckOut, type ContractOut, type EngineerOut, type RunReviewOut,
} from "./contract.js";
import { alive, copyTree, fileDigests, filesChanged, filesUnder, killRun, notCode, textFiles, launchRun, readExit, readMetrics, runCommand, evalCommand, saveCode, score, treeDigest } from "./procs.js";
import { assetsDoc, assetsProblems, checkSums, frozenSums, ledgerEntries, ledgerProblems, parseSums, readAssetsFile, sumsCommand, sumsText, type AssetsOut } from "./assets.js";
import {
  beats, classOf, coreContract, decisionChanges, decisionRuns, devBatchProblems, developmentDoc, devProposalProblems, devSeeds, evidenceBaselines, evidenceRuns, fmt, ideaRuns,
  identicalSeeds, identicalText, isCore, laterBatchProblems,
  latestAttempts, measuresOf, minGain, missingMeasures, missingText, roundLine, seeded, seedsFor, spreadSeeds, testSeeds, unmet, valuesOn, verdictRuns,
  type DevProposalOut, type Measures,
} from "./develop.js";
import {
  assetsPrompt, codeReadingPrompt, contractCheckPrompt, contractPrompt, developCodePrompt, devProposalPrompt, engineerPrompt, evidenceCheckPrompt, evidencePrompt, reviewComparison, runReviewPrompt,
} from "./prompts.js";
import { answerProblems, entryResult, evidenceCheckProblems, evidenceText, itemKey, type EvidenceCheckOut, type EvidenceOut } from "./evidence.js";
import {
  checkServer, enqueue, fetch as fetchRun, poll as pollServer, push, reasonOf, remoteRoot, serverTools, stopRemote, transferOf, unreachable, type QueueSettings,
} from "./remote.js";
import { awayText, batchLines, batchText, envLines, experimentsDoc, runsHere, setupText, stopsText } from "./render.js";

export interface CallOptions<T> {
  unit: string | null;
  cwd?: string;
  check?: (data: T) => string[];
  purpose?: string;
  title?: string;
  /** A fresh session that nobody continues (a reader of the paper, the area chair): no session kept, none resumed. */
  fresh?: boolean;
  /** The identity the call runs with instead of its role's (the area chair's, a critic's call). */
  identity?: string;
}

/** What ResearchRun lends a later phase: its state, members and configuration, its member calls, approvals and words. */
export interface StageHost {
  readonly state: ResearchState;
  readonly cfg: ConfigData;
  readonly members: ResearchMember[];
  readonly workspace: string;
  /** The run's own folder (outside the workspace). */
  readonly storeDir: string;
  readonly bus: EventBus;
  readonly env: NodeJS.ProcessEnv;
  readonly signal: AbortSignal;
  /** How often a wait for a run on this machine looks again. */
  readonly pollMs: number;
  /** How often runs on the autopilot's server are looked at (one ssh call each time). */
  readonly remotePollMs: number;
  /** How new experiments start: develop (the protocol, its assets, development, confirmation), or an older run's contract (tests). */
  readonly flow: "contract" | "develop";
  call<T>(m: ResearchMember, kind: string, schemaName: SchemaName, build: (session: SessionPrompt) => string, o: CallOptions<T>): Promise<T>;
  parts(m: ResearchMember): Omit<ResearchParts, keyof SessionPrompt>;
  save(): void;
  /** Opens an approval of the run's (its answer comes back through the stage's `decide`, or `contractsDecided`). */
  ask(kind: ResearchWaiting["kind"], question: ClarificationQuestion | ClarificationQuestion[], subject?: string): void;
  /** The user's words, for the advisor. */
  userWords(text: string): void;
  /** Posts the advisor's words (agentduo's, at the end of a phase). */
  say(text: string): void;
  warn(text: string): void;
  /** Writes a file of the dossier into the workspace (and the run's copy), with its digest for /research undo. */
  writeDossierFile(path: string, content: string | Buffer): void;
  /** Renames a folder of the dossier, in the workspace and the run's copy, its files' digests with it. */
  moveDossierFolder(from: string, to: string): void;
  /** REPORT.md again, with the numbers so far. */
  refreshReport(): void;
  busy(member: string): boolean;
  /** Nothing more may start: the run stops and says why (the server out of reach); the autopilot hands it back to you. */
  halt(reason: string): void;
  /** The autopilot hands the run back to you (something only you can mend), while the run goes on asking you. */
  hold(reason: string): void;
  /** The autopilot's server failed its check: the SSH guide with what was wrong, and the SSH key question again. */
  keyRefuted(problem: string): void;
  /** A line of the autopilot's. */
  autopilotLine(text: string): void;
}

const APPROVE = "approve";
const CHANGE = "change";
const SKIP = "skip";
const DONE = "done";
/** The evaluator check's option that sends it back to the PI (a contract round). */
const BACK = "back";
/** Your answers about a contested contract: one more version, versions until the critic agrees, or left as it is. */
const ONE_MORE = "one_more";
const UNTIL = "until_agreed";
const LEAVE = "leave";
const CONTESTED = "the contract stayed contested";

/**
 * Whether an experiment ended on a contract its checks never passed. An experiment of an older run has no `contested`:
 * the reason it ended says it.
 */
/** This machine as agentduo reads it (its system, CPU and memory; never its GPU), for the advisor's run setup. */
export function thisMachine(): string {
  const cores = cpus();
  const model = cores[0]?.model.trim();
  const parts = [`${type()} ${arch()}`, cores.length ? `${model ? `${model}, ` : ""}${cores.length} logical CPUs` : "", `${Math.round(totalmem() / 2 ** 30)} GB of memory`];
  return `This machine, as agentduo reads it: ${parts.filter(Boolean).join("; ")} (agentduo does not read its GPU).`;
}

export const contractContested = (e: Experiment): boolean =>
  e.step === "done" && !e.frozen && e.verdict === null && (e.contested ?? (e.ended ?? "").startsWith(CONTESTED));
/** The evaluator gets this long for one run's outputs. */
const SCORE_MS = 10 * 60_000;

const ENDED: ReadonlySet<ExpRun["state"]> = new Set(["done", "failed", "lost", "timed_out", "skipped"]);
/** The steps of a batch's environment, as its runs are named. */
export const ENV_STEP = { files: "frozen files check", check: "environment check", install: "environment install", again: "environment check again" } as const;
/** Batches of one experiment in a row whose environment failed before the autopilot hands the run back to you. */
export const ENV_TRIES = 3;
const posix = (p: string): string => p.replace(/\\/g, "/");

export const latestSetup = (s: ResearchState): RunSetup | null => s.runSetups.at(-1) ?? null;
export const approvedSetup = (s: ResearchState): RunSetup | null => s.runSetups.find((u) => u.version === s.approvedRunSetup) ?? null;

/** How a setup hands batches run elsewhere to the user (an older setup: each on its own). */
export const handoverOf = (u: RunSetup | null): Handover => u?.handover ?? "each";

/** The milestone of a hand-over in `ResearchState.told`. */
export const handoverKey = (ids: string): string => `handover:${ids}`;

/** Batches run at an idea's development place (the setup's pilot place); the others at its full place. */
const DEVELOPMENT: ReadonlySet<Batch["kind"]> = new Set(["pilot", "assets", "dev"]);

/** Batches of the develop flow that the approved run setup covers: they start without a question (`autoApprove`). */
export const AUTO: ReadonlySet<Batch["kind"]> = new Set(["assets", "dev"]);

/** A batch's kind in words. */
const KIND_TEXT: Record<Batch["kind"], string> = {
  eval: "evaluator check", pilot: "pilot", full: "full batch", assets: "asset batch", dev: "development batch", confirm: "confirmation on test", extended: "extended runs",
};

/** What a fix the critic asked for is of, in words. */
const FIX_TEXT: Record<NonNullable<Experiment["fixStopped"]>, string> = {
  pilot: "pilot", audit: "full batch", assets: "asset batch", dev: "development round", confirm: "confirmation", rehearsal: "rehearsal before the confirmation",
};

/** Your answers about development (the question `develop`). */
const CONFIRM = "confirm";
const MORE = "more";
const DIRECTION = "direction";
const STOP = "stop";

/** The milestone of a development stop in `ResearchState.told` (one per closed round that reached it). */
export const developmentKey = (e: Experiment): string => `development:${e.idea}:${e.devDue?.round ?? 0}`;

/** Where a batch runs by a setup: an evaluator check here, else its idea's development (pilot) or full place. */
export const placeOf = (u: RunSetup | null, b: Pick<Batch, "idea" | "kind">): RunPlace =>
  b.kind === "eval" ? "local" : (u?.ideas.find((x) => x.idea === b.idea) ?? u?.ideas.find((x) => b.idea.startsWith(`${x.idea}-`)))?.[DEVELOPMENT.has(b.kind) ? "pilot" : "full"] ?? "local";

const andList = (xs: readonly string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** The fault a simulated review found in an experiment's code, for its engineer's turn that corrects it ("": none). */
const faultPart = (e: Experiment): string => (e.reviewFault
  ? `\n\n## The fault the simulated review found, to correct\n${e.reviewFault}\nCorrect that fault only, in code/ (it holds the method as it was ` +
    "evaluated), and change nothing else of the method: what you change is recorded against it, and the paper states it."
  : "");

/** Each run's latest attempt (a confirm run retried once leaves its first attempt in the ledger). */

/** The primary metric's values of a round, run by run ("acc: idea 0.81, B1 0.78"). */
const valuesText = (c: ContractBody, values: Record<string, Record<string, number>>): string => {
  const metric = c.primary?.metric ?? c.metrics[0]?.key ?? "";
  return `${metric}: ${Object.entries(values).map(([name, v]) => `${name} ${fmt(v[metric])}`).join(", ")}`;
};

/** The steps of an experiment that will still hand over a batch of this kind. */
const BEFORE: Record<"pilot" | "full", ReadonlySet<Experiment["step"]>> = {
  pilot: new Set(["contract", "check", "eval", "code"]),
  full: new Set(["contract", "check", "eval", "code", "pilot_review", "full"]),
};

/**
 * The batches to ask about with `b`, or null while it must wait for them: with the approved setup's handover together,
 * a pilot or full batch run elsewhere waits until every experiment that will still hand over a batch of its kind
 * elsewhere has one waiting for your decision (not held for the advisor), and they are asked at once. Otherwise `b`
 * alone.
 */
export function handoverGroup(s: ResearchState, b: Batch, held: (x: Batch) => boolean): Batch[] | null {
  const u = approvedSetup(s);
  if ((b.kind !== "pilot" && b.kind !== "full") || handoverOf(u) !== "together" || placeOf(u, b) !== "elsewhere") return [b];
  const kind = b.kind;
  const group: Batch[] = [];
  for (const e of s.experiments) {
    if (!BEFORE[kind].has(e.step) || placeOf(u, { idea: e.idea, kind }) !== "elsewhere") continue;
    const current = e.batch ? s.batches.find((x) => x.id === e.batch) : undefined;
    if (current?.kind === kind && current.decision !== null) continue;
    if (!current || current.kind !== kind || held(current)) return null;
    group.push(current);
  }
  return group.includes(b) ? group : [b];
}

/**
 * A batch is settled once every run of it ended and every one that ran to its end was scored. A development batch that
 * keeps every earlier result it needs (`keeps`) has no run: it is settled at once.
 */
export function batchSettled(s: ResearchState, id: string): boolean {
  const runs = batchRuns(s, id);
  const keeps = !!s.batches.find((b) => b.id === id)?.keeps?.length;
  return (runs.length > 0 || keeps) && runs.every((r) => ENDED.has(r.state) && (r.state !== "done" || r.kind === "eval" || r.kind === "asset" || r.metrics !== null || r.scoreError !== null));
}

/** Where an experiment stands, in a few words. */
export function stepLine(s: ResearchState, e: Experiment): string {
  const b = e.batch ? s.batches.find((x) => x.id === e.batch) : null;
  const runs = b ? batchRuns(s, b.id) : [];
  // A step of its environment still to end: its runs wait for it.
  const readying = [...(b?.filesRun ? [b.filesRun] : []), ...(b?.env?.runs ?? [])].some((id) => !ENDED.has(s.runs.find((r) => r.id === id)?.state ?? "skipped"));
  const count = b ? ` ${b.id} (${readying ? "readying its environment" : `${runs.filter((r) => ENDED.has(r.state)).length}/${runs.length} ended`})` : "";
  switch (e.step) {
    case "contract": return `${e.idea}: contract v${e.contracts.length + 1}`;
    case "check": return `${e.idea}: checking contract v${e.contracts.length}`;
    case "eval": return `${e.idea}: evaluator check${count}`;
    case "code": return b ? `${e.idea}: pilot${count}` : `${e.idea}: code and pilot`;
    case "pilot_review": return `${e.idea}: pilot review`;
    case "full": return b ? `${e.idea}: full batch${count}` : `${e.idea}: full batch`;
    case "audit": return `${e.idea}: audit`;
    case "assets": return b ? `${e.idea}: assets${count}` : `${e.idea}: assets`;
    case "asset_review": return `${e.idea}: asset review`;
    case "develop": {
      const r = e.rounds?.at(-1);
      if (r && r.state !== "closed") return `${e.idea}: development round ${r.n} (${r.version})${r.state === "review" ? ", in review" : r.state === "running" ? count : ""}`;
      return `${e.idea}: developing${e.devDue ? (e.devDue.why === "target" ? ", the dev target met" : ", stalled") : ""}`;
    }
    case "confirm": return e.confirmPending ? `${e.idea}: confirmation pending` : e.followup ? `${e.idea}: follow-up ${e.followup}${count}` : e.deviating && !e.batch ? `${e.idea}: fixing the confirmation` : `${e.idea}: confirmation${count}`;
    case "confirm_review": return `${e.idea}: audit of the ${e.followup ? `follow-up ${e.followup}` : "confirmation"}`;
    case "extended_review": return `${e.idea}: review of the extended runs`;
    case "extended": return `${e.idea}: extended runs${count}`;
    default: return `${e.idea}: ${e.verdict ? e.verdict.result : stoppedAtFixes(e) ? "stopped at the fix limit" : "no verdict"}`;
  }
}

/** What tells the server queue's settings apart: its runs at once, its seconds to the minute, the runs counted. */
const queueKey = (q: QueueSettings): string =>
  JSON.stringify({ parallel: q.parallel, budget: q.budget && { min: Math.floor(q.budget.sec / 60), counted: q.budget.counted.length } });

export class Experiments {
  /** Since when the server could not be reached (ms; null: it answered last time). */
  private unreachableSince: number | null = null;
  /** Confirmations whose saved copy was found missing or changed in this process: looked at again when the run resumes. */
  private readonly pending = new Set<string>();
  /** The server queue's settings this process wrote last (null: none yet): written again when they change. */
  private queueWritten: string | null = null;

  constructor(private readonly h: StageHost) {}

  private get s(): ResearchState {
    return this.h.state;
  }

  private abs(rel: string): string {
    return isAbsolute(rel) ? rel : join(this.h.workspace, rel);
  }

  /** Phase 2's experiments; in phase 3, only those a simulated review's approved work reopened or added, while it goes on. */
  private live(e: Experiment): boolean {
    return this.s.stage === 2 || reworking(this.s, e);
  }

  private exp(idea: string): Experiment {
    const e = this.s.experiments.find((x) => x.idea === idea);
    if (!e) throw new Error(`no experiment of '${idea}' in this run`);
    return e;
  }

  private get pi(): ResearchMember {
    return this.h.members.find((m) => m.role === "pi")!;
  }

  private member(name: string): ResearchMember {
    const m = this.h.members.find((x) => x.name === name);
    if (!m) throw new Error(`no member '${name}' in this research team`);
    return m;
  }

  /** The field protocol in force (PROTOCOL.md), read at every call so that an edit reaches the next one. */
  private protocol(): FieldProtocol {
    return readProtocol(researchIdentityDirs(this.h.workspace, this.h.env));
  }

  private progress(): void {
    this.h.bus.emit({ type: "research.progress", runId: this.s.id, text: this.s.experiments.map((e) => stepLine(this.s, e)).join(" · ") });
  }

  private runChanged(r: ExpRun): void {
    this.h.bus.emit({ type: "research.run", runId: this.s.id, run: structuredClone(r) });
  }

  /** Opens phase 2 for the chosen ideas: a folder each, an engineer each (in turn). */
  start(ideas: readonly string[]): void {
    const s = this.s;
    const engineers = engineersOf(this.h.members);
    // Told once, not done silently: without an engineer, the scouts write the code.
    if (!s.experiments.length && !this.h.members.some((m) => m.role === "engineer")) this.h.warn(NO_ENGINEER);
    s.stage = 2;
    ideas.forEach((idea, i) => {
      if (s.experiments.some((e) => e.idea === idea)) return;
      const dir = join(s.written!.dir, "experiments", idea);
      mkdirSync(this.abs(dir), { recursive: true });
      s.experiments.push({
        idea, ...(this.h.flow === "develop" ? { flow: "develop" as const } : {}), dir, engineer: engineers[i % engineers.length]!.name, step: "contract", contracts: [],
        checks: [], evalFailure: null, frozen: null, fixRounds: 0, batch: null, reviews: [], verdict: null, ended: null, notes: null,
      });
    });
    this.progress();
  }

  // ------------------------------------------------------------------ the run setup

  newSetup(out: Omit<RunSetup, "version">): void {
    const s = this.s;
    const u: RunSetup = { version: s.runSetups.length + 1, ...structuredClone(out) };
    s.runSetups.push(u);
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "setup", title: `Run setup v${u.version}`, text: setupText(u, s) });
  }

  /** What is wrong with a run setup the advisor wrote. */
  setupProblems(u: Omit<RunSetup, "version">): string[] {
    const problems: string[] = [];
    const ideas = this.s.experiments.map((e) => e.idea);
    const named = u.ideas.map((x) => x.idea);
    const missing = ideas.filter((i) => !named.includes(i));
    const extra = named.filter((i) => !ideas.includes(i));
    if (missing.length) problems.push(`action.run_setup.ideas must give every experiment's idea: ${missing.join(", ")} is missing`);
    if (extra.length) problems.push(`action.run_setup.ideas names ${extra.join(", ")}, which is not an experiment of this run (${ideas.join(", ")})`);
    if (new Set(named).size !== named.length) problems.push("action.run_setup.ideas names an idea twice");
    if (u.max_run_minutes !== null && (!Number.isInteger(u.max_run_minutes) || u.max_run_minutes < 1)) {
      problems.push("action.run_setup.max_run_minutes must be a whole number of minutes, 1 or more, or null when the user sets no limit");
    }
    if (u.max_compute_hours !== null && !(u.max_compute_hours > 0)) problems.push("action.run_setup.max_compute_hours must be positive, or null");
    if (u.elsewhere.kind === "none" && u.ideas.some((x) => x.pilot === "elsewhere" || x.full === "elsewhere")) {
      problems.push("action.run_setup.elsewhere.kind is none, but an idea runs elsewhere: name where (colab, server, cluster), or run it on this machine");
    }
    const here = u.ideas.filter((x) => x.pilot === "local" || x.full === "local").map((x) => x.idea);
    if (here.length && !u.local.hardware?.trim()) {
      problems.push(`action.run_setup.local.hardware is empty, but ${here.join(", ")} runs on this machine: give its hardware, as the user said or agentduo read it`);
    }
    if (!u.local.environment.trim()) problems.push("action.run_setup.local.environment is empty: say the environment to run in");
    if (!u.data.trim()) problems.push("action.run_setup.data is empty: say where the data comes from and where it goes");
    return problems;
  }

  private setupQuestion(): ClarificationQuestion {
    const u = latestSetup(this.s)!;
    const at = (p: RunPlace) => (p === "local" ? "here" : p === "remote" ? `on ${u.remote?.host ?? "the server"}` : "elsewhere");
    const where = u.ideas.map((x) => `${x.idea}: pilot ${at(x.pilot)}, full ${at(x.full)}`).join("; ");
    return {
      id: "decision", header: "Run setup", multiSelect: false,
      question: `Approve run setup v${u.version}? ${where}. ` +
        (runsHere(u) ? `Each run here ${stopsText(u)}; ${this.limitText(u)}. `
          : "No experiment runs here: only the evaluator checks and the scoring. ") +
        (u.ideas.some((x) => x.pilot === "elsewhere" || x.full === "elsewhere")
          ? handoverOf(u) === "together"
            ? `Batches run ${awayText(u)} are handed over together: every experiment's pilots at once, then every full batch, each time with one runbook of every command. `
            : `Batches run ${awayText(u)} are handed over each on its own, as soon as it is ready. `
          : "") +
        "Every batch is still shown to you, command by command, before anything runs.",
      options: [{ id: APPROVE, label: "Approve", description: "The PI writes the contracts" }, { id: CHANGE, label: "Ask for changes", description: "Tell the advisor what to change, in your own words" }],
    };
  }

  // ------------------------------------------------------------------ deterministic steps

  /** One step agentduo takes by itself in phase 2; true when it took one. */
  advance(advisorBusy: boolean): boolean {
    const s = this.s;
    const u = latestSetup(s);
    // The autopilot turned on after this setup was written (or its place changed since): its own version of it, every
    // batch at its place with its hours, which it approves next; the batches that moves and that have not run (queued,
    // or handed over with nothing brought back) are asked again under it, and it answers them.
    const ap = s.autopilot;
    if (u && !u.declined && ap && autopiloted(s) && !fitsAutopilot(u, ap) && !advisorBusy) {
      const { version: _version, declined: _declined, ...rest } = u;
      this.newSetup(autopilotSetup(rest, ap));
      this.h.autopilotLine(`wrote run setup v${s.runSetups.length}: v${u.version} with every batch ${placeText(ap)}, and the autopilot's hours.`);
      return true;
    }
    if (u && !u.declined && u.version !== s.approvedRunSetup && !s.waiting && !advisorBusy) {
      this.h.ask("run_setup", this.setupQuestion());
      return true;
    }
    if (s.approvedRunSetup === null) return false;
    if (this.poll()) return true;
    if (this.prepare()) return true;
    for (const e of s.experiments) {
      if (!this.live(e)) continue;
      if (e.step === "eval" && !e.batch) {
        this.proposeEvalCheck(e);
        return true;
      }
      if (e.step === "develop" && !this.currentRound(e) && !e.devDue) {
        // The first round implements the idea as planned; after a protocol revision, the version selected before it is measured again.
        if (!e.rounds?.length) {
          this.startRound(e, null);
          return true;
        }
        if (this.remeasureDue(e) && this.remeasure(e)) return true;
      }
      // Before the confirmation, the rehearsal on dev of the core runs that never ran with the method's copy.
      if (e.step === "confirm" && !e.batch && !e.deviating && !e.followup && !e.rehearsalFailure) {
        if (this.rehearsalDue(e) ? this.proposeRehearsal(e) : this.proposeConfirm(e)) return true;
      }
      if (s.stage === 2 && this.openFollowups()) return true;
    }
    if (!s.waiting) {
      // A contract its checks did not pass: you decide whether the PI revises it (a version more, or until the critic agrees).
      if (this.contestedToAsk().length) {
        this.askContracts();
        return true;
      }
      // An experiment the critic still sent back at its fix limit: you decide whether its engineer goes on fixing it.
      if (this.fixesToAsk().length) {
        this.askFixes();
        return true;
      }
      // Development reached a stop (the target met, or stalled), and the advisor told you: what next.
      const due = s.experiments.find((e) => this.live(e) && e.step === "develop" && e.devDue && s.told.includes(developmentKey(e)));
      if (due) {
        this.h.ask("develop", this.developQuestion(due), due.idea);
        return true;
      }
      // A batch you wrote about instead of deciding waits until the advisor answered them; one handed over together waits for the others.
      const held = (b: Batch) => b.heldUntil !== undefined && (advisorBusy || s.advisorSeen < b.heldUntil);
      for (const b of s.batches) {
        if (b.decision !== null || held(b)) continue;
        const group = handoverGroup(s, b, held);
        if (!group) continue;
        this.h.ask("batch", this.batchQuestion(group), group.map((x) => x.id).join(","));
        return true;
      }
      const away = s.batches.find((b) => b.decision === "elsewhere" && !held(b) && this.runsOf(b).some((r) => r.state === "waiting"));
      if (away) {
        const group = this.handedWith(away);
        // Handed over before runbooks were written (an older run): its runbook now, since the question points to it.
        if (!away.handover) {
          for (const x of group) x.handover = group.map((y) => y.id).join(",");
          this.writeRunbook(group);
        }
        // The advisor first tells you what the runbook holds (`untold`); then the outputs are asked for.
        if (s.told.includes(handoverKey(away.handover!))) {
          this.h.ask("upload", this.uploadQuestion(group), group.map((x) => x.id).join(","));
          return true;
        }
      }
    }
    if (this.startQueued()) return true;
    for (const e of s.experiments) if (this.live(e) && e.batch && (this.seedsIgnored(e) || this.settle(e))) return true;
    return false;
  }

  /** Every experiment ended, and nothing of phase 2 runs: the phase's record, its numbers and its last answer. */
  finish(): boolean {
    const s = this.s;
    if (s.answered.includes(2) || !s.experiments.length || s.experiments.some((e) => e.step !== "done") || this.contestedToAsk().length || this.fixesToAsk().length) return false;
    if (s.waiting?.kind === "contracts" || s.waiting?.kind === "fixes") return false;
    if (s.runs.some((r) => r.state === "running" || r.state === "queued" || r.state === "waiting")) return false;
    // The brief's comparisons are answered first (the PI, a critic's check, the follow-ups they open).
    if (this.evidenceNext()) return false;
    const doc = experimentsDoc(s);
    this.h.writeDossierFile("EXPERIMENTS.md", doc);
    if (s.assets?.length) this.h.writeDossierFile("experiments/ASSETS.md", assetsDoc(s));
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "experiments", title: "Experiments", text: doc });
    // The advisor tells you what came of them (`phase 2`, its occasion experiments_done); the gate waits for it.
    s.answered.push(2);
    this.h.refreshReport();
    this.progress();
    return true;
  }

  /** EXPERIMENTS.md (and ASSETS.md) again, once a simulated review's work reopened or added an experiment and it ended. */
  refreshDocs(): void {
    const s = this.s;
    this.h.writeDossierFile("EXPERIMENTS.md", experimentsDoc(s));
    if (s.assets?.length) this.h.writeDossierFile("experiments/ASSETS.md", assetsDoc(s));
  }

  /** Runs on this machine that ended since the last look (their exit record), or whose wrapper is gone without one. */
  private poll(): boolean {
    let changed = false;
    for (const r of this.s.runs) {
      if (r.state !== "running" || r.where !== "local") continue;
      const dir = this.abs(r.dir);
      const ex = readExit(dir);
      if (ex) {
        r.state = ex.timedOut ? "timed_out" : ex.code === 0 && !ex.error ? "done" : "failed";
        r.exit = ex.code;
        r.error = ex.timedOut ? `stopped after ${approvedSetup(this.s)?.max_run_minutes ?? "its"} min` : ex.error ?? (ex.signal ? `ended by ${ex.signal}` : null);
        r.endedAt = ex.endedAt;
        r.pid = null;
        if (r.kind === "eval") {
          r.metrics = readMetrics(join(dir, "metrics.json"));
          if (r.state === "done" && !r.metrics) r.scoreError = "the evaluator wrote no metrics.json of numbers";
        } else if (r.kind !== "env") r.outputsDigest = treeDigest(join(dir, "outputs"));
      } else if (!r.pid || !alive(r.pid)) {
        r.state = "lost";
        r.error = "its wrapper ended without an exit record (the machine restarted, or it was killed)";
        r.endedAt = nowIso();
        r.pid = null;
      } else continue;
      this.s.compute.sec += Math.max(0, (Date.parse(r.endedAt!) - Date.parse(r.startedAt ?? r.endedAt!)) / 1000);
      this.runChanged(r);
      changed = true;
    }
    if (changed) {
      this.h.save();
      this.progress();
    }
    return changed;
  }

  /** Hours of runs on this machine (and on the autopilot's server) so far, the running ones' time included. */
  private usedHours(): number {
    const now = Date.now();
    const running = this.s.runs.filter((r) => r.state === "running" && (r.where === "local" || r.where === "remote") && r.startedAt)
      .reduce((n, r) => n + Math.max(0, (now - Date.parse(r.startedAt!)) / 1000), 0);
    return (this.s.compute.sec + running) / 3600;
  }

  /** The hours of runs here in all (null: no limit, the default; development needs no machine-hours limit). */
  limitHours(): number | null {
    return this.s.compute.limitHours ?? approvedSetup(this.s)?.max_compute_hours ?? this.h.cfg.research.limits.max_compute_hours;
  }

  private limitText(u: RunSetup): string {
    const hours = u.max_compute_hours ?? this.h.cfg.research.limits.max_compute_hours;
    return hours === null ? "no limit on the hours of runs here in all" : `${hours} h of runs here in all`;
  }

  /** Why no more runs may start on this machine (the hours of runs reached), or null. */
  computeStop(): string | null {
    const limit = this.limitHours();
    if (limit === null) return null;
    const used = this.usedHours();
    return used >= limit ? `${used.toFixed(2)} h of runs on this machine reached the limit of ${limit} h` : null;
  }

  /** Runs wait for a run on this machine to start (the hours reached), and none runs. */
  heldByCompute(): boolean {
    return this.s.runs.some((r) => r.state === "queued") && !this.s.runs.some((r) => r.state === "running") && this.computeStop() !== null;
  }

  /** Why the run waits on nothing but a confirmation that cannot start (its saved copy missing or changed), or null. */
  heldByConfirm(): string | null {
    if (this.s.waiting || this.s.runs.some((r) => r.state === "running" || r.state === "queued")) return null;
    const e = this.s.experiments.find((x) => x.step === "confirm" && x.confirmPending);
    return e ? `${e.idea}'s confirmation cannot start: ${e.confirmPending}` : null;
  }

  /** The hours of runs here raised by one more allowance (the user decided to go on). */
  raiseCompute(): string | null {
    if (!this.computeStop()) return null;
    const add = approvedSetup(this.s)?.max_compute_hours ?? this.h.cfg.research.limits.max_compute_hours ?? this.limitHours()!;
    this.s.compute.limitHours = Math.ceil((this.usedHours() + add) * 100) / 100;
    return `hours of runs on this machine raised to ${this.s.compute.limitHours}`;
  }

  private startQueued(): boolean {
    const s = this.s;
    // The autopilot's "N at once" holds here as on a server; else the configured limit.
    const max = s.autopilot?.parallel ?? this.h.cfg.research.limits.max_parallel_runs;
    const minutes = approvedSetup(s)?.max_run_minutes ?? null;
    let started = false;
    const running = () => s.runs.filter((x) => x.state === "running" && x.where === "local");
    for (const r of s.runs) {
      if (r.state !== "queued" || r.where !== "local" || !this.startable(r, this.envRunning("local"))) continue;
      if (running().length >= max) break;
      // A run marked alone (it measures time or memory) runs with nothing else here: it waits for the place to empty, in
      // its turn, and nothing starts beside it.
      if (running().some((x) => x.alone) || (r.alone && running().length)) break;
      if (this.computeStop()) break;
      const dir = this.abs(r.dir);
      try {
        rmSync(join(dir, "exit.json"), { force: true });
        if (r.kind === "env") mkdirSync(dir, { recursive: true });
        else if (r.kind !== "eval") mkdirSync(join(dir, "outputs"), { recursive: true });
        if (!existsSync(this.abs(r.cwd))) throw new Error(`its folder ${posix(r.cwd)} does not exist`);
        r.pid = launchRun(join(this.h.storeDir, "tools"), { command: r.command, cwd: this.abs(r.cwd), dir, timeoutMs: minutes ? minutes * 60_000 : null }, this.h.env);
        r.state = "running";
        r.startedAt = nowIso();
      } catch (e) {
        r.state = "failed";
        r.error = `could not start: ${(e as Error).message}`;
        r.endedAt = nowIso();
      }
      this.runChanged(r);
      started = true;
      if (r.alone && r.state === "running") break;
    }
    if (started) {
      this.h.save();
      this.progress();
    }
    return started;
  }

  // ------------------------------------------------------------------ batches

  private nextRunId(): string {
    return `R${this.s.runs.length + 1}`;
  }

  private newBatch(e: Experiment, kind: Batch["kind"], by: string): Batch {
    const b: Batch = { id: `B${this.s.batches.length + 1}`, idea: e.idea, kind, runs: [], by, at: nowIso(), decision: null, decidedAt: null };
    this.s.batches.push(b);
    e.batch = b.id;
    return b;
  }

  private addRun(b: Batch, over: Pick<ExpRun, "name" | "kind" | "purpose" | "command" | "cwd" | "seed" | "subset" | "minutes"> & Partial<Pick<ExpRun, "template" | "split" | "attempt" | "alone">> & { id: string; dir: string }): ExpRun {
    const r: ExpRun = {
      ...over, idea: b.idea, batch: b.id, where: null, state: "proposed", pid: null, startedAt: null, endedAt: null, exit: null, error: null, outputsDigest: null, metrics: null,
      scoredWith: null, scoreError: null,
    };
    this.s.runs.push(r);
    b.runs.push(r.id);
    this.runChanged(r);
    return r;
  }

  private frozenCopy(e: Experiment, version: number): string {
    return join(this.h.storeDir, "experiments", e.idea, `eval-v${version}`);
  }

  /** The evaluator check: eval/ copied out of the workspace (what is checked is what is frozen), and two runs of it. */
  private proposeEvalCheck(e: Experiment): void {
    const c = e.contracts.at(-1)!;
    const copy = this.frozenCopy(e, e.contracts.length);
    rmSync(copy, { recursive: true, force: true });
    copyTree(this.abs(join(e.dir, "eval")), copy);
    const b = this.newBatch(e, "eval", "agentduo");
    for (const which of ["sample", "wrong"] as const) {
      const id = this.nextRunId();
      const dir = join(e.dir, "runs", id);
      this.addRun(b, {
        id, dir, name: which, kind: "eval", purpose: which === "sample" ? "the evaluator on the PI's sample output" : "the evaluator on the PI's wrong output",
        command: evalCommand(c.eval.command, join(copy, ...c.eval[which].split("/")), this.abs(join(dir, "metrics.json"))), cwd: copy, seed: null, subset: false, minutes: null,
      });
    }
    this.h.bus.emit({ type: "research.document", runId: this.s.id, kind: "batch", title: `${b.id}: ${e.idea}'s evaluator check`, text: batchText(b, this.runsOf(b), copy) });
    // The develop flow's evaluator check runs at once: the approved run setup covers it.
    if (e.flow) this.autoApprove(b);
    this.h.save();
    this.progress();
  }

  /** A batch the approved run setup covers starts without a question, at its place by that setup (`AUTO`, and a develop flow's evaluator check). */
  private autoApprove(b: Batch): void {
    const u = approvedSetup(this.s);
    let place = placeOf(u, b);
    if (place === "remote" && !u?.remote) place = "local";
    this.approve([b], place, null, ` by run setup v${u?.version ?? "?"}`);
  }

  /** Batches approved to run at a place: their runs queued (or waiting for their outputs, elsewhere), and the decision recorded. */
  private approve(bs: readonly Batch[], picked: RunPlace, words: string | null, by = ""): void {
    const s = this.s;
    const at = picked === "local" ? "on this machine" : picked === "remote" ? `on ${approvedSetup(s)?.remote?.host ?? "the server"}` : "elsewhere";
    for (const b of bs) {
      b.decision = picked;
      b.decidedAt = nowIso();
      if (picked === "elsewhere") b.handover = bs.map((x) => x.id).join(",");
      for (const r of this.runsOf(b)) {
        r.where = picked;
        r.state = picked === "elsewhere" ? "waiting" : "queued";
        if (picked === "elsewhere") mkdirSync(this.abs(join(r.dir, "outputs")), { recursive: true });
        this.runChanged(r);
      }
      s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): run ${at}${by}${words ? `: ${words}` : ""}` });
    }
    if (picked === "elsewhere") this.writeRunbook(bs);
    if (words) this.h.userWords(`(about ${this.aboutText(bs)}, run ${at}) ${words}`);
  }

  private runsOf(b: Batch): ExpRun[] {
    return batchRuns(this.s, b.id);
  }

  /** The steps of a batch's environment so far, in order. */
  private envRunsOf(b: Batch): ExpRun[] {
    return [...(b.filesRun ? [b.filesRun] : []), ...(b.env?.runs ?? [])].map((id) => this.s.runs.find((r) => r.id === id)).filter((r): r is ExpRun => !!r);
  }

  /**
   * Where a batch's environment stands on its machine: ready (its runs may start), failed, a step still running, or the
   * step to run next (its check; after a failed check, its install; after the install, its check again).
   */
  private envState(b: Batch): "ready" | "failed" | "running" | keyof typeof ENV_STEP {
    const steps = this.envRunsOf(b);
    // The frozen files first, where the batch runs: changed, its runs never start.
    if (b.sums) {
      const files = steps.find((r) => r.name === ENV_STEP.files);
      if (!files) return "files";
      if (!ENDED.has(files.state)) return "running";
      if (files.state !== "done") return "failed";
    }
    if (!b.env) return "ready";
    const last = steps.filter((r) => r.name !== ENV_STEP.files).at(-1);
    if (!last) return "check";
    if (!ENDED.has(last.state)) return "running";
    const passed = last.state === "done";
    if (last.name === ENV_STEP.check) return passed ? "ready" : "install";
    if (last.name === ENV_STEP.install) return passed ? "again" : "failed";
    return passed ? "ready" : "failed";
  }

  /**
   * A queued run may start: one of a batch once the batch's environment is ready; a step of an environment while no
   * other one runs at its place (two installs into one environment at once could break it).
   */
  private startable(r: ExpRun, envRunning: boolean): boolean {
    if (r.kind === "env") return !envRunning;
    const b = this.s.batches.find((x) => x.id === r.batch);
    return !b || this.envState(b) === "ready";
  }

  private envRunning(where: RunPlace): boolean {
    return this.s.runs.some((x) => x.kind === "env" && x.where === where && (x.state === "running" || (x.state === "queued" && !!x.sent)));
  }

  /**
   * Each approved batch's environment, on the machine it runs on, before its runs: its check; when the check fails,
   * its install, then its check again. Its next step is queued here; a failed install, or a check that fails after it,
   * sends the experiment back to its engineer with the steps' logs.
   */
  private prepare(): boolean {
    let changed = false;
    for (const b of this.s.batches) {
      const e = this.exp(b.idea);
      if ((!b.env && !b.sums) || (b.decision !== "local" && b.decision !== "remote") || e.batch !== b.id) continue;
      const st = this.envState(b);
      // Ready: the environment can be made there, so the count of failed ones in a row starts again.
      if (st === "ready" && e.envRounds) {
        e.envRounds = 0;
        changed = true;
      }
      if (st === "ready" || st === "running") continue;
      if (st === "failed") this.envFailed(b);
      else if (st === "files" && b.decision === "local") this.checkFilesHere(b);
      else this.addEnvRun(b, st);
      changed = true;
    }
    if (changed) {
      this.h.save();
      this.progress();
    }
    return changed;
  }

  private addEnvRun(b: Batch, step: keyof typeof ENV_STEP): ExpRun {
    const e = this.exp(b.idea);
    const id = this.nextRunId();
    const purpose = step === "files" ? `checks that the files the protocol froze are unchanged where ${b.id} runs (their SHA-256)`
      : step === "check" ? `checks that what ${b.id}'s runs need is there, before they start`
        : step === "install" ? "installs what the check found missing" : `checks again after the install: ${b.id}'s runs start only if it passes`;
    const command = step === "files" ? sumsCommand(posix(relative(this.abs(e.dir), this.abs(b.sums!)))) : step === "install" ? b.env!.install : b.env!.check;
    const r: ExpRun = {
      id, idea: b.idea, batch: b.id, name: ENV_STEP[step], kind: "env", purpose, command, cwd: step === "files" ? e.dir : b.cwd ?? join(e.dir, "code"),
      seed: null, subset: false, minutes: null, where: b.decision as RunPlace, state: "queued", dir: join(e.dir, "runs", id), pid: null, startedAt: null, endedAt: null,
      exit: null, error: null, outputsDigest: null, metrics: null, scoredWith: null, scoreError: null,
    };
    this.s.runs.push(r);
    if (step === "files") b.filesRun = id;
    else b.env!.runs.push(id);
    this.runChanged(r);
    return r;
  }

  /** The frozen files checked on this machine, by agentduo itself: the check's run ends at once, its findings in its logs. */
  private checkFilesHere(b: Batch): void {
    const e = this.exp(b.idea);
    const r = this.addEnvRun(b, "files");
    // The batch's own sums file: the frozen data, and the saved copy its runs run where they run.
    const file = this.abs(b.sums!);
    const sums = existsSync(file) ? parseSums(readFileSync(file, "utf8")) : null;
    const problems = sums ? checkSums(this.abs(e.dir), sums) : [`${posix(b.sums!)}: the list of frozen files is missing`];
    const dir = this.abs(r.dir);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "stdout.log"), problems.length ? "" : `${(sums ?? []).map((x) => `${x.path}: OK`).join("\n")}\n`);
    writeFileSync(join(dir, "stderr.log"), problems.length ? `${problems.join("\n")}\n` : "");
    const now = nowIso();
    Object.assign(r, { where: "local", state: problems.length ? "failed" : "done", exit: problems.length ? 1 : 0, startedAt: now, endedAt: now, error: problems.length ? `${problems.length} frozen file(s) changed or missing` : null });
    this.runChanged(r);
  }

  /** A batch whose environment could not be readied: its runs never start, and its engineer mends the environment and proposes it again. */
  private envFailed(b: Batch): void {
    const e = this.exp(b.idea);
    const steps = this.envRunsOf(b);
    const last = steps.at(-1)!;
    const place = b.decision === "remote" ? `on ${this.serverOf()?.host ?? "the server"}` : "on this machine";
    const why = last.name === ENV_STEP.files ? "files the protocol froze changed or are missing there"
      : last.name === ENV_STEP.install ? "its install failed" : "its check still failed after the install";
    for (const r of this.runsOf(b)) {
      if (ENDED.has(r.state)) continue;
      Object.assign(r, { state: "skipped", error: `not run: ${b.id}'s environment was not ready ${place}`, endedAt: nowIso() });
      this.runChanged(r);
    }
    e.envFailure = `${b.id}'s environment was not ready ${place}: ${why}. Its steps, each run in code/:\n` +
      steps.map((r) => `- ${r.id} ${r.name}: \`${r.command}\` — ${r.state}${r.exit !== null ? `, exit ${r.exit}` : ""}${r.error ? ` (${r.error})` : ""}; its logs: ${posix(r.dir)}/` +
        `${this.tail(r, 20)}`).join("\n");
    e.batch = null;
    e.envRounds = (e.envRounds ?? 0) + 1;
    // A development round goes back to its engineer within the round; a confirmation's engineer mends its environment.
    const round = this.currentRound(e);
    if (e.step === "develop" && round) round.state = "proposed";
    // (A batch of changed code whose environment failed keeps its deviation: the next proposal carries it.)
    if (e.step === "confirm" && !e.followup) e.deviating ??= { why: "environment", review: null, words: null };
    const log = `${posix(last.dir)}/stderr.log`;
    this.h.warn(`${b.id} (${b.idea}, ${b.kind}): its environment was not ready ${place} (${why}; ${log}). Its runs did not start; ${e.engineer} mends the environment and proposes the batch again.`);
    if (autopiloted(this.s) && e.envRounds >= ENV_TRIES) {
      e.envRounds = 0;
      this.h.hold(`${e.idea}'s environment could not be readied ${place} in ${ENV_TRIES} tries (the last: ${why}; ${log}); it may need something only you can do there`);
    }
  }

  /** How batches are named in your words and the questions: "B2, I1's pilot batch", or "B8 and B9, the pilot batches of I1 and I3". */
  private aboutText(bs: readonly Batch[]): string {
    const b = bs[0]!;
    if (bs.length === 1) return b.kind === "eval" ? `${b.id}, the check of ${b.idea}'s evaluator` : `${b.id}, ${b.idea}'s ${b.kind} batch`;
    return `${andList(bs.map((x) => x.id))}, the ${b.kind} batches of ${andList(bs.map((x) => x.idea))}`;
  }

  private batchQuestion(bs: readonly Batch[]): ClarificationQuestion {
    const b = bs[0]!;
    const runs = bs.flatMap((x) => this.runsOf(x));
    const u = approvedSetup(this.s);
    const several = bs.length > 1;
    const local = { id: "local", label: "Run on this machine", description: `At most ${this.h.cfg.research.limits.max_parallel_runs} at once; each ${stopsText(u)}` };
    const skip = several
      ? { id: SKIP, label: "Skip these batches", description: "These experiments end here, without them" }
      : { id: SKIP, label: b.kind === "eval" ? "Skip it" : "Skip this batch", description: "The experiment ends here, without it" };
    if (b.kind === "eval") {
      return {
        id: "decision", header: "Evaluator check", multiSelect: false,
        question: `Run ${b.id}, the check of ${b.idea}'s evaluator (contract v${this.exp(b.idea).contracts.length}), on this machine? Only the PI's evaluator runs, on the ` +
          `PI's own sample output and on its wrong one; no experiment runs:\n${batchLines(runs)}\nYour own words alone go to the advisor, who answers them; this is asked again after.`,
        options: [local, { id: BACK, label: "Send it back to the PI", description: "The PI writes a new version of the contract; your words say what to change" }, skip],
      };
    }
    const away = awayText(u);
    const elsewhere = { id: "elsewhere", label: `I'll run them ${away}`, description: "You run each command there and bring back its outputs; agentduo scores them here with the frozen evaluator" };
    const server = u?.remote ? {
      id: "remote", label: `Run on ${u.remote.host}`.slice(0, 200),
      description: "Over SSH: agentduo copies the code there, starts each run, and brings its outputs back to score them here",
    } : null;
    const authors = [...new Set(bs.map((x) => x.by))];
    // A confirmation is agentduo's, from the saved copy as it ran: nothing to send back (a change of its code is a deviation).
    const back = b.kind === "confirm" && b.by === "agentduo" ? null : several
      ? { id: BACK, label: "Send them back", description: `${andList(authors)} propose${authors.length === 1 ? "s" : ""} them again; your words say what to change` }
      : { id: BACK, label: `Send it back to ${b.by}`, description: `${b.by} proposes the batch again; your words say what to change` };
    // Where the approved setup runs it is the answer to approve; the other place only when the setup uses it at all.
    const where = placeOf(u, b);
    const places = where === "remote" && server ? [server, ...(runsHere(u!) ? [local] : [])]
      : where === "local" ? [local, ...(!u || u.elsewhere.kind !== "none" ? [elsewhere] : []), ...(server ? [server] : [])]
        : [elsewhere, ...(!u || runsHere(u) ? [local] : [])];
    const whereText = where === "local" ? "on this machine" : where === "remote" && u?.remote ? `on ${u.remote.host}` : away;
    const tail = "\nYour own words alone go to the advisor, who answers them; this is asked again after.";
    if (several) {
      return {
        id: "decision", header: `${b.kind === "pilot" ? "Pilot" : "Full"} batches`, multiSelect: false,
        question: `Approve ${this.aboutText(bs)}, together (${runs.length} runs)? The approved run setup hands them over together, ${away}: agentduo writes ` +
          "RUNBOOK.md and run_all.sh with every command into the experiments folder, then asks once for all their outputs. Only these commands run:\n" +
          bs.map((x) => `${x.id}, ${x.idea}'s ${x.kind} batch (by ${x.by}), each in ${posix(this.runsOf(x)[0]?.cwd ?? "")}:\n${envLines(x, true)}${batchLines(this.runsOf(x))}`).join("\n") + tail,
        options: [...places, ...(back ? [back] : []), skip],
      };
    }
    return {
      id: "decision", header: `Batch ${b.id}`, multiSelect: false,
      question: `Approve ${b.id}, ${b.idea}'s ${b.kind} batch (${runs.length} run${runs.length === 1 ? "" : "s"}, by ${b.by})? The approved run setup runs ` +
        `${b.idea}'s ${KIND_TEXT[b.kind]} ${whereText}.${this.confirmText(b)} Only these commands run, each in ` +
        `${posix(runs[0]?.cwd ?? "")}:\n${envLines(b, where === "elsewhere")}${batchLines(runs)}${tail}`,
      options: [...places, ...(back ? [back] : []), skip],
    };
  }

  /** Batches handed over whose runbook the advisor has not told you about yet, while they wait for their outputs: their ids (`Batch.handover`). */
  untold(): string | null {
    const s = this.s;
    for (const b of s.batches) {
      if (b.decision !== "elsewhere" || !b.handover || s.told.includes(handoverKey(b.handover))) continue;
      if (!s.experiments.some((e) => e.idea === b.idea && this.live(e))) continue;
      if (this.handedWith(b).some((x) => this.runsOf(x).some((r) => r.state === "waiting"))) return b.handover;
    }
    return null;
  }

  /** What the advisor is told of a hand-over: the batches, each run and what it is for, and what the results serve. */
  handoverSection(ids: string): string {
    const s = this.s;
    const bs = s.batches.filter((b) => b.handover === ids);
    if (!bs.length) return "";
    const u = approvedSetup(s);
    const kinds = new Set(bs.map((b) => b.kind));
    const ideas = [...new Set(bs.map((b) => b.idea))];
    const serves = [
      kinds.has("pilot") ? "A pilot batch is a small first batch: it shows that the code runs and that the frozen evaluator scores its outputs. A critic " +
        "reviews its outputs and logs, and the engineer then writes the full batch (or fixes the code first). Its numbers decide nothing, unless the full " +
        "batch never runs (then the verdict is on the pilot)." : "",
      kinds.has("full") ? "A full batch is the one the verdict comes from: agentduo scores each run with the frozen evaluator, aggregates the seeds, and " +
        "computes each experiment's verdict by its contract's rule (supported, refuted or inconclusive). The verdicts then decide what a paper can report." : "",
    ].filter(Boolean).join(" ");
    return [
      "## The hand-over",
      `agentduo handed over ${this.aboutText(bs)}, to run ${awayText(u)}, and wrote RUNBOOK.md (the steps, and every run with what it is for) and ` +
        `run_all.sh (every command, in order) in ${posix(this.abs(this.experimentsDir()))}. Once the user brings the outputs back, agentduo scores them here.`,
      ...bs.map((b) => `${b.id}, ${b.idea}'s ${b.kind} batch (by ${b.by}):\n${batchLines(this.runsOf(b))}`),
      `What the results are for: ${serves}`,
      "The experiments:",
      ...ideas.map((idea) => {
        const e = this.exp(idea);
        const c = this.frozenContract(e);
        const i = s.ideas.find((x) => x.id === idea);
        return `- ${idea}${i ? ` · ${i.title}: ${i.hypothesis}` : ""}${c ? `\n  Metrics: ${c.metrics.map((m) => `${m.key} (${m.better} is better)`).join(", ")}` : ""}`;
      }),
    ].join("\n\n");
  }

  /** What agentduo adds below the advisor's words about a hand-over: the runbook and the script, as links. */
  handoverFacts(): string {
    const dir = posix(this.experimentsDir());
    return `The runbook: [RUNBOOK.md](${dir}/RUNBOOK.md), and the script that runs every command: [run_all.sh](${dir}/run_all.sh).`;
  }

  /** The folder every experiment's code/ and runs/ are in (the runbook's), relative to the workspace. */
  private experimentsDir(): string {
    return join(this.dossier(), "experiments");
  }

  /** The batches handed over with `b` that still wait for their outputs (b first). */
  private handedWith(b: Batch): Batch[] {
    const ids = (b.handover ?? b.id).split(",");
    const waiting = (x: Batch) => x.decision === "elsewhere" && this.runsOf(x).some((r) => r.state === "waiting");
    return [b, ...this.s.batches.filter((x) => x !== b && ids.includes(x.id) && waiting(x))];
  }

  private uploadQuestion(bs: readonly Batch[]): ClarificationQuestion {
    const runs = bs.flatMap((x) => this.runsOf(x)).filter((r) => r.state === "waiting");
    const here = (rel: string) => posix(this.abs(rel));
    const ids = andList(bs.map((x) => x.id));
    const header = `Outputs of ${ids}`;
    return {
      id: "decision", header: header.length <= 40 ? header : `Outputs of ${bs.length} batches`, multiSelect: false,
      question: `${bs.some((x) => x.nothingBack) ? "Nothing came back yet: every run's outputs folder below is empty. " : ""}Bring back the outputs of ` +
        `${this.aboutText(bs)}, run ${awayText(approvedSetup(this.s))}. RUNBOOK.md in ${here(this.experimentsDir())} says how: copy that folder there (every ` +
        "experiment's code/ and runs/), run `bash run_all.sh` in the copy (each command runs in its experiment's code/ folder as it is, and writes into its run's " +
        "folder of the copy), then put each run's outputs back into its folder here, and what it printed into log.txt beside it:\n" +
        runs.map((r) => `- ${r.id} ${r.idea} ${r.name}: → ${here(r.dir)}/outputs/ (log: ${here(r.dir)}/log.txt)`).join("\n") +
        "\nThen choose Done: agentduo scores them here with the frozen evaluator. Your own words alone go to the advisor, who answers them; this is asked again after.",
      options: [
        { id: DONE, label: "Done: the outputs are in place", description: "agentduo scores them" },
        { id: SKIP, label: bs.length > 1 ? "Skip these batches" : "Skip this batch", description: bs.length > 1 ? "These experiments end here, without them" : "The experiment ends here, without it" },
      ],
    };
  }

  /**
   * RUNBOOK.md and run_all.sh in the experiments folder, for batches you will run elsewhere: every command in order, in
   * its experiment's code/, what it prints into log.txt beside its outputs. agentduo's words; the commands as approved.
   */
  private writeRunbook(bs: readonly Batch[]): void {
    if (!this.s.written) return;
    const root = this.abs(this.experimentsDir());
    const rel = (p: string) => posix(relative(root, this.abs(p))) || ".";
    const runs = bs.flatMap((x) => this.runsOf(x));
    const u = approvedSetup(this.s);
    const when = nowIso().slice(0, 16).replace("T", " ");
    const sh = [
      "#!/usr/bin/env bash",
      `# agentduo: ${this.aboutText(bs)}, handed over ${when} UTC. Run it in your copy of this folder: bash run_all.sh`,
      "# Each command runs in its experiment's code/ folder, as approved; what it prints goes into log.txt beside its outputs.",
      'here="$(cd "$(dirname "$0")" && pwd)"',
      "failed=0",
      ...bs.flatMap((b) => {
        const run = (r: ExpRun) => [
          `echo "== ${r.id} ${r.idea} ${r.name}"`,
          `mkdir -p "$here/${rel(r.dir)}/outputs"`,
          `(cd "$here/${rel(r.cwd)}" && ${r.command}) > "$here/${rel(r.dir)}/log.txt" 2>&1 || { echo "${r.id} failed: see ${rel(r.dir)}/log.txt"; failed=1; }`,
        ].join("\n");
        if (!b.env && !b.sums) return this.runsOf(b).map(run);
        // The files the protocol froze (unchanged, by their SHA-256), then its environment, in its code/: the check; when it
        // fails, the install, then the check again. Its runs only once that passed.
        const e = this.exp(b.idea);
        const log = rel(join(e.dir, "runs", `${b.id}-environment.log`));
        const ready = `ready_${b.id}`;
        const sums = b.sums ? posix(relative(this.abs(e.dir), this.abs(b.sums))) : null;
        return [
          [
            `echo "== ${b.id} ${b.idea}: ${sums ? (b.env ? "its frozen files and its environment" : "its frozen files") : "its environment"}"`,
            `mkdir -p "$here/${rel(join(e.dir, "runs"))}"`,
            `if (cd "$here/${rel(e.dir)}" || exit 1`,
            ...(sums ? [`  { ${sumsCommand(sums)}\n  } || exit 4`] : []),
            ...(b.env ? [
              `  cd ${posix(relative(this.abs(e.dir), this.abs(b.cwd ?? join(e.dir, "code"))))} || exit 1`,
              `  if { ${b.env.check}\n  }; then exit 0; fi`,
              `  { ${b.env.install}\n  } || exit 2`,
              `  { ${b.env.check}\n  } || exit 3`,
            ] : []),
            `) > "$here/${log}" 2>&1; then ${ready}=1; else ${ready}=0; echo "${b.id} is not ready to run (see ${log}): its runs are left out"; failed=1; fi`,
          ].join("\n"),
          ...this.runsOf(b).map((r) => `if [ "$${ready}" = 1 ]; then\n${run(r)}\nfi`),
        ];
      }),
      'exit "$failed"',
      "",
    ].join("\n");
    const md = [
      `# Runbook: ${andList(bs.map((x) => x.id))}`,
      "",
      `${this.aboutText(bs)}, handed over ${when} UTC to run ${awayText(u)}${u?.elsewhere.how ? ` (${u.elsewhere.how})` : ""}.`,
      "",
      `1. Copy this folder, \`${posix(root)}\`, ${awayText(u)}: every experiment's code/ and runs/ are in it.`,
      "2. There, in the copy: `bash run_all.sh`. It readies each batch's environment first (below), then runs every command below in order, each in " +
        "its experiment's code/ folder, and writes what it prints into log.txt beside the run's outputs.",
      `3. Copy each run's folder back here (its outputs/ and log.txt), into the same place under \`${posix(root)}\`.`,
      "4. Answer Done in agentduo: it scores them here with each experiment's frozen evaluator.",
      "",
      ...(bs.some((b) => b.env || b.sums) ? [
        "## Environments",
        "",
        "Before a batch's runs, run_all.sh checks that the files its protocol froze are unchanged (their SHA-256, listed in the experiment's frozen/ " +
          "folder), then readies its environment in its experiment's code/ folder: the check; when it fails, the install, then the check again. A " +
          "batch whose files changed, or whose check still fails, is left out; its log says why.",
        "",
        ...bs.filter((b) => b.env).map((b) => `- ${b.id} · ${b.idea}: what its code needs is in ${b.env!.files.join(", ")}\n  check: \`${b.env!.check}\`\n` +
          `  install: \`${b.env!.install}\`\n  log: ${rel(join(this.exp(b.idea).dir, "runs", `${b.id}-environment.log`))}`),
        "",
      ] : []),
      "## Runs",
      "",
      ...runs.map((r) => `- ${r.id} · ${r.idea} ${r.name}${r.subset ? " (subset)" : ""}${r.minutes ? `, about ${r.minutes} min` : ""}: ${r.purpose.replace(/\s*\n\s*/g, " ").trim()}\n` +
        `  in ${rel(r.cwd)}: \`${r.command}\`\n  outputs: ${rel(r.dir)}/outputs/`),
      "",
    ].join("\n");
    this.h.writeDossierFile("experiments/RUNBOOK.md", md);
    this.h.writeDossierFile("experiments/run_all.sh", sh);
  }

  /** A batch goes back to its author with what to change: the engineer's next batch, or the PI's next contract. */
  private sendBack(b: Batch, words: string | null, by: string): void {
    const s = this.s;
    const e = this.exp(b.idea);
    b.decision = SKIP;
    b.decidedAt = nowIso();
    this.skipRuns(this.runsOf(b));
    s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): sent back${by}${words ? `: ${words}` : ""}` });
    e.batch = null;
    if (b.kind === "eval") {
      e.evalFailure = `The user sent the check back${words ? `: ${words}` : ", without saying why"}`;
      this.contractRound(e, "the evaluator check was sent back");
    } else e.asked = words;
  }

  /** What is wrong with the advisor's sending back of a batch (action send_back). */
  sendBackProblems(a: { batch: string; change: string }): string[] {
    const b = this.s.batches.find((x) => x.id === a.batch.trim());
    const waiting = this.s.batches.filter((x) => x.decision === null).map((x) => x.id);
    if (!b || b.decision !== null) return [`action.send_back.batch '${a.batch}' is not a batch waiting for the user's decision (${waiting.join(", ") || "none waits"})`];
    if (b.kind === "confirm" && b.by === "agentduo") return [`action.send_back.batch ${b.id} is a confirmation: it runs the selected version's saved copy as it ran on dev, and cannot be sent back`];
    return a.change.trim() ? [] : ["action.send_back.change is empty: say what the user asked to change"];
  }

  /** The advisor sent a waiting batch back at your words (action send_back). */
  advisorSendsBack(a: { batch: string; change: string }): void {
    const b = this.s.batches.find((x) => x.id === a.batch.trim());
    if (!b || b.decision !== null) return;
    this.sendBack(b, a.change.trim(), " by the advisor, at your words");
    this.progress();
  }

  /** Your decision on a run setup, a batch or a batch's outputs. */
  decide(kind: ResearchWaiting["kind"], subject: string | undefined, a: ClarificationAnswer): void {
    const s = this.s;
    const words = a.otherText?.trim() || null;
    const picked = a.optionIds[0] ?? null;
    if (kind === "run_setup") {
      const u = latestSetup(s)!;
      if (picked === APPROVE) {
        const before = approvedSetup(s);
        s.approvedRunSetup = u.version;
        if (u.max_compute_hours !== null) s.compute.limitHours = Math.max(u.max_compute_hours, s.compute.limitHours ?? 0);
        s.decisions.push({ kind: "run_setup", at: nowIso(), text: `approved run setup v${u.version}${words ? `: ${words}` : ""}` });
        if (words) this.h.userWords(`(approving run setup v${u.version}) ${words}`);
        if (before) this.reopen(before, u);
        this.progress();
      } else {
        u.declined = true;
        this.h.userWords(`(about run setup v${u.version}) ${words ?? "Please change the run setup."}`);
      }
      return;
    }
    // The batches asked about (a hand-over of several: "B8,B9"); one decided since is left alone.
    const bs = (subject ?? "").split(",").map((id) => s.batches.find((x) => x.id === id)).filter((x): x is Batch => !!x);
    if (!bs.length) return;
    const about = this.aboutText(bs);
    if (kind === "batch") {
      const open = bs.filter((x) => x.decision === null);
      if (!open.length) return;
      if (picked === null && words) {
        // Your words alone on a batch are for the advisor: it answers or acts on them, and the batch is asked again after its turn.
        this.h.userWords(`(about ${about}) ${words}`);
        for (const x of open) x.heldUntil = s.messages.length;
        return;
      }
      if (picked === "local" || picked === "elsewhere" || (picked === "remote" && approvedSetup(s)?.remote)) {
        this.approve(open, picked as RunPlace, words);
      } else if (picked === BACK) {
        for (const b of open) this.sendBack(b, words, "");
      } else {
        for (const b of open) {
          b.decision = SKIP;
          b.decidedAt = nowIso();
          this.skipRuns(this.runsOf(b));
          s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): skipped` });
          this.skipped(this.exp(b.idea), b, `you skipped ${b.id}`);
        }
      }
      this.progress();
      return;
    }
    if (kind === "upload") {
      if (picked === null && words) {
        // Your words alone on the outputs are for the advisor, as on a batch: nothing is scored, and it is asked again after its turn.
        this.h.userWords(`(about the outputs of ${about}) ${words}`);
        for (const x of bs) x.heldUntil = s.messages.length;
        return;
      }
      if (words) this.h.userWords(`(about the outputs of ${about}) ${words}`);
      const waiting = bs.flatMap((x) => this.runsOf(x)).filter((r) => r.state === "waiting");
      if (!waiting.length) return;
      if (picked !== SKIP && !waiting.some((r) => this.broughtBack(r))) {
        // Done while every folder is empty: a mistake to point out, not every run's failure (which would start a fix round).
        for (const x of bs) x.nothingBack = true;
        return;
      }
      for (const b of bs) {
        delete b.nothingBack;
        const runs = this.runsOf(b).filter((r) => r.state === "waiting");
        if (!runs.length) continue;
        const e = this.exp(b.idea);
        if (picked === SKIP) {
          this.skipRuns(runs);
          s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): skipped before its outputs came back` });
          this.skipped(e, b, `you skipped ${b.id}`);
          continue;
        }
        for (const r of runs) {
          const out = this.abs(join(r.dir, "outputs"));
          r.endedAt = nowIso();
          if (this.broughtBack(r)) {
            r.state = "done";
            r.outputsDigest = treeDigest(out);
          } else {
            r.state = "failed";
            r.error = `no outputs were brought back into ${posix(r.dir)}/outputs`;
          }
          this.runChanged(r);
        }
        s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): outputs brought back` });
      }
      this.progress();
    }
  }

  /**
   * A new run setup approved over another: the batches it changes (where they run, or how they are handed over) that
   * have not run yet (queued here, or handed over with nothing brought back) are asked about again under it.
   */
  private reopen(before: RunSetup, now: RunSetup): void {
    const s = this.s;
    for (const b of s.batches) {
      if (b.kind === "eval" || b.decision === null || b.decision === SKIP) continue;
      const runs = this.runsOf(b);
      // Its environment's steps do not count as a run of it, unless one is under way.
      const unrun = runs.every((r) => (r.state === "queued" && !r.sent) || (r.state === "waiting" && !this.broughtBack(r))) &&
        !this.envRunsOf(b).some((r) => r.state === "running" || (r.state === "queued" && r.sent));
      const changed = placeOf(before, b) !== placeOf(now, b) || (b.decision === "elsewhere" && handoverOf(before) !== handoverOf(now));
      if (!runs.length || !unrun || !changed) continue;
      b.decision = null;
      b.decidedAt = null;
      // Handed over again, it is told again (its runbook is new).
      if (b.handover) s.told = s.told.filter((x) => x !== handoverKey(b.handover!));
      delete b.handover;
      delete b.nothingBack;
      delete b.heldUntil;
      for (const r of runs) {
        r.state = "proposed";
        r.where = null;
        this.runChanged(r);
      }
      // Its environment is readied again where it is approved next.
      this.skipRuns(this.envRunsOf(b));
      if (b.env) b.env.runs = [];
      delete b.filesRun;
      // One the setup covers is approved again at once, at its new place; the others are asked again.
      if (AUTO.has(b.kind)) this.autoApprove(b);
      else s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): asked again under run setup v${now.version}` });
    }
  }

  /** A run elsewhere whose outputs folder holds something. */
  private broughtBack(r: ExpRun): boolean {
    const out = this.abs(join(r.dir, "outputs"));
    return existsSync(out) && readdirSync(out).length > 0;
  }

  private skipRuns(runs: ExpRun[]): void {
    this.cancelRemote(runs);
    for (const r of runs) {
      if (ENDED.has(r.state)) continue;
      r.state = "skipped";
      r.endedAt = nowIso();
      this.runChanged(r);
    }
  }

  /** The rule on the experiment's last pilot, marked as such (null: no pilot was scored). */
  private pilotVerdict(e: Experiment) {
    const b = [...this.s.batches].reverse().find((x) => x.idea === e.idea && x.kind === "pilot" && x.decision !== SKIP);
    const c = this.frozenContract(e);
    if (!b || !c || !this.runsOf(b).some((r) => r.metrics)) return null;
    return verdictOf(c, this.runsOf(b), { batch: b, pilot: true, at: nowIso() });
  }

  private frozenContract(e: Experiment) {
    return e.frozen ? e.contracts[e.frozen.version - 1]! : null;
  }

  /**
   * A batch you skipped: a follow-up's closes its work (the verdict before it stays, the comparison it served open), an
   * extended batch leaves its values out; any other ends the experiment.
   */
  private skipped(e: Experiment, b: Batch, why: string): void {
    // A batch of changed code skipped: its deviation never ran, and none is recorded.
    if (b.deviation && !b.deviation.recorded) e.deviating = null;
    const f = b.followup ? this.followup(b.followup) : undefined;
    if (f) {
      f.state = "closed";
      f.outcome = why;
      e.followup = null;
    } else if (b.kind === "extended") e.extendedNote = why;
    else return this.end(e, why, b.kind === "full" ? this.pilotVerdict(e) : null);
    e.step = "done";
    e.batch = null;
    this.progress();
  }

  private end(e: Experiment, why: string, verdict: Experiment["verdict"]): void {
    e.step = "done";
    e.ended = why;
    e.verdict = verdict;
    e.batch = null;
    this.progress();
  }

  /**
   * A contract that must be written again (a revise, a failed evaluator check), unless it was the last round, or (until
   * agreed) its versions stopped improving: each version's problems are the blocking issues of the critic's revise, or
   * one for a version the critic passed whose evaluator check failed.
   */
  private contractRound(e: Experiment, why: string): void {
    e.batch = null;
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const counts = e.contracts.map((_, i) => {
      const check = e.checks.find((c) => c.version === i + 1 && c.verdict === "revise");
      return check ? check.issues.filter((x) => blocking.includes(x.severity)).length : 1;
    });
    const limit = this.contractLimit(e);
    if (outOfRounds(limit, e.contracts.length, counts)) {
      const stall = limit === UNTIL_AGREED ? ": two versions in a row left no fewer problems" : "";
      e.contested = true;
      this.end(e, `${CONTESTED} after ${e.contracts.length} version(s) (${why}${stall})`, null);
    } else e.step = "contract";
  }

  /** The contract versions an experiment may have: what you allowed when you sent it back, else the run's limit. */
  private contractLimit(e: Experiment) {
    return e.allowed ?? this.h.cfg.research.limits.max_contract_rounds;
  }

  // ------------------------------------------------------------------ the contracts the checks did not pass

  /** The experiments whose contract stayed contested and you were not asked about at its latest version. */
  contestedToAsk(): Experiment[] {
    return this.s.experiments.filter((e) => this.live(e) && contractContested(e) && e.roundsAsked !== e.contracts.length);
  }

  /** Contested contracts whose dossier is in your folder, before any gate let the run go on to the paper: /research continue revises them. */
  revisable(): boolean {
    const s = this.s;
    return s.stage === 2 && s.experiments.some(contractContested) && !!s.written && existsSync(this.abs(s.written.dir)) && !s.gates.some((g) => g.from === 2 && g.go);
  }

  /** /research continue: the contested contracts are asked about again, and the phase's end waits for them. */
  reopenContested(): void {
    const s = this.s;
    for (const e of s.experiments) if (contractContested(e)) delete e.roundsAsked;
    s.answered = s.answered.filter((n) => n !== 2);
    s.told = s.told.filter((x) => x !== "phase 2");
  }

  /**
   * Asks what becomes of the contested contracts: one more version, versions until the critic agrees (`research/rounds.ts`
   * ends them once they stop improving), or left as they are (no verdict); with several, which of them. The experiments
   * asked about are the request's subject.
   */
  private askContracts(): void {
    const s = this.s;
    const due = this.contestedToAsk().slice(0, MAX_OPTIONS);
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const title = (id: string) => s.ideas.find((i) => i.id === id)?.title ?? "";
    const state = (e: Experiment) => {
      const check = e.checks.find((c) => c.version === e.contracts.length && c.verdict === "revise");
      const open = (check?.issues ?? []).filter((x) => blocking.includes(x.severity));
      return check
        ? `version ${e.contracts.length}, ${open.length} blocking issue(s) open: ${open.map((x) => `${x.id} ${x.issue}`).join("; ")}`
        : `version ${e.contracts.length}, its evaluator check failed: ${(e.evalFailure ?? "").replace(/\n/g, " ")}`;
    };
    const one = due.length === 1 ? due[0]! : null;
    const names = due.map((e) => e.idea);
    const named = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    const rounds: ClarificationQuestion = {
      id: "rounds", header: "Contracts", multiSelect: false,
      question: (one
        ? `The checks did not pass the contract of ${one.idea} (${title(one.idea)}) at ${state(one)}.`.slice(0, 700)
        : `The checks did not pass the contracts of ${named}.`) +
        ` Revise ${one ? "it" : "them"}? Each new version answers the last check, and the critic and agentduo's run of the evaluator check it again; ` +
        "only a frozen contract runs experiments.",
      options: [
        { id: ONE_MORE, label: "One more version", description: "The PI writes one more version; still not passed, you are asked again" },
        { id: UNTIL, label: "Until agreed", description: "Versions go on until the checks pass one, or stop once two in a row leave no fewer problems" },
        { id: LEAVE, label: "Leave contested", description: "The experiment ends without a verdict" },
      ],
    };
    const which: ClarificationQuestion | null = one ? null : {
      id: "which", header: "Which contracts", multiSelect: true, question: "Which of them should the PI revise?",
      options: due.map((e) => ({ id: e.idea, label: `${e.idea} · ${title(e.idea)}`.slice(0, 200), description: state(e).slice(0, 1000) })),
    };
    this.h.ask("contracts", which ? [rounds, which] : rounds, names.join(","));
  }

  /** Your answer about the contested contracts: the chosen ones go back to the PI with the versions you allowed, the rest end as they are. */
  contractsDecided(answers: ClarificationAnswer[], subject: string | undefined): void {
    const s = this.s;
    const asked = (subject ?? "").split(",").map((id) => s.experiments.find((e) => e.idea === id && contractContested(e))).filter((e): e is Experiment => !!e);
    const rounds = answers.find((a) => a.questionId === "rounds");
    const which = answers.find((a) => a.questionId === "which");
    const words = rounds?.otherText?.trim() || null;
    const ids = rounds?.optionIds ?? [];
    // Your own words alone ask for one more version, with them.
    const mode = ids.includes(UNTIL) ? "until" : ids.includes(ONE_MORE) || (words && !ids.includes(LEAVE)) ? "one" : "leave";
    const picked = mode === "leave" ? [] : which ? asked.filter((e) => which.optionIds.includes(e.idea)) : asked;
    for (const e of asked) e.roundsAsked = e.contracts.length;
    for (const e of picked) {
      e.contested = false;
      e.step = "contract";
      e.ended = null;
      e.verdict = null;
      e.allowed = mode === "until" ? UNTIL_AGREED : e.contracts.length + 1;
      e.contractNote = words;
    }
    const left = asked.filter((e) => !picked.includes(e)).map((e) => e.idea);
    const text = [
      picked.length ? `sent the contract of ${picked.map((e) => e.idea).join(", ")} back to the PI ${mode === "until" ? "until the checks agree" : "for one more version"}` : "",
      left.length ? `left the contract of ${left.join(", ")} contested` : "",
    ].filter(Boolean).join("; ");
    s.decisions.push({ kind: "contracts", at: nowIso(), text: `${text}${words ? `: ${words}` : ""}` });
    this.progress();
  }

  // ------------------------------------------------------------------ the experiments stopped at the fix limit

  /** The fix rounds an experiment may have: what you allowed when you let its fixes go on, else the run's limit. */
  private fixLimit(e: Experiment): RoundLimit {
    return e.fixAllowed ?? this.h.cfg.research.limits.max_fix_rounds;
  }

  /** Each review of this kind that asked for a fix, by its blocking findings, the latest last. */
  private fixCounts(e: Experiment, kind: RunReview["kind"]): number[] {
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    return e.reviews.filter((r) => r.kind === kind && r.verdict === "fix").map((r) => r.findings.filter((f) => blocking.includes(f.severity)).length);
  }

  /**
   * A fix the critic asked for, counted: whether it is one round more than allowed, or (until agreed) the fixes stopped
   * getting better, two reviews of this kind in a row leaving no fewer blocking findings (`research/rounds.ts`).
   */
  private fixesOver(e: Experiment, kind: RunReview["kind"]): boolean {
    e.fixRounds++;
    const limit = this.fixLimit(e);
    return limit === UNTIL_AGREED ? stalled(this.fixCounts(e, kind)) : e.fixRounds > limit;
  }

  /**
   * The experiment ends without a verdict: a pilot that needs a fix tests nothing yet, and a full batch whose audit still
   * asks for one has a verdict nobody found sound. You are asked whether the fixes go on (`askFixes`).
   */
  private stopAtFixes(e: Experiment, kind: NonNullable<Experiment["fixStopped"]>, unaudited: Verdict | null): void {
    const stall = this.fixLimit(e) === UNTIL_AGREED ? ", and two reviews in a row left no fewer blocking findings" : "";
    e.fixStopped = kind;
    this.end(e, `the ${FIX_TEXT[kind]} still needed a fix after ${e.fixRounds - 1} round(s)${stall}` +
      `${unaudited ? ` (its unaudited verdict: ${unaudited.result})` : ""}`, null);
  }

  /** The experiments stopped at the fix limit that you were not asked about since. */
  fixesToAsk(): Experiment[] {
    return this.s.experiments.filter((e) => this.live(e) && stoppedAtFixes(e) && e.fixAsked !== e.fixRounds);
  }

  /** Experiments stopped at the fix limit, whose dossier is in your folder: /research continue asks again about them, also once the paper is written. */
  fixable(): boolean {
    const s = this.s;
    return s.stage >= 2 && s.experiments.some((e) => stoppedAtFixes(e)) && !!s.written && existsSync(this.abs(s.written.dir));
  }

  /**
   * /research continue: phase 2 again, the experiments stopped at the fix limit asked about again; its end and the gate to
   * the paper come after them (a paper already written is set aside when the next one starts).
   */
  reopenFixes(): void {
    const s = this.s;
    for (const e of s.experiments) if (stoppedAtFixes(e)) delete e.fixAsked;
    if (s.gates.some((g) => g.from === 2 && g.go)) s.reopenedAfter = s.gates.length;
    s.stage = 2;
    s.answered = s.answered.filter((n) => n !== 2 && n !== 3);
    s.told = s.told.filter((x) => x !== "phase 2" && x !== "phase 3");
    this.progress();
  }

  /**
   * Where an experiment stopped at the fix limit, in words: its batch, its rounds, how the blocking findings went review
   * by review, then those still open (each by its id and first sentence: a critic's findings run long, and a question is short).
   */
  private fixState(e: Experiment): string {
    const kind = stoppedAtFixes(e)!;
    if (kind === "rehearsal") {
      return `${e.idea}'s rehearsal before the confirmation still failed after ${e.fixRounds - 1} fix round(s): ${(e.rehearsalFailure ?? "").split("\n").slice(0, 3).join(" ")}`;
    }
    const review = [...e.reviews].reverse().find((r) => r.verdict === "fix");
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const open = (review?.findings ?? []).filter((f) => blocking.includes(f.severity));
    const limit = this.fixLimit(e);
    const first = (text: string) => {
      const line = text.trim().split(/(?<=\.)\s/)[0]!;
      return line.length > 100 ? `${line.slice(0, 99)}…` : line;
    };
    return `${e.idea}'s ${FIX_TEXT[kind]}${review ? ` (${review.batch})` : ""} after ${e.fixRounds - 1} fix round(s) ` +
      `(${limit === UNTIL_AGREED ? "until the critic agrees" : `at most ${limit}`}); blocking findings by review: ${this.fixCounts(e, review?.kind ?? kind).join(", ")}; ` +
      `${open.length} open: ${open.map((f) => `${f.id} (${first(f.issue)})`).join(", ")}`;
  }

  /**
   * Asks whether the engineers of the experiments stopped at the fix limit go on fixing them: one more round, rounds until
   * the critic agrees (`research/rounds.ts` ends them once they stop getting better), or left without a verdict; with
   * several, which of them. The experiments asked about are the request's subject.
   */
  private askFixes(): void {
    const s = this.s;
    const due = this.fixesToAsk().slice(0, MAX_OPTIONS);
    const title = (id: string) => s.ideas.find((i) => i.id === id)?.title ?? "";
    const one = due.length === 1 ? due[0]! : null;
    const names = due.map((e) => e.idea);
    const named = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    const rounds: ClarificationQuestion = {
      id: "rounds", header: "Fixes", multiSelect: false,
      question: (one ? `The critic still asks for a fix of ${this.fixState(one)}.`.slice(0, 700) : `The critic still asks for fixes of ${named} at their fix limit.`) +
        ` Go on fixing ${one ? "it" : "them"}? Each round, the engineer answers the findings and a new batch runs; the contract and the evaluator stay ` +
        "frozen, so a fix makes the code follow the contract and never changes what counts as a result." +
        (due.some((e) => stoppedAtFixes(e) === "confirm")
          ? " A fix of a confirmation changes the code after its test results were seen: a deviation the paper states, and its result is " +
            "exploratory unless fresh held-out data confirms it; the verdict before it stays on record."
          : ""),
      options: [
        { id: ONE_MORE, label: "One more round", description: "Its engineer fixes it once more; sent back again, you are asked again" },
        { id: UNTIL, label: "Until agreed", description: "Rounds go on until the critic passes it, or stop once two reviews in a row leave no fewer blocking findings" },
        { id: LEAVE, label: "Leave without a verdict", description: "The experiment ends without a verdict, and no paper reports it; /research continue asks again" },
      ],
    };
    const which: ClarificationQuestion | null = one ? null : {
      id: "which", header: "Which experiments", multiSelect: true, question: "Which of them should their engineers go on fixing?",
      options: due.map((e) => ({ id: e.idea, label: `${e.idea} · ${title(e.idea)}`.slice(0, 200), description: this.fixState(e).slice(0, 1000) })),
    };
    this.h.ask("fixes", which ? [rounds, which] : rounds, names.join(","));
  }

  /** Your answer about the experiments stopped at the fix limit: the chosen ones go back to their engineers with the rounds you allowed, the rest stay without a verdict. */
  fixesDecided(answers: ClarificationAnswer[], subject: string | undefined): void {
    const s = this.s;
    const asked = (subject ?? "").split(",").map((id) => s.experiments.find((e) => e.idea === id && stoppedAtFixes(e))).filter((e): e is Experiment => !!e);
    const rounds = answers.find((a) => a.questionId === "rounds");
    const which = answers.find((a) => a.questionId === "which");
    const words = rounds?.otherText?.trim() || null;
    const ids = rounds?.optionIds ?? [];
    // Your own words alone ask for one more round, with them.
    const mode = ids.includes(UNTIL) ? "until" : ids.includes(ONE_MORE) || (words && !ids.includes(LEAVE)) ? "one" : "leave";
    const picked = mode === "leave" ? [] : which ? asked.filter((e) => which.optionIds.includes(e.idea)) : asked;
    for (const e of asked) e.fixAsked = e.fixRounds;
    for (const e of picked) {
      const kind = stoppedAtFixes(e)!;
      // Back to the step the review sent it from; an older run's "inconclusive" on the pilot was no verdict.
      e.step = kind === "pilot" ? "code" : kind === "assets" ? "assets" : kind === "dev" ? "develop" : kind === "confirm" || kind === "rehearsal" ? "confirm" : "full";
      e.batch = null;
      e.verdict = null;
      e.ended = null;
      delete e.fixStopped;
      // A development round goes back to its engineer; a confirmation's code changes, as you allowed (a deviation).
      const round = this.currentRound(e);
      if (kind === "dev" && round) round.state = "proposed";
      if (kind === "confirm") e.deviating = { why: "audit", review: [...e.reviews].reverse().find((r) => r.kind === "confirm")?.batch ?? null, words };
      e.fixAllowed = mode === "until" ? UNTIL_AGREED : e.fixRounds;
      e.fixNote = words;
    }
    const goes = picked.map((e) => e.idea).join(", ");
    const left = asked.filter((e) => !picked.includes(e)).map((e) => e.idea);
    const text = [
      picked.length ? (mode === "until" ? `let the fixes of ${goes} go on until the critic agrees` : `let ${goes} have one more fix round`) : "",
      left.length ? `left ${left.join(", ")} without a verdict` : "",
    ].filter(Boolean).join("; ");
    s.decisions.push({ kind: "fixes", at: nowIso(), text: `${text}${words ? `: ${words}` : ""}` });
    this.progress();
  }

  /** The step after a batch whose runs all ended and were scored; true when it took one. */
  private settle(e: Experiment): boolean {
    const b = this.s.batches.find((x) => x.id === e.batch);
    if (!b || b.decision === null || b.decision === SKIP || !batchSettled(this.s, b.id)) return false;
    const runs = this.runsOf(b);
    if (e.step === "eval") {
      const c = e.contracts.at(-1)!;
      const of = (name: string) => runs.find((r) => r.name === name);
      const failed = runs.filter((r) => r.state !== "done").map((r) => `${r.id} (${r.name}) ${r.state}${r.error ? `: ${r.error}` : ""}${this.tail(r)}`);
      const problems = [...failed, ...evalCheckProblems(c, of("sample")?.metrics ?? null, of("wrong")?.metrics ?? null)];
      if (problems.length) {
        e.evalFailure = problems.map((p) => `- ${p}`).join("\n");
        this.contractRound(e, "the evaluator check failed");
      } else if (e.flow) {
        // The develop flow freezes the protocol only once its assets passed: they come first.
        e.evalFailure = null;
        e.step = "assets";
        e.batch = null;
      } else {
        this.freeze(e);
        e.evalFailure = null;
        e.step = "code";
        e.batch = null;
      }
    } else if (e.step === "assets") {
      this.record(e, b, runs);
      e.step = "asset_review";
    } else if (e.step === "code") {
      e.step = "pilot_review";
    } else if (e.step === "full") {
      e.verdict = verdictOf(this.frozenContract(e)!, runs, { batch: b, pilot: false, at: nowIso() });
      const exploratory = this.exploratoryOf(e);
      if (exploratory) e.verdict.exploratory = exploratory;
      e.step = "audit";
    } else if (e.step === "develop") {
      // A round's last batch: a promising candidate runs on the check seeds too; then the critic reviews the round.
      const r = this.currentRound(e);
      if (!r || r.state !== "running" || r.batches.at(-1) !== b.id) return false;
      if (!(b.pass === "first" && this.checkPass(e, r, b))) r.state = "review";
    } else if (e.step === "confirm" && b.pass === "rehearsal") {
      this.rehearsed(e, b, runs);
    } else if (e.step === "confirm") {
      // A run that crashed, was lost or ran out of time runs once more, as it was (the same copy, seed and split), in the same batch.
      if (this.retry(b, runs)) {
        this.h.save();
        this.progress();
        return true;
      }
      // A batch of changed code ran: its deviation is on record (and its exposure) before the verdict reads them.
      this.recordDeviation(e, b);
      const f = b.followup ? this.followup(b.followup) : undefined;
      if (f && e.verdict?.batch) {
        // A follow-up: for the metrics it names, its values replace the confirmation's for every run and seed it measured;
        // the verdict before it is kept, with its inputs.
        const before = e.verdict;
        (e.verdicts ??= []).push(before);
        const base = this.s.batches.find((x) => x.id === before.batch)!;
        e.verdict = this.coreVerdict(e, base, [...(before.fills ?? []), { batch: b.id, metrics: [...new Set(f.items.map((x) => x.metric))] }]);
      } else e.verdict = this.coreVerdict(e, b, []);
      e.testLooks = (e.testLooks ?? 0) + 1;
      e.step = "confirm_review";
    } else if (e.step === "extended") {
      if (this.retry(b, runs)) {
        this.h.save();
        this.progress();
        return true;
      }
      e.testLooks = (e.testLooks ?? 0) + 1;
      e.step = "extended_review";
    } else return false;
    this.h.save();
    this.progress();
    return true;
  }

  /**
   * The verdict on the core runs of a confirm batch and the follow-ups that filled it, each run and seed once: every
   * measurement the contract asks for must be there (one missing, named by run, seed and metric, leaves it inconclusive).
   */
  private coreVerdict(e: Experiment, b: Batch, fills: NonNullable<Verdict["fills"]>): Verdict {
    const c = coreContract(this.methodContract(e));
    const runs = this.verdictRunsOf({ batch: b.id, fills });
    const v = verdictOf(c, runs, { batch: b, pilot: false, at: nowIso() });
    const missing = missingMeasures(c, runs, testSeeds(c));
    e.missing = missing;
    if (fills.length) v.fills = fills;
    const exploratory = this.exploratoryOf(e);
    if (exploratory) v.exploratory = exploratory;
    if (!missing.length) return v;
    return { ...v, result: "inconclusive", reasons: [`measurements missing: ${missingText(missing)}`, ...v.reasons.filter((x) => !/: holds \(/.test(x))] };
  }

  /** The runs a verdict rests on (its batch's latest attempts, filled by its follow-ups). */
  verdictRunsOf(v: Pick<Verdict, "batch" | "fills">): ExpRun[] {
    return verdictRuns(v, (id) => {
      const b = this.s.batches.find((x) => x.id === id);
      return b ? this.runsOf(b) : [];
    });
  }

  followup(id: string): Followup | undefined {
    return this.s.followups?.find((f) => f.id === id);
  }

  /** The contract's extended runs (run after the verdict), of the method's protocol version. */
  private extendedRuns(e: Experiment): RequiredRun[] {
    return e.flow ? this.methodContract(e).runs.filter((r) => !isCore(r)) : [];
  }

  /** The confirm batch the method's verdict rests on (its exec folder holds the confirmed code). */
  private methodBatch(e: Experiment): Batch | undefined {
    return this.s.batches.find((x) => x.id === e.verdict?.batch);
  }

  /** The files of a saved copy that differ from the confirmed method's (added, changed or gone). */
  private changedFromMethod(e: Experiment, copy: SavedCopy | undefined): string[] {
    const m = e.method;
    if (!m || !copy) return [];
    const before = new Map(m.copy.files.map((f) => [f.path, f.sha256]));
    const now = new Map(copy.files.map((f) => [f.path, f.sha256]));
    return [...new Set([...before.keys(), ...now.keys()])].filter((p) => before.get(p) !== now.get(p)).sort();
  }

  /** The contract in force and its evaluator frozen; in the develop flow with its assets (the latest asset batch's) and their files' SHA-256. */
  private freeze(e: Experiment): void {
    const c = e.contracts.at(-1)!;
    const copy = this.frozenCopy(e, e.contracts.length);
    const assets = e.flow ? this.ledgerOf(e) : [];
    e.frozen = {
      version: e.contracts.length, at: nowIso(), digest: digest(JSON.stringify(c)), evalDigest: treeDigest(copy)!,
      ...(e.flow ? { assets: assets.map((a) => a.id), sums: frozenSums(assets) } : {}),
    };
  }

  /**
   * The asset ledger's entries of an experiment's latest asset batch; one of the evidence layer goes with the decision
   * layer's entries the freeze holds (the evidence batch's own replace any of the same name).
   */
  ledgerOf(e: Experiment): Asset[] {
    const b = [...this.s.batches].reverse().find((x) => x.idea === e.idea && x.kind === "assets" && x.decision !== SKIP);
    if (!b) return [];
    const own = (this.s.assets ?? []).filter((a) => a.batch === b.id);
    if (b.layer !== "evidence") return own;
    const held = (e.frozen?.assets ?? []).map((id) => this.s.assets?.find((a) => a.id === id)).filter((a): a is Asset => !!a && a.batch !== b.id && !own.some((o) => o.name === a.name));
    return [...held, ...own];
  }

  /** What an asset batch's runs found, into the ledger (A1…), with what could not be read of their assets.json. */
  private record(e: Experiment, b: Batch, runs: readonly ExpRun[]): void {
    const s = this.s;
    const { assets, unread } = ledgerEntries({
      idea: e.idea, batch: b.id, contract: e.contracts.length, planned: b.assets ?? [], runs: [...this.keptRuns(b), ...runs], outputs: (r) => this.abs(join(r.dir, "outputs")),
      next: (s.assets?.length ?? 0) + 1,
    });
    (s.assets ??= []).push(...assets);
    b.unread = unread;
  }

  /** What agentduo finds wrong with an experiment's latest asset batch (the critic is shown it; good waits for none). */
  private assetProblems(e: Experiment, b: Batch): string[] {
    return ledgerProblems(e.contracts.at(-1)!, this.ledgerOf(e), [...this.keptRuns(b), ...this.runsOf(b)], b.unread ?? []);
  }

  /** The earlier asset runs an asset batch keeps (they passed, and did not run again). */
  private keptRuns(b: Batch): ExpRun[] {
    return (b.kept ?? []).map((id) => this.s.runs.find((r) => r.id === id)).filter((r): r is ExpRun => !!r);
  }

  /**
   * What is wrong with the asset runs an engineer keeps: each an earlier asset run of this experiment under this protocol
   * version that ended well, whose assets.json reports every check passed, that the last asset review's findings do not
   * point to, and that no run of the new batch replaces.
   */
  private keepProblems(e: Experiment, keep: readonly string[], runs: ReadonlyArray<{ name: string }>, review: RunReview | null): string[] {
    const version = e.contracts.length;
    return keep.flatMap((id, i) => {
      const at = `keep[${i}] '${id}'`;
      const r = this.s.runs.find((x) => x.id === id.trim());
      if (!r || r.idea !== e.idea || r.kind !== "asset") return [`${at} is not an earlier asset run of ${e.idea}`];
      if (!(this.s.assets ?? []).some((a) => a.batch === r.batch && a.contract === version)) return [`${at} ran for another protocol version: run it again`];
      const layer = this.s.batches.find((x) => x.id === r.batch)?.layer ?? "decision";
      if (layer !== (e.layer ?? "decision")) return [`${at} fetched the ${layer} layer's assets; this batch is the ${e.layer ?? "decision"} layer's`];
      if (r.state !== "done") return [`${at} ${r.state}: run it again`];
      const found = readAssetsFile(this.abs(join(r.dir, "outputs", "assets.json")));
      if ("error" in found) return [`${at}: its assets.json cannot be read (${found.error}): run it again`];
      if (found.found.some((a) => a.checks.some((k) => !k.passed))) return [`${at}: a check of it failed: run it again`];
      if (review?.findings.some((f) => f.evidence.includes(`runs/${r.id}/`))) return [`${at}: the review found it wanting: run it again`];
      if (runs.some((x) => x.name.trim() === r.name)) return [`${at} has the name of a run of batch.runs (${r.name}): keep it, or run it again`];
      return [];
    });
  }

  // ------------------------------------------------------------------ development (develop.ts)

  /** The round under way (null: none, or the last one closed). */
  private currentRound(e: Experiment): DevRound | null {
    const r = e.rounds?.at(-1);
    return r && r.state !== "closed" ? r : null;
  }

  /** The selected round under the protocol in force (null: none accepted under it yet). */
  private incumbent(e: Experiment): DevRound | null {
    return e.rounds?.find((r) => r.n === e.selected && r.contract === e.frozen?.version) ?? null;
  }

  private patienceLimit(): number {
    return this.h.cfg.research.limits.dev_patience;
  }

  /** The contract the method was selected under: the confirmation's. */
  private methodContract(e: Experiment): ContractBody {
    return e.contracts[(e.method?.contract ?? e.frozen!.version) - 1]!;
  }

  /** The evidence layer's baselines the frozen ledger lacks (an older experiment fetched every baseline first: none). */
  private evidenceOwed(e: Experiment): string[] {
    const held = new Set(this.ledgerOf(e).filter((a) => a.kind === "baseline").map((a) => a.name));
    return evidenceBaselines(this.methodContract(e)).filter((n) => !held.has(n));
  }

  private startRound(e: Experiment, proposal: DevRound["proposal"], over: Partial<DevRound> = {}): DevRound {
    const n = (e.rounds?.length ?? 0) + 1;
    const r: DevRound = {
      n, version: proposal?.version ?? `v${n}`, proposal, contract: e.frozen!.version, state: "proposed", batches: [], outcome: null, copy: null, values: null, seeds: [],
      cls: null, gain: null, improved: false, note: null, at: nowIso(), ...over,
    };
    (e.rounds ??= []).push(r);
    e.fixRounds = 0;
    e.batch = null;
    this.h.save();
    this.progress();
    return r;
  }

  /** A round's batches, by attempt: each first pass, with the check pass after it. */
  private attempts(r: DevRound): Batch[][] {
    const out: Batch[][] = [];
    for (const b of r.batches.map((id) => this.s.batches.find((x) => x.id === id)).filter((x): x is Batch => !!x)) {
      if (b.pass === "check" && out.length) out.at(-1)!.push(b);
      else out.push([b]);
    }
    return out;
  }

  /** A round's batches since its last fix: its last first pass and the check pass after it. */
  private attemptBatches(r: DevRound): Batch[] {
    return this.attempts(r).at(-1) ?? [];
  }

  /**
   * The runs a round's scores come from: its last attempt's, and the earlier results it kept (each attempt's first pass
   * names the runs whose results it keeps: their command unchanged, the fix not affecting them).
   */
  private roundRuns(r: DevRound): ExpRun[] {
    let runs: ExpRun[] = [];
    for (const a of this.attempts(r)) {
      const own = latestAttempts(a.flatMap((b) => this.runsOf(b)));
      const keeps = new Set(a[0]?.keeps ?? []);
      runs = [...runs.filter((x) => keeps.has(x.name) && !own.some((y) => y.name === x.name && y.seed === x.seed)), ...own];
    }
    return runs;
  }

  /** Whether these runs scored a run on every seed of the dev seeds it runs on (one, when it does not depend on the seed). */
  private scoredOnDev(c: ContractBody, runs: readonly ExpRun[], name: string): boolean {
    return seedsFor(c, name, devSeeds(c)).every((seed) => runs.some((x) => x.name === name && x.seed === seed && x.metrics));
  }

  /**
   * The runs of a core baseline a round may reuse from another round: the latest accepted earlier round under that
   * protocol that scored it on the dev seeds (a rejected round's scores were found unusable). An earlier attempt of the
   * same round is kept instead (`Batch.keeps`).
   */
  private baselineSource(e: Experiment, name: string, before: number, contract = e.frozen!.version): ExpRun[] | null {
    const c = e.contracts[contract - 1]!;
    for (const r of [...(e.rounds ?? [])].reverse()) {
      if (r.n >= before || r.state !== "closed" || r.outcome !== "accepted" || r.contract !== contract) continue;
      const runs = this.roundRuns(r).filter((x) => x.name === name && x.metrics);
      if (this.scoredOnDev(c, runs, name)) return runs;
    }
    return null;
  }

  /** Why a core baseline cannot be reused in the round being built (null: it can): from an accepted earlier round, or this round's earlier attempt. */
  private reuseProblem(e: Experiment, name: string): string | null {
    const c = this.frozenContract(e)!;
    const r = this.currentRound(e);
    if (r && e.seedRuns?.includes(name)) return `${name} gave the same metrics on two seeds: it runs again`;
    if (r?.batches.length && this.scoredOnDev(c, this.roundRuns(r), name)) return null;
    return this.baselineSource(e, name, r?.n ?? Infinity) ? null
      : `no accepted earlier round, nor an earlier attempt of this round, under contract v${e.frozen!.version} scored it on the dev seeds (${devSeeds(c).join(", ")})`;
  }

  /** A round's measures on dev: its own runs', and its reused baselines'; a run that does not depend on the seed counts for every seed. */
  private roundMeasures(e: Experiment, r: DevRound): Measures {
    const c = e.contracts[r.contract - 1]!;
    const m = measuresOf(this.roundRuns(r));
    for (const name of r.reused ?? []) {
      const src = this.baselineSource(e, name, r.n, r.contract);
      if (src) m[name] = measuresOf(src)[name] ?? {};
    }
    return spreadSeeds(c, m, [...new Set([...devSeeds(c), ...(c.check_seeds ?? [])])]);
  }

  /** The seeds of the protocol (dev, then check) on which every run of the method's own was scored. */
  private measuredSeeds(c: ContractBody, m: Measures): number[] {
    return [...new Set([...devSeeds(c), ...(c.check_seeds ?? [])])].filter((seed) => ideaRuns(c).every((n) => m[n]?.[seed] !== undefined));
  }

  /** How a round compares on dev: its values over the seeds measured, its class, and against the selected version (paired by seed). */
  private comparison(e: Experiment, r: DevRound) {
    const c = e.contracts[r.contract - 1]!;
    const measures = this.roundMeasures(e, r);
    const seeds = this.measuredSeeds(c, measures);
    if (!seeds.length) return null;
    const values = valuesOn(c, measures, seeds);
    const cls = classOf(c, values);
    const inc = this.incumbent(e);
    const prior = inc && inc !== r ? inc : null;
    const res = beats(c, { cls, measures }, prior ? { cls: prior.cls ?? 0, measures: this.roundMeasures(e, prior) } : null, prior ? seeds.filter((x) => prior.seeds.includes(x)) : seeds);
    return { seeds, values, cls, better: res.better, gain: res.gain, inc: prior };
  }

  /** agentduo's comparison of a round, in words (for the critic). */
  private comparisonText(e: Experiment, r: DevRound): string {
    const c = e.contracts[r.contract - 1]!;
    const x = this.comparison(e, r);
    const metric = c.primary?.metric ?? c.metrics[0]?.key ?? "";
    if (!x) return `${ideaRuns(c).join(", ")} has no score on every seed of a pass: the round cannot be compared.`;
    return [
      `On dev seeds ${x.seeds.join(", ")} (${c.aggregate} over seeds): ${valuesText(c, x.values)}.`,
      x.cls === 2 ? "The dev target is met: the support rule and the constraints hold." : x.cls === 1 ? "The constraints hold; the support rule does not yet."
        : `A constraint fails: ${unmet(c, x.values).join("; ")}.`,
      x.inc ? `Against the selected ${x.inc.version} (round ${x.inc.n}), paired by seed: a gain of ${fmt(x.gain ?? undefined)} in ${metric} (the smallest that counts: ` +
        `${minGain(c)}); it ${x.better ? "would replace it" : "would not replace it"}.` : "No version is selected yet: an accepted round becomes the reference.",
    ].join(" ");
  }

  /**
   * The core runs of a round as templates, the contract's core runs only: the engineer's commands of its last build
   * (every core run's, those development did not run too), else its runs' own, and a reused baseline's earlier one.
   */
  private templates(e: Experiment, r: DevRound, c: ContractBody): RunTemplate[] {
    const own = this.roundRuns(r);
    const out: RunTemplate[] = [];
    for (const req of c.runs.filter(isCore)) {
      const given = r.templates?.find((t) => t.name === req.name);
      if (given) {
        out.push(given);
        continue;
      }
      const run = own.find((x) => x.name === req.name && x.template) ?? (r.reused?.includes(req.name) ? this.baselineSource(e, req.name, r.n, r.contract)?.find((x) => x.template) : undefined);
      if (run && run.kind !== "eval" && run.kind !== "env" && run.kind !== "asset") out.push({ name: run.name, kind: run.kind, purpose: run.purpose, template: run.template!, minutes: run.minutes });
    }
    return out;
  }

  /**
   * Runs of templates on these seeds and split, in `cwd`: each its own folder, {seed}, {split} and {out} filled in. A run
   * the contract says does not depend on the seed runs on the first seed only; one it marks alone carries the mark.
   */
  private fill(e: Experiment, b: Batch, c: ContractBody, templates: readonly RunTemplate[], seeds: readonly number[], split: "dev" | "test", cwd: string): void {
    for (const t of templates) {
      const alone = c.runs.find((x) => x.name === t.name)?.alone === true;
      for (const seed of seedsFor(c, t.name, seeds)) {
        const id = this.nextRunId();
        const dir = join(e.dir, "runs", id);
        this.addRun(b, {
          id, dir, name: t.name, kind: t.kind, purpose: t.purpose, command: runCommand(seeded(t.template, seed, split), this.abs(cwd), this.abs(join(dir, "outputs"))), cwd, seed,
          subset: false, minutes: t.minutes, template: t.template, split, ...(alone ? { alone } : {}),
        });
      }
    }
  }

  /** code/ saved into the run's store for a batch (environments and caches left out): what its runs run. */
  private saveCopy(e: Experiment, batch: string, from: string): SavedCopy {
    const path = join(this.h.storeDir, "experiments", e.idea, "copies", batch);
    const saved = saveCode(this.abs(from), path);
    return { digest: saved.digest, path, files: saved.files };
  }

  /** Why a saved copy cannot run (missing, or changed since it was saved), or null. */
  private copyProblem(copy: SavedCopy | null): string | null {
    if (!copy) return "it has no saved copy";
    if (!existsSync(copy.path)) return `its saved copy ${copy.digest} is missing from the run's store (${posix(copy.path)})`;
    const now = treeDigest(copy.path);
    return now === copy.digest ? null : `its saved copy changed since it ran (${posix(copy.path)}: digest ${now}, recorded ${copy.digest})`;
  }

  /** A saved copy restored into a folder of its own in the experiment's folder (beside code/, so `../data` holds): the batch's runs run there. */
  private restore(e: Experiment, b: Batch, copy: SavedCopy, prefix: string): string {
    const folder = `${prefix}-${b.id}`;
    const at = this.abs(join(e.dir, folder));
    rmSync(at, { recursive: true, force: true });
    copyTree(copy.path, at);
    b.cwd = join(e.dir, folder);
    return folder;
  }

  /** The batch's frozen files (the protocol's data, and the copy its runs run, under `folder`) into frozen/<batch>.sha256, checked where it runs. */
  private writeSums(e: Experiment, b: Batch, folder: string): void {
    const sums = [...(e.frozen?.sums ?? []), ...(b.code?.files ?? []).map((f) => ({ path: `${folder}/${f.path}`, sha256: f.sha256 }))];
    if (!sums.length) return;
    const rel = join(e.dir, "frozen", `${b.id}.sha256`);
    mkdirSync(this.abs(join(e.dir, "frozen")), { recursive: true });
    writeFileSync(this.abs(rel), sumsText(sums));
    b.sums = rel;
  }

  private batchDoc(b: Batch, title: string): void {
    const e = this.exp(b.idea);
    this.h.bus.emit({ type: "research.document", runId: this.s.id, kind: "batch", title: `${b.id}: ${title}`, text: batchText(b, this.runsOf(b), b.cwd ?? join(e.dir, "code")) });
  }

  /**
   * A promising candidate (the first accepted, a higher class, or a gain of min_gain on the first seeds) runs on the
   * protocol's check seeds too, with the decision runs it lacks there (only those: the selection reads nothing else),
   * before the critic reviews the round (null: none due).
   */
  private checkPass(e: Experiment, r: DevRound, first: Batch): Batch | null {
    const c = this.frozenContract(e)!;
    const extra = (c.check_seeds ?? []).filter((x) => !devSeeds(c).includes(x));
    if (!extra.length) return null;
    const measures = this.roundMeasures(e, r);
    const seeds = devSeeds(c);
    if (!ideaRuns(c).every((n) => seeds.every((x) => measures[n]?.[x] !== undefined))) return null;
    const inc = this.incumbent(e);
    const promising = beats(c, { cls: classOf(c, valuesOn(c, measures, seeds)), measures }, inc ? { cls: inc.cls ?? 0, measures: this.roundMeasures(e, inc) } : null, seeds).better;
    const decision = decisionRuns(c);
    const todo = this.templates(e, r, c).filter((t) => decision.includes(t.name)).map((t) => ({ t, seeds: extra.filter((x) => measures[t.name]?.[x] === undefined) })).filter((x) => x.seeds.length);
    if (!promising || !todo.length) return null;
    const b = this.newBatch(e, "dev", "agentduo");
    Object.assign(b, { round: r.n, pass: "check" as const, ...(first.code ? { code: first.code } : {}), ...(first.cwd ? { cwd: first.cwd } : {}) });
    // A first pass that ran nothing (every result kept) wrote no environment nor frozen files: the earlier attempt's hold.
    const env = first.env ?? this.attempts(r).flat().reverse().find((x) => x.env)?.env;
    if (env) b.env = { ...env, runs: [] };
    if (first.sums) b.sums = first.sums;
    else if (first.code) this.writeSums(e, b, first.cwd ? posix(relative(e.dir, first.cwd)) : "code");
    for (const x of todo) this.fill(e, b, c, [x.t], x.seeds, "dev", first.cwd ?? join(e.dir, "code"));
    r.batches.push(b.id);
    this.batchDoc(b, `${e.idea}'s ${r.version} on the check seeds`);
    this.autoApprove(b);
    return b;
  }

  /** A round closed: its values, class and gain; the selected version, the patience, and a stop to ask you about; DEVELOPMENT.md. */
  private closeRound(e: Experiment, r: DevRound, outcome: "accepted" | "rejected", why = ""): void {
    const c = e.contracts[r.contract - 1]!;
    const x = outcome === "accepted" ? this.comparison(e, r) : null;
    r.state = "closed";
    r.outcome = outcome;
    r.copy = this.attemptBatches(r)[0]?.code ?? null;
    if (x) {
      Object.assign(r, { values: x.values, seeds: x.seeds, cls: x.cls, gain: x.gain, improved: x.better });
      const missing = unmet(c, x.values);
      r.note = [
        r.remeasure ? `round ${r.remeasure}'s version measured again under contract v${r.contract}` : "", missing.length ? `unmet: ${missing.join("; ")}` : "",
        x.inc && !x.better ? `${x.inc.version} stays selected` : "",
      ].filter(Boolean).join("; ") || null;
    } else r.note = outcome === "rejected" ? `its review found its scores unusable${why}` : `${ideaRuns(c).join(", ")} has no score on every seed of a pass: not compared`;
    if (r.improved) {
      e.selected = r.n;
      e.patience = 0;
    } else e.patience = (e.patience ?? 0) + 1;
    e.batch = null;
    e.fixRounds = 0;
    const sel = this.incumbent(e);
    if (sel?.cls === 2 && e.targetAsked !== sel.n) e.devDue = { why: "target", round: r.n };
    else if ((e.patience ?? 0) >= this.patienceLimit()) e.devDue = { why: "stalled", round: r.n };
    this.h.writeDossierFile(posix(join("experiments", e.idea, "DEVELOPMENT.md")), developmentDoc(e, c, r.contract));
  }

  /** After a protocol revision during development: the version selected before it is measured again under the new protocol. */
  private remeasureDue(e: Experiment): boolean {
    const last = e.rounds?.at(-1);
    return e.step === "develop" && !!last && last.state === "closed" && last.contract !== e.frozen?.version && !!e.rounds!.find((r) => r.n === e.selected);
  }

  /**
   * The selected version's saved copy, restored beside code/, run again with the decision runs on every dev and check
   * seed of the new protocol (agentduo's round: no engineer); its commands for the other core runs go with it, to the
   * rehearsal and the confirmation. A core run it has no command for (a new baseline) is the engineer's: the round is then
   * built as any other.
   */
  private remeasure(e: Experiment): boolean {
    const old = e.rounds!.find((r) => r.n === e.selected)!;
    const c = this.frozenContract(e)!;
    const problem = this.copyProblem(old.copy);
    const templates = this.templates(e, old, c);
    if (problem || templates.length < c.runs.filter(isCore).length) {
      if (problem) this.h.warn(`${e.idea}: ${old.version} cannot be measured again under contract v${e.frozen!.version}: ${problem}. It no longer competes; the PI proposes the next round.`);
      if (problem) e.selected = null;
      else this.startRound(e, null, { version: old.version, note: `round ${old.n}'s version, built again under contract v${e.frozen!.version}` });
      this.h.save();
      this.progress();
      return true;
    }
    const r = this.startRound(e, null, { version: old.version, remeasure: old.n, templates });
    const b = this.newBatch(e, "dev", "agentduo");
    Object.assign(b, { round: r.n, pass: "first" as const, code: old.copy! });
    const first = this.attemptBatches(old)[0];
    if (first?.env) b.env = { ...first.env, runs: [] };
    const folder = this.restore(e, b, old.copy!, "remeasure");
    const decision = decisionRuns(c);
    this.fill(e, b, c, templates.filter((t) => decision.includes(t.name)), [...new Set([...devSeeds(c), ...(c.check_seeds ?? [])])], "dev", b.cwd!);
    this.writeSums(e, b, folder);
    r.batches.push(b.id);
    r.state = "running";
    this.batchDoc(b, `${e.idea}'s ${old.version} measured again under contract v${e.frozen!.version}`);
    this.autoApprove(b);
    this.h.save();
    this.progress();
    return true;
  }

  // ------------------------------------------------------------------ test information that reached development

  /** The protocol's held-out files of an experiment, by their frozen SHA-256. */
  private testFiles(e: Experiment): Array<{ path: string; sha256: string }> {
    const c = this.frozenContract(e);
    const tests = new Set((c?.datasets ?? []).flatMap((d) => d.test.map((p) => p.trim().replace(/\\/g, "/"))));
    return (e.frozen?.sums ?? []).filter((x) => tests.has(x.path));
  }

  /** The exposures an experiment sees: its own, and those of any experiment on the same held-out observations. */
  exposuresOf(e: Experiment): Exposure[] {
    const mine = new Set(this.testFiles(e).map((f) => f.sha256));
    return (this.s.exposures ?? []).filter((x) => x.idea === e.idea || x.files.some((f) => mine.has(f.sha256)));
  }

  /**
   * Why a verdict on these held-out observations is exploratory: test information about them informed what runs on them
   * (an exposure on the same files, or, for an experiment without a split, its own); null: none, or fresh disjoint data.
   */
  private exploratoryOf(e: Experiment): string | null {
    const mine = new Set(this.testFiles(e).map((f) => f.sha256));
    const seen = this.exposuresOf(e).filter((x) => (x.files.length ? x.files.some((f) => mine.has(f.sha256)) : x.idea === e.idea));
    return seen.length
      ? `the held-out observations it rests on were seen before (${seen.map((x) => `${x.id}: ${x.what}`).join("; ")}), and no fresh disjoint ones confirmed it`
      : null;
  }

  private addExposure(e: Experiment, what: string, by: string): void {
    const xs = (this.s.exposures ??= []);
    const id = `X${xs.length + 1}`;
    xs.push({ id, idea: e.idea, files: this.testFiles(e), what, by, at: nowIso() });
    this.h.warn(`${e.idea}: test information reached development (${what}). agentduo recorded it as ${id}: a confirmation on the same held-out data is exploratory.`);
  }

  // ------------------------------------------------------------------ the work a simulated review asked for (phase 3)

  /**
   * An experiment a simulated review's approved work adds (I1-RC5): the develop flow from its own protocol, on its parent's
   * plan, by its parent's engineer. The parent's results on test were in the paper the reviewers read, and the request came
   * from them: an exposure of those observations, so a confirmation on the same files is exploratory (on fresh disjoint
   * data it is not). The parent's verdict stays as it was.
   */
  addReview(w: WorkItem, paper: string): string {
    const s = this.s;
    const x = w.experiment!;
    const parent = s.experiments.find((e) => e.idea === x.parent);
    const idea = parent ? planIdea(parent) : x.parent;
    let id = `${idea}-${w.feedback[0] ?? w.id}`;
    if (s.experiments.some((e) => e.idea === id)) id = `${id}-${w.id}`;
    const dir = join(s.written!.dir, "experiments", id);
    mkdirSync(this.abs(dir), { recursive: true });
    const engineer = parent?.engineer ?? engineersOf(this.h.members)[0]!.name;
    s.experiments.push({
      idea: id, ...(this.h.flow === "develop" ? { flow: "develop" as const } : {}), dir, engineer, step: "contract", contracts: [], checks: [], evalFailure: null,
      frozen: null, fixRounds: 0, batch: null, reviews: [], verdict: null, ended: null, notes: null,
      review: { parent: idea, work: w.id, feedback: [...w.feedback], request: w.action, comparison: x.comparison, claim: x.claim },
    });
    if (parent?.verdict) {
      const xs = (s.exposures ??= []);
      const batches = [parent.verdict.batch, ...(parent.verdict.fills ?? []).map((f) => f.batch)].filter(Boolean).join(", ");
      xs.push({
        id: `X${xs.length + 1}`, idea: id, files: this.testFiles(parent), at: nowIso(), by: `the simulated review of ${paper} (${w.id})`,
        what: `${parent.idea}'s results on test (${batches || "its verdict"}) were in the paper the reviewers read, and their request (${w.feedback.join(", ")}) came from them`,
      });
    }
    this.progress();
    return id;
  }

  /**
   * A simulated review's approved correction of an experiment's code: its audited verdict, method and protocol kept on
   * record (`reopens`, `verdicts`), and the experiment back at the step that corrects it. In the develop flow from the
   * saved method actually evaluated, as a deviation you allowed (its confirmation's test results were seen); an older
   * experiment goes back to its full batch, the exposure of its results recorded.
   */
  reopenFor(e: Experiment, w: WorkItem, words: string | null): void {
    const s = this.s;
    const before = e.verdict;
    (e.reopens ??= []).push({
      work: w.id, feedback: [...w.feedback], at: nowIso(), step: e.step, verdict: before ? structuredClone(before) : null, ended: e.ended,
      method: e.method ? structuredClone(e.method) : null, contract: e.method?.contract ?? e.frozen?.version ?? null,
    });
    if (before) (e.verdicts ??= []).push(before);
    const fault = `${w.action}: ${w.code!.result} (${w.code!.evidence})`;
    e.verdict = null;
    e.ended = null;
    e.batch = null;
    delete e.fixStopped;
    if (e.flow) {
      const copy = e.method?.copy ?? null;
      const problem = this.copyProblem(copy);
      if (!problem) this.restoreCode(e, copy!);
      e.reviewFault = problem ? `${fault}. Its saved method could not be restored (${problem}): start from code/ as it is, and say so` : fault;
      e.step = "confirm";
      e.deviating = { why: "audit", review: before?.batch ?? null, words };
    } else {
      e.reviewFault = fault;
      e.step = "full";
      const xs = (s.exposures ??= []);
      xs.push({
        id: `X${xs.length + 1}`, idea: e.idea, files: this.testFiles(e), at: nowIso(), by: `the simulated review (${w.id})`,
        what: `${e.idea}'s results (${before?.batch ?? "its batches"}) were in the paper the reviewers read, and the correction (${w.feedback.join(", ")}) came from them`,
      });
    }
    this.progress();
  }

  /** code/ as a saved copy has it: its files put back, the code files it lacks removed (environments and caches stay). */
  private restoreCode(e: Experiment, copy: SavedCopy): void {
    const code = this.abs(join(e.dir, "code"));
    const keep = new Set(copy.files.map((f) => f.path));
    if (existsSync(code)) for (const rel of filesUnder(code, notCode)) if (!keep.has(rel)) rmSync(join(code, ...rel.split("/")), { force: true });
    copyTree(copy.path, code);
  }

  // ------------------------------------------------------------------ the stop of development, and your answer

  /** An experiment whose development stop the advisor has not told you about yet. */
  untoldDevelopment(): string | null {
    return this.s.experiments.find((e) => this.live(e) && e.step === "develop" && e.devDue && !this.s.told.includes(developmentKey(e)))?.idea ?? null;
  }

  /** The key of the development stop the advisor tells (`ResearchState.told`). */
  developmentKeyOf(idea: string): string {
    return developmentKey(this.exp(idea));
  }

  /** Why development stopped, in words. */
  private stopText(e: Experiment): string {
    const c = this.frozenContract(e)!;
    const sel = this.incumbent(e);
    if (e.devDue?.why === "target" && sel) return `${sel.version} met its target on dev (${sel.values ? valuesText(c, sel.values) : ""})`;
    return `${e.patience ?? 0} closed round(s) in a row brought no higher class and no gain of ${minGain(c)} in ${c.primary?.metric ?? c.metrics[0]?.key ?? "the primary metric"}` +
      (sel ? `; the selected version is ${sel.version} (round ${sel.n}: ${sel.values ? valuesText(c, sel.values) : ""}${sel.cls === 0 && sel.values ? `; unmet: ${unmet(c, sel.values).join("; ")}` : ""})`
        : "; no version was accepted");
  }

  /** What the advisor is told of a development stop. */
  developmentSection(idea: string): string {
    const e = this.exp(idea);
    const c = this.frozenContract(e)!;
    return [
      `## Development of ${idea}`,
      `It stopped: ${this.stopText(e)}.`,
      "The rounds, on dev (development results, not the evidence):",
      ...(e.rounds ?? []).map((r) => roundLine(c, r, e.selected)),
      "agentduo asks the user next: Confirm (the selected version's saved copy runs on test, once they approve that batch), More rounds, Change " +
        "direction (the PI proposes a larger change of the method; the protocol stays), or Stop this idea (no verdict).",
    ].join("\n");
  }

  /** agentduo's facts below the advisor's words: the rounds and the link to DEVELOPMENT.md. */
  developmentFacts(idea: string): string {
    const e = this.exp(idea);
    const c = this.frozenContract(e)!;
    return `${(e.rounds ?? []).map((r) => roundLine(c, r, e.selected)).join("\n")}\n\nEvery round, what it changed and why: [DEVELOPMENT.md](${posix(join(e.dir, "DEVELOPMENT.md"))}).`;
  }

  /** agentduo's own words for a development stop, when the advisor's turn failed. */
  developmentWords(idea: string): string {
    return `${idea}: development stopped. ${this.stopText(this.exp(idea))}.`;
  }

  private developQuestion(e: Experiment): ClarificationQuestion {
    const sel = this.incumbent(e);
    const target = e.devDue?.why === "target";
    return {
      id: "decision", header: `${e.idea} development`.slice(0, 40), multiSelect: false,
      question: `${e.idea}: ${this.stopText(e)}. These are development results on dev; only the confirmation on test is evidence. DEVELOPMENT.md has every round. ` +
        "What next? Your own words go to the PI with your choice (alone: more rounds, with them).",
      options: [
        ...(sel?.copy ? [{ id: CONFIRM, label: `Confirm ${sel.version}`.slice(0, 200), description: `Its saved copy runs on test (the batch is shown to you first)${target ? "" : `; ${sel.cls === 2 ? "the dev target met" : sel.cls === 1 ? "the constraints hold" : "a constraint fails"}`}` }] : []),
        { id: MORE, label: "More rounds", description: "Development goes on; the patience starts again" },
        { id: DIRECTION, label: "Change direction", description: "The PI proposes a larger change of the method; the protocol stays" },
        { id: STOP, label: "Stop this idea", description: "The experiment ends here, with no verdict" },
      ],
    };
  }

  /** Your answer about development: the selected version to confirmation, more rounds, a change of direction, or the idea stopped. */
  developDecided(subject: string | undefined, a: ClarificationAnswer): void {
    const e = this.s.experiments.find((x) => x.idea === subject);
    if (!e || e.step !== "develop" || !e.devDue) return;
    const words = a.otherText?.trim() || null;
    const sel = this.incumbent(e);
    const picked = a.optionIds[0] ?? MORE;
    e.devDue = null;
    let text: string;
    if (picked === CONFIRM && sel?.copy) {
      // The rehearsal before the confirmation runs, once on dev, every core run that did not run with this copy here.
      e.method = {
        round: sel.n, version: sel.version, copy: sel.copy, contract: sel.contract, at: nowIso(), templates: this.templates(e, sel, coreContract(e.contracts[sel.contract - 1]!)),
        rehearsed: this.passedRuns(sel),
      };
      e.fixRounds = 0;
      // The contract's evidence layer is fetched and frozen first, when the ledger lacks its baselines.
      const owed = this.evidenceOwed(e);
      e.layer = owed.length ? "evidence" : null;
      e.step = owed.length ? "assets" : "confirm";
      e.batch = null;
      text = `confirm ${sel.version} (round ${sel.n})${owed.length ? `; the evidence layer first (${owed.join(", ")})` : ""}`;
      if (words) this.h.userWords(`(about ${e.idea}'s confirmation) ${words}`);
    } else if (picked === STOP) {
      this.end(e, "you stopped its development", null);
      text = "stopped its development";
    } else {
      if (picked === DIRECTION) {
        e.direction = { words };
        e.directions = (e.directions ?? 0) + 1;
      } else e.devNote = words;
      e.patience = 0;
      // Asked about this selected version: only another one meeting the target, or a stall, asks again.
      if (sel?.cls === 2) e.targetAsked = sel.n;
      text = picked === DIRECTION ? "change direction" : "more rounds";
    }
    this.s.decisions.push({ kind: "develop", at: nowIso(), text: `${e.idea}: ${text}${words ? `: ${words}` : ""}` });
    this.progress();
  }

  // ------------------------------------------------------------------ confirmation

  /**
   * The confirm batch, agentduo's: the selected round's saved copy restored beside code/ (checked first: missing or
   * changed, the confirmation stays pending, looked at again when the run resumes), every core run on every seed on test.
   * It is asked about as a full batch was.
   */
  private proposeConfirm(e: Experiment): boolean {
    const m = e.method;
    if (!m) return false;
    const blocked = this.copyBlocked(e);
    if (blocked !== null) return blocked;
    const r = e.rounds!.find((x) => x.n === m.round)!;
    const c = this.methodContract(e);
    const env = this.methodEnv(e);
    const b = this.newBatch(e, "confirm", "agentduo");
    b.code = m.copy;
    if (env) b.env = { ...env, runs: [] };
    const folder = this.restore(e, b, m.copy, "confirm");
    this.fill(e, b, c, m.templates ?? this.templates(e, r, coreContract(c)), testSeeds(c), "test", b.cwd!);
    this.writeSums(e, b, folder);
    this.batchDoc(b, `${e.idea}'s confirmation of ${m.version} on test`);
    this.h.save();
    this.progress();
    return true;
  }

  /**
   * The method's saved copy cannot run (missing, or changed): the confirmation (and the rehearsal before it) stays
   * pending, looked at again when the run resumes. true: it was found so now; false: already pending; null: it can run.
   */
  private copyBlocked(e: Experiment): boolean | null {
    const m = e.method!;
    const key = `${e.idea}:${m.round}:${m.copy.digest}`;
    if (this.pending.has(key)) return false;
    const problem = this.copyProblem(m.copy);
    if (!problem) {
      e.confirmPending = null;
      return null;
    }
    this.pending.add(key);
    e.confirmPending = problem;
    const why = `${e.idea}: the confirmation of ${m.version} cannot start: ${problem}`;
    this.h.warn(`${why}. It stays pending; agentduo looks again when the run resumes.`);
    if (autopiloted(this.s)) this.h.hold(why);
    this.h.save();
    this.progress();
    return true;
  }

  /** The environment the method's copy runs with: the last rehearsal's (a fix may mend it), else its round's first batch's. */
  private methodEnv(e: Experiment): BatchEnvironment | undefined {
    const m = e.method!;
    const rehearsal = [...this.s.batches].reverse().find((b) => b.idea === e.idea && b.pass === "rehearsal" && b.code?.digest === m.copy.digest);
    if (rehearsal) return rehearsal.env;
    const r = e.rounds?.find((x) => x.n === m.round);
    return r ? this.attemptBatches(r)[0]?.env : undefined;
  }

  /** The core runs a closed round ran with its copy, every run of each ended and scored (its kept results included; not a reused baseline's). */
  private passedRuns(r: DevRound): string[] {
    const runs = this.roundRuns(r);
    return [...new Set(runs.map((x) => x.name))].filter((n) => runs.filter((x) => x.name === n).every((x) => x.state === "done" && !!x.metrics));
  }

  /** The rehearsal is owed: some core run of the method never ran with its copy on dev (an older run's method has no `rehearsed`: none). */
  private rehearsalDue(e: Experiment): boolean {
    const m = e.method;
    if (!m?.rehearsed || e.verdict) return false;
    return coreContract(this.methodContract(e)).runs.some((x) => !m.rehearsed!.includes(x.name));
  }

  /**
   * The rehearsal before the confirmation, agentduo's: the method's saved copy restored beside code/, each core run that
   * never ran with it run once, on the first dev seed, on dev. A core run with no command goes to the engineer first.
   */
  private proposeRehearsal(e: Experiment, by = "agentduo", env?: BatchEnvironment): boolean {
    const m = e.method!;
    const blocked = this.copyBlocked(e);
    if (blocked !== null) return blocked;
    const c = this.methodContract(e);
    const r = e.rounds!.find((x) => x.n === m.round)!;
    const templates = m.templates ?? this.templates(e, r, coreContract(c));
    const todo = coreContract(c).runs.filter((x) => !m.rehearsed!.includes(x.name));
    const without = todo.filter((x) => !templates.some((t) => t.name === x.name));
    if (without.length) {
      const later = evidenceRuns(c);
      e.rehearsalFailure = without.every((x) => later.includes(x.name))
        ? `The evidence layer's runs ${without.map((x) => x.name).join(", ")} are built now: their assets are frozen, and the confirmation runs every core run.`
        : `The confirmation needs a command for every core run; ${m.version} has none for ${without.map((x) => x.name).join(", ")}.`;
      this.h.save();
      this.progress();
      return true;
    }
    const b = this.newBatch(e, "dev", by);
    Object.assign(b, { round: m.round, pass: "rehearsal" as const, code: m.copy });
    const used = env ?? this.methodEnv(e);
    if (used) b.env = { ...used, runs: [] };
    const folder = this.restore(e, b, m.copy, "rehearsal");
    this.fill(e, b, c, templates.filter((t) => todo.some((x) => x.name === t.name)), devSeeds(c).slice(0, 1), "dev", b.cwd!);
    this.writeSums(e, b, folder);
    this.batchDoc(b, `${e.idea}'s ${m.version}: the rehearsal on dev, before the confirmation (${todo.map((x) => x.name).join(", ")})`);
    this.autoApprove(b);
    this.h.save();
    this.progress();
    return true;
  }

  /**
   * A rehearsal ran: what passed (ended and scored) is rehearsed; what failed goes back to the engineer, whose fix is not
   * a deviation (nothing on test was seen), within the fix rounds; then the rehearsal runs again for what is left.
   */
  private rehearsed(e: Experiment, b: Batch, runs: readonly ExpRun[]): void {
    const m = e.method!;
    const passed = runs.filter((r) => r.state === "done" && r.metrics);
    const failed = runs.filter((r) => !(r.state === "done" && r.metrics));
    m.rehearsed = [...new Set([...(m.rehearsed ?? []), ...passed.map((r) => r.name)])];
    e.batch = null;
    if (!failed.length) {
      e.fixRounds = 0;
      return;
    }
    e.rehearsalFailure = `${b.id}, the rehearsal of ${m.version} on dev (seed ${failed[0]!.seed ?? 1}), failed for:\n` +
      failed.map((r) => `- ${r.id} ${r.name}: \`${r.template ?? r.command}\` — ${r.state}${r.exit !== null ? `, exit ${r.exit}` : ""}${r.error ? ` (${r.error})` : ""}` +
        `${r.scoreError ? `; not scored: ${r.scoreError}` : ""}; its folder ${posix(r.dir)}${this.tail(r, 10)}`).join("\n");
    e.fixRounds++;
    const limit = this.fixLimit(e);
    if (limit !== UNTIL_AGREED && e.fixRounds > limit) this.stopAtFixes(e, "rehearsal", null);
    else this.h.warn(`${b.id}: the rehearsal of ${e.idea}'s ${m.version} failed for ${failed.map((r) => r.name).join(", ")}; ${e.engineer} fixes it (not a deviation: nothing on test was seen).`);
  }

  /**
   * The engineer fixed what the rehearsal found: a new saved copy (the method's from now: the files it changed are
   * recorded, not a deviation), its commands, and the rehearsal again of what failed and of what the fix affects.
   */
  private fixRehearsal(e: Experiment, by: string, templates: readonly RunTemplate[], env: BatchEnvironment | undefined, affected: readonly string[] | null,
    built: readonly string[] = []): void {
    const m = e.method!;
    // Saved under the id of the rehearsal batch that runs it next.
    const copy = this.saveCopy(e, `B${this.s.batches.length + 1}`, join(e.dir, "code"));
    const before = new Map(m.copy.files.map((f) => [f.path, f.sha256]));
    const now = new Map(copy.files.map((f) => [f.path, f.sha256]));
    const changed = [...new Set([...before.keys(), ...now.keys()])].filter((p) => before.get(p) !== now.get(p));
    const was = m.templates ?? [];
    m.rehearsed = (m.rehearsed ?? []).filter((n) => affected !== null && !affected.includes(n) && was.find((t) => t.name === n)?.template === templates.find((t) => t.name === n)?.template);
    m.fixed = [...new Set([...(m.fixed ?? []), ...changed])].sort();
    if (built.length) m.built = [...new Set([...(m.built ?? []), ...built])];
    m.copy = copy;
    m.templates = [...templates];
    e.rehearsalFailure = null;
    const files = changed.length ? `files changed: ${changed.join(", ")}` : "no file changed";
    this.h.warn(built.length
      ? `${e.idea}: ${by} built the evidence layer's ${built.join(", ")} into ${m.version} (${files}); not a deviation, since no test result was seen. The rehearsal runs it on dev.`
      : `${e.idea}: ${by} fixed the rehearsal of ${m.version} (${files}); not a deviation, since no test result was seen. The rehearsal runs again for what is left.`);
    this.proposeRehearsal(e, by, env);
  }

  /**
   * A development batch whose run gave the same metrics on two seeds (the seed did not reach it): its other runs are
   * stopped, and the round goes back to its engineer with the runs and seeds named; true when it stopped one.
   */
  private seedsIgnored(e: Experiment): boolean {
    const b = this.s.batches.find((x) => x.id === e.batch);
    const r = this.currentRound(e);
    if (!b || b.kind !== "dev" || b.pass === "rehearsal" || b.stopped || b.decision === null || b.decision === SKIP || !r || r.state !== "running" || !r.batches.includes(b.id)) return false;
    const c = e.contracts[r.contract - 1]!;
    const pairs = identicalSeeds(c, this.roundRuns(r)).filter((x) => b.runs.includes(x.a.id) || b.runs.includes(x.b.id));
    if (!pairs.length) return false;
    const text = identicalText(pairs);
    b.stopped = `${text}: the seed does not reach ${pairs.length > 1 ? "these runs" : "this run"}`;
    this.cancelRemote(this.runsOf(b));
    for (const x of this.runsOf(b)) {
      if (ENDED.has(x.state)) continue;
      if (x.state === "running") {
        if (x.pid && x.where === "local") killRun(x.pid);
        if (x.startedAt) this.s.compute.sec += Math.max(0, (Date.now() - Date.parse(x.startedAt)) / 1000);
      }
      Object.assign(x, { state: "skipped", error: `stopped by agentduo: ${b.stopped}`, endedAt: nowIso(), pid: null });
      this.runChanged(x);
    }
    e.seedFailure = `agentduo stopped ${b.id}: ${b.stopped}. A run that depends on the seed gives other results on other seeds; find where the seed ` +
      "is lost (a fixed seed in the code, a seed mapped onto fewer values, a cache keyed without it), fix it, and give the round's runs again.";
    e.seedRuns = [...new Set(pairs.map((x) => x.name))];
    e.batch = null;
    r.state = "proposed";
    // An agentduo round (a measurement again) becomes the engineer's: its code must change.
    delete r.remeasure;
    if (this.fixesOver(e, "dev")) this.stopAtFixes(e, "dev", null);
    else this.h.warn(`${b.id} (${e.idea}): ${b.stopped}. agentduo stopped its other runs; ${e.engineer} fixes it.`);
    this.h.save();
    this.progress();
    return true;
  }

  /** What a confirm batch's question adds: what it runs, and how its verdict comes. */
  private confirmText(b: Batch): string {
    if (b.kind !== "confirm") return "";
    const e = this.exp(b.idea);
    const m = e.method;
    return ` It runs ${m ? `${m.version}'s saved copy (round ${m.round}, digest ${b.code?.digest ?? m.copy.digest})` : "the saved copy"} on test: every core run on every ` +
      "seed of the protocol. agentduo computes the verdict by the frozen rule; a run that crashes runs once more, as it was." +
      (b.code && m && b.code.digest !== m.copy.digest ? " Its code differs from the version selected on dev: a deviation, recorded once it runs." : "") +
      (m?.fixed?.length && b.code?.digest === m.copy.digest
        ? ` Its code was ${m.built?.length ? `given the evidence layer's ${m.built.join(", ")}` : "mended"} in the rehearsal on dev (${m.fixed.join(", ")}), before any test result was seen: not a deviation.` : "");
  }

  /** A confirm run that crashed, was lost or ran out of time, once more as it was (attempt 2), in the same batch; true when any was. */
  private retry(b: Batch, runs: readonly ExpRun[]): boolean {
    if (b.decision !== "local" && b.decision !== "remote") return false;
    const again = latestAttempts(runs).filter((r) => (r.state === "failed" || r.state === "lost" || r.state === "timed_out") && (r.attempt ?? 1) < 2 && r.template);
    if (!again.length) return false;
    const e = this.exp(b.idea);
    for (const r of again) {
      const id = this.nextRunId();
      const dir = join(e.dir, "runs", id);
      const x = this.addRun(b, {
        id, dir, name: r.name, kind: r.kind, purpose: r.purpose, command: runCommand(seeded(r.template!, r.seed ?? 1, r.split ?? "test"), this.abs(r.cwd), this.abs(join(dir, "outputs"))),
        cwd: r.cwd, seed: r.seed, subset: r.subset, minutes: r.minutes, template: r.template, split: r.split ?? "test", attempt: (r.attempt ?? 1) + 1, ...(r.alone ? { alone: true } : {}),
      });
      Object.assign(x, { where: b.decision, state: "queued" });
      this.runChanged(x);
    }
    this.h.warn(`${b.id}: ${again.map((r) => `${r.id} (${r.name}, seed ${r.seed}) ${r.state}`).join(", ")}: each runs once more, as it was (the same copy, seed and split).`);
    return true;
  }

  /** The last lines of a run's stderr, for whoever must fix it. */
  private tail(r: ExpRun, lines = 5): string {
    const read = (name: string) => {
      try {
        return readFileSync(this.abs(join(r.dir, name)), "utf8").trim();
      } catch {
        return "";
      }
    };
    // What it printed when it wrote nothing to stderr (a check that says what it misses on stdout).
    const [name, text] = read("stderr.log") ? ["stderr", read("stderr.log")] : ["stdout", read("stdout.log")];
    return text ? `\n  ${name}: ${text.split("\n").slice(-lines).join("\n  ")}` : "";
  }

  // ------------------------------------------------------------------ jobs

  jobs(busy: ReadonlySet<string>, running: ReadonlySet<string>): ResearchJob[] {
    const s = this.s;
    const jobs: ResearchJob[] = [];
    // The autopilot's server, checked once you said your key logs in there: before any run setup, so you learn now, not at
    // the first batch, that it cannot be reached.
    const ap = s.autopilot;
    if (awaitsServer(s) && !ap!.held && ap!.keyReady && !running.has(researchJobKey({ kind: "server" }))) jobs.push({ kind: "server" });
    if (s.approvedRunSetup === null || !s.experiments.some((e) => this.live(e))) return jobs;
    const runningOn = (kind: string, unit: string) => [...running].some((k) => k.startsWith(`${kind}:`) && k.endsWith(`:${unit}`));
    const cliOf = (name: string) => this.h.members.find((m) => m.name === name)?.backend ?? "claude";
    const taken = new Set(busy);
    const critic = (author: string) => {
      const c = chooseCritic(this.h.members, cliOf(author), taken);
      if (c) taken.add(c.critic.name);
      return c?.critic.name ?? null;
    };
    for (const e of s.experiments) {
      if (!this.live(e)) continue;
      if (e.step === "contract" && !runningOn("contract", e.idea) && !taken.has(this.pi.name)) {
        jobs.push({ kind: "contract", member: this.pi.name, unit: e.idea });
        taken.add(this.pi.name);
      } else if (e.step === "check" && !runningOn("contract_check", e.idea)) {
        const by = critic(this.pi.name);
        if (by) jobs.push({ kind: "contract_check", member: by, unit: e.idea });
      } else if (e.step === "develop" && e.flow) {
        const r = this.currentRound(e);
        if (r?.state === "proposed" && !r.remeasure && !e.batch && !runningOn("code", e.idea) && !taken.has(e.engineer)) {
          jobs.push({ kind: "code", member: e.engineer, unit: e.idea });
          taken.add(e.engineer);
        } else if (r?.state === "review" && !runningOn("run_review", e.idea)) {
          const by = critic(e.engineer);
          if (by) jobs.push({ kind: "run_review", member: by, unit: e.idea });
        } else if (!r && e.readingAsked && !runningOn("run_review", e.idea)) {
          // The PI asked for a reading of the code: a critic on another CLI than the engineer's reads it first.
          const by = critic(e.engineer);
          if (by) jobs.push({ kind: "run_review", member: by, unit: e.idea });
        } else if (!r && !e.readingAsked && e.rounds?.length && !e.devDue && !this.remeasureDue(e) && !runningOn("dev", e.idea) && !taken.has(this.pi.name)) {
          jobs.push({ kind: "dev", member: this.pi.name, unit: e.idea });
          taken.add(this.pi.name);
        }
      } else if ((e.step === "confirm" && (e.deviating || e.followup || e.rehearsalFailure) || e.step === "extended") && !e.batch && !runningOn("code", e.idea) && !taken.has(e.engineer)) {
        jobs.push({ kind: "code", member: e.engineer, unit: e.idea });
        taken.add(e.engineer);
      } else if ((e.step === "code" || e.step === "full") && !e.batch && !runningOn("code", e.idea) && !taken.has(e.engineer)) {
        jobs.push({ kind: "code", member: e.engineer, unit: e.idea });
        taken.add(e.engineer);
      } else if (e.step === "assets" && !e.batch && !runningOn("assets", e.idea) && !taken.has(e.engineer)) {
        jobs.push({ kind: "assets", member: e.engineer, unit: e.idea });
        taken.add(e.engineer);
      } else if ((e.step === "pilot_review" || e.step === "audit" || e.step === "asset_review" || e.step === "confirm_review" || e.step === "extended_review") && !runningOn("run_review", e.idea)) {
        const by = critic(e.engineer);
        if (by) jobs.push({ kind: "run_review", member: by, unit: e.idea });
      }
    }
    // The evidence for the brief ends phase 2; a simulated review's experiments answer their own request.
    const next = s.stage === 2 ? this.evidenceNext() : null;
    if (next?.kind === "write" && !runningOn("evidence", "evidence") && !taken.has(this.pi.name)) {
      jobs.push({ kind: "evidence", member: this.pi.name, unit: "evidence" });
      taken.add(this.pi.name);
    } else if (next?.kind === "check" && !runningOn("evidence_check", "evidence")) {
      const by = critic(this.pi.name);
      if (by) jobs.push({ kind: "evidence_check", member: by, unit: "evidence" });
    }
    if (s.runs.some((r) => r.state === "running" && r.where === "local") && !running.has(researchJobKey({ kind: "watch" }))) jobs.push({ kind: "watch" });
    if (this.remoteDue() && !running.has(researchJobKey({ kind: "remote" }))) jobs.push({ kind: "remote" });
    const scoring = [...running].filter((k) => k.startsWith("score:")).length;
    for (const r of s.runs) {
      if (scoring + jobs.filter((j) => j.kind === "score").length >= this.h.cfg.research.limits.max_parallel_runs) break;
      if (r.kind === "eval" || r.kind === "env" || r.kind === "asset" || r.state !== "done" || r.metrics || r.scoreError || running.has(researchJobKey({ kind: "score", unit: r.id }))) continue;
      jobs.push({ kind: "score", unit: r.id });
    }
    return jobs;
  }

  execute(job: ResearchJob): Promise<void> {
    switch (job.kind) {
      case "contract": return this.contractTurn(job.unit);
      case "contract_check": return this.checkTurn(job.member, job.unit);
      case "code": return this.exp(job.unit).flow ? this.developCodeTurn(job.unit) : this.codeTurn(job.unit);
      case "dev": return this.devTurn(job.unit);
      case "assets": return this.assetsTurn(job.unit);
      case "run_review": return this.reviewTurn(job.member, job.unit);
      case "evidence": return this.evidenceTurn();
      case "evidence_check": return this.evidenceCheckTurn(job.member);
      case "watch": return this.watch();
      case "score": return this.scoreRun(job.unit);
      case "server": return this.checkServer();
      case "remote": return this.remote();
      default: return Promise.resolve();
    }
  }

  // ------------------------------------------------------------------ the evidence for the brief (the end of phase 2)

  /** The brief's comparisons, when this run's experiments answer them (a brief that names them, a develop-flow experiment). */
  comparisons(): BriefComparison[] {
    const qs = approvedBrief(this.s)?.comparisons ?? [];
    return qs.length && this.s.experiments.some((e) => e.flow) ? qs : [];
  }

  /**
   * What the evidence needs next, once every experiment ended and nothing is left to ask or run: the PI's version (the
   * comparisons it assesses, the critic's issues it owes, why), the critic's check, follow-ups to open for missing
   * measurements no follow-up took yet, or nothing (settled, or not due).
   */
  private evidenceNext():
    | { kind: "write"; asked: string[]; owed: EvidenceCheck["issues"]; reason: EvidenceVersion["reason"] }
    | { kind: "check" } | { kind: "open"; items: MissingItem[] } | null {
    const s = this.s;
    const qs = this.comparisons();
    if (!qs.length || s.answered.includes(2) || !s.experiments.length || s.experiments.some((e) => e.step !== "done")) return null;
    if (this.contestedToAsk().length || this.fixesToAsk().length || s.waiting?.kind === "contracts" || s.waiting?.kind === "fixes") return null;
    if (s.runs.some((r) => r.state === "running" || r.state === "queued" || r.state === "waiting")) return null;
    if ((s.followups ?? []).some((f) => f.state === "open" || f.state === "running")) return null;
    const vs = s.evidence ?? [];
    const last = vs.at(-1);
    if (!last) return { kind: "write", asked: qs.map((q) => q.id), owed: [], reason: "first" };
    if (!last.check) return { kind: "check" };
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const owed = last.check.verdict === "revise" ? last.check.issues.filter((x) => blocking.includes(x.severity)) : [];
    if (owed.length) {
      // A series of versions starts at the first, or at a reassessment after follow-ups; the contract's limit bounds it.
      const start = [...vs].reverse().find((v) => v.reason !== "check") ?? vs[0]!;
      const series = vs.filter((v) => v.version >= start.version);
      const counts = series.map((v) => (v.check?.verdict === "revise" ? v.check.issues.filter((x) => blocking.includes(x.severity)).length : 0));
      if (!outOfRounds(this.h.cfg.research.limits.max_contract_rounds, series.length, counts)) {
        const asked = qs.map((q) => q.id).filter((id) => owed.some((x) => x.comparison === id));
        return { kind: "write", asked, owed, reason: "check" };
      }
    }
    const taken = new Set((s.followups ?? []).flatMap((f) => f.items.map(itemKey)));
    const fresh = last.entries.filter((x) => x.status === "missing").flatMap((x) => x.missing).filter((m) => !taken.has(itemKey(m)));
    if (fresh.length) return { kind: "open", items: fresh };
    const ended = (s.followups ?? []).filter((f) => (f.state === "filled" || f.state === "closed") && f.evidence === last.version);
    if (ended.length) {
      const keys = new Set(ended.flatMap((f) => f.items.map(itemKey)));
      const asked = last.entries.filter((x) => x.missing.some((m) => keys.has(itemKey(m)))).map((x) => x.comparison);
      return { kind: "write", asked: asked.length ? asked : qs.map((q) => q.id), owed: [], reason: "followup" };
    }
    return null;
  }

  /** The missing measurements no follow-up took yet: one follow-up per experiment (F1), its confirmation's engineer measures them. */
  private openFollowups(): boolean {
    const s = this.s;
    const next = this.evidenceNext();
    if (next?.kind !== "open") return false;
    const version = s.evidence!.at(-1)!.version;
    const seen = new Set<string>();
    const lines: string[] = [];
    for (const idea of [...new Set(next.items.map((x) => x.experiment))]) {
      const items = next.items.filter((x) => x.experiment === idea && !seen.has(itemKey(x)));
      for (const x of items) seen.add(itemKey(x));
      const e = this.exp(idea);
      const f: Followup = { id: `F${(s.followups?.length ?? 0) + 1}`, idea, items, evidence: version, state: "open", batch: null, outcome: null, at: nowIso() };
      (s.followups ??= []).push(f);
      e.followup = f.id;
      e.step = "confirm";
      e.batch = null;
      e.fixRounds = 0;
      lines.push(`- ${f.id} (${idea}): ${items.map((x) => `${x.run}, seed(s) ${x.seeds.join(", ")}: ${x.metric}`).join("; ")}`);
    }
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "experiments", title: "Follow-ups", text: `## Measurements to take before the paper\n${lines.join("\n")}` });
    this.h.save();
    this.progress();
    return true;
  }

  /** The run ids an experiment's verdict rests on (its batch's latest attempts, and its follow-ups'), scored. */
  private verdictRunIds(e: Experiment): string[] {
    const v = e.verdict;
    if (!v?.batch) return [];
    const of = (id: string) => {
      const b = this.s.batches.find((x) => x.id === id);
      return b ? latestAttempts(this.runsOf(b)).filter((r) => r.metrics).map((r) => r.id) : [];
    };
    return [v.batch, ...(v.fills ?? []).map((f) => f.batch)].flatMap(of);
  }

  /** What both evidence turns show: each experiment with the runs its verdict rests on and its extended runs, the follow-ups, deviations, exposures. */
  private evidenceParts(m: ResearchMember) {
    const s = this.s;
    return {
      ...this.h.parts(m), brief: approvedBrief(s)!, dossier: this.dossier(), followups: s.followups ?? [], deviations: s.deviations, exposures: s.exposures ?? [],
      experiments: s.experiments.map((e) => ({
        exp: e, runs: e.verdict?.batch ? this.verdictRunsOf(e.verdict) : [],
        extended: e.extendedNote ? [] : latestAttempts(s.batches.filter((b) => b.idea === e.idea && b.kind === "extended" && b.decision !== SKIP).flatMap((b) => this.runsOf(b))),
      })),
    };
  }

  private async evidenceTurn(): Promise<void> {
    const s = this.s;
    const next = this.evidenceNext();
    if (next?.kind !== "write") return;
    const m = this.pi;
    const last = s.evidence?.at(-1) ?? null;
    const out = await this.h.call<EvidenceOut>(m, "evidence", "research_evidence", (session) => evidencePrompt({
      ...this.evidenceParts(m), ...session, asked: next.asked, last, owed: next.owed, reason: next.reason,
    }), {
      unit: "evidence", purpose: "evidence", cwd: this.abs(this.experimentsDir()),
      title: next.reason === "first" ? "Answer the brief's comparisons" : `Assess ${next.asked.join(", ")} again`,
      check: (d) => answerProblems(d, { asked: next.asked, experiments: s.experiments, verdictRuns: (e) => this.verdictRunIds(e), followups: s.followups ?? [], owed: next.owed.map((x) => x.id) }),
    });
    if ((s.evidence?.at(-1) ?? null) !== last || s.answered.includes(2)) return;
    const fresh: EvidenceEntry[] = out.entries.map((x) => {
      const entry: EvidenceEntry = {
        comparison: x.comparison.trim(), status: x.status, experiments: x.experiments.map((t) => t.trim()), runs: x.runs.map((t) => t.trim()), text: x.text.trim(),
        missing: x.missing.map((y) => ({ experiment: y.experiment.trim(), run: y.run.trim(), seeds: [...y.seeds].sort((a, b) => a - b), metric: y.metric.trim(), why: y.why.trim() })), result: null,
      };
      entry.result = entryResult(entry, s.experiments);
      return entry;
    });
    const order = this.comparisons().map((q) => q.id);
    const kept = (last?.entries ?? []).filter((x) => !next.asked.includes(x.comparison));
    const entries = [...kept, ...fresh].sort((a, b) => order.indexOf(a.comparison) - order.indexOf(b.comparison));
    const v: EvidenceVersion = {
      version: (last?.version ?? 0) + 1, at: nowIso(), by: m.name, entries, reassessed: next.asked, reason: next.reason, answers: out.answers, note: out.note, check: null,
    };
    (s.evidence ??= []).push(v);
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "experiments", title: `Evidence v${v.version}`, text: evidenceText(v, this.comparisons(), s.followups ?? []) });
    this.h.save();
    this.progress();
  }

  private async evidenceCheckTurn(name: string): Promise<void> {
    const s = this.s;
    const v = s.evidence?.at(-1);
    if (!v || v.check || this.evidenceNext()?.kind !== "check") return;
    const m = this.member(name);
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const out = await this.h.call<EvidenceCheckOut>(m, "evidence_check", "research_evidence_check", (session) => evidenceCheckPrompt({
      ...this.evidenceParts(m), ...session, asked: v.reassessed, last: null, version: v, blocking,
    }), {
      unit: "evidence", purpose: "evidence_check", cwd: this.abs(this.experimentsDir()), title: `Check the evidence, version ${v.version}`,
      check: (d) => evidenceCheckProblems(d, v.reassessed, blocking),
    });
    if (s.evidence?.at(-1) !== v || v.check) return;
    v.check = {
      by: m.name, at: nowIso(), verdict: out.verdict, note: out.note,
      issues: out.issues.map((x) => ({ id: x.key.trim(), comparison: x.comparison.trim(), severity: x.severity, issue: x.issue.trim(), evidence: x.evidence.trim() })),
    };
    this.h.save();
    this.progress();
  }

  // ------------------------------------------------------------------ runs on the autopilot's server (remote.ts)

  /**
   * Runs on the server to look at (running, or waiting in its queue while the hours are not reached), or queued ones to
   * hand over there. With the hours reached and nothing running, the queue starts nothing: the run stops to ask.
   */
  private remoteDue(): boolean {
    // Nothing goes to the autopilot's server before agentduo has logged in there.
    if (awaitsServer(this.s)) return false;
    const runs = this.s.runs.filter((r) => r.where === "remote");
    if (runs.some((r) => r.state === "running")) return true;
    if (this.computeStop()) return false;
    const env = this.envRunning("remote");
    return runs.some((r) => r.state === "queued" && (r.sent || this.startable(r, env)));
  }

  /** Runs to stop: those on the server (running, or waiting in its queue) are stopped there, or taken out of its queue. */
  private cancelRemote(runs: readonly ExpRun[]): void {
    const host = this.serverOf();
    const there = runs.filter((r) => r.where === "remote" && (r.state === "running" || (r.state === "queued" && r.sent)));
    if (host && there.length) stopRemote(host, there.map((r) => this.remoteDir(host, r)), this.h.env);
  }

  /**
   * What the server's queue may start: the run setup's runs at once there, and the seconds left of the run's hours
   * (null: no limit): the limit less the runs agentduo counted and the running time of its runs on this machine. The
   * queue runner counts the runs it started that agentduo did not bring back yet (`counted`: those it did).
   */
  private queueSettings(host: RemoteHost): QueueSettings {
    const s = this.s;
    const parallel = approvedSetup(s)?.parallel ?? s.autopilot?.parallel ?? this.h.cfg.research.limits.max_parallel_runs;
    const limit = this.limitHours();
    if (limit === null) return { parallel, budget: null };
    const now = Date.now();
    const local = s.runs.filter((r) => r.state === "running" && r.where === "local" && r.startedAt)
      .reduce((n, r) => n + Math.max(0, (now - Date.parse(r.startedAt!)) / 1000), 0);
    const counted = s.runs.filter((r) => r.where === "remote" && ENDED.has(r.state)).map((r) => this.remoteDir(host, r));
    return { parallel, budget: { sec: limit * 3600 - s.compute.sec - local, counted } };
  }

  /** The queue's settings when they differ from those this process wrote last (its seconds to the minute), else null. */
  private queueChanged(host: RemoteHost): QueueSettings | null {
    const q = this.queueSettings(host);
    return queueKey(q) === this.queueWritten ? null : q;
  }

  private serverOf(): RemoteHost | null {
    return approvedSetup(this.s)?.remote ?? this.s.autopilot?.remote ?? null;
  }

  /** A run's folder on the server. */
  private remoteDir(host: RemoteHost, r: ExpRun): string {
    return `${remoteRoot(host, this.s.id)}/${posix(relative(this.abs(this.experimentsDir()), this.abs(r.dir)))}`;
  }

  /** The server you said your key logs in to: ready (the autopilot goes on), or the guide and the question again. */
  private async checkServer(): Promise<void> {
    const ap = this.s.autopilot;
    if (!ap?.remote) return;
    const host = ap.remote;
    const problem = await checkServer(host, this.h.env, this.h.signal);
    // Aborted, or the server changed (or the autopilot went off) while it was checked: nothing of this check counts.
    if (this.h.signal.aborted || this.s.autopilot !== ap || ap.remote !== host || !ap.on) return;
    if (problem) {
      this.h.keyRefuted(problem);
      return;
    }
    Object.assign(ap, { checked: nowIso(), serverProblem: null });
    this.h.autopilotLine(`${host.host} is ready: agentduo logged in with your SSH key and found ${serverTools(transferOf(this.h.env)).join(" and ")} there. ` +
      "You are asked nothing more until the paper is written; /research autopilot off hands the decisions back to you.");
    this.h.save();
  }

  /** The server did not answer: told once; out of reach for 30 minutes, the run stops (its runs there go on, and are looked at again). */
  private offline(host: RemoteHost, reason: string): void {
    const now = Date.now();
    if (this.unreachableSince === null) {
      this.unreachableSince = now;
      this.h.autopilotLine(`${host.host} could not be reached (${reason}); agentduo tries again every minute, for 30 minutes.`);
    } else if (now - this.unreachableSince >= UNREACHABLE_MS) {
      this.unreachableSince = null;
      this.h.halt(`${host.host} could not be reached for 30 minutes (${reason})`);
    }
  }

  private online(host: RemoteHost): void {
    if (this.unreachableSince === null) return;
    this.unreachableSince = null;
    this.h.autopilotLine(`${host.host} answers again.`);
  }

  /**
   * The server's runs: queued ones started (the experiments folder copied there first), running ones looked at, ended
   * ones brought back. Waits between looks until something changed, or the run stops.
   */
  private async remote(): Promise<void> {
    const s = this.s;
    const host = this.serverOf();
    if (!host) {
      for (const r of s.runs.filter((x) => x.where === "remote" && (x.state === "queued" || x.state === "running"))) {
        Object.assign(r, { state: "failed", error: "the run setup names no server", endedAt: nowIso(), pid: null });
        this.runChanged(r);
      }
      this.h.save();
      this.progress();
      return;
    }
    const signal = this.h.signal;
    for (;;) {
      if (signal.aborted) return;
      const started = await this.startRemote(host);
      const ended = await this.pollRemote(host);
      if (started || ended || signal.aborted || !this.remoteDue()) return;
      await new Promise<void>((resolve) => {
        const t = setTimeout(done, this.h.remotePollMs);
        function done() {
          clearTimeout(t);
          signal.removeEventListener("abort", done);
          resolve();
        }
        signal.addEventListener("abort", done);
      });
    }
  }

  /**
   * Hands every run that may start to the server's queue at once (a batch's runs once its environment is ready there,
   * one environment step at a time), the experiments folder copied there first: its runner starts them in order, as
   * many at once as the run setup says, until the hours are spent, whether agentduo looks or not.
   */
  private async startRemote(host: RemoteHost): Promise<boolean> {
    const s = this.s;
    const signal = this.h.signal;
    if (this.computeStop()) return false;
    const handed: ExpRun[] = [];
    let env = this.envRunning("remote");
    for (const r of s.runs) {
      if (r.where !== "remote" || r.state !== "queued" || r.sent || !this.startable(r, env)) continue;
      if (r.kind === "env") env = true;
      handed.push(r);
    }
    if (!handed.length) return false;
    const fail = (why: string) => {
      for (const r of handed) {
        Object.assign(r, { state: "failed", error: why, endedAt: nowIso() });
        this.runChanged(r);
      }
      this.h.save();
      this.progress();
      return true;
    };
    const copied = await push(host, this.abs(this.experimentsDir()), remoteRoot(host, s.id), this.h.env, signal);
    if (signal.aborted) return false;
    if (unreachable(copied)) {
      this.offline(host, reasonOf(copied));
      return false;
    }
    if (copied.code !== 0) return fail(`could not copy the experiments folder to ${host.host}: ${reasonOf(copied)}`);
    this.online(host);
    const minutes = approvedSetup(s)?.max_run_minutes ?? null;
    const specs = handed.map((r) => ({
      dir: this.remoteDir(host, r), cwd: posix(relative(this.abs(r.dir), this.abs(r.cwd))) || ".", command: r.command, timeoutSec: minutes ? minutes * 60 : 0,
      label: `run ${r.id} (${r.idea} ${r.name}) of research run ${s.id}`, order: s.runs.indexOf(r) + 1, alone: !!r.alone,
    }));
    const settings = this.queueSettings(host);
    let res: Awaited<ReturnType<typeof enqueue>>;
    try {
      res = await enqueue(host, remoteRoot(host, s.id), specs, settings, this.h.env, signal);
    } catch (e) {
      return fail(`could not start on ${host.host}: ${(e as Error).message}`);
    }
    if (signal.aborted) return false;
    if (!(res instanceof Map)) {
      this.offline(host, res.unreachable);
      return false;
    }
    this.queueWritten = queueKey(settings);
    handed.forEach((r, i) => {
      const x = res.get(specs[i]!.dir);
      if (x === true) r.sent = true;
      else Object.assign(r, { state: "failed", error: `could not start on ${host.host}: ${x?.error ?? "no answer"}`, endedAt: nowIso() });
      this.runChanged(r);
    });
    this.h.save();
    this.progress();
    return true;
  }

  /**
   * Looks at the runs on the server (those running, and those waiting in its queue): one its runner started is running
   * from then; one that ended comes back and ends here. The look writes the queue's settings when they changed (the
   * hours counted, raised, or the runs at once), and starts its runner again when runs wait there and none runs.
   */
  private async pollRemote(host: RemoteHost): Promise<boolean> {
    const s = this.s;
    const signal = this.h.signal;
    const running = s.runs.filter((r) => r.where === "remote" && (r.state === "running" || (r.state === "queued" && r.sent)));
    if (!running.length) return false;
    const dirs = running.map((r) => this.remoteDir(host, r));
    const settings = this.queueChanged(host);
    const res = await pollServer(host, dirs, this.h.env, signal, { root: remoteRoot(host, s.id), settings });
    if (signal.aborted) return false;
    if (!(res instanceof Map)) {
      this.offline(host, res.unreachable);
      return false;
    }
    this.online(host);
    if (settings) this.queueWritten = queueKey(settings);
    const minutes = approvedSetup(s)?.max_run_minutes ?? null;
    let changed = false;
    for (const [i, r] of running.entries()) {
      const st = res.get(dirs[i]!) ?? "lost";
      if (st === "queued") continue;
      if (typeof st === "object" && "running" in st) {
        // Started by the queue's runner while agentduo did not look: running since it says.
        if (r.state === "queued") {
          Object.assign(r, { state: "running", startedAt: st.running ?? nowIso() });
          this.runChanged(r);
          changed = true;
        }
        continue;
      }
      // Its folder comes back first (its outputs and logs), then it ends here.
      const back = await fetchRun(host, dirs[i]!, this.abs(r.dir), this.h.env, signal);
      if (signal.aborted) break;
      if (unreachable(back)) {
        this.offline(host, reasonOf(back));
        break;
      }
      if (st === "lost") {
        Object.assign(r, {
          state: "lost", endedAt: nowIso(),
          error: r.state === "queued" ? `its place in ${host.host}'s queue is gone (the server restarted, or its folder was removed)`
            : `its wrapper on ${host.host} ended without an exit record (the server restarted, or it was killed)`,
        });
      } else {
        const ex = st.ended;
        r.state = ex.timedOut ? "timed_out" : ex.code === 0 && !ex.error ? "done" : "failed";
        r.exit = ex.code;
        r.error = ex.timedOut ? `stopped after ${minutes ?? "its"} min` : ex.error ?? null;
        // Its start and end as the server wrote them (one clock, as its queue counts the hours).
        r.startedAt = ex.startedAt || r.startedAt;
        r.endedAt = ex.endedAt;
      }
      if (back.code !== 0) {
        r.state = r.state === "done" ? "failed" : r.state;
        r.error = [r.error, `its folder could not be brought back from ${host.host}: ${reasonOf(back)}`].filter(Boolean).join("; ");
      }
      r.pid = null;
      r.outputsDigest = treeDigest(join(this.abs(r.dir), "outputs"));
      this.s.compute.sec += Math.max(0, (Date.parse(r.endedAt!) - Date.parse(r.startedAt ?? r.endedAt!)) / 1000);
      this.runChanged(r);
      changed = true;
    }
    if (changed) {
      this.h.save();
      this.progress();
    }
    return changed;
  }

  /** Waits until a run on this machine ended (its exit record, or its wrapper gone), or the run stops. */
  private async watch(): Promise<void> {
    const signal = this.h.signal;
    for (;;) {
      if (signal.aborted) return;
      await new Promise<void>((resolve) => {
        const t = setTimeout(done, this.h.pollMs);
        function done() {
          clearTimeout(t);
          signal.removeEventListener("abort", done);
          resolve();
        }
        signal.addEventListener("abort", done);
      });
      const ended = this.s.runs.some((r) => r.state === "running" && r.where === "local" && (readExit(this.abs(r.dir)) || !r.pid || !alive(r.pid)));
      if (ended || !this.s.runs.some((r) => r.state === "running")) return;
    }
  }

  private async scoreRun(id: string): Promise<void> {
    const r = this.s.runs.find((x) => x.id === id);
    if (!r) return;
    const e = this.exp(r.idea);
    const c = this.frozenContract(e);
    if (!c || !e.frozen) {
      r.scoreError = "the experiment has no frozen evaluator";
      this.runChanged(r);
      this.h.save();
      return;
    }
    const ws = this.abs(join(e.dir, "eval"));
    if (!e.evalEdited && existsSync(ws) && treeDigest(ws) !== e.frozen.evalDigest) {
      e.evalEdited = true;
      this.h.warn(`${posix(e.dir)}/eval changed after the evaluator was frozen; agentduo scores every run with the frozen copy (digest ${e.frozen.evalDigest}).`);
    }
    const dir = this.abs(r.dir);
    const res = await score({
      command: c.eval.command, cwd: this.frozenCopy(e, e.frozen.version), outputs: join(dir, "outputs"), metrics: join(dir, "metrics.json"), timeoutMs: SCORE_MS, env: this.h.env,
      signal: this.h.signal, split: r.split ?? "dev",
    });
    if (res.error === "stopped") return;
    writeFileSync(join(dir, "score.log"), res.log);
    r.metrics = res.metrics;
    r.scoreError = res.error;
    r.scoredWith = e.frozen.evalDigest;
    this.runChanged(r);
    this.h.save();
  }

  private dossier(): string {
    return this.s.written!.dir;
  }

  private async contractTurn(idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const pi = this.pi;
    const plan = planOf(s, e)!;
    const n = e.contracts.length;
    const check = e.checks.at(-1);
    // A revision answers the check's issues, your words (user) and a failed evaluator check (evaluator_check), and changes nothing else.
    const owed = [
      ...(check && check.version === n && check.verdict === "revise" ? check.issues.map((x) => x.id) : []),
      ...(n && e.contractNote ? [USER_REQUEST] : []), ...(n && e.evalFailure ? [EVALUATOR_CHECK] : []), ...(n && e.assetFailure ? [ASSET_REVIEW] : []),
      ...(n && e.devRevision ? [DEV_REVISION] : []),
    ];
    // The develop flow's protocol maps the approved brief's comparisons (an older brief has none: the PI derives them).
    const develop = e.flow ? { comparisons: e.review ? [reviewComparison(e)] : (approvedBrief(s)?.comparisons ?? []).map((x) => x.id) } : null;
    const dir = this.abs(e.dir);
    const previous = e.contracts.at(-1) ?? null;
    const evalBefore = fileDigests(join(dir, "eval"));
    const evalTexts = previous ? textFiles(join(dir, "eval")) : {};
    const evalChanged = () => filesChanged(evalBefore, fileDigests(join(dir, "eval")));
    const protocol = this.protocol();
    const out = await this.h.call<ContractOut>(pi, "contract", "research_contract", (session) => contractPrompt({
      ...this.h.parts(pi), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), setup: approvedSetup(s), maxRounds: this.contractLimit(e), protocol,
    }), {
      unit: idea, purpose: "contract", cwd: dir, title: `Write ${idea}'s contract and evaluator, version ${n + 1}`,
      check: (d) => [
        ...contractProblems(d.contract, develop), ...this.evalFolderProblems(dir, d.contract), ...answersProblems(d.answers, owed, "issue"),
        ...contractRevisionProblems(previous, n, d, owed, previous ? evalChanged() : []), ...this.evidenceRevisionProblems(e, d.contract, previous ? evalChanged() : []),
      ],
    });
    if (e.step !== "contract" || e.contracts.length !== n) return;
    if (previous) {
      (e.evalChanges ??= [])[n] = evalChanged();
      (e.evalDiffs ??= [])[n] = filesDiff(evalTexts, textFiles(join(dir, "eval")), "eval/");
    }
    e.contracts.push(structuredClone(out.contract));
    (e.answers ??= [])[n] = out.answers;
    e.evalFailure = null;
    e.assetFailure = null;
    e.devRevision = null;
    e.contractNote = null;
    e.step = "check";
    this.h.save();
    this.progress();
  }

  /**
   * A revision while the evidence layer is frozen (after you confirmed a version) changes that layer only: the decision
   * layer the selection rests on, and the evaluator, stay as they are.
   */
  private evidenceRevisionProblems(e: Experiment, c: ContractOut["contract"], evalChanged: readonly string[]): string[] {
    if (e.layer !== "evidence" || !e.method) return [];
    const parts = decisionChanges(this.methodContract(e), c as ContractBody);
    return [
      ...(parts.length ? [`the revision changes the decision layer (${parts.join(", ")}): development selected ${e.method.version} under it, so only the ` +
        `evidence layer may change now (its runs ${evidenceRuns(this.methodContract(e)).join(", ") || "(none)"}, their baselines, and the comparisons they settle); ` +
        "give the decision layer as it was"] : []),
      ...(evalChanged.length ? [`eval/ changed (${evalChanged.join(", ")}): the evaluator belongs to the decision layer; restore it`] : []),
    ];
  }

  private evalFolderProblems(dir: string, c: ContractOut["contract"]): string[] {
    const isDir = (p: string) => existsSync(p) && statSync(p).isDirectory();
    if (!isDir(join(dir, "eval"))) return ["write the evaluator into eval/ of your folder first: there is no eval/ folder"];
    return (["sample", "wrong"] as const).filter((k) => c.eval[k].trim() && !isDir(join(dir, "eval", c.eval[k])))
      .map((k) => `contract.eval.${k}: eval/${c.eval[k]} is not a folder; make it in eval/ with the ${k === "sample" ? "sample output of a run" : "wrong output"}`);
  }

  private async checkTurn(name: string, idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const m = this.member(name);
    const plan = planOf(s, e)!;
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const version = e.contracts.length;
    const dir = this.abs(e.dir);
    const review = contractReview(e, blocking);
    const protocol = this.protocol();
    const out = await this.h.call<ContractCheckOut>(m, "contract_check", "research_contract_check", (session) => contractCheckPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), evalFiles: filesUnder(join(dir, "eval")), blocking, protocol,
    }), {
      unit: idea, purpose: "contract_check", cwd: dir, title: `Check ${idea}'s contract, version ${version}`,
      check: (d) => [...contractCheckProblems(d, blocking, review), ...protocolRefProblems(d.issues, "issues", protocol.items)],
    });
    if (e.step !== "check" || e.contracts.length !== version) return;
    e.checks.push({ version, by: m.name, sameCli: m.backend === this.pi.backend, verdict: out.verdict, issues: out.issues.map((x) => ({ ...keptIssue(x, review), protocol: x.protocol })) });
    if (out.verdict === "pass") e.step = "eval";
    else this.contractRound(e, "the critic's check asked for a revision");
    this.h.save();
    this.progress();
  }

  private async codeTurn(idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const m = this.member(e.engineer);
    const plan = planOf(s, e)!;
    const kind = e.step === "full" ? "full" : "pilot";
    const step = e.step;
    const c = this.frozenContract(e)!;
    const last = e.reviews.at(-1);
    const review = last && last.verdict === "fix" ? last : null;
    const owed = review && !review.answered ? review.findings.map((f) => f.id) : [];
    const dir = this.abs(e.dir);
    const asked = (e.asked ? `\n\n## You asked for changes to the last batch\n${e.asked}` : "") +
      (e.fixNote ? `\n\n## What the user said, letting the fixes go on\n${e.fixNote}` : "") + faultPart(e);
    const protocol = this.protocol();
    const out = await this.h.call<EngineerOut>(m, "code", "research_engineer", (session) => engineerPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), setup: approvedSetup(s), kind, review: owed.length ? review : null,
      earlier: s.runs.filter((r) => r.idea === idea && r.kind !== "eval"), protocol,
    }) + asked, {
      unit: idea, purpose: "code", cwd: dir, title: `${kind === "pilot" ? "Write the code and the pilot batch" : "Propose the full batch"} of ${idea}`,
      check: (d) => [
        ...(existsSync(join(dir, "code")) ? [] : ["write the code into code/ of your folder first: there is no code/ folder"]),
        ...environmentProblems(d.environment, (p) => existsSync(join(dir, ...p.trim().split(/[\\/]/)))),
        ...batchProblems(d.batch.runs, c, kind), ...answersProblems(d.answers, owed, "finding"),
      ],
    });
    if (e.step !== step || e.batch) return;
    if (review && owed.length) review.answered = out.answers;
    e.notes = out.note;
    e.asked = null;
    e.fixNote = null;
    e.reviewFault = null;
    e.envFailure = null;
    const b = this.newBatch(e, kind, m.name);
    const env = out.environment;
    if (env) b.env = { files: env.files.map((f) => f.trim().replace(/\\/g, "/")).filter(Boolean), check: env.check.trim(), install: env.install.trim(), runs: [] };
    const cwd = join(e.dir, "code");
    for (const run of out.batch.runs) {
      const id = this.nextRunId();
      const rdir = join(e.dir, "runs", id);
      this.addRun(b, {
        id, dir: rdir, name: run.name, kind: run.kind, purpose: run.purpose, command: runCommand(run.command, this.abs(cwd), this.abs(join(rdir, "outputs"))), cwd, seed: run.seed,
        subset: run.subset, minutes: run.minutes,
      });
    }
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "batch", title: `${b.id}: ${idea}'s ${kind} batch`, text: batchText(b, this.runsOf(b), cwd) });
    this.h.save();
    this.progress();
  }

  /** The PI's next development round: what the last one showed and the change worth running next (or why the protocol cannot stand). */
  private async devTurn(idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const pi = this.pi;
    const plan = planOf(s, e)!;
    const n = e.rounds?.length ?? 0;
    const last = e.rounds?.at(-1);
    if (!last) return;
    const dir = this.abs(e.dir);
    const used = (e.rounds ?? []).map((r) => r.version);
    const protocol = this.protocol();
    const c = this.frozenContract(e)!;
    const reading = (e.readings ?? []).find((x) => x.round === last.n) ?? null;
    const out = await this.h.call<DevProposalOut>(pi, "dev", "research_dev_proposal", (session) => devProposalPrompt({
      ...this.h.parts(pi), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), protocol, ledger: this.ledgerOf(e), exposures: this.exposuresOf(e),
      runs: this.roundRuns(last), patience: this.patienceLimit(), reading,
    }) + (e.devNote ? `\n\n## What the user said, asking for more rounds\n${e.devNote}` : ""), {
      unit: idea, purpose: "dev", cwd: dir, title: `Propose ${idea}'s development round ${n + 1}`,
      check: (d) => devProposalProblems(d, used, (p) => existsSync(join(dir, ...p.split("/"))), { contract: c, reading: !reading }),
    });
    if (e.step !== "develop" || (e.rounds?.length ?? 0) !== n || this.currentRound(e) || e.devDue || e.readingAsked) return;
    if (out.code_reading !== null) {
      // The plan did not explain the result: a critic reads the code first, then the PI proposes again with its reading.
      e.readingAsked = { round: last.n, ask: out.code_reading.trim() };
      this.h.save();
      this.progress();
      return;
    }
    e.devNote = null;
    if (out.protocol !== null) {
      // The protocol cannot stand: its next version (one more is allowed for it), checked, its assets fetched again; then
      // the version selected so far is measured again under it (`remeasure`).
      e.devRevision = `${out.protocol.trim()}\n(The analysis: ${out.analysis.trim()})`;
      e.allowed = this.contractLimit(e) === UNTIL_AGREED ? UNTIL_AGREED : e.contracts.length + 1;
      e.step = "contract";
      s.decisions.push({ kind: "contracts", at: nowIso(), text: `${idea}: the PI revises the protocol during development: ${out.protocol.trim()}` });
      this.h.save();
      this.progress();
      return;
    }
    const direction = !!e.direction;
    e.direction = null;
    const diagnostics = (out.diagnostics ?? []).map((x) => ({ run: x.run.trim(), why: x.why.trim() }));
    this.startRound(e, {
      version: out.version.trim(), analysis: out.analysis.trim(), observation: out.observation.trim(), evidence: out.evidence.trim(), change: out.change.trim(),
      measure: out.measure.trim(), direction, ...(diagnostics.length ? { diagnostics } : {}),
    });
  }

  /**
   * The engineer builds a development round (every core run once, as templates; agentduo saves code/ and runs the copy's
   * decision runs and diagnostics on the dev seeds at once, as the run setup approved), fixes the rehearsal before the
   * confirmation, or changes a confirmation's code (a deviation you allowed, or its environment mended), which is asked
   * about as a batch.
   */
  private async developCodeTurn(idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const m = this.member(e.engineer);
    const plan = planOf(s, e)!;
    const c = this.frozenContract(e)!;
    const step = e.step;
    const extended = step === "extended";
    const f = step === "confirm" && e.followup ? this.followup(e.followup) ?? null : null;
    // Before the confirmation, a rehearsal run that failed (no deviation: nothing on test was seen); after it, a change you allowed.
    const rehearsal = step === "confirm" && !f && !e.deviating && !!e.rehearsalFailure;
    const confirm = step === "confirm" && !f && !rehearsal;
    const r = confirm || extended || f || rehearsal ? null : this.currentRound(e);
    if (!confirm && !extended && !f && !rehearsal && r?.state !== "proposed") return;
    const last = e.reviews.at(-1);
    const review = last && last.verdict === "fix" && !last.answered &&
      (extended ? last.kind === "extended" : f || rehearsal ? false : confirm ? last.kind === "confirm" : last.kind === "dev" && r!.batches.includes(last.batch)) ? last : null;
    const mb = this.methodBatch(e);
    const later = extended || f ? {
      kind: extended ? "extended" as const : "followup" as const, id: f?.id ?? null, method: e.method?.version ?? "the confirmed version",
      folder: mb?.cwd ? posix(relative(e.dir, mb.cwd)) : "code", runs: extended ? this.extendedRuns(e).map((x) => x.name) : [...new Set(f!.items.map((x) => x.run))],
      seeds: extended ? testSeeds(c) : [...new Set(f!.items.flatMap((x) => x.seeds))].sort((a, b) => a - b), items: f?.items ?? [],
    } : null;
    const owed = review ? review.findings.map((f) => f.id) : [];
    const dir = this.abs(e.dir);
    const protocol = this.protocol();
    const reusable = r ? c.runs.filter((x) => isCore(x) && x.kind === "baseline" && !this.reuseProblem(e, x.name)).map((x) => x.name) : [];
    const deviation = e.deviating;
    const failure = rehearsal ? e.rehearsalFailure! : null;
    const mc = rehearsal ? this.methodContract(e) : c;
    // The core runs the selected copy has no command for yet (the evidence layer's, once its assets are frozen).
    const build = rehearsal ? coreContract(mc).runs.filter((x) => !(e.method!.templates ?? []).some((t) => t.name === x.name)).map((x) => x.name) : [];
    // Built again (a fix, a mended environment, a stop): what its earlier attempt scored, which it may keep.
    const again = r?.batches.length ? [...new Set(this.roundRuns(r).filter((x) => x.metrics).map((x) => x.name))] : null;
    const out = await this.h.call<EngineerOut>(m, "code", "research_engineer", (session) => developCodePrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), setup: approvedSetup(s), review, protocol, ledger: this.ledgerOf(e),
      exposures: this.exposuresOf(e), round: r, reusable, earlier: s.runs.filter((x) => x.idea === idea && x.kind !== "eval" && x.kind !== "env" && x.kind !== "asset"), later,
      again, seedFailure: r ? e.seedFailure ?? null : null,
      rehearsal: rehearsal ? {
        method: e.method!.version, folder: this.rehearsalFolder(e), failure: failure!, fixed: e.method!.fixed ?? [],
        build,
      } : null,
    }) + (e.asked ? `\n\n## The user sent the last batch back\n${e.asked}` : "") + (e.fixNote ? `\n\n## What the user said, letting the fixes go on\n${e.fixNote}` : "") + (deviation?.words ? `\n\n## What the user said, allowing the deviation\n${deviation.words}` : "") + faultPart(e), {
      unit: idea, purpose: "code", cwd: dir,
      title: extended ? `Build ${idea}'s extended runs` : f ? `Measure what ${idea}'s confirmation lacks (${f.id})` : rehearsal ? (build.length ? `Build ${idea}'s ${build.join(", ")} before the confirmation` : `Fix ${idea}'s rehearsal before the confirmation`)
        : confirm ? `Fix ${idea}'s confirmation` : `Build ${idea}'s ${r!.version} (round ${r!.n})`,
      check: (d) => [
        ...(existsSync(join(dir, "code")) ? [] : ["write the code into code/ of your folder first: there is no code/ folder"]),
        ...environmentProblems(d.environment, (p) => existsSync(join(dir, ...p.trim().split(/[\\/]/)))),
        ...(later
          ? laterBatchProblems(d.batch.runs, d.reuse, c, { tier: extended ? "extended" : "core", needed: later.runs, seeds: later.seeds.length })
          : devBatchProblems(d.batch.runs, d.reuse, mc, (name) => (rehearsal ? "the rehearsal needs every core run's command" : confirm ? "a confirmation runs every core run on test" : this.reuseProblem(e, name)),
            { diagnostics: r ? d.diagnostics ?? [] : [], affected: d.affected ?? null, development: !!r })),
        ...answersProblems(d.answers, owed, "finding"),
      ],
    });
    if (e.step !== step || e.batch || (f ? e.followup !== f.id : extended ? false : rehearsal ? e.rehearsalFailure !== failure
      : confirm ? e.deviating !== deviation : this.currentRound(e) !== r || r!.state !== "proposed")) return;
    if (review) review.answered = out.answers;
    e.notes = out.note;
    e.asked = null;
    e.fixNote = null;
    e.reviewFault = null;
    e.envFailure = null;
    const templates: RunTemplate[] = out.batch.runs.map((x) => ({ name: x.name.trim(), kind: x.kind, purpose: x.purpose, template: x.command, minutes: x.minutes }));
    const env: BatchEnvironment | undefined = out.environment
      ? { files: out.environment.files.map((f) => f.trim().replace(/\\/g, "/")).filter(Boolean), check: out.environment.check.trim(), install: out.environment.install.trim(), runs: [] }
      : undefined;
    if (later) this.proposeLater(e, m.name, templates, env ?? (mb?.env ? { ...mb.env, runs: [] } : undefined), f);
    else if (rehearsal) this.fixRehearsal(e, m.name, templates, env, out.affected ?? null, build);
    else if (confirm) this.proposeDeviation(e, m.name, templates, env);
    else this.buildRound(e, r!, m.name, templates, env, out);
    this.h.save();
    this.progress();
  }

  /** The folder the method's copy ran its last rehearsal in, relative to the experiment's folder ("code" before any). */
  private rehearsalFolder(e: Experiment): string {
    const b = [...this.s.batches].reverse().find((x) => x.idea === e.idea && x.pass === "rehearsal" && x.cwd);
    return b?.cwd ? posix(relative(e.dir, b.cwd)) : "code";
  }

  /**
   * A round built: every core run's command kept with it (the others wait for the rehearsal and the confirmation); its
   * batch runs the decision runs and the diagnostics on the dev seeds, from a saved copy of code/. Built again (a fix, a
   * mended environment, a stop), it keeps each earlier result whose command is unchanged and that the engineer says the
   * change does not affect (a baseline it reuses from the earlier attempt too), and runs the rest.
   */
  private buildRound(e: Experiment, r: DevRound, by: string, templates: readonly RunTemplate[], env: BatchEnvironment | undefined,
    out: Pick<EngineerOut, "reuse" | "diagnostics" | "affected">): void {
    const c = this.frozenContract(e)!;
    const prior = r.batches.length ? this.roundRuns(r) : [];
    const priorTemplates = r.batches.length ? this.templates(e, r, c) : [];
    const forced = new Set(e.seedRuns ?? []);
    const reuse = [...new Set(out.reuse.map((x) => x.trim()))];
    // A baseline this round's earlier attempt scored is kept with it; one an accepted earlier round scored is reused from there.
    const own = reuse.filter((n) => prior.length > 0 && !forced.has(n) && this.scoredOnDev(c, prior, n));
    const cross = reuse.filter((n) => !own.includes(n));
    r.templates = [...templates, ...own.map((n) => priorTemplates.find((t) => t.name === n)).filter((t): t is RunTemplate => !!t)];
    const diagnostics: Diagnostic[] = [...(r.proposal?.diagnostics ?? []), ...(out.diagnostics ?? []).map((d) => ({ run: d.run.trim(), why: d.why.trim() }))]
      .filter((d, i, all) => all.findIndex((x) => x.run === d.run) === i && r.templates!.some((t) => t.name === d.run));
    if (diagnostics.length) r.diagnostics = diagnostics;
    else delete r.diagnostics;
    if (cross.length) r.reused = cross;
    else delete r.reused;
    const decision = decisionRuns(c);
    const wanted = [...decision, ...diagnostics.map((d) => d.run)].filter((n) => r.templates!.some((t) => t.name === n));
    const affected = out.affected ? new Set(out.affected.map((x) => x.trim())) : null;
    const same = (n: string) => priorTemplates.find((t) => t.name === n)?.template === r.templates!.find((t) => t.name === n)?.template;
    const keeps = prior.length ? wanted.filter((n) => !forced.has(n) && (own.includes(n) || (affected !== null && !affected.has(n) && same(n) && this.scoredOnDev(c, prior, n)))) : [];
    const runs = r.templates.filter((t) => wanted.includes(t.name) && !keeps.includes(t.name));
    const b = this.newBatch(e, "dev", by);
    b.round = r.n;
    b.pass = "first";
    b.code = this.saveCopy(e, b.id, join(e.dir, "code"));
    if (keeps.length) b.keeps = keeps;
    // Nothing to run (every result kept): the batch carries the new copy, and settles at once.
    if (runs.length && env) b.env = env;
    this.fill(e, b, c, runs, devSeeds(c), "dev", join(e.dir, "code"));
    if (runs.length) this.writeSums(e, b, "code");
    delete e.seedRuns;
    e.seedFailure = null;
    r.batches.push(b.id);
    r.state = "running";
    this.batchDoc(b, `${e.idea}'s ${r.version} (round ${r.n}) on dev${keeps.length ? `; kept from its earlier attempt: ${keeps.join(", ")}` : ""}`);
    this.autoApprove(b);
  }

  /**
   * A confirmation's code changed (the audit's fix you allowed, or its environment mended): a new confirm batch from the
   * code as it is now, asked about as a batch. The deviation goes with it, recorded once its runs ran (`recordDeviation`):
   * sent back, the engineer proposes again with it (`Experiment.deviating` stays until then).
   */
  private proposeDeviation(e: Experiment, by: string, templates: readonly RunTemplate[], env: BatchEnvironment | undefined): void {
    const d = e.deviating!;
    const c = this.methodContract(e);
    const b = this.newBatch(e, "confirm", by);
    b.code = this.saveCopy(e, b.id, join(e.dir, "code"));
    if (env) b.env = env;
    const folder = this.restore(e, b, b.code, "confirm");
    this.fill(e, b, c, templates, testSeeds(c), "test", b.cwd!);
    this.writeSums(e, b, folder);
    const m = e.method!;
    const before = new Map(m.copy.files.map((f) => [f.path, f.sha256]));
    const now = new Map(b.code.files.map((f) => [f.path, f.sha256]));
    const changed = [...new Set([...before.keys(), ...now.keys()])].filter((p) => before.get(p) !== now.get(p)).sort();
    b.deviation = { ...d, changed, recorded: false };
    this.batchDoc(b, `${e.idea}'s confirmation on test, its code changed`);
  }

  /**
   * A confirm batch of changed code ran: its deviation recorded when the code differs from the selected version's (and
   * an exposure, when test results informed it), before its verdict; the experiment's deviation is then settled.
   */
  private recordDeviation(e: Experiment, b: Batch): void {
    const d = b.deviation;
    if (!d || d.recorded) return;
    d.recorded = true;
    e.deviating = null;
    if (d.why !== "audit" && !d.changed.length) return;
    const s = this.s;
    const m = e.method!;
    const earlier = d.review ? s.batches.find((x) => x.id === d.review) : undefined;
    const verdict = earlier ? verdictOf(coreContract(this.methodContract(e)), latestAttempts(this.runsOf(earlier)), { batch: earlier, pilot: false, at: nowIso() }) : null;
    // The audit's findings the fix answers: those of its review of that confirmation (a proposal sent back answers none again).
    const audit = d.review ? [...e.reviews].reverse().find((r) => r.kind === "confirm" && r.batch === d.review && r.verdict === "fix") : undefined;
    const findings = audit?.findings.map((f) => f.id) ?? [];
    const files = d.changed.length ? `files changed from ${m.version}: ${d.changed.join(", ")}` : `no file of ${m.version}'s code changed`;
    const text = d.why === "audit"
      ? `the code of ${m.version}'s confirmation changed after its test results (${d.review}) were seen, as the user allowed${d.words ? ` ("${d.words}")` : ""}: ` +
        `${findings.length ? `the audit's findings ${findings.join(", ")}; ` : ""}${files}; the verdict before it: ${verdict ? `${verdict.result} (${d.review})` : "none"}; ${b.id} runs it`
      : `the confirmation's environment could not be readied, and its engineer changed ${m.version}'s code before any confirm run was scored (${files}); ${b.id} runs it`;
    s.deviations.push({ id: `D${s.deviations.length + 1}`, idea: e.idea, text, at: nowIso() });
    if (d.why === "audit") this.addExposure(e, `${m.version}'s code was corrected after the confirmation's test results (${d.review}) were seen`, `the deviation you allowed (D${s.deviations.length})`);
  }

  /**
   * After the confirmation, a batch on test from a saved copy of code/: the extended runs, or a follow-up's runs (on the
   * seeds it names), asked about as a batch; their folder beside code/ (`extended-<B>`, `followup-<B>`).
   */
  private proposeLater(e: Experiment, by: string, templates: readonly RunTemplate[], env: BatchEnvironment | undefined, f: Followup | null): void {
    const c = this.methodContract(e);
    const b = this.newBatch(e, f ? "confirm" : "extended", by);
    if (f) {
      b.followup = f.id;
      f.state = "running";
      f.batch = b.id;
    }
    b.code = this.saveCopy(e, b.id, join(e.dir, "code"));
    if (env) b.env = env;
    const folder = this.restore(e, b, b.code, f ? "followup" : "extended");
    const seeds = f ? [...new Set(f.items.flatMap((x) => x.seeds))].sort((x, y) => x - y) : testSeeds(c);
    this.fill(e, b, c, templates, seeds, "test", b.cwd!);
    this.writeSums(e, b, folder);
    const changed = this.changedFromMethod(e, b.code);
    const from = `${changed.length ? `files changed from ${e.method?.version}: ${changed.join(", ")}` : `${e.method?.version}'s code as it was`}`;
    this.batchDoc(b, f ? `${e.idea}'s follow-up ${f.id} on test (${from})` : `${e.idea}'s extended runs on test (${from})`);
  }

  /** The engineer fetches the protocol's assets: the scripts in code/, and an asset batch the approved run setup covers. */
  private async assetsTurn(idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const m = this.member(e.engineer);
    const plan = planOf(s, e)!;
    const c = e.contracts.at(-1)!;
    const version = e.contracts.length;
    const last = e.reviews.at(-1);
    const review = last && last.kind === "assets" && last.verdict === "fix" && !last.answered ? last : null;
    const owed = review ? review.findings.map((f) => f.id) : [];
    const dir = this.abs(e.dir);
    const protocol = this.protocol();
    const u = approvedSetup(s);
    const out = await this.h.call<AssetsOut>(m, "assets", "research_assets", (session) => assetsPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), setup: u, review, protocol, place: placeOf(u, { idea, kind: "assets" }),
      earlier: s.runs.filter((r) => r.idea === idea && r.kind === "asset"), ledger: this.ledgerOf(e),
      keepable: s.runs.filter((r) => r.idea === idea && r.kind === "asset" && !this.keepProblems(e, [r.id], [], review).length).map((r) => r.id),
    }) + (e.fixNote ? `\n\n## What the user said, letting the fixes go on\n${e.fixNote}` : ""), {
      unit: idea, purpose: "assets", cwd: dir, title: e.layer === "evidence" ? `Fetch and check ${idea}'s evidence layer before its confirmation` : `Fetch and check ${idea}'s assets`,
      check: (d) => [
        ...(existsSync(join(dir, "code")) ? [] : ["write the scripts into code/ of your folder first: there is no code/ folder"]),
        ...environmentProblems(d.environment, (p) => existsSync(join(dir, ...p.trim().split(/[\\/]/)))),
        ...assetsProblems(d, c, e.layer === "evidence" ? "evidence" : "decision"), ...this.keepProblems(e, d.keep ?? [], d.batch.runs, review),
        ...answersProblems(d.answers, owed, "finding"),
      ],
    });
    if (e.step !== "assets" || e.batch || e.contracts.length !== version) return;
    if (review) review.answered = out.answers;
    e.notes = out.note;
    e.fixNote = null;
    e.envFailure = null;
    const b = this.newBatch(e, "assets", m.name);
    if (e.layer === "evidence") b.layer = "evidence";
    b.assets = out.assets.map((a) => ({ ...a, name: a.name.trim() }));
    const kept = [...new Set((out.keep ?? []).map((x) => x.trim()))];
    if (kept.length) b.kept = kept;
    const env = out.environment;
    if (env) b.env = { files: env.files.map((f) => f.trim().replace(/\\/g, "/")).filter(Boolean), check: env.check.trim(), install: env.install.trim(), runs: [] };
    const cwd = join(e.dir, "code");
    for (const run of out.batch.runs) {
      const id = this.nextRunId();
      const rdir = join(e.dir, "runs", id);
      this.addRun(b, {
        id, dir: rdir, name: run.name.trim(), kind: "asset", purpose: run.purpose, command: runCommand(run.command, this.abs(cwd), this.abs(join(rdir, "outputs"))), cwd, seed: null,
        subset: false, minutes: run.minutes,
      });
    }
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "batch", title: `${b.id}: ${idea}'s assets`, text: batchText(b, this.runsOf(b), cwd) });
    this.autoApprove(b);
    this.h.save();
    this.progress();
  }

  private async reviewTurn(name: string, idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    if (e.step === "develop" && e.readingAsked && !this.currentRound(e)) return this.readingTurn(name, idea);
    const m = this.member(name);
    const plan = planOf(s, e)!;
    const kind: RunReview["kind"] = e.step === "audit" ? "audit" : e.step === "asset_review" ? "assets" : e.step === "develop" ? "dev" : e.step === "confirm_review" ? "confirm"
      : e.step === "extended_review" ? "extended" : "pilot";
    const step = e.step;
    const round = kind === "dev" ? this.currentRound(e) : null;
    if (kind === "dev" && round?.state !== "review") return;
    const b = s.batches.find((x) => x.id === e.batch)!;
    const runs = round ? this.roundRuns(round) : kind === "confirm" || kind === "extended" ? latestAttempts(this.runsOf(b)) : this.runsOf(b);
    const changed = kind === "extended" || b.followup ? this.changedFromMethod(e, b.code) : [];
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const dir = this.abs(e.dir);
    const protocol = this.protocol();
    // What agentduo found wrong with the asset batch: shown to the critic, and good waits until none is left. Of a
    // confirmation, the runs that gave the same metrics on two seeds (the critic weighs them; nothing waits on them).
    const twins = kind === "confirm" && !b.followup ? identicalSeeds(coreContract(this.methodContract(e)), runs) : [];
    const found = kind === "assets" ? this.assetProblems(e, b) : twins.length ? [`${identicalText(twins)}: the seed may not reach ${twins.map((x) => x.name).join(", ")}`] : [];
    // A later development review reads what changed since the copy it last reviewed, not the whole code again.
    const codeDiff = round ? this.codeSinceReview(e, round) : null;
    const rehearsalFix = kind === "confirm" && !b.followup && e.method?.fixed?.length ? e.method.fixed : null;
    const out = await this.h.call<RunReviewOut>(m, "run_review", "research_run_review", (session) => runReviewPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), kind, batch: b, runs, verdict: kind === "audit" || kind === "confirm" ? e.verdict : null,
      blocking, approved: `${b.decision === "local" ? "run on this machine" : b.decision === "remote" ? `run on ${approvedSetup(s)?.remote?.host ?? "the server"}` : "run elsewhere"}${b.decidedAt ? ` on ${b.decidedAt.slice(0, 16).replace("T", " ")} UTC` : ""}`,
      protocol, ledger: e.flow ? this.ledgerOf(e) : [], found, round, ...(round ? { comparison: this.comparisonText(e, round), kept: this.attemptBatches(round)[0]?.keeps ?? [], codeDiff } : {}),
      ...(kind === "assets" ? { keptRuns: this.keptRuns(b) } : {}),
      ...(kind === "extended" || b.followup ? { changed: changed.length ? changed.map((x) => `- ${x}`).join("\n") : `(none: the copy is ${e.method?.version}'s code)` } : {}),
      rehearsalFix, rehearsalBuilt: rehearsalFix ? e.method?.built ?? null : null,
    }), {
      unit: idea, purpose: "review", cwd: dir,
      title: kind === "dev" ? `Review ${idea}'s round ${round!.n} (${round!.version})` : b.followup ? `Audit the follow-up ${b.followup} (${b.id}) of ${idea}`
        : `${kind === "pilot" ? "Review the pilot" : kind === "assets" ? "Review the assets" : kind === "confirm" ? "Audit the confirmation" : kind === "extended" ? "Review the extended runs" : "Audit the full batch"} ${b.id} of ${idea}`,
      check: (d) => [
        ...runReviewProblems(d, blocking, (p) => existsSync(join(dir, p))), ...protocolRefProblems(d.findings, "findings", protocol.items),
        ...(d.verdict === "good" && found.length ? [`verdict good, but agentduo found what the freeze needs and the batch did not give (shown under "agentduo's findings"): fix, or bad when the protocol cannot be met`] : []),
      ],
    });
    if (e.step !== step || e.batch !== b.id || (round && (this.currentRound(e) !== round || round.state !== "review"))) return;
    const engineer = this.member(e.engineer);
    e.reviews.push({
      kind, batch: b.id, by: m.name, sameCli: m.backend === engineer.backend, verdict: out.verdict, note: out.note, at: nowIso(),
      findings: out.findings.map((f) => ({ id: f.key, severity: f.severity, protocol: f.protocol, issue: f.issue.trim(), evidence: f.evidence.trim() })),
    });
    const first = out.findings[0];
    const why = first ? `: ${first.key} ${first.issue.trim()}` : "";
    if (kind === "assets") {
      if (out.verdict === "good") {
        // The protocol frozen with its evaluator and its assets; the fix rounds start again for development. The evidence
        // layer's freeze adds its assets to the decision layer's, and the selected version goes on to its rehearsal under
        // this version of the contract (its decision layer is the one the selection rests on).
        this.freeze(e);
        this.h.writeDossierFile("experiments/ASSETS.md", assetsDoc(s));
        e.fixRounds = 0;
        if (e.layer === "evidence" && e.method) {
          e.method.contract = e.frozen!.version;
          e.layer = null;
          e.step = "confirm";
          s.decisions.push({ kind: "contracts", at: nowIso(), text: `${e.idea}: the evidence layer frozen (contract v${e.frozen!.version}) before ${e.method.version}'s confirmation` });
        } else e.step = "develop";
        e.batch = null;
      } else if (out.verdict === "bad") {
        // A protocol its assets cannot meet goes back to the PI: a revision answers the review, and is checked and its assets fetched again.
        const blockingFindings = out.findings.filter((f) => blocking.includes(f.severity));
        e.assetFailure = `${b.id}, reviewed by ${m.name}:\n${blockingFindings.map((f) => `- ${f.key} [${f.severity}] ${f.issue.trim()} (evidence: ${f.evidence.trim()})`).join("\n")}`;
        this.contractRound(e, "the asset review found the protocol cannot be met");
      } else if (this.fixesOver(e, "assets")) {
        this.stopAtFixes(e, "assets", null);
      } else {
        e.step = "assets";
        e.batch = null;
      }
    } else if (kind === "dev") {
      const r = round!;
      if (out.verdict === "good") this.closeRound(e, r, "accepted");
      else if (out.verdict === "bad") {
        // Test information that reached development: its scores are unusable, and every idea on the same held-out data sees it.
        const leaks = out.findings.filter((f) => f.protocol === "leakage" && blocking.includes(f.severity));
        if (leaks.length) this.addExposure(e, `round ${r.n} (${r.version}): ${leaks.map((f) => f.issue.trim()).join("; ")}`, `${m.name}'s review of ${b.id}`);
        this.closeRound(e, r, "rejected", why);
      } else if (this.fixesOver(e, "dev")) this.stopAtFixes(e, "dev", null);
      else {
        // A fix within the round: no closed round, so the patience does not count it.
        r.state = "proposed";
        e.batch = null;
      }
    } else if (kind === "confirm" && b.followup) {
      // A follow-up audited good fills the measurements it names; otherwise it fills nothing, and the verdict before it stays.
      const f = this.followup(b.followup)!;
      if (out.verdict === "good") {
        f.state = "filled";
        f.outcome = `${b.id} measured ${f.items.map((x) => `${x.run} ${x.metric}`).join(", ")}; audited good by ${m.name}; the verdict now: ${e.verdict!.result}`;
      } else {
        const before = e.verdicts?.pop() ?? e.verdict;
        e.verdict = before;
        e.missing = before ? missingMeasures(coreContract(this.methodContract(e)), this.verdictRunsOf(before), testSeeds(this.methodContract(e))) : e.missing;
        f.state = "closed";
        f.outcome = `${b.id}'s audit by ${m.name} found it ${out.verdict === "bad" ? "unsound" : "in need of a fix"}${why}; it fills nothing, and the verdict before it stays`;
      }
      e.followup = null;
      e.step = "done";
      e.batch = null;
    } else if (kind === "confirm") {
      const v = e.verdict!;
      if (out.verdict === "good") {
        // The extended runs follow a sound confirmation, when the protocol has any.
        e.step = this.extendedRuns(e).length ? "extended" : "done";
        e.fixRounds = 0;
        e.batch = null;
      } else if (out.verdict === "bad") {
        this.end(e, `the audit found the confirmation unsound${why}`, { ...v, result: "inconclusive", reasons: [`the audit by ${m.name} found the process unsound${why}`, ...v.reasons] });
      } else {
        // A change of the code after its test results were seen is a deviation: only your answer allows it.
        e.fixRounds++;
        this.stopAtFixes(e, "confirm", v);
      }
    } else if (kind === "extended") {
      if (out.verdict === "good") {
        e.step = "done";
        e.extendedNote = null;
      } else if (out.verdict === "bad") {
        e.step = "done";
        e.extendedNote = `the review of ${b.id} by ${m.name} found them unsound${why}`;
      } else if (this.fixesOver(e, "extended")) {
        // At the fix limit they are left: the verdict never rested on them.
        e.step = "done";
        e.extendedNote = `${b.id} still needed a fix after ${e.fixRounds - 1} round(s)${why}`;
      } else e.step = "extended";
      e.batch = null;
    } else if (kind === "pilot") {
      if (out.verdict === "good") {
        e.step = "full";
        e.batch = null;
      } else if (out.verdict === "bad") {
        this.end(e, `the pilot review found it cannot test the plan${why}`, this.pilotVerdict(e));
      } else if (this.fixesOver(e, "pilot")) {
        this.stopAtFixes(e, "pilot", null);
      } else {
        e.step = "code";
        e.batch = null;
      }
    } else {
      const v = e.verdict!;
      if (out.verdict === "good") {
        e.step = "done";
        e.batch = null;
      } else if (out.verdict === "bad") {
        this.end(e, `the audit found the process unsound${why}`, { ...v, result: "inconclusive", reasons: [`the audit by ${m.name} found the process unsound${why}`, ...v.reasons] });
      } else if (this.fixesOver(e, "audit")) {
        this.stopAtFixes(e, "audit", v);
      } else {
        e.step = "full";
        e.batch = null;
        e.verdict = null;
      }
    }
    this.h.save();
    this.progress();
  }

  /**
   * The code of a round's copy against the copy the critic last reviewed in development, line by line (null: no earlier
   * review, or a copy gone from the store: the critic reads the whole code).
   */
  private codeSinceReview(e: Experiment, r: DevRound): { from: string; to: string; diff: string } | null {
    const b = this.attemptBatches(r)[0];
    const now = b?.code;
    const last = [...e.reviews].reverse().find((x) => x.kind === "dev");
    const before = last ? this.s.batches.find((x) => x.id === last.batch)?.code : undefined;
    if (!b || !now || !before || !existsSync(now.path) || !existsSync(before.path)) return null;
    return { from: last!.batch, to: b.id, diff: before.digest === now.digest ? "" : filesDiff(textFiles(before.path), textFiles(now.path), "code/") };
  }

  /** A critic reads the code the PI asked about after a poor round the plan did not explain: its reading goes to the PI's next proposal. */
  private async readingTurn(name: string, idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const ask = e.readingAsked;
    const round = ask ? e.rounds?.find((x) => x.n === ask.round) : undefined;
    if (!ask || !round) return;
    const m = this.member(name);
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const dir = this.abs(e.dir);
    const protocol = this.protocol();
    const out = await this.h.call<RunReviewOut>(m, "run_review", "research_run_review", (session) => codeReadingPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan: planOf(s, e)!, exp: e, dossier: this.dossier(), protocol, ledger: this.ledgerOf(e), round,
      runs: this.roundRuns(round), ask: ask.ask, blocking, copy: round.copy ? posix(relative(this.abs(e.dir), round.copy.path)) : null,
    }), {
      unit: idea, purpose: "review", cwd: dir, title: `Read ${idea}'s code for round ${round.n} (${round.version}), as the PI asked`,
      check: (d) => [...runReviewProblems(d, blocking, (p) => existsSync(join(dir, p))), ...protocolRefProblems(d.findings, "findings", protocol.items)],
    });
    if (e.readingAsked !== ask) return;
    const engineer = this.member(e.engineer);
    (e.readings ??= []).push({
      round: round.n, ask: ask.ask, by: m.name, sameCli: m.backend === engineer.backend, verdict: out.verdict, note: out.note, at: nowIso(),
      findings: out.findings.map((f) => ({ id: f.key, severity: f.severity, protocol: f.protocol, issue: f.issue.trim(), evidence: f.evidence.trim() })),
    });
    e.readingAsked = null;
    this.h.save();
    this.progress();
  }

  /** /research abort: every run on this machine (and on the autopilot's server) is stopped. */
  abort(): void {
    this.cancelRemote(this.s.runs);
    for (const r of this.s.runs) {
      if (r.state === "running" && r.pid && r.where === "local") killRun(r.pid);
      if (!ENDED.has(r.state)) {
        r.state = r.state === "running" ? "failed" : "skipped";
        r.error = "the research run was aborted";
        r.endedAt = nowIso();
        r.pid = null;
        this.runChanged(r);
      }
    }
  }
}

/**
 * Stops every run of a saved research run still running on this machine, or on the autopilot's server (its process is
 * gone: a paused run's abort). `workspace` places the server's folders.
 */
export function killRuns(s: ResearchState, workspace: string): void {
  const host = approvedSetup(s)?.remote ?? s.autopilot?.remote ?? null;
  if (host && s.written) {
    const root = join(workspace, s.written.dir, "experiments");
    const dirs = s.runs.filter((r) => r.where === "remote" && (r.state === "running" || (r.state === "queued" && r.sent)))
      .map((r) => `${remoteRoot(host, s.id)}/${posix(relative(root, isAbsolute(r.dir) ? r.dir : join(workspace, r.dir)))}`);
    stopRemote(host, dirs, process.env);
  }
  for (const r of s.runs) {
    if (r.state === "running" && r.pid && r.where === "local") killRun(r.pid);
    if (!ENDED.has(r.state)) {
      r.state = r.state === "running" ? "failed" : "skipped";
      r.error = "the research run was aborted";
      r.endedAt = nowIso();
      r.pid = null;
    }
  }
}
