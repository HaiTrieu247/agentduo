// The chat's slash commands: what each one does, how a line of input is read, and what to suggest while it is typed.
// Pure (no Node), so the terminal chat, the extension worker and the sidebar's webview share one catalog.

export type Backend = "claude" | "codex";

/**
 * The pipeline's modes (packages/engine/src/workflow/modes.ts), here so the webviews' command parsing knows them too:
 * how much planning and review a run spends. auto: agentduo picks one from the first plan.
 */
export const PIPELINE_MODES = ["fast", "balanced", "deep"] as const;
export type PipelineMode = (typeof PIPELINE_MODES)[number];
export const PIPELINE_MODE_CHOICES = ["auto", ...PIPELINE_MODES] as const;
export type PipelineModeChoice = (typeof PIPELINE_MODE_CHOICES)[number];

/** Claude Code's permission modes the chat offers, in the order its Shift+Tab goes through them (without plan). */
export const PERMISSION_MODES = ["manual", "acceptEdits", "auto"] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];
/** Each mode as Claude Code's mode menu names and describes it. */
export const MODE_INFO: Record<PermissionMode, { label: string; description: string }> = {
  manual: { label: "Manual", description: "Claude asks for approval before each edit" },
  acceptEdits: { label: "Edit automatically", description: "Claude edits files without asking" },
  auto: { label: "Auto", description: "Claude approves actions that pass a safety check and pauses for anything risky" },
};

export const isPermissionMode = (mode: string): mode is PermissionMode => (PERMISSION_MODES as readonly string[]).includes(mode);

/** A mode by Claude Code's name for it; one the chat does not offer (plan, bypassPermissions…) as the flag says it. */
export function modeLabel(mode: string): string {
  return isPermissionMode(mode) ? MODE_INFO[mode].label : mode;
}

/** Shift+Tab: the next mode, and manual after one the chat does not offer. */
export function nextMode(mode: string): PermissionMode {
  return isPermissionMode(mode) ? PERMISSION_MODES[(PERMISSION_MODES.indexOf(mode) + 1) % PERMISSION_MODES.length]! : "manual";
}

export const CLAUDE_EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export const CODEX_EFFORTS = ["minimal", "low", "medium", "high", "xhigh", "max"] as const;
export const CODEX_PRESETS = ["read-only", "auto", "full-access", "default"] as const;
export type CodexPermission = (typeof CODEX_PRESETS)[number];
export const RULE_KINDS = ["allow", "deny", "remove"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

/** A model a CLI offers, as its own model picker lists it. */
export interface ModelChoice {
  /** What the CLI takes as the model (`--model`, `-c model=`). */
  id: string;
  label: string;
  description: string;
  /** The reasoning efforts it takes, and its own default; null when the CLI does not say. */
  efforts: string[] | null;
  defaultEffort: string | null;
}

/**
 * The models a Claude picker offers: each model by its version first (what `--model` gets is that exact model), then
 * the aliases, which follow the Claude Code installed. Verified in the binaries: Claude Code 2.1.318 knows
 * claude-fable-5-1 (its `fable`), 2.1.337 knows claude-fable-5-2 as well; both take `[1m]` after a full name too.
 */
export const CLAUDE_MODELS: ModelChoice[] = [
  ["claude-fable-5-2", "Fable 5.2", "the newest Fable; Claude Code 2.1.337 knows it, 2.1.318 does not"],
  ["claude-fable-5-1", "Fable 5.1", "what fable means up to Claude Code 2.1.318"],
  ["claude-opus-5-5", "Opus 5.5", "the newest Opus"],
  ["claude-sonnet-5-5", "Sonnet 5.5", "the newest Sonnet"],
  ["claude-haiku-5-5", "Haiku 5.5", "the newest Haiku, the fastest"],
  ["claude-fable-5-2[1m]", "Fable 5.2 (1M context)", "Fable 5.2 with a 1M-token context"],
  ["claude-opus-5-5[1m]", "Opus 5.5 (1M context)", "Opus 5.5 with a 1M-token context"],
  ["claude-sonnet-5-5[1m]", "Sonnet 5.5 (1M context)", "Sonnet 5.5 with a 1M-token context"],
  ["fable", "Newest Fable (fable)", "an alias: the newest Fable your Claude Code knows (2.1.318: Fable 5.1)"],
  ["opus", "Newest Opus (opus)", "an alias: the newest Opus your Claude Code knows"],
  ["sonnet", "Newest Sonnet (sonnet)", "an alias: the newest Sonnet your Claude Code knows"],
  ["haiku", "Newest Haiku (haiku)", "an alias: the newest Haiku your Claude Code knows"],
  ["best", "Best (best)", "an alias: the most capable model your account can use"],
  ["opusplan", "Opus Plan (opusplan)", "an alias: Opus while planning, Sonnet otherwise"],
].map(([id, label, description]) => ({ id: id!, label: label!, description: description!, efforts: null, defaultEffort: null }));

const FAMILIES: Record<string, string> = { fable: "Fable", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" };

/**
 * A Claude model as people name it: "Opus 5.5" for claude-opus-5-5 (a dated id too), "Fable 5.2 (1M context)" for
 * claude-fable-5-2[1m], "Newest Opus (opus)" for an alias, so a version is never left to guess; anything else as it is.
 */
export function modelName(id: string): string {
  const listed = CLAUDE_MODELS.find((m) => m.id === id);
  if (listed) return listed.label;
  const m = /^claude-(fable|opus|sonnet|haiku)-(\d+)-(\d{1,2})(?:-\d{8})?(\[1m\])?$/i.exec(id);
  if (m) return `${FAMILIES[m[1]!.toLowerCase()]} ${m[2]}.${m[3]}${m[4] ? " (1M context)" : ""}`;
  const alias = /^(fable|opus|sonnet|haiku)(\[1m\])?$/i.exec(id);
  if (alias) return `Newest ${FAMILIES[alias[1]!.toLowerCase()]}${alias[2] ? ", 1M context" : ""} (${id})`;
  return id;
}

export const AGENT_NAMES: Record<Backend, string> = { claude: "Claude", codex: "Codex" };

/**
 * A setting to show (its value left out) or change, mirroring the CLIs' own commands. `null` as a model or an effort
 * means "default": agentduo passes nothing and the CLI's own configuration decides.
 */
export type SettingCommand =
  | { target: "mode"; mode?: PermissionMode }
  | { target: "claude.model"; model?: string | null }
  | { target: "claude.effort"; effort?: string | null }
  | { target: "claude.permissions"; rule?: { kind: RuleKind; rule: string } }
  | { target: "claude.add-dir"; dir?: string }
  | { target: "codex.model"; model?: string | null; effort?: string | null }
  | { target: "codex.permissions"; preset?: CodexPermission };

export type ChatCommand = "help" | "plan" | "diff" | "status" | "usage" | "resume" | "new" | "quit" | "config" | "attachments";

export type ParsedInput =
  | { kind: "empty" }
  /** Plain text: a question for the current recipient, or a note for a running pipeline. */
  | { kind: "message"; text: string }
  /** `hint`: the words looked like a setting but did not fit one, so they went as a question; says how to set it. */
  | { kind: "ask"; backend: Backend; text: string; hint: string | null }
  | { kind: "recipient"; backend: Backend }
  /** `mode`: --mode given before the task; absent: the config's. */
  | { kind: "pipeline"; task: string; mode?: PipelineModeChoice }
  /** /discuss: the current recipient answers, the other agent reviews, until they agree. */
  | { kind: "discuss"; question: string }
  /**
   * /team <request>: a team run (packages/engine/src/team) whose PM you talk to; /team status|members|abort, and
   * /team undo [run] (the result written into the folder taken back out).
   */
  | { kind: "team"; action: "start"; request: string }
  | { kind: "team"; action: "status" | "members" | "abort" }
  | { kind: "team"; action: "undo"; runId: string | null }
  /**
   * /research <question>: a research run (packages/engine/src/research) whose advisor you talk to; /research status|abort,
   * /research undo [run] (the dossier written into the folder taken back out), and /research continue [run] (contested plans
   * asked about again, then the gate to the next phase asked again: the experiments after the dossier, the paper after the
   * experiments, or a new paper after a written one, its setup asked again), and /research autopilot on|off (research/autopilot.ts).
   */
  | { kind: "research"; action: "start"; question: string }
  | { kind: "research"; action: "status" | "abort" }
  | { kind: "research"; action: "autopilot"; on: boolean }
  | { kind: "research"; action: "undo" | "continue"; runId: string | null }
  /** `save`: --save, into the workspace's config file; `global`: --global, into the user config file. */
  | { kind: "setting"; setting: SettingCommand; save: boolean; global: boolean; yes: boolean }
  /** /attach <path>: `path` as the shell would read the word; `home`: it started with ~ (relative to the home directory). */
  | { kind: "attach"; path: string; home: boolean }
  /** /detach <n|id|all>. */
  | { kind: "detach"; target: string }
  | { kind: "command"; name: ChatCommand; arg: string }
  | { kind: "usage"; text: string }
  | { kind: "unknown"; name: string };

export interface CommandInfo {
  name: string;
  usage: string;
  description: string;
  /** Takes words after the name (completion then adds a space). */
  args: boolean;
}

/** Every command, in the order /help and the completion list show them. */
export const COMMANDS: CommandInfo[] = [
  { name: "/claude", usage: "/claude <question>", description: "ask Claude Code; /claude alone sends your next messages to Claude", args: true },
  { name: "/codex", usage: "/codex <question>", description: "ask Codex; /codex alone sends your next messages to Codex", args: true },
  { name: "/pipeline", usage: "/pipeline [--mode auto|fast|balanced|deep] <task>", description: "run the full workflow: the builder plans and implements, the gates run, the verifier checks", args: true },
  { name: "/discuss", usage: "/discuss <question>", description: "the recipient answers, the other agent reviews, they revise until they agree, then Codex sums it up", args: true },
  { name: "/team", usage: "/team <request> | status | members | abort | undo [run]", description: "hand the request to a team (PM, techlead, devs, testers): you talk to the PM only", args: true },
  { name: "/research", usage: "/research <question> | status | abort | undo [run] | continue [run] | autopilot on|off", description: "hand a research question to a research team (advisor, PI, scouts, critics, engineers): you talk to the advisor only", args: true },
  { name: "/plan", usage: "/plan", description: "show the final plan of the current run", args: false },
  { name: "/diff", usage: "/diff", description: "show what the current run changed", args: false },
  { name: "/status", usage: "/status", description: "show where the current run is, and what it has cost", args: false },
  { name: "/usage", usage: "/usage", description: "show how much of their plans' limits Claude Code and Codex have used", args: false },
  { name: "/attach", usage: "/attach <path>", description: "attach a file (image, PDF, text, code…) to your next message; quote a path with spaces, or escape them", args: true },
  { name: "/attachments", usage: "/attachments", description: "list the files waiting to go with your next message", args: false },
  { name: "/detach", usage: "/detach <n|all>", description: "remove a file waiting to go with your next message, or all of them", args: true },
  { name: "/resume", usage: "/resume [note | run id]", description: "continue the stopped or waiting run, optionally with a note for the agents", args: true },
  { name: "/new", usage: "/new", description: "start a new conversation (in VS Code, in a tab of its own); a stopped run stays resumable", args: false },
  { name: "/settings", usage: "/settings claude|codex <setting> …", description: "change a setting: model, effort, permissions, add-dir (add --save to keep it here, --global in every workspace)", args: true },
  { name: "/mode", usage: `/mode ${PERMISSION_MODES.join("|")}`, description: "Claude's permission mode (chat and pipeline implementer): Manual, Edit automatically or Auto, as Shift+Tab in Claude Code", args: true },
  { name: "/config", usage: "/config", description: "show the settings both agents run with now", args: false },
  { name: "/help", usage: "/help", description: "list the commands", args: false },
  { name: "/quit", usage: "/quit", description: "leave; a running pipeline stops at its step and stays resumable", args: false },
];

interface SettingInfo {
  name: string;
  usage: string;
  description: string;
}

/** The settings each agent has, as /settings <agent> <name> takes them; /claude <name> and /codex <name> are shortcuts. */
export const SETTINGS: Record<Backend, SettingInfo[]> = {
  claude: [
    { name: "model", usage: "model <name|default>", description: "Claude's model, as /model in Claude Code" },
    { name: "effort", usage: `effort ${[...CLAUDE_EFFORTS, "default"].join("|")}`, description: "Claude's effort level, as /effort" },
    { name: "permissions", usage: "permissions [allow|deny|remove <rule>]", description: "Claude's tool rules for agentduo's calls, e.g. Bash(npm test:*); as /permissions" },
    { name: "add-dir", usage: "add-dir <path>", description: "another directory Claude may work in, as /add-dir" },
  ],
  codex: [
    { name: "model", usage: `model <name|default> [${CODEX_EFFORTS.join("|")}]`, description: "Codex's model and reasoning effort, as /model in Codex" },
    { name: "permissions", usage: `permissions ${CODEX_PRESETS.join("|")}`, description: "what Codex may do, as /permissions in Codex" },
  ],
};

// ------------------------------------------------------------------ tokens
interface Token {
  text: string;
  start: number;
  end: number;
}

/** Words split on whitespace; "double" or 'single' quotes keep a path with spaces in one word. */
export function tokenize(input: string): Token[] {
  const out: Token[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  for (let m = re.exec(input); m; m = re.exec(input)) out.push({ text: m[1] ?? m[2] ?? m[3]!, start: m.index, end: m.index + m[0].length });
  return out;
}

const FLAGS = new Set(["--save", "--global", "--yes"]);
const usage = (text: string): ParsedInput => ({ kind: "usage", text });
const settingUsage = (backend: Backend, name?: string): string => {
  const list = SETTINGS[backend].filter((s) => !name || s.name === name);
  return list.length === 1 ? `usage: /settings ${backend} ${list[0]!.usage}` : `usage: /settings ${backend} ${SETTINGS[backend].map((s) => s.name).join("|")} …`;
};
const isOneOf = <T extends string>(value: string | undefined, list: readonly T[]): value is T => value !== undefined && (list as readonly string[]).includes(value);
const modelValue = (value: string) => (value === "default" ? null : value);

/**
 * The setting `words` name, or null when they do not have its shape (then the words are a question, not a setting).
 * --save, --global and --yes count only once the rest fits.
 */
function settingOf(backend: Backend, name: string, words: Token[]): ParsedInput | null {
  const has = (flag: string) => words.some((w) => w.text === flag);
  const args = words.filter((w) => !FLAGS.has(w.text)).map((w) => w.text);
  const setting = (s: SettingCommand): ParsedInput => ({ kind: "setting", setting: s, save: has("--save"), global: has("--global"), yes: has("--yes") });
  if (backend === "claude") {
    switch (name) {
      case "model":
        if (args.length === 0) return setting({ target: "claude.model" });
        return args.length === 1 ? setting({ target: "claude.model", model: modelValue(args[0]!) }) : null;
      case "effort":
        if (args.length === 0) return setting({ target: "claude.effort" });
        return args.length === 1 && isOneOf(args[0], [...CLAUDE_EFFORTS, "default"]) ? setting({ target: "claude.effort", effort: modelValue(args[0]!) }) : null;
      case "permissions":
        if (args.length === 0) return setting({ target: "claude.permissions" });
        return args.length >= 2 && isOneOf(args[0], RULE_KINDS) ? setting({ target: "claude.permissions", rule: { kind: args[0], rule: args.slice(1).join(" ") } }) : null;
      case "add-dir":
        if (args.length === 0) return setting({ target: "claude.add-dir" });
        return args.length === 1 ? setting({ target: "claude.add-dir", dir: args[0]! }) : null;
    }
    return null;
  }
  switch (name) {
    case "model":
      if (args.length === 0) return setting({ target: "codex.model" });
      if (args.length === 1) return setting({ target: "codex.model", model: modelValue(args[0]!), effort: null });
      return args.length === 2 && isOneOf(args[1], CODEX_EFFORTS) ? setting({ target: "codex.model", model: modelValue(args[0]!), effort: args[1] }) : null;
    case "permissions":
      if (args.length === 0) return setting({ target: "codex.permissions" });
      return args.length === 1 && isOneOf(args[0], CODEX_PRESETS) ? setting({ target: "codex.permissions", preset: args[0] }) : null;
  }
  return null;
}

/** /claude … and /codex …: a question, unless the words have exactly the shape of one of the agent's settings. */
function agentCommand(backend: Backend, rest: string): ParsedInput {
  if (!rest) return { kind: "recipient", backend };
  const words = tokenize(rest);
  if (words[0]!.text === "--" && rest.startsWith("--")) {
    const question = rest.slice(2).trim();
    return question ? { kind: "ask", backend, text: question, hint: null } : { kind: "recipient", backend };
  }
  const name = words[0]!.text;
  if (!SETTINGS[backend].some((s) => s.name === name)) return { kind: "ask", backend, text: rest, hint: null };
  const setting = settingOf(backend, name, words.slice(1));
  if (setting) return setting;
  return {
    kind: "ask", backend, text: rest,
    hint: `Sent to ${AGENT_NAMES[backend]} as a question. To change the setting instead: /settings ${backend} ${SETTINGS[backend].find((s) => s.name === name)!.usage}`,
  };
}

/** /settings <agent> <setting> …: the canonical form, so a mistake gets the usage rather than becoming a question. */
function settingsCommand(rest: string): ParsedInput {
  const words = tokenize(rest);
  const [target, name] = words;
  if (!target) return { kind: "command", name: "config", arg: "" };
  if (target.text === "mode") return modeCommand(rest.slice(target.end).trim());
  if (target.text !== "claude" && target.text !== "codex") return usage(`usage: /settings claude|codex <setting> … (or /settings mode ${PERMISSION_MODES.join("|")})`);
  const backend = target.text;
  if (!name || !SETTINGS[backend].some((s) => s.name === name.text)) return usage(settingUsage(backend));
  return settingOf(backend, name.text, words.slice(2)) ?? usage(settingUsage(backend, name.text));
}

function modeCommand(rest: string): ParsedInput {
  const words = tokenize(rest);
  const args = words.filter((w) => !FLAGS.has(w.text));
  const save = words.some((w) => w.text === "--save");
  const global = words.some((w) => w.text === "--global");
  if (!args.length) return { kind: "setting", setting: { target: "mode" }, save, global, yes: false };
  const mode = args[0]!.text;
  if (args.length === 1 && isPermissionMode(mode)) return { kind: "setting", setting: { target: "mode", mode }, save, global, yes: false };
  return usage(`usage: /mode ${PERMISSION_MODES.join("|")}`);
}

const SIMPLE: Record<string, ChatCommand> = {
  help: "help", plan: "plan", diff: "diff", status: "status", usage: "usage", resume: "resume", new: "new", quit: "quit", exit: "quit", config: "config",
  attachments: "attachments",
};

/**
 * One path as a POSIX shell reads one word, without running anything: 'single quotes' keep everything as it is;
 * "double quotes" keep everything but \" \\ \$ \`; outside quotes a backslash keeps the next character (an escaped
 * space, as a terminal writes a dropped file). Quoted and unquoted parts join ('it'"'"'s' is it's; 'it''s' is its).
 * Unlike a shell, a path that starts with ~ or ~/ means the home directory inside quotes too ("~/My notes.pdf"), as
 * people write it; \~ or ./~ names a directory called ~. No ~user, no globs, no variables. The text is not normalized.
 * On Windows (`platform` win32) a backslash is the path separator, never an escape: C:\Users\me\a.png reads as typed,
 * a path with spaces goes in quotes, and ~\ is the home directory too.
 */
export function parsePathArg(input: string, platform?: NodeJS.Platform): { path: string; home: boolean } | { error: string } {
  const windows = platform === "win32";
  const s = input.trim();
  let out = "";
  /** The path starts with an escaped character (\~): it is only itself. */
  let escapedFirst = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) return { error: "a ' is not closed" };
      out += s.slice(i + 1, end);
      i = end;
    } else if (c === '"') {
      let j = i + 1;
      for (; j < s.length && s[j] !== '"'; j++) {
        if (!windows && s[j] === "\\" && j + 1 < s.length && '"\\$`'.includes(s[j + 1]!)) j++;
        out += s[j];
      }
      if (j >= s.length) return { error: 'a " is not closed' };
      i = j;
    } else if (c === "\\" && !windows) {
      if (i + 1 < s.length) {
        if (!out) escapedFirst = true;
        out += s[++i];
      }
    } else if (/\s/.test(c)) {
      return { error: windows ? "one path at a time: put it in quotes" : "one path at a time: put it in quotes, or escape its spaces with \\" };
    } else out += c;
  }
  if (!out) return { error: "no path" };
  const home = out === "~" || out.startsWith("~/") || (windows && out.startsWith("~\\"));
  return !escapedFirst && home ? { path: out.slice(1), home: true } : { path: out, home: false };
}

const ATTACH_USAGE = 'usage: /attach <path>, e.g. /attach screenshots/bug.png or /attach "~/Desktop/My notes.pdf" (one file at a time)';

const TEAM_USAGE = "usage: /team <request> (e.g. /team Add a CSV export to the reports page), or /team status|members|abort|undo [run]";

/** /team <request>, or one of its words alone (so a request may start with one). */
function teamCommand(rest: string): ParsedInput {
  if (!rest) return usage(TEAM_USAGE);
  const words = rest.split(/\s+/);
  const word = words[0]!.toLowerCase();
  if (words.length === 1 && (word === "status" || word === "members" || word === "abort")) return { kind: "team", action: word };
  if (word === "undo" && words.length <= 2) return { kind: "team", action: "undo", runId: words[1] ?? null };
  return { kind: "team", action: "start", request: rest };
}

const RESEARCH_USAGE = "usage: /research <question> (e.g. /research How can LLM judges be made robust to position bias?), or /research status|abort|undo [run]|continue [run]|autopilot on|off";

/** /research <question>, or one of its words alone (so a question may start with one). */
function researchCommand(rest: string): ParsedInput {
  if (!rest) return usage(RESEARCH_USAGE);
  const words = rest.split(/\s+/);
  const word = words[0]!.toLowerCase();
  if (words.length === 1 && (word === "status" || word === "abort")) return { kind: "research", action: word };
  if ((word === "undo" || word === "continue") && words.length <= 2) return { kind: "research", action: word, runId: words[1] ?? null };
  if (word === "autopilot" && words.length === 2 && /^(on|off)$/i.test(words[1]!)) return { kind: "research", action: "autopilot", on: words[1]!.toLowerCase() === "on" };
  return { kind: "research", action: "start", question: rest };
}

const PIPELINE_USAGE = `usage: /pipeline [--mode ${PIPELINE_MODE_CHOICES.join("|")}] <task>, e.g. /pipeline --mode fast Fix the typo in README`;

/** /pipeline [--mode <name>] <task>: the mode only as the first words, so a task may mention one. */
function pipelineCommand(rest: string): ParsedInput {
  const m = /^--mode(?:=|\s+)(\S+)\s*([\s\S]*)$/.exec(rest);
  if (!m) return rest ? { kind: "pipeline", task: rest } : usage(PIPELINE_USAGE);
  const mode = PIPELINE_MODE_CHOICES.find((p) => p === m[1]);
  if (!mode) return usage(`unknown mode '${m[1]}': ${PIPELINE_USAGE}`);
  return m[2] ? { kind: "pipeline", task: m[2], mode } : usage(PIPELINE_USAGE);
}

/** What a line typed in the chat asks for. `platform`: how /attach reads a backslash (see parsePathArg). */
export function parseInput(raw: string, platform?: NodeJS.Platform): ParsedInput {
  const text = raw.trim();
  if (!text) return { kind: "empty" };
  if (!text.startsWith("/")) return { kind: "message", text };
  const m = /^\/(\S*)\s*([\s\S]*)$/.exec(text)!;
  const name = m[1]!;
  const rest = m[2]!;
  switch (name) {
    case "claude":
    case "codex":
      return agentCommand(name, rest);
    case "pipeline":
      return pipelineCommand(rest);
    case "discuss":
      return rest ? { kind: "discuss", question: rest } : usage("usage: /discuss <question>, e.g. /discuss Redis or Postgres for the job queue?");
    case "team":
      return teamCommand(rest);
    case "research":
      return researchCommand(rest);
    case "settings":
      return settingsCommand(rest);
    case "mode":
      return modeCommand(rest);
    case "attach": {
      if (!rest) return usage(ATTACH_USAGE);
      const parsed = parsePathArg(rest, platform);
      return "error" in parsed ? usage(`${parsed.error}. ${ATTACH_USAGE}`) : { kind: "attach", ...parsed };
    }
    case "detach":
      return rest && !/\s/.test(rest) ? { kind: "detach", target: rest } : usage("usage: /detach <n|all>: n as /attachments numbers the files");
  }
  const simple = SIMPLE[name];
  return simple ? { kind: "command", name: simple, arg: rest } : { kind: "unknown", name: `/${name}` };
}

// ------------------------------------------------------------------ help
/** /help: every command and setting, one per line, the usage padded so the descriptions of each section line up. */
export function helpText(): string {
  const sections: Array<{ title: string[]; rows: Array<[string, string]> }> = [
    {
      title: [
        "Type a message and press Enter: it goes to the agent named below the input (Codex at first; /claude or /codex switches).",
        "With /pipeline <task> both take the task on: the builder (Claude) plans and implements it, the verifier (Codex) checks the plan when needed and reviews the code.",
        "With /discuss <question> that agent answers, the other reviews it until they agree, and Codex sums the discussion up as the answer.",
      ],
      rows: COMMANDS.map((c) => [c.usage, c.description]),
    },
    {
      title: ["Settings (this chat only; add --save to write one to .agentduo/config.yaml, or --global to ~/.config/agentduo/config.yaml for every workspace)"],
      rows: [
        ...(["claude", "codex"] as const).flatMap((backend) => SETTINGS[backend].map((s): [string, string] => [`/settings ${backend} ${s.usage}`, s.description])),
        ["/claude model …, /codex permissions …", "shortcuts for /settings, taken as a setting only when the words fit it exactly"],
        ["/claude -- <question>", "always a question, even when it starts with a setting's name"],
      ],
    },
    {
      title: ["Keys"],
      rows: [
        ["Shift+Tab", "switch Claude's mode: Manual, Edit automatically, Auto (as in Claude Code)"],
        ["Esc", "stop what is running: an answer, or the pipeline's current step (/resume continues it)"],
        ["Ctrl-C twice", "leave"],
      ],
    },
  ];
  return sections.map(({ title, rows }) => {
    // A usage longer than the column keeps its description on its own line, two spaces after it.
    const width = Math.min(40, Math.max(...rows.map((r) => r[0].length))) + 2;
    return [...title, ...rows.map(([usage, what]) => `  ${usage.length >= width ? `${usage}  ` : usage.padEnd(width)}${what}`)].join("\n");
  }).join("\n\n");
}

// ------------------------------------------------------------------ completion
export interface Completion {
  /** The whole input once this is picked; null for a hint that only says what to type. */
  insert: string | null;
  label: string;
  description: string;
}

const ALIAS_NOTE = "a setting only when the words fit it exactly; anything else goes to the agent as a question";

/** What to suggest for `input` while it is typed: commands, then their words. Empty when there is nothing to say. */
export function complete(input: string): Completion[] {
  if (!input.startsWith("/") || input.includes("\n")) return [];
  const parts = input.slice(1).split(" ");
  const word = parts.at(-1)!;
  const before = parts.slice(0, -1);
  const head = `/${before.join(" ")}${before.length ? " " : ""}`;
  const pick = (items: Array<{ word: string; description: string; more?: boolean }>): Completion[] =>
    items.filter((i) => i.word.startsWith(word)).map((i) => ({ insert: `${head}${i.word}${i.more ? " " : ""}`, label: i.word, description: i.description }));
  const hint = (label: string, description: string): Completion[] => (word ? [] : [{ insert: null, label, description }]);

  if (!before.length) {
    return COMMANDS.filter((c) => c.name.startsWith(`/${word}`)).map((c) => ({ insert: `${c.name}${c.args ? " " : ""}`, label: c.usage, description: c.description }));
  }
  const [cmd, ...args] = before;
  const settingWords = (backend: Backend, alias: boolean) => SETTINGS[backend].map((s) => ({
    word: s.name, more: true, description: `${s.usage} — ${s.description}${alias ? `; ${ALIAS_NOTE}` : ""}`,
  }));
  const settingValues = (backend: Backend, name: string, values: string[]): Completion[] => {
    if (backend === "claude" && name === "effort" && !values.length) return pick([...CLAUDE_EFFORTS, "default"].map((e) => ({ word: e, description: e === "default" ? "Claude Code's own default" : `effort ${e}` })));
    if (backend === "claude" && name === "permissions" && !values.length) {
      return pick([
        { word: "allow", more: true, description: "allow <rule>: let Claude use a tool without asking, e.g. Bash(npm test:*)" },
        { word: "deny", more: true, description: "deny <rule>: never let Claude use it" },
        { word: "remove", more: true, description: "remove <rule>: drop an allow or deny rule" },
      ]);
    }
    if (backend === "claude" && name === "permissions") return hint("<rule>", "a Claude Code permission rule, e.g. Bash(npm test:*) or Edit(src/**)");
    if (backend === "claude" && name === "model" && !values.length) return [...hint("<name>", "a model or alias Claude Code knows (opus, sonnet, haiku, a full name)"), ...pick([{ word: "default", description: "leave it to Claude Code's own settings" }])];
    if (backend === "claude" && name === "add-dir" && !values.length) return hint("<path>", "a directory, quoted if it has spaces");
    if (backend === "codex" && name === "model" && !values.length) return [...hint("<name>", "a model Codex knows, optionally followed by a reasoning effort"), ...pick([{ word: "default", description: "leave it to ~/.codex/config.toml", more: true }])];
    if (backend === "codex" && name === "model" && values.length === 1) return pick(CODEX_EFFORTS.map((e) => ({ word: e, description: `reasoning effort ${e}` })));
    if (backend === "codex" && name === "permissions" && !values.length) {
      return pick([
        { word: "read-only", description: "Codex may read, not change, files" },
        { word: "auto", description: "Codex may change files in the workspace" },
        { word: "full-access", description: "Codex may change any file and use the network (needs --yes)" },
        { word: "default", description: "leave it to ~/.codex/config.toml" },
      ]);
    }
    return [];
  };

  if (cmd === "claude" || cmd === "codex") {
    if (!args.length) {
      return [
        ...hint("<question>", `ask ${AGENT_NAMES[cmd]}; Enter on /${cmd} alone sends your next messages to ${AGENT_NAMES[cmd]}`),
        ...pick([{ word: "--", more: true, description: "the rest is a question, even if it starts with a setting's name" }]),
        ...pick(settingWords(cmd, true)),
      ];
    }
    const name = args[0]!;
    return SETTINGS[cmd].some((s) => s.name === name) ? settingValues(cmd, name, args.slice(1)) : [];
  }
  if (cmd === "settings") {
    if (!args.length) {
      return pick([
        { word: "claude", more: true, description: "Claude's model, effort, permissions and extra directories" },
        { word: "codex", more: true, description: "Codex's model, reasoning effort and permissions" },
        { word: "mode", more: true, description: `mode ${PERMISSION_MODES.join("|")}: what Claude does without asking` },
      ]);
    }
    const target = args[0]!;
    if (target === "mode" && args.length === 1) return modeValues(pick);
    if (target !== "claude" && target !== "codex") return [];
    if (args.length === 1) return pick(settingWords(target, false));
    return settingValues(target, args[1]!, args.slice(2));
  }
  if (cmd === "mode" && !args.length) return modeValues(pick);
  if (cmd === "pipeline" && !args.length) return hint("<task>", "what both agents should do, e.g. Add JWT auth");
  if (cmd === "discuss" && !args.length) return hint("<question>", "what the agents should discuss until they agree");
  if (cmd === "resume" && !args.length) return hint("[note | run id]", "a note for the agents, or the id of another run to continue");
  if (cmd === "attach" && !args.length) return hint("<path>", "a file to send with your next message; quote it if it has spaces (~/ is your home, quoted or not)");
  if (cmd === "detach" && !args.length) return [...hint("<n>", "the number /attachments gives the file"), ...pick([{ word: "all", description: "remove every waiting file" }])];
  return [];
}

function modeValues(pick: (items: Array<{ word: string; description: string }>) => Completion[]): Completion[] {
  return pick(PERMISSION_MODES.map((mode) => ({ word: mode, description: `${MODE_INFO[mode].label}: ${MODE_INFO[mode].description}` })));
}
