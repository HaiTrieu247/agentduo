// One call of a crew member (team mode, research mode), in its session: the whole prompt for a fresh session, only what
// changed for one that goes on (and the user's files it was not given), the member's model, effort and args (a Claude
// member also gets the user's permission mode), the run's budget, the usage, and the session kept for the next call.
// What a run adds of its own (the team's rules and the PM's notes, an exception request) comes through `extra` and
// `check`, and what it does with the answer is the caller's.
import type { AgentResult, AgentRunner, CallBudget } from "../agents/runner.js";
import type { SchemaName } from "../agents/schema.js";
import type { ConfigData } from "../config/config.js";
import { implementerPermissionArgs } from "../config/settings.js";
import type { Activity, UsageByCli } from "../events.js";
import { addCliUsage } from "../cli-usage.js";
import type { Attachment } from "../inputs/attachment-types.js";
import type { CallProfile } from "../team/config.js";
import type { MemberSession } from "../team/state.js";
import { Interrupted } from "./loop.js";
import type { SessionPrompt, SessionView } from "./parts.js";

export interface CrewUsage {
  calls: number;
  unpricedCalls: number;
  costUsd: number;
  tokens: number;
  workSec: number;
  byMember: Record<string, { calls: number; costUsd: number; tokens: number }>;
  /** By CLI; absent in older runs (one resumed since counts its calls from then on). */
  byCli?: UsageByCli;
}

/** What a run lends a call: its runner, its state's sessions and usage, its files, Esc, the budget, and its save. */
export interface CrewHost {
  runner: AgentRunner;
  cfg: ConfigData;
  state: { sessions: Record<string, MemberSession>; usage: CrewUsage; seq: number };
  /** The user's files every member call is given (the run's own copies). */
  files(): Attachment[];
  /** How a prompt lists them: every one for a fresh session, the new ones for a session that goes on (`continued`); empty: none. */
  filesText(list: Attachment[], continued: boolean): string;
  signal: AbortSignal;
  budget: CallBudget;
  /** The budget stopped the call: why (the run stops starting work). */
  budgetReached(reason: string): void;
  save(): void;
}

export interface CrewMember {
  name: string;
  backend: "codex" | "claude";
  profile: CallProfile;
}

/** Text a run adds after the prompt (the team's notes from the PM for a techlead): for a fresh session, and for one that goes on. */
export interface CallExtra {
  full(): string;
  continued(session: MemberSession): string;
  /** What the session records of it, once the turn succeeded. */
  record(): Partial<MemberSession>;
}

export interface CrewCall<T> {
  member: CrewMember;
  /** A word for the log files (`pm`, `survey`…). */
  kind: string;
  schemaName: SchemaName;
  /** What the call is about, which its events carry; null: a turn of no unit. */
  task: string | null;
  /** Where the member's session for this call is kept (`sessionKey`). */
  sessionKey: string;
  cwd: string;
  identity: string;
  build(session: SessionPrompt): string;
  check?(data: T): string[];
  extra?: CallExtra;
  /** The crew whose events the call's activity goes to. */
  crew?: "team" | "research";
  onActivity?(activity: Activity): void;
  /** The call's id (its logs' prefix), as it starts. */
  onStart?(callId: string): void;
  skipGitRepoCheck?: boolean;
  /**
   * false: a call nobody continues (an outside reader of a paper): no session is resumed or kept, whatever the member's
   * args, so the runner passes the CLI's flag that keeps it off disk.
   */
  persist?: false;
}

/** The answer of one member call (thrown: Interrupted for Esc or a budget reached, an Error for a call that failed). */
export async function callMember<T>(host: CrewHost, c: CrewCall<T>): Promise<{ data: T; result: AgentResult; callId: string }> {
  const s = host.state;
  const m = c.member;
  const backend = host.runner.backends[m.backend];
  const keep = c.persist !== false && backend.keepsSessions(undefined, m.profile.args);
  const session = s.sessions[c.sessionKey];
  const continued = keep && session && session.backend === m.backend ? session : null;
  // A session the CLI compacted holds a summary of its earlier turns: it goes on, given the whole prompt again.
  const whole = !!continued?.compacted;
  // The user's files: every one for a fresh session, the ones it was not given for a session that goes on.
  const files = host.files();
  const given = new Set(continued && !whole ? continued.files ?? [] : []);
  const unseen = files.filter((a) => !given.has(a.id));
  const listed = (list: Attachment[], next: boolean) => {
    const text = host.filesText(list, next);
    return text ? `\n\n${text}` : "";
  };
  // What the whole prompt gives, part by part: what a session holds after this turn, whichever prompt it got.
  const view: SessionView = {};
  const full = c.build({ identity: c.identity, view }) + (c.extra?.full() ?? "") + listed(files, false);
  const resume = continued
    ? {
      id: continued.id, attachments: unseen,
      prompt: whole ? full : c.build({ identity: null, since: continued.seen ?? null }) + (c.extra?.continued(continued) ?? "") + listed(unseen, true),
    }
    : undefined;
  // Claude's permission mode as you set it (/mode, Shift+Tab, --accept-edits) holds for its members as for the
  // implementer and the chat; a member's own args come after it and win.
  const profile = { ...m.profile, args: m.backend === "claude" ? [...implementerPermissionArgs(host.cfg.claude), ...m.profile.args] : [...m.profile.args] };
  // A file name on every OS: a unit like a pair of ideas (I1|I3) has characters Windows refuses.
  const callId = `${String(++s.seq).padStart(3, "0")}-${c.kind}-${m.name}${c.task ? `-${c.task.replace(/[^A-Za-z0-9._-]+/g, "-")}` : ""}`;
  c.onStart?.(callId);
  const res = await host.runner.call({
    member: { name: m.name, task: c.task, backend: m.backend, profile, cwd: c.cwd, ...(c.crew ? { crew: c.crew } : {}), ...(c.onActivity ? { onActivity: c.onActivity } : {}) },
    prompt: full, schemaName: c.schemaName, logPrefix: callId,
    ...(c.check ? { check: c.check as (data: unknown) => string[] } : {}), signal: host.signal, session: { keep, ...(resume ? { resume } : {}) },
    budget: host.budget, attachments: files, ...(c.skipGitRepoCheck ? { skipGitRepoCheck: true } : {}),
  });
  s.usage.calls += res.calls;
  s.usage.unpricedCalls += res.unpricedCalls;
  s.usage.costUsd += res.costUsd ?? 0;
  s.usage.tokens += res.tokens ?? 0;
  s.usage.workSec += Math.max(0, res.durationSec - res.waitedSec);
  const by = (s.usage.byMember[m.name] ??= { calls: 0, costUsd: 0, tokens: 0 });
  by.calls += res.calls;
  by.costUsd += res.costUsd ?? 0;
  by.tokens += res.tokens ?? 0;
  s.usage.byCli = addCliUsage(s.usage.byCli, m.backend, { calls: res.calls, tokens: res.tokens ?? 0, costUsd: res.costUsd ?? 0, unpricedCalls: res.unpricedCalls });
  if (res.interrupted) throw new Interrupted();
  if (res.budgetStop) {
    host.budgetReached(res.budgetStop);
    host.save();
    throw new Interrupted();
  }
  if (!res.ok) {
    host.save();
    throw new Error(res.error ?? "the call failed");
  }
  if (keep && res.sessionId) {
    // A session that went on still holds what its earlier turns were given that this prompt has no part for; a fresh one
    // (a new session, or the one a lost resume fell back to) and one given the whole prompt hold this prompt's parts only.
    // One the CLI compacted in this turn holds a summary of them: its next call gives it the whole prompt.
    const seen = res.resumed && continued && !whole ? { ...(continued.seen ?? {}), ...view } : view;
    s.sessions[c.sessionKey] = {
      backend: m.backend, id: res.sessionId, ...(files.length ? { files: files.map((a) => a.id) } : {}), ...(c.extra?.record() ?? {}), seen,
      ...(res.compacted ? { compacted: true } : {}),
    };
  }
  return { data: res.data as T, result: res, callId };
}
