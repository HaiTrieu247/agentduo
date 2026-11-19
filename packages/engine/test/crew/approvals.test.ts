import { describe, expect, it } from "vitest";
import type { ClarificationEntry, ClarificationRequest, ClarificationResponse } from "../../src/clarification/clarification.js";
import { ledgerOpen } from "../../src/clarification/clarification.js";
import { Approvals } from "../../src/crew/approvals.js";
import { EventBus, type ClarificationDecider, type DuoEvent } from "../../src/events.js";

const request = (id: string): ClarificationRequest => ({
  id, source: "team", callId: `call-${id}`, agent: "codex", teamRunId: "run", member: "pm", at: "2026-11-20T00:00:00.000Z",
  questions: [{ id: "decision", header: "Brief", question: "Approve?", multiSelect: false, options: [
    { id: "approve", label: "Approve", description: "" }, { id: "change", label: "Change", description: "" },
  ] }],
});

function setup(answer?: (r: ClarificationRequest) => Promise<ClarificationResponse>) {
  const bus = new EventBus();
  const events: DuoEvent[] = [];
  bus.on((e) => events.push(e));
  let wakes = 0;
  const decider: ClarificationDecider | undefined = answer ? { askClarification: ({ request: r }) => answer(r) } : undefined;
  const approvals = new Approvals({ bus, decider, wake: () => wakes++ });
  return { approvals, events, wakes: () => wakes };
}

describe("Approvals", () => {
  it("announces a request, sends it to the decider, and hands the answer back", async () => {
    let answered: ClarificationResponse | null = null;
    const { approvals, events, wakes } = setup(async () => ({ kind: "answered", answers: [{ questionId: "decision", optionIds: ["approve"], otherText: null }] }));
    approvals.listen(request("q1"), (r) => (answered = r));
    expect(events.map((e) => e.type)).toEqual(["clarification.requested"]);
    expect(approvals.open.has("q1")).toBe(true);
    expect(approvals.handled("q1")).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(answered).toEqual({ kind: "answered", answers: [{ questionId: "decision", optionIds: ["approve"], otherText: null }] });
    expect(approvals.open.has("q1")).toBe(false);
    expect(approvals.announced.has("q1")).toBe(true);
    expect(wakes()).toBe(1);
  });

  it("a deferred request is not handed back: it is put off in this process and its closing is told", async () => {
    let called = false;
    const { approvals, events } = setup(async () => ({ kind: "defer" }));
    approvals.listen(request("q1"), () => (called = true));
    await new Promise((r) => setTimeout(r, 0));
    expect(called).toBe(false);
    expect(approvals.deferred.has("q1")).toBe(true);
    expect(events.at(-1)).toEqual({ type: "clarification.closed", id: "q1", callId: "call-q1", status: "deferred" });
    expect(approvals.allDeferred(["q1"])).toBe(true);
  });

  it("a decider that fails puts the request off", async () => {
    const { approvals } = setup(async () => { throw new Error("gone"); });
    approvals.listen(request("q1"), () => undefined);
    await new Promise((r) => setTimeout(r, 0));
    expect(approvals.deferred.has("q1")).toBe(true);
    expect(approvals.open.has("q1")).toBe(false);
  });

  it("without a decider a request is only announced", () => {
    const { approvals, events } = setup();
    approvals.listen(request("q1"), () => undefined);
    expect(events.map((e) => e.type)).toEqual(["clarification.requested"]);
    expect(approvals.open.size).toBe(0);
    expect(approvals.handled("q1")).toBe(false);
  });

  it("allDeferred is false for nothing to wait on, and while one request is not put off", () => {
    const { approvals } = setup();
    expect(approvals.allDeferred([])).toBe(false);
    approvals.deferred.add("q1");
    expect(approvals.allDeferred(["q1", "q2"])).toBe(false);
  });

  it("pending gives back a ledger entry still waiting, as the request it was", () => {
    const ledger: ClarificationEntry[] = [];
    ledgerOpen(ledger, request("q1"));
    expect(Approvals.pending(ledger, "q1")).toEqual(request("q1"));
    expect(Approvals.pending(ledger, "q2")).toBeNull();
    ledger[0]!.status = "answered";
    expect(Approvals.pending(ledger, "q1")).toBeNull();
  });
});
