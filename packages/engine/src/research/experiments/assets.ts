// The asset step of the develop flow (2026-12-07-agentduo-research-develop-confirm-design.md, "2. The assets"): the
// engineer's asset batch fetches the protocol's data, baselines and metrics and writes what it found into each run's
// assets.json; agentduo keeps that in the asset ledger (A1…), checks what a freeze needs, and freezes the files whose
// SHA-256 every later batch checks where it runs (the `frozen files check` before its environment).
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Asset, AssetPlan, ContractBody, ExpRun, ResearchState } from "../model.js";
import type { EnvironmentOut } from "./contract.js";
import { evidenceBaselines } from "./develop.js";

export interface AssetRunOut {
  name: string;
  purpose: string;
  command: string;
  minutes: number | null;
}

export type AssetsOut = {
  summary: string; files: string[]; assets: AssetPlan[]; environment: EnvironmentOut | null; batch: { runs: AssetRunOut[] };
  /** Earlier asset runs of this protocol version whose results still hold (by id): they do not run again. */
  keep: string[];
  answers: Array<{ finding: string; answer: string }>; note: string | null;
};

/** What an asset batch's run reports of one asset in its assets.json. */
export interface FoundAsset {
  name: string;
  version: string;
  files: Array<{ path: string; sha256: string }>;
  checks: Array<{ check: string; passed: boolean; detail: string }>;
}

/** A path from the experiment's folder that stays inside it (data/dev.jsonl). */
const inside = (p: string): boolean => !!p && !p.startsWith("/") && !/^[A-Za-z]:/.test(p) && !p.split("/").includes("..");
const norm = (p: string): string => p.trim().replace(/\\/g, "/").replace(/^\.\//, "");
const SHA256 = /^[0-9a-f]{64}$/;

/**
 * What is wrong with the engineer's assets turn: every dataset and baseline of the protocol's layer named, and a batch
 * that writes assets.json. The decision layer (the first freeze): the datasets and every baseline but the evidence
 * layer's, which wait for development to select a version; the evidence layer: its baselines only.
 */
export function assetsProblems(d: Pick<AssetsOut, "assets" | "batch">, c: ContractBody, layer: "decision" | "evidence" = "decision"): string[] {
  const problems: string[] = [];
  const names = d.assets.map((a) => a.name.trim());
  if (!d.assets.length) problems.push("assets is empty: name every dataset, baseline, metric implementation and library the protocol relies on");
  d.assets.forEach((a, i) => {
    const at = `assets[${i}]`;
    if (!a.name.trim()) problems.push(`${at}.name is empty`);
    else if (names.indexOf(a.name.trim()) !== i) problems.push(`${at}.name '${a.name}' is used twice`);
    if (!a.source.trim()) problems.push(`${at}.source is empty: say where it comes from (a package and its index, a repository, a dataset's page)`);
    if (!a.version.trim()) problems.push(`${at}.version is empty: pin it (a package's version, a repository's commit, a dataset's release)`);
    if (!a.checks.trim()) problems.push(`${at}.checks is empty: say what the batch checks about it`);
  });
  const of = (kind: Asset["kind"]) => new Set(d.assets.filter((a) => a.kind === kind).map((a) => a.name.trim()));
  const datasets = of("dataset");
  const baselines = of("baseline");
  const later = evidenceBaselines(c);
  if (layer === "evidence") {
    for (const name of datasets) problems.push(`assets names the dataset '${name}': the datasets were frozen with the decision layer; fetch only the evidence layer's baselines`);
    for (const run of later) if (!baselines.has(run)) problems.push(`assets has no baseline named '${run}', a baseline of the contract's evidence layer`);
  } else {
    for (const ds of c.datasets ?? []) if (!datasets.has(ds.name)) problems.push(`assets has no dataset named '${ds.name}', a dataset of the contract`);
    for (const b of c.baselines ?? []) {
      if (later.includes(b.run)) {
        if (baselines.has(b.run)) problems.push(`assets names '${b.run}', a baseline of the evidence layer: it is fetched once development selected a version, not now`);
      } else if (!baselines.has(b.run)) problems.push(`assets has no baseline named '${b.run}', a baseline run of the contract`);
    }
  }
  const runs = d.batch.runs;
  if (!runs.length) problems.push("batch.runs is empty: give the runs that fetch and check the assets");
  runs.forEach((r, i) => {
    const at = `batch.runs[${i}]`;
    if (!r.name.trim()) problems.push(`${at}.name is empty`);
    else if (runs.findIndex((x) => x.name.trim() === r.name.trim()) !== i) problems.push(`${at}.name '${r.name}' is used twice`);
    if (!r.command.trim()) problems.push(`${at}.command is empty`);
    else if (!r.command.includes("{out}")) problems.push(`${at}.command must write assets.json into {out}, the run's output folder`);
    if (r.minutes !== null && !(r.minutes > 0)) problems.push(`${at}.minutes must be positive, or null`);
  });
  return problems;
}

/** One run's assets.json: the assets it found, or why it is not one. */
export function readAssetsFile(path: string): { found: FoundAsset[] } | { error: string } {
  if (!existsSync(path)) return { error: "it wrote no assets.json" };
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return { error: `its assets.json is not JSON (${(e as Error).message})` };
  }
  const list = (data as { assets?: unknown })?.assets;
  if (!Array.isArray(list)) return { error: "its assets.json has no assets list" };
  const found: FoundAsset[] = [];
  for (const [i, raw] of list.entries()) {
    const a = raw as Record<string, unknown>;
    if (typeof a?.name !== "string" || !a.name.trim()) return { error: `its assets.json's assets[${i}] has no name` };
    const files = Array.isArray(a.files) ? a.files : [];
    const checks = Array.isArray(a.checks) ? a.checks : [];
    found.push({
      name: a.name.trim(), version: typeof a.version === "string" ? a.version.trim() : "",
      files: files.flatMap((f) => {
        const x = f as Record<string, unknown>;
        return typeof x?.path === "string" && typeof x.sha256 === "string" ? [{ path: norm(x.path), sha256: x.sha256.trim().toLowerCase() }] : [];
      }),
      checks: checks.flatMap((k) => {
        const x = k as Record<string, unknown>;
        return typeof x?.check === "string" ? [{ check: x.check, passed: x.passed === true, detail: typeof x.detail === "string" ? x.detail : "" }] : [];
      }),
    });
  }
  return { found };
}

/**
 * The ledger's entries for an asset batch: each asset its engineer proposed, with what its runs found (the last run that
 * gave it), ids from `next` on; and what could not be read, by run.
 */
export function ledgerEntries(o: {
  idea: string; batch: string; contract: number; planned: readonly AssetPlan[]; runs: readonly ExpRun[]; outputs: (r: ExpRun) => string; next: number;
}): { assets: Asset[]; unread: string[] } {
  const found = new Map<string, FoundAsset>();
  const unread: string[] = [];
  for (const r of o.runs) {
    if (r.state !== "done") continue;
    const res = readAssetsFile(join(o.outputs(r), "assets.json"));
    if ("error" in res) unread.push(`${r.id} (${r.name}): ${res.error}`);
    else for (const f of res.found) found.set(f.name, f);
  }
  const assets = o.planned.map((p, i): Asset => {
    const f = found.get(p.name.trim());
    return {
      id: `A${o.next + i}`, idea: o.idea, kind: p.kind, name: p.name.trim(), source: p.source.trim(), version: p.version.trim(), found: f ? f.version || "(no version given)" : null,
      homemade: p.homemade, files: f?.files ?? [], checks: f?.checks ?? [], batch: o.batch, contract: o.contract,
    };
  });
  const extra = [...found.keys()].filter((n) => !o.planned.some((p) => p.name.trim() === n));
  if (extra.length) unread.push(`assets.json named ${extra.join(", ")}, which the engineer did not propose`);
  return { assets, unread };
}

/**
 * What agentduo itself finds wrong with an asset batch's ledger, before the critic's review and the freeze: runs that did
 * not end well, assets no run reported, failed checks, a file outside the folder or without its SHA-256, and a split
 * file of the protocol no asset gives.
 */
export function ledgerProblems(c: ContractBody, assets: readonly Asset[], runs: readonly ExpRun[], unread: readonly string[]): string[] {
  const problems: string[] = [];
  for (const r of runs) if (r.state !== "done") problems.push(`${r.id} (${r.name}) ${r.state}${r.error ? `: ${r.error}` : ""}`);
  problems.push(...unread);
  for (const a of assets) {
    if (a.found === null) problems.push(`${a.id} ${a.name}: no run's assets.json reported it`);
    for (const k of a.checks) if (!k.passed) problems.push(`${a.id} ${a.name}: its check failed: ${k.check}${k.detail ? ` (${k.detail})` : ""}`);
    for (const f of a.files) {
      if (!inside(f.path)) problems.push(`${a.id} ${a.name}: ${f.path} is not a path inside the experiment's folder`);
      else if (!SHA256.test(f.sha256)) problems.push(`${a.id} ${a.name}: ${f.path} has no SHA-256 (64 hex digits)`);
    }
  }
  const given = new Set(assets.flatMap((a) => a.files.map((f) => f.path)));
  for (const ds of c.datasets ?? []) {
    for (const path of [...ds.dev, ...ds.test].map(norm)) {
      if (!given.has(path)) problems.push(`the dataset ${ds.name}'s split file ${path} has no SHA-256 in assets.json`);
    }
  }
  return problems;
}

/** The files a freeze keeps, from an asset batch's entries: each path once, with its SHA-256. */
export function frozenSums(assets: readonly Asset[]): Array<{ path: string; sha256: string }> {
  const out = new Map<string, string>();
  for (const a of assets) for (const f of a.files) if (inside(f.path) && SHA256.test(f.sha256)) out.set(f.path, f.sha256);
  return [...out].sort(([a], [b]) => a.localeCompare(b)).map(([path, sha256]) => ({ path, sha256 }));
}

/** A sums file as sha256sum and `shasum -a 256` read it: `<hex>  <path>` per line, paths from the experiment's folder. */
export const sumsText = (sums: ReadonlyArray<{ path: string; sha256: string }>): string => sums.map((x) => `${x.sha256}  ${x.path}\n`).join("");

/** A sums file's entries (lines it cannot read are left out). */
export const parseSums = (text: string): Array<{ path: string; sha256: string }> =>
  text.split("\n").map((l) => /^([0-9a-f]{64}) [ *](.+)$/.exec(l.trim())).filter((m): m is RegExpExecArray => !!m).map((m) => ({ path: m[2]!, sha256: m[1]! }));

/** The shell line that checks a sums file where a batch runs (a server, elsewhere), in the experiment's folder. */
export const sumsCommand = (file: string): string =>
  `if command -v sha256sum >/dev/null 2>&1; then sha256sum -c ${file}; else shasum -a 256 -c ${file}; fi`;

/** The frozen files checked on this machine, in the experiment's folder: each one missing or changed. */
export function checkSums(dir: string, sums: ReadonlyArray<{ path: string; sha256: string }>): string[] {
  const problems: string[] = [];
  for (const x of sums) {
    const path = join(dir, ...x.path.split("/"));
    if (!existsSync(path)) {
      problems.push(`${x.path}: missing`);
      continue;
    }
    const got = createHash("sha256").update(readFileSync(path)).digest("hex");
    if (got !== x.sha256) problems.push(`${x.path}: changed (SHA-256 ${got}, frozen ${x.sha256})`);
  }
  return problems;
}

/** An asset as a prompt or a document shows it. */
export function assetLine(a: Asset): string {
  const files = a.files.length ? `; files: ${a.files.map((f) => `${f.path} (${f.sha256.slice(0, 12)})`).join(", ")}` : "";
  const checks = a.checks.length ? `; checks: ${a.checks.map((k) => `${k.passed ? "passed" : "FAILED"}: ${k.check}${k.detail ? ` (${k.detail})` : ""}`).join("; ")}` : "";
  return `- ${a.id} ${a.kind} ${a.name}${a.homemade ? " (homemade)" : ""}: ${a.source}, pinned ${a.version}, found ${a.found ?? "nothing"}${files}${checks}`;
}

/**
 * experiments/ASSETS.md: every asset of the ledger, by experiment, with its version as pinned and as found, its files'
 * SHA-256 and its checks; the ones a frozen protocol rests on marked.
 */
export function assetsDoc(s: Pick<ResearchState, "assets" | "experiments">): string {
  const out = ["# Assets", "", "_agentduo's ledger of the datasets, baselines, metrics and libraries the asset batches fetched and checked._", ""];
  for (const e of s.experiments) {
    const xs = (s.assets ?? []).filter((a) => a.idea === e.idea);
    if (!xs.length) continue;
    const frozen = new Set(e.frozen?.assets ?? []);
    out.push(`## ${e.idea}`, "", "| Asset | Kind | Name | Version (pinned / found) | Source | Batch | Frozen | Checks |", "|---|---|---|---|---|---|---|---|");
    for (const a of xs) {
      const checks = a.checks.map((c) => `${c.passed ? "passed" : "failed"}: ${c.check}${c.detail ? ` (${c.detail})` : ""}`).join("; ") || "—";
      out.push(`| ${a.id} | ${a.kind}${a.homemade ? " (homemade)" : ""} | ${cell(a.name)} | ${cell(a.version)} / ${cell(a.found ?? "—")} | ${cell(a.source)} | ${a.batch} (protocol v${a.contract}) | ${frozen.has(a.id) ? "yes" : "no"} | ${cell(checks)} |`);
    }
    const files = xs.flatMap((a) => a.files.map((f) => `- ${a.id} ${f.path}: \`${f.sha256}\``));
    if (files.length) out.push("", "Files (SHA-256):", "", ...files);
    out.push("");
  }
  return `${out.join("\n").trimEnd()}\n`;
}

const cell = (t: string): string => t.replace(/\|/g, "\\|").replace(/\n/g, " ");
