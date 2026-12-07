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
import type { PaperSetup, ResearchState, ResearchWaiting } from "../model.js";
import { outOfRounds } from "../rounds.js";
import { approvedBrief, nowIso } from "../state.js";
import { paperProblems, type PaperOut } from "./ground.js";
import { dataCsv, mainTex, refsBib, resultEntries, resultsTex, resultValues, type ValueOrigin } from "./latex.js";
import { paperComparisons, type PaperComparison } from "../experiments/evidence.js";
import { paperPrompt, paperReviewPrompt } from "./prompts.js";
import { keepRevision, paperReviewProblems, reviewDoc, type PaperReviewOut } from "./review.js";

const APPROVE = "approve";
const CHANGE = "change";
/** Drafts that do not compile before the rounds end. */
const COMPILE_TRIES = 3;
const COMPILE_MS = 5 * 60_000;

export const latestPaperSetup = (s: ResearchState): PaperSetup | null => s.paperSetups.at(-1) ?? null;
export const approvedPaperSetup = (s: ResearchState): PaperSetup | null => s.paperSetups.find((u) => u.version === s.approvedPaperSetup) ?? null;

/** latexmk on this machine's PATH. */
export function hasLatexmk(env: NodeJS.ProcessEnv): boolean {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", ["latexmk"], { env, stdio: "ignore", windowsHide: true });
  return r.status === 0;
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
    const text = p.status === "done" ? `paper: done${p.best ? ` (v${p.best} kept)` : ""}` : p.status === "reviewing" ? `paper: reviewing v${p.versions.length}`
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
    return problems;
  }

  private setupQuestion(): ClarificationQuestion {
    const u = latestPaperSetup(this.s)!;
    const again = this.s.earlierPapers?.length ? "For the new paper: " : "";
    return {
      id: "decision", header: "Paper setup", multiSelect: false,
      question: `${again}Approve paper setup v${u.version}? ${u.template ? `Template ${u.template}` : "LaTeX's article"}, in ${u.language}${u.pages ? `, at most ${u.pages} pages` : ""}, ` +
        `${u.anonymous ? "anonymous" : "no author written"}; ${u.compile ? "agentduo compiles each version here with `latexmk -pdf`" : "agentduo does not compile it"}.`,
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
    return false;
  }

  /** The rounds ended: the best version's files into paper/ of the dossier, REVIEW.md, the phase's last answer. */
  finish(): boolean {
    const s = this.s;
    const p = s.paper;
    if (!p || p.status !== "done" || s.answered.includes(3)) return false;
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
    if (s.stage !== 3 || !p || s.approvedPaperSetup === null || p.status === "done") return [];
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
    const last = p.versions.at(-1) ?? null;
    const review = p.reviews.find((r) => r.version === p.versions.length) ?? null;
    const owed = review ? review.issues.map((x) => x.id) : [];
    const values = this.values();
    const origins = this.origins();
    const comparisons = this.comparisons();
    const dossier = s.written!.dir;
    const experiments = join(this.h.workspace, dossier, "experiments");
    const out = await this.h.call<PaperOut>(pi, "paper", "research_paper", (session) => paperPrompt({
      ...this.h.parts(pi), ...session, brief: approvedBrief(s)!, ideas: p.ideas, values, setup: u, documentclass: this.documentclass(u), dossier, last, review,
      compileErrors: p.compileErrors, maxRounds: this.h.cfg.research.limits.max_paper_rounds, version, origins, comparisons,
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
          if (++p.compileFailures >= COMPILE_TRIES) {
            p.status = "done";
            p.stopped = `version ${version} did not compile after ${COMPILE_TRIES} tries${p.best ? `: kept v${p.best}` : ""}`;
          }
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
    const out = await this.h.call<PaperReviewOut>(m, "paper_review", "research_paper_review", (session) => paperReviewPrompt({
      ...this.h.parts(m), ...session, brief: approvedBrief(s)!, ideas: p.ideas, values: this.values(), body, version, dossier, draft,
      pdf: existsSync(join(draft, "main.pdf")) ? join(draft, "main.pdf") : null, blocking, origins: this.origins(), comparisons: this.comparisons(),
    }), {
      // A fresh session for each version: the critic judges the version, not its memory of the last one.
      unit: "paper", purpose: `review-v${version}`, cwd: join(this.h.workspace, dossier), title: `Review the paper, version ${version}`,
      check: (d) => paperReviewProblems(d, blocking),
    });
    if (p.status !== "reviewing" || p.versions.length !== version) return;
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

  private stop(why: string): void {
    const p = this.s.paper!;
    p.status = "done";
    p.stopped = why;
  }
}
