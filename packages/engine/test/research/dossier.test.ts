import { describe, expect, it } from "vitest";
import { checkTable, dossierProblems, renderDossier } from "../../src/research/dossier.js";
import type { ResearchState } from "../../src/research/model.js";
import { AT, claim, emptyResearch, gap, idea, plan, researchBrief, source, topic } from "../helpers/research-builders.js";

function done(over: Partial<ResearchState> = {}): ResearchState {
  return emptyResearch({
    phase: "DOSSIER", briefs: [researchBrief()], approvedBrief: 1,
    sources: [source("S1", "verified"), source("S2", "verified"), source("S3", "unchecked"), source("S4", "mismatch")],
    claims: [
      claim("C1"),
      claim("C2", { check: { status: "partly", basis: "full_text", by: "critic-2", sameCli: true, note: "only one benchmark" } }),
      claim("C3", { text: "A statement [S4].", sources: [{ source: "S4", quote: null, where: null, inAbstract: null }], mechanical: ["S4 is another work than the one cited (mismatch)"],
        check: { status: "unsupported", basis: "abstract", by: "critic-1", sameCli: false, note: "not what S4 says" } }),
      claim("C4", { withdrawn: true }),
      claim("C5", { kind: "inference", text: "So [C1].", sources: [], restsOn: ["C1"], in: "gap:G1", check: { status: "unchecked", basis: "none", by: null, sameCli: false, note: null } }),
    ],
    topics: [topic("T1")],
    gaps: [gap("G1", "open"), gap("G2", "closed")],
    ideas: [
      idea("I1"), idea("I2"),
      idea("I3", { novelty: { verdict: "known", closest: ["S2"], note: "S2 did exactly this", by: "critic-2", sameCli: false } }),
      idea("I4", { duplicateOf: "I1" }),
    ],
    rankings: [
      { by: "critic-1", cli: "codex", reversed: false, order: ["I1", "I2"], scores: { I1: { K1: 4, K2: 4 }, I2: { K1: 3, K2: 3 } }, notes: {} },
      { by: "critic-2", cli: "claude", reversed: true, order: ["I1", "I2"], scores: { I1: { K1: 5, K2: 3 }, I2: { K1: 3, K2: 2 } }, notes: {} },
    ],
    chosen: ["I1"], plans: [plan("I1")], outcome: "planned", summary: "One idea is worth trying [C1].",
    members: [{ name: "advisor", role: "advisor", cli: "codex", model: "gpt-5.5" }, { name: "scout-1", role: "scout", cli: "claude", model: null }],
    decisions: [{ kind: "brief", at: AT, text: "approved brief v1" }, { kind: "ideas", at: AT, text: "chose I1" }],
    ...over,
  });
}

describe("checkTable", () => {
  it("counts sources by status, and statements still in force by verdict and by what was read", () => {
    expect(checkTable(done())).toEqual({
      sources: { verified: 2, mismatch: 1, not_found: 0, unchecked: 1 },
      claims: { supported: 1, partly: 1, unsupported: 1, unchecked: 1 },
      basis: { full_text: 1, abstract: 2, none: 1 },
      mechanical: 1, sameCli: 1, withdrawn: 1,
    });
  });
});

describe("renderDossier", () => {
  const files = renderDossier(done());

  it("writes the dossier's files, one plan per chosen idea", () => {
    expect(Object.keys(files).sort()).toEqual(["README.md", "brief.md", "claims.json", "gaps.md", "ideas.md", "plans/I1.md", "sources.json", "sources.md", "survey.md"]);
  });

  it("the README gives the outcome, the summary, the check table and who did what", () => {
    const readme = files["README.md"]!;
    expect(readme).toContain("# Position bias in LLM judges");
    expect(readme).toContain("**Outcome:** a plan for 1 idea (I1)");
    expect(readme).toContain("One idea is worth trying [C1].");
    expect(readme).toContain("| Sources | 2 verified · 1 another work · 0 not found · 1 unchecked |");
    expect(readme).toContain("| Statements | 1 supported · 1 partly · 1 unsupported · 1 not checked |");
    expect(readme).toContain("| advisor | advisor | codex | gpt-5.5 |");
    expect(readme).toContain("C2 (statement) was judged on its author's CLI");
    expect(readme).toContain("approved brief v1");
  });

  it("the survey shows every statement in force with its sources and verdict, and flags what failed", () => {
    const survey = files["survey.md"]!;
    expect(survey).toContain("## T1 · Topic T1");
    expect(survey).toContain("- **C1** Statement C1 [S1]. — S1 verified · supported (abstract)");
    expect(survey).toContain("- **C3** ⚠ A statement [S4]. — S4 another work · unsupported (abstract): not what S4 says · agentduo: S4 is another work than the one cited (mismatch)");
    expect(survey).not.toContain("C4");
  });

  it("gaps keep the closed ones, with what closed them", () => {
    expect(files["gaps.md"]).toContain("## G2 · Gap G2 (closed)");
    expect(files["gaps.md"]).toContain("Closed by: S2");
  });

  it("ideas list the ranking, then the dropped ideas and why", () => {
    const ideas = files["ideas.md"]!;
    expect(ideas).toMatch(/\| 1 \| I1 \| Idea I1 \| 1 \| 4 \| novel \| chosen \|/);
    expect(ideas).toContain("I3 · Idea I3: known (S2 did exactly this; closest: S2)");
    expect(ideas).toContain("I4 · Idea I4: a duplicate of I1");
  });

  it("a plan shows its status, the version frozen and its digest", () => {
    expect(files["plans/I1.md"]).toContain("**Status:** frozen (version 1, digest abc123)");
    expect(files["plans/I1.md"]).toContain("**Refutes it:** Bias stays above 10%");
  });

  it("a no-idea dossier still has the survey, the gaps and the dropped ideas, and no plan", () => {
    const f = renderDossier(done({ chosen: [], plans: [], outcome: "no_idea" }));
    expect(f["README.md"]).toContain("**Outcome:** no idea to plan");
    expect(Object.keys(f).some((k) => k.startsWith("plans/"))).toBe(false);
    expect(f["ideas.md"]).toContain("I3 · Idea I3: known");
  });

  it("table cells keep agents' pipes and new lines from breaking the table", () => {
    const f = renderDossier(done({ sources: [source("S1", "verified", { claimed: { title: "A | B\nC", authors: [], year: 2026 }, check: { status: "unchecked", resolver: null, canonical: null, at: AT, note: null } })] }));
    expect(f["sources.md"]).toContain("A \\| B C");
  });
});

describe("dossierProblems", () => {
  it("names every marker of the dossier that no ledger holds", () => {
    expect(dossierProblems(done())).toEqual([]);
    expect(dossierProblems(done({ summary: "See [C9] and [s1]." }))).toEqual(["README.md: [C9] is not in the ledger", "README.md: [s1] is not in the ledger"]);
  });
});

describe("a plan not written yet", () => {
  it("is in the dossier as such", () => {
    const f = renderDossier(emptyResearch({ briefs: [researchBrief()], approvedBrief: 1, ideas: [idea("I1")], chosen: ["I1"], plans: [plan("I1", { versions: [], critiques: [], status: "drafting", frozen: null })] }));
    expect(f["plans/I1.md"]).toBe("# Plan for I1 · Idea I1\n\n**Status:** not written yet\n");
  });
});
