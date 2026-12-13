import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { win32 } from "node:path";

export interface RunOptions {
  cwd: string;
  input?: string;
  timeoutMs: number;
  onStdoutLine?: (line: string) => void;
  signal?: AbortSignal;
  env?: NodeJS.ProcessEnv;
  shell?: boolean;
  killGraceMs?: number;
  /** Kill the process when it prints nothing (stdout or stderr) for this long; 0 or absent = off. */
  idleTimeoutMs?: number;
  /** Keep at most this many characters of each stream (the tail); line callbacks still see everything. */
  maxBufferChars?: number;
  /** Leave stdin open after `input`, for a conversation driven through `onSpawn`'s ChildIO. */
  holdStdin?: boolean;
  onSpawn?: (io: ChildIO) => void;
}

/** A running child's stdin, plus a way to stop the clocks while the caller waits on someone else (a human). */
export interface ChildIO {
  write(text: string): void;
  end(): void;
  /** Stops the overall and idle timeouts until the matching resume(); calls nest. */
  pause(): void;
  resume(): void;
}

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  aborted: boolean;
  idle: boolean;
}

const DEFAULT_MAX_BUFFER_CHARS = 16 * 1024 * 1024;

const isWindows = process.platform === "win32";
const active = new Set<ChildProcess>();

/** Kill every child started by runProcess (used on a second Ctrl-C). */
export function killAllActive(): void {
  for (const child of active) {
    if (isWindows && child.pid !== undefined) spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    else killTree(child, 0);
  }
}

/** SIGTERM the child's process group, then SIGKILL it after graceMs. On Windows: taskkill /T /F. */
export function killTree(child: ChildProcess, graceMs = 5000): void {
  if (child.pid === undefined) return;
  if (isWindows) {
    spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  const pid = child.pid;
  const send = (signal: NodeJS.Signals) => {
    try {
      process.kill(-pid, signal);
    } catch {
      // the group is already gone
    }
  };
  if (graceMs <= 0) {
    send("SIGKILL"); // no grace: the caller is about to exit and timers would never fire
    return;
  }
  send("SIGTERM");
  setTimeout(() => send("SIGKILL"), graceMs).unref();
}

function quoteWindows(arg: string): string {
  return /[\s"&|<>^%]/.test(arg) ? `"${arg.replace(/"/g, '""')}"` : arg;
}

/** The command line cmd.exe gets for a .cmd/.bat shim (Node starts those only through a shell): each word quoted as needed. */
export function windowsShimCommand(cmd: string, args: string[]): string {
  return [cmd, ...args].map(quoteWindows).join(" ");
}

/**
 * cmd.exe refuses a command line over 8191 characters ("The command line is too long"), which a JSON schema given to
 * Claude inline (--json-schema) can pass; this leaves room for Node's `cmd.exe /d /s /c "…"` around it.
 */
export const CMD_LINE_MAX = 8000;

/** The program a .cmd shim starts, its own words before the caller's, and the variables it sets. */
export interface ShimTarget {
  cmd: string;
  args: string[];
  env: Record<string, string>;
}

/**
 * What a .cmd shim runs, read from its text, so a command line too long for cmd.exe can go to that program directly
 * (CreateProcess takes 32767 characters): the last line that passes `%*` (npm's shims, the tests' fake CLIs), its words
 * before `%*` after its last `&`, with the shim's folder for %~dp0 / %dp0%, and npm's %_prog% as the node.exe beside the
 * shim, else node; `set "K=V"` lines outside a block give the variables. Null for anything else (a variable left in a
 * word, words after `%*`): the call goes through cmd.exe as always.
 */
export function shimTarget(shim: string, text: string, exists: (path: string) => boolean = existsSync): ShimTarget | null {
  const dir = win32.dirname(shim);
  const dp0 = dir.endsWith("\\") ? dir : `${dir}\\`;
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const env: Record<string, string> = {};
  let depth = 0;
  for (const l of lines) {
    if (l.startsWith(")")) depth = Math.max(0, depth - 1);
    const set = depth === 0 ? /^@?set\s+"([^="%]+)=([^"%]*)"$/i.exec(l) : null;
    if (set) env[set[1]!] = set[2]!;
    if (l.endsWith("(")) depth += 1;
  }
  const line = [...lines].reverse().find((l) => /(^|\s)%\*$/.test(l));
  if (!line) return null;
  // The command after the line's last `&` outside quotes (npm's line runs `title …` first).
  let start = 0;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === "&" && !quoted) start = i + 1;
  }
  const words = [...line.slice(start).trim().replace(/^@/, "").matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);
  if (words.pop() !== "%*" || !words.length) return null;
  const node = `${dp0}node.exe`;
  const resolved = words.map((w) => {
    const swapped = w.replace(/%~dp0\\?|%dp0%\\?/gi, dp0).replace(/%_prog%/gi, () => (exists(node) ? node : "node"));
    return swapped === w ? w : win32.normalize(swapped);
  });
  if (resolved.some((w) => w.includes("%"))) return null;
  return { cmd: resolved[0]!, args: resolved.slice(1), env };
}

/** How to start `cmd`: directly; a .cmd/.bat shim through cmd.exe, or, with a command line too long for it, its program. */
function startOf(cmd: string, args: string[], opts: RunOptions): { command: string; args: string[]; shell: boolean; env: NodeJS.ProcessEnv } {
  const env = opts.env ?? process.env;
  // Node refuses to spawn .cmd/.bat shims without a shell (CVE-2024-27980).
  if (!isWindows || !/\.(cmd|bat)$/i.test(cmd)) return { command: cmd, args, shell: opts.shell ?? false, env };
  const line = windowsShimCommand(cmd, args);
  if (line.length > CMD_LINE_MAX) {
    let text: string | null = null;
    try {
      text = readFileSync(cmd, "utf8");
    } catch {
      // unreadable: cmd.exe says why it cannot run it
    }
    const target = text === null ? null : shimTarget(cmd, text);
    if (target) return { command: target.cmd, args: [...target.args, ...args], shell: opts.shell ?? false, env: { ...env, ...target.env } };
  }
  return { command: line, args: [], shell: true, env };
}

/**
 * Spawn a process in its own process group, feed `input` on stdin, report complete stdout lines as they
 * arrive, and enforce a timeout / abort signal by killing the whole tree.
 */
export function runProcess(cmd: string, args: string[], opts: RunOptions): Promise<RunResult> {
  return new Promise((resolvePromise, reject) => {
    const start = startOf(cmd, args, opts);
    const child = spawn(start.command, start.args, {
      cwd: opts.cwd,
      env: start.env,
      shell: start.shell,
      detached: !isWindows,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    active.add(child);
    let stdout = "";
    let stderr = "";
    let pending = "";
    let timedOut = false;
    let aborted = false;
    let idle = false;
    let settled = false;
    const cap = opts.maxBufferChars ?? DEFAULT_MAX_BUFFER_CHARS;
    const keepTail = (text: string) => (text.length > cap ? text.slice(-cap) : text);
    let idleTimer: NodeJS.Timeout | undefined;
    let paused = 0;
    const touch = () => {
      if (!opts.idleTimeoutMs || paused) return;
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        idle = true;
        killTree(child, opts.killGraceMs);
      }, opts.idleTimeoutMs);
    };
    touch();
    const emitLine = (raw: string) => {
      const line = raw.replace(/\r$/, "");
      if (line && opts.onStdoutLine) opts.onStdoutLine(line);
    };
    child.stdout!.setEncoding("utf8");
    child.stdout!.on("data", (chunk: string) => {
      touch();
      stdout = keepTail(stdout + chunk);
      if (!opts.onStdoutLine) return;
      pending += chunk;
      let idx: number;
      while ((idx = pending.indexOf("\n")) >= 0) {
        emitLine(pending.slice(0, idx));
        pending = pending.slice(idx + 1);
      }
    });
    child.stderr!.setEncoding("utf8");
    child.stderr!.on("data", (chunk: string) => {
      touch();
      stderr = keepTail(stderr + chunk);
    });
    child.stdin!.on("error", () => {
      // the child exited before reading all of its input
    });
    let stdinOpen = true;
    const endStdin = () => {
      if (!stdinOpen) return;
      stdinOpen = false;
      child.stdin!.end();
    };
    if (opts.input) child.stdin!.write(opts.input);
    if (!opts.holdStdin) endStdin();
    let timer: NodeJS.Timeout | undefined;
    let remainingMs = opts.timeoutMs;
    let deadline = Date.now() + remainingMs;
    const armTimeout = () => {
      deadline = Date.now() + remainingMs;
      timer = setTimeout(() => {
        timedOut = true;
        killTree(child, opts.killGraceMs);
      }, remainingMs);
    };
    armTimeout();
    opts.onSpawn?.({
      write: (text) => {
        if (stdinOpen && !settled) child.stdin!.write(text);
      },
      end: endStdin,
      pause: () => {
        if (paused++ > 0) return;
        if (timer) clearTimeout(timer);
        remainingMs = Math.max(0, deadline - Date.now());
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = undefined;
      },
      resume: () => {
        if (paused === 0 || --paused > 0 || settled) return;
        armTimeout();
        touch();
      },
    });
    const onAbort = () => {
      aborted = true;
      killTree(child, opts.killGraceMs);
    };
    if (opts.signal) {
      if (opts.signal.aborted) onAbort();
      else opts.signal.addEventListener("abort", onAbort, { once: true });
    }
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (idleTimer) clearTimeout(idleTimer);
      opts.signal?.removeEventListener("abort", onAbort);
      active.delete(child);
    };
    child.on("error", (err) => {
      cleanup();
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.on("close", (code) => {
      cleanup();
      if (pending) emitLine(pending);
      pending = "";
      if (!settled) {
        settled = true;
        resolvePromise({ code: timedOut || aborted || idle ? null : code, stdout, stderr, timedOut, aborted, idle });
      }
    });
  });
}
