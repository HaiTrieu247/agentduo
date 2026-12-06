// Runs of an experiment on a server over SSH (docs/superpowers/specs/2026-12-01-agentduo-research-autopilot-design.md):
// agentduo copies the experiments folder there (every run's own folder left out), starts each approved command
// detached under a small sh wrapper of its own (`run.sh`: `timeout`, what it prints into stdout.log and stderr.log, and
// exit.json when it ends, as the wrapper on this machine writes), looks whether runs ended with one ssh call, and brings
// each ended run's folder back to score it here. It logs in with the user's key only (BatchMode: it never types a
// password), needs nothing on the server but sh, timeout and the copier (rsync; tar from Windows), and every command it
// sends is agentduo's own: the approved command, as approved, only inside cmd.sh. Folders go with rsync from macOS and
// Linux, and with tar through ssh from Windows, whose own ssh and tar are all it needs there (rsync is not, and would read
// C:\ as a host). `AGENTDUO_SSH`, `AGENTDUO_RSYNC` and `AGENTDUO_TRANSFER` name other programs and ways (tests).
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import type { ExitRecord } from "./procs.js";
import type { RemoteHost } from "../model.js";

/** What a call of ssh or rsync gave: its exit code (null: it could not start), what it printed. */
export interface Outcome {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** ssh's code when it could not reach the host (and rsync's when its ssh could not). */
const UNREACHABLE = 255;
const SSH_OPTIONS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=20", "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=4"];
/** How long one ssh or rsync call may take. */
const CALL_MS = 10 * 60_000;

const sshProgram = (env: NodeJS.ProcessEnv): string => env.AGENTDUO_SSH || "ssh";
const rsyncProgram = (env: NodeJS.ProcessEnv): string => env.AGENTDUO_RSYNC || "rsync";

/** How folders go to and from the server: rsync (macOS, Linux), or tar through ssh (Windows). */
export type Transfer = "rsync" | "tar";

/** The way this machine copies folders (`AGENTDUO_TRANSFER` names one). */
export const transferOf = (env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): Transfer =>
  env.AGENTDUO_TRANSFER === "tar" || env.AGENTDUO_TRANSFER === "rsync" ? env.AGENTDUO_TRANSFER : platform === "win32" ? "tar" : "rsync";

/** What the server needs besides sh, for a way of copying. */
export const serverTools = (t: Transfer): string[] => [t, "timeout"];

/** Whether an outcome says the server was out of reach (as opposed to a command that failed there). */
export const unreachable = (o: Outcome): boolean => o.code === null || o.code === UNREACHABLE;

/** A short reason from an outcome, for a line. */
export const reasonOf = (o: Outcome): string =>
  (o.stderr.trim().split("\n").filter(Boolean).at(-1) ?? (o.code === null ? "it could not start" : `exit ${o.code}`)).slice(0, 300);

function call(program: string, args: string[], env: NodeJS.ProcessEnv, input: string | null, signal?: AbortSignal): Promise<Outcome> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (o: Outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      resolve(o);
    };
    const child = spawn(program, args, { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    const stop = () => child.kill("SIGTERM");
    const timer = setTimeout(stop, CALL_MS);
    signal?.addEventListener("abort", stop);
    child.stdout.on("data", (d: Buffer) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString("utf8")));
    child.on("error", (e) => finish({ code: null, stdout, stderr: `${stderr}${(e as NodeJS.ErrnoException).code === "ENOENT" ? `${program} is not installed here` : e.message}` }));
    child.on("close", (code) => finish({ code, stdout, stderr }));
    child.stdin.on("error", () => undefined);
    child.stdin.end(input ?? "");
  });
}

/** Runs `script` with sh on the server (sent on stdin: nothing of it passes through a shell here). */
export function ssh(host: RemoteHost, script: string, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<Outcome> {
  return call(sshProgram(env), [...SSH_OPTIONS, "--", host.host, "sh -s"], env, script, signal);
}

interface Step {
  program: string;
  args: string[];
}

/**
 * `from`'s output into `to`'s input (tar through ssh; nothing passes through a shell here), both stopped by the time limit
 * or the signal. The outcome: ssh's when it could not reach the server, else the first that failed, else success. A
 * program here that is not installed exits 127 (not "out of reach").
 */
function piped(from: Step, to: Step, sshAt: 0 | 1, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<Outcome> {
  return new Promise((resolve) => {
    const outcomes: Array<Outcome | null> = [null, null];
    const children = [from, to].map((step, i) => {
      const child = spawn(step.program, step.args, { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      let stderr = "";
      child.stderr.on("data", (d: Buffer) => (stderr += d.toString("utf8")));
      child.on("error", (e) => {
        const missing = (e as NodeJS.ErrnoException).code === "ENOENT";
        settle(i, { code: missing && i !== sshAt ? 127 : null, stdout: "", stderr: `${stderr}${missing ? `${step.program} is not installed here` : e.message}` });
      });
      child.on("close", (code) => settle(i, { code, stdout: "", stderr }));
      child.stdin.on("error", () => undefined);
      child.stdout.on("error", () => undefined);
      return child;
    });
    const [a, b] = children as [ReturnType<typeof spawn>, ReturnType<typeof spawn>];
    a.stdin!.end();
    a.stdout!.pipe(b.stdin!);
    b.stdout!.resume();
    const stop = () => {
      for (const c of children) c.kill("SIGTERM");
    };
    const timer = setTimeout(stop, CALL_MS);
    signal?.addEventListener("abort", stop);
    function settle(i: number, o: Outcome) {
      if (outcomes[i]) return;
      outcomes[i] = o;
      // One that ended badly leaves the other nothing to do: its input ends, or it is stopped.
      if (o.code !== 0) {
        if (i === 0) b.stdin!.end();
        else a.kill("SIGTERM");
      }
      const [x, y] = outcomes;
      if (!x || !y) return;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      const viaSsh = outcomes[sshAt]!;
      const failed = unreachable(viaSsh) ? viaSsh : [x, y].find((z) => z.code !== 0);
      const stderr = [x.stderr, y.stderr].map((t) => t.trim()).filter(Boolean).join("\n");
      resolve(failed ? { ...failed, stderr: failed === viaSsh && unreachable(viaSsh) ? viaSsh.stderr : stderr } : { code: 0, stdout: "", stderr });
    }
  });
}

function rsync(args: string[], env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<Outcome> {
  return call(rsyncProgram(env), ["-az", "-e", [sshProgram(env), ...SSH_OPTIONS].join(" "), ...args], env, null, signal);
}

/** A folder of the server as the server's sh reads it: a plain path, never quoted (`parseRemote` allows nothing else). */
const plain = (p: string): string => {
  if (!/^[A-Za-z0-9_.~/-]+$/.test(p)) throw new Error(`'${p}' is not a plain path`);
  return p;
};

/**
 * A folder of the server as agentduo names it: relative to the home folder (where ssh and rsync start) instead of with a
 * leading ~, which rsync would have to leave unescaped.
 */
const home = (dir: string): string => (dir === "~" ? "." : dir.startsWith("~/") ? dir.slice(2) || "." : dir);

/** The folder on the server that holds a research run's copy of the experiments folder. */
export const remoteRoot = (host: RemoteHost, runId: string): string => `${home(host.dir)}/${plain(runId)}`;

/**
 * The server can be reached with the key, has what agentduo needs there (timeout, and rsync or tar), and its folder can
 * be made; this machine has the copier too: null, or what is wrong.
 */
export async function checkServer(host: RemoteHost, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<string | null> {
  const transfer = transferOf(env);
  const here = await call(transfer === "rsync" ? rsyncProgram(env) : "tar", ["--version"], env, null, signal);
  if (here.code === null && !signal?.aborted) {
    return transfer === "rsync" ? "rsync is not installed on this machine, and agentduo copies the experiments folder with it"
      : "tar is not installed on this machine (Windows 10 and 11 have it), and agentduo copies the experiments folder with it";
  }
  const o = await ssh(host, [
    `for p in ${serverTools(transfer).join(" ")}; do command -v "$p" >/dev/null 2>&1 || echo "missing $p"; done`,
    `mkdir -p ${plain(home(host.dir))} || echo "cannot make ${host.dir}"`,
    "echo agentduo-ok",
  ].join("\n"), env, signal);
  if (unreachable(o)) return `${host.host} could not be reached with your SSH key: ${reasonOf(o)}`;
  const missing = o.stdout.split("\n").filter((l) => l.startsWith("missing ") || l.startsWith("cannot ")).map((l) => l.replace(/^missing /, "no "));
  if (missing.length) return `${host.host} has ${missing.join(", ")}`;
  return o.stdout.includes("agentduo-ok") ? null : `${host.host} did not answer as expected: ${reasonOf(o)}`;
}

/** ssh running one command of agentduo's on the server (its paths plain), its input and output those of the pipe. */
const sshStep = (host: RemoteHost, command: string, env: NodeJS.ProcessEnv): Step => ({ program: sshProgram(env), args: [...SSH_OPTIONS, "--", host.host, command] });

/**
 * Copies the experiments folder (`local`, its runs' folders left out) into `root` on the server. Every .venv stays where
 * it is: an environment is made on the machine it runs on, and one copied from another system would break it there.
 */
export function push(host: RemoteHost, local: string, root: string, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<Outcome> {
  if (transferOf(env) === "tar") {
    // Each experiment's runs/ (I1/runs: a pattern both GNU tar and Windows' bsdtar match from the top), every .git and every .venv.
    let runs: string[] = [];
    try {
      runs = readdirSync(local, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `${d.name}/runs`);
    } catch {
      // No folder yet: tar says so.
    }
    const tar: Step = { program: "tar", args: ["-cf", "-", "--exclude", ".git", "--exclude", ".venv", ...runs.flatMap((r) => ["--exclude", r]), "-C", local, "."] };
    return piped(tar, sshStep(host, `mkdir -p ${plain(root)} && tar -xf - -C ${plain(root)}`, env), 1, env, signal);
  }
  return ssh(host, `mkdir -p ${plain(root)}`, env, signal).then((o) => (o.code !== 0 ? o
    : rsync(["--exclude", "/*/runs/", "--exclude", ".git/", "--exclude", ".venv/", `${local.replace(/\/*$/, "")}/`, `${host.host}:${plain(root)}/`], env, signal)));
}

/** Brings a run's folder on the server (`remote`) back into `local`. */
export function fetch(host: RemoteHost, remote: string, local: string, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<Outcome> {
  if (transferOf(env) === "tar") {
    mkdirSync(local, { recursive: true });
    return piped(sshStep(host, `cd ${plain(remote)} && tar -cf - .`, env), { program: "tar", args: ["-xf", "-", "-C", local] }, 0, env, signal);
  }
  return rsync([`${host.host}:${plain(remote)}/`, `${local.replace(/\/*$/, "")}/`], env, signal);
}

/** One run as the server starts it: its folder there, the way from it to the folder the command runs in, the command. */
export interface RemoteRunSpec {
  /** The run's folder on the server (…/I1/runs/R12). */
  dir: string;
  /** The folder the command runs in, relative to the run's folder (../../code). */
  cwd: string;
  command: string;
  /** Seconds before it is stopped (0: never). */
  timeoutSec: number;
  label: string;
}

const EOF_CMD = "AGENTDUO_CMD_EOF";
const EOF_RUN = "AGENTDUO_RUN_EOF";

/** cmd.sh: the setup the user gave, then the approved command in its folder. */
export function cmdScript(spec: RemoteRunSpec, setup: string | null): string {
  return [
    `# agentduo: ${spec.label}, the command as approved, run by run.sh in this folder.`,
    ...(setup ? [`{ ${setup}\n} || { echo "agentduo: the setup command failed" >&2; exit 1; }`] : []),
    `cd ${plain(spec.cwd)} || exit 1`,
    spec.command,
    "",
  ].join("\n");
}

/** run.sh: runs cmd.sh under timeout, detached; writes its pid, its logs, and exit.json when it ends (stopped: TERM). */
export function runScript(spec: RemoteRunSpec): string {
  const limit = Math.max(0, Math.round(spec.timeoutSec));
  return [
    "#!/bin/sh",
    `# agentduo's wrapper of ${spec.label}: cmd.sh under timeout (${limit ? `${limit} s` : "no limit"}), its output into stdout.log`,
    "# and stderr.log, and exit.json (as on agentduo's own machine) when it ends.",
    'cd "$(dirname "$0")" || exit 1',
    "echo $$ > pid",
    'started=$(date -u +%Y-%m-%dT%H:%M:%SZ)',
    "error=null",
    "child=",
    "trap 'error=\"\\\"stopped\\\"\"; [ -n \"$child\" ] && kill -TERM \"$child\" 2>/dev/null' TERM INT HUP",
    `timeout -k 30 ${limit} bash cmd.sh >> stdout.log 2>> stderr.log &`,
    "child=$!",
    'wait "$child"',
    "code=$?",
    'if [ "$error" != null ]; then wait "$child"; code=$?; fi',
    "timed=false",
    `if [ ${limit} -gt 0 ] && [ "$code" -eq 124 ]; then timed=true; fi`,
    'ended=$(date -u +%Y-%m-%dT%H:%M:%SZ)',
    "printf '{\"code\": %s, \"signal\": null, \"timedOut\": %s, \"error\": %s, \"startedAt\": \"%s\", \"endedAt\": \"%s\"}\\n' \"$code\" \"$timed\" \"$error\" \"$started\" \"$ended\" > exit.json.tmp && mv exit.json.tmp exit.json",
    "",
  ].join("\n");
}

/** Starts runs on the server, detached: each one's pid there, or why it could not start. */
export async function launch(host: RemoteHost, specs: readonly RemoteRunSpec[], env: NodeJS.ProcessEnv, signal?: AbortSignal):
  Promise<{ unreachable: string } | Map<string, { pid: number } | { error: string }>> {
  for (const spec of specs) {
    if (spec.command.split("\n").includes(EOF_CMD) || (host.setup ?? "").includes(EOF_CMD)) throw new Error(`${spec.label}: its command holds the line ${EOF_CMD}`);
  }
  // Each run's pid is written here, before the call returns, so a look right after it never finds a run that has not
  // yet written its own (lost); every folder is relative to the folder the login starts in (top).
  const script = ["top=$(pwd)", ...specs.map((spec) => [
    `if mkdir -p ${plain(spec.dir)}/outputs && cd ${plain(spec.dir)}; then`,
    "rm -f exit.json exit.json.tmp pid",
    `cat > cmd.sh <<'${EOF_CMD}'`,
    cmdScript(spec, host.setup).replace(/\n$/, ""),
    EOF_CMD,
    `cat > run.sh <<'${EOF_RUN}'`,
    runScript(spec).replace(/\n$/, ""),
    EOF_RUN,
    "nohup sh run.sh > /dev/null 2>&1 < /dev/null &",
    "echo $! > pid",
    `echo "started ${spec.dir} $!"`,
    'cd "$top" || exit 1',
    `else echo "failed ${spec.dir}"; fi`,
  ].join("\n"))].join("\n");
  const o = await ssh(host, script, env, signal);
  if (unreachable(o)) return { unreachable: reasonOf(o) };
  const out = new Map<string, { pid: number } | { error: string }>();
  for (const spec of specs) {
    const line = o.stdout.split("\n").find((l) => l.startsWith(`started ${spec.dir} `) || l === `failed ${spec.dir}`);
    const pid = line?.startsWith("started ") ? Number(line.split(" ").at(-1)) : NaN;
    out.set(spec.dir, Number.isInteger(pid) && pid > 0 ? { pid } : { error: line ? `could not make its folder ${spec.dir} there` : reasonOf(o) });
  }
  return out;
}

/** Where a run on the server stands: ended (its exit record), still running, or gone without one (lost). */
export type RemoteState = { ended: ExitRecord } | "running" | "lost";

/** Looks at runs on the server with one call: by folder, ended (with its exit record), running, or lost. */
export async function poll(host: RemoteHost, dirs: readonly string[], env: NodeJS.ProcessEnv, signal?: AbortSignal):
  Promise<{ unreachable: string } | Map<string, RemoteState>> {
  // Running unless its exit record is there; looked for again once the wrapper is gone, since it may have written the
  // record and ended between the two looks (it writes the record before it ends: gone without one is lost).
  const script = dirs.map((d) => [
    `if [ ! -f ${plain(d)}/exit.json ] && [ -f ${plain(d)}/pid ] && kill -0 "$(cat ${plain(d)}/pid)" 2>/dev/null; then echo "running ${plain(d)}"`,
    `elif [ -f ${plain(d)}/exit.json ]; then printf 'exit %s ' ${plain(d)}; tr -d '\\n' < ${plain(d)}/exit.json; echo`,
    `else echo "lost ${plain(d)}"; fi`,
  ].join("\n")).join("\n");
  const o = await ssh(host, script || "true", env, signal);
  if (unreachable(o)) return { unreachable: reasonOf(o) };
  const out = new Map<string, RemoteState>();
  for (const line of o.stdout.split("\n")) {
    const [word, dir, ...rest] = line.split(" ");
    if (!dir || !dirs.includes(dir)) continue;
    if (word === "running") out.set(dir, "running");
    else if (word === "lost") out.set(dir, "lost");
    else if (word === "exit") {
      try {
        const rec = JSON.parse(rest.join(" ")) as ExitRecord;
        out.set(dir, typeof rec.endedAt === "string" ? { ended: rec } : "lost");
      } catch {
        // Half written: looked at again next time.
        out.set(dir, "running");
      }
    }
  }
  return out;
}

/** Stops runs on the server (their wrapper ends the command and writes its exit record); does not wait. */
export function stopRemote(host: RemoteHost, dirs: readonly string[], env: NodeJS.ProcessEnv): void {
  if (!dirs.length) return;
  const script = dirs.map((d) => `[ -f ${plain(d)}/pid ] && kill -TERM "$(cat ${plain(d)}/pid)" 2>/dev/null`).join("\n");
  const child = spawn(sshProgram(env), [...SSH_OPTIONS, "--", host.host, "sh -s"], { env, stdio: ["pipe", "ignore", "ignore"], detached: true, windowsHide: true });
  child.on("error", () => undefined);
  child.stdin.on("error", () => undefined);
  child.stdin.end(`${script}\ntrue\n`);
  child.unref();
}
