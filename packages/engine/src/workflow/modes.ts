import type { Phase } from "../events.js";
import type { AgentRole, ConfigData, ModeChoice, ModeLimits, ModeName } from "../config/config.js";
import { workspacePath } from "./context.js";
import type { Change } from "../git/git.js";
import type { Plan } from "./outputs.js";
import type { ModeChange, RunMode, RunState } from "./state.js";

/**
 * The pipeline's modes: how much planning and review a run spends, never what it checks. Every mode keeps the scope
 * contract, the baseline and consistency check, pre-existing failures, the required gates, the final verification, the
 * convergence and no-progress breakers, the budget, and your decisions.
 *
 * - fast: a small task the gates can verify. The builder writes a short plan and implements it; nobody checks the plan,
 *   and the verifier reviews the code only when it is needed (`reviewNeeded`).
 * - balanced: the default. The verifier checks the plan when it names a risk area, and reviews the code once the gates
 *   pass.
 * - deep: a large or risky task. The verifier writes a plan of its own, without seeing the builder's, which the builder
 *   merges into its plan; the verifier always checks the plan and reviews the code even when gates fail, and the run
 *   stops for you to approve the plan (pipeline.plan_approval).
 *
 * With pipeline.mode auto (the default), agentduo picks the mode from the builder's first plan (`chooseMode`). A mode
 * only goes up on its own (`raiseMode`, on a deterministic signal, recorded); nothing lowers it. See
 * docs/superpowers/specs/2026-12-08-agentduo-adaptive-pipeline-design.md.
 */

/** What a plan says it touches that calls for care; the builder names them (the plan's `risk_areas`). */
export const RISK_AREAS = ["architecture", "cross_module", "security", "data", "migration", "public_api", "concurrency", "irreversible"] as const;
export type RiskArea = (typeof RISK_AREAS)[number];
/** Risk areas that make a task deep on their own. */
export const DEEP_RISKS: readonly RiskArea[] = ["security", "data", "migration", "irreversible", "public_api", "architecture"];
/** Risk areas whose code the verifier always reviews, in every mode. */
export const REVIEWED_RISKS: readonly RiskArea[] = ["security", "data"];

/** An effort level both CLIs take (Claude's --effort, Codex's model_reasoning_effort). */
export type Effort = "low" | "medium" | "high";

export interface ModePolicy {
  /** The verifier writes a plan of its own, which the builder merges into its plan before any check. */
  dualPlanning: boolean;
  /** Whether the verifier checks the plan: never, when the plan names a risk area, or always. */
  planCheck: "never" | "risky" | "always";
  /** When the verifier reviews the code: only when needed (`reviewNeeded`), once the gates pass, or also on failing gates. */
  review: "when_needed" | "after_gates" | "always";
  /** Each step's effort, when you set none for it (role_efforts, or an effort in the CLI's args). */
  effort: Record<AgentRole, Effort>;
  /** The mode a signal raises the run to; null: none above it. */
  raisesTo: ModeName | null;
}

export const POLICIES: Record<ModeName, ModePolicy> = {
  fast: {
    dualPlanning: false, planCheck: "never", review: "when_needed", raisesTo: "balanced",
    effort: { planner: "low", plan_reviewer: "medium", implementer: "medium", code_reviewer: "medium" },
  },
  balanced: {
    dualPlanning: false, planCheck: "risky", review: "after_gates", raisesTo: "deep",
    effort: { planner: "medium", plan_reviewer: "high", implementer: "medium", code_reviewer: "medium" },
  },
  deep: {
    dualPlanning: true, planCheck: "always", review: "always", raisesTo: null,
    effort: { planner: "high", plan_reviewer: "high", implementer: "high", code_reviewer: "high" },
  },
};

const ORDER: ModeName[] = ["fast", "balanced", "deep"];
const rank = (m: ModeName) => ORDER.indexOf(m);

/** The thresholds `chooseMode` reads a plan by. */
export const THRESHOLDS = {
  /** A fast task: at most this many steps and files. */
  fast: { steps: 6, files: 8 },
  /** A deep task: more than this many steps or files. */
  deep: { steps: 15, files: 30 },
  /** An implementation round that changes this many files no plan step names went beyond a fast task. */
  unplannedFiles: 3,
} as const;

const distinctFiles = (plan: Plan) => new Set(plan.steps.flatMap((s) => s.files.map((f) => f.trim().replace(/\\/g, "/").replace(/^\.\//, "")).filter(Boolean)));

/** The plan's risk areas, known ones only (an older plan has none). */
export const riskAreas = (plan: Plan | null | undefined): RiskArea[] =>
  [...new Set((plan?.risk_areas ?? []).filter((r): r is RiskArea => (RISK_AREAS as readonly string[]).includes(r)))];

/**
 * The mode a plan calls for, and why. deep: a risk area of DEEP_RISKS, or more than 15 steps or 30 files; fast: at most
 * 6 steps and 8 files, no risk area, and gates that verify it (`verifiable`); balanced otherwise.
 */
export function chooseMode(plan: Plan, o: { verifiable: boolean }): { mode: ModeName; reason: string } {
  const steps = plan.steps.length;
  const files = distinctFiles(plan).size;
  const risks = riskAreas(plan);
  const deep = risks.filter((r) => DEEP_RISKS.includes(r));
  if (deep.length) return { mode: "deep", reason: `the plan names the risk area(s) ${deep.join(", ")}` };
  if (steps > THRESHOLDS.deep.steps) return { mode: "deep", reason: `the plan has ${steps} steps (more than ${THRESHOLDS.deep.steps})` };
  if (files > THRESHOLDS.deep.files) return { mode: "deep", reason: `the plan changes ${files} files (more than ${THRESHOLDS.deep.files})` };
  const size = `${steps} step(s), ${files} file(s)`;
  if (risks.length) return { mode: "balanced", reason: `the plan names the risk area(s) ${risks.join(", ")}` };
  if (steps > THRESHOLDS.fast.steps || files > THRESHOLDS.fast.files) return { mode: "balanced", reason: `the plan is not small (${size})` };
  if (!o.verifiable) return { mode: "balanced", reason: `the plan is small (${size}), but no required quality gate can verify it` };
  return { mode: "fast", reason: `the plan is small (${size}), names no risk area, and required quality gates verify it` };
}

/** Whether required quality gates verify the code: one is configured and require_tests_pass is on. */
export const verifiable = (cfg: ConfigData): boolean => cfg.quality_gates.require_tests_pass && cfg.gates.some((g) => g.required !== false);

/** A new run's limits (state.limits): the starting mode's, balanced's while an auto run waits for its first plan. */
export function startLimits(cfg: ConfigData): { planVersions: number; fixRounds: number } {
  const choice = cfg.pipeline?.mode ?? "auto";
  const l = modeLimits(cfg, choice === "auto" ? "balanced" : choice);
  return { planVersions: l.plan_versions, fixRounds: l.fix_rounds };
}

/** A new run's mode: a forced one is decided from the start; auto waits for the first plan (balanced until then). */
export function newMode(choice: ModeChoice): RunMode {
  if (choice === "auto") return { choice, name: "balanced", initial: "balanced", decided: false, reason: null, changes: [] };
  return { choice, name: choice, initial: choice, decided: true, reason: "chosen for the run", changes: [] };
}

const FROM_PROFILE: Record<string, ModeName> = { lightweight: "fast", standard: "balanced", thorough: "deep" };

/** The run's mode record: an older run's profile read as its mode (lightweight fast, standard balanced, thorough deep). */
export function modeRecord(st: RunState): RunMode {
  if (st.mode) return st.mode;
  const name = FROM_PROFILE[st.profile?.name ?? "standard"] ?? "balanced";
  const initial = FROM_PROFILE[st.profile?.initial ?? "standard"] ?? name;
  return { choice: initial, name, initial, decided: true, reason: "the run's profile, from an earlier agentduo", changes: [] };
}

/** The run's mode in effect. */
export const modeOf = (st: RunState): ModeName => modeRecord(st).name;
export const policyOf = (st: RunState): ModePolicy => POLICIES[modeOf(st)];

/** A mode's limits from the configuration (an older run's config without them: the defaults). */
export function modeLimits(cfg: ConfigData, mode: ModeName): ModeLimits {
  const DEFAULTS: Record<ModeName, ModeLimits> = { fast: { plan_versions: 1, fix_rounds: 1 }, balanced: { plan_versions: 2, fix_rounds: 2 }, deep: { plan_versions: 3, fix_rounds: 3 } };
  return { ...DEFAULTS[mode], ...cfg.pipeline?.modes?.[mode] };
}

/**
 * The run's limits under `mode`: the plan versions the verifier may see and the fix rounds after a review. A mode that
 * goes up keeps the more generous of the two; your decisions raise them further (state.limits).
 */
export function applyLimits(st: RunState, cfg: ConfigData, mode: ModeName, o: { initial?: boolean } = {}): void {
  const l = modeLimits(cfg, mode);
  st.limits.planningRounds = o.initial ? l.plan_versions : Math.max(st.limits.planningRounds, l.plan_versions);
  st.limits.reviewRounds = o.initial ? l.fix_rounds : Math.max(st.limits.reviewRounds, l.fix_rounds);
}

/**
 * Records the mode the first plan calls for, on a run whose mode was auto and is not decided yet: returns it, or null
 * when the run's mode is decided already.
 */
export function decideMode(st: RunState, cfg: ConfigData, plan: Plan): { mode: ModeName; reason: string } | null {
  const m = modeRecord(st);
  if (m.decided) return null;
  const chosen = chooseMode(plan, { verifiable: verifiable(cfg) });
  st.mode = { ...m, name: chosen.mode, initial: chosen.mode, decided: true, reason: chosen.reason };
  applyLimits(st, cfg, chosen.mode, { initial: true });
  return chosen;
}

export type RaiseSignal = "plan" | "unplanned_files" | "critical_finding";

/**
 * Moves the run's mode up to `to` (the next mode up when absent) on a deterministic signal: records the change, raises
 * the limits to the new mode's and returns the change; null when the mode is that high already.
 */
export function raiseMode(st: RunState, cfg: ConfigData, o: { signal: RaiseSignal; reason: string; phase: Phase; round: number; at: string; to?: ModeName }): ModeChange | null {
  const m = modeRecord(st);
  const to = o.to ?? POLICIES[m.name].raisesTo;
  if (!to || rank(to) <= rank(m.name)) return null;
  const change: ModeChange = { from: m.name, to, signal: o.signal, reason: o.reason, phase: o.phase, round: o.round, at: o.at };
  st.mode = { ...m, name: to, changes: [...m.changes, change] };
  applyLimits(st, cfg, to);
  return change;
}

/** Whether the verifier checks the plan under the run's mode. */
export function planChecked(st: RunState, plan: Plan): boolean {
  const p = policyOf(st).planCheck;
  return p === "always" || (p === "risky" && riskAreas(plan).length > 0);
}

/** Whether the run's mode asks the verifier for a plan of its own, and it has not given one yet. */
export const proposalOwed = (st: RunState): boolean => policyOf(st).dualPlanning && !st.proposal;

/** Whether the run stops for you to approve the plan before any code (pipeline.plan_approval). */
export function approvesPlan(st: RunState, cfg: ConfigData): boolean {
  const a = cfg.pipeline?.plan_approval ?? "deep";
  return a === "always" || (a === "deep" && modeOf(st) === "deep");
}

/**
 * Why a fast run's code needs the verifier's review (null: the gates alone verify it): no required gate verifies it, a
 * fix round happened, or the plan names a risk area. Every other mode reviews once the gates pass; a plan naming
 * security or data is reviewed in every mode.
 */
export function reviewNeeded(st: RunState, cfg: ConfigData, plan: Plan | null): string | null {
  const risks = riskAreas(plan);
  const always = risks.filter((r) => REVIEWED_RISKS.includes(r));
  if (always.length) return `the plan names ${always.join(", ")}`;
  if (policyOf(st).review !== "when_needed") return "the mode reviews every implementation";
  if (!verifiable(cfg)) return "no required quality gate verifies the code";
  if (st.implRound > 1) return "the code took more than one implementation round";
  if (risks.length) return `the plan names the risk area(s) ${risks.join(", ")}`;
  return null;
}

/** Whether the verifier reviews code whose required gates fail (deep, or quality_gates.review_on_gate_failure). */
export const reviewsOnGateFailure = (st: RunState, cfg: ConfigData): boolean => policyOf(st).review === "always" || cfg.quality_gates.review_on_gate_failure;

const RAISE: Record<Effort, Effort> = { low: "medium", medium: "high", high: "high" };

/**
 * The effort a step runs with when you set none for it: the mode's, one level up once the run switched its builder and
 * verifier (a stalled fix loop: the new builder gets more room), never above high, which every model of both CLIs takes.
 */
export function effortFor(st: RunState, role: AgentRole): Effort {
  const base = policyOf(st).effort[role];
  return st.swap ? RAISE[base] : base;
}

/**
 * The files an implementation changed that no step of the plan names, itself or a folder holding it; empty when the
 * plan names no file (there is nothing to compare with).
 */
export function unplannedFiles(plan: Plan, changes: Change[], workspace: string): string[] {
  const named = [...distinctFiles(plan)].map((f) => workspacePath(f, workspace)).filter((p): p is string => !!p).map((p) => p.replace(/\/$/, ""));
  if (!named.length) return [];
  return changes.map(([, p]) => p).filter((p) => !named.some((n) => p === n || p.startsWith(`${n}/`)));
}

/** "fast", "balanced (auto)", or "deep (from balanced)" once it went up. */
export function modeText(mode: RunMode | undefined): string {
  if (!mode) return "balanced";
  if (!mode.decided) return "auto (not chosen yet)";
  const from = mode.initial !== mode.name ? ` (from ${mode.initial})` : "";
  return `${mode.name}${mode.choice === "auto" && !from ? " (auto)" : from}`;
}

/** Each change of the run's mode, one line each, for the report and `duo status`. */
export const modeChangeLines = (mode: RunMode | undefined): string[] => (mode?.changes ?? [])
  .map((c) => `${c.from} → ${c.to} at ${c.phase} round ${c.round} (${c.signal}): ${c.reason}`);
