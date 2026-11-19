import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Source } from "../../src/research/model.js";
import { addSources, parseArxivFeed, parseIdent, resolveSources, sourceProblems, titleMatches } from "../../src/research/sources.js";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "..", "fixtures", "research", name), "utf8");
const NOW = "2026-11-20T00:00:00.000Z";

describe("parseIdent", () => {
  it("reads arXiv ids however they are written, without their version", () => {
    for (const raw of ["2502.18864", "arXiv:2502.18864v2", "https://arxiv.org/abs/2502.18864v1", "https://arxiv.org/pdf/2502.18864", "10.48550/arXiv.2502.18864", "https://doi.org/10.48550/arxiv.2502.18864"]) {
      expect(parseIdent(raw), raw).toEqual({ kind: "arxiv", value: "2502.18864" });
    }
    expect(parseIdent("hep-th/9901001v3")).toEqual({ kind: "arxiv", value: "hep-th/9901001" });
  });

  it("reads DOIs in lower case, without a prefix", () => {
    for (const raw of ["10.1038/S41586-026-10644-y", "doi:10.1038/s41586-026-10644-y", "https://doi.org/10.1038/s41586-026-10644-y", "http://dx.doi.org/10.1038/s41586-026-10644-y"]) {
      expect(parseIdent(raw), raw).toEqual({ kind: "doi", value: "10.1038/s41586-026-10644-y" });
    }
  });

  it("keeps anything else as a URL", () => {
    expect(parseIdent(" https://openreview.net/forum?id=abc ")).toEqual({ kind: "url", value: "https://openreview.net/forum?id=abc" });
  });
});

describe("titleMatches", () => {
  it("ignores case, punctuation and spacing", () => {
    expect(titleMatches("Can LLMs generate novel research ideas?", "Can LLMs Generate Novel Research Ideas — ")).toBe(true);
  });
  it("accepts a title written without its subtitle", () => {
    expect(titleMatches("ScientistTwo", "ScientistTwo: Pioneering the Human Knowledge Frontier with Autonomous AI")).toBe(true);
  });
  it("accepts a small typo, refuses another work", () => {
    expect(titleMatches("Accelerating scientific discovery with Co-Scientst", "Accelerating scientific discovery with Co-Scientist")).toBe(true);
    expect(titleMatches("Towards an AI co-scientist", "Accelerating scientific discovery with Co-Scientist")).toBe(false);
  });
});

describe("addSources", () => {
  it("gives new sources ids of agentduo's, and maps the agent's keys to them", () => {
    const ledger: Source[] = [];
    const r = addSources(ledger, [
      { key: "s1", ident: "arXiv:2502.18864", title: "Co-Scientist", authors: ["Gottweis"], year: 2025 },
      { key: "s2", ident: "10.1038/s41586-026-10644-y", title: "Accelerating scientific discovery with Co-Scientist", authors: [], year: 2026 },
    ], "scout-1");
    expect(r.map).toEqual({ s1: "S1", s2: "S2" });
    expect(r.added).toEqual(["S1", "S2"]);
    expect(ledger[0]).toMatchObject({ id: "S1", ident: { kind: "arxiv", value: "2502.18864" }, addedBy: "scout-1", check: { status: "unchecked", at: null } });
  });

  it("one work named twice (or again by another agent) is one source", () => {
    const ledger: Source[] = [];
    addSources(ledger, [{ key: "s1", ident: "2502.18864", title: "Co-Scientist", authors: [], year: null }], "scout-1");
    const r = addSources(ledger, [
      { key: "s1", ident: "https://arxiv.org/abs/2502.18864v2", title: "Co-Scientist", authors: [], year: null },
      { key: "s2", ident: "https://example.org/paper", title: "Some Paper", authors: [], year: null },
      { key: "s3", ident: "https://example.org/other-copy", title: "some paper", authors: [], year: null },
    ], "scout-2");
    expect(r.map).toEqual({ s1: "S1", s2: "S2", s3: "S2" });
    expect(r.added).toEqual(["S2"]);
    expect(ledger).toHaveLength(2);
  });
});

describe("sourceProblems", () => {
  it("says what to correct: a key used twice, an empty identifier or title", () => {
    expect(sourceProblems([
      { key: "s1", ident: "2502.18864", title: "A", authors: [], year: null },
      { key: "s1", ident: "", title: "", authors: [], year: null },
    ])).toEqual([
      "sources[1]: the key 's1' is used twice; give every source its own key",
      "sources[1]: 'ident' is empty; give an arXiv id, a DOI or a URL",
      "sources[1]: 'title' is empty",
    ]);
  });
  it("keys must be the result's own (s1, s2…)", () => {
    expect(sourceProblems([{ key: "S3", ident: "2502.18864", title: "A", authors: [], year: null }])).toEqual([
      "sources[0]: the key 'S3' is not of the form s1, s2…; S… ids are agentduo's",
    ]);
  });
});

describe("parseArxivFeed", () => {
  it("reads each entry by its id, without version", () => {
    const records = parseArxivFeed(fixture("arxiv-batch.xml"));
    expect([...records.keys()].sort()).toEqual(["2502.18864", "2609.19644"]);
    const r = records.get("2609.19644")!;
    expect(r.title).toBe("ScientistTwo: Pioneering the Human Knowledge Frontier with Autonomous AI");
    expect(r.year).toBe(2026);
    expect(r.authors.slice(0, 2)).toEqual(["Jaehyun Nam", "Jinsung Yoon"]);
    expect(r.venue).toBe("arXiv");
    expect(r.abstract?.length).toBeGreaterThan(100);
  });
});

/** A fetch that answers from recorded responses, by URL, and logs every request. */
function fakeFetch(routes: Array<[RegExp, () => Response | Promise<Response>]>) {
  const calls: string[] = [];
  const f = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    for (const [re, answer] of routes) if (re.test(url)) return answer();
    return new Response("no route", { status: 500 });
  }) as typeof fetch;
  return { f, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const source = (id: string, ident: Source["ident"], title: string): Source => ({
  id, ident, claimed: { title, authors: [], year: null }, addedBy: "scout-1", check: { status: "unchecked", resolver: null, canonical: null, at: null, note: null },
});

describe("resolveSources", () => {
  it("looks every arXiv id up in one request, and tells a found title, another work and a missing id apart", async () => {
    const { f, calls } = fakeFetch([[/export\.arxiv\.org/, () => new Response(fixture("arxiv-batch.xml"))]]);
    const sources = [
      source("S1", { kind: "arxiv", value: "2502.18864" }, "Accelerating scientific discovery with Co-Scientist"),
      source("S2", { kind: "arxiv", value: "2609.19644" }, "AlphaEvolve: a coding agent"),
      source("S3", { kind: "arxiv", value: "2699.99999" }, "A paper that does not exist"),
    ];
    const r = await resolveSources(sources, { fetch: f, resolvers: ["arxiv", "crossref"], userAgent: "agentduo/test", now: () => NOW, sleep: async () => undefined });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("id_list=2502.18864,2609.19644,2699.99999");
    expect(sources.map((s) => s.check.status)).toEqual(["verified", "mismatch", "not_found"]);
    expect(sources[0]!.check).toMatchObject({ resolver: "arxiv", at: NOW, canonical: { title: "Accelerating scientific discovery with Co-Scientist", year: 2025 } });
    expect(sources[1]!.check.note).toBe("arXiv 2609.19644 is 'ScientistTwo: Pioneering the Human Knowledge Frontier with Autonomous AI'");
    expect(r.checked).toEqual(["S1", "S2", "S3"]);
    expect(r.warnings).toEqual([]);
  });

  it("looks a DOI up in Crossref, and a DOI Crossref lacks at doi.org before calling it missing", async () => {
    const { f, calls } = fakeFetch([
      [/api\.crossref\.org\/works\/10\.1038/, () => new Response(fixture("crossref-work.json"))],
      [/api\.crossref\.org\/works\/10\.5281/, () => new Response("Resource not found.", { status: 404 })],
      [/api\.crossref\.org\/works\/10\.9999/, () => new Response("Resource not found.", { status: 404 })],
      [/doi\.org\/api\/handles\/10\.5281/, () => json({ responseCode: 1, handle: "10.5281/zenodo.42" })],
      [/doi\.org\/api\/handles\/10\.9999/, () => json({ responseCode: 100, handle: "10.9999/x" }, 404)],
    ]);
    const sources = [
      source("S1", { kind: "doi", value: "10.1038/s41586-026-10644-y" }, "Accelerating scientific discovery with Co-Scientist"),
      source("S2", { kind: "doi", value: "10.5281/zenodo.42" }, "A dataset"),
      source("S3", { kind: "doi", value: "10.9999/x" }, "Nothing"),
    ];
    await resolveSources(sources, { fetch: f, resolvers: ["arxiv", "crossref"], userAgent: "agentduo/test", now: () => NOW, sleep: async () => undefined });
    expect(sources.map((s) => s.check.status)).toEqual(["verified", "unchecked", "not_found"]);
    expect(sources[0]!.check.canonical).toMatchObject({ year: 2026, venue: "Nature" });
    expect(sources[1]!.check.note).toBe("the DOI exists, but Crossref has no record of it: its title was not checked");
    expect(calls.every((u) => !u.includes("openalex"))).toBe(true);
  });

  it("a URL alone is matched by title, and stays unchecked when no record matches", async () => {
    const { f } = fakeFetch([[/api\.crossref\.org\/works\?query\.bibliographic=/, () => new Response(fixture("crossref-search.json"))]]);
    const sources = [
      source("S1", { kind: "url", value: "https://example.org/a" }, "How Can Academics Generate Better Research Ideas? Inspiration from Ideation Practice"),
      source("S2", { kind: "url", value: "https://example.org/b" }, "Can LLMs Generate Novel Research Ideas?"),
    ];
    await resolveSources(sources, { fetch: f, resolvers: ["arxiv", "crossref"], userAgent: "agentduo/test", now: () => NOW, sleep: async () => undefined });
    expect(sources[0]!.check).toMatchObject({ status: "verified", resolver: "crossref", note: "matched by title: 10.2139/ssrn.4466478" });
    expect(sources[1]!.check).toMatchObject({ status: "unchecked", note: "no record matched the title" });
  });

  it("a service that cannot be reached leaves the sources unchecked, tried twice, with one warning", async () => {
    let tries = 0;
    const { f } = fakeFetch([[/export\.arxiv\.org/, () => { tries++; throw new TypeError("fetch failed"); }]]);
    const sources = [source("S1", { kind: "arxiv", value: "2502.18864" }, "Co-Scientist")];
    const r = await resolveSources(sources, { fetch: f, resolvers: ["arxiv"], userAgent: "agentduo/test", now: () => NOW, sleep: async () => undefined });
    expect(tries).toBe(2);
    expect(sources[0]!.check).toMatchObject({ status: "unchecked", at: NOW, note: "arXiv could not be reached: fetch failed" });
    expect(r.warnings).toEqual(["arXiv could not be reached: fetch failed"]);
  });

  it("a resolver left out of the configuration looks nothing up", async () => {
    const { f, calls } = fakeFetch([]);
    const sources = [source("S1", { kind: "arxiv", value: "2502.18864" }, "Co-Scientist"), source("S2", { kind: "doi", value: "10.1/x" }, "X")];
    await resolveSources(sources, { fetch: f, resolvers: [], userAgent: "agentduo/test", now: () => NOW, sleep: async () => undefined });
    expect(calls).toEqual([]);
    expect(sources.map((s) => s.check.note)).toEqual(["arXiv lookups are turned off", "Crossref lookups are turned off"]);
  });

  it("only sources never looked up are resolved, unless the unchecked ones are asked for again", async () => {
    const { f, calls } = fakeFetch([[/export\.arxiv\.org/, () => new Response(fixture("arxiv-batch.xml"))]]);
    const done = source("S1", { kind: "arxiv", value: "2502.18864" }, "Accelerating scientific discovery with Co-Scientist");
    done.check = { status: "unchecked", resolver: null, canonical: null, at: NOW, note: "arXiv could not be reached" };
    await resolveSources([done], { fetch: f, resolvers: ["arxiv"], userAgent: "agentduo/test", now: () => NOW, sleep: async () => undefined });
    expect(calls).toHaveLength(0);
    await resolveSources([done], { fetch: f, resolvers: ["arxiv"], userAgent: "agentduo/test", now: () => NOW, sleep: async () => undefined, retry: true });
    expect(calls).toHaveLength(1);
    expect(done.check.status).toBe("verified");
  });

  it("waits between two arXiv requests, as arXiv asks", async () => {
    const waits: number[] = [];
    const { f, calls } = fakeFetch([[/export\.arxiv\.org/, () => new Response(fixture("arxiv-batch.xml"))]]);
    const sources = Array.from({ length: 60 }, (_, i) => source(`S${i + 1}`, { kind: "arxiv", value: `2601.${String(10000 + i)}` }, "X"));
    await resolveSources(sources, { fetch: f, resolvers: ["arxiv"], userAgent: "agentduo/test", now: () => NOW, sleep: async (ms) => void waits.push(ms) });
    expect(calls).toHaveLength(2);
    expect(waits).toEqual([3000]);
  });

  it("names agentduo and nothing about the user", async () => {
    const seen: Array<Record<string, string>> = [];
    const f = (async (_input: string | URL | Request, init?: RequestInit) => {
      seen.push(Object.fromEntries(new Headers(init?.headers).entries()));
      return new Response(fixture("arxiv-batch.xml"));
    }) as typeof fetch;
    await resolveSources([source("S1", { kind: "arxiv", value: "2502.18864" }, "Co-Scientist")], { fetch: f, resolvers: ["arxiv"], userAgent: "agentduo/0.17.0", now: () => NOW, sleep: async () => undefined });
    expect(seen).toEqual([{ "user-agent": "agentduo/0.17.0" }]);
  });
});
