import { describe, expect, it } from "vitest";
import { paperProblems, sentences, type PaperOut } from "../../../src/research/paper/ground.js";
import { dataCsv, mainTex, refsBib, resultsTex, resultValues } from "../../../src/research/paper/latex.js";
import { keepRevision, paperAnswer, paperNumbers, paperReviewProblems, reviewDoc } from "../../../src/research/paper/review.js";
import type { ContractBody, ExpRun, Experiment, Paper, PaperReview, PaperSetup, ResearchState } from "../../../src/research/model.js";
import { AT, claim, emptyResearch, researchOut, source } from "../../helpers/research-builders.js";

const contract = { ...researchOut.contract().contract, seeds: 2 } as ContractBody;
const run = (id: string, name: string, seed: number, acc: number, batch = "B4"): ExpRun => ({
  id, idea: "I1", batch, name, kind: name === "idea" ? "idea" : "baseline", purpose: "", command: "", cwd: "", seed, subset: false, minutes: null,
  where: "local", state: "done", dir: "", pid: null, startedAt: null, endedAt: null, exit: 0, error: null, outputsDigest: null, metrics: { acc }, scoredWith: "d", scoreError: null,
});
const experiment = (over: Partial<Experiment> = {}): Experiment => ({
  idea: "I1", dir: "research/x/experiments/I1", engineer: "engineer-1", step: "done", contracts: [contract], checks: [], evalFailure: null,
  frozen: { version: 1, at: AT, digest: "c", evalDigest: "d" }, fixRounds: 0, batch: null, reviews: [],
  verdict: { result: "supported", reasons: [], pilot: false, batch: "B4", at: AT }, ended: null, notes: null, ...over,
});
const state = (over: Partial<ResearchState> = {}): ResearchState => emptyResearch({
  sources: [source("S1", "verified"), source("S2", "mismatch"), source("S3", "unchecked")],
  claims: [claim("C1"), claim("C2", { withdrawn: true })],
  experiments: [experiment()],
  runs: [run("R1", "baseline", 1, 0.7, "B2"), run("R5", "baseline", 1, 0.7), run("R6", "baseline", 2, 0.72), run("R7", "idea", 1, 0.9), run("R8", "idea", 2, 0.94)],
  ...over,
});
const setup = (over: Partial<PaperSetup> = {}): PaperSetup => ({
  version: 1, template: null, documentclass: null, language: "English", pages: null, anonymous: true, compile: false, notes: null, ...over,
});

describe("the files agentduo writes", () => {
  it("results.tex gives each number of the runs the verdict rests on, by key", () => {
    const values = resultValues(state(), ["I1"]);
    expect(values).toEqual({
      "I1.verdict": "supported", "I1.seeds": "2", "I1.runs": "4",
      "I1.baseline.acc.mean": "0.71", "I1.baseline.acc.sd": "0.01414", "I1.baseline.acc.n": "2",
      "I1.idea.acc.mean": "0.92", "I1.idea.acc.sd": "0.02828", "I1.idea.acc.n": "2",
    });
    const tex = resultsTex(values);
    expect(tex).toContain("\\newcommand{\\res}[1]{\\ifcsname res@#1\\endcsname\\csname res@#1\\endcsname\\else\\textbf{??#1??}\\fi}");
    expect(tex).toContain("\\expandafter\\def\\csname res@I1.idea.acc.mean\\endcsname{0.92}");
    expect(resultValues(state({ experiments: [experiment({ verdict: null })] }), ["I1"])).toEqual({});
  });

  it("refs.bib keys each source by its id, and leaves out one agentduo found missing or another work", () => {
    const bib = refsBib(state().sources);
    expect(bib).toContain("@misc{S1,");
    expect(bib).toContain("@misc{S3,");
    expect(bib).toContain("note = {not checked by agentduo}");
    expect(bib).not.toContain("@misc{S2,");
  });

  it("data/<idea>.csv holds a row per run of the verdict's batch", () => {
    expect(dataCsv(state(), "I1")).toBe("run,name,seed,acc\nR5,baseline,1,0.7\nR6,baseline,2,0.72\nR7,idea,1,0.9\nR8,idea,2,0.94\n");
    expect(dataCsv(state({ experiments: [experiment({ frozen: null })] }), "I1")).toBeNull();
  });

  it("main.tex wraps the PI's sections: the class, the language, results.tex, no author name, the bibliography", () => {
    const body = { title: "T", abstract: "A.", sections: [{ kind: "results" as const, title: "Results", latex: "R." }], answers: [] };
    const tex = mainTex(body, setup(), { documentclass: "article" });
    expect(tex).toMatch(/^% agentduo wrote this file/);
    expect(tex).toContain("\\documentclass{article}");
    expect(tex).toContain("\\input{results.tex}");
    expect(tex).toContain("\\author{Anonymous}");
    expect(tex).toContain("\\section{Results}\n\\label{sec:results}\nR.");
    expect(tex).toContain("\\bibliography{refs}");
    expect(tex).not.toContain("babel");
    const vi = mainTex(body, setup({ language: "Tiếng Việt", anonymous: false }), { documentclass: "llncs" });
    expect(vi).toContain("\\usepackage[T5]{fontenc}");
    expect(vi).toContain("\\usepackage[vietnamese]{babel}");
    expect(vi).toContain("\\author{} % agentduo writes no name");
  });
});

describe("paperProblems", () => {
  const values = resultValues(state(), ["I1"]);
  const ctx = (over: Partial<Parameters<typeof paperProblems>[1]> = {}) => ({ state: state(), values, exists: (p: string) => p === "I1/code/run.mjs", owed: [], ...over });
  const paper = (over: Partial<PaperOut> = {}): PaperOut => ({
    title: "Swapping twice",
    abstract: "Swapping the order raises accuracy to \\res{I1.idea.acc.mean} over two seeds \\ev{R7}.",
    sections: [
      { kind: "introduction", title: "Introduction", latex: "Judges prefer the first answer \\cite{S1}. We test a swap of 0.5 seconds." },
      { kind: "results", title: "Results", latex: "The idea scores \\res{I1.idea.acc.mean} against \\res{I1.baseline.acc.mean} \\ev{R5, R7}. The code is at hand \\ev{code:I1/code/run.mjs}." },
    ],
    answers: [], note: null, ...over,
  });

  it("takes a paper whose every reporting sentence points to its evidence", () => {
    expect(paperProblems(paper(), ctx())).toEqual([]);
  });

  it("refuses a citation, a number or a pointer the ledgers do not hold", () => {
    const p = paper({ sections: [{ kind: "results", title: "Results", latex: "It works as \\citep[p.~3]{S2, S9} shows \\res{I1.idea.f1.mean} \\ev{R99, C2, code:I1/x.py, Q1}." }] });
    expect(paperProblems(p, ctx())).toEqual([
      "\\cite{S2}: agentduo found S2 to be another work than cited; cite another source, or leave it out",
      "\\cite{S9}: no source S9 in the ledger (cite a source by its id, S12)",
      expect.stringMatching(/^\\res\{I1\.idea\.f1\.mean\}: results\.tex has no such key \(keys: I1\.verdict, /),
      "\\ev{R99}: R99 is not in a ledger (C… statements, S… sources, R… runs, D… deviations, Q… the brief's comparisons, X… test exposures, A… assets, F… follow-ups, code:<path>)",
      "\\ev{C2}: C2 is not in a ledger (C… statements, S… sources, R… runs, D… deviations, Q… the brief's comparisons, X… test exposures, A… assets, F… follow-ups, code:<path>)",
      "\\ev{code:I1/x.py}: no file I1/x.py under the experiments' folder",
      "\\ev{Q1}: Q1 is not in a ledger (C… statements, S… sources, R… runs, D… deviations, Q… the brief's comparisons, X… test exposures, A… assets, F… follow-ups, code:<path>)",
    ]);
  });

  it("refuses a sentence of the results with no pointer, a number typed by hand, the frame's commands, a deviation left out and an issue unanswered", () => {
    const p = paper({
      abstract: "\\usepackage{x} We find a gain of 12.5\\% on the test pairs \\ev{R7}.",
      sections: [{ kind: "results", title: "Results", latex: "The swap clearly helps on every pair we tried." }],
    });
    const problems = paperProblems(p, ctx({ state: state({ deviations: [{ id: "D1", idea: "I1", text: "one seed less", at: AT }] }), owed: ["p1"] }));
    expect(problems).toEqual([
      "abstract: leave \\documentclass, \\usepackage, \\begin{document}, \\author, \\maketitle, \\input and \\bibliography to agentduo (it writes main.tex around your sections)",
      expect.stringMatching(/^abstract: 12\.5\\% is typed by hand/),
      "sections[0] (Results): this sentence points to no evidence (add \\cite, \\res or \\ev inside it): \"The swap clearly helps on every pair we tried.\"",
      "the deviation D1 (one seed less) is not mentioned: say it, with \\ev{D1}",
      "answers must answer every issue of the review: p1 has no answer",
    ]);
    expect(paperProblems(paper({ sections: [] }), ctx())).toEqual(["sections is empty", "the paper needs a section of kind results"]);
  });

  it("splits sentences without floats, maths or abbreviations, and leaves short pieces out", () => {
    expect(sentences("We see a gain, e.g. on pairs \\res{x}. \\begin{table}1.5 2.5\\end{table} It holds $p < 0.05$ for each seed. Short one.")).toEqual([
      "We see a gain, e.g on pairs \\res{x}.", "It holds $p < 0.05$ for each seed.",
    ]);
  });
});

describe("the review rounds", () => {
  const review = (version: number, overall: number, axes = overall, over: Partial<PaperReview> = {}): PaperReview => ({
    version, by: "critic-1", sameCli: false, scores: { soundness: axes, evidence: axes, honesty: axes, clarity: axes }, overall, issues: [], summary: "Sound.", at: AT, ...over,
  });

  it("keeps a revision whose overall score rose, or stayed equal with no axis lower", () => {
    expect(keepRevision(null, review(1, 3))).toBe(true);
    expect(keepRevision(review(1, 6), review(2, 7, 5))).toBe(true);
    expect(keepRevision(review(1, 6), review(2, 5, 9))).toBe(false);
    expect(keepRevision(review(1, 6), review(2, 6))).toBe(true);
    expect(keepRevision(review(1, 6), { ...review(2, 6), scores: { soundness: 7, evidence: 7, honesty: 5, clarity: 7 } })).toBe(false);
  });

  it("a review gives whole scores from 1 to 10, the place of each issue and the evidence of a blocking one", () => {
    const out = { scores: { soundness: 0, evidence: 6, honesty: 6.5, clarity: 6 }, overall: 11, summary: " ",
      issues: [{ key: "p1", severity: "high" as const, issue: "x", where: "", evidence: "" }, { key: "p1", severity: "low" as const, issue: "y", where: "Results", evidence: "" }] };
    expect(paperReviewProblems(out, ["critical", "high"])).toEqual([
      "scores.soundness must be a whole number from 1 to 10", "scores.honesty must be a whole number from 1 to 10", "overall must be a whole number from 1 to 10",
      "summary is empty", "issues[0].where is empty: name the section (or the abstract)",
      "issues[0] is high: give its evidence (a file, a run R…, a statement C…, a source S…)", "issues: a key is used twice",
    ]);
  });

  it("REVIEW.md, the numbers and the last answer show each round and the version kept", () => {
    const body = (title: string, answers: Paper["versions"][number]["answers"] = []) => ({ title, abstract: "We swap.\nTwice.", sections: [], answers });
    const p: Paper = {
      ideas: ["I1"], versions: [body("V1"), body("V2", [{ issue: "p1", answer: "Added a table" }])],
      reviews: [review(1, 6, 6, { issues: [{ id: "p1", severity: "high", issue: "No table", where: "Results", evidence: "R5" }] }), review(2, 5)],
      best: 1, compileErrors: null, compileFailures: 0, pages: 7, status: "done", stopped: "version 2 scored 5/10 against version 1's 6/10: kept version 1", compiled: true, compileNote: null,
    };
    const doc = reviewDoc(p);
    expect(doc).toContain("## Version 1: 6/10 (soundness 6, evidence 6, honesty 6, clarity 6) — kept");
    expect(doc).toContain("- p1 [high] Results: No table (evidence: R5)");
    expect(doc).toContain("The PI's answers in version 2:\n- p1: Added a table");
    expect(doc).toContain("**The rounds ended:** version 2 scored 5/10");
    const s = state({ paper: p, written: { dir: "research/x", files: [], at: AT } as unknown as ResearchState["written"] });
    // The last answer is short: it is done, read the paper. The abstract, the files and what to check are REPORT.md's.
    expect(paperAnswer(s)).toBe("Everything is done: the paper is written. Read it.\n\nThe paper: [main.pdf](research/x/paper/main.pdf). The review rounds " +
      "are in [REVIEW.md](research/x/paper/REVIEW.md), and what to check yourself in [REPORT.md](research/x/REPORT.md).");
    const numbers = paperNumbers(s);
    expect(numbers).toContain("**V1** (version 1, 7 pages)\n\n> We swap. Twice.");
    expect(numbers).toContain("[main.pdf](paper/main.pdf)");
    expect(numbers).toContain("What to check yourself:");
    expect(numbers).toContain("| 1 | 6 | 6 | 6 | 6 | 6 | 1 |");
    expect(paperAnswer(state({ paper: { ...p, best: null, stopped: "no version compiled" } }))).toBe(
      "The paper was not finished: no version compiled. What the PI wrote is in the run's own folder; the review rounds are in [REVIEW.md](/paper/REVIEW.md).");
  });
});
