// The ids main grants to the links of a conversation's chat (main/documents.ts `syncLinks`): the same numbering the page
// draws, nothing about the target sent to the renderer, and the revocation of what is gone.
import { describe, expect, it } from "vitest";
import type { TimelineItem } from "@agentduo/host/viewState";
import { DocumentService } from "../src/main/documents.js";
import type { DesktopEvent } from "../src/shared/protocol.js";
import { parseInline } from "@agentduo/webview/markdown";
import { markdownLinkRefs } from "../src/shared/documents.js";

const P = "0123456789abcdef";
const C = "20261031-120000-tab-abcd1234";
type Links = Extract<DesktopEvent, { type: "documentLinks" }>;

const make = () => {
  const events: Links[] = [];
  const s = new DocumentService({ post: (e) => e.type === "documentLinks" && events.push(e) });
  return { s, events };
};
const pm = (id: string, text: string) => ({ id, kind: "pm", text }) as TimelineItem;
const answer = (id: string, text: string) => ({ id, kind: "answer", turn: { status: "success", answer: text } }) as unknown as TimelineItem;
const user = (id: string, text: string) => ({ id, kind: "user", text }) as TimelineItem;

describe("granting ids to the chat's links", () => {
  it("grants links to files and to web pages (marked web), numbered among all the links of the text, never sending the target", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[web](https://x.test) [doc](docs/a.md) [mail](mailto:a@x.test) [code](src/x.ts) [other](<my notes/b.md#h>)")], true);
    const ev = events[0]!;
    expect(ev.links.map((l) => [l.itemId, l.part, l.ordinal, l.web ?? false])).toEqual([
      ["a", "text", 0, true], ["a", "text", 1, false], ["a", "text", 3, false], ["a", "text", 4, false],
    ]);
    expect(JSON.stringify(ev)).not.toContain("docs/a.md");
    expect(JSON.stringify(ev)).not.toContain("x.test");
    expect(JSON.stringify(ev)).not.toContain("notes");
    expect(ev.links[0]!.linkId).toMatch(/^k\d+$/);
  });

  it("gives main a web link's page only for its own id and view, and never a file's", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[GitHub docs](https://docs.github.com/en/get-started?x=1#top) [doc](docs/a.md)")], true);
    const [web, file] = events[0]!.links;
    expect(s.webPage(P, C, 1, web!.linkId)).toEqual({ ok: true, url: "https://docs.github.com/en/get-started?x=1#top" });
    expect(s.webPage(P, C, 1, file!.linkId)).toMatchObject({ ok: false, error: { code: "link-stale" } });
    expect(s.webPage(P, C, 2, web!.linkId)).toMatchObject({ ok: false, error: { code: "link-stale" } });
    expect(s.webPage(P, "another", 1, web!.linkId)).toMatchObject({ ok: false, error: { code: "link-stale" } });
  });

  it("reads the PM's text, an agent's answer, and not the user's own words or code", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [user("u", "[mine](a.md)"), pm("p", "see [a](a.md) and `[no](b.md)`"), answer("r", "[c](c.md)")], true);
    expect(events[0]!.links.map((l) => [l.itemId, l.part, l.ordinal])).toEqual([["p", "text", 0], ["r", "answer", 0]]);
  });

  it("keeps an id while the chat grows, tells only the new ones, and revokes what changed or went", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)")], true);
    const first = events[0]!.links[0]!.linkId;
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)"), pm("b", "[y](b.md)")], false);
    expect(events[1]!.links).toHaveLength(1);
    expect(events[1]!.revoked).toEqual([]);
    // Nothing new: no event.
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)"), pm("b", "[y](b.md)")], false);
    expect(events).toHaveLength(2);
    // The text of `a` now points elsewhere: the old id is revoked, a new one granted.
    s.syncLinks(P, C, 1, [pm("a", "[x](c.md)"), pm("b", "[y](b.md)")], false);
    expect(events[2]!.revoked).toEqual([first]);
    expect(events[2]!.links[0]!.linkId).not.toBe(first);
    // A snapshot tells every live id again.
    s.syncLinks(P, C, 1, [pm("b", "[y](b.md)")], true);
    expect(events[3]!.links).toHaveLength(1);
    expect(events[3]!.revoked).toHaveLength(1);
  });

  it("a new view revokes the ids of the earlier one", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)")], true);
    const old = events[0]!.links[0]!.linkId;
    s.syncLinks(P, C, 2, [pm("a", "[x](a.md)")], true);
    expect(events[1]!.revoked).toEqual([old]);
    expect(events[1]!.links[0]!.linkId).not.toBe(old);
  });

  it("two conversations never share ids, and revoking a project drops all its conversations", () => {
    const { s } = make();
    s.syncLinks(P, "c1", 1, [pm("a", "[x](a.md)")], true);
    s.syncLinks(P, "c2", 1, [pm("a", "[x](a.md)")], true);
    s.syncLinks("ffffffffffffffff", "c3", 1, [pm("a", "[x](a.md)")], true);
    expect(s.links.size).toBe(3);
    expect(s.revokeProject(P)).toHaveLength(2);
    expect(s.links.size).toBe(1);
  });

  it("opening through the id of another conversation finds nothing", async () => {
    const { s, events } = make();
    s.syncLinks(P, "c1", 1, [pm("a", "[x](/nowhere/a.md)")], true);
    const id = events[0]!.links[0]!.linkId;
    const r = await s.open({ projectId: P, conversationId: "c2", view: 1, linkId: id, workspace: null });
    expect(r.ok ? "ok" : r.error.code).toBe("link-stale");
  });
});

// Q1 (T1's parser, fixed in T3 attempt 3 with the PM's approval): the chat's parser is the one place that reads a link's
// target, for the page and for main alike (`documentLinkSites`), so an escape is read there and nowhere else.
describe("a bare target with escaped parentheses (R29)", () => {
  const href = (src: string) => (parseInline(src).find((n) => n.type === "link") as { href: string } | undefined)?.href;

  it("reads `\\(` and `\\)` as the parentheses of the name, in pairs and alone, with a title and text after the link", () => {
    expect(href("[open](plan\\(1\\).md)")).toBe("plan(1).md");
    expect(href("[open](plan\\(1.md)")).toBe("plan(1.md");
    expect(href("[open](plan\\).md)")).toBe("plan).md");
    expect(href("[open](docs/a\\(1\\)\\(2\\).md:4)")).toBe("docs/a(1)(2).md:4");
    expect(href('[open](plan\\(1\\).md "a title")')).toBe("plan(1).md");
    expect(parseInline("[open](plan\\(1\\).md) (note)")).toEqual([
      { type: "link", href: "plan(1).md", children: [{ type: "text", text: "open" }] },
      { type: "text", text: " (note)" },
    ]);
    expect(href("[open](plan(1).md)")).toBe("plan(1).md");
  });

  it("reads nested and unbalanced escapes as escapes (R6): one reading, never the backslashes kept", () => {
    expect(href("[open](plan\\(x(y\\))z.md)")).toBe("plan(x(y))z.md");
    expect(href("[open](plan\\(x\\(y\\)\\)z.md)")).toBe("plan(x(y))z.md");
    expect(href("[open](plan\\(x(y)\\)z.md)")).toBe("plan(x(y))z.md");
    expect(href("[open](a\\(b(c)d.md)")).toBe("a(b(c)d.md");
    for (const src of ["[open](plan\\(x(y\\))z.md)", "[open](plan\\(1\\).md)", "[open](plan\\(1.md)", "[open](plan\\).md)"]) {
      expect(parseInline(src)[0]).not.toHaveProperty("ambiguous");
    }
  });

  it("keeps a Windows path as written when only that reading is a path: a drive, a UNC share, <…>, a plain backslash", () => {
    expect(href("[a](C:\\dir\\(x)\\a.md)")).toBe("C:\\dir\\(x)\\a.md");
    expect(href("[a](C:\\dir\\(x\\)\\a.md)")).toBe("C:\\dir\\(x\\)\\a.md");
    expect(href("[a](\\\\server\\share\\(x)\\a.md)")).toBe("\\\\server\\share\\(x)\\a.md");
    expect(href("[a](<C:\\My Docs\\(x)\\a.md>)")).toBe("C:\\My Docs\\(x)\\a.md");
    expect(href("[a](<dir\\(x)\\a.md>)")).toBe("dir\\(x)\\a.md");
    expect(href("[a](<plan\\(1\\).md>)")).toBe("plan\\(1\\).md");
    expect(href("[a](x\\y.md)")).toBe("x\\y.md");
    for (const src of ["[a](C:\\dir\\(x)\\a.md)", "[a](<dir\\(x)\\a.md>)", "[a](x\\y.md)"]) {
      expect(parseInline(src)[0]).not.toHaveProperty("ambiguous");
    }
  });

  it("marks a relative target that reads two ways (an escape, or a Windows folder) ambiguous, keeping it as written", () => {
    for (const written of ["dir\\(x)\\a.md", "dir\\(x)\\(y)\\a.md", "plan\\(x).md"]) {
      expect(parseInline(`[a](${written})`)).toEqual([{ type: "link", href: written, ambiguous: true, children: [{ type: "text", text: "a" }] }]);
    }
    expect(parseInline("[a](dir\\(x)\\a.md) and [b](c.md)").filter((n) => n.type === "link")).toHaveLength(2);
    expect(markdownLinkRefs("[a](dir\\(x)\\a.md) [b](plan\\(1\\).md)")).toEqual([{ href: "dir\\(x)\\a.md", ambiguous: true }, { href: "plan(1).md" }]);
  });

  it("main grants the link with the same target the page reads, so the ids stay in step", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[w](https://x.test) [open](plan\\(1\\).md) [b](dir\\(x)\\b.md)")], true);
    expect(events[0]!.links.map((l) => l.ordinal)).toEqual([0, 1, 2]);
  });
});

describe("the links of a run's document (the inspector's Plan and Report)", () => {
  const owner = `${P}/${C}`;
  const PLAN = "<!-- final plan v1, sha256 0123 -->\n# Fix [app](src/app.ts)\n\n[site](https://example.com) [dir](src/) [img](a.png)\n";

  it("grants the ones that open, beside the chat's and for its view: ids and ordinals only, the targets kept by main", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)")], true);
    const plan = s.artifactLinks(P, C, 1, "plan", PLAN);
    expect(plan.view).toBe(1);
    expect(plan.links.map((l) => [l.ordinal, l.web ?? false])).toEqual([[0, false], [1, true]]);
    expect(JSON.stringify(plan)).not.toContain("src/app.ts");
    expect(JSON.stringify(plan)).not.toContain("example.com");
    // The page hears of them as of the chat's, by their item (`artifact:<name>`); `document.open` / `openWeb` take them.
    expect(events.at(-1)!.links.map((l) => [l.itemId, l.part, l.ordinal])).toEqual([["artifact:plan", "body", 0], ["artifact:plan", "body", 1]]);
    expect(s.links.href(owner, 1, plan.links[0]!.linkId)).toBe("src/app.ts");
    expect(s.webPage(P, C, 1, plan.links[1]!.linkId)).toEqual({ ok: true, url: "https://example.com/" });
    expect(s.webPage(P, C, 1, plan.links[0]!.linkId)).toMatchObject({ ok: false, error: { code: "link-stale" } });
  });

  it("the chat's next sync keeps them; reading the document again keeps what did not change and revokes what did", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)")], true);
    const plan = s.artifactLinks(P, C, 1, "plan", PLAN);
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)"), pm("b", "[y](b.md)")], false);
    expect(events.at(-1)!.revoked).toEqual([]);
    expect(s.links.href(owner, 1, plan.links[0]!.linkId)).toBe("src/app.ts");
    // agentduo's comment is not part of the body: the same body keeps its ids.
    expect(s.artifactLinks(P, C, 1, "plan", PLAN.replace("0123", "4567"))).toEqual(plan);
    const next = s.artifactLinks(P, C, 1, "plan", "# Fix [app](src/main.ts)\n");
    expect(next.links).toHaveLength(1);
    expect(next.links[0]!.linkId).not.toBe(plan.links[0]!.linkId);
    expect(events.at(-1)!.revoked.sort()).toEqual(plan.links.map((l) => l.linkId).sort());
    // Another document of the run has ids of its own.
    const report = s.artifactLinks(P, C, 1, "report", "[app](src/main.ts)\n");
    expect(report.links[0]!.linkId).not.toBe(next.links[0]!.linkId);
    expect(s.links.href(owner, 1, next.links[0]!.linkId)).toBe("src/main.ts");
  });

  it("a new view drops them with the chat's, until the inspector reads the document again", () => {
    const { s, events } = make();
    s.syncLinks(P, C, 1, [pm("a", "[x](a.md)")], true);
    const plan = s.artifactLinks(P, C, 1, "plan", PLAN);
    s.syncLinks(P, C, 2, [pm("a", "[x](a.md)")], true);
    expect(s.links.href(owner, 2, plan.links[0]!.linkId)).toBeNull();
    expect(events.at(-1)!.links.map((l) => l.itemId)).toEqual(["a"]);
    const again = s.artifactLinks(P, C, 2, "plan", PLAN);
    expect(again.view).toBe(2);
    expect(s.links.href(owner, 2, again.links[0]!.linkId)).toBe("src/app.ts");
    // Closing the conversation drops them too.
    s.revokeConversation(P, C);
    expect(s.links.href(owner, 2, again.links[0]!.linkId)).toBeNull();
  });
});
