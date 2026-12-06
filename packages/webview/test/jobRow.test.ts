// A research job's row: the line it shows folded, the facts it opens to, the rows the reader keeps open, and which row a
// member at work in the research card opens.
import { describe, expect, it } from "vitest";
import type { ResearchJobRecord } from "@agentduo/engine/research/model";
import { JobFolds, jobFacts, jobMeta, jobStateText, jobTone, quietFor, runningJobOf, type JobItem } from "../src/jobRow.js";

const START = Date.parse("2026-11-25T12:00:00.000Z");
const job = (over: Partial<ResearchJobRecord> = {}): ResearchJobRecord => ({
  id: "047-plan-pi-I1", kind: "plan", member: "pi", cli: "claude", model: "opus", unit: "I1", title: "Plan I1, version 2: Reset the sampler on drift",
  state: "running", startedAt: new Date(START).toISOString(), endedAt: null, attempt: 1, maxAttempts: 3, retries: [], error: null, result: null,
  tokens: 0, costUsd: null, searches: 0, fetches: 0, reads: 0, ...over,
});
const item = (j: ResearchJobRecord, over: Partial<JobItem> = {}): JobItem => ({ id: "job-1", kind: "job", job: j, activities: [], dropped: 0, lastAt: null, tokens: null, ...over });

describe("a research job's row", () => {
  it("says how the job stands: running, retrying on a later attempt, done, failed or stopped", () => {
    expect(jobStateText(job())).toBe("running");
    expect(jobTone(job({ attempt: 2 }))).toBe("retrying");
    expect(jobStateText(job({ attempt: 2 }))).toBe("retrying (attempt 2 of 3)");
    expect(jobStateText(job({ state: "done" }))).toBe("done");
    expect(jobStateText(job({ state: "failed", attempt: 3 }))).toBe("failed (after 3 attempts)");
    expect(jobStateText(job({ state: "stopped" }))).toBe("stopped");
  });

  it("folded, shows the state, the time, the usage and what came of it, or why it failed", () => {
    expect(jobMeta(item(job(), { tokens: 2400 }), START + 75_000)).toBe("running · 1:15 · Claude 2k tok");
    const done = job({ state: "done", endedAt: new Date(START + 180_000).toISOString(), result: "a revised plan, answering 3 issues", tokens: 9000, costUsd: 0.42 });
    expect(jobMeta(item(done), START + 999_000)).toBe("done · 3 min · Claude 9k tok ($0.42) · a revised plan, answering 3 issues");
    const failed = job({ state: "failed", attempt: 3, endedAt: new Date(START + 5_400_000).toISOString(), error: "the agent timed out after 1800 s" });
    expect(jobMeta(item(failed), START)).toBe("failed (after 3 attempts) · 1 h 30 min · the agent timed out after 1800 s");
  });

  it("opens to who ran it on which CLI and model, its times, its attempts and why, what it looked at, and where its logs are", () => {
    const j = job({ attempt: 2, retries: [{ attempt: 2, reason: "the agent timed out after 1800 s" }], searches: 3, fetches: 1, reads: 0 });
    const facts = Object.fromEntries(jobFacts(item(j, { lastAt: START + 60_000 }), START + 600_000));
    expect(facts).toMatchObject({
      Member: "pi", "Runs on": "Claude Code · Newest Opus (opus)", State: "retrying (attempt 2 of 3)", "Running for": "10 min", "Last output": "9 min ago",
      Attempts: "2: the agent timed out after 1800 s", "Looked at": "3 search(es) · 1 page(s) fetched · 0 file(s) read", Logs: "047-plan-pi-I1.a*",
    });
    expect(Object.fromEntries(jobFacts(item(job({ cli: "codex", model: null })), START))["Runs on"]).toBe("Codex · its default model");
    // The model the call ran on, with its version.
    expect(Object.fromEntries(jobFacts(item(job({ model: "claude-fable-5-1" })), START))["Runs on"]).toBe("Claude Code · Fable 5.1");
    // An ended job has no "last output" any more.
    expect(quietFor(item(job({ state: "done" }), { lastAt: START }), START + 1000)).toBeNull();
  });

  it("keeps the rows the reader opened while their jobs are shown", () => {
    const folds = new JobFolds();
    folds.set("a", true);
    folds.set("b", true);
    folds.set("b", false);
    expect([folds.isOpen("a"), folds.isOpen("b")]).toEqual([true, false]);
    folds.keep(["b"]);
    expect(folds.isOpen("a")).toBe(false);
  });

  it("a member at work opens the row of the job it runs now, never an ended one", () => {
    const earlier = item(job({ id: "001", state: "done" }), { id: "job-1" });
    const now = item(job({ id: "002" }), { id: "job-2" });
    expect(runningJobOf([earlier, now], "pi")?.id).toBe("job-2");
    expect(runningJobOf([earlier], "pi")).toBeNull();
    expect(runningJobOf([now], "scout-1")).toBeNull();
  });
});
