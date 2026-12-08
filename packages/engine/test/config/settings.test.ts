import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ConfigError, defaultConfig } from "../../src/config/config.js";
import { ClaudeBackend } from "../../src/agents/claude.js";
import { CodexBackend } from "../../src/agents/codex.js";
import { modeLabel, nextMode } from "../../src/chat/commands.js";
import {
  changeFor, checkSettingValue, clearSettings, describeSettings, permissionMode, saveGlobalSetting, saveSettings, SETTING_KEYS, settingKey, settings, supersedes,
  withChange,
} from "../../src/config/settings.js";
import { RESEARCH_DEFAULTS, researchConfigErrors } from "../../src/research/config.js";
import { tempDir } from "../helpers/tmp.js";

const dirs: Array<{ cleanup(): void }> = [];
afterEach(() => {
  while (dirs.length) dirs.pop()!.cleanup();
});

const claudeArgs = (cfg = defaultConfig(), role: "implementer" | "plan_reviewer" = "implementer") =>
  new ClaudeBackend(cfg.claude, "/ws").buildArgs({ schemaName: "implementation", lastMessageFile: "", role });
const codexArgs = (cfg = defaultConfig()) => new CodexBackend(cfg.codex, "/ws").buildArgs({ schemaName: "plan", lastMessageFile: "/x", role: "planner" });
const valueOf = (args: string[], flag: string) => args[args.lastIndexOf(flag) + 1];

describe("settings", () => {
  it("switches the implementer between Claude Code's modes: manual, acceptEdits and auto", () => {
    const cfg = defaultConfig();
    expect(permissionMode(cfg)).toBe("manual");
    settings.mode("acceptEdits").apply(cfg);
    expect(permissionMode(cfg)).toBe("acceptEdits");
    expect(valueOf(claudeArgs(cfg), "--permission-mode")).toBe("acceptEdits");
    expect(claudeArgs(cfg, "plan_reviewer")).not.toContain("--permission-mode");
    settings.mode("auto").apply(cfg);
    settings.mode("auto").apply(cfg);
    expect(permissionMode(cfg)).toBe("auto");
    expect(claudeArgs(cfg).filter((a) => a === "--permission-mode")).toHaveLength(1);
    expect(valueOf(claudeArgs(cfg), "--permission-mode")).toBe("auto");
    settings.mode("manual").apply(cfg);
    expect(claudeArgs(cfg)).not.toContain("--permission-mode");
    // A mode set for every Claude call still has to give way to manual for the implementer.
    cfg.claude.args = ["--permission-mode=acceptEdits"];
    expect(permissionMode(cfg)).toBe("acceptEdits");
    settings.mode("manual").apply(cfg);
    expect(permissionMode(cfg)).toBe("manual");
    // "default", Claude Code's older name for manual, which the versions agentduo supports all take.
    expect(valueOf(claudeArgs(cfg), "--permission-mode")).toBe("default");
    // A mode the chat does not offer is shown as Claude Code names it.
    cfg.claude.role_args.implementer = ["--permission-mode", "plan"];
    expect(permissionMode(cfg)).toBe("plan");
    cfg.claude.role_args.implementer = ["--permission-mode", "manual"];
    expect(permissionMode(cfg)).toBe("manual");
  });

  it("cycles the modes as Shift+Tab does in Claude Code, from any mode back to manual", () => {
    expect(nextMode("manual")).toBe("acceptEdits");
    expect(nextMode("acceptEdits")).toBe("auto");
    expect(nextMode("auto")).toBe("manual");
    expect(nextMode("plan")).toBe("manual");
    expect(modeLabel("acceptEdits")).toBe("Edit automatically");
    expect(modeLabel("bypassPermissions")).toBe("bypassPermissions");
  });

  it("sets Claude's model and effort, its allow and deny rules, and extra directories", () => {
    const cfg = defaultConfig();
    cfg.claude.args = ["--no-session-persistence"]; // an arg of the user's own, which no setting touches
    settings.claudeModel("opus").apply(cfg);
    settings.claudeEffort("high").apply(cfg);
    settings.claudeEffort("max").apply(cfg);
    settings.claudeRule("allow", "Bash(npm test:*)").apply(cfg);
    settings.claudeRule("allow", "Bash(npm test:*)").apply(cfg);
    settings.claudeRule("deny", "Bash(git push:*)").apply(cfg);
    settings.claudeAddDir("../shared").apply(cfg);
    const args = claudeArgs(cfg, "plan_reviewer");
    expect(valueOf(args, "--model")).toBe("opus");
    expect(args.filter((a) => a === "--effort")).toHaveLength(1);
    expect(valueOf(args, "--effort")).toBe("max");
    expect(args.filter((a) => a === "Bash(npm test:*)")).toHaveLength(1);
    expect(valueOf(args, "--allowedTools")).toBe("Bash(npm test:*)");
    expect(valueOf(args, "--disallowedTools")).toBe("Bash(git push:*)");
    expect(valueOf(args, "--add-dir")).toBe("../shared");
    settings.claudeRemoveRule("Bash(npm test:*)").apply(cfg);
    expect(claudeArgs(cfg)).not.toContain("Bash(npm test:*)");
    settings.claudeModel(null).apply(cfg);
    settings.claudeEffort(null).apply(cfg);
    expect(claudeArgs(cfg)).not.toContain("--effort");
    expect(cfg.claude.model).toBeNull();
    expect(cfg.claude.args).toContain("--no-session-persistence");
  });

  it("sets Codex's model, reasoning effort and permission preset", () => {
    const cfg = defaultConfig();
    cfg.codex.args = ["--ephemeral"]; // an arg of the user's own, which no setting touches
    settings.codexModel("gpt-5.5", "high").apply(cfg);
    settings.codexModel("gpt-5.5", "xhigh").apply(cfg);
    settings.codexPermissions("auto").apply(cfg);
    let args = codexArgs(cfg);
    expect(valueOf(args, "--model")).toBe("gpt-5.5");
    expect(args.filter((a) => a.startsWith("model_reasoning_effort="))).toEqual(["model_reasoning_effort=xhigh"]);
    expect(valueOf(args, "--sandbox")).toBe("workspace-write");
    settings.codexPermissions("read-only").apply(cfg);
    settings.codexPermissions("full-access").apply(cfg);
    args = codexArgs(cfg);
    expect(args.filter((a) => a === "--sandbox")).toHaveLength(1);
    expect(valueOf(args, "--sandbox")).toBe("danger-full-access");
    settings.codexPermissions("default").apply(cfg);
    expect(codexArgs(cfg)).not.toContain("--sandbox");
    expect(cfg.codex.args).toContain("--ephemeral");
  });

  it("describes the settings both agents run with", () => {
    const cfg = defaultConfig();
    settings.mode("auto").apply(cfg);
    settings.claudeRule("allow", "Bash(npm test:*)").apply(cfg);
    settings.codexModel("gpt-5.5", "high").apply(cfg);
    const text = describeSettings(cfg);
    for (const s of ["Claude", "model: default", "mode: auto", "allow: Bash(npm test:*)", "Codex", "model: gpt-5.5", "effort: high",
      "permissions: default", "Agents  builder: claude · verifier: codex · pipeline mode: auto · plan approval: deep"]) expect(text).toContain(s);
  });

  it("names the steps that run with a model or effort of their own, as the CLI that plays them has it", () => {
    const cfg = defaultConfig();
    expect(describeSettings(cfg)).not.toContain("Steps");
    cfg.claude.role_models = { planner: "opus", implementer: "sonnet", code_reviewer: "haiku" };
    cfg.claude.role_efforts = { planner: "high" };
    cfg.codex.role_efforts = { plan_reviewer: "xhigh", implementer: "low" };
    const steps = describeSettings(cfg).split("\n").find((l) => l.startsWith("Steps"));
    // Codex does not implement here, nor Claude review, so those are not in effect.
    expect(steps).toBe("Steps   planning: opus, effort high · plan check: effort xhigh · implementation: sonnet");
  });

  it("saves only the keys a setting touches, and keeps the comments of the file", () => {
    const t = tempDir();
    dirs.push(t);
    const file = join(t.path, "ws", ".agentduo", "config.yaml");
    mkdirSync(join(t.path, "ws", ".agentduo"), { recursive: true });
    writeFileSync(file, "# my notes\ngates:\n  - name: tests # keep me\n    command: npm test\n");
    const cfg = defaultConfig();
    const change = settings.mode("acceptEdits");
    change.apply(cfg);
    saveSettings(file, cfg, change.paths);
    const model = settings.codexModel("gpt-5.5", null);
    model.apply(cfg);
    saveSettings(file, cfg, model.paths);
    const text = readFileSync(file, "utf8");
    for (const s of ["# my notes", "# keep me", "implementer:", "acceptEdits", "model: gpt-5.5"]) expect(text).toContain(s);
    expect(text).not.toContain("max_planning_rounds");
    const fresh = join(t.path, "other", ".agentduo", "config.yaml");
    saveSettings(fresh, cfg, settings.claudeModel("opus").paths);
    expect(readFileSync(fresh, "utf8")).toContain("claude:");
  });

  it("saves a --global change to what the user config says, and names the keys the workspace config overrides", () => {
    const t = tempDir();
    dirs.push(t);
    const user = join(t.path, "xdg", "agentduo", "config.yaml");
    const ws = join(t.path, "ws", ".agentduo", "config.yaml");
    mkdirSync(join(t.path, "ws", ".agentduo"), { recursive: true });
    writeFileSync(ws, "claude:\n  args: [--no-session-persistence, --verbose]\n  role_args:\n    plan_reviewer: [--max-turns, '3']\ncodex:\n  model: o3\n");
    expect(saveGlobalSetting(user, ws, settings.claudeEffort("high"))).toEqual(["claude.args"]);
    let text = readFileSync(user, "utf8");
    expect(text).toContain("--effort");
    expect(text).not.toContain("--verbose");
    expect(saveGlobalSetting(user, ws, settings.claudeModel("opus"))).toEqual([]);
    // Per role: the workspace's plan_reviewer flags leave the user's implementer mode in force.
    expect(saveGlobalSetting(user, ws, settings.mode("auto"))).toEqual([]);
    expect(saveGlobalSetting(user, ws, settings.codexModel("gpt-5.5", "high"))).toEqual(["codex.model"]);
    text = readFileSync(user, "utf8");
    for (const s of ["model: opus", "auto", "model: gpt-5.5", "model_reasoning_effort=high"]) expect(text).toContain(s);
    expect(text).not.toContain("plan_reviewer");
    writeFileSync(ws, "claude:\n  role_args:\n    implementer: [--permission-mode, acceptEdits]\n");
    expect(saveGlobalSetting(user, ws, settings.mode("auto"))).toEqual(["claude.role_args.implementer"]);
    // The same file both ways (duo --config on the user config): nothing hides it.
    expect(saveGlobalSetting(user, user, settings.claudeModel("haiku"))).toEqual([]);
  });

  it("says when each change reaches work that is going: agent options from the next call, roles and limits from the next run", () => {
    const now = [settings.mode("auto"), settings.claudeModel("opus"), settings.claudeEffort("high"), settings.claudeRule("allow", "Read"), settings.claudeRemoveRule("Read"),
      settings.claudeAddDir("/x"), settings.codexModel("gpt-5.5", null), settings.codexPermissions("auto")];
    expect(now.map((c) => c.live)).toEqual(Array(now.length).fill("next-call"));
    const live = Object.fromEntries(SETTING_KEYS.map((k) => [k.key, k.live]));
    for (const key of ["claude.bin", "codex.bin", "claude.model", "codex.args", "claude.role_args.implementer", "codex.role_args.code_reviewer", "claude.max_budget_usd",
      "claude.permission_prompts", "clarification.enabled", "claude.role_models.plan_reviewer", "codex.role_models.planner", "claude.role_efforts.implementer", "codex.role_efforts.code_reviewer",
    ]) expect(live[key], key).toBe("next-call");
    for (const key of ["agents.builder", "agents.verifier", "pipeline.mode", "pipeline.plan_approval", "pipeline.modes.fast.fix_rounds", "pipeline.modes.deep.plan_versions",
      "limits.max_retries", "limits.agent_timeout_sec", "limits.max_consecutive_gate_failures", "limits.max_discussion_rounds", "limits.max_planning_rounds",
    ]) expect(live[key], key).toBe("next-run");
    for (const key of ["agents.planner", "agents.implementer", "limits.max_review_rounds", "pipeline.profile"]) expect(settingKey(key), key).toBeNull();
    // The workspace lock lives in the runs directory: Settings never moves it.
    expect(settingKey("paths.runs_dir")).toBeNull();
    expect(SETTING_KEYS.filter((k) => k.key.startsWith("limits."))).toHaveLength(Object.keys(defaultConfig().limits).length);
  });

  it("changes research mode's team size, limits and source lookups from the next run, checked as research: is", () => {
    const research = SETTING_KEYS.filter((k) => k.key.startsWith("research."));
    expect(research.map((k) => k.key)).toEqual([
      "research.max_parallel", ...Object.keys(RESEARCH_DEFAULTS.limits).map((name) => `research.limits.${name}`), "research.sources.resolvers", "research.sources.openalex_key_env",
    ]);
    for (const k of research) expect(k.live, k.key).toBe("next-run");
    // Who plays which role is not a Settings key: research.members stays in the files.
    expect(settingKey("research.members")).toBeNull();
    const cfg = defaultConfig();
    settings.value("research.max_parallel", 2).apply(cfg);
    settings.value("research.limits.shortlist", 3).apply(cfg);
    settings.value("research.limits.max_duels", 0).apply(cfg);
    settings.value("research.sources.resolvers", ["crossref", "openalex"]).apply(cfg);
    settings.value("research.sources.openalex_key_env", "OPENALEX_API_KEY").apply(cfg);
    expect(cfg.research).toMatchObject({
      max_parallel: 2, limits: { ...RESEARCH_DEFAULTS.limits, shortlist: 3, max_duels: 0 }, sources: { resolvers: ["crossref", "openalex"], openalex_key_env: "OPENALEX_API_KEY" },
    });
    settings.value("research.sources.resolvers", []).apply(cfg);
    settings.value("research.sources.openalex_key_env", null).apply(cfg);
    expect(cfg.research.sources).toEqual({ resolvers: [], openalex_key_env: null });
    expect(researchConfigErrors(cfg.research, cfg.team.levels)).toEqual([]);
    // The loops a critic ends take a number of versions, or until_agreed; no other limit does.
    for (const name of ["max_plan_rounds", "max_contract_rounds", "max_paper_rounds"]) {
      expect(settingKey(`research.limits.${name}`)!.kind).toBe("rounds");
      expect(checkSettingValue(settingKey(`research.limits.${name}`)!, "until_agreed")).toBeNull();
      expect(checkSettingValue(settingKey(`research.limits.${name}`)!, 4)).toBeNull();
      expect(checkSettingValue(settingKey(`research.limits.${name}`)!, 0)).toBe(`research.limits.${name} must be a positive integer or until_agreed`);
    }
    // Fix rounds: a count (none included) or until_agreed.
    const fixes = settingKey("research.limits.max_fix_rounds")!;
    expect(fixes.kind).toBe("fixes");
    expect([checkSettingValue(fixes, "until_agreed"), checkSettingValue(fixes, 0), checkSettingValue(fixes, 3)]).toEqual([null, null, null]);
    expect(checkSettingValue(fixes, -1)).toBe("research.limits.max_fix_rounds must be an integer >= 0 or until_agreed");
    settings.value("research.limits.max_fix_rounds", "until_agreed").apply(cfg);
    expect(cfg.research.limits.max_fix_rounds).toBe("until_agreed");
    expect(() => settings.value("research.limits.max_idea_rounds", "until_agreed"), "max_idea_rounds").toThrow(ConfigError);
    settings.value("research.limits.max_plan_rounds", "until_agreed").apply(cfg);
    expect(cfg.research.limits.max_plan_rounds).toBe("until_agreed");
    expect(researchConfigErrors(cfg.research, cfg.team.levels)).toEqual([]);
    expect(checkSettingValue(settingKey("research.limits.shortlist")!, 5)).toBeNull();
    expect(checkSettingValue(settingKey("research.limits.shortlist")!, 6)).toBe("research.limits.shortlist must be an integer between 1 and 5");
    expect(checkSettingValue(settingKey("research.sources.resolvers")!, ["scholar"])).toBe("research.sources.resolvers must be a list of arxiv, crossref, openalex");
    expect(checkSettingValue(settingKey("research.sources.openalex_key_env")!, "my key"))
      .toBe("research.sources.openalex_key_env must be the name of an environment variable, or null");
    for (const [key, value] of [
      ["research.limits.shortlist", 0], ["research.max_parallel", 0], ["research.limits.max_topics", 1.5], ["research.limits.max_duels", -1],
      ["research.sources.resolvers", "arxiv"], ["research.sources.resolvers", [1]], ["research.sources.openalex_key_env", ""], ["research.sources.openalex_key_env", 3],
    ] as const) expect(() => settings.value(key, value), `${key}=${JSON.stringify(value)}`).toThrow(ConfigError);
    // Every value Settings accepts is one research: accepts, and the other way round.
    for (const shortlist of [1, 5]) expect(researchConfigErrors({ ...cfg.research, limits: { ...cfg.research.limits, shortlist } }, cfg.team.levels), String(shortlist)).toEqual([]);
    expect(researchConfigErrors({ ...cfg.research, limits: { ...cfg.research.limits, shortlist: 6 } }, cfg.team.levels)).not.toEqual([]);
  });

  it("sets a key whole, in place, and checks its value as the config does", () => {
    const cfg = defaultConfig();
    const claude = cfg.claude;
    const roles = cfg.claude.role_args;
    settings.value("claude.bin", "/opt/claude").apply(cfg);
    settings.value("claude.args", ["--verbose"]).apply(cfg);
    settings.value("claude.role_args.plan_reviewer", ["--max-turns", "3"]).apply(cfg);
    settings.value("agents.builder", "codex").apply(cfg);
    settings.value("limits.max_retries", 0).apply(cfg);
    settings.value("claude.max_budget_usd", 2.5).apply(cfg);
    const modes = cfg.pipeline.modes;
    settings.value("pipeline.mode", "fast").apply(cfg);
    settings.value("pipeline.plan_approval", "always").apply(cfg);
    settings.value("pipeline.modes.fast.fix_rounds", 3).apply(cfg);
    expect(cfg.pipeline).toMatchObject({ mode: "fast", plan_approval: "always", modes: { fast: { plan_versions: 1, fix_rounds: 3 } } });
    expect(cfg.pipeline.modes).toBe(modes);
    // Like the agents and limits: a run keeps the mode it started with.
    expect(settings.value("pipeline.mode", "deep").live).toBe("next-run");
    expect(() => settings.value("pipeline.mode", "quick")).toThrow("pipeline.mode must be one of auto, fast, balanced, deep");
    expect(() => settings.value("pipeline.plan_approval", "sometimes")).toThrow("pipeline.plan_approval must be one of deep, always, never");
    // The backends hold cfg.claude and its role_args: they keep their identity.
    expect(cfg.claude).toBe(claude);
    expect(cfg.claude.role_args).toBe(roles);
    expect(cfg.claude).toMatchObject({ bin: "/opt/claude", args: ["--verbose"], max_budget_usd: 2.5, role_args: { plan_reviewer: ["--max-turns", "3"] } });
    expect([cfg.agents.builder, cfg.limits.max_retries]).toEqual(["codex", 0]);
    settings.value("claude.role_args.plan_reviewer", undefined).apply(cfg);
    expect(cfg.claude.role_args).toEqual({});
    const args = ["--a"];
    settings.value("codex.args", args).apply(cfg);
    args.push("--b");
    expect(cfg.codex.args).toEqual(["--a"]);
    for (const [key, value] of [["limits.max_retries", -1], ["limits.agent_timeout_sec", 0], ["pipeline.modes.deep.fix_rounds", 1.5], ["agents.verifier", "gemini"],
      ["claude.args", "--x"], ["claude.args", [1]], ["claude.bin", ""], ["claude.permission_prompts", "maybe"], ["claude.max_budget_usd", -2], ["codex.model", "two words"]] as const) {
      expect(() => settings.value(key, value), `${key}=${JSON.stringify(value)}`).toThrow(ConfigError);
    }
    // The agents' questions: a switch of its own, in place and idempotent, apart from the permission prompts.
    const prompts = cfg.claude.permission_prompts;
    const clarification = cfg.clarification;
    for (const _ of [1, 2]) settings.value("clarification.enabled", false).apply(cfg);
    expect(cfg.clarification).toBe(clarification);
    expect([cfg.clarification.enabled, cfg.claude.permission_prompts]).toEqual([false, prompts]);
    expect(settings.value("clarification.enabled", true).live).toBe("next-call");
    for (const bad of ["yes", 1, null]) expect(() => settings.value("clarification.enabled", bad), String(bad)).toThrow("clarification.enabled must be true or false");
    expect(() => settings.value("clarification.enabled", undefined)).toThrow("cannot be removed");
    expect(() => settings.value("paths.runs_dir", "/elsewhere")).toThrow("not a setting");
    expect(() => settings.value("claude.bin", undefined)).toThrow("cannot be removed");
    expect(checkSettingValue(settingKey("limits.agent_idle_timeout_sec")!, 0)).toBeNull();
    expect(checkSettingValue(settingKey("claude.model")!, null)).toBeNull();
    // A run's budget: a positive amount, or null for no limit; it reaches only runs started after the change.
    for (const key of ["limits.max_run_tokens", "limits.max_run_agent_calls", "limits.max_run_minutes", "limits.max_run_cost_usd"]) {
      expect(settingKey(key), key).toMatchObject({ live: "next-run" });
      expect(checkSettingValue(settingKey(key)!, null), key).toBeNull();
      expect(checkSettingValue(settingKey(key)!, 0), key).not.toBeNull();
    }
    expect(checkSettingValue(settingKey("limits.max_run_tokens")!, 1.5)).toBe("limits.max_run_tokens must be a positive integer or null");
    expect(checkSettingValue(settingKey("limits.max_run_cost_usd")!, 1.5)).toBeNull();
  });

  it("sets a step's model and effort in place, each CLI's efforts checked as its own", () => {
    const cfg = defaultConfig();
    const models = cfg.claude.role_models;
    settings.value("claude.role_models.plan_reviewer", "opus").apply(cfg);
    settings.value("claude.role_efforts.plan_reviewer", "max").apply(cfg);
    settings.value("codex.role_efforts.planner", "minimal").apply(cfg);
    settings.value("codex.role_models.planner", null).apply(cfg);
    // The backends hold cfg.claude and read its mappings at each call.
    expect(cfg.claude.role_models).toBe(models);
    expect(cfg.claude).toMatchObject({ role_models: { plan_reviewer: "opus" }, role_efforts: { plan_reviewer: "max" } });
    expect(cfg.codex).toMatchObject({ role_models: { planner: null }, role_efforts: { planner: "minimal" } });
    settings.value("claude.role_models.plan_reviewer", undefined).apply(cfg);
    expect(cfg.claude.role_models).toEqual({});
    expect(settingKey("claude.role_efforts.planner")).toMatchObject({ kind: "effort", removable: true });
    expect(checkSettingValue(settingKey("claude.role_efforts.planner")!, null)).toBeNull();
    expect(checkSettingValue(settingKey("claude.role_efforts.planner")!, "minimal")).toBe("claude.role_efforts.planner must be one of low, medium, high, xhigh, max, or null");
    expect(checkSettingValue(settingKey("codex.role_efforts.planner")!, "minimal")).toBeNull();
    expect(() => settings.value("claude.role_models.implementer", "two words")).toThrow(ConfigError);
  });

  it("drops an earlier change once a later one sets the same keys whole, so a replay never brings it back", () => {
    const rule = settings.claudeRule("allow", "Read");
    const whole = settings.value("claude.args", ["--x"]);
    expect(supersedes(whole, rule)).toBe(true);
    expect(supersedes(rule, whole)).toBe(false);
    // codexModel also sets codex.model: a change of codex.args alone leaves it.
    expect(supersedes(settings.value("codex.args", []), settings.codexModel("o3", "high"))).toBe(false);
    expect(supersedes(settings.value("claude.role_args.implementer", ["--y"]), settings.mode("auto"))).toBe(true);
    const list = withChange(withChange(withChange([], rule), settings.claudeModel("opus")), whole);
    expect(list).toEqual([expect.objectContaining({ paths: [["claude", "model"]] }), whole]);
    const cfg = defaultConfig();
    for (const c of [...list, ...list]) c.apply(cfg);
    expect(cfg.claude.args).toEqual(["--x"]);
    expect(changeFor({ target: "claude.model" })).toBeNull();
    expect(changeFor({ target: "codex.permissions", preset: "read-only" })?.paths).toEqual([["codex", "args"]]);
  });

  it("removes a key from a config file to inherit again, with its comments kept and no null left behind", () => {
    const t = tempDir();
    dirs.push(t);
    const file = join(t.path, "ws", ".agentduo", "config.yaml");
    mkdirSync(join(t.path, "ws", ".agentduo"), { recursive: true });
    writeFileSync(file, "# mine\nclaude:\n  model: opus # keep\n  role_args:\n    implementer: [--permission-mode, auto]\nlimits:\n  max_retries: 2\n");
    expect(clearSettings(file, [["claude", "role_args", "implementer"]])).toBe(true);
    let text = readFileSync(file, "utf8");
    expect(text).not.toContain("role_args");
    expect(text).not.toContain("null");
    for (const s of ["# mine", "model: opus # keep", "max_retries: 2"]) expect(text).toContain(s);
    expect(clearSettings(file, [["claude", "model"], ["limits", "max_retries"]])).toBe(true);
    text = readFileSync(file, "utf8");
    expect(text).not.toMatch(/claude:|limits:|null/);
    expect(clearSettings(file, [["codex", "model"]])).toBe(false);
    expect(clearSettings(join(t.path, "none.yaml"), [["codex", "model"]])).toBe(false);
    // A mode removed for the implementer is removed from the file, never written as null.
    const cfg = defaultConfig();
    writeFileSync(file, "claude:\n  role_args:\n    implementer: [--permission-mode, auto]\n    planner: [--x]\n");
    const manual = settings.mode("manual");
    cfg.claude.role_args = { implementer: ["--permission-mode", "auto"], planner: ["--x"] };
    manual.apply(cfg);
    saveSettings(file, cfg, manual.paths);
    text = readFileSync(file, "utf8");
    expect(text).not.toContain("implementer");
    expect(text).toContain("planner");
    writeFileSync(file, "claude: [unclosed\n");
    expect(() => clearSettings(file, [["claude", "model"]])).toThrow(ConfigError);
    expect(readFileSync(file, "utf8")).toBe("claude: [unclosed\n");
  });
});
