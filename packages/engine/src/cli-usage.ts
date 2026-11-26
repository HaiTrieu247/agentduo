// Usage by CLI (Claude Code, Codex): added up from each call's report, told apart in every line that shows tokens, so a
// total never hides which CLI spent it. Pure (no Node): the webview and the terminal's screens use it too.
import type { Agent, CliUsage, UsageByCli } from "./events.js";
import { formatCost, formatTokens } from "./format.js";

/** The order the CLIs are named in, everywhere. */
export const CLI_ORDER: readonly Agent[] = ["claude", "codex"];
export const CLI_NAMES: Record<Agent, string> = { claude: "Claude", codex: "Codex" };

const round4 = (n: number): number => Math.round(n * 10000) / 10000;

/** `by` with one more call's (or stretch's) usage for `cli`. Codex reports no cost, so a call of it with none is unpriced. */
export function addCliUsage(by: UsageByCli | undefined, cli: Agent, u: Partial<CliUsage>): UsageByCli {
  const was = by?.[cli] ?? { calls: 0, tokens: 0, costUsd: 0, unpricedCalls: 0 };
  return {
    ...by,
    [cli]: {
      calls: was.calls + (u.calls ?? 0), tokens: was.tokens + (u.tokens ?? 0), costUsd: round4(was.costUsd + (u.costUsd ?? 0)),
      unpricedCalls: was.unpricedCalls + (u.unpricedCalls ?? 0),
    },
  };
}

/** What `now` used beyond `before` (an earlier reading of the same run): a CLI with nothing new is left out. */
export function usageSince(now: UsageByCli, before: UsageByCli | null | undefined): UsageByCli {
  const out: UsageByCli = {};
  for (const cli of CLI_ORDER) {
    const n = now[cli];
    if (!n) continue;
    const b = before?.[cli];
    const d: CliUsage = {
      calls: n.calls - (b?.calls ?? 0), tokens: n.tokens - (b?.tokens ?? 0), costUsd: round4(n.costUsd - (b?.costUsd ?? 0)),
      unpricedCalls: n.unpricedCalls - (b?.unpricedCalls ?? 0),
    };
    if (d.calls > 0 || d.tokens > 0) out[cli] = d;
  }
  return out;
}

export const hasUsage = (by: UsageByCli | null | undefined): boolean => CLI_ORDER.some((c) => (by?.[c]?.calls ?? 0) > 0 || (by?.[c]?.tokens ?? 0) > 0);

export const sameUsage = (a: UsageByCli, b: UsageByCli): boolean =>
  CLI_ORDER.every((c) => (a[c]?.calls ?? 0) === (b[c]?.calls ?? 0) && (a[c]?.tokens ?? 0) === (b[c]?.tokens ?? 0));

/** One CLI's tokens and cost, named: "Claude 3k tok ($0.04)", "Codex 1k tok", "Claude $0.41" (a cost, no tokens yet). Empty when it reported nothing. */
export function cliTokensText(cli: Agent, costUsd?: number | null, tokens?: number | null): string {
  const t = formatTokens(tokens);
  const cost = formatCost(costUsd);
  if (!t) return cost ? `${CLI_NAMES[cli]} ${cost}` : "";
  return `${CLI_NAMES[cli]} ${t}${cost ? ` (${cost})` : ""}`;
}

/** Tokens and cost by CLI, with or without the calls (a screen's running totals have none). */
export type CliAmounts = Partial<Record<Agent, { tokens: number; costUsd: number; calls?: number }>>;

/** `by` with `tokens` and `costUsd` more for `cli` (a screen's running totals). */
export function addCliAmount(by: CliAmounts | undefined, cli: Agent, costUsd?: number | null, tokens?: number | null): CliAmounts {
  const was = by?.[cli] ?? { tokens: 0, costUsd: 0 };
  return { ...by, [cli]: { tokens: was.tokens + (tokens ?? 0), costUsd: round4(was.costUsd + (costUsd ?? 0)) } };
}

/** Running totals by CLI with the calls under way (`live`, each CLI's running totals) added. */
export function withLive(totals: CliAmounts | undefined, live: CliAmounts | undefined): CliAmounts {
  let by: CliAmounts = { ...totals };
  for (const cli of CLI_ORDER) if (live?.[cli]) by = addCliAmount(by, cli, live[cli]!.costUsd, live[cli]!.tokens);
  return by;
}

/**
 * Each CLI's tokens (and cost) in one line, Claude first: "Claude 700k tok ($1.20) · Codex 300k tok". `calls` adds each
 * one's calls ("…, 14 calls"). Empty when neither used any.
 */
export function cliUsageText(by: CliAmounts | null | undefined, o: { calls?: boolean } = {}): string {
  return CLI_ORDER.flatMap((cli) => {
    const u = by?.[cli];
    if (!u || (!u.tokens && !u.calls && !u.costUsd)) return [];
    const head = cliTokensText(cli, u.costUsd, u.tokens) || `${CLI_NAMES[cli]} 0 tok`;
    return [o.calls && u.calls ? `${head}, ${u.calls} call${u.calls === 1 ? "" : "s"}` : head];
  }).join(" · ");
}

/** A run that stopped: what it used since it last stopped (`mark`), and its whole so far when an earlier stretch counts too. */
export function stretchOf(total: UsageByCli, mark: UsageByCli | null | undefined): { usage: UsageByCli; total?: UsageByCli } {
  return { usage: usageSince(total, mark), ...(hasUsage(mark) ? { total } : {}) };
}

/** The line a usage summary shows: the stretch's usage, then the run's so far when an earlier stretch counts too. */
export function usageSummaryText(of: "run" | "discussion" | "team" | "research", usage: UsageByCli, total?: UsageByCli): string {
  const what = of === "run" ? "This run used" : of === "discussion" ? "This discussion used" : "This stretch used";
  const line = `${what}: ${cliUsageText(usage, { calls: true }) || "no agent calls"}`;
  return total && !sameUsage(total, usage) ? `${line}. The run so far: ${cliUsageText(total, { calls: true })}` : line;
}
