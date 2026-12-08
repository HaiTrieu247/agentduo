import { existsSync } from "node:fs";
import { isAbsolute, join, posix, relative } from "node:path";
import { runProcess } from "../agents/process.js";
import { resolveBinary } from "../agents/resolve.js";
import { loadSchema, SCHEMA_NAMES, strictProblems } from "../agents/schema.js";
import { stepBackend, type Backend, type ConfigData } from "../config/config.js";
import { Git } from "../git/git.js";
import { preflightSnapshots } from "../git/run-git.js";

export interface Check {
  ok: boolean;
  required: boolean;
  message: string;
}

/**
 * Flags agentduo itself needs (the protocol); permissions are the CLIs' own business. The session flags keep a call
 * that nobody continues off disk, and continue a pipeline role's session (`codex exec … resume <id>`, `claude --resume`).
 */
const PROTOCOL_FLAGS = {
  codex: { args: ["exec", "--help"], flags: ["--json", "--output-schema", "--output-last-message", "--cd", "--skip-git-repo-check", "--ephemeral", "resume"] },
  claude: { args: ["--help"], flags: ["--output-format", "--verbose", "--json-schema", "--permission-prompts", "--no-session-persistence", "--resume"] },
} as const;
/** Relaying permission prompts (claude.permission_prompts: ask) or Claude's questions (clarification.enabled) needs Claude's host protocol. */
const CLAUDE_HOST_FLAGS = ["--input-format", "--permission-prompt-tool"];
const EDIT_PERMISSION_FLAGS = ["--permission-mode", "--allowedTools", "--allowed-tools", "--dangerously-skip-permissions"];
const CODEX_WRITE_FLAGS = ["--sandbox", "-s", "--full-auto", "--dangerously-bypass-approvals-and-sandbox"];
/** "--permission-mode=acceptEdits" counts like "--permission-mode acceptEdits". */
const flagName = (arg: string) => arg.split("=")[0]!;

/** Runs a CLI with some args and gives whether it exited with 0 and what it printed. */
export type Probe = (bin: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv) => Promise<{ ok: boolean; out: string }>;

const probe: Probe = async (bin, args, cwd, env) => {
  try {
    const r = await runProcess(bin, [...args], { cwd, env, timeoutMs: 60_000 });
    return { ok: r.code === 0, out: r.stdout + r.stderr };
  } catch (e) {
    return { ok: false, out: (e as Error).message };
  }
};

/** Claude needs its host protocol when it relays permission prompts (claude.permission_prompts: ask) or its questions (clarification.enabled). */
export const claudeHostNeeded = (promptsAsk: boolean, clarification: boolean): boolean => promptsAsk || clarification;

/**
 * One CLI's checks: found, its version, and the protocol flags agentduo passes it (with `hostFlags`, Claude's host
 * protocol too). `duo doctor` and the desktop's Doctor button on a CLI's card share them. Never calls a model.
 */
export async function cliChecks(o: {
  backend: "codex" | "claude"; bin: string; hostFlags: boolean; dir: string; env: NodeJS.ProcessEnv; probe?: Probe; platform?: NodeJS.Platform;
}): Promise<Check[]> {
  const run = o.probe ?? probe;
  const bin = resolveBinary(o.bin, o.backend, o.env, o.platform);
  if (!bin) return [{ ok: false, required: true, message: `${o.backend} CLI not found (bin: '${o.bin}')` }];
  const version = await run(bin, ["--version"], o.dir, o.env);
  const checks: Check[] = [{ ok: version.ok, required: true, message: `${o.backend} CLI: ${bin} (${version.out.trim().split("\n")[0] || "?"})` }];
  const spec = PROTOCOL_FLAGS[o.backend];
  const flags = [...spec.flags, ...(o.backend === "claude" && o.hostFlags ? CLAUDE_HOST_FLAGS : [])];
  const help = await run(bin, spec.args, o.dir, o.env);
  const missing = flags.filter((f) => !help.out.includes(f));
  checks.push({ ok: help.ok && !missing.length, required: true, message: `${o.backend} supports ${flags.join(", ")}${missing.length ? ` — missing: ${missing.join(", ")}` : ""}` });
  return checks;
}

function firstToken(command: string): string {
  const m = /^\s*(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(command);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : "";
}

/** Environment checks for `duo doctor`. Never calls a model. */
export async function runDoctor(o: { dir: string; cfg: ConfigData; sources: string[]; configError?: string; env?: NodeJS.ProcessEnv; runsDir: string }): Promise<Check[]> {
  const env = o.env ?? process.env;
  const checks: Check[] = [];
  const add = (ok: boolean, message: string, required = true) => checks.push({ ok, required, message });

  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  add(major > 22 || (major === 22 && minor >= 12), `node ${process.versions.node} (>= 22.12)`);
  const gitVersion = await probe("git", ["--version"], o.dir, env);
  add(gitVersion.ok, gitVersion.ok ? gitVersion.out.trim() : "git is not installed");
  if (gitVersion.ok) {
    // Team runs merge their members' work with `git merge-tree --write-tree` (packages/engine/src/team/worktrees.ts).
    const [gMajor = 0, gMinor = 0] = (/(\d+)\.(\d+)/.exec(gitVersion.out)?.slice(1) ?? []).map(Number);
    const teams = gMajor > 2 || (gMajor === 2 && gMinor >= 38);
    add(teams, teams ? "git can merge a team's work (2.38 or later)" : "git is older than 2.38: /team needs `git merge-tree --write-tree` (the chat and /pipeline work)", false);
  }
  const git = new Git(o.dir);
  const snapshots = await preflightSnapshots(o.dir, env);
  const isRepo = snapshots.mode === "native";
  if (snapshots.mode === "native") add(true, `workspace inside a git repository: ${o.dir} (pipeline snapshots go in it)`, false);
  else if (snapshots.mode === "internal") {
    add(true, `workspace not inside a git repository: ${o.dir} (pipeline snapshots go to agentduo's own repository under ${snapshots.repositories}; no git init needed)`, false);
  } else if (snapshots.problem.kind === "not_repo") {
    add(false, `workspace is your home folder: ${o.dir} (the chat and /discuss work; a pipeline run needs a project folder)`, false);
  } else {
    add(false, `pipeline snapshots: ${snapshots.problem.message}`, false);
  }
  add(!o.configError, o.configError ? `config: ${o.configError}` : `config: ${o.sources.length ? o.sources.join(", ") : "built-in defaults"}`);
  for (const name of SCHEMA_NAMES) {
    const problems = strictProblems(loadSchema(name));
    add(!problems.length, `schema ${name}${problems.length ? `: ${problems.join("; ")}` : ""}`);
  }
  const hostFlags = claudeHostNeeded(o.cfg.claude.permission_prompts === "ask", o.cfg.clarification?.enabled !== false);
  for (const backend of ["codex", "claude"] as const) {
    if (!Object.values(o.cfg.agents).includes(backend)) continue;
    checks.push(...await cliChecks({ backend, bin: o.cfg[backend].bin, hostFlags, dir: o.dir, env }));
  }
  // Where the implementation's edits come from: the builder's CLI, and the verifier's too, which implements once a stalled
  // fix loop switches them (agentduo passes no permission flag of its own).
  const builder = stepBackend(o.cfg, "implementer");
  const swapped = stepBackend(o.cfg, "implementer", true);
  const writes = (backend: Backend): boolean => {
    if (backend === "claude") {
      return [...o.cfg.claude.args, ...(o.cfg.claude.role_args.implementer ?? [])].some((a) => EDIT_PERMISSION_FLAGS.includes(flagName(a)));
    }
    const args = [...o.cfg.codex.args, ...(o.cfg.codex.role_args.implementer ?? [])];
    return args.some((a, i) => CODEX_WRITE_FLAGS.includes(flagName(a)) || (a === "-c" && /^sandbox_mode\s*=/.test(args[i + 1] ?? "")));
  };
  const how = (backend: Backend): string => backend === "claude"
    ? 'your Claude Code permission settings (e.g. permissions.defaultMode "acceptEdits"); without them every edit is denied in non-interactive mode'
    : "your Codex sandbox settings (sandbox_mode in ~/.codex/config.toml, or codex.role_args.implementer: [--sandbox, workspace-write]); " +
      "codex exec is read-only unless configured otherwise";
  if (!writes(builder)) {
    add(false, builder === "claude" && o.cfg.claude.permission_prompts === "ask"
      ? "Claude asks you in the terminal before a tool call its settings do not allow; without a terminal (CI, background, piped output) " +
        'such calls are denied, so allow them in your Claude Code settings (e.g. permissions.defaultMode "acceptEdits") for unattended runs'
      : `implementer edits rely on ${how(builder)}`, false);
  }
  if (swapped !== builder && !writes(swapped)) {
    add(false, `after a stalled fix loop the verifier (${swapped === "claude" ? "Claude" : "Codex"}) implements: its edits rely on ${how(swapped)}`, false);
  }
  for (const gate of o.cfg.gates) {
    const exe = firstToken(gate.command);
    const found = !!exe && (resolveBinary(exe, "codex", env) !== null || existsSync(join(o.dir, exe)));
    add(found, `gate '${gate.name}': ${gate.command}${found ? "" : ` — '${exe}' not found`}`, false);
  }
  if (isRepo) {
    // Run data anywhere in the repository would show up in `git status` and in the outside-workspace warnings.
    // Resolved through the workspace prefix rather than the toplevel, which git reports with symlinks resolved.
    const shown = relative(o.dir, o.runsDir).split("\\").join("/");
    const inRepo = posix.normalize(posix.join(await git.prefix(), shown));
    if (shown && !isAbsolute(shown) && inRepo !== "." && !inRepo.startsWith("..")) {
      add(true, (await git.isIgnored(shown)) ? `${shown}/ is git-ignored` : `${shown}/ gets its own .gitignore on the first run`, false);
    }
  }
  return checks;
}
