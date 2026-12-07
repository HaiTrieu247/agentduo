// The field protocol (docs/superpowers/specs/2026-12-07-agentduo-research-develop-confirm-design.md): the standard
// practice of the field the experiments are in, given to the PI, the engineers and the critics of phase 2, and the items
// a critic's findings cite. It is PROTOCOL.md: the project's (.agentduo/research/PROTOCOL.md), else the user config's
// (research/PROTOCOL.md beside config.yaml), else agentduo's own (research/defaults.ts). A file is the whole text, read
// at every call, so an edit reaches the next call. Its items are its `## <slug>` sections.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PROTOCOL } from "./defaults.js";

export interface FieldProtocol {
  text: string;
  /** The file it was read from, or "default". */
  source: string;
  /** Its items' slugs, in order. */
  items: string[];
}

/** The slugs of a protocol's `## <slug>` headings (the first word of each, lower case). */
export function protocolItems(text: string): string[] {
  const items: string[] = [];
  for (const m of text.matchAll(/^##[ \t]+([A-Za-z0-9][A-Za-z0-9_-]*)/gm)) {
    const slug = m[1]!.toLowerCase();
    if (!items.includes(slug)) items.push(slug);
  }
  return items;
}

/** The field protocol in force: the first PROTOCOL.md of `dirs` (researchIdentityDirs), else agentduo's own. */
export function readProtocol(dirs: readonly string[]): FieldProtocol {
  const path = dirs.map((d) => join(d, "PROTOCOL.md")).find((p) => existsSync(p));
  if (!path) return { text: PROTOCOL, source: "default", items: protocolItems(PROTOCOL) };
  const text = readFileSync(path, "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "").trim();
  return { text, source: path, items: protocolItems(text) };
}

/** What a prompt shows of it: a kept part, so a session that goes on is given it once (and again when it changes). */
export function protocolPart(p: FieldProtocol): { key: string; text: string } {
  return {
    key: "protocol",
    text: `## The field protocol (${p.source === "default" ? "agentduo's own" : p.source})\nThe standard practice the experiments follow. A critic's ` +
      `finding or issue that rests on it names its item in \`protocol\` (${p.items.join(", ")}).\n\n${p.text}`,
  };
}

/** A critic's findings or issues that cite an item the protocol does not have. */
export function protocolRefProblems(refs: ReadonlyArray<{ protocol: string | null }>, what: string, items: readonly string[]): string[] {
  return refs.flatMap((x, i) => (x.protocol !== null && !items.includes(x.protocol.trim().toLowerCase())
    ? [`${what}[${i}].protocol '${x.protocol}' is not an item of the field protocol (${items.join(", ")}); name one of them, or null`]
    : []));
}
