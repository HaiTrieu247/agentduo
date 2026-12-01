// The code editor's pure parts (renderer/code-viewer.ts), with no DOM and no Monaco, so they are tested as they are:
// which lines changed against what the file is compared with (Git HEAD, or the start of the conversation's run), the
// language a file's name says, and the app's colour tokens as the hex colours Monaco's theme takes.
import { lineDiff } from "./diff.js";

/** A run of lines of the text being edited, first to last (1-based, both included). */
export type LineRange = readonly [number, number];

export interface LineMarks {
  /** Lines that were not there. */
  added: LineRange[];
  /** Lines that replace others. */
  modified: LineRange[];
  /** Where lines were taken out: above this line (`deletedAbove`), or below the last one (`deletedBelow`). */
  deletedAbove: number[];
  deletedBelow: number[];
  /** Lines added, changed and taken out, as the toolbar counts them. */
  stats: { added: number; modified: number; deleted: number };
}

export type MarksResult = { ok: true; marks: LineMarks } | { ok: false; reason: "too-large" };

const EMPTY: LineMarks = { added: [], modified: [], deletedAbove: [], deletedBelow: [], stats: { added: 0, modified: 0, deleted: 0 } };

/**
 * The text's changed lines against `base`, as the gutter shows them (VS Code's quick diff): a run of new lines where none
 * were is added, one that replaces lines is modified (every one of its lines), and lines taken out with nothing in their
 * place leave a mark between the lines around them. Too long a text or too big a change is not compared.
 */
export function lineMarks(base: string, text: string): MarksResult {
  if (base === text) return { ok: true, marks: EMPTY };
  const d = lineDiff(base, text, { maxRows: Number.MAX_SAFE_INTEGER });
  if (d.tooLarge) return { ok: false, reason: "too-large" };
  const marks: LineMarks = { added: [], modified: [], deletedAbove: [], deletedBelow: [], stats: { added: 0, modified: 0, deleted: 0 } };
  const rows = d.rows;
  let lastNew = 0;
  for (let i = 0; i < rows.length;) {
    if (rows[i]!.kind === "same") {
      lastNew = rows[i]!.newNo!;
      i++;
      continue;
    }
    // One hunk: the rows between two unchanged ones, taken out and put in.
    let dels = 0;
    let first = 0;
    let last = 0;
    for (; i < rows.length && rows[i]!.kind !== "same"; i++) {
      const r = rows[i]!;
      if (r.kind === "del") dels++;
      else {
        if (!first) first = r.newNo!;
        last = r.newNo!;
      }
    }
    if (first) {
      const adds = last - first + 1;
      if (dels) {
        marks.modified.push([first, last]);
        marks.stats.modified += Math.min(dels, adds);
        marks.stats.added += Math.max(0, adds - dels);
        marks.stats.deleted += Math.max(0, dels - adds);
      } else {
        marks.added.push([first, last]);
        marks.stats.added += adds;
      }
      lastNew = last;
    } else {
      marks.stats.deleted += dels;
      if (i < rows.length) marks.deletedAbove.push(lastNew + 1);
      else if (lastNew > 0) marks.deletedBelow.push(lastNew);
      else marks.deletedAbove.push(1);
    }
  }
  return { ok: true, marks };
}

export interface LanguageInfo {
  id: string;
  extensions?: string[];
  filenames?: string[];
  filenamePatterns?: string[];
}

const globToRegExp = (glob: string): RegExp =>
  new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");

/**
 * The language Monaco colours a file as, by its name: a whole name it knows (Dockerfile, Makefile), then a name pattern,
 * then the longest extension that matches (`.d.ts` before `.ts`); plain text when none does.
 */
export function pickLanguage(name: string, languages: readonly LanguageInfo[]): string {
  const lower = name.toLowerCase();
  for (const l of languages) if (l.filenames?.some((f) => f.toLowerCase() === lower)) return l.id;
  for (const l of languages) if (l.filenamePatterns?.some((p) => globToRegExp(p).test(name))) return l.id;
  let best: { id: string; length: number } | null = null;
  for (const l of languages) {
    for (const ext of l.extensions ?? []) {
      const e = ext.toLowerCase();
      if (lower.endsWith(e) && (!best || e.length > best.length)) best = { id: l.id, length: e.length };
    }
  }
  return best?.id ?? "plaintext";
}

const hex2 = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");

/**
 * A colour token's value (`#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` or `rgba()`, as tokens.css writes them) as the
 * `#rrggbb` or `#rrggbbaa` Monaco's theme takes; null for anything else.
 */
export function cssColorToHex(value: string): string | null {
  const v = value.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,4})$/.exec(v);
  if (m) return `#${[...m[1]!].map((c) => c + c).join("")}`;
  m = /^#([0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (m) return `#${m[1]}`;
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (!m) return null;
  const alpha = m[4] === undefined ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  const rgb = `#${hex2(Number(m[1]))}${hex2(Number(m[2]))}${hex2(Number(m[3]))}`;
  return alpha >= 1 ? rgb : `${rgb}${hex2(alpha * 255)}`;
}

/** How the text's line endings stand: Monaco keeps one kind per file, so a file with several is shown to read only. */
export function lineEndings(text: string): "lf" | "crlf" | "mixed" | "none" {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const cr = (text.match(/\r/g) ?? []).length - crlf;
  const lf = (text.match(/\n/g) ?? []).length - crlf;
  const kinds = (crlf ? 1 : 0) + (cr ? 1 : 0) + (lf ? 1 : 0);
  if (kinds > 1 || cr) return "mixed";
  return crlf ? "crlf" : lf ? "lf" : "none";
}
