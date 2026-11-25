// Phase 2 of a research run (2026-11-25-agentduo-research-experiments-paper-design.md): the run setup the user approves,
// then for each chosen idea a contract and an evaluator (the PI's, checked by a critic and by agentduo's own run of the
// evaluator), its freeze, the engineer's code and batches (each approved by the user, run on this machine or elsewhere),
// the scores the frozen evaluator gives, reviews by a critic, and agentduo's verdict. ResearchRun lends it a host.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { SchemaName } from "../../agents/schema.js";
import type { ClarificationAnswer, ClarificationQuestion } from "../../clarification/clarification.js";
import type { ConfigData } from "../../config/config.js";
import type { SessionPrompt } from "../../crew/parts.js";
import { digest } from "../../crew/parts.js";
import type { EventBus } from "../../events.js";
import { chooseCritic, researchJobKey, type ResearchJob } from "../board.js";
import { engineersOf, type ResearchMember } from "../config.js";
import type { Batch, Experiment, ExpRun, ResearchState, ResearchWaiting, RunPlace, RunSetup } from "../model.js";
import type { ResearchParts } from "../prompts.js";
import { approvedBrief, nowIso } from "../state.js";
import {
  answersProblems, batchProblems, contractCheckProblems, contractProblems, evalCheckProblems, runReviewProblems, verdictOf, type ContractCheckOut, type ContractOut,
  type EngineerOut, type RunReviewOut,
} from "./contract.js";
import { alive, copyTree, filesUnder, killRun, launchRun, readExit, readMetrics, runCommand, evalCommand, score, treeDigest } from "./procs.js";
import { contractCheckPrompt, contractPrompt, engineerPrompt, runReviewPrompt } from "./prompts.js";
import { batchLines, batchText, experimentsAnswer, experimentsDoc, setupText } from "./render.js";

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
  /** Opens an approval of the run's (its answer comes back through the stage's `decide`). */
  ask(kind: ResearchWaiting["kind"], question: ClarificationQuestion, subject?: string): void;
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
/** The evaluator gets this long for one run's outputs. */
const SCORE_MS = 10 * 60_000;

const ENDED: ReadonlySet<ExpRun["state"]> = new Set(["done", "failed", "lost", "timed_out", "skipped"]);
const posix = (p: string): string => p.replace(/\\/g, "/");

export const latestSetup = (s: ResearchState): RunSetup | null => s.runSetups.at(-1) ?? null;
export const approvedSetup = (s: ResearchState): RunSetup | null => s.runSetups.find((u) => u.version === s.approvedRunSetup) ?? null;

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
    if (!Number.isInteger(u.max_run_minutes) || u.max_run_minutes < 1) problems.push("action.run_setup.max_run_minutes must be a whole number of minutes, 1 or more");
    if (u.max_compute_hours !== null && !(u.max_compute_hours > 0)) problems.push("action.run_setup.max_compute_hours must be positive, or null");
    if (u.elsewhere.kind === "none" && u.ideas.some((x) => x.pilot === "elsewhere" || x.full === "elsewhere")) {
      problems.push("action.run_setup.elsewhere.kind is none, but an idea runs elsewhere: name where (colab, server, cluster), or run it on this machine");
    }
    if (!u.local.hardware.trim() || !u.local.environment.trim()) problems.push("action.run_setup.local needs this machine's hardware and the environment to run in");
    if (!u.data.trim()) problems.push("action.run_setup.data is empty: say where the data comes from and where it goes");
    return problems;
  }

  private setupQuestion(): ClarificationQuestion {
    const u = latestSetup(this.s)!;
    const where = u.ideas.map((x) => `${x.idea}: pilot ${x.pilot === "local" ? "here" : "elsewhere"}, full ${x.full === "local" ? "here" : "elsewhere"}`).join("; ");
    return {
      id: "decision", header: "Run setup", multiSelect: false,
      question: `Approve run setup v${u.version}? ${where}. Each run here stops after ${u.max_run_minutes} min; ${u.max_compute_hours ?? this.h.cfg.research.limits.max_compute_hours} h of runs ` +
        "here in all. Every batch is still shown to you, command by command, before anything runs.",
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
      const pending = s.batches.find((b) => b.decision === null);
      if (pending) {
        this.h.ask("batch", this.batchQuestion(pending), pending.id);
        return true;
      }
      const away = s.batches.find((b) => b.decision === "elsewhere" && s.runs.some((r) => r.batch === b.id && r.state === "waiting"));
      if (away) {
        this.h.ask("upload", this.uploadQuestion(away), away.id);
        return true;
      }
    }
    if (this.startQueued()) return true;
    for (const e of s.experiments) if (e.batch && this.settle(e)) return true;
    return false;
  }

  /** Every experiment ended, and nothing of phase 2 runs: the phase's record, its numbers and its last answer. */
  finish(): boolean {
    const s = this.s;
    if (s.answered.includes(2) || !s.experiments.length || s.experiments.some((e) => e.step !== "done")) return false;
    if (s.runs.some((r) => r.state === "running" || r.state === "queued" || r.state === "waiting")) return false;
    const doc = experimentsDoc(s);
    this.h.writeDossierFile("EXPERIMENTS.md", doc);
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "experiments", title: "Experiments", text: doc });
    s.answered.push(2);
    this.h.refreshReport();
    this.h.say(experimentsAnswer(s));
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

  private batchQuestion(b: Batch): ClarificationQuestion {
    const runs = this.runsOf(b);
    const u = approvedSetup(this.s);
    const local = { id: "local", label: "Run on this machine", description: `At most ${this.h.cfg.research.limits.max_parallel_runs} at once; each stops after ${u?.max_run_minutes ?? "its"} min` };
    const skip = { id: SKIP, label: b.kind === "eval" ? "Skip it" : "Skip this batch", description: "The experiment ends here, without it" };
    if (b.kind === "eval") {
      return {
        id: "decision", header: "Evaluator check", multiSelect: false,
        question: `Run ${b.id}, the check of ${b.idea}'s evaluator (contract v${this.exp(b.idea).contracts.length}), on this machine? It runs the PI's evaluator on its own sample and ` +
          `wrong outputs before any experiment runs:\n${batchLines(runs)}`,
        options: [local, skip],
      };
    }
    const elsewhere = { id: "elsewhere", label: "I'll run them elsewhere", description: "You bring back each run's outputs; agentduo scores them here with the frozen evaluator" };
    const first = u?.ideas.find((x) => x.idea === b.idea)?.[b.kind === "pilot" ? "pilot" : "full"] ?? "local";
    return {
      id: "decision", header: `Batch ${b.id}`, multiSelect: false,
      question: `Run ${b.id}, ${b.idea}'s ${b.kind} batch (${runs.length} run${runs.length === 1 ? "" : "s"}, by ${b.by})? Only these commands run, each in ` +
        `${posix(runs[0]?.cwd ?? "")}:\n${batchLines(runs)}\nYour own words instead send it back to ${b.by} with them.`,
      options: [...(first === "local" ? [local, elsewhere] : [elsewhere, local]), skip],
    };
  }

  private uploadQuestion(b: Batch): ClarificationQuestion {
    const runs = this.runsOf(b).filter((r) => r.state === "waiting");
    return {
      id: "decision", header: `Outputs of ${b.id}`, multiSelect: false,
      question: `Bring back the outputs of ${b.id} (${b.idea}'s ${b.kind} batch). Run each command where you run them, then put each run's outputs into its folder and ` +
        `its log into log.txt beside it:\n${runs.map((r) => `- ${r.id}: \`${r.command}\` → ${posix(r.dir)}/outputs/ (log: ${posix(r.dir)}/log.txt)`).join("\n")}\n` +
        "agentduo then scores them here, on this machine, with the frozen evaluator.",
      options: [{ id: DONE, label: "Done: the outputs are in place", description: "agentduo scores them" }, { id: SKIP, label: "Skip this batch", description: "The experiment ends here, without it" }],
    };
  }

  /** Your decision on a run setup, a batch or a batch's outputs. */
  decide(kind: ResearchWaiting["kind"], subject: string | undefined, a: ClarificationAnswer): void {
    const s = this.s;
    const words = a.otherText?.trim() || null;
    const picked = a.optionIds[0] ?? null;
    if (kind === "run_setup") {
      const u = latestSetup(s)!;
      if (picked === APPROVE) {
        s.approvedRunSetup = u.version;
        if (u.max_compute_hours !== null) s.compute.limitHours = Math.max(u.max_compute_hours, s.compute.limitHours ?? 0);
        s.decisions.push({ kind: "run_setup", at: nowIso(), text: `approved run setup v${u.version}` });
        this.progress();
      } else {
        u.declined = true;
        this.h.userWords(`(about run setup v${u.version}) ${words ?? "Please change the run setup."}`);
      }
      return;
    }
    const b = s.batches.find((x) => x.id === subject);
    if (!b) return;
    const e = this.exp(b.idea);
    const runs = this.runsOf(b);
    if (kind === "batch") {
      b.decidedAt = nowIso();
      if (picked === "local" || picked === "elsewhere") {
        b.decision = picked as RunPlace;
        for (const r of runs) {
          r.where = picked as RunPlace;
          r.state = picked === "local" ? "queued" : "waiting";
          if (picked === "elsewhere") mkdirSync(this.abs(join(r.dir, "outputs")), { recursive: true });
          this.runChanged(r);
        }
        s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): run ${picked === "local" ? "on this machine" : "elsewhere"}` });
      } else {
        b.decision = SKIP;
        this.skipRuns(runs);
        if (words && picked === null) {
          // Your words instead of a decision: the batch goes back to its author with them.
          s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): sent back: ${words}` });
          e.batch = null;
          e.asked = words;
          if (b.kind === "eval") {
            e.evalFailure = `The user did not run the check and said: ${words}`;
            this.contractRound(e, "the evaluator check was sent back");
          }
        } else {
          s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): skipped` });
          this.end(e, `you skipped ${b.id}`, b.kind === "full" ? this.pilotVerdict(e) : null);
        }
      }
      this.progress();
      return;
    }
    if (kind === "upload") {
      if (picked === SKIP) {
        this.skipRuns(runs.filter((r) => r.state === "waiting"));
        s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): skipped before its outputs came back` });
        this.end(e, `you skipped ${b.id}`, b.kind === "full" ? this.pilotVerdict(e) : null);
        return;
      }
      for (const r of runs.filter((x) => x.state === "waiting")) {
        const out = this.abs(join(r.dir, "outputs"));
        const has = existsSync(out) && readdirSync(out).length > 0;
        r.endedAt = nowIso();
        if (has) {
          r.state = "done";
          r.outputsDigest = treeDigest(out);
        } else {
          r.state = "failed";
          r.error = `no outputs were brought back into ${posix(r.dir)}/outputs`;
        }
        this.runChanged(r);
      }
      s.decisions.push({ kind: "batch", at: nowIso(), text: `${b.id} (${b.idea}, ${b.kind}): outputs brought back` });
      this.progress();
    }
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

  /** A contract that must be written again (a revise, a failed evaluator check), unless it was the last round. */
  private contractRound(e: Experiment, why: string): void {
    e.batch = null;
    if (e.contracts.length >= this.h.cfg.research.limits.max_contract_rounds) {
      this.end(e, `the contract stayed contested after ${e.contracts.length} version(s) (${why})`, null);
    } else e.step = "contract";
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
      ...this.h.parts(pi), ...session, brief: approvedBrief(s)!, plan, exp: e, dossier: this.dossier(), setup: approvedSetup(s), maxRounds: this.h.cfg.research.limits.max_contract_rounds,
    }), {
      unit: idea, purpose: "contract", cwd: dir, title: `Write ${idea}'s contract and evaluator, version ${n + 1}`,
      check: (d) => [...contractProblems(d.contract), ...this.evalFolderProblems(dir, d.contract), ...answersProblems(d.answers, owed, "issue")],
    });
    if (e.step !== "contract" || e.contracts.length !== n) return;
    e.contracts.push(structuredClone(out.contract));
    (e.answers ??= [])[n] = out.answers;
    e.evalFailure = null;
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
