import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { initialState } from "@agentduo/host/viewState";
import { chatStatus } from "../src/renderer/chat.js";
import { activityOf } from "../src/main/projects.js";
import type { ClarificationRequest } from "@agentduo/engine/clarification/clarification";
import { documentParts, gateActivities } from "../src/renderer/inspector.js";
import { needsSignIn, readyToGo } from "../src/renderer/onboarding.js";
import { readConfiguration } from "@agentduo/engine/config/configuration";
import { checkSettingValue, settingKey } from "@agentduo/engine/config/settings";
import { CLAUDE_MODELS } from "@agentduo/engine/chat/commands";
import { addableOptions, argumentRows, argumentTokens } from "../src/renderer/argumentOptions.js";
import {
  ABOUT_LINKS, aboutFacts, CHOICES, cliAccount, cliStateWord, CONFIG_GROUPS, editorKind, effortChoices, formatValue, groupOf, modelChoices, parseEditorValue, RESOLVER_NAMES,
  globalSwitch, resolversAfter, roundsShown, settingHelp, settingLabel, settingUnit, sourceText, stepRows, latestText, setupAction, setupQuestion, commandText, runLine,
} from "../src/renderer/settings.js";
import { accountRefreshTitle, projectBusy } from "../src/renderer/sidebar.js";
import { turnEnded, UsageStore } from "../src/renderer/usage.js";
import type { AccountUsage } from "@agentduo/host/protocol";
import { sidebarWidth, splitDragged, teamSplit } from "../src/renderer/resizer.js";
import { nextPanels, roleProblem, roleUsers, withoutRole } from "../src/renderer/team-roles.js";
import { researchNames, researchReadiness } from "../src/renderer/research-members.js";
import { RESEARCH_DEFAULTS } from "@agentduo/engine/research/config";
import { TEAM_DEFAULTS } from "@agentduo/engine/team/config";
import { clampFontSize, resolveTheme } from "../src/renderer/theme.js";
import { restartQuestion, updateAction, updateLine, updateNotice } from "../src/renderer/update.js";
import { LINKS, type CliStatus, type ConversationItem } from "../src/shared/protocol.js";
import type { UsageState } from "@agentduo/engine/system/usage";

const temps: string[] = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

/** A workspace whose config file says `yaml`, and a user config of its own (`userYaml`) on every OS. */
function configDirs(yaml: string, userYaml = ""): { dir: string; env: NodeJS.ProcessEnv } {
  const root = mkdtempSync(join(tmpdir(), "agentduo-desktop-renderer-"));
  temps.push(root);
  const dir = join(root, "ws");
  mkdirSync(join(dir, ".agentduo"), { recursive: true });
  mkdirSync(join(root, "config", "agentduo"), { recursive: true });
  writeFileSync(join(dir, ".agentduo", "config.yaml"), yaml);
  writeFileSync(join(root, "config", "agentduo", "config.yaml"), userYaml);
  return { dir, env: { HOME: root, XDG_CONFIG_HOME: join(root, "config"), APPDATA: join(root, "config") } };
}

describe("theme", () => {
  it("resolves system to what the system says, and keeps an explicit choice", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
  });
  it("keeps the font size in range", () => {
    expect(clampFontSize(4)).toBe(11);
    expect(clampFontSize(40)).toBe(20);
    expect(clampFontSize("x")).toBe(14);
  });
  it("keeps the sidebar between its limits, and leaves the chat room in a narrow window", () => {
    expect(sidebarWidth(300, 1400)).toBe(300);
    expect(sidebarWidth(100, 1400)).toBe(180);
    expect(sidebarWidth(900, 1400)).toBe(480);
    expect(sidebarWidth(300.4, 1400)).toBe(300);
    expect(sidebarWidth(400, 700)).toBe(340);
    expect(sidebarWidth(400, 400)).toBe(180);
    expect(sidebarWidth(Number.NaN, 1400)).toBe(248);
  });
  it("keeps Settings → Team's split between its limits, in whole percents, and follows a drag by its share of the width", () => {
    expect(teamSplit(60)).toBe(60);
    expect(teamSplit(10)).toBe(35);
    expect(teamSplit(99)).toBe(75);
    expect(teamSplit(52.6)).toBe(53);
    expect(teamSplit(Number.NaN)).toBe(60);
    // 1000px wide: 100px to the left is 10 points off the Team column.
    expect(teamSplit(splitDragged(60, -100, 1000))).toBe(50);
    expect(splitDragged(60, 50, 0)).toBe(60);
  });
});

describe("settings editors", () => {
  it("picks an editor by the setting's kind, not by the value it has now", () => {
    const kinds = Object.fromEntries(readConfiguration({ workspace: null, env: { HOME: "/nowhere", XDG_CONFIG_HOME: "/nowhere/config" } }).entries.map((e) => [e.key, editorKind(e)]));
    expect(kinds).toMatchObject({
      "pipeline.modes.fast.fix_rounds": "number", "claude.max_budget_usd": "number", "claude.permission_prompts": "choice", "agents.builder": "choice",
      "codex.args": "list", "claude.role_args.implementer": "list", "claude.model": "text", "codex.bin": "text",
      "claude.role_models.implementer": "text", "codex.role_efforts.planner": "choice", "clarification.enabled": "choice",
    });
    // The questions switch sits with the workflow's roles, is labelled as what it does and is checked as a true/false.
    expect([groupOf("clarification.enabled"), settingLabel("clarification.enabled"), editorKind({ kind: "toggle" })]).toEqual(["agents", "Questions from the agents", "choice"]);
    expect([checkSettingValue(settingKey("clarification.enabled")!, false), checkSettingValue(settingKey("clarification.enabled")!, "off")])
      .toEqual([null, "clarification.enabled must be true or false"]);
    // The usage summary: on General (no Configuration tab of its own), off unless turned on.
    expect([groupOf("display.usage_summary"), settingLabel("display.usage_summary"), kinds["display.usage_summary"]]).toEqual(["general", "Usage summary", "choice"]);
    expect(CONFIG_GROUPS.some((g) => g.id === "general" || g.cards.some((c) => c.keys.includes("display.usage_summary")))).toBe(false);
    expect(CHOICES.prompts).toEqual(["ask", "deny"]);
    // The pipeline mode and plan approval: choices of the values config validation allows, with the workflow's roles.
    expect([CHOICES.mode, editorKind({ kind: "mode" }), groupOf("pipeline.mode")]).toEqual([["auto", "fast", "balanced", "deep"], "choice", "agents"]);
    expect([CHOICES.approval, editorKind({ kind: "approval" }), groupOf("pipeline.plan_approval")]).toEqual([["deep", "always", "never"], "choice", "agents"]);
    // Each mode's rounds, in a card of their own, labelled by the mode.
    expect([settingLabel("pipeline.modes.deep.fix_rounds"), groupOf("pipeline.modes.deep.fix_rounds")]).toEqual(["Deep: fix rounds", "agents"]);
    expect(settingHelp("pipeline.modes.fast.plan_versions")).toMatch(/^Plan versions a fast run may write/);
    const agents = CONFIG_GROUPS.find((g) => g.id === "agents")!.cards.flatMap((c) => c.keys);
    for (const mode of ["fast", "balanced", "deep"]) expect(agents).toContain(`pipeline.modes.${mode}.fix_rounds`);
  });
  it("shows a switch General saves for all projects as the user config says, and says where a project or the session wins", () => {
    const layer = (value: unknown) => ({ value });
    expect(globalSwitch({ global: null, project: null, session: null, defaultValue: false })).toEqual({ checked: false, note: null });
    expect(globalSwitch({ global: layer(true), project: null, session: null, defaultValue: false })).toEqual({ checked: true, note: null });
    expect(globalSwitch({ global: layer(true), project: layer(false), session: null, defaultValue: false }))
      .toEqual({ checked: true, note: "This project's own config has it off, which wins there." });
    expect(globalSwitch({ global: null, project: layer(false), session: layer(true), defaultValue: false }))
      .toEqual({ checked: false, note: "Until the app closes, this project has it on (a chat setting)." });
  });
  it("turns what was typed into the value saved", () => {
    expect(parseEditorValue("list", "--a\n\n --b \n", false)).toEqual(["--a", "--b"]);
    expect(parseEditorValue("text", "  ", true)).toBeNull();
    expect(parseEditorValue("number", "5", false)).toBe(5);
    expect(() => parseEditorValue("number", "five", false)).toThrow();
    expect(() => parseEditorValue("number", " ", false)).toThrow();
    expect(parseEditorValue("choice", "deny", false)).toBe("deny");
  });
  it("saves a budget typed over its null default as a number the config takes", () => {
    const budget = readConfiguration({ workspace: null, env: { HOME: "/nowhere", XDG_CONFIG_HOME: "/nowhere/config" } }).entries.find((e) => e.key === "claude.max_budget_usd")!;
    expect(budget).toMatchObject({ effective: null, defaultValue: null, kind: "budget" });
    const value = parseEditorValue(editorKind(budget), "5", budget.defaultValue === null || budget.removable);
    expect(value).toBe(5);
    expect(checkSettingValue(settingKey("claude.max_budget_usd")!, value)).toBeNull();
    expect(parseEditorValue(editorKind(budget), "", true)).toBeNull();
  });
  it("puts research mode's keys in a Research tab of their own, each in a card, labelled as what it does", () => {
    const research = readConfiguration({ workspace: null, env: { HOME: "/nowhere", XDG_CONFIG_HOME: "/nowhere/config" } }).entries.filter((e) => e.key.startsWith("research."));
    expect(research.length).toBeGreaterThan(0);
    const group = CONFIG_GROUPS.find((g) => g.id === "research")!;
    expect(group.title).toBe("Research");
    const placed = group.cards.flatMap((c) => c.keys);
    for (const e of research) {
      expect(groupOf(e.key), e.key).toBe("research");
      expect(placed, e.key).toContain(e.key);
      // A label of its own (not the key's last word), and a line on what it does.
      expect(settingLabel(e.key), e.key).not.toMatch(/^Max /);
      expect(settingHelp(e.key), e.key).not.toBe("");
    }
    expect(Object.fromEntries(research.map((e) => [e.key, editorKind(e)]))).toMatchObject({
      "research.max_parallel": "number", "research.limits.shortlist": "number", "research.limits.max_duels": "number",
      "research.sources.resolvers": "checks", "research.sources.openalex_key_env": "text",
    });
    expect(research.find((e) => e.key === "research.limits.shortlist")).toMatchObject({ max: 5 });
    expect(settingLabel("research.limits.shortlist")).toBe("Ideas you choose from");
    // Phases 2 and 3: the experiments' and the paper's limits, each in a card of its own.
    expect(group.cards.find((c) => c.title === "Experiments")?.keys).toEqual(["research.limits.max_contract_rounds", "research.limits.max_fix_rounds",
      "research.limits.dev_patience", "research.limits.max_parallel_runs", "research.limits.max_compute_hours"]);
    expect(settingLabel("research.limits.dev_patience")).toBe("Development patience");
    expect(group.cards.find((c) => c.title === "Paper")?.keys).toEqual(["research.limits.max_paper_rounds"]);
    // Fix rounds too (0 included); at the last, you are asked whether they go on.
    expect(editorKind(research.find((e) => e.key === "research.limits.max_fix_rounds")!)).toBe("rounds");
    expect(settingHelp("research.limits.max_fix_rounds")).toMatch(/you are asked whether the fixes go on\. Until agreed: rounds go on until/);
    // The loops a critic ends take a number of versions or Until agreed; the number shown while it goes until agreed is the default's.
    for (const key of ["research.limits.max_plan_rounds", "research.limits.max_contract_rounds", "research.limits.max_paper_rounds"]) {
      expect(editorKind(research.find((e) => e.key === key)!), key).toBe("rounds");
      expect(settingHelp(key), key).toMatch(/Until agreed: versions go on until/);
    }
    expect(roundsShown({ defaultValue: 3 }, "until_agreed")).toEqual({ versions: 3, untilAgreed: true });
    expect(roundsShown({ defaultValue: 3 }, 5)).toEqual({ versions: 5, untilAgreed: false });
    expect(RESOLVER_NAMES).toEqual({ arxiv: "arXiv", crossref: "Crossref", openalex: "OpenAlex" });
    // The key itself is never in the file, and an app opened from a launcher gets only PATH from the shell.
    expect(settingHelp("research.sources.openalex_key_env")).toMatch(/never saved/);
    expect(settingHelp("research.sources.openalex_key_env")).toMatch(/terminal/);
    expect(group.description).toMatch(/started after/);
    // Who does it is edited here too: the members list sits at the top of the tab.
    expect(group.description).toMatch(/Who does the research/);
    expect(group.cards[0]).toEqual({ title: "Calls", keys: ["research.max_parallel"] });
    // Ticking a service adds it after the others, unticking takes it out, and the order the file had stays.
    expect(resolversAfter(["crossref", "arxiv"], "openalex", true)).toEqual(["crossref", "arxiv", "openalex"]);
    expect(resolversAfter(["crossref", "arxiv"], "crossref", false)).toEqual(["arxiv"]);
    expect(resolversAfter(["arxiv"], "arxiv", true)).toEqual(["arxiv"]);
    expect(resolversAfter([], "arxiv", false)).toEqual([]);
  });
  it("names the research members as a run does, and says in words what stops research from starting", () => {
    const levels = structuredClone(TEAM_DEFAULTS.levels);
    expect(researchNames(RESEARCH_DEFAULTS.members)).toEqual([["advisor"], ["pi"], ["scout-1"], ["scout-2"], ["critic-1"], ["critic-2"], ["engineer-1"], ["engineer-2"], ["reviewer-1"], ["reviewer-2"]]);
    expect(researchNames([{ role: "scout", level: "mid", cli: "claude", count: 2 }, { role: "scout", level: "mid", cli: "codex", name: "reader" }, { role: "scout", level: "mid", cli: "codex" }]))
      .toEqual([["scout-1", "scout-2"], ["reader"], ["scout-3"]]);
    expect(researchReadiness(RESEARCH_DEFAULTS.members, levels)).toEqual({ messages: [], rows: new Map() });
    // No critic, two PIs, an effort Claude does not take and an unknown level: each said as what to do, the row's on its row.
    const members = [
      ...RESEARCH_DEFAULTS.members.filter((m) => m.role !== "critic"),
      { role: "pi" as const, level: "senior", cli: "codex" as const, name: "pi-2" },
      { role: "scout" as const, level: "staff", cli: "claude" as const, effort: "minimal" },
    ];
    const r = researchReadiness(members, levels);
    expect(r.messages).toEqual(expect.arrayContaining([
      "One PI only (now pi, pi-2): remove the others or make them another role.", "Add a Critic: research needs at least one.",
      expect.stringMatching(/^scout-3: unknown level 'staff'/), expect.stringMatching(/^scout-3: effort must be one of low, medium, high, xhigh, max/),
    ]));
    expect([...r.rows.keys()]).toEqual([members.length - 1]);
    expect(researchReadiness(members.filter((m) => m.role !== "advisor"), levels).messages).toContain("Add an Advisor: research needs one.");
  });

  it("groups keys and shows values as words", () => {
    expect(groupOf("claude.model")).toBe("claude");
    // A step's model and effort sit with who plays the step; its raw options stay under the CLI's advanced ones.
    expect([groupOf("claude.role_models.implementer"), groupOf("codex.role_efforts.planner"), groupOf("claude.role_args.implementer")]).toEqual(["agents", "agents", "claude"]);
    expect([settingLabel("claude.role_models.plan_reviewer"), settingLabel("claude.role_efforts.plan_reviewer"), settingLabel("codex.role_efforts.planner")])
      .toEqual(["Plan check: model", "Plan check: effort", "Planning: reasoning effort"]);
    expect([settingLabel("agents.builder"), settingLabel("agents.verifier")]).toEqual(["Builder", "Verifier"]);
    expect(groupOf("paths.runs_dir")).toBe("other");
    expect(formatValue(null)).toBe("—");
    expect(formatValue(["a", "b"])).toBe("a b");
    expect(formatValue(false)).toBe("off");
  });
});

describe("options picked from a list", () => {
  it("reads args as named options, an unknown flag with its value as one, and writes them back token for token", () => {
    const args = ["--effort", "high", "--verbose", "--no-session-persistence", "--allowedTools=Read", "--mcp-config", "a.json", "-x", "--add-dir", "../lib"];
    const rows = argumentRows(args, "claude");
    expect(rows.map((r) => [r.option, r.flag ?? null, r.value])).toEqual([
      ["effort", null, "high"], [null, "--verbose", ""], ["no-sessions", null, ""], ["allow", null, "Read"], [null, "--mcp-config", "a.json"], [null, "-x", ""], ["directory", null, "../lib"],
    ]);
    expect(argumentTokens(rows, "claude")).toEqual(args);
  });
  it("writes an edited or added option with agentduo's flag, and refuses one with nothing in it", () => {
    const rows = argumentRows(["-c", "model_reasoning_effort=low", "-c", "foo=bar"], "codex");
    expect(rows.map((r) => r.option)).toEqual(["effort", null]);
    rows[0]!.value = "high";
    rows.push({ option: "permissions", value: "read-only" }, { option: "ephemeral", value: "" }, { option: null, flag: " --json ", value: "" });
    expect(argumentTokens(rows, "codex")).toEqual(["-c", "model_reasoning_effort=high", "-c", "foo=bar", "--sandbox", "read-only", "--ephemeral", "--json"]);
    expect(() => argumentTokens([{ option: "directory", value: " " }], "codex")).toThrow(/additional folder/);
    expect(() => argumentTokens([{ option: null, flag: "", value: "x" }], "codex")).toThrow(/flag/);
  });
  it("offers each one-off option once, and the repeatable ones again", () => {
    const offered = (args: string[]) => addableOptions(argumentRows(args, "claude"), "claude").map((s) => s.id);
    expect(offered([])).toEqual(["effort", "permissions", "allow", "deny", "directory", "no-mcp", "no-sessions"]);
    expect(offered(["--effort", "low", "--allowedTools", "Read", "--no-session-persistence"])).toEqual(["permissions", "allow", "deny", "directory", "no-mcp"]);
  });
});

describe("configuration rows", () => {
  it("offers Default, the listed models and the one set now, and Other model…", () => {
    const values = (current: string | null) => modelChoices(CLAUDE_MODELS, current).map((c) => c.value);
    expect(values(null)[0]).toBe("");
    expect(values(null).at(-1)).not.toBe("opus");
    expect(modelChoices(CLAUDE_MODELS, null).at(-1)!.label).toBe("Other model…");
    expect(values("opus").filter((v) => v === "opus")).toHaveLength(1);
    expect(values("claude-custom-1")[1]).toBe("claude-custom-1");
  });
  it("names the CLI's own model as a step's default", () => {
    expect(modelChoices(CLAUDE_MODELS, null, "Same as Claude Code (sonnet)")[0]).toEqual({ value: "", label: "Same as Claude Code (sonnet)" });
  });
  it("offers a step's efforts: the model's when the CLI listed them, else every one the CLI takes, and the one set now", () => {
    expect(effortChoices("claude", null, null, "Default").map((c) => c.value)).toEqual(["", "low", "medium", "high", "xhigh", "max"]);
    expect(effortChoices("codex", null, null, "Default").map((c) => c.value)).toEqual(["", "minimal", "low", "medium", "high", "xhigh", "max"]);
    expect(effortChoices("codex", ["low", "high"], "xhigh", "Same as Codex").map((c) => c.value)).toEqual(["", "xhigh", "low", "high"]);
    expect(effortChoices("codex", [], null, "Same as Codex")[0]!.label).toBe("Same as Codex");
  });
  it("shows each side with the CLI that plays it, then that CLI's model and effort for each of its steps, as the scope being edited says", () => {
    const { dir, env } = configDirs("agents:\n  verifier: claude\n", "agents:\n  verifier: codex\n");
    const entries = readConfiguration({ workspace: dir, env }).entries;
    const verifier = (cli: string) => ["agents.verifier", `${cli}.role_models.plan_reviewer`, `${cli}.role_efforts.plan_reviewer`, `${cli}.role_models.code_reviewer`,
      `${cli}.role_efforts.code_reviewer`];
    expect(stepRows(entries, "verifier", "global")).toEqual(verifier("codex"));
    expect(stepRows(entries, "verifier", "project")).toEqual(verifier("claude"));
    // A scope that does not set who plays a side shows what new work gets, and that CLI's rows.
    expect(stepRows(entries, "verifier", "session")).toEqual(verifier("claude"));
    expect(stepRows(entries, "builder", "project")).toEqual(["agents.builder", "claude.role_models.planner", "claude.role_efforts.planner", "claude.role_models.implementer",
      "claude.role_efforts.implementer"]);
  });
  it("says where a value comes from, and when the project's own value wins over the one being edited", () => {
    expect(sourceText({ source: "default", projectOverridesGlobal: false }, "global")).toBeNull();
    expect(sourceText({ source: "global", projectOverridesGlobal: false }, "global")).toEqual({ text: "Set for all projects", warn: false });
    expect(sourceText({ source: "project", projectOverridesGlobal: true }, "global")).toMatchObject({ warn: true });
    expect(sourceText({ source: "project", projectOverridesGlobal: true }, "project")).toEqual({ text: "Set for this project", warn: false });
    expect(sourceText({ source: "session", projectOverridesGlobal: false }, "session")?.text).toMatch(/app closes/);
  });
  it("names the unit of a number", () => {
    expect(settingUnit("limits.agent_timeout_sec")).toBe("seconds");
    expect(settingUnit("limits.max_diff_chars")).toBe("characters");
    expect(settingUnit("claude.max_budget_usd")).toBe("USD");
    expect(settingUnit("pipeline.modes.fast.fix_rounds")).toBe("");
  });
});

describe("onboarding", () => {
  const cli = (state: CliStatus["state"], auth: CliStatus["auth"] = null, backend: CliStatus["backend"] = "claude"): CliStatus =>
    ({ backend, configured: backend, path: null, version: null, state, auth, detail: null, source: "default", setup: { method: "none", how: "not installed", command: null, hint: null } });
  it("asks to sign in only when a CLI may be signed out", () => {
    expect(needsSignIn(cli("signed-out"))).toBe(true);
    expect(needsSignIn(cli("signed-in"))).toBe(false);
    expect(readyToGo([cli("signed-in"), cli("installed")])).toBe(true);
    expect(readyToGo([cli("missing")])).toBe(false);
  });
  it("says the email a CLI signs in with, its kind of account until that is known, or API", () => {
    const claude = cli("signed-in", { kind: "account", plan: "Max", email: "me@example.com" });
    expect(cliStateWord(claude)).toBe("me@example.com");
    expect(cliStateWord(cli("signed-in", { kind: "account", plan: "Max", email: null }))).toBe("Claude account");
    // codex login status names no email: the usage lookup does, and its plan wins over the check's.
    const codex = cli("signed-in", { kind: "account", plan: "ChatGPT", email: null }, "codex");
    expect(cliStateWord(codex)).toBe("ChatGPT account");
    expect(cliStateWord(codex, { status: "loading" })).toBe("ChatGPT account");
    const ready: UsageState = { status: "ready", usage: { account: "ChatGPT Plus", email: "codex@example.com", groups: [], notes: [], details: null } };
    expect(cliStateWord(codex, ready)).toBe("codex@example.com");
    expect(cliAccount(codex, ready)).toEqual({ plan: "ChatGPT Plus", email: "codex@example.com" });
    expect(cliAccount(codex, { status: "error", error: "no" })).toEqual({ plan: "ChatGPT", email: null });
    expect(cliStateWord(cli("signed-in", { kind: "api", plan: "API key", email: null }, "codex"))).toBe("API");
    expect(cliStateWord(cli("signed-in"))).toBe("Signed in");
    expect(cliStateWord(cli("signed-out", { kind: "account", plan: null, email: "me@example.com" }))).toBe("Signed out");
  });
});

describe("a CLI's card: its latest version, Update, Install", () => {
  const found = (version: string | null, command: string[] | null, backend: CliStatus["backend"] = "claude"): CliStatus => ({
    backend, configured: backend, path: "/Users/u/.local/bin/claude", version, state: "signed-in", auth: null, detail: null, source: "default",
    setup: { method: command ? "native" : "unknown", how: "Claude Code's installer", command, hint: null },
  });
  const missing: CliStatus = { ...found(null, ["/usr/local/bin/npm", "install", "--global", "@openai/codex@latest"], "codex"), path: null, state: "missing" };

  it("says whether npm's latest is newer than the version found", () => {
    expect(latestText(found("2.1.318 (Claude Code)", null), { version: "2.1.340", error: null })).toBe("2.1.340, update available");
    expect(latestText(found("2.1.340 (Claude Code)", null), { version: "2.1.340", error: null })).toBe("2.1.340, up to date");
    expect(latestText(found("dev", null), { version: "2.1.340", error: null })).toBe("2.1.340");
    expect(latestText(missing, { version: "0.170.0", error: null })).toBe("0.170.0");
    expect(latestText(found("2.1.318", null), "loading")).toBe("Looking up…");
    expect(latestText(found("2.1.318", null), { version: null, error: "npm answered 503" })).toBe("Not known (npm answered 503)");
  });

  it("offers Update only with a command and something newer (or nothing known), Install for a missing CLI", () => {
    const command = ["/Users/u/.local/bin/claude", "update"];
    expect(setupAction(found("2.1.318", command), { version: "2.1.340", error: null })).toEqual({ label: "Update to 2.1.340", icon: "arrow-circle-up" });
    expect(setupAction(found("2.1.340", command), { version: "2.1.340", error: null })).toBeNull();
    expect(setupAction(found("2.1.318", command), "loading")).toEqual({ label: "Update", icon: "arrow-circle-up" });
    expect(setupAction(found("2.1.318", command), { version: null, error: "offline" })).toEqual({ label: "Update", icon: "arrow-circle-up" });
    expect(setupAction(found("2.1.318", null), { version: "2.1.340", error: null })).toBeNull();
    expect(setupAction(missing, { version: "0.170.0", error: null })).toEqual({ label: "Install", icon: "cloud-download" });
  });

  it("asks with the exact command, and says how it ended", () => {
    expect(commandText(["C:\\Program Files\\nodejs\\npm.cmd", "install", "--global", "@openai/codex@latest"])).toBe('"C:\\Program Files\\nodejs\\npm.cmd" install --global @openai/codex@latest');
    const update = setupQuestion(found("2.1.318", ["/Users/u/.local/bin/claude", "update"]));
    expect(update).toMatchObject({ title: "Update Claude Code?", confirm: "Update" });
    expect(update.message).toContain("AgentDuo runs:\n/Users/u/.local/bin/claude update\n");
    expect(update.message).toContain("Calls already running keep the version they started with");
    const install = setupQuestion(missing);
    expect(install).toMatchObject({ title: "Install Codex?", confirm: "Install" });
    expect(install.message).not.toContain("Calls already running");
    const ran = { command: ["npm"], output: "", timedOut: false };
    expect(runLine({ ...ran, code: 0 })).toBe("Done.");
    expect(runLine({ ...ran, code: null, timedOut: true })).toBe("Stopped: it did not end within 10 minutes.");
    expect(runLine({ ...ran, code: 1, output: "npm error code EBUSY" })).toBe("Failed: it exited with 1. A file of the CLI is in use: try again once no call runs.");
    expect(runLine({ ...ran, code: 1 })).toBe("Failed: it exited with 1.");
  });
});

describe("sidebar", () => {
  const item = (running: boolean): ConversationItem => ({ id: "c", title: "t", updatedAt: null, running, waiting: 0, activity: null, saved: true });
  it("marks a project busy only while an agent works in one of its conversations", () => {
    expect(projectBusy(undefined)).toBe(false);
    expect(projectBusy([item(false), item(false)])).toBe(false);
    expect(projectBusy([item(false), item(true)])).toBe(true);
  });
  it("says how old the usage shown is on the refresh button", () => {
    const answer = { projectId: null, value: {} as AccountUsage, at: 0 };
    expect(accountRefreshTitle({ answer: null, looking: false, now: 0 })).toBe("Refresh");
    expect(accountRefreshTitle({ answer, looking: false, now: 3 * 60_000 })).toBe("Refresh · Updated 3 min ago");
    expect(accountRefreshTitle({ answer, looking: true, now: 0 })).toBe("Looking up usage…");
  });
  it("tells when an agent stopped working in a conversation, so usage is looked up after a turn", () => {
    const working = new Map<string, Set<string>>();
    const conv = (id: string, running: boolean): ConversationItem => ({ ...item(running), id });
    expect(turnEnded(working, "p", [conv("a", true)])).toBe(false);
    expect(turnEnded(working, "p", [conv("a", true), conv("b", false)])).toBe(false);
    expect(turnEnded(working, "q", [conv("a", false)])).toBe(false);
    expect(turnEnded(working, "p", [conv("a", false), conv("b", false)])).toBe(true);
    expect(turnEnded(working, "p", [conv("a", false)])).toBe(false);
  });
});

describe("the app's update", () => {
  const now = Date.parse("2026-10-31T12:10:00.000Z");

  it("says each step in a sentence", () => {
    expect(updateLine({ status: "off", reason: "This is a development build." })).toBe("This is a development build.");
    expect(updateLine({ status: "idle" })).toBe("Not checked yet.");
    expect(updateLine({ status: "latest", checkedAt: "2026-10-31T12:07:00.000Z" }, now)).toBe("AgentDuo is up to date. Checked 3 min ago.");
    expect(updateLine({ status: "downloading", version: "0.8.0", percent: 42 })).toBe("Downloading AgentDuo 0.8.0… 42%");
    expect(updateLine({ status: "ready", version: "0.8.0" })).toContain("Restart to install it");
    expect(updateLine({ status: "manual", version: "0.8.0", reason: "Not signed." })).toBe("AgentDuo 0.8.0 is out. Not signed. Download it from GitHub.");
    expect(updateLine({ status: "error", message: "Could not reach GitHub.", checkedAt: "2026-10-31T12:00:00.000Z" })).toBe("Could not update: Could not reach GitHub.");
  });

  it("offers restart, download or a check, and nothing where the build never looks", () => {
    expect(updateAction({ status: "off", reason: "" })).toBeNull();
    expect(updateAction({ status: "ready", version: "0.8.0" })).toBe("install");
    expect(updateAction({ status: "manual", version: "0.8.0", reason: "" })).toBe("download");
    expect(updateAction({ status: "latest", checkedAt: "" })).toBe("check");
    expect(updateAction({ status: "error", message: "", checkedAt: "" })).toBe("check");
  });

  it("puts a button in the sidebar only when the user has something to do", () => {
    expect(updateNotice({ status: "ready", version: "0.8.0" })).toMatchObject({ action: "install", label: "Restart to update" });
    expect(updateNotice({ status: "manual", version: "0.8.0", reason: "" })).toMatchObject({ action: "download", label: "Get AgentDuo 0.8.0" });
    for (const s of [{ status: "idle" }, { status: "checking" }, { status: "downloading", version: "0.8.0", percent: 3 }, { status: "latest", checkedAt: "" }] as const) expect(updateNotice(s)).toBeNull();
  });

  it("asks before a restart stops agents at work", () => {
    expect(restartQuestion(0)).toBeNull();
    expect(restartQuestion(1)).toContain("An agent is working in 1 conversation;");
    expect(restartQuestion(3)).toContain("Agents are working in 3 conversations;");
  });
});

describe("usage store", () => {
  const ready = (email: string): AccountUsage => ({
    claude: { status: "ready", usage: { account: "Max", email, groups: [], notes: [], details: null } }, codex: { status: "loading" },
  });
  /** Lookups that answer when the test says so, in any order. */
  function asks() {
    const pending: Array<{ projectId: string | null; answer(v: AccountUsage): void; fail(e: Error): void }> = [];
    const ask = (projectId: string | null) => new Promise<AccountUsage>((answer, fail) => pending.push({ projectId, answer, fail }));
    return { pending, ask };
  }
  it("looks up once at a time per project, and tells its views when it starts and answers", async () => {
    const { pending, ask } = asks();
    let now = 1000;
    const store = new UsageStore(ask, () => now);
    let changes = 0;
    store.subscribe(() => changes++);
    const first = store.refresh(null);
    expect(store.refresh(null)).toBe(first);
    expect(pending).toHaveLength(1);
    expect(store.looking(null)).toBe(true);
    pending[0]!.answer(ready("me@example.com"));
    await first;
    expect(store.looking(null)).toBe(false);
    expect(store.of(null)).toMatchObject({ projectId: null, at: 1000 });
    expect(store.of("p")).toBeNull();
    expect(changes).toBe(2);
    // Young enough: no lookup; older, or for another project: one.
    now = 1000 + 30_000;
    await store.ensure(null, 60_000);
    expect(pending).toHaveLength(1);
    void store.ensure(null, 10_000);
    void store.ensure("p", 60_000);
    expect(pending.map((p) => p.projectId)).toEqual([null, null, "p"]);
  });
  it("keeps the newer answer when an older lookup answers last, and turns a failure into an error for both", async () => {
    const { pending, ask } = asks();
    const store = new UsageStore(ask);
    const older = store.refresh(null);
    const newer = store.refresh("p");
    pending[1]!.answer(ready("new@example.com"));
    await newer;
    pending[0]!.answer(ready("old@example.com"));
    await older;
    expect(store.latest()?.projectId).toBe("p");
    const failed = store.refresh("p");
    pending[2]!.fail(new Error("no CLI"));
    await failed;
    expect(store.of("p")?.value).toEqual({ claude: { status: "error", error: "no CLI" }, codex: { status: "error", error: "no CLI" } });
  });
});

describe("chat status and gates", () => {
  it("says what a fresh chat is doing", () => {
    expect(chatStatus(null)).toBe("starting…");
    expect(chatStatus(initialState("active", "/repo", 1))).toBe("ready");
  });
  it("says an agent's question waits for you, and counts it among what waits", () => {
    const ask: ClarificationRequest = {
      id: "c1", source: "claude", callId: "call-1", agent: "claude", turnId: "t1", at: "t",
      questions: [{ id: "q1", header: "Auth", question: "Which auth?", multiSelect: false, options: [{ id: "q1o1", label: "Token", description: "a" }, { id: "q1o2", label: "Session", description: "b" }] }],
    };
    const s = { ...initialState("active", "/repo", 1), questions: [ask] };
    expect(chatStatus(s)).toBe("1 question(s) from the agents waiting");
    expect(activityOf(s)).toBe("Waiting for your answer");
    // A view saved before questions existed has none.
    const { questions: _none, ...old } = initialState("active", "/repo", 1);
    expect(chatStatus(old as typeof s)).toBe("ready");
    expect(activityOf(old as typeof s)).toBeNull();
  });
  it("lists the gates a view saw, the latest result of each", () => {
    const s = initialState("active", "/repo", 1);
    s.timeline = [{ id: "1", kind: "step", step: { phase: "VERIFY", round: 1, startedAt: 0, dropped: 0, activities: [
      { id: "gate-test", kind: "command", label: "gate  test: npm test", status: "running" },
      { id: "gate-test", kind: "command", label: "gate  test: npm test", status: "ok", exitCode: 0 },
      { id: "x", kind: "read", label: "read a file", status: "ok" },
    ] } }];
    expect(gateActivities(s)).toEqual([{ label: "gate  test: npm test", status: "ok", exitCode: 0 }]);
  });
  it("draws a run's document as Markdown, its leading agentduo comment as a short line above it", () => {
    const hash = "2b2520da83ccf080e2575097081ef6642e156297663c8b678f8a4e75a2864bfa";
    const plan = `<!-- final plan v1, sha256 ${hash} -->\n# Plan v1: Demo plan\n\nDo the thing.\n`;
    expect(documentParts(plan)).toEqual({ meta: `final plan v1, sha256 ${hash}`, short: "final plan v1, sha256 2b2520da83cc…", body: "# Plan v1: Demo plan\n\nDo the thing.\n" });
    expect(documentParts(`<!-- final plan v2, sha256 ${hash}, accepted by the human operator -->\r\n# P`).short).toBe("final plan v2, sha256 2b2520da83cc…, accepted by the human operator");
    // Only a comment that opens the document is taken off; one further down stays in the text, as it was written.
    expect(documentParts("# Report\n\n<!-- note -->\n")).toEqual({ meta: null, short: null, body: "# Report\n\n<!-- note -->\n" });
    expect(documentParts("")).toEqual({ meta: null, short: null, body: "" });
  });
});

describe("about", () => {
  it("lists the app's version, what it runs on and the system by name", () => {
    const facts = aboutFacts({ versions: { app: "0.8.2", electron: "45.2.1", chrome: "140.0.1", node: "24.1.0" }, platform: "darwin", arch: "arm64" });
    expect(facts).toEqual([["AgentDuo", "0.8.2"], ["Electron", "45.2.1"], ["Chromium", "140.0.1"], ["Node.js", "24.1.0"], ["System", "macOS (arm64)"]]);
    expect(aboutFacts({ versions: { app: "1", electron: "1", chrome: "1", node: "1" }, platform: "win32", arch: "x64" }).at(-1)).toEqual(["System", "Windows (x64)"]);
    expect(aboutFacts({ versions: { app: "1", electron: "1", chrome: "1", node: "1" }, platform: "freebsd", arch: "x64" }).at(-1)).toEqual(["System", "freebsd (x64)"]);
  });

  it("links the website first, and only links main knows", () => {
    expect(LINKS[ABOUT_LINKS[0]![1]]).toBe("https://agentduo.netlify.app/");
    for (const [, link] of ABOUT_LINKS) expect(LINKS[link]).toMatch(/^https:\/\//);
  });
});

describe("Settings → Team's roles", () => {
  const roles = { pm: { kind: "pm" as const }, techlead: { kind: "lead" as const }, dev: { kind: "worker" as const }, qa: { kind: "checker" as const } };
  const members = [
    { role: "pm", level: "senior", cli: "codex" as const }, { role: "dev", level: "mid", cli: "claude" as const, count: 2 }, { role: "qa", level: "mid", cli: "claude" as const },
  ];
  const form = (over: Partial<Parameters<typeof roleProblem>[0]> = {}) => ({ role: null, name: "designer", kind: "worker" as const, description: "", tried: true, ...over });

  it("checks a role before it is added or changed: a name like a member's, new, and a one-line description of at most 300 characters", () => {
    expect(roleProblem(form(), roles)).toBeNull();
    expect(roleProblem(form({ name: " " }), roles)).toMatch(/Give the role a name/);
    expect(roleProblem(form({ name: "UI Designer" }), roles)).toMatch(/A role's name is lowercase/);
    expect(roleProblem(form({ name: "dev" }), roles)).toMatch(/There is a role dev already/);
    expect(roleProblem(form({ description: "x".repeat(301) }), roles)).toMatch(/at most 300 characters/);
    // A role being changed keeps its name.
    expect(roleProblem(form({ role: "dev", name: "dev", description: "Writes the code." }), roles)).toBeNull();
  });

  it("names a role's members as the team names them", () => {
    expect(roleUsers({ roles, members }, "dev")).toEqual(["dev-1", "dev-2"]);
    expect(roleUsers({ roles, members }, "techlead")).toEqual([]);
  });

  it("removes a role and every member that has it", () => {
    const left = withoutRole({ roles, members }, "dev");
    expect(Object.keys(left.roles)).toEqual(["pm", "techlead", "qa"]);
    expect(left.members.map((m) => m.role)).toEqual(["pm", "qa"]);
  });

  it("shows or hides a panel, never both", () => {
    expect(nextPanels("both", "team")).toBe("roles");
    expect(nextPanels("both", "roles")).toBe("team");
    expect(nextPanels("roles", "team")).toBe("both");
    expect(nextPanels("team", "roles")).toBe("both");
    expect(nextPanels("team", "team")).toBe("team");
    expect(nextPanels("roles", "roles")).toBe("roles");
  });
});
