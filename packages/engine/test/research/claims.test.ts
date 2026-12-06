import { describe, expect, it } from "vitest";
import { addClaims, claimProblems, danglingMarkers, markerProblems, recheckClaims, rewriteMarkers, type IncomingClaim } from "../../src/research/claims.js";
import type { Claim, Source } from "../../src/research/model.js";

const src = (id: string, status: Source["check"]["status"], abstract: string | null = null): Source => ({
  id, ident: { kind: "arxiv", value: `2601.0000${id.slice(1)}` }, claimed: { title: `Work ${id}`, authors: [], year: 2026 }, addedBy: "scout-1",
  check: { status, resolver: "arxiv", canonical: abstract === null ? null : { title: `Work ${id}`, authors: [], year: 2026, venue: "arXiv", abstract }, at: "t", note: null },
});

const reported = (key: string, text: string, source: string, quote: string | null = null): IncomingClaim => ({
  key, kind: "reported", text, sources: [{ source, quote, where: null }], rests_on: [],
});
const inference = (key: string, text: string, rests: string[]): IncomingClaim => ({ key, kind: "inference", text, sources: [], rests_on: rests });

describe("rewriteMarkers", () => {
  it("turns a result's keys into the ledger's ids, also in a list, and leaves the rest", () => {
    expect(rewriteMarkers("A [c1] and [s2]; both [c1, s2]. Known [C7]. [x1] stays.", { c1: "C31", s2: "S12" }))
      .toBe("A [C31] and [S12]; both [C31, S12]. Known [C7]. [x1] stays.");
  });
});

describe("markerProblems", () => {
  it("names markers that point nowhere: a key the result does not define, an id the ledgers lack", () => {
    const sources = [src("S1", "verified")];
    expect(markerProblems("ok [s1] [S1]; bad [c4] and [S9]", { local: new Set(["s1"]), sources, claims: [] }, "summary")).toEqual([
      "summary: [c4] names no statement of your result",
      "summary: [S9] is not in the ledger",
    ]);
  });

  it("refuses a marker written as a pattern ([C…], [C...], [Cx]), alone or in a list", () => {
    const claims: Claim[] = [];
    addClaims(claims, [reported("c1", "x", "S1")], { by: "s", in: "survey:T1", sourceMap: {}, sources: [src("S1", "verified")] });
    expect(markerProblems("a [C…]. b [C...]. c [C1, Cx]. d [S…]. fine [C1].", { local: new Set(), sources: [src("S1", "verified")], claims }, "action.summary")).toEqual([
      "action.summary: [C…] is a placeholder, not an id; write the id of the statement itself, like [C1]",
      "action.summary: [C...] is a placeholder, not an id; write the id of the statement itself, like [C1]",
      "action.summary: [Cx] is a placeholder, not an id; write the id of the statement itself, like [C1]",
      "action.summary: [S…] is a placeholder, not an id; write the id of the source itself, like [S1]",
    ]);
  });
});

describe("claimProblems", () => {
  it("says what to correct before the statements are taken", () => {
    const problems = claimProblems([
      reported("c1", "fine", "s1"),
      reported("c1", "twice", "s1"),
      { key: "c2", kind: "reported", text: "no source", sources: [], rests_on: [] },
      reported("c3", "unknown source", "s7"),
      inference("c4", "rests on nothing", []),
      inference("c5", "rests on a stranger", ["c9", "C40"]),
      reported("C6", "global key", "s1"),
    ], { sourceKeys: new Set(["s1"]), sources: [], claims: [] });
    expect(problems).toEqual([
      "claims[1]: the key 'c1' is used twice; give every statement its own key",
      "claims[2]: a reported statement names at least one source",
      "claims[3]: source 's7' is not among your result's sources nor in the ledger",
      "claims[4]: an inference rests on at least one statement (rests_on)",
      "claims[5]: rests_on 'c9' is not one of your result's statements",
      "claims[5]: rests_on 'C40' is not in the ledger",
      "claims[6]: the key 'C6' is not of the form c1, c2…; C… ids are agentduo's",
    ]);
  });

  it("an inference may rest on the ledger's statements and on the result's own", () => {
    const known: Claim[] = [];
    addClaims(known, [reported("c1", "x", "S1")], { by: "scout-1", in: "survey:T1", sourceMap: {}, sources: [src("S1", "verified")] });
    expect(claimProblems([inference("c1", "y", ["C1", "c2"]), reported("c2", "z", "S1")], { sourceKeys: new Set(), sources: [src("S1", "verified")], claims: known })).toEqual([]);
  });
});

describe("addClaims", () => {
  it("gives statements ids of agentduo's, rewrites their references, and checks them mechanically", () => {
    const ledger: Claim[] = [];
    const sources = [src("S1", "verified", "We find that tournaments remove position bias in pairwise ranking."), src("S2", "not_found")];
    const r = addClaims(ledger, [
      reported("c1", "Tournaments remove position bias [s1].", "s1", "tournaments remove position bias"),
      reported("c2", "A paper that is not there says so.", "s2", "something"),
      inference("c3", "So ranking twice in opposite orders may do [c1].", ["c1"]),
    ], { by: "scout-1", in: "survey:T1", sourceMap: { s1: "S1", s2: "S2" }, sources });
    expect(r.map).toEqual({ c1: "C1", c2: "C2", c3: "C3" });
    const [c1, c2, c3] = ledger;
    expect(c1).toMatchObject({ id: "C1", text: "Tournaments remove position bias [S1].", sources: [{ source: "S1", inAbstract: true }], mechanical: [], by: "scout-1", in: "survey:T1",
      check: { status: "unchecked", basis: "none", by: null }, withdrawn: false, fixTurn: false });
    expect(c2!.mechanical).toEqual(["S2 does not exist (not_found)"]);
    expect(c2!.sources[0]!.inAbstract).toBeNull();
    expect(c3).toMatchObject({ text: "So ranking twice in opposite orders may do [C1].", restsOn: ["C1"], mechanical: [] });
  });

  it("a quote not in the abstract is recorded, never a failure", () => {
    const ledger: Claim[] = [];
    addClaims(ledger, [reported("c1", "x", "S1", "a sentence from section 4")], { by: "s", in: "survey:T1", sourceMap: {}, sources: [src("S1", "verified", "An abstract about other things.")] });
    expect(ledger[0]!.sources[0]!.inAbstract).toBe(false);
    expect(ledger[0]!.mechanical).toEqual([]);
  });

  it("with reuse, takes a statement the ledger holds at the same place word for word as that one, an inference once what it rests on is", () => {
    const ledger: Claim[] = [];
    const sources = [src("S1", "verified")];
    const at = { by: "pi", in: "plan:I1", sources, reuse: true };
    addClaims(ledger, [reported("c1", "Tournaments remove bias [s1].", "s1"), inference("c2", "So twice may do [c1].", ["c1"])], { ...at, sourceMap: { s1: "S1" } });
    // Elsewhere in the ledger, the same words are another statement.
    addClaims(ledger, [reported("c1", "Judges agree [S1].", "S1")], { ...at, in: "survey:T1", sourceMap: {} });
    const r = addClaims(ledger, [
      // White space aside, as the ledger has it once the result's keys are its ids.
      reported("c1", "Tournaments  remove bias [S1].", "S1"),
      inference("c2", "So twice may do [c1].", ["c1"]),
      reported("c3", "Judges agree [S1].", "S1"),
      inference("c4", "So twice may do [C1].", ["C1"]),
    ], { ...at, sourceMap: {} });
    expect(r.map).toEqual({ c1: "C1", c2: "C2", c3: "C4", c4: "C2" });
    expect(r.reused).toEqual(["C1", "C2"]);
    expect(r.added).toEqual(["C4"]);
    expect(ledger.map((c) => `${c.id} ${c.in}: ${c.text}`)).toEqual([
      "C1 plan:I1: Tournaments remove bias [S1].", "C2 plan:I1: So twice may do [C1].", "C3 survey:T1: Judges agree [S1].", "C4 plan:I1: Judges agree [S1].",
    ]);
    // A withdrawn statement is no longer the ledger's: given again, it is new.
    ledger[0]!.withdrawn = true;
    expect(addClaims(ledger, [reported("c1", "Tournaments remove bias [S1].", "S1")], { ...at, sourceMap: {} })).toMatchObject({ map: { c1: "C5" }, reused: [] });
    // Without reuse, as before: every statement is added.
    expect(addClaims(ledger, [reported("c1", "Judges agree [S1].", "S1")], { by: "pi", in: "plan:I1", sources, sourceMap: {} })).toMatchObject({ added: ["C6"], reused: [] });
  });
});

describe("recheckClaims", () => {
  it("follows the sources' lookups, withdrawn statements and circular inferences", () => {
    const sources = [src("S1", "unchecked")];
    const ledger: Claim[] = [];
    addClaims(ledger, [reported("c1", "x", "S1"), inference("c2", "y", ["c1"])], { by: "s", in: "survey:T1", sourceMap: {}, sources });
    sources[0]!.check.status = "mismatch";
    ledger[0]!.withdrawn = true;
    ledger.push({ ...structuredClone(ledger[1]!), id: "C3", restsOn: ["C4"] }, { ...structuredClone(ledger[1]!), id: "C4", restsOn: ["C3"] });
    recheckClaims(ledger, sources);
    expect(ledger.map((c) => c.mechanical)).toEqual([
      ["S1 is another work than the one cited (mismatch)"],
      ["rests on C1, which was withdrawn"],
      ["is part of a circular chain of inferences"],
      ["is part of a circular chain of inferences"],
    ]);
  });
});

describe("danglingMarkers", () => {
  it("lists every [C…] and [S…] of a text that no ledger holds", () => {
    const ledger: Claim[] = [];
    addClaims(ledger, [reported("c1", "x", "S1")], { by: "s", in: "survey:T1", sourceMap: {}, sources: [src("S1", "verified")] });
    expect(danglingMarkers("[C1] [S1] [C2, S5] [c1]", [src("S1", "verified")], ledger)).toEqual(["C2", "S5", "c1"]);
    expect(danglingMarkers("[C…] and [C1, C...]", [src("S1", "verified")], ledger)).toEqual(["C…", "C..."]);
  });
});
