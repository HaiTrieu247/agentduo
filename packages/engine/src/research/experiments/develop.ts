// Development in the develop flow (2026-12-07-agentduo-research-develop-confirm-design.md, "3. Development"), pure:
// a round's runs as the engineer gives them (one command per core run, with {out}, {seed} and {split}), what agentduo
// refuses in them, each run's values on dev over the seeds measured, the selection class, the paired gain over the
// incumbent, and whether a candidate earns its check pass. stage.ts drives the rounds.
import type { ContractBody, DevRound, Experiment, ExpRun, MissingMeasure, RequiredRun, RuleClause, Verdict } from "../model.js";
import { clauseText, type BatchRunOut } from "./contract.js";

/** A run of the core: what settles the prediction (an older contract's runs have no tier: all of them). */
export const isCore = (r: RequiredRun): boolean => (r.tier ?? "core") === "core";

/** The contract cut to its core runs: what the confirmation runs and its verdict rests on. */
export const coreContract = (c: ContractBody): ContractBody => ({ ...c, runs: c.runs.filter(isCore) });

/** The method's own core runs (kind idea): the candidate of a round. */
export const ideaRuns = (c: ContractBody): string[] => c.runs.filter((r) => isCore(r) && r.kind === "idea").map((r) => r.name);

/** The seeds a development round measures first (the protocol's dev seeds; one, seed 1, when it names none). */
export const devSeeds = (c: ContractBody): number[] => (c.dev_seeds?.length ? [...c.dev_seeds] : [1]);

/** The seeds the confirmation runs on test: 1 to the contract's `seeds`. */
export const testSeeds = (c: ContractBody): number[] => Array.from({ length: Math.max(1, c.seeds) }, (_, i) => i + 1);

/** A command of the engineer's for one seed and split ({out} is replaced where it runs). */
export const seeded = (template: string, seed: number, split: "dev" | "test"): string => template.split("{seed}").join(String(seed)).split("{split}").join(split);

/** The test files of the protocol, as a command could name them (their path from the experiment's folder, from code/, their name). */
export function testNames(c: ContractBody): string[] {
  const out = new Set<string>();
  for (const d of c.datasets ?? []) {
    for (const p of d.test) {
      const path = p.trim().replace(/\\/g, "/");
      if (!path) continue;
      out.add(path);
      const name = path.split("/").at(-1)!;
      // A name as plain as "test" would match any command; a file's own name (test.json) or more is a mention.
      if (name.includes(".")) out.add(name);
    }
  }
  return [...out];
}

/**
 * What is wrong with a development round's runs: each core run once (a baseline may be reused instead), by the contract's
 * name and kind, its command writing into {out} and taking {seed} when there are several seeds, no seed or subset of its
 * own, and no test file of the protocol named. `reusable` is each baseline whose earlier measurement still holds, with
 * why another does not.
 */
export function devBatchProblems(runs: readonly BatchRunOut[], reuse: readonly string[], c: ContractBody, reusable: (name: string) => string | null): string[] {
  const problems: string[] = [];
  const core = c.runs.filter(isCore);
  const names = runs.map((r) => r.name);
  runs.forEach((r, i) => {
    const at = `batch.runs[${i}]`;
    const req = c.runs.find((x) => x.name === r.name);
    if (!req) problems.push(`${at}.name '${r.name}' is not a run of the contract (${c.runs.map((x) => x.name).join(", ")})`);
    else if (!isCore(req)) problems.push(`${at}.name '${r.name}' is an extended run: development runs the core runs only (${core.map((x) => x.name).join(", ")}); extended runs follow the confirmation`);
    else if (req.kind !== r.kind) problems.push(`${at}.kind is ${r.kind}, but the contract's ${r.name} is a ${req.kind}`);
    if (names.indexOf(r.name) !== i) problems.push(`${at}.name '${r.name}' is given twice: give each run once, agentduo runs it on each seed`);
    if (!r.command.trim()) problems.push(`${at}.command is empty`);
    else {
      if (!r.command.includes("{out}")) problems.push(`${at}.command must write into {out}, the run's output folder`);
      if (devSeeds(c).length + (c.check_seeds?.length ?? 0) > 1 && !r.command.includes("{seed}")) problems.push(`${at}.command must take {seed}: agentduo runs it on each seed of the protocol`);
      if (!r.command.includes("{split}")) problems.push(`${at}.command must take {split}: agentduo gives dev in development and test in the confirmation`);
      const named = testNames(c).filter((t) => r.command.includes(t));
      if (named.length) problems.push(`${at}.command names ${named.join(", ")}, a test file of the protocol: development never reads test; take the split from {split}`);
    }
    if (r.seed !== null) problems.push(`${at}.seed must be null: agentduo gives each seed through {seed}`);
    if (r.subset) problems.push(`${at}.subset must be false: development runs on the whole dev split`);
    if (r.minutes !== null && !(r.minutes > 0)) problems.push(`${at}.minutes must be positive, or null`);
  });
  reuse.forEach((name, i) => {
    const req = c.runs.find((x) => x.name === name);
    if (!req || req.kind !== "baseline" || !isCore(req)) problems.push(`reuse[${i}] '${name}' is not a core baseline run of the contract`);
    else if (names.includes(name)) problems.push(`reuse[${i}] '${name}' is in batch.runs too: run it, or reuse it`);
    else {
      const why = reusable(name);
      if (why) problems.push(`reuse[${i}] '${name}': ${why}; give it in batch.runs`);
    }
  });
  for (const r of core) {
    if (!names.includes(r.name) && !reuse.includes(r.name)) problems.push(`batch.runs has no run '${r.name}', a core run of the contract${r.kind === "baseline" ? " (or name it in reuse)" : ""}`);
  }
  return problems;
}

/**
 * What is wrong with a batch after the confirmation: the extended runs (tier extended, each once), or a follow-up's
 * (core runs, `needed` among them; the pair it compares may run again). Each command writes into {out}, takes {split}
 * (agentduo gives test) and {seed} when it runs on several, with no seed or subset of its own; nothing is reused.
 */
export function laterBatchProblems(runs: readonly BatchRunOut[], reuse: readonly string[], c: ContractBody, o: { tier: "core" | "extended"; needed: readonly string[]; seeds: number }): string[] {
  const problems: string[] = [];
  const allowed = c.runs.filter((x) => isCore(x) === (o.tier === "core"));
  const what = o.tier === "core" ? "a follow-up measures core runs" : "this batch runs the contract's extended runs";
  const names = runs.map((r) => r.name);
  runs.forEach((r, i) => {
    const at = `batch.runs[${i}]`;
    const req = allowed.find((x) => x.name === r.name);
    if (!req) problems.push(`${at}.name '${r.name}' is not one of ${allowed.map((x) => x.name).join(", ")}: ${what}`);
    else if (req.kind !== r.kind) problems.push(`${at}.kind is ${r.kind}, but the contract's ${r.name} is a ${req.kind}`);
    if (names.indexOf(r.name) !== i) problems.push(`${at}.name '${r.name}' is given twice: give each run once, agentduo runs it on each seed`);
    if (!r.command.trim()) problems.push(`${at}.command is empty`);
    else {
      if (!r.command.includes("{out}")) problems.push(`${at}.command must write into {out}, the run's output folder`);
      if (o.seeds > 1 && !r.command.includes("{seed}")) problems.push(`${at}.command must take {seed}: agentduo runs it on each seed`);
      if (!r.command.includes("{split}")) problems.push(`${at}.command must take {split}: agentduo gives test`);
    }
    if (r.seed !== null) problems.push(`${at}.seed must be null: agentduo gives each seed through {seed}`);
    if (r.subset) problems.push(`${at}.subset must be false: it runs on the whole test split`);
    if (r.minutes !== null && !(r.minutes > 0)) problems.push(`${at}.minutes must be positive, or null`);
  });
  if (reuse.length) problems.push(`reuse must be empty: ${o.tier === "core" ? "a follow-up measures what it names" : "extended runs reuse nothing"}`);
  for (const n of o.needed) if (!names.includes(n)) problems.push(`batch.runs has no run '${n}', which this batch must measure`);
  return problems;
}

/** Each run's latest attempt (a confirm run that crashed runs once more, as it was, in the same batch). */
export const latestAttempts = (runs: readonly ExpRun[]): ExpRun[] =>
  runs.filter((r) => !runs.some((x) => x !== r && x.name === r.name && x.seed === r.seed && (x.attempt ?? 1) > (r.attempt ?? 1)));

/** The core measurements these scored runs lack: each core run, seed and metric of the contract with no value. */
export function missingMeasures(c: ContractBody, runs: readonly ExpRun[], seeds: readonly number[]): MissingMeasure[] {
  const m = measuresOf(runs);
  const out: MissingMeasure[] = [];
  for (const r of c.runs.filter(isCore)) {
    for (const seed of seeds) {
      for (const k of c.metrics) if (typeof m[r.name]?.[seed]?.[k.key] !== "number") out.push({ run: r.name, seed, metric: k.key });
    }
  }
  return out;
}

/** "idea seed 2: no peak_mb; baseline seed 1: no peak_mb". */
export const missingText = (xs: readonly MissingMeasure[]): string => xs.map((x) => `${x.run} seed ${x.seed}: no ${x.metric}`).join("; ");

/**
 * The runs a verdict rests on, each run and seed once: its batch's latest attempts, then each fill's (a follow-up's
 * batch) values of the metrics it names, for every run and seed it measured. `of` gives a batch's runs.
 */
export function verdictRuns(v: Pick<Verdict, "batch" | "fills">, of: (batch: string) => readonly ExpRun[]): ExpRun[] {
  const base = latestAttempts(v.batch ? of(v.batch) : []).map((r) => ({ ...r, metrics: r.metrics ? { ...r.metrics } : null }));
  for (const f of v.fills ?? []) {
    for (const r of latestAttempts(of(f.batch))) {
      if (!r.metrics) continue;
      let into = base.find((x) => x.name === r.name && x.seed === r.seed);
      if (!into) {
        into = { ...r, metrics: {} };
        base.push(into);
      }
      for (const k of f.metrics) if (typeof r.metrics[k] === "number") (into.metrics ??= {})[k] = r.metrics[k]!;
    }
  }
  return base;
}

/** Each core run's scored metrics on dev, by seed: { idea: { 1: { acc: 0.9 } } }. */
export type Measures = Record<string, Record<number, Record<string, number>>>;

/** The measures of these runs (the last scored one wins for a run and seed). */
export function measuresOf(runs: readonly ExpRun[]): Measures {
  const out: Measures = {};
  for (const r of runs) {
    if (!r.metrics || r.seed === null) continue;
    (out[r.name] ??= {})[r.seed] = r.metrics;
  }
  return out;
}

const aggregate = (values: number[], how: ContractBody["aggregate"]): number => {
  if (how === "mean") return values.reduce((a, b) => a + b, 0) / values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Each core run's metrics aggregated over `seeds` (a run missing a seed is left out of that metric: it is not comparable). */
export function valuesOn(c: ContractBody, m: Measures, seeds: readonly number[]): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const r of c.runs.filter(isCore)) {
    for (const k of c.metrics) {
      const xs = seeds.map((s) => m[r.name]?.[s]?.[k.key]);
      if (!xs.length || xs.some((x) => typeof x !== "number")) continue;
      (out[r.name] ??= {})[k.key] = aggregate(xs as number[], c.aggregate);
    }
  }
  return out;
}

const compare = (a: number, op: RuleClause["op"], b: number): boolean => (op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : a >= b);

/** Whether a clause holds on these values (null: a value it needs is missing). */
export function holds(values: Record<string, Record<string, number>>, x: RuleClause): boolean | null {
  const left = values[x.of]?.[x.metric];
  const right = x.vs !== null ? values[x.vs]?.[x.metric] : x.value;
  if (left === undefined || right === undefined || right === null) return null;
  return compare(left, x.op, x.vs !== null ? right + (x.margin ?? 0) : right);
}

/** A version's selection class on dev: 2 when the support rule and the constraints hold (the dev target), 1 when the constraints hold, 0 else. */
export function classOf(c: ContractBody, values: Record<string, Record<string, number>>): number {
  const constraints = (c.constraints ?? []).every((x) => holds(values, x) === true);
  if (!constraints) return 0;
  return c.supports.length && c.supports.every((x) => holds(values, x) === true) ? 2 : 1;
}

/** The constraints that do not hold, in words (for a question and DEVELOPMENT.md). */
export const unmet = (c: ContractBody, values: Record<string, Record<string, number>>): string[] =>
  (c.constraints ?? []).filter((x) => holds(values, x) !== true).map(clauseText);

/** The primary metric of one seed's measures: the method's core runs' mean (null: one is missing). */
function primaryOf(c: ContractBody, m: Measures, seed: number): number | null {
  const metric = c.primary?.metric ?? c.metrics[0]?.key;
  if (!metric) return null;
  const xs = ideaRuns(c).map((n) => m[n]?.[seed]?.[metric]);
  return xs.length && xs.every((x) => typeof x === "number") ? (xs as number[]).reduce((a, b) => a + b, 0) / xs.length : null;
}

/**
 * The candidate's gain over the incumbent in the primary metric, paired by seed over the seeds both were measured on, in
 * the metric's better direction (positive: better); null when they share no seed.
 */
export function pairedGain(c: ContractBody, candidate: Measures, incumbent: Measures, seeds: readonly number[]): number | null {
  const metric = c.primary?.metric ?? c.metrics[0]?.key;
  const sign = c.metrics.find((k) => k.key === metric)?.better === "lower" ? -1 : 1;
  const diffs = seeds.map((s) => {
    const a = primaryOf(c, candidate, s);
    const b = primaryOf(c, incumbent, s);
    return a === null || b === null ? null : sign * (a - b);
  }).filter((x): x is number => x !== null);
  return diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null;
}

/** The smallest gain that counts (the protocol's min_gain; an older contract's 0). */
export const minGain = (c: ContractBody): number => c.primary?.min_gain ?? 0;

/**
 * Whether a candidate beats the incumbent: a higher class, or the same class and a paired gain of at least min_gain. A
 * tie keeps the incumbent.
 */
export function beats(c: ContractBody, cand: { cls: number; measures: Measures }, inc: { cls: number; measures: Measures } | null, seeds: readonly number[]): { better: boolean; gain: number | null } {
  if (!inc) return { better: true, gain: null };
  const gain = pairedGain(c, cand.measures, inc.measures, seeds);
  if (cand.cls !== inc.cls) return { better: cand.cls > inc.cls, gain };
  return { better: gain !== null && gain >= minGain(c) - 1e-12 && gain > 0, gain };
}

/** A line of a round, for prompts and DEVELOPMENT.md. */
export function roundLine(c: ContractBody, r: DevRound, selected: number | null | undefined): string {
  const metric = c.primary?.metric ?? c.metrics[0]?.key ?? "";
  const vals = r.values ? Object.entries(r.values).map(([name, v]) => `${name} ${metric} ${fmt(v[metric])}`).join(", ") : "";
  const cls = r.cls === null ? "" : ` · ${r.cls === 2 ? "dev target met" : r.cls === 1 ? "constraints hold" : "a constraint fails"}`;
  return `- round ${r.n} (${r.version}${r.n === selected ? ", selected" : ""}): ${r.state === "closed" ? r.outcome ?? "closed" : r.state}` +
    `${vals ? ` · on dev seeds ${r.seeds.join(", ")}: ${vals}` : ""}${cls}${r.gain !== null ? ` · paired gain ${fmt(r.gain)}` : ""}${r.improved ? " · improved" : ""}` +
    `${r.note ? ` · ${r.note}` : ""}`;
}

export const fmt = (v: number | undefined): string => (v === undefined ? "—" : Number.isInteger(v) ? String(v) : v.toPrecision(4));

/** experiments/<idea>/DEVELOPMENT.md: each version, what it changed and why, its paired values on dev, and the one selected. */
export function developmentDoc(e: Experiment, c: ContractBody, protocol: number): string {
  const rounds = e.rounds ?? [];
  const sel = rounds.find((r) => r.n === e.selected) ?? null;
  return [
    `# ${e.idea}: development`,
    "",
    "agentduo's record of how the method was developed on the dev split. These are development results, not the evidence: the confirmation on test " +
      "is (EXPERIMENTS.md).",
    "",
    `Protocol: contract v${protocol}; development follows ${c.primary?.metric ?? c.metrics[0]?.key} (smallest meaningful gain ${minGain(c)}); ` +
      `dev seeds ${devSeeds(c).join(", ")}${c.check_seeds?.length ? `, check seeds ${c.check_seeds.join(", ")}` : ""}.`,
    sel ? `Selected: ${sel.version} (round ${sel.n}).` : "Selected: none yet.",
    "",
    "## Rounds",
    "",
    ...rounds.flatMap((r) => [
      `### Round ${r.n}: ${r.version} (contract v${r.contract})`,
      "",
      r.proposal ? `- Change: ${r.proposal.change}\n- Why: ${r.proposal.observation} (${r.proposal.evidence})\n- Measure: ${r.proposal.measure}` +
        `${r.proposal.direction ? "\n- A change of direction, as asked" : ""}` : "- The idea as the frozen plan describes it.",
      roundLine(c, r, e.selected),
      r.copy ? `- Saved copy: ${r.copy.digest} (${r.batches.join(", ")})` : `- Batches: ${r.batches.join(", ") || "none"}`,
      "",
    ]),
  ].join("\n");
}

/** The PI's answer of a development turn (`research_dev_proposal`). */
export interface DevProposalOut {
  version: string;
  analysis: string;
  observation: string;
  evidence: string;
  change: string;
  measure: string;
  note: string | null;
  /** Instead of a round: why the frozen protocol cannot stand (null: a round). */
  protocol: string | null;
}

/** What is wrong with the PI's proposal: a round names a new version, its observation where a file of its folder shows it, its change and its measure. */
export function devProposalProblems(d: DevProposalOut, used: readonly string[], exists: (path: string) => boolean): string[] {
  if (!d.analysis.trim()) return ["analysis is empty: say what the last round's paired measurements showed, and which errors remain"];
  if (d.protocol !== null) return d.protocol.trim() ? [] : ["protocol is empty: say why the frozen protocol cannot stand, or give null and propose a round"];
  const problems: string[] = [];
  const version = d.version.trim();
  if (!version) problems.push("version is empty: name the new version (v2, v3…)");
  else if (used.some((v) => v.trim().toLowerCase() === version.toLowerCase())) problems.push(`version '${version}' is taken (${used.join(", ")}): name a new one`);
  for (const k of ["observation", "change", "measure"] as const) if (!d[k].trim()) problems.push(`${k} is empty`);
  const file = d.evidence.trim().split(/[\s,;(]/)[0]!.replace(/:\d+(-\d+)?$/, "");
  if (!file) problems.push("evidence is empty: name the file of your folder that shows the observation (runs/R12/stderr.log:40)");
  else if (!exists(file)) problems.push(`evidence: ${file} is not a file of your folder (the experiment's folder: runs/…, code/…)`);
  return problems;
}
