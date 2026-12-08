import { describe, expect, it } from "vitest";
import { defaultConfig } from "../../src/config/config.js";
import { RESEARCH_DEFAULTS, researchConfigErrors, researchMembers, type ResearchConfig } from "../../src/research/config.js";
import { TEAM_DEFAULTS } from "../../src/team/config.js";

const levels = TEAM_DEFAULTS.levels;
const withMembers = (members: ResearchConfig["members"]): ResearchConfig => ({ ...structuredClone(RESEARCH_DEFAULTS), members });

describe("research members", () => {
  it("the defaults: an advisor on Codex, a PI on Claude, a scout, a critic, an engineer and a reviewer on each CLI", () => {
    expect(researchMembers(RESEARCH_DEFAULTS, levels).map((m) => `${m.name}:${m.role}:${m.backend}`)).toEqual([
      "advisor:advisor:codex", "pi:pi:claude", "scout-1:scout:claude", "scout-2:scout:codex", "critic-1:critic:codex", "critic-2:critic:claude",
      "engineer-1:engineer:claude", "engineer-2:engineer:codex", "reviewer-1:reviewer:codex", "reviewer-2:reviewer:claude",
    ]);
    expect(researchMembers(RESEARCH_DEFAULTS, levels).filter((m) => m.role === "reviewer").every((m) => m.level === "senior")).toBe(true);
    expect(researchConfigErrors(RESEARCH_DEFAULTS, levels)).toEqual([]);
  });

  it("a member takes its level's model and effort on its CLI, and its own over them", () => {
    const [advisor, pi] = researchMembers(withMembers([
      { role: "advisor", level: "senior", cli: "codex" },
      { role: "pi", level: "senior", cli: "claude", model: "opus", effort: "max", args: ["--x"] },
      { role: "scout", level: "mid", cli: "claude" }, { role: "critic", level: "mid", cli: "codex" },
    ]), levels);
    expect(advisor).toMatchObject({ level: "senior", model: levels.senior!.codex?.model ?? null, effort: levels.senior!.codex?.effort ?? null, args: [] });
    expect(pi).toMatchObject({ model: "opus", effort: "max", args: ["--x"] });
  });

  it("names a member by its role, numbering scouts and critics, or by the name it is given", () => {
    const names = researchMembers(withMembers([
      { role: "advisor", level: "senior", cli: "codex", name: "ada" }, { role: "pi", level: "senior", cli: "claude" },
      { role: "scout", level: "mid", cli: "claude", count: 3 }, { role: "critic", level: "senior", cli: "codex" },
    ]), levels).map((m) => m.name);
    expect(names).toEqual(["ada", "pi", "scout-1", "scout-2", "scout-3", "critic-1"]);
  });
});

describe("researchConfigErrors", () => {
  it("needs exactly one advisor and one PI, and at least one scout and one critic", () => {
    expect(researchConfigErrors(withMembers([{ role: "scout", level: "mid", cli: "claude", count: 2 }]), levels)).toEqual([
      "research.members must have exactly one advisor",
      "research.members must have exactly one pi",
      "research.members must have at least one critic",
    ]);
    expect(researchConfigErrors(withMembers([
      { role: "advisor", level: "senior", cli: "codex" }, { role: "advisor", level: "senior", cli: "claude", name: "advisor-2" },
      { role: "pi", level: "senior", cli: "claude" }, { role: "scout", level: "mid", cli: "claude" }, { role: "critic", level: "mid", cli: "codex" },
    ]), levels)).toEqual(["research.members must have exactly one advisor (found 2: advisor, advisor-2)"]);
  });

  it("says what is wrong with a member entry", () => {
    const errors = researchConfigErrors(withMembers([
      { role: "advisor", level: "senior", cli: "codex" }, { role: "pi", level: "senior", cli: "claude" },
      { role: "scout", level: "expert", cli: "claude" }, { role: "critic", level: "mid", cli: "gemini" } as never,
      { role: "boss", level: "mid", cli: "codex" } as never, { role: "scout", level: "mid", cli: "codex", effort: "huge", name: "Bad Name" },
    ]), levels);
    expect(errors).toEqual([
      "research.members[2].level: unknown level 'expert' (levels: junior, mid, senior)",
      "research.members[3].cli must be one of codex, claude",
      "research.members[4].role must be one of advisor, pi, scout, critic, engineer, reviewer",
      "research.members[5].name must be lowercase letters, digits, '-' or '_' (at most 40), starting with a letter or digit",
      "research.members[5].effort must be one of minimal, low, medium, high, xhigh, max, or null",
      "research.members must have at least one critic",
    ]);
  });

  it("checks the limits and the sources", () => {
    const cfg = structuredClone(RESEARCH_DEFAULTS);
    cfg.limits.shortlist = 6;
    cfg.limits.max_topics = 0;
    cfg.max_parallel = 0;
    cfg.sources.resolvers = ["arxiv", "scholar" as never];
    cfg.sources.openalex_key_env = "";
    // A loop a critic ends may go on until the critic agrees; a count of ideas or runs may not.
    cfg.limits.max_plan_rounds = "until_agreed";
    cfg.limits.max_paper_rounds = "until agreed" as never;
    cfg.limits.max_idea_rounds = "until_agreed" as never;
    // Fix rounds too, and they may be none.
    cfg.limits.max_fix_rounds = "until_agreed";
    expect(researchConfigErrors(cfg, levels)).toEqual([
      "research.max_parallel must be a positive integer",
      "research.limits.max_topics must be a positive integer",
      "research.limits.max_idea_rounds must be a positive integer",
      "research.limits.max_paper_rounds must be a positive integer or until_agreed",
      "research.limits.shortlist must be between 1 and 5 (a question shows at most 6 options, one of them 'none')",
      "research.sources.resolvers: unknown resolver 'scholar' (resolvers: arxiv, crossref, openalex)",
      "research.sources.openalex_key_env must be the name of an environment variable, or null",
    ]);
  });

  it("is part of agentduo's configuration, defaults included", () => {
    expect(defaultConfig().research).toEqual(RESEARCH_DEFAULTS);
  });
});
