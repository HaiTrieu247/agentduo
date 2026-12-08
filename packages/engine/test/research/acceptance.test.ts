// The develop flow's end-to-end acceptance (2026-12-07-agentduo-research-develop-confirm-design.md, "Tests"): a brief
// asking whether a streaming predictor's memory can be reduced while its quality is kept, a small deterministic stream
// with separate dev and test samples, a baseline of known quality and peak memory, and fake agents driving real run and
// evaluator subprocesses from the brief to the abstract. The same development history meets two test streams: on one
// the method's trade-off holds, on the other it fails, and the paper says which, from the confirmation's core results.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EventBus, type ClarificationDecider } from "../../src/events.js";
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
let bus: EventBus;

beforeEach(() => {
  t = tempDir();
  fake = new FakeClis(t.path).install();
  workspace = join(t.path, "study");
  mkdirSync(workspace);
  bus = new EventBus();
});
afterEach(() => {
  fake.restore();
  t.cleanup();
});

const options = () => ({ bus, env: { ...process.env, ...userDataEnv(join(t.path, "data")) }, fetch: recorded, sleep: async () => undefined, pollMs: 20, remotePollMs: 20, latexmk: () => false });

function researchRun(d: ClarificationDecider, reviewers = false) {
  const cfg = testConfig(fake, { gates: [] });
  cfg.research.max_parallel = 1;
  cfg.research.limits.dev_patience = 1;
  if (reviewers) cfg.research.members.push({ role: "reviewer", level: "senior", cli: "codex" }, { role: "reviewer", level: "senior", cli: "claude" });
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

function scenario(test: "alternating" | "blocks", paper: Record<string, unknown>, over: Record<string, unknown[]> = {}) {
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
    ...over,
  });
}

const header = (r: { questions: Array<{ header: string }> }) => r.questions[0]!.header;

/** Develops v1 (all values), v2 (4: the dev target met, More rounds), v3 (1: worse), confirms v2 at the stall; stops before the confirmation. */
async function develop(test: "alternating" | "blocks", paper: Record<string, unknown>, o: { reviewers?: boolean; over?: Record<string, unknown[]> } = {}) {
  fake.setScenario(scenario(test, paper, o.over));
  const d = decider({ Ideas: [{ option: [0] }], "Next phase": [{ option: [0] }], "I1 development": [{ option: [1] }, { option: [0] }] });
  const run = researchRun(d, o.reviewers);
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
  return again.state;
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

    const s = await confirmAndWrite(run);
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
    const s = await confirmAndWrite(run);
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

describe("after the simulated review: a correction of the confirmed code", () => {
  const abstract = "The method retains \\res{I1.idea.mem.mean} values at its peak against \\res{I1.baseline.mem.mean} for the baseline, at a quality of " +
    "\\res{I1.idea.quality.mean} against \\res{I1.baseline.quality.mean} on the test stream \\ev{Q1}.";
  const sections = [
    { kind: "introduction", title: "Introduction", latex: "Streaming predictors keep state." },
    { kind: "results", title: "Results", latex: `${abstract} The method was chosen on dev at \\res{dev:I1.v2.idea.mem} values \\ev{R6}.` },
    { kind: "conclusion", title: "Conclusion", latex: "The hypothesis is \\res{I1.verdict} on test \\ev{Q1}." },
  ];
  const paper = { title: "Keeping four values is enough", abstract, sections };
  /** The rewrite: the same paper, the correction stated (its deviation and exposure), and RC1 answered. */
  const rewrite = { ...paper, sections: [...sections, { kind: "limitations", title: "Limitations", latex:
    "The scoring code was corrected after its test results were seen, so the corrected confirmation on the same test stream is exploratory \\ev{D1, X1}." }],
    answers: [{ issue: "RC1", answer: "The corrected confirmation is reported as exploratory" }] };
  /** Two readers, the chair, the response and final readings as in the panel's tests; the critic asks for I1's code to be corrected (RC1). */
  const panel = {
    research_advisor_paper_setup: [{ output: researchOut.advisor.paperSetup() }],
    research_paper: [{ output: researchOut.paper(paper) }, { output: researchOut.paper(rewrite) }],
    research_reader: [{ output: researchOut.reader() }],
    research_chair_note: [{ output: researchOut.chairNote(["RC1"]) }],
    research_author_response: [{ output: researchOut.authorResponse([["RC1", "error", null], ["RC2", "pointer", "Section Results"], ["RC3", "future_work", null], ["RC4", "clarification", null]]) }],
    "research_reader_final:reviewer-1": [{ output: researchOut.readerFinal([["RC1", "open"], ["RC2", "resolved"]]) }],
    "research_reader_final:reviewer-2": [{ output: researchOut.readerFinal([["RC3", "open"], ["RC4", "resolved"]]) }],
    research_meta_review: [{ output: researchOut.metaReview({ decisive: ["RC1"] }) }],
    research_review_triage: [{ output: researchOut.triage([["RC1", "action", "w1"], ["RC2", "settled", null], ["RC3", "declined", null], ["RC4", "settled", null]], [researchOut.codeWork("w1")]) }],
    research_advisor_review_in: [{ output: researchOut.advisor.none("The reviewers found a fault in I1's scoring.") }],
    // The correction: the engineer adds a file to code/ (which holds v2 again, restored), and proposes the confirmation once more.
    research_code: [version(null), version(4), version(1), { output: researchOut.engineer(RUNS), write: { "code/NOTE.md": "The scoring was corrected." } }],
    research_revision_review: [{ output: researchOut.revisionReview(9) }],
    // Your words with the correction go to the advisor, who answers them.
    research_advisor_conversation: [{ output: brief }, { output: researchOut.advisor.none("Đã ghi nhận: chỉ sửa phần chấm điểm.") }],
  };

  it("is a deviation only you allow: from the method as evaluated, confirmed again on the same test data, exploratory, the comparison left unanswered", async () => {
    const { run } = await develop("alternating", paper, { reviewers: true, over: panel });
    const d = decider({ "Next phase": [{ option: [0] }], Correction: [{ option: 0, text: "Fix only the scoring" }] });
    const again = resumed(run, d);
    expect(await again.run()).toBe("done");
    const s = again.state;
    const e = s.experiments[0]!;
    const [first, second] = s.batches.filter((b) => b.kind === "confirm");
    expect(d.asked.map(header).slice(-3)).toEqual(["Revision", "Correction", `Batch ${second!.id}`]);
    expect(d.asked.at(-2)!.questions[0]!.question).toContain("I1's confirmation on test was seen (1 look(s) at test), so correcting its code now is a deviation: it starts from the method as evaluated (v2)");
    expect(s.decisions.find((x) => x.kind === "deviation")).toMatchObject({ text: "allowed the correction of I1's code after its test results (W1, a deviation): Fix only the scoring" });
    // The repair started from v2's saved copy: code/ held v3 (keep 1) before it.
    const dir = join(workspace, e.dir);
    expect(readFileSync(join(dir, "code", "run.mjs"), "utf8")).toContain("idea: 4 }");
    expect(readFileSync(join(dir, "code", "NOTE.md"), "utf8")).toBe("The scoring was corrected.");
    expect(fake.calls("research_code").at(-1)!.prompt).toContain("## What the user said, allowing the deviation\nFix only the scoring");
    // The audited verdict, its method and protocol kept on record; the deviation and its exposure; the new verdict exploratory.
    expect(e.reopens).toEqual([expect.objectContaining({ work: "W1", verdict: expect.objectContaining({ result: "supported", batch: first!.id }), method: expect.objectContaining({ version: "v2" }), contract: 1 })]);
    expect(e.verdicts).toEqual([expect.objectContaining({ batch: first!.id })]);
    expect(s.deviations).toEqual([expect.objectContaining({ id: "D1", idea: "I1", text: expect.stringContaining(`as the user allowed ("Fix only the scoring"): files changed from v2: NOTE.md; the verdict before it: supported (${first!.id}); ${second!.id} runs it`) })]);
    expect(s.exposures).toEqual([expect.objectContaining({ id: "X1", idea: "I1", by: "the deviation you allowed (D1)", files: [expect.objectContaining({ path: "data/test.json" })] })]);
    expect(e).toMatchObject({ step: "done", testLooks: 2, verdict: { result: "supported", batch: second!.id, exploratory: expect.stringContaining("X1") } });
    const w = (s.paper!.rebuttal!.triage as { work: Array<{ outcome: string | null }> }).work[0]!;
    expect(w.outcome).toMatch(new RegExp(`^corrected: I1's code was corrected after the review \\(D1\\); its verdict now supported \\(${second!.id}\\), exploratory \\(.+\\); before: supported \\(${first!.id}\\), kept on record$`));
    // The rewrite is told the comparison stays unanswered, and states the deviation and the exposure.
    const pi = fake.calls("research_paper")[1]!.prompt;
    expect(pi).toContain("I1's verdict is exploratory");
    expect(s.paper!.rebuttal).toMatchObject({ step: "done", exported: 2 });
    expect(readFileSync(join(workspace, s.written!.dir, "EXPERIMENTS.md"), "utf8")).toContain("Reopened after the simulated review (W1, for RC1) to correct its code; before: supported");
    expect(readFileSync(join(workspace, s.written!.dir, "REPORT.md"), "utf8")).toContain("| I1 | supported (exploratory) |");
  }, 120_000);

  it("sent back, the correction goes to its engineer again with your words: one deviation, for the batch that ran", async () => {
    const over = { ...panel, research_code: [...panel.research_code, { output: researchOut.engineer(RUNS), write: { "code/NOTE.md": "Only the scoring was corrected." } }] };
    const { run } = await develop("alternating", paper, { reviewers: true, over });
    const d = decider({
      "Next phase": [{ option: [0] }], Correction: [{ option: 0, text: "Fix only the scoring" }],
      "Batch B7": [{ option: -2, text: "Say in NOTE.md that only the scoring changed" }],
    });
    const again = resumed(run, d);
    expect(await again.run()).toBe("done");
    const s = again.state;
    const e = s.experiments[0]!;
    expect(d.asked.map(header).slice(-4)).toEqual(["Revision", "Correction", "Batch B7", "Batch B8"]);
    expect(s.batches.filter((b) => b.kind === "confirm").slice(-2).map((b) => [b.id, b.decision])).toEqual([["B7", "skip"], ["B8", "local"]]);
    const fix = fake.calls("research_code").at(-1)!.prompt;
    expect(fix).toContain("## The user sent the last batch back\nSay in NOTE.md that only the scoring changed");
    expect(fix).toContain("## What the user said, allowing the deviation\nFix only the scoring");
    expect(readFileSync(join(workspace, e.dir, "code", "NOTE.md"), "utf8")).toBe("Only the scoring was corrected.");
    // B7 never ran: the deviation and its exposure are B8's, once.
    expect(s.deviations).toEqual([expect.objectContaining({ id: "D1", idea: "I1", text: expect.stringContaining("files changed from v2: NOTE.md; the verdict before it: supported") })]);
    expect(s.deviations[0]!.text).toMatch(/; B8 runs it$/);
    expect(s.exposures).toEqual([expect.objectContaining({ id: "X1", by: "the deviation you allowed (D1)" })]);
    expect(e).toMatchObject({ step: "done", testLooks: 2, deviating: null, verdict: { result: "supported", batch: "B8", exploratory: expect.stringContaining("X1") } });
    expect((s.paper!.rebuttal!.triage as { work: Array<{ outcome: string | null }> }).work[0]!.outcome).toMatch(/^corrected: I1's code was corrected after the review \(D1\); its verdict now supported \(B8\), exploratory/);
  }, 120_000);
});

describe("after the simulated review: an experiment a reviewer asked for", () => {
  const abstract = "The method retains \\res{I1.idea.mem.mean} values at its peak against \\res{I1.baseline.mem.mean} for the baseline, at a quality of " +
    "\\res{I1.idea.quality.mean} against \\res{I1.baseline.quality.mean} on the test stream \\ev{Q1}.";
  const sections = [
    { kind: "results", title: "Results", latex: `${abstract} The method was chosen on dev at \\res{dev:I1.v2.idea.mem} values \\ev{R6}.` },
    { kind: "conclusion", title: "Conclusion", latex: "The hypothesis is \\res{I1.verdict} on test \\ev{Q1}." },
  ];
  const paper = { title: "Keeping four values is enough", abstract, sections };
  const rewrite = { ...paper, sections: [...sections, { kind: "discussion", title: "After the review", latex:
    "The experiment the reviewers asked for came after they had seen these results, and its method keeps \\res{I1-RC1.idea.mem.mean} values \\ev{X1}." }],
    answers: [{ issue: "RC1", answer: "Added the comparison the reviewer asked for" }] };
  /** I1-RC1's contract maps the reviewers' comparison (RC1); its assets write the test stream `test` (I1's, or fresh data). */
  const panel = (test: "alternating" | "blocks") => ({
    research_advisor_paper_setup: [{ output: researchOut.advisor.paperSetup() }],
    research_paper: [{ output: researchOut.paper(paper) }, { output: researchOut.paper(rewrite) }],
    research_reader: [{ output: researchOut.reader() }],
    research_chair_note: [{ output: researchOut.chairNote(["RC1"]) }],
    research_author_response: [{ output: researchOut.authorResponse([["RC1", "future_work", null], ["RC2", "pointer", "Section Results"], ["RC3", "future_work", null], ["RC4", "clarification", null]]) }],
    "research_reader_final:reviewer-1": [{ output: researchOut.readerFinal([["RC1", "open"], ["RC2", "resolved"]]) }],
    "research_reader_final:reviewer-2": [{ output: researchOut.readerFinal([["RC3", "open"], ["RC4", "resolved"]]) }],
    research_meta_review: [{ output: researchOut.metaReview({ decisive: ["RC1"] }) }],
    research_review_triage: [{ output: researchOut.triage([["RC1", "action", "w1"], ["RC2", "settled", null], ["RC3", "declined", null], ["RC4", "settled", null]], [researchOut.experimentWork("w1")]) }],
    research_advisor_review_in: [{ output: researchOut.advisor.none("A reviewer asks for one more comparison.") }],
    research_contract: [{ output: contract, write: evalFiles }, { output: { ...contract, contract: { ...contract.contract, comparisons: [{ ...contract.contract.comparisons[0]!, brief: "RC1" }] } }, write: evalFiles }],
    research_assets: [0, 1].map((i) => ({ output: researchOut.assets(undefined, { assets: [
      { name: "stream", kind: "dataset", source: "generated by code/assets.mjs", version: "1", homemade: true, checks: "40 values in each split" },
      { name: "baseline", kind: "baseline", source: "a window of the last 8 values, in code/run.mjs", version: "1", homemade: true, checks: "keeps 8 values" },
    ] }), write: { "code/assets.mjs": ASSETS(i ? test : "alternating") } })),
    research_code: [version(null), version(4), version(1), version(4)],
    research_revision_review: [{ output: researchOut.revisionReview(9) }],
  });

  it.each([["alternating", true], ["blocks", false]] as const)("goes through the develop flow on I1's plan; on test data %s it is exploratory: %s", async (test, exploratory) => {
    const { run } = await develop("alternating", paper, { reviewers: true, over: panel(test) });
    const again = resumed(run, decider({ "Next phase": [{ option: [0] }] }));
    expect(await again.run()).toBe("done");
    const s = again.state;
    const added = s.experiments.find((e) => e.idea === "I1-RC1")!;
    expect(added).toMatchObject({ flow: "develop", step: "done", review: { parent: "I1", work: "W1", feedback: ["RC1"] }, method: { version: "v1" }, testLooks: 1 });
    expect(added.contracts[0]!.comparisons).toEqual([expect.objectContaining({ brief: "RC1" })]);
    // Its batches: its own evaluator check, assets, development on dev (two seeds) and the confirmation on test (one), in its own folder.
    expect(s.batches.filter((b) => b.idea === "I1-RC1").map((b) => b.kind)).toEqual(["eval", "assets", "dev", "confirm"]);
    expect(s.runs.filter((r) => r.idea === "I1-RC1" && (r.kind === "idea" || r.kind === "baseline")).map((r) => r.split)).toEqual(["dev", "dev", "dev", "dev", "test", "test"]);
    // The request came from I1's results on its test data: an exposure of those files, which makes a confirmation on them exploratory.
    const i1 = s.experiments[0]!;
    expect(s.exposures).toEqual([expect.objectContaining({ id: "X1", idea: "I1-RC1", files: i1.frozen!.sums!.filter((f) => f.path === "data/test.json") })]);
    const same = added.frozen!.sums!.find((f) => f.path === "data/test.json")!.sha256 === i1.frozen!.sums!.find((f) => f.path === "data/test.json")!.sha256;
    expect(same).toBe(exploratory);
    expect(!!added.verdict!.exploratory).toBe(exploratory);
    // I1's stream again: the same result as I1's; a fresh one, where keeping four values loses quality: refuted.
    expect(added.verdict!.result).toBe(exploratory ? "supported" : "refuted");
    const report = readFileSync(join(workspace, s.written!.dir, "REPORT.md"), "utf8");
    expect(report).toContain(`| I1-RC1 | ${exploratory ? "supported (exploratory)" : "refuted"} |`);
    expect(report).toContain("| I1 | supported |");
    // I1's own verdict stays; the paper gives the added values, labelled.
    expect(i1.verdict).toMatchObject({ result: "supported" });
    expect(i1.verdict!.exploratory).toBeUndefined();
    expect(s.paper!.ideas).toEqual(["I1", "I1-RC1"]);
    const pi = fake.calls("research_paper")[1]!.prompt;
    expect(pi).toMatch(new RegExp(`- I1-RC1\\.idea\\.mem\\.mean = 4 \\([^)]*added after the simulated review \\(W1\\)${exploratory ? "; exploratory" : ""}\\)`));
    expect(fake.calls("research_contract").at(-1)!.prompt).toContain("Its contract maps this one comparison, as `RC1` (not the brief's comparisons)");
    expect((s.paper!.rebuttal!.triage as { work: Array<{ outcome: string | null }> }).work[0]!.outcome).toMatch(/^I1-RC1 \(added after the review\) ended: /);
  }, 120_000);

  it("a run of its confirmation lost while agentduo was away (no exit record, no wrapper) runs once more on resume, and the work still ends", async () => {
    const { run } = await develop("alternating", paper, { reviewers: true, over: panel("blocks") });
    // Resumed until I1-RC1's confirmation on test starts, then stopped there, as if the machine restarted under it.
    const second = resumed(run, decider({ "Next phase": [{ option: [0] }] }));
    let lost: string | null = null;
    bus.on((ev) => {
      if (lost || ev.type !== "research.run" || ev.run.idea !== "I1-RC1" || ev.run.split !== "test" || ev.run.state !== "running") return;
      lost = ev.run.id;
      second.stop();
    });
    expect(await second.run()).toBe("stopped");
    expect(second.state.experiments.find((e) => e.idea === "I1-RC1")).toMatchObject({ step: "confirm" });
    // Its wrapper ended with no exit record: the record is gone, and so is the process the ledger names.
    const dir = join(workspace, second.state.runs.find((r) => r.id === lost)!.dir);
    for (let i = 0; i < 200 && !existsSync(join(dir, "exit.json")); i++) await new Promise((ok) => setTimeout(ok, 25));
    rmSync(join(dir, "exit.json"), { force: true });
    const file = join(workspace, ".agentduo", "runs", "research", run.id, "state.json");
    const saved = JSON.parse(readFileSync(file, "utf8"));
    Object.assign(saved.runs.find((r: { id: string }) => r.id === lost), { state: "running", pid: null, endedAt: null, exit: null, error: null, metrics: null, outputsDigest: null });
    writeFileSync(file, JSON.stringify(saved));
    const third = resumed(run, decider({ "Next phase": [{ option: [0] }] }));
    expect(await third.run()).toBe("done");
    const s = third.state;
    const r = s.runs.find((x) => x.id === lost)!;
    expect(r).toMatchObject({ state: "lost", error: expect.stringContaining("without an exit record") });
    // Once more as it was, in the same batch: the verdict rests on that attempt.
    expect(s.runs.find((x) => x.batch === r.batch && x.name === r.name && x.seed === r.seed && x.split === "test" && x.attempt === 2)).toMatchObject({ state: "done", idea: "I1-RC1" });
    expect(s.experiments.filter((e) => e.idea === "I1-RC1")).toHaveLength(1);
    const added = s.experiments.find((e) => e.idea === "I1-RC1")!;
    // On the fresh test stream the method's quality falls (as for I1 on it): refuted, and not exploratory.
    expect(added).toMatchObject({ step: "done", verdict: { result: "refuted", batch: r.batch } });
    expect(added.verdict!.exploratory).toBeUndefined();
    expect(s.paper!.ideas).toEqual(["I1", "I1-RC1"]);
    expect((s.paper!.rebuttal!.triage as { work: Array<{ outcome: string | null }> }).work[0]!.outcome).toMatch(/^I1-RC1 \(added after the review\) ended: refuted \(B\d+\); I1's own verdict stays as it was$/);
    expect(s.paper!.rebuttal).toMatchObject({ step: "done" });
  }, 120_000);
});
