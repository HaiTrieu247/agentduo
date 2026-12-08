import { describe, expect, it } from "vitest";
import type { AgentUsage } from "../src/system/usage.js";
import {
  activityText, budgetText, discussionAuthor, discussionDoing, discussionOutcome, discussionStepText, formatClock, formatCost, formatDuration, formatTokens, messageHeadline, partyLabel, roleLabel,
  resumeHint, resumeLabel, usageBar, usageReportText, usageRows, usageText, verdictText,
} from "../src/format.js";
import { decisionCommand, needsInput } from "../src/workflow/decisions.js";

describe("format", () => {
  it("formats durations, money and tokens", () => {
    expect([formatDuration(48), formatDuration(72), formatDuration(undefined)]).toEqual(["48s", "1m12s", ""]);
    expect(formatClock(72.9)).toBe("1:12");
    expect([formatCost(0.171), formatCost(0), formatCost(null)]).toEqual(["$0.17", "", ""]);
    expect([formatTokens(67_400), formatTokens(512), formatTokens(0)]).toEqual(["67k tok", "512 tok", ""]);
    expect([formatTokens(999_400), formatTokens(999_600), formatTokens(1_250_000)]).toEqual(["999k tok", "1M tok", "1.3M tok"]);
    expect(usageText(0.5, 2000)).toBe("$0.50 · 2k tok");
  });

  it("shows a run's budget in one line, the limits that are set, and a cost that leaves calls out as a lower bound", () => {
    expect(budgetText(null)).toBe("");
    expect(budgetText({ lines: [{ key: "tokens", used: 120_400, limit: 2_000_000 }, { key: "calls", used: 7, limit: 40 }, { key: "minutes", used: 12.7, limit: 60 }], unpricedCalls: 0 }))
      .toBe("budget 120k/2M tok · 7/40 calls · 12/60 min");
    expect(budgetText({ lines: [{ key: "cost", used: 1.2, limit: 5 }], unpricedCalls: 3 })).toBe("budget $1.20+/$5.00 (3 calls unpriced)");
    expect(budgetText({ lines: [{ key: "cost", used: 1.2, limit: 5 }], unpricedCalls: 0 })).toBe("budget $1.20/$5.00");
    expect(resumeHint("budget_exhausted")).toBe("allow one more allowance of the budget reached and go on");
  });

  it("says that a blocker takes something from you before it runs again, and a failure does not", () => {
    expect(["implementer_blocked", "no_progress", "agent_error", "max_review_rounds", undefined].map(needsInput)).toEqual([true, true, false, false, false]);
    expect([resumeLabel("implementer_blocked"), resumeLabel("no_progress"), resumeLabel("agent_error")]).toEqual(["Unblock and retry", "Unblock and retry", "Resume"]);
    expect(resumeHint("no_progress")).toBe("re-run this round with your note or the files you changed; with nothing new it does not run");
    expect(resumeHint("agent_error")).toBe("re-run the step that stopped");
    // A contradiction or pre-existing failures: resume is a choice of its own, which the label names.
    expect([resumeLabel("requirements_conflict"), resumeLabel("preexisting_failures")]).toEqual(["Implement as planned", "Accept as pre-existing"]);
    expect([resumeLabel("scope_expansion"), resumeLabel("out_of_scope_critical")]).toEqual(["Approve wider scope", "Keep the scope"]);
    // A stalled review loop, like a blocker, needs something new before another round.
    expect(resumeLabel("review_stalled")).toBe("Unblock and retry");
    expect(resumeHint("review_stalled")).toBe("start another fix round with your note or the files you changed; with nothing new it does not run");
    expect(resumeHint("out_of_scope_critical")).toBe("leave them unfixed in this run, and go on");
    expect(resumeHint("scope_expansion")).toBe("go on with the wider plan, approving what it adds to the task");
    expect(resumeHint("preexisting_failures")).toBe("accept them as pre-existing for this run, and finish");
    // Evidence that kept going out of date: resume verifies again, it waives nothing.
    expect([resumeLabel("planning_stalled"), resumeHint("planning_stalled")]).toEqual(["Implement latest plan", "implement the latest plan as it is, recorded as accepted by you"]);
    expect([resumeLabel("verification_stale"), resumeHint("verification_stale")]).toEqual(["Verify again",
      "verify the files as they are now: the gates again, and a review if the code changed"]);
    expect(decisionCommand("duo", "r1", "implementer_blocked"))
      .toBe('duo resume r1 --decision resume --note "<what the implementer needs>" (or after changing the files), or --decision revise|abort');
    expect(decisionCommand("duo", "r1", "agent_error")).toBe('duo resume r1 --decision resume|revise|abort [--note "..."]');
  });

  it("labels parties, roles, activities and messages", () => {
    expect([partyLabel("codex"), partyLabel("human"), roleLabel("plan_reviewer"), roleLabel("implementer")]).toEqual(["Codex", "You", "verifier · plan check", "builder · implement"]);
    expect(activityText({ id: "1", kind: "edit", label: "Edit  a.ts", status: "ok", added: 4, removed: 0 })).toBe("Edit  a.ts  +4 −0");
    expect(activityText({ id: "2", kind: "command", label: "Bash  npm test", status: "error", exitCode: 1 })).toBe("Bash  npm test (exit 1)");
    expect(activityText({ id: "3", kind: "command", label: "Bash  git push", status: "denied" })).toBe("Bash  git push denied");
    expect(messageHeadline({ from: "codex", to: "claude", kind: "plan", headline: "Plan v1", items: [] })).toBe("Codex → Claude  Plan v1");
  });

  it("names a discussion's steps, verdicts and outcome", () => {
    expect([discussionStepText({ step: "answer", round: 1 }), discussionStepText({ step: "critique", round: 2 }), discussionStepText({ step: "revise", round: 3 }),
      discussionStepText({ step: "synthesis", round: 2 }), discussionStepText({ step: "final", round: 4 })])
      .toEqual(["answer, version 1", "review of version 2", "answer, version 3", "final answer (synthesis)", "final answer, version 4"]);
    expect([discussionDoing({ step: "critique", round: 1 }), discussionDoing({ step: "synthesis", round: 2 }), discussionDoing({ step: "final", round: 3 })])
      .toEqual(["reviewing version 1", "synthesizing the final answer", "writing the final answer"]);
    expect([verdictText("agree"), verdictText("revise"), verdictText(null)]).toEqual(["AGREE", "REVISE", "no verdict, taken as REVISE"]);
    const d = { answerer: "codex", critic: "claude", rounds: 2 } as const;
    expect(discussionOutcome({ ...d, status: "agreed" })).toBe("Claude agreed after 2 reviews");
    expect(discussionOutcome({ ...d, rounds: 1, status: "agreed" })).toBe("Claude agreed after 1 review");
    expect(discussionOutcome({ ...d, status: "disputed" })).toBe("no agreement after 2 reviews");
    // Codex wrote a synthesis; a discussion from before synthesis has no author but its answerer.
    expect([discussionAuthor({ answerer: "claude", answerBackend: "codex" }), discussionAuthor({ answerer: "claude" })]).toEqual(["codex", "claude"]);
    expect(discussionOutcome({ ...d, status: "interrupted" })).toBe("stopped");
    expect(discussionOutcome({ ...d, status: "error" })).toBe("failed");
  });
});

describe("format: /usage", () => {
  const claude: AgentUsage = {
    account: "Max",
    email: "claude@example.com",
    groups: [{ title: null, limits: [{ label: "Current session", usedPercent: 46, resets: "Resets Oct 29 at 3pm (Asia/Saigon)" }] }],
    notes: [],
    details: { title: "What's contributing to your limits usage?", lines: ["Last 24h · 546 requests", "  93%  Start fresh when you switch tasks"] },
  };
  const codex: AgentUsage = {
    account: "ChatGPT Plus",
    email: "user@example.com",
    groups: [{ title: null, limits: [{ label: "5h limit", usedPercent: 0, resets: null }] }, { title: "GPT-Spark", limits: [{ label: "5h limit", usedPercent: 100, resets: null }] }],
    notes: ["Credits: 12.5"],
    details: null,
  };

  it("draws a bar of blocks as wide as asked, full at 100% and empty at 0%", () => {
    expect([usageBar(46, 10), usageBar(0, 4), usageBar(100, 4), usageBar(130, 4)]).toEqual(["█████░░░░░", "░░░░", "████", "████"]);
  });

  it("lays out both agents' limits first, each under its plan and email, then what contributes to Claude's usage", () => {
    const rows = usageRows({ id: 1, claude: { status: "ready", usage: claude }, codex: { status: "ready", usage: codex } });
    expect(rows).toEqual([
      { kind: "agent", text: "Claude Code · Max · claude@example.com", indent: 0 },
      { kind: "limit", text: "Current session", indent: 2 },
      { kind: "bar", text: "46% used", percent: 46, indent: 2 },
      { kind: "muted", text: "Resets Oct 29 at 3pm (Asia/Saigon)", indent: 2 },
      { kind: "blank", text: "", indent: 0 },
      { kind: "agent", text: "Codex · ChatGPT Plus · user@example.com", indent: 0 },
      { kind: "limit", text: "5h limit", indent: 2 },
      { kind: "bar", text: "0% used", percent: 0, indent: 2 },
      { kind: "group", text: "GPT-Spark", indent: 2 },
      { kind: "limit", text: "5h limit", indent: 4 },
      { kind: "bar", text: "100% used", percent: 100, indent: 4 },
      { kind: "text", text: "Credits: 12.5", indent: 2 },
      { kind: "blank", text: "", indent: 0 },
      { kind: "heading", text: "Claude Code · What's contributing to your limits usage?", indent: 0 },
      { kind: "text", text: "Last 24h · 546 requests", indent: 0 },
      { kind: "text", text: "  93%  Start fresh when you switch tasks", indent: 0 },
    ]);
  });

  it("says which part is still loading and which failed, each on its own", () => {
    const rows = usageRows({ id: 2, claude: { status: "loading" }, codex: { status: "error", error: "codex app-server did not answer within 15s" } });
    expect(rows).toEqual([
      { kind: "agent", text: "Claude Code", indent: 0 },
      { kind: "muted", text: "loading…", indent: 2 },
      { kind: "blank", text: "", indent: 0 },
      { kind: "agent", text: "Codex", indent: 0 },
      { kind: "error", text: "codex app-server did not answer within 15s", indent: 2 },
    ]);
  });

  it("writes the report as text for a screen without a usage panel", () => {
    const text = usageReportText({ id: 1, claude: { status: "ready", usage: claude }, codex: { status: "error", error: "Codex is not signed in: run codex login" } });
    expect(text.split("\n")).toEqual([
      "── usage ──",
      "Claude Code · Max · claude@example.com",
      "  Current session",
      `  ${"█".repeat(9)}${"░".repeat(11)}  46% used`,
      "  Resets Oct 29 at 3pm (Asia/Saigon)",
      "",
      "Codex",
      "  Codex is not signed in: run codex login",
      "",
      "Claude Code · What's contributing to your limits usage?",
      "Last 24h · 546 requests",
      "  93%  Start fresh when you switch tasks",
    ]);
  });
});
