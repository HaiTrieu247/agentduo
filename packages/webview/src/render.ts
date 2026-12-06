// The sidebar's DOM. Every string an agent or the worker produced goes in through text nodes, never as markup,
// and every button sends a named action; nothing here can open a path or run a command of its own choosing.
import {
  AGENT_NAMES, CODEX_PRESETS, COMMANDS, complete, isPermissionMode, MODE_INFO, modeLabel, modelName, PERMISSION_MODES, type Backend, type Completion, type PermissionMode,
  type SettingCommand,
} from "@agentduo/engine/chat/commands";
import { ATTACHMENT_LIMITS, attachmentDetail, formatBytes, type Attachment } from "@agentduo/engine/inputs/attachment-types";
import { emptyForm, formComplete, formProblems, formSubmission, setWords, toggleOption, type FormState } from "@agentduo/engine/clarification/form";
import { answerText, answerSummary, dismissable, isOpen, keptByRun, type ClarificationRequest } from "@agentduo/engine/clarification/clarification";
import { needsInput } from "@agentduo/engine/workflow/decisions";
import { insertMention, mentionAt, type MentionRange, type PathEntry } from "@agentduo/engine/inputs/mention-text";
import type { UsageReport } from "@agentduo/engine/system/usage";
import type { Activity, Agent, Message, ModelIdentity, Party, PermissionAnswer } from "@agentduo/engine/events";
import {
  budgetText, discussionAuthor, discussionDoing, discussionOutcome, discussionStepText, formatClock, formatDuration, modelText, partyLabel, permissionAnswerText, PROVIDERS, roleLabel,
  usageRows, usageText, verdictText, whoLabel,
} from "@agentduo/engine/format";
import type { ClarificationReplyPayload, DecisionChoice, Route, SettingRequest, WebviewCommand } from "@agentduo/host/protocol";
import { addCliAmount, cliTokensText, cliUsageText, usageSummaryText, withLive, type CliAmounts } from "@agentduo/engine/cli-usage";
import { h, icon, providerMark, type Child } from "./dom.js";
import { parseInline, parseMarkdown, type Block, type Inline } from "./markdown.js";
import {
  activityParts, canSubmit, decisionChoices, effortOptions, hasPending, isBusy, modelOptions, permissionChoices, pipelineView, placeholder, readyAttachments, runInProgress,
  researchActive, sendStops, teamActive, uploading, type AttachmentChip, type DiscussionCard, type PendingDecision, type PendingPermission, type PickOption, type StageStatus, type StepCard,
  type ResearchCard, type TeamCard, type TimelineItem, type TurnCard, type ViewState,
} from "@agentduo/host/viewState";
import { foldButton, QuestionFolds, waitingText } from "./questionFold.js";
import { duration } from "@agentduo/engine/research/jobs";
import type { ExpRun } from "@agentduo/engine/research/model";
import { JobFolds, jobFacts, jobMeta, jobTone, quietFor, runningJobOf, type JobItem, type JobTone } from "./jobRow.js";
import { FileQueue } from "./uploads.js";

export interface Actions {
  /** `attachments`: the ids of the ready files that go with it. */
  submit(text: string, route: Route, attachments: string[]): void;
  /** Attach: the host asks for files. */
  attach(): void;
  /** A file pasted or dropped, as base64. */
  upload(file: { key: string; name: string; data: string }): void;
  /** A file of the composer removed (its ✕). */
  removeFile(key: string): void;
  recipient(backend: Backend): void;
  setting(request: SettingRequest): void;
  interrupt(): void;
  /** Shift+Tab: Claude's next permission mode. */
  cycleMode(): void;
  /** The usage panel's Refresh: look the usage up again. */
  usage(): void;
  decide(id: string, decision: DecisionChoice, note: string | null): void;
  permit(id: string, answer: PermissionAnswer): void;
  /** The user's reply to an agent's question: `id` is the request's, `callId` the call that asked. */
  answerQuestion(id: string, callId: string, reply: ClarificationReplyPayload): void;
  command(name: WebviewCommand): void;
  /** Copy: the host puts `text` on the clipboard. */
  copy(text: string): void;
  draft(text: string): void;
  /** An @ in the composer: the workspace's paths for `query`; they come back through `fileMatches` with `seq`. */
  findFiles(seq: number, query: string): void;
  /**
   * Optional: each link drawn in a Markdown part of a timeline item, with where it is (`LinkSite`), for a host that can
   * open some links (the desktop's "Mở"). The host decides whether the element opens anything and draws it so. Without
   * it a link stays what it always was: its text, with the target as a tooltip, opening nothing.
   */
  link?(el: HTMLElement, site: LinkSite): void;
}

/**
 * Where a drawn link was written: the timeline item, the part of it that is Markdown (`text` for the PM's message,
 * `answer` for an answer or a discussion's final answer, `turn.<n>` for a discussion's turn), and the link's number in
 * that part's text, 0-based, in document order (a paragraph's or heading's inline links, a list's items in order, a
 * quote's blocks, a table's head cells then its rows; links in code are not links). It is the same order the desktop's
 * main numbers them in (`markdownLinks`, apps/desktop/src/shared/documents.ts), so a site names one link on both sides.
 */
export interface LinkSite {
  itemId: string;
  part: string;
  ordinal: number;
}

/** A Markdown part being drawn whose links go to `Actions.link`: where it is, and the next link's ordinal. */
interface LinkCounter {
  itemId: string;
  part: string;
  next: number;
  hook: (el: HTMLElement, site: LinkSite) => void;
}

/** A path as the @ list shows it: its own name (a folder's with its `/`), then the folder it is in. */
function splitPath(path: string): { name: string; dir: string } {
  const at = (path.endsWith("/") ? path.slice(0, -1) : path).lastIndexOf("/");
  return { name: path.slice(at + 1), dir: path.slice(0, at + 1) };
}

/** How long typing after an @ may pause before the paths are asked for. */
const FIND_MS = 50;

function button(label: string, onClick: () => void, o: { class?: string; title?: string; disabled?: boolean } = {}): HTMLButtonElement {
  const b = h("button", { class: o.class ?? "btn", title: o.title, attrs: { type: "button" } }, label);
  b.disabled = !!o.disabled;
  b.addEventListener("click", onClick);
  return b;
}

/** A text button that opens something, with an icon before its label. */
function linkButton(label: string, iconName: string, onClick: () => void): HTMLButtonElement {
  const b = h("button", { class: "link", attrs: { type: "button" } }, icon(iconName), label);
  b.addEventListener("click", onClick);
  return b;
}

/** Copy `text` (`what`: "code", "command"), shown on hover or focus; its tick says it went to the clipboard. */
function copyButton(text: string, what: string, actions: Pick<Actions, "copy">): HTMLButtonElement {
  const label = `Copy ${what}`;
  const b = h("button", { class: "icon-btn copy-btn", title: label, label, attrs: { type: "button" } }, icon("copy"));
  let timer: ReturnType<typeof setTimeout> | undefined;
  b.addEventListener("click", () => {
    actions.copy(text);
    b.replaceChildren(icon("check"));
    b.title = "Copied";
    b.setAttribute("aria-label", "Copied");
    clearTimeout(timer);
    timer = setTimeout(() => {
      b.replaceChildren(icon("copy"));
      b.title = label;
      b.setAttribute("aria-label", label);
    }, 1500);
  });
  return b;
}

const isAgent = (p: Party | undefined): p is Agent => p === "claude" || p === "codex";

/** The mark, the agent and its maker: the identity of an answer, also without colour or the mark. */
function speaker(agent: Agent): HTMLElement {
  const p = PROVIDERS[agent];
  return h("span", { class: `speaker-id speaker-${agent}` }, providerMark(agent), h("strong", {}, p.agent), h("span", { class: "company" }, p.company));
}

/** Who plays a step: an agent with its mark, or the gates and agentduo itself with an icon. */
function party(p: Party | undefined): HTMLElement {
  if (isAgent(p)) return speaker(p);
  return h("span", { class: "speaker-id" }, icon(p === "gates" ? "checklist" : "hubot"), h("strong", {}, partyLabel(p) || "agentduo"));
}

function modelTitle(m: ModelIdentity): string {
  const source = m.source ? `source: ${m.source}` : "";
  return [modelText(m), source, m.reason ?? ""].filter(Boolean).join("\n");
}

/** The model's own name with its version ("Opus 5.5"), short enough for a chip; modelTitle tells the rest (its id). */
function shortModel(m: ModelIdentity | null | undefined): string {
  if (!m || m.status === "resolving") return "…";
  const id = m.resolved ?? m.configured ?? m.requested;
  return id ? modelName(id) : "default";
}

// ------------------------------------------------------------------ markdown
function inlineNodes(nodes: Inline[], links: LinkCounter | null = null): Node[] {
  return nodes.map((n): Node => {
    switch (n.type) {
      case "text":
        return document.createTextNode(n.text);
      case "break":
        return h("br");
      case "code":
        return h("code", { class: "md-code" }, n.text);
      case "strong":
        return h("strong", {}, ...inlineNodes(n.children, links));
      case "em":
        return h("em", {}, ...inlineNodes(n.children, links));
      case "del":
        return h("del", {}, ...inlineNodes(n.children, links));
      case "link": {
        // Shown, never followed: the target is only its tooltip. A host with a link hook may make it open something;
        // its ordinal is taken before its own text's links, as `markdownLinks` counts them.
        const ordinal = links ? links.next++ : -1;
        const el = h("span", { class: "md-link", title: n.href }, ...inlineNodes(n.children, links));
        if (links) links.hook(el, { itemId: links.itemId, part: links.part, ordinal });
        return el;
      }
    }
  });
}

const HEADINGS = ["h3", "h4", "h5", "h6"] as const;

function blockNodes(blocks: Block[], actions: Pick<Actions, "copy">, links: LinkCounter | null = null): HTMLElement[] {
  return blocks.map((b): HTMLElement => {
    switch (b.type) {
      case "paragraph":
        return h("p", {}, ...inlineNodes(b.children, links));
      case "heading":
        return h(HEADINGS[Math.min(b.level, HEADINGS.length) - 1]!, { class: `md-h md-h${b.level}` }, ...inlineNodes(b.children, links));
      case "code":
        return h("div", { class: "md-code-block" },
          h("pre", { class: "md-pre", label: b.lang ? `${b.lang} code` : "code", attrs: { tabindex: "0" } }, h("code", {}, b.text)),
          copyButton(b.text, "code", actions));
      case "list": {
        const el = h(b.ordered ? "ol" : "ul", { class: "md-list" }, ...b.items.map((item) => h("li", {}, ...blockNodes(item, actions, links))));
        if (b.ordered && b.start !== 1) el.setAttribute("start", String(b.start));
        return el;
      }
      case "quote":
        return h("blockquote", { class: "md-quote" }, ...blockNodes(b.children, actions, links));
      case "rule":
        return h("hr", { class: "md-rule" });
      case "table": {
        const cell = (tag: "th" | "td", content: Inline[], n: number) => h(tag, { class: b.align[n] ? `align-${b.align[n]}` : undefined }, ...inlineNodes(content, links));
        // The head's cells first, then the rows' (array arguments are made in that order).
        const head = h("thead", {}, h("tr", {}, ...b.head.map((c, n) => cell("th", c, n))));
        const body = h("tbody", {}, ...b.rows.map((r) => h("tr", {}, ...r.map((c, n) => cell("td", c, n)))));
        return h("div", { class: "md-table-wrap", attrs: { tabindex: "0" } }, h("table", { class: "md-table" }, head, body));
      }
    }
  });
}

/**
 * An answer as the agent wrote it: its Markdown as elements and text nodes, never as markup. `site` names the timeline
 * item and part it is, so its links go to `actions.link` (when the host has that hook) with their ordinals. A host's own
 * panel (the desktop's inspector) passes only `copy`, for the code blocks' copy buttons.
 */
export function markdownBody(text: string, actions: Pick<Actions, "copy" | "link">, site?: { itemId: string; part: string }): HTMLElement {
  const links: LinkCounter | null = site && actions.link ? { itemId: site.itemId, part: site.part, next: 0, hook: actions.link.bind(actions) } : null;
  return h("div", { class: "md" }, ...blockNodes(parseMarkdown(text), actions, links));
}

/**
 * One line of inline Markdown (a step's headline, one of its items). `site` names the timeline item and the part, so its
 * links go to `actions.link` with their ordinals, as `markdownBody`'s do.
 */
export function inlineText(text: string, actions?: Pick<Actions, "link">, site?: { itemId: string; part: string }): Node[] {
  const links: LinkCounter | null = site && actions?.link ? { itemId: site.itemId, part: site.part, next: 0, hook: actions.link.bind(actions) } : null;
  return inlineNodes(parseInline(text), links);
}

// ------------------------------------------------------------------ the rail: activities, steps, answers
const STATUS_CLASS: Record<Activity["status"], string> = { running: "s-run", ok: "s-ok", error: "s-err", denied: "s-warn" };
const STATUS_WORD: Record<Activity["status"], string> = { running: "running", ok: "done", error: "failed", denied: "denied" };

/** One stop on an answer's or a step's rail: a dot on the line, then what happened. */
function row(cls: string, ...children: Child[]): HTMLElement {
  return h("li", { class: `row ${cls}` }, h("span", { class: "dot", attrs: { "aria-hidden": "true" } }), h("div", { class: "row-body" }, ...children));
}

function activityRow(a: Activity, actions: Actions): HTMLElement {
  const p = activityParts(a);
  return row(`row-act act-${a.kind} ${STATUS_CLASS[a.status]}`,
    h("span", { class: "sr-only" }, `${STATUS_WORD[a.status]}: `),
    p.tool ? h("strong", { class: "tool" }, p.tool) : null,
    h("span", { class: "tool-text" }, p.text),
    p.diff ? h("span", { class: "diff" }, h("span", { class: "diff-add" }, `+${p.diff.added}`), h("span", { class: "diff-del" }, `−${p.diff.removed}`)) : null,
    a.command ? copyButton(a.command, "command", actions) : null);
}

/** A step's or an answer's activities: the latest ones while it works, folded into one row once it is done. */
function activityRows(activities: Activity[], dropped: number, live: boolean, actions: Actions): HTMLElement[] {
  const visible = activities.filter((a) => a.kind !== "think");
  if (live) {
    const shown = visible.slice(-8);
    const hidden = dropped + visible.length - shown.length;
    return [...(hidden > 0 ? [row("row-more", h("span", { class: "muted" }, `${hidden} earlier`))] : []), ...shown.map((a) => activityRow(a, actions))];
  }
  if (!visible.length) return [];
  const n = visible.length;
  return [row("row-fold", h("details", {},
    h("summary", {}, `${n} action${n === 1 ? "" : "s"}${dropped ? ` (+${dropped} not shown)` : ""}`, icon("chevron-right", "fold-chevron")),
    h("ol", { class: "rail" }, ...visible.map((a) => activityRow(a, actions)))))];
}

/** While nothing it does shows yet, a live card says it is at work. */
function working(activities: Activity[], text: string): HTMLElement[] {
  return activities.some((a) => a.status === "running" && a.kind !== "think") ? [] : [row("row-text s-run", h("span", { class: "muted" }, text))];
}

/** Where a message's artifact can be looked at, as a named command (never the file name the agent wrote). */
const MESSAGE_VIEWS: Partial<Record<Message["kind"], { command: WebviewCommand; label: string }>> = {
  plan: { command: "openPlan", label: "Open plan" },
  critique: { command: "openFeedback", label: "Open feedback" },
  approval: { command: "openFeedback", label: "Open feedback" },
  implementation: { command: "openChanges", label: "Open changes" },
  review: { command: "openReview", label: "Open review" },
};

/** `itemId`: the timeline item the step is, for the links of its headline (`message.headline`) and items (`message.item.<n>`). */
function messageRow(m: Message, actions: Actions, itemId?: string): HTMLElement {
  const items = m.items.slice(0, 8);
  const view = MESSAGE_VIEWS[m.kind];
  const site = (part: string) => (itemId === undefined ? undefined : { itemId, part });
  return row("row-msg",
    h("div", { class: "handoff" }, `${partyLabel(m.from)} → ${partyLabel(m.to)}`),
    h("div", { class: "headline" }, ...inlineText(m.headline, actions, site("message.headline"))),
    items.length ? h("ul", { class: "md-list items" }, ...items.map((i, n) => h("li", {}, ...inlineText(i, actions, site(`message.item.${n}`))))) : null,
    m.items.length > items.length ? h("div", { class: "muted small" }, `… ${m.items.length - items.length} more`) : null,
    view ? linkButton(view.label, "go-to-file", () => actions.command(view.command)) : null);
}

/** PLAN_FINALIZE → Plan finalize: phases and the configured labels are upper case. */
const stageName = (label: string) => label.charAt(0) + label.slice(1).toLowerCase().replace(/_/g, " ");

function cardHead(who: HTMLElement, extra: Child[], meta: string): HTMLElement {
  return h("header", { class: "turn-head" }, who, ...extra, h("span", { class: "meta" }, meta));
}

/** A step's tokens, named by the CLI whose call it was (a view saved before steps knew it: its party, else unnamed). */
function stepUsage(step: StepCard): string {
  const cli = step.backend ?? (step.agent === "claude" || step.agent === "codex" ? step.agent : null);
  return cli ? cliTokensText(cli, step.costUsd, step.tokens) : usageText(step.costUsd, step.tokens);
}

/** A view's usage by CLI (`live`: with the call under way), or its one total when the view was saved before it was split. */
export function viewUsageText(s: Pick<ViewState, "totals" | "live" | "totalsBy" | "liveBy">, live: boolean): string {
  if (!s.totalsBy) return live ? usageText(s.totals.costUsd + s.live.costUsd || undefined, s.totals.tokens + s.live.tokens || undefined) : usageText(s.totals.costUsd || undefined, s.totals.tokens || undefined);
  return cliUsageText(live ? withLive(s.totalsBy, s.liveBy) : s.totalsBy);
}

/** `itemId`: the timeline item a finished step is (a step under way has none: its links open once it is one). */
function stepCard(step: StepCard, actions: Actions, live: { now: number } | null, itemId?: string): HTMLElement {
  const warn = step.entry?.kind === "warn";
  const time = live ? formatClock((live.now - step.startedAt) / 1000) : formatDuration(step.durationSec);
  const meta = [`${stageName(step.phase)} r${step.round}`, time, live ? "" : stepUsage(step)].filter(Boolean).join(" · ");
  const rows = [
    ...activityRows(step.activities, step.dropped, !!live, actions),
    ...(live && !step.message ? working(step.activities, "Working…") : []),
    step.message ? messageRow(step.message, actions, itemId) : null,
    step.entry && (!step.message || warn) ? row(`row-text ${warn ? "s-warn" : "s-ok"}`, h("span", { class: warn ? "warn-text" : "" }, `${step.entry.status}: ${step.entry.summary}`)) : null,
  ];
  return h("article", { class: `turn${live ? " live" : warn ? " warn" : ""}`, label: `${step.phase} round ${step.round}` },
    cardHead(party(step.agent), step.role ? [h("span", { class: "role" }, roleLabel(step.role))] : [], meta),
    h("ol", { class: "rail" }, ...rows));
}

/** A review's verdict, as a word: it never relies on its colour. */
function verdictChip(place: NonNullable<TurnCard["discussion"]>): HTMLElement | null {
  if (place.step !== "critique") return null;
  return h("span", { class: `verdict verdict-${place.verdict ?? "none"}` }, verdictText(place.verdict));
}

/** `site`: the timeline item and part its answer is, for the links in it (none for a card under way). */
function answerCard(t: TurnCard, actions: Actions, live: { now: number } | null, site?: { itemId: string; part: string }): HTMLElement {
  const p = PROVIDERS[t.backend];
  const time = live ? formatClock((live.now - t.startedAt) / 1000) : formatDuration(t.durationSec);
  const meta = [time, live ? "" : cliTokensText(t.backend, t.costUsd, t.tokens)].filter(Boolean).join(" · ");
  const place = t.discussion;
  // In a discussion the step says what the turn is; the model is in the tooltip.
  const head = place
    ? [h("span", { class: "role", title: modelTitle(t.model) }, live ? discussionDoing(place) : discussionStepText(place)), verdictChip(place)]
    : [h("span", { class: "model", title: modelTitle(t.model) }, shortModel(t.model))];
  const body = live ? working(t.activities, place?.step === "critique" ? "Reviewing…" : place?.step === "synthesis" ? "Synthesizing…" : "Thinking…")
    : t.status === "success" ? [row("row-text row-answer", markdownBody(t.answer ?? "", actions, site))]
      : t.status === "interrupted" ? [row("row-text s-warn", h("span", { class: "warn-text" }, "Stopped before it answered."))]
        : [row("row-text s-err", h("span", { class: "err-text", role: "alert" }, `No answer: ${t.error ?? "the call failed"}`))];
  return h("article", { class: `turn turn-${t.backend}${live ? " live" : ""}${!live && t.status !== "success" ? " failed" : ""}`, label: `${p.agent} (${p.company}) answer` },
    cardHead(speaker(t.backend), head, meta),
    h("ol", { class: "rail" }, ...activityRows(t.activities, t.dropped, !!live, actions), ...body));
}

const OUTCOME_ICON: Record<NonNullable<DiscussionCard["status"]>, { icon: string; tone: string }> = {
  agreed: { icon: "pass-filled", tone: "ok" }, disputed: { icon: "warning", tone: "warn" }, interrupted: { icon: "debug-pause", tone: "warn" }, error: { icon: "error", tone: "err" },
};

/**
 * A /discuss: while it goes on, each turn whole as it finishes and the one under way; once it is over, how it ended,
 * its turns folded, and its answer (the response) whole.
 */
function discussionCard(d: DiscussionCard, actions: Actions, live: { now: number; turn: TurnCard | null } | null, itemId?: string): HTMLElement {
  const who = `${PROVIDERS[d.answerer].agent} answers · ${PROVIDERS[d.critic].agent} reviews`;
  const title = h("span", { class: "speaker-id" }, icon("comment-discussion"), h("strong", {}, "Discussion"));
  if (live) {
    const meta = [formatClock((live.now - d.startedAt) / 1000), `at most ${d.maxRounds} review${d.maxRounds === 1 ? "" : "s"}`].join(" · ");
    return h("article", { class: "turn discussion live", label: "Discussion" },
      cardHead(title, [h("span", { class: "role" }, who)], meta),
      h("div", { class: "discussion-turns" }, ...d.turns.map((t) => answerCard(t, actions, null)), live.turn ? answerCard(live.turn, actions, live) : null));
  }
  const o = OUTCOME_ICON[d.status ?? "error"];
  const status = { status: d.status ?? "error", answerer: d.answerer, critic: d.critic, rounds: d.rounds ?? 0 };
  const split = d.turns.reduce<CliAmounts>((by, t) => addCliAmount(by, t.backend, t.costUsd, t.tokens), {});
  const meta = [formatDuration(d.durationSec), cliUsageText(split) || usageText(d.costUsd, d.tokens)].filter(Boolean).join(" · ");
  const n = d.turns.length;
  const by = discussionAuthor(d);
  return h("article", { class: `turn discussion outcome-${o.tone}`, label: `Discussion: ${discussionOutcome(status)}` },
    cardHead(title, [h("span", { class: "role" }, who)], meta),
    h("div", { class: `discussion-outcome note-${o.tone}` }, icon(o.icon, "note-icon"), h("span", {}, discussionOutcome(status)), d.error ? h("span", { class: "err-text" }, `: ${d.error}`) : null),
    n ? h("details", { class: "discussion-fold" }, h("summary", {}, `${n} turn${n === 1 ? "" : "s"}`, icon("chevron-right", "fold-chevron")),
      h("div", { class: "discussion-turns" }, ...d.turns.map((t, k) => answerCard(t, actions, null, itemId === undefined ? undefined : { itemId, part: `turn.${k}` })))) : null,
    d.answer !== null && d.answer !== undefined
      ? h("section", { class: "discussion-final", label: "Final answer" },
        h("div", { class: "final-head" }, providerMark(by), h("strong", {}, "Final answer"), h("span", { class: "muted" }, `· ${PROVIDERS[by].agent}`)),
        markdownBody(d.answer, actions, itemId === undefined ? undefined : { itemId, part: "answer" }))
      : null);
}

/** A line of its own in the timeline: what happened around the agents' work. */
function note(iconName: string, tone: "" | "ok" | "warn" | "err", ...children: Child[]): HTMLElement {
  return h("div", { class: `note${tone ? ` note-${tone}` : ""}` }, icon(iconName, "note-icon"), h("div", { class: "note-text" }, ...children));
}

const FINISH: Record<string, { icon: string; tone: "ok" | "warn"; text: string }> = {
  DONE: { icon: "pass-filled", tone: "ok", text: "Done" },
  ABORTED: { icon: "circle-slash", tone: "warn", text: "Aborted" },
  HUMAN_REVIEW: { icon: "debug-pause", tone: "warn", text: "Waiting for your decision: Resume (or /resume) asks again" },
  INTERRUPTED: { icon: "debug-pause", tone: "warn", text: "Stopped: Resume (or /resume) continues the run" },
};

const JOB_WORDS: Record<string, string> = {
  pm: "talking", plan: "planning", work: "coding", tests: "writing tests", review: "reviewing", check: "testing", triage: "deciding",
  answer: "answering", resolve: "resolving a conflict", integration_check: "testing the whole", integration_triage: "deciding", resolve_apply: "resolving a conflict",
};
const TASK_STATUS: Record<string, string> = {
  pending: "waiting", coding: "coding", blocked: "asked a question", review: "in review", testing: "testing", triage: "with the techlead",
  merging: "merging", resolving: "resolving", escalated: "waiting for the PM", merged: "merged", cancelled: "cancelled",
};

/** A team run: its phase, who is at work on what, and the board of its tasks. Read-only: you talk to the PM. */
function teamCard(team: TeamCard, now: number): HTMLElement {
  const merged = team.tasks.filter((t) => t.status === "merged").length;
  return h("section", { class: "card team-card", label: `Team run ${team.runId}` },
    h("div", { class: "team-head" }, icon("organization", "card-icon"), h("strong", {}, "Team"), h("span", { class: "team-phase" }, team.phase.toLowerCase()),
      team.tasks.length ? h("span", { class: "muted small" }, `${merged}/${team.tasks.length} task(s) merged`) : null,
      team.outcome ? h("span", { class: "muted small" }, team.outcome) : null),
    team.working.length
      ? h("ul", { class: "team-working" }, ...team.working.map((w) => {
        const m = team.members.find((x) => x.name === w.member);
        return h("li", {}, h("strong", {}, w.member), h("span", { class: "muted" }, ` ${m?.level ?? ""} `),
          `${JOB_WORDS[w.job] ?? w.job}${w.task ? ` ${w.task}` : ""}`, h("span", { class: "muted small" }, ` · ${formatClock((now - w.since) / 1000)}${w.last ? ` · ${w.last}` : ""}`));
      }))
      : h("p", { class: "muted small" }, team.outcome ? "Stopped: /resume continues the team." : "Waiting for you."),
    team.tasks.length
      ? h("ul", { class: "team-board" }, ...team.tasks.map((t) => h("li", { class: `task task-${t.status}` },
        h("span", { class: "task-id" }, t.id), ` ${t.title} `, h("span", { class: "muted small" }, `${t.assignee} · ${TASK_STATUS[t.status] ?? t.status}${t.attempt > 1 ? ` · attempt ${t.attempt}` : ""}`))))
      : null);
}

/** The research job rows the reader opened: a row is drawn anew each time its job changes. */
const jobFolds = new JobFolds();

const JOB_ICON: Record<JobTone, string> = { running: "circle-filled", retrying: "sync", done: "check", failed: "error", stopped: "debug-pause" };

/** A research run's member call: folded, who does what and how it stands; open, its facts and the latest of what it did. */
function jobRow(item: JobItem, actions: Actions): HTMLElement {
  const j = item.job;
  const tone = jobTone(j);
  const now = Date.now();
  const quiet = quietFor(item, now);
  const el = h("details", { class: `job-row job-${tone}`, attrs: { "data-job": j.id, ...(jobFolds.isOpen(j.id) ? { open: "" } : {}) } },
    h("summary", {},
      icon(JOB_ICON[tone], "note-icon job-icon"), h("strong", {}, j.member), h("span", { class: "job-title" }, j.title),
      h("span", { class: "muted small job-meta", attrs: j.state === "running" ? { "data-job-live": j.id } : {} }, jobMeta(item, now))),
    h("dl", { class: "job-facts" }, ...jobFacts(item, now).flatMap(([k, v]) => [h("dt", {}, k), h("dd", { attrs: k === "Last output" ? { "data-job-quiet": j.id } : {} }, v)])),
    item.activities.length
      ? h("ol", { class: "rail" },
        ...(item.dropped ? [row("row-more", h("span", { class: "muted" }, `${item.dropped} earlier`))] : []),
        ...item.activities.map((a) => activityRow(a, actions)))
      : h("p", { class: "muted small" }, j.state === "running" ? "Nothing shown yet." : "It showed nothing."),
    quiet !== null && quiet > 300 ? h("p", { class: "small warn-text" }, "No output for a while: the agent may be waiting on its API.") : null);
  el.addEventListener("toggle", () => jobFolds.set(j.id, (el as HTMLDetailsElement).open));
  return el;
}

const RESEARCH_JOBS: Record<string, string> = {
  advisor: "talking", topics: "splitting the survey", survey: "surveying", fix: "fixing statements", support: "checking statements", gaps: "mapping the gaps",
  gap_check: "trying to close gaps", ideas: "proposing ideas", novelty: "checking novelty", ranking: "ranking ideas", duel: "judging a pair", plan: "planning",
  critique: "criticising a plan", contract: "writing a contract", contract_check: "checking a contract", code: "writing the code", run_review: "reviewing runs",
  paper: "writing the paper", paper_review: "reviewing the paper",
};

const RUN_ICON: Record<ExpRun["state"], [string, JobTone]> = {
  proposed: ["circle-outline", "stopped"], queued: ["clock", "stopped"], waiting: ["cloud-upload", "stopped"], running: ["circle-filled", "running"], done: ["check", "done"],
  failed: ["error", "failed"], lost: ["error", "failed"], timed_out: ["watch", "failed"], skipped: ["debug-pause", "stopped"],
};
const RUN_STATE: Record<ExpRun["state"], string> = {
  proposed: "waiting for your approval", queued: "queued", waiting: "waiting for its outputs", running: "running", done: "done", failed: "failed", lost: "lost",
  timed_out: "timed out", skipped: "skipped",
};

/** A run of a research experiment: folded, what it is and how it stands (its metrics once scored); open, its command and where. */
function expRunRow(r: ExpRun): HTMLElement {
  const [ic, tone] = RUN_ICON[r.state];
  const metrics = r.metrics ? Object.entries(r.metrics).map(([k, v]) => `${k} ${Number(v.toPrecision(4))}`).join(", ") : null;
  const what = `${r.idea} ${r.kind === "eval" ? `evaluator on ${r.name}` : r.name}${r.seed !== null ? ` seed ${r.seed}` : ""}${r.subset ? " (subset)" : ""}`;
  const facts: Array<[string, string]> = [
    ["Command", r.command], ["Runs in", r.cwd], ["Its folder", r.dir], ["Batch", r.batch],
    ...(r.where ? [["Where", r.where === "local" ? "this machine" : "elsewhere"] as [string, string]] : []),
    ...(r.exit !== null ? [["Exit code", String(r.exit)] as [string, string]] : []),
    ...(r.error ? [["Why", r.error] as [string, string]] : []),
    ...(r.scoreError ? [["Scoring", r.scoreError] as [string, string]] : []),
  ];
  return h("details", { class: `job-row job-${tone}`, attrs: { "data-run": r.id } },
    h("summary", {}, icon(ic, "note-icon job-icon"), h("strong", {}, r.id), h("span", { class: "job-title" }, what),
      h("span", { class: "muted small job-meta" }, `${RUN_STATE[r.state]}${metrics ? ` · ${metrics}` : ""}`)),
    h("dl", { class: "job-facts" }, ...facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])));
}

/** A research run: its phase, who works on what (each a button to its job's row), and what the ledgers hold so far. */
function researchCard(r: ResearchCard, now: number, openJob: (member: string) => boolean): HTMLElement {
  const c = r.counts;
  return h("section", { class: "card team-card", label: `Research run ${r.runId}` },
    h("div", { class: "team-head" }, icon("search", "card-icon"), h("strong", {}, "Research"), h("span", { class: "team-phase" }, r.phase.toLowerCase()),
      c ? h("span", { class: "muted small" }, `${c.sources.verified} source(s) verified · ${c.claims.supported} statement(s) supported`) : null,
      r.outcome ? h("span", { class: "muted small" }, r.outcome) : null),
    r.progress ? h("p", { class: "small" }, r.progress) : null,
    r.working.length
      ? h("ul", { class: "team-working" }, ...r.working.map((w) => {
        const b = h("button", { class: "job-link", title: "Show this job", attrs: { type: "button" } }, h("strong", {}, w.member), " ",
          `${RESEARCH_JOBS[w.job] ?? w.job}${w.unit ? ` ${w.unit}` : ""}`, h("span", { class: "muted small" }, ` · ${formatClock((now - w.since) / 1000)}${w.last ? ` · ${w.last}` : ""}`));
        b.addEventListener("click", () => openJob(w.member));
        return h("li", {}, b);
      }))
      : h("p", { class: "muted small" }, r.outcome ? "Stopped: /resume continues the research." : "Waiting for you."));
}

const DOC_ICON: Partial<Record<Extract<TimelineItem, { kind: "document" }>["docKind"], string>> = {
  plan: "checklist", batch: "checklist", acceptance: "pass", dossier: "pass", experiments: "beaker", paper: "book",
};

function timelineItem(item: TimelineItem, actions: Actions): HTMLElement {
  switch (item.kind) {
    case "user": {
      const to = item.pipeline ? "Pipeline" : item.discuss ? "Discuss" : item.team ? "Team" : item.research ? "Research" : item.pm ? "PM" : item.advisor ? "Advisor"
        : item.to ? AGENT_NAMES[item.to] : null;
      return h("div", { class: "user-msg" },
        h("div", { class: "user-to" }, h("span", { class: "sr-only" }, "You"), to ? ` → ${to}` : ""),
        item.text ? h("div", { class: "user-text" }, item.text) : null,
        item.attachments?.length ? h("ul", { class: "files sent", label: "Attached files" }, ...item.attachments.map((a) => fileChip({ name: a.name, detail: attachmentDetail(a), attachment: a }))) : null);
    }
    case "info":
      return h("div", { class: `info-note${item.tone === "error" ? " error" : ""}`, role: item.tone === "error" ? "alert" : undefined },
        icon(item.tone === "error" ? "error" : "info", "note-icon"), h("pre", { class: "text" }, item.text));
    case "run":
      return h("div", { class: "run-divider" }, h("span", { class: "run-id" }, `Run ${item.runId}`), h("span", { class: "run-task" }, item.task.split("\n")[0]!.slice(0, 200)));
    case "step":
      return stepCard(item.step, actions, null, item.id);
    case "answer":
      return answerCard(item.turn, actions, null, { itemId: item.id, part: "answer" });
    case "discussion":
      return discussionCard(item.discussion, actions, null, item.id);
    case "warning":
      return note("warning", "warn", h("span", { class: "sr-only" }, "warning: "), item.text);
    case "permission":
      return note(item.answer.decision === "deny" ? "circle-slash" : "pass", item.answer.decision === "deny" ? "warn" : "",
        `${whoLabel(item.agent, item.role)} ${item.label}: ${permissionAnswerText(item.answer, item.rules)}`);
    case "review":
      return note("debug-pause", "warn", `Decision deferred (${item.review.reason}): ${item.review.message}`);
    case "question":
      return questionHistory(item);
    case "pm":
      return h("div", { class: "pm-msg" }, h("div", { class: "pm-head" }, icon("person", "note-icon"), item.who ?? "PM"), markdownBody(item.text, actions, { itemId: item.id, part: "text" }));
    case "document":
      return h("details", { class: "team-doc", attrs: { open: "" } },
        h("summary", {}, icon(DOC_ICON[item.docKind] ?? "note", "note-icon"), item.title),
        markdownBody(item.text, actions, { itemId: item.id, part: "text" }));
    case "job":
      return jobRow(item, actions);
    case "exprun":
      return expRunRow(item.run);
    case "usage":
      return h("div", { class: "info-note usage-note", role: "status" }, icon("graph", "note-icon"), h("span", { class: "text" }, usageSummaryText(item.of, item.usage, item.total)));
    case "finish": {
      const f = FINISH[item.phase] ?? { icon: "circle-outline", tone: "warn", text: item.phase };
      return h("div", { class: `finish finish-${f.tone}`, role: "status" },
        icon(f.icon, "note-icon"),
        h("div", { class: "note-text" }, h("strong", {}, f.text), item.summary ? `: ${item.summary}` : "",
          h("div", { class: "finish-actions" }, linkButton("Report", "output", () => actions.command("openReport")), linkButton("Changes", "git-compare", () => actions.command("openChanges")))));
    }
  }
}

// ------------------------------------------------------------------ attached files
/** The image URIs the host granted, by attachment id (null: the copy is gone); the previews of files still being stored, by key. */
const imageUris = new Map<string, string | null>();
const previews = new Map<string, string>();

const FILE_ICONS: Array<[RegExp, string]> = [[/^image\//, "file-media"], [/^application\/pdf$/, "file-pdf"], [/^(text\/|application\/(json|xml|yaml|toml))/, "file-code"]];
const fileIcon = (mediaType: string | null) => icon(FILE_ICONS.find(([re]) => mediaType && re.test(mediaType))?.[1] ?? "file");

/** A thumbnail: the image, once the host granted its copy, or a preview while it is stored; an icon otherwise. */
function paintThumb(thumb: HTMLElement): void {
  const id = thumb.dataset.attachment;
  const key = thumb.dataset.key;
  const src = (id ? imageUris.get(id) : undefined) ?? (key ? previews.get(key) : undefined);
  const gone = !!id && imageUris.get(id) === null;
  thumb.classList.toggle("missing", gone);
  thumb.title = gone ? "This copy is no longer there" : "";
  if (src) {
    const img = thumb.querySelector("img") ?? h("img", { attrs: { alt: "" } });
    if (img.getAttribute("src") !== src) img.setAttribute("src", src);
    thumb.replaceChildren(img);
  } else thumb.replaceChildren(icon(gone ? "warning" : thumb.dataset.icon ?? "file"));
}

/** One attached file: its thumbnail or icon, its name (as text), what it is, and a remove control when it can go. */
function fileChip(o: { name: string; detail: string; attachment: Attachment | null; key?: string; status?: AttachmentChip["status"]; remove?: () => void }): HTMLElement {
  const a = o.attachment;
  const thumb = h("span", { class: "file-thumb", attrs: { "aria-hidden": "true" } });
  if (a?.image) thumb.dataset.attachment = a.id;
  if (o.key) thumb.dataset.key = o.key;
  const iconEl = o.status === "uploading" ? icon("loading", "codicon-modifier-spin") : o.status === "error" ? icon("error") : fileIcon(a?.mediaType ?? null);
  thumb.dataset.icon = iconEl.className.replace(/^codicon codicon-/, "").split(" ")[0]!;
  thumb.append(iconEl);
  if (a?.image || (o.key && previews.has(o.key))) paintThumb(thumb);
  const x = o.remove ? h("button", { class: "icon-btn file-x", title: `Remove ${o.name}`, label: `Remove ${o.name}`, attrs: { type: "button" } }, icon("close")) : null;
  x?.addEventListener("click", o.remove!);
  return h("li", { class: `file-chip${o.status ? ` file-${o.status}` : ""}`, title: o.name },
    thumb, h("span", { class: "file-text" }, h("span", { class: "file-name" }, o.name), h("span", { class: `file-detail${o.status === "error" ? " err-text" : ""}` }, o.detail)), x);
}

/**
 * The media type of the raster image whose base64 `data` this is, by its first bytes, or null: only such an image is
 * previewed, never SVG or HTML, whatever the file says it is.
 */
export function rasterType(data: string): string | null {
  let head = "";
  try {
    head = atob(data.slice(0, 16));
  } catch {
    return null;
  }
  const b = [...head].map((c) => c.charCodeAt(0));
  if (b[0] === 0x89 && head.slice(1, 4) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (head.startsWith("GIF8")) return "image/gif";
  return head.startsWith("RIFF") && head.slice(8, 12) === "WEBP" ? "image/webp" : null;
}

/** Dropped from VS Code's Explorer or an editor: a URI, no file the webview can read. */
const URI_TYPES = ["text/uri-list", "application/vnd.code.uri-list", "codefiles", "resourceurls"];

// ------------------------------------------------------------------ questions for you
function decisionCard(d: PendingDecision, generation: number, actions: Actions, files: number): HTMLElement {
  const placeholder = needsInput(d.review.reason)
    ? "What the implementer needs (with Unblock and retry), or your note for Revise"
    : "Note for the agents (optional; with Resume or Revise)";
  const note = h("textarea", { class: "input note-input", attrs: { rows: "2", placeholder, "aria-label": "Note for the agents" } });
  const VIEW: Record<string, { command: WebviewCommand; label: string; icon: string }> = {
    plan: { command: "openPlan", label: "Plan", icon: "go-to-file" }, review: { command: "openReview", label: "Review", icon: "go-to-file" },
    feedback: { command: "openFeedback", label: "Feedback", icon: "go-to-file" }, report: { command: "openReport", label: "Report", icon: "output" },
  };
  const choices = decisionChoices(d.review).map((c) => {
    const b = h("button", { class: c.key === "resume" ? "btn primary" : c.key === "abort" ? "btn danger" : "btn secondary", title: c.hint, attrs: { type: "button" } },
      h("span", { class: "choice-label" }, c.label), h("small", { class: "hint" }, c.hint));
    b.addEventListener("click", () => actions.decide(d.id, c.key, note.value.trim() || null));
    return b;
  });
  return h("section", { class: "card decision", role: "group", label: "Decision needed", attrs: { "data-generation": String(generation) } },
    h("h2", {}, icon("warning", "card-icon"), `Your decision is needed · ${d.review.reason}`),
    h("p", { class: "text" }, d.review.message),
    d.review.details.length ? h("ul", { class: "items" }, ...d.review.details.slice(0, 8).map((x) => h("li", {}, x))) : null,
    h("div", { class: "row-links" },
      ...d.views.map((v) => (VIEW[v] ? linkButton(VIEW[v]!.label, VIEW[v]!.icon, () => actions.command(VIEW[v]!.command)) : null)),
      linkButton("Changes", "git-compare", () => actions.command("openChanges"))),
    note,
    // A decision never takes the composer's files: they would be lost to the run without a word.
    files ? h("p", { class: "muted small files-hint" }, icon("attach"), ` ${files} file${files === 1 ? "" : "s"} below ${files === 1 ? "does" : "do"} not go with a decision. ` +
      "To give them to the run, send them with a message first (a note for its next step), or choose Decide later, then /resume with a note.") : null,
    h("div", { class: "choices" }, ...choices));
}

function permissionCard(p: PendingPermission, actions: Actions): HTMLElement {
  const r = p.request;
  const message = h("input", { class: "input", attrs: { type: "text", placeholder: "Message for the agent if you deny (optional)", "aria-label": "Message for the agent if you deny" } });
  const answer = (key: PermissionAnswer["decision"]): PermissionAnswer => (key === "deny" ? (message.value.trim() ? { decision: "deny", message: message.value.trim() } : { decision: "deny" }) : { decision: key });
  return h("section", { class: "card permission", role: "group", label: "Permission request" },
    h("h2", {}, icon("shield", "card-icon"), `${whoLabel(p.agent, p.role, p.member)} asks to use ${r.tool}`),
    h("code", { class: "code" }, r.label),
    r.description ? h("p", { class: "text" }, r.description) : null,
    r.blockedPath ? h("p", { class: "muted" }, `path: ${r.blockedPath}`) : null,
    message,
    h("div", { class: "choices" }, ...permissionChoices(r).map((c) => {
      // "Always allow" names the rules it saves: shown under it, a few lines at most; the tooltip has them all.
      const always = c.key === "always";
      const b = h("button", {
        class: c.key === "once" ? "btn primary" : c.key === "deny" ? "btn secondary" : "btn", label: c.label,
        title: [always ? c.label : "", c.hint].filter(Boolean).join("\n") || undefined, attrs: { type: "button" },
      }, h("span", { class: "choice-label" }, always ? "Always allow" : c.label), always ? h("span", { class: "choice-rules" }, r.rules.join(", ")) : null);
      b.addEventListener("click", () => actions.permit(r.id, answer(c.key)));
      return b;
    })));
}

// ------------------------------------------------------------------ questions of the agents
/** What the user has picked and written in each open question, kept while the card is rebuilt (a new question arrives, a file is added). */
const drafts = new Map<string, FormState>();
/** The questions whose answer is on its way: the form waits for the outcome (a retry is possible after a few seconds, if none came). */
const sending = new Map<string, number>();
const RESEND_MS = 4000;
/** The questions whose form the user hid to read the conversation: the card shrinks to a bar, the question still waits. */
const folds = new QuestionFolds();
let optionSeq = 0;

/**
 * An agent's question, whole: each question with its header, each option with its description, a way to choose one or several and
 * to write words of your own (the details of the choice, or another answer; an open question has only them). Nothing is chosen until the user does it; Submit is enabled once every question has an answer. There
 * is no "always allow": an answer is information, not a permission. Hide folds the form into a bar, so what the question is
 * about can be read; it changes nothing of the request, and Show brings the form back as it was.
 */
function questionCard(request: ClarificationRequest, actions: Actions): HTMLElement {
  let form = drafts.get(request.id) ?? emptyForm();
  const questions = request.questions;
  const inputs: Array<{ q: (typeof questions)[number]; option: string | null; el: HTMLInputElement }> = [];
  const groups = questions.map((q, qi) => {
    const group = `agentduo-q${++optionSeq}`;
    const legend = h("legend", { class: "q-text" }, q.header ? h("span", { class: "q-header" }, q.header) : null, q.question);
    const open = isOpen(q);
    const hint = h("p", { class: "muted small" }, open
      ? "Answer in your own words."
      : q.multiSelect ? "Choose any number that apply; add details, or write your own answer." : "Choose one; add details, or write your own answer.");
    const options = q.options.map((o) => {
      const box = h("input", { attrs: { type: q.multiSelect ? "checkbox" : "radio", name: group, value: o.id } });
      inputs.push({ q, option: o.id, el: box });
      box.addEventListener("change", () => {
        // A radio reports only what became chosen; a checkbox says which way it went. Either way the form decides.
        const chosen = (form.picked[q.id] ?? []).includes(o.id);
        if (box.checked !== chosen) form = toggleOption(questions, form, q.id, o.id);
        sync();
      });
      return h("label", { class: "q-option" }, box, h("span", { class: "q-option-text" }, h("span", { class: "q-label" }, o.label), o.description ? h("span", { class: "q-desc" }, o.description) : null));
    });
    const words = h("input", {
      class: "input", label: open ? `Your answer to question ${qi + 1}` : `Details or your own answer to question ${qi + 1}`,
      attrs: { type: "text", placeholder: open ? "Your answer…" : "Details, or another answer…", maxlength: "4000" },
    });
    inputs.push({ q, option: null, el: words });
    words.addEventListener("input", () => {
      form = setWords(questions, form, q.id, words.value);
      sync(words);
    });
    return h("fieldset", { class: "q-group" }, legend, hint, ...options, h("div", { class: "q-other" }, words));
  });
  const problem = h("p", { class: "muted small", role: "status" });
  const submit = button("Submit answers", () => {
    const answers = formSubmission(questions, form);
    if (!answers || sending.has(request.id)) return;
    sending.set(request.id, Date.now());
    sync();
    actions.answerQuestion(request.id, request.callId, { kind: "answered", answers });
  }, { class: "btn primary" });
  const later = button("Answer later", () => actions.answerQuestion(request.id, request.callId, { kind: "defer" }),
    { class: "btn secondary", title: keptByRun(request) ? "The run waits, with the question saved. /resume answers it." : "Ends this answer: the agent cannot wait. Ask again afterwards." });
  const dismiss = dismissable(request)
    ? button("Don't answer", () => actions.answerQuestion(request.id, request.callId, { kind: "cancelled" }), { class: "btn secondary", title: "Tells the agent it got no answer" })
    : null;

  function sync(typing?: HTMLInputElement): void {
    drafts.set(request.id, form);
    for (const i of inputs) {
      if (i.option === null) {
        if (i.el !== typing && i.el.value !== (form.words[i.q.id] ?? "")) i.el.value = form.words[i.q.id] ?? "";
      } else i.el.checked = (form.picked[i.q.id] ?? []).includes(i.option);
    }
    const at = sending.get(request.id);
    const waiting = at !== undefined && Date.now() - at < RESEND_MS;
    if (!waiting) sending.delete(request.id);
    submit.disabled = waiting || !formComplete(questions, form);
    problem.textContent = waiting ? "Sending your answer…" : formComplete(questions, form) ? "" : `Not yet: ${formProblems(questions, form).join("; ")}.`;
  }
  sync();
  const body = h("div", { class: "q-body", attrs: { id: `agentduo-qbody${++optionSeq}` } }, ...groups, problem, h("div", { class: "choices" }, submit, later, dismiss));
  const note = h("span", { class: "q-waiting muted small" });
  const fold = h("button", { class: "btn small q-fold", attrs: { type: "button", "aria-controls": body.id, "data-fold": request.id } });
  const card = h("section", { class: "card question", role: "group", label: `Question from ${whoLabel(request.agent, request.role)}` },
    h("div", { class: "q-bar" },
      h("h2", {}, icon("question", "card-icon"), h("span", { class: "q-title" },
        `${whoLabel(request.agent, request.role, request.member)} asks you ${questions.length === 1 ? "a question" : `${questions.length} questions`}`, note)),
      fold),
    body);
  /** Hidden: only the bar, which says the question waits and how far the answer got; the form keeps its inputs as they are. */
  function drawFold(): void {
    const hidden = folds.isHidden(request.id);
    const b = foldButton(hidden, questions.length);
    body.hidden = hidden;
    card.classList.toggle("folded", hidden);
    const at = sending.get(request.id);
    note.textContent = hidden ? ` · ${waitingText(questions, form, at !== undefined && Date.now() - at < RESEND_MS)}` : "";
    fold.replaceChildren(icon(hidden ? "chevron-up" : "chevron-down"), b.text);
    fold.title = b.title;
    fold.setAttribute("aria-label", b.label);
    fold.setAttribute("aria-expanded", String(!hidden));
  }
  fold.addEventListener("click", () => {
    folds.toggle(request.id);
    drawFold();
  });
  drawFold();
  return card;
}

/** A question once over, in the timeline: what was asked, and the answer (or that there was none). */
function questionHistory(item: Extract<TimelineItem, { kind: "question" }>): HTMLElement {
  const outcome = item.status === "answered" ? null
    : item.status === "cancelled" ? "Dismissed without an answer."
      : item.status === "deferred" ? "To be answered later." : "Interrupted before it was answered.";
  const rows = item.questions.map((q) => {
    const a = item.answers?.find((x) => x.questionId === q.id);
    return h("li", {}, h("strong", {}, q.header ? `${q.header}: ` : ""), q.question, h("div", { class: "q-answer" }, a ? `→ ${answerText(q, a)}` : "→ —"));
  });
  return h("div", { class: `question-history${item.status === "answered" ? "" : " ended"}` },
    h("div", { class: "q-head" }, icon(item.status === "answered" ? "pass" : "circle-slash", "note-icon"),
      `${whoLabel(item.agent, item.role, item.member)} asked ${item.questions.length === 1 ? "a question" : `${item.questions.length} questions`}`),
    h("ul", { class: "items" }, ...rows), outcome ? h("p", { class: "muted small" }, outcome) : null,
    h("span", { class: "sr-only" }, answerSummary({ questions: item.questions, answers: item.answers, status: item.status === "deferred" ? "pending" : item.status })));
}

// ------------------------------------------------------------------ settings panel
/**
 * A picker in the manner of Claude Code's model menu: the choice and what it is; a click drops the list of choices
 * down below it, and picking one applies it at once. `key` names it, so it keeps the focus when the panel is rebuilt.
 */
function picker(o: { key: string; label: string; value: string; options: PickOption[]; note?: string | null; pick(value: string): void }): HTMLElement {
  const current = o.options.find((x) => x.value === o.value) ?? { value: o.value, label: o.value, detail: "" };
  const id = `agentduo-pick-${o.key.replace(/\W/g, "-")}`;
  const value = h("span", { class: "pick-value", attrs: { id: `${id}-value` } }, current.label);
  const trigger = h("button", { class: "pick-trigger", attrs: { type: "button", "aria-haspopup": "listbox", "aria-expanded": "false", "aria-labelledby": `${id} ${id}-value`, "data-key": o.key } },
    value, current.detail ? h("span", { class: "pick-detail" }, current.detail) : null, icon("chevron-down", "pick-chevron"));
  const list = h("ul", { class: "pick-list", role: "listbox", attrs: { "aria-labelledby": id } });
  list.hidden = true;
  const field = h("div", { class: "field pick" }, h("span", { class: "field-label", attrs: { id } }, o.label), trigger, list, o.note ? h("div", { class: "muted small" }, o.note) : null);
  const close = (focus: boolean) => {
    list.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    if (focus) trigger.focus();
  };
  const open = () => {
    list.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    (list.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? list.querySelector("button"))?.focus();
    list.scrollIntoView?.({ block: "nearest" });
  };
  list.append(...o.options.map((x) => {
    const chosen = x.value === o.value;
    const b = h("button", { class: "menu-item", role: "option", attrs: { type: "button", "aria-selected": String(chosen) } },
      h("span", { class: "menu-text" }, h("span", { class: "menu-label" }, x.label), x.detail ? h("span", { class: "menu-detail" }, x.detail) : null),
      chosen ? icon("check", "menu-check") : null);
    b.addEventListener("click", () => {
      close(true);
      if (chosen) return;
      value.textContent = x.label;
      o.pick(x.value);
    });
    return h("li", { role: "none" }, b);
  }));
  trigger.addEventListener("click", () => (list.hidden ? open() : close(false)));
  trigger.addEventListener("keydown", (e) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && list.hidden) {
      e.preventDefault();
      open();
    }
  });
  menuKeys(list, () => close(true));
  // Tab, or a click anywhere else, closes it.
  field.addEventListener("focusout", (e) => {
    if (!list.hidden && !field.contains(e.relatedTarget as Node | null)) close(false);
  });
  return field;
}

/** Values as tags, each with a remove control when it can be removed; a new one is typed, and Enter adds it. */
function tagList(o: { key: string; label: string; items: string[]; placeholder: string; add(value: string): void; remove?(value: string): void }): HTMLElement {
  const input = h("input", { class: "input", label: o.label, attrs: { type: "text", placeholder: o.placeholder } });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return; // Enter that commits an IME word adds nothing
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    o.add(text);
    input.value = "";
  });
  const tags = o.items.map((item) => {
    const remove = o.remove;
    const x = remove ? h("button", { class: "tag-x", title: `Remove ${item}`, label: `Remove ${item}`, attrs: { type: "button" } }, icon("close")) : null;
    x?.addEventListener("click", () => remove!(item));
    return h("li", { class: `tag${x ? " removable" : ""}` }, h("span", { class: "tag-text" }, item), x);
  });
  return h("div", { class: "field", attrs: { "data-key": o.key } }, h("span", { class: "field-label" }, o.label),
    tags.length ? h("ul", { class: "tags", label: o.label }, ...tags) : null, input);
}

/** The panel's checkboxes, kept across its rebuilds (each setting changed rebuilds it). */
interface SettingsPrefs {
  save: boolean;
  global: boolean;
  yes: boolean;
}

/** Claude Code's permission modes, with the icons of its mode menu (no codicon has its hand: a person approves). */
const MODE_ICONS: Record<PermissionMode, string> = { manual: "person", acceptEdits: "code", auto: "zap" };
const MODES: PickOption[] = PERMISSION_MODES.map((mode) => ({ value: mode, label: MODE_INFO[mode].label, detail: MODE_INFO[mode].description }));
const PERMISSIONS: Record<string, PickOption> = {
  default: { value: "default", label: "Default", detail: "Codex's own setting (~/.codex/config.toml)" },
  "read-only": { value: "read-only", label: "Read only", detail: "reads the workspace, changes nothing" },
  auto: { value: "auto", label: "Auto", detail: "works in the workspace (sandbox workspace-write)" },
  "full-access": { value: "full-access", label: "Full access", detail: "may change any file and use the network" },
};

function checkbox(key: string, checked: boolean, text: string, change: (checked: boolean) => void): HTMLElement {
  const box = h("input", { attrs: { type: "checkbox", "data-key": key } });
  box.checked = checked;
  box.addEventListener("change", () => change(box.checked));
  return h("label", { class: "check" }, box, text);
}

/** Every setting the chat's commands change, as pickers and tags; each change goes to the worker as that command would. */
function settingsPanel(s: ViewState, actions: Actions, prefs: SettingsPrefs): HTMLElement[] {
  const v = s.settings;
  if (!v) return [h("p", { class: "muted" }, "The settings show once agentduo has read the configuration.")];
  const send = (setting: SettingCommand, o: { yes?: boolean } = {}) => actions.setting({ setting, save: prefs.save, global: prefs.global, yes: !!o.yes });
  const orNull = (value: string) => (value === "default" ? null : value);
  const claudeModel = modelOptions(s, "claude");
  const codexModel = modelOptions(s, "codex");
  const modes = MODES.some((m) => m.value === v.claude.mode) ? MODES : [...MODES, { value: v.claude.mode, label: v.claude.mode, detail: "set in the configuration" }];
  const rule = (kind: "allow" | "deny" | "remove") => (text: string) => send({ target: "claude.permissions", rule: { kind, rule: text } });
  return [
    h("fieldset", { class: "group" },
      h("legend", {}, speaker("claude")),
      picker({ key: "claude.model", label: "Model", ...claudeModel, pick: (m) => send({ target: "claude.model", model: orNull(m) }) }),
      picker({ key: "claude.effort", label: "Effort", ...effortOptions(s, "claude"), pick: (e) => send({ target: "claude.effort", effort: orNull(e) }) }),
      picker({ key: "mode", label: "Mode (chat and pipeline implementer)", value: v.claude.mode, options: modes, pick: (m) => isPermissionMode(m) && send({ target: "mode", mode: m }) }),
      tagList({ key: "claude.allow", label: "Allowed tools", items: v.claude.allow, placeholder: "Add a rule and press Enter, e.g. Bash(npm test:*)", add: rule("allow"), remove: rule("remove") }),
      tagList({ key: "claude.deny", label: "Denied tools", items: v.claude.deny, placeholder: "Add a rule and press Enter, e.g. Bash(git push:*)", add: rule("deny"), remove: rule("remove") }),
      tagList({ key: "claude.dirs", label: "Extra directories", items: v.claude.addDirs, placeholder: "Add a path Claude may also work in, then Enter", add: (dir) => send({ target: "claude.add-dir", dir }) })),
    h("fieldset", { class: "group" },
      h("legend", {}, speaker("codex")),
      // A new model keeps the effort set (as /codex model does); the effort goes with the model set now.
      picker({ key: "codex.model", label: "Model", ...codexModel, pick: (m) => send({ target: "codex.model", model: orNull(m), effort: null }) }),
      picker({ key: "codex.effort", label: "Reasoning", ...effortOptions(s, "codex"), pick: (e) => e !== "default" && send({ target: "codex.model", model: v.codex.model, effort: e }) }),
      picker({
        key: "codex.permissions", label: "Permissions", value: PERMISSIONS[v.codex.permissions] ? v.codex.permissions : "default", options: CODEX_PRESETS.map((p) => PERMISSIONS[p]!),
        pick: (p) => send({ target: "codex.permissions", preset: p as (typeof CODEX_PRESETS)[number] }, { yes: prefs.yes }),
      }),
      checkbox("codex.yes", prefs.yes, " confirm full access (Codex may change any file and use the network)", (c) => (prefs.yes = c))),
    checkbox("save", prefs.save, " save changes to .agentduo/config.yaml (otherwise for this session only)", (c) => (prefs.save = c)),
    checkbox("global", prefs.global, " save changes for every workspace, in ~/.config/agentduo/config.yaml", (c) => (prefs.global = c)),
  ];
}

// ------------------------------------------------------------------ usage
/** /usage as the panel shows it: each limit with a meter (its words say the same), then the rest as Claude prints it. */
function usageNodes(r: UsageReport): HTMLElement[] {
  return usageRows(r).map((row) => {
    const indent = row.indent ? ` indent-${row.indent}` : "";
    switch (row.kind) {
      case "agent":
      case "heading":
        return h("div", { class: `usage-${row.kind}` }, row.text);
      case "group":
        return h("div", { class: `usage-group${indent}` }, row.text);
      case "limit":
        return h("div", { class: `usage-limit${indent}` }, row.text);
      case "bar": {
        const percent = Math.min(100, Math.max(0, row.percent ?? 0));
        const fill = h("span", { class: `usage-fill${percent >= 90 ? " full" : percent >= 70 ? " high" : ""}` });
        fill.style.width = `${percent}%`;
        return h("div", { class: `usage-meter${indent}` },
          h("span", { class: "usage-track", role: "meter", label: row.text, attrs: { "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(percent) } }, fill),
          h("span", { class: "usage-percent" }, row.text));
      }
      case "muted":
        return h("div", { class: `usage-muted muted${indent}` }, row.text);
      case "error":
        return h("div", { class: `usage-error${indent}` }, icon("error", "note-icon"), h("span", {}, row.text));
      case "blank":
        return h("div", { class: "usage-gap", attrs: { "aria-hidden": "true" } });
      default:
        return h("div", { class: `usage-text${indent}` }, row.text);
    }
  });
}

// ------------------------------------------------------------------ the view
const STAGE_ICON: Record<StageStatus, string> = { done: "check", active: "circle-filled", stopped: "debug-pause", pending: "circle-outline" };
const STAGE_WORD: Record<StageStatus, string> = { done: "done", active: "running", stopped: "stopped", pending: "to do" };

const PROBLEM_ACTIONS: Record<string, Array<{ command: WebviewCommand; label: string }>> = {
  node: [{ command: "configureNode", label: "Set Node path" }, { command: "restart", label: "Retry" }],
  worker: [{ command: "restart", label: "Retry" }, { command: "doctor", label: "Doctor" }],
  config: [{ command: "openConfiguration", label: "Open configuration" }, { command: "doctor", label: "Doctor" }],
  missing_cli: [{ command: "doctor", label: "Doctor" }, { command: "openConfiguration", label: "Open configuration" }],
  not_repo: [{ command: "doctor", label: "Doctor" }],
  git: [{ command: "doctor", label: "Doctor" }],
  environment: [{ command: "chooseWorkspace", label: "Choose folder" }],
  // Another agentduo works in the workspace: the banner goes by itself once it is done.
  locked: [],
};

/** Where the composer's next message goes: an agent, or the pipeline for this one message. */
type Target = Backend | "pipeline" | "discuss" | "team" | "research";
/** A route the recipient menu sets for the next message only. */
type Once = "pipeline" | "discuss" | "team" | "research";
const ONCE: Record<Once, { icon: string; label: string }> = {
  pipeline: { icon: "run-all", label: "Pipeline" }, discuss: { icon: "comment-discussion", label: "Discuss" }, team: { icon: "organization", label: "Team" },
  research: { icon: "search", label: "Research" },
};
const otherAgent = (b: Backend): Backend => (b === "codex" ? "claude" : "codex");
type Panel = "settings" | "usage" | "commands" | "target" | "mode";

/** Shift+Tab alone: in the message box and the mode menu it switches Claude's mode, as in Claude Code. */
const shiftTab = (e: KeyboardEvent) => e.key === "Tab" && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;

/** Arrow keys, Home and End move between a menu's items; Escape closes it. */
function menuKeys(menu: HTMLElement, close: () => void): void {
  menu.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const move = { ArrowDown: at + 1, ArrowUp: at - 1 + items.length, Home: 0, End: items.length - 1 }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      items[move % items.length]!.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  });
}

/** Builds the sidebar once, then updates it in place, re-creating only what changed (by identity, the reducer is immutable). */
export function createUi(root: HTMLElement, actions: Actions, initialDraft = ""): {
  update(s: ViewState): void; focusComposer(): void; showSettings(): void; tick(): void; setUris(uris: Record<string, string | null>): void;
  /** The host's answer to `findFiles`: only the latest query's is shown. */
  fileMatches(seq: number, matches: PathEntry[]): void;
  /** The host is to reload the page: `done` once the files read here are all with the host (none is lost with it). */
  release(done: () => void): void;
  /** A message that could not be sent now comes back to the composer, unless something new was typed there meanwhile. */
  restoreDraft(text: string): void;
} {
  const stages = h("ol", { class: "stages" });
  const progressMeta = h("span", { class: "progress-meta" });
  const progress = h("nav", { class: "progress", label: "Workflow" }, stages, progressMeta);
  const problem = h("div", { class: "banner", role: "alert" });
  const timeline = h("main", { class: "timeline", attrs: { tabindex: "0", "aria-label": "Conversation and agent activity", "aria-live": "off" } });
  const notice = h("div", { class: "notice muted", role: "note" });
  const live = h("div", { class: "live-slot" });
  const empty = h("div", { class: "empty" });
  const jump = h("button", { class: "btn small jump", attrs: { type: "button" } }, icon("arrow-down"), "New activity");
  jump.addEventListener("click", () => {
    pinned = true;
    timeline.scrollTop = timeline.scrollHeight;
    jump.hidden = true;
  });
  jump.hidden = true;
  const pending = h("div", { class: "pending" });
  const announce = h("div", { class: "sr-only", attrs: { "aria-live": "polite" } });

  // Composer: the panels it opens, the completion list, then one box with the input and its controls.
  const settingsBody = h("div", { class: "sheet-body" });
  const settingsSheet = h("section", { class: "sheet", role: "region", label: "Settings", attrs: { id: "agentduo-settings" } },
    h("header", { class: "sheet-head" }, h("strong", {}, "Settings"), h("span", { class: "spacer" }),
      (() => {
        const b = h("button", { class: "icon-btn", title: "Close settings", label: "Close settings", attrs: { type: "button" } }, icon("close"));
        b.addEventListener("click", () => setPanel(null, true));
        return b;
      })()),
    settingsBody);
  // /usage: a sheet like the settings', opened by a new report, refreshed or closed by the user.
  const usageBody = h("div", { class: "sheet-body usage-body", attrs: { "aria-live": "polite" } });
  const sheetButton = (name: string, label: string, onClick: () => void) => {
    const b = h("button", { class: "icon-btn", title: label, label, attrs: { type: "button" } }, icon(name));
    b.addEventListener("click", onClick);
    return b;
  };
  const usageSheet = h("section", { class: "sheet usage-sheet", role: "region", label: "Usage", attrs: { id: "agentduo-usage", tabindex: "-1" } },
    h("header", { class: "sheet-head" }, h("strong", {}, "Usage"), h("span", { class: "muted usage-hint" }, "Claude Code and Codex plan limits"), h("span", { class: "spacer" }),
      sheetButton("refresh", "Refresh usage", () => actions.usage()),
      sheetButton("close", "Close usage", () => setPanel(null, true))),
    usageBody);
  const commandsMenu = h("ul", { class: "menu commands", role: "menu", label: "Commands", attrs: { id: "agentduo-commands" } });
  const targetMenu = h("ul", { class: "menu target-menu", role: "menu", label: "Send to", attrs: { id: "agentduo-target" } });
  const modeMenu = h("ul", { class: "menu mode-menu", role: "menu", label: "Modes", attrs: { id: "agentduo-mode" } });
  const menu = h("ul", { class: "menu completions", role: "listbox", label: "Commands", attrs: { id: "agentduo-completions" } });
  menu.hidden = true;
  const input = h("textarea", {
    class: "composer-input",
    attrs: { rows: "1", "aria-label": "Message to agentduo", role: "combobox", "aria-autocomplete": "list", "aria-controls": "agentduo-completions", "aria-expanded": "false" },
  });
  input.value = initialDraft;
  const commandsBtn = h("button", { class: "icon-btn slash", title: "Commands (/)", label: "Commands", attrs: { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", "aria-controls": "agentduo-commands" } },
    h("span", { attrs: { "aria-hidden": "true" } }, "/"));
  const targetIcon = h("span", { class: "chip-icon" });
  const targetName = h("span", { class: "chip-name" });
  const targetDetail = h("span", { class: "chip-detail" });
  const targetBtn = h("button", { class: "chip target", attrs: { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", "aria-controls": "agentduo-target" } },
    targetIcon, targetName, targetDetail, icon("chevron-down", "chip-chevron"));
  const modeIcon = h("span", { class: "chip-icon" });
  const modeName = h("span", { class: "chip-name" });
  const modeBtn = h("button", { class: "chip mode", attrs: { type: "button", "aria-haspopup": "menu", "aria-expanded": "false", "aria-controls": "agentduo-mode" } },
    modeIcon, modeName, icon("chevron-down", "chip-chevron"));
  const sendIcon = icon("arrow-up");
  const sendBtn = h("button", { class: "send-btn", attrs: { type: "button" } }, sendIcon);
  const attachBtn = h("button", { class: "icon-btn attach", title: "Attach files: images, PDFs, text, code… (or paste an image, or Shift+drag files from your system here)", label: "Attach files", attrs: { type: "button" } }, icon("attach"));
  attachBtn.addEventListener("click", () => actions.attach());
  const files = h("ul", { class: "files composer-files", label: "Files for your next message" });
  files.hidden = true;
  const fileHint = h("div", { class: "file-hint muted small", role: "status" });
  fileHint.hidden = true;
  // The menus float over the timeline, just above the box they belong to; the settings take room of their own.
  const box = h("div", { class: "composer-box" }, files, input, h("div", { class: "composer-bar" }, attachBtn, commandsBtn, targetBtn, modeBtn, h("span", { class: "spacer" }), sendBtn));
  const composer = h("footer", { class: "composer" }, settingsSheet, usageSheet, h("div", { class: "composer-anchor" }, commandsMenu, targetMenu, modeMenu, menu, fileHint, box));
  root.replaceChildren(progress, problem, timeline, pending, composer, announce);
  // The jump button floats at the bottom of the timeline (sticky), over the content, never pushing the composer.
  timeline.append(notice, empty, live, jump);
  root.setAttribute("aria-busy", "false");

  let state: ViewState | null = null;
  let composing = false;
  // The reader is at the bottom: keep them there while the timeline grows or changes size (a question card opens,
  // the sidebar is resized). Scrolling up unpins it; scrolling back down pins it again.
  let pinned = true;
  const items = new Map<string, { item: TimelineItem; el: HTMLElement }>();
  let lastPending: { decision: unknown; permissions: unknown; questions: unknown; files: number } = { decision: undefined, permissions: undefined, questions: undefined, files: 0 };
  let lastSettings: unknown[] = [];
  const prefs: SettingsPrefs = { save: false, global: false, yes: false };
  let completions: Completion[] = [];
  /** The @ the caret is in (null: none, or the list is closed for this text), and the paths the host last found for one. */
  let mention: MentionRange | null = null;
  let found: PathEntry[] = [];
  /** The query last asked for, and its seq: an answer to an earlier one is dropped. */
  let asked: string | null = null;
  let findSeq = 0;
  let findTimer: ReturnType<typeof setTimeout> | undefined;
  /** How many rows the list has: paths for an @, else commands. */
  const choices = () => (mention ? found.length : completions.length);
  let selected = 0;
  /** The text the list was closed for (Esc, or a pick with Enter): it stays closed until the text changes. */
  let closedFor: string | null = null;
  /** The next message is a pipeline task or a question to discuss (picked in the menu); it goes back to the recipient once sent. */
  let once: Once | null = null;
  let panel: Panel | null = null;
  /** The usage report the panel last opened for, and the one it shows (a new id opens it; one seen before never does). */
  let usageSeen: number | null = null;
  let usageShown: UsageReport | null = null;
  setPanel(null, false);

  const target = (): Target => once ?? state?.recipient ?? "codex";
  /** Stop instead of send: something runs, and there is neither text nor a file to send it as a note. */
  const stopMode = () => !!state && sendStops(state, input.value, reads.size);

  function submit(): void {
    if (!state || !canSubmit(state)) return;
    const route: Route = once ?? "message";
    const text = input.value;
    if (uploading(state) || reads.size) return hint("Some files are still being attached: send once they are ready.");
    const ready = readyAttachments(state);
    // An empty message only means something with files, for a stopped run (the chat says how to continue it), or as a usage hint.
    if (!text.trim() && !ready.length && route === "message" && state.status !== "paused") return;
    actions.submit(text, route, ready);
    input.value = "";
    actions.draft("");
    closedFor = null;
    once = null;
    renderCompletions();
    renderComposer(state);
  }

  let hintTimer: ReturnType<typeof setTimeout> | undefined;
  /** A line above the composer about its files, for a few seconds. */
  function hint(text: string): void {
    fileHint.textContent = text;
    fileHint.hidden = false;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => (fileHint.hidden = true), 8000);
  }

  let fileSeq = 0;
  /** Pasted and dropped files, read here and handed to the host in the order given; a message waits for them. */
  const reads = new FileQueue({
    reader: () => new FileReader(),
    send: (file) => actions.upload(file),
    // A raster image keeps a preview until its copy is shown.
    read: (key, data) => {
      const type = data.length <= 12 * 1024 * 1024 ? rasterType(data) : null;
      if (type) previews.set(key, `data:${type};base64,${data}`);
    },
    failed: (name) => hint(`${name} could not be read.`),
    changed: () => {
      shownFiles = null;
      if (!state) return;
      renderFiles(state);
      renderSend(state);
    },
  });

  /** Pasted or dropped files go to the host one by one, as base64. */
  function uploadFiles(list: File[]): void {
    for (const file of list) {
      const name = file.name || `pasted-${Date.now()}.${(file.type.split("/")[1] ?? "bin").replace(/[^a-z0-9]/gi, "") || "bin"}`;
      if (file.size > ATTACHMENT_LIMITS.fileBytes) {
        hint(`${name} is ${formatBytes(file.size)}; a file can be at most ${formatBytes(ATTACHMENT_LIMITS.fileBytes)}.`);
        continue;
      }
      if (!reads.add(`w${Date.now().toString(36)}${(++fileSeq).toString(36)}`, name, file)) {
        return hint("This tab is reloading to show attached images: paste or drop the files again in a moment.");
      }
    }
  }

  let shownFiles: unknown = null;
  function renderFiles(s: ViewState): void {
    if (shownFiles === s.attachments) return;
    shownFiles = s.attachments;
    // The files still read here come after the host's, until it shows them.
    const local = reads.waiting.filter((f) => !s.attachments.some((c) => c.key === f.key));
    for (const key of previews.keys()) if (!s.attachments.some((c) => c.key === key && !c.attachment) && !local.some((f) => f.key === key)) previews.delete(key);
    files.replaceChildren(...s.attachments.map((c) => fileChip({
      name: c.name, key: c.key, attachment: c.attachment, status: c.status, remove: () => actions.removeFile(c.key),
      detail: c.status === "uploading" ? "attaching…" : c.status === "error" ? c.error ?? "could not be attached" : c.attachment ? attachmentDetail(c.attachment) : "",
    })), ...local.map((f) => fileChip({
      name: f.name, key: f.key, attachment: null, status: "uploading", detail: f.sent ? "attaching…" : "reading…",
      remove: () => {
        if (reads.remove(f.key)) actions.removeFile(f.key);
      },
    })));
    files.hidden = !s.attachments.length && !local.length;
  }

  // Paste: files on the clipboard (a screenshot) are attached; its text, if it has any, is pasted as usual.
  input.addEventListener("paste", (e) => {
    const list = [...(e.clipboardData?.files ?? [])];
    if (!list.length) return;
    if (!e.clipboardData?.getData("text/plain")) e.preventDefault();
    uploadFiles(list);
  });
  // VS Code lets a drop reach the webview only with Shift held; files from the system come with their bytes, those from
  // its Explorer only as URIs, which a webview cannot read.
  const dragKind = (e: DragEvent) => {
    const types = [...(e.dataTransfer?.types ?? [])];
    return types.includes("Files") ? "files" : types.some((t) => URI_TYPES.includes(t)) ? "uris" : null;
  };
  composer.addEventListener("dragover", (e) => {
    if (!dragKind(e)) return;
    e.preventDefault();
    box.classList.add("drop");
  });
  composer.addEventListener("dragleave", () => box.classList.remove("drop"));
  composer.addEventListener("drop", (e) => {
    box.classList.remove("drop");
    const kind = dragKind(e);
    if (!kind) return;
    e.preventDefault();
    const list = [...(e.dataTransfer?.files ?? [])];
    if (list.length) uploadFiles(list);
    else hint("Files from VS Code's Explorer cannot be dropped here: use Attach (the paperclip), or hold Shift and drag the file from Finder or your file manager.");
  });

  function setPanel(next: Panel | null, focusBack: boolean): void {
    const was = panel;
    panel = next;
    settingsSheet.hidden = next !== "settings";
    showUsage();
    commandsMenu.hidden = next !== "commands";
    targetMenu.hidden = next !== "target";
    modeMenu.hidden = next !== "mode";
    commandsBtn.setAttribute("aria-expanded", String(next === "commands"));
    targetBtn.setAttribute("aria-expanded", String(next === "target"));
    modeBtn.setAttribute("aria-expanded", String(next === "mode"));
    if (next === "target" || next === "mode") {
      const list = next === "target" ? targetMenu : modeMenu;
      if (next === "target") renderTargetMenu();
      else renderModeMenu();
      (list.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? list.querySelector("button"))?.focus();
    } else if (next === "commands") commandsMenu.querySelector("button")?.focus();
    else if (next === "settings") settingsBody.querySelector<HTMLElement>("button, input")?.focus();
    else if (next === "usage") {
      // Opened by a report, it takes the focus only from the composer, so Esc closes it; typing elsewhere is left alone.
      if (document.activeElement === input || document.activeElement === document.body) usageSheet.focus();
    } else if (focusBack) (was === "target" ? targetBtn : was === "commands" ? commandsBtn : was === "mode" ? modeBtn : input).focus();
  }

  /** A question for the user (a permission, a decision) goes before the usage panel, which comes back once it is answered. */
  function showUsage(): void {
    usageSheet.hidden = panel !== "usage" || (!!state && hasPending(state));
  }

  function renderUsage(s: ViewState): void {
    const report = s.usage ?? null;
    if (report === usageShown) return;
    usageShown = report;
    if (!report) return;
    usageBody.replaceChildren(...usageNodes(report));
    if (report.id === usageSeen) return;
    usageSeen = report.id;
    setPanel("usage", false);
  }

  function menuItem(o: { radio?: boolean; checked?: boolean; disabled?: boolean; mark: Node; label: string; detail: string; pick: () => void }): HTMLElement {
    const b = h("button", { class: "menu-item", role: o.radio ? "menuitemradio" : "menuitem", attrs: { type: "button", ...(o.radio ? { "aria-checked": String(!!o.checked) } : {}) } },
      h("span", { class: "menu-icon" }, o.mark),
      h("span", { class: "menu-text" }, h("span", { class: "menu-label" }, o.label), h("span", { class: "menu-detail" }, o.detail)),
      o.checked ? icon("check", "menu-check") : null);
    b.disabled = !!o.disabled;
    b.addEventListener("click", () => o.pick());
    return h("li", { role: "none" }, b);
  }

  function renderTargetMenu(): void {
    if (!state) return;
    const s = state;
    const now = target();
    const agent = (b: Backend) => menuItem({
      radio: true, checked: now === b, mark: providerMark(b), label: AGENT_NAMES[b],
      detail: [shortModel(s.models?.[b]), s.settings?.[b].effort].filter(Boolean).join(" · "),
      pick: () => {
        once = null;
        setPanel(null, true);
        if (s.recipient !== b) actions.recipient(b);
        else renderComposer(s);
      },
    });
    const oneOff = (route: Once, detail: string) => menuItem({
      radio: true, checked: now === route, disabled: isBusy(s), mark: icon(ONCE[route].icon), label: ONCE[route].label,
      detail: isBusy(s) ? "something runs: Esc stops it first" : detail,
      pick: () => {
        once = route;
        setPanel(null, true);
        renderComposer(s);
      },
    });
    const answerer = AGENT_NAMES[s.recipient];
    targetMenu.replaceChildren(agent("codex"), agent("claude"),
      oneOff("discuss", `a question: ${answerer} answers, ${AGENT_NAMES[otherAgent(s.recipient)]} reviews, until they agree`),
      oneOff("pipeline", "a task: Codex plans and reviews, Claude critiques and implements"),
      oneOff("team", "a request for a team: you talk to its PM; the techlead plans, the devs build, the testers check"),
      oneOff("research", "a research question: you talk to its advisor; scouts survey, critics check, you choose the ideas to plan"),
      h("li", { class: "menu-sep", role: "separator" }),
      menuItem({ mark: icon("settings-gear"), label: "Models, effort and permissions…", detail: "both agents' settings", pick: () => setPanel("settings", false) }));
  }

  /** Claude Code's mode menu: its three modes, the one in use checked; ⇧+Tab in the message box goes through them too. */
  function renderModeMenu(): void {
    if (!state) return;
    const now = state.mode;
    const focused = modeMenu.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.mode : undefined;
    modeMenu.replaceChildren(
      h("li", { class: "menu-head", role: "presentation" }, h("span", {}, "Modes"), h("span", { class: "menu-keys" }, "⇧+Tab to switch")),
      ...PERMISSION_MODES.map((mode) => {
        const item = menuItem({
          radio: true, checked: now === mode, mark: icon(MODE_ICONS[mode]), label: MODE_INFO[mode].label, detail: MODE_INFO[mode].description,
          pick: () => {
            setPanel(null, true);
            if (state && state.mode !== mode) actions.setting({ setting: { target: "mode", mode }, save: false, global: false, yes: false });
          },
        });
        item.querySelector("button")!.dataset.mode = mode;
        return item;
      }));
    // Rebuilt by a mode changed meanwhile (⇧+Tab in the menu): the item that had the focus keeps it.
    if (focused) modeMenu.querySelector<HTMLButtonElement>(`[data-mode="${focused}"]`)?.focus();
  }

  /** Asks the host for the paths of what follows the @, once typing pauses; a new @ asks again (files come and go). */
  function findFiles(query: string | null): void {
    if (query === asked) return;
    asked = query;
    clearTimeout(findTimer);
    // The @ word ended: its paths go with it, so the next @ never shows them (nor puts one in) before its own come.
    if (query === null) found = [];
    else findTimer = setTimeout(() => actions.findFiles(++findSeq, query), FIND_MS);
  }

  function renderCompletions(): void {
    const text = input.value;
    const closed = composing || text === closedFor;
    const caret = input.selectionStart === input.selectionEnd ? input.selectionStart : null;
    mention = closed || caret === null ? null : mentionAt(text, caret);
    completions = closed || mention ? [] : complete(text);
    findFiles(mention?.query ?? null);
    const rows = choices();
    if (selected >= rows) selected = 0;
    const row = (i: number, cls: string, ...children: Child[]) => {
      const li = h("li", { class: `completion${i === selected ? " selected" : ""}${cls}`, role: "option", attrs: { id: `agentduo-completion-${i}`, "aria-selected": String(i === selected) } }, ...children);
      li.addEventListener("mousedown", (e) => e.preventDefault()); // keep the focus in the input
      li.addEventListener("click", () => pick(i, "click"));
      return li;
    };
    menu.setAttribute("aria-label", mention ? "Files and folders" : "Commands");
    menu.replaceChildren(...(mention
      ? found.map((e, i) => {
        const { name, dir } = splitPath(e.path);
        const li = row(i, " mention", icon(e.kind === "folder" ? "folder" : "file", "completion-icon"), h("span", { class: "completion-label" }, name), h("span", { class: "completion-desc" }, dir));
        li.dataset.path = e.path;
        li.title = e.path;
        return li;
      })
      : completions.map((c, i) => row(i, c.insert ? "" : " hint-only", h("span", { class: "completion-label" }, c.label), h("span", { class: "completion-desc" }, c.description)))));
    menu.hidden = !rows;
    input.setAttribute("aria-expanded", String(!!rows));
    if (rows) input.setAttribute("aria-activedescendant", `agentduo-completion-${selected}`);
    else input.removeAttribute("aria-activedescendant");
    menu.querySelector(".selected")?.scrollIntoView?.({ block: "nearest" });
  }

  /**
   * Fills the input with a suggestion. A path replaces the @ word: Tab or a click opens a folder (its entries are
   * listed next), Enter puts it in with a space and closes the list. A command fills the input; after Enter the list
   * stays closed, so the next Enter sends.
   */
  function pick(i: number, how: "Enter" | "Tab" | "click"): boolean {
    if (mention) {
      const entry = found[i];
      if (!entry) return false;
      const next = insertMention(input.value, mention, entry, how !== "Enter");
      input.value = next.text;
      actions.draft(input.value);
      input.focus();
      input.setSelectionRange(next.caret, next.caret);
      selected = 0;
      renderCompletions();
      if (state) renderSend(state);
      return true;
    }
    const close = how === "Enter";
    const c = completions[i];
    if (!c?.insert || c.insert === input.value) return false;
    input.value = c.insert;
    actions.draft(input.value);
    closedFor = close ? c.insert : null;
    selected = 0;
    renderCompletions();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    return true;
  }

  input.addEventListener("compositionstart", () => {
    composing = true;
    renderCompletions();
  });
  input.addEventListener("compositionend", () => {
    composing = false;
    renderCompletions();
  });
  input.addEventListener("input", () => {
    actions.draft(input.value);
    selected = 0;
    renderCompletions();
    if (state) renderSend(state);
  });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || composing || e.keyCode === 229) return; // an IME is still composing: Enter picks a candidate
    const plain = !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
    // As in Claude Code, Shift+Tab in the message box switches Claude's mode instead of moving the focus back.
    if (shiftTab(e)) {
      e.preventDefault();
      actions.cycleMode();
      return;
    }
    if (choices()) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        selected = (selected + (e.key === "ArrowDown" ? 1 : choices() - 1)) % choices();
        renderCompletions();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closedFor = input.value;
        renderCompletions();
        return;
      }
      if ((e.key === "Tab" || e.key === "Enter") && plain) {
        if (pick(selected, e.key) || e.key === "Tab") {
          e.preventDefault();
          return;
        }
      }
    }
    if (e.key === "Enter" && plain) {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape" && panel === "usage") {
      // The usage panel closes first: an answer under way goes on.
      e.preventDefault();
      setPanel(null, true);
    } else if (e.key === "Escape" && state && isBusy(state)) {
      e.preventDefault();
      actions.interrupt();
    } else if (e.key === "Escape" && once && state) {
      e.preventDefault();
      once = null;
      renderComposer(state);
    }
  });
  input.addEventListener("blur", () => {
    menu.hidden = true;
    input.setAttribute("aria-expanded", "false");
  });
  input.addEventListener("focus", () => renderCompletions());
  // The caret moved without typing (a click, the arrows, Home, End): it may have gone into an @ word or out of one.
  input.addEventListener("click", () => renderCompletions());
  input.addEventListener("keyup", (e) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) renderCompletions();
  });

  sendBtn.addEventListener("click", () => (stopMode() ? actions.interrupt() : submit()));
  commandsBtn.addEventListener("click", () => setPanel(panel === "commands" ? null : "commands", true));
  targetBtn.addEventListener("click", () => setPanel(panel === "target" ? null : "target", true));
  modeBtn.addEventListener("click", () => setPanel(panel === "mode" ? null : "mode", true));
  menuKeys(commandsMenu, () => setPanel(null, true));
  menuKeys(targetMenu, () => setPanel(null, true));
  menuKeys(modeMenu, () => setPanel(null, true));
  modeMenu.addEventListener("keydown", (e) => {
    if (!shiftTab(e)) return;
    e.preventDefault();
    actions.cycleMode();
  });
  for (const sheet of [settingsSheet, usageSheet]) {
    sheet.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPanel(null, true);
      }
    });
  }
  // A click elsewhere closes an open menu (the settings stay until closed: they hold half-typed values).
  document.addEventListener("pointerdown", (e) => {
    if (panel !== "commands" && panel !== "target" && panel !== "mode") return;
    const t = e.target as Node;
    if (![commandsMenu, targetMenu, modeMenu, commandsBtn, targetBtn, modeBtn].some((el) => el.contains(t))) setPanel(null, false);
  });
  commandsMenu.append(...COMMANDS.map((c) => {
    const item = h("button", { class: "menu-item", role: "menuitem", attrs: { type: "button" } },
      h("span", { class: "menu-text" }, h("span", { class: "menu-label mono" }, c.usage), h("span", { class: "menu-detail" }, c.description)));
    item.addEventListener("click", () => {
      setPanel(null, false);
      // A command that takes words goes into the input to be completed; the others run at once.
      if (c.args) {
        input.value = `${c.name} `;
        actions.draft(input.value);
        input.focus();
        renderCompletions();
      } else actions.submit(c.name, "message", []);
    });
    return h("li", { role: "none" }, item);
  }));

  timeline.addEventListener("scroll", () => {
    pinned = nearBottom();
    if (pinned) jump.hidden = true;
  });
  new ResizeObserver(() => {
    if (pinned) timeline.scrollTop = timeline.scrollHeight;
  }).observe(timeline);

  const nearBottom = () => timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 40;

  function renderProgress(s: ViewState): void {
    const shown = runInProgress(s) ? pipelineView(s) : [];
    progress.hidden = !shown.length;
    if (!shown.length) return;
    stages.replaceChildren(...shown.map((p) => h("li", {
      class: `stage stage-${p.status}`, title: [p.agent ? partyLabel(p.agent) : "", p.role ? roleLabel(p.role) : ""].filter(Boolean).join(" · ") || undefined,
      attrs: p.status === "active" ? { "aria-current": "step" } : {},
    }, icon(STAGE_ICON[p.status], "stage-icon"), h("span", { class: "sr-only" }, `${STAGE_WORD[p.status]}: `), stageName(p.label))));
    const usage = viewUsageText(s, true);
    progressMeta.textContent = [`plan ${s.planning.round}/${s.planning.limit || "–"}`, `impl ${s.impl.round}/${s.impl.limit || "–"}`, usage, budgetText(s.budget),
      s.profile && s.profile !== "standard" ? s.profile : ""]
      .filter(Boolean).join(" · ");
  }

  function renderProblem(s: ViewState): void {
    problem.hidden = !s.problem;
    if (!s.problem) return;
    problem.replaceChildren(h("div", { class: "banner-text" }, icon("error", "note-icon"), h("span", {}, s.problem.message)),
      h("div", { class: "row-links" }, ...(PROBLEM_ACTIONS[s.problem.kind] ?? []).map((a) => button(a.label, () => actions.command(a.command), { class: "btn small" }))));
  }

  function renderEmpty(s: ViewState): void {
    empty.hidden = s.timeline.length > 0 || !!s.current || !!s.turn || !!s.discussion;
    if (empty.hidden) return;
    const text = s.session === "choose-folder" ? "This window has several folders: choose the one agentduo works in."
      : "Ask Codex or Claude anything. The menu under the input picks who answers, or hands a task to the Pipeline: Codex plans and reviews it, Claude critiques the plan and implements it. / lists the commands.";
    empty.replaceChildren(
      h("div", { class: "empty-title" }, "agentduo", s.version ? h("span", { class: "empty-version" }, s.version) : null),
      h("p", { class: "muted" }, text));
    if (s.session === "choose-folder") empty.append(button("Choose folder", () => actions.command("chooseWorkspace"), { class: "btn" }));
  }

  function renderTimeline(s: ViewState): void {
    const keep = new Set(s.timeline.map((i) => i.id));
    jobFolds.keep(s.timeline.flatMap((i) => (i.kind === "job" ? [i.job.id] : [])));
    for (const [id, entry] of items) {
      if (!keep.has(id)) {
        entry.el.remove();
        items.delete(id);
      }
    }
    let before: Element = live;
    for (let i = s.timeline.length - 1; i >= 0; i--) {
      const item = s.timeline[i]!;
      let entry = items.get(item.id);
      if (!entry || entry.item !== item) {
        const el = timelineItem(item, actions);
        // A running job's row is drawn anew with every event: the reader on its summary stays there.
        const focused = item.kind === "job" && !!entry?.el.contains(document.activeElement);
        entry?.el.replaceWith(el);
        if (focused) el.querySelector("summary")?.focus();
        entry = { item, el };
        items.set(item.id, entry);
      }
      if (entry.el.nextElementSibling !== before || entry.el.parentElement !== timeline) timeline.insertBefore(entry.el, before);
      before = entry.el;
    }
    notice.hidden = !s.dropped;
    notice.textContent = s.dropped
      ? `${s.dropped} earlier item(s) are no longer shown here, to keep the view light. ${s.logs ? `Every answer is kept in full in ${s.logs}` : "The runs' files keep their steps"}.`
      : "";
    renderEmpty(s);
    renderLive(s);
  }

  /** Opens the row of the job `member` runs now and brings it into view; false when there is none. */
  function openJob(member: string): boolean {
    const item = state ? runningJobOf(state.timeline, member) : null;
    const el = item ? items.get(item.id)?.el as HTMLDetailsElement | undefined : undefined;
    if (!item || !el) return false;
    jobFolds.set(item.job.id, true);
    el.open = true;
    el.scrollIntoView({ block: "nearest" });
    el.querySelector("summary")?.focus();
    return true;
  }

  /** The clocks of running jobs' rows, between the events that draw them anew. */
  function tickJobs(s: ViewState): void {
    const now = Date.now();
    for (const el of timeline.querySelectorAll<HTMLElement>("[data-job-live], [data-job-quiet]")) {
      const id = el.dataset.jobLive ?? el.dataset.jobQuiet!;
      const item = s.timeline.findLast((i): i is JobItem => i.kind === "job" && i.job.id === id);
      if (!item || item.job.state !== "running") continue;
      if (el.dataset.jobLive) el.textContent = jobMeta(item, now);
      else {
        const quiet = quietFor(item, now);
        if (quiet !== null) el.textContent = `${duration(quiet)} ago`;
      }
    }
  }

  function renderLive(s: ViewState): void {
    const now = { now: Date.now() };
    const step = s.current && (s.current.activities.length || s.status === "running" || s.current.message) ? [stepCard(s.current, actions, now)] : [];
    const answering = s.discussion ? [discussionCard(s.discussion, actions, { ...now, turn: s.turn })] : s.turn ? [answerCard(s.turn, actions, now)] : [];
    const team = s.team ? [teamCard(s.team, now.now)] : [];
    const research = s.research ? [researchCard(s.research, now.now, openJob)] : [];
    live.replaceChildren(...team, ...research, ...step, ...answering);
  }

  function renderPending(s: ViewState): void {
    const waiting = readyAttachments(s).length;
    const questions = s.questions ?? [];
    if (lastPending.decision === s.decision && lastPending.permissions === s.permissions && lastPending.questions === questions && lastPending.files === waiting) return;
    const hadFocus = pending.contains(document.activeElement);
    // The Hide/Show of a question keeps the focus when the cards are rebuilt (a file attached meanwhile).
    const foldFocused = hadFocus ? (document.activeElement as HTMLElement).dataset.fold : undefined;
    lastPending = { decision: s.decision, permissions: s.permissions, questions, files: waiting };
    // Drafts of questions no longer waiting are let go, and whether they were hidden.
    for (const id of [...drafts.keys()]) if (!questions.some((q) => q.id === id)) drafts.delete(id);
    for (const id of [...sending.keys()]) if (!questions.some((q) => q.id === id)) sending.delete(id);
    folds.keep(questions.map((q) => q.id));
    const cards = [...s.permissions.map((p) => permissionCard(p, actions)), ...questions.map((q) => questionCard(q, actions)),
      ...(s.decision ? [decisionCard(s.decision, s.generation, actions, waiting)] : [])];
    pending.replaceChildren(...cards);
    if (cards.length) {
      announce.textContent = s.permissions.length ? `${partyLabel(s.permissions[0]!.agent)} asks to use ${s.permissions[0]!.request.tool}`
        : questions.length ? `${whoLabel(questions[0]!.agent, undefined, questions[0]!.member)} asks you a question` : "Your decision is needed";
      const fold = foldFocused ? [...pending.querySelectorAll<HTMLButtonElement>("button[data-fold]")].find((b) => b.dataset.fold === foldFocused) : undefined;
      // A hidden question's form takes no focus: the user put it away to read or to type elsewhere.
      if (fold) fold.focus();
      else if (hadFocus || document.activeElement === input || document.activeElement === document.body) {
        cards.map((c) => c.querySelector<HTMLButtonElement>("button.primary")).find((b) => b && !b.closest("[hidden]"))?.focus();
      }
    } else if (hadFocus) input.focus();
  }

  function renderSend(s: ViewState): void {
    const stopping = stopMode();
    sendIcon.className = `codicon codicon-${stopping ? "debug-stop" : "arrow-up"}`;
    sendBtn.classList.toggle("stop", stopping);
    const label = stopping ? "Stop (Esc): /resume continues a stopped run" : once === "pipeline" ? "Hand the task to the pipeline (Enter)"
      : once === "discuss" ? "Start the discussion (Enter)" : once === "team" ? "Hand the request to the team (Enter)"
      : once === "research" ? "Hand the question to the research team (Enter)"
      : teamActive(s) ? "Send to the PM (Enter)" : researchActive(s) ? "Send to the advisor (Enter)" : s.status === "running" ? "Send the note (Enter)" : "Send (Enter)";
    sendBtn.title = (uploading(s) || reads.size) && !stopping ? "Files are still being attached…" : label;
    sendBtn.setAttribute("aria-label", label);
    sendBtn.disabled = !canSubmit(s);
    attachBtn.disabled = !canSubmit(s);
  }

  function renderComposer(s: ViewState): void {
    if (once && isBusy(s)) once = null; // something started meanwhile (Resume): messages are notes for it, or wait
    input.placeholder = placeholder(s, once);
    input.disabled = !canSubmit(s);
    const t = target();
    const agentTarget = t === "pipeline" || t === "discuss" || t === "team" || t === "research" ? null : t;
    targetIcon.replaceChildren(agentTarget ? providerMark(agentTarget) : icon(ONCE[t as Once].icon));
    targetName.textContent = teamActive(s) ? "PM" : researchActive(s) ? "Advisor" : agentTarget ? AGENT_NAMES[agentTarget] : ONCE[t as Once].label;
    targetDetail.textContent = agentTarget ? shortModel(s.models?.[agentTarget]) : t === "discuss" ? `${AGENT_NAMES[s.recipient]} answers` : "";
    targetDetail.hidden = !targetDetail.textContent;
    const m = agentTarget ? s.models?.[agentTarget] : null;
    const session = viewUsageText(s, false);
    const says = t === "pipeline" ? "The next message is a task for the pipeline"
      : t === "discuss" ? `The next message is a question to discuss: ${AGENT_NAMES[s.recipient]} answers, ${AGENT_NAMES[otherAgent(s.recipient)]} reviews (/discuss)`
        : t === "team" ? "The next message is a request for a team: you then talk to its PM (/team)"
          : t === "research" ? "The next message is a research question: you then talk to its advisor (/research)"
          : teamActive(s) ? "Plain messages go to the team's PM while the team works"
          : researchActive(s) ? "Plain messages go to the research run's advisor while it works" : `Plain messages go to ${AGENT_NAMES[t]} (/${t})`;
    targetBtn.title = [says,
      m ? modelTitle(m) : "", session ? `this session: ${session}` : ""].filter(Boolean).join("\n");
    targetBtn.setAttribute("aria-label", `Send to: ${targetName.textContent}${m ? `, ${modelText(m, { short: true })}` : ""}`);
    targetBtn.classList.toggle("resolving", m?.status === "resolving");
    targetBtn.disabled = !canSubmit(s);
    if (panel === "target") renderTargetMenu();
    const mode = isPermissionMode(s.mode) ? s.mode : null;
    modeIcon.replaceChildren(icon(mode ? MODE_ICONS[mode] : "shield"));
    modeName.textContent = modeLabel(s.mode);
    modeBtn.title = `${modeLabel(s.mode)}: ${mode ? MODE_INFO[mode].description : "Claude's permission mode, set in the configuration"}\n`
      + "Claude in the chat and as the pipeline's implementer. Click to choose, or Shift+Tab in the message box (/mode)";
    modeBtn.setAttribute("aria-label", `Mode: ${modeLabel(s.mode)}`);
    if (panel === "mode") renderModeMenu();
    renderSend(s);
    const inputs = [s.settings, s.catalog, s.models];
    if (inputs.some((x, i) => x !== lastSettings[i])) {
      lastSettings = inputs;
      // The control that had the focus keeps it (by its key): a change rebuilds the panel with the new values.
      const key = (document.activeElement as HTMLElement | null)?.closest("[data-key]")?.getAttribute("data-key");
      const typed = settingsBody.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement && document.activeElement.type === "text";
      settingsBody.replaceChildren(...settingsPanel(s, actions, prefs));
      const again = key ? settingsBody.querySelector<HTMLElement>(`[data-key="${key}"]`) : null;
      (again?.matches("button, input") ? again : again?.querySelector<HTMLElement>(typed ? "input" : "input, button"))?.focus();
    }
  }

  return {
    update(s: ViewState): void {
      const prev = state;
      const grew = !prev || prev.timeline !== s.timeline || prev.current !== s.current || prev.turn !== s.turn || prev.discussion !== s.discussion;
      // The report a reloaded or re-shown tab already had was seen then: only a new one opens the panel.
      if (!prev) usageSeen = s.usage?.id ?? null;
      state = s;
      // A file the host shows now (attaching, stored or failed) is the host's to show; the composer stops waiting for it.
      reads.settle(new Set(s.attachments.map((c) => c.key)));
      renderProgress(s);
      renderProblem(s);
      renderTimeline(s);
      renderPending(s);
      renderComposer(s);
      renderFiles(s);
      renderUsage(s);
      showUsage();
      const last = s.timeline.at(-1);
      if (prev && last && prev.timeline.at(-1) !== last && (last.kind === "finish" || last.kind === "step" || last.kind === "answer" || last.kind === "discussion")) {
        announce.textContent = last.kind === "finish" ? `Run ${last.phase.toLowerCase()}`
          : last.kind === "answer" ? `${PROVIDERS[last.turn.backend].agent} ${last.turn.status === "success" ? "answered" : "did not answer"}`
            : last.kind === "discussion" ? `Discussion: ${discussionOutcome({ status: last.discussion.status ?? "error", answerer: last.discussion.answerer, critic: last.discussion.critic, rounds: last.discussion.rounds ?? 0 })}`
            : `${last.step.phase} ${last.step.entry?.status ?? "finished"}`;
      }
      if (!grew) return;
      if (pinned) timeline.scrollTop = timeline.scrollHeight;
      else jump.hidden = false;
    },
    focusComposer: () => input.focus(),
    setUris(uris: Record<string, string | null>): void {
      for (const [id, uri] of Object.entries(uris)) imageUris.set(id, uri);
      for (const thumb of root.querySelectorAll<HTMLElement>(".file-thumb[data-attachment]")) if (thumb.dataset.attachment! in uris) paintThumb(thumb);
    },
    showSettings: () => setPanel("settings", false),
    fileMatches(seq: number, matches: PathEntry[]): void {
      if (seq !== findSeq) return;
      found = matches;
      selected = 0;
      if (document.activeElement === input) renderCompletions();
    },
    release: (done) => reads.release(done),
    restoreDraft(text: string): void {
      if (input.value.trim() || !text.trim()) return;
      input.value = text;
      actions.draft(text);
      closedFor = text;
      if (state) renderComposer(state);
      input.focus();
      input.setSelectionRange(text.length, text.length);
    },
    tick(): void {
      // The research card's clocks too, unless the reader is on one of its buttons (drawing it anew would take the focus).
      if (state?.current || state?.turn || state?.discussion || (state?.research && !live.contains(document.activeElement))) {
        renderLive(state);
        if (pinned) timeline.scrollTop = timeline.scrollHeight;
      }
      if (state?.research) tickJobs(state);
    },
  };
}
