import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  alive, copyTree, evalCommand, filesUnder, killRun, launchRun, readExit, readMetrics, runCommand, score, shellPath, treeDigest,
} from "../../../src/research/experiments/procs.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "agentduo-procs-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const node = shellPath(process.execPath);
async function exited(runDir: string, ms = 15_000) {
  const end = Date.now() + ms;
  for (;;) {
    const rec = readExit(runDir);
    if (rec) return rec;
    if (Date.now() > end) throw new Error(`no exit.json in ${runDir}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe("a run on this machine", () => {
  it("runs detached under the wrapper, writes its logs and its exit record", async () => {
    const runDir = join(dir, "runs", "R1");
    const pid = launchRun(join(dir, "tools"), { command: `${node} -e "console.log('out'); console.error('err'); process.exit(3)"`, cwd: dir, dir: runDir, timeoutMs: null });
    expect(pid).toBeGreaterThan(0);
    const rec = await exited(runDir);
    expect(rec).toMatchObject({ code: 3, signal: null, timedOut: false, error: null });
    expect(readFileSync(join(runDir, "stdout.log"), "utf8")).toContain("out");
    expect(readFileSync(join(runDir, "stderr.log"), "utf8")).toContain("err");
    expect(JSON.parse(readFileSync(join(runDir, "run.json"), "utf8"))).toMatchObject({ cwd: dir, timeoutMs: null });
  });

  it("stops a run after its time limit", async () => {
    const runDir = join(dir, "R2");
    launchRun(join(dir, "tools"), { command: `${node} -e "setTimeout(() => {}, 60000)"`, cwd: dir, dir: runDir, timeoutMs: 300 });
    const rec = await exited(runDir);
    expect(rec).toMatchObject({ timedOut: true });
    // Killed by a signal there is no exit code; Windows has no signals, and a process it ends exits with 1.
    expect(rec.code).toBe(process.platform === "win32" ? 1 : null);
  });

  it.skipIf(process.platform === "win32")("a stopped run says so", async () => {
    const runDir = join(dir, "R3");
    const pid = launchRun(join(dir, "tools"), { command: `${node} -e "setTimeout(() => {}, 60000)"`, cwd: dir, dir: runDir, timeoutMs: null });
    await new Promise((r) => setTimeout(r, 300));
    expect(alive(pid)).toBe(true);
    killRun(pid);
    expect(await exited(runDir)).toMatchObject({ error: "stopped", timedOut: false });
    await new Promise((r) => setTimeout(r, 200));
    expect(alive(pid)).toBe(false);
  });
});

describe("commands", () => {
  it("quote a path only when it needs it", () => {
    expect(shellPath("runs/R1/outputs")).toBe("runs/R1/outputs");
    expect(shellPath("my runs/$x", false)).toBe('"my runs/\\$x"');
    expect(shellPath("C:\\Program Files\\node.exe", true)).toBe('"C:\\Program Files\\node.exe"');
  });

  it("put a run's output folder in {out}, relative to where it runs, and the evaluator's paths in {outputs} and {metrics}", () => {
    expect(runCommand("python train.py --out {out} --log {out}/log", join(dir, "code"), join(dir, "runs", "R1", "outputs"))).toBe("python train.py --out ../runs/R1/outputs --log ../runs/R1/outputs/log");
    expect(evalCommand("node score.mjs {outputs} {metrics}", "/a/out", "/a/m.json")).toBe("node score.mjs /a/out /a/m.json");
  });
});

describe("the evaluator", () => {
  it("scores a run's outputs: the numbers of the metrics.json it wrote", async () => {
    writeFileSync(join(dir, "score.mjs"), "import { writeFileSync } from 'node:fs'; writeFileSync(process.argv[3], JSON.stringify({ acc: 0.5, note: 'x' }));\n");
    const res = await score({ command: `${node} score.mjs {outputs} {metrics}`, cwd: dir, outputs: join(dir, "out"), metrics: join(dir, "metrics.json"), timeoutMs: 10_000 });
    expect(res).toMatchObject({ metrics: { acc: 0.5 }, error: null });
    expect(res.log).toMatch(/^\$ /);
  });

  it("says why there are no metrics", async () => {
    writeFileSync(join(dir, "fail.mjs"), "console.error('no labels'); process.exit(2);\n");
    const failed = await score({ command: `${node} fail.mjs {outputs} {metrics}`, cwd: dir, outputs: dir, metrics: join(dir, "m.json"), timeoutMs: 10_000 });
    expect(failed).toMatchObject({ metrics: null, error: "the evaluator exited with 2: no labels" });
    writeFileSync(join(dir, "none.mjs"), "\n");
    const none = await score({ command: `${node} none.mjs {outputs} {metrics}`, cwd: dir, outputs: dir, metrics: join(dir, "n.json"), timeoutMs: 10_000 });
    expect(none.error).toMatch(/^the evaluator wrote no metrics.json of numbers/);
    writeFileSync(join(dir, "list.json"), "[1]");
    expect(readMetrics(join(dir, "list.json"))).toBeNull();
  });
});

describe("folders", () => {
  it("lists, digests and copies a folder's files", () => {
    mkdirSync(join(dir, "a", "b"), { recursive: true });
    writeFileSync(join(dir, "a", "x.txt"), "1");
    writeFileSync(join(dir, "a", "b", "y.txt"), "2");
    expect(filesUnder(join(dir, "a"))).toEqual(["b/y.txt", "x.txt"]);
    const before = treeDigest(join(dir, "a"));
    copyTree(join(dir, "a"), join(dir, "copy"));
    expect(treeDigest(join(dir, "copy"))).toBe(before);
    writeFileSync(join(dir, "a", "x.txt"), "3");
    expect(treeDigest(join(dir, "a"))).not.toBe(before);
    expect(treeDigest(join(dir, "missing"))).toBeNull();
  });
});
