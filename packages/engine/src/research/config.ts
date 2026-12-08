// Research mode's configuration (`research:` in config.yaml): who plays the six roles, on which CLI and level (levels
// are `team.levels`), how many calls run at once, the run's limits, and which services agentduo looks sources up in.
import { CLAUDE_EFFORTS, CODEX_EFFORTS } from "../chat/commands.js";
import type { CallProfile, TeamConfig } from "../team/config.js";
import type { Cli, Resolver, ResearchRole } from "./model.js";

export const RESEARCH_ROLES: readonly ResearchRole[] = ["advisor", "pi", "scout", "critic", "engineer", "reviewer"];
export const RESOLVERS: readonly Resolver[] = ["arxiv", "crossref", "openalex"];

export interface ResearchMemberEntry {
  role: ResearchRole;
  level: string;
  cli: Cli;
  /** Several members of this entry (scouts, critics): scout-1, scout-2… */
  count?: number;
  name?: string;
  model?: string | null;
  effort?: string | null;
  args?: string[];
}

/** A round limit that is no number: versions go on until the critic passes them, or stop once they stop improving (`research/rounds.ts`). */
export const UNTIL_AGREED = "until_agreed";
/** The versions a critiqued loop may reach: a number (the first included), or until the critic agrees. */
export type RoundLimit = number | typeof UNTIL_AGREED;
/** The limits that may be `until_agreed`: the loops a critic ends by passing a version (and `max_fix_rounds`, which may also be 0: `isFixLimit`). */
export const ROUND_LIMITS = ["max_plan_rounds", "max_contract_rounds", "max_paper_rounds"] as const;

export interface ResearchLimits {
  /** Topics the PI may split the survey into. */
  max_topics: number;
  /** Ideas in one round. */
  max_ideas: number;
  /** Ideas the user chooses from (at most 5: a question shows 6 options, one of them "none"). */
  shortlist: number;
  /** Rounds of ideas, the first included. */
  max_idea_rounds: number;
  /** Versions of a plan, the first included, or until the critic passes one. */
  max_plan_rounds: RoundLimit;
  /** Contested pairs judged once more. */
  max_duels: number;
  /** Versions of an experiment's contract, the first included, or until the critic passes one (phase 2). */
  max_contract_rounds: RoundLimit;
  /**
   * Times the engineer fixes an experiment a review of its runs sent back (0: none), or until the critic passes it. At the
   * last, you are asked whether the fixes go on.
   */
  max_fix_rounds: RoundLimit;
  /** Runs at once on this machine. */
  max_parallel_runs: number;
  /** Versions of the paper, the first included, or until no blocking issue is left (phase 3). */
  max_paper_rounds: RoundLimit;
  /** Hours of runs on this machine in all, when the run setup names none (null: no limit, the default). */
  max_compute_hours: number | null;
  /** Closed development rounds in a row without a higher class or a meaningful gain before you are asked what next. */
  dev_patience: number;
}

export interface ResearchConfig {
  members: ResearchMemberEntry[];
  /** Member calls at once (the advisor's turns do not count: the user waits for them). */
  max_parallel: number;
  limits: ResearchLimits;
  sources: {
    /** The services agentduo looks sources up in; empty: none (every source stays unchecked). */
    resolvers: Resolver[];
    /** The environment variable holding the user's OpenAlex API key; null: OpenAlex is not asked. */
    openalex_key_env: string | null;
  };
}

export const RESEARCH_DEFAULTS: ResearchConfig = {
  members: [
    { role: "advisor", level: "senior", cli: "codex" },
    { role: "pi", level: "senior", cli: "claude" },
    { role: "scout", level: "mid", cli: "claude" },
    { role: "scout", level: "mid", cli: "codex" },
    { role: "critic", level: "senior", cli: "codex" },
    { role: "critic", level: "senior", cli: "claude" },
    // Senior: the experiments' code is where research runs failed (2026-12-07-agentduo-research-develop-confirm-design.md).
    { role: "engineer", level: "senior", cli: "claude" },
    { role: "engineer", level: "senior", cli: "codex" },
    // Two outside readings of the finished paper, one per CLI (2026-12-07-agentduo-research-reviewer-design.md).
    { role: "reviewer", level: "senior", cli: "codex" },
    { role: "reviewer", level: "senior", cli: "claude" },
  ],
  max_parallel: 3,
  limits: {
    max_topics: 5, max_ideas: 12, shortlist: 5, max_idea_rounds: 2, max_plan_rounds: 3, max_duels: 2,
    max_contract_rounds: 2, max_fix_rounds: 2, max_parallel_runs: 1, max_paper_rounds: 3, max_compute_hours: null, dev_patience: 3,
  },
  sources: { resolvers: ["arxiv", "crossref"], openalex_key_env: null },
};

/** A member of a research run as a run knows it. */
export interface ResearchMember {
  name: string;
  role: ResearchRole;
  level: string;
  backend: Cli;
  model: string | null;
  effort: string | null;
  args: string[];
}

const NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const EFFORTS: Record<Cli, readonly string[]> = { claude: CLAUDE_EFFORTS, codex: CODEX_EFFORTS };
const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isPosInt = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 1;
/** A round limit as a config holds it: a positive integer, or `until_agreed`. */
export const isRoundLimit = (v: unknown): v is RoundLimit => v === UNTIL_AGREED || isPosInt(v);
/** Fix rounds as a config holds them: a whole number (0: none), or `until_agreed`. */
export const isFixLimit = (v: unknown): v is RoundLimit => v === UNTIL_AGREED || (Number.isInteger(v) && (v as number) >= 0);
const isModel = (v: unknown): boolean => typeof v === "string" && !!v.trim() && v.length <= 200 && !/[\s\u0000-\u001f]/.test(v);
/** The name of an environment variable (the OpenAlex key's). */
export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SINGLE: ReadonlySet<ResearchRole> = new Set(["advisor", "pi"]);

/** The names each entry makes: its own, else its role's (advisor, pi), numbered for scouts and critics (scout-1…). */
function entryNames(entries: ReadonlyArray<Partial<ResearchMemberEntry>>): string[][] {
  const numbered = new Map<string, number>();
  return entries.map((e) => {
    if (typeof e.name === "string") return [e.name];
    const role = String(e.role);
    const count = isPosInt(e.count) ? (e.count as number) : 1;
    return Array.from({ length: count }, () => {
      if (SINGLE.has(role as ResearchRole)) return role;
      const n = (numbered.get(role) ?? 0) + 1;
      numbered.set(role, n);
      return `${role}-${n}`;
    });
  });
}

/** Each member, named, in the order the configuration lists them. Assumes a configuration without errors. */
export function researchMembers(cfg: ResearchConfig, levels: TeamConfig["levels"]): ResearchMember[] {
  const names = entryNames(cfg.members);
  return cfg.members.flatMap((e, i) => {
    const cli = levels[e.level]?.[e.cli] ?? {};
    return names[i]!.map((name) => ({
      name, role: e.role, level: e.level, backend: e.cli, model: e.model ?? cli.model ?? null, effort: e.effort ?? cli.effort ?? null, args: [...(e.args ?? [])],
    }));
  });
}

/** What phase 2 tells you once, and Settings → Research shows, when a team has no engineer. */
export const NO_ENGINEER = "This research team has no engineer: in phase 2 the scouts write the experiments' code. Add an Engineer to have it " +
  "written by the role told to fetch real assets, never write a baseline or a metric from memory, and keep the test split out of development.";

/** Who writes an experiment's code: the engineers, else (a team configured before phase 2 existed) the scouts. */
export const engineersOf = (members: readonly ResearchMember[]): ResearchMember[] => {
  const engineers = members.filter((m) => m.role === "engineer");
  return engineers.length ? engineers : members.filter((m) => m.role === "scout");
};

/** What a member's call runs with on its CLI. */
export const researchProfile = (m: ResearchMember): CallProfile => ({ model: m.model, effort: m.effort, args: [...m.args] });

/** What is wrong with `research:`; empty: nothing. */
export function researchConfigErrors(cfg: ResearchConfig, levels: TeamConfig["levels"]): string[] {
  const errors: string[] = [];
  if (!isPlainObject(cfg)) return ["research must be a mapping"];
  if (!isPosInt(cfg.max_parallel)) errors.push("research.max_parallel must be a positive integer");
  if (!isPlainObject(cfg.limits)) errors.push("research.limits must be a mapping");
  else {
    for (const key of ["max_topics", "max_ideas", "shortlist", "max_idea_rounds", "max_parallel_runs", "dev_patience"] as const) {
      if (!isPosInt(cfg.limits[key])) errors.push(`research.limits.${key} must be a positive integer`);
    }
    if (cfg.limits.max_compute_hours !== null && !isPosInt(cfg.limits.max_compute_hours)) errors.push("research.limits.max_compute_hours must be a positive integer, or null (no limit)");
    for (const key of ROUND_LIMITS) {
      if (!isRoundLimit(cfg.limits[key])) errors.push(`research.limits.${key} must be a positive integer or ${UNTIL_AGREED}`);
    }
    if (isPosInt(cfg.limits.shortlist) && cfg.limits.shortlist > 5) {
      errors.push("research.limits.shortlist must be between 1 and 5 (a question shows at most 6 options, one of them 'none')");
    }
    if (!Number.isInteger(cfg.limits.max_duels) || cfg.limits.max_duels < 0) errors.push("research.limits.max_duels must be a whole number, 0 or more");
    if (!isFixLimit(cfg.limits.max_fix_rounds)) errors.push(`research.limits.max_fix_rounds must be a whole number, 0 or more, or ${UNTIL_AGREED}`);
  }
  if (!isPlainObject(cfg.sources)) errors.push("research.sources must be a mapping");
  else {
    if (!Array.isArray(cfg.sources.resolvers)) errors.push("research.sources.resolvers must be a list");
    else for (const r of cfg.sources.resolvers) {
      if (!RESOLVERS.includes(r)) errors.push(`research.sources.resolvers: unknown resolver '${String(r)}' (resolvers: ${RESOLVERS.join(", ")})`);
    }
    const env = cfg.sources.openalex_key_env;
    if (env !== null && (typeof env !== "string" || !ENV_NAME.test(env))) errors.push("research.sources.openalex_key_env must be the name of an environment variable, or null");
  }
  if (!Array.isArray(cfg.members)) return [...errors, "research.members must be a list"];
  const levelNames = Object.keys(levels);
  const made = entryNames(cfg.members.map((e) => (isPlainObject(e) ? (e as Partial<ResearchMemberEntry>) : {})));
  const placed: Array<{ name: string; role: ResearchRole }> = [];
  const seen = new Set<string>();
  cfg.members.forEach((entry, i) => {
    const where = `research.members[${i}]`;
    if (!isPlainObject(entry)) {
      errors.push(`${where} must be a mapping with role, level and cli`);
      return;
    }
    const e = entry as unknown as Record<string, unknown>;
    const extra = Object.keys(e).filter((k) => !["role", "level", "cli", "count", "name", "model", "effort", "args"].includes(k));
    if (extra.length) errors.push(`${where}: unknown keys ${extra.sort().join(", ")}`);
    const role = RESEARCH_ROLES.includes(e.role as ResearchRole) ? (e.role as ResearchRole) : null;
    if (!role) errors.push(`${where}.role must be one of ${RESEARCH_ROLES.join(", ")}`);
    if (typeof e.level !== "string" || !levelNames.includes(e.level)) errors.push(`${where}.level: unknown level '${String(e.level)}' (levels: ${levelNames.join(", ")})`);
    const cli = e.cli === "codex" || e.cli === "claude" ? e.cli : null;
    if (!cli) errors.push(`${where}.cli must be one of codex, claude`);
    if (e.count !== undefined && !isPosInt(e.count)) errors.push(`${where}.count must be a positive integer`);
    if (e.name !== undefined) {
      if (typeof e.name !== "string" || !NAME.test(e.name)) errors.push(`${where}.name must be lowercase letters, digits, '-' or '_' (at most 40), starting with a letter or digit`);
      if (e.count !== undefined && e.count !== 1) errors.push(`${where}: a member with a name has count 1`);
    }
    if (e.model != null && !isModel(e.model)) errors.push(`${where}.model must be a model name or null`);
    if (e.effort != null && cli && !EFFORTS[cli].includes(e.effort as string)) errors.push(`${where}.effort must be one of ${EFFORTS[cli].join(", ")}, or null`);
    if (e.args !== undefined && !(Array.isArray(e.args) && e.args.every((a) => typeof a === "string"))) errors.push(`${where}.args must be a list of strings`);
    if (!role || !cli) return;
    for (const name of made[i]!) {
      if (seen.has(name)) errors.push(`${where}: duplicate member name '${name}'`);
      seen.add(name);
      placed.push({ name, role });
    }
  });
  for (const role of ["advisor", "pi"] as const) {
    const found = placed.filter((p) => p.role === role);
    if (found.length !== 1) errors.push(`research.members must have exactly one ${role}${found.length ? ` (found ${found.length}: ${found.map((p) => p.name).join(", ")})` : ""}`);
  }
  for (const role of ["scout", "critic"] as const) {
    if (!placed.some((p) => p.role === role)) errors.push(`research.members must have at least one ${role}`);
  }
  return errors;
}
