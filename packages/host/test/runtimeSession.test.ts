import { describe, expect, it } from "vitest";
import { pipelineOf } from "../src/runtimeSession.js";
import { defaultConfig, type ConfigData } from "@agentduo/engine/config/config";

const phases = (cfg: ConfigData) => pipelineOf(cfg).map((p) => p.phase);

describe("extension: the pipeline a config sets up", () => {
  it("shows the steps each mode runs, with who plays them", () => {
    const cfg = defaultConfig();
    // auto: the plan check, which balanced and deep run; the first plan decides.
    expect(phases(cfg)).toEqual(["PLAN", "PLAN_REVIEW", "IMPLEMENT", "CODE_REVIEW"]);
    expect(pipelineOf(cfg).map((p) => [p.role, p.agent])).toEqual([["planner", "claude"], ["plan_reviewer", "codex"], ["implementer", "claude"], ["code_reviewer", "codex"]]);
    cfg.pipeline.mode = "fast";
    expect(phases(cfg)).toEqual(["PLAN", "IMPLEMENT", "CODE_REVIEW"]);
    cfg.pipeline.mode = "deep";
    expect(phases(cfg)).toEqual(["PLAN", "PLAN_PROPOSAL", "PLAN_REVIEW", "IMPLEMENT", "CODE_REVIEW"]);
    cfg.gates = [{ name: "tests", command: "npm test", required: true }];
    expect(phases(cfg)).toEqual(["PLAN", "PLAN_PROPOSAL", "PLAN_REVIEW", "IMPLEMENT", "VERIFY", "CODE_REVIEW"]);
    // A config with no pipeline section: auto.
    const older = { ...defaultConfig(), pipeline: undefined } as unknown as ConfigData;
    expect(phases(older)).toEqual(["PLAN", "PLAN_REVIEW", "IMPLEMENT", "CODE_REVIEW"]);
  });
});
