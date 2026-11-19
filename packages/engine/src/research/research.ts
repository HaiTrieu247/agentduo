// A research run (docs/superpowers/specs/2026-11-20-agentduo-research-design.md): the advisor talks with the user and
// writes the brief, the PI splits the survey and writes the gaps and the plans, the scouts survey and propose ideas,
// the critics (on the other CLI than each piece's author) check every piece, and agentduo keeps the two ledgers and
// looks every source up itself. Everything the user decides comes through the decider (the chat's broker); everything
// an agent says to the user is the advisor's (`research.message`).
import { rmSync } from "node:fs";
import { join } from "node:path";
import { AgentRunner, type CallBudget } from "../agents/runner.js";
import type { SchemaName } from "../agents/schema.js";
import {
  answerText, ledgerAnswer, ledgerClose, ledgerOpen, type ClarificationAnswer, type ClarificationQuestion, type ClarificationRequest, type ClarificationResponse,
} from "../clarification/clarification.js";
import { configFromSaved, type ConfigData } from "../config/config.js";
import { Approvals } from "../crew/approvals.js";
import { Interrupted, JobLoop } from "../crew/loop.js";
import { callMember, type CrewHost } from "../crew/member-call.js";
import type { SessionPrompt } from "../crew/parts.js";
import type { Activity, ClarificationDecider, EventBus, PermissionDecider } from "../events.js";
import type { Attachment } from "../inputs/attachment-types.js";
import { AttachmentStore, attachmentFile } from "../inputs/attachments.js";
import { configLimits, describeLimit, reachedLimits, type BudgetUsage } from "../workflow/budget.js";
import { attachmentLines } from "../workflow/prompts.js";
import { researchMembers, researchProfile, type ResearchMember } from "./config.js";
import { checkTable } from "./dossier.js";
import { researchIdentities, researchIdentityDirs, type ResearchIdentities } from "./identity.js";
import type { ResearchBrief, ResearchPhase, ResearchState, ResearchWaiting } from "./model.js";
import { advisorActions, advisorPrompt, briefSection, type AdvisorOccasion, type ResearchParts } from "./prompts.js";
import { latestBrief, nextSeq, nowIso, ResearchStore } from "./state.js";
import { advisorProblems, toQuestions, type AdvisorOut, type BriefOut, type RawQuestion } from "./turns.js";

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
}

type Job = { kind: "advisor"; occasion: AdvisorOccasion };

const APPROVE = "approve";
const CHANGE = "change";
/** What a message of files alone says. */
const FILES_ALONE = "Look at the attached file(s).";

const jobKey = (job: Job): string => `${job.kind}:${"member" in job ? String(job.member) : ""}:${"unit" in job ? String(job.unit) : ""}`;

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
  private readonly env: NodeJS.ProcessEnv;

  constructor(private readonly o: ResearchRunOptions) {
    this.env = o.env ?? process.env;
    this.members = researchMembers(o.cfg.research, o.cfg.team.levels);
    this.advisor = this.members.find((m) => m.role === "advisor")!;
    this.runner = o.runner ?? new AgentRunner(o.cfg, o.workspace, join(o.store.dir, "logs"), o.bus, { permissions: o.permissions, runsDir: o.store.runsDir });
    this.loop = new JobLoop<Job>({
      key: jobKey,
      member: (job) => (job.kind === "advisor" ? this.advisor.name : "member" in job ? String(job.member) : null),
      busy: (member, job) => o.bus.emit({ type: "research.member", member, state: "busy", job: job.kind, unit: "unit" in job ? String(job.unit) : null }),
      idle: (member) => o.bus.emit({ type: "research.member", member, state: "idle", job: null, unit: null }),
      failed: (job, member, e, n) => this.jobFailed(job, member, e, n),
    });
    this.approvals = new Approvals({ bus: o.bus, decider: o.decider, wake: () => this.loop.wake() });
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

  /** Esc: the running calls stop; the run returns "stopped" and a later run continues it. */
  stop(): void {
    this.loop.stop();
  }

  /** Ends the run for good. */
  abortRun(): void {
    this.loop.abortRun();
  }

  /** A reached budget limit raised by one more allowance (the user decided to go on). */
  raiseBudget(): string[] {
    const budget = this.state.budget;
    if (!budget) return [];
    const used = this.used();
    const allowance = configLimits(this.o.cfg);
    const changes: string[] = [];
    for (const key of reachedLimits(budget, used)) {
      const add = allowance[key];
      budget.limits[key] = add === null ? null : Math.ceil((used[key] + add) * (key === "cost" ? 100 : 1)) / (key === "cost" ? 100 : 1);
      changes.push(add === null ? `${key}: no limit` : `${key} limit raised to ${budget.limits[key]}`);
    }
    this.save();
    return changes;
  }

  // ------------------------------------------------------------------ the loop

  async run(): Promise<ResearchOutcome> {
    this.prepareIdentities();
    this.o.bus.emit({
      type: "research.started", runId: this.id, request: this.state.request, runDir: this.o.store.dir,
      members: this.members.map((m) => ({ name: m.name, role: m.role, backend: m.backend })),
    });
    this.o.bus.emit({ type: "research.phase", runId: this.id, phase: this.state.phase });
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
          if (this.budgetReached) {
            this.o.bus.emit({ type: "warning", text: `The research run stopped: ${this.budgetReached}. /resume goes on${this.state.budget && reachedLimits(this.state.budget, this.used()).length ? " (and raises the limit)" : ""}.` });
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
    this.save();
    this.o.bus.emit({ type: "research.finished", runId: this.id, phase: this.state.phase, outcome, summary: this.state.summary, dossier: this.state.written?.dir ?? null });
    this.loop.reset();
    return outcome;
  }

  private save(): void {
    this.o.store.save(this.state);
  }

  private setPhase(phase: ResearchPhase): void {
    if (this.state.phase === phase) return;
    this.state.phase = phase;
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
    } catch {
      this.identities = researchIdentities(researchIdentityDirs(this.o.workspace, this.env));
      this.o.store.writeJson("identities.json", this.identities);
    }
  }

  // ------------------------------------------------------------------ deterministic steps

  /** One step agentduo takes by itself (an approval to ask, a phase change); true when it took one. */
  private async advance(): Promise<boolean> {
    const s = this.state;
    const b = latestBrief(s);
    if (b && !b.declined && b.version !== s.approvedBrief && !s.waiting && !this.loop.busy.has(this.advisor.name)) return this.ask("brief");
    return false;
  }

  // ------------------------------------------------------------------ approvals and questions

  private request(kind: ResearchWaiting["kind"], questions: ClarificationQuestion[]): ClarificationRequest {
    const a = this.advisor;
    return {
      id: `rq-${this.id.slice(-6)}-${nextSeq(this.state)}`, source: "research", callId: `${this.id}:${kind}:${this.state.seq}`, agent: a.backend,
      researchRunId: this.id, member: a.name, questions, at: nowIso(),
    };
  }

  private approvalQuestion(kind: "brief"): ClarificationQuestion {
    const b = latestBrief(this.state)!;
    return {
      id: "decision", header: "Brief", multiSelect: false,
      question: `Approve the advisor's brief v${b.version} ("${b.title}")? The team then surveys the literature on it.`,
      options: [{ id: APPROVE, label: "Approve", description: "The survey starts" }, { id: CHANGE, label: "Ask for changes", description: "Tell the advisor what to change, in your own words" }],
    };
  }

  /** Opens an approval with the decider; its answer comes back through `decided`. */
  private ask(kind: "brief"): boolean {
    const request = this.request(kind, [this.approvalQuestion(kind)]);
    ledgerOpen(this.state.clarifications, request);
    this.state.waiting = { kind, requestId: request.id };
    this.save();
    this.approvals.listen(request, (response) => this.decided(kind, request, response));
    return true;
  }

  /** Asks again what this run asked and nobody answered yet (a run that continues an earlier one). */
  private reopen(): void {
    const w = this.state.waiting;
    if (!w || this.approvals.handled(w.requestId) || this.approvals.announced.has(w.requestId)) return;
    const request = Approvals.pending(this.state.clarifications, w.requestId);
    if (!request) return;
    if (w.kind === "questions") this.approvals.listen(request, (response) => this.answered(request, response));
    else if (w.kind === "brief") this.approvals.listen(request, (response) => this.decided("brief", request, response));
  }

  private decided(kind: "brief", request: ClarificationRequest, response: ClarificationResponse): void {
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
    if (kind === "brief") {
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
    this.save();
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
    const s = this.state;
    const w = s.waiting;
    if (w?.kind !== "questions") return;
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
    return null;
  }

  private schedule(): void {
    this.reopen();
    if (this.budgetReached) return;
    if (!this.loop.busy.has(this.advisor.name)) {
      const occasion = this.advisorOccasion();
      if (occasion) this.loop.start({ kind: "advisor", occasion }, () => this.advisorTurn(occasion));
    }
  }

  /** A job failed (`n`: its failures in this process): told; the second time, the run stops starting work and says why. */
  private jobFailed(job: Job, member: string | null, e: Error, n: number): void {
    const text = e.message.split("\n")[0]!;
    this.o.bus.emit({ type: "warning", text: `${member ?? "agentduo"} (${job.kind}) failed: ${e.message}` });
    if (n >= 2) this.budgetReached = job.kind === "advisor" ? `the advisor failed twice (${text})` : `${member ?? "agentduo"} could not do its ${job.kind} job (${text})`;
  }

  // ------------------------------------------------------------------ member calls

  private files(): Attachment[] {
    return this.state.messages.flatMap((m) => m.attachments ?? []);
  }

  private crewHost(): CrewHost {
    return {
      runner: this.runner, cfg: this.o.cfg, state: this.state, files: () => this.files(),
      filesText: (list, continued) => (list.length
        ? `## ${continued ? "New files the user attached" : "Files the user attached"}\n${RESEARCH_FILES}\n${attachmentLines(list, (a) => attachmentFile(this.o.store.runsDir, a))}`
        : ""),
      signal: this.loop.signal, budget: this.callBudget(), save: () => this.save(),
      budgetReached: (reason) => {
        this.budgetReached = reason;
      },
    };
  }

  /** One call of a member in its session for `unit` (null: the member's own thread), every Codex call outside a repository too. */
  private async call<T>(m: ResearchMember, kind: string, schemaName: SchemaName, build: (session: SessionPrompt) => string,
    o: { unit: string | null; check?: (data: T) => string[]; onActivity?: (a: Activity) => void; purpose?: string }): Promise<T> {
    const { data } = await callMember<T>(this.crewHost(), {
      member: { name: m.name, backend: m.backend, profile: researchProfile(m) }, kind, schemaName, task: o.unit,
      sessionKey: o.unit ? `${m.name}@${o.unit}${o.purpose ? `:${o.purpose}` : ""}` : m.name, cwd: this.o.workspace,
      identity: this.identities!.roles[m.role].text, build, ...(o.check ? { check: o.check } : {}), crew: "research",
      ...(o.onActivity ? { onActivity: o.onActivity } : {}), skipGitRepoCheck: true,
    });
    this.save();
    return data;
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
      s.sources.length ? `Sources: ${s.sources.length} (${t.sources.verified} verified, ${t.sources.mismatch} another work, ${t.sources.not_found} not found, ${t.sources.unchecked} unchecked).` : "",
      s.claims.length ? `Statements: ${s.claims.length - t.withdrawn} in force (${t.claims.supported} supported, ${t.claims.partly} partly, ${t.claims.unsupported} unsupported, ${t.claims.unchecked} not checked yet).` : "",
    ].filter(Boolean).join("\n");
  }

  private async advisorTurn(occasion: AdvisorOccasion): Promise<void> {
    const s = this.state;
    const a = this.advisor;
    const seen = s.advisorSeen;
    const now = s.messages.length;
    const actions = advisorActions(s, occasion);
    const out = await this.call<AdvisorOut>(a, "advisor", "research_advisor", (session) => advisorPrompt({
      ...this.parts(a), ...session, occasion, seenMessages: session.identity ? 0 : seen, status: this.status(), extra: "",
    }), { unit: null, check: (d) => advisorProblems(d, actions, s) });
    s.advisorSeen = Math.max(s.advisorSeen, now);
    if (out.message?.trim()) {
      const seq = nextSeq(s);
      s.messages.push({ seq, at: nowIso(), from: "advisor", text: out.message.trim() });
      s.advisorSeen = s.messages.length;
      this.o.bus.emit({ type: "research.message", runId: this.id, from: "advisor", text: out.message.trim(), seq });
    }
    const act = out.action;
    if (act.kind !== "none") this.closeQuestions();
    switch (act.kind) {
      case "questions": this.advisorQuestions(act.questions); break;
      case "brief": case "change_brief": this.newBrief(act.brief); break;
      case "summary": s.summary = act.summary.trim(); break;
      case "none": break;
    }
    this.save();
  }

  private newBrief(out: BriefOut): void {
    const s = this.state;
    const b: ResearchBrief = { version: s.briefs.length + 1, ...structuredClone(out), title: out.title.trim(), question: out.question.trim() };
    s.briefs.push(b);
    this.o.bus.emit({ type: "research.document", runId: this.id, kind: "brief", title: `Brief v${b.version}: ${b.title}`, text: briefSection(b, "Brief") });
  }
}
