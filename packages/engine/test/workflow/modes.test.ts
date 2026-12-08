import { describe, expect, it } from "vitest";
import { defaultConfig } from "../../src/config/config.js";
import {
  applyLimits, approvesPlan, chooseMode, decideMode, effortFor, modeChangeLines, modeLimits, modeOf, modeRecord, modeText, newMode, planChecked,
  POLICIES, proposalOwed, raiseMode, reviewNeeded, reviewsOnGateFailure, startLimits, THRESHOLDS, unplannedFiles, verifiable,
} from "../../src/workflow/modes.js";
import { newState, type RunState } from "../../src/workflow/state.js";
import { plan } from "../helpers/builders.js";
import { CHECK_GATE } from "../helpers/config.js";

const step = (i: number, files: string[]) => ({ id: `S${i}`, description: "d", files });
/** A plan of `n` steps, each on its own file, naming `risks`. */
const sized = (n: number, risks: string[] = []) => plan("P", { steps: Array.from({ length: n }, (_, i) => step(i + 1, [`src/f${i}.ts`])), risk_areas: risks });
const gated = () => {
  const cfg = defaultConfig();
  cfg.gates = [CHECK_GATE];
  return cfg;
};
const run = (choice: "auto" | "fast" | "balanced" | "deep" = "auto"): RunState => {
  const st = newState("r", "t", { planVersions: 2, fixRounds: 2 });
  st.mode = newMode(choice);
  return st;
};

describe("modes: choosing one from the first plan", () => {
  it("goes deep on a deep risk area or a large plan, fast on a small verifiable one, balanced otherwise", () => {
    expect(chooseMode(sized(1, ["security"]), { verifiable: true })).toEqual({ mode: "deep", reason: "the plan names the risk area(s) security" });
    expect(chooseMode(sized(THRESHOLDS.deep.steps + 1), { verifiable: true })).toEqual({ mode: "deep", reason: "the plan has 16 steps (more than 15)" });
    const wide = plan("P", { steps: [step(1, Array.from({ length: 31 }, (_, i) => `src/f${i}.ts`))], risk_areas: [] });
    expect(chooseMode(wide, { verifiable: true })).toEqual({ mode: "deep", reason: "the plan changes 31 files (more than 30)" });
    expect(chooseMode(sized(2, ["cross_module", "concurrency"]), { verifiable: true }))
      .toEqual({ mode: "balanced", reason: "the plan names the risk area(s) cross_module, concurrency" });
    expect(chooseMode(sized(7), { verifiable: true })).toEqual({ mode: "balanced", reason: "the plan is not small (7 step(s), 7 file(s))" });
    expect(chooseMode(sized(3), { verifiable: false }))
      .toEqual({ mode: "balanced", reason: "the plan is small (3 step(s), 3 file(s)), but no required quality gate can verify it" });
    expect(chooseMode(sized(6), { verifiable: true }))
      .toEqual({ mode: "fast", reason: "the plan is small (6 step(s), 6 file(s)), names no risk area, and required quality gates verify it" });
    // Files count once however many steps name them, and in any spelling of the same path; unknown risk areas count for nothing.
    const same = plan("P", { steps: [step(1, ["src/a.ts", "./src/a.ts"]), step(2, ["src\\a.ts"])], risk_areas: ["vibes"] });
    expect(chooseMode(same, { verifiable: true }).mode).toBe("fast");
  });

  it("counts the code as verifiable only with a required gate and require_tests_pass on", () => {
    const cfg = gated();
    expect(verifiable(cfg)).toBe(true);
    cfg.quality_gates.require_tests_pass = false;
    expect(verifiable(cfg)).toBe(false);
    cfg.quality_gates.require_tests_pass = true;
    cfg.gates = [{ ...CHECK_GATE, required: false }];
    expect(verifiable(cfg)).toBe(false);
    expect(verifiable(defaultConfig())).toBe(false);
  });

  it("decides an auto run once, with the chosen mode's limits, and leaves a mode you chose as it is", () => {
    const cfg = gated();
    const st = run("auto");
    expect([modeOf(st), modeText(st.mode)]).toEqual(["balanced", "auto (not chosen yet)"]);
    expect(decideMode(st, cfg, sized(1))).toMatchObject({ mode: "fast" });
    expect(st.mode).toMatchObject({ choice: "auto", name: "fast", initial: "fast", decided: true });
    expect(st.limits).toEqual({ planningRounds: 1, reviewRounds: 1 });
    expect(modeText(st.mode)).toBe("fast (auto)");
    expect(decideMode(st, cfg, sized(1, ["security"]))).toBeNull();
    const chosen = run("balanced");
    expect(decideMode(chosen, cfg, sized(1, ["security"]))).toBeNull();
    expect([modeOf(chosen), modeText(chosen.mode)]).toEqual(["balanced", "balanced"]);
  });

  it("starts a run with its mode's limits, balanced's while auto waits for the plan, and the config's numbers over the defaults", () => {
    const cfg = defaultConfig();
    expect(startLimits(cfg)).toEqual({ planVersions: 2, fixRounds: 2 });
    cfg.pipeline.mode = "deep";
    expect(startLimits(cfg)).toEqual({ planVersions: 3, fixRounds: 3 });
    cfg.pipeline.modes.deep = { plan_versions: 5, fix_rounds: 4 };
    expect(startLimits(cfg)).toEqual({ planVersions: 5, fixRounds: 4 });
    // An older run's config without the modes: the defaults.
    const older = { ...defaultConfig(), pipeline: undefined } as unknown as ReturnType<typeof defaultConfig>;
    expect(modeLimits(older, "fast")).toEqual({ plan_versions: 1, fix_rounds: 1 });
  });

  it("reads an older run's profile as its mode", () => {
    const st = newState("r", "t", { planVersions: 2, fixRounds: 2 });
    expect(modeRecord(st)).toMatchObject({ name: "balanced", decided: true });
    st.profile = { initial: "lightweight", name: "standard", changes: [] };
    expect(modeRecord(st)).toMatchObject({ choice: "fast", initial: "fast", name: "balanced" });
    st.profile = { initial: "thorough", name: "thorough", changes: [] };
    expect(modeOf(st)).toBe("deep");
  });
});

describe("modes: raising one", () => {
  it("goes up a level, or to the mode asked, keeps the more generous limits, records why, and never goes down", () => {
    const cfg = defaultConfig();
    const st = run("fast");
    applyLimits(st, cfg, "fast", { initial: true });
    st.limits.reviewRounds = 4; // raised by your decision
    const at = { phase: "IMPLEMENT" as const, round: 2, at: "now" };
    expect(raiseMode(st, cfg, { signal: "unplanned_files", reason: "round 2 changed 3 file(s)", ...at })).toMatchObject({ from: "fast", to: "balanced" });
    expect(st.limits).toEqual({ planningRounds: 2, reviewRounds: 4 });
    expect(raiseMode(st, cfg, { signal: "plan", reason: "it names data", ...at, to: "balanced" })).toBeNull();
    expect(raiseMode(st, cfg, { signal: "critical_finding", reason: "F1", ...at, phase: "CODE_REVIEW" })).toMatchObject({ from: "balanced", to: "deep" });
    expect(raiseMode(st, cfg, { signal: "critical_finding", reason: "F2", ...at })).toBeNull();
    expect(st.mode).toMatchObject({ choice: "fast", initial: "fast", name: "deep" });
    expect(st.limits).toEqual({ planningRounds: 3, reviewRounds: 4 });
    expect(modeText(st.mode)).toBe("deep (from fast)");
    expect(modeChangeLines(st.mode)).toEqual([
      "fast → balanced at IMPLEMENT round 2 (unplanned_files): round 2 changed 3 file(s)", "balanced → deep at CODE_REVIEW round 2 (critical_finding): F1",
    ]);
    expect(Object.values(POLICIES).map((p) => p.raisesTo)).toEqual(["balanced", "deep", null]);
  });

  it("names the files an implementation changed outside every file and folder the plan names", () => {
    const p = plan("P", { steps: [{ id: "S1", description: "d", files: ["app.txt", "src/lib/"] }] });
    const changes: Array<[string, string]> = [["M", "app.txt"], ["A", "src/lib/x.ts"], ["A", "src/other.ts"], ["D", "README.md"]];
    expect(unplannedFiles(p, changes, "/repo")).toEqual(["src/other.ts", "README.md"]);
    // A plan that names no file gives nothing to compare with.
    expect(unplannedFiles(plan("P", { steps: [step(1, [])] }), changes, "/repo")).toEqual([]);
  });
});

describe("modes: what each one runs", () => {
  it("checks the plan never in fast, when it names a risk area in balanced, always in deep, and asks the verifier's own plan in deep only", () => {
    for (const [mode, plain, risky] of [["fast", false, false], ["balanced", false, true], ["deep", true, true]] as const) {
      const st = run(mode);
      expect([planChecked(st, sized(1)), planChecked(st, sized(1, ["concurrency"]))], mode).toEqual([plain, risky]);
      expect(proposalOwed(st), mode).toBe(mode === "deep");
      st.proposal = { version: 1, hash: "h", merged: false };
      expect(proposalOwed(st), mode).toBe(false);
    }
  });

  it("stops for your plan approval in deep by default, always or never as you set it", () => {
    const cfg = defaultConfig();
    expect([approvesPlan(run("balanced"), cfg), approvesPlan(run("deep"), cfg)]).toEqual([false, true]);
    cfg.pipeline.plan_approval = "always";
    expect(approvesPlan(run("fast"), cfg)).toBe(true);
    cfg.pipeline.plan_approval = "never";
    expect(approvesPlan(run("deep"), cfg)).toBe(false);
  });

  it("reviews fast code only when it is needed, other modes' always, and security or data in every mode", () => {
    const cfg = gated();
    const st = run("fast");
    st.implRound = 1;
    expect(reviewNeeded(st, cfg, sized(1))).toBeNull();
    expect(reviewNeeded(st, cfg, sized(1, ["concurrency"]))).toBe("the plan names the risk area(s) concurrency");
    expect(reviewNeeded(st, cfg, sized(1, ["data", "security"]))).toBe("the plan names data, security");
    st.implRound = 2;
    expect(reviewNeeded(st, cfg, sized(1))).toBe("the code took more than one implementation round");
    st.implRound = 1;
    expect(reviewNeeded(st, defaultConfig(), sized(1))).toBe("no required quality gate verifies the code");
    expect(reviewNeeded(run("balanced"), cfg, sized(1))).toBe("the mode reviews every implementation");
    expect([reviewsOnGateFailure(run("balanced"), cfg), reviewsOnGateFailure(run("deep"), cfg)]).toEqual([false, true]);
    cfg.quality_gates.review_on_gate_failure = true;
    expect(reviewsOnGateFailure(run("fast"), cfg)).toBe(true);
  });

  it("gives each step its mode's effort, one level up once the agents switched, never above high", () => {
    const fast = run("fast");
    expect([effortFor(fast, "planner"), effortFor(fast, "implementer")]).toEqual(["low", "medium"]);
    fast.swap = { round: 2, reason: "stalled", at: "now" };
    expect([effortFor(fast, "planner"), effortFor(fast, "implementer")]).toEqual(["medium", "high"]);
    const deep = run("deep");
    deep.swap = { round: 2, reason: "stalled", at: "now" };
    expect(effortFor(deep, "code_reviewer")).toBe("high");
  });
});
