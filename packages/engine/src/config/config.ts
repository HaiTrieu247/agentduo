import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import YAML from "yaml";
import { CLAUDE_EFFORTS, CODEX_EFFORTS, PIPELINE_PROFILES, type PipelineProfile } from "../chat/commands.js";
import { RESEARCH_DEFAULTS, researchConfigErrors, type ResearchConfig } from "../research/config.js";
import { TEAM_DEFAULTS, teamConfigErrors, type TeamConfig } from "../team/config.js";

export type Backend = "codex" | "claude";
export type AgentRole = "planner" | "plan_reviewer" | "implementer" | "code_reviewer";
export type RoleArgs = Partial<Record<AgentRole, string[]>>;
/** A value of a pipeline role's own on one CLI (its model, its effort): null uses the CLI's own setting again. */
export type RoleValues = Partial<Record<AgentRole, string | null>>;

export const AGENT_ROLES: AgentRole[] = ["planner", "plan_reviewer", "implementer", "code_reviewer"];
export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
/** How much planning and review a pipeline run spends (packages/engine/src/workflow/profiles.ts); standard is the pipeline as it always was. */
export const PROFILES = PIPELINE_PROFILES;
export type ProfileName = PipelineProfile;

export interface GateConfig {
  name: string;
  command: string;
  required?: boolean;
  timeout_sec?: number;
}

/**
 * agentduo's own settings: who plays which role, loop limits, optional gates, and extra CLI arguments.
 * Permissions are deliberately absent; each CLI takes them from its own configuration.
 */
export interface ConfigData {
  agents: Record<AgentRole, Backend>;
  limits: {
    max_planning_rounds: number;
    max_review_rounds: number;
    /** /discuss: how many reviews at most before Codex synthesizes the final answer. */
    max_discussion_rounds: number;
    max_retries: number;
    max_consecutive_gate_failures: number;
    agent_timeout_sec: number;
    agent_idle_timeout_sec: number;
    gate_timeout_sec: number;
    max_diff_chars: number;
    max_gate_output_chars: number;
    /**
     * A pipeline run's budget (null: no limit), across all its phases, rounds and retries. When one is reached the run
     * stops before its next step or agent call and waits for your decision. Calls and minutes are checked before every
     * agent call; tokens and cost are known only when a call ends, so the last call can go past them (Claude's calls
     * are capped by Claude itself at the cost left). Cost counts what the CLIs report: Codex reports none.
     */
    max_run_tokens: number | null;
    max_run_cost_usd: number | null;
    max_run_agent_calls: number | null;
    max_run_minutes: number | null;
  };
  quality_gates: {
    require_plan_approval: boolean;
    require_tests_pass: boolean;
    require_codex_approval: boolean;
    stop_on_critical_issue: boolean;
    blocking_severities: string[];
    review_on_gate_failure: boolean;
  };
  gates: GateConfig[];
  /** profile: the pipeline profile new runs start with; a run keeps its own (state.profile). */
  pipeline: { profile: ProfileName };
  /**
   * enabled: agents may ask you structured questions (Claude's AskUserQuestion inside a turn, the planner between its turns)
   * when someone can answer. Independent of claude.permission_prompts: it never allows a tool.
   */
  clarification: { enabled: boolean };
  /** What the screens show beyond the work itself. usage_summary: a line of each CLI's usage once a run, a /discuss or a team or research stretch is over. */
  display: { usage_summary: boolean };
  safety: { pause_before_implement: boolean };
  /**
   * role_models / role_efforts: the model and effort a pipeline role runs with when this CLI plays it, over `model`
   * and the effort in `args` (a role's own args still come last and win); absent or null: the CLI's.
   */
  codex: { bin: string; model: string | null; args: string[]; role_args: RoleArgs; role_models: RoleValues; role_efforts: RoleValues };
  /** permission_prompts: "ask" relays Claude's permission prompts to the user when someone can answer; "deny" never asks. */
  claude: {
    bin: string; model: string | null; max_budget_usd: number | null; permission_prompts: "ask" | "deny"; args: string[]; role_args: RoleArgs;
    role_models: RoleValues; role_efforts: RoleValues;
  };
  paths: { runs_dir: string };
  /** Team mode (packages/engine/src/team): its levels, roles, members and limits. */
  team: TeamConfig;
  /** Research mode (packages/engine/src/research): its members (on `team.levels`), limits and source lookups. */
  research: ResearchConfig;
}

const DEFAULTS: ConfigData = {
  agents: { planner: "codex", plan_reviewer: "claude", implementer: "claude", code_reviewer: "codex" },
  limits: {
    max_planning_rounds: 4,
    max_review_rounds: 5,
    max_discussion_rounds: 3,
    max_retries: 1,
    max_consecutive_gate_failures: 3,
    agent_timeout_sec: 1800,
    agent_idle_timeout_sec: 900,
    gate_timeout_sec: 900,
    max_diff_chars: 120000,
    max_gate_output_chars: 6000,
    max_run_tokens: null,
    max_run_cost_usd: null,
    max_run_agent_calls: null,
    max_run_minutes: null,
  },
  quality_gates: {
    require_plan_approval: true,
    require_tests_pass: true,
    require_codex_approval: true,
    stop_on_critical_issue: true,
    blocking_severities: ["critical", "high"],
    review_on_gate_failure: false,
  },
  gates: [],
  pipeline: { profile: "standard" },
  clarification: { enabled: true },
  display: { usage_summary: false },
  safety: { pause_before_implement: false },
  // No session flag here: agentduo keeps a pipeline role's sessions to continue them, and passes --ephemeral /
  // --no-session-persistence to every other call. Listing one in args turns the continuation off.
  codex: { bin: "codex", model: null, args: [], role_args: {}, role_models: {}, role_efforts: {} },
  claude: { bin: "claude", model: null, max_budget_usd: null, permission_prompts: "ask", args: [], role_args: {}, role_models: {}, role_efforts: {} },
  paths: { runs_dir: ".agentduo/runs" },
  team: TEAM_DEFAULTS,
  research: RESEARCH_DEFAULTS,
};

/** Keys from agentduo v1 that kept their meaning under a new name. */
const RENAMED: Record<string, string> = { "codex.extra_args": "codex.args", "claude.extra_args": "claude.args" };
/** Mappings whose keys are user-chosen (validated later) rather than fixed by the defaults. */
/** Open mappings whose entries a layer may drop with null (`team.roles.qa: null`: the team has no qa role). */
const DROPPABLE = new Set(["team.roles"]);
const OPEN_MAPPINGS = new Set([
  "codex.role_args", "claude.role_args", "codex.role_models", "claude.role_models", "codex.role_efforts", "claude.role_efforts",
  "team.levels", "team.roles",
]);

/** The efforts each CLI takes (Claude's --effort, Codex's model_reasoning_effort). */
export const EFFORTS: Record<Backend, readonly string[]> = { claude: CLAUDE_EFFORTS, codex: CODEX_EFFORTS };

/** A model name as a CLI takes it: one word, no control characters. */
export const isModelName = (v: unknown): v is string => typeof v === "string" && !!v.trim() && v.length <= 200 && !/[\s\u0000-\u001f]/.test(v);

/** The model a pipeline role runs with on this CLI: its own, else the CLI's (null: the CLI's own configuration says). */
export function roleModel(cli: { model: string | null; role_models: RoleValues }, role: AgentRole): string | null {
  return cli.role_models?.[role] ?? cli.model;
}

/** The effort a pipeline role runs with on this CLI over the args every call gets; null: theirs. */
export function roleEffort(cli: { role_efforts: RoleValues }, role: AgentRole): string | null {
  return cli.role_efforts?.[role] ?? null;
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

export interface LoadedConfig {
  data: ConfigData;
  sources: string[];
  warnings: string[];
}

export function defaultConfig(): ConfigData {
  return structuredClone(DEFAULTS);
}

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `over` on `base`, mapping by mapping (a list or a value replaces), with no key checked: an open mapping's entries are the user's. */
function mergeOpen(base: Record<string, unknown>, over: Record<string, unknown>, droppable = false): Record<string, unknown> {
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) {
    // A layer's null drops an entry the layers under it (or the defaults) have: a role the team does without.
    if (droppable && value === null) {
      delete out[key];
      continue;
    }
    const current = base[key];
    out[key] = isPlainObject(current) && isPlainObject(value) ? mergeOpen(current, value) : value;
  }
  return out;
}

function mergeInto(base: Record<string, unknown>, override: Record<string, unknown>, where: string, warnings: string[]): Record<string, unknown> {
  const out = structuredClone(base);
  for (const [key, value] of Object.entries(override)) {
    const path = where ? `${where}.${key}` : key;
    if (!(key in base)) {
      warnings.push(RENAMED[path] ? `config key '${path}' was renamed to '${RENAMED[path]}' (ignored)` : `unknown config key '${path}' (ignored)`);
      continue;
    }
    const current = base[key];
    if ((isPlainObject(current) || Array.isArray(current)) && (value === null || value === undefined)) continue; // "codex:" / "gates:" with no body keep the defaults
    if (OPEN_MAPPINGS.has(path)) {
      // Merged per role (or level), so a user-level implementer entry survives a workspace plan_reviewer entry, and a level
      // the workspace changes in part keeps the rest.
      out[key] = isPlainObject(current) && isPlainObject(value) ? mergeOpen(current, value, DROPPABLE.has(path)) : value;
      continue;
    }
    if (isPlainObject(current)) {
      if (!isPlainObject(value)) throw new ConfigError(`'${path}' must be a mapping`);
      out[key] = mergeInto(current, value, path, warnings);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function userConfigPath(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32" && env.APPDATA) return join(env.APPDATA, "agentduo", "config.yaml");
  const base = env.XDG_CONFIG_HOME || join(env.HOME || homedir(), ".config");
  return join(base, "agentduo", "config.yaml");
}

function readYaml(path: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = YAML.parse(readFileSync(path, "utf8"));
  } catch (err) {
    throw new ConfigError(`${path}: ${(err as Error).message}`);
  }
  if (parsed === null || parsed === undefined) return {};
  if (!isPlainObject(parsed)) throw new ConfigError(`${path}: top level must be a mapping`);
  return parsed;
}

/** `data` with the config file at `path` merged over it; its warnings go to `warnings`, prefixed with the path. */
function mergeFile(data: Record<string, unknown>, path: string, warnings: string[]): Record<string, unknown> {
  const fileWarnings: string[] = [];
  try {
    data = mergeInto(data, readYaml(path), "", fileWarnings);
  } catch (err) {
    if (err instanceof ConfigError && !err.message.startsWith(path)) throw new ConfigError(`${path}: ${err.message}`);
    throw err;
  }
  warnings.push(...fileWarnings.map((w) => `${path}: ${w}`));
  return data;
}

/** Defaults ← user config ← `<dir>/.agentduo/config.yaml` (or --config). */
export function loadConfig(opts: { dir: string; configPath?: string; env?: NodeJS.ProcessEnv; platform?: NodeJS.Platform; validate?: boolean }): LoadedConfig {
  const warnings: string[] = [];
  const sources: string[] = [];
  let data = defaultConfig() as unknown as Record<string, unknown>;
  const dirPath = opts.configPath ? resolve(opts.configPath) : join(opts.dir, ".agentduo", "config.yaml");
  if (opts.configPath && !existsSync(dirPath)) throw new ConfigError(`config file not found: ${dirPath}`);
  const userPath = userConfigPath(opts.env ?? process.env, opts.platform ?? process.platform);
  for (const path of userPath === dirPath ? [dirPath] : [userPath, dirPath]) {
    if (!existsSync(path)) continue;
    data = mergeFile(data, path, warnings);
    sources.push(path);
  }
  const cfg = data as unknown as ConfigData;
  if (opts.validate !== false) validateConfig(cfg, sources.join(", ") || undefined);
  return { data: cfg, sources, warnings };
}

/** Defaults ← each of `files` that exists, in order; unvalidated, as a chat setting reads the files it writes to. */
export function configFromFiles(files: string[]): ConfigData {
  let data = defaultConfig() as unknown as Record<string, unknown>;
  for (const path of new Set(files)) if (existsSync(path)) data = mergeFile(data, path, []);
  return data as unknown as ConfigData;
}

/**
 * Defaults ← each layer in order (a config file's parsed YAML mapping), unvalidated; unknown keys go to `warnings`.
 * Throws ConfigError for a key that must be a mapping and is not.
 */
export function configFromLayers(layers: Array<Record<string, unknown>>, warnings: string[] = []): ConfigData {
  let data = defaultConfig() as unknown as Record<string, unknown>;
  for (const layer of layers) data = mergeInto(data, layer, "", warnings);
  return data as unknown as ConfigData;
}

/** A run's saved config.json, merged over today's defaults so keys added later get their default value. */
export function configFromSaved(raw: unknown): ConfigData {
  if (!isPlainObject(raw)) throw new ConfigError("saved run config is not a mapping");
  return mergeInto(defaultConfig() as unknown as Record<string, unknown>, raw, "", []) as unknown as ConfigData;
}

const isPosInt = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 1;
const isNonNegInt = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 0;
const isStringList = (v: unknown): boolean => Array.isArray(v) && v.every((x) => typeof x === "string");

export function validateConfig(cfg: ConfigData, source?: string): void {
  const errors = configErrors(cfg);
  if (errors.length) {
    throw new ConfigError(`invalid configuration${source ? ` (${source})` : ""}:\n  - ${errors.join("\n  - ")}`);
  }
}

/** What is wrong with `cfg`, one line per key ("limits.max_retries must be an integer >= 0"); empty when nothing. */
export function configErrors(cfg: ConfigData): string[] {
  const errors: string[] = [];
  for (const role of AGENT_ROLES) {
    if (cfg.agents[role] !== "codex" && cfg.agents[role] !== "claude") errors.push(`agents.${role} must be one of codex, claude`);
  }
  for (const key of ["max_planning_rounds", "max_review_rounds", "max_discussion_rounds", "max_consecutive_gate_failures", "agent_timeout_sec",
    "gate_timeout_sec", "max_diff_chars", "max_gate_output_chars"] as const) {
    if (!isPosInt(cfg.limits[key])) errors.push(`limits.${key} must be a positive integer`);
  }
  if (!isNonNegInt(cfg.limits.max_retries)) errors.push("limits.max_retries must be an integer >= 0");
  if (!isNonNegInt(cfg.limits.agent_idle_timeout_sec)) errors.push("limits.agent_idle_timeout_sec must be an integer >= 0");
  for (const key of ["max_run_tokens", "max_run_agent_calls", "max_run_minutes"] as const) {
    if (cfg.limits[key] !== null && !isPosInt(cfg.limits[key])) errors.push(`limits.${key} must be a positive integer or null`);
  }
  const runCost = cfg.limits.max_run_cost_usd;
  if (runCost !== null && !(typeof runCost === "number" && Number.isFinite(runCost) && runCost > 0)) errors.push("limits.max_run_cost_usd must be a positive number or null");
  if (!Array.isArray(cfg.quality_gates.blocking_severities)) {
    errors.push("quality_gates.blocking_severities must be a list");
  } else {
    for (const s of cfg.quality_gates.blocking_severities) {
      if (!(SEVERITIES as readonly string[]).includes(s)) errors.push(`quality_gates.blocking_severities: unknown severity '${s}'`);
    }
  }
  if (!Array.isArray(cfg.gates)) {
    errors.push("gates must be a list");
  } else {
    const names = new Set<string>();
    cfg.gates.forEach((gate, i) => {
      const g = gate as unknown;
      if (!isPlainObject(g) || typeof g.name !== "string" || !g.name || typeof g.command !== "string" || !g.command) {
        errors.push(`gates[${i}] needs 'name' and 'command'`);
        return;
      }
      if (names.has(g.name)) errors.push(`gates[${i}]: duplicate name '${g.name}'`);
      names.add(g.name);
      const unknown = Object.keys(g).filter((k) => !["name", "command", "required", "timeout_sec"].includes(k));
      if (unknown.length) errors.push(`gates[${i}]: unknown keys ${unknown.sort().join(", ")}`);
      if (g.required !== undefined && typeof g.required !== "boolean") errors.push(`gates[${i}].required must be true or false`);
      if (g.timeout_sec !== undefined && !isPosInt(g.timeout_sec)) errors.push(`gates[${i}].timeout_sec must be a positive integer`);
    });
  }
  // YAML 1.2 reads `no`/`yes` as strings; a string flag must not be mistaken for false.
  const flags: Array<[string, unknown]> = [
    ...(["require_plan_approval", "require_tests_pass", "require_codex_approval", "stop_on_critical_issue", "review_on_gate_failure"] as const)
      .map((k): [string, unknown] => [`quality_gates.${k}`, cfg.quality_gates[k]]),
    ["safety.pause_before_implement", cfg.safety.pause_before_implement],
    ["clarification.enabled", cfg.clarification?.enabled],
    ["display.usage_summary", cfg.display?.usage_summary],
  ];
  for (const [name, value] of flags) if (typeof value !== "boolean") errors.push(`${name} must be true or false`);
  const strings: Array<[string, unknown]> = [["codex.bin", cfg.codex.bin], ["claude.bin", cfg.claude.bin], ["paths.runs_dir", cfg.paths.runs_dir]];
  for (const [name, value] of strings) if (typeof value !== "string" || !value) errors.push(`${name} must be a non-empty string`);
  for (const [name, value] of [["codex.model", cfg.codex.model], ["claude.model", cfg.claude.model]] as const) {
    if (value !== null && typeof value !== "string") errors.push(`${name} must be a string or null`);
  }
  if (!["ask", "deny"].includes(cfg.claude.permission_prompts as string)) errors.push("claude.permission_prompts must be 'ask' or 'deny'");
  if (!(PROFILES as readonly string[]).includes(cfg.pipeline?.profile as string)) errors.push(`pipeline.profile must be one of ${PROFILES.join(", ")}`);
  const budget = cfg.claude.max_budget_usd;
  if (budget !== null && !(typeof budget === "number" && budget > 0)) errors.push("claude.max_budget_usd must be a positive number or null");
  for (const backend of ["codex", "claude"] as const) {
    if (!isStringList(cfg[backend].args)) errors.push(`${backend}.args must be a list of strings`);
    const roleArgs = cfg[backend].role_args as unknown;
    if (!isPlainObject(roleArgs)) {
      errors.push(`${backend}.role_args must be a mapping of role to a list of strings`);
      continue;
    }
    for (const [role, args] of Object.entries(roleArgs)) {
      if (!(AGENT_ROLES as string[]).includes(role)) errors.push(`${backend}.role_args: unknown role '${role}' (roles: ${AGENT_ROLES.join(", ")})`);
      else if (!isStringList(args)) errors.push(`${backend}.role_args.${role} must be a list of strings`);
    }
  }
  for (const backend of ["codex", "claude"] as const) {
    const efforts = EFFORTS[backend];
    const mappings = [
      ["role_models", "a model", (v: unknown) => isModelName(v), "a model name or null"],
      ["role_efforts", "an effort", (v: unknown) => efforts.includes(v as string), `one of ${efforts.join(", ")}, or null`],
    ] as const;
    for (const [name, what, valid, expected] of mappings) {
      const mapping = cfg[backend][name] as unknown;
      if (!isPlainObject(mapping)) {
        errors.push(`${backend}.${name} must be a mapping of role to ${what}`);
        continue;
      }
      for (const [role, value] of Object.entries(mapping)) {
        if (!(AGENT_ROLES as string[]).includes(role)) errors.push(`${backend}.${name}: unknown role '${role}' (roles: ${AGENT_ROLES.join(", ")})`);
        else if (value !== null && !valid(value)) errors.push(`${backend}.${name}.${role} must be ${expected}`);
      }
    }
  }
  errors.push(...teamConfigErrors(cfg.team));
  if (cfg.team && typeof cfg.team.levels === "object" && cfg.team.levels) errors.push(...researchConfigErrors(cfg.research, cfg.team.levels));
  return errors;
}
