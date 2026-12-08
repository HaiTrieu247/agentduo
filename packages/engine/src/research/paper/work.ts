// The work a simulated review's revision plan approved, beyond text (which the rewrite does): literature a scout searches
// for in a topic of its own (looked up by agentduo, its statements checked by a critic), an experiment's code corrected
// (a deviation you allow, after its test results were seen), and an experiment added on its parent's plan (I1-RC5).
// Each item's links are saved before any job about it, and each ends with an outcome the rewrite is given.
import type { ClarificationAnswer, ClarificationQuestion } from "../../clarification/clarification.js";
import { researchJobKey, toFix, topicClaims, topicJobs, type ResearchJob } from "../board.js";
import { refuteMechanical } from "../claims.js";
import type { Experiments, StageHost } from "../experiments/stage.js";
import type { Experiment, Rebuttal, ResearchState, Topic, Triage, WorkItem } from "../model.js";
import { parseIdent } from "../sources.js";
import { nowIso } from "../state.js";
import { citable } from "./latex.js";

const ALLOW = "allow";
const LEAVE = "leave";
/** An experiment's runs that have not ended. */
const LIVE_RUNS: ReadonlySet<string> = new Set(["proposed", "queued", "running", "waiting"]);

export class ReviewWork {
  constructor(private readonly h: StageHost, private readonly x: Experiments) {}

  private get s(): ResearchState {
    return this.h.state;
  }

  /** The simulated review whose approved work goes on now (phase 3, its `working` step), with its sorting. */
  private current(): { r: Rebuttal; t: Triage } | null {
    const s = this.s;
    const r = s.paper?.rebuttal;
    const t = r?.triage;
    return s.stage === 3 && r?.step === "working" && t && !("unavailable" in t) && r.approved ? { r, t } : null;
  }

  active(): boolean {
    return this.current() !== null;
  }

  /** The approved items beyond text without an outcome yet. */
  private pending(): WorkItem[] {
    const c = this.current();
    if (!c) return [];
    const approved = new Set(c.r.approved!.work);
    return c.t.work.filter((w) => approved.has(w.id) && w.kind !== "text" && w.outcome === null);
  }

  private save(): void {
    this.h.save();
  }

  /** Starts the approved items not started yet, one at a time, their links saved first; true when it started (or asked about) one. */
  start(): boolean {
    for (const w of this.pending()) {
      if (w.links) continue;
      if (w.kind === "literature") this.startLiterature(w);
      else if (w.kind === "experiment") this.startExperiment(w);
      else if (!this.startCode(w)) continue;
      this.save();
      return true;
    }
    return false;
  }

  /** A scout that can search, the one that did first, the least loaded next; null: none. */
  private scout(): string | null {
    const s = this.s;
    const load = (name: string) => s.topics.filter((t) => t.status === "open" && t.scout === name).length;
    const scouts = this.h.members.filter((m) => m.role === "scout" && s.searchable[m.name] !== "no");
    scouts.sort((a, b) => Number(s.searchable[b.name] === "yes") - Number(s.searchable[a.name] === "yes") || load(a.name) - load(b.name));
    return scouts[0]?.name ?? null;
  }

  /** Literature: a topic of its own (`Topic.review`), which a scout surveys as in phase 1. */
  private startLiterature(w: WorkItem): void {
    const s = this.s;
    const l = w.literature!;
    const scout = this.scout();
    if (!scout) {
      w.links = {};
      w.outcome = `unverifiable: no scout of the team can search for ${l.ident}; the paper cites only what passed agentduo's checks`;
      return;
    }
    const n = Math.max(0, ...s.topics.map((t) => Number(t.id.slice(1)) || 0)) + 1;
    const topic: Topic = {
      id: `T${n}`, title: w.action, scout, gap: null, status: "open", summary: null, queries: [], review: { work: w.id, feedback: [...w.feedback] },
      questions: [`Find and read the work the reviewers named: ${l.ident}`, `What it says that bears on the paper: ${l.relevance}`, `Where the paper needs it: ${l.where}`],
    };
    s.topics.push(topic);
    w.links = { topic: topic.id };
  }

  /** Experiment: a new one on its parent's plan (I1-RC5), through the develop flow. */
  private startExperiment(w: WorkItem): void {
    w.links = { experiment: this.x.addReview(w, this.current()!.r.paper) };
  }

  /**
   * Code: the experiment reopened at the correction it needs. A correction after its confirmation's test results were
   * seen is a deviation, which only you allow: asked first (false while another question waits).
   */
  private startCode(w: WorkItem): boolean {
    const s = this.s;
    const id = w.code!.experiment;
    const e = s.experiments.find((x) => x.idea === id);
    if (!e) {
      w.links = {};
      w.outcome = `unavailable: ${id} is not an experiment of this run, so nothing was corrected; the rewrite states the limitation the fault leaves`;
      return true;
    }
    if (!e.verdict || (e.flow && !e.method)) {
      w.links = { experiment: e.idea };
      w.outcome = `unavailable: ${e.idea} has no confirmed result to correct (${e.ended ?? "it reached no verdict"}); the rewrite states the limitation the fault leaves`;
      return true;
    }
    if (e.flow && (e.testLooks ?? 0) > 0) {
      if (s.waiting) return false;
      w.links = { experiment: e.idea };
      w.correction = "asked";
      this.h.ask("correction", this.question(w, e), w.id);
      return true;
    }
    w.links = { experiment: e.idea };
    this.x.reopenFor(e, w, null);
    return true;
  }

  private question(w: WorkItem, e: Experiment): ClarificationQuestion {
    const v = e.verdict!;
    return {
      id: "decision", header: "Correction", multiSelect: false,
      question: `${w.id} (${w.feedback.join(", ")}): ${w.action}. ${e.idea}'s confirmation on test was seen (${e.testLooks} look(s) at test), so correcting ` +
        `its code now is a deviation: it starts from the method as evaluated (${e.method!.version}), a new confirm batch is asked of you, and its result on ` +
        `the same held-out data is exploratory unless fresh disjoint data confirms it; the paper states the deviation. The verdict before it (${v.result}, ` +
        `${v.batch ?? "no batch"}) stays on record. Allow the correction?`,
      options: [
        { id: ALLOW, label: "Allow the correction", description: "A deviation: its engineer corrects the code, and a new confirmation runs" },
        { id: LEAVE, label: "Leave the code", description: "Its verdict stands as audited; the rewrite narrows the claim the fault bears on" },
      ],
    };
  }

  /** Your answer about a code correction (`subject`: its work item); your words alone ask again. */
  decide(subject: string | undefined, answers: readonly ClarificationAnswer[]): void {
    const s = this.s;
    const w = this.pending().find((x) => x.id === subject && x.correction === "asked");
    const e = w ? s.experiments.find((x) => x.idea === w.links?.experiment) : undefined;
    if (!w || !e) return;
    const a = answers.find((x) => x.questionId === "decision");
    const words = a?.otherText?.trim() || null;
    if (words) this.h.userWords(`(about correcting ${e.idea}'s code, ${w.id}) ${words}`);
    const picked = a?.optionIds[0];
    if (picked !== ALLOW && picked !== LEAVE) {
      this.h.save();
      this.h.ask("correction", this.question(w, e), w.id);
      return;
    }
    if (picked === ALLOW) {
      w.correction = "allowed";
      this.x.reopenFor(e, w, words);
      s.decisions.push({ kind: "deviation", at: nowIso(), text: `allowed the correction of ${e.idea}'s code after its test results (${w.id}, a deviation)${words ? `: ${words}` : ""}` });
    } else {
      w.correction = "refused";
      w.outcome = `not corrected: you left ${e.idea}'s code as it was (correcting it after its test results would be a deviation); its verdict ` +
        `${e.verdict?.result ?? ""} stands as audited, and the rewrite narrows the claim the fault bears on`;
      s.decisions.push({ kind: "deviation", at: nowIso(), text: `left ${e.idea}'s code as it was (${w.id})${words ? `: ${words}` : ""}` });
    }
    this.save();
  }

  /** The survey jobs of the review topics, and agentduo's lookup of the sources they added. */
  jobs(busy: ReadonlySet<string>, running: ReadonlySet<string>): ResearchJob[] {
    const s = this.s;
    const ids = new Set(this.pending().filter((w) => w.kind === "literature" && w.links?.topic).map((w) => w.links!.topic!));
    if (!ids.size) return [];
    const jobs: ResearchJob[] = [];
    if (s.sources.some((x) => x.check.at === null) && !running.has(researchJobKey({ kind: "resolve" }))) jobs.push({ kind: "resolve" });
    jobs.push(...topicJobs(s, { members: this.h.members, running }, s.topics.filter((t) => ids.has(t.id)), new Set(busy)));
    return jobs;
  }

  /** Records each item's outcome once its work ended (`running`: the jobs going on); true when it recorded one. */
  settle(running: ReadonlySet<string>): boolean {
    const s = this.s;
    let changed = refuteMechanical(s.claims, s.sources);
    let docs = false;
    for (const w of this.pending()) {
      if (!w.links) continue;
      const outcome = w.kind === "literature" ? this.literatureOutcome(w, running) : this.experimentOutcome(w);
      if (!outcome) continue;
      w.outcome = outcome;
      changed = true;
      // Code and experiments reach an outcome here only after their experiment was reopened or added.
      docs ||= w.kind !== "literature";
      // An experiment added with a verdict joins the paper's: its values may be given, labelled as added after the review.
      const e = s.experiments.find((x) => x.idea === w.links?.experiment);
      const p = s.paper!;
      if (w.kind === "experiment" && e?.verdict && !p.ideas.includes(e.idea)) p.ideas.push(e.idea);
    }
    // EXPERIMENTS.md shows what the review's work reopened or added, once it ended.
    if (docs) this.x.refreshDocs();
    if (changed) this.save();
    return changed;
  }

  /** A review topic's outcome, once its survey, lookups, checks and fixes ended; null: not yet. */
  private literatureOutcome(w: WorkItem, running: ReadonlySet<string>): string | null {
    const s = this.s;
    const l = w.literature!;
    const t = s.topics.find((x) => x.id === w.links!.topic);
    if (!t) return `unverifiable: its topic ${w.links!.topic ?? ""} is gone`;
    if (t.status === "open") {
      return s.searchable[t.scout] === "no"
        ? `unverifiable: no scout could search for ${l.ident} (${t.scout}: ${s.searchNotes[t.scout] ?? "it could not search"}); the paper cites only what passed agentduo's checks`
        : null;
    }
    if ([...running].some((k) => k.endsWith(`:${t.id}`))) return null;
    const claims = topicClaims(s, t);
    if (claims.some((c) => c.check.status === "unchecked") || toFix(s, t).length) return null;
    const held = claims.filter((c) => c.check.status === "supported" || c.check.status === "partly");
    const src = (id: string) => s.sources.find((x) => x.id === id);
    const want = parseIdent(l.ident);
    const named = s.sources.find((x) => x.ident.kind === want.kind && x.ident.value === want.value);
    const resting = named ? held.filter((c) => c.sources.some((r) => r.source === named.id)) : [];
    if (named && citable(named) && resting.length) {
      return `verified: ${named.id} is ${l.ident} ("${named.check.canonical?.title ?? named.claimed.title}"), as agentduo looked it up (${named.check.status}), and a ` +
        `critic found ${resting.map((c) => `${c.id} ${c.check.status}`).join(", ")}: cite it as \\cite{${named.id}} where ${l.where}`;
    }
    const why = !named ? "the scout's survey gave no source with that identifier"
      : !citable(named) ? `agentduo found it ${named.check.status === "not_found" ? "missing" : "to be another work than cited"}`
      : "a critic found no statement resting on it supported";
    const other = [...new Set(held.flatMap((c) => c.sources.map((r) => r.source)))].filter((id) => id !== named?.id && src(id) && citable(src(id)!));
    return `unverifiable: ${l.ident} (${why})${other.length ? `; verified instead: ${other.join(", ")}` : ""}; the paper cites only what passed agentduo's checks`;
  }

  /** An experiment reopened or added: its outcome once it ended and nothing of it runs; null: not yet. */
  private experimentOutcome(w: WorkItem): string | null {
    const s = this.s;
    const e = s.experiments.find((x) => x.idea === w.links!.experiment);
    if (!e) return `unavailable: the experiment ${w.links!.experiment ?? ""} is gone`;
    if (w.correction === "asked" || e.step !== "done") return null;
    if (s.runs.some((r) => r.idea === e.idea && LIVE_RUNS.has(r.state))) return null;
    const v = e.verdict;
    const exploratory = v?.exploratory ? `, exploratory (${v.exploratory})` : "";
    const verdict = v ? `${v.result} (${v.batch ?? "no batch"})${exploratory}` : null;
    if (w.kind === "experiment") {
      return verdict
        ? `${e.idea} (added after the review) ended: ${verdict}; ${e.review?.parent ?? "its parent"}'s own verdict stays as it was`
        : `${e.idea} (added after the review) ended without a verdict (${e.ended ?? "no verdict"}): the comparison stays unanswered`;
    }
    const reopen = [...(e.reopens ?? [])].reverse().find((x) => x.work === w.id);
    const before = reopen?.verdict ? `${reopen.verdict.result} (${reopen.verdict.batch ?? "no batch"})` : "none";
    const deviations = s.deviations.filter((d) => d.idea === e.idea && reopen && d.at >= reopen.at).map((d) => d.id);
    return verdict
      ? `corrected: ${e.idea}'s code was corrected after the review${deviations.length ? ` (${deviations.join(", ")})` : ""}; its verdict now ${verdict}; before: ${before}, kept on record`
      : `the correction of ${e.idea} ended without a verdict (${e.ended ?? "no verdict"}); the verdict before it (${before}) is kept on record only, and the paper may not report ${e.idea}'s results as they were`;
  }
}
