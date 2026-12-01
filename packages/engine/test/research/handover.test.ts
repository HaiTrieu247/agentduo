import { describe, expect, it } from "vitest";
import { handoverGroup } from "../../src/research/experiments/stage.js";
import type { Batch, Experiment, ResearchState, RunSetup } from "../../src/research/model.js";

const setup = (handover: RunSetup["handover"], places: Record<string, readonly ["local" | "elsewhere", "local" | "elsewhere"]>): RunSetup => ({
  version: 1, local: { hardware: null, environment: "a venv", notes: null }, elsewhere: { kind: "server", how: "ssh", hardware: null },
  ideas: Object.entries(places).map(([idea, [pilot, full]]) => ({ idea, pilot, full, form: "scripts" })), handover, data: "public", max_run_minutes: null,
  max_compute_hours: null, notes: null,
});
const exp = (idea: string, step: Experiment["step"], batch: string | null = null) => ({ idea, step, batch }) as Experiment;
const batch = (id: string, idea: string, kind: Batch["kind"], decision: Batch["decision"] = null, heldUntil?: number): Batch =>
  ({ id, idea, kind, runs: [], by: "engineer-1", at: "", decision, decidedAt: null, ...(heldUntil !== undefined ? { heldUntil } : {}) });
const state = (u: RunSetup, experiments: Experiment[], batches: Batch[]) => ({ runSetups: [u], approvedRunSetup: 1, experiments, batches }) as unknown as ResearchState;
const notHeld = () => false;

describe("handing batches over together", () => {
  const both = { I1: ["elsewhere", "elsewhere"], I3: ["elsewhere", "elsewhere"] } as const;

  it("waits for every experiment that will still hand over a pilot, then asks for them at once", () => {
    const b1 = batch("B5", "I1", "pilot");
    // I3 is still at its evaluator check: I1's pilot waits for I3's.
    expect(handoverGroup(state(setup("together", both), [exp("I1", "code", "B5"), exp("I3", "eval", "B4")], [batch("B4", "I3", "eval"), b1]), b1, notHeld)).toBeNull();
    const b2 = batch("B6", "I3", "pilot");
    const s = state(setup("together", both), [exp("I1", "code", "B5"), exp("I3", "code", "B6")], [b1, b2]);
    expect(handoverGroup(s, b1, notHeld)?.map((b) => b.id)).toEqual(["B5", "B6"]);
    // One you wrote about waits for the advisor, and the others with it.
    expect(handoverGroup(s, b1, (b) => b.id === "B6")).toBeNull();
  });

  it("does not wait for an experiment that ended, runs its pilot here, or handed its pilot over already", () => {
    const b1 = batch("B5", "I1", "pilot");
    const ended = state(setup("together", both), [exp("I1", "code", "B5"), exp("I3", "done")], [b1]);
    expect(handoverGroup(ended, b1, notHeld)?.map((b) => b.id)).toEqual(["B5"]);
    const here = state(setup("together", { ...both, I3: ["local", "elsewhere"] }), [exp("I1", "code", "B5"), exp("I3", "eval", "B4")], [b1]);
    expect(handoverGroup(here, b1, notHeld)?.map((b) => b.id)).toEqual(["B5"]);
    const handed = state(setup("together", both), [exp("I1", "code", "B5"), exp("I3", "code", "B4")], [batch("B4", "I3", "pilot", "elsewhere"), b1]);
    expect(handoverGroup(handed, b1, notHeld)?.map((b) => b.id)).toEqual(["B5"]);
  });

  it("hands full batches over once every experiment's pilot is through; each on its own otherwise", () => {
    const f1 = batch("B7", "I1", "full");
    const s = state(setup("together", both), [exp("I1", "full", "B7"), exp("I3", "pilot_review", "B6")], [batch("B6", "I3", "pilot", "elsewhere"), f1]);
    expect(handoverGroup(s, f1, notHeld)).toBeNull();
    const each = state(setup("each", both), [exp("I1", "full", "B7"), exp("I3", "pilot_review", "B6")], [batch("B6", "I3", "pilot", "elsewhere"), f1]);
    expect(handoverGroup(each, f1, notHeld)?.map((b) => b.id)).toEqual(["B7"]);
    // An older setup has no hand-over: each.
    const older = setup(undefined, both);
    expect(handoverGroup(state(older, [exp("I1", "full", "B7"), exp("I3", "pilot_review", "B6")], [f1]), f1, notHeld)?.map((b) => b.id)).toEqual(["B7"]);
  });
});
