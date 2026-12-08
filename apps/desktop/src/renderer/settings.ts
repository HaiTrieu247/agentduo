import { CONVERSATIONS_PROJECT_ID, TEAM_SPLIT } from "../shared/protocol.js";
// Settings: the desktop's own preferences (theme, font size, who a message goes to), both CLIs' state, agentduo's
// configuration by layer (user config, the project's file, this session) with where each value comes from and when
// a change applies, where data lives (read-only), diagnostics, and what the app is (About). Every change goes through main, which uses the
// same configuration code as the CLI; nothing here writes a file.
import type { ConfigEntry, ConfigurationView } from "@agentduo/engine/config/configuration";
import { CLAUDE_EFFORTS, CLAUDE_MODELS, CODEX_EFFORTS, modelName, PIPELINE_MODE_CHOICES, type ModelChoice } from "@agentduo/engine/chat/commands";
import type { AppSnapshot, CliRun, CliStatus, ConfigScope, LatestVersion, LauncherInfo, LinkName, Preferences, UpdateState } from "../shared/protocol.js";
import type { Check } from "@agentduo/engine/system/doctor";
import { updateAvailable } from "../shared/cli-versions.js";
import { busy, button, call, el, errorText, icon, meter } from "./bridge.js";
import { FONT_RANGE } from "./theme.js";
import { commitOnChange, optionsEditor } from "./argumentOptions.js";
import { checkbox } from "./form-controls.js";
import { RESOLVERS, UNTIL_AGREED } from "@agentduo/engine/research/config";
import type { Resolver } from "@agentduo/engine/research/model";
import { limitRows, updatedText, type AccountRow } from "@agentduo/webview/account";
import { providerMark } from "@agentduo/webview/dom";
import type { UsageState } from "@agentduo/engine/system/usage";
import { confirmDialog, rememberFocus } from "./dialog.js";
import { teamPage } from "./team.js";
import { ResearchMembersEditor } from "./research-members.js";
import { updateAction, updateLine } from "./update.js";
import { USAGE_PERIOD_MS, USAGE_STALE_MS, type UsageStore } from "./usage.js";

export type SettingsSection = "general" | "agents" | "configuration" | "team" | "storage" | "diagnostics" | "about";
const SECTIONS: Array<[SettingsSection, string]> = [
  ["general", "General"], ["agents", "Claude & Codex"], ["configuration", "Configuration"], ["team", "Team"], ["storage", "Data & storage"],
  ["diagnostics", "Diagnostics"], ["about", "About"],
];


const OS_NAME: Partial<Record<NodeJS.Platform, string>> = { darwin: "macOS", win32: "Windows", linux: "Linux" };

/** What About lists: the app's version, what it runs on and the system, as main's snapshot says them. */
export function aboutFacts(s: Pick<AppSnapshot, "versions" | "platform" | "arch">): Array<[string, string]> {
  return [
    ["AgentDuo", s.versions.app], ["Electron", s.versions.electron], ["Chromium", s.versions.chrome], ["Node.js", s.versions.node],
    ["System", `${OS_NAME[s.platform] ?? s.platform} (${s.arch})`],
  ];
}

/** About's links, opened in the browser by name (main holds the addresses). */
export const ABOUT_LINKS: Array<[string, LinkName, string]> = [
  ["Website", "agentduo-website", "globe"], ["GitHub", "agentduo-github", "github"], ["Release notes", "agentduo-releases", "note"],
  ["Report an issue", "agentduo-issues", "issues"],
];

export interface SettingsHost {
  snapshot(): AppSnapshot | null;
  setPrefs(patch: Partial<Preferences>): Promise<void>;
  /** Codex's models, as a chat's worker listed them (codex debug models); null until one has. */
  codexModels(): readonly ModelChoice[] | null;
  /** Both agents' accounts and limits, shared with the sidebar's Account & Usage box. */
  usage: UsageStore;
  /** The app's own update, as main last said it; checking, restarting into it, or downloading it from the release page. */
  update(): UpdateState;
  checkUpdate(): Promise<void>;
  installUpdate(): void;
  downloadUpdate(): void;
  close(): void;
}

const STATE_WORD: Record<CliStatus["state"], string> = {
  missing: "Not found", installed: "Installed", "signed-in": "Signed in", "signed-out": "Signed out", unknown: "Status unknown", error: "Error",
};
const STATE_CLASS: Record<CliStatus["state"], string> = { missing: "bad", installed: "ok", "signed-in": "ok", "signed-out": "warn", unknown: "warn", error: "bad" };

/** Who a CLI signs in as: its plan and email, as the usage lookup says them once it answered, else as its sign-in check did. */
export function cliAccount(c: Pick<CliStatus, "auth">, usage?: UsageState): { plan: string | null; email: string | null } {
  const u = usage?.status === "ready" ? usage.usage : null;
  return { plan: u?.account ?? c.auth?.plan ?? null, email: u?.email ?? c.auth?.email ?? null };
}

/** What a CLI's pill says: the email it signs in with (its kind of account until that is known), API, or its state. */
export function cliStateWord(c: Pick<CliStatus, "backend" | "state" | "auth">, usage?: UsageState): string {
  if (c.state !== "signed-in") return STATE_WORD[c.state];
  if (c.auth?.kind === "api") return "API";
  const { email } = cliAccount(c, usage);
  if (email) return email;
  if (!c.auth) return STATE_WORD[c.state];
  return c.backend === "claude" ? "Claude account" : "ChatGPT account";
}

/** A signed-in CLI's limits, as the VS Code extension's Account & Usage view shows them: a meter each, and when it resets. */
export function usageSection(usage: UsageState): HTMLElement {
  const rows: Node[] = usage.status === "loading" ? [el("p", { class: "muted small", text: "Loading usage…" })]
    : usage.status === "error" ? [el("p", { class: "small error", text: usage.error })]
    : limitRows(usage.usage).map(usageRow);
  if (!rows.length) rows.push(el("p", { class: "muted small", text: "No limits to show." }));
  return el("section", { class: "cli-usage", attrs: { "aria-label": "Usage" } }, el("h4", { class: "cli-usage-title", text: "Usage" }), ...rows);
}

function usageRow(r: AccountRow): HTMLElement {
  switch (r.kind) {
    case "limit":
      return el("div", { class: "usage-limit" }, el("span", { class: "usage-label", text: r.text, title: r.text }), el("span", { class: "usage-value", text: r.value ?? "" }));
    case "bar":
      return meter(r.text, r.percent ?? 0);
    case "group":
      return el("div", { class: "usage-group", text: r.text });
    case "error":
      return el("p", { class: "small error", text: r.text });
    case "text":
      return el("p", { class: "usage-note", text: r.text });
    default:
      return el("div", { class: "usage-resets", text: r.text });
  }
}

export interface CliCardOptions {
  pick(): void;
  /** Opens the CLI's install page (How to install, How to update). */
  install(): void;
  /** The usage lookup's answer for this CLI; absent: not looked up, so the card shows only what the check said. */
  usage?: UsageState;
  /** Its limits too (Settings), not only who it signs in as (the first run). */
  limits?: boolean;
  /** Settings: npm's latest version ("loading" while it is looked up); absent: no Latest line and no Update or Doctor. */
  latest?: LatestVersion | "loading";
  /** Runs the update (the install, when the CLI is missing): the caller asks the user first. */
  setUp?(): void;
  /** This CLI's Doctor. */
  doctor?(): void;
  /** What the last update, install or Doctor of this CLI said, at the card's foot. */
  result?: CliCardResult;
}

/** The foot of a CLI's card: an update or a Doctor running, what it said, or why it could not run. */
export type CliCardResult =
  | { kind: "running"; text: string }
  | { kind: "ran"; ran: CliRun; checks: Check[] }
  | { kind: "doctor"; checks: Check[] }
  | { kind: "error"; text: string };

const CLI_NAMES = { claude: "Claude Code", codex: "Codex" } as const;

/** The Latest line: npm's version and whether it is newer than the one found. */
export function latestText(c: CliStatus, latest: LatestVersion | "loading"): string {
  if (latest === "loading") return "Looking up…";
  if (!latest.version) return `Not known${latest.error ? ` (${latest.error})` : ""}`;
  const newer = c.state === "missing" ? null : updateAvailable(c.version, latest.version);
  return newer === null ? latest.version : newer ? `${latest.version}, update available` : `${latest.version}, up to date`;
}

/** The card's Install or Update button, if it has one: none without a command, none once it has npm's latest. */
export function setupAction(c: CliStatus, latest: LatestVersion | "loading" | undefined): { label: string; icon: string } | null {
  if (!c.setup.command) return null;
  if (c.state === "missing") return { label: "Install", icon: "cloud-download" };
  const version = latest && latest !== "loading" ? latest.version : null;
  const newer = updateAvailable(c.version, version);
  if (newer === false) return null;
  return { label: newer ? `Update to ${version}` : "Update", icon: "arrow-circle-up" };
}

/** A command as the user would type it: a word with a space in quotes. */
export function commandText(words: readonly string[]): string {
  return words.map((w) => (/\s/.test(w) ? `"${w}"` : w)).join(" ");
}

/** The question before an update or install: the exact command, and what it means for calls already running. */
export function setupQuestion(c: CliStatus): { title: string; message: string; confirm: string } {
  const name = CLI_NAMES[c.backend];
  const missing = c.state === "missing";
  return {
    title: missing ? `Install ${name}?` : `Update ${name}?`,
    message: `AgentDuo runs:\n${commandText(c.setup.command ?? [])}\n\n${missing ? "" : "Calls already running keep the version they started with; the next call uses the new one. "}` +
      `It can take a few minutes. Afterwards AgentDuo checks ${name} again (Doctor).`,
    confirm: missing ? "Install" : "Update",
  };
}

/** How an update or install ended, in a sentence; a file in use (Windows, a call still running) says what to do. */
export function runLine(ran: CliRun): string {
  if (ran.timedOut) return "Stopped: it did not end within 10 minutes.";
  if (ran.code === 0) return "Done.";
  const busy = /\b(EBUSY|EPERM)\b|resource busy/i.test(ran.output) ? " A file of the CLI is in use: try again once no call runs." : "";
  return `Failed: it exited with ${ran.code ?? "no code"}.${busy}`;
}

export function checkList(checks: readonly Check[]): HTMLElement {
  return el("ul", { class: "checks", attrs: { role: "list" } }, ...checks.map((c) => el("li", { class: c.ok ? "ok-text" : c.required ? "error" : "warn-text" },
    icon(c.ok ? "pass" : c.required ? "error" : "warning"), el("span", { text: ` ${c.ok ? "OK" : c.required ? "Failed" : "Warning"}: ${c.message}` }))));
}

function resultFoot(r: CliCardResult): HTMLElement {
  switch (r.kind) {
    case "running":
      return el("div", { class: "cli-result" }, el("p", { class: "small muted", text: r.text, attrs: { role: "status" } }));
    case "error":
      return el("div", { class: "cli-result" }, el("p", { class: "small error", text: r.text, attrs: { role: "status" } }));
    case "doctor":
      return el("div", { class: "cli-result" }, checkList(r.checks));
    default:
      return el("div", { class: "cli-result" },
        el("p", { class: `small ${r.ran.code === 0 && !r.ran.timedOut ? "ok-text" : "error"}`, text: runLine(r.ran), attrs: { role: "status" } }),
        r.ran.output ? el("details", {}, el("summary", { class: "small", text: "Output" }), el("pre", { class: "doc cli-output", text: r.ran.output })) : null,
        checkList(r.checks));
  }
}

export function cliCard(c: CliStatus, o: CliCardOptions): HTMLElement {
  const name = c.backend === "claude" ? "Claude Code" : "Codex";
  const signedIn = c.state === "signed-in";
  const who = cliAccount(c, o.usage);
  const plan = signedIn ? who.plan : null;
  return el("div", { class: "cli-card", attrs: { "data-backend": c.backend } },
    el("div", { class: "cli-head" },
      el("strong", { class: "cli-name" }, providerMark(c.backend), name),
      // Signed in: the email plainly, in the text colour; any other state is a coloured pill with its mark.
      el("span", { class: signedIn ? "pill account" : `pill ${STATE_CLASS[c.state]}`, text: cliStateWord(c, o.usage), title: (signedIn && who.email) || undefined })),
    el("dl", { class: "facts" },
      plan ? el("dt", { text: c.auth?.kind === "api" ? "Signs in with" : "Plan" }) : null, plan ? el("dd", { text: plan }) : null,
      el("dt", { text: "Binary" }), el("dd", {}, el("code", { text: c.configured }), el("span", { class: "muted", text: ` (${c.source})` })),
      el("dt", { text: "Found at" }), el("dd", {}, c.path ? el("code", { text: c.path }) : el("span", { class: "muted", text: "not found" })),
      c.path && o.latest ? el("dt", { text: "Installed with" }) : null, c.path && o.latest ? el("dd", { text: c.setup.how }) : null,
      el("dt", { text: "Version" }), el("dd", { text: c.version ?? "—" }),
      o.latest ? el("dt", { text: "Latest" }) : null, o.latest ? el("dd", { text: latestText(c, o.latest) }) : null),
    c.detail ? el("p", { class: `small ${STATE_CLASS[c.state]}-text`, text: c.detail }) : null,
    o.latest && c.setup.hint ? el("p", { class: "small muted", text: c.setup.hint }) : null,
    signedIn && o.limits && o.usage ? usageSection(o.usage) : null,
    el("div", { class: "row-actions" }, ...cliButtons(c, o)),
    o.result ? resultFoot(o.result) : null);
}

function cliButtons(c: CliStatus, o: CliCardOptions): Array<HTMLElement | null> {
  const running = o.result?.kind === "running";
  const action = o.setUp ? setupAction(c, o.latest) : null;
  // A CLI found but installed in a way the app cannot update: its install page says how.
  const page = c.state === "missing" ? "How to install" : o.latest && !c.setup.command ? "How to update" : null;
  return [
    action ? button(action.label, o.setUp!, { class: "small primary", icon: action.icon, disabled: running }) : null,
    o.doctor && c.state !== "missing" ? button("Doctor", o.doctor, { class: "small", icon: "checklist", disabled: running }) : null,
    button("Choose binary…", o.pick, { class: "small", icon: "file-binary", disabled: running }),
    page ? button(page, o.install, { class: "small", icon: "link-external" }) : null,
  ];
}

export function launcherNote(l: LauncherInfo): HTMLElement {
  return el("p", { class: "muted small" }, `PATH for the agents: ${l.entries} entries, from ${l.sources.join(", ") || "the app's own"}.`,
    l.shellProblem ? el("span", { class: "warn-text", text: ` The login shell did not answer: ${l.shellProblem}` }) : null);
}

export function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (Array.isArray(v)) return v.length ? v.join(" ") : "(none)";
  if (typeof v === "boolean") return v ? "on" : "off";
  return String(v);
}

export type EditorKind = "number" | "list" | "text" | "choice" | "checks" | "rounds";

/** The values a choice setting takes, as config validation allows them. */
export const CHOICES: Partial<Record<ConfigEntry["kind"], readonly string[]>> = {
  prompts: ["ask", "deny"], backend: ["codex", "claude"], mode: PIPELINE_MODE_CHOICES, approval: ["deep", "always", "never"],
};

/** What an entry's editor holds, as the value to save, by the editor its kind has; empty is null where null is allowed. */
export function parseEditorValue(kind: EditorKind, raw: string, nullable: boolean): unknown {
  if (kind === "list") return raw.split("\n").map((s) => s.trim()).filter(Boolean);
  if (!raw.trim() && nullable) return null;
  if (kind === "number") {
    const n = Number(raw);
    if (!raw.trim() || !Number.isFinite(n)) throw new Error("not a number");
    return n;
  }
  return raw;
}

/** The editor of an entry, by what its value is (never by the value it has now: a budget is null until it is set). */
export function editorKind(e: Pick<ConfigEntry, "kind">): EditorKind {
  switch (e.kind) {
    case "args":
      return "list";
    case "budget":
    case "positive":
    case "count":
    case "limit":
      return "number";
    case "prompts":
    case "toggle":
    case "backend":
    case "mode":
    case "approval":
    case "effort":
      return "choice";
    case "bin":
    case "model":
    case "env":
      return "text";
    case "resolvers":
      return "checks";
    case "rounds":
    case "fixes":
      return "rounds";
  }
}

/** What a round limit's control shows: the number of versions (the default's while it goes until agreed), and whether it does. */
export function roundsShown(e: Pick<ConfigEntry, "defaultValue">, current: unknown): { versions: number; untilAgreed: boolean } {
  const fallback = typeof e.defaultValue === "number" ? e.defaultValue : 3;
  return { versions: typeof current === "number" ? current : fallback, untilAgreed: current === UNTIL_AGREED };
}

/** The services research mode looks sources up in, by name. */
export const RESOLVER_NAMES: Record<Resolver, string> = { arxiv: "arXiv", crossref: "Crossref", openalex: "OpenAlex" };

/** The services after one is ticked or unticked: a new one goes last, and the order the file had stays. */
export function resolversAfter(current: readonly string[], resolver: Resolver, on: boolean): string[] {
  if (!on) return current.filter((r) => r !== resolver);
  return current.includes(resolver) ? [...current] : [...current, resolver];
}

/** A step's own model or effort on a CLI (claude.role_models.implementer…), shown with who plays that step. */
const isStepKey = (key: string) => /^(claude|codex)\.role_(models|efforts)\./.test(key);

export function groupOf(key: string): string {
  const head = key.split(".")[0]!;
  // What the chat shows (display.*) is the app's own choice: General draws it, saved for all projects.
  if (head === "display") return "general";
  // The pipeline's mode and rounds, and each step's model and effort, sit with who plays each step: they shape the workflow.
  if (head === "pipeline" || head === "clarification" || isStepKey(key)) return "agents";
  return ["claude", "codex", "agents", "limits", "research"].includes(head) ? head : "other";
}

/** Labels describe tasks; config keys remain available in the label's tooltip. */
export function settingLabel(key: string): string {
  const parts = key.split(".");
  if (parts[1] === "role_args") return `${STEP_WORDS[parts[2]!] ?? words(parts[2]!)} options`;
  if (parts[1] === "role_models") return `${STEP_WORDS[parts[2]!] ?? words(parts[2]!)}: model`;
  if (parts[1] === "role_efforts") return `${STEP_WORDS[parts[2]!] ?? words(parts[2]!)}: ${parts[0] === "codex" ? "reasoning effort" : "effort"}`;
  if (parts[0] === "agents") return words(parts[1]!);
  if (parts[0] === "pipeline" && parts[1] === "modes") return `${words(parts[2]!)}: ${parts[3] === "plan_versions" ? "plan versions" : "fix rounds"}`;
  if (parts[0] === "research") return RESEARCH_LABELS[key] ?? words(parts.at(-1)!);
  const labels: Record<string, string> = {
    bin: "CLI executable", model: "Model", args: "Options", max_budget_usd: "Budget per call", permission_prompts: "Permission requests", mode: "Pipeline mode",
    plan_approval: "Plan approval", enabled: "Questions from the agents", usage_summary: "Usage summary",
    max_planning_rounds: "Team planning rounds", max_discussion_rounds: "Discussion rounds",
    max_retries: "Retries", max_consecutive_gate_failures: "Failed checks in a row", agent_timeout_sec: "Agent timeout",
    agent_idle_timeout_sec: "Idle timeout", gate_timeout_sec: "Check timeout", max_diff_chars: "Diff size", max_gate_output_chars: "Check output size",
    max_run_tokens: "Tokens per run", max_run_cost_usd: "Cost per run", max_run_agent_calls: "Agent calls per run", max_run_minutes: "Work time per run",
  };
  return labels[parts[1]!] ?? words(parts.at(-1)!);
}

const RESEARCH_LABELS: Record<string, string> = {
  "research.max_parallel": "Calls at once",
  "research.limits.max_topics": "Survey topics",
  "research.limits.max_ideas": "Ideas per round",
  "research.limits.shortlist": "Ideas you choose from",
  "research.limits.max_idea_rounds": "Idea rounds",
  "research.limits.max_plan_rounds": "Plan versions",
  "research.limits.max_duels": "Close pairs judged again",
  "research.limits.max_contract_rounds": "Contract versions",
  "research.limits.max_fix_rounds": "Fix rounds",
  "research.limits.dev_patience": "Development patience",
  "research.limits.max_parallel_runs": "Runs at once",
  "research.limits.max_compute_hours": "Compute hours",
  "research.limits.max_paper_rounds": "Paper versions",
  "research.sources.resolvers": "Source lookups",
  "research.sources.openalex_key_env": "OpenAlex key variable",
};

/** What a setting does, under its label. */
export function settingHelp(key: string): string {
  const [head, name, role] = key.split(".") as [string, string, string | undefined];
  const cli = head === "claude" ? "Claude Code" : "Codex";
  if (name === "role_args") return `Added after the options above when ${cli} runs the ${(STEP_WORDS[role!] ?? words(role!)).toLowerCase()} step.`;
  if (name === "role_models") return `${cli}'s model for this step.`;
  if (name === "role_efforts") return `${cli}'s ${head === "codex" ? "reasoning effort" : "effort"} for this step.`;
  if (head === "pipeline" && name === "modes") {
    return key.endsWith(".plan_versions")
      ? `Plan versions a ${role} run may write when the check sends the plan back, before it asks you.`
      : `Fix rounds a ${role} run may take while the review still blocks, before it asks you. Nothing is waived when they run out.`;
  }
  const help: Record<string, string> = {
    "claude.model": "Default leaves it to Claude Code's own setting.",
    "codex.model": "Default leaves it to Codex's own setting (~/.codex/config.toml).",
    "claude.permission_prompts": "When Claude needs approval for a tool: ask you in the chat, or deny it.",
    "claude.max_budget_usd": "The most one Claude call may spend. Empty: no limit.",
    "clarification.enabled": "Let the agents ask you questions with choices when something only you know would change the result (the planner between its " +
      "steps, Claude inside a step). Separate from permission requests: an answer never allows a tool, widens the task or skips a check.",
    "display.usage_summary": "When a pipeline run finishes or stops, a discussion ends, or a team or research run stops, add a line with what " +
      "each CLI used: Claude's tokens and cost, Codex's tokens (Codex reports no cost). Off: the running totals by CLI still show.",
    "pipeline.mode": "How much planning and review a new run spends. Auto: picked from the first plan. Fast: small, clear tasks (no plan check; " +
      "a review only when needed). Balanced: the plan is checked when it names a risk area, the code reviewed once the checks pass. Deep: large or " +
      "risky tasks (two plans merged, always checked and reviewed). A run's mode only goes up; every mode keeps the checks and your decisions.",
    "pipeline.plan_approval": "When the run pauses for your approval of the plan before any code: in deep runs only, always, or never.",
    "agents.builder": "Plans the task and implements it, in one session.",
    "agents.verifier": "Checks the plan when the mode asks for it, and reviews the code. When a fix loop stalls, the two switch.",
    "limits.max_planning_rounds": "Team mode: plan and review rounds before the team asks you. A pipeline's plan versions are set per mode.",
    "limits.max_discussion_rounds": "Reviews in a /discuss before Codex sums it up.",
    "limits.max_retries": "Retries of an agent call that failed.",
    "limits.max_consecutive_gate_failures": "Rounds with failing checks before the run asks you.",
    "limits.agent_timeout_sec": "The longest one agent call may take.",
    "limits.agent_idle_timeout_sec": "Stops an agent that prints nothing for this long. 0: never.",
    "limits.gate_timeout_sec": "The longest one check may take.",
    "limits.max_diff_chars": "How much of the diff a reviewer is shown.",
    "limits.max_gate_output_chars": "How much of a check's output the agents are shown.",
    "limits.max_run_tokens": "Tokens a pipeline, team or research run may use in all before it asks you. A call that crosses it finishes. Empty: no limit.",
    "limits.max_run_cost_usd": "Cost a pipeline, team or research run may report in all before it asks you. In a pipeline, Claude stops a call at what is left; Codex reports no cost, so its calls are not counted. Empty: no limit.",
    "limits.max_run_agent_calls": "Agent calls a pipeline, team or research run may make, retries included, before it asks you. Empty: no limit.",
    "limits.max_run_minutes": "Time a pipeline, team or research run may work, not counting waits for you, before it asks you. A call already running finishes. Empty: no limit.",
    "research.max_parallel": "Member calls that run at the same time. The advisor's turns do not count: you wait for them.",
    "research.limits.max_topics": "The most topics the PI may split the survey into.",
    "research.limits.max_ideas": "Ideas asked for in one round, split evenly among the scouts (rounded up).",
    "research.limits.shortlist": "Ranked ideas you choose from, 1 to 5.",
    "research.limits.max_idea_rounds": "Rounds of ideas, the first included: another one runs while fewer than three ideas survive the checks.",
    "research.limits.max_plan_rounds": "Versions of a plan, the first included. A plan still blocked at the last one is contested: you choose " +
      "whether the PI revises it again. Until agreed: versions go on until the critic passes one, and stop once two in a row leave no fewer blocking issues.",
    "research.limits.max_duels": "Pairs near the shortlist's cut that the critics judge once more. 0: none.",
    "research.limits.max_contract_rounds": "Versions of an experiment's contract, the first included. One a critic still blocks at the last, or whose evaluator " +
      "check fails, ends that experiment without runs. Until agreed: versions go on until one passes, and stop once two in a row leave no fewer problems.",
    "research.limits.max_fix_rounds": "Times the engineer fixes an experiment a review of its runs sent back, 0 for none. At the last, you are asked " +
      "whether the fixes go on. Until agreed: rounds go on until the critic passes it, and stop once two reviews in a row leave no fewer blocking findings.",
    "research.limits.max_parallel_runs": "Approved runs that run at once on this machine.",
    "research.limits.max_compute_hours": "Hours of runs on this machine in all, when the run setup you approve names none; empty for no limit (the " +
      "default). Reaching it stops the run; /resume goes on, with as many hours more.",
    "research.limits.dev_patience": "Development rounds in a row that bring no better version (a higher class, or the protocol's smallest meaningful " +
      "gain) before you are asked what next: confirm the selected version, more rounds, a change of direction, or stop.",
    "research.limits.max_paper_rounds": "Versions of the paper, the first included: each is reviewed, and AgentDuo keeps the best. Until agreed: versions " +
      "go on until no blocking issue is left, and stop once two in a row leave no fewer, or a version scores lower than the best.",
    "research.sources.resolvers": "Where AgentDuo checks each source the agents cite; it sends only an identifier or a title. None: every source " +
      "stays unchecked. OpenAlex is asked only with a key.",
    "research.sources.openalex_key_env": "The name of the environment variable that holds your OpenAlex key; the key itself is never saved here. " +
      "An app opened from a launcher gets only PATH from your shell, so a variable set in your shell's startup files reaches it only when you " +
      "start the app from a terminal. Empty: OpenAlex is not asked.",
  };
  if (name === "bin") return `The command or path AgentDuo runs for ${cli}.`;
  if (name === "args") return `Added to every ${cli} call. Pick them from the list; AgentDuo writes the flags.`;
  return help[key] ?? "";
}

/** The unit after a number's field. */
export function settingUnit(key: string): string {
  if (key.endsWith("_sec")) return "seconds";
  if (key.endsWith("_chars")) return "characters";
  if (key.endsWith("_usd")) return "USD";
  if (key.endsWith("_tokens")) return "tokens";
  if (key.endsWith("_calls")) return "calls";
  if (key.endsWith("_minutes")) return "minutes";
  return "";
}

/** Where the value in effect comes from, in words; null for a default. */
/**
 * A switch General saves for all projects (the user config): on as that file says, else as the default; and, when
 * the open project or this session sets its own value, a line that says so, since that value wins there.
 */
export function globalSwitch(e: Pick<ConfigEntry, "global" | "project" | "session" | "defaultValue">): { checked: boolean; note: string | null } {
  const checked = (e.global ? e.global.value : e.defaultValue) === true;
  const word = (v: unknown) => (v === true ? "on" : "off");
  if (e.session) return { checked, note: `Until the app closes, this project has it ${word(e.session.value)} (a chat setting).` };
  if (e.project) return { checked, note: `This project's own config has it ${word(e.project.value)}, which wins there.` };
  return { checked, note: null };
}

export function sourceText(e: Pick<ConfigEntry, "source" | "projectOverridesGlobal">, scope: ConfigScope): { text: string; warn: boolean } | null {
  if (scope === "global" && e.projectOverridesGlobal && e.source === "project") return { text: "This project sets its own value, which wins here.", warn: true };
  const from: Record<ConfigEntry["source"], string | null> = { default: null, global: "Set for all projects", project: "Set for this project", session: "Set until the app closes" };
  const text = from[e.source];
  return text ? { text, warn: false } : null;
}

/**
 * A model picker's choices: Default (`defaultLabel`: a step's says it is the CLI's model), the models the CLI lists,
 * and the model set now even when it is not among them.
 */
export function modelChoices(listed: readonly ModelChoice[], current: string | null, defaultLabel = "Default"): Array<{ value: string; label: string }> {
  return [
    { value: DEFAULT_MODEL, label: defaultLabel },
    ...(current && !listed.some((m) => m.id === current) ? [{ value: current, label: modelName(current) }] : []),
    ...listed.map((m) => ({ value: m.id, label: m.label })),
    { value: OTHER_MODEL, label: "Other model…" },
  ];
}
const DEFAULT_MODEL = "";
const OTHER_MODEL = "\u0000other";

/**
 * A step's effort choices: Default (the effort every call of the CLI gets), then the efforts its model takes when the
 * CLI listed them (`modelEfforts`), else every effort the CLI takes, and the one set now even when it is not among them.
 */
export function effortChoices(backend: "claude" | "codex", modelEfforts: readonly string[] | null, current: string | null, defaultLabel: string): Array<{ value: string; label: string }> {
  const list: readonly string[] = modelEfforts?.length ? modelEfforts : backend === "claude" ? CLAUDE_EFFORTS : CODEX_EFFORTS;
  return [
    { value: DEFAULT_MODEL, label: defaultLabel },
    ...(current && !list.includes(current) ? [{ value: current, label: current }] : []),
    ...list.map((e) => ({ value: e, label: e })),
  ];
}

/** What a row shows: the value of the scope being edited, else what new work gets. */
const shownValue = (e: ConfigEntry, scope: ConfigScope): unknown => (e[scope] ? e[scope]!.value : e.effective);

/**
 * A side's rows in Workflow roles (the builder, the verifier): which CLI plays it, then that CLI's model and effort for
 * each step it plays, the CLI being the one the "who" row shows in `scope` (the other CLI's values stay saved, unused
 * while it does not play the side).
 */
export function stepRows(entries: readonly ConfigEntry[], side: string, scope: ConfigScope): string[] {
  const who = entries.find((e) => e.key === `agents.${side}`);
  if (!who) return [];
  const backend = shownValue(who, scope) === "codex" ? "codex" : "claude";
  return [who.key, ...(SIDE_STEPS[side] ?? []).flatMap((role) => [`${backend}.role_models.${role}`, `${backend}.role_efforts.${role}`])];
}

/** The steps each side of the pipeline plays: the builder plans and implements, the verifier checks the plan and reviews. */
const SIDE_STEPS: Record<string, readonly string[]> = { builder: ["planner", "implementer"], verifier: ["plan_reviewer", "code_reviewer"] };
/** A step as its rows name it. */
const STEP_WORDS: Record<string, string> = { planner: "Planning", plan_reviewer: "Plan check", implementer: "Implementation", code_reviewer: "Review" };

function words(value: string): string {
  const text = value.replaceAll("_", " ");
  return text[0]!.toUpperCase() + text.slice(1);
}

const controlId = (key: string) => `cfg-${key.replace(/[^a-z0-9]/gi, "-")}`;

export const CONFIG_GROUPS: Array<{ id: string; title: string; description: string; cards: Array<{ title: string | null; keys: string[] }> }> = [
  {
    id: "claude", title: "Claude Code", description: "How AgentDuo runs Claude Code. A change reaches its next call, also in a pipeline that is running.",
    cards: [{ title: null, keys: ["claude.model", "claude.permission_prompts", "claude.max_budget_usd"] }, { title: null, keys: ["claude.args"] }],
  },
  {
    id: "codex", title: "Codex", description: "How AgentDuo runs Codex. A change reaches its next call, also in a pipeline that is running.",
    cards: [{ title: null, keys: ["codex.model"] }, { title: null, keys: ["codex.args"] }],
  },
  {
    id: "agents", title: "Workflow roles",
    description: "How deep a pipeline goes, who builds and who verifies, and the model and effort of each step. The mode, its rounds and who " +
      "plays each side apply to new runs; a step's model and effort reach a running pipeline from its next call.",
    cards: [
      { title: null, keys: ["pipeline.mode", "pipeline.plan_approval", "clarification.enabled"] },
      { title: "Rounds per mode", keys: ["fast", "balanced", "deep"].flatMap((m) => [`pipeline.modes.${m}.plan_versions`, `pipeline.modes.${m}.fix_rounds`]) },
    ],
  },
  {
    id: "limits", title: "Rounds & limits", description: "How many rounds the agents take and how long they may work. A change applies to new work.",
    cards: [
      { title: "Rounds", keys: ["limits.max_discussion_rounds", "limits.max_retries", "limits.max_consecutive_gate_failures", "limits.max_planning_rounds"] },
      { title: "Time", keys: ["limits.agent_timeout_sec", "limits.agent_idle_timeout_sec", "limits.gate_timeout_sec"] },
      { title: "Size", keys: ["limits.max_diff_chars", "limits.max_gate_output_chars"] },
      { title: "Budget per run", keys: ["limits.max_run_tokens", "limits.max_run_cost_usd", "limits.max_run_agent_calls", "limits.max_run_minutes"] },
    ],
  },
  {
    id: "research", title: "Research",
    description: "Who does the research, how far a /research run goes and where AgentDuo checks its sources. A change applies to research runs " +
      "started after it; one that is going or resumed keeps its own.",
    cards: [
      { title: "Calls", keys: ["research.max_parallel"] },
      { title: "Rounds", keys: ["research.limits.max_topics", "research.limits.max_ideas", "research.limits.shortlist", "research.limits.max_idea_rounds",
        "research.limits.max_plan_rounds", "research.limits.max_duels"] },
      { title: "Experiments", keys: ["research.limits.max_contract_rounds", "research.limits.max_fix_rounds", "research.limits.dev_patience",
        "research.limits.max_parallel_runs", "research.limits.max_compute_hours"] },
      { title: "Paper", keys: ["research.limits.max_paper_rounds"] },
      { title: "Sources", keys: ["research.sources.resolvers", "research.sources.openalex_key_env"] },
    ],
  },
];

const SCOPE_HELP: Record<ConfigScope, string> = {
  global: "Your defaults for every project and for conversations outside one.",
  project: "Only this project; its values win over your all-project defaults.",
  session: "Only this project's open conversations, until the app closes.",
};

export class SettingsPanel {
  private section: SettingsSection = "general";
  private scope: ConfigScope = "global";
  private configGroup = "claude";
  private advancedOpen = false;
  private view: ConfigurationView | null = null;
  /** Settings → Configuration → Research's members list, kept while the page shows one project (a redraw keeps the draft). */
  private research: { projectId: string | null; editor: ResearchMembersEditor } | null = null;
  private updateCard: HTMLElement | null = null;
  private readonly nav = el("nav", { class: "settings-nav", attrs: { "aria-label": "Settings sections" } });
  private readonly body = el("div", { class: "settings-body" });
  private readonly notices = el("div", { class: "notices" });

  /** Gives focus back to what had it before the page opened (or its redrawn copy); null while the page is closed. */
  private giveFocusBack: (() => void) | null = null;

  constructor(private readonly root: HTMLElement, private readonly host: SettingsHost) {
    const side = el("aside", { class: "settings-side" }, el("div", { class: "settings-drag" }), el("h2", { class: "settings-title", text: "Settings", attrs: { id: "settings-title" } }), this.nav);
    const head = el("header", { class: "settings-head" }, el("span", { class: "spacer" }), button("Done", () => this.close(), { class: "primary small", icon: "check" }));
    root.replaceChildren(el("div", { class: "settings-main" }, side, el("div", { class: "settings-pane" }, head, this.body)));
    root.setAttribute("aria-modal", "true");
    // On the document, not the page: a redraw of the page (a section's tab, its body) can drop the focus to <body>,
    // and Escape must still close it. A form or a dialog over the page that takes Escape stops it first.
    document.addEventListener("keydown", (e) => {
      if (root.hidden) return;
      if (e.key === "Escape" && !e.defaultPrevented) this.close();
      else if (e.key === "Tab") this.keepFocus(e);
    });
  }

  /** Closes the page and gives focus back to what opened it. */
  private close(): void {
    const back = this.giveFocusBack;
    this.giveFocusBack = null;
    this.host.close();
    back?.();
  }

  /** Tab and Shift+Tab stay inside the page while it is open: the workbench behind it is not reachable. */
  private keepFocus(e: KeyboardEvent): void {
    const items = [...this.root.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [tabindex]")]
      .filter((n) => !n.hasAttribute("disabled") && n.tabIndex >= 0 && n.getClientRects().length > 0);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const at = document.activeElement;
    if (e.shiftKey && (at === first || !this.root.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !this.root.contains(at))) { e.preventDefault(); first.focus(); }
  }

  private projectId(): string | null {
    const id = this.host.snapshot()?.active.projectId ?? null;
    return id === CONVERSATIONS_PROJECT_ID ? null : id;
  }

  open(section: SettingsSection = this.section): void {
    if (!this.giveFocusBack && !this.root.contains(document.activeElement)) this.giveFocusBack = rememberFocus();
    this.section = section;
    if (!this.projectId() && this.scope !== "global") this.scope = "global";
    this.nav.replaceChildren(...SECTIONS.map(([id, label]) => {
      const b = el("button", { class: `settings-tab${id === this.section ? " active" : ""}`, text: label, attrs: { type: "button", "aria-current": id === this.section ? "page" : null } });
      b.addEventListener("click", () => this.open(id));
      return b;
    }));
    void this.draw();
  }

  private page(nodes: Node[]): HTMLElement {
    const title = SECTIONS.find(([id]) => id === this.section)![1];
    // Team's two panels sit side by side: its page may be wider than the others.
    return el("div", { class: `settings-page${this.section === "team" ? " wide" : ""}` }, el("h1", { class: "page-title", text: title }), ...nodes);
  }

  private async draw(): Promise<void> {
    this.body.replaceChildren(this.page([el("p", { class: "muted", text: "Loading…" })]));
    try {
      const nodes = await this[this.section]();
      this.body.replaceChildren(this.page(nodes));
    } catch (e) {
      this.body.replaceChildren(this.page([el("p", { class: "error", text: errorText(e) })]));
    }
  }

  // ------------------------------------------------------------------ general
  private async general(): Promise<Node[]> {
    const prefs = this.host.snapshot()?.prefs;
    if (!prefs) return [el("p", { class: "muted", text: "Loading…" })];
    const status = el("p", { class: "small status-line", attrs: { role: "status" } });
    const theme = el("select", { attrs: { id: "pref-theme" } }, ...(["system", "light", "dark"] as const).map((t) => {
      const o = el("option", { text: t === "system" ? "As the system" : t === "light" ? "Light" : "Dark", attrs: { value: t } });
      o.selected = prefs.theme === t;
      return o;
    }));
    theme.addEventListener("change", () => void busy(null, status, () => this.host.setPrefs({ theme: theme.value as Preferences["theme"] })));
    const size = el("input", { attrs: { id: "pref-font", type: "range", min: String(FONT_RANGE.min), max: String(FONT_RANGE.max), step: "1" } });
    size.value = String(prefs.fontSize);
    const sizeLabel = el("span", { class: "muted", text: `${prefs.fontSize}px` });
    size.addEventListener("input", () => (sizeLabel.textContent = `${size.value}px`));
    size.addEventListener("change", () => void busy(null, status, () => this.host.setPrefs({ fontSize: Number(size.value) })));
    const recipient = el("select", { attrs: { id: "pref-recipient" } }, ...(["codex", "claude"] as const).map((b) => {
      const o = el("option", { text: b === "codex" ? "Codex" : "Claude Code", attrs: { value: b } });
      o.selected = prefs.defaultRecipient === b;
      return o;
    }));
    recipient.addEventListener("change", () => void busy(null, status, () => this.host.setPrefs({ defaultRecipient: recipient.value as Preferences["defaultRecipient"] })));
    this.updateCard = card(this.updateRows());
    const display = await this.displayRows();
    return [
      el("h3", { text: "Appearance" }),
      card([row("Theme", "pref-theme", theme), row("Font size", "pref-font", el("span", { class: "inline" }, size, sizeLabel))]),
      el("h3", { text: "Conversations" }),
      card([row("New messages go to", "pref-recipient", recipient, "Who answers a new conversation's messages. Who plans, implements and reviews is under Configuration → Workflow roles.")]),
      el("p", { class: "muted small", text: "Each conversation's model, effort and Claude's permission mode are also in its chat: the gear above the composer (as /claude, /codex and /mode)." }),
      ...(display.length ? [el("h3", { text: "Token usage" }), card(display)] : []),
      el("h3", { text: "Updates" }),
      this.updateCard,
      status,
    ];
  }

  /** What the chat shows (display.*, as the usage summary): a switch each, saved for all projects (the user config). */
  private async displayRows(): Promise<HTMLElement[]> {
    let view: ConfigurationView;
    try {
      view = await call({ method: "settings.read", projectId: this.projectId() });
    } catch (e) {
      return [el("p", { class: "error small pad", text: errorText(e) })];
    }
    return view.entries.filter((e) => groupOf(e.key) === "general").map((e) => this.globalSwitchRow(e));
  }

  private globalSwitchRow(e: ConfigEntry): HTMLElement {
    const id = controlId(e.key);
    const state = globalSwitch(e);
    const status = el("p", { class: "small setting-status", attrs: { role: "status" } });
    const box = el("input", { attrs: { id, type: "checkbox" } });
    box.checked = state.checked;
    box.addEventListener("change", () => {
      const want = box.checked;
      status.textContent = "";
      status.classList.remove("error", "ok-text");
      box.disabled = true;
      void call({ method: "settings.update", projectId: this.projectId(), scope: "global", key: e.key, value: want })
        .then(() => {
          status.textContent = "Saved for all projects";
          status.classList.add("ok-text");
        })
        .catch((x: unknown) => {
          box.checked = !want;
          status.textContent = errorText(x);
          status.classList.add("error");
        })
        .finally(() => (box.disabled = false));
    });
    const help = settingHelp(e.key);
    return el("div", { class: "setting-row", attrs: { "data-key": e.key } },
      el("div", { class: "setting-text" },
        el("label", { class: "setting-label", text: settingLabel(e.key), title: e.key, attrs: { for: id } }),
        help ? el("p", { class: "setting-help", text: help }) : null,
        state.note ? el("p", { class: "setting-source warn-text", text: state.note }) : null),
      el("div", { class: "setting-control" }, box),
      status);
  }

  /** The Updates card, drawn again at each step main says (checking, downloading, ready…) while it is in the page. */
  updateChanged(): void {
    if (this.updateCard?.isConnected) this.updateCard.replaceChildren(...this.updateRows());
  }

  private updateRows(): HTMLElement[] {
    const s = this.host.update();
    const prefs = this.host.snapshot()?.prefs;
    let control: HTMLElement = el("span");
    switch (updateAction(s)) {
      case "install":
        control = button("Restart to update", () => this.host.installUpdate(), { class: "primary small", icon: "debug-restart" });
        break;
      case "download":
        control = button("Download", () => this.host.downloadUpdate(), { class: "primary small", icon: "cloud-download" });
        break;
      case "check": {
        const b = button("Check now", () => {
          b.disabled = true;
          void this.host.checkUpdate().finally(() => (b.disabled = false));
        }, { class: "small", icon: "refresh", disabled: s.status === "checking" || s.status === "downloading" });
        control = b;
        break;
      }
    }
    // Not a <label for> the button: the button keeps its own name (Check now, Download, Restart to update).
    const version = el("div", { class: "setting-row update-row", attrs: { "data-status": s.status } },
      el("div", { class: "setting-text" }, el("span", { class: "setting-label", text: `AgentDuo ${this.host.snapshot()?.versions.app ?? ""}`.trim() }),
        el("p", { class: "setting-help", text: updateLine(s), attrs: { role: "status" } })),
      el("div", { class: "setting-control" }, control));
    if (s.status === "off" || !prefs) return [version];
    const auto = el("input", { attrs: { id: "pref-auto-update", type: "checkbox" } });
    auto.checked = prefs.autoUpdate;
    auto.addEventListener("change", () => void this.host.setPrefs({ autoUpdate: auto.checked }).catch(() => (auto.checked = !auto.checked)));
    return [version, row("Check for updates automatically", "pref-auto-update", auto, "When AgentDuo starts, then every few hours.")];
  }

  // ------------------------------------------------------------------ agents
  /** Both agents' cards, with their accounts and limits as this project's config (the user config with none) finds them. */
  private async agents(): Promise<Node[]> {
    const projectId = this.projectId();
    const store = this.host.usage;
    const out = el("div", { class: "cli-grid" });
    const status = el("p", { class: "small status-line", attrs: { role: "status" } });
    const updated = el("span", { class: "muted small" });
    let r: { clis: CliStatus[]; launcher: LauncherInfo } | null = null;
    let latest: Record<CliStatus["backend"], LatestVersion> | "loading" = "loading";
    const results = new Map<CliStatus["backend"], CliCardResult>();
    const draw = () => {
      if (!r) return;
      const usage = store.of(projectId);
      const looking = store.looking(projectId);
      out.replaceChildren(...r.clis.map((c) => cliCard(c, {
        pick: () => void busy(null, status, async () => {
          const next = await call({ method: "cli.pick", backend: c.backend });
          if (next) r = next;
          draw();
        }),
        install: () => void call({ method: "link.open", link: c.backend === "claude" ? "claude-install" : "codex-install" }).catch(() => undefined),
        usage: usage?.value[c.backend] ?? { status: "loading" }, limits: true,
        latest: latest === "loading" ? "loading" : latest[c.backend],
        setUp: () => void this.setUpCli(c, projectId, results, (next) => {
          if (next) r = next;
          draw();
        }),
        doctor: () => void (async () => {
          results.set(c.backend, { kind: "running", text: "Checking…" });
          draw();
          try {
            results.set(c.backend, { kind: "doctor", checks: (await call({ method: "cli.doctor", projectId, backend: c.backend })).checks });
          } catch (e) {
            results.set(c.backend, { kind: "error", text: errorText(e) });
          }
          draw();
        })(),
        result: results.get(c.backend),
      })), launcherNote(r.launcher));
      updated.textContent = looking ? (usage ? "Updating usage…" : "Looking up usage…") : usage ? updatedText(usage.at, Date.now()) : "";
    };
    r = await call({ method: "cli.status", projectId });
    void call({ method: "cli.latest" }).then((v) => (latest = v), (e: unknown) => {
      const missing = { version: null, error: errorText(e) };
      latest = { claude: missing, codex: missing };
    }).then(() => {
      if (out.isConnected) draw();
    });
    // A lookup from here or from the sidebar draws the cards again while they are in the page.
    const off = store.subscribe(() => {
      if (out.isConnected) draw();
    });
    void store.ensure(projectId, USAGE_STALE_MS);
    draw();
    // While the page shows: "Updated 3 min ago" keeps its age, and the numbers are looked up again every 5 minutes.
    const tick = window.setInterval(() => {
      if (!updated.isConnected) {
        off();
        return window.clearInterval(tick);
      }
      if (!this.root.hidden && !document.hidden) void store.ensure(projectId, USAGE_PERIOD_MS);
      draw();
    }, 30_000);
    const recheck = button("Recheck", () => void busy(recheck, status, async () => {
      const [next] = await Promise.all([call({ method: "cli.status", projectId }), store.refresh(projectId)]);
      r = next;
      draw();
    }), { class: "small", icon: "refresh" });
    return [
      el("p", { class: "muted", text: "AgentDuo runs both CLIs you installed and signed in to. Signing in happens in a terminal: run `claude` and type /login, and run `codex login`." }),
      out, el("div", { class: "row-actions" }, recheck, updated), status,
    ];
  }

  /**
   * A CLI's update (its install, when it is missing), once the user confirmed the exact command: the card says it runs,
   * then how it ended, its output and the Doctor main ran after it; `done` gets both CLIs as main checked them again.
   */
  private async setUpCli(c: CliStatus, projectId: string | null, results: Map<CliStatus["backend"], CliCardResult>,
    done: (next: { clis: CliStatus[]; launcher: LauncherInfo } | null) => void): Promise<void> {
    const command = c.setup.command;
    if (!command || results.get(c.backend)?.kind === "running") return;
    if (!(await confirmDialog(setupQuestion(c)))) return;
    const missing = c.state === "missing";
    results.set(c.backend, { kind: "running", text: `${missing ? "Installing" : "Updating"} ${CLI_NAMES[c.backend]}… this can take a few minutes.` });
    done(null);
    try {
      const r = await call({ method: missing ? "cli.install" : "cli.update", projectId, backend: c.backend, command });
      results.set(c.backend, { kind: "ran", ran: r.ran, checks: r.checks });
      done({ clis: r.clis, launcher: r.launcher });
    } catch (e) {
      results.set(c.backend, { kind: "error", text: errorText(e) });
      done(null);
    }
  }

  // ------------------------------------------------------------------ configuration
  private async configuration(): Promise<Node[]> {
    this.view = await call({ method: "settings.read", projectId: this.projectId() });
    return this.drawConfiguration();
  }

  private drawConfiguration(): Node[] {
    const view = this.view!;
    const projectId = this.projectId();
    const scopes = el("div", { class: "segmented", attrs: { role: "radiogroup", "aria-label": "Where a change is saved" } });
    for (const [s, label, enabled] of [["global", "All projects", true], ["project", "This project", !!projectId], ["session", "Until app closes", !!projectId]] as const) {
      const b = el("button", { class: `seg${this.scope === s ? " active" : ""}`, text: label, attrs: { type: "button", role: "radio", "aria-checked": String(this.scope === s) } });
      b.disabled = !enabled;
      if (!enabled) b.title = "Open a project first";
      b.addEventListener("click", () => {
        this.scope = s;
        this.redraw();
      });
      scopes.append(b);
    }
    const scopeCard = el("div", { class: "scope-card" },
      el("div", { class: "scope-text" }, el("strong", { text: "Apply changes to" }), el("p", { class: "muted small", text: SCOPE_HELP[this.scope] })), scopes);
    this.drawNotices();

    const groups = CONFIG_GROUPS.filter((g) => view.entries.some((e) => groupOf(e.key) === g.id));
    if (!groups.some((g) => g.id === this.configGroup)) this.configGroup = groups[0]?.id ?? "claude";
    const tabs = el("div", { class: "config-tabs", attrs: { role: "tablist", "aria-label": "Configuration groups" } }, ...groups.map((g) => {
      const tab = el("button", { class: `config-tab${this.configGroup === g.id ? " active" : ""}`, text: g.title, attrs: { type: "button", role: "tab", "aria-selected": String(this.configGroup === g.id) } });
      tab.addEventListener("click", () => {
        this.configGroup = g.id;
        this.redraw();
      });
      return tab;
    }));
    const files = view.files.map((f) => el("div", { class: `setting-row file-row${f.error ? " bad" : ""}` },
      el("div", { class: "setting-text" },
        el("span", { class: "setting-label", text: f.scope === "global" ? "All projects (user config)" : "This project" }),
        el("code", { class: "setting-help", text: `${f.path}${f.exists ? "" : " (not created yet)"}` })),
      el("div", { class: "setting-control" }, button("Open file", () => void call({ method: "settings.openFile", projectId, scope: f.scope }).catch(() => undefined), { class: "small", icon: "go-to-file" }))));
    return [
      el("p", { class: "muted", text: "How AgentDuo runs Claude Code and Codex, and how a pipeline goes. Every change saves at once." }),
      scopeCard, this.notices, tabs, this.groupContent(), el("h3", { text: "Configuration files" }), card(files),
    ];
  }

  /** The configuration page drawn again (another scope, another group), where it was scrolled to. */
  private redraw(): void {
    const top = this.body.scrollTop;
    this.body.replaceChildren(this.page(this.drawConfiguration()));
    this.body.scrollTop = top;
  }

  private drawNotices(): void {
    const view = this.view!;
    const nodes: Node[] = [];
    if (view.lockedBy) nodes.push(el("p", { class: "notice warn-text", text: `Another agentduo (pid ${view.lockedBy}) is working in this workspace now; it reads saved changes before its next piece of work.` }));
    for (const f of view.files) {
      if (f.error) nodes.push(el("p", { class: "notice error", text: `${f.path} is not valid YAML${f.error.line ? ` at line ${f.error.line}${f.error.col ? `, column ${f.error.col}` : ""}` : ""}: ${f.error.message}. Settings leaves it alone; fix it in the file, then reopen this section.` }));
    }
    for (const e of view.errors.filter((x) => !view.entries.some((entry) => entry.errors.includes(x)))) nodes.push(el("p", { class: "error small", text: e }));
    for (const w of view.warnings) nodes.push(el("p", { class: "warn-text small", text: w }));
    this.notices.replaceChildren(...nodes);
  }

  private groupContent(): HTMLElement {
    const view = this.view!;
    const group = CONFIG_GROUPS.find((g) => g.id === this.configGroup)!;
    const entries = view.entries.filter((e) => groupOf(e.key) === group.id);
    // Workflow roles: a card per side (builder, verifier), with the CLI that plays it, then that CLI's model and effort for each of its steps.
    const steps = group.id === "agents" ? entries.filter((e) => e.key.startsWith("agents.")).map((e) => stepRows(entries, e.key.slice("agents.".length), this.scope)) : [];
    const placed = new Set([...group.cards.flatMap((c) => c.keys), ...steps.flat()]);
    const advanced = entries.filter((e) => e.kind === "bin" || e.key.includes(".role_args."));
    // The step keys of the CLI that does not play a step stay out: they are not used while it does not.
    const rest = entries.filter((e) => !placed.has(e.key) && !advanced.includes(e) && !isStepKey(e.key));
    const rowsOf = (keys: string[]) => keys.map((k) => entries.find((e) => e.key === k)).filter((e): e is ConfigEntry => !!e).map((e) => this.settingRow(e));
    const cards = group.cards.map((c, i) => {
      const rows = rowsOf([...c.keys, ...(i === group.cards.length - 1 ? rest.map((e) => e.key) : [])]);
      return rows.length ? [c.title ? el("h3", { text: c.title }) : null, card(rows)] : [];
    }).flat().filter((n): n is HTMLElement => !!n);
    const stepCards = steps.map((keys) => card(rowsOf(keys)));
    const members = group.id === "research" ? [this.researchMembers().view(this.scope)] : [];
    const nodes: Node[] = [el("p", { class: "muted small group-lead", text: group.description }), ...members, ...cards, ...(stepCards.length ? [el("h3", { text: "Builder and verifier" }), ...stepCards] : [])];
    if (advanced.length) {
      const details = el("details", { class: "advanced" }, el("summary", { text: "Advanced: executable and options by role" }), card(advanced.map((e) => this.settingRow(e))));
      details.open = this.advancedOpen;
      details.addEventListener("toggle", () => (this.advancedOpen = details.open));
      nodes.push(details);
    }
    return el("section", { class: "config-content", attrs: { role: "tabpanel" } }, ...nodes);
  }

  /** The research members editor of the project shown (a new one when the project changed). */
  private researchMembers(): ResearchMembersEditor {
    const projectId = this.projectId();
    if (this.research?.projectId !== projectId) {
      this.research = {
        projectId,
        editor: new ResearchMembersEditor({
          projectId: () => this.projectId(),
          codexModels: () => this.host.codexModels(),
          // The research errors and the files' notices, read again after a save or a reset.
          saved: () => void call({ method: "settings.read", projectId: this.projectId() }).then((view) => {
            this.view = view;
            this.drawNotices();
          }).catch(() => undefined),
        }),
      };
    }
    return this.research.editor;
  }

  private settingRow(e: ConfigEntry): HTMLElement {
    const projectId = this.projectId();
    const scope = this.scope;
    const id = controlId(e.key);
    const own = e[scope];
    const current = own ? own.value : e.effective;
    const status = el("p", { class: "small setting-status", attrs: { role: "status" } });
    const save = (value: unknown) => void this.change(e.key, status, () => call({ method: "settings.update", projectId, scope, key: e.key, value }));
    const reset = own ? button("Reset", () => void this.change(e.key, status, () => call({ method: "settings.clear", projectId, scope, key: e.key })), {
      class: "small ghost reset", icon: "discard", title: scope === "session" ? "Drop this session's own value" : "Remove it here and inherit again",
    }) : null;
    const wide = e.kind === "args";
    const help = settingHelp(e.key);
    const source = sourceText(e, scope);
    const control = wide
      ? optionsEditor({
        args: Array.isArray(current) ? (current as string[]) : [], backend: e.key.split(".")[0]!, id, status,
        empty: e.key.includes(".role_args.") ? "No options of its own." : "No options added: the CLI uses its own defaults.",
        save: async (tokens) => save(tokens),
      })
      : this.control(e, id, current, save, status);
    return el("div", { class: `setting-row${wide ? " wide" : ""}${e.errors.length ? " bad" : ""}`, attrs: { "data-key": e.key } },
      el("div", { class: "setting-text" },
        el("label", { class: "setting-label", text: settingLabel(e.key), title: e.key, attrs: { for: id } }),
        help ? el("p", { class: "setting-help", text: help }) : null,
        source ? el("p", { class: `setting-source${source.warn ? " warn-text" : ""}`, text: source.text }) : null),
      ...(wide ? [el("div", { class: "setting-actions" }, reset), el("div", { class: "setting-control" }, control)] : [el("div", { class: "setting-control" }, control, reset)]),
      ...e.errors.map((x) => el("p", { class: "error small setting-error", text: x })),
      status);
  }

  private control(e: ConfigEntry, id: string, current: unknown, save: (value: unknown) => void, status: HTMLElement): HTMLElement {
    const kind = editorKind(e);
    const nullable = e.defaultValue === null || e.removable;
    const fail = (x: unknown) => {
      status.textContent = errorText(x);
      status.classList.add("error");
    };
    if (e.kind === "model") return this.modelControl(e, id, typeof current === "string" ? current : null, save);
    if (e.kind === "effort") return this.effortControl(e, id, typeof current === "string" ? current : null, save);
    if (kind === "rounds") return this.roundsControl(e, id, current, save, fail);
    if (e.kind === "toggle") {
      const select = el("select", { attrs: { id } }, el("option", { text: "On", attrs: { value: "on" } }), el("option", { text: "Off", attrs: { value: "off" } }));
      select.value = current === false ? "off" : "on";
      select.addEventListener("change", () => save(select.value === "on"));
      return select;
    }
    if (kind === "checks") {
      let chosen = Array.isArray(current) ? (current as string[]) : [];
      const boxes = RESOLVERS.map((r) => checkbox(chosen.includes(r), (on) => {
        chosen = resolversAfter(chosen, r, on);
        save(chosen);
      }, RESOLVER_NAMES[r], RESOLVER_NAMES[r]));
      return el("div", { class: "check-list", attrs: { id, role: "group", "aria-label": settingLabel(e.key) } }, ...boxes);
    }
    if (kind === "choice") {
      const words: Record<string, string> = { ask: "Ask me", deny: "Deny automatically", claude: "Claude Code", codex: "Codex" };
      const select = el("select", { attrs: { id } }, ...(CHOICES[e.kind] ?? []).map((c) => el("option", { text: words[c] ?? c, attrs: { value: c } })));
      select.value = String(current);
      select.addEventListener("change", () => save(select.value));
      return select;
    }
    const input = el("input", {
      class: kind === "number" ? "num" : "text", attrs: {
        id, type: kind === "number" ? "number" : "text", spellcheck: "false", placeholder: e.kind === "budget" || e.kind === "limit" ? "No limit" : nullable ? "(none)" : "",
        ...(kind === "number" ? { step: e.kind === "budget" ? "any" : "1", min: e.kind === "positive" || e.kind === "limit" ? "1" : "0", ...(e.max ? { max: String(e.max) } : {}) } : {}),
      },
    });
    input.value = current === null || current === undefined ? "" : String(current);
    commitOnChange(input, (raw) => {
      try {
        save(parseEditorValue(kind, raw, nullable));
      } catch (x) {
        fail(x);
      }
    });
    const unit = settingUnit(e.key);
    return unit ? el("span", { class: "inline" }, input, el("span", { class: "muted small", text: unit })) : input;
  }

  /**
   * A loop a critic ends: a number of versions (of fix rounds, 0 included), or Until agreed. While it goes until agreed
   * the number waits, greyed, for when you untick it.
   */
  private roundsControl(e: ConfigEntry, id: string, current: unknown, save: (value: unknown) => void, fail: (x: unknown) => void): HTMLElement {
    const shown = roundsShown(e, current);
    const fixes = e.kind === "fixes";
    const input = el("input", { class: "num", attrs: { id, type: "number", step: "1", min: fixes ? "0" : "1", spellcheck: "false" } });
    input.value = String(shown.versions);
    input.disabled = shown.untilAgreed;
    const number = () => parseEditorValue("number", input.value, false);
    commitOnChange(input, () => {
      try {
        save(number());
      } catch (x) {
        fail(x);
      }
    });
    const agreed = checkbox(shown.untilAgreed, (on) => {
      input.disabled = on;
      try {
        save(on ? UNTIL_AGREED : number());
      } catch (x) {
        fail(x);
      }
    }, `${settingLabel(e.key)}: until the critic agrees`, "Until agreed");
    agreed.querySelector("input")!.id = `${id}-until`;
    return el("span", { class: "inline" }, input, el("span", { class: "muted small", text: fixes ? "rounds" : "versions" }), agreed);
  }

  private modelControl(e: ConfigEntry, id: string, current: string | null, save: (value: unknown) => void): HTMLElement {
    const backend = e.key.split(".")[0] as "claude" | "codex";
    const listed = backend === "claude" ? CLAUDE_MODELS : this.host.codexModels() ?? [];
    // A step's Default is the CLI's model, as new work gets it.
    const general = isStepKey(e.key) ? this.view?.entries.find((x) => x.key === `${backend}.model`)?.effective : undefined;
    const defaultLabel = isStepKey(e.key) ? `Same as ${CLI_NAMES[backend]} (${typeof general === "string" ? general : "its default"})` : "Default";
    const select = el("select", { attrs: { id } }, ...modelChoices(listed, current, defaultLabel).map((c) => el("option", { text: c.label, attrs: { value: c.value } })));
    select.value = current ?? DEFAULT_MODEL;
    const custom = el("input", { class: "text", attrs: { id: `${id}-custom`, type: "text", spellcheck: "false", placeholder: "Model name", "aria-label": "Model name" } });
    custom.hidden = true;
    commitOnChange(custom, (v) => {
      if (v.trim()) save(v.trim());
    });
    select.addEventListener("change", () => {
      if (select.value === OTHER_MODEL) {
        custom.hidden = false;
        custom.focus();
        return;
      }
      custom.hidden = true;
      save(select.value === DEFAULT_MODEL ? null : select.value);
    });
    const note = backend === "codex" && !listed.length ? el("span", { class: "muted small", text: "Codex's models show here once a chat has listed them." }) : null;
    return el("span", { class: "model-picker" }, select, custom, note);
  }

  /** A step's effort: the efforts its model takes when the CLI listed them (Codex's), else every one the CLI takes. */
  private effortControl(e: ConfigEntry, id: string, current: string | null, save: (value: unknown) => void): HTMLElement {
    const [backend, , role] = e.key.split(".") as ["claude" | "codex", string, string];
    const entries = this.view?.entries ?? [];
    const valueOf = (key: string) => {
      const x = entries.find((entry) => entry.key === key);
      return x ? shownValue(x, this.scope) : null;
    };
    const model = valueOf(`${backend}.role_models.${role}`) ?? valueOf(`${backend}.model`);
    const efforts = backend === "codex" ? this.host.codexModels()?.find((m) => m.id === model)?.efforts ?? null : null;
    const select = el("select", { attrs: { id } }, ...effortChoices(backend, efforts, current, `Same as ${CLI_NAMES[backend]}`).map((c) => el("option", { text: c.label, attrs: { value: c.value } })));
    select.value = current ?? DEFAULT_MODEL;
    select.addEventListener("change", () => save(select.value === DEFAULT_MODEL ? null : select.value));
    return select;
  }

  /** Saves a change, then draws that setting's row again from what was saved; focus stays where it was. */
  private async change(key: string, status: HTMLElement, work: () => Promise<ConfigurationView>): Promise<void> {
    status.textContent = "";
    status.classList.remove("error");
    try {
      this.view = await work();
    } catch (e) {
      status.textContent = errorText(e);
      status.classList.add("error");
      return;
    }
    const old = this.body.querySelector<HTMLElement>(`.setting-row[data-key="${CSS.escape(key)}"]`);
    const entry = this.view.entries.find((e) => e.key === key);
    this.drawNotices();
    if (!old || !entry) return;
    const focused = old.contains(document.activeElement) ? document.activeElement?.id || null : null;
    let next: HTMLElement | null;
    if (changesOtherRows(key)) {
      // Who plays a step picks its model and effort rows; a model, the efforts offered and the default named.
      this.redraw();
      next = this.body.querySelector<HTMLElement>(`.setting-row[data-key="${CSS.escape(key)}"]`);
      if (!next) return;
    } else {
      next = this.settingRow(entry);
      old.replaceWith(next);
    }
    const saved = next.querySelector<HTMLElement>(".setting-status")!;
    saved.textContent = "Saved";
    saved.classList.add("ok-text");
    setTimeout(() => {
      if (saved.textContent === "Saved") saved.textContent = "";
    }, 1800);
    (focused ? next.querySelector<HTMLElement>(`#${CSS.escape(focused)}`) : null)?.focus();
  }

  // ------------------------------------------------------------------ storage
  private async storage(): Promise<Node[]> {
    const projectId = this.projectId();
    const snap = this.host.snapshot();
    const view = await call({ method: "settings.read", projectId }).catch(() => null);
    const status = el("p", { class: "small status-line", attrs: { role: "status" } });
    const open = (folder: "runs" | "userData" | "logs" | "project") => () => void busy(null, status, async () => void (await call({ method: "folder.open", projectId, folder })));
    return [
      el("h3", { text: "Where data lives" }),
      el("dl", { class: "facts" },
        el("dt", { text: "Runs and conversations" }), el("dd", {}, el("code", { text: view?.storage.runsDir ?? (projectId ? "unknown" : "open a project") }),
          view ? el("span", { class: "muted", text: ` (paths.runs_dir = ${view.storage.value}, from ${view.storage.source})` }) : null),
        el("dt", { text: "Desktop data" }), el("dd", {}, el("code", { text: snap?.userData ?? "" }))),
      el("div", { class: "row-actions" },
        button("Open runs folder", open("runs"), { class: "small", icon: "folder-opened", disabled: !projectId }),
        button("Open desktop data", open("userData"), { class: "small", icon: "folder-opened" }),
        button("Open logs", open("logs"), { class: "small", icon: "output" })),
      el("p", { class: "muted small", text: "The runs folder also holds the workspace lock, so it is not changed from here. To move it, close agentduo (and any duo in that folder), set paths.runs_dir in the project's .agentduo/config.yaml, and open the project again." }),
      status,
    ];
  }

  // ------------------------------------------------------------------ team
  /** /team's department: its members, roles and levels (edited and saved here), and each identity's text (packages/engine/src/team). */
  private async team(): Promise<Node[]> {
    const prefs = this.host.snapshot()?.prefs;
    return teamPage(this.projectId(), {
      codexModels: () => this.host.codexModels(),
      layout: {
        split: prefs?.teamSplit ?? TEAM_SPLIT.default,
        panels: prefs?.teamPanels ?? "both",
        save: (patch) => void this.host.setPrefs(patch).catch(() => undefined),
      },
    });
  }

  // ------------------------------------------------------------------ about
  private async about(): Promise<Node[]> {
    const snap = this.host.snapshot();
    const status = el("p", { class: "small status-line", attrs: { role: "status" } });
    const facts = snap ? aboutFacts(snap) : [];
    const copy = button("Copy", () => void busy(copy, status, async () => {
      await navigator.clipboard.writeText(facts.map(([k, v]) => `${k}: ${v}`).join("\n"));
      status.textContent = "Copied";
    }), { class: "small", icon: "copy", disabled: !facts.length });
    return [
      el("div", { class: "about-head" },
        el("img", { class: "about-icon", attrs: { src: "icon.svg", alt: "" } }),
        el("div", {}, el("p", { class: "about-name", text: "AgentDuo" }), el("p", { class: "muted", text: snap ? `Version ${snap.versions.app}` : "" }))),
      el("p", { text: "By default Claude Code plans and implements, Codex checks the plan and reviews the code, and you talk to both. The same engine as the duo command and the VS Code extension." }),
      el("div", { class: "row-actions about-links" }, ...ABOUT_LINKS.map(([label, link, name]) =>
        button(label, () => void busy(null, status, async () => void (await call({ method: "link.open", link }))), { class: "small", icon: name }))),
      el("h3", { text: "Versions" }),
      el("dl", { class: "facts about-facts" }, ...facts.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", {}, el("code", { text: v }))])),
      el("div", { class: "row-actions" }, copy),
      el("h3", { text: "License" }),
      el("p", { class: "muted small", text: "MIT License. © 2026 Thinh Hai Trieu. Built with Electron; icons from VS Code's Codicons (CC BY 4.0)." }),
      el("p", { class: "muted small", text: "AgentDuo runs the Claude Code and Codex CLIs you installed and signed in to; it holds no credential of its own." }),
      status,
    ];
  }

  // ------------------------------------------------------------------ diagnostics
  private async diagnostics(): Promise<Node[]> {
    const projectId = this.projectId();
    const status = el("p", { class: "small status-line", attrs: { role: "status" } });
    const checks = el("ul", { class: "checks", attrs: { role: "list" } });
    const doctor = button("Run checks", () => void busy(doctor, status, async () => {
      if (!projectId) throw new Error("Open a project to check it.");
      const r = await call({ method: "doctor.run", projectId });
      checks.replaceChildren(...checkList(r.checks).childNodes);
    }), { class: "small", icon: "checklist", disabled: !projectId });
    const usage = el("div", { class: "usage-box small" });
    const usageBtn = button("Account & usage", () => void busy(usageBtn, status, async () => {
      const u = await call({ method: "account.usage", projectId });
      usage.replaceChildren(...(["claude", "codex"] as const).map((b) => {
        const s = u[b];
        const text = s.status === "ready" ? JSON.stringify(s.usage, null, 2) : s.status === "error" ? `error: ${s.error}` : "loading";
        return el("div", {}, el("strong", { text: b === "claude" ? "Claude Code" : "Codex" }), el("pre", { class: "doc", text }));
      }));
    }), { class: "small", icon: "account" });
    const preview = el("pre", { class: "doc diag", text: "" });
    const collect = button("Preview diagnostics", () => void busy(collect, status, async () => {
      preview.textContent = (await call({ method: "diagnostics.collect", projectId })).text;
    }), { class: "small", icon: "eye" });
    const exportBtn = button("Export…", () => void busy(exportBtn, status, async () => {
      const r = await call({ method: "diagnostics.export", projectId });
      if (r) status.textContent = `Saved ${r.file}`;
    }), { class: "small", icon: "save" });
    return [
      el("h3", { text: "Checks" }), el("p", { class: "muted small", text: "duo doctor for the active project: both CLIs, their flags, git. No model is called." }), doctor, checks,
      el("h3", { text: "Accounts" }), usageBtn, usage,
      el("h3", { text: "Diagnostics" }),
      el("p", { class: "muted small", text: "What the export holds is shown first: versions, paths, the CLI checks and the app's log. No credentials, prompts or attachments." }),
      el("div", { class: "row-actions" }, collect, exportBtn), preview, status,
    ];
  }
}

/** A change of `key` changes what other rows show: who plays a step, or a model (a step's default, its efforts). */
const changesOtherRows = (key: string) => key.startsWith("agents.") || key.endsWith(".model") || key.includes(".role_models.");

/** Settings rows in one bordered group. */
function card(rows: HTMLElement[]): HTMLElement {
  return el("div", { class: "settings-card" }, ...rows);
}

function row(label: string, id: string, control: HTMLElement, help?: string): HTMLElement {
  return el("div", { class: "setting-row" },
    el("div", { class: "setting-text" }, el("label", { class: "setting-label", text: label, attrs: { for: id } }), help ? el("p", { class: "setting-help", text: help }) : null),
    el("div", { class: "setting-control" }, control));
}
