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
import { engineersOf, UNTIL_AGREED, type ResearchMember } from "../config.js";
import type { Batch, Experiment, ExpRun, Handover, ResearchState, ResearchWaiting, RunPlace, RunSetup } from "../model.js";
import type { ResearchParts } from "../prompts.js";
import { outOfRounds } from "../rounds.js";
import { approvedBrief, nowIso } from "../state.js";
import {
  answersProblems, batchProblems, contractCheckProblems, contractProblems, evalCheckProblems, runReviewProblems, verdictOf, type ContractCheckOut, type ContractOut,
  type EngineerOut, type RunReviewOut,
} from "./contract.js";
import { alive, copyTree, filesUnder, killRun, launchRun, readExit, readMetrics, runCommand, evalCommand, score, treeDigest } from "./procs.js";
import { contractCheckPrompt, contractPrompt, engineerPrompt, runReviewPrompt } from "./prompts.js";
import { awayText, batchLines, batchText, experimentsDoc, runsHere, setupText, stopsText } from "./render.js";

export interface CallOptions<T> {
  unit: string | null;
  cwd?: string;
  check?: (data: T) => string[];
  purpose?: string;
  title?: string;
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
  /** REPORT.md again, with the numbers so far. */
  refreshReport(): void;
  busy(member: string): boolean;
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
const posix = (p: string): string => p.replace(/\\/g, "/");

export const latestSetup = (s: ResearchState): RunSetup | null => s.runSetups.at(-1) ?? null;
export const approvedSetup = (s: ResearchState): RunSetup | null => s.runSetups.find((u) => u.version === s.approvedRunSetup) ?? null;

/** How a setup hands batches run elsewhere to the user (an older setup: each on its own). */
export const handoverOf = (u: RunSetup | null): Handover => u?.handover ?? "each";

/** The milestone of a hand-over in `ResearchState.told`. */
export const handoverKey = (ids: string): string => `handover:${ids}`;

/** Where a batch runs by a setup: an evaluator check here, else its idea's pilot or full place. */
export const placeOf = (u: RunSetup | null, b: Pick<Batch, "idea" | "kind">): RunPlace =>
  b.kind === "eval" ? "local" : u?.ideas.find((x) => x.idea === b.idea)?.[b.kind === "pilot" ? "pilot" : "full"] ?? "local";

const andList = (xs: readonly string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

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
  if (b.kind === "eval" || handoverOf(u) !== "together" || placeOf(u, b) !== "elsewhere") return [b];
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

/** A batch is settled once every run of it ended and every one that ran to its end was scored. */
export function batchSettled(s: ResearchState, id: string): boolean {
  const runs = s.runs.filter((r) => r.batch === id);
  return runs.length > 0 && runs.every((r) => ENDED.has(r.state) && (r.state !== "done" || r.kind === "eval" || r.metrics !== null || r.scoreError !== null));
}

/** Where an experiment stands, in a few words. */
export function stepLine(s: ResearchState, e: Experiment): string {
  const b = e.batch ? s.batches.find((x) => x.id === e.batch) : null;
  const runs = b ? s.runs.filter((r) => r.batch === b.id) : [];
  const count = b ? ` ${b.id} (${runs.filter((r) => ENDED.has(r.state)).length}/${runs.length} ended)` : "";
  switch (e.step) {
    case "contract": return `${e.idea}: contract v${e.contracts.length + 1}`;
    case "check": return `${e.idea}: checking contract v${e.contracts.length}`;
    case "eval": return `${e.idea}: evaluator check${count}`;
    case "code": return b ? `${e.idea}: pilot${count}` : `${e.idea}: code and pilot`;
    case "pilot_review": return `${e.idea}: pilot review`;
    case "full": return b ? `${e.idea}: full batch${count}` : `${e.idea}: full batch`;
    case "audit": return `${e.idea}: audit`;
    default: return `${e.idea}: ${e.verdict ? e.verdict.result : "no verdict"}`;
  }
}

export class Experiments {
  constructor(private readonly h: StageHost) {}

  private get s(): ResearchState {
    return this.h.state;
  }

  private abs(rel: string): string {
    return isAbsolute(rel) ? rel : join(this.h.workspace, rel);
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
    s.stage = 2;
    ideas.forEach((idea, i) => {
      if (s.experiments.some((e) => e.idea === idea)) return;
      const dir = join(s.written!.dir, "experiments", idea);
      mkdirSync(this.abs(dir), { recursive: true });
      s.experiments.push({
        idea, dir, engineer: engineers[i % engineers.length]!.name, step: "contract", contracts: [], checks: [], evalFailure: null, frozen: null, fixRounds: 0, batch: null,
        reviews: [], verdict: null, ended: null, notes: null,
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
    const where = u.ideas.map((x) => `${x.idea}: pilot ${x.pilot === "local" ? "here" : "elsewhere"}, full ${x.full === "local" ? "here" : "elsewhere"}`).join("; ");
    return {
      id: "decision", header: "Run setup", multiSelect: false,
      question: `Approve run setup v${u.version}? ${where}. ` +
        (runsHere(u) ? `Each run here ${stopsText(u)}; ${u.max_compute_hours ?? this.h.cfg.research.limits.max_compute_hours} h of runs here in all. `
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
    if (u && !u.declined && u.version !== s.approvedRunSetup && !s.waiting && !advisorBusy) {
      this.h.ask("run_setup", this.setupQuestion());
      return true;
    }
    if (s.approvedRunSetup === null) return false;
    if (this.poll()) return true;
    for (const e of s.experiments) {
      if (e.step === "eval" && !e.batch) {
        this.proposeEvalCheck(e);
        return true;
      }
    }
    if (!s.waiting) {
      // A contract its checks did not pass: you decide whether the PI revises it (a version more, or until the critic agrees).
      if (this.contestedToAsk().length) {
        this.askContracts();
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
    for (const e of s.experiments) if (e.batch && this.settle(e)) return true;
    return false;
  }

  /** Every experiment ended, and nothing of phase 2 runs: the phase's record, its numbers and its last answer. */
  finish(): boolean {
    const s = this.s;
    if (s.answered.includes(2) || !s.experiments.length || s.experiments.some((e) => e.step !== "done") || this.contestedToAsk().length) return false;
    if (s.waiting?.kind === "contracts") return false;
    if (s.runs.some((r) => r.state === "running" || r.state === "queued" || r.state === "waiting")) return false;
    const doc = experimentsDoc(s);
    this.h.writeDossierFile("EXPERIMENTS.md", doc);
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "experiments", title: "Experiments", text: doc });
    // The advisor tells you what came of them (`phase 2`, its occasion experiments_done); the gate waits for it.
    s.answered.push(2);
    this.h.refreshReport();
    this.progress();
    return true;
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
        } else r.outputsDigest = treeDigest(join(dir, "outputs"));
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

  /** Hours of runs on this machine so far, the running ones' time included. */
  private usedHours(): number {
    const now = Date.now();
    const running = this.s.runs.filter((r) => r.state === "running" && r.where === "local" && r.startedAt)
      .reduce((n, r) => n + Math.max(0, (now - Date.parse(r.startedAt!)) / 1000), 0);
    return (this.s.compute.sec + running) / 3600;
  }

  limitHours(): number {
    return this.s.compute.limitHours ?? approvedSetup(this.s)?.max_compute_hours ?? this.h.cfg.research.limits.max_compute_hours;
  }

  /** Why no more runs may start on this machine (the hours of runs reached), or null. */
  computeStop(): string | null {
    const used = this.usedHours();
    const limit = this.limitHours();
    return used >= limit ? `${used.toFixed(2)} h of runs on this machine reached the limit of ${limit} h` : null;
  }

  /** Runs wait for a run on this machine to start (the hours reached), and none runs. */
  heldByCompute(): boolean {
    return this.s.runs.some((r) => r.state === "queued") && !this.s.runs.some((r) => r.state === "running") && this.computeStop() !== null;
  }

  /** The hours of runs here raised by one more allowance (the user decided to go on). */
  raiseCompute(): string | null {
    if (!this.computeStop()) return null;
    const add = approvedSetup(this.s)?.max_compute_hours ?? this.h.cfg.research.limits.max_compute_hours;
    this.s.compute.limitHours = Math.ceil((this.usedHours() + add) * 100) / 100;
    return `hours of runs on this machine raised to ${this.s.compute.limitHours}`;
  }

  private startQueued(): boolean {
    const s = this.s;
    const max = this.h.cfg.research.limits.max_parallel_runs;
    const minutes = approvedSetup(s)?.max_run_minutes ?? null;
    let started = false;
    for (const r of s.runs) {
      if (r.state !== "queued") continue;
      if (s.runs.filter((x) => x.state === "running" && x.where === "local").length >= max) break;
      if (this.computeStop()) break;
      const dir = this.abs(r.dir);
      try {
        rmSync(join(dir, "exit.json"), { force: true });
        if (r.kind !== "eval") mkdirSync(join(dir, "outputs"), { recursive: true });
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

  private addRun(b: Batch, over: Pick<ExpRun, "name" | "kind" | "purpose" | "command" | "cwd" | "seed" | "subset" | "minutes"> & { id: string; dir: string }): ExpRun {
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
    this.h.save();
    this.progress();
  }

  private runsOf(b: Batch): ExpRun[] {
    return this.s.runs.filter((r) => r.batch === b.id);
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
    const authors = [...new Set(bs.map((x) => x.by))];
    const back = several
      ? { id: BACK, label: "Send them back", description: `${andList(authors)} propose${authors.length === 1 ? "s" : ""} them again; your words say what to change` }
      : { id: BACK, label: `Send it back to ${b.by}`, description: `${b.by} proposes the batch again; your words say what to change` };
    // Where the approved setup runs it is the answer to approve; the other place only when the setup uses it at all.
    const where = placeOf(u, b);
    const places = where === "local" ? [local, ...(!u || u.elsewhere.kind !== "none" ? [elsewhere] : [])] : [elsewhere, ...(!u || runsHere(u) ? [local] : [])];
    const tail = "\nYour own words alone go to the advisor, who answers them; this is asked again after.";
    if (several) {
      return {
        id: "decision", header: `${b.kind === "pilot" ? "Pilot" : "Full"} batches`, multiSelect: false,
        question: `Approve ${this.aboutText(bs)}, together (${runs.length} runs)? The approved run setup hands them over together, ${away}: agentduo writes ` +
          "RUNBOOK.md and run_all.sh with every command into the experiments folder, then asks once for all their outputs. Only these commands run:\n" +
          bs.map((x) => `${x.id}, ${x.idea}'s ${x.kind} batch (by ${x.by}), each in ${posix(this.runsOf(x)[0]?.cwd ?? "")}:\n${batchLines(this.runsOf(x))}`).join("\n") + tail,
        options: [...places, back, skip],
      };
    }
    return {
      id: "decision", header: `Batch ${b.id}`, multiSelect: false,
      question: `Approve ${b.id}, ${b.idea}'s ${b.kind} batch (${runs.length} run${runs.length === 1 ? "" : "s"}, by ${b.by})? The approved run setup runs ` +
        `${b.idea}'s ${b.kind === "pilot" ? "pilot" : "full batch"} ${where === "local" ? "on this machine" : away}. Only these commands run, each in ` +
        `${posix(runs[0]?.cwd ?? "")}:\n${batchLines(runs)}${tail}`,
      options: [...places, back, skip],
    };
  }

  /** Batches handed over whose runbook the advisor has not told you about yet, while they wait for their outputs: their ids (`Batch.handover`). */
  untold(): string | null {
    const s = this.s;
    for (const b of s.batches) {
      if (b.decision !== "elsewhere" || !b.handover || s.told.includes(handoverKey(b.handover))) continue;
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
      ...runs.map((r) => [
        `echo "== ${r.id} ${r.idea} ${r.name}"`,
        `mkdir -p "$here/${rel(r.dir)}/outputs"`,
        `(cd "$here/${rel(r.cwd)}" && ${r.command}) > "$here/${rel(r.dir)}/log.txt" 2>&1 || { echo "${r.id} failed: see ${rel(r.dir)}/log.txt"; failed=1; }`,
      ].join("\n")),
      'exit "$failed"',
      "",
    ].join("\n");
    const md = [
      `# Runbook: ${andList(bs.map((x) => x.id))}`,
      "",
      `${this.aboutText(bs)}, handed over ${when} UTC to run ${awayText(u)}${u?.elsewhere.how ? ` (${u.elsewhere.how})` : ""}.`,
      "",
      `1. Copy this folder, \`${posix(root)}\`, ${awayText(u)}: every experiment's code/ and runs/ are in it.`,
      "2. There, in the copy: `bash run_all.sh`. It runs every command below in order, each in its experiment's code/ folder, and writes what it prints " +
        "into log.txt beside the run's outputs.",
      `3. Copy each run's folder back here (its outputs/ and log.txt), into the same place under \`${posix(root)}\`.`,
      "4. Answer Done in agentduo: it scores them here with each experiment's frozen evaluator.",
      "",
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
      if (picked === "local" || picked === "elsewhere") {
        for (const b of open) {
          b.decision = picked as RunPlace;
          b.decidedAt = nowIso();
          if (picked === "elsewhere") b.handover = open.map((x) => x.id).join(",");
          for (const r of this.runsOf(b)) {
            r.where = picked as RunPlace;
            r.state = picked === "local" ? "queued" : "waiting";
            if (picked === "elsewhere") mkdirSync(this.abs(join(r.dir, "outputs")), { recursive: true });
            this.runChanged(r);
          }
          s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): run ${picked === "local" ? "on this machine" : "elsewhere"}${words ? `: ${words}` : ""}` });
        }
        if (picked === "elsewhere") this.writeRunbook(open);
        if (words) this.h.userWords(`(about ${about}, run ${picked === "local" ? "on this machine" : "elsewhere"}) ${words}`);
      } else if (picked === BACK) {
        for (const b of open) this.sendBack(b, words, "");
      } else {
        for (const b of open) {
          b.decision = SKIP;
          b.decidedAt = nowIso();
          this.skipRuns(this.runsOf(b));
          s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): skipped` });
          const e = this.exp(b.idea);
          this.end(e, `you skipped ${b.id}`, b.kind === "full" ? this.pilotVerdict(e) : null);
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
          this.end(e, `you skipped ${b.id}`, b.kind === "full" ? this.pilotVerdict(e) : null);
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
      const unrun = runs.every((r) => r.state === "queued" || (r.state === "waiting" && !this.broughtBack(r)));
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
      s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): asked again under run setup v${now.version}` });
    }
  }

  /** A run elsewhere whose outputs folder holds something. */
  private broughtBack(r: ExpRun): boolean {
    const out = this.abs(join(r.dir, "outputs"));
    return existsSync(out) && readdirSync(out).length > 0;
  }

  private skipRuns(runs: ExpRun[]): void {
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
    return this.s.experiments.filter((e) => contractContested(e) && e.roundsAsked !== e.contracts.length);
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
      } else {
        const copy = this.frozenCopy(e, e.contracts.length);
        e.frozen = { version: e.contracts.length, at: nowIso(), digest: digest(JSON.stringify(c)), evalDigest: treeDigest(copy)! };
        e.evalFailure = null;
        e.step = "code";
        e.batch = null;
      }
    } else if (e.step === "code") {
      e.step = "pilot_review";
    } else if (e.step === "full") {
      e.verdict = verdictOf(this.frozenContract(e)!, runs, { batch: b, pilot: false, at: nowIso() });
      e.step = "audit";
    } else return false;
    this.h.save();
    this.progress();
    return true;
  }

  /** The last lines of a run's stderr, for whoever must fix it. */
  private tail(r: ExpRun): string {
    try {
      const text = readFileSync(this.abs(join(r.dir, "stderr.log")), "utf8").trim();
      return text ? `\n  stderr: ${text.split("\n").slice(-5).join("\n  ")}` : "";
    } catch {
      return "";
    }
  }

  // ------------------------------------------------------------------ jobs

  jobs(busy: ReadonlySet<string>, running: ReadonlySet<string>): ResearchJob[] {
    const s = this.s;
    if (s.stage !== 2 || s.approvedRunSetup === null) return [];
    const jobs: ResearchJob[] = [];
    const runningOn = (kind: string, unit: string) => [...running].some((k) => k.startsWith(`${kind}:`) && k.endsWith(`:${unit}`));
    const cliOf = (name: string) => this.h.members.find((m) => m.name === name)?.backend ?? "claude";
    const taken = new Set(busy);
    const critic = (author: string) => {
      const c = chooseCritic(this.h.members, cliOf(author), taken);
      if (c) taken.add(c.critic.name);
      return c?.critic.name ?? null;
    };
    for (const e of s.experiments) {
      if (e.step === "contract" && !runningOn("contract", e.idea) && !taken.has(this.pi.name)) {
        jobs.push({ kind: "contract", member: this.pi.name, unit: e.idea });
        taken.add(this.pi.name);
      } else if (e.step === "check" && !runningOn("contract_check", e.idea)) {
        const by = critic(this.pi.name);
        if (by) jobs.push({ kind: "contract_check", member: by, unit: e.idea });
      } else if ((e.step === "code" || e.step === "full") && !e.batch && !runningOn("code", e.idea) && !taken.has(e.engineer)) {
        jobs.push({ kind: "code", member: e.engineer, unit: e.idea });
        taken.add(e.engineer);
      } else if ((e.step === "pilot_review" || e.step === "audit") && !runningOn("run_review", e.idea)) {
        const by = critic(e.engineer);
        if (by) jobs.push({ kind: "run_review", member: by, unit: e.idea });
      }
    }
    if (s.runs.some((r) => r.state === "running" && r.where === "local") && !running.has(researchJobKey({ kind: "watch" }))) jobs.push({ kind: "watch" });
    const scoring = [...running].filter((k) => k.startsWith("score:")).length;
    for (const r of s.runs) {
      if (scoring + jobs.filter((j) => j.kind === "score").length >= this.h.cfg.research.limits.max_parallel_runs) break;
      if (r.kind === "eval" || r.state !== "done" || r.metrics || r.scoreError || running.has(researchJobKey({ kind: "score", unit: r.id }))) continue;
      jobs.push({ kind: "score", unit: r.id });
    }
    return jobs;
  }

  execute(job: ResearchJob): Promise<void> {
    switch (job.kind) {
      case "contract": return this.contractTurn(job.unit);
      case "contract_check": return this.checkTurn(job.member, job.unit);
      case "code": return this.codeTurn(job.unit);
      case "run_review": return this.reviewTurn(job.member, job.unit);
      case "watch": return this.watch();
      case "score": return this.scoreRun(job.unit);
      default: return Promise.resolve();
    }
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
      signal: this.h.signal,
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
    const plan = s.plans.find((p) => p.idea === idea)!;
    const n = e.contracts.length;
    const check = e.checks.at(-1);
    const owed = check && check.version === n && check.verdict === "revise" ? check.issues.map((x) => x.id) : [];
    const dir = this.abs(e.dir);
    const out = await this.h.call<ContractOut>(pi, "contract", "research_contract", (session) => contractPrompt({
      ...this.h.parts(pi), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), setup: approvedSetup(s), maxRounds: this.contractLimit(e),
    }), {
      unit: idea, purpose: "contract", cwd: dir, title: `Write ${idea}'s contract and evaluator, version ${n + 1}`,
      check: (d) => [...contractProblems(d.contract), ...this.evalFolderProblems(dir, d.contract), ...answersProblems(d.answers, owed, "issue")],
    });
    if (e.step !== "contract" || e.contracts.length !== n) return;
    e.contracts.push(structuredClone(out.contract));
    (e.answers ??= [])[n] = out.answers;
    e.evalFailure = null;
    e.contractNote = null;
    e.step = "check";
    this.h.save();
    this.progress();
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
    const plan = s.plans.find((p) => p.idea === idea)!;
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const version = e.contracts.length;
    const dir = this.abs(e.dir);
    const out = await this.h.call<ContractCheckOut>(m, "contract_check", "research_contract_check", (session) => contractCheckPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), evalFiles: filesUnder(join(dir, "eval")), blocking,
    }), { unit: idea, purpose: "contract_check", cwd: dir, title: `Check ${idea}'s contract, version ${version}`, check: (d) => contractCheckProblems(d, blocking) });
    if (e.step !== "check" || e.contracts.length !== version) return;
    e.checks.push({ version, by: m.name, sameCli: m.backend === this.pi.backend, verdict: out.verdict, issues: out.issues.map((x) => ({ id: x.key, severity: x.severity, kind: x.kind, issue: x.issue.trim() })) });
    if (out.verdict === "pass") e.step = "eval";
    else this.contractRound(e, "the critic's check asked for a revision");
    this.h.save();
    this.progress();
  }

  private async codeTurn(idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const m = this.member(e.engineer);
    const plan = s.plans.find((p) => p.idea === idea)!;
    const kind = e.step === "full" ? "full" : "pilot";
    const step = e.step;
    const c = this.frozenContract(e)!;
    const last = e.reviews.at(-1);
    const review = last && last.verdict === "fix" ? last : null;
    const owed = review && !review.answered ? review.findings.map((f) => f.id) : [];
    const dir = this.abs(e.dir);
    const asked = e.asked ? `\n\n## You asked for changes to the last batch\n${e.asked}` : "";
    const out = await this.h.call<EngineerOut>(m, "code", "research_engineer", (session) => engineerPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), setup: approvedSetup(s), kind, review: owed.length ? review : null,
      earlier: s.runs.filter((r) => r.idea === idea && r.kind !== "eval"),
    }) + asked, {
      unit: idea, purpose: "code", cwd: dir, title: `${kind === "pilot" ? "Write the code and the pilot batch" : "Propose the full batch"} of ${idea}`,
      check: (d) => [
        ...(existsSync(join(dir, "code")) ? [] : ["write the code into code/ of your folder first: there is no code/ folder"]),
        ...batchProblems(d.batch.runs, c, kind), ...answersProblems(d.answers, owed, "finding"),
      ],
    });
    if (e.step !== step || e.batch) return;
    if (review && owed.length) review.answered = out.answers;
    e.notes = out.note;
    e.asked = null;
    const b = this.newBatch(e, kind, m.name);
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

  private async reviewTurn(name: string, idea: string): Promise<void> {
    const s = this.s;
    const e = this.exp(idea);
    const m = this.member(name);
    const plan = s.plans.find((p) => p.idea === idea)!;
    const kind = e.step === "audit" ? "audit" : "pilot";
    const step = e.step;
    const b = s.batches.find((x) => x.id === e.batch)!;
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const dir = this.abs(e.dir);
    const out = await this.h.call<RunReviewOut>(m, "run_review", "research_run_review", (session) => runReviewPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), kind, batch: b, runs: this.runsOf(b), verdict: kind === "audit" ? e.verdict : null,
      blocking, approved: `${b.decision === "local" ? "run on this machine" : "run elsewhere"}${b.decidedAt ? ` on ${b.decidedAt.slice(0, 16).replace("T", " ")} UTC` : ""}`,
    }), {
      unit: idea, purpose: "review", cwd: dir, title: `${kind === "pilot" ? "Review the pilot" : "Audit the full batch"} ${b.id} of ${idea}`,
      check: (d) => runReviewProblems(d, blocking, (p) => existsSync(join(dir, p))),
    });
    if (e.step !== step || e.batch !== b.id) return;
    const engineer = this.member(e.engineer);
    e.reviews.push({
      kind, batch: b.id, by: m.name, sameCli: m.backend === engineer.backend, verdict: out.verdict, note: out.note, at: nowIso(),
      findings: out.findings.map((f) => ({ id: f.key, severity: f.severity, issue: f.issue.trim(), evidence: f.evidence.trim() })),
    });
    const max = this.h.cfg.research.limits.max_fix_rounds;
    const first = out.findings[0];
    const why = first ? `: ${first.key} ${first.issue.trim()}` : "";
    if (kind === "pilot") {
      if (out.verdict === "good") {
        e.step = "full";
        e.batch = null;
      } else if (out.verdict === "bad") {
        this.end(e, `the pilot review found it cannot test the plan${why}`, this.pilotVerdict(e));
      } else if (++e.fixRounds > max) {
        this.end(e, `the pilot still needed a fix after ${max} round(s)`, { result: "inconclusive", reasons: [`the pilot review asked for a fix ${e.fixRounds} times (at most ${max})`], pilot: true, batch: b.id, at: nowIso() });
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
      } else if (++e.fixRounds > max) {
        this.end(e, `the full batch still needed a fix after ${max} round(s)`, { ...v, result: "inconclusive", reasons: [`the audit asked for a fix ${e.fixRounds} times (at most ${max})`, ...v.reasons] });
      } else {
        e.step = "full";
        e.batch = null;
        e.verdict = null;
      }
    }
    this.h.save();
    this.progress();
  }

  /** /research abort: every run on this machine is stopped. */
  abort(): void {
    for (const r of this.s.runs) {
      if (r.state === "running" && r.pid) killRun(r.pid);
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

/** Stops every run of a saved research run still running on this machine (its process is gone: a paused run's abort). */
export function killRuns(s: ResearchState): void {
  for (const r of s.runs) {
    if (r.state === "running" && r.pid) killRun(r.pid);
    if (!ENDED.has(r.state)) {
      r.state = r.state === "running" ? "failed" : "skipped";
      r.error = "the research run was aborted";
      r.endedAt = nowIso();
      r.pid = null;
    }
  }
}
