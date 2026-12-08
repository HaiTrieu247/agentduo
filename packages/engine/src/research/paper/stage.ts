// Phase 3 of a research run: the paper setup the user approves, then versions of the paper (the PI's sections; agentduo's
// main.tex, refs.bib, results.tex and data/), agentduo's checks and its compile, and review rounds by a critic on another
// CLI in a fresh session each, keeping the best version. The paper's files go into paper/ of the dossier at the end.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { runProcess } from "../../agents/process.js";
import type { ClarificationAnswer, ClarificationQuestion } from "../../clarification/clarification.js";
import { chooseCritic, researchJobKey, type ResearchJob } from "../board.js";
import { UNTIL_AGREED, type ResearchMember } from "../config.js";
import { copyTree, filesUnder } from "../experiments/procs.js";
import type { StageHost } from "../experiments/stage.js";
import type { PaperSetup, Rebuttal, ResearchState, ResearchWaiting, Triage, Unavailable } from "../model.js";
import { outOfRounds } from "../rounds.js";
import { approvedBrief, nowIso } from "../state.js";
import { paperProblems, type PaperOut } from "./ground.js";
import { dataCsv, mainTex, refsBib, resultEntries, resultsTex, resultValues, type ValueOrigin } from "./latex.js";
import { paperComparisons, type PaperComparison } from "../experiments/evidence.js";
import { paperPrompt, paperReviewPrompt } from "./prompts.js";
import { keepRevision, paperReviewProblems, reviewDoc, type PaperReviewOut } from "./review.js";

/** A review of a version of the rewrite: the usual review, and each verified error's status in that version. */
type RevisionReviewOut = PaperReviewOut & { errors: Array<{ id: string; status: "resolved" | "open"; grounds: string }> };

/** The advisor's milestone after the critic sorted a review's feedback, by paper (`ResearchState.told`). */
export const reviewInKey = (r: Pick<Rebuttal, "paper">): string => `review ${r.paper}`;
import { Interrupted } from "../../crew/loop.js";
import { AREA_CHAIR } from "../defaults.js";
import { jobError } from "../jobs.js";
import { buildPacket } from "./packet.js";
import {
  available, chairNoteProblems, commitReading, finalProblems, metaProblems, panelDoc, readerProblems, readings, responseProblems,
  type ChairNoteOut, type FinalOut, type MetaOut, type ReaderOut, type ResponseOut,
} from "./panel.js";
import { chairNotePrompt, errorsPart, finalPrompt, metaPrompt, readerPrompt, responsePrompt, revisionPart, triagePrompt } from "./panel-prompts.js";
import { experimentsSection } from "./prompts.js";
import {
  approvedWork, commitTriage, openErrors, revisionAnswer, revisionDoc, revisionOwed, revisionQuestion, triageProblems, type TriageOut,
} from "./revision.js";
import { isRubricId, RUBRIC_IDS, RUBRICS } from "./rubrics.js";

const APPROVE = "approve";
const CHANGE = "change";
/** Where the simulated review stands, for the progress line. */
const REVIEW_STEP: Record<Rebuttal["step"], string> = {
  reading: "the reviewers read it", chair_note: "the chair's initial note", responding: "the authors' response", final: "the final reviews",
  meta: "the meta-review", triage: "the critic sorts the feedback", deciding: "your decision on the revision", working: "the approved work",
  rewriting: "the revision", done: "done",
};
/** Drafts that do not compile before the rounds end. */
const COMPILE_TRIES = 3;
const COMPILE_MS = 5 * 60_000;

export const latestPaperSetup = (s: ResearchState): PaperSetup | null => s.paperSetups.at(-1) ?? null;

/** What a setup says of the simulated review: its criteria, the contribution declared, the supplements ("": an older setup). */
export function reviewLine(u: PaperSetup): string {
  if (!u.venue) return "";
  const r = RUBRICS[u.venue];
  const supplements = u.supplements?.length ? `; the reviewers also get ${u.supplements.join(", ")}` : "";
  return `Reviewed as ${r.venue}${u.proxy ? ` (standing in for ${u.proxy}, which has no preset)` : ""}${u.contribution ? `, a ${u.contribution} paper` : ""}${supplements}.`;
}
export const approvedPaperSetup = (s: ResearchState): PaperSetup | null => s.paperSetups.find((u) => u.version === s.approvedPaperSetup) ?? null;

/** latexmk on this machine's PATH. */
export function hasLatexmk(env: NodeJS.ProcessEnv): boolean {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", ["latexmk"], { env, stdio: "ignore", windowsHide: true });
  return r.status === 0;
}

/** What a setup's review part gets wrong: its venue, the contribution it declares, its supplements (in `dossier`, the dossier's folder). */
export function reviewSetupProblems(u: Omit<PaperSetup, "version">, dossier: string | null): string[] {
  const problems: string[] = [];
  if (u.venue === undefined) return problems;
  const r = isRubricId(u.venue) ? RUBRICS[u.venue] : null;
  if (!r) problems.push(`action.paper_setup.venue must be one of ${RUBRIC_IDS.join(", ")}`);
  else if (r.contributions && !(u.contribution && u.contribution in r.contributions)) {
    problems.push(`action.paper_setup.contribution must be one of ${Object.keys(r.contributions).join(", ")} for ${r.venue}: the contribution the paper claims`);
  } else if (!r.contributions && u.contribution !== null && u.contribution !== undefined) {
    problems.push(`action.paper_setup.contribution must be null: ${r.venue} has no contribution types`);
  }
  if (u.proxy !== undefined && u.proxy !== null && !u.proxy.trim()) problems.push("action.paper_setup.proxy is empty: the venue the user named, or null");
  for (const [i, f] of (u.supplements ?? []).entries()) {
    const rel = f.trim().replace(/\\/g, "/");
    if (!rel || isAbsolute(rel) || /^[A-Za-z]:/.test(rel) || rel.split("/").includes("..")) problems.push(`action.paper_setup.supplements[${i}] must be a path in the dossier's folder (experiments/I1/DEVELOPMENT.md)`);
    else if (dossier && !(existsSync(join(dossier, ...rel.split("/"))) && statSync(join(dossier, ...rel.split("/"))).isFile())) {
      problems.push(`action.paper_setup.supplements[${i}]: ${rel} is not a file of the dossier`);
    }
  }
  return problems;
}

export class PaperStage {
  /** Whether latexmk is here (looked up once per process). */
  private latexmk: boolean | null = null;

  constructor(private readonly h: StageHost, private readonly o: { latexmk?: (env: NodeJS.ProcessEnv) => boolean } = {}) {}

  private get s(): ResearchState {
    return this.h.state;
  }

  private get pi(): ResearchMember {
    return this.h.members.find((m) => m.role === "pi")!;
  }

  private progress(): void {
    const p = this.s.paper;
    if (!p) return;
    const last = p.reviews.at(-1);
    const r = p.rebuttal;
    const text = r && r.step === "rewriting" ? `paper: revising v${r.readVersion} after the simulated review (${p.status === "reviewing" ? "reviewing" : "writing"} v${p.status === "reviewing" ? p.versions.length : p.versions.length + 1})`
      : r && r.step !== "done" ? `paper: v${r.readVersion} under a simulated ${r.rubric.venue} review (${REVIEW_STEP[r.step]})`
      : p.status === "done" ? `paper: done${p.best ? ` (v${p.best} kept)` : ""}` : p.status === "reviewing" ? `paper: reviewing v${p.versions.length}`
        : `paper: writing v${p.versions.length + 1}${last ? ` (v${last.version} scored ${last.overall}/10)` : ""}`;
    this.h.bus.emit({ type: "research.progress", runId: this.s.id, text });
  }

  /**
   * /research continue on a run whose paper is written: back to the end of phase 2, so the gate to the paper is asked
   * again (the gates before it count no more); the paper it starts is a new one, the one written set aside (`setAside`).
   */
  reopen(): void {
    const s = this.s;
    s.reopenedAfter = s.gates.length;
    s.stage = 2;
    s.answered = s.answered.filter((n) => n !== 3);
    s.told = s.told.filter((x) => x !== "phase 3");
    // The autopilot drove until the paper was written: writing it again is yours to decide (its gate, its setup), or it
    // would go on with every result and the setup as it was. /research autopilot on hands it back.
    const ap = s.autopilot;
    if (ap?.on) {
      ap.on = false;
      s.decisions.push({ kind: "autopilot", at: nowIso(), text: "turned the autopilot off: the paper is written again on your answers" });
      this.h.autopilotLine("off: the paper is written again on your answers (the gate, its setup); /research autopilot on hands them back.");
    }
    this.progress();
  }

  /**
   * The paper written before /research continue reopened phase 2 or the paper: set aside in paper-<n>/ of the dossier
   * (its drafts too, in the run's folder), so the next one starts afresh beside it, under a paper setup you approve
   * again (the same, or the advisor's new version: anonymous this time, another template…). Returns that folder.
   */
  setAside(): string {
    const s = this.s;
    const p = s.paper!;
    const dossier = s.written ? join(this.h.workspace, s.written.dir) : null;
    const taken = (name: string) => existsSync(join(this.h.storeDir, name)) || existsSync(join(this.h.storeDir, "dossier", name)) || (!!dossier && existsSync(join(dossier, name)));
    let n = (s.earlierPapers?.length ?? 0) + 1;
    while (taken(`paper-${n}`)) n++;
    const folder = `paper-${n}`;
    this.h.moveDossierFolder("paper", folder);
    if (existsSync(join(this.h.storeDir, "paper"))) renameSync(join(this.h.storeDir, "paper"), join(this.h.storeDir, folder));
    s.earlierPapers = [...(s.earlierPapers ?? []), { folder, at: nowIso(), ideas: [...p.ideas], best: p.best }];
    s.paper = null;
    s.approvedPaperSetup = null;
    return folder;
  }

  start(ideas: readonly string[]): void {
    const s = this.s;
    s.stage = 3;
    s.paper = { ideas: [...ideas], versions: [], reviews: [], best: null, compileErrors: null, compileFailures: 0, pages: null, status: "writing", stopped: null, compiled: false, compileNote: null };
  }

  // ------------------------------------------------------------------ the paper setup

  newSetup(out: Omit<PaperSetup, "version">): void {
    const s = this.s;
    const u: PaperSetup = { version: s.paperSetups.length + 1, ...structuredClone(out) };
    s.paperSetups.push(u);
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "setup", title: `Paper setup v${u.version}`, text: this.setupText(u) });
  }

  private setupText(u: PaperSetup): string {
    return [
      `## Paper setup v${u.version}`, `Template: ${u.template ?? "LaTeX's article"}${u.documentclass ? `; document class ${u.documentclass}` : ""}.`, `Language: ${u.language}.`,
      `Pages: ${u.pages ? `at most ${u.pages}` : "no limit"}. Authors: ${u.anonymous ? "anonymous" : "none written (you add them)"}.`,
      u.compile ? "agentduo compiles each version here with `latexmk -pdf` (approving this setup approves that command)." : "agentduo does not compile it.",
      reviewLine(u),
      u.notes ? `Notes: ${u.notes}` : "",
    ].filter(Boolean).join("\n");
  }

  private templatePath(u: Pick<PaperSetup, "template">): string | null {
    if (!u.template) return null;
    return isAbsolute(u.template) ? u.template : join(this.h.workspace, u.template);
  }

  setupProblems(u: Omit<PaperSetup, "version">): string[] {
    const problems: string[] = [];
    const t = this.templatePath(u);
    if (t && !existsSync(t)) problems.push(`action.paper_setup.template: ${u.template} does not exist (a folder or a .cls file in the user's workspace, or an absolute path)`);
    if (u.documentclass !== null && !/^[A-Za-z][A-Za-z0-9-]*$/.test(u.documentclass)) problems.push("action.paper_setup.documentclass must be a class name (letters, digits, '-'), or null");
    if (u.pages !== null && !(Number.isInteger(u.pages) && u.pages >= 1)) problems.push("action.paper_setup.pages must be a whole number of pages, or null");
    if (!u.language.trim()) problems.push("action.paper_setup.language is empty");
    problems.push(...reviewSetupProblems(u, this.s.written ? join(this.h.workspace, this.s.written.dir) : null));
    return problems;
  }

  private setupQuestion(): ClarificationQuestion {
    const u = latestPaperSetup(this.s)!;
    const again = this.s.earlierPapers?.length ? "For the new paper: " : "";
    return {
      id: "decision", header: "Paper setup", multiSelect: false,
      question: `${again}Approve paper setup v${u.version}? ${u.template ? `Template ${u.template}` : "LaTeX's article"}, in ${u.language}${u.pages ? `, at most ${u.pages} pages` : ""}, ` +
        `${u.anonymous ? "anonymous" : "no author written"}; ${u.compile ? "agentduo compiles each version here with `latexmk -pdf`" : "agentduo does not compile it"}.` +
        `${reviewLine(u) ? ` ${reviewLine(u)}` : ""}`,
      options: [{ id: APPROVE, label: "Approve", description: "The PI writes the paper" }, { id: CHANGE, label: "Ask for changes", description: "Tell the advisor what to change, in your own words" }],
    };
  }

  decide(kind: ResearchWaiting["kind"], a: ClarificationAnswer): void {
    if (kind !== "paper_setup") return;
    const s = this.s;
    const u = latestPaperSetup(s)!;
    if (a.optionIds[0] === APPROVE) {
      s.approvedPaperSetup = u.version;
      const words = a.otherText?.trim() || null;
      s.decisions.push({ kind: "paper_setup", at: nowIso(), text: `approved paper setup v${u.version}${words ? `: ${words}` : ""}` });
      if (words) this.h.userWords(`(approving paper setup v${u.version}) ${words}`);
      this.progress();
    } else {
      u.declined = true;
      this.h.userWords(`(about paper setup v${u.version}) ${a.otherText?.trim() || "Please change the paper setup."}`);
    }
  }

  // ------------------------------------------------------------------ steps and jobs

  /** `advisorBusy`: the advisor is at work, or has your words still to read (they may change the setup asked about). */
  advance(advisorBusy: boolean): boolean {
    const s = this.s;
    const u = latestPaperSetup(s);
    if (u && !u.declined && u.version !== s.approvedPaperSetup && !s.waiting && !advisorBusy) {
      this.h.ask("paper_setup", this.setupQuestion());
      return true;
    }
    const r = s.paper?.rebuttal;
    if (!r) return false;
    // The revision plan, once the advisor told you what the reviewers said (the review_in milestone): asked, or recorded when nothing is proposed.
    if (r.step === "deciding" && s.told.includes(reviewInKey(r)) && !s.waiting && !advisorBusy) {
      const t = r.triage as Triage;
      if (!t.work.length) {
        r.approved = { at: nowIso(), by: "agentduo", work: [], omitted: [], feedback: [], skipped: false, nothing: true, note: null };
        this.decidedRevision(r, t);
      } else this.h.ask("revision", revisionQuestion(r, t), r.paper);
      return true;
    }
    // The approved work done (each item has its outcome): the PI rewrites the version the reviewers read.
    if (r.step === "working" && !this.workPending(r)) {
      this.startRewrite(r);
      return true;
    }
    return false;
  }

  /** Your answer to the revision plan (a page of it): the next page, the same again, or the decision. */
  revisionDecided(answers: readonly ClarificationAnswer[], auto: boolean): void {
    const s = this.s;
    const r = s.paper?.rebuttal;
    if (!r || r.step !== "deciding" || !available(r.triage)) return;
    const t = r.triage;
    const a = answers[0]!;
    const words = a.otherText?.trim() || null;
    if (words) this.h.userWords(`(about the revision plan after the review of version ${r.readVersion}) ${words}`);
    const next = revisionAnswer(r, t, a);
    if (next.kind === "decided") {
      r.selection = null;
      r.approved = { ...next.approval, at: nowIso(), by: auto ? "autopilot" : "user" };
      const ap = r.approved;
      s.decisions.push({ kind: "revision", at: ap.at, text: ap.skipped ? `skipped the revision of version ${r.readVersion}` : `approved ${ap.work.join(", ")} of the revision plan${ap.omitted.length ? ` (left out ${ap.omitted.join(", ")})` : ""}` });
      this.decidedRevision(r, t);
      return;
    }
    r.selection = next.selection;
    this.h.save();
    this.h.ask("revision", revisionQuestion(r, t, next.kind === "again" ? next.problem : null), r.paper);
  }

  /** The revision plan decided: the approved work goes on (or straight to the rewrite); a skip keeps the version reviewed. */
  private decidedRevision(r: Rebuttal, t: Triage): void {
    const a = r.approved!;
    if (a.skipped || a.nothing) {
      r.unresolved = openErrors(t, r.readVersion).map((e) => e.id);
      r.step = "done";
    } else r.step = "working";
    this.h.save();
    this.progress();
  }

  /** Approved work not done yet: every item but text (which the rewrite does) has an outcome once done. */
  private workPending(r: Rebuttal): boolean {
    return approvedWork(r, r.triage as Triage).some((w) => w.kind !== "text" && w.outcome === null);
  }

  /** The rewrite starts from the version the reviewers read; until a version is eligible, the version reviewed is the one kept. */
  private startRewrite(r: Rebuttal): void {
    const p = this.s.paper!;
    const t = r.triage as Triage;
    r.revisionStart = p.versions.length + 1;
    r.exported = t.errors.length ? null : r.readVersion;
    r.step = "rewriting";
    p.status = "writing";
    p.compileErrors = null;
    p.compileFailures = 0;
    this.h.save();
    this.progress();
  }

  /** The rounds ended: the best version's files into paper/ of the dossier, REVIEW.md, the phase's last answer. */
  finish(): boolean {
    const s = this.s;
    const p = s.paper;
    if (!p || p.status !== "done" || s.answered.includes(3)) return false;
    // The kept version goes to a simulated conference review first, when the setup names a venue and the team has reviewers.
    if (p.rebuttal === undefined) {
      p.rebuttal = null;
      if (this.reviewable()) {
        if (p.best) this.startReview();
        else p.unreviewed = "no version passed agentduo's checks: there was no submission to review";
        this.h.save();
        this.progress();
        if (p.rebuttal) return true;
      }
    }
    if (p.rebuttal && p.rebuttal.step !== "done") return false;
    if (p.rebuttal) {
      const doc = `${panelDoc(p.rebuttal)}${p.rebuttal.triage ? `\n${revisionDoc(p)}` : ""}`;
      this.h.writeDossierFile("paper/READER.md", doc);
      this.h.bus.emit({ type: "research.document", runId: s.id, kind: "paper", title: "The simulated conference review", text: doc });
    }
    if (p.best) {
      const draft = this.draftDir(p.best);
      for (const rel of filesUnder(draft, (r) => /^(main\.(aux|log|fls|fdb_latexmk|out|bbl|blg|toc|synctex\.gz|pdf))$/.test(r))) {
        this.h.writeDossierFile(`paper/${rel}`, readFileSync(join(draft, ...rel.split("/"))));
      }
      if (p.compiled && existsSync(join(draft, "main.pdf"))) this.h.writeDossierFile("paper/main.pdf", readFileSync(join(draft, "main.pdf")));
    }
    const review = reviewDoc(p);
    this.h.writeDossierFile("paper/REVIEW.md", review);
    this.h.bus.emit({ type: "research.document", runId: s.id, kind: "paper", title: p.best ? p.versions[p.best - 1]!.title : "The paper", text: review });
    // The advisor tells you it is done (`phase 3`, its occasion paper_done); the run is done after it.
    s.answered.push(3);
    this.h.refreshReport();
    this.progress();
    return true;
  }

  jobs(busy: ReadonlySet<string>, running: ReadonlySet<string>): ResearchJob[] {
    const s = this.s;
    const p = s.paper;
    if (s.stage !== 3 || !p || s.approvedPaperSetup === null) return [];
    if (p.status === "done") return p.rebuttal && p.rebuttal.step !== "done" ? this.reviewJobs(p.rebuttal, busy, running) : [];
    if (p.status === "writing") {
      return !busy.has(this.pi.name) && !running.has(researchJobKey({ kind: "paper", member: this.pi.name, unit: "paper" })) ? [{ kind: "paper", member: this.pi.name, unit: "paper" }] : [];
    }
    if ([...running].some((k) => k.startsWith("paper_review:"))) return [];
    const c = chooseCritic(this.h.members, this.pi.backend, busy);
    return c ? [{ kind: "paper_review", member: c.critic.name, unit: `v${p.versions.length}` }] : [];
  }

  execute(job: ResearchJob): Promise<void> {
    if (job.kind === "paper") return this.paperTurn();
    if (job.kind === "paper_review") return this.reviewTurn(job.member);
    if (job.kind === "read") return this.readTurn(job.member);
    if (job.kind === "chair_note") return this.chairNoteTurn(job.member);
    if (job.kind === "response") return this.responseTurn();
    if (job.kind === "read_final") return this.finalTurn(job.member);
    if (job.kind === "meta_review") return this.metaTurn(job.member);
    if (job.kind === "triage") return this.triageTurn(job.member);
    return Promise.resolve();
  }

  private draftDir(version: number): string {
    return join(this.h.storeDir, "paper", `v${version}`);
  }

  private documentclass(u: PaperSetup): string {
    if (u.documentclass) return u.documentclass;
    const t = this.templatePath(u);
    if (t && t.endsWith(".cls")) return basename(t, ".cls");
    if (t && existsSync(t) && statSync(t).isDirectory()) {
      const cls = filesUnder(t).find((f) => f.endsWith(".cls") && !f.includes("/"));
      if (cls) return basename(cls, ".cls");
    }
    return "article";
  }

  private values(): Record<string, string> {
    return resultValues(this.s, this.s.paper!.ideas);
  }

  private origins(): Record<string, ValueOrigin> {
    return Object.fromEntries(Object.entries(resultEntries(this.s, this.s.paper!.ideas)).map(([k, v]) => [k, v.origin]));
  }

  /** The brief's comparisons as this paper can give them (none for an older brief, or a run without the evidence). */
  private comparisons(): PaperComparison[] {
    const s = this.s;
    return s.experiments.some((e) => e.flow) ? paperComparisons(s, approvedBrief(s)?.comparisons ?? [], s.paper!.ideas) : [];
  }

  /** Writes a version's files into its draft folder (fresh): the template's, then agentduo's. */
  private writeDraft(version: number, body: PaperOut, u: PaperSetup): string {
    const s = this.s;
    const dir = this.draftDir(version);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const t = this.templatePath(u);
    if (t && existsSync(t)) {
      if (statSync(t).isDirectory()) copyTree(t, dir);
      else copyFileSync(t, join(dir, basename(t)));
    }
    writeFileSync(join(dir, "main.tex"), mainTex(body, u, { documentclass: this.documentclass(u) }));
    writeFileSync(join(dir, "refs.bib"), refsBib(s.sources));
    writeFileSync(join(dir, "results.tex"), resultsTex(this.values()));
    for (const idea of s.paper!.ideas) {
      const csv = dataCsv(s, idea);
      if (csv) {
        mkdirSync(join(dir, "data"), { recursive: true });
        writeFileSync(join(dir, "data", `${idea}.csv`), csv);
      }
    }
    return dir;
  }

  /** latexmk on the draft: what LaTeX found wrong, and the page count (null: not compiled). */
  private async compile(dir: string, u: PaperSetup): Promise<{ errors: string | null; pages: number | null }> {
    const env = { ...this.h.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const res = await runProcess("latexmk", ["-pdf", "-interaction=nonstopmode", "-halt-on-error", "-file-line-error", "main.tex"], {
      cwd: dir, timeoutMs: COMPILE_MS, env, signal: this.h.signal, maxBufferChars: 256 * 1024,
    });
    const log = (() => {
      try {
        return readFileSync(join(dir, "main.log"), "latin1");
      } catch {
        return `${res.stdout}\n${res.stderr}`;
      }
    })();
    const pages = Number(/Output written on main\.pdf \((\d+) pages?/.exec(log)?.[1] ?? "") || null;
    if (res.timedOut) return { errors: `latexmk took longer than ${COMPILE_MS / 60_000} min`, pages };
    if (res.code !== 0 || !existsSync(join(dir, "main.pdf"))) {
      const lines = log.split("\n");
      const errs = lines.flatMap((l, i) => (/^(!|.*:\d+: )/.test(l) ? [lines.slice(i, i + 3).join("\n")] : [])).slice(0, 8);
      return { errors: errs.length ? errs.join("\n") : `latexmk exited with ${res.code}: ${(res.stderr || res.stdout).trim().split("\n").slice(-5).join("\n")}`, pages };
    }
    if (u.pages && pages && pages > u.pages) return { errors: `the PDF has ${pages} pages, over the limit of ${u.pages}: shorten it`, pages };
    return { errors: null, pages };
  }

  private async paperTurn(): Promise<void> {
    const s = this.s;
    const p = s.paper!;
    const u = approvedPaperSetup(s)!;
    const pi = this.pi;
    const version = p.versions.length + 1;
    // The rewrite after a simulated review starts from the version the reviewers read, then goes on from its own last version.
    const rev = p.rebuttal?.step === "rewriting" ? p.rebuttal : null;
    const first = !!rev && version === rev.revisionStart;
    const last = first ? rev!.source : p.versions.at(-1) ?? null;
    const review = first ? null : p.reviews.find((r) => r.version === p.versions.length) ?? null;
    const owed = [...(rev ? revisionOwed(rev) : []), ...(review ? review.issues.map((x) => x.id) : [])];
    const revision = rev ? { text: revisionPart(rev, rev.triage as Triage, version), from: first ? rev.readVersion : version - 1, first } : null;
    const values = this.values();
    const origins = this.origins();
    const comparisons = this.comparisons();
    const dossier = s.written!.dir;
    const experiments = join(this.h.workspace, dossier, "experiments");
    const out = await this.h.call<PaperOut>(pi, "paper", "research_paper", (session) => paperPrompt({
      ...this.h.parts(pi), ...session, brief: approvedBrief(s)!, ideas: p.ideas, values, setup: u, documentclass: this.documentclass(u), dossier, last, review,
      compileErrors: p.compileErrors, maxRounds: this.h.cfg.research.limits.max_paper_rounds, version: rev ? version - rev.revisionStart! + 1 : version, origins, comparisons, revision,
    }), {
      unit: "paper", purpose: "paper", cwd: join(this.h.workspace, dossier), title: `Write the paper, version ${version}`,
      check: (d) => paperProblems(d, {
        state: s, values, owed, exists: (path) => !path.includes("..") && existsSync(join(experiments, ...path.split("/"))), origins, comparisons, ideas: p.ideas,
      }),
    });
    if (p.status !== "writing" || p.versions.length !== version - 1) return;
    const body = { title: out.title.trim(), abstract: out.abstract.trim(), sections: out.sections.map((x) => ({ ...x, title: x.title.trim() })), answers: out.answers };
    const dir = this.writeDraft(version, { ...body, note: out.note }, u);
    if (u.compile) {
      this.latexmk ??= (this.o.latexmk ?? hasLatexmk)(this.h.env);
      if (!this.latexmk) {
        if (!p.compileNote) {
          p.compileNote = "latexmk is not on this machine's PATH";
          this.h.warn("latexmk is not on this machine's PATH: agentduo does not compile the paper (it writes the LaTeX; compile it yourself).");
        }
      } else {
        const r = await this.compile(dir, u);
        if (r.errors) {
          p.compileErrors = r.errors;
          if (++p.compileFailures >= COMPILE_TRIES) this.stop(`version ${version} did not compile after ${COMPILE_TRIES} tries${p.best ? `: kept v${p.best}` : ""}`);
          this.h.save();
          this.progress();
          return;
        }
        p.pages = r.pages;
      }
    }
    p.compileErrors = null;
    p.compileFailures = 0;
    p.versions.push(body);
    p.status = "reviewing";
    this.h.save();
    this.progress();
  }

  private async reviewTurn(name: string): Promise<void> {
    const s = this.s;
    const p = s.paper!;
    const m = this.h.members.find((x) => x.name === name)!;
    const version = p.versions.length;
    const body = p.versions[version - 1]!;
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const dossier = s.written!.dir;
    const draft = this.draftDir(version);
    const rev = p.rebuttal?.step === "rewriting" ? p.rebuttal : null;
    const t = rev ? (rev.triage as Triage) : null;
    const out = await this.h.call<RevisionReviewOut>(m, "paper_review", rev ? "research_revision_review" : "research_paper_review", (session) => paperReviewPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, ideas: p.ideas, values: this.values(), body, version, dossier, draft,
      pdf: existsSync(join(draft, "main.pdf")) ? join(draft, "main.pdf") : null, blocking, origins: this.origins(), comparisons: this.comparisons(),
      revision: !!t, errors: t?.errors.length ? errorsPart(t) : null,
    }), {
      // A fresh session for each version: the critic judges the version, not its memory of the last one.
      unit: "paper", purpose: `review-v${version}`, cwd: join(this.h.workspace, dossier), title: `Review the paper, version ${version}`,
      check: (d) => [...paperReviewProblems(d, blocking), ...(t ? errorChecksProblems(d.errors, t) : [])],
    });
    if (p.status !== "reviewing" || p.versions.length !== version) return;
    if (rev && t) {
      this.revisionReviewed(rev, t, m, version, out, draft);
      return;
    }
    const review = {
      version, by: m.name, sameCli: m.backend === this.pi.backend, scores: out.scores, overall: out.overall, summary: out.summary.trim(), at: nowIso(),
      issues: out.issues.map((x) => ({ id: x.key, severity: x.severity, issue: x.issue.trim(), where: x.where.trim(), evidence: x.evidence.trim() })),
    };
    p.reviews.push(review);
    const best = p.best ? p.reviews.find((r) => r.version === p.best) ?? null : null;
    const limit = this.h.cfg.research.limits.max_paper_rounds;
    if (keepRevision(best, review)) {
      p.best = version;
      p.compiled = existsSync(join(draft, "main.pdf"));
      if (!review.issues.some((x) => blocking.includes(x.severity))) this.stop("no issue of a blocking severity is left");
      else if (outOfRounds(limit, version, p.reviews.map((r) => r.issues.filter((x) => blocking.includes(x.severity)).length))) {
        this.stop(limit === UNTIL_AGREED ? `two reviews in a row, up to version ${version}, found no fewer blocking issues`
          : `it reached ${version} version(s), the most research.limits.max_paper_rounds allows`);
      } else p.status = "writing";
    } else {
      this.stop(`version ${version} scored ${review.overall}/10 against version ${best!.version}'s ${best!.overall}/10: kept version ${best!.version}`);
    }
    this.h.save();
    this.progress();
  }

  // ------------------------------------------------------------------ the simulated conference review

  private reviewers(): ResearchMember[] {
    return this.h.members.filter((m) => m.role === "reviewer");
  }

  /** The approved setup names a venue (an older one does not) and the team has a reviewer. */
  private reviewable(): boolean {
    return !!approvedPaperSetup(this.s)?.venue && this.reviewers().length > 0;
  }

  private reviewDir(r: Pick<Rebuttal, "paper">): string {
    return join(this.h.storeDir, "review", r.paper);
  }

  /** The kept version frozen as the submission: its packet, the rubric pinned, the body the rewrite starts from. */
  private startReview(): void {
    const s = this.s;
    const p = s.paper!;
    const u = approvedPaperSetup(s)!;
    const version = p.best!;
    const paper = `P${(s.earlierPapers?.length ?? 0) + 1}`;
    const draft = this.draftDir(version);
    const body = p.versions[version - 1]!;
    const packet = buildPacket({
      out: join(this.reviewDir({ paper }), "packet"), version, pdf: p.compiled && existsSync(join(draft, "main.pdf")) ? join(draft, "main.pdf") : null, body,
      values: this.values(), sources: s.sources, dossier: s.written ? join(this.h.workspace, s.written.dir) : null, supplements: u.supplements ?? [],
    });
    p.rebuttal = {
      paper, readVersion: version, rubric: structuredClone(RUBRICS[u.venue!]), contribution: u.contribution ?? null, proxy: u.proxy ?? null, packet,
      source: structuredClone(body), reviewers: this.reviewers().map((m) => m.name), chair: null, step: "reading", started: nowIso(), initial: {}, nextId: 1,
      chairNote: null, response: null, finals: {}, meta: null, outcome: null,
    };
  }

  /** The submission's text a prompt shows (the reader copy; null for a PDF, which the reviewer opens itself). */
  private packetText(r: Rebuttal): string | null {
    return r.packet.form === "text" ? readFileSync(join(this.reviewDir(r), "packet", "paper.md"), "utf8") : null;
  }

  /** A folder of its own for one reader (or the chair, or the PI), with its own copy of the packet. */
  private folderFor(r: Rebuttal, who: string): string {
    const dir = join(this.reviewDir(r), who);
    rmSync(dir, { recursive: true, force: true });
    copyTree(join(this.reviewDir(r), "packet"), dir);
    return dir;
  }

  private unit(r: Rebuttal): string {
    return `${r.paper}.v${r.readVersion}`;
  }

  /** The critic that chairs: chosen once (another CLI than the PI's when the team has one), then the same one. */
  private chair(r: Rebuttal, busy: ReadonlySet<string>): ResearchMember | null {
    if (r.chair) return busy.has(r.chair.member) ? null : this.h.members.find((m) => m.name === r.chair!.member) ?? null;
    const c = chooseCritic(this.h.members, this.pi.backend, busy);
    return c?.critic ?? null;
  }

  private reviewJobs(r: Rebuttal, busy: ReadonlySet<string>, running: ReadonlySet<string>): ResearchJob[] {
    const unit = this.unit(r);
    const free = (kind: ResearchJob["kind"], member: string) => !busy.has(member) && !running.has(researchJobKey({ kind, member, unit }));
    const one = (kind: ResearchJob["kind"]) => [...running].some((k) => k.startsWith(`${kind}:`));
    switch (r.step) {
      case "reading": return r.reviewers.filter((n) => !r.initial[n] && free("read", n)).map((n) => ({ kind: "read", member: n, unit }));
      case "chair_note": case "meta": {
        const kind = r.step === "meta" ? "meta_review" : "chair_note";
        const c = one(kind) ? null : this.chair(r, busy);
        return c ? [{ kind, member: c.name, unit }] : [];
      }
      case "responding": return free("response", this.pi.name) && !one("response") ? [{ kind: "response", member: this.pi.name, unit }] : [];
      case "final": return readings(r).filter((x) => !r.finals[x.member] && free("read_final", x.member)).map((x) => ({ kind: "read_final", member: x.member, unit }));
      case "triage": {
        const c = one("triage") ? null : chooseCritic(this.h.members, this.pi.backend, busy);
        return c ? [{ kind: "triage", member: c.critic.name, unit }] : [];
      }
      default: return [];
    }
  }

  /** A call of the review: its answer, or why it is missing once its retries failed (Esc and a budget stop go on throwing: the work stays owed). */
  private async attempt<T>(work: () => Promise<T>): Promise<T | Unavailable> {
    try {
      return await work();
    } catch (e) {
      if (e instanceof Interrupted) throw e;
      return { unavailable: jobError((e as Error).message) };
    }
  }

  private member(name: string): ResearchMember {
    return this.h.members.find((m) => m.name === name)!;
  }

  private async readTurn(name: string): Promise<void> {
    const p = this.s.paper!;
    const r = p.rebuttal!;
    const m = this.member(name);
    const cwd = this.folderFor(r, name);
    const out = await this.attempt(() => this.h.call<ReaderOut>(m, "read", "research_reader", (session) => readerPrompt({ member: m, identity: session.identity, r, text: this.packetText(r) }), {
      unit: this.unit(r), purpose: "read", cwd, fresh: true, title: `Review the paper as a reviewer of ${r.rubric.venue} (version ${r.readVersion})`,
      check: (d) => readerProblems(d, r.rubric),
    }));
    if (p.rebuttal !== r || r.step !== "reading" || r.initial[name]) return;
    r.initial[name] = available(out) ? commitReading(r, m, out, nowIso()) : out;
    if (!available(out)) this.h.warn(`${name}'s reading of the paper failed: ${out.unavailable}`);
    this.nextReviewStep(r);
  }

  private async chairNoteTurn(name: string): Promise<void> {
    const p = this.s.paper!;
    const r = p.rebuttal!;
    const m = this.member(name);
    r.chair ??= { member: name, sameCli: m.backend === this.pi.backend };
    const cwd = this.folderFor(r, "chair");
    const out = await this.attempt(() => this.h.call<ChairNoteOut>(m, "chair_note", "research_chair_note", (session) => chairNotePrompt({ member: m, identity: session.identity, r, text: this.packetText(r) }), {
      unit: this.unit(r), purpose: "chair", cwd, fresh: true, identity: AREA_CHAIR, title: `Chair the review: an initial note to the authors (version ${r.readVersion})`,
      check: (d) => chairNoteProblems(d, r),
    }));
    if (p.rebuttal !== r || r.step !== "chair_note") return;
    r.chairNote = available(out) ? { by: name, at: nowIso(), note: out.note.trim(), decisive: out.decisive } : out;
    if (!available(out)) this.h.warn(`The chair's initial note failed: ${out.unavailable}. The reviews go to the PI without it.`);
    this.nextReviewStep(r);
  }

  /** Whether a place an answer names is in the submission as the reviewers have it. */
  private inSubmission(r: Rebuttal, where: string): boolean {
    const w = where.toLowerCase().trim();
    if (r.packet.files.some((f) => w.includes(f.path.toLowerCase()) || w.includes(basename(f.path).toLowerCase()))) return true;
    if (/\b(abstract|title)\b/.test(w)) return true;
    const bare = w.replace(/^(the\s+)?(section|appendix)\s*/, "").trim();
    if (r.source.sections.some((x) => w.includes(x.title.toLowerCase()) || (bare.length >= 4 && x.title.toLowerCase().includes(bare)))) return true;
    if (/\bappendix\b/.test(w) && r.source.sections.some((x) => /appendix/i.test(x.title))) return true;
    const text = r.packet.form === "text" ? this.packetText(r) ?? "" : "";
    if (/\btable\b/.test(w) && (r.packet.form === "pdf" || text.includes("Table:") || text.includes("| --- |"))) return true;
    if (/\bfigure\b/.test(w) && (r.packet.form === "pdf" || text.includes("[Figure"))) return true;
    return r.packet.form === "pdf" && /\b(section|appendix|eq\.?|equation|page)\s*[\w.]+/.test(w);
  }

  private async responseTurn(): Promise<void> {
    const s = this.s;
    const p = s.paper!;
    const r = p.rebuttal!;
    const pi = this.pi;
    const folder = this.folderFor(r, "authors");
    const out = await this.attempt(() => this.h.call<ResponseOut>(pi, "response", "research_author_response", (session) => responsePrompt({
      ...this.h.parts(pi), ...session, brief: approvedBrief(s)!, r, text: this.packetText(r), folder: "your folder",
    }), {
      unit: this.unit(r), purpose: "response", cwd: folder, title: `Answer the reviews of version ${r.readVersion}`,
      check: (d) => responseProblems(d, r, (w) => this.inSubmission(r, w)),
    }));
    if (p.rebuttal !== r || r.step !== "responding") return;
    r.response = available(out) ? { at: nowIso(), answers: out.answers.map((a) => ({ ...a, answer: a.answer.trim(), location: a.location?.trim() || null })), note: out.note } : out;
    if (!available(out)) this.h.warn(`The authors' response failed: ${out.unavailable}. The reviewers are told it is unavailable.`);
    this.nextReviewStep(r);
  }

  private async finalTurn(name: string): Promise<void> {
    const p = this.s.paper!;
    const r = p.rebuttal!;
    const m = this.member(name);
    const own = r.initial[name];
    if (!available(own)) return;
    const cwd = this.folderFor(r, name);
    const out = await this.attempt(() => this.h.call<FinalOut>(m, "read_final", "research_reader_final", (session) => finalPrompt({ member: m, identity: session.identity, r, text: this.packetText(r), own }), {
      unit: this.unit(r), purpose: "final", cwd, fresh: true, title: `Give a final judgment of version ${r.readVersion} after the response`,
      check: (d) => finalProblems(d, own, r.rubric),
    }));
    if (p.rebuttal !== r || r.step !== "final" || r.finals[name]) return;
    r.finals[name] = available(out)
      ? { member: name, at: nowIso(), points: out.points, recommendation: out.recommendation, confidence: out.confidence, confidenceReason: out.confidence_reason, changed: out.changed.trim() }
      : out;
    if (!available(out)) this.h.warn(`${name}'s final reading failed: ${out.unavailable}. Its initial recommendation stands, as initial.`);
    this.nextReviewStep(r);
  }

  private async metaTurn(name: string): Promise<void> {
    const p = this.s.paper!;
    const r = p.rebuttal!;
    const m = this.member(name);
    r.chair ??= { member: name, sameCli: m.backend === this.pi.backend };
    const cwd = this.folderFor(r, "chair");
    const out = await this.attempt(() => this.h.call<MetaOut>(m, "meta_review", "research_meta_review", (session) => metaPrompt({ member: m, identity: session.identity, r, text: this.packetText(r) }), {
      unit: this.unit(r), purpose: "meta", cwd, fresh: true, identity: AREA_CHAIR, title: `Chair the review: the meta-review of version ${r.readVersion}`,
      check: (d) => metaProblems(d, r),
    }));
    if (p.rebuttal !== r || r.step !== "meta") return;
    r.meta = available(out) ? { ...out, by: name, sameCli: r.chair.sameCli, at: nowIso() } : out;
    if (!available(out)) this.h.warn(`The meta-review failed: ${out.unavailable}. The reviews stand without it.`);
    this.nextReviewStep(r);
  }

  /** The review's next step once the one it is at has all it waits for. */
  private nextReviewStep(r: Rebuttal): void {
    if (r.step === "reading" && r.reviewers.every((n) => r.initial[n])) {
      if (!readings(r).length) {
        r.outcome = "no reviewer's reading succeeded";
        r.step = "done";
      } else r.step = r.rubric.chairNote ? "chair_note" : "responding";
    } else if (r.step === "chair_note" && r.chairNote) r.step = "responding";
    else if (r.step === "responding" && r.response) r.step = "final";
    else if (r.step === "final" && readings(r).every((x) => r.finals[x.member])) r.step = "meta";
    else if (r.step === "meta" && r.meta) r.step = "triage";
    this.h.save();
    this.progress();
  }

  private stop(why: string): void {
    const p = this.s.paper!;
    p.status = "done";
    const rev = p.rebuttal?.step === "rewriting" ? p.rebuttal : null;
    if (!rev) {
      p.stopped = why;
      return;
    }
    // The rewrite ended: the version exported (eligible, the best of those), else the version reviewed, a draft with unresolved issues.
    const t = rev.triage as Triage;
    rev.ended = why;
    p.best = rev.exported ?? rev.readVersion;
    p.compiled = existsSync(join(this.draftDir(p.best), "main.pdf"));
    rev.unresolved = openErrors(t, p.best).map((e) => e.id);
    rev.step = "done";
  }

  /** A version of the rewrite reviewed: its errors' status recorded; kept when eligible and better; the rewrite goes on or ends. */
  private revisionReviewed(rev: Rebuttal, t: Triage, m: ResearchMember, version: number, out: RevisionReviewOut, draft: string): void {
    const p = this.s.paper!;
    const blocking = this.h.cfg.quality_gates.blocking_severities;
    const review = {
      version, by: m.name, sameCli: m.backend === this.pi.backend, scores: out.scores, overall: out.overall, summary: out.summary.trim(), at: nowIso(),
      issues: out.issues.map((x) => ({ id: x.key, severity: x.severity, issue: x.issue.trim(), where: x.where.trim(), evidence: x.evidence.trim() })),
    };
    p.reviews.push(review);
    for (const x of out.errors) {
      const e = t.errors.find((y) => y.id === x.id);
      if (e) e.checks[String(version)] = { status: x.status, grounds: x.grounds.trim(), by: m.name };
    }
    const open = openErrors(t, version);
    const eligible = !open.length;
    const kept = rev.exported ? p.reviews.find((r) => r.version === rev.exported) ?? null : null;
    const limit = this.h.cfg.research.limits.max_paper_rounds;
    const count = version - rev.revisionStart! + 1;
    const history = p.reviews.filter((r) => r.version >= rev.revisionStart!).map((r) => r.issues.filter((x) => blocking.includes(x.severity)).length + openErrors(t, r.version).length);
    const out_ = () => outOfRounds(limit, count, history);
    const rounds = limit === UNTIL_AGREED ? `two reviews of the revision in a row, up to version ${version}, found no fewer blocking issues and open errors`
      : `the revision reached ${count} version(s), the most research.limits.max_paper_rounds allows`;
    if (eligible && keepRevision(kept, review)) {
      rev.exported = version;
      p.compiled = existsSync(join(draft, "main.pdf"));
      if (!review.issues.some((x) => blocking.includes(x.severity))) this.stop(`version ${version} has no issue of a blocking severity${t.errors.length ? " and resolves every verified error" : ""}`);
      else if (out_()) this.stop(rounds);
      else p.status = "writing";
    } else if (eligible) {
      this.stop(`version ${version} scored ${review.overall}/10 against version ${kept!.version}'s ${kept!.overall}/10: kept version ${kept!.version}`);
    } else if (out_()) this.stop(`${rounds}, and no version resolved every verified error (${open.map((e) => e.id).join(", ")} open in version ${version})`);
    else p.status = "writing";
    this.h.save();
    this.progress();
  }

  private async triageTurn(name: string): Promise<void> {
    const s = this.s;
    const p = s.paper!;
    const r = p.rebuttal!;
    const m = this.member(name);
    const dossier = s.written!.dir;
    const out = await this.attempt(() => this.h.call<TriageOut>(m, "triage", "research_review_triage", (session) => triagePrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, r, text: this.packetText(r), packet: join(this.reviewDir(r), "packet"),
      records: [experimentsSection({ state: s }, p.ideas), `## The numbers the paper may give\n${Object.entries(this.values()).map(([k, v]) => `- ${k} = ${v}`).join("\n") || "(none)"}`].join("\n\n"),
    }), {
      unit: this.unit(r), purpose: "triage", cwd: join(this.h.workspace, dossier), title: `Sort the reviewers' feedback on version ${r.readVersion}`,
      check: (d) => triageProblems(d, r, s.experiments.map((e) => e.idea)),
    }));
    if (p.rebuttal !== r || r.step !== "triage") return;
    if (!available(out)) {
      r.triage = out;
      r.step = "done";
      this.h.warn(`The critic's sorting of the reviews failed: ${out.unavailable}. Nothing is revised: version ${r.readVersion} is kept.`);
    } else {
      r.triage = commitTriage(out, { name, sameCli: m.backend === this.pi.backend }, nowIso());
      r.step = "deciding";
      // READER.md now, for you to read before the revision plan; again, whole, when the paper is done.
      this.h.writeDossierFile("paper/READER.md", `${panelDoc(r)}\n${revisionDoc(p)}`);
    }
    this.h.save();
    this.progress();
  }
}

/** What a review of the rewrite gets wrong about the verified errors: each once, with grounds. */
function errorChecksProblems(given: RevisionReviewOut["errors"], t: Triage): string[] {
  const problems: string[] = [];
  const ids = t.errors.map((e) => e.id);
  const seen = new Set<string>();
  given.forEach((x, i) => {
    if (!ids.includes(x.id)) problems.push(`errors[${i}].id '${x.id}' is no verified error (${ids.join(", ") || "none"})`);
    else if (seen.has(x.id)) problems.push(`errors[${i}]: ${x.id} is given twice`);
    seen.add(x.id);
    if (!x.grounds.trim()) problems.push(`errors[${i}] (${x.id}).grounds is empty: what this version's text, tables and evidence show`);
  });
  const missing = ids.filter((id) => !seen.has(id));
  if (missing.length) problems.push(`errors has none for ${missing.join(", ")}: give each verified error's status in this version`);
  return problems;
}
