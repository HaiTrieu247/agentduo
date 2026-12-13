import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RemoteHost } from "../../../src/research/model.js";
import {
  checkServer, enqueue, fetch, poll, push, queueDir, remoteRoot, runScript, serverTools, stopRemote, transferOf, type QueuedRunSpec, type QueueSettings, type RemoteState,
} from "../../../src/research/experiments/remote.js";
import { killRuns } from "../../../src/research/experiments/stage.js";
import type { ExpRun, ResearchState } from "../../../src/research/model.js";
import { emptyResearch } from "../../helpers/research-builders.js";
import { fakeServer, hasRsync } from "../../helpers/fake-server.js";
import { tempDir } from "../../helpers/tmp.js";

let t: Awaited<ReturnType<typeof tempDir>>;
let server: ReturnType<typeof fakeServer>;
const host = (over: Partial<RemoteHost> = {}): RemoteHost => ({ host: "gpu", dir: "~/runs", setup: null, ...over });
let order = 0;
const spec = (dir: string, command: string, timeoutSec = 0, alone = false): QueuedRunSpec => ({ dir, cwd: ".", command, timeoutSec, label: `run ${dir}`, order: ++order, alone });
const settings = (parallel = 4, budget: QueueSettings["budget"] = null): QueueSettings => ({ parallel, budget });
/** The research run's folder on the server of a run's folder there (runs/R-1/I1/runs/R1 → runs/R-1). */
const rootOf = (dir: string) => dir.split("/").slice(0, 2).join("/");
/** Hands runs to the queue of their research run's folder (the fake server's runner looks every 0.2 s). */
const queue = (h: RemoteHost, specs: QueuedRunSpec[], set = settings(), env: Record<string, string> = server.env) =>
  enqueue(h, rootOf(specs[0]!.dir), specs, set, env);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Waits, without looking through agentduo, until `done` holds (or `ms` passed). */
async function until(done: () => boolean, ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (!done() && Date.now() < end) await sleep(50);
}
const isRunning = (st: RemoteState | undefined) => typeof st === "object" && "running" in st;

/** Looks at a run until it ended (or `ms` passed). */
async function ended(h: RemoteHost, dir: string, ms = 15_000): Promise<RemoteState> {
  const end = Date.now() + ms;
  for (;;) {
    const res = await poll(h, [dir], server.env);
    if (!(res instanceof Map)) throw new Error(res.unreachable);
    const st = res.get(dir)!;
    if ((st !== "queued" && !isRunning(st)) || Date.now() > end) return st;
    await sleep(50);
  }
}

beforeEach(async () => {
  t = await tempDir();
  server = fakeServer(t.path);
});
afterEach(async () => {
  await t.cleanup();
});

describe("the way folders go to a server", () => {
  it("is rsync from macOS and Linux, and tar through ssh from Windows (whose own ssh and tar are all it needs)", () => {
    expect([transferOf({}, "darwin"), transferOf({}, "linux"), transferOf({}, "win32")]).toEqual(["rsync", "rsync", "tar"]);
    expect(transferOf({ AGENTDUO_TRANSFER: "tar" }, "darwin")).toBe("tar");
    expect(transferOf({ AGENTDUO_TRANSFER: "rsync" }, "win32")).toBe("rsync");
    expect([serverTools("rsync"), serverTools("tar")]).toEqual([["rsync", "timeout"], ["tar", "timeout"]]);
  });
});

describe.skipIf(process.platform === "win32")("runs on a server over SSH", () => {
  it("checks the server once: reached with the key, its folder made; one out of reach says why", async () => {
    expect(await checkServer(host(), server.env)).toBeNull();
    expect(existsSync(join(server.home, "runs"))).toBe(true);
    expect(await checkServer(host({ host: "down" }), server.env)).toBe("down could not be reached with your SSH key: ssh: connect to host down port 22: Connection refused");
  });

  it("starts a run detached with the setup first, and its exit record, logs and outputs come back", async () => {
    const h = host({ setup: "export GREETING=hello" });
    const dir = `${remoteRoot(h, "R-1")}/I1/runs/R1`;
    expect(dir).toBe("runs/R-1/I1/runs/R1");
    const started = await queue(h, [spec(dir, 'echo "$GREETING"; echo done > outputs/out.txt; echo oops >&2; exit 3')]);
    expect(started instanceof Map && started.get(dir)).toBe(true);
    const st = await ended(h, dir);
    expect(st).toEqual({ ended: expect.objectContaining({ code: 3, timedOut: false, error: null }) });
    const local = join(t.path, "here", "R1");
    expect((await fetch(h, dir, local, server.env)).code).toBe(0);
    expect(readFileSync(join(local, "stdout.log"), "utf8")).toBe("hello\n");
    expect(readFileSync(join(local, "stderr.log"), "utf8")).toBe("oops\n");
    expect(readFileSync(join(local, "outputs", "out.txt"), "utf8")).toBe("done\n");
    expect(readFileSync(join(local, "cmd.sh"), "utf8")).toContain("export GREETING=hello");
  });

  it("a setup that fails ends the run before its command", async () => {
    const h = host({ setup: "false" });
    const dir = "runs/R-2/I1/runs/R1";
    await queue(h, [spec(dir, "echo should-not-run")]);
    expect(await ended(h, dir)).toEqual({ ended: expect.objectContaining({ code: 1 }) });
    expect(readFileSync(join(server.home, dir, "stderr.log"), "utf8")).toContain("agentduo: the setup command failed");
    expect(readFileSync(join(server.home, dir, "stdout.log"), "utf8")).toBe("");
  });

  it("hands several runs over with one call, each in its own folder", async () => {
    const dirs = ["runs/R-3/I1/runs/R1", "runs/R-3/I1/runs/R2"];
    const started = await queue(host(), dirs.map((d, i) => spec(d, `echo run${i + 1}`)));
    expect(started instanceof Map && [...started.values()].every((x) => x === true)).toBe(true);
    for (const [i, d] of dirs.entries()) {
      expect(await ended(host(), d)).toEqual({ ended: expect.objectContaining({ code: 0 }) });
      expect(readFileSync(join(server.home, d, "stdout.log"), "utf8")).toBe(`run${i + 1}\n`);
    }
  });

  it("stops a run at its time limit, and one it is told to stop", async () => {
    const limited = "runs/R-4/I1/runs/R1";
    const stopped = "runs/R-4/I1/runs/R2";
    await queue(host(), [spec(limited, "sleep 20", 1), spec(stopped, "sleep 20")]);
    await until(() => existsSync(join(server.home, stopped, "started")));
    stopRemote(host(), [stopped], server.env);
    expect(await ended(host(), stopped)).toEqual({ ended: expect.objectContaining({ error: "stopped", timedOut: false }) });
    expect(await ended(host(), limited)).toEqual({ ended: expect.objectContaining({ code: 124, timedOut: true, error: null }) });
  }, 30_000);

  it("a stop the moment a run says it started is recorded, and its command does not go on", async () => {
    // The wrapper handles a stop before it writes `started`: stopped there, it never dies without its exit record, nor
    // starts its command unstopped.
    for (let i = 0; i < 10; i++) {
      const dir = join(t.path, `early-${i}`);
      mkdirSync(dir);
      writeFileSync(join(dir, "cmd.sh"), "sleep 20\n");
      writeFileSync(join(dir, "run.sh"), runScript({ dir, cwd: ".", command: "sleep 20", timeoutSec: 60, label: "early" }));
      const child = spawn("sh", ["run.sh"], { cwd: dir, stdio: "ignore" });
      const deadline = Date.now() + 5_000;
      while (!existsSync(join(dir, "started")) && Date.now() < deadline) { /* as soon as it says so */ }
      child.kill("SIGTERM");
      await until(() => existsSync(join(dir, "exit.json")), 5_000);
      expect(JSON.parse(readFileSync(join(dir, "exit.json"), "utf8"))).toEqual(expect.objectContaining({ error: "stopped", timedOut: false }));
    }
  }, 60_000);

  it("a run with neither its wrapper nor an exit record is lost; a server out of reach says so", async () => {
    mkdirSync(join(server.home, "runs/R-5/I1/runs/R1"), { recursive: true });
    writeFileSync(join(server.home, "runs/R-5/I1/runs/R1/pid"), "999999\n");
    expect(await poll(host(), ["runs/R-5/I1/runs/R1"], server.env)).toEqual(new Map([["runs/R-5/I1/runs/R1", "lost"]]));
    expect(await poll(host({ host: "down" }), ["runs/R-5/I1/runs/R1"], server.env)).toEqual({ unreachable: "ssh: connect to host down port 22: Connection refused" });
    expect(await queue(host({ host: "down" }), [spec("runs/R-5/I1/runs/R2", "true")])).toEqual({ unreachable: expect.stringMatching(/Connection refused/) });
  });

  it("says when this machine lacks the program that copies the folders, before it logs in", async () => {
    expect(await checkServer(host(), { ...server.env, AGENTDUO_RSYNC: join(t.path, "no-rsync") }))
      .toBe("rsync is not installed on this machine, and agentduo copies the experiments folder with it");
  });

  it.each(["rsync", "tar"] as const)("never copies a .venv (%s): the environment made on the server stays as it is", async (transfer) => {
    if (transfer === "rsync" && !hasRsync) return;
    const env = { ...server.env, AGENTDUO_TRANSFER: transfer };
    const local = join(t.path, "experiments");
    mkdirSync(join(local, "I1", "code", ".venv", "bin"), { recursive: true });
    writeFileSync(join(local, "I1", "code", "requirements.txt"), "numpy==2.1.3\n");
    writeFileSync(join(local, "I1", "code", ".venv", "bin", "python"), "this machine's python\n");
    mkdirSync(join(server.home, "runs/R-8/I1/code/.venv/bin"), { recursive: true });
    writeFileSync(join(server.home, "runs/R-8/I1/code/.venv/bin/python"), "the server's python\n");
    expect((await push(host(), local, "runs/R-8", env)).code).toBe(0);
    expect(readFileSync(join(server.home, "runs/R-8/I1/code/requirements.txt"), "utf8")).toBe("numpy==2.1.3\n");
    expect(readFileSync(join(server.home, "runs/R-8/I1/code/.venv/bin/python"), "utf8")).toBe("the server's python\n");
  });

  it("with tar (from Windows): checks tar there, copies the folder without each experiment's runs/ and .git, and brings a run's folder back", async () => {
    const env = { ...server.env, AGENTDUO_TRANSFER: "tar" };
    expect(await checkServer(host(), env)).toBeNull();
    const local = join(t.path, "experiments");
    for (const dir of ["I1/code/.git", "I1/code/runs", "I1/runs/R1"]) mkdirSync(join(local, dir), { recursive: true });
    writeFileSync(join(local, "I1", "code", "run.py"), "print(1)\n");
    writeFileSync(join(local, "I1", "code", ".git", "HEAD"), "ref\n");
    writeFileSync(join(local, "I1", "code", "runs", "keep.txt"), "the code's own folder\n");
    writeFileSync(join(local, "I1", "runs", "R1", "stdout.log"), "an old copy\n");
    expect((await push(host(), local, "runs/R-7", env)).code).toBe(0);
    expect(readFileSync(join(server.home, "runs/R-7/I1/code/run.py"), "utf8")).toBe("print(1)\n");
    expect(readFileSync(join(server.home, "runs/R-7/I1/code/runs/keep.txt"), "utf8")).toBe("the code's own folder\n");
    expect(existsSync(join(server.home, "runs/R-7/I1/runs/R1"))).toBe(false);
    expect(existsSync(join(server.home, "runs/R-7/I1/code/.git"))).toBe(false);
    const dir = "runs/R-7/I1/runs/R2";
    await queue(host(), [spec(dir, "echo hi; mkdir -p outputs; echo 1 > outputs/a.txt")], settings(), env);
    expect(await ended(host(), dir)).toEqual({ ended: expect.objectContaining({ code: 0 }) });
    const back = join(t.path, "back", "R2");
    expect((await fetch(host(), dir, back, env)).code).toBe(0);
    expect(readFileSync(join(back, "stdout.log"), "utf8")).toBe("hi\n");
    expect(readFileSync(join(back, "outputs", "a.txt"), "utf8")).toBe("1\n");
    // Out of reach is out of reach, as with rsync.
    const down = await fetch(host({ host: "down" }), dir, join(t.path, "back", "R3"), env);
    expect(down).toMatchObject({ code: 255, stderr: expect.stringMatching(/Connection refused/) });
  });

  it.skipIf(!hasRsync)("copies the experiments folder there without its runs' folders", async () => {
    const local = join(t.path, "experiments");
    mkdirSync(join(local, "I1", "code"), { recursive: true });
    mkdirSync(join(local, "I1", "runs", "R1"), { recursive: true });
    writeFileSync(join(local, "I1", "code", "run.py"), "print(1)\n");
    writeFileSync(join(local, "I1", "runs", "R1", "stdout.log"), "an old copy\n");
    expect((await push(host(), local, "runs/R-6", server.env)).code).toBe(0);
    expect(readFileSync(join(server.home, "runs/R-6/I1/code/run.py"), "utf8")).toBe("print(1)\n");
    expect(existsSync(join(server.home, "runs/R-6/I1/runs/R1/stdout.log"))).toBe(false);
  });
  it("keeps starting runs while agentduo does not look: in order, as many at once as it was told, one alone with nothing beside it", async () => {
    // Each run marks itself in M/ while it runs and writes what it saw running into outputs/seen.
    const marks = join(server.home, "M");
    mkdirSync(marks);
    const run = (name: string) => `: > "${marks}/${name}"; sleep 1; ls "${marks}" | tr '\\n' ' ' > outputs/seen; sleep 1; rm "${marks}/${name}"`;
    const dirs = ["R1", "R2", "R3", "R4"].map((r) => `runs/R-9/I1/runs/${r}`);
    const res = await queue(host(), [spec(dirs[0]!, run("R1")), spec(dirs[1]!, run("R2")), spec(dirs[2]!, run("R3"), 0, true), spec(dirs[3]!, run("R4"))], settings(2));
    expect(res instanceof Map && [...res.values()]).toEqual([true, true, true, true]);
    // agentduo does not look: the runner on the server starts them all.
    await until(() => dirs.every((d) => existsSync(join(server.home, d, "exit.json"))), 20_000);
    const seen = dirs.map((d) => readFileSync(join(server.home, d, "outputs", "seen"), "utf8").trim());
    expect(seen).toEqual(["R1 R2", "R1 R2", "R3", "R4"]);
    // Nothing waits or runs: the runner ended.
    await until(() => !existsSync(join(server.home, queueDir("runs/R-9"), "runner")));
    expect(existsSync(join(server.home, queueDir("runs/R-9"), "runner"))).toBe(false);
    expect(readFileSync(join(server.home, queueDir("runs/R-9"), "started"), "utf8")).toBe(dirs.map((d) => `${d}\n`).join(""));
  }, 30_000);

  it("runs handed over while the runner runs join its queue, after those before them", async () => {
    const dirs = ["R1", "R2"].map((r) => `runs/R-13/I1/runs/${r}`);
    await queue(host(), [spec(dirs[0]!, "sleep 1")], settings(1));
    await until(() => existsSync(join(server.home, dirs[0]!, "started")));
    const runner = readFileSync(join(server.home, queueDir("runs/R-13"), "runner", "pid"), "utf8");
    await queue(host(), [spec(dirs[1]!, "echo second")], settings(1));
    expect(await ended(host(), dirs[1]!)).toEqual({ ended: expect.objectContaining({ code: 0 }) });
    expect(readFileSync(join(server.home, queueDir("runs/R-13"), "started"), "utf8")).toBe(dirs.map((d) => `${d}\n`).join(""));
    expect(readFileSync(join(server.home, dirs[0]!, "end.epoch"), "utf8") <= readFileSync(join(server.home, dirs[1]!, "start.epoch"), "utf8")).toBe(true);
    expect(runner.trim()).toMatch(/^\d+$/);
    expect(readFileSync(join(server.home, queueDir("runs/R-13"), "runner.log"), "utf8")).toBe("");
  }, 30_000);

  it("starts no run past the hours it was given; a look with more hours starts the runner again", async () => {
    const dirs = ["R1", "R2", "R3"].map((r) => `runs/R-10/I1/runs/${r}`);
    await queue(host(), [spec(dirs[0]!, "sleep 2"), spec(dirs[1]!, "echo two"), spec(dirs[2]!, "echo three")], settings(1, { sec: 1, counted: [] }));
    expect(await ended(host(), dirs[0]!)).toEqual({ ended: expect.objectContaining({ code: 0 }) });
    // R1's two seconds spent the one second left: the others wait in the queue, and the runner is gone.
    await until(() => !existsSync(join(server.home, queueDir("runs/R-10"), "runner")));
    await sleep(500);
    for (const d of dirs.slice(1)) {
      expect(existsSync(join(server.home, d, "queued"))).toBe(true);
      expect(existsSync(join(server.home, d, "pid"))).toBe(false);
    }
    const waiting = await poll(host(), dirs.slice(1), server.env);
    expect(waiting).toEqual(new Map(dirs.slice(1).map((d) => [d, "queued"])));
    // agentduo counted R1 (it brought it back) and has more hours: its look writes them, and starts the runner again.
    await poll(host(), dirs.slice(1), server.env, undefined, { root: "runs/R-10", settings: settings(1, { sec: 100, counted: [dirs[0]!] }) });
    expect(await ended(host(), dirs[2]!)).toEqual({ ended: expect.objectContaining({ code: 0 }) });
    expect(readFileSync(join(server.home, dirs[1]!, "stdout.log"), "utf8")).toBe("two\n");
  }, 30_000);

  it("a run stopped while it waited in the queue never starts; the one running is stopped", async () => {
    const dirs = ["R1", "R2"].map((r) => `runs/R-11/I1/runs/${r}`);
    await queue(host(), [spec(dirs[0]!, "sleep 20"), spec(dirs[1]!, "echo never")], settings(1));
    await until(() => existsSync(join(server.home, dirs[0]!, "started")));
    expect(await poll(host(), dirs, server.env)).toEqual(new Map<string, RemoteState>([[dirs[0]!, { running: expect.stringMatching(/^\d{4}-/) }], [dirs[1]!, "queued"]]));
    stopRemote(host(), [dirs[1]!, dirs[0]!], server.env);
    expect(await ended(host(), dirs[0]!)).toEqual({ ended: expect.objectContaining({ error: "stopped" }) });
    await until(() => !existsSync(join(server.home, queueDir("runs/R-11"), "runner")));
    await sleep(500);
    expect(existsSync(join(server.home, dirs[1]!, "pid"))).toBe(false);
    expect(existsSync(join(server.home, dirs[1]!, "stdout.log"))).toBe(false);
    expect(existsSync(join(server.home, dirs[1]!, "cancelled"))).toBe(true);
  }, 30_000);
  it("aborting a paused research run takes its waiting runs out of the server's queue and stops the running one", async () => {
    const h = host();
    const run = (id: string, state: ExpRun["state"]): ExpRun => ({
      id, idea: "I1", batch: "B2", name: "idea", kind: "idea", purpose: "", command: "", cwd: "", seed: 1, subset: false, minutes: null, where: "remote", sent: true,
      state, dir: `dossier/experiments/I1/runs/${id}`, pid: null, startedAt: null, endedAt: null, exit: null, error: null, outputsDigest: null, metrics: null,
      scoredWith: null, scoreError: null,
    });
    const dirs = ["R1", "R2"].map((r) => `runs/R-12/I1/runs/${r}`);
    await queue(h, [spec(dirs[0]!, "sleep 20"), spec(dirs[1]!, "echo never")], settings(1));
    await until(() => existsSync(join(server.home, dirs[0]!, "started")));
    const state: ResearchState = emptyResearch({
      id: "R-12", written: { dir: "dossier", files: [] } as unknown as ResearchState["written"],
      autopilot: { remote: h } as unknown as ResearchState["autopilot"], runs: [run("R1", "running"), run("R2", "queued")],
    });
    const before = process.env;
    process.env = { ...before, ...server.env };
    try {
      killRuns(state, t.path);
    } finally {
      process.env = before;
    }
    expect(state.runs.map((r) => [r.id, r.state])).toEqual([["R1", "failed"], ["R2", "skipped"]]);
    expect(await ended(h, dirs[0]!)).toEqual({ ended: expect.objectContaining({ error: "stopped" }) });
    await until(() => !existsSync(join(server.home, queueDir("runs/R-12"), "runner")));
    await sleep(500);
    expect(existsSync(join(server.home, dirs[1]!, "stdout.log"))).toBe(false);
  }, 30_000);
});
