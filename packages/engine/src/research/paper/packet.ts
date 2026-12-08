// What the reviewers of a simulated conference review are given (2026-12-07-agentduo-research-reviewer-design.md, "The
// submission reviewers read"): the kept version's PDF, or agentduo's reader copy of its LaTeX when it was not compiled,
// and the supplements the paper setup named, each with its SHA-256. Nothing else of the run: not results.tex (its unused
// values), not refs.bib (its uncited sources), not data/, the logs or the ledgers.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { PaperBody, ReviewPacket, Source } from "../model.js";

const sha256 = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");

/** A source as a reference list gives it: authors, year, title, venue, identifier, as agentduo found it (else as cited). */
function reference(s: Source): string {
  const c = s.check.canonical;
  const title = c?.title ?? s.claimed.title;
  const authors = (c?.authors ?? s.claimed.authors ?? []).join(", ");
  const year = c?.year ?? s.claimed.year;
  const venue = c?.venue ?? null;
  const ident = s.ident.kind === "url" ? s.ident.value : `${s.ident.kind === "arxiv" ? "arXiv:" : "doi:"}${s.ident.value}`;
  return [authors || null, year ? `(${year})` : null, `${title}.`, venue ? `${venue}.` : null, ident].filter(Boolean).join(" ");
}

/** The argument of `\name{…}` at `at` (the index of `{`), braces balanced; null when unbalanced. */
function braced(text: string, at: number): { arg: string; end: number } | null {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === "\\") {
      i++;
      continue;
    }
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return { arg: text.slice(at + 1, i), end: i + 1 };
  }
  return null;
}

/** Replaces every `\name{arg}` (optional `[…]` before the brace) with `fn(arg)`. */
function command(text: string, name: string, fn: (arg: string) => string): string {
  const re = new RegExp(`\\\\${name}\\*?(\\[[^\\]]*\\])?\\{`, "g");
  let out = "";
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const b = braced(text, m.index + m[0].length - 1);
    if (!b) break;
    out += text.slice(last, m.index) + fn(b.arg);
    last = b.end;
    re.lastIndex = b.end;
  }
  return out + text.slice(last);
}

/** Every `\begin{env}…\end{env}` replaced with `fn(body)`. */
function environment(text: string, env: string, fn: (body: string) => string): string {
  const re = new RegExp(`\\\\begin\\{${env.replace("*", "\\*")}\\}(\\[[^\\]]*\\])?([\\s\\S]*?)\\\\end\\{${env.replace("*", "\\*")}\\}`, "g");
  return text.replace(re, (_m, _o, body: string) => fn(body));
}

const stripComments = (t: string): string => t.split("\n").map((l) => l.replace(/(^|[^\\])%.*$/, "$1")).join("\n");

/** A tabular's rows as a Markdown table (its first row the header). */
function table(body: string): string {
  const inner = body.replace(/^\s*\{[^}]*\}/, "");
  const rows = inner.split(/\\\\/).map((r) => r.replace(/\\(hline|toprule|midrule|bottomrule|cline\{[^}]*\})/g, "").trim()).filter(Boolean)
    .map((r) => r.split(/(?<!\\)&/).map((c) => c.trim()));
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const line = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return [line(rows[0]!), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
}

/**
 * The reader copy of a version's LaTeX: its values resolved, its citations numbered against a list of the sources it
 * cites, the pointers to evidence (`\ev`), comments and labels gone, tables as rows; a figure it cannot draw is said
 * not rendered, with its caption, and listed in `unrendered`.
 */
export function readerCopy(body: PaperBody, values: Record<string, string>, sources: readonly Source[]): { text: string; unrendered: string[] } {
  const cited: string[] = [];
  const unrendered: string[] = [];
  const convert = (latex: string, where: string): string => {
    let t = stripComments(latex);
    t = command(t, "ev", () => "");
    t = command(t, "res", (k) => values[k.trim()] ?? "[value missing]");
    t = command(t, "cite[pt]?", (keys) => `[${keys.split(",").map((k) => {
      const id = k.trim();
      if (!cited.includes(id)) cited.push(id);
      return String(cited.indexOf(id) + 1);
    }).join(", ")}]`);
    t = environment(t, "figure\\*?", (inner) => {
      const files: string[] = [];
      command(inner, "includegraphics", (f) => {
        files.push(f.trim());
        return "";
      });
      let caption = "";
      command(inner, "caption", (c) => {
        caption = c;
        return "";
      });
      unrendered.push(`a figure in ${where}${files.length ? ` (${files.join(", ")})` : ""}`);
      return `\n[Figure not rendered${files.length ? `: ${files.join(", ")}` : ""}]${caption ? ` ${caption.trim()}` : ""}\n`;
    });
    t = environment(t, "table\\*?", (inner) => {
      let caption = "";
      const rest = command(inner, "caption", (c) => {
        caption = c;
        return "";
      });
      const tab = /\\begin\{tabular\*?\}([\s\S]*?)\\end\{tabular\*?\}/.exec(rest);
      return `\n${caption ? `Table: ${caption.trim()}\n\n` : ""}${tab ? table(tab[1]!) : rest.trim()}\n`;
    });
    t = environment(t, "tabular\\*?", (inner) => `\n${table(inner)}\n`);
    t = environment(t, "(itemize|enumerate)", (inner) => inner.split(/\\item\b/).map((x) => x.trim()).filter(Boolean).map((x) => `- ${x}`).join("\n"));
    for (const name of ["label", "centering", "vspace", "hspace"]) t = command(t, name, () => "");
    t = command(t, "ref", (k) => `(${k.trim()})`);
    t = command(t, "(textbf|section|subsection|paragraph)", (x) => `**${x}**`);
    t = command(t, "(emph|textit)", (x) => `*${x}*`);
    t = command(t, "(texttt|url|mbox|text)", (x) => x);
    t = command(t, "footnote", (x) => ` (${x})`);
    t = t.replace(/\\(centering|noindent|small|footnotesize|newline)\b/g, "").replace(/\\\\/g, "\n").replace(/~/g, " ").replace(/\\([%&_#$])/g, "$1");
    return t.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  };
  const parts = [`# ${body.title.trim()}`, "## Abstract", convert(body.abstract, "the abstract"),
    ...body.sections.flatMap((x) => [`## ${x.title.trim()}`, convert(x.latex, `section "${x.title.trim()}"`)])];
  const refs = cited.map((id, i) => {
    const s = sources.find((x) => x.id === id);
    return `[${i + 1}] ${s ? reference(s) : id}`;
  });
  if (refs.length) parts.push("## References", refs.join("\n"));
  return { text: `${parts.join("\n\n")}\n`, unrendered };
}

/**
 * Writes the packet into `out` (fresh): `paper.pdf` (the kept version compiled) or `paper.md` (the reader copy), and
 * each supplement (a file of the dossier) as `supplementary/<n>-<name>`, then lists them with their SHA-256.
 */
export function buildPacket(o: {
  out: string; version: number; pdf: string | null; body: PaperBody; values: Record<string, string>; sources: readonly Source[];
  dossier: string | null; supplements: readonly string[];
}): ReviewPacket {
  rmSync(o.out, { recursive: true, force: true });
  mkdirSync(o.out, { recursive: true });
  const files: ReviewPacket["files"] = [];
  let unrendered: string[] = [];
  if (o.pdf) {
    copyFileSync(o.pdf, join(o.out, "paper.pdf"));
    files.push({ path: "paper.pdf", sha256: sha256(readFileSync(o.pdf)), kind: "paper", from: null });
  } else {
    const copy = readerCopy(o.body, o.values, o.sources);
    unrendered = copy.unrendered;
    writeFileSync(join(o.out, "paper.md"), copy.text);
    files.push({ path: "paper.md", sha256: sha256(copy.text), kind: "paper", from: null });
  }
  o.supplements.forEach((rel, i) => {
    if (!o.dossier) return;
    const from = join(o.dossier, ...rel.split("/"));
    const name = `supplementary/${i + 1}-${basename(rel)}`;
    mkdirSync(dirname(join(o.out, name)), { recursive: true });
    copyFileSync(from, join(o.out, ...name.split("/")));
    files.push({ path: name, sha256: sha256(readFileSync(from)), kind: "supplement", from: rel });
  });
  const digest = sha256(files.map((f) => `${f.sha256}  ${f.path}`).join("\n"));
  return { version: o.version, form: o.pdf ? "pdf" : "text", files, digest, unrendered };
}

/** The packet's files as they are in `dir` (a reader's own copy): each one's SHA-256, for a check that it is the same. */
export const packetSums = (dir: string, p: ReviewPacket): string[] => p.files.map((f) => sha256(readFileSync(join(dir, ...f.path.split("/")))));
