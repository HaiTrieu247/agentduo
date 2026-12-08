import { readFileSync } from "node:fs";
import { answerText, ASK_TOOL, parseQuestions } from "../clarification/clarification.js";
import { roleEffort, roleModel, type AgentRole, type ConfigData } from "../config/config.js";
import { implementerPermissionArgs } from "../config/settings.js";
import type { Activity, PermissionAnswer } from "../events.js";
import { resolveBinary } from "./resolve.js";
import { loadSchema } from "./schema.js";
import { SessionTotals } from "./session-totals.js";
import {
  AgentFailure, BinaryNotFound, extractJson, firstLine, relPath, wholeCommand,
  type AgentBackend, type AgentMeta, type BuildArgs, type ClarificationReply, type FinalOutput, type NativeImage, type ParsedEvent, type SessionArgs,
  type StreamParser,
} from "./types.js";

const DENIAL_RE = /permission|denied|haven't granted|not allowed/i;
/** Claude's flag for a session that is not written to disk (and so cannot be resumed). */
export const CLAUDE_NO_PERSISTENCE = "--no-session-persistence";

/** Whether these args set Claude's effort themselves (`--effort X`, `--effort=X`). */
export const setsClaudeEffort = (args: string[]): boolean => args.some((a) => a === "--effort" || a.startsWith("--effort="));
const countLines = (text: unknown): number =>
  typeof text === "string" && text.length ? text.split("\n").length - (text.endsWith("\n") ? 1 : 0) : 0;

type Block = Record<string, unknown> & { type?: unknown };

const USAGE_FIELDS = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"];
const sumUsage = (u: Record<string, unknown>) => USAGE_FIELDS.reduce((sum, k) => sum + (Number(u[k]) || 0), 0);

export class ClaudeParser implements StreamParser {
  result: Record<string, any> | null = null;
  /** The model Claude's init event names for this call. */
  model: string | null = null;
  /** The session Claude's init event names, before any result (a stopped attempt's, to go on in). */
  private session_: string | null = null;
  private readonly tools = new Map<string, Activity>();
  private readonly messageTokens = new Map<string, number>();

  /** The result envelope's total; the streamed per-message usage undercounts output (it is reported as each message starts). */
  private resultTokens: number | undefined;
  /** This call's cost: its share of the result's `total_cost_usd` (`costOf`). */
  private cost: number | undefined;
  /** The session's total as Claude last reported it, which this call's cost leaves out (see SessionTotals). */
  private readonly before: number;

  constructor(private readonly repo: string, private readonly totals: SessionTotals | null = null, private readonly session?: SessionArgs) {
    this.before = session?.resume ? totals?.get(session.resume) ?? 0 : 0;
  }

  sessionId(): string | null {
    return this.session_;
  }

  usage(): { tokens?: number; costUsd?: number } {
    const tokens = this.resultTokens ?? [...this.messageTokens.values()].reduce((a, b) => a + b, 0);
    return { tokens: tokens || undefined, costUsd: this.cost };
  }

  /**
   * The call's share of a result's `total_cost_usd`. After `--resume` that is the session's running total, every earlier
   * turn included (Claude Code 2.1.318), so a continued call costs what grew since the total its session's previous call
   * reported; a total that shrank is not that session's, and counts whole. The total is kept for the session's next call
   * (a session nobody continues keeps none, nor does a result that reports no cost).
   */
  costOf(envelope: Record<string, any>): number | undefined {
    const total = envelope.total_cost_usd;
    if (typeof total !== "number" || !Number.isFinite(total)) return undefined;
    const id = typeof envelope.session_id === "string" && envelope.session_id ? envelope.session_id : this.session?.resume;
    if (this.session?.keep && id && total > 0) this.totals?.set(id, total);
    // Dollars to the nano: the difference of two totals is no exact decimal.
    return total >= this.before ? Math.round((total - this.before) * 1e9) / 1e9 : total;
  }

  /** Assistant events repeat their message's usage once per content block; count each message once. */
  private trackUsage(message: Record<string, any>): ParsedEvent[] {
    const u = message?.usage;
    if (!u || typeof u !== "object" || !message.id) return [];
    const n = sumUsage(u);
    if (this.messageTokens.get(String(message.id)) === n) return [];
    this.messageTokens.set(String(message.id), n);
    return [{ type: "usage", tokens: this.usage().tokens }];
  }

  feed(line: string): ParsedEvent[] {
    let event: Record<string, any>;
    try {
      event = JSON.parse(line);
    } catch {
      return [];
    }
    if (!event || typeof event !== "object" || Array.isArray(event)) return [];
    if (event.type === "result") return this.onResult(event);
    if (event.type === "control_request") return this.onControlRequest(event);
    if (event.type === "system" && event.subtype === "init" && typeof event.session_id === "string" && event.session_id) this.session_ = event.session_id;
    if (event.type === "system" && event.subtype === "init" && typeof event.model === "string" && event.model && !this.model) {
      this.model = event.model;
      return [{ type: "model", model: event.model }];
    }
    if (event.type === "system" && event.subtype === "compact_boundary") return [{ type: "compacted" }];
    // Claude Code retrying the API by itself (Claude Code 2.1.31x): no answer comes while it does, so it shows as a step that failed.
    if (event.type === "system" && event.subtype === "api_retry") {
      const reason = [event.error_status, event.error === "unknown" ? "unknown error" : event.error].filter((x) => x !== null && x !== undefined && x !== "").join(" ") || "no reason given";
      const delay = Number(event.retry_delay_ms);
      const label = `API retry ${event.attempt ?? "?"} of ${event.max_retries ?? "?"} (${reason}${Number.isFinite(delay) ? `; next try in ${(delay / 1000).toFixed(1)} s` : ""})`;
      return [{ type: "activity", activity: { id: `api-retry-${event.uuid ?? event.attempt ?? "?"}`, kind: "other", label: firstLine(label), status: "error" } }];
    }
    const out: ParsedEvent[] = event.type === "assistant" ? this.trackUsage(event.message) : [];
    const content = event.message?.content;
    if (!Array.isArray(content)) return out;
    content.forEach((block: Block, i: number) => {
      if (!block || typeof block !== "object") return;
      if (event.type === "assistant") {
        const id = `${event.uuid ?? event.message.id ?? "msg"}-${i}`;
        if (block.type === "text" && String(block.text ?? "").trim()) {
          out.push({ type: "activity", activity: { id, kind: "say", label: firstLine(String(block.text)), status: "ok" } });
        } else if (block.type === "thinking") {
          out.push({ type: "activity", activity: { id, kind: "think", label: "thinking", status: "ok" } });
        } else if (block.type === "tool_use") {
          const activity = this.toolActivity(block);
          this.tools.set(activity.id, activity);
          out.push({ type: "activity", activity: { ...activity } });
        }
      } else if (event.type === "user" && block.type === "tool_result") {
        const activity = this.tools.get(String(block.tool_use_id));
        if (!activity) return;
        const text = typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? "");
        activity.status = block.is_error ? (DENIAL_RE.test(text) ? "denied" : "error") : "ok";
        out.push({ type: "activity", activity: { ...activity } });
      }
    });
    return out;
  }

  /** Host mode: Claude asks before a tool call its settings do not allow. */
  private onControlRequest(event: Record<string, any>): ParsedEvent[] {
    const r = event.request;
    if (!r || typeof r !== "object" || r.subtype !== "can_use_tool" || !event.request_id) return [];
    const id = String(event.request_id);
    // Claude's own question tool: a question of its own, never a permission prompt (and nothing "always allow" can save).
    if (r.tool_name === ASK_TOOL) {
      const parsed = parseQuestions((r.input as { questions?: unknown } | undefined)?.questions);
      return [{
        type: "question", questions: "questions" in parsed ? parsed.questions : null, ...("error" in parsed ? { error: parsed.error } : {}),
        raw: { request_id: id, tool_use_id: r.tool_use_id ?? null, input: r.input ?? {} },
      }];
    }
    const activity = this.toolActivity({ type: "tool_use", id: String(r.tool_use_id ?? id), name: r.tool_name, input: r.input });
    // Only persistent allow rules: Claude also suggests switching the session to acceptEdits, which is broader than "always allow this".
    const suggestions = (Array.isArray(r.permission_suggestions) ? r.permission_suggestions : [])
      .filter((x: any) => x && x.type === "addRules" && x.behavior === "allow" && Array.isArray(x.rules));
    const rules = suggestions.flatMap((x: any) => x.rules.filter((rule: any) => rule && rule.toolName)
      .map((rule: any) => (rule.ruleContent ? `${rule.toolName}(${rule.ruleContent})` : String(rule.toolName))));
    return [{
      type: "permission",
      request: {
        id, tool: String(r.display_name ?? r.tool_name ?? "tool"), label: activity.label,
        description: typeof r.description === "string" ? r.description : null,
        blockedPath: typeof r.blocked_path === "string" ? relPath(r.blocked_path, this.repo) : null, rules,
      },
      raw: { request_id: id, tool_use_id: r.tool_use_id ?? null, input: r.input ?? {}, suggestions },
    }];
  }

  private onResult(event: Record<string, any>): ParsedEvent[] {
    this.result = event;
    const out: ParsedEvent[] = [];
    for (const denial of Array.isArray(event.permission_denials) ? event.permission_denials : []) {
      const activity = denial && typeof denial === "object" && denial.tool_use_id ? this.tools.get(String(denial.tool_use_id)) : undefined;
      if (activity && activity.status !== "denied") {
        activity.status = "denied";
        out.push({ type: "activity", activity: { ...activity } });
      }
    }
    if (event.usage && typeof event.usage === "object") this.resultTokens = sumUsage(event.usage) || undefined;
    this.cost = this.costOf(event);
    if (this.cost !== undefined || this.resultTokens) {
      out.push({
        type: "usage",
        ...(this.cost !== undefined ? { costUsd: this.cost } : {}),
        ...(this.resultTokens ? { tokens: this.resultTokens } : {}),
      });
    }
    out.push({ type: "end" });
    return out;
  }

  private toolActivity(block: Block): Activity {
    const input = (block.input ?? {}) as Record<string, any>;
    const id = String(block.id);
    const path = (p: unknown) => relPath(String(p ?? ""), this.repo);
    switch (block.name) {
      case "Read":
        return { id, kind: "read", label: `Read  ${path(input.file_path)}`, status: "running" };
      case "Grep":
        return { id, kind: "search", label: `Grep  "${firstLine(String(input.pattern ?? ""), 60)}"${input.path ? ` in ${path(input.path)}` : ""}`, status: "running" };
      case "Glob":
        return { id, kind: "search", label: `Glob  ${firstLine(String(input.pattern ?? ""), 60)}`, status: "running" };
      case "Edit":
        return { id, kind: "edit", label: `Edit  ${path(input.file_path)}`, status: "running", added: countLines(input.new_string), removed: countLines(input.old_string) };
      case "MultiEdit": {
        const edits: Array<Record<string, unknown>> = Array.isArray(input.edits) ? input.edits : [];
        return {
          id, kind: "edit", label: `Edit  ${path(input.file_path)}`, status: "running",
          added: edits.reduce((n, e) => n + countLines(e.new_string), 0),
          removed: edits.reduce((n, e) => n + countLines(e.old_string), 0),
        };
      }
      case "Write":
        return { id, kind: "edit", label: `Write ${path(input.file_path)}`, status: "running", added: countLines(input.content), removed: 0 };
      case "NotebookEdit":
        return { id, kind: "edit", label: `Edit  ${path(input.notebook_path)}`, status: "running" };
      case "Bash":
        return { id, kind: "command", label: `Bash  ${firstLine(String(input.command ?? ""))}`, status: "running", ...wholeCommand(String(input.command ?? "")) };
      case "StructuredOutput":
        return { id, kind: "submit", label: "submitting result", status: "running" };
      case "TodoWrite":
        return { id, kind: "other", label: "update todos", status: "running" };
      case "WebSearch":
        return { id, kind: "search", label: `WebSearch  ${firstLine(String(input.query ?? ""), 80)}`, status: "running", web: true };
      case "WebFetch":
        return { id, kind: "read", label: `WebFetch  ${firstLine(String(input.url ?? ""), 120)}`, status: "running", web: true };
      default:
        return { id, kind: "other", label: String(block.name ?? "tool"), status: "running" };
    }
  }
}

export class ClaudeBackend implements AgentBackend {
  readonly name = "claude" as const;

  constructor(private readonly cfg: ConfigData["claude"], private readonly repo: string) {}

  binary(): string {
    const found = resolveBinary(this.cfg.bin, "claude");
    if (!found) throw new BinaryNotFound(`claude CLI not found (configured bin: '${this.cfg.bin}')`);
    return found;
  }

  keepsSessions(role?: AgentRole, extraArgs: string[] = []): boolean {
    return ![...this.cfg.args, ...(role ? this.cfg.role_args[role] ?? [] : []), ...extraArgs].includes(CLAUDE_NO_PERSISTENCE);
  }

  /** --max-budget-usd: the lower of the per-call budget and what the run's budget has left, when either is set. */
  private budgetArgs(costCap: number | undefined): string[] {
    const caps = [this.cfg.max_budget_usd, costCap].filter((x): x is number => typeof x === "number" && x > 0);
    return caps.length ? ["--max-budget-usd", String(Math.min(...caps))] : [];
  }

  /**
   * Protocol flags only; what Claude may do comes from the user's Claude Code settings plus args/role_args. A
   * conversation turn (text mode) has no schema and no role, but keeps the implementer's permission mode, which is
   * what /mode sets for Claude in the chat too.
   *
   * A session nobody will continue gets --no-session-persistence (unless the user's args already pass it), so it stays
   * off disk; a kept one does not, and a resumed call names its session with --resume.
   */
  buildArgs(a: BuildArgs): string[] {
    const session = a.session;
    // A pipeline role's own model and effort; its effort goes after the args every call gets, so it wins over theirs.
    // A team member's call runs with its own model, effort and args (packages/engine/src/team/config.ts).
    const profile = a.mode === "text" ? undefined : a.profile;
    const model = a.mode === "text" ? this.cfg.model : profile ? profile.model ?? this.cfg.model : roleModel(this.cfg, a.role!);
    const roleArgs = a.mode === "text" ? implementerPermissionArgs(this.cfg) : profile ? profile.args : this.cfg.role_args[a.role!] ?? [];
    // agentduo's own choice of effort only where the user made none: a role's effort, or one in the args, wins.
    const chosen = a.mode !== "text" && a.effort && !setsClaudeEffort([...this.cfg.args, ...roleArgs]) ? a.effort : null;
    const effort = a.mode === "text" ? null : profile ? profile.effort : roleEffort(this.cfg, a.role!) ?? chosen;
    const own = [...this.cfg.args, ...(effort ? ["--effort", effort] : []), ...roleArgs];
    return [
      "-p",
      "--output-format", "stream-json",
      "--verbose",
      ...(a.mode === "text" ? [] : ["--json-schema", JSON.stringify(loadSchema(a.schemaName))]),
      // Images go as content blocks of a stream-json message, in host mode or not; the input format is only how the
      // prompt is read, so it never changes who answers permission prompts.
      ...(a.askPermissions || a.images?.length ? ["--input-format", "stream-json"] : []),
      // Host mode sends permission prompts to agentduo (the user answers them); without a host, "none" denies
      // them automatically, since nobody could answer and the run would hang. Neither grants anything.
      ...(a.askPermissions ? ["--permission-prompts", "host", "--permission-prompt-tool", "stdio"] : ["--permission-prompts", "none"]),
      ...(model ? ["--model", model] : []),
      ...this.budgetArgs(a.mode === "text" ? undefined : a.costCap),
      ...(session?.keep || own.includes(CLAUDE_NO_PERSISTENCE) ? [] : [CLAUDE_NO_PERSISTENCE]),
      ...(session?.resume ? ["--resume", session.resume] : []),
      ...own,
    ];
  }

  /** The prompt as one stream-json user message; images come first, as base64 image blocks (Anthropic's advice). */
  hostInput(prompt: string, images: NativeImage[] = []): string {
    const content = images.length
      ? [
        ...images.map((img) => ({ type: "image", source: { type: "base64", media_type: img.mediaType, data: readFileSync(img.file).toString("base64") } })),
        { type: "text", text: prompt },
      ]
      : prompt;
    return `${JSON.stringify({ type: "user", message: { role: "user", content }, parent_tool_use_id: null, session_id: "" })}\n`;
  }

  permissionReply(raw: Record<string, unknown>, answer: PermissionAnswer): string {
    const suggestions = Array.isArray(raw.suggestions) ? raw.suggestions : [];
    const response = answer.decision === "deny"
      ? { behavior: "deny", message: answer.message?.trim() || "The user denied this tool call. Do not retry it; continue without it and say so in your report." }
      : { behavior: "allow", updatedInput: raw.input ?? {}, ...(answer.decision === "always" && suggestions.length ? { updatedPermissions: suggestions } : {}) };
    return `${JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: raw.request_id, response } })}\n`;
  }

  /**
   * Claude takes `updatedInput.answers`: its own input back, with an object that maps each question's text to the answer's
   * text (the chosen labels joined by ", " when several, or the user's own words). Verified against Claude Code 2.1.318
   * (packages/engine/test/fixtures/claude-question-stream.jsonl). A refusal is a deny with the reason, which Claude reads as the tool's result.
   */
  clarificationReply(raw: Record<string, unknown>, reply: ClarificationReply): string {
    const response = "deny" in reply
      ? { behavior: "deny", message: reply.deny }
      : {
        behavior: "allow",
        updatedInput: {
          ...(raw.input && typeof raw.input === "object" ? raw.input as Record<string, unknown> : {}),
          answers: Object.fromEntries(reply.questions.map((q) => [q.question, answerText(q, reply.answers.find((a) => a.questionId === q.id)!)])),
        },
      };
    return `${JSON.stringify({ type: "control_response", response: { subtype: "success", request_id: raw.request_id, response } })}\n`;
  }

  createParser(session?: SessionArgs): ClaudeParser {
    return new ClaudeParser(this.repo, SessionTotals.inDataRoot("claude-sessions"), session);
  }

  finalize(parser: StreamParser, stdout: string, _lastMessageFile = "", mode: "structured" | "text" = "structured"): FinalOutput {
    const p = parser as ClaudeParser;
    let envelope = p.result;
    if (!envelope) {
      try {
        const parsed = JSON.parse(stdout.trim().split("\n").at(-1) ?? "");
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) envelope = parsed;
      } catch {
        // handled below
      }
    }
    // Without an envelope (a crash), the streamed usage is all we know of what the attempt cost.
    if (!envelope) throw new AgentFailure(`claude did not return a result envelope: ${stdout.trim().slice(0, 300)}`, { tokens: (parser as ClaudeParser).usage?.().tokens });
    const meta: AgentMeta = {
      // The parser took the call's share as the result came in; an envelope only stdout had is taken here.
      costUsd: envelope === p.result ? p.usage().costUsd : p.costOf(envelope),
      tokens: (parser as ClaudeParser).usage?.().tokens,
      sessionId: envelope.session_id, numTurns: envelope.num_turns,
      model: (parser as ClaudeParser).model ?? undefined,
      // A question the user dismissed, or that could not be asked, is not a tool that needs allowing in Claude's settings.
      permissionDenials: (Array.isArray(envelope.permission_denials) ? envelope.permission_denials : []).filter((d: any) => d?.tool_name !== ASK_TOOL),
    };
    if (envelope.is_error || (envelope.subtype !== undefined && envelope.subtype !== "success")) {
      const kind = envelope.subtype !== undefined && envelope.subtype !== "success" ? ` (subtype=${envelope.subtype})` : "";
      // Its reason: the result's text (a usage limit says when it resets), else its errors (a session it could not find).
      const errors = Array.isArray(envelope.errors) ? envelope.errors.filter((x: unknown) => typeof x === "string") : [];
      const reason = (typeof envelope.result === "string" && envelope.result.trim() ? envelope.result : errors.join("; ")).trim();
      throw new AgentFailure(`claude reported an error${kind}: ${reason.slice(0, 500)}`, meta, !!reason);
    }
    if (mode === "text") {
      if (typeof envelope.result !== "string" || !envelope.result.trim()) throw new AgentFailure("claude returned no answer", meta);
      return { data: envelope.result, meta };
    }
    if (envelope.structured_output != null) return { data: envelope.structured_output, meta };
    try {
      return { data: extractJson(String(envelope.result ?? "")), meta };
    } catch (e) {
      throw new AgentFailure((e as Error).message, meta);
    }
  }
}
