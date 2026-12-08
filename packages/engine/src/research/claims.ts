// The ledger of statements: what the team says, each pointing to sources (reported) or to other statements (inference),
// under ids of agentduo's. agentduo checks the pointers itself (`recheckClaims`) before any critic reads them; a result's
// own keys (c1, s1, and [c1] in its prose) become the ledger's ids when the result is taken.
import type { Claim, Source } from "./model.js";
import { normalizeTitle } from "./sources.js";

/** What an agent's result says about one statement (packages/engine/schemas/research_*.schema.json `claims`). */
export interface IncomingClaim {
  /** The result's own key: c1, c2… */
  key: string;
  kind: "reported" | "inference";
  text: string;
  /** A source: the result's key (s1) or the ledger's id (S12). */
  sources: Array<{ source: string; quote: string | null; where: string | null }>;
  /** A statement: the result's key (c1) or the ledger's id (C31). */
  rests_on: string[];
}

// A marker is an id ([c1], [S12], or a list: [c1, s2]); a pattern in an id's place ([C…], [C...], [Cx]) is a placeholder,
// which points nowhere: a prompt's example copied as it was.
const ITEM = String.raw`[cCsS](?:\d+|…|\.{2,}|[xXnN?#*_])`;
const GROUP = new RegExp(String.raw`\[(${ITEM}(?:\s*,\s*${ITEM})*)\]`, "g");
const TOKEN = new RegExp(ITEM, "g");
const isId = (t: string) => /^[cCsS]\d+$/.test(t);

/** The markers of a text ([c1], [S12], [c1, s2], and placeholders: [C…]), each once, in order. */
function markers(text: string): string[] {
  const out: string[] = [];
  for (const [, group] of text.matchAll(GROUP)) for (const [t] of group!.matchAll(TOKEN)) if (!out.includes(t)) out.push(t);
  return out;
}

/** The result's keys in a text's markers, as the ledger's ids (`map`); anything else stays as written. */
export function rewriteMarkers(text: string, map: Record<string, string>): string {
  return text.replace(GROUP, (whole) => whole.replace(TOKEN, (t) => map[t] ?? t));
}

/** Markers of a result's text that point nowhere: a key the result does not define, an id the ledgers lack. */
export function markerProblems(text: string, o: { local: ReadonlySet<string>; sources: readonly Source[]; claims: readonly Claim[] }, where: string): string[] {
  const problems: string[] = [];
  for (const t of markers(text)) {
    if (!isId(t)) {
      const claim = t[0] === "c" || t[0] === "C";
      const like = claim ? o.claims[0]?.id ?? "C12" : o.sources[0]?.id ?? "S3";
      problems.push(`${where}: [${t}] is a placeholder, not an id; write the id of the ${claim ? "statement" : "source"} itself, like [${like}]`);
    } else if (t[0] === "c" || t[0] === "s") {
      if (!o.local.has(t)) problems.push(`${where}: [${t}] names no ${t[0] === "c" ? "statement" : "source"} of your result`);
    } else if (!(t[0] === "S" ? o.sources.some((s) => s.id === t) : o.claims.some((c) => c.id === t))) problems.push(`${where}: [${t}] is not in the ledger`);
  }
  return problems;
}

/** Every marker of a text that no ledger holds (a result's key left behind, and a placeholder, count too). */
export function danglingMarkers(text: string, sources: readonly Source[], claims: readonly Claim[]): string[] {
  return markers(text).filter((t) => !isId(t) || (t[0] === "S" ? !sources.some((s) => s.id === t) : t[0] === "C" ? !claims.some((c) => c.id === t) : true));
}

/** What to correct in a result's statements before agentduo takes them (empty: nothing). */
export function claimProblems(items: readonly IncomingClaim[], ctx: { sourceKeys: ReadonlySet<string>; sources: readonly Source[]; claims: readonly Claim[] }): string[] {
  const problems: string[] = [];
  const keys = new Set(items.map((c) => c.key));
  const seen = new Set<string>();
  items.forEach((c, i) => {
    const at = `claims[${i}]`;
    if (!/^c\d+$/.test(c.key)) problems.push(`${at}: the key '${c.key}' is not of the form c1, c2…; C… ids are agentduo's`);
    else if (seen.has(c.key)) problems.push(`${at}: the key '${c.key}' is used twice; give every statement its own key`);
    seen.add(c.key);
    if (!c.text.trim()) problems.push(`${at}: 'text' is empty`);
    if (c.kind === "reported" && !c.sources.length) problems.push(`${at}: a reported statement names at least one source`);
    for (const s of c.sources) {
      const known = /^s\d+$/.test(s.source) ? ctx.sourceKeys.has(s.source) : ctx.sources.some((x) => x.id === s.source);
      if (!known) problems.push(`${at}: source '${s.source}' is not among your result's sources nor in the ledger`);
    }
    if (c.kind === "inference" && !c.rests_on.length) problems.push(`${at}: an inference rests on at least one statement (rests_on)`);
    for (const r of c.rests_on) {
      if (/^c\d+$/.test(r)) {
        if (!keys.has(r)) problems.push(`${at}: rests_on '${r}' is not one of your result's statements`);
      } else if (!ctx.claims.some((x) => x.id === r)) problems.push(`${at}: rests_on '${r}' is not in the ledger`);
    }
  });
  return problems;
}

/** What makes two statements one: their kind and their words (the ledger's ids in their markers), white space aside. */
export const statementKey = (kind: Claim["kind"], text: string): string => `${kind}|${text.replace(/\s+/g, " ").trim()}`;

/**
 * Takes a result's statements into the ledger, with ids of agentduo's; `sourceMap`: the result's source keys to the ledger's ids.
 * `reuse`: a statement the ledger already holds in force at the same place (`in`), word for word once its markers are the
 * ledger's ids, is that statement: its key takes the ledger's id and nothing is added (`reused`, each id once). A revised
 * plan gives again what an earlier version gave; taken as new, every version would add it once more.
 */
export function addClaims(ledger: Claim[], items: readonly IncomingClaim[], o: { by: string; in: string; sourceMap: Record<string, string>; sources: readonly Source[]; reuse?: boolean }): { map: Record<string, string>; added: string[]; reused: string[] } {
  const map: Record<string, string> = {};
  const reused: string[] = [];
  if (o.reuse) {
    const held = new Map<string, string>();
    for (const c of ledger) if (!c.withdrawn && c.in === o.in && !held.has(statementKey(c.kind, c.text))) held.set(statementKey(c.kind, c.text), c.id);
    const keys = new Set(items.map((i) => i.key));
    // An inference names in its text the statements it rests on: its words are the ledger's only once theirs are.
    for (let found = true; found;) {
      found = false;
      for (const item of items) {
        if (map[item.key]) continue;
        const text = rewriteMarkers(item.text.trim(), { ...o.sourceMap, ...map });
        if (markers(text).some((t) => keys.has(t))) continue;
        const id = held.get(statementKey(item.kind, text));
        if (!id) continue;
        map[item.key] = id;
        if (!reused.includes(id)) reused.push(id);
        found = true;
      }
    }
  }
  const kept = new Set(Object.keys(map));
  let next = ledger.reduce((n, c) => Math.max(n, Number(c.id.slice(1)) || 0), 0);
  for (const item of items) map[item.key] ??= `C${++next}`;
  const all = { ...o.sourceMap, ...map };
  const added: string[] = [];
  for (const item of items) {
    if (kept.has(item.key)) continue;
    const id = map[item.key]!;
    ledger.push({
      id, kind: item.kind, text: rewriteMarkers(item.text.trim(), all),
      sources: item.sources.map((s) => ({ source: o.sourceMap[s.source] ?? s.source, quote: s.quote?.trim() || null, where: s.where?.trim() || null, inAbstract: null })),
      restsOn: item.rests_on.map((r) => map[r] ?? r), by: o.by, in: o.in, mechanical: [],
      check: { status: "unchecked", basis: "none", by: null, sameCli: false, note: null }, withdrawn: false, fixTurn: false,
    });
    added.push(id);
  }
  recheckClaims(ledger, o.sources);
  return { map, added, reused };
}

/** The inferences that rest, through other inferences, on themselves. */
function circular(claims: readonly Claim[]): Set<string> {
  const by = new Map(claims.map((c) => [c.id, c]));
  const out = new Set<string>();
  for (const c of claims) {
    if (c.kind !== "inference") continue;
    const stack = [...c.restsOn];
    const seen = new Set<string>();
    while (stack.length) {
      const id = stack.pop()!;
      if (id === c.id) {
        out.add(c.id);
        break;
      }
      if (seen.has(id)) continue;
      seen.add(id);
      stack.push(...(by.get(id)?.restsOn ?? []));
    }
  }
  return out;
}

const contains = (text: string, quote: string): boolean => {
  const q = normalizeTitle(quote);
  return !!q && ` ${normalizeTitle(text)} `.includes(` ${q} `);
};

/** agentduo's own check of every statement, again (a source was looked up, a statement withdrawn). */
export function recheckClaims(claims: Claim[], sources: readonly Source[]): void {
  const loops = circular(claims);
  const byId = new Map(claims.map((c) => [c.id, c]));
  for (const c of claims) {
    const problems: string[] = [];
    if (c.kind === "reported") {
      if (!c.sources.length) problems.push("names no source");
      for (const ref of c.sources) {
        const s = sources.find((x) => x.id === ref.source);
        ref.inAbstract = ref.quote && s?.check.canonical?.abstract ? contains(s.check.canonical.abstract, ref.quote) : null;
        if (!s) problems.push(`names ${ref.source}, which is not in the ledger`);
        else if (s.check.status === "not_found") problems.push(`${s.id} does not exist (not_found)`);
        else if (s.check.status === "mismatch") problems.push(`${s.id} is another work than the one cited (mismatch)`);
      }
    } else {
      if (!c.restsOn.length) problems.push("rests on no statement");
      for (const id of c.restsOn) {
        const other = byId.get(id);
        if (!other) problems.push(`rests on ${id}, which is not in the ledger`);
        else if (other.withdrawn) problems.push(`rests on ${id}, which was withdrawn`);
      }
      if (loops.has(c.id)) problems.push("is part of a circular chain of inferences");
    }
    c.mechanical = problems;
  }
}

/**
 * A statement whose pointers agentduo's own check refutes (a source that does not exist, another work), once its sources
 * were looked up, is unsupported without a critic: its author gets its turn to fix it. True when it found one.
 */
export function refuteMechanical(claims: Claim[], sources: readonly Source[]): boolean {
  let refuted = false;
  for (const c of claims) {
    if (c.withdrawn || c.check.status !== "unchecked" || !c.mechanical.length || !c.sources.every((r) => sources.find((x) => x.id === r.source)?.check.at != null)) continue;
    c.check = { status: "unsupported", basis: "none", by: "agentduo", sameCli: false, note: c.mechanical.join("; ") };
    refuted = true;
  }
  return refuted;
}
