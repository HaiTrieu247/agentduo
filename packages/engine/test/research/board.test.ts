import { describe, expect, it } from "vitest";
import { chooseCritic, gapsDone, researchJobs, surveyDone, type BoardContext } from "../../src/research/board.js";
import { RESEARCH_DEFAULTS, researchMembers } from "../../src/research/config.js";
import type { ResearchState } from "../../src/research/model.js";
import { TEAM_DEFAULTS } from "../../src/team/config.js";
import { claim, emptyResearch, gap, idea, plan, planBody, researchBrief, source, topic } from "../helpers/research-builders.js";

const members = researchMembers(RESEARCH_DEFAULTS, TEAM_DEFAULTS.levels);
const ctx = (over: Partial<BoardContext> = {}): BoardContext => ({ members, busy: new Set(), running: new Set(), shortlist: 5, maxDuels: 2, ...over });
const surveying = (over: Partial<ResearchState> = {}) => emptyResearch({ phase: "SURVEY", briefs: [researchBrief()], approvedBrief: 1, ...over });
const kinds = (s: ResearchState, c = ctx()) => researchJobs(s, c).map((j) => `${j.kind}${"member" in j ? `:${j.member}` : ""}${"unit" in j ? `:${j.unit}` : ""}`);

describe("chooseCritic", () => {
  it("takes a free critic on the other CLI than the author's", () => {
    expect(chooseCritic(members, "claude", new Set())).toMatchObject({ critic: { name: "critic-1", backend: "codex" }, sameCli: false });
    expect(chooseCritic(members, "codex", new Set())).toMatchObject({ critic: { name: "critic-2", backend: "claude" }, sameCli: false });
  });
  it("waits for that critic while it is busy, rather than take one on the author's CLI", () => {
    expect(chooseCritic(members, "claude", new Set(["critic-1"]))).toBeNull();
  });
  it("takes a critic on the author's CLI only when the team has no other, and says so", () => {
    const one = members.filter((m) => m.name !== "critic-1");
    expect(chooseCritic(one, "claude", new Set())).toMatchObject({ critic: { name: "critic-2" }, sameCli: true });
  });
});

describe("researchJobs in the survey", () => {
  it("first the PI names the topics", () => {
    expect(kinds(surveying())).toEqual(["topics:pi"]);
    expect(kinds(surveying(), ctx({ busy: new Set(["pi"]) }))).toEqual([]);
  });

  it("then each open topic's scout surveys it, unless it cannot search", () => {
    const s = surveying({ topics: [topic("T1", { status: "open", scout: "scout-1" }), topic("T2", { status: "open", scout: "scout-2" })] });
    expect(kinds(s)).toEqual(["survey:scout-1:T1", "survey:scout-2:T2"]);
    expect(kinds({ ...s, searchable: { "scout-2": "no" } })).toEqual(["survey:scout-1:T1"]);
  });

  it("agentduo looks up sources nobody looked up, one lookup at a time", () => {
    const s = surveying({ topics: [topic("T1")], sources: [source("S1", "unchecked", { check: { status: "unchecked", resolver: null, canonical: null, at: null, note: null } })] });
    expect(kinds(s)).toContain("resolve");
    expect(kinds(s, ctx({ running: new Set(["resolve::"]) }))).not.toContain("resolve");
  });

  it("a critic on the other CLI checks a topic's statements once their sources are looked up", () => {
    const pending = { status: "unchecked" as const, basis: "none" as const, by: null, sameCli: false, note: null };
    const s = surveying({ topics: [topic("T1", { scout: "scout-1" })], sources: [source("S1", "verified")], claims: [claim("C1", { check: pending })] });
    expect(kinds(s)).toEqual(["support:critic-1:T1"]);
    const unresolved = { ...s, sources: [source("S1", "unchecked", { check: { status: "unchecked", resolver: null, canonical: null, at: null, note: null } })] };
    expect(kinds(unresolved)).toEqual(["resolve"]);
  });

  it("an unsupported statement goes back to its scout once", () => {
    const bad = { status: "unsupported" as const, basis: "abstract" as const, by: "critic-1", sameCli: false, note: "no" };
    const s = surveying({ topics: [topic("T1", { scout: "scout-1" })], sources: [source("S1", "verified")], claims: [claim("C1", { check: bad })] });
    expect(kinds(s)).toEqual(["fix:scout-1:T1"]);
    expect(kinds({ ...s, claims: [claim("C1", { check: bad, fixTurn: true })] })).toEqual([]);
  });
});

describe("surveyDone", () => {
  const checked = { status: "supported" as const, basis: "abstract" as const, by: "critic-1", sameCli: false, note: null };
  it("needs every topic surveyed, every source looked up, every statement judged, and no fix owed", () => {
    const done = surveying({ topics: [topic("T1")], sources: [source("S1", "verified")], claims: [claim("C1", { check: checked })] });
    expect(surveyDone(done)).toBe(true);
    expect(surveyDone({ ...done, topics: [] })).toBe(false);
    expect(surveyDone({ ...done, topics: [topic("T1", { status: "open" })] })).toBe(false);
    expect(surveyDone({ ...done, sources: [source("S1", "unchecked", { check: { status: "unchecked", resolver: null, canonical: null, at: null, note: null } })] })).toBe(false);
    expect(surveyDone({ ...done, claims: [claim("C1", { check: { ...checked, status: "unchecked" } })] })).toBe(false);
    expect(surveyDone({ ...done, claims: [claim("C1", { check: { ...checked, status: "unsupported" } })] })).toBe(false);
    expect(surveyDone({ ...done, claims: [claim("C1", { check: { ...checked, status: "unsupported" }, fixTurn: true })] })).toBe(true);
    expect(surveyDone({ ...done, claims: [claim("C1", { check: { ...checked, status: "unchecked" }, withdrawn: true })] })).toBe(true);
  });
});

describe("researchJobs in the gaps", () => {
  const mapping = (over: Partial<ResearchState> = {}) => surveying({ phase: "GAPS", topics: [topic("T1")], sources: [source("S1", "verified")], claims: [claim("C1")], ...over });

  it("the PI maps the gaps, then a critic on the other CLI tries to close them", () => {
    expect(kinds(mapping())).toEqual(["gaps:pi"]);
    expect(kinds(mapping({ gaps: [gap("G1", "open", { check: null }), gap("G2", "open", { check: null })] }))).toEqual(["gap_check:critic-1:gaps"]);
  });

  it("the PI's own statements are checked like a scout's", () => {
    const pending = { status: "unchecked" as const, basis: "none" as const, by: null, sameCli: false, note: null };
    const s = mapping({ gaps: [gap("G1", "open")], claims: [claim("C1"), claim("C2", { kind: "inference", sources: [], restsOn: ["C1"], in: "gap:G1", by: "pi", check: pending })] });
    expect(kinds(s)).toEqual(["support:critic-1:gaps"]);
  });

  it("gapsDone needs every gap checked and every unclear gap surveyed again", () => {
    expect(gapsDone(mapping({ gaps: [gap("G1", "open"), gap("G2", "closed")] }))).toBe(true);
    expect(gapsDone(mapping({ gaps: [] }))).toBe(false);
    expect(gapsDone(mapping({ gaps: [gap("G1", "open", { check: null })] }))).toBe(false);
    expect(gapsDone(mapping({ gaps: [gap("G1", "unclear")] }))).toBe(false);
    expect(gapsDone(mapping({ gaps: [gap("G1", "unclear", { resurveyed: true, rechecked: true })] }))).toBe(true);
  });
});

describe("researchJobs in the ideas", () => {
  const ideating = (over: Partial<ResearchState> = {}) => surveying({
    phase: "IDEAS", topics: [topic("T1")], sources: [source("S1", "verified")], claims: [claim("C1")], gaps: [gap("G1", "open")], ideaRounds: 1, ...over,
  });

  it("every scout proposes once a round", () => {
    expect(kinds(ideating())).toEqual(["ideas:scout-1:r1", "ideas:scout-2:r1"]);
    expect(kinds(ideating({ proposals: ["1:scout-1"] }))).toEqual(["ideas:scout-2:r1"]);
  });

  it("a critic on the other CLI than each author checks its ideas' novelty", () => {
    const s = ideating({ proposals: ["1:scout-1", "1:scout-2"], ideas: [idea("I1", { by: "scout-1", novelty: null }), idea("I2", { by: "scout-2", novelty: null })] });
    expect(kinds(s)).toEqual(["novelty:critic-1:r1-scout-1", "novelty:critic-2:r1-scout-2"]);
  });

  it("once every idea is checked, two critics on different CLIs rank them, in opposite orders", () => {
    const s = ideating({ proposals: ["1:scout-1", "1:scout-2"], ideas: [idea("I1"), idea("I2"), idea("I3")] });
    expect(kinds(s)).toEqual(["ranking:critic-1:forward", "ranking:critic-2:reverse"]);
  });

  it("a pair the rankings disagree on near the cut is judged again by each critic", () => {
    const rank = (by: string, cli: "codex" | "claude", order: string[]) => ({ by, cli, reversed: by === "critic-2", order, scores: {}, notes: {} });
    const s = ideating({
      proposals: ["1:scout-1", "1:scout-2"], ideas: ["I1", "I2", "I3", "I4", "I5", "I6"].map((id) => idea(id)),
      rankings: [rank("critic-1", "codex", ["I1", "I2", "I3", "I4", "I5", "I6"]), rank("critic-2", "claude", ["I1", "I2", "I3", "I4", "I6", "I5"])],
    });
    expect(kinds(s)).toEqual(["duel:critic-1:I5|I6", "duel:critic-2:I5|I6"]);
  });
});

describe("researchJobs in the plans and the dossier", () => {
  const planning = (over: Partial<ResearchState> = {}) => surveying({ phase: "PLAN", ideas: [idea("I1"), idea("I2")], chosen: ["I1", "I2"], ...over });
  const drafting = (ideaId: string, over: Partial<ReturnType<typeof plan>> = {}) => plan(ideaId, { versions: [], critiques: [], status: "drafting", frozen: null, ...over });

  it("the PI writes each chosen idea's plan, one at a time", () => {
    expect(kinds(planning({ plans: [drafting("I1"), drafting("I2")] }))).toEqual(["plan:pi:I1"]);
  });

  it("a critic on the other CLI than the PI's criticises each new version; a plan sent back goes to the PI again", () => {
    const written = drafting("I1", { versions: [planBody()] });
    expect(kinds(planning({ plans: [written] }))).toEqual(["critique:critic-1:I1"]);
    const sentBack = drafting("I1", { versions: [planBody()], critiques: [{ version: 1, by: "critic-1", sameCli: false, verdict: "revise", issues: [] }] });
    expect(kinds(planning({ plans: [sentBack] }))).toEqual(["plan:pi:I1"]);
    expect(kinds(planning({ plans: [plan("I1")] }))).toEqual([]);
  });

  it("before the dossier, agentduo looks up once more every source it could not check", () => {
    expect(kinds(surveying({ phase: "DOSSIER" }))).toEqual(["recheck"]);
    expect(kinds(surveying({ phase: "DOSSIER", sourcesRetried: true }))).toEqual([]);
  });
});
