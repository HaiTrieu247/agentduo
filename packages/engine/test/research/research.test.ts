// Research runs end to end: the advisor, the PI, scouts and critics as fake CLIs (packages/engine/test/fake-agent.mjs), a
// decider that answers the approvals, and recorded answers of arXiv and Crossref in place of the network.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClarificationRequest, ClarificationResponse } from "../../src/clarification/clarification.js";
import { EventBus, type ClarificationDecider, type DuoEvent } from "../../src/events.js";
import type { ResearchPhase } from "../../src/research/model.js";
import { ResearchRun } from "../../src/research/research.js";
import { testConfig, userDataEnv } from "../helpers/config.js";
import { FakeClis } from "../helpers/fake-clis.js";
import { researchOut } from "../helpers/research-builders.js";
import { tempDir } from "../helpers/tmp.js";

let t: { path: string; cleanup(): void };
let fake: FakeClis;
let workspace: string;
let events: DuoEvent[];
let bus: EventBus;

beforeEach(() => {
  t = tempDir();
  fake = new FakeClis(t.path).install();
  workspace = join(t.path, "study");
  mkdirSync(workspace);
  bus = new EventBus();
  events = [];
  bus.on((e) => events.push(e));
});
afterEach(() => {
  fake.restore();
  t.cleanup();
});

/**
 * Answers every request with its first option (approve), or with `script`'s answer for its header: an option, or your own
 * words alone (a question of one answer takes an option or words, not both, as the screens send it).
 */
function decider(script: Record<string, Array<{ option: number | number[]; text?: string }>> = {}): ClarificationDecider & { asked: ClarificationRequest[] } {
  const asked: ClarificationRequest[] = [];
  return {
    asked,
    askClarification: async ({ request }): Promise<ClarificationResponse> => {
      asked.push(request);
      const q = request.questions[0]!;
      const next = script[q.header]?.shift() ?? { option: 0 };
      const picked = next.text && !q.multiSelect ? [] : (Array.isArray(next.option) ? next.option : [next.option]).map((i) => q.options[i]!.id);
      return { kind: "answered", answers: request.questions.map((qq) => ({ questionId: qq.id, optionIds: qq === q ? picked : [qq.options[0]!.id], otherText: qq === q ? next.text ?? null : null })) };
    },
  };
}

function researchRun(o: { decider?: ClarificationDecider; request?: string } = {}) {
  const cfg = testConfig(fake, { gates: [] });
  return ResearchRun.create({
    runsDir: join(workspace, ".agentduo", "runs"), request: o.request ?? "What is known about position bias in LLM judges?", cfg, workspace, bus,
    decider: o.decider, env: { ...process.env, ...userDataEnv(join(t.path, "data")) },
  });
}

/** Stops the run as soon as it reaches `phase` (the later phases are other tests'). */
function stopAt(run: ResearchRun, phase: ResearchPhase): void {
  bus.on((e) => {
    if (e.type === "research.phase" && e.phase === phase) run.stop();
  });
}

describe("a research run: the brief", () => {
  it("goes from the user's question to an approved brief, asked through the decider, then starts the survey", async () => {
    fake.setScenario({ research_advisor_conversation: [{ output: researchOut.advisor.brief() }] });
    const d = decider();
    const run = researchRun({ decider: d });
    stopAt(run, "SURVEY");
    expect(await run.run()).toBe("stopped");
    expect(run.state.approvedBrief).toBe(1);
    expect(run.state.phase).toBe("SURVEY");
    expect(d.asked).toHaveLength(1);
    expect(d.asked[0]).toMatchObject({ source: "research", researchRunId: run.id, member: "advisor", agent: "codex" });
    expect(d.asked[0]!.questions[0]).toMatchObject({ header: "Brief" });
    const [call] = fake.calls("research_advisor_conversation");
    expect(call).toMatchObject({ backend: "codex", member: "advisor" });
    expect(call!.prompt).toContain("What is known about position bias in LLM judges?");
    expect(call!.args).toContain("--skip-git-repo-check");
    expect(events.find((e) => e.type === "research.document")).toMatchObject({ kind: "brief", title: "Brief v1: Position bias in LLM judges" });
    expect(events.filter((e) => e.type === "research.message" && e.from === "advisor").map((e) => (e as { text: string }).text)).toEqual(["Here is the brief."]);
    expect(run.state.decisions.map((x) => x.kind)).toEqual(["brief"]);
    expect(run.state.members.map((m) => `${m.name}:${m.cli}`)).toEqual(["advisor:codex", "pi:claude", "scout-1:claude", "scout-2:codex", "critic-1:codex", "critic-2:claude"]);
  });

  it("asks the advisor's questions through the decider, and the answers reach the advisor's next turn", async () => {
    fake.setScenario({ research_advisor_conversation: [{ output: researchOut.advisor.questions() }, { output: researchOut.advisor.brief() }] });
    const d = decider({ Field: [{ option: 1 }] });
    const run = researchRun({ decider: d });
    stopAt(run, "SURVEY");
    await run.run();
    expect(d.asked.map((r) => r.questions[0]!.header)).toEqual(["Field", "Brief"]);
    const second = fake.calls("research_advisor_conversation")[1]!;
    expect(second.prompt).toContain("Which field? → Vision");
    expect(run.state.approvedBrief).toBe(1);
  });

  it("asking for changes sends the advisor back with your words, and the revised brief is asked again", async () => {
    fake.setScenario({ research_advisor_conversation: [{ output: researchOut.advisor.brief() }, { output: researchOut.advisor.brief({ title: "Position bias in code judges" }) }] });
    const d = decider({ Brief: [{ option: 1, text: "Focus on judges of code" }] });
    const run = researchRun({ decider: d });
    stopAt(run, "SURVEY");
    await run.run();
    expect(run.state.briefs.map((b) => [b.version, b.declined ?? false])).toEqual([[1, true], [2, false]]);
    expect(run.state.approvedBrief).toBe(2);
    expect(fake.calls("research_advisor_conversation")[1]!.prompt).toContain("Focus on judges of code");
  });

  it("refuses a brief without criteria and tells the advisor what to correct", async () => {
    fake.setScenario({ research_advisor_conversation: [{ output: researchOut.advisor.brief({ criteria: [] }) }, { output: researchOut.advisor.brief() }] });
    const run = researchRun({ decider: decider() });
    stopAt(run, "SURVEY");
    await run.run();
    const retry = fake.calls("research_advisor_conversation")[1]!;
    expect(retry.prompt).toContain("brief.criteria: give at least one criterion for choosing between ideas (K1, K2…)");
    expect(run.state.approvedBrief).toBe(1);
  });

  it("without a decider it waits for the brief's approval, and a later run asks it", async () => {
    fake.setScenario({ research_advisor_conversation: [{ output: researchOut.advisor.brief() }] });
    const first = researchRun();
    expect(await first.run()).toBe("waiting");
    expect(first.state.waiting).toMatchObject({ kind: "brief" });
    const d = decider();
    const again = ResearchRun.resume({ runsDir: join(workspace, ".agentduo", "runs"), id: first.id, workspace, bus, decider: d, env: { ...process.env, ...userDataEnv(join(t.path, "data")) } });
    stopAt(again, "SURVEY");
    await again.run();
    expect(d.asked.map((r) => r.id)).toEqual([first.state.waiting!.requestId]);
    expect(again.state.approvedBrief).toBe(1);
    expect(fake.calls("research_advisor_conversation")).toHaveLength(1);
  });

  it("a message while the run waits reaches the advisor", async () => {
    fake.setScenario({ research_advisor_conversation: [{ output: researchOut.advisor.questions() }, { output: researchOut.advisor.brief() }] });
    let release!: (r: ClarificationResponse) => void;
    const d: ClarificationDecider = { askClarification: ({ request }) => (request.questions[0]!.header === "Field" ? new Promise((r) => (release = r)) : decider().askClarification({ request })) };
    const run = researchRun({ decider: d });
    stopAt(run, "SURVEY");
    const done = run.run();
    await new Promise((r) => {
      const off = bus.on((e) => e.type === "clarification.requested" && (off(), r(null)));
    });
    run.message("Only papers from 2025 on, please.");
    release({ kind: "defer" });
    await done;
    expect(fake.calls("research_advisor_conversation")[1]!.prompt).toContain("Only papers from 2025 on, please.");
  });
});
