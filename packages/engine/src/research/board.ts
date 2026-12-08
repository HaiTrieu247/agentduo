// What a research run can do next (pure): the jobs that can start now, given the state, who is busy and what runs, and
// the gates that end each phase. A critic is always chosen on another CLI than the author's when the team has one.
import type { ResearchMember } from "./config.js";
import type { Claim, Cli, Idea, ResearchState, Topic } from "./model.js";
import { duelsNeeded } from "./ranking.js";

export type ResearchJob =
  | { kind: "topics"; member: string }
  | { kind: "survey"; member: string; unit: string }
  | { kind: "fix"; member: string; unit: string }
  | { kind: "support"; member: string; unit: string }
  | { kind: "gaps"; member: string }
  | { kind: "gap_check"; member: string; unit: string }
  | { kind: "ideas"; member: string; unit: string }
  | { kind: "novelty"; member: string; unit: string }
  | { kind: "ranking"; member: string; unit: "forward" | "reverse" }
  | { kind: "duel"; member: string; unit: string }
  | { kind: "plan"; member: string; unit: string }
  | { kind: "critique"; member: string; unit: string }
  | { kind: "resolve" }
  | { kind: "recheck" }
  // Phase 2 (experiments/stage.ts) and phase 3 (paper/stage.ts).
  | { kind: "contract"; member: string; unit: string }
  | { kind: "contract_check"; member: string; unit: string }
  | { kind: "code"; member: string; unit: string }
  | { kind: "assets"; member: string; unit: string }
  | { kind: "dev"; member: string; unit: string }
  | { kind: "run_review"; member: string; unit: string }
  /** The end of phase 2: the PI's evidence for the brief's comparisons, and a critic's check of it (unit "evidence"). */
  | { kind: "evidence"; member: string; unit: string }
  | { kind: "evidence_check"; member: string; unit: string }
  | { kind: "paper"; member: string; unit: string }
  | { kind: "paper_review"; member: string; unit: string }
  /** The simulated conference review (paper/stage.ts; unit `P1.v2`): readings, the chair's note, the response, final readings, the meta-review. */
  | { kind: "read"; member: string; unit: string }
  | { kind: "chair_note"; member: string; unit: string }
  | { kind: "response"; member: string; unit: string }
  | { kind: "read_final"; member: string; unit: string }
  | { kind: "meta_review"; member: string; unit: string }
  /** After it: the internal critic sorts the feedback. */
  | { kind: "triage"; member: string; unit: string }
  /** agentduo's own: waits for a run on this machine to end, and scores a run's outputs. */
  | { kind: "watch" }
  | { kind: "score"; unit: string }
  /** agentduo's own, for the autopilot's server (experiments/remote.ts): checks it once, and starts, watches and fetches its runs. */
  | { kind: "server" }
  | { kind: "remote" };

export interface BoardContext {
  members: readonly ResearchMember[];
  /** Members a running job keeps busy. */
  busy: ReadonlySet<string>;
  /** Keys of the running jobs (`researchJobKey`). */
  running: ReadonlySet<string>;
  /** Ideas the user chooses from (`research.limits.shortlist`), and the contested pairs judged again (`max_duels`). */
  shortlist: number;
  maxDuels: number;
}

export const researchJobKey = (job: { kind: string; member?: string; unit?: string }): string => `${job.kind}:${job.member ?? ""}:${job.unit ?? ""}`;

/** A job of this kind about this unit runs now (whoever does it). */
const runningOn = (running: ReadonlySet<string>, kind: string, unit: string): boolean =>
  [...running].some((k) => k.startsWith(`${kind}:`) && k.endsWith(`:${unit}`));

/**
 * The critic for a piece whose author runs on `authorCli`: a free one on the other CLI (null while all of those are busy),
 * or, in a team that has none there, a free one on the author's CLI (`sameCli`).
 */
export function chooseCritic(members: readonly ResearchMember[], authorCli: Cli, busy: ReadonlySet<string>): { critic: ResearchMember; sameCli: boolean } | null {
  const critics = members.filter((m) => m.role === "critic");
  const other = critics.filter((m) => m.backend !== authorCli);
  if (other.length) {
    const free = other.find((m) => !busy.has(m.name));
    return free ? { critic: free, sameCli: false } : null;
  }
  const free = critics.find((m) => !busy.has(m.name));
  return free ? { critic: free, sameCli: true } : null;
}

const inForce = (c: Claim): boolean => !c.withdrawn;
const resolved = (s: ResearchState, c: Claim): boolean => c.sources.every((r) => s.sources.find((x) => x.id === r.source)?.check.at != null);
/** A unit of statements a critic checks together: a topic's (its id), or the gap map's ("gaps"). */
export const unitClaims = (s: ResearchState, unit: string): Claim[] =>
  s.claims.filter((c) => inForce(c) && (unit === "gaps" ? c.in.startsWith("gap:") : c.in === `survey:${unit}`));
export const topicClaims = (s: ResearchState, t: Topic): Claim[] => unitClaims(s, t.id);
/** Statements of a unit a critic has yet to judge (their sources looked up). */
export const toCheck = (s: ResearchState, t: Topic | string): Claim[] =>
  unitClaims(s, typeof t === "string" ? t : t.id).filter((c) => c.check.status === "unchecked" && resolved(s, c));
/** Statements of a topic found unsupported whose author has not had its turn to fix them. */
export const toFix = (s: ResearchState, t: Topic): Claim[] => topicClaims(s, t).filter((c) => c.check.status === "unsupported" && !c.fixTurn);

/** An idea still in the running: not a duplicate, and not known (unless it is the user's own: the user decided). */
export const liveIdea = (i: Idea): boolean => !i.duplicateOf && !(i.origin === "team" && i.novelty?.verdict === "known");
/** The team's ideas still in the running, every one checked for novelty: what the critics rank. */
export const rankable = (s: ResearchState): Idea[] => s.ideas.filter((i) => i.origin === "team" && i.novelty !== null && liveIdea(i));
/** Every scout proposed in the current round, and a critic checked every team idea's novelty. */
export const ideasChecked = (s: ResearchState, scouts: readonly string[]): boolean =>
  s.ideaRounds > 0 && scouts.every((m) => s.proposals.includes(`${s.ideaRounds}:${m}`)) && s.ideas.filter((i) => i.origin === "team").every((i) => i.novelty !== null);

/**
 * The survey jobs of these topics (`taken`: members busy or given a job already, which it adds to): a scout's survey of an
 * open topic it can search for, its turn to fix statements found unsupported, and a critic's check of the statements
 * whose sources were looked up (on another CLI than the scout's).
 */
export function topicJobs(s: ResearchState, ctx: Pick<BoardContext, "members" | "running">, topics: readonly Topic[], taken: Set<string>): ResearchJob[] {
  const jobs: ResearchJob[] = [];
  const cliOf = (name: string): Cli => ctx.members.find((m) => m.name === name)?.backend ?? "claude";
  for (const t of topics) {
    if (t.status !== "open" || s.searchable[t.scout] === "no" || runningOn(ctx.running, "survey", t.id) || taken.has(t.scout)) continue;
    jobs.push({ kind: "survey", member: t.scout, unit: t.id });
    taken.add(t.scout);
  }
  for (const t of topics) {
    if (t.status !== "surveyed" || !toFix(s, t).length || runningOn(ctx.running, "fix", t.id) || taken.has(t.scout)) continue;
    jobs.push({ kind: "fix", member: t.scout, unit: t.id });
    taken.add(t.scout);
  }
  for (const t of topics) {
    if (!toCheck(s, t).length || runningOn(ctx.running, "support", t.id)) continue;
    const chosen = chooseCritic(ctx.members, cliOf(t.scout), taken);
    if (!chosen) continue;
    jobs.push({ kind: "support", member: chosen.critic.name, unit: t.id });
    taken.add(chosen.critic.name);
  }
  return jobs;
}

export function researchJobs(s: ResearchState, ctx: BoardContext): ResearchJob[] {
  if (s.approvedBrief === null || s.phase === "DONE" || s.phase === "ABORTED") return [];
  const jobs: ResearchJob[] = [];
  const free = (name: string) => !ctx.busy.has(name);
  if (s.sources.some((x) => x.check.at === null) && !ctx.running.has(researchJobKey({ kind: "resolve" }))) jobs.push({ kind: "resolve" });
  if (s.phase === "SURVEY" && !s.topics.length) {
    const pi = ctx.members.find((m) => m.role === "pi")!;
    if (free(pi.name)) jobs.push({ kind: "topics", member: pi.name });
    return jobs;
  }
  const cliOf = (name: string): Cli => ctx.members.find((m) => m.name === name)?.backend ?? "claude";
  const taken = new Set(ctx.busy);
  jobs.push(...topicJobs(s, ctx, s.topics, taken));
  const pi = ctx.members.find((m) => m.role === "pi")!;
  const critic = (unit: string, kind: "support" | "gap_check" | "novelty" | "duel" | "critique", author: Cli): void => {
    if (runningOn(ctx.running, kind, unit)) return;
    const chosen = chooseCritic(ctx.members, author, taken);
    if (!chosen) return;
    jobs.push({ kind, member: chosen.critic.name, unit });
    taken.add(chosen.critic.name);
  };
  if (s.phase === "GAPS") {
    if (!s.gaps.length) {
      if (!taken.has(pi.name) && !runningOn(ctx.running, "gaps", "")) jobs.push({ kind: "gaps", member: pi.name });
    } else {
      if (toCheck(s, "gaps").length) critic("gaps", "support", pi.backend);
      if (s.gaps.some((g) => g.check === null)) critic("gaps", "gap_check", pi.backend);
    }
  }
  if (s.phase === "IDEAS") {
    const scouts = ctx.members.filter((m) => m.role === "scout");
    for (const m of scouts) {
      if (s.ideaRounds < 1 || s.proposals.includes(`${s.ideaRounds}:${m.name}`) || taken.has(m.name)) continue;
      jobs.push({ kind: "ideas", member: m.name, unit: `r${s.ideaRounds}` });
      taken.add(m.name);
    }
    // Each author's ideas of a round, checked by a critic on the other CLI; the user's own, apart.
    const unchecked = new Map<string, Idea[]>();
    for (const i of s.ideas.filter((x) => x.novelty === null)) {
      const unit = i.origin === "user" ? "user" : `r${i.round}-${i.by}`;
      unchecked.set(unit, [...(unchecked.get(unit) ?? []), i]);
    }
    for (const [unit, list] of unchecked) critic(unit, "novelty", list[0]!.origin === "user" ? pi.backend : cliOf(list[0]!.by));
    const ranked = rankable(s);
    if (ideasChecked(s, scouts.map((m) => m.name)) && ranked.length >= 2 && s.chosen === null) {
      const critics = ctx.members.filter((m) => m.role === "critic");
      const forward = s.rankings.find((r) => !r.reversed);
      const reverse = s.rankings.find((r) => r.reversed);
      const first = forward ? critics.find((c) => c.name === forward.by)! : critics[0]!;
      if (!forward && !taken.has(first.name) && !runningOn(ctx.running, "ranking", "forward")) {
        jobs.push({ kind: "ranking", member: first.name, unit: "forward" });
        taken.add(first.name);
      }
      const second = critics.find((c) => c.backend !== first.backend) ?? first;
      if (!reverse && !taken.has(second.name) && !runningOn(ctx.running, "ranking", "reverse")) {
        jobs.push({ kind: "ranking", member: second.name, unit: "reverse" });
        taken.add(second.name);
      }
      if (forward && reverse) {
        const pending = duelsNeeded(ranked.map((i) => i.id), s.rankings, s.duels, ctx.shortlist, ctx.maxDuels);
        for (const [a, b] of pending) {
          const unit = `${a}|${b}`;
          for (const by of [...new Set(s.rankings.map((r) => r.by))]) {
            if (s.duels.some((d) => d.by === by && d.pair.join("|") === unit) || taken.has(by) || ctx.running.has(researchJobKey({ kind: "duel", member: by, unit }))) continue;
            jobs.push({ kind: "duel", member: by, unit });
            taken.add(by);
          }
        }
      }
    }
  }
  if (s.phase === "PLAN") {
    for (const p of s.plans) {
      if (p.status !== "drafting") continue;
      if (p.versions.length > p.critiques.length) critic(p.idea, "critique", pi.backend);
      else if (!taken.has(pi.name) && !runningOn(ctx.running, "plan", p.idea)) {
        jobs.push({ kind: "plan", member: pi.name, unit: p.idea });
        taken.add(pi.name);
      }
    }
  }
  if (s.phase === "DOSSIER" && !s.sourcesRetried && !ctx.running.has(researchJobKey({ kind: "recheck" }))) jobs.push({ kind: "recheck" });
  return jobs;
}

/** The gap map is done: every gap checked, every unclear one surveyed again and checked again, the PI's statements judged. */
export function gapsDone(s: ResearchState): boolean {
  if (!s.gaps.length || s.gaps.some((g) => g.check === null)) return false;
  if (s.gaps.some((g) => g.check!.verdict === "unclear" && !(g.resurveyed && g.rechecked))) return false;
  if (s.topics.some((t) => t.status !== "surveyed")) return false;
  return unitClaims(s, "gaps").every((c) => c.check.status !== "unchecked");
}

/** The survey is done: every topic surveyed, every source looked up, every statement judged, no fix owed. */
export function surveyDone(s: ResearchState): boolean {
  if (!s.topics.length || s.topics.some((t) => t.status !== "surveyed")) return false;
  if (s.sources.some((x) => x.check.at === null)) return false;
  return s.topics.every((t) => topicClaims(s, t).every((c) => c.check.status !== "unchecked") && !toFix(s, t).length);
}
