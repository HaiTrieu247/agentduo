// Runs of an experiment on a server over SSH (docs/superpowers/specs/2026-12-01-agentduo-research-autopilot-design.md):
// agentduo copies the experiments folder there (every run's own folder left out), hands every run that may start to a
// queue of the research run's own there (`.agentduo-queue/`, amendment 2026-12-13-research-fewer-runs.md, Part 2): each
// approved command under a small sh wrapper of its own (`run.sh`: `timeout`, what it prints into stdout.log and
// stderr.log, and exit.json when it ends, as the wrapper on this machine writes), started by a detached queue runner
// (`queue.sh`) in order, as many at once as agentduo said, until the run's hours are spent, whether agentduo looks or
// not. agentduo looks whether runs started or ended with one ssh call, and brings each ended run's folder back to score
// it here. It logs in with the user's key only (BatchMode: it never types a
// password), needs nothing on the server but sh, timeout and the copier (rsync; tar from Windows), and every command it
// sends is agentduo's own: the approved command, as approved, only inside cmd.sh. Folders go with rsync from macOS and
// Linux, and with tar through ssh from Windows, whose own ssh and tar are all it needs there (rsync is not, and would read
// C:\ as a host). `AGENTDUO_SSH`, `AGENTDUO_RSYNC` and `AGENTDUO_TRANSFER` name other programs and ways, and
// `AGENTDUO_QUEUE_TICK` the queue runner's pause in seconds (tests).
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

/**
 * run.sh: runs cmd.sh under timeout, detached; writes its pid, when it started (`started`, and `start.epoch` and
 * `end.epoch` in seconds), its logs, and exit.json when it ends (stopped: TERM).
 */
export function runScript(spec: RemoteRunSpec): string {
  const limit = Math.max(0, Math.round(spec.timeoutSec));
  return [
    "#!/bin/sh",
    `# agentduo's wrapper of ${spec.label}: cmd.sh under timeout (${limit ? `${limit} s` : "no limit"}), its output into stdout.log`,
    "# and stderr.log, and exit.json (as on agentduo's own machine) when it ends.",
    'cd "$(dirname "$0")" || exit 1',
    // The stop's handler comes before anything says the run started, so a stop at any moment after is recorded.
    "error=null",
    "child=",
    "trap 'error=\"\\\"stopped\\\"\"; [ -n \"$child\" ] && kill -TERM \"$child\" 2>/dev/null' TERM INT HUP",
    "echo $$ > pid",
    'started=$(date -u +%Y-%m-%dT%H:%M:%SZ)',
    // When it started (agentduo's look reads it), and in seconds for the queue runner's count of the run's hours.
    'echo "$started" > started',
    "date +%s > start.epoch",
    "code=null",
    // Stopped before its command started: the command never runs.
    'if [ "$error" = null ]; then',
    `  timeout -k 30 ${limit} bash cmd.sh >> stdout.log 2>> stderr.log &`,
    "  child=$!",
    // A stop that came while it started, before $child was known, stops it now.
    '  if [ "$error" != null ]; then kill -TERM "$child" 2>/dev/null; fi',
    '  wait "$child"',
    "  code=$?",
    '  if [ "$error" != null ]; then wait "$child"; code=$?; fi',
    "fi",
    "timed=false",
    `if [ ${limit} -gt 0 ] && [ "$code" = 124 ]; then timed=true; fi`,
    'ended=$(date -u +%Y-%m-%dT%H:%M:%SZ)',
    "date +%s > end.epoch",
    "printf '{\"code\": %s, \"signal\": null, \"timedOut\": %s, \"error\": %s, \"startedAt\": \"%s\", \"endedAt\": \"%s\"}\\n' \"$code\" \"$timed\" \"$error\" \"$started\" \"$ended\" > exit.json.tmp && mv exit.json.tmp exit.json",
    "",
  ].join("\n");
}

/** A run as the server's queue takes it: its place in the queue (agentduo's order), and whether nothing may run beside it. */
export interface QueuedRunSpec extends RemoteRunSpec {
  order: number;
  alone: boolean;
}

/**
 * What the queue runner may start: how many runs at once, and the seconds of runs left before the run's hours are
 * reached (null: no limit), with the folders of the runs whose seconds agentduo counted already (it brought them back).
 * The runner counts every other run it started, from its start.epoch to its end.epoch (or now).
 */
export interface QueueSettings {
  parallel: number;
  budget: { sec: number; counted: readonly string[] } | null;
}

/** The research run's queue on the server, beside its experiments folder (`root`). */
export const queueDir = (root: string): string => `${plain(root)}/.agentduo-queue`;

const EOF_QUEUE = "AGENTDUO_QUEUE_EOF";
const EOF_LIST = "AGENTDUO_LIST_EOF";

/** The runner's pause between looks, in seconds (`AGENTDUO_QUEUE_TICK` in tests; a fraction only where the server's sleep takes one). */
const tickOf = (env: NodeJS.ProcessEnv): string => (/^\d+(\.\d+)?$/.test(env.AGENTDUO_QUEUE_TICK ?? "") ? env.AGENTDUO_QUEUE_TICK! : "5");

/**
 * queue.sh, the queue runner (one per research run: its pid in runner/), run from the login folder it is given. It starts
 * the queue's entries in order (each a run's folder, and `alone` or `-`), as many at once as `parallel` says, one marked
 * alone with nothing beside it and nothing after it until it ended; while `budget` is there, none once the seconds of
 * the runs it started that agentduo did not count reach it. A run cancelled while it waited (no `queued` marker, or a
 * `cancelled` one) is dropped. It writes a run's pid before it takes the run's `queued` marker away, so a look never
 * finds a run neither queued nor started. It ends when nothing waits or runs, or when the budget is spent and nothing
 * runs: agentduo starts it again when it hands runs over, or looks while runs wait.
 */
export function queueScript(q: string, tick: string): string {
  return [
    "#!/bin/sh",
    "# agentduo's queue runner of a research run: it starts the runs waiting in entries/, in order (see agentduo's remote.ts).",
    'cd "$1" || exit 1',
    `q=${q}`,
    'if ! mkdir "$q/runner" 2>/dev/null; then',
    '  p=$(cat "$q/runner/pid" 2>/dev/null)',
    '  if [ -n "$p" ] && kill -0 "$p" 2>/dev/null; then exit 0; fi',
    '  rm -rf "$q/runner"; mkdir "$q/runner" 2>/dev/null || exit 0',
    "fi",
    'echo $$ > "$q/runner/pid"',
    "# Whether the runs it started that agentduo did not count are within the budget (always, when none is set). sh has",
    "# no local variables: its names are its own (w_…).",
    "within() {",
    '  [ -f "$q/budget" ] || return 0',
    '  w_left=$(cat "$q/budget"); w_now=$(date +%s); w_spent=0',
    '  if [ -f "$q/started" ]; then',
    "    while read -r w_dir; do",
    '      [ -n "$w_dir" ] || continue',
    '      if [ -f "$q/counted" ] && grep -qxF "$w_dir" "$q/counted"; then continue; fi',
    '      w_start=$(cat "$w_dir/start.epoch" 2>/dev/null); [ -n "$w_start" ] || continue',
    '      w_end=$(cat "$w_dir/end.epoch" 2>/dev/null); [ -n "$w_end" ] || w_end=$w_now',
    "      w_spent=$((w_spent + w_end - w_start))",
    '    done < "$q/started"',
    "  fi",
    '  [ "$w_spent" -lt "$w_left" ]',
    "}",
    "while :; do",
    "  # The runs it started that still run (no exit record yet, their wrapper alive).",
    '  n=0; alone=0; : > "$q/active.tmp"',
    '  if [ -f "$q/active" ]; then',
    "    while read -r d f; do",
    '      if [ -n "$d" ] && [ ! -f "$d/exit.json" ] && [ -f "$d/pid" ] && kill -0 "$(cat "$d/pid")" 2>/dev/null; then',
    '        echo "$d $f" >> "$q/active.tmp"; n=$((n + 1)); [ "$f" = alone ] && alone=1',
    "      fi",
    '    done < "$q/active"',
    "  fi",
    '  mv "$q/active.tmp" "$q/active"',
    '  next=$(ls "$q/entries" 2>/dev/null | head -n 1)',
    '  if [ -z "$next" ]; then',
    '    if [ "$n" -eq 0 ]; then',
    "      # Before it ends, a run handed over meanwhile is its own again (or another runner's, that took the place).",
    '      rm -rf "$q/runner"',
    '      if [ -n "$(ls "$q/entries" 2>/dev/null)" ] && mkdir "$q/runner" 2>/dev/null; then echo $$ > "$q/runner/pid"; continue; fi',
    "      exit 0",
    "    fi",
    `    sleep ${tick}; continue`,
    "  fi",
    '  d=$(sed -n 1p "$q/entries/$next"); f=$(sed -n 2p "$q/entries/$next")',
    '  if [ -z "$d" ] || [ -f "$d/cancelled" ] || [ ! -f "$d/queued" ]; then rm -f "$q/entries/$next"; continue; fi',
    '  max=$(cat "$q/parallel" 2>/dev/null); [ -n "$max" ] || max=1',
    `  if [ "$alone" -eq 1 ] || [ "$n" -ge "$max" ] || { [ "$f" = alone ] && [ "$n" -gt 0 ]; }; then sleep ${tick}; continue; fi`,
    "  if ! within; then",
    '    if [ "$n" -eq 0 ]; then rm -rf "$q/runner"; exit 0; fi',
    `    sleep ${tick}; continue`,
    "  fi",
    '  ( cd "$d" && exec nohup sh run.sh > /dev/null 2>&1 < /dev/null ) &',
    '  echo $! > "$d/pid"',
    "  # Cancelled between the look above and the start: the canceller stops what it finds, this what it did not.",
    '  if [ -f "$d/cancelled" ]; then kill -TERM "$(cat "$d/pid")" 2>/dev/null; fi',
    '  rm -f "$d/queued"',
    '  echo "$d $f" >> "$q/active"; echo "$d" >> "$q/started"',
    '  rm -f "$q/entries/$next"',
    "done",
    "",
  ].join("\n");
}

/** The lines that write the queue's settings: the budget before the counted runs, so a runner reading between the two holds rather than starts. */
function settingsLines(q: string, settings: QueueSettings): string[] {
  return [
    `mkdir -p ${q}/entries`,
    `echo ${Math.max(1, Math.floor(settings.parallel))} > ${q}/parallel`,
    ...(settings.budget ? [
      `echo ${Math.floor(settings.budget.sec)} > ${q}/budget.tmp && mv ${q}/budget.tmp ${q}/budget`,
      `cat > ${q}/counted.tmp <<'${EOF_LIST}'`, ...settings.budget.counted.map(plain), EOF_LIST, `mv ${q}/counted.tmp ${q}/counted`,
    ] : [`rm -f ${q}/budget ${q}/counted`]),
  ];
}

/** The lines that start the runner when runs wait and none is alive (`top`, the login folder, set before them). */
function runnerLines(q: string): string[] {
  return [
    `if [ -n "$(ls ${q}/entries 2>/dev/null)" ] && ! { [ -f ${q}/runner/pid ] && kill -0 "$(cat ${q}/runner/pid)" 2>/dev/null; }; then`,
    `nohup sh ${q}/queue.sh "$top" > ${q}/runner.log 2>&1 < /dev/null &`,
    "fi",
  ];
}

/**
 * Hands runs to the server's queue (`root`: the research run's folder there): each run's cmd.sh and run.sh written, a
 * `queued` marker in its folder and its entry in the queue, the settings, queue.sh, and the runner started unless one
 * runs. Each run queued, or why it could not be; a run already alive there is left as it is.
 */
export async function enqueue(host: RemoteHost, root: string, specs: readonly QueuedRunSpec[], settings: QueueSettings, env: NodeJS.ProcessEnv,
  signal?: AbortSignal): Promise<{ unreachable: string } | Map<string, true | { error: string }>> {
  for (const spec of specs) {
    if (spec.command.split("\n").includes(EOF_CMD) || (host.setup ?? "").includes(EOF_CMD)) throw new Error(`${spec.label}: its command holds the line ${EOF_CMD}`);
  }
  const q = queueDir(root);
  const script = [
    "top=$(pwd)",
    ...settingsLines(q, settings),
    // Through a new file: a runner reading the old one as it runs keeps it (sh reads a script as it goes).
    `cat > ${q}/queue.sh.tmp <<'${EOF_QUEUE}'`,
    queueScript(q, tickOf(env)).replace(/\n$/, ""),
    EOF_QUEUE,
    `mv ${q}/queue.sh.tmp ${q}/queue.sh`,
    ...specs.map((spec) => [
      `if mkdir -p ${plain(spec.dir)}/outputs && cd ${plain(spec.dir)}; then`,
      'if [ -f pid ] && [ ! -f exit.json ] && kill -0 "$(cat pid)" 2>/dev/null; then :; else',
      "rm -f exit.json exit.json.tmp pid started start.epoch end.epoch cancelled",
      `cat > cmd.sh <<'${EOF_CMD}'`,
      cmdScript(spec, host.setup).replace(/\n$/, ""),
      EOF_CMD,
      `cat > run.sh <<'${EOF_RUN}'`,
      runScript(spec).replace(/\n$/, ""),
      EOF_RUN,
      ": > queued",
      'cd "$top" || exit 1',
      `printf '%s\\n%s\\n' ${plain(spec.dir)} ${spec.alone ? "alone" : "-"} > ${q}/entry.tmp && ` +
        `mv ${q}/entry.tmp ${q}/entries/${String(Math.max(0, Math.floor(spec.order))).padStart(8, "0")}`,
      "fi",
      'cd "$top" || exit 1',
      `echo "queued ${plain(spec.dir)}"`,
      `else cd "$top" || exit 1; echo "failed ${plain(spec.dir)}"; fi`,
    ].join("\n")),
    ...runnerLines(q),
  ].join("\n");
  const o = await ssh(host, script, env, signal);
  if (unreachable(o)) return { unreachable: reasonOf(o) };
  const out = new Map<string, true | { error: string }>();
  for (const spec of specs) {
    const line = o.stdout.split("\n").find((l) => l === `queued ${spec.dir}` || l === `failed ${spec.dir}`);
    out.set(spec.dir, line === `queued ${spec.dir}` ? true : { error: line ? `could not make its folder ${spec.dir} there` : reasonOf(o) });
  }
  return out;
}

/** Where a run on the server stands: waiting in the queue, running (since when, as it wrote), ended (its exit record), or gone without one (lost). */
export type RemoteState = { ended: ExitRecord } | { running: string | null } | "queued" | "lost";

/**
 * Looks at runs on the server with one call: by folder, queued, running, ended (with its exit record), or lost. With
 * `queue`, it writes the queue's settings first (when given) and starts its runner when runs wait and none runs.
 */
export async function poll(host: RemoteHost, dirs: readonly string[], env: NodeJS.ProcessEnv, signal?: AbortSignal,
  queue?: { root: string; settings: QueueSettings | null }): Promise<{ unreachable: string } | Map<string, RemoteState>> {
  // Queued while its marker is there (the runner takes it away only once the run's pid is written); then running unless
  // its exit record is there, looked for again once the wrapper is gone, since it may have written the record and ended
  // between the two looks (it writes the record before it ends: gone without one is lost).
  const q = queue ? queueDir(queue.root) : null;
  const script = [
    ...(q ? ["top=$(pwd)", ...(queue!.settings ? settingsLines(q, queue!.settings) : [])] : []),
    ...dirs.map((d) => [
      `if [ -f ${plain(d)}/queued ]; then echo "queued ${plain(d)}"`,
      `elif [ ! -f ${plain(d)}/exit.json ] && [ -f ${plain(d)}/pid ] && kill -0 "$(cat ${plain(d)}/pid)" 2>/dev/null; then echo "running ${plain(d)} $(cat ${plain(d)}/started 2>/dev/null)"`,
      `elif [ -f ${plain(d)}/exit.json ]; then printf 'exit %s ' ${plain(d)}; tr -d '\\n' < ${plain(d)}/exit.json; echo`,
      `else echo "lost ${plain(d)}"; fi`,
    ].join("\n")),
    ...(q ? runnerLines(q) : []),
  ].join("\n");
  const o = await ssh(host, script || "true", env, signal);
  if (unreachable(o)) return { unreachable: reasonOf(o) };
  const out = new Map<string, RemoteState>();
  for (const line of o.stdout.split("\n")) {
    const [word, dir, ...rest] = line.split(" ");
    if (!dir || !dirs.includes(dir)) continue;
    const since = rest.join(" ").trim();
    if (word === "queued") out.set(dir, "queued");
    else if (word === "running") out.set(dir, { running: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(since) ? since : null });
    else if (word === "lost") out.set(dir, "lost");
    else if (word === "exit") {
      try {
        const rec = JSON.parse(rest.join(" ")) as ExitRecord;
        out.set(dir, typeof rec.endedAt === "string" ? { ended: rec } : "lost");
      } catch {
        // Half written: looked at again next time.
        out.set(dir, { running: null });
      }
    }
  }
  return out;
}

/**
 * Stops runs on the server: one waiting in the queue is taken out of it (`cancelled`, its `queued` marker gone: the
 * runner drops it, or stops it if it was starting it), one running is stopped (its wrapper ends the command and writes
 * its exit record); does not wait.
 */
export function stopRemote(host: RemoteHost, dirs: readonly string[], env: NodeJS.ProcessEnv): void {
  if (!dirs.length) return;
  const script = dirs.map((d) => `if [ -d ${plain(d)} ]; then : > ${plain(d)}/cancelled; rm -f ${plain(d)}/queued; ` +
    `[ -f ${plain(d)}/pid ] && kill -TERM "$(cat ${plain(d)}/pid)" 2>/dev/null; fi`).join("\n");
  const child = spawn(sshProgram(env), [...SSH_OPTIONS, "--", host.host, "sh -s"], { env, stdio: ["pipe", "ignore", "ignore"], detached: true, windowsHide: true });
  child.on("error", () => undefined);
  child.stdin.on("error", () => undefined);
  child.stdin.end(`${script}\ntrue\n`);
  child.unref();
}
