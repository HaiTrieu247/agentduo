// The runs of an experiment on this machine (2026-11-25-agentduo-research-experiments-paper-design.md): each approved
// command starts detached under a small Node wrapper of agentduo's, which writes its output to `stdout.log` and
// `stderr.log` in the run's folder, stops it after its time limit, and writes `exit.json` when it ends. The run outlives
// Esc, a closed app and a stopped run: a later process reads `exit.json`, or waits for a wrapper still alive, or marks
// one gone without it lost. The evaluator, agentduo's own short run, is awaited here.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { runProcess } from "../../agents/process.js";

const isWindows = process.platform === "win32";

/** What the wrapper runs: a shell command in `cwd`, its logs and exit record in `dir`. */
export interface RunSpec {
  command: string;
  cwd: string;
  dir: string;
  /** Stop it after this long (null: never). */
  timeoutMs: number | null;
}

/** What the wrapper writes when the command ended. */
export interface ExitRecord {
  code: number | null;
  signal: string | null;
  timedOut: boolean;
  /** Why it could not start, or that it was stopped (null: it ran to its end). */
  error: string | null;
  startedAt: string;
  endedAt: string;
}

// The wrapper: plain Node, no dependency. The command runs in its own process group (POSIX), so a timeout or a stop
// ends everything it started; the exit record is written atomically, once.
const WRAPPER = `import { spawn } from "node:child_process";
import { openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const spec = JSON.parse(readFileSync(process.argv[2], "utf8"));
const startedAt = new Date().toISOString();
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
let done = false;
let timedOut = false;
let stopped = false;
const finish = (code, signal, error) => {
  if (done) return;
  done = true;
  const rec = { code, signal, timedOut, error: error ?? (stopped ? "stopped" : null), startedAt, endedAt: new Date().toISOString() };
  const path = join(spec.dir, "exit.json");
  writeFileSync(path + ".tmp", JSON.stringify(rec, null, 2) + "\\n");
  renameSync(path + ".tmp", path);
  process.exit(0);
};
let child;
try {
  const out = openSync(join(spec.dir, "stdout.log"), "a");
  const err = openSync(join(spec.dir, "stderr.log"), "a");
  child = spawn(spec.command, { cwd: spec.cwd, shell: true, env, stdio: ["ignore", out, err], detached: process.platform !== "win32", windowsHide: true });
} catch (e) {
  finish(null, null, String(e && e.message || e));
}
const kill = () => {
  if (!child || child.pid === undefined) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try { process.kill(-child.pid, "SIGTERM"); } catch {}
  setTimeout(() => { try { process.kill(-child.pid, "SIGKILL"); } catch {} }, 5000).unref();
};
child.on("error", (e) => finish(null, null, String(e.message)));
child.on("exit", (code, signal) => finish(code, signal, null));
if (spec.timeoutMs) setTimeout(() => { timedOut = true; kill(); }, spec.timeoutMs).unref();
for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(sig, () => { stopped = true; kill(); });
`;

/** Writes the wrapper into `dir` once (it is agentduo's, the same in every run). */
function wrapperPath(dir: string): string {
  const path = join(dir, "run-wrapper.mjs");
  if (!existsSync(path) || readFileSync(path, "utf8") !== WRAPPER) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, WRAPPER);
  }
  return path;
}

/**
 * Starts `spec` detached under the wrapper (kept in `toolsDir`); returns the wrapper's process id. The wrapper runs on
 * this process's own Node (Electron's run as Node in the desktop); the command gets the environment without that switch.
 */
export function launchRun(toolsDir: string, spec: RunSpec, env: NodeJS.ProcessEnv = process.env): number {
  mkdirSync(spec.dir, { recursive: true });
  const specPath = join(spec.dir, "run.json");
  writeFileSync(specPath, `${JSON.stringify(spec, null, 2)}\n`);
  const child = spawn(process.execPath, [wrapperPath(toolsDir), specPath], {
    cwd: spec.cwd, detached: true, stdio: "ignore", windowsHide: true, env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
  });
  child.unref();
  if (child.pid === undefined) throw new Error(`could not start the run in ${spec.dir}`);
  return child.pid;
}

/** The run's exit record, once its wrapper wrote it (null: not yet, or not a record). */
export function readExit(dir: string): ExitRecord | null {
  try {
    const rec = JSON.parse(readFileSync(join(dir, "exit.json"), "utf8")) as ExitRecord;
    return typeof rec === "object" && rec && typeof rec.endedAt === "string" ? rec : null;
  } catch {
    return null;
  }
}

/** The process is there (one of another user's counts too). */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Stops a run: the wrapper stops its command and writes the exit record (on Windows, the whole tree ends at once). */
export function killRun(pid: number): void {
  if (isWindows) {
    spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => undefined);
    return;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // already gone
  }
}

/** A path as a shell command takes it: in double quotes, unless it is plain (cmd.exe has no escapes; a path holds no quote there). */
export const shellPath = (p: string, windows = isWindows): string =>
  /^[A-Za-z0-9_./:\\-]+$/.test(p) ? p : windows ? `"${p}"` : `"${p.replace(/(["\\$`])/g, "\\$1")}"`;

/** A run's command with `{out}` replaced by its output folder, relative to the folder it runs in. */
export function runCommand(command: string, cwd: string, outputs: string): string {
  const rel = relative(cwd, outputs).split(/[\\/]/).join("/") || ".";
  return command.split("{out}").join(shellPath(rel));
}

/** The evaluator's command for a run's outputs: `{outputs}` and `{metrics}` replaced by absolute paths, `{split}` by the split the run was on. */
export function evalCommand(command: string, outputs: string, metrics: string, split: "dev" | "test" = "dev"): string {
  return command.split("{outputs}").join(shellPath(outputs)).split("{metrics}").join(shellPath(metrics)).split("{split}").join(split);
}

/** The numbers of a metrics.json (anything else in it is left out); null: no such file, or not a JSON object. */
export function readMetrics(path: string): Record<string, number> | null {
  try {
    const data = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(data)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    return out;
  } catch {
    return null;
  }
}

/**
 * Runs the frozen evaluator (in `cwd`, its frozen copy) on a run's outputs: the metrics it wrote into `metrics`, or why
 * there are none. It is agentduo's own run, approved with the batch.
 */
export async function score(o: { command: string; cwd: string; outputs: string; metrics: string; timeoutMs: number; env?: NodeJS.ProcessEnv; signal?: AbortSignal; split?: "dev" | "test" }):
  Promise<{ metrics: Record<string, number> | null; error: string | null; log: string }> {
  const env = { ...(o.env ?? process.env) };
  delete env.ELECTRON_RUN_AS_NODE;
  const cmd = evalCommand(o.command, o.outputs, o.metrics, o.split);
  const res = await runProcess(cmd, [], { cwd: o.cwd, timeoutMs: o.timeoutMs, shell: true, env, ...(o.signal ? { signal: o.signal } : {}), maxBufferChars: 64 * 1024 });
  const log = `$ ${cmd}\n${res.stdout}${res.stderr ? `\n[stderr]\n${res.stderr}` : ""}`;
  if (res.aborted) return { metrics: null, error: "stopped", log };
  if (res.timedOut) return { metrics: null, error: `the evaluator took longer than ${Math.round(o.timeoutMs / 1000)} s`, log };
  if (res.code !== 0) return { metrics: null, error: `the evaluator exited with ${res.code}: ${(res.stderr || res.stdout).trim().split("\n").slice(-3).join(" ").slice(0, 300)}`, log };
  const metrics = readMetrics(o.metrics);
  return metrics ? { metrics, error: null, log } : { metrics: null, error: `the evaluator wrote no metrics.json of numbers at ${o.metrics}`, log };
}

/** Every file under `dir` (relative paths, sorted), `skip` left out. */
export function filesUnder(dir: string, skip: (rel: string) => boolean = () => false): string[] {
  const out: string[] = [];
  const walk = (at: string) => {
    let names: string[];
    try {
      names = readdirSync(join(dir, at));
    } catch {
      return;
    }
    for (const name of names.sort()) {
      const rel = at ? `${at}/${name}` : name;
      if (skip(rel)) continue;
      const st = statSync(join(dir, rel));
      if (st.isDirectory()) walk(rel);
      else if (st.isFile()) out.push(rel);
    }
  };
  walk("");
  return out;
}

/** Each file under `dir` with the digest of its contents. */
export function fileDigests(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rel of filesUnder(dir)) out[rel] = createHash("sha256").update(readFileSync(join(dir, rel))).digest("hex").slice(0, 16);
  return out;
}

/** Each file under `dir` with its text, or null when it is binary or over `max` bytes. */
export function textFiles(dir: string, max = 200_000): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const rel of filesUnder(dir)) {
    const path = join(dir, rel);
    const text = statSync(path).size > max ? null : readFileSync(path, "utf8");
    out[rel] = text === null || text.includes("\0") ? null : text;
  }
  return out;
}

/** The files that differ between two `fileDigests` of a folder: changed, new, or removed. */
export function filesChanged(before: Record<string, string>, after: Record<string, string>): string[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return names.filter((f) => before[f] !== after[f]).map((f) => (!(f in before) ? `${f} (new)` : !(f in after) ? `${f} (removed)` : f));
}

/** The digest of a folder's files, names and contents (null: no such folder). */
export function treeDigest(dir: string, skip?: (rel: string) => boolean): string | null {
  if (!existsSync(dir)) return null;
  const h = createHash("sha256");
  for (const rel of filesUnder(dir, skip)) {
    h.update(`${rel}\0`);
    h.update(readFileSync(join(dir, rel)));
    h.update("\0");
  }
  return h.digest("hex").slice(0, 16);
}

/** Copies a folder's files into `to` (made fresh). */
export function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const rel of filesUnder(from)) {
    const dest = join(to, ...rel.split("/"));
    mkdirSync(join(dest, ".."), { recursive: true });
    writeFileSync(dest, readFileSync(join(from, ...rel.split("/"))));
  }
}

/** What a saved copy of code/ leaves out: environments, caches, a repository's own folder. */
const NOT_CODE = new Set([".venv", "venv", "node_modules", "__pycache__", ".git", ".mypy_cache", ".pytest_cache", ".ipynb_checkpoints", ".tox", ".ruff_cache"]);
export const notCode = (rel: string): boolean => rel.split("/").some((x) => NOT_CODE.has(x)) || rel.endsWith(".pyc");

/** Copies code/ (`from`) into `to`, made fresh, environments and caches left out: its digest and each file's SHA-256. */
export function saveCode(from: string, to: string): { digest: string; files: Array<{ path: string; sha256: string }> } {
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const files = filesUnder(from, notCode).map((rel) => {
    const buf = readFileSync(join(from, ...rel.split("/")));
    const dest = join(to, ...rel.split("/"));
    mkdirSync(join(dest, ".."), { recursive: true });
    writeFileSync(dest, buf);
    return { path: rel, sha256: createHash("sha256").update(buf).digest("hex") };
  });
  return { digest: treeDigest(to)!, files };
}

/** Writes JSON atomically. */
export function writeJsonAtomic(path: string, data: unknown): void {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(`${path}.tmp`, path);
}
