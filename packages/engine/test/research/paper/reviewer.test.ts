// The simulated conference review of a research paper (2026-12-07-agentduo-research-reviewer-design.md): its rubrics,
// the paper setup's review part, the reviewer role, the packet the reviewers read and what agentduo checks in the panel's answers.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RESEARCH_DEFAULTS, researchConfigErrors, type ResearchConfig } from "../../../src/research/config.js";
import { ROLE_IDENTITIES } from "../../../src/research/defaults.js";
import type { PaperBody, PaperSetup, Rebuttal } from "../../../src/research/model.js";
import { buildPacket, packetSums, readerCopy } from "../../../src/research/paper/packet.js";
import { commitReading, finalProblems, readerProblems, responseProblems, type ReaderOut } from "../../../src/research/paper/panel.js";
import { commitTriage, openErrors, revisionAnswer, revisionQuestion, triageProblems, type TriageOut } from "../../../src/research/paper/revision.js";
import { autopilotAnswers } from "../../../src/research/autopilot.js";
import { emptyResearch } from "../../helpers/research-builders.js";
import { RUBRIC_IDS, RUBRICS, recommendationText, rubricText } from "../../../src/research/paper/rubrics.js";
import { reviewSetupProblems } from "../../../src/research/paper/stage.js";
import { TEAM_DEFAULTS } from "../../../src/team/config.js";
import { researchOut, source } from "../../helpers/research-builders.js";
import { tempDir } from "../../helpers/tmp.js";

let t: { path: string; cleanup(): void };
beforeEach(() => {
  t = tempDir();
});
afterEach(() => t.cleanup());

const setup = (over: Partial<PaperSetup> = {}): Omit<PaperSetup, "version"> => ({
  template: null, documentclass: null, language: "English", pages: null, anonymous: true, compile: false, notes: null,
  venue: "neurips-2026", proxy: null, contribution: "General", supplements: [], ...over,
});

describe("the review rubrics", () => {
  it("pins three main-track presets: each criterion scored 1–4, a recommendation scale with its meanings, confidence 1–5 and sources", () => {
    expect(RUBRIC_IDS).toEqual(["neurips-2026", "icml-2026", "iclr-2026"]);
    for (const r of Object.values(RUBRICS)) {
      expect(r.criteria.every((c) => c.scale?.min === 1 && c.scale.max === 4)).toBe(true);
      expect(r.recommendation.values.every((v) => r.recommendation.meanings[String(v)])).toBe(true);
      expect(r.recommendation.values).toContain(r.recommendation.accept);
      expect(r.confidence).toMatchObject({ min: 1, max: 5 });
      expect(r.sources.length).toBeGreaterThan(0);
      expect(r.revision).toBe("2026-12-07");
    }
    expect(RUBRICS["neurips-2026"].criteria.map((c) => c.id)).toEqual(["quality", "clarity", "significance", "originality"]);
    expect(RUBRICS["icml-2026"].criteria.map((c) => c.id)).toEqual(["soundness", "presentation", "significance", "originality"]);
    expect(RUBRICS["iclr-2026"].criteria.map((c) => c.id)).toEqual(["soundness", "presentation", "contribution"]);
  });

  it("keeps each venue's words: NeurIPS's borderline, ICML's weak, ICLR's scores that skip", () => {
    expect([3, 4].map((v) => recommendationText(RUBRICS["neurips-2026"], v))).toEqual(["3 (borderline reject)", "4 (borderline accept)"]);
    expect([3, 4].map((v) => recommendationText(RUBRICS["icml-2026"], v))).toEqual(["3 (weak reject)", "4 (weak accept)"]);
    expect(RUBRICS["iclr-2026"].recommendation).toMatchObject({ values: [0, 2, 4, 6, 8, 10], accept: 6 });
    expect(recommendationText(RUBRICS["iclr-2026"], 4)).toBe("4 (marginally below the acceptance threshold)");
  });

  it("gives a reviewer the criteria, the scales and the guidance for the contribution the paper declares", () => {
    const text = rubricText(RUBRICS["neurips-2026"], "Negative Results");
    expect(text).toContain("## The review criteria: NeurIPS 2026 Main Track (agentduo's simulation of its published criteria, revision 2026-12-07)");
    expect(text).toContain("- `quality` Quality: ");
    expect(text).toContain("Overall recommendation, one of 1, 2, 3, 4, 5, 6: 1 strong reject, 2 reject, 3 borderline reject, 4 borderline accept");
    expect(text).toContain("The paper declares its contribution as **Negative Results**: Look for a credible analysis of why the finding matters");
    expect(text).toContain("https://neurips.cc/Conferences/2026/MainTrackHandbook");
    expect(rubricText(RUBRICS["icml-2026"], null)).not.toContain("declares its contribution");
  });
});

describe("the paper setup's review", () => {
  it("needs NeurIPS's contribution type, refuses one where the venue has none, and leaves an older setup alone", () => {
    expect(reviewSetupProblems(setup(), null)).toEqual([]);
    expect(reviewSetupProblems(setup({ contribution: null }), null)).toEqual([
      "action.paper_setup.contribution must be one of General, Theory, Use-Inspired, Concept & Feasibility, Negative Results for NeurIPS 2026 Main Track: the contribution the paper claims",
    ]);
    expect(reviewSetupProblems(setup({ venue: "icml-2026", contribution: "Theory" }), null)).toEqual(["action.paper_setup.contribution must be null: ICML 2026 Main Track has no contribution types"]);
    expect(reviewSetupProblems(setup({ venue: "icml-2026", contribution: null, proxy: " " }), null)).toEqual(["action.paper_setup.proxy is empty: the venue the user named, or null"]);
    const older = setup();
    delete older.venue;
    expect(reviewSetupProblems({ ...older, contribution: undefined }, null)).toEqual([]);
  });

  it("takes as supplements only files of the dossier", () => {
    mkdirSync(join(t.path, "experiments", "I1"), { recursive: true });
    writeFileSync(join(t.path, "experiments", "I1", "DEVELOPMENT.md"), "# Development\n");
    expect(reviewSetupProblems(setup({ supplements: ["experiments/I1/DEVELOPMENT.md"] }), t.path)).toEqual([]);
    expect(reviewSetupProblems(setup({ supplements: ["experiments/I1/RUNS.md", "../secret.txt", "experiments/I1"] }), t.path)).toEqual([
      "action.paper_setup.supplements[0]: experiments/I1/RUNS.md is not a file of the dossier",
      "action.paper_setup.supplements[1] must be a path in the dossier's folder (experiments/I1/DEVELOPMENT.md)",
      "action.paper_setup.supplements[2]: experiments/I1 is not a file of the dossier",
    ]);
  });
});

describe("the reviewer role", () => {
  const levels = TEAM_DEFAULTS.levels;
  const members = (extra: ResearchConfig["members"]): ResearchConfig => ({
    ...structuredClone(RESEARCH_DEFAULTS),
    members: [
      { role: "advisor", level: "senior", cli: "codex" }, { role: "pi", level: "senior", cli: "claude" },
      { role: "scout", level: "mid", cli: "claude" }, { role: "critic", level: "senior", cli: "codex" }, ...extra,
    ],
  });

  it("is optional: a team with none, one or several reviewers is valid", () => {
    expect(researchConfigErrors(members([]), levels)).toEqual([]);
    expect(researchConfigErrors(members([{ role: "reviewer", level: "senior", cli: "claude" }]), levels)).toEqual([]);
    expect(researchConfigErrors(members([{ role: "reviewer", level: "senior", cli: "codex", count: 3 }]), levels)).toEqual([]);
  });

  it("reads as an outsider: its identity knows nothing of the run", () => {
    expect(ROLE_IDENTITIES.reviewer).toContain("You know nothing else of the work: judge the paper as it is submitted.");
    expect(ROLE_IDENTITIES.reviewer).toContain("A question says what answer would settle it.");
  });
});

// ------------------------------------------------------------------ the submission

const body = (over: Partial<PaperBody> = {}): PaperBody => ({
  title: "Streaming with less memory",
  abstract: "We keep \\res{I1.idea.mem.mean} entries \\ev{R20}. % a note to ourselves",
  sections: [
    { kind: "introduction", title: "Introduction", latex: "Earlier predictors keep every entry \\cite{S1,S2}; see also \\cite{S2}." },
    { kind: "results", title: "Results", latex: [
      "The idea matches the baseline \\ev{Q1}.",
      "\\begin{table}\\centering\\caption{Memory and quality}\\begin{tabular}{lrr}\\toprule Method & mem & quality \\\\ \\midrule baseline & 8 & 0.46 \\\\ idea & 4 & 0.46 \\\\ \\bottomrule\\end{tabular}\\end{table}",
      "\\begin{figure}\\includegraphics{fig/curve.pdf}\\caption{Memory over time}\\label{fig:curve}\\end{figure}",
    ].join("\n") },
  ],
  answers: [], ...over,
});
const values = { "I1.idea.mem.mean": "4", "I1.baseline.mem.mean": "8", "dev:I1.v1.quality": "0.52" };
const sources = [source("S1", "verified"), source("S2", "verified"), source("S3", "verified")];

describe("the submission reviewers read", () => {
  it("is a reader copy of the LaTeX: values resolved, pointers and comments gone, citations numbered against the works cited only, a table as rows, a figure said not rendered", () => {
    const { text, unrendered } = readerCopy(body(), values, sources);
    expect(text).toContain("# Streaming with less memory");
    expect(text).toContain("We keep 4 entries");
    expect(text).not.toMatch(/\\ev|\\res|\\cite|a note to ourselves|R20|Q1/);
    expect(text).toContain("Earlier predictors keep every entry [1, 2]; see also [2].");
    expect(text).toContain("Table: Memory and quality");
    expect(text).toContain("| idea | 4 | 0.46 |");
    expect(text).toContain("[Figure not rendered: fig/curve.pdf] Memory over time");
    expect(unrendered).toEqual(['a figure in section "Results" (fig/curve.pdf)']);
    // Only the works it cites, and none of the values it does not use (results.tex is not given).
    expect(text).toContain("## References\n\n[1] A. Author (2026) Work S1. arXiv. arXiv:2601.10001\n[2] A. Author (2026) Work S2.");
    expect(text).not.toContain("Work S3");
    expect(text).not.toContain("0.52");
    expect(text).not.toContain("8 entries");
  });

  it("is the compiled PDF when there is one, with the setup's supplements from the dossier, each file hashed, the same in every reader's copy", () => {
    const dossier = join(t.path, "dossier");
    mkdirSync(join(dossier, "experiments"), { recursive: true });
    writeFileSync(join(dossier, "experiments", "runs.csv"), "run,mem\nR20,4\n");
    writeFileSync(join(t.path, "main.pdf"), "%PDF-1.5 fake");
    const pdf = buildPacket({ out: join(t.path, "packet"), version: 2, pdf: join(t.path, "main.pdf"), body: body(), values, sources, dossier, supplements: ["experiments/runs.csv"] });
    expect(pdf).toMatchObject({ version: 2, form: "pdf", unrendered: [] });
    expect(pdf.files.map((f) => [f.path, f.kind, f.from])).toEqual([["paper.pdf", "paper", null], ["supplementary/1-runs.csv", "supplement", "experiments/runs.csv"]]);
    expect(readFileSync(join(t.path, "packet", "supplementary", "1-runs.csv"), "utf8")).toBe("run,mem\nR20,4\n");
    expect(packetSums(join(t.path, "packet"), pdf)).toEqual(pdf.files.map((f) => f.sha256));
    // The same inputs give the same digest; without a PDF, the reader copy, and what it could not render.
    expect(buildPacket({ out: join(t.path, "again"), version: 2, pdf: join(t.path, "main.pdf"), body: body(), values, sources, dossier, supplements: ["experiments/runs.csv"] }).digest).toBe(pdf.digest);
    const text = buildPacket({ out: join(t.path, "text"), version: 2, pdf: null, body: body(), values, sources, dossier: null, supplements: [] });
    expect(text).toMatchObject({ form: "text", unrendered: ['a figure in section "Results" (fig/curve.pdf)'] });
    expect(text.files.map((f) => f.path)).toEqual(["paper.md"]);
    expect(text.digest).not.toBe(pdf.digest);
  });
});

// ------------------------------------------------------------------ what agentduo checks in the panel's answers

const neurips = RUBRICS["neurips-2026"];
const reading = (over: Record<string, unknown> = {}) => researchOut.reader(over) as unknown as ReaderOut;
/** A panel of one reading (RC1 a decisive problem, RC2 a question) as the authors' response finds it. */
function panel(): Rebuttal {
  const r = { reviewers: ["reviewer-1"], initial: {}, nextId: 1, rubric: structuredClone(neurips) } as unknown as Rebuttal;
  r.initial["reviewer-1"] = commitReading(r, { name: "reviewer-1", backend: "codex" }, reading(), "2026-12-07T10:00:00.000Z");
  return r;
}

describe("the panel's answers", () => {
  it("a reading assesses each criterion once on its scale, grounds its problems, says what settles a question, and names what decided a reject", () => {
    expect(readerProblems(reading(), neurips)).toEqual([]);
    const bad = reading({
      criteria: [
        { id: "quality", judgment: "Sound", locator: "Section Results", score: 5 },
        { id: "quality", judgment: "", locator: "", score: 3 },
        { id: "soundness", judgment: "x", locator: "y", score: 3 },
      ],
      comments: [
        { key: "c1", kind: "problem", severity: "major", location: "Results", grounds: "", affects: true, resolve: "" },
        { key: "c1", kind: "question", severity: "minor", location: "", grounds: "", affects: false, resolve: "" },
      ],
      related: [{ ident: "a paper by Smith", connection: "" }], recommendation: 3, decisive: [], confidence: 6,
    });
    expect(readerProblems(bad, neurips)).toEqual([
      "criteria gives quality 2 times: once each",
      "criteria has no entry for clarity: assess each of quality, clarity, significance, originality once",
      "criteria has no entry for significance: assess each of quality, clarity, significance, originality once",
      "criteria has no entry for originality: assess each of quality, clarity, significance, originality once",
      "criteria[0] (quality).score must be a whole number from 1 to 4",
      "criteria[1] (quality).judgment is empty: say why",
      "criteria[1] (quality).locator is empty: where in the submission you checked it (a section, a table, an appendix, a file)",
      "criteria[2].id 'soundness' is not a criterion of NeurIPS 2026 Main Track (quality, clarity, significance, originality)",
      "comments[0] (c1).grounds is empty: a major concern rests on a specific argument in the submission or in a prior work you identify",
      "comments[1] (c1): the key is used twice",
      "comments[1] (c1).location is empty: where in the submission",
      "comments[1] (c1).resolve is empty: say what answer would settle the question",
      "related[0].ident 'a paper by Smith' is no arXiv id, DOI or URL",
      "related[0].connection is empty: how the work bears on a claim of the paper",
      "decisive is empty: a recommendation below 4 (borderline accept) names the comments that decided it",
      "confidence must be a whole number from 1 to 5",
    ]);
    expect(readerProblems(reading({ recommendation: 7, decisive: ["c9"] }), neurips)).toEqual([
      "recommendation must be one of 1, 2, 3, 4, 5, 6 (NeurIPS 2026 Main Track)", "decisive names 'c9', no key of your comments",
    ]);
  });

  it("the response answers every comment owed, once, and a pointer names a place the submission shows", () => {
    const r = panel();
    expect(Object.values(r.initial).flatMap((x) => ("comments" in x ? x.comments.map((c) => c.id) : []))).toEqual(["RC1", "RC2"]);
    const shown = (w: string) => w === "Section Results";
    const ok = researchOut.authorResponse([["RC1", "pointer", "Section Results"], ["RC2", "clarification", null]]);
    expect(responseProblems(ok, r, shown)).toEqual([]);
    expect(responseProblems(researchOut.authorResponse([["RC1", "pointer", null], ["RC1", "rebuttal", "Appendix Z"], ["RC9", "error", null]]), r, shown)).toEqual([
      "answers[0] (RC1) is a pointer: give its location in the submission",
      "answers[1]: RC1 is answered twice: one answer per comment",
      "answers[1] (RC1).location 'Appendix Z' is not in the submission as the reviewers read it: only what it shows counts as submitted (a section title, an appendix, a table, a supplementary file)",
      "answers[2].id 'RC9' is not a comment of the reviews",
      "answers has none for RC2: answer every comment that bears on a recommendation, and every question",
    ]);
  });

  it("a final reading says of each of the reviewer's owed points whether it is resolved, with its grounds", () => {
    const own = panel().initial["reviewer-1"] as Parameters<typeof finalProblems>[1];
    expect(finalProblems(researchOut.readerFinal([["RC1", "partly"], ["RC2", "resolved"]]), own, neurips)).toEqual([]);
    expect(finalProblems(researchOut.readerFinal([["RC1", "open"], ["RC3", "open"]], { recommendation: 0, changed: "" }), own, neurips)).toEqual([
      "points[1].id 'RC3' is not one of your points the authors owed an answer (RC1, RC2)",
      "points has none for RC2: say for each of your owed points whether it is resolved, partly resolved or open",
      "recommendation must be one of 1, 2, 3, 4, 5, 6 (NeurIPS 2026 Main Track)",
      "changed is empty: what kept or changed your recommendation",
    ]);
  });
});

// ------------------------------------------------------------------ the critic's sorting and your decision

const triageOut = (over: Partial<TriageOut> = {}) => researchOut.triage(
  [["RC1", "action", "w1"], ["RC2", "settled", null]], [researchOut.textWork("w1")], [researchOut.verifiedError("e1", ["RC1"], "w1")],
) as unknown as TriageOut;

describe("the critic's sorting", () => {
  it("gives every feedback id once, an action its work, each work the inputs of its kind, and an error its evidence and check", () => {
    const r = panel();
    expect(triageProblems({ ...triageOut() }, r, ["I1"])).toEqual([]);
    const bad: TriageOut = {
      feedback: [
        { id: "RC1", disposition: "action", reason: "", work: null },
        { id: "RC1", disposition: "declined", reason: "Outside the brief", work: "w1" },
        { id: "RC9", disposition: "settled", reason: "x", work: "w2" },
      ],
      work: [
        { key: "w1", kind: "literature", action: "Cite it", text: null, literature: { ident: "a paper", relevance: "", where: "Intro" }, code: null, experiment: null },
        { key: "w2", kind: "code", action: "Fix it", text: { passage: "p", convey: "c" }, literature: null, code: { experiment: "I7", result: "r", evidence: "e" }, experiment: null },
      ],
      errors: [{ key: "e1", feedback: [], claim: "", evidence: "Table 2", location: "Abstract", check: "", work: "w9" }],
      note: null,
    };
    expect(triageProblems(bad, r, ["I1"])).toEqual([
      "feedback[0] (RC1).reason is empty: what settled it, why it is declined, or what it needs",
      "feedback[0] (RC1) needs action: name its work item (work)",
      "feedback[1]: RC1 is given twice: each feedback id once",
      "feedback[1] (RC1) is declined: its work must be null",
      "feedback[2].id 'RC9' is not a feedback id of the reviews (RC1, RC2)",
      "feedback[2] (RC9) is settled: only a small text clarification may follow it",
      "feedback has none for RC2: give every feedback id once",
      "work[0] (w1).literature.ident 'a paper' is no arXiv id, DOI or URL",
      "work[0] (w1).literature: say why the work bears on the paper and where the paper needs it",
      "work[1] (w2) is code work: text must be null",
      "work[1] (w2).code.experiment 'I7' is no experiment of the run (I1)",
      "errors[0] (e1).feedback is empty: the feedback ids that raised it",
      "errors[0] (e1): give the claim it affects, the evidence that shows it and where it stands",
      "errors[0] (e1).check is empty: what a corrected version must show",
      "errors[0] (e1).work 'w9' is no key of work: name the work that corrects it",
    ]);
  });

  it("makes one work item of what several comments ask for: the same experiment, the same experiment's correction, the same work to cite", () => {
    const r = panel();
    const two = (work: Array<Record<string, unknown>>) => researchOut.triage([["RC1", "action", "w1"], ["RC2", "action", "w2"]], work) as unknown as TriageOut;
    const experiment = researchOut.experimentWork("w1");
    // The same comparison on the same plan, in other words' case and spacing, is the same experiment.
    const again = { ...experiment, key: "w2", experiment: { ...experiment.experiment, comparison: `  ${experiment.experiment.comparison.toUpperCase()}.` } };
    expect(triageProblems(two([experiment, again]), r, ["I1"])).toEqual([
      `work[1] (w2) asks for the experiment on I1's plan "${again.experiment.comparison.trim()}", as work[0] (w1) does: one work item, with every feedback id that asks for it leading to it`,
    ]);
    expect(triageProblems(two([researchOut.codeWork("w1"), researchOut.codeWork("w2", "I1", "Correct the seeds")]), r, ["I1"])).toEqual([
      "work[1] (w2) asks for a correction of I1's code (name every fault in one item), as work[0] (w1) does: one work item, with every feedback id that asks for it leading to it",
    ]);
    expect(triageProblems(two([researchOut.literatureWork("w1", "arXiv:2406.07791"), researchOut.literatureWork("w2", "arxiv:2406.07791")]), r, ["I1"])).toEqual([
      "work[1] (w2) asks for the work arxiv:2406.07791, as work[0] (w1) does: one work item, with every feedback id that asks for it leading to it",
    ]);
    // Another comparison is another experiment; both comments leading to one item is one job, with both ids.
    const other = { ...experiment, key: "w2", experiment: { ...experiment.experiment, comparison: "The idea on a second judge" } };
    expect(triageProblems(two([experiment, other]), r, ["I1"])).toEqual([]);
    const one = researchOut.triage([["RC1", "action", "w1"], ["RC2", "action", "w1"]], [experiment]) as unknown as TriageOut;
    expect(triageProblems(one, r, ["I1"])).toEqual([]);
    expect(commitTriage(one, { name: "critic-1", sameCli: false }, "2026-12-07T10:00:00.000Z").work).toMatchObject([{ id: "W1", kind: "experiment", feedback: ["RC1", "RC2"] }]);
  });

  it("is committed with agentduo's ids: W for the work (with the feedback that leads to it), E for the errors", () => {
    const t = commitTriage(triageOut(), { name: "critic-1", sameCli: false }, "2026-12-07T10:00:00.000Z");
    expect(t.feedback).toEqual([
      { id: "RC1", disposition: "action", reason: "As the discussion shows for RC1", work: "W1" }, { id: "RC2", disposition: "settled", reason: "As the discussion shows for RC2", work: null },
    ]);
    expect(t.work).toMatchObject([{ id: "W1", kind: "text", feedback: ["RC1"], outcome: null }]);
    expect(t.errors).toMatchObject([{ id: "E1", feedback: ["RC1"], work: "W1", checks: {} }]);
    // The version read is checked for no error: each is open there; a version the critic found resolved is not.
    expect(openErrors(t, 1).map((e) => e.id)).toEqual(["E1"]);
    t.errors[0]!.checks["3"] = { status: "resolved", grounds: "g", by: "critic-1" };
    expect(openErrors(t, 3)).toEqual([]);
  });
});

describe("the revision plan", () => {
  /** A panel whose sorting proposes `n` items of text work. */
  function plan(n: number) {
    const r = panel();
    const t = commitTriage({ ...triageOut(), work: Array.from({ length: n }, (_, i) => researchOut.textWork(`w${i + 1}`, `Clarify ${i + 1}`)) as unknown as TriageOut["work"], errors: [],
      feedback: [{ id: "RC1", disposition: "action", reason: "r", work: "w1" }] }, { name: "critic-1", sameCli: false }, "2026-12-07T10:00:00.000Z");
    return { r, t };
  }
  const answer = (questionId: string, optionIds: string[], otherText: string | null = null) => ({ questionId, optionIds, otherText });

  it("asks all, choose or skip; then pages of five with “None on this page”; then a summary", () => {
    const { r, t } = plan(7);
    expect(revisionQuestion(r, t).options.map((o) => o.label)).toEqual(["Approve all", "Choose items", "Skip revision"]);
    r.selection = { page: 0, chosen: [], notes: [] };
    const first = revisionQuestion(r, t);
    expect(first).toMatchObject({ header: "Revision 1/2", multiSelect: true });
    expect(first.options.map((o) => o.id)).toEqual(["W1", "W2", "W3", "W4", "W5", "none"]);
    r.selection = { page: 1, chosen: ["W2"], notes: [] };
    expect(revisionQuestion(r, t).options.map((o) => o.id)).toEqual(["W6", "W7", "none"]);
    r.selection = { page: 2, chosen: ["W2", "W7"], notes: [] };
    expect(revisionQuestion(r, t)).toMatchObject({ header: "Revision", options: [{ label: "Confirm selection" }, { label: "Change selection" }, { label: "Skip revision" }] });
  });

  it("takes “None on this page” alone, leaves the decision pending on your words alone, and never lets your words change the choice", () => {
    const { r, t } = plan(7);
    expect(revisionAnswer(r, t, answer("decision", [], "What would W3 take?"))).toEqual({ kind: "again", problem: null, selection: null });
    expect(revisionAnswer(r, t, answer("decision", ["all"], "Prioritize W3"))).toMatchObject({ kind: "decided", approval: { work: ["W1", "W2", "W3", "W4", "W5", "W6", "W7"], note: "Prioritize W3" } });
    expect(revisionAnswer(r, t, answer("decision", ["skip"]))).toMatchObject({ kind: "decided", approval: { work: [], skipped: true } });
    expect(revisionAnswer(r, t, answer("decision", ["choose"]))).toEqual({ kind: "next", selection: { page: 0, chosen: [], notes: [] } });
    r.selection = { page: 0, chosen: [], notes: [] };
    expect(revisionAnswer(r, t, answer("items", ["W1", "none"]))).toMatchObject({ kind: "again", problem: "“None on this page” goes alone: choose items, or none." });
    expect(revisionAnswer(r, t, answer("items", ["W3"], "Prioritize W3, drop the others"))).toEqual({ kind: "next", selection: { page: 1, chosen: ["W3"], notes: ["Prioritize W3, drop the others"] } });
    r.selection = { page: 1, chosen: ["W3"], notes: ["Prioritize W3, drop the others"] };
    expect(revisionAnswer(r, t, answer("items", ["none"]))).toEqual({ kind: "next", selection: { page: 2, chosen: ["W3"], notes: ["Prioritize W3, drop the others"] } });
    r.selection = { page: 2, chosen: ["W3"], notes: ["Prioritize W3, drop the others"] };
    expect(revisionAnswer(r, t, answer("summary", ["confirm"]))).toMatchObject({
      kind: "decided", approval: { work: ["W3"], omitted: ["W1", "W2", "W4", "W5", "W6", "W7"], skipped: false, note: "Prioritize W3, drop the others" },
    });
    expect(revisionAnswer(r, t, answer("summary", ["change"]))).toMatchObject({ kind: "next", selection: { page: 0, chosen: [] } });
  });

  it("the autopilot approves all only when you let it: an older autopilot, or yours to approve, leaves it to you", () => {
    const { r, t } = plan(2);
    const request = { questions: [revisionQuestion(r, t)] } as unknown as Parameters<typeof autopilotAnswers>[2];
    const w = { kind: "revision" as const, requestId: "q1", subject: "P1" };
    const state = (revisions: "user" | "autopilot" | null | undefined) => emptyResearch({
      stage: 3, autopilot: { on: true, held: null, place: "local", remote: null, keyReady: false, ...(revisions === undefined ? {} : { revisions }) } as never,
    });
    expect(autopilotAnswers(state("autopilot"), w, request)).toEqual([{ questionId: "decision", optionIds: ["all"], otherText: null }]);
    expect(autopilotAnswers(state("user"), w, request)).toBeNull();
    expect(autopilotAnswers(state(undefined), w, request)).toBeNull();
    expect(autopilotAnswers(state(null), w, request)).toBeNull();
  });
});
