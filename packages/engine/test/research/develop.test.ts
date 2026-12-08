// The develop flow of phase 2 (2026-12-07-agentduo-research-develop-confirm-design.md), end to end through fake CLIs and
// real runs: the brief's comparisons in the protocol, the field protocol, the assets and their ledger, the freeze.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventBus, type ClarificationDecider, type DuoEvent } from "../../src/events.js";
import { RESEARCH_DEFAULTS, researchConfigErrors, type ResearchLimits } from "../../src/research/config.js";
import { resultEntries } from "../../src/research/paper/latex.js";
import { ResearchRun } from "../../src/research/research.js";
import { testConfig, userDataEnv } from "../helpers/config.js";
import { FakeClis } from "../helpers/fake-clis.js";
import { researchOut } from "../helpers/research-builders.js";
import { decider, plansStart, recorded } from "../helpers/research-scenarios.js";
import { tempDir } from "../helpers/tmp.js";

let t: { path: string; cleanup(): void };
let fake: FakeClis;
let workspace: string;
let events: DuoEvent[];
let bus: EventBus;

beforeEach(() => {
  t = tempDir();
  fake = new FakeClis(t.path).install();
  workspace = join(t.path, "study");
  mkdirSync(workspace);
  bus = new EventBus();
  events = [];
  bus.on((e) => events.push(e));
});
afterEach(() => {
  fake.restore();
  t.cleanup();
});

function resumed(run: ResearchRun, decide?: ClarificationDecider) {
  return ResearchRun.resume({
    runsDir: join(workspace, ".agentduo", "runs"), id: run.id, workspace, bus, decider: decide, env: { ...process.env, ...userDataEnv(join(t.path, "data")) },
    fetch: recorded, sleep: async () => undefined, pollMs: 20, remotePollMs: 20, latexmk: () => false,
  });
}

function researchRun(o: { decider?: ClarificationDecider; limits?: Partial<ResearchLimits>; env?: Record<string, string> } = {}) {
  const cfg = testConfig(fake, { gates: [] });
  cfg.research.max_parallel = 1;
  if (o.limits) Object.assign(cfg.research.limits, o.limits);
  return ResearchRun.create({
    runsDir: join(workspace, ".agentduo", "runs"), request: "What is known about position bias in LLM judges?", cfg, workspace, bus, decider: o.decider,
    env: { ...process.env, ...userDataEnv(join(t.path, "data")), ...o.env }, fetch: recorded, sleep: async () => undefined, pollMs: 20, remotePollMs: 20, latexmk: () => false,
  });
}

/** Stops the run once an experiment reaches `step` (what follows it is other tests'). */
function stopAtStep(run: ResearchRun, step: string): void {
  bus.on((e) => {
    if (e.type === "research.progress" && run.state.experiments.some((x) => x.step === step)) run.stop();
  });
}

/** The PI's evaluator: reads a run's result.json, writes its accuracy (and its peak memory, when the run measured it) into metrics.json. */
const SCORE = `import { readFileSync, writeFileSync } from "node:fs";
const [, , outputs, metrics] = process.argv;
const r = JSON.parse(readFileSync(outputs + "/result.json", "utf8"));
writeFileSync(metrics, JSON.stringify({ acc: r.acc, ...(r.mem !== undefined ? { mem: r.mem } : {}) }));
`;
const evalFiles = (wrong = 0, sample = '{"acc": 0.8}') => ({ "eval/score.mjs": SCORE, "eval/sample/result.json": sample, "eval/wrong/result.json": `{"acc": ${wrong}}` });

/**
 * The engineer's asset script: it writes the split into ../data (dev with `dev` pairs, test with two), checks the dataset
 * holds the two dev pairs the protocol needs, and writes what it found into assets.json.
 */
const ASSETS = (dev = 2) => `import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const [, , out] = process.argv;
mkdirSync("../data", { recursive: true });
const pairs = Array.from({ length: ${dev} }, (_, i) => ({ a: i }));
writeFileSync("../data/dev.json", JSON.stringify(pairs));
writeFileSync("../data/test.json", JSON.stringify([{ a: 8 }, { a: 9 }]));
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
mkdirSync(out, { recursive: true });
writeFileSync(out + "/assets.json", JSON.stringify({ assets: [
  { name: "pairs", version: "2024-01", files: [{ path: "data/dev.json", sha256: sha("../data/dev.json") }, { path: "data/test.json", sha256: sha("../data/test.json") }],
    checks: [{ check: "dev holds 2 pairs", passed: pairs.length >= 2, detail: pairs.length + " pairs" }] },
  { name: "baseline", version: "1.2.0", files: [], checks: [{ check: "reproduces 0.70", passed: true, detail: "0.70" }] },
] }));
console.log("assets ready");
`;

/** Phase 1 as in plansStart, the gate to phase 2, a run setup, a protocol that passes its check, its evaluator, and its assets. */
const developStart = (over: Record<string, unknown[]> = {}) => plansStart({
  research_advisor_run_setup: [{ output: researchOut.advisor.runSetup(["I1"]) }],
  research_contract: [{ output: researchOut.contract(), write: evalFiles() }],
  research_contract_check: [{ output: researchOut.contractCheck("pass") }],
  research_assets: [{ output: researchOut.assets(), write: { "code/assets.mjs": ASSETS() } }],
  research_run_review: [{ output: researchOut.runReview("good") }],
  ...over,
});

const header = (r: { questions: Array<{ header: string }> }) => r.questions[0]!.header;
/** The core test runs the verdicts below rest on: the confirmation's (B4), and with the follow-up's (B5). */
const EXT_RUNS = ["R9", "R10", "R11", "R12"];
const FOLLOW_RUNS = ["R9", "R10", "R11", "R12", "R14", "R15", "R16", "R17"];

describe("the develop flow: the protocol and its assets", () => {
  it("runs the evaluator check and the asset batch without asking, records the ledger, has a critic review it, and freezes the protocol with its files", async () => {
    fake.setScenario(developStart());
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    stopAtStep(run, "develop");
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const [e] = s.experiments;
    expect(e).toMatchObject({ idea: "I1", flow: "develop", step: "develop", frozen: { version: 1, assets: ["A1", "A2"] } });
    // The run setup is the only approval of phase 2 so far: the evaluator check and the asset batch start without a question.
    expect(d.asked.map(header).slice(3)).toEqual(["Next phase", "Run setup"]);
    expect(s.batches.map((b) => [b.id, b.kind, b.decision])).toEqual([["B1", "eval", "local"], ["B2", "assets", "local"]]);
    expect(s.decisions.filter((x) => x.kind === "batch").map((x) => x.text)).toEqual([
      "B1 (I1, eval): run on this machine by run setup v1", "B2 (I1, assets): run on this machine by run setup v1",
    ]);
    // The ledger: what the engineer pinned, what assets.json found, the split files' SHA-256 and the checks.
    const dir = join(workspace, e!.dir);
    const sha = (rel: string) => createHash("sha256").update(readFileSync(join(dir, rel))).digest("hex");
    expect(s.assets).toEqual([
      expect.objectContaining({
        id: "A1", kind: "dataset", name: "pairs", version: "2024-01", found: "2024-01", batch: "B2", contract: 1,
        files: [{ path: "data/dev.json", sha256: sha("data/dev.json") }, { path: "data/test.json", sha256: sha("data/test.json") }],
        checks: [{ check: "dev holds 2 pairs", passed: true, detail: "2 pairs" }],
      }),
      expect.objectContaining({ id: "A2", kind: "baseline", name: "baseline", found: "1.2.0", files: [] }),
    ]);
    expect(e!.frozen!.sums).toEqual([{ path: "data/dev.json", sha256: sha("data/dev.json") }, { path: "data/test.json", sha256: sha("data/test.json") }]);
    expect(e!.reviews.map((r) => [r.kind, r.batch, r.verdict])).toEqual([["assets", "B2", "good"]]);
    // Asset runs are not scored; the engineer and the critic had the field protocol and the ledger.
    expect(s.runs.find((r) => r.kind === "asset")).toMatchObject({ batch: "B2", state: "done", metrics: null, scoredWith: null });
    expect(fake.calls("research_assets")[0]!.prompt).toContain("## The field protocol");
    expect(fake.calls("research_assets")[0]!.prompt).toContain("{out}/assets.json");
    expect(fake.calls("research_run_review")[0]!.prompt).toContain("## The asset ledger: what its runs' assets.json reported\n- A1 dataset pairs");
    expect(fake.calls("research_contract")[0]!.prompt).toContain("This contract is the evaluation protocol");
  });

  it("sends a dataset short of what the protocol needs back to the PI as a protocol revision, before any development", async () => {
    fake.setScenario(developStart({
      research_contract: [
        { output: researchOut.contract(), write: evalFiles() },
        { output: { ...researchOut.contract(), answers: [researchOut.answer("asset_review", "The pairs come from the full release now")] }, write: evalFiles() },
      ],
      research_contract_check: [{ output: researchOut.contractCheck("pass") }, { output: researchOut.contractCheck("pass") }],
      research_assets: [
        { output: researchOut.assets(), write: { "code/assets.mjs": ASSETS(1) } },
        { output: researchOut.assets(), write: { "code/assets.mjs": ASSETS(2) } },
      ],
      research_run_review: [
        // agentduo's own finding (the failed check) is shown, and good is refused while it stands.
        { output: researchOut.runReview("good") },
        { output: researchOut.runReview("bad", [{ key: "a1", severity: "high", protocol: "data", issue: "The dev split holds 1 pair; the protocol needs 2", evidence: "runs/R3/outputs/assets.json" }]) },
        { output: researchOut.runReview("good") },
      ],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    stopAtStep(run, "develop");
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const [e] = s.experiments;
    expect(e).toMatchObject({ step: "develop", frozen: { version: 2, assets: ["A3", "A4"] }, assetFailure: null });
    expect(e!.contracts).toHaveLength(2);
    expect(e!.reviews.map((r) => [r.kind, r.batch, r.verdict])).toEqual([["assets", "B2", "bad"], ["assets", "B4", "good"]]);
    expect(fake.calls("research_run_review")[1]!.prompt).toContain("## agentduo's findings");
    expect(fake.calls("research_run_review")[1]!.prompt).toContain("A1 pairs: its check failed: dev holds 2 pairs (1 pairs)");
    expect(fake.calls("research_run_review")[1]!.prompt).toContain("verdict good, but agentduo found");
    // The PI's revision answers the asset review; its evaluator is checked again; the assets are fetched again.
    const revise = fake.calls("research_contract")[1]!.prompt;
    expect(revise).toContain("## The asset review sent the protocol back\nB2, reviewed by critic-1:\n- a1 [high] The dev split holds 1 pair");
    expect(revise).toContain("as the issue `asset_review`");
    expect(s.batches.map((b) => b.kind)).toEqual(["eval", "assets", "eval", "assets"]);
    expect(s.assets!.map((a) => [a.id, a.contract])).toEqual([["A1", 1], ["A2", 1], ["A3", 2], ["A4", 2]]);
  });

  it("refuses a protocol that leaves out a comparison of the brief, and a finding citing an item the field protocol lacks; the project's PROTOCOL.md wins", async () => {
    mkdirSync(join(workspace, ".agentduo", "research"), { recursive: true });
    writeFileSync(join(workspace, ".agentduo", "research", "PROTOCOL.md"), "# Our field\n\n## data\nPin every dataset.\n\n## leakage\nNothing from test.\n");
    fake.setScenario(developStart({
      research_contract: [{ output: researchOut.contract({ comparisons: [] }), write: evalFiles() }, { output: researchOut.contract(), write: evalFiles() }],
      research_run_review: [
        { output: researchOut.runReview("fix", [{ key: "f1", severity: "high", protocol: "seeds", issue: "One seed", evidence: "code/assets.mjs" }]) },
        { output: researchOut.runReview("good") },
      ],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    stopAtStep(run, "develop");
    expect(await run.run()).toBe("stopped");
    expect(fake.calls("research_contract")[1]!.prompt).toContain("contract.comparisons is empty: map the brief's comparisons this experiment settles (Q1)");
    const review = fake.calls("research_run_review");
    expect(review[0]!.prompt).toContain("## The field protocol");
    expect(review[0]!.prompt).toContain("Pin every dataset.");
    expect(review[1]!.prompt).toContain("findings[0].protocol 'seeds' is not an item of the field protocol (data, leakage)");
    expect(run.state.experiments[0]).toMatchObject({ step: "develop" });
  });
});

/**
 * The engineer's run.mjs: it reads the split it is given (../data/<split>.json, beside code/ and every folder a copy is
 * restored into) and writes the score scores.json gives its run, seed and split (and `mem[split][run]`, its peak memory,
 * when scores.json has it). `crash`: the first test run of that seed fails once.
 */
const RUN = `import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
const [, , name, seed, split, out] = process.argv;
readFileSync("../data/" + split + ".json");
const s = JSON.parse(readFileSync("scores.json", "utf8"));
if (s.crash && split === "test" && seed === String(s.crash) && !existsSync("../crashed")) { writeFileSync("../crashed", "once"); process.exit(3); }
const row = s[split][name];
const value = typeof row === "number" ? row : row[seed] ?? row["*"];
mkdirSync(out, { recursive: true });
const mem = s.mem?.[split]?.[name];
writeFileSync(out + "/result.json", JSON.stringify({ acc: value, ...(mem !== undefined ? { mem } : {}) }));
`;

/** Each core run once, as development takes them: {seed}, {split} and {out} filled in by agentduo. */
const DEV_RUNS = (idea = "node run.mjs idea {seed} {split} {out}") => [
  { name: "baseline", kind: "baseline", purpose: "Single order", command: "node run.mjs baseline {seed} {split} {out}", seed: null, subset: false, minutes: 1 },
  { name: "idea", kind: "idea", purpose: "Swap and average", command: idea, seed: null, subset: false, minutes: 1 },
];
type Row = number | Record<string, number>;
/** A development round's code: run.mjs and the scores its runs give on dev and on test. */
const build = (dev: { idea: Row; baseline?: Row }, test: { idea: Row; baseline?: Row; ablation?: Row } = { idea: 0.5 }, more: Record<string, unknown> = {}, files: Record<string, string> = {}) => ({
  output: researchOut.engineer(DEV_RUNS()),
  write: {
    "code/run.mjs": RUN,
    "code/scores.json": JSON.stringify({ dev: { baseline: 0.7, ...dev }, test: { baseline: 0.7, ...test }, ...more }),
    ...files,
  },
});
const propose = (version: string, over: Record<string, unknown> = {}) => ({ output: researchOut.devProposal(version, { evidence: "code/run.mjs:3", ...over }) });
const told = (text = "Development stopped; DEVELOPMENT.md has every round.") => [{ output: researchOut.advisor.none(text) }];

/** Stops the run once `done` holds of its experiment, at a progress line. */
function stopWhen(run: ResearchRun, done: (e: ResearchRun["state"]["experiments"][number]) => boolean): void {
  bus.on((ev) => {
    const e = run.state.experiments[0];
    if (ev.type === "research.progress" && e && done(e)) run.stop();
  });
}

const rows = (run: ResearchRun, batch: string) => run.state.runs.filter((r) => r.batch === batch && r.kind !== "env").map((r) => [r.name, r.seed, r.split]);

describe("the develop flow: development on dev, confirmation on test", () => {
  it("runs rounds on dev without asking, stalls after three without a meaningful gain, and confirms the selected version's saved copy on test", async () => {
    fake.setScenario(developStart({
      research_code: [
        build({ idea: 0.72 }, { idea: 0.8 }), build({ idea: 0.725 }), build({ idea: 0.726 }), build({ idea: 0.7 }),
      ],
      research_dev: [propose("v2"), propose("v3"), propose("v4")],
      research_advisor_development: told("Ba vòng không cải thiện; v1 vẫn là phiên bản tốt nhất."),
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    stopAtStep(run, "done");
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const e = s.experiments[0]!;
    // Four rounds, one change each: v1 is selected; the others gain less than min_gain (0.01) or lose.
    expect(e.rounds!.map((r) => [r.n, r.version, r.outcome, r.cls, r.improved])).toEqual([
      [1, "v1", "accepted", 1, true], [2, "v2", "accepted", 1, false], [3, "v3", "accepted", 1, false], [4, "v4", "accepted", 1, false],
    ]);
    expect(e.rounds![1]!.gain).toBeCloseTo(0.005);
    expect(e).toMatchObject({ selected: 1, patience: 3, step: "done", method: { round: 1, version: "v1", contract: 1 }, testLooks: 1, devDue: null });
    // The run setup approved every development batch; the user was asked only what next, and the confirm batch.
    expect(d.asked.map(header).slice(3)).toEqual(["Next phase", "Run setup", "I1 development", "Batch B7"]);
    expect(s.batches.map((b) => [b.id, b.kind, b.decision])).toEqual([
      ["B1", "eval", "local"], ["B2", "assets", "local"], ["B3", "dev", "local"], ["B4", "dev", "local"], ["B5", "dev", "local"], ["B6", "dev", "local"], ["B7", "confirm", "local"],
    ]);
    expect(s.decisions.filter((x) => x.kind === "batch").map((x) => x.text).slice(2)).toEqual([
      "B3 (I1, dev): run on this machine by run setup v1", "B4 (I1, dev): run on this machine by run setup v1", "B5 (I1, dev): run on this machine by run setup v1",
      "B6 (I1, dev): run on this machine by run setup v1", "B7 (I1, confirm): run on this machine",
    ]);
    // Development runs each core run on the dev seeds in code/; the confirmation, on test, in a folder the saved copy was restored into.
    expect(rows(run, "B3")).toEqual([["baseline", 1, "dev"], ["baseline", 2, "dev"], ["idea", 1, "dev"], ["idea", 2, "dev"]]);
    expect(rows(run, "B7")).toEqual([["baseline", 1, "test"], ["baseline", 2, "test"], ["idea", 1, "test"], ["idea", 2, "test"]]);
    const b3 = s.batches.find((b) => b.id === "B3")!;
    const b7 = s.batches.find((b) => b.id === "B7")!;
    expect(s.runs.find((r) => r.batch === "B3" && r.name === "idea")!.command).toBe(`node run.mjs idea 1 dev ../runs/${s.runs.find((r) => r.batch === "B3" && r.name === "idea")!.id}/outputs`);
    expect(b7).toMatchObject({ by: "agentduo", cwd: join(e.dir, "confirm-B7"), code: { digest: b3.code!.digest } });
    expect(readFileSync(join(workspace, e.dir, "confirm-B7", "scores.json"), "utf8")).toContain('"idea":0.8');
    // Before each batch, its frozen files (the split and the copy it runs) are checked where it runs.
    expect(readFileSync(join(workspace, b7.sums!), "utf8")).toMatch(/ {2}data\/dev\.json\n[0-9a-f]{64} {2}data\/test\.json\n(.|\n)*confirm-B7\/run\.mjs/);
    expect(s.runs.find((r) => r.id === b7.filesRun)).toMatchObject({ name: "frozen files check", state: "done" });
    // The verdict is the frozen rule on the core runs on test, from v1's copy (0.80 against 0.70 + 0.05).
    expect(e.verdict).toMatchObject({ result: "supported", batch: "B7", pilot: false });
    expect(e.reviews.map((r) => [r.kind, r.batch, r.verdict])).toEqual([
      ["assets", "B2", "good"], ["dev", "B3", "good"], ["dev", "B4", "good"], ["dev", "B5", "good"], ["dev", "B6", "good"], ["confirm", "B7", "good"],
    ]);
    // The PI's proposals see the rounds and the patience; the critic, agentduo's comparison; the advisor told the stop with the rounds and the link.
    expect(fake.calls("research_dev")[1]!.prompt).toContain("## Development so far (on dev)\n- round 1 (v1, selected): accepted · on dev seeds 1, 2: baseline acc 0.7000, idea acc 0.7200");
    expect(fake.calls("research_dev")[1]!.prompt).toContain("Patience: 1 closed round(s) in a row");
    expect(fake.calls("research_run_review")[2]!.prompt).toContain("## agentduo's comparison\nOn dev seeds 1, 2 (mean over seeds): acc: baseline 0.7000, idea 0.7250.");
    expect(fake.calls("research_run_review")[2]!.prompt).toContain("Against the selected v1 (round 1), paired by seed: a gain of 0.005000");
    expect(fake.calls("research_advisor_development")[0]!.prompt).toContain("It stopped: 3 closed round(s) in a row brought no higher class and no gain of 0.01 in acc");
    const said = s.messages.filter((m) => m.from === "advisor").map((m) => m.text).find((x) => x.startsWith("Ba vòng"))!;
    expect(said).toContain(`[DEVELOPMENT.md](${e.dir.replace(/\\/g, "/")}/DEVELOPMENT.md)`);
    expect(readFileSync(join(workspace, e.dir, "DEVELOPMENT.md"), "utf8")).toContain("Selected: v1 (round 1).");
    expect(s.decisions.filter((x) => x.kind === "develop").map((x) => x.text)).toEqual(["I1: confirm v1 (round 1)"]);
  });

  it("checks a one-seed win on the check seeds, where it vanishes; Stop ends the idea without a verdict", async () => {
    const contract = { output: researchOut.contract({ dev_seeds: [1], check_seeds: [2, 3] }), write: evalFiles() };
    fake.setScenario(developStart({
      research_contract: [contract],
      research_code: [build({ idea: 0.72 }), build({ idea: { 1: 0.8, "*": 0.66 } })],
      research_dev: [propose("v2")],
      research_advisor_development: told(),
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], "I1 development": [{ option: [3] }] });
    const run = researchRun({ decider: d, limits: { dev_patience: 1 } });
    stopAtStep(run, "done");
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const e = s.experiments[0]!;
    // Each candidate promising on seed 1 ran on seeds 2 and 3 too (agentduo's check pass, at once).
    expect(s.batches.slice(2).map((b) => [b.id, b.kind, b.round, b.pass, b.by])).toEqual([
      ["B3", "dev", 1, "first", "engineer-1"], ["B4", "dev", 1, "check", "agentduo"], ["B5", "dev", 2, "first", "engineer-1"], ["B6", "dev", 2, "check", "agentduo"],
    ]);
    expect(rows(run, "B4")).toEqual([["baseline", 2, "dev"], ["baseline", 3, "dev"], ["idea", 2, "dev"], ["idea", 3, "dev"]]);
    // On seeds 1 to 3, v2's 0.80 on seed 1 is outweighed: it does not replace v1.
    expect(e.rounds!.map((r) => [r.version, r.seeds, r.improved])).toEqual([["v1", [1, 2, 3], true], ["v2", [1, 2, 3], false]]);
    expect(e.rounds![1]!.gain).toBeCloseTo((0.8 + 0.66 + 0.66) / 3 - 0.72);
    expect(e).toMatchObject({ step: "done", verdict: null, ended: "you stopped its development", selected: 1 });
    expect(s.decisions.filter((x) => x.kind === "develop").map((x) => x.text)).toEqual(["I1: stopped its development"]);
  });

  it("refuses a development command that names a test file; asks again when a new version meets the target after More rounds; retries a crashed confirm run once", async () => {
    fake.setScenario(developStart({
      research_code: [
        { output: researchOut.engineer(DEV_RUNS("node run.mjs idea {seed} {split} {out} --check ../data/test.json")), write: { "code/run.mjs": RUN } },
        build({ idea: 0.8 }), build({ idea: 0.82 }, { idea: 0.85 }, { crash: 2 }),
      ],
      research_dev: [propose("v2")],
      research_advisor_development: told(),
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], "I1 development": [{ option: [1], text: "Try a second swap" }, { option: [0] }] });
    const run = researchRun({ decider: d });
    stopAtStep(run, "done");
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const e = s.experiments[0]!;
    expect(fake.calls("research_code")[1]!.prompt).toContain("batch.runs[1].command names data/test.json, test.json, a test file of the protocol: development never reads test");
    // v1 met the target at once (0.80 > 0.70 + 0.05): asked; More rounds; v2 replaced it and met it too: asked again.
    expect(d.asked.map(header).slice(5)).toEqual(["I1 development", "I1 development", "Batch B5"]);
    expect(d.asked[5]!.questions[0]!.question).toContain("v1 met its target on dev");
    expect(s.decisions.filter((x) => x.kind === "develop").map((x) => x.text)).toEqual(["I1: more rounds: Try a second swap", "I1: confirm v2 (round 2)"]);
    expect(fake.calls("research_dev")[0]!.prompt).toContain("## What the user said, asking for more rounds\nTry a second swap");
    // The first test run of seed 2 crashed: it ran once more, as it was, in the same batch; the verdict is on the latest attempts.
    const confirm = s.runs.filter((r) => r.batch === "B5" && r.kind !== "env");
    expect(confirm.map((r) => [r.name, r.seed, r.state, r.attempt ?? 1])).toEqual([
      ["baseline", 1, "done", 1], ["baseline", 2, "failed", 1], ["idea", 1, "done", 1], ["idea", 2, "done", 1], ["baseline", 2, "done", 2],
    ]);
    expect(events.some((x) => x.type === "warning" && x.text.includes("seed 2) failed: each runs once more, as it was"))).toBe(true);
    expect(e).toMatchObject({ verdict: { result: "supported", batch: "B5" }, testLooks: 1, method: { round: 2, version: "v2" } });
  });

  it("lets the user allow a fix of the confirmation as a deviation: recorded, an exposure, the verdict before it kept on record", async () => {
    fake.setScenario(developStart({
      research_code: [
        build({ idea: 0.8 }, { idea: 0.8 }),
        { ...build({ idea: 0.8 }, { idea: 0.78 }), output: researchOut.engineer(DEV_RUNS(), { answers: [{ finding: "f1", answer: "Each seed now draws its own shuffle" }] }) },
      ],
      research_advisor_development: told(),
      research_run_review: [
        { output: researchOut.runReview("good") }, { output: researchOut.runReview("good") },
        { output: researchOut.runReview("fix", [{ key: "f1", severity: "high", protocol: "seeds", issue: "Seed 2 reuses seed 1's shuffle", evidence: "confirm-B4/run.mjs:2" }]) },
        { output: researchOut.runReview("good") },
      ],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], Fixes: [{ option: [0], text: "Fix the shuffle" }] });
    const run = researchRun({ decider: d });
    // The audit's fix ends the experiment until you answer: the run stops at its second confirmation's end.
    stopWhen(run, (e) => e.step === "done" && e.testLooks === 2);
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const e = s.experiments[0]!;
    expect(d.asked.map(header).slice(5)).toEqual(["I1 development", "Batch B4", "Fixes", "Batch B5"]);
    expect(d.asked[7]!.questions[0]!.question).toContain("a deviation the paper states");
    // The engineer changed the code as allowed: a new confirm batch from code/ as it is, asked as a batch.
    const fix = fake.calls("research_code")[1]!.prompt;
    expect(fix).toContain("## What the user said, allowing the deviation\nFix the shuffle");
    expect(fix).toContain("f1 [high] Seed 2 reuses seed 1's shuffle");
    expect(s.batches.slice(3).map((b) => [b.id, b.kind, b.by, b.cwd])).toEqual([["B4", "confirm", "agentduo", join(e.dir, "confirm-B4")], ["B5", "confirm", "engineer-1", join(e.dir, "confirm-B5")]]);
    expect(s.deviations).toEqual([expect.objectContaining({ id: "D1", idea: "I1" })]);
    expect(s.deviations[0]!.text).toContain("changed after its test results (B4) were seen, as the user allowed (\"Fix the shuffle\")");
    expect(s.deviations[0]!.text).toContain("files changed from v1: scores.json; the verdict before it: supported (B4); B5 runs it");
    expect(s.exposures).toEqual([expect.objectContaining({ id: "X1", idea: "I1", files: [expect.objectContaining({ path: "data/test.json" })] })]);
    expect(e).toMatchObject({ step: "done", testLooks: 2, verdict: { result: "supported", batch: "B5" }, deviating: null });
  });

  it("a fix of the confirmation sent back goes to its engineer again, with your words; the deviation is recorded once, for the batch that ran", async () => {
    fake.setScenario(developStart({
      research_code: [
        build({ idea: 0.8 }, { idea: 0.8 }),
        { ...build({ idea: 0.8 }, { idea: 0.78 }), output: researchOut.engineer(DEV_RUNS(), { answers: [{ finding: "f1", answer: "Each seed now draws its own shuffle" }] }) },
        build({ idea: 0.8 }, { idea: 0.79 }, {}, { "code/SHUFFLE.md": "Each seed's shuffle is drawn from the seed itself." }),
      ],
      research_advisor_development: told(),
      research_run_review: [
        { output: researchOut.runReview("good") }, { output: researchOut.runReview("good") },
        { output: researchOut.runReview("fix", [{ key: "f1", severity: "high", protocol: "seeds", issue: "Seed 2 reuses seed 1's shuffle", evidence: "confirm-B4/run.mjs:2" }]) },
        { output: researchOut.runReview("good") },
      ],
    }));
    const d = decider({
      Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], Fixes: [{ option: [0], text: "Fix the shuffle" }],
      "Batch B5": [{ option: -2, text: "Draw each shuffle from the seed itself" }],
    });
    const run = researchRun({ decider: d });
    stopWhen(run, (e) => e.step === "done" && e.testLooks === 2);
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const e = s.experiments[0]!;
    expect(d.asked.map(header).slice(5)).toEqual(["I1 development", "Batch B4", "Fixes", "Batch B5", "Batch B6"]);
    expect(d.asked[8]!.questions[0]!.options.at(-2)).toMatchObject({ id: "back", label: "Send it back to engineer-1" });
    // Sent back, B5 ran nothing; its engineer proposed again from code/ as it left it, with your words and the deviation's.
    expect(s.batches.slice(3).map((b) => [b.id, b.kind, b.by, b.decision])).toEqual([
      ["B4", "confirm", "agentduo", "local"], ["B5", "confirm", "engineer-1", "skip"], ["B6", "confirm", "engineer-1", "local"],
    ]);
    expect(s.runs.filter((r) => r.batch === "B5").every((r) => r.state === "skipped")).toBe(true);
    const again = fake.calls("research_code")[2]!.prompt;
    expect(again).toContain("## The user sent the last batch back\nDraw each shuffle from the seed itself");
    expect(again).toContain("## What the user said, allowing the deviation\nFix the shuffle");
    // One deviation and one exposure, for the batch that ran: B6, with the audit's finding and every file changed from v1.
    expect(s.deviations).toEqual([expect.objectContaining({ id: "D1", idea: "I1" })]);
    expect(s.deviations[0]!.text).toContain("the audit's findings f1; files changed from v1: SHUFFLE.md, scores.json; the verdict before it: supported (B4); B6 runs it");
    expect(s.exposures).toEqual([expect.objectContaining({ id: "X1", by: "the deviation you allowed (D1)" })]);
    expect(s.batches.find((b) => b.id === "B6")!.deviation).toMatchObject({ why: "audit", words: "Fix the shuffle", recorded: true });
    expect(e).toMatchObject({ step: "done", testLooks: 2, verdict: { result: "supported", batch: "B6" }, deviating: null });
  });

  it("a fix of the confirmation skipped records no deviation: the experiment ends with none, and nothing is left to fix", async () => {
    fake.setScenario(developStart({
      research_code: [
        build({ idea: 0.8 }, { idea: 0.8 }),
        { ...build({ idea: 0.8 }, { idea: 0.78 }), output: researchOut.engineer(DEV_RUNS(), { answers: [{ finding: "f1", answer: "Each seed now draws its own shuffle" }] }) },
      ],
      research_advisor_development: told(),
      research_run_review: [
        { output: researchOut.runReview("good") }, { output: researchOut.runReview("good") },
        { output: researchOut.runReview("fix", [{ key: "f1", severity: "high", protocol: "seeds", issue: "Seed 2 reuses seed 1's shuffle", evidence: "confirm-B4/run.mjs:2" }]) },
      ],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], Fixes: [{ option: [0], text: "Fix the shuffle" }], "Batch B5": [{ option: -1 }] });
    const run = researchRun({ decider: d });
    stopWhen(run, (e) => e.step === "done" && run.state.batches.some((b) => b.id === "B5" && b.decision === "skip"));
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    expect(s.deviations).toEqual([]);
    expect(s.exposures ?? []).toEqual([]);
    expect(s.experiments[0]).toMatchObject({ step: "done", deviating: null, verdict: null, ended: "you skipped B5" });
    expect(fake.calls("research_code")).toHaveLength(2);
  });

  it("stops a confirmation whose saved copy changed until the run resumes with it whole", async () => {
    fake.setScenario(developStart({ research_code: [build({ idea: 0.8 }, { idea: 0.8 })], research_advisor_development: told() }));
    let original = "";
    let copy = "";
    const tamper = () => {
      copy = join(run.state.experiments[0]!.rounds![0]!.copy!.path, "scores.json");
      original = readFileSync(copy, "utf8");
      writeFileSync(copy, original.replace("0.8", "0.9"));
    };
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], "I1 development": [{ option: [0], first: tamper }] });
    const run = researchRun({ decider: d });
    expect(await run.run()).toBe("waiting");
    const e = run.state.experiments[0]!;
    expect(e).toMatchObject({ step: "confirm", batch: null, method: { round: 1 } });
    expect(e.confirmPending).toMatch(/^its saved copy changed since it ran/);
    expect(run.state.batches.map((b) => b.kind)).toEqual(["eval", "assets", "dev"]);
    expect(events.some((x) => x.type === "warning" && x.text.includes("the confirmation of v1 cannot start: its saved copy changed"))).toBe(true);
    // The copy whole again: resumed, the same selection is confirmed.
    writeFileSync(copy, original);
    const again = resumed(run, decider());
    stopAtStep(again, "done");
    expect(await again.run()).toBe("stopped");
    expect(again.state.experiments[0]).toMatchObject({ step: "done", confirmPending: null, verdict: { result: "supported", batch: "B4" } });
  });

  it("revises the protocol at the PI's word during development, and measures the selected version again under it before going on", async () => {
    fake.setScenario(developStart({
      research_contract: [
        { output: researchOut.contract(), write: evalFiles() },
        { output: { ...researchOut.contract({ tuning: "Each method with a grid of 4 settings on dev" }), answers: [researchOut.answer("development", "The same budget for both", ["tuning"])] }, write: evalFiles() },
      ],
      research_contract_check: [{ output: researchOut.contractCheck("pass") }],
      research_code: [build({ idea: 0.72 })],
      research_dev: [propose("", { protocol: "The defaults favour the baseline: both need the same tuning budget", observation: "", evidence: "", change: "", measure: "" }), propose("v2")],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    stopWhen(run, (e) => (e.rounds?.length ?? 0) >= 3);
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const e = s.experiments[0]!;
    const revise = fake.calls("research_contract")[1]!.prompt;
    expect(revise).toContain("## Development found the protocol cannot stand\nYou wrote, during development: The defaults favour the baseline");
    expect(revise).toContain("as the issue `development`");
    expect(e.frozen!.version).toBe(2);
    // agentduo's round: v1's saved copy restored and run again under contract v2, on every dev seed; no engineer turn for it.
    expect(e.rounds!.slice(0, 2).map((r) => [r.n, r.version, r.contract, r.remeasure ?? null, r.outcome, r.improved])).toEqual([
      [1, "v1", 1, null, "accepted", true], [2, "v1", 2, 1, "accepted", true],
    ]);
    const remeasured = s.batches.find((b) => b.round === 2)!;
    expect(remeasured).toMatchObject({ kind: "dev", by: "agentduo", cwd: join(e.dir, `remeasure-${remeasured.id}`), code: { digest: e.rounds![0]!.copy!.digest } });
    expect(fake.calls("research_code")).toHaveLength(1);
    expect(e.selected).toBe(2);
    expect(s.batches.map((b) => b.kind)).toEqual(["eval", "assets", "dev", "eval", "assets", "dev"]);
    expect(s.decisions.some((x) => x.text.startsWith("I1: the PI revises the protocol during development"))).toBe(true);
  });

  it("stops a batch whose frozen split changed; a round a review finds leaking test is rejected and recorded as an exposure every later turn sees", async () => {
    const dev = '[{"a":0},{"a":1}]';
    fake.setScenario(developStart({
      research_code: [
        build({ idea: 0.72 }),
        // The PI's turn changed data/dev.json: the frozen files check stops round 2; its engineer restores the split.
        build({ idea: 0.8 }), build({ idea: 0.8 }, undefined, {}, { "data/dev.json": dev }),
      ],
      research_dev: [{ ...propose("v2"), write: { "data/dev.json": "[]" } }, propose("v3")],
      research_run_review: [
        { output: researchOut.runReview("good") }, { output: researchOut.runReview("good") },
        { output: researchOut.runReview("bad", [{ key: "l1", severity: "critical", protocol: "leakage", issue: "run.mjs tunes its threshold on test labels", evidence: "code/run.mjs:3" }]) },
      ],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    stopWhen(run, (e) => (e.rounds?.length ?? 0) >= 3);
    expect(await run.run()).toBe("stopped");
    const s = run.state;
    const e = s.experiments[0]!;
    const stopped = s.batches.find((b) => b.id === "B4")!;
    expect(s.runs.find((r) => r.id === stopped.filesRun)).toMatchObject({ name: "frozen files check", state: "failed" });
    expect(rows(run, "B4").length).toBe(4);
    expect(s.runs.filter((r) => r.batch === "B4" && r.kind !== "env").every((r) => r.state === "skipped")).toBe(true);
    expect(fake.calls("research_code")[2]!.prompt).toContain("## The environment was not ready\nB4's environment was not ready on this machine: files the protocol froze changed or are missing there");
    // Round 2's review found test leaking into development: rejected, not compared; the exposure reaches the PI's next turn.
    expect(e.rounds!.slice(0, 2).map((r) => [r.version, r.outcome, r.improved])).toEqual([["v1", "accepted", true], ["v2", "rejected", false]]);
    expect(e.rounds![1]!.batches).toEqual(["B4", "B5"]);
    expect(s.exposures).toEqual([expect.objectContaining({ id: "X1", idea: "I1", by: "critic-1's review of B5" })]);
    expect(fake.calls("research_dev")[1]!.prompt).toContain("## Test information that reached development\n- X1 (I1, critic-1's review of B5): round 2 (v2): run.mjs tunes its threshold on test labels");
    expect(e).toMatchObject({ selected: 1, patience: 1 });
  });
});

describe("after the confirmation: extended runs, the evidence for the brief, follow-ups", () => {
  const ablation = { name: "ablation", kind: "ablation", purpose: "Without the swap", command: "node run.mjs ablation {seed} {split} {out}", seed: null, subset: false, minutes: 1 };
  const CORE = [{ name: "baseline", kind: "baseline", purpose: "Single order", tier: "core" }, { name: "idea", kind: "idea", purpose: "Swap and average", tier: "core" }];

  it("runs the extended runs after a sound confirmation, asked as a batch, beside the verdict; the PI answers the brief, a critic checks it, and phase 2 ends", async () => {
    fake.setScenario(developStart({
      research_contract: [{ output: researchOut.contract({ runs: [...CORE, { name: "ablation", kind: "ablation", purpose: "Without the swap", tier: "extended" }] }), write: evalFiles() }],
      research_code: [build({ idea: 0.8 }, { idea: 0.8, ablation: 0.75 }), { output: researchOut.engineer([ablation]) }],
      research_advisor_development: told(),
      research_evidence: [{ output: researchOut.evidence([{ comparison: "Q1", status: "answered", experiments: ["I1"], runs: EXT_RUNS, text: "I1 beats the baseline on test" }]) }],
      research_evidence_check: [{ output: researchOut.evidenceCheck("agree") }],
      research_advisor_experiments_done: [{ output: researchOut.advisor.none("I1 holds on test.") }],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    expect(await run.run()).toBe("done");
    const s = run.state;
    const e = s.experiments[0]!;
    expect(d.asked.map(header).slice(5)).toEqual(["I1 development", "Batch B4", "Batch B5", "Next phase"]);
    expect(e).toMatchObject({ step: "done", verdict: { result: "supported", batch: "B4" }, testLooks: 2, extendedNote: null });
    expect(s.batches.map((b) => b.kind)).toEqual(["eval", "assets", "dev", "confirm", "extended"]);
    // The extended batch: the engineer's commands, from a saved copy of code/, on the test seeds; reviewed with what differs from v1.
    const ext = s.batches[4]!;
    expect(ext).toMatchObject({ by: "engineer-1", cwd: `${e.dir}/extended-B5` });
    expect(s.runs.filter((r) => r.batch === "B5" && r.kind !== "env").map((r) => [r.name, r.seed, r.state, r.metrics])).toEqual([["ablation", 1, "done", { acc: 0.75 }], ["ablation", 2, "done", { acc: 0.75 }]]);
    expect(fake.calls("research_code")[1]!.prompt).toContain("Build the protocol's extended runs (ablation) on the confirmed method, v1: its code ran in confirm-B4/");
    const review = fake.calls("research_run_review").at(-1)!.prompt;
    expect(review).toContain("B5: the extended runs on test");
    expect(review).toContain("## Files that differ from the confirmed method's code\n(none: the copy is v1's code)");
    // Their values sit beside the verdict's, marked as extended.
    const values = resultEntries(s, ["I1"]);
    expect(values["I1.ablation.acc.mean"]).toMatchObject({ value: "0.75", origin: { tier: "extended", split: "test", batches: ["B5"] } });
    expect(values["I1.idea.acc.mean"]).toMatchObject({ value: "0.8", origin: { tier: "core", batches: ["B4"] } });
    // The evidence: the PI's answer, agentduo's result, the critic's check; shown to the advisor, in EXPERIMENTS.md and at the gate.
    expect(s.evidence).toEqual([expect.objectContaining({
      version: 1, reason: "first", reassessed: ["Q1"], entries: [expect.objectContaining({ comparison: "Q1", status: "answered", result: "I1 supported" })],
      check: expect.objectContaining({ by: "critic-1", verdict: "agree" }),
    })]);
    expect(fake.calls("research_evidence")[0]!.prompt).toContain("Answer each of these comparisons of the brief:\n- Q1:");
    expect(fake.calls("research_advisor_experiments_done")[0]!.prompt).toContain("## The evidence for the brief's comparisons");
    const dossier = join(workspace, s.written!.dir);
    expect(readFileSync(join(dossier, "EXPERIMENTS.md"), "utf8")).toContain("## The evidence for the brief\n\nEvidence v1, by pi:\n- Q1 (");
    expect(readFileSync(join(dossier, "experiments", "ASSETS.md"), "utf8")).toContain("| A1 | dataset | pairs | 2024-01 / 2024-01 |");
    expect(d.asked.at(-1)!.questions[0]!.options[0]!.description).toContain("(answers Q1)");
  });

  it("names a core measurement the confirmation lacks; the evidence sends it to a follow-up asked and audited as a batch; its values fill the verdict, which is computed again, and only its comparison is assessed again", async () => {
    const memContract = researchOut.contract({ metrics: [
      { key: "acc", description: "Accuracy on the test pairs", better: "higher", reference: "scikit-learn 1.5.2 accuracy_score" },
      { key: "mem", description: "Peak memory in MB", better: "lower", reference: "tracemalloc" },
    ] });
    const pair = DEV_RUNS();
    fake.setScenario(developStart({
      research_contract: [{ output: memContract, write: evalFiles(0, '{"acc": 0.8, "mem": 50}') }],
      research_code: [
        build({ idea: 0.8 }, { idea: 0.8 }, { mem: { dev: { baseline: 90, idea: 50 }, test: { idea: 50 } } }),
        { output: researchOut.engineer(pair), write: { "code/scores.json": JSON.stringify({ dev: { baseline: 0.7, idea: 0.8 }, test: { baseline: 0.7, idea: 0.8 }, mem: { test: { baseline: 92, idea: 51 } } }) } },
      ],
      research_advisor_development: told(),
      research_evidence: [
        { output: researchOut.evidence([{ comparison: "Q1", status: "missing", experiments: ["I1"], missing: [{ experiment: "I1", run: "baseline", seeds: [1, 2], metric: "mem", why: "Q1 weighs memory too" }] }]) },
        { output: researchOut.evidence([{ comparison: "Q1", status: "answered", experiments: ["I1"], runs: FOLLOW_RUNS, text: "I1 beats the baseline and uses less memory" }]) },
      ],
      research_evidence_check: [{ output: researchOut.evidenceCheck("agree") }],
      research_advisor_experiments_done: [{ output: researchOut.advisor.none("I1 holds on test.") }],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }] });
    const run = researchRun({ decider: d });
    stopWhen(run, (e) => e.followup === "F1" && e.step === "confirm");
    expect(await run.run()).toBe("stopped");
    const before = run.state.experiments[0]!;
    expect(before).toMatchObject({
      missing: [{ run: "baseline", seed: 1, metric: "mem" }, { run: "baseline", seed: 2, metric: "mem" }],
      verdict: { result: "inconclusive", batch: "B4", reasons: expect.arrayContaining(["measurements missing: baseline seed 1: no mem; baseline seed 2: no mem"]) },
    });
    expect(run.state.followups).toEqual([expect.objectContaining({ id: "F1", idea: "I1", state: "open", evidence: 1, items: [expect.objectContaining({ run: "baseline", seeds: [1, 2], metric: "mem" })] })]);
    // Resumed, its work is queued once.
    const again = resumed(run, decider());
    expect(await again.run()).toBe("done");
    const s = again.state;
    const e = s.experiments[0]!;
    expect(s.followups).toEqual([expect.objectContaining({ id: "F1", state: "filled", batch: "B5" })]);
    expect(s.batches.map((b) => [b.id, b.kind, b.followup ?? null])).toEqual([["B1", "eval", null], ["B2", "assets", null], ["B3", "dev", null], ["B4", "confirm", null], ["B5", "confirm", "F1"]]);
    // The verdict from the complete set: the confirmation's accuracy, the follow-up's memory for the pair; the one before kept.
    expect(e).toMatchObject({ step: "done", followup: null, testLooks: 2, missing: [], verdict: { result: "supported", batch: "B4", fills: [{ batch: "B5", metrics: ["mem"] }] } });
    expect(e.verdicts).toEqual([expect.objectContaining({ result: "inconclusive", batch: "B4" })]);
    expect(resultEntries(s, ["I1"])["I1.baseline.mem.mean"]).toMatchObject({ value: "92", origin: { tier: "core", batches: ["B4", "B5"] } });
    expect(fake.calls("research_code")[1]!.prompt).toContain("Measure what F1 names, which the confirmation of v1 lacks:\n- baseline, seed(s) 1, 2: mem (Q1 weighs memory too)");
    expect(fake.calls("research_run_review").at(-1)!.prompt).toContain("Audit the follow-up F1");
    // Only the comparison the follow-up served is assessed again, and checked again.
    expect(s.evidence!.map((v) => [v.version, v.reason, v.reassessed, v.entries[0]!.status])).toEqual([[1, "first", ["Q1"], "missing"], [2, "followup", ["Q1"], "answered"]]);
    expect(fake.calls("research_evidence")[1]!.prompt).toContain("Follow-ups ended since your last version: assess again each of these comparisons");
    expect(fake.calls("research_evidence_check")).toHaveLength(2);
  });

  it("closes a follow-up you skip: the verdict before it stays, and the comparison must be left open", async () => {
    const memContract = researchOut.contract({ metrics: [
      { key: "acc", description: "Accuracy on the test pairs", better: "higher", reference: "scikit-learn 1.5.2 accuracy_score" },
      { key: "mem", description: "Peak memory in MB", better: "lower", reference: "tracemalloc" },
    ] });
    fake.setScenario(developStart({
      research_contract: [{ output: memContract, write: evalFiles(0, '{"acc": 0.8, "mem": 50}') }],
      research_code: [build({ idea: 0.8 }, { idea: 0.8 }, { mem: { dev: { baseline: 90, idea: 50 }, test: { idea: 50 } } }), { output: researchOut.engineer(DEV_RUNS()) }],
      research_advisor_development: told(),
      research_evidence: [
        { output: researchOut.evidence([{ comparison: "Q1", status: "missing", experiments: ["I1"], missing: [{ experiment: "I1", run: "baseline", seeds: [1, 2], metric: "mem", why: "Q1 weighs memory too" }] }]) },
        { output: researchOut.evidence([{ comparison: "Q1", status: "missing", experiments: ["I1"], missing: [{ experiment: "I1", run: "baseline", seeds: [1, 2], metric: "mem", why: "still" }] }]) },
        { output: researchOut.evidence([{ comparison: "Q1", status: "open", experiments: ["I1"], text: "Memory was not measured for the baseline: Q1 stays open" }]) },
      ],
      research_evidence_check: [{ output: researchOut.evidenceCheck("agree") }],
      research_advisor_experiments_done: [{ output: researchOut.advisor.none("Q1 stays open.") }],
    }));
    const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], "Batch B5": [{ option: [2] }] });
    const run = researchRun({ decider: d });
    expect(await run.run()).toBe("done");
    const s = run.state;
    expect(d.asked.find((r) => header(r) === "Batch B5")!.questions[0]!.options.map((o) => o.id)).toEqual(["local", "back", "skip"]);
    expect(s.followups).toEqual([expect.objectContaining({ id: "F1", state: "closed", outcome: "you skipped B5" })]);
    expect(s.experiments[0]).toMatchObject({ step: "done", ended: null, verdict: { result: "inconclusive", batch: "B4" } });
    // The PI may not ask for it again: the comparison is left open.
    expect(fake.calls("research_evidence")[2]!.prompt).toContain("F1 tried and was closed (you skipped B5): mark Q1 open, saying what stays unanswered");
    expect(s.evidence!.at(-1)!.entries[0]).toMatchObject({ status: "open" });
  });
});

describe("the research limits", () => {
  it("sets no hours limit on runs by default, and asks after three rounds without a meaningful gain", () => {
    expect(RESEARCH_DEFAULTS.limits).toMatchObject({ max_compute_hours: null, dev_patience: 3 });
    const errors = (limits: Partial<ResearchLimits>) => researchConfigErrors({ ...RESEARCH_DEFAULTS, limits: { ...RESEARCH_DEFAULTS.limits, ...limits } }, testConfig(fake).team.levels);
    expect(errors({})).toEqual([]);
    expect(errors({ max_compute_hours: 12 })).toEqual([]);
    expect(errors({ max_compute_hours: 0 })).toEqual(["research.limits.max_compute_hours must be a positive integer, or null (no limit)"]);
    expect(errors({ dev_patience: 0 })).toEqual(["research.limits.dev_patience must be a positive integer"]);
  });
});
