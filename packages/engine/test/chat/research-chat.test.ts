// /research in the chat: a research run in the background, plain messages to its advisor, Esc and /resume, status, undo.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Chat, type ChatUi } from "../../src/chat/chat.js";
import { parseInput } from "../../src/chat/commands.js";
import type { Autopilot } from "../../src/research/model.js";
import { ResearchRun } from "../../src/research/research.js";
import { ResearchStore } from "../../src/research/state.js";
import { EventBus, type DuoEvent, type ModelMap } from "../../src/events.js";
import { testConfig } from "../helpers/config.js";
import { FakeClis } from "../helpers/fake-clis.js";
import type { ClarificationRequest, ClarificationResponse } from "../../src/clarification/clarification.js";
import { pickFirst, ScriptedClarifier, ScriptedDecider } from "../helpers/harness.js";
import { outClaim, outSource, researchOut } from "../helpers/research-builders.js";
import { tempDir } from "../helpers/tmp.js";
import { waitUntil } from "../helpers/wait.js";

class FakeUi implements ChatUi {
  readonly lines: string[] = [];
  info(text: string): void {
    this.lines.push(text);
  }
  setStatus(): void {}
  setMode(): void {}
  setRecipient(): void {}
  setModels(_m: ModelMap): void {}
  exit(): void {}
}

let t: { path: string; cleanup(): void };
let fake: FakeClis;
let workspace: string;
let runsDir: string;
let bus: EventBus;
let ui: FakeUi;
let events: DuoEvent[];
const chats: Chat[] = [];

beforeEach(() => {
  t = tempDir();
  workspace = join(t.path, "study");
  mkdirSync(workspace);
  runsDir = join(workspace, ".agentduo", "runs");
  fake = new FakeClis(t.path).install();
  bus = new EventBus();
  events = [];
  bus.on((e) => events.push(e));
  ui = new FakeUi();
});
afterEach(async () => {
  for (const chat of chats.splice(0)) await chat.stop();
  fake.restore();
  t.cleanup();
});

const arxiv = readFileSync(join(import.meta.dirname, "..", "fixtures", "research", "arxiv-batch.xml"), "utf8");
const recorded = (async (input: string | URL | Request) =>
  (String(input instanceof Request ? input.url : input).includes("export.arxiv.org") ? new Response(arxiv) : new Response("not recorded", { status: 503 }))) as typeof fetch;

/** The first option of every question, except at a gate between two phases: "Stop here". */
const stopAtGates = (r: ClarificationRequest): ClarificationResponse => {
  const q = r.questions[0]!;
  return q.header !== "Next phase" ? pickFirst(r) : { kind: "answered", answers: [{ questionId: q.id, optionIds: [q.options.at(-1)!.id], otherText: null }] };
};
let clarifier: ScriptedClarifier;

const newChat = (o: { conversationId?: string } = {}) => {
  const cfg = testConfig(fake, { gates: [] });
  cfg.research.max_parallel = 1;
  cfg.research.limits.max_idea_rounds = 1;
  const chat = new Chat({
    cfg, workspace, runsDir, configFile: join(workspace, ".agentduo", "config.yaml"), userConfigFile: join(t.path, "xdg", "agentduo", "config.yaml"),
    bus, decider: new ScriptedDecider(), ui, clarifier: (clarifier = new ScriptedClarifier([stopAtGates])), researchFetch: recorded,
    ...(o.conversationId ? { conversationId: o.conversationId } : {}),
  });
  chats.push(chat);
  return chat;
};

const idea = (key: string, title: string) => ({ key, gap: "G1", title, hypothesis: `${title} works`, prediction: "p", approach: "a", nearest: [{ source: "S1", difference: "d" }], pitch: title });
const novel = (ids: string[]) => ({ output: { verdicts: ids.map((id) => ({ idea: id, verdict: "novel", closest: ["S1"], duplicate_of: null, note: null })), sources: [] } });

/** One topic, one gap, three ideas, one plan: from the question to the signed dossier. */
const scenario = (survey: Record<string, unknown> = {}) => ({
  research_advisor_conversation: [{ output: researchOut.advisor.brief() }, { output: researchOut.advisor.none("Noted: 2025 on.") }],
  research_topics: [{ output: researchOut.topics(["scout-1"]) }],
  "research_survey:scout-1": [{
    activities: [{ tool: "WebSearch", input: { query: "position bias" } }],
    output: researchOut.survey({ sources: [outSource("s1", "2502.18864", "Accelerating scientific discovery with Co-Scientist")], claims: [outClaim("c1", "Debates remove position bias [s1].", "s1")] }),
    ...survey,
  }],
  "research_support:critic-1": [{ output: researchOut.support(["C1"]) }],
  research_gaps: [{ output: { gaps: [{ key: "g1", statement: "Nobody swaps twice", kind: "unexplored", nearest: ["S1"], why_open: "Only once [C1].", rests_on: ["C1"] }], sources: [], claims: [] } }],
  research_gap_check: [{ output: researchOut.gapCheck(["G1"]) }],
  "research_ideas:scout-1": [{ output: { ideas: [idea("i1", "Double swap"), idea("i2", "Vote")], sources: [] } }],
  "research_ideas:scout-2": [{ output: { ideas: [idea("i1", "Debate")], sources: [] } }],
  "research_novelty:critic-1": [novel(["I1", "I2"])],
  "research_novelty:critic-2": [novel(["I3"])],
  "research_ranking:critic-1": [{ output: researchOut.ranking(["I1", "I2", "I3"]) }],
  "research_ranking:critic-2": [{ output: researchOut.ranking(["I1", "I2", "I3"]) }],
  research_advisor_ideas: [{ output: researchOut.advisor.none("Three ideas.") }],
  research_plan: [{ output: researchOut.plan() }],
  research_critique: [{ output: researchOut.critique("pass") }],
  research_advisor_summary: [{ output: researchOut.advisor.summary() }],
});

describe("/research in the chat", () => {
  it("parses a question and the research run's own words", () => {
    expect(parseInput("/research How do judges fail?")).toEqual({ kind: "research", action: "start", question: "How do judges fail?" });
    expect(parseInput("/research status")).toEqual({ kind: "research", action: "status" });
    expect(parseInput("/research abort")).toEqual({ kind: "research", action: "abort" });
    expect(parseInput("/research undo")).toEqual({ kind: "research", action: "undo", runId: null });
    expect(parseInput("/research continue")).toEqual({ kind: "research", action: "continue", runId: null });
    expect(parseInput("/research continue 20261125-101500-x")).toEqual({ kind: "research", action: "continue", runId: "20261125-101500-x" });
    expect(parseInput("/research status of LLM judges")).toEqual({ kind: "research", action: "start", question: "status of LLM judges" });
    expect(parseInput("/research autopilot on")).toEqual({ kind: "research", action: "autopilot", on: true });
    expect(parseInput("/research autopilot OFF")).toEqual({ kind: "research", action: "autopilot", on: false });
    expect(parseInput("/research autopilot for the paper")).toEqual({ kind: "research", action: "start", question: "autopilot for the paper" });
    expect(parseInput("/research")).toMatchObject({ kind: "usage" });
  });

  it("runs the research in the background, sends plain messages to the advisor, writes the signed dossier, and undo takes it out", async () => {
    fake.setScenario(scenario({ sleep: 1500 }));
    const chat = newChat();
    await chat.submit("/research What is known about position bias in LLM judges?");
    expect(ui.lines.at(-1)).toContain("Your messages now go to the advisor");
    await waitUntil(() => events.some((e) => e.type === "research.phase" && e.phase === "SURVEY"));
    await chat.submit("Only papers from 2025 on, please.");
    await chat.idle();
    expect(events.some((e) => e.type === "research.message" && e.from === "user" && e.text === "Only papers from 2025 on, please.")).toBe(true);
    expect(fake.calls("research_advisor_conversation")[1]!.prompt).toContain("Only papers from 2025 on, please.");
    const dir = join(workspace, "research", "position-bias-in-llm-judges");
    expect(existsSync(join(dir, "README.md"))).toBe(true);
    // Where the dossier went is the advisor's last answer, not a line of agentduo's.
    expect(ui.lines.some((l) => l.startsWith("The dossier is in"))).toBe(false);
    const last = events.filter((e) => e.type === "research.message" && e.from === "advisor").at(-1) as { text: string };
    expect(last.text).toContain("(research/position-bias-in-llm-judges/README.md)");
    await chat.submit("/research status");
    expect(ui.lines.at(-1)).toContain("DONE");
    // You stopped at the gate to the experiments: /research continue asks it again.
    expect(clarifier.seen.filter((r) => r.questions[0]!.header === "Next phase")).toHaveLength(1);
    await chat.submit("/research continue");
    expect(ui.lines.some((l) => l.includes("goes on. Your messages go to the advisor"))).toBe(true);
    await chat.idle();
    expect(clarifier.seen.filter((r) => r.questions[0]!.header === "Next phase")).toHaveLength(2);
    await chat.submit("/research continue 20990101-000000-none");
    expect(ui.lines.at(-1)).toBe("No research run 20990101-000000-none.");
    await chat.submit("/research undo");
    expect(ui.lines.at(-1)).toContain("removed");
    expect(existsSync(dir)).toBe(false);
  });

  it("stops on Esc, and /resume continues the conversation's own research run", async () => {
    fake.setScenario(scenario({ sleep: 3000 }));
    const chat = newChat();
    await chat.submit("/research What is known about position bias in LLM judges?");
    await waitUntil(() => events.some((e) => e.type === "research.member" && e.state === "busy" && e.job === "survey"));
    chat.escape();
    await chat.idle();
    expect(ui.lines.at(-1)).toContain("The research team stopped. /resume continues it");
    fake.setScenario(scenario());
    // Settings → Research saved meanwhile (the host has the chat follow the files): the PI on another model.
    const files = testConfig(fake, { gates: [] });
    files.research.members = files.research.members.map((e) => (e.role === "pi" ? { ...e, model: "fable" } : e));
    const before = fake.calls().filter((c) => c.member === "pi").length;
    chat.followCrew(files);
    await chat.submit("/resume");
    expect(ui.lines.some((l) => l.includes("goes on. Your messages go to the advisor"))).toBe(true);
    expect(ui.lines).toContain("This research run takes the new configuration from each member's next call: pi: model Newest Opus (opus) → Newest Fable (fable).");
    await chat.idle();
    expect(existsSync(join(workspace, "research", "position-bias-in-llm-judges", "README.md"))).toBe(true);
    const pi = fake.calls().filter((c) => c.member === "pi").slice(before);
    expect(pi.length).toBeGreaterThan(0);
    for (const c of pi) expect(c.args[c.args.indexOf("--model") + 1]).toBe("fable");
  });

  it("a run its autopilot drives goes on by itself when its conversation opens again; one it handed back is only told", async () => {
    const autopilot = (over: Partial<Autopilot> = {}): Autopilot => ({
      on: true, at: "2026-12-01T00:00:00.000Z", place: "local", remote: null, hours: 12, runMinutes: 120, parallel: null, budget: { tokens: 20e6, cost: null },
      paper: "As the plans suggest", retries: 0, held: null, checked: null, keyReady: false, serverProblem: null, guided: false, ...over,
    });
    const cfg = testConfig(fake, { gates: [] });
    const { store, state } = ResearchRun.create({ runsDir, request: "What is known about position bias in LLM judges?", cfg, workspace, bus: new EventBus(), conversationId: "conv-ap" });
    Object.assign(state, { conversationId: "conv-ap", stage: 2, phase: "EXPERIMENTS", autopilot: autopilot({ held: "the token limit (100 tokens) was reached" }) });
    store.save(state);
    let chat = newChat({ conversationId: "conv-ap" });
    await chat.greet();
    expect(ui.lines.at(-1)).toBe(`Research run ${state.id} (What is known about position bias in LLM judges?) is stopped in EXPERIMENTS. Its autopilot stopped: the token limit (100 tokens) was reached. Type /resume to continue it.`);
    await chat.idle();
    expect(events.some((e) => e.type.startsWith("research."))).toBe(false);
    await chat.stop();
    // Off hands the decisions back, without running it.
    chat = newChat({ conversationId: "conv-ap" });
    await chat.submit("/research autopilot off");
    expect(ui.lines.at(-1)).toBe("Autopilot off: the run asks you again at each step.");
    expect(new ResearchStore(runsDir, state.id).load().autopilot).toMatchObject({ on: false });
    await chat.stop();
    // Driven and not held: it goes on as soon as the conversation opens.
    store.save({ ...store.load(), autopilot: autopilot() });
    events.length = 0;
    chat = newChat({ conversationId: "conv-ap" });
    await chat.greet();
    expect(ui.lines.at(-1)).toBe(`Research run ${state.id} (What is known about position bias in LLM judges?) goes on by itself: its autopilot drives. Esc stops it; /research autopilot off hands the decisions back to you.`);
    await waitUntil(() => events.some((e) => e.type === "research.started"));
    expect(events.find((e) => e.type === "research.phase")).toMatchObject({ phase: "EXPERIMENTS" });
    expect(ui.lines.some((l) => l.startsWith("Budget:"))).toBe(false);
  });

  it("/research autopilot needs a run of this conversation in its experiments", async () => {
    const chat = newChat();
    await chat.submit("/research autopilot on");
    expect(ui.lines.at(-1)).toBe("No research run of this conversation is going on: the autopilot is chosen at the gate to the experiments.");
  });
});
