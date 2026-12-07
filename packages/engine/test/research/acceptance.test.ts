// The develop flow's end-to-end acceptance (2026-12-07-agentduo-research-develop-confirm-design.md, "Tests"): a brief
// asking whether a streaming predictor's memory can be reduced while its quality is kept, a small deterministic stream
// with separate dev and test samples, a baseline of known quality and peak memory, and fake agents driving real run and
// evaluator subprocesses from the brief to the abstract. The same development history meets two test streams: on one
// the method's trade-off holds, on the other it fails, and the paper says which, from the confirmation's core results.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventBus, type ClarificationDecider, type DuoEvent } from "../../src/events.js";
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

const options = () => ({ bus, env: { ...process.env, ...userDataEnv(join(t.path, "data")) }, fetch: recorded, sleep: async () => undefined, pollMs: 20, remotePollMs: 20, latexmk: () => false });

function researchRun(d: ClarificationDecider) {
  const cfg = testConfig(fake, { gates: [] });
  cfg.research.max_parallel = 1;
  cfg.research.limits.dev_patience = 1;
  return ResearchRun.create({ runsDir: join(workspace, ".agentduo", "runs"), request: "Can a streaming predictor keep less in memory?", cfg, workspace, decider: d, ...options() });
}

const resumed = (run: ResearchRun, d: ClarificationDecider) => ResearchRun.resume({ runsDir: join(workspace, ".agentduo", "runs"), id: run.id, workspace, decider: d, ...options() });

/** The stream: a slow trend with noise that alternates (dev, and test A), or flips every four values (test B). */
const STREAM = (kind: "alternating" | "blocks", offset: number) => `Array.from({ length: 40 }, (_, t) => +(${offset} + t * 0.1 + ` +
  `(${kind === "alternating" ? "t % 2" : "Math.floor(t / 4) % 2"} ? 1.2 : -1.2)).toFixed(2))`;

/** The engineer's asset script: the dev and test samples into ../data, and what it found into assets.json. */
const ASSETS = (test: "alternating" | "blocks") => `import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const [, , out] = process.argv;
mkdirSync("../data", { recursive: true });
writeFileSync("../data/dev.json", JSON.stringify(${STREAM("alternating", 0)}));
writeFileSync("../data/test.json", JSON.stringify(${STREAM(test, 5)}));
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
mkdirSync(out, { recursive: true });
writeFileSync(out + "/assets.json", JSON.stringify({ assets: [
  { name: "stream", version: "1", files: [{ path: "data/dev.json", sha256: sha("../data/dev.json") }, { path: "data/test.json", sha256: sha("../data/test.json") }],
    checks: [{ check: "40 values in each split", passed: true, detail: "40 and 40" }] },
  { name: "baseline", version: "1", files: [], checks: [{ check: "keeps 8 values", passed: true, detail: "peak 8" }] },
] }));
`;

/**
 * The engineer's run.mjs: predicts each next value as the mean of the values it keeps (the baseline the last 8, the
 * method `keep`: all of them in v1), logs what it retains, and writes its predictions and its peak memory.
 */
const RUN = (keep: number | null) => `import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const [, , name, seed, split, out] = process.argv;
const KEEP = { baseline: 8, idea: ${keep} };
const xs = JSON.parse(readFileSync("../data/" + split + ".json", "utf8"));
let state = [];
let peak = 0;
const pairs = [];
xs.forEach((x, t) => {
  if (state.length) pairs.push({ pred: state.reduce((a, b) => a + b, 0) / state.length, actual: x });
  state.push(x);
  if (KEEP[name] !== null && state.length > KEEP[name]) state = state.slice(-KEEP[name]);
  peak = Math.max(peak, state.length);
  if (t % 10 === 9) console.error("step " + (t + 1) + ": retained state " + state.length + " values");
});
mkdirSync(out, { recursive: true });
writeFileSync(out + "/predictions.json", JSON.stringify(pairs));
writeFileSync(out + "/memory.json", JSON.stringify({ peak }));
`;

/** The PI's evaluator: quality is the share of predictions within 1 of the value; mem the peak values retained. */
const SCORE = `import { readFileSync, writeFileSync } from "node:fs";
const [, , outputs, metrics] = process.argv;
const pairs = JSON.parse(readFileSync(outputs + "/predictions.json", "utf8"));
const { peak } = JSON.parse(readFileSync(outputs + "/memory.json", "utf8"));
const hits = pairs.filter((p) => Math.abs(p.actual - p.pred) <= 1).length;
writeFileSync(metrics, JSON.stringify({ quality: Math.round((hits / pairs.length) * 10000) / 10000, mem: peak }));
`;
const evalFiles = {
  "eval/score.mjs": SCORE, "eval/sample/predictions.json": '[{"pred": 1, "actual": 1.5}]', "eval/sample/memory.json": '{"peak": 4}',
  "eval/wrong/predictions.json": '[{"pred": 0, "actual": 9}]', "eval/wrong/memory.json": '{"peak": 99}',
};

const brief = researchOut.advisor.brief({
  title: "Memory of a streaming predictor", question: "Can the memory a streaming predictor retains be reduced while its quality is kept?",
  contribution: "A predictor that keeps less state at the same quality",
  comparisons: [{ id: "Q1", question: "Does the method retain less at its peak than the window-of-8 baseline, at the same quality?", evidence: "Peak memory and quality of both on the same test stream" }],
});

const contract = researchOut.contract({
  metrics: [
    { key: "quality", description: "Share of next values predicted within 1", better: "higher", reference: "the PI's evaluator, eval/score.mjs" },
    { key: "mem", description: "Peak values retained", better: "lower", reference: "the PI's evaluator, eval/score.mjs" },
  ],
  comparisons: [{ brief: "Q1", runs: ["idea", "baseline"], metrics: ["mem", "quality"], how: "Peak memory and quality of the method against the baseline, on the same stream" }],
  datasets: [{ name: "stream", source: "the asset script", version: "1", license: "CC0", needs: "40 values in each split", dev: ["data/dev.json"], test: ["data/test.json"] }],
  baselines: [{ run: "baseline", source: "a window of the last 8 values", version: "1", reproduces: null }],
  primary: { metric: "mem", across: "one stream", min_gain: 1 }, dev_seeds: [1, 2], seeds: 1,
  supports: [
    { of: "idea", metric: "mem", op: "<", value: null, vs: "baseline", margin: 0 },
    { of: "idea", metric: "quality", op: ">=", value: null, vs: "baseline", margin: -0.05 },
  ],
  refutes: [{ of: "idea", metric: "quality", op: "<", value: null, vs: "baseline", margin: -0.05 }],
});

const RUNS = ["baseline", "idea"].map((name) => ({ name, kind: name, purpose: name === "idea" ? "The method" : "A window of 8", command: `node run.mjs ${name} {seed} {split} {out}`, seed: null, subset: false, minutes: 1 }));
const version = (keep: number | null) => ({ output: researchOut.engineer(RUNS), write: { "code/run.mjs": RUN(keep) } });
/** v1's idea run on dev: its log shows the retained state growing (the PI cites it). */
const V1_LOG = "runs/R6/stderr.log";

function scenario(test: "alternating" | "blocks", paper: Record<string, unknown>) {
  return plansStart({
    research_advisor_conversation: [{ output: brief }],
    research_advisor_run_setup: [{ output: researchOut.advisor.runSetup(["I1"]) }],
    research_contract: [{ output: contract, write: evalFiles }],
    research_contract_check: [{ output: researchOut.contractCheck("pass") }],
    research_assets: [{ output: researchOut.assets(undefined, { assets: [
      { name: "stream", kind: "dataset", source: "generated by code/assets.mjs", version: "1", homemade: true, checks: "40 values in each split" },
      { name: "baseline", kind: "baseline", source: "a window of the last 8 values, in code/run.mjs", version: "1", homemade: true, checks: "keeps 8 values" },
    ] }), write: { "code/assets.mjs": ASSETS(test) } }],
    research_run_review: [{ output: researchOut.runReview("good") }],
    research_code: [version(null), version(4), version(1)],
    research_dev: [
      { output: researchOut.devProposal("v2", { observation: "The retained state grows with the stream: 40 values by the end", evidence: `${V1_LOG}:4`, change: "Discard all but the last 4 values" }) },
      { output: researchOut.devProposal("v3", { observation: "v2 keeps 4 values at the baseline's quality", evidence: "code/run.mjs:3", change: "Keep the last value only" }) },
    ],
    research_advisor_development: [{ output: researchOut.advisor.none("Development stopped; DEVELOPMENT.md has every round.") }],
    research_evidence: [{ output: researchOut.evidence([{ comparison: "Q1", status: "answered", experiments: ["I1"], runs: ["R19", "R20"], text: "The confirmation on test settles it" }]) }],
    research_evidence_check: [{ output: researchOut.evidenceCheck("agree") }],
    research_advisor_experiments_done: [{ output: researchOut.advisor.none("The confirmation is in.") }],
    research_advisor_paper_setup: [{ output: researchOut.advisor.paperSetup() }],
    research_paper: [{ output: researchOut.paper(paper) }],
    research_paper_review: [{ output: researchOut.paperReview(8, { issues: [] }) }],
    research_advisor_paper_done: [{ output: researchOut.advisor.none("The paper is written.") }],
  });
}

const header = (r: { questions: Array<{ header: string }> }) => r.questions[0]!.header;

/** Develops v1 (all values), v2 (4: the dev target met, More rounds), v3 (1: worse), confirms v2 at the stall; stops before the confirmation. */
async function develop(test: "alternating" | "blocks", paper: Record<string, unknown>) {
  fake.setScenario(scenario(test, paper));
  const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], "I1 development": [{ option: [1] }, { option: [0] }] });
  const run = researchRun(d);
  bus.on((ev) => {
    if (ev.type === "research.progress" && run.state.experiments[0]?.step === "confirm") run.stop();
  });
  expect(await run.run()).toBe("stopped");
  return { run, d };
}

/** Resumed (code/ holds v3 by now), the confirmation, the evidence, the gate to the paper (I1), and the paper. */
async function confirmAndWrite(run: ResearchRun) {
  const d = decider({ "Next phase": [{ option: [0] }] });
  const again = resumed(run, d);
  expect(await again.run()).toBe("done");
  return { s: again.state, d };
}

const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");
const results = (s: ResearchRun["state"]) => readFileSync(join(workspace, s.written!.dir, "paper", "results.tex"), "utf8");

describe("from the brief to the abstract, develop then confirm", () => {
  it("selects v2 on dev, confirms it on untouched test data from its saved copy, and the abstract reports its lower peak memory at the same quality", async () => {
    const abstract = "The method retains \\res{I1.idea.mem.mean} values at its peak against \\res{I1.baseline.mem.mean} for the baseline, at a quality of " +
      "\\res{I1.idea.quality.mean} against \\res{I1.baseline.quality.mean} on the test stream \\ev{Q1}.";
    const { run, d } = await develop("alternating", {
      title: "Keeping four values is enough", abstract,
      sections: [
        { kind: "introduction", title: "Introduction", latex: "Streaming predictors keep state." },
        { kind: "results", title: "Results", latex: `${abstract} The method was chosen on dev at \\res{dev:I1.v2.idea.mem} values \\ev{R6}.` },
        { kind: "conclusion", title: "Conclusion", latex: "The hypothesis is \\res{I1.verdict} on test \\ev{Q1}." },
      ],
    });
    const e0 = run.state.experiments[0]!;
    // Development: v1 lost (it kept the whole stream), v2 met the dev target (More rounds), v3 lost quality; v2 stayed selected.
    expect(e0.rounds!.map((r) => [r.version, r.cls, r.improved, r.values])).toEqual([
      ["v1", 1, true, { baseline: { quality: 0.4615, mem: 8 }, idea: { quality: 0.4615, mem: 40 } }],
      ["v2", 2, true, { baseline: { quality: 0.4615, mem: 8 }, idea: { quality: 0.4615, mem: 4 } }],
      ["v3", 1, false, { baseline: { quality: 0.4615, mem: 8 }, idea: { quality: 0, mem: 1 } }],
    ]);
    expect(e0).toMatchObject({ step: "confirm", method: { version: "v2", round: 2 } });
    expect(d.asked.map(header).slice(5, 7)).toEqual(["I1 development", "I1 development"]);
    expect(readFileSync(join(workspace, e0.dir, V1_LOG), "utf8")).toContain("step 40: retained state 40 values");
    // Development never read test.
    expect(run.state.runs.filter((r) => r.kind === "baseline" || r.kind === "idea").map((r) => r.command).every((c) => c.includes(" dev "))).toBe(true);

    const { s } = await confirmAndWrite(run);
    const e = s.experiments[0]!;
    const dir = join(workspace, e.dir);
    const b = s.batches.find((x) => x.kind === "confirm")!;
    // The confirmation ran v2's saved copy (code/ holds v3 by now), on the test data as frozen.
    expect(readFileSync(join(workspace, b.cwd!, "run.mjs"), "utf8")).toContain("idea: 4 }");
    expect(readFileSync(join(dir, "code", "run.mjs"), "utf8")).toContain("idea: 1 }");
    expect(e.frozen!.sums).toContainEqual({ path: "data/test.json", sha256: sha(join(dir, "data", "test.json")) });
    expect(s.runs.find((r) => r.id === b.filesRun)).toMatchObject({ state: "done" });
    expect(s.runs.filter((r) => r.batch === b.id && r.kind !== "env").map((r) => [r.id, r.name, r.metrics])).toEqual([
      ["R19", "baseline", { quality: 0.4615, mem: 8 }], ["R20", "idea", { quality: 0.4615, mem: 4 }],
    ]);
    expect(e).toMatchObject({ step: "done", testLooks: 1, verdict: { result: "supported", batch: b.id } });
    // The abstract states the confirmation's numbers (core, on test), grounded in the comparison it answers.
    const paper = s.paper!.versions[0]!;
    expect(paper.abstract).toBe(abstract);
    const tex = results(s);
    expect(tex).toContain("res@I1.idea.mem.mean\\endcsname{4}");
    expect(tex).toContain("res@I1.baseline.mem.mean\\endcsname{8}");
    expect(tex).toContain("res@I1.idea.quality.mean\\endcsname{0.4615}");
    expect(tex).toContain("res@I1.verdict\\endcsname{supported}");
    expect(resultEntries(s, ["I1"])["I1.idea.mem.mean"]!.origin).toMatchObject({ tier: "core", split: "test", method: "v2", batches: [b.id], runs: ["R20"] });
    expect(s.phase).toBe("DONE");
  }, 60_000);

  it("on a test stream where v2's quality falls, reports that the proposed trade-off failed, citing both measurements", async () => {
    const abstract = "The proposed trade-off failed on test: the method's quality fell to \\res{I1.idea.quality.mean} against \\res{I1.baseline.quality.mean} " +
      "for the baseline \\ev{Q1}, although it retained \\res{I1.idea.mem.mean} values at its peak against \\res{I1.baseline.mem.mean} \\ev{Q1}.";
    const { run } = await develop("blocks", {
      title: "Keeping four values loses quality on test", abstract,
      sections: [
        { kind: "results", title: "Results", latex: `${abstract} On dev it had matched the baseline at \\res{dev:I1.v2.idea.quality} \\ev{R6}.` },
        { kind: "conclusion", title: "Conclusion", latex: "The hypothesis is \\res{I1.verdict} on test \\ev{Q1}." },
      ],
    });
    // The same development history.
    expect(run.state.experiments[0]!.rounds!.map((r) => [r.version, r.cls])).toEqual([["v1", 1], ["v2", 2], ["v3", 1]]);
    const { s } = await confirmAndWrite(run);
    const e = s.experiments[0]!;
    expect(s.runs.filter((r) => r.batch === e.verdict!.batch && r.kind !== "env").map((r) => [r.name, r.metrics])).toEqual([
      ["baseline", { quality: 0.4872, mem: 8 }], ["idea", { quality: 0.4103, mem: 4 }],
    ]);
    expect(e.verdict).toMatchObject({ result: "refuted" });
    expect(s.evidence!.at(-1)!.entries[0]).toMatchObject({ comparison: "Q1", status: "answered", result: "I1 refuted" });
    expect(s.paper!.versions[0]!.abstract).toBe(abstract);
    const tex = results(s);
    expect(tex).toContain("res@I1.idea.quality.mean\\endcsname{0.4103}");
    expect(tex).toContain("res@I1.baseline.quality.mean\\endcsname{0.4872}");
    expect(tex).toContain("res@I1.verdict\\endcsname{refuted}");
    expect(s.phase).toBe("DONE");
  }, 60_000);
});
