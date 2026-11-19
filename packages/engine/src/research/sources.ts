// The ledger of sources: what the agents cite, under ids of agentduo's, and agentduo's own lookup of each one (arXiv,
// Crossref, doi.org, and OpenAlex only with the user's key). What leaves the machine is an identifier or a title, with
// agentduo's name as the User-Agent and nothing about the user. Agents find; agentduo verifies.
import type { Ident, Resolver, Source, WorkRecord } from "./model.js";

/** What an agent's result says about one source (packages/engine/schemas/research_*.schema.json `sources`). */
export interface IncomingSource {
  /** The result's own key: s1, s2… */
  key: string;
  ident: string;
  title: string;
  authors: string[];
  year: number | null;
}

const ARXIV_NEW = /^(\d{4}\.\d{4,5})(v\d+)?$/;
const ARXIV_OLD = /^([a-z-]+(?:\.[a-z]{2})?\/\d{7})(v\d+)?$/i;
const DOI = /^(10\.\d{4,9}\/\S+)$/i;

/** An identifier as an agent wrote it: an arXiv id (any spelling, no version), a DOI (lower case), else a URL. */
export function parseIdent(raw: string): Ident {
  const text = raw.trim();
  const arxiv = (id: string): Ident | null => {
    const m = ARXIV_NEW.exec(id) ?? ARXIV_OLD.exec(id);
    return m ? { kind: "arxiv", value: m[1]! } : null;
  };
  const bare = text.replace(/^arxiv:\s*/i, "");
  const direct = arxiv(bare);
  if (direct) return direct;
  const page = /^https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf|html)\/(.+?)(?:\.pdf)?\/?$/i.exec(text);
  if (page) {
    const id = arxiv(page[1]!);
    if (id) return id;
  }
  const doi = text.replace(/^doi:\s*/i, "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  if (DOI.test(doi)) {
    const value = doi.toLowerCase();
    const arxivDoi = /^10\.48550\/arxiv\.(.+)$/.exec(value);
    if (arxivDoi) {
      const id = arxiv(arxivDoi[1]!);
      if (id) return id;
    }
    return { kind: "doi", value };
  }
  return { kind: "url", value: text };
}

/** A title reduced to its words: lower case, no accents, no punctuation. */
export function normalizeTitle(title: string): string {
  return title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function distance(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/** How close two titles must be (1 - edit distance / length), after `normalizeTitle`. */
export const TITLE_MATCH = 0.9;

/** The claimed title is the record's: the same words up to small typos, or the record's title without its subtitle. */
export function titleMatches(claimed: string, record: string): boolean {
  const a = normalizeTitle(claimed);
  const b = normalizeTitle(record);
  if (!a || !b) return false;
  const close = (x: string, y: string) => x === y || 1 - distance(x, y) / Math.max(x.length, y.length) >= TITLE_MATCH;
  if (close(a, b)) return true;
  const main = (t: string) => normalizeTitle(t.split(":")[0]!);
  return (claimed.includes(":") && close(main(claimed), b)) || (record.includes(":") && close(a, main(record)));
}

/** What to correct in a result's sources before agentduo takes them (empty: nothing). */
export function sourceProblems(items: readonly IncomingSource[]): string[] {
  const problems: string[] = [];
  const keys = new Set<string>();
  items.forEach((s, i) => {
    const at = `sources[${i}]`;
    if (!/^s\d+$/.test(s.key)) problems.push(`${at}: the key '${s.key}' is not of the form s1, s2…; S… ids are agentduo's`);
    else if (keys.has(s.key)) problems.push(`${at}: the key '${s.key}' is used twice; give every source its own key`);
    keys.add(s.key);
    if (!s.ident.trim()) problems.push(`${at}: 'ident' is empty; give an arXiv id, a DOI or a URL`);
    if (!s.title.trim()) problems.push(`${at}: 'title' is empty`);
  });
  return problems;
}

const sameWork = (s: Source, ident: Ident, title: string): boolean =>
  (s.ident.kind === ident.kind && s.ident.value === ident.value) ||
  ((s.ident.kind === "url" || ident.kind === "url") && !!normalizeTitle(title) && normalizeTitle(s.claimed.title) === normalizeTitle(title));

/**
 * Takes a result's sources into the ledger: one work named again (by any agent) is the source it already is, a new one
 * gets the next id. `map`: the result's keys to the ledger's ids; `added`: the new ids.
 */
export function addSources(ledger: Source[], items: readonly IncomingSource[], by: string): { map: Record<string, string>; added: string[] } {
  const map: Record<string, string> = {};
  const added: string[] = [];
  for (const item of items) {
    const ident = parseIdent(item.ident);
    const known = ledger.find((s) => sameWork(s, ident, item.title));
    if (known) {
      map[item.key] = known.id;
      continue;
    }
    const id = `S${ledger.reduce((n, s) => Math.max(n, Number(s.id.slice(1)) || 0), 0) + 1}`;
    ledger.push({
      id, ident, claimed: { title: item.title.trim(), authors: item.authors, year: item.year }, addedBy: by,
      check: { status: "unchecked", resolver: null, canonical: null, at: null, note: null },
    });
    map[item.key] = id;
    added.push(id);
  }
  return { map, added };
}

// ------------------------------------------------------------------ lookups

export interface ResolveOptions {
  fetch: typeof fetch;
  resolvers: readonly Resolver[];
  /** OpenAlex's API key (the user's); null: OpenAlex is not asked. */
  openalexKey?: string | null;
  userAgent: string;
  /** Also the sources looked up before and still unchecked (a service was down). */
  retry?: boolean;
  signal?: AbortSignal;
  now?: () => string;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

/** arXiv asks for one request every three seconds, and takes many ids in one. */
const ARXIV_PAUSE_MS = 3000;
const ARXIV_BATCH = 50;
const ATTEMPTS = 2;

const decode = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const lower = e.toLowerCase();
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return ({ amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" } as Record<string, string>)[lower]!;
  });
const squash = (text: string): string => decode(text).replace(/\s+/g, " ").trim();

/** The entries of an arXiv API feed, by id (without version). */
export function parseArxivFeed(xml: string): Map<string, WorkRecord> {
  const out = new Map<string, WorkRecord>();
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const idUrl = /<id>\s*([^<]+?)\s*<\/id>/.exec(entry!)?.[1] ?? "";
    const m = /arxiv\.org\/abs\/(.+?)(v\d+)?$/.exec(idUrl);
    if (!m) continue;
    const tag = (name: string) => squash(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(entry!)?.[1] ?? "");
    const published = tag("published");
    out.set(m[1]!, {
      title: tag("title"), authors: [...entry!.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((a) => squash(a[1]!)),
      year: /^\d{4}/.test(published) ? Number(published.slice(0, 4)) : null, venue: "arXiv", abstract: tag("summary") || null,
    });
  }
  return out;
}

type CrossrefMessage = {
  DOI?: string; title?: string[]; author?: Array<{ given?: string; family?: string; name?: string }>;
  issued?: { "date-parts"?: number[][] }; "container-title"?: string[]; abstract?: string;
};

function crossrefRecord(m: CrossrefMessage): WorkRecord {
  const year = m.issued?.["date-parts"]?.[0]?.[0];
  return {
    title: squash(m.title?.[0] ?? ""),
    authors: (m.author ?? []).map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean),
    year: typeof year === "number" ? year : null,
    venue: m["container-title"]?.[0] ?? null,
    abstract: m.abstract ? squash(m.abstract.replace(/<[^>]+>/g, " ")) : null,
  };
}

type OpenAlexWork = { title?: string | null; display_name?: string; publication_year?: number | null; doi?: string | null;
  authorships?: Array<{ author?: { display_name?: string } }>; primary_location?: { source?: { display_name?: string } | null } | null };

function openAlexRecord(w: OpenAlexWork): WorkRecord {
  return {
    title: squash(w.title ?? w.display_name ?? ""), authors: (w.authorships ?? []).map((a) => a.author?.display_name ?? "").filter(Boolean),
    year: w.publication_year ?? null, venue: w.primary_location?.source?.display_name ?? null, abstract: null,
  };
}

class Unreachable extends Error {}

/**
 * Looks up every source never looked up (and, with `retry`, every one still unchecked), in place. A service that cannot
 * be reached leaves its sources unchecked, with one warning per service.
 */
export async function resolveSources(sources: Source[], o: ResolveOptions): Promise<{ checked: string[]; warnings: string[] }> {
  const now = o.now ?? (() => new Date().toISOString());
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const warnings = new Set<string>();
  const todo = sources.filter((s) => s.check.at === null || (o.retry && s.check.status === "unchecked"));
  const set = (s: Source, check: Partial<Source["check"]> & { status: Source["check"]["status"] }) => {
    s.check = { resolver: null, canonical: null, note: null, ...check, at: now() };
  };
  const judge = (s: Source, record: WorkRecord, resolver: Resolver, what: string, note: string | null = null) => {
    if (titleMatches(s.claimed.title, record.title)) set(s, { status: "verified", resolver, canonical: record, note });
    else set(s, { status: "mismatch", resolver, canonical: record, note: `${what} is '${record.title}'` });
  };

  const get = async (url: string, service: string, accept404 = false): Promise<Response | null> => {
    let last = "";
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      try {
        const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(o.timeoutMs ?? 10_000)]) : AbortSignal.timeout(o.timeoutMs ?? 10_000);
        const res = await o.fetch(url, { headers: { "user-agent": o.userAgent }, signal });
        if (res.ok) return res;
        if (res.status === 404 && accept404) return null;
        last = `HTTP ${res.status}`;
      } catch (e) {
        if (o.signal?.aborted) throw e;
        last = (e as Error).message;
      }
    }
    throw new Unreachable(`${service} could not be reached: ${last}`);
  };
  const unreachable = (list: Source[], e: unknown) => {
    if (!(e instanceof Unreachable)) throw e;
    warnings.add(e.message);
    for (const s of list) set(s, { status: "unchecked", note: e.message });
  };
  const key = o.openalexKey && o.resolvers.includes("openalex") ? o.openalexKey : null;
  const openAlex = async (path: string): Promise<OpenAlexWork[]> => {
    if (!key) return [];
    const res = await get(`https://api.openalex.org/${path}${path.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(key)}`, "OpenAlex", true);
    if (!res) return [];
    const body = (await res.json()) as OpenAlexWork & { results?: OpenAlexWork[] };
    return body.results ?? [body];
  };

  // arXiv: many ids per request, three seconds apart.
  const arxiv = todo.filter((s) => s.ident.kind === "arxiv");
  if (!o.resolvers.includes("arxiv")) for (const s of arxiv) set(s, { status: "unchecked", note: "arXiv lookups are turned off" });
  else {
    for (let i = 0; i < arxiv.length; i += ARXIV_BATCH) {
      const batch = arxiv.slice(i, i + ARXIV_BATCH);
      if (i > 0) await sleep(ARXIV_PAUSE_MS);
      const ids = batch.map((s) => s.ident.value);
      try {
        const res = await get(`https://export.arxiv.org/api/query?id_list=${ids.map(encodeURI).join(",")}&max_results=${ids.length}`, "arXiv");
        const records = parseArxivFeed(await res!.text());
        for (const s of batch) {
          const record = records.get(s.ident.value);
          if (record) judge(s, record, "arxiv", `arXiv ${s.ident.value}`);
          else set(s, { status: "not_found", resolver: "arxiv", note: `arXiv has no ${s.ident.value}` });
        }
      } catch (e) {
        unreachable(batch, e);
      }
    }
  }

  // DOIs: Crossref, then OpenAlex (with a key), then doi.org, which says whether the DOI exists at all.
  const crossref = o.resolvers.includes("crossref");
  for (const s of todo.filter((x) => x.ident.kind === "doi")) {
    if (!crossref && !key) {
      set(s, { status: "unchecked", note: "Crossref lookups are turned off" });
      continue;
    }
    const doi = s.ident.value;
    const path = doi.split("/").map(encodeURIComponent).join("/");
    try {
      const res = crossref ? await get(`https://api.crossref.org/works/${path}`, "Crossref", true) : null;
      if (res) {
        judge(s, crossrefRecord(((await res.json()) as { message: CrossrefMessage }).message), "crossref", `DOI ${doi}`);
        continue;
      }
      const [alex] = await openAlex(`works/doi:${path}`);
      if (alex) {
        judge(s, openAlexRecord(alex), "openalex", `DOI ${doi}`);
        continue;
      }
      const handle = await get(`https://doi.org/api/handles/${path}`, "doi.org", true);
      const code = handle ? ((await handle.json()) as { responseCode?: number }).responseCode : 100;
      if (code === 1) set(s, { status: "unchecked", note: "the DOI exists, but Crossref has no record of it: its title was not checked" });
      else set(s, { status: "not_found", resolver: crossref ? "crossref" : "openalex", note: `no DOI ${doi}` });
    } catch (e) {
      unreachable([s], e);
    }
  }

  // A URL alone: a record whose title matches, or nothing is known.
  for (const s of todo.filter((x) => x.ident.kind === "url")) {
    if (!crossref && !key) {
      set(s, { status: "unchecked", note: "Crossref lookups are turned off" });
      continue;
    }
    try {
      if (crossref) {
        const res = await get(`https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(s.claimed.title)}&rows=5`, "Crossref");
        const items = ((await res!.json()) as { message: { items?: CrossrefMessage[] } }).message.items ?? [];
        const hit = items.find((m) => titleMatches(s.claimed.title, m.title?.[0] ?? ""));
        if (hit) {
          set(s, { status: "verified", resolver: "crossref", canonical: crossrefRecord(hit), note: `matched by title: ${hit.DOI ?? "no DOI"}` });
          continue;
        }
      }
      const alex = (await openAlex(`works?filter=title.search:${encodeURIComponent(s.claimed.title.replace(/[,|:]/g, " "))}&per-page=5`))
        .find((w) => titleMatches(s.claimed.title, w.title ?? w.display_name ?? ""));
      if (alex) set(s, { status: "verified", resolver: "openalex", canonical: openAlexRecord(alex), note: `matched by title: ${alex.doi ?? "no DOI"}` });
      else set(s, { status: "unchecked", note: "no record matched the title" });
    } catch (e) {
      unreachable([s], e);
    }
  }

  return { checked: todo.map((s) => s.id), warnings: [...warnings] };
}
