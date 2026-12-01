// The code editor's pure parts (renderer/code-marks.ts): the gutter's marks against the text compared with, the
// language a name says, the theme's colours from the tokens, and line endings Monaco would rewrite.
import { describe, expect, it } from "vitest";
import { cssColorToHex, lineEndings, lineMarks, pickLanguage, type LineMarks } from "../src/renderer/code-marks.js";

const marks = (base: string, text: string): LineMarks => {
  const r = lineMarks(base, text);
  if (!r.ok) throw new Error(r.reason);
  return r.marks;
};

describe("the gutter's marks", () => {
  it("marks nothing when the text is what it is compared with", () => {
    expect(marks("a\nb\n", "a\nb\n")).toEqual({ added: [], modified: [], deletedAbove: [], deletedBelow: [], stats: { added: 0, modified: 0, deleted: 0 } });
  });

  it("marks new lines as added, replaced ones as modified, and where lines went", () => {
    const m = marks("a\nb\nc\nd\ne\n", "a\nB\nc\nnew1\nnew2\nd\n");
    expect(m.modified).toEqual([[2, 2]]);
    expect(m.added).toEqual([[4, 5]]);
    expect(m.deletedBelow).toEqual([6]);
    expect(m.stats).toEqual({ added: 2, modified: 1, deleted: 1 });
  });

  it("puts a deletion between the lines around it, at the top for the first lines", () => {
    expect(marks("a\nb\nc\n", "a\nc\n").deletedAbove).toEqual([2]);
    expect(marks("a\nb\nc\n", "c\n").deletedAbove).toEqual([1]);
    expect(marks("a\nb\n", "").deletedAbove).toEqual([1]);
  });

  it("counts a replacement of more lines than it takes out as modified then added", () => {
    const m = marks("x\n", "y1\ny2\ny3\n");
    expect(m.modified).toEqual([[1, 3]]);
    expect(m.stats).toEqual({ added: 2, modified: 1, deleted: 0 });
  });

  it("an untracked file (nothing to compare with but an empty text) is all added", () => {
    expect(marks("", "one\ntwo\n")).toMatchObject({ added: [[1, 2]], stats: { added: 2 } });
  });

  it("does not compare a change too big for the page", () => {
    const big = Array.from({ length: 30_000 }, (_, i) => `line ${i}`).join("\n");
    expect(lineMarks(big, `${big}\nmore`)).toEqual({ ok: false, reason: "too-large" });
  });
});

describe("the language a file's name says", () => {
  const langs = [
    { id: "typescript", extensions: [".ts", ".tsx", ".cts", ".mts"] },
    { id: "dockerfile", extensions: [".dockerfile"], filenames: ["Dockerfile"], filenamePatterns: ["Dockerfile.*"] },
    { id: "ini", extensions: [".ini", ".properties", ".gitconfig"], filenames: ["config", ".gitattributes", ".gitconfig", ".editorconfig"] },
    { id: "markdown", extensions: [".md", ".markdown"] },
    { id: "special", extensions: [".d.ts"] },
  ];
  it("knows whole names, name patterns, then the longest extension; plain text otherwise", () => {
    expect(pickLanguage("main.ts", langs)).toBe("typescript");
    expect(pickLanguage("MAIN.TS", langs)).toBe("typescript");
    expect(pickLanguage("Dockerfile", langs)).toBe("dockerfile");
    expect(pickLanguage("Dockerfile.dev", langs)).toBe("dockerfile");
    expect(pickLanguage(".editorconfig", langs)).toBe("ini");
    expect(pickLanguage("types.d.ts", langs)).toBe("special");
    expect(pickLanguage("README", langs)).toBe("plaintext");
    expect(pickLanguage("archive.tar.gz", langs)).toBe("plaintext");
  });
});

describe("the tokens' colours for Monaco's theme", () => {
  it("reads hex and rgb(a) values as tokens.css writes them", () => {
    expect(cssColorToHex("#191919")).toBe("#191919");
    expect(cssColorToHex(" #FFF ")).toBe("#ffffff");
    expect(cssColorToHex("#0f9d8a80")).toBe("#0f9d8a80");
    expect(cssColorToHex("rgba(0, 0, 0, 0.09)")).toBe("#00000017");
    expect(cssColorToHex("rgba(255, 255, 255, 0.1)")).toBe("#ffffff1a");
    expect(cssColorToHex("rgb(26 127 55 / 50%)")).toBe("#1a7f3780");
    expect(cssColorToHex("rgb(26, 127, 55)")).toBe("#1a7f37");
    expect(cssColorToHex("transparent")).toBeNull();
    expect(cssColorToHex("var(--bg)")).toBeNull();
  });
});

describe("line endings Monaco keeps", () => {
  it("tells one kind from several (a file with several opens to read only)", () => {
    expect(lineEndings("a\nb\n")).toBe("lf");
    expect(lineEndings("a\r\nb\r\n")).toBe("crlf");
    expect(lineEndings("a\r\nb\n")).toBe("mixed");
    expect(lineEndings("a\rb")).toBe("mixed");
    expect(lineEndings("one line")).toBe("none");
  });
});
