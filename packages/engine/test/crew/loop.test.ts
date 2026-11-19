import { describe, expect, it } from "vitest";
import { Interrupted, JobLoop } from "../../src/crew/loop.js";

type Job = { kind: string; member?: string };

function loop(extra: { quiet?: (e: unknown) => boolean } = {}) {
  const events: string[] = [];
  const failed: Array<{ key: string; member: string | null; message: string; count: number }> = [];
  const l = new JobLoop<Job>({
    key: (j) => `${j.kind}:${j.member ?? ""}`,
    member: (j) => j.member ?? null,
    busy: (m, j) => events.push(`busy ${m} ${j.kind}`),
    idle: (m) => events.push(`idle ${m}`),
    failed: (j, member, error, count) => failed.push({ key: `${j.kind}:${j.member ?? ""}`, member, message: error.message, count }),
    ...extra,
  });
  return { l, events, failed };
}

describe("JobLoop", () => {
  it("marks a member busy while its job runs, and idle after, then wakes the loop", async () => {
    const { l, events } = loop();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    l.start({ kind: "work", member: "dev-1" }, () => gate);
    expect(l.busy.has("dev-1")).toBe(true);
    expect(l.running.has("work:dev-1")).toBe(true);
    const woken = l.nextWake();
    release();
    await woken;
    expect(l.busy.has("dev-1")).toBe(false);
    expect(l.running.size).toBe(0);
    expect(events).toEqual(["busy dev-1 work", "idle dev-1"]);
  });

  it("never starts a job whose key is already running", async () => {
    const { l } = loop();
    let runs = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    l.start({ kind: "work", member: "dev-1" }, () => (runs++, gate));
    l.start({ kind: "work", member: "dev-1" }, () => (runs++, gate));
    release();
    await l.settle();
    expect(runs).toBe(1);
  });

  it("counts failures per job, tells each one, and forgets them once the job succeeds", async () => {
    const { l, failed } = loop();
    const job = { kind: "work", member: "dev-1" };
    l.start(job, async () => { throw new Error("boom"); });
    await l.settle();
    l.start(job, async () => { throw new Error("boom again"); });
    await l.settle();
    expect(failed).toEqual([
      { key: "work:dev-1", member: "dev-1", message: "boom", count: 1 },
      { key: "work:dev-1", member: "dev-1", message: "boom again", count: 2 },
    ]);
    expect(l.failuresOf("work:dev-1")).toBe(2);
    l.start(job, async () => undefined);
    await l.settle();
    expect(l.failuresOf("work:dev-1")).toBe(0);
  });

  it("does not count an interrupted job, nor one the hooks call quiet, and a quiet one clears earlier failures", async () => {
    class Held extends Error {}
    const { l, failed } = loop({ quiet: (e) => e instanceof Held });
    const job = { kind: "work", member: "dev-1" };
    l.start(job, async () => { throw new Interrupted(); });
    await l.settle();
    expect(l.failuresOf("work:dev-1")).toBe(0);
    l.start(job, async () => { throw new Error("boom"); });
    await l.settle();
    l.start(job, async () => { throw new Held(); });
    await l.settle();
    expect(failed.map((f) => f.count)).toEqual([1]);
    expect(l.failuresOf("work:dev-1")).toBe(0);
  });

  it("a wake before the loop waits is not lost", async () => {
    const { l } = loop();
    l.wake();
    await l.nextWake();
    let resolved = false;
    void l.nextWake().then(() => (resolved = true));
    await Promise.resolve();
    expect(resolved).toBe(false);
    l.wake();
    await Promise.resolve();
    expect(resolved).toBe(true);
  });

  it("stop aborts the signal and wakes the loop; reset gives a fresh signal", async () => {
    const { l } = loop();
    const signal = l.signal;
    const woken = l.nextWake();
    l.stop();
    await woken;
    expect(signal.aborted).toBe(true);
    expect(l.stopping).toBe(true);
    expect(l.aborting).toBe(false);
    l.reset();
    expect(l.signal.aborted).toBe(false);
    expect(l.stopping).toBe(false);
  });

  it("abort is a stop that ends the run for good", () => {
    const { l } = loop();
    l.abortRun();
    expect(l.aborting).toBe(true);
    expect(l.stopping).toBe(true);
    expect(l.signal.aborted).toBe(true);
  });

  it("a job without a member runs without marking anyone busy", async () => {
    const { l, events } = loop();
    l.start({ kind: "merge" }, async () => undefined);
    expect(l.busy.size).toBe(0);
    await l.settle();
    expect(events).toEqual([]);
  });
});
