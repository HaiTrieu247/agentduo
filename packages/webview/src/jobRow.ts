// A research run's member call (a job) as its row in the chat shows it: the line its folded row shows, the facts it
// opens to, and which rows the reader opened (the page draws a row anew each time its job changes, so a row's open state
// is the page's to keep, not the element's).
import type { TimelineItem } from "@agentduo/host/viewState";
import { duration, jobSeconds } from "@agentduo/engine/research/jobs";
import type { ResearchJobRecord } from "@agentduo/engine/research/model";
import { formatClock } from "@agentduo/engine/format";
import { modelName } from "@agentduo/engine/chat/commands";
import { cliTokensText } from "@agentduo/engine/cli-usage";

export type JobItem = Extract<TimelineItem, { kind: "job" }>;

/** How a job stands: a running one on its second attempt or later is retrying. */
export type JobTone = "running" | "retrying" | "done" | "failed" | "stopped";

export const jobTone = (job: ResearchJobRecord): JobTone => (job.state === "running" && job.attempt > 1 ? "retrying" : job.state);

const CLI_NAMES: Record<ResearchJobRecord["cli"], string> = { claude: "Claude Code", codex: "Codex" };

/** The state as a word, with the attempt when there was more than one. */
export function jobStateText(job: ResearchJobRecord): string {
  const tone = jobTone(job);
  const of = job.maxAttempts ? ` of ${job.maxAttempts}` : "";
  if (tone === "retrying") return `retrying (attempt ${job.attempt}${of})`;
  if (tone === "running") return "running";
  if (tone === "done") return job.attempt > 1 ? `done (attempt ${job.attempt})` : "done";
  return job.attempt > 1 ? `${tone} (after ${job.attempt} attempts)` : tone;
}

/** Its tokens (and cost), named by its CLI: "Codex 2k tok", "Claude 3k tok ($0.04)". */
const usage = (job: ResearchJobRecord, tokens: number | null): string =>
  cliTokensText(job.cli, job.costUsd, job.state === "running" ? tokens ?? job.tokens : job.tokens);

/** What the folded row says after the member and the title: its state, how long, and what came of it (or why it failed). */
export function jobMeta(item: JobItem, now: number): string {
  const j = item.job;
  const time = j.state === "running" ? formatClock(jobSeconds(j, now)) : duration(jobSeconds(j, now));
  return [jobStateText(j), time, usage(j, item.tokens), j.state === "done" ? j.result : j.error].filter(Boolean).join(" · ");
}

/** Seconds since the job last showed output (null: it has not, or it ended). */
export const quietFor = (item: JobItem, now: number): number | null =>
  item.job.state === "running" && item.lastAt !== null ? Math.max(0, (now - item.lastAt) / 1000) : null;

const clockTime = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
};

/** What the open row lists, label by value. */
export function jobFacts(item: JobItem, now: number): Array<[string, string]> {
  const j = item.job;
  const facts: Array<[string, string]> = [
    ["Member", j.member],
    ["Runs on", `${CLI_NAMES[j.cli]}${j.model ? ` · ${modelName(j.model)}` : " · its default model"}`],
    ["State", jobStateText(j)],
    ["Started", clockTime(j.startedAt)],
    [j.state === "running" ? "Running for" : "Took", duration(jobSeconds(j, now))],
  ];
  const quiet = quietFor(item, now);
  if (quiet !== null) facts.push(["Last output", `${duration(quiet)} ago`]);
  if (j.retries.length) facts.push(["Attempts", j.retries.map((r) => `${r.attempt}: ${r.reason}`).join("\n")]);
  if (j.searches || j.fetches || j.reads) facts.push(["Looked at", [`${j.searches} search(es)`, `${j.fetches} page(s) fetched`, `${j.reads} file(s) read`].join(" · ")]);
  const used = usage(j, item.tokens);
  if (used) facts.push(["Usage", used]);
  if (j.result) facts.push(["Result", j.result]);
  if (j.error) facts.push([j.state === "stopped" ? "Stopped" : "Error", j.error]);
  facts.push(["Logs", `${j.id}.a*`]);
  return facts;
}

/** The rows the reader opened, by job id, kept while their jobs are shown. */
export class JobFolds {
  private readonly open = new Set<string>();

  isOpen(id: string): boolean {
    return this.open.has(id);
  }

  set(id: string, open: boolean): void {
    if (open) this.open.add(id);
    else this.open.delete(id);
  }

  /** Forgets the rows no longer shown. */
  keep(ids: Iterable<string>): void {
    const shown = new Set(ids);
    for (const id of [...this.open]) if (!shown.has(id)) this.open.delete(id);
  }
}

/** The row of the job `member` runs now (the last one, if it ran several), for the research card's buttons. */
export function runningJobOf(timeline: readonly TimelineItem[], member: string): JobItem | null {
  for (let i = timeline.length - 1; i >= 0; i--) {
    const item = timeline[i]!;
    if (item.kind === "job" && item.job.member === member) return item.job.state === "running" ? item : null;
  }
  return null;
}
