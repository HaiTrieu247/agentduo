import { realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import type { AgentRole } from "../config/config.js";
import type { ClarificationAnswer, ClarificationQuestion } from "../clarification/clarification.js";
import type { Activity, PermissionAnswer, PermissionRequest } from "../events.js";
import type { CallProfile } from "../team/config.js";
import type { SchemaName } from "./schema.js";

export interface PermissionDenial {
  tool_name?: string;
  tool_use_id?: string;
  tool_input?: unknown;
}

export interface AgentMeta {
  costUsd?: number;
  tokens?: number;
  /** The CLI's session of the call (Claude's session_id, Codex's thread_id): what a later call resumes. */
  sessionId?: string;
  numTurns?: number;
  /** The model the CLI's own stream named (Claude's init event). */
  model?: string;
  permissionDenials: PermissionDenial[];
}

export type ParsedEvent =
  | { type: "activity"; activity: Activity }
  | { type: "usage"; costUsd?: number; tokens?: number }
  /** A permission prompt in host mode; `raw` is what the backend needs to answer it. */
  | { type: "permission"; request: PermissionRequest; raw: Record<string, unknown> }
  /**
   * Claude's AskUserQuestion in host mode: `questions` as the user is shown them, or `error` when the request cannot be
   * (agentduo then refuses it and says why). `raw` is what the backend needs to answer it.
   */
  | { type: "question"; questions: ClarificationQuestion[] | null; error?: string; raw: Record<string, unknown> }
  /** The CLI said which model this call runs on. */
  | { type: "model"; model: string }
  /**
   * The CLI compacted the session's context (Claude Code's `compact_boundary`): its earlier turns are a summary now, so
   * what they were given may be gone. `codex exec --json` reports no such event.
   */
  | { type: "compacted" }
  /** The final result arrived; in host mode the runner closes stdin so the CLI exits. */
  | { type: "end" };

/** Stateful translator from one CLI's stdout lines to activities. Must never throw. */
export interface StreamParser {
  feed(line: string): ParsedEvent[];
  /** Usage seen so far in the stream (also for attempts that never finished). */
  usage(): { tokens?: number; costUsd?: number };
  /**
   * The session the stream named so far (Claude's init event, Codex's thread.started): what a stopped attempt left to go
   * on in; null until it named one.
   */
  sessionId?(): string | null;
}

/**
 * structured: a pipeline role's call, whose final message must match a schema; text: a conversation turn, whose
 * final message is the answer as it is, with no schema and no role_args.
 */
export type CallMode = "structured" | "text";

/** An attached image the call sends as an image (not only as a path): its copy, and its media type. */
export interface NativeImage {
  file: string;
  mediaType: string;
}

interface CallArgs {
  lastMessageFile: string;
  /**
   * Host mode: the CLI sends its permission prompts and AskUserQuestion to the runner instead of deciding them itself
   * (denying the prompts; the question tool is not offered). The runner answers each: what is allowed stays the user's
   * configuration's.
   */
  askPermissions?: boolean;
  /** Images to attach to the prompt, in order. */
  images?: NativeImage[];
  session?: SessionArgs;
}

/**
 * What a call does with its CLI session. keep: leave it on disk, so a later call of the same role or conversation can continue
 * it (otherwise agentduo passes the CLI's own flag for a session nobody resumes). resume: the session this call
 * continues, whose earlier turns the prompt does not repeat.
 */
export interface SessionArgs {
  keep: boolean;
  resume?: string;
}

export type BuildArgs =
  | ({
    mode?: "structured";
    schemaName: SchemaName;
    /** Config role of the call (plan sign-off uses "planner"); selects <backend>.role_args. Absent for a team member's call. */
    role?: AgentRole;
    /** A team member's call: its model, effort and args, in place of a role's. */
    profile?: CallProfile;
    /** Where the CLI works when it is not the workspace (a team member's worktree); Codex gets it as --cd. */
    cwd?: string;
    /** The workspace may be in no git repository (a run with agentduo's own snapshot repository). */
    skipGitRepoCheck?: boolean;
    /** The most this call may cost, from the run's budget; a CLI that can cap a call itself (Claude) does. */
    costCap?: number;
    /**
     * The effort agentduo chooses for this call (a pipeline mode's, or low to correct an answer's form). It applies only
     * where the user set none: the role's own effort, or an effort in the args, wins.
     */
    effort?: string;
  } & CallArgs)
  | ({ mode: "text" } & CallArgs);

export interface FinalOutput {
  /** structured: the parsed JSON; text: the answer. */
  data: unknown;
  meta: AgentMeta;
}

export interface AgentBackend {
  readonly name: "codex" | "claude";
  binary(): string;
  buildArgs(args: BuildArgs): string[];
  /**
   * Whether sessions can be continued later: without a role this checks conversation args only; with a role,
   * its role_args count too. False when the user turns session persistence off (Codex's --ephemeral, Claude's --no-session-persistence), which agentduo respects.
   */
  keepsSessions(role?: AgentRole, extraArgs?: string[]): boolean;
  /** A parser for one attempt; `session` is the attempt's own (what buildArgs got), which a resumed call's usage depends on. */
  createParser(session?: SessionArgs): StreamParser;
  /** Extract the final JSON (or, in text mode, the answer); throws AgentFailure (carrying whatever meta is known) when unusable. */
  finalize(parser: StreamParser, stdout: string, lastMessageFile: string, mode?: CallMode): FinalOutput;
  /**
   * Backends that read their input as a stream of messages (Claude, in host mode or with images): the prompt, and the
   * images, as the first stdin message. Without it, a backend gets images through buildArgs and the prompt as is.
   */
  hostInput?(prompt: string, images?: NativeImage[]): string;
  /** Host mode: the answer to a permission prompt. */
  permissionReply?(raw: Record<string, unknown>, answer: PermissionAnswer): string;
  /**
   * Host mode: the answer to a structured question (`raw` from the `question` event): the user's answers in the CLI's
   * format, or a refusal that tells the agent why it got none.
   */
  clarificationReply?(raw: Record<string, unknown>, reply: ClarificationReply): string;
}

/** `answers` are in the order of `questions`; `deny`: no answer is given, and the agent is told why. */
export type ClarificationReply = { questions: ClarificationQuestion[]; answers: ClarificationAnswer[] } | { deny: string };

export class AgentFailure extends Error {
  override name = "AgentFailure";
  /** `reported`: the CLI said what went wrong itself (an error result), which beats its raw output as the reason. */
  constructor(message: string, readonly meta: Partial<AgentMeta> = {}, readonly reported = false) {
    super(message);
  }
}

export class BinaryNotFound extends Error {
  override name = "BinaryNotFound";
}

export function extractJson(text: string): unknown {
  let body = (text ?? "").trim();
  const fence = /^```(?:json)?\s*\n([\s\S]*)\n```$/.exec(body);
  if (fence) body = fence[1]!.trim();
  try {
    return JSON.parse(body);
  } catch {
    // fall through to the brace search
  }
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(body.slice(start, end + 1));
    } catch {
      // fall through to the error
    }
  }
  throw new AgentFailure(`output is not valid JSON: ${body.length > 300 ? `${body.slice(0, 300)}...` : body}`);
}

export function firstLine(text: string, max = 120): string {
  const line = String(text ?? "").trim().split("\n")[0] ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** The longest command an activity keeps whole for Copy: a longer one is a script written inline, shown by its label only. */
export const MAX_COMMAND_CHARS = 20_000;

/** A command activity's `command`: its whole text, unless it is longer than MAX_COMMAND_CHARS. */
export function wholeCommand(text: string): { command?: string } {
  const command = text.trim();
  return command && command.length <= MAX_COMMAND_CHARS ? { command } : {};
}

function realpathOrSelf(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    try {
      return join(realpathSync(dirname(path)), basename(path)); // a file that does not exist yet
    } catch {
      return path;
    }
  }
}

/** Repo-relative form of an absolute path, also when one side goes through a symlink (macOS /var → /private/var). */
export function relPath(path: string, repo: string): string {
  if (!path || !isAbsolute(path)) return path;
  for (const [base, target] of [[repo, path], [realpathOrSelf(repo), realpathOrSelf(path)]] as const) {
    const rel = relative(base, target);
    if (rel && !rel.startsWith("..") && !isAbsolute(rel)) return rel;
  }
  return path;
}
