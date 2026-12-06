import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RemoteHost } from "../../../src/research/model.js";
import {
  checkServer, fetch, launch, poll, push, remoteRoot, serverTools, stopRemote, transferOf, type RemoteRunSpec, type RemoteState,
} from "../../../src/research/experiments/remote.js";
import { fakeServer, hasRsync } from "../../helpers/fake-server.js";
import { tempDir } from "../../helpers/tmp.js";

let t: Awaited<ReturnType<typeof tempDir>>;
let server: ReturnType<typeof fakeServer>;
const host = (over: Partial<RemoteHost> = {}): RemoteHost => ({ host: "gpu", dir: "~/runs", setup: null, ...over });
const spec = (dir: string, command: string, timeoutSec = 0): RemoteRunSpec => ({ dir, cwd: ".", command, timeoutSec, label: `run ${dir}` });

/** Looks at a run until it ended (or `ms` passed). */
async function ended(h: RemoteHost, dir: string, ms = 15_000): Promise<RemoteState> {
  const until = Date.now() + ms;
  for (;;) {
    const res = await poll(h, [dir], server.env);
    if (!(res instanceof Map)) throw new Error(res.unreachable);
    const st = res.get(dir)!;
    if (st !== "running" || Date.now() > until) return st;
    await new Promise((r) => setTimeout(r, 50));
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
    const started = await launch(h, [spec(dir, 'echo "$GREETING"; echo done > outputs/out.txt; echo oops >&2; exit 3')], server.env);
    expect(started instanceof Map && started.get(dir)).toEqual({ pid: expect.any(Number) });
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
    await launch(h, [spec(dir, "echo should-not-run")], server.env);
    expect(await ended(h, dir)).toEqual({ ended: expect.objectContaining({ code: 1 }) });
    expect(readFileSync(join(server.home, dir, "stderr.log"), "utf8")).toContain("agentduo: the setup command failed");
    expect(readFileSync(join(server.home, dir, "stdout.log"), "utf8")).toBe("");
  });

  it("starts several runs with one call, each in its own folder", async () => {
    const dirs = ["runs/R-3/I1/runs/R1", "runs/R-3/I1/runs/R2"];
    const started = await launch(host(), dirs.map((d, i) => spec(d, `echo run${i + 1}`)), server.env);
    expect(started instanceof Map && [...started.values()].every((x) => "pid" in x)).toBe(true);
    for (const [i, d] of dirs.entries()) {
      expect(await ended(host(), d)).toEqual({ ended: expect.objectContaining({ code: 0 }) });
      expect(readFileSync(join(server.home, d, "stdout.log"), "utf8")).toBe(`run${i + 1}\n`);
    }
  });

  it("stops a run at its time limit, and one it is told to stop", async () => {
    const limited = "runs/R-4/I1/runs/R1";
    const stopped = "runs/R-4/I1/runs/R2";
    await launch(host(), [spec(limited, "sleep 20", 1), spec(stopped, "sleep 20")], server.env);
    await new Promise((r) => setTimeout(r, 300));
    stopRemote(host(), [stopped], server.env);
    expect(await ended(host(), stopped)).toEqual({ ended: expect.objectContaining({ error: "stopped", timedOut: false }) });
    expect(await ended(host(), limited)).toEqual({ ended: expect.objectContaining({ code: 124, timedOut: true, error: null }) });
  }, 30_000);

  it("a run with neither its wrapper nor an exit record is lost; a server out of reach says so", async () => {
    mkdirSync(join(server.home, "runs/R-5/I1/runs/R1"), { recursive: true });
    writeFileSync(join(server.home, "runs/R-5/I1/runs/R1/pid"), "999999\n");
    expect(await poll(host(), ["runs/R-5/I1/runs/R1"], server.env)).toEqual(new Map([["runs/R-5/I1/runs/R1", "lost"]]));
    expect(await poll(host({ host: "down" }), ["runs/R-5/I1/runs/R1"], server.env)).toEqual({ unreachable: "ssh: connect to host down port 22: Connection refused" });
    expect(await launch(host({ host: "down" }), [spec("runs/R-5/I1/runs/R2", "true")], server.env)).toEqual({ unreachable: expect.stringMatching(/Connection refused/) });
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
    await launch(host(), [spec(dir, "echo hi; mkdir -p outputs; echo 1 > outputs/a.txt")], env);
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
});
