// What a crew run asks the user (approvals, the PM's or advisor's questions) goes through the decider (the chat's broker):
// announced to the screens, sent once per process, put off when the decider defers it or cannot be reached. The request
// itself (its id, its owner) is the run's.
import type { ClarificationAnswer, ClarificationEntry, ClarificationRequest, ClarificationResponse } from "../clarification/clarification.js";
import type { ClarificationDecider, EventBus } from "../events.js";

export class Approvals {
  /** Requests open with the decider now, by id. */
  readonly open = new Set<string>();
  /** Requests the decider put off in this process: asked again only by a later run. */
  readonly deferred = new Set<string>();
  /** Requests shown (or offered to nobody) in this process. */
  readonly announced = new Set<string>();

  /**
   * `auto`: who answers a request instead of the user, when it does (a research run's autopilot): its answers, "dismiss",
   * or null to ask the user. Such a request is never shown; its answer arrives as the decider's would, a moment later.
   */
  constructor(private readonly o: {
    bus: EventBus; decider?: ClarificationDecider; wake: () => void; auto?: (request: ClarificationRequest) => ClarificationAnswer[] | "dismiss" | null;
  }) {}

  /** A request of `ledger` still waiting for its answer, as the request it was; null when there is none. */
  static pending(ledger: readonly ClarificationEntry[], id: string): ClarificationRequest | null {
    const entry = ledger.find((c) => c.id === id && c.status === "pending");
    if (!entry) return null;
    const { seq: _seq, status: _status, answers: _answers, closedAt: _closedAt, settled: _settled, ...request } = entry;
    return request;
  }

  /** Open with the decider, or put off, in this process. */
  handled(id: string): boolean {
    return this.open.has(id) || this.deferred.has(id);
  }

  /** There is something to wait on, and every one of it was put off. */
  allDeferred(ids: readonly string[]): boolean {
    return ids.length > 0 && ids.every((id) => this.deferred.has(id));
  }

  /** Announces `request` and sends it to the decider (when there is one); an answer goes to `done` and wakes the loop. */
  listen(request: ClarificationRequest, done: (response: ClarificationResponse) => void): void {
    this.announced.add(request.id);
    const auto = this.o.auto?.(request) ?? null;
    if (auto) {
      this.open.add(request.id);
      queueMicrotask(() => {
        this.open.delete(request.id);
        done(auto === "dismiss" ? { kind: "cancelled" } : { kind: "answered", answers: auto });
        this.o.wake();
      });
      return;
    }
    this.o.bus.emit({ type: "clarification.requested", request });
    if (!this.o.decider) return;
    this.open.add(request.id);
    this.o.decider.askClarification({ request }).then((response) => {
      this.open.delete(request.id);
      if (response.kind === "defer") {
        this.deferred.add(request.id);
        this.o.bus.emit({ type: "clarification.closed", id: request.id, callId: request.callId, status: "deferred" });
      } else done(response);
      this.o.wake();
    }, () => {
      this.open.delete(request.id);
      this.deferred.add(request.id);
      this.o.wake();
    });
  }
}
