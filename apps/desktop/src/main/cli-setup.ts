// The CLIs' own installs, on the host side: how each was installed (from where its binary really is), the command that
// updates it (or installs it when it is missing), the latest version npm has, and running that command. A command is
// fixed words plus paths the app found on disk, run without a shell (a Windows npm.cmd goes through cmd.exe, so a path
// cmd.exe would read is refused); nothing the page sends becomes part of one. No Electron import.
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import { resolveBinary } from "@agentduo/engine/agents/resolve";
import { runProcess } from "@agentduo/engine/agents/process";
import type { Backend } from "@agentduo/engine/chat/commands";
import type { CliRun, CliSetup, LatestVersion } from "../shared/protocol.js";

/** The npm package of each CLI: what an npm install updates, and where the latest version is looked up. */
export const CLI_PACKAGES: Record<Backend, string> = { claude: "@anthropic-ai/claude-code", codex: "@openai/codex" };
/** Homebrew's names for each CLI; a binary under another cask or formula is not updated from here. */
const BREW_NAMES: Record<Backend, { cask: readonly string[]; formula: readonly string[] }> = {
  claude: { cask: ["claude-code", "claude-code@latest"], formula: [] },
  codex: { cask: ["codex"], formula: ["codex"] },
};
export const SETUP_TIMEOUT_MS = 10 * 60_000;
const LATEST_TIMEOUT_MS = 8000;
const OUTPUT_CHARS = 8000;

/** What `cliSetup` needs to know of the machine: injected, so every platform's layout is tested on any. */
export interface SetupProbe {
  platform: NodeJS.Platform;
  home: string;
  /** Where the binary really is, links followed. */
  real: string | null;
  exists(path: string): boolean;
  /** npm as the PATH finds it: an install, or an npm prefix with no npm of its own. */
  npm: string | null;
}

const NAMES: Record<Backend, string> = { claude: "Claude Code", codex: "Codex" };
/** cmd.exe reads these even inside quotes (`%VAR%`, `!VAR!`) or at all: a word with one never reaches it. */
const CMD_SPECIAL = /[%!^&|<>"]/;

/** How the CLI at `path` was installed (null: not found) and what updates or installs it. */
export function cliSetup(backend: Backend, path: string | null, p: SetupProbe): CliSetup {
  const P = p.platform === "win32" ? win32 : posix;
  const pkg = CLI_PACKAGES[backend];
  const name = NAMES[backend];
  const command = (words: string[], how: string, method: CliSetup["method"]): CliSetup => {
    if (p.platform === "win32" && /\.(cmd|bat)$/i.test(words[0]!) && words.some((w) => CMD_SPECIAL.test(w))) {
      return { method, how, command: null, hint: `Run it in a terminal: ${words.join(" ")}` };
    }
    return { method, how, command: words, hint: null };
  };
  if (!path) {
    if (!p.npm) return { method: "none", how: "not installed", command: null, hint: `No npm was found to install ${name} with: install Node.js, or see How to install.` };
    return command([p.npm, "install", "--global", `${pkg}@latest`], "not installed", "none");
  }
  const real = p.real ?? path;
  const slashed = real.split("\\").join("/");
  const home = p.home.split("\\").join("/").replace(/\/$/, "");
  // Claude Code's installer: ~/.local/bin/claude links (or, on Windows, is copied) to ~/.local/share/claude/versions/<v>.
  if (backend === "claude") {
    const native = /\/\.local\/share\/claude\/versions\/[^/]+(\/[^/]+)?$/.test(slashed)
      || (/\/\.local\/bin\/claude(\.exe)?$/i.test(slashed) && p.exists(P.join(p.home, ".local", "share", "claude", "versions")));
    if (native) return command([path, "update"], "Claude Code's installer", "native");
    if (slashed.startsWith(`${home}/.claude/local/`)) return command([path, "update"], "Claude Code's local install", "native");
    if (/\/extensions\/anthropic\.claude-code-[^/]+\//i.test(slashed)) {
      return { method: "unknown", how: "your editor's Claude Code extension", command: null, hint: "The extension brings this binary and updates it." };
    }
    if (/\/winget\//i.test(slashed)) {
      return { method: "unknown", how: "winget", command: null, hint: "Run it in a terminal: winget upgrade Anthropic.ClaudeCode" };
    }
  }
  // npm: the package's own folder under <prefix>/lib/node_modules (macOS, Linux), or a .cmd shim beside <prefix>\node_modules (Windows).
  const at = slashed.indexOf(`/node_modules/${pkg}/`);
  let prefix: string | null = null;
  if (at >= 0) {
    const root = real.slice(0, at);
    prefix = p.platform !== "win32" && P.basename(root) === "lib" ? P.dirname(root) : root;
  } else if (p.platform === "win32" && /\.(cmd|ps1)$/i.test(path) && p.exists(P.join(P.dirname(path), "node_modules", ...pkg.split("/"), "package.json"))) {
    prefix = P.dirname(path);
  }
  if (prefix) {
    const own = p.platform === "win32" ? P.join(prefix, "npm.cmd") : P.join(prefix, "bin", "npm");
    const npm = p.exists(own) ? own : p.npm;
    const how = `npm, in ${prefix}`;
    if (!npm) return { method: "npm", how, command: null, hint: `No npm was found: run npm install --global ${pkg}@latest in a terminal.` };
    return command([npm, "install", "--global", "--prefix", prefix, `${pkg}@latest`], how, "npm");
  }
  // Homebrew: <root>/Caskroom/<cask>/<version>/… or <root>/Cellar/<formula>/<version>/…, with <root>/bin/brew.
  const brew = /^(.*)\/(Caskroom|Cellar)\/([^/]+)\//.exec(slashed);
  if (brew && p.platform !== "win32") {
    const [, root = "", kind, formula = ""] = brew;
    const cask = kind === "Caskroom";
    const bin = posix.join(root, "bin", "brew");
    const how = `Homebrew (${cask ? "cask" : "formula"} ${formula})`;
    if (!(cask ? BREW_NAMES[backend].cask : BREW_NAMES[backend].formula).includes(formula)) {
      return { method: "unknown", how, command: null, hint: `Homebrew's ${formula} is not one the app knows: update it with brew in a terminal.` };
    }
    if (!p.exists(bin)) return { method: "brew", how, command: null, hint: `Run it in a terminal: brew upgrade ${cask ? "--cask " : ""}${formula}` };
    return command(cask ? [bin, "upgrade", "--cask", formula] : [bin, "upgrade", formula], how, "brew");
  }
  return { method: "unknown", how: "unknown", command: null, hint: `The app does not know how ${name} was installed here: see How to update.` };
}

/** `cliSetup` on this machine: the binary's real place, the home folder, and npm on the agents' PATH. */
export function readSetup(backend: Backend, path: string | null, env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): CliSetup {
  let real: string | null = null;
  try {
    real = path ? realpathSync(path) : null;
  } catch {
    real = null;
  }
  return cliSetup(backend, path, {
    platform, real, exists: existsSync, home: env.HOME || env.USERPROFILE || homedir(), npm: resolveBinary("npm", "codex", env, platform),
  });
}

/** Fetch as main has it (Node's), narrowed to what the lookup uses; tests give recorded answers. */
export type Fetch = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export const NPM_REGISTRY = "https://registry.npmjs.org";

/**
 * The version npm's `latest` tag names for the CLI. Only the package's name goes out. `registry` null: nothing is
 * looked up (a test profile, unless it names a registry of its own).
 */
export async function latestVersion(backend: Backend, o: { fetch?: Fetch; registry?: string | null } = {}): Promise<LatestVersion> {
  if (o.registry === null) return { version: null, error: "not looked up in a test profile" };
  const url = `${(o.registry ?? NPM_REGISTRY).replace(/\/$/, "")}/${CLI_PACKAGES[backend].replace("/", "%2F")}/latest`;
  try {
    const r = await (o.fetch ?? globalThis.fetch)(url, { signal: AbortSignal.timeout(LATEST_TIMEOUT_MS), headers: { accept: "application/json" } });
    if (!r.ok) return { version: null, error: `npm answered ${r.status}` };
    const version = (await r.json() as { version?: unknown } | null)?.version;
    return typeof version === "string" && /^\d+\.\d+\.\d+/.test(version) && version.length <= 64 ? { version, error: null } : { version: null, error: "npm gave no version" };
  } catch (e) {
    return { version: null, error: (e as Error).name === "TimeoutError" ? "npm did not answer in time" : `npm could not be reached: ${(e as Error).message}` };
  }
}

export type SetupRunner = (cmd: string, args: string[], o: { env: NodeJS.ProcessEnv; cwd: string; timeoutMs: number }) =>
  Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }>;

const defaultSetupRunner: SetupRunner = async (cmd, args, o) => {
  const r = await runProcess(cmd, args, { cwd: o.cwd, env: o.env, timeoutMs: o.timeoutMs, killGraceMs: 2000, maxBufferChars: 256 * 1024 });
  return { code: r.code, stdout: r.stdout, stderr: r.stderr, timedOut: r.timedOut };
};

/** What a command printed, as the card shows it: no colour codes, a progress line's last state, the tail only. */
export function outputText(stdout: string, stderr: string): string {
  const text = [stdout, stderr].map((s) => s.trim()).filter(Boolean).join("\n")
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .split("\n").map((line) => line.split("\r").filter(Boolean).pop() ?? "").join("\n").trim();
  return text.length > OUTPUT_CHARS ? `…${text.slice(-OUTPUT_CHARS)}` : text;
}

/**
 * Runs an update or install. Its own folder goes first on the PATH, so npm's `#!/usr/bin/env node` finds the node
 * beside it (nvm's, Homebrew's) rather than another; stdin is closed, so nothing waits on a prompt.
 */
export async function runSetup(command: string[], o: { env: NodeJS.ProcessEnv; cwd: string; run?: SetupRunner; platform?: NodeJS.Platform }): Promise<CliRun> {
  const platform = o.platform ?? process.platform;
  const P = platform === "win32" ? win32 : posix;
  const key = Object.keys(o.env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  const env = { ...o.env, [key]: [P.dirname(command[0]!), o.env[key]].filter(Boolean).join(platform === "win32" ? ";" : ":") };
  try {
    const r = await (o.run ?? defaultSetupRunner)(command[0]!, command.slice(1), { env, cwd: o.cwd, timeoutMs: SETUP_TIMEOUT_MS });
    return { command, code: r.code, timedOut: r.timedOut, output: outputText(r.stdout, r.stderr) };
  } catch (e) {
    return { command, code: null, timedOut: false, output: (e as Error).message };
  }
}
