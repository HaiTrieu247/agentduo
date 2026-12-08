import { needsInput } from "./workflow/decisions.js";
import { modelName } from "./chat/commands.js";
import type { UsageReport, UsageState } from "./system/usage.js";
import type { Activity, Agent, BudgetView, DiscussionStatus, DiscussionStep, Message, ModelIdentity, Party, PermissionAnswer, Phase, Role, Verdict } from "./events.js";

/** The pipeline's steps in order; PLAN_PROPOSAL runs in deep mode only, PLAN_REVIEW when the mode checks the plan. */
export const PIPELINE: Array<{ phase: Phase; label: string }> = [
  { phase: "PLAN", label: "PLAN" },
  { phase: "PLAN_PROPOSAL", label: "PROPOSAL" },
  { phase: "PLAN_REVIEW", label: "PLAN CHECK" },
  { phase: "IMPLEMENT", label: "IMPLEMENT" },
  { phase: "VERIFY", label: "VERIFY" },
  { phase: "CODE_REVIEW", label: "REVIEW" },
];
export const IMPL_PHASES: Phase[] = ["IMPLEMENT", "VERIFY", "CODE_REVIEW"];
export const SPINNER = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

const PARTY_LABELS: Record<Party, string> = { codex: "Codex", claude: "Claude", gates: "Gates", human: "You", orchestrator: "agentduo" };
const ROLE_LABELS: Record<Role, string> = {
  planner: "builder · plan", plan_proposer: "verifier · own plan", plan_reviewer: "verifier · plan check", plan_finalizer: "plan sign-off",
  implementer: "builder · implement", code_reviewer: "verifier · review",
};
const STATUS_ICONS: Record<Activity["status"], string> = { running: "…", ok: "✓", error: "✗", denied: "⊘" };

const RESUME_HINTS: Record<string, string> = {
  max_planning_rounds: "implement the latest plan as-is",
  plan_ready: "start implementation",
  fix_rounds: "allow more fix rounds and start the next one",
  usage_limit: "run the step again (once the CLI's usage limit has reset)",
  // An older run's reason.
  max_review_rounds: "start another fix round",
  critical_finding: "start another fix round",
  gates_failing: "start another fix round",
  implementer_blocked: "re-run this round with your note or the files you changed; with nothing new it does not run",
  no_progress: "re-run this round with your note or the files you changed; with nothing new it does not run",
  budget_exhausted: "allow one more allowance of the budget reached and go on",
  review_stalled: "start another fix round with your note or the files you changed; with nothing new it does not run",
  requirements_conflict: "implement the plan as it is, accepting the contradiction",
  preexisting_failures: "accept them as pre-existing for this run, and finish",
  scope_expansion: "go on with the wider plan, approving what it adds to the task",
  out_of_scope_critical: "leave them unfixed in this run, and go on",
  verification_stale: "verify the files as they are now: the gates again, and a review if the code changed",
  planning_stalled: "implement the latest plan as it is, recorded as accepted by you",
  // Reasons only agentduo 0.1 runs can be waiting on; kept so those runs can still be resumed from the prompt.
  dirty_worktree: "re-run this implementation round",
  guard_violation: "accept the changes and run the gates",
};

/** What "resume" does for a run waiting with this reason. */
export const resumeHint = (reason: string): string => RESUME_HINTS[reason] ?? "re-run the step that stopped";

/** Reasons whose resume is a choice of its own, which the label names. */
const RESUME_LABELS: Record<string, string> = {
  requirements_conflict: "Implement as planned", preexisting_failures: "Accept as pre-existing", scope_expansion: "Approve wider scope",
  out_of_scope_critical: "Keep the scope", verification_stale: "Verify again", planning_stalled: "Implement latest plan",
};

/** The resume choice's label: a blocker's says that it takes something from you; a conflict's names its choice. */
export const resumeLabel = (reason: string): string => (needsInput(reason) ? "Unblock and retry" : RESUME_LABELS[reason] ?? "Resume");

export const partyLabel = (p?: Party | string): string => (p ? PARTY_LABELS[p as Party] ?? p : "");
export const roleLabel = (r?: Role): string => (r ? ROLE_LABELS[r] : "");
export const statusIcon = (s: Activity["status"]): string => STATUS_ICONS[s];

/** "allowed once", "always allowed: Bash(npm test:*)", "denied: use the npm script". */
export function permissionAnswerText(answer: PermissionAnswer, rules: string[]): string {
  if (answer.decision === "once") return "allowed once";
  if (answer.decision === "always") return `always allowed${rules.length ? `: ${rules.join(", ")}` : ""}`;
  return answer.message ? `denied: ${answer.message}` : "denied";
}

export function formatDuration(sec?: number): string {
  if (sec === undefined) return "";
  const s = Math.round(sec);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const formatCost = (usd?: number | null): string => (usd ? `$${usd.toFixed(2)}` : "");
export const formatTokens = (n?: number | null): string =>
  (!n ? "" : n >= 999_500 ? `${Math.round(n / 100_000) / 10}M tok` : n >= 1000 ? `${Math.round(n / 1000)}k tok` : `${n} tok`);
export const usageText = (costUsd?: number | null, tokens?: number | null): string => [formatCost(costUsd), formatTokens(tokens)].filter(Boolean).join(" · ");

const compact = (n: number): string => (n >= 1_000_000 ? `${Math.round(n / 100_000) / 10}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));

/**
 * A run's budget in one line, the limits that are set only: "budget 120k/500k tok · $1.20/$5.00 · 7/40 calls · 12/60
 * min". A cost that leaves calls out (Codex reports none) says so: "$1.20+/$5.00 (3 calls unpriced)".
 */
export function budgetText(view?: BudgetView | null): string {
  if (!view?.lines.length) return "";
  const parts = view.lines.map(({ key, used, limit }) => {
    switch (key) {
      case "tokens":
        return `${compact(used)}/${compact(limit)} tok`;
      case "cost":
        return `$${used.toFixed(2)}${view.unpricedCalls ? "+" : ""}/$${limit.toFixed(2)}${view.unpricedCalls ? ` (${view.unpricedCalls} calls unpriced)` : ""}`;
      case "calls":
        return `${used}/${limit} calls`;
      case "minutes":
        return `${Math.floor(used)}/${limit} min`;
    }
  });
  return `budget ${parts.join(" · ")}`;
}

export function activityText(a: Activity): string {
  const diff = a.added !== undefined || a.removed !== undefined ? `  +${a.added ?? 0} −${a.removed ?? 0}` : "";
  const exit = a.status === "error" && a.exitCode !== undefined ? ` (exit ${a.exitCode})` : "";
  return `${a.label}${diff}${exit}${a.status === "denied" ? " denied" : ""}`;
}

export const messageHeadline = (m: Message): string => `${partyLabel(m.from)} → ${partyLabel(m.to)}  ${m.headline}`;

/** Who makes each agent; the name the UI writes beside its mark. */
export const PROVIDERS: Record<Agent, { agent: string; company: string; mark: string }> = {
  claude: { agent: "Claude", company: "Anthropic", mark: "✻" },
  codex: { agent: "Codex", company: "OpenAI", mark: "◎" },
};

/**
 * "Claude (implementer)", or just "Claude" for a call that belongs to no pipeline role (a chat answer); a team member
 * by its name, the PM as "PM" (the one member the user talks to).
 */
export const whoLabel = (agent: Party | string, role?: Role, member?: string): string =>
  member ? (member === "pm" ? "PM" : member) : `${partyLabel(agent)}${role ? ` (${roleLabel(role)})` : ""}`;

/** The turn's identity once the agent's own stream named its model. */
export const withObserved = (m: ModelIdentity, model: string): ModelIdentity => ({ ...m, resolved: model, source: "observed", status: "resolved", reason: null });

/**
 * What an answered turn shows of its activities: what the agent did, not its prose (the answer is shown whole once,
 * so a "say" line with its first line, or a "submitting result", would only repeat it).
 */
export function answerActivities(activities: Activity[], answer: string | null): Activity[] {
  const first = answer === null ? null : (answer.trim().split("\n")[0] ?? "").trim();
  return activities.filter((a) => a.kind !== "submit" && !(a.kind === "say" && first !== null && first.startsWith(a.label.replace(/…$/, ""))));
}

const looksLikeAlias = (name: string) => !/\d/.test(name);

/**
 * The model as it should be read, each Claude model with its version (`modelName`): an explicit choice (with what it
 * resolved to: "opus → Opus 5.5"), else "default → …" with the name the CLI's configuration gives, a note while it is
 * unconfirmed, or why it is not known.
 */
export function modelText(m: ModelIdentity | null | undefined, o: { short?: boolean } = {}): string {
  if (!m) return "unknown";
  if (!m.isDefault) {
    const requested = m.requested ?? "?";
    return m.resolved && m.resolved !== requested ? `${requested} → ${modelName(m.resolved)}` : modelName(requested);
  }
  switch (m.status) {
    case "resolved":
      return `default → ${modelName(m.resolved ?? "")}`;
    case "configured":
      return o.short ? `default → ${m.configured}?` : `default → ${m.configured} (configured${looksLikeAlias(m.configured ?? "") ? " alias" : ""}; awaiting confirmation)`;
    case "resolving":
      return "default → resolving…";
    case "unresolved":
      return o.short || !m.reason ? "default → unknown" : `default → unknown (${m.reason})`;
  }
}

// ------------------------------------------------------------------ /discuss
/** What a discussion's turn is: "answer, version 2", "review of version 1", "final answer (synthesis)". */
export function discussionStepText(place: { step: DiscussionStep; round: number }): string {
  switch (place.step) {
    case "answer":
    case "revise":
      return `answer, version ${place.round}`;
    case "critique":
      return `review of version ${place.round}`;
    case "synthesis":
      return "final answer (synthesis)";
    case "final":
      return `final answer, version ${place.round}`;
  }
}

/** What an agent is doing in a discussion turn, while it works. */
export function discussionDoing(place: { step: DiscussionStep; round: number }): string {
  switch (place.step) {
    case "answer":
      return "answering";
    case "critique":
      return `reviewing version ${place.round}`;
    case "revise":
      return `revising: version ${place.round}`;
    case "synthesis":
      return "synthesizing the final answer";
    case "final":
      return "writing the final answer";
  }
}

/** How many lines of a discussion's turn the terminal shows (the final answer is shown whole; --verbose shows all). */
export const DISCUSSION_LINES = 8;

/** The first `n` lines of `text`, and how many more it has. */
export function firstLines(text: string, n: number): { shown: string; more: number } {
  const lines = text.trimEnd().split("\n");
  return { shown: lines.slice(0, n).join("\n"), more: Math.max(0, lines.length - n) };
}

/** Who wrote a discussion's answer: Codex for a synthesis; the answerer for a discussion from before synthesis, or when it failed. */
export const discussionAuthor = (d: { answerer: Agent; answerBackend?: Agent }): Agent => d.answerBackend ?? d.answerer;

export const verdictText = (v: Verdict | null | undefined): string => (v === "agree" ? "AGREE" : v === "revise" ? "REVISE" : "no verdict, taken as REVISE");

/** How a discussion ended, in a few words. */
export function discussionOutcome(d: { status: DiscussionStatus; answerer: Agent; critic: Agent; rounds: number }): string {
  const reviews = `${d.rounds} review${d.rounds === 1 ? "" : "s"}`;
  switch (d.status) {
    case "agreed":
      return `${PROVIDERS[d.critic].agent} agreed after ${reviews}`;
    case "disputed":
      return `no agreement after ${reviews}`;
    case "interrupted":
      return "stopped";
    case "error":
      return "failed";
  }
}

// ------------------------------------------------------------------ /usage
/** "█████░░░░░": `percent` of `width` blocks filled. */
export function usageBar(percent: number, width: number): string {
  const filled = Math.round((Math.min(100, Math.max(0, percent)) / 100) * width);
  return "█".repeat(filled) + "░".repeat(width - filled);
}

/** A line of the usage panel: each screen draws its kinds its own way (a bar as blocks, or as a meter). */
export interface UsageRow {
  kind: "agent" | "group" | "limit" | "bar" | "muted" | "error" | "text" | "heading" | "blank";
  text: string;
  indent: number;
  /** A bar's fill. */
  percent?: number;
}

const USAGE_AGENTS: Record<Agent, string> = { claude: "Claude Code", codex: "Codex" };

/** Both agents' limits first, each with its account (plan and email); then what contributes to Claude's usage, which is long. */
export function usageRows(r: UsageReport): UsageRow[] {
  const rows: UsageRow[] = [];
  const row = (kind: UsageRow["kind"], text: string, indent = 0, percent?: number) => rows.push({ kind, text, indent, ...(percent === undefined ? {} : { percent }) });
  const section = (agent: Agent, state: UsageState) => {
    const who = state.status === "ready" ? [state.usage.account, state.usage.email] : [];
    row("agent", [USAGE_AGENTS[agent], ...who].filter(Boolean).join(" · "));
    if (state.status === "loading") return row("muted", "loading…", 2);
    if (state.status === "error") return row("error", state.error, 2);
    for (const group of state.usage.groups) {
      const indent = group.title ? 4 : 2;
      if (group.title) row("group", group.title, 2);
      for (const limit of group.limits) {
        row("limit", limit.label, indent);
        row("bar", `${limit.usedPercent}% used`, indent, limit.usedPercent);
        if (limit.resets) row("muted", limit.resets, indent);
      }
    }
    for (const note of state.usage.notes) row("text", note, 2);
  };
  section("claude", r.claude);
  row("blank", "");
  section("codex", r.codex);
  const details = r.claude.status === "ready" ? r.claude.usage.details : null;
  if (details) {
    row("blank", "");
    row("heading", `${USAGE_AGENTS.claude} · ${details.title}`);
    for (const line of details.lines) row("text", line);
  }
  return rows;
}

/** The report as text, for a screen that has no usage panel. */
export function usageReportText(r: UsageReport): string {
  const line = (x: UsageRow) => (x.kind === "blank" ? "" : `${" ".repeat(x.indent)}${x.kind === "bar" ? `${usageBar(x.percent ?? 0, 20)}  ` : ""}${x.text}`);
  return ["── usage ──", ...usageRows(r).map(line)].join("\n");
}
