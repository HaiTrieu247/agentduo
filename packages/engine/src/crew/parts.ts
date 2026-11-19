// The parts of a crew member's prompt (team mode, research mode), and what a session that goes on is given: a fresh
// session every part, one that goes on only the parts it was not given (`MemberSession.seen`).
import { createHash } from "node:crypto";

/**
 * What a member's session was given, part by part (`MemberSession.seen`): a part's key → its digest, a list's items as
 * `<key>#<id>`. A session that goes on is sent a part again only when its digest changed, a list only its new or changed items.
 */
export type SessionView = Record<string, string>;

/** How a prompt is built for a member's session: a fresh one (its identity, every part) or one that goes on (`since`). */
export interface SessionPrompt {
  /** The member's identity, for a fresh session; null when the session continues. */
  identity: string | null;
  /**
   * A session that goes on: what its earlier turns were given. Absent or null (a session recorded before agentduo kept
   * this): every part but the identity, as a fresh prompt has them.
   */
  since?: SessionView | null;
  /** Filled with the digest of every part of the whole prompt: what the session holds once the turn succeeded. */
  view?: SessionView;
}

/**
 * A part of a prompt:
 *  - a text: in every prompt (the role line, the exceptions for this work, the work to act on, what to do now);
 *  - a kept part: given once to a session, then again only when it changed (`digest`, by default the text's). A session that
 *    had an earlier version (`previous`, its digest) is given `delta(previous)` when that says what changed, else the whole text;
 *  - a list: each item given once, then again when it changed (the board's tasks, a task's history, the team's rules). A
 *    session that goes on is given `changed` above its new items, or `unchanged` (when set) when none is new.
 */
export type Part =
  | string
  | { key: string; text: string; digest?: string; delta?: (previous: string) => string | null }
  | { key: string; items: Array<{ id: string; text: string }>; heading: string; changed: string; unchanged?: string; empty?: string };

/** A short digest of a part's text: equal digests, the same text (a session given it once need not be given it again). */
export const digest = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** Whether this prompt is for a session that goes on and knows what it was given. */
export const goesOn = (p: SessionPrompt): p is SessionPrompt & { since: SessionView } => p.identity === null && !!p.since;

/** The prompt's text: every part for a fresh session, and for one that goes on only what it was not given (filling `p.view` either way). */
export function render(parts: Part[], p: SessionPrompt): string {
  const since = goesOn(p) ? p.since : null;
  const out: string[] = [];
  for (const part of parts) {
    if (typeof part === "string") {
      if (part) out.push(part);
    } else if ("items" in part) {
      const fresh = part.items.filter((item) => {
        const key = `${part.key}#${item.id}`;
        const d = digest(item.text);
        if (p.view) p.view[key] = d;
        return !since || since[key] !== d;
      });
      if (fresh.length) out.push([since ? part.changed : part.heading, ...fresh.map((i) => i.text)].join("\n"));
      else if (since && part.unchanged) out.push(part.unchanged);
      else if (!since && !part.items.length && part.empty) out.push(`${part.heading}\n${part.empty}`);
    } else {
      const d = part.digest ?? digest(part.text);
      if (p.view) p.view[part.key] = d;
      const previous = since?.[part.key];
      if (previous === d && !part.delta) continue;
      const text = previous !== undefined && part.delta ? part.delta(previous) ?? part.text : part.text;
      if (text) out.push(text);
    }
  }
  return out.join("\n\n");
}
