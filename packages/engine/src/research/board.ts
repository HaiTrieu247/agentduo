// What a research run can do next (pure): the jobs that can start now, given the state, who is busy and what runs, and
// the gates that end each phase. A critic is always chosen on another CLI than the author's when the team has one.
import type { ResearchMember } from "./config.js";
import type { Claim, Cli, ResearchState, Topic } from "./model.js";

export type ResearchJob =
  | { kind: "topics"; member: string }
  | { kind: "survey"; member: string; unit: string }
  | { kind: "fix"; member: string; unit: string }
  | { kind: "support"; member: string; unit: string }
  | { kind: "resolve" };

export interface BoardContext {
  members: readonly ResearchMember[];
  /** Members a running job keeps busy. */
  busy: ReadonlySet<string>;
  /** Keys of the running jobs (`researchJobKey`). */
  running: ReadonlySet<string>;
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
export const topicClaims = (s: ResearchState, t: Topic): Claim[] => s.claims.filter((c) => inForce(c) && c.in === `survey:${t.id}`);
/** Statements of a topic a critic has yet to judge (their sources looked up). */
export const toCheck = (s: ResearchState, t: Topic): Claim[] => topicClaims(s, t).filter((c) => c.check.status === "unchecked" && resolved(s, c));
/** Statements of a topic found unsupported whose author has not had its turn to fix them. */
export const toFix = (s: ResearchState, t: Topic): Claim[] => topicClaims(s, t).filter((c) => c.check.status === "unsupported" && !c.fixTurn);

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
  for (const t of s.topics) {
    if (t.status !== "open" || s.searchable[t.scout] === "no" || runningOn(ctx.running, "survey", t.id) || taken.has(t.scout)) continue;
    jobs.push({ kind: "survey", member: t.scout, unit: t.id });
    taken.add(t.scout);
  }
  for (const t of s.topics) {
    if (t.status !== "surveyed" || !toFix(s, t).length || runningOn(ctx.running, "fix", t.id) || taken.has(t.scout)) continue;
    jobs.push({ kind: "fix", member: t.scout, unit: t.id });
    taken.add(t.scout);
  }
  for (const t of s.topics) {
    if (!toCheck(s, t).length || runningOn(ctx.running, "support", t.id)) continue;
    const chosen = chooseCritic(ctx.members, cliOf(t.scout), taken);
    if (!chosen) continue;
    jobs.push({ kind: "support", member: chosen.critic.name, unit: t.id });
    taken.add(chosen.critic.name);
  }
  return jobs;
}

/** The survey is done: every topic surveyed, every source looked up, every statement judged, no fix owed. */
export function surveyDone(s: ResearchState): boolean {
  if (!s.topics.length || s.topics.some((t) => t.status !== "surveyed")) return false;
  if (s.sources.some((x) => x.check.at === null)) return false;
  return s.topics.every((t) => topicClaims(s, t).every((c) => c.check.status !== "unchecked") && !toFix(s, t).length);
}
