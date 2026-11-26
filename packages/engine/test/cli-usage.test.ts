import { describe, expect, it } from "vitest";
import { addCliAmount, addCliUsage, cliTokensText, cliUsageText, hasUsage, stretchOf, usageSince, usageSummaryText, withLive } from "../src/cli-usage.js";

describe("usage by CLI", () => {
  it("adds each call to its CLI, a Codex call with no cost unpriced", () => {
    let by = addCliUsage(undefined, "claude", { calls: 1, tokens: 3000, costUsd: 0.04, unpricedCalls: 0 });
    by = addCliUsage(by, "codex", { calls: 1, tokens: 1000, costUsd: 0, unpricedCalls: 1 });
    by = addCliUsage(by, "claude", { calls: 1, tokens: 700_000, costUsd: 1.16, unpricedCalls: 0 });
    expect(by).toEqual({
      claude: { calls: 2, tokens: 703_000, costUsd: 1.2, unpricedCalls: 0 },
      codex: { calls: 1, tokens: 1000, costUsd: 0, unpricedCalls: 1 },
    });
    expect(hasUsage(by)).toBe(true);
    expect(hasUsage({})).toBe(false);
    expect(hasUsage(undefined)).toBe(false);
  });

  it("names each CLI's tokens, Claude first, with the cost only where one was reported", () => {
    expect(cliTokensText("codex", undefined, 1000)).toBe("Codex 1k tok");
    expect(cliTokensText("claude", 0.04, 3000)).toBe("Claude 3k tok ($0.04)");
    expect(cliTokensText("claude", 0.41, undefined)).toBe("Claude $0.41");
    expect(cliTokensText("codex", 0, 0)).toBe("");
    expect(cliUsageText({ codex: { tokens: 300_000, costUsd: 0 }, claude: { tokens: 700_000, costUsd: 1.2 } })).toBe("Claude 700k tok ($1.20) · Codex 300k tok");
    expect(cliUsageText({ codex: { tokens: 1_250_000, costUsd: 0, calls: 14 } }, { calls: true })).toBe("Codex 1.3M tok, 14 calls");
    expect(cliUsageText({ claude: { tokens: 2000, costUsd: 0, calls: 1 } }, { calls: true })).toBe("Claude 2k tok, 1 call");
    expect(cliUsageText({})).toBe("");
  });

  it("adds the calls under way to a screen's running totals", () => {
    const totals = addCliAmount(addCliAmount(undefined, "claude", 0.5, 10_000), "codex", undefined, 4000);
    expect(withLive(totals, { claude: { tokens: 2000, costUsd: 0.1 } })).toEqual({ claude: { tokens: 12_000, costUsd: 0.6 }, codex: { tokens: 4000, costUsd: 0 } });
    expect(withLive(totals, undefined)).toEqual(totals);
  });

  it("tells a stretch from the run's whole: only what grew since the last stop, the total only when an earlier stretch counted", () => {
    const first = { claude: { calls: 2, tokens: 5000, costUsd: 0.1, unpricedCalls: 0 } };
    expect(stretchOf(first, undefined)).toEqual({ usage: first });
    const later = { ...first, codex: { calls: 1, tokens: 800, costUsd: 0, unpricedCalls: 1 } };
    expect(usageSince(later, first)).toEqual({ codex: { calls: 1, tokens: 800, costUsd: 0, unpricedCalls: 1 } });
    expect(stretchOf(later, first)).toEqual({ usage: { codex: later.codex }, total: later });
  });

  it("writes the summary line for a run, a discussion and a stretch", () => {
    const usage = { claude: { calls: 3, tokens: 700_000, costUsd: 1.2, unpricedCalls: 0 }, codex: { calls: 2, tokens: 300_000, costUsd: 0, unpricedCalls: 2 } };
    expect(usageSummaryText("run", usage)).toBe("This run used: Claude 700k tok ($1.20), 3 calls · Codex 300k tok, 2 calls");
    expect(usageSummaryText("discussion", { codex: usage.codex })).toBe("This discussion used: Codex 300k tok, 2 calls");
    const total = { ...usage, claude: { calls: 5, tokens: 900_000, costUsd: 1.5, unpricedCalls: 0 } };
    expect(usageSummaryText("team", usage, total)).toBe(
      "This stretch used: Claude 700k tok ($1.20), 3 calls · Codex 300k tok, 2 calls. The run so far: Claude 900k tok ($1.50), 5 calls · Codex 300k tok, 2 calls",
    );
    expect(usageSummaryText("research", usage, usage)).toBe("This stretch used: Claude 700k tok ($1.20), 3 calls · Codex 300k tok, 2 calls");
  });
});
