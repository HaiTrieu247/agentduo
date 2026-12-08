// What the pipeline's runs cost and how they ended, by mode: the numbers to compare the modes with each other, and the
// pipeline before and after a change (`duo stats`). Pure: it reads the runs' saved states, nothing else.
import { MODES, type ModeName } from "../config/config.js";
import { runMetrics, type RunMetrics } from "./render.js";
import type { RunState } from "./state.js";

export interface ModeStats {
  /** The mode the runs ended in (a run's mode only goes up), or every run. */
  mode: ModeName | "all";
  runs: number;
  /** Runs that ended DONE. */
  done: number;
  aborted: number;
  /** Runs not over: waiting for you, interrupted, or still running. */
  open: number;
  agentCallsPerRun: number;
  tokensPerRun: number;
  /** Minutes of work (waits for you left out) of the runs that ended DONE, the median and the 95th percentile; null with none. */
  minutes: { p50: number; p95: number } | null;
  /** Of the runs a review looked at, those whose first review approved the code as first built; null: none was reviewed. */
  firstPassRate: number | null;
  /** Runs that took at least one fix round after a review. */
  fixRate: number | null;
  /** Decisions asked of you, per run. */
  decisionsPerRun: number;
  /** DONE runs whose final verification found the gates passed on the final code and the approving review on it. */
  verifiedRate: number | null;
  /** The cost the CLIs reported over every run, per run that ended DONE; null with none DONE. */
  costPerDone: number | null;
  /** Calls whose CLI reports no cost (Codex): `costPerDone` leaves them out. */
  unpricedCalls: number;
  /** Runs whose mode went up, and runs that switched their builder and verifier. */
  raised: number;
  swapped: number;
}

/** The value at `q` (0–1) of sorted `values`, by nearest rank. */
function percentile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))]!;
}

const rate = (part: number, whole: number): number | null => (whole ? part / whole : null);
const round = (n: number, digits = 1): number => Math.round(n * 10 ** digits) / 10 ** digits;

function summarize(mode: ModeStats["mode"], list: RunMetrics[]): ModeStats {
  const done = list.filter((m) => m.outcome === "DONE");
  const aborted = list.filter((m) => m.outcome === "ABORTED").length;
  const reviewed = list.filter((m) => m.firstPassReview !== null);
  const minutes = done.map((m) => m.workMinutes).sort((a, b) => a - b);
  const cost = list.reduce((sum, m) => sum + m.costUsd, 0);
  const per = (f: (m: RunMetrics) => number) => (list.length ? round(list.reduce((sum, m) => sum + f(m), 0) / list.length) : 0);
  return {
    mode, runs: list.length, done: done.length, aborted, open: list.length - done.length - aborted,
    agentCallsPerRun: per((m) => m.agentCalls), tokensPerRun: Math.round(per((m) => m.tokens)),
    minutes: minutes.length ? { p50: percentile(minutes, 0.5), p95: percentile(minutes, 0.95) } : null,
    firstPassRate: rate(reviewed.filter((m) => m.firstPassReview).length, reviewed.length),
    fixRate: rate(list.filter((m) => m.fixRounds > 0).length, list.length),
    decisionsPerRun: per((m) => m.decisions),
    verifiedRate: rate(done.filter((m) => m.verification === "verified").length, done.length),
    costPerDone: done.length ? round(cost / done.length, 4) : null,
    unpricedCalls: list.reduce((sum, m) => sum + m.unpricedCalls, 0),
    raised: list.filter((m) => m.mode.changes.length > 0).length, swapped: list.filter((m) => m.swapped).length,
  };
}

/** Each mode the runs ended in (in MODES order, only those with runs), then every run together. */
export function runStats(states: readonly RunState[]): ModeStats[] {
  const metrics = states.map((st) => runMetrics(st));
  const byMode = MODES.map((mode) => summarize(mode, metrics.filter((m) => m.mode.final === mode))).filter((s) => s.runs > 0);
  return [...byMode, summarize("all", metrics)];
}

const pct = (r: number | null): string => (r === null ? "–" : `${Math.round(r * 100)}%`);
const num = (n: number): string => (n >= 10_000 ? `${Math.round(n / 1000)}k` : String(n));

/** `duo stats`'s table: a row per mode and one for every run, then what the numbers leave out. */
export function statsLines(stats: readonly ModeStats[]): string[] {
  const header = ["mode", "runs", "done", "open", "calls/run", "tokens/run", "P50 min", "P95 min", "first pass", "fixed", "decisions/run", "verified", "cost/done"];
  const rows = stats.map((s) => [
    s.mode, String(s.runs), String(s.done), String(s.open), String(s.agentCallsPerRun), num(s.tokensPerRun),
    s.minutes ? String(s.minutes.p50) : "–", s.minutes ? String(s.minutes.p95) : "–", pct(s.firstPassRate), pct(s.fixRate), String(s.decisionsPerRun),
    pct(s.verifiedRate), s.costPerDone === null ? "–" : `$${s.costPerDone.toFixed(2)}`,
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: string[]) => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join("  ").trimEnd();
  const all = stats.at(-1);
  const notes = [
    "first pass: of the runs a review looked at, those whose first review approved; fixed: runs that took a fix round after a review.",
    "verified: DONE runs whose final code passed the gates and was approved by the review. Minutes are work time, waits for you left out.",
  ];
  if (all?.unpricedCalls) notes.push(`cost/done counts the cost the CLIs reported: ${all.unpricedCalls} Codex call(s) reported none.`);
  if (all?.raised || all?.swapped) notes.push(`${all.raised} run(s) raised their mode (counted in the mode they ended in); ${all.swapped} switched builder and verifier.`);
  return [line(header), ...rows.map(line), "", ...notes];
}
