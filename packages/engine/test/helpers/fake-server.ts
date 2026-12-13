import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const executable = (path: string, text: string) => {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
};

const onPath = (program: string): boolean => spawnSync("sh", ["-c", `command -v ${program}`]).status === 0;

/** Whether this machine has rsync, which the fake one then runs (its excludes hold); else it copies everything. */
export const hasRsync = process.platform !== "win32" && onPath("rsync");

/** coreutils' timeout as agentduo's wrapper uses it (`-k N DURATION COMMAND…`), for a machine without one. */
const TIMEOUT = [
  "#!/bin/sh",
  '[ "$1" = "-k" ] && shift 2',
  "d=$1; shift",
  '[ "$d" = 0 ] && exec "$@"',
  '"$@" & c=$!',
  "trap 'kill -TERM \"$c\" 2>/dev/null' TERM",
  '( sleep "$d"; : > .timed-out; kill -TERM "$c" 2>/dev/null ) & w=$!',
  'wait "$c"; code=$?',
  'while kill -0 "$c" 2>/dev/null; do wait "$c"; code=$?; done',
  'kill "$w" 2>/dev/null',
  "if [ -f .timed-out ]; then rm -f .timed-out; exit 124; fi",
  'exit "$code"',
  "",
].join("\n");

/**
 * A server reached through a fake ssh and rsync (AGENTDUO_SSH, AGENTDUO_RSYNC): ssh runs its command (`sh -s`, or
 * tar's) on this machine with sh, in `home` (the server's home folder), and a `host:path` of rsync is that path in
 * `home`; the host "down" cannot be reached (ssh's 255). rsync is this machine's when it has one (its excludes hold),
 * else a copy. Not on Windows.
 */
export function fakeServer(root: string): { env: Record<string, string>; home: string } {
  const bin = join(root, "server-bin");
  const tools = join(root, "server-tools");
  const home = join(root, "server-home");
  for (const dir of [bin, tools, home]) mkdirSync(dir, { recursive: true });
  if (!onPath("timeout")) executable(join(tools, "timeout"), TIMEOUT);
  if (!onPath("rsync")) executable(join(tools, "rsync"), "#!/bin/sh\nexit 0\n");
  executable(join(bin, "ssh"), [
    "#!/bin/sh",
    'while [ $# -gt 0 ]; do case "$1" in -o) shift 2;; --) shift; break;; *) break;; esac; done',
    'if [ "$1" = down ]; then echo "ssh: connect to host down port 22: Connection refused" >&2; exit 255; fi',
    'cd "$FAKE_SERVER_HOME" || exit 255',
    "shift",
    'PATH="$FAKE_SERVER_TOOLS:$PATH" exec sh -c "$*"',
    "",
  ].join("\n"));
  executable(join(bin, "rsync"), [
    "#!/bin/sh",
    "set -f",
    'map() { case "$1" in /*) printf "%s" "$1";; down:*) echo "ssh: connect to host down port 22: Connection refused" >&2; exit 255;; *:*) printf "%s/%s" "$FAKE_SERVER_HOME" "${1#*:}";; *) printf "%s" "$1";; esac; }',
    "excludes=",
    'while [ $# -gt 2 ]; do case "$1" in -e) shift 2;; --exclude) excludes="$excludes --exclude=$2"; shift 2;; *) shift;; esac; done',
    'src=$(map "$1") || exit 255',
    'dst=$(map "$2") || exit 255',
    'mkdir -p "$dst"',
    'if command -v rsync >/dev/null 2>&1; then exec rsync -a $excludes "$src" "$dst"; fi',
    'cp -R "$src". "$dst"',
    "",
  ].join("\n"));
  // The queue runner there looks every 0.2 s (5 s on a real server).
  return { env: { AGENTDUO_SSH: join(bin, "ssh"), AGENTDUO_RSYNC: join(bin, "rsync"), FAKE_SERVER_HOME: home, FAKE_SERVER_TOOLS: tools, AGENTDUO_QUEUE_TICK: "0.2" }, home };
}
