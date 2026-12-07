// The pure parts after the confirmation (2026-12-07-agentduo-research-develop-confirm-design.md, "5. The extended runs"
// and "The paper"): extended and follow-up batches, missing measurements, a verdict's runs with its follow-ups, the PI's
// evidence and the critic's check, the comparisons a paper gives, and the draft check that grounds them.
import { describe, expect, it } from "vitest";
import { laterBatchProblems, missingMeasures, verdictRuns } from "../../../src/research/experiments/develop.js";
import { answerProblems, evidenceCheckProblems, paperComparisons, type EvidenceOut } from "../../../src/research/experiments/evidence.js";
import { paperProblems } from "../../../src/research/paper/ground.js";
import { resultEntries } from "../../../src/research/paper/latex.js";
import type { ContractBody, EvidenceVersion, Experiment, ExpRun, ResearchState } from "../../../src/research/model.js";
import { researchOut } from "../../helpers/research-builders.js";

const contract = (): ContractBody => {
  const c = researchOut.contract().contract as unknown as ContractBody;
  return {
    ...c, metrics: [...c.metrics, { key: "mem", description: "Peak memory in MB", better: "lower", reference: "tracemalloc" }],
    runs: [...c.runs, { name: "ablation", kind: "ablation", purpose: "Without the swap", tier: "extended" }],
  };
};

const run = (id: string, name: string, seed: number, metrics: Record<string, number> | null, batch: string, attempt?: number): ExpRun =>
  ({ id, name, seed, metrics, batch, idea: "I1", kind: name === "baseline" ? "baseline" : "idea", state: "done", ...(attempt ? { attempt } : {}) }) as unknown as ExpRun;

const exp = (over: Partial<Experiment> = {}): Experiment => ({
  idea: "I1", flow: "develop", contracts: [contract()], frozen: { version: 1 }, method: { round: 2, version: "v2", contract: 1 }, step: "done", ended: null,
  verdict: { result: "supported", reasons: [], pilot: false, batch: "B4", at: "" }, reviews: [], rounds: [], ...over,
}) as unknown as Experiment;

const tmpl = (name: string, kind = "idea", command = `node run.mjs ${name} {seed} {split} {out}`) => ({ name, kind, purpose: "p", command, seed: null, subset: false, minutes: 1 }) as never;

describe("batches after the confirmation", () => {
  it("takes the extended runs only, each once, on test through {split}", () => {
    const c = contract();
    expect(laterBatchProblems([tmpl("ablation", "ablation")], [], c, { tier: "extended", needed: ["ablation"], seeds: 2 })).toEqual([]);
    expect(laterBatchProblems([tmpl("idea"), tmpl("ablation", "ablation", "node run.mjs ablation {out}")], ["baseline"], c, { tier: "extended", needed: ["ablation"], seeds: 2 })).toEqual([
      "batch.runs[0].name 'idea' is not one of ablation: this batch runs the contract's extended runs",
      "batch.runs[1].command must take {seed}: agentduo runs it on each seed",
      "batch.runs[1].command must take {split}: agentduo gives test",
      "reuse must be empty: extended runs reuse nothing",
    ]);
  });

  it("lets a follow-up measure the runs it names, and the pair they are compared with", () => {
    const c = contract();
    expect(laterBatchProblems([tmpl("baseline", "baseline"), tmpl("idea")], [], c, { tier: "core", needed: ["baseline"], seeds: 1 })).toEqual([]);
    expect(laterBatchProblems([tmpl("idea")], [], c, { tier: "core", needed: ["baseline"], seeds: 1 })).toEqual(["batch.runs has no run 'baseline', which this batch must measure"]);
  });
});

describe("the measurements a verdict rests on", () => {
  it("names each core run, seed and metric with no value", () => {
    const runs = [run("R1", "baseline", 1, { acc: 0.7 }, "B4"), run("R2", "baseline", 2, { acc: 0.7, mem: 90 }, "B4"), run("R3", "idea", 1, { acc: 0.8, mem: 50 }, "B4")];
    expect(missingMeasures(contract(), runs, [1, 2])).toEqual([
      { run: "baseline", seed: 1, metric: "mem" }, { run: "idea", seed: 2, metric: "acc" }, { run: "idea", seed: 2, metric: "mem" },
    ]);
  });

  it("fills a verdict's runs with a follow-up's values of the metrics it names, each run and seed once, the latest attempt first", () => {
    const of = (b: string) => ({
      B4: [run("R1", "baseline", 1, { acc: 0.7 }, "B4"), run("R2", "idea", 1, { acc: 0.8, mem: 60 }, "B4"), run("R3", "idea", 1, { acc: 0.81, mem: 61 }, "B4", 2)],
      B7: [run("R8", "baseline", 1, { acc: 0.69, mem: 90 }, "B7"), run("R9", "idea", 1, { acc: 0.79, mem: 55 }, "B7")],
    })[b] ?? [];
    const runs = verdictRuns({ batch: "B4", fills: [{ batch: "B7", metrics: ["mem"] }] }, of);
    // The confirmation's accuracy stays; the pair's memory comes from the follow-up, measured alike.
    expect(runs.map((r) => [r.id, r.name, r.metrics])).toEqual([["R1", "baseline", { acc: 0.7, mem: 90 }], ["R3", "idea", { acc: 0.81, mem: 55 }]]);
  });
});

describe("the evidence for the brief", () => {
  const base = { asked: ["Q1", "Q2"], experiments: [exp()], verdictRuns: () => ["R1", "R2"], followups: [], owed: [] };
  const out = (entries: Array<Record<string, unknown>>): EvidenceOut => researchOut.evidence(entries) as unknown as EvidenceOut;

  it("takes each comparison once, in its status's shape", () => {
    expect(answerProblems(out([
      { comparison: "Q1", status: "answered", experiments: ["I1"], runs: ["R1", "R2"] },
      { comparison: "Q2", status: "missing", experiments: ["I1"], missing: [{ experiment: "I1", run: "baseline", seeds: [1], metric: "mem", why: "Q2 compares memory" }] },
    ]), base)).toEqual([]);
    expect(answerProblems(out([
      { comparison: "Q1", status: "answered", experiments: ["I1"], runs: ["R1", "R7"] },
      { comparison: "Q3", status: "open", runs: ["R1"] },
    ]), base)).toEqual([
      "entries has no entry for Q2: assess Q1, Q2",
      "entries[0] (Q1).runs names R7, not a core run the verdict of I1 rests on (R1, R2): dev, extended and earlier runs settle no comparison",
      "entries[1] (Q3): Q3 is not a comparison to assess now (Q1, Q2)",
      "entries[1] (Q3).runs must be empty unless the status is answered",
    ]);
  });

  it("refuses a missing measurement the protocol does not have, or one a follow-up already took", () => {
    const followups = [{ id: "F1", idea: "I1", items: [{ experiment: "I1", run: "baseline", seeds: [1], metric: "mem", why: "" }], evidence: 1, state: "closed", batch: "B7", outcome: "you skipped B7", at: "" }] as never;
    expect(answerProblems(out([
      { comparison: "Q1", status: "answered", experiments: ["I1"], runs: ["R1"] },
      { comparison: "Q2", status: "missing", experiments: ["I1"], missing: [
        { experiment: "I1", run: "ablation", seeds: [3], metric: "f1", why: "w" },
        { experiment: "I1", run: "baseline", seeds: [1], metric: "mem", why: "w" },
      ] },
    ]), { ...base, followups })).toEqual([
      "entries[1] (Q2).missing[0].run 'ablation' is not a core run of I1's protocol (baseline, idea)",
      "entries[1] (Q2).missing[0].metric 'f1' is not a metric of I1's protocol (acc, mem)",
      "entries[1] (Q2).missing[0].seeds must be test seeds of the protocol (1, 2)",
      "entries[1] (Q2).missing[1]: F1 tried and was closed (you skipped B7): mark Q2 open, saying what stays unanswered",
    ]);
  });

  it("has the critic name the comparison and the evidence of each issue, a blocking one to revise", () => {
    const check = (verdict: "agree" | "revise", issues: Array<Record<string, unknown>>) => researchOut.evidenceCheck(verdict, issues) as never;
    expect(evidenceCheckProblems(check("revise", [{ severity: "low" }, { comparison: "Q9", severity: "medium", evidence: " " }]), ["Q1"], ["critical", "high"])).toEqual([
      "issues[1].comparison 'Q9' is not one you were shown (Q1)",
      "issues[1].evidence is empty: name the run or file that shows it",
      "verdict revise needs an issue of severity critical or high",
    ]);
  });
});

describe("the paper's comparisons and their grounding", () => {
  const evidence: EvidenceVersion[] = [{
    version: 1, at: "", by: "pi", reassessed: ["Q1", "Q2"], reason: "first", answers: [], note: null, check: null,
    entries: [
      { comparison: "Q1", status: "answered", experiments: ["I1"], runs: ["R1", "R2"], text: "I1 beats the baseline", missing: [], result: "I1 supported" },
      { comparison: "Q2", status: "answered", experiments: ["I2"], runs: ["R9"], text: "I2 saves memory", missing: [], result: "I2 refuted" },
    ],
  }];
  const qs = [{ id: "Q1", question: "Does it help?", evidence: "acc" }, { id: "Q2", question: "Does it save memory?", evidence: "mem" }];

  it("leaves open a comparison whose experiment the paper leaves out", () => {
    expect(paperComparisons({ evidence }, qs, ["I1"])).toEqual([
      { id: "Q1", question: "Does it help?", status: "answered", experiments: ["I1"], runs: ["R1", "R2"], result: "I1 supported", text: "I1 beats the baseline" },
      { id: "Q2", question: "Does it save memory?", status: "open", experiments: ["I2"], runs: ["R9"], result: null, text: "the experiments that answer it (I2) are left out of this paper" },
    ]);
  });

  it("refuses a main conclusion grounded in dev or extended values alone, and an open comparison left unsaid", () => {
    const s = {
      sources: [], claims: [], runs: [], deviations: [], exposures: [], assets: [], followups: [], ideas: [],
      experiments: [exp({
        rounds: [{ n: 2, version: "v2", outcome: "accepted", values: { idea: { acc: 0.9 } }, seeds: [1, 2], contract: 1, batches: ["B3"] }] as never,
      })],
      batches: [{ id: "B4", idea: "I1", kind: "confirm", runs: ["R1", "R2"], decision: "local" }], evidence,
    } as unknown as ResearchState;
    s.runs.push(run("R1", "baseline", 1, { acc: 0.7, mem: 90 }, "B4"), run("R2", "idea", 1, { acc: 0.8, mem: 50 }, "B4"));
    const entries = resultEntries(s, ["I1"]);
    expect(entries["dev:I1.v2.idea.acc"]).toMatchObject({ value: "0.9", origin: { tier: "dev", split: "dev", method: "v2" } });
    expect(entries["I1.idea.acc.mean"]).toMatchObject({ value: "0.8", origin: { tier: "core", split: "test", batches: ["B4"], runs: ["R2"] } });
    const values = Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, v.value]));
    const origins = Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, v.origin]));
    const paper = (results: string) => ({
      title: "T", abstract: "We compare the method with its baseline on the test pairs \\ev{R1}.", answers: [], note: null,
      sections: [{ kind: "results", title: "Results", latex: results }],
    }) as never;
    const ctx = { state: s, values, owed: [], exists: () => true, origins, comparisons: paperComparisons(s, qs, ["I1"]), ideas: ["I1"] };
    expect(paperProblems(paper("The method reaches \\res{dev:I1.v2.idea.acc} on dev, which answers the first question \\ev{Q1}."), ctx)).toEqual([
      "Q1's answer rests on no core test value of I1: where you state it (with \\ev{Q1}), give the confirmation's values (\\res{I1.<run>.<metric>.<aggregate>}); " +
        "dev: values only explain how the method was chosen, extended ones the further analyses",
      "Q2 (Does it save memory?) stays open (the experiments that answer it (I2) are left out of this paper): say so where the paper draws its conclusion, " +
        "with \\ev{Q2}, and narrow the conclusion to what was answered",
    ]);
    expect(paperProblems(paper("On test the method reaches \\res{I1.idea.acc.mean} against \\res{I1.baseline.acc.mean}, which answers the first question \\ev{Q1}. " +
      "Whether it saves memory stays open here, since that experiment is not reported \\ev{Q2}."), ctx)).toEqual([]);
  });
});
