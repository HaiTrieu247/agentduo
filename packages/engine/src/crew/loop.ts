// The job loop a crew of agents runs on (team mode, research mode): the jobs running now, the members they keep busy, the
// failures of each job in this process, the wake-up that tells the loop something changed, and Esc / abort. What a job
// is, who it belongs to and what a failure means are the run's own (`JobHooks`).

/** Thrown by a job that was stopped (Esc, a budget reached): not a failure. */
export class Interrupted extends Error {}

export interface JobHooks<J> {
  /** The job's key: one job of a key runs at a time, and failures are counted by key. */
  key(job: J): string;
  /** The member the job keeps busy; null: agentduo's own step. */
  member(job: J): string | null;
  busy?(member: string, job: J): void;
  idle?(member: string): void;
  /** An error that ends the job without being a failure (and clears the job's earlier failures). */
  quiet?(error: unknown): boolean;
  /** The job failed; `count`: its failures in this process, this one included. */
  failed(job: J, member: string | null, error: Error, count: number): void;
}

export class JobLoop<J> {
  /** The jobs running now, by key. */
  readonly running = new Map<string, Promise<void>>();
  /** The members a running job keeps busy. */
  readonly busy = new Set<string>();
  private readonly failures = new Map<string, number>();
  private wakeUp: (() => void) | null = null;
  private woken = false;
  private stopRequested = false;
  private abortRequested = false;
  private controller = new AbortController();

  constructor(private readonly hooks: JobHooks<J>) {}

  /** What the running calls listen to: aborted by Esc and by abort. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  get stopping(): boolean {
    return this.stopRequested;
  }

  get aborting(): boolean {
    return this.abortRequested;
  }

  /** Esc: the running calls stop; a later run continues. */
  stop(): void {
    this.stopRequested = true;
    this.controller.abort();
    this.wake();
  }

  /** Ends the run for good. */
  abortRun(): void {
    this.abortRequested = true;
    this.stop();
  }

  /** After the run returned: a later run in this process starts with a fresh signal. */
  reset(): void {
    this.controller = new AbortController();
    this.stopRequested = false;
  }

  /** Aborts the running calls without asking for a stop (the run failed). */
  abortCalls(): void {
    this.controller.abort();
  }

  failuresOf(key: string): number {
    return this.failures.get(key) ?? 0;
  }

  /** Forgets the failures of the jobs whose key `matches` (they may run again). */
  forgetFailures(matches: (key: string) => boolean): void {
    for (const key of [...this.failures.keys()]) if (matches(key)) this.failures.delete(key);
  }

  wake(): void {
    this.woken = true;
    this.wakeUp?.();
  }

  /** Resolves at the next wake, or at once when one came since the last. */
  nextWake(): Promise<void> {
    if (this.woken) {
      this.woken = false;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.wakeUp = () => {
        this.wakeUp = null;
        this.woken = false;
        resolve();
      };
    });
  }

  /** Every running job, finished. */
  async settle(): Promise<void> {
    await Promise.allSettled([...this.running.values()]);
  }

  /** Starts `work` as `job`, unless a job of its key is running; its end wakes the loop. */
  start(job: J, work: () => Promise<void>): void {
    const key = this.hooks.key(job);
    if (this.running.has(key)) return;
    const member = this.hooks.member(job);
    if (member) {
      this.busy.add(member);
      this.hooks.busy?.(member, job);
    }
    const p = (async () => {
      try {
        await work();
        this.failures.delete(key);
      } catch (e) {
        if (this.hooks.quiet?.(e)) {
          this.failures.delete(key);
          return;
        }
        if (e instanceof Interrupted) return;
        const n = (this.failures.get(key) ?? 0) + 1;
        this.failures.set(key, n);
        this.hooks.failed(job, member, e as Error, n);
      } finally {
        this.running.delete(key);
        if (member) {
          this.busy.delete(member);
          this.hooks.idle?.(member);
        }
        this.wake();
      }
    })();
    this.running.set(key, p);
  }
}
