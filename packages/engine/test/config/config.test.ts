import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configFromSaved, ConfigError, defaultConfig, loadConfig, userConfigPath, validateConfig } from "../../src/config/config.js";
import {
  clearConfiguration, ConfigurationError, filesConfiguration, readConfiguration, readResearch, resetResearchMembers, resetTeam, teamMembersSource, updateConfiguration,
  updateResearchMembers, updateTeam, type ConfigurationOptions, type ConfigurationView, type TeamEdit,
} from "../../src/config/configuration.js";
import { TEAM_DEFAULTS } from "../../src/team/config.js";
import { RESEARCH_DEFAULTS } from "../../src/research/config.js";
import { userConfigEnv } from "../helpers/config.js";
import { tempDir } from "../helpers/tmp.js";

const dirs: Array<{ cleanup(): void }> = [];
afterEach(() => {
  while (dirs.length) dirs.pop()!.cleanup();
});

function setup(dirYaml?: string, userYaml?: string) {
  const t = tempDir();
  dirs.push(t);
  const dir = join(t.path, "ws");
  const xdg = join(t.path, "xdg");
  mkdirSync(join(dir, ".agentduo"), { recursive: true });
  if (dirYaml !== undefined) writeFileSync(join(dir, ".agentduo", "config.yaml"), dirYaml);
  if (userYaml !== undefined) {
    mkdirSync(join(xdg, "agentduo"), { recursive: true });
    writeFileSync(join(xdg, "agentduo", "config.yaml"), userYaml);
  }
  return { dir, env: { ...userConfigEnv(xdg), HOME: t.path } as NodeJS.ProcessEnv };
}

describe("loadConfig", () => {
  it("layers defaults, user config and workspace config; gates are optional", () => {
    const { dir, env } = setup("codex:\n  model: gpt-ws\n", "codex:\n  model: gpt-user\nclaude:\n  model: opus\n");
    const { data, sources, warnings } = loadConfig({ dir, env });
    expect(data.codex.model).toBe("gpt-ws");
    expect(data.claude.model).toBe("opus");
    expect(data.gates).toEqual([]);
    expect(data.limits.agent_idle_timeout_sec).toBe(900);
    expect(data.limits.max_discussion_rounds).toBe(3);
    // No session flag by default: agentduo decides per call which sessions are kept (see the backends' buildArgs).
    expect(data.codex.args).toEqual([]);
    expect(data.claude.args).toEqual([]);
    expect(data.paths.runs_dir).toBe(".agentduo/runs");
    expect(sources).toHaveLength(2);
    expect(warnings).toEqual([]);
  });

  it("loads a v1 config with warnings only", () => {
    const { dir, env } = setup("permissions:\n  codex: read-only\nsafety:\n  protected_paths: [.env]\n  allow_dirty_worktree: true\nclaude:\n  extra_args: [--x]\n  read_only_tools: [Read]\n");
    const { warnings } = loadConfig({ dir, env });
    const text = warnings.join("\n");
    expect(text).toContain("unknown config key 'permissions' (ignored)");
    expect(text).toContain("unknown config key 'safety.protected_paths' (ignored)");
    expect(text).toContain("config key 'claude.extra_args' was renamed to 'claude.args' (ignored)");
    expect(text).toContain("unknown config key 'claude.read_only_tools' (ignored)");
  });

  it("defaults to the auto mode, plan approval in deep, and each mode's limits, and rejects what is not one", () => {
    const pipeline = defaultConfig().pipeline;
    expect(pipeline).toEqual({
      mode: "auto", plan_approval: "deep",
      modes: { fast: { plan_versions: 1, fix_rounds: 1 }, balanced: { plan_versions: 2, fix_rounds: 2 }, deep: { plan_versions: 3, fix_rounds: 3 } },
    });
    expect(defaultConfig().agents).toEqual({ builder: "claude", verifier: "codex" });
    // A run saved before the modes: merged over today's defaults.
    expect(configFromSaved({ claude: { model: "opus" } }).pipeline).toEqual(pipeline);
    const set = setup("pipeline:\n  mode: fast\n  plan_approval: always\n  modes:\n    fast:\n      fix_rounds: 4\n");
    expect(loadConfig(set).data.pipeline).toEqual({ ...pipeline, mode: "fast", plan_approval: "always", modes: { ...pipeline.modes, fast: { plan_versions: 1, fix_rounds: 4 } } });
    for (const [yaml, expected] of [
      ["pipeline:\n  mode: quick\n", "pipeline.mode must be one of auto, fast, balanced, deep"],
      ["pipeline:\n  plan_approval: sometimes\n", "pipeline.plan_approval must be one of deep, always, never"],
      ["pipeline:\n  modes:\n    deep:\n      plan_versions: 0\n", "pipeline.modes.deep.plan_versions must be a positive integer"],
      ["agents:\n  builder: gemini\n", "agents.builder must be one of codex, claude"],
    ]) {
      expect(() => loadConfig(setup(yaml)), yaml).toThrow(expected);
    }
  });

  it("reads the keys of agentduo 0.19 as today's, saying what each became", () => {
    const old = setup("agents:\n  planner: codex\n  plan_reviewer: claude\n  implementer: codex\n  code_reviewer: claude\npipeline:\n  profile: thorough\n" +
      "safety:\n  pause_before_implement: true\nquality_gates:\n  require_plan_approval: false\nlimits:\n  max_review_rounds: 5\n");
    const { data, warnings } = loadConfig(old);
    expect(data.agents).toEqual({ builder: "codex", verifier: "claude" });
    expect([data.pipeline.mode, data.pipeline.plan_approval]).toEqual(["deep", "always"]);
    expect(warnings.map((w) => w.slice(w.indexOf("config key")))).toEqual([
      "config key 'agents.implementer' is now 'agents.builder' (read as it)",
      "config key 'agents.code_reviewer' is now 'agents.verifier' (read as it)",
      "config key 'agents.planner' is gone: the builder plans now (ignored)",
      "config key 'agents.plan_reviewer' is gone: the verifier checks the plan now (ignored)",
      "config key 'pipeline.profile' is now 'pipeline.mode' (thorough read as deep)",
      "config key 'safety.pause_before_implement' is now 'pipeline.plan_approval' (read as always)",
      "config key 'quality_gates.require_plan_approval' is gone: the verifier checks a plan as the mode says, and pipeline.plan_approval says when you approve it (ignored)",
      "config key 'limits.max_review_rounds' is gone: each mode has its fix rounds (pipeline.modes.<mode>.fix_rounds) (ignored)",
    ]);
    // Today's keys win over the old ones in the same file; a run saved by 0.19 reads the same way.
    const both = setup("agents:\n  implementer: codex\n  builder: claude\npipeline:\n  profile: lightweight\n  mode: balanced\nsafety:\n  pause_before_implement: false\n");
    expect(loadConfig(both).data).toMatchObject({ agents: { builder: "claude" }, pipeline: { mode: "balanced", plan_approval: "deep" } });
    const saved = configFromSaved({ agents: { planner: "codex", plan_reviewer: "claude", implementer: "claude", code_reviewer: "codex" }, pipeline: { profile: "lightweight" } });
    expect([saved.agents, saved.pipeline.mode]).toEqual([{ builder: "claude", verifier: "codex" }, "fast"]);
  });

  it("accepts role_args per role and rejects unknown roles or non-string args", () => {
    const ok = setup("claude:\n  role_args:\n    implementer: [--permission-mode, acceptEdits]\n");
    expect(loadConfig({ dir: ok.dir, env: ok.env }).data.claude.role_args).toEqual({ implementer: ["--permission-mode", "acceptEdits"] });
    const badRole = setup("codex:\n  role_args:\n    hacker: [--x]\n");
    expect(() => loadConfig({ dir: badRole.dir, env: badRole.env })).toThrow("codex.role_args: unknown role 'hacker'");
    const badArgs = setup("claude:\n  role_args:\n    implementer: --x\n");
    expect(() => loadConfig({ dir: badArgs.dir, env: badArgs.env })).toThrow("claude.role_args.implementer must be a list of strings");
  });

  it("asks the user about Claude's permission prompts by default, and accepts deny", () => {
    const { dir, env } = setup();
    expect(loadConfig({ dir, env }).data.claude.permission_prompts).toBe("ask");
    const deny = setup("claude:\n  permission_prompts: deny\n");
    expect(loadConfig({ dir: deny.dir, env: deny.env }).data.claude.permission_prompts).toBe("deny");
    const bad = setup("claude:\n  permission_prompts: maybe\n");
    expect(() => loadConfig({ dir: bad.dir, env: bad.env })).toThrow("claude.permission_prompts must be 'ask' or 'deny'");
  });

  it("lets the agents ask questions by default, apart from the permission prompts, and reads a saved run's config from before the setting", () => {
    const { dir, env } = setup();
    expect(loadConfig({ dir, env }).data.clarification).toEqual({ enabled: true });
    const off = setup("clarification:\n  enabled: false\nclaude:\n  permission_prompts: ask\n");
    expect(loadConfig({ dir: off.dir, env: off.env }).data).toMatchObject({ clarification: { enabled: false }, claude: { permission_prompts: "ask" } });
    const bad = setup("clarification:\n  enabled: maybe\n");
    expect(() => loadConfig({ dir: bad.dir, env: bad.env })).toThrow("clarification.enabled must be true or false");
    // A run's config.json written before the setting existed takes today's default for it.
    const saved = JSON.parse(JSON.stringify(defaultConfig())) as Record<string, unknown>;
    delete saved.clarification;
    expect(configFromSaved(saved).clarification).toEqual({ enabled: true });
    expect(configFromSaved({ ...saved, clarification: { enabled: false } }).clarification).toEqual({ enabled: false });
  });

  it("takes a model and an effort per role, merged role by role, and refuses unknown roles, efforts or values", () => {
    const { dir, env } = setup("claude:\n  role_models:\n    plan_reviewer: opus\n    implementer: null\n  role_efforts:\n    plan_reviewer: high\n",
      "claude:\n  role_models:\n    implementer: sonnet\n    code_reviewer: haiku\ncodex:\n  role_efforts:\n    planner: minimal\n");
    const { data } = loadConfig({ dir, env });
    // The project's null hides the user config's sonnet: that step runs with Claude's own model again.
    expect(data.claude.role_models).toEqual({ plan_reviewer: "opus", implementer: null, code_reviewer: "haiku" });
    expect(data.claude.role_efforts).toEqual({ plan_reviewer: "high" });
    expect(data.codex).toMatchObject({ role_models: {}, role_efforts: { planner: "minimal" } });
    expect(defaultConfig().claude).toMatchObject({ role_models: {}, role_efforts: {} });
    expect(configFromSaved({ claude: { model: "opus" } }).claude).toMatchObject({ role_models: {}, role_efforts: {} });
    for (const [yaml, error] of [
      ["codex:\n  role_models:\n    hacker: o3\n", "codex.role_models: unknown role 'hacker'"],
      ["claude:\n  role_models:\n    implementer: 5\n", "claude.role_models.implementer must be a model name or null"],
      ["claude:\n  role_models:\n    implementer: two words\n", "claude.role_models.implementer must be a model name or null"],
      ["claude:\n  role_models: opus\n", "claude.role_models must be a mapping of role to a model"],
      ["claude:\n  role_efforts:\n    implementer: minimal\n", "claude.role_efforts.implementer must be one of low, medium, high, xhigh, max, or null"],
      ["codex:\n  role_efforts:\n    planner: huge\n", "codex.role_efforts.planner must be one of minimal, low, medium, high, xhigh, max, or null"],
    ] as const) {
      const bad = setup(yaml);
      expect(() => loadConfig({ dir: bad.dir, env: bad.env }), yaml).toThrow(error);
    }
  });

  it("merges role_args from several files role by role", () => {
    const { dir, env } = setup("claude:\n  role_args:\n    plan_reviewer: [--model, haiku]\n", "claude:\n  role_args:\n    implementer: [--permission-mode, acceptEdits]\n");
    expect(loadConfig({ dir, env }).data.claude.role_args).toEqual({
      implementer: ["--permission-mode", "acceptEdits"], plan_reviewer: ["--model", "haiku"],
    });
  });

  it("keeps defaults when a section or list is present but empty", () => {
    const { dir, env } = setup("codex:\nclaude:\n  args:\ngates:\n");
    const { data } = loadConfig({ dir, env });
    expect(data.codex.bin).toBe("codex");
    expect(data.claude.args).toEqual([]);
    expect(data.gates).toEqual([]);
  });

  it("type-checks values and names every config file in errors", () => {
    const cases: Array<[string, string]> = [
      ["gates: npm test\n", "gates must be a list"],
      ["limits: 5\n", "'limits' must be a mapping"],
      ["- a\n- b\n", "top level must be a mapping"],
      ["a: [1\n", "config.yaml"],
      ["codex:\n  bin: 5\n", "codex.bin must be a non-empty string"],
      ["quality_gates:\n  require_tests_pass: yes\n", "quality_gates.require_tests_pass must be true or false"],
      ["claude:\n  max_budget_usd: lots\n", "claude.max_budget_usd must be a positive number or null"],
      ["codex:\n  args: [1]\n", "codex.args must be a list of strings"],
      ["limits:\n  agent_idle_timeout_sec: -1\n", "limits.agent_idle_timeout_sec must be an integer >= 0"],
      ["limits:\n  max_planning_rounds: 0\n", "limits.max_planning_rounds must be a positive integer"],
      ["limits:\n  max_discussion_rounds: 0\n", "limits.max_discussion_rounds must be a positive integer"],
      ["limits:\n  max_run_tokens: 0\n", "limits.max_run_tokens must be a positive integer or null"],
      ["limits:\n  max_run_agent_calls: 2.5\n", "limits.max_run_agent_calls must be a positive integer or null"],
      ["limits:\n  max_run_minutes: soon\n", "limits.max_run_minutes must be a positive integer or null"],
      ["limits:\n  max_run_cost_usd: -1\n", "limits.max_run_cost_usd must be a positive number or null"],
      ["agents:\n  verifier: gemini\n", "agents.verifier must be one of codex, claude"],
      ["gates: [npm test]\n", "gates[0] needs 'name' and 'command'"],
    ];
    for (const [yaml, expected] of cases) {
      const { dir, env } = setup(yaml);
      expect(() => loadConfig({ dir, env }), yaml).toThrow(expected);
    }
    // A run's budget is off unless set; any positive amount (cost in dollars and cents) is one.
    expect(loadConfig(setup("")).data.limits).toMatchObject({ max_run_tokens: null, max_run_cost_usd: null, max_run_agent_calls: null, max_run_minutes: null });
    const budget = setup("limits:\n  max_run_tokens: 2000000\n  max_run_cost_usd: 12.5\n  max_run_agent_calls: 40\n  max_run_minutes: 90\n");
    expect(loadConfig(budget).data.limits).toMatchObject({ max_run_tokens: 2_000_000, max_run_cost_usd: 12.5, max_run_agent_calls: 40, max_run_minutes: 90 });
    const both = setup("", "limits:\n  max_retries: -1\n");
    expect(() => loadConfig({ dir: both.dir, env: both.env })).toThrow(join("xdg", "agentduo", "config.yaml"));
  });

  it("lets either CLI build or verify, also both the same one", () => {
    const { dir, env } = setup("agents:\n  builder: codex\n  verifier: codex\n");
    expect(loadConfig({ dir, env }).data.agents).toEqual({ builder: "codex", verifier: "codex" });
  });

  it("errors when --config points to a missing file", () => {
    const { dir, env } = setup();
    expect(() => loadConfig({ dir, env, configPath: join(dir, "missing.yaml") })).toThrow("config file not found");
  });
});

describe("saved configs and paths", () => {
  it("merges a saved config over the defaults", () => {
    const saved = defaultConfig() as unknown as Record<string, unknown>;
    delete (saved.limits as Record<string, unknown>).agent_idle_timeout_sec;
    (saved.codex as Record<string, unknown>).model = "gpt-saved";
    const cfg = configFromSaved(saved);
    expect(cfg.codex.model).toBe("gpt-saved");
    expect(cfg.limits.agent_idle_timeout_sec).toBe(900);
    expect(() => configFromSaved("nope")).toThrow(ConfigError);
  });

  it("finds the user config file per platform", () => {
    expect(userConfigPath({ XDG_CONFIG_HOME: "/x" }, "linux")).toBe(join("/x", "agentduo", "config.yaml"));
    expect(userConfigPath({ HOME: "/h" }, "darwin")).toBe(join("/h", ".config", "agentduo", "config.yaml"));
    expect(userConfigPath({ APPDATA: "C:\\AppData" }, "win32")).toContain("agentduo");
  });
});

describe("the team in Settings", () => {
  it("writes the team into a layer, keeping the file's comments, and refuses a team that could not start", () => {
    const { dir, env } = setup("# my project's settings\nlimits:\n  max_retries: 2\n");
    const o = { workspace: dir, env };
    // No file has a team yet: agentduo's own runs.
    expect(teamMembersSource(o)).toBeNull();
    const team = structuredClone(TEAM_DEFAULTS);
    team.members = [...team.members, { role: "qa", level: "senior", cli: "codex", name: "qa-lead" }];
    team.max_parallel = 5;
    updateTeam(o, "project", team);
    expect(teamMembersSource(o)).toBe("project");
    const text = readFileSync(join(dir, ".agentduo", "config.yaml"), "utf8");
    expect(text).toContain("# my project's settings");
    expect(text).toContain("max_retries: 2");
    const cfg = filesConfiguration(o);
    expect(cfg.team.members.at(-1)).toEqual({ role: "qa", level: "senior", cli: "codex", name: "qa-lead" });
    expect(cfg.team.max_parallel).toBe(5);
    const broken = structuredClone(TEAM_DEFAULTS);
    broken.members = broken.members.filter((m) => m.role !== "techlead");
    expect(() => updateTeam(o, "project", broken)).toThrow(/exactly one member whose role is of kind lead/);
    expect(filesConfiguration(o).team.max_parallel).toBe(5);
  });

  it("writes a role the team does without as null, so the merged team drops it, and writes it back when the team has it again", () => {
    const { dir, env } = setup("");
    const o = { workspace: dir, env };
    const team = structuredClone(TEAM_DEFAULTS) as TeamEdit;
    team.roles = { ...team.roles, qa: null, tester: { kind: "checker", description: "Tests every task." } };
    team.members = team.members.map((m) => (m.role === "qa" ? { ...m, role: "tester" } : m));
    updateTeam(o, "project", team);
    expect(readFileSync(join(dir, ".agentduo", "config.yaml"), "utf8")).toMatch(/qa: null/);
    const cfg = filesConfiguration(o);
    expect(Object.keys(cfg.team.roles)).toEqual(["pm", "techlead", "dev", "tester"]);
    expect(cfg.team.roles.tester).toEqual({ kind: "checker", description: "Tests every task." });
  });

  it("leaves out, rather than writes null, a removed role that only the file it saves into had", () => {
    const { dir, env } = setup("");
    const o = { workspace: dir, env };
    const withDesigner = structuredClone(TEAM_DEFAULTS) as TeamEdit;
    withDesigner.roles = { ...withDesigner.roles, designer: { kind: "worker" } };
    updateTeam({ workspace: null, env }, "global", { ...structuredClone(TEAM_DEFAULTS), roles: { ...TEAM_DEFAULTS.roles, shared: { kind: "worker" } } });
    updateTeam(o, "project", withDesigner);
    // Removed in Settings: designer was the project file's own, shared the user config's, qa agentduo's.
    const removed = structuredClone(TEAM_DEFAULTS) as TeamEdit;
    removed.roles = { pm: { kind: "pm" }, techlead: { kind: "lead" }, dev: { kind: "worker" }, qa: null, designer: null, shared: null, tester: { kind: "checker" } };
    removed.members = removed.members.map((m) => (m.role === "qa" ? { ...m, role: "tester" } : m));
    updateTeam(o, "project", removed);
    const text = readFileSync(join(dir, ".agentduo", "config.yaml"), "utf8");
    expect(text).not.toContain("designer");
    expect(text).toMatch(/qa: null/);
    expect(text).toMatch(/shared: null/);
    expect(Object.keys(filesConfiguration(o).team.roles)).toEqual(["pm", "techlead", "dev", "tester"]);
  });

  it("says which file's team holds: the project's over the user config's, and none when only other team keys are set", () => {
    const { dir, env } = setup("team:\n  max_parallel: 2\n");
    const o = { workspace: dir, env };
    expect(teamMembersSource(o)).toBeNull();
    updateTeam({ workspace: null, env }, "global", structuredClone(TEAM_DEFAULTS));
    expect(teamMembersSource(o)).toBe("global");
    updateTeam(o, "project", structuredClone(TEAM_DEFAULTS));
    expect(teamMembersSource(o)).toBe("project");
  });
});

describe("the team in Settings: a layer's team removed", () => {
  it("removes the project's team so the user config's holds there, keeping the file's other keys", () => {
    const { dir, env } = setup("# mine\nteam:\n  worktree:\n    setup: [npm ci]\nlimits:\n  max_retries: 2\n");
    const o = { workspace: dir, env };
    const everywhere = structuredClone(TEAM_DEFAULTS);
    everywhere.members = everywhere.members.map((m) => (m.role === "dev" ? { ...m, model: "sonnet" } : m));
    updateTeam({ workspace: null, env }, "global", everywhere);
    updateTeam(o, "project", structuredClone(TEAM_DEFAULTS));
    expect(teamMembersSource(o)).toBe("project");
    resetTeam(o, "project");
    expect(teamMembersSource(o)).toBe("global");
    expect(filesConfiguration(o).team.members.filter((m) => m.role === "dev").every((m) => m.model === "sonnet")).toBe(true);
    const text = readFileSync(join(dir, ".agentduo", "config.yaml"), "utf8");
    for (const kept of ["# mine", "max_retries: 2", "setup:"]) expect(text).toContain(kept);
    for (const gone of ["members:", "roles:", "levels:", "max_parallel"]) expect(text).not.toContain(gone);
    // Nothing to remove is no error.
    resetTeam(o, "project");
  });
});

describe("research members in Settings", () => {
  it("writes research.members whole into a layer, keeping the file's comments, says where they come from, and refuses a team that could not start", () => {
    const { dir, env } = setup("# my project's settings\nresearch:\n  max_parallel: 2\n");
    const o = { workspace: dir, env };
    // Nothing saved: agentduo's own members, at team.levels.
    expect(readResearch(o)).toMatchObject({ members: RESEARCH_DEFAULTS.members, membersFrom: null, saved: { global: false, project: false } });
    expect(readResearch(o).levels.senior).toBeDefined();
    const members = structuredClone(RESEARCH_DEFAULTS.members);
    members[2] = { role: "scout", level: "mid", cli: "claude", model: "sonnet", effort: "low", count: 2 };
    expect(updateResearchMembers(o, "project", members)).toMatchObject({ membersFrom: "project", saved: { project: true, global: false } });
    const text = readFileSync(join(dir, ".agentduo", "config.yaml"), "utf8");
    for (const kept of ["# my project's settings", "max_parallel: 2"]) expect(text).toContain(kept);
    expect(filesConfiguration(o).research.members[2]).toEqual({ role: "scout", level: "mid", cli: "claude", model: "sonnet", effort: "low", count: 2 });
    // One PI only, and an effort Claude takes: nothing is written.
    expect(() => updateResearchMembers(o, "project", [...members, { role: "pi", level: "senior", cli: "codex", name: "pi-2" }])).toThrow(/exactly one pi/);
    expect(() => updateResearchMembers(o, "project", [...members, { role: "critic", level: "senior", cli: "claude", effort: "minimal" }])).toThrow(/effort must be one of/);
    expect(filesConfiguration(o).research.members).toEqual(members);
  });

  it("takes the project's members over the user config's, and Reset removes a file's own so the other holds again", () => {
    const { dir, env } = setup("research:\n  max_parallel: 2\n");
    const o = { workspace: dir, env };
    const everywhere = structuredClone(RESEARCH_DEFAULTS.members).map((m) => (m.role === "critic" ? { ...m, effort: "high" } : m));
    updateResearchMembers({ workspace: null, env }, "global", everywhere);
    expect(readResearch(o)).toMatchObject({ membersFrom: "global", saved: { global: true, project: false } });
    updateResearchMembers(o, "project", structuredClone(RESEARCH_DEFAULTS.members));
    expect(readResearch(o).membersFrom).toBe("project");
    expect(resetResearchMembers(o, "project")).toMatchObject({ membersFrom: "global", members: everywhere });
    const text = readFileSync(join(dir, ".agentduo", "config.yaml"), "utf8");
    expect(text).toContain("max_parallel: 2");
    expect(text).not.toContain("members");
    // Nothing to remove is no error.
    resetResearchMembers(o, "project");
  });
});

describe("configuration service (the desktop's Settings)", () => {
  const read = (o: ConfigurationOptions) => readConfiguration(o);
  const entry = (v: ConfigurationView, key: string) => v.entries.find((e) => e.key === key)!;
  const file = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null);

  it("reads the user config alone when no project is open, and writes it", () => {
    const { env } = setup(undefined, "codex:\n  model: gpt-user\n");
    const o = { workspace: null, env };
    let v = read(o);
    expect(v.files.map((f) => [f.scope, f.exists])).toEqual([["global", true]]);
    expect(entry(v, "codex.model")).toMatchObject({ effective: "gpt-user", source: "global", global: { value: "gpt-user" }, project: null });
    expect(entry(v, "limits.max_retries")).toMatchObject({ effective: 1, source: "default", live: "next-run" });
    expect(v.storage).toMatchObject({ runsDir: null, source: "default" });
    v = updateConfiguration(o, "global", "limits.max_retries", 3);
    expect(entry(v, "limits.max_retries")).toMatchObject({ effective: 3, source: "global" });
    expect(file(userConfigPath(env))).toContain("max_retries: 3");
    expect(() => updateConfiguration(o, "project", "limits.max_retries", 2)).toThrow(ConfigurationError);
  });

  it("saves and clears a key over its spelling of agentduo 0.19, which the file then no longer has", () => {
    const { dir, env } = setup("agents:\n  implementer: codex\npipeline:\n  profile: thorough\nsafety:\n  pause_before_implement: true\n");
    const o = { workspace: dir, env };
    const project = join(dir, ".agentduo", "config.yaml");
    let v = updateConfiguration(o, "project", "agents.builder", "claude");
    expect(entry(v, "agents.builder")).toMatchObject({ effective: "claude", source: "project" });
    expect(file(project)).not.toContain("implementer");
    v = updateConfiguration(o, "project", "pipeline.plan_approval", "never");
    expect(file(project)).not.toContain("pause_before_implement");
    expect(entry(v, "pipeline.mode")).toMatchObject({ effective: "deep", source: "project" });
    v = clearConfiguration(o, "project", "pipeline.mode");
    expect(entry(v, "pipeline.mode")).toMatchObject({ effective: "auto", source: "default" });
    expect(file(project)).not.toContain("profile");
  });

  it("names each key's source, what the project hides, and the session's own values", () => {
    const { dir, env } = setup("claude:\n  model: opus\n  role_args:\n    implementer: [--permission-mode, auto]\n",
      "claude:\n  model: sonnet\n  role_args:\n    plan_reviewer: [--max-turns, '3']\nagents:\n  implementer: codex\n");
    const session = loadConfig({ dir, env, validate: false }).data;
    session.claude.max_budget_usd = 4;
    const v = read({ workspace: dir, env, session });
    expect(entry(v, "claude.model")).toMatchObject({ effective: "opus", source: "project", projectOverridesGlobal: true, global: { value: "sonnet" } });
    expect(entry(v, "claude.role_args.implementer")).toMatchObject({ source: "project", projectOverridesGlobal: false });
    expect(entry(v, "claude.role_args.plan_reviewer")).toMatchObject({ source: "global", effective: ["--max-turns", "3"] });
    expect(entry(v, "claude.role_args.planner")).toMatchObject({ source: "default", effective: null, removable: true });
    // The user config names the builder as agentduo 0.19 did: it is read, and shown, as the builder.
    expect(entry(v, "agents.builder")).toMatchObject({ source: "global", effective: "codex", live: "next-run", global: { value: "codex" } });
    expect(entry(v, "agents.verifier")).toMatchObject({ source: "default", effective: "codex" });
    expect(entry(v, "claude.max_budget_usd")).toMatchObject({ source: "session", effective: 4, session: { value: 4 } });
    expect(v.storage).toMatchObject({ runsDir: join(dir, ".agentduo", "runs"), value: ".agentduo/runs", source: "default" });
    expect(v.lockedBy).toBeNull();
  });

  it("shows and sets the questions switch by layer, from the next call, and a clear inherits it again", () => {
    const { dir, env } = setup(undefined, "clarification:\n  enabled: false\n");
    const o = { workspace: dir, env };
    let v = read(o);
    expect(entry(v, "clarification.enabled")).toMatchObject({ kind: "toggle", live: "next-call", removable: false, effective: false, source: "global", defaultValue: true });
    v = updateConfiguration(o, "project", "clarification.enabled", true);
    expect(entry(v, "clarification.enabled")).toMatchObject({ effective: true, source: "project", projectOverridesGlobal: true });
    expect(() => updateConfiguration(o, "project", "clarification.enabled", "yes")).toThrow(ConfigurationError);
    v = clearConfiguration(o, "project", "clarification.enabled");
    expect(entry(v, "clarification.enabled")).toMatchObject({ effective: false, source: "global" });
    // The key is deleted from the file, never written as null.
    expect(file(join(dir, ".agentduo", "config.yaml"))).not.toContain("clarification");
  });

  it("shows and sets a role's model and effort by layer: null uses the CLI's own again, a clear inherits", () => {
    const { dir, env } = setup(undefined, "claude:\n  role_models:\n    plan_reviewer: opus\n");
    const o = { workspace: dir, env };
    let v = read(o);
    expect(entry(v, "claude.role_models.plan_reviewer")).toMatchObject({ kind: "model", live: "next-call", removable: true, effective: "opus", source: "global" });
    expect(entry(v, "claude.role_models.implementer")).toMatchObject({ effective: null, source: "default", defaultValue: null });
    expect(entry(v, "codex.role_efforts.planner")).toMatchObject({ kind: "effort", live: "next-call", removable: true, effective: null });
    v = updateConfiguration(o, "project", "claude.role_models.plan_reviewer", null);
    expect(entry(v, "claude.role_models.plan_reviewer")).toMatchObject({ effective: null, source: "project", projectOverridesGlobal: true });
    v = clearConfiguration(o, "project", "claude.role_models.plan_reviewer");
    expect(entry(v, "claude.role_models.plan_reviewer")).toMatchObject({ effective: "opus", source: "global" });
    v = updateConfiguration(o, "project", "claude.role_efforts.implementer", "high");
    expect(entry(v, "claude.role_efforts.implementer")).toMatchObject({ effective: "high", source: "project" });
    expect(file(join(dir, ".agentduo", "config.yaml"))).toContain("implementer: high");
    expect(() => updateConfiguration(o, "project", "claude.role_efforts.implementer", "minimal")).toThrow("claude.role_efforts.implementer must be one of");
    expect(() => updateConfiguration(o, "project", "codex.role_models.planner", "two words")).toThrow(ConfigurationError);
  });

  it("clears a project key to inherit the user config again (never null), and tells null (the default) apart", () => {
    const { dir, env } = setup("# mine\nclaude:\n  model: opus\n", "claude:\n  model: sonnet\n");
    const o = { workspace: dir, env };
    const project = join(dir, ".agentduo", "config.yaml");
    let v = clearConfiguration(o, "project", "claude.model");
    expect(entry(v, "claude.model")).toMatchObject({ effective: "sonnet", source: "global", project: null });
    expect(file(project)).not.toMatch(/model|null/);
    expect(file(project)).toContain("# mine");
    // null is a value of its own: the CLI's default, set here, hiding the user config's model.
    v = updateConfiguration(o, "project", "claude.model", null);
    expect(entry(v, "claude.model")).toMatchObject({ effective: null, source: "project", project: { value: null }, projectOverridesGlobal: true });
    v = clearConfiguration(o, "project", "claude.model");
    expect(entry(v, "claude.model").effective).toBe("sonnet");
    // Per role: clearing the implementer's args leaves the other roles' as they were.
    updateConfiguration(o, "project", "codex.role_args.planner", ["--x"]);
    updateConfiguration(o, "global", "codex.role_args.code_reviewer", ["--y"]);
    v = clearConfiguration(o, "project", "codex.role_args.planner");
    expect(entry(v, "codex.role_args.planner")).toMatchObject({ effective: null, source: "default" });
    expect(entry(v, "codex.role_args.code_reviewer")).toMatchObject({ effective: ["--y"], source: "global" });
    // A global change never takes the project's values along.
    expect(file(userConfigPath(env))).not.toContain("opus");
  });

  it("shows a file that is not valid YAML with where it breaks, and leaves it alone", () => {
    const { dir, env } = setup("claude:\n  model: [opus\n", "codex:\n  model: gpt-user\n");
    const o = { workspace: dir, env };
    const project = join(dir, ".agentduo", "config.yaml");
    const v = read(o);
    const broken = v.files.find((f) => f.scope === "project")!;
    expect(broken.error?.message).toBeTruthy();
    expect(broken.error?.line).toBeGreaterThan(0);
    // The rest still shows.
    expect(entry(v, "codex.model")).toMatchObject({ effective: "gpt-user", source: "global" });
    expect(() => updateConfiguration(o, "project", "claude.model", "opus")).toThrow(/Fix the file by hand/);
    expect(() => clearConfiguration(o, "project", "claude.model")).toThrow(ConfigurationError);
    expect(file(project)).toBe("claude:\n  model: [opus\n");
    // The other file can still be changed.
    expect(entry(updateConfiguration(o, "global", "limits.max_retries", 2), "limits.max_retries").effective).toBe(2);
  });

  it("lets a config with wrong values be fixed one field at a time, and never saves a value that adds a problem", () => {
    const { dir, env } = setup("limits:\n  max_retries: lots\n  agent_timeout_sec: 0\n");
    const o = { workspace: dir, env };
    let v = read(o);
    expect(v.errors).toEqual(expect.arrayContaining(["limits.max_retries must be an integer >= 0", "limits.agent_timeout_sec must be a positive integer"]));
    expect(entry(v, "limits.max_retries").errors).toEqual(["limits.max_retries must be an integer >= 0"]);
    v = updateConfiguration(o, "project", "limits.max_retries", 2);
    expect(entry(v, "limits.max_retries")).toMatchObject({ effective: 2, errors: [] });
    expect(v.errors).toEqual(["limits.agent_timeout_sec must be a positive integer"]);
    v = updateConfiguration(o, "project", "limits.agent_timeout_sec", 600);
    expect(v.errors).toEqual([]);
    expect(() => validateConfig(loadConfig({ dir, env, validate: false }).data)).not.toThrow();
    // A value a key cannot take is refused before anything is written.
    const before = file(join(dir, ".agentduo", "config.yaml"));
    expect(() => updateConfiguration(o, "project", "agents.builder", "gemini")).toThrow("agents.builder must be one of codex, claude");
    expect(() => updateConfiguration(o, "project", "paths.runs_dir", "/tmp/x")).toThrow("not a setting");
    expect(file(join(dir, ".agentduo", "config.yaml"))).toBe(before);
  });

  it("writes research mode's limits and source lookups into a file, and refuses a value research: cannot have", () => {
    const { dir, env } = setup("research:\n  # fewer calls on a first try\n  max_parallel: 2\n");
    const o = { workspace: dir, env };
    const path = join(dir, ".agentduo", "config.yaml");
    expect(entry(read(o), "research.limits.shortlist")).toMatchObject({ kind: "positive", max: 5, live: "next-run", effective: 5, source: "default" });
    expect(entry(read(o), "research.max_parallel")).toMatchObject({ max: null, effective: 2, source: "project" });
    let v = updateConfiguration(o, "project", "research.limits.max_topics", 2);
    expect(entry(v, "research.limits.max_topics")).toMatchObject({ effective: 2, source: "project" });
    v = updateConfiguration(o, "project", "research.sources.resolvers", ["arxiv"]);
    expect(entry(v, "research.sources.resolvers")).toMatchObject({ kind: "resolvers", effective: ["arxiv"], defaultValue: ["arxiv", "crossref"] });
    v = updateConfiguration(o, "project", "research.sources.openalex_key_env", "OPENALEX_API_KEY");
    expect(entry(v, "research.sources.openalex_key_env")).toMatchObject({ kind: "env", effective: "OPENALEX_API_KEY" });
    // The other limits and the comment stay as they were.
    expect(loadConfig({ dir, env }).data.research).toMatchObject({
      max_parallel: 2, limits: { max_topics: 2, max_ideas: 12, shortlist: 5 }, sources: { resolvers: ["arxiv"], openalex_key_env: "OPENALEX_API_KEY" },
    });
    expect(file(path)).toContain("# fewer calls on a first try");
    const before = file(path);
    expect(() => updateConfiguration(o, "project", "research.limits.shortlist", 6)).toThrow("research.limits.shortlist must be an integer between 1 and 5");
    expect(() => updateConfiguration(o, "project", "research.sources.resolvers", ["scholar"])).toThrow("research.sources.resolvers must be a list of");
    expect(() => updateConfiguration(o, "project", "research.members", [])).toThrow("not a setting");
    expect(file(path)).toBe(before);
    v = clearConfiguration(o, "project", "research.limits.max_topics");
    expect(entry(v, "research.limits.max_topics")).toMatchObject({ effective: 5, source: "default" });
  });

  it("says when another process holds the workspace, and where the runs directory comes from", () => {
    const { dir, env } = setup("paths:\n  runs_dir: .runs\n");
    const runsDir = join(dir, ".runs");
    mkdirSync(runsDir, { recursive: true });
    // This process's lock is not another process's; a live other pid is.
    writeFileSync(join(runsDir, ".lock"), String(process.ppid));
    const v = read({ workspace: dir, env });
    expect(v.storage).toMatchObject({ runsDir, value: ".runs", source: "project" });
    expect(v.lockedBy).toBe(process.ppid);
    // A change is still written; that process reads it when it restarts.
    expect(entry(updateConfiguration({ workspace: dir, env }, "project", "claude.model", "opus"), "claude.model").effective).toBe("opus");
  });
});
