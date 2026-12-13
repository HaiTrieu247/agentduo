import { describe, expect, it } from "vitest";
import {
  aggregated, answersProblems, batchProblems, batchRuns, contractCheckProblems, contractProblems, environmentProblems, evalCheckProblems, runReviewProblems, verdictOf,
  type BatchRunOut,
} from "../../../src/research/experiments/contract.js";
import { assetsProblems } from "../../../src/research/experiments/assets.js";
import { decisionChanges, devBatchProblems, devProposalProblems, evidenceBaselines, evidenceRuns } from "../../../src/research/experiments/develop.js";
import type { Batch, ContractBody, ExpRun } from "../../../src/research/model.js";
import { researchOut } from "../../helpers/research-builders.js";

const contract = (over: Partial<ContractBody> = {}): ContractBody => ({ ...researchOut.contract().contract, ...over } as ContractBody);
const run = (name: string, acc: number | null, seed = 1): ExpRun => ({
  id: `R${seed}${name}`, idea: "I1", batch: "B3", name, kind: name === "idea" ? "idea" : "baseline", purpose: "", command: "", cwd: "", seed, subset: false, minutes: null,
  where: "local", state: "done", dir: "", pid: null, startedAt: null, endedAt: null, exit: 0, error: null, outputsDigest: null,
  metrics: acc === null ? null : { acc }, scoredWith: null, scoreError: null,
});
const batch = { id: "B3" } as Batch;
const at = "2026-11-25T00:00:00.000Z";

describe("contractProblems", () => {
  it("takes the builder's contract", () => {
    expect(contractProblems(contract())).toEqual([]);
    expect(contractProblems(contract(), { comparisons: ["Q1"] })).toEqual([]);
  });

  it("in the develop flow, holds the evaluation protocol: tiers, the brief's comparisons, datasets split dev/test, sources, development's metric and seeds", () => {
    const develop = { comparisons: ["Q1", "Q2"] };
    const runs = [
      { name: "baseline", kind: "baseline" as const, purpose: "", tier: "core" as const },
      { name: "idea", kind: "idea" as const, purpose: "", tier: "core" as const },
      { name: "ablate", kind: "ablation" as const, purpose: "", tier: "extended" as const },
    ];
    expect(contractProblems(contract({
      runs,
      metrics: [{ key: "acc", description: "", better: "higher", reference: " " }],
      supports: [{ of: "ablate", metric: "acc", op: ">", value: null, vs: "baseline", margin: 0 }],
      comparisons: [{ brief: "Q3", runs: ["ablate"], metrics: [], how: "" }],
      datasets: [{ name: "pairs", source: "", version: "1", license: "MIT", needs: "200", dev: ["data/a.json"], test: ["data/a.json", "../b.json"] }],
      baselines: [],
      primary: { metric: "f1", across: "", min_gain: 0 },
      dev_seeds: [1], check_seeds: [], tuning: "",
    }), develop)).toEqual([
      "the rule or a constraint names ablate, an extended run: every run the core verdict rests on is core",
      "contract.comparisons[0].brief 'Q3' is not a comparison of the approved brief (Q1, Q2)",
      "contract.comparisons[0].runs: ablate is extended; a comparison of the brief is settled by core runs",
      "contract.comparisons[0].metrics is empty: name the metrics that settle Q3",
      "contract.datasets[0].source is empty",
      "contract.datasets[0].test: '../b.json' must be a path inside your folder (data/…)",
      "contract.datasets[0]: data/a.json is in both dev and test; the splits are disjoint",
      "contract.baselines: say where baseline's implementation comes from (the authors' code or a maintained library, at a pinned version)",
      "contract.metrics[0].reference is empty: name the reference implementation acc is computed with, or the test against one",
      "contract.primary.metric 'f1' is not a metric of contract.metrics",
      "contract.primary.min_gain must be positive: the smallest improvement that counts, in the metric's units",
      "contract.primary.across is empty: say how the metric aggregates across the datasets",
      "contract.check_seeds is empty: with one dev seed, name the paired dev seeds a promising candidate also runs on",
      "contract.tuning is empty: say the search and budget every method gets, on dev",
    ]);
    // The older flow asks none of it.
    expect(contractProblems(contract({ comparisons: [], datasets: [], baselines: [], primary: null, dev_seeds: [], tuning: "" }))).toEqual([]);
    expect(contractProblems(contract({ comparisons: [] }), develop)).toEqual([
      "contract.comparisons is empty: map the brief's comparisons this experiment settles (Q1, Q2) to its core runs and metrics",
    ]);
  });

  it("names every part a contract lacks or gets wrong", () => {
    const bad = contract({
      metrics: [{ key: "a c", description: "", better: "higher" }],
      runs: [{ name: "idea", kind: "idea", purpose: "" }, { name: "idea", kind: "idea", purpose: "" }],
      seeds: 0,
      supports: [{ of: "idea", metric: "f1", op: ">", value: 1, vs: "idea", margin: null }],
      refutes: [],
      eval: { command: "node score.mjs", sample: "../x", wrong: "../x" },
    });
    expect(contractProblems(bad)).toEqual([
      "contract.metrics[0].key 'a c' must be letters, digits, '_' or '-', starting with a letter",
      "contract.runs[1].name 'idea' is used twice",
      "contract.runs needs a baseline",
      "contract.seeds must be a whole number from 1 to 20",
      "contract.supports[0].metric 'f1' is not a metric of contract.metrics",
      "contract.supports[0]: give either value (a number) or vs (a run), not both or neither",
      "contract.supports[0]: of and vs are the same run",
      "contract.refutes is empty: say which result would refute the hypothesis",
      "contract.eval.command must contain {outputs} (a run's output folder) and {metrics} (the metrics.json it writes)",
      "contract.eval.sample must be a folder inside eval/ (a relative path)",
      "contract.eval.wrong must be a folder inside eval/ (a relative path)",
      "contract.eval.sample and contract.eval.wrong must be different folders",
    ]);
  });
});

describe("the contract's two layers (2026-12-13-research-fewer-runs.md, item 15)", () => {
  /** The builder's contract with a strong baseline reported beside the verdict (evidence layer), and an extended ablation. */
  const layered = (over: Partial<ContractBody> = {}) => {
    const c = contract();
    return contract({
      runs: [...c.runs, { name: "strong", kind: "baseline", purpose: "A strong baseline", tier: "core", per_seed: null, alone: null, evidence: true },
        { name: "ablate", kind: "ablation", purpose: "No swap", tier: "extended", per_seed: null, alone: null, evidence: null }],
      baselines: [...c.baselines!, { run: "strong", source: "strong-lib", version: "2.0", reproduces: null }],
      ...over,
    });
  };

  it("takes the evidence flag on a core run no rule names, and refuses it on the method's run, a ruled run and an extended run", () => {
    expect(contractProblems(layered(), { comparisons: ["Q1"] })).toEqual([]);
    const runs = layered().runs.map((r) => ({ ...r, evidence: r.name === "strong" ? null : true }));
    expect(contractProblems(layered({ runs }), { comparisons: ["Q1"] })).toEqual([
      "contract.runs[0].evidence is true, but the rule or a constraint names baseline: it is of the decision layer (null)",
      "contract.runs[1].evidence is true, but idea is the method's own run: it is of the decision layer (null)",
      "contract.runs[3].evidence is true on an extended run: every extended run is of the evidence layer already (null)",
    ]);
  });

  it("the evidence layer is its flagged core runs and every extended run, with their baselines; a revision may change only them", () => {
    const c = layered();
    expect(evidenceRuns(c)).toEqual(["strong", "ablate"]);
    expect(evidenceBaselines(c)).toEqual(["strong"]);
    expect(decisionChanges(c, layered({ notes: "more", baselines: [...contract().baselines!, { run: "strong", source: "strong-lib", version: "2.1", reproduces: null }] }))).toEqual([]);
    expect(decisionChanges(c, { ...c, runs: c.runs.map((r) => (r.name === "strong" ? { ...r, purpose: "Another strong baseline" } : r)) })).toEqual([]);
    expect(decisionChanges(c, { ...c, dev_seeds: [1, 2, 3], runs: c.runs.map((r) => (r.name === "strong" ? { ...r, evidence: null } : r)) })).toEqual(["runs", "baselines", "dev_seeds"]);
  });

  it("development needs no command of the evidence layer, and never runs one as a diagnostic", () => {
    const c = layered();
    const cmd = (name: string, kind: "baseline" | "idea" = "baseline") => ({ name, kind, purpose: "", command: `node run.mjs ${name} {seed} {split} {out}`, seed: null, subset: false, minutes: 1 });
    const none = () => "";
    expect(devBatchProblems([cmd("baseline"), cmd("idea", "idea")], [], c, none, { development: true })).toEqual([]);
    expect(devBatchProblems([cmd("baseline"), cmd("idea", "idea")], [], c, none, { development: false })[0]).toMatch(/strong/);
    expect(devBatchProblems([cmd("baseline"), cmd("idea", "idea"), cmd("strong")], [], c, none, { development: true, diagnostics: [{ run: "strong", why: "see" }] })).toEqual([
      "diagnostics[0].run 'strong' is of the evidence layer: its assets are fetched after development, so it does not run there",
    ]);
    const proposal = { ...researchOut.devProposal("v2"), diagnostics: [{ run: "strong", why: "see" }] };
    expect(devProposalProblems(proposal, ["v1"], () => true, { contract: c })).toEqual([
      "diagnostics[0].run 'strong' is of the evidence layer: its assets are fetched after development, so it does not run there",
    ]);
  });

  it("the first asset batch fetches the decision layer only, the one after the selection the evidence layer's baselines only", () => {
    const c = layered();
    const out = (assets: Array<{ name: string; kind: "dataset" | "baseline" }>) => ({
      assets: assets.map((a) => ({ ...a, source: "s", version: "1", homemade: false, checks: "c" })),
      batch: { runs: [{ name: "fetch", purpose: "", command: "node assets.mjs {out}", minutes: 1 }] },
    });
    expect(assetsProblems(out([{ name: "pairs", kind: "dataset" }, { name: "baseline", kind: "baseline" }]), c)).toEqual([]);
    expect(assetsProblems(out([{ name: "pairs", kind: "dataset" }, { name: "baseline", kind: "baseline" }, { name: "strong", kind: "baseline" }]), c)).toEqual([
      "assets names 'strong', a baseline of the evidence layer: it is fetched once development selected a version, not now",
    ]);
    expect(assetsProblems(out([{ name: "strong", kind: "baseline" }]), c, "evidence")).toEqual([]);
    expect(assetsProblems(out([{ name: "pairs", kind: "dataset" }]), c, "evidence")).toEqual([
      "assets names the dataset 'pairs': the datasets were frozen with the decision layer; fetch only the evidence layer's baselines",
      "assets has no baseline named 'strong', a baseline of the contract's evidence layer",
    ]);
  });
});

describe("the critics' verdicts", () => {
  it("a contract check passes with no blocking issue and asks to revise with one", () => {
    const first = { version: 1, previous: null, used: [], changed: [], blocking: ["critical", "high"] };
    const issue = (severity: "low" | "high") => ({ key: "k1", severity, kind: "rule" as const, protocol: null, issue: "Looser", parts: ["supports"], unsettled: null, late_reason: null });
    expect(contractCheckProblems({ verdict: "pass", issues: [issue("low")] }, ["critical", "high"], first)).toEqual([]);
    expect(contractCheckProblems({ verdict: "pass", issues: [issue("high")] }, ["critical", "high"], first)[0]).toMatch(/^verdict is pass, but 1 issue/);
    expect(contractCheckProblems({ verdict: "revise", issues: [] }, ["critical", "high"], first)[0]).toMatch(/^verdict is revise, but no issue/);
  });

  it("a run review's evidence starts with a file of the experiment, and fix or bad rests on a blocking finding", () => {
    const exists = (p: string) => p === "code/run.mjs";
    expect(runReviewProblems({ verdict: "fix", findings: [{ severity: "high", evidence: "code/run.mjs:3 reads labels" }] }, ["critical", "high"], exists)).toEqual([]);
    expect(runReviewProblems({ verdict: "bad", findings: [{ severity: "low", evidence: "code/other.py" }] }, ["critical", "high"], exists)).toEqual([
      "findings[0].evidence must start with a file of the experiment that exists (path[:line], relative to its folder); 'code/other.py' is not one",
      "verdict bad needs a finding of a blocking severity (critical, high) with its evidence",
    ]);
  });

  it("every issue of the last review is answered", () => {
    expect(answersProblems([{ issue: "k1" }], ["k1", "k2"], "issue")).toEqual(["answers must answer every issue of the last review: k2 has no answer"]);
    expect(answersProblems([{ finding: "f1" }], ["f1"], "finding")).toEqual([]);
  });
});

describe("batchProblems", () => {
  const r = (name: string, over: Partial<BatchRunOut> = {}): BatchRunOut => ({
    name, kind: name === "idea" ? "idea" : "baseline", purpose: "", command: `node run.mjs ${name} {out}`, seed: 1, subset: true, minutes: 1, ...over,
  });

  it("a pilot runs the idea and a baseline on a subset", () => {
    expect(batchProblems([r("idea"), r("baseline")], contract(), "pilot")).toEqual([]);
    expect(batchProblems([r("idea", { subset: false, command: "node run.mjs" })], contract(), "pilot")).toEqual([
      "batch.runs[0].command must write into {out}, the run's output folder",
      "a pilot runs on a subset: set subset to true for every run",
      "the pilot needs a baseline run",
    ]);
  });

  it("a full batch runs every required run once per seed, on the whole data", () => {
    const full = (name: string, seed: number) => r(name, { seed, subset: false });
    expect(batchProblems([full("idea", 1), full("idea", 2), full("baseline", 1), full("baseline", 2)], contract(), "full")).toEqual([]);
    expect(batchProblems([full("idea", 1), full("idea", 1), full("baseline", 1), r("ablate", { kind: "ablation" })], contract(), "full")).toEqual([
      "batch.runs[3].name 'ablate' is not a run of the contract (baseline, idea)",
      "the full batch runs on the whole data: set subset to false for every run",
      "the full batch needs 2 run(s) of baseline, each with its own seed (it has 1)",
      "the full batch needs 2 run(s) of idea, each with its own seed (it has 2)",
    ]);
  });
});

describe("environmentProblems", () => {
  const there = new Set(["code/requirements.txt", "code/environment.yml"]);
  const exists = (p: string) => there.has(p);
  const env = (over = {}) => ({ files: ["code/requirements.txt"], check: "python -c 'import numpy'", install: "pip install -r requirements.txt", ...over });

  it("an environment names its files, each one there in code/, and gives a check and an install; none needs nothing", () => {
    expect(environmentProblems(null, exists)).toEqual([]);
    expect(environmentProblems(env(), exists)).toEqual([]);
    expect(environmentProblems(env({ files: ["code\\environment.yml"] }), exists)).toEqual([]);
    expect(environmentProblems(env({ files: [" "], check: " ", install: "" }), exists)).toEqual([
      "environment.files is empty: name the files that list what the code needs (code/requirements.txt), or give environment null when it needs nothing",
      "environment.check is empty: give a command, run in code/, that exits 0 only when everything the runs need is there",
      "environment.install is empty: give a command, run in code/, that installs what is missing",
    ]);
    expect(environmentProblems(env({ files: ["requirements.txt", "code/../eval/x.txt", "code/pyproject.toml"] }), exists)).toEqual([
      "environment.files: requirements.txt must be a path from your folder into code/ (code/requirements.txt)",
      "environment.files: code/../eval/x.txt must be a path from your folder into code/ (code/requirements.txt)",
      "environment.files: code/pyproject.toml does not exist; write it first",
    ]);
  });

  it("a batch's runs leave out its environment's steps", () => {
    const step = { ...run("x", null), id: "R9", name: "environment check", kind: "env" } as ExpRun;
    expect(batchRuns({ runs: [run("idea", 0.9), step, run("baseline", 0.7)] }, "B3").map((r) => r.name)).toEqual(["idea", "baseline"]);
  });
});

describe("verdictOf", () => {
  it("aggregates each run's seeds, with their spread", () => {
    expect(aggregated(contract(), [run("idea", 0.9, 1), run("idea", 0.8, 2), run("baseline", 0.7)])).toEqual({
      idea: { acc: { value: expect.closeTo(0.85, 10), n: 2, sd: expect.closeTo(0.0707, 3) } },
      baseline: { acc: { value: 0.7, n: 1, sd: 0 } },
    });
    expect(aggregated(contract({ aggregate: "median" }), [run("idea", 0.9, 1), run("idea", 0.1, 2), run("idea", 0.8, 3)]).idea!.acc!.value).toBe(0.8);
  });

  it("supported when every supports clause holds and the refutes rule does not", () => {
    const v = verdictOf(contract({ seeds: 1 }), [run("idea", 0.9), run("baseline", 0.7)], { batch, pilot: false, at });
    expect(v).toEqual({ result: "supported", reasons: ["idea.acc > baseline.acc + 0.05: holds (0.9000 vs 0.7000)"], pilot: false, batch: "B3", at });
  });

  it("refuted when the refutes rule holds; inconclusive in between, or when seeds or scores are missing", () => {
    expect(verdictOf(contract({ seeds: 1 }), [run("idea", 0.7), run("baseline", 0.7)], { batch, pilot: false, at }).result).toBe("refuted");
    const between = verdictOf(contract({ seeds: 1 }), [run("idea", 0.72), run("baseline", 0.7)], { batch, pilot: false, at });
    expect(between).toMatchObject({ result: "inconclusive", reasons: ["neither rule holds (idea.acc > baseline.acc + 0.05; idea.acc <= baseline.acc fails)"] });
    const short = verdictOf(contract(), [run("idea", 0.9), run("baseline", null)], { batch, pilot: false, at });
    expect(short).toMatchObject({ result: "inconclusive" });
    expect(short.reasons).toEqual(["baseline: 0 of 2 seed(s) scored", "idea: 1 of 2 seed(s) scored", "no score for idea.acc > baseline.acc + 0.05", "no score for idea.acc <= baseline.acc"]);
    // A pilot is not held to the seeds.
    expect(verdictOf(contract(), [run("idea", 0.9), run("baseline", 0.7)], { batch, pilot: true, at })).toMatchObject({ result: "supported", pilot: true });
  });

  it("both rules holding is inconclusive", () => {
    const c = contract({ seeds: 1, refutes: [{ of: "idea", metric: "acc", op: "<", value: 1, vs: null, margin: null }] });
    expect(verdictOf(c, [run("idea", 0.9), run("baseline", 0.7)], { batch, pilot: false, at })).toMatchObject({ result: "inconclusive", reasons: ["both the supports and the refutes rule hold"] });
  });
});

describe("evalCheckProblems", () => {
  it("the sample gives every metric, and the wrong output, standing for every run, does not satisfy supports", () => {
    expect(evalCheckProblems(contract(), { acc: 0.8 }, { acc: 0 })).toEqual([]);
    expect(evalCheckProblems(contract(), { f1: 1 }, null)).toEqual(["the evaluator's metrics on the sample lack acc", "the evaluator gave no metrics on the wrong output"]);
  });

  it("an absolute supports rule a wrong output satisfies is refused, though equal scores also make a relative refutes rule hold", () => {
    const loose = contract({ supports: [{ of: "idea", metric: "acc", op: ">", value: 0.5, vs: null, margin: null }] });
    expect(evalCheckProblems(loose, { acc: 0.8 }, { acc: 0.9 })).toEqual(["the wrong output satisfies the supports rule: the rule or the evaluator lets a wrong result through"]);
    expect(evalCheckProblems(loose, { acc: 0.8 }, { acc: 0.1 })).toEqual([]);
  });
});
