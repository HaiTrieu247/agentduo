// An experiment's contract (docs/superpowers/specs/2026-11-25-agentduo-research-experiments-paper-design.md): what the
// PI's contract, the engineer's batch and a critic's review must hold before agentduo takes them, and the verdict
// agentduo computes itself from the runs' scores. Pure: no Node.
import type { Batch, ContractBody, Experiment, ExpRun, IssueSeverity, ResearchState, RuleClause, RunReview, Verdict, VerdictResult } from "../model.js";
import { changedParts, CONTRACT_PARTS, reviewContext, reviewProblems, unnamedChanges, type ReviewContext, type ReviewIssueOut, type RevisionOut } from "../revisions.js";

/** A run name, a metric key: what a contract's names may be (they become \res keys of the paper). */
const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;
/** A folder of eval/: relative, no way out of it. */
const inside = (p: string): boolean => !!p.trim() && !/^([/\\]|[A-Za-z]:)/.test(p) && !p.split(/[/\\]/).includes("..");

const clauseText = (c: RuleClause): string =>
  `${c.of}.${c.metric} ${c.op} ${c.vs ? `${c.vs}.${c.metric}${c.margin ? ` ${c.margin > 0 ? "+" : "-"} ${Math.abs(c.margin)}` : ""}` : String(c.value)}`;
export { clauseText };

export function contractProblems(c: ContractBody): string[] {
  const problems: string[] = [];
  const keys = new Set<string>();
  if (!c.metrics.length) problems.push("contract.metrics is empty: name what the evaluator measures");
  c.metrics.forEach((m, i) => {
    if (!NAME.test(m.key)) problems.push(`contract.metrics[${i}].key '${m.key}' must be letters, digits, '_' or '-', starting with a letter`);
    else if (keys.has(m.key)) problems.push(`contract.metrics[${i}].key '${m.key}' is used twice`);
    keys.add(m.key);
  });
  const names = new Set<string>();
  c.runs.forEach((r, i) => {
    if (!NAME.test(r.name)) problems.push(`contract.runs[${i}].name '${r.name}' must be letters, digits, '_' or '-', starting with a letter`);
    else if (names.has(r.name)) problems.push(`contract.runs[${i}].name '${r.name}' is used twice`);
    names.add(r.name);
  });
  if (!c.runs.some((r) => r.kind === "baseline")) problems.push("contract.runs needs a baseline");
  if (!c.runs.some((r) => r.kind === "idea")) problems.push("contract.runs needs the idea's own run (kind idea)");
  if (!Number.isInteger(c.seeds) || c.seeds < 1 || c.seeds > 20) problems.push("contract.seeds must be a whole number from 1 to 20");
  for (const [side, clauses] of [["supports", c.supports], ["refutes", c.refutes]] as const) {
    if (!clauses.length) problems.push(`contract.${side} is empty: say which result would ${side === "supports" ? "support" : "refute"} the hypothesis`);
    clauses.forEach((x, i) => {
      const at = `contract.${side}[${i}]`;
      if (!names.has(x.of)) problems.push(`${at}.of '${x.of}' is not a run of contract.runs`);
      if (!keys.has(x.metric)) problems.push(`${at}.metric '${x.metric}' is not a metric of contract.metrics`);
      if ((x.value === null) === (x.vs === null)) problems.push(`${at}: give either value (a number) or vs (a run), not both or neither`);
      if (x.vs !== null && !names.has(x.vs)) problems.push(`${at}.vs '${x.vs}' is not a run of contract.runs`);
      if (x.vs !== null && x.vs === x.of) problems.push(`${at}: of and vs are the same run`);
      if (x.vs === null && x.margin !== null) problems.push(`${at}.margin goes with vs only: set it to null`);
    });
  }
  if (!c.eval.command.includes("{outputs}") || !c.eval.command.includes("{metrics}")) {
    problems.push("contract.eval.command must contain {outputs} (a run's output folder) and {metrics} (the metrics.json it writes)");
  }
  for (const key of ["sample", "wrong"] as const) if (!inside(c.eval[key])) problems.push(`contract.eval.${key} must be a folder inside eval/ (a relative path)`);
  if (c.eval.sample.trim() && c.eval.sample === c.eval.wrong) problems.push("contract.eval.sample and contract.eval.wrong must be different folders");
  return problems;
}

/** A contract check: pass with no blocking issue, revise with one; of a revision, its issues against the check before and what the revision changed (`review`). */
export function contractCheckProblems(d: Pick<ContractCheckOut, "verdict" | "issues">, blocking: readonly string[], review: ReviewContext): string[] {
  const problems = reviewProblems(d.issues, review);
  const blockers = d.issues.filter((x) => blocking.includes(x.severity)).length;
  if (d.verdict === "pass" && blockers) problems.unshift(`verdict is pass, but ${blockers} issue(s) are of a blocking severity (${blocking.join(", ")}): revise, or lower them`);
  if (d.verdict === "revise" && !blockers) problems.unshift(`verdict is revise, but no issue is of a blocking severity (${blocking.join(", ")}): pass, or say what blocks`);
  return problems;
}

/** The review context of an experiment's latest contract: the check before, what the revision changed (`evaluator`: eval/'s files). */
export function contractReview(e: Pick<Experiment, "contracts" | "checks" | "evalChanges">, blocking: readonly string[]): ReviewContext {
  const v = e.contracts.length;
  return reviewContext(e.contracts, e.checks, CONTRACT_PARTS, blocking, e.evalChanges?.[v - 1]?.length ? ["evaluator"] : []);
}

/**
 * A contract's revision (of `previous`, n its version): it answers only what it owes (the check's issues, `user` for your
 * words, `evaluator_check` for a failed evaluator check), and every part it changes, the files of eval/ (`evalChanged`)
 * as `evaluator`, is named by an answer, so it adds nothing no issue asked for.
 */
export function contractRevisionProblems(previous: ContractBody | null, n: number, d: Pick<ContractOut, "contract" | "answers">, owed: readonly string[], evalChanged: readonly string[]): string[] {
  if (!previous) return [];
  const problems = d.answers.filter((a) => !owed.includes(a.issue)).map((a) => `answers: '${a.issue}' is not an issue this version answers (${owed.join(", ") || "none"})`);
  const changed = [...changedParts(previous, d.contract, CONTRACT_PARTS), ...(evalChanged.length ? ["evaluator"] : [])];
  for (const part of unnamedChanges(changed, d.answers)) {
    problems.push(part === "evaluator"
      ? `the files of eval/ changed from v${n} (${evalChanged.join(", ")}), but no answer names evaluator in parts: put them back as v${n} had them, ` +
        "or, when an issue needs the change, name evaluator in that issue's answer"
      : `contract.${part} differs from v${n}, but no answer names it in parts: keep it as v${n} has it, or, when an issue needs the change, name it ` +
        "in that issue's answer");
  }
  return problems;
}

export interface BatchRunOut {
  name: string;
  kind: "baseline" | "idea" | "ablation";
  purpose: string;
  command: string;
  seed: number | null;
  subset: boolean;
  minutes: number | null;
}

/** The engineer's batch against the contract: a pilot on a subset (the idea and a baseline at least), a full batch every run × seed. */
export function batchProblems(runs: readonly BatchRunOut[], c: ContractBody, kind: "pilot" | "full"): string[] {
  const problems: string[] = [];
  if (!runs.length) return ["batch.runs is empty"];
  runs.forEach((r, i) => {
    const at = `batch.runs[${i}]`;
    const req = c.runs.find((x) => x.name === r.name);
    if (!req) problems.push(`${at}.name '${r.name}' is not a run of the contract (${c.runs.map((x) => x.name).join(", ")})`);
    else if (req.kind !== r.kind) problems.push(`${at}.kind is ${r.kind}, but the contract's ${r.name} is a ${req.kind}`);
    if (!r.command.trim()) problems.push(`${at}.command is empty`);
    else if (!r.command.includes("{out}")) problems.push(`${at}.command must write into {out}, the run's output folder`);
    if (r.minutes !== null && !(r.minutes > 0)) problems.push(`${at}.minutes must be positive, or null`);
  });
  if (kind === "pilot") {
    if (runs.some((r) => !r.subset)) problems.push("a pilot runs on a subset: set subset to true for every run");
    if (!runs.some((r) => c.runs.find((x) => x.name === r.name)?.kind === "idea")) problems.push("the pilot needs the idea's own run");
    if (!runs.some((r) => c.runs.find((x) => x.name === r.name)?.kind === "baseline")) problems.push("the pilot needs a baseline run");
  } else {
    if (runs.some((r) => r.subset)) problems.push("the full batch runs on the whole data: set subset to false for every run");
    for (const req of c.runs) {
      const of = runs.filter((r) => r.name === req.name);
      const seeds = new Set(of.map((r) => r.seed));
      if (of.length !== c.seeds || seeds.size !== of.length) problems.push(`the full batch needs ${c.seeds} run(s) of ${req.name}, each with its own seed (it has ${of.length})`);
    }
  }
  return problems;
}

/** A review of a batch: fix and bad rest on a blocking finding whose evidence names a file of the experiment that exists. */
export function runReviewProblems(d: { verdict: RunReview["verdict"]; findings: Array<{ severity: IssueSeverity; evidence: string }> }, blocking: readonly string[],
  exists: (path: string) => boolean): string[] {
  const problems: string[] = [];
  d.findings.forEach((f, i) => {
    const path = f.evidence.trim().split(/\s/)[0]!.replace(/:\d+(-\d+)?$/, "");
    if (!path || !exists(path)) problems.push(`findings[${i}].evidence must start with a file of the experiment that exists (path[:line], relative to its folder); '${path}' is not one`);
  });
  const blockers = d.findings.filter((f) => blocking.includes(f.severity)).length;
  if (d.verdict !== "good" && !blockers) problems.push(`verdict ${d.verdict} needs a finding of a blocking severity (${blocking.join(", ")}) with its evidence`);
  return problems;
}

// ------------------------------------------------------------------ the verdict

const agg = (values: number[], how: ContractBody["aggregate"]): number => {
  if (how === "mean") return values.reduce((a, b) => a + b, 0) / values.length;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

/** Each run name's scored metrics in `runs`, aggregated over its seeds: { idea: { acc: { value, n, sd } } }. */
export function aggregated(c: ContractBody, runs: readonly ExpRun[]): Record<string, Record<string, { value: number; n: number; sd: number }>> {
  const out: Record<string, Record<string, { value: number; n: number; sd: number }>> = {};
  for (const r of c.runs) {
    for (const m of c.metrics) {
      const values = runs.filter((x) => x.name === r.name && x.metrics && typeof x.metrics[m.key] === "number").map((x) => x.metrics![m.key]!);
      if (!values.length) continue;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const sd = values.length > 1 ? Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1)) : 0;
      (out[r.name] ??= {})[m.key] = { value: agg(values, c.aggregate), n: values.length, sd };
    }
  }
  return out;
}

const compare = (a: number, op: RuleClause["op"], b: number): boolean => (op === "<" ? a < b : op === "<=" ? a <= b : op === ">" ? a > b : a >= b);

/**
 * The verdict of the contract's rule on a batch's scored runs: supported when every `supports` clause holds, refuted
 * when every `refutes` clause holds, else inconclusive (both, neither, or a run or a metric missing), with the reasons.
 * A full batch must also have every required run's seeds scored.
 */
export function verdictOf(c: ContractBody, runs: readonly ExpRun[], o: { batch: Batch; pilot: boolean; at: string }): Verdict {
  const values = aggregated(c, runs);
  const reasons: string[] = [];
  if (!o.pilot) {
    for (const r of c.runs) {
      const n = runs.filter((x) => x.name === r.name && x.metrics).length;
      if (n < c.seeds) reasons.push(`${r.name}: ${n} of ${c.seeds} seed(s) scored`);
    }
  }
  const holds = (x: RuleClause): boolean | null => {
    const left = values[x.of]?.[x.metric]?.value;
    const right = x.vs !== null ? values[x.vs]?.[x.metric]?.value : x.value;
    if (left === undefined || right === undefined || right === null) return null;
    return compare(left, x.op, x.vs !== null ? right + (x.margin ?? 0) : right);
  };
  const side = (clauses: RuleClause[]) => clauses.map((x) => ({ x, ok: holds(x) }));
  const sup = side(c.supports);
  const ref = side(c.refutes);
  const missing = [...sup, ...ref].filter((r) => r.ok === null).map((r) => `no score for ${clauseText(r.x)}`);
  reasons.push(...[...new Set(missing)]);
  const supported = sup.every((r) => r.ok === true);
  const refuted = ref.every((r) => r.ok === true);
  let result: VerdictResult = "inconclusive";
  if (!reasons.length) {
    if (supported && !refuted) result = "supported";
    else if (refuted && !supported) result = "refuted";
    else if (supported && refuted) reasons.push("both the supports and the refutes rule hold");
    else reasons.push(`neither rule holds (${[...sup, ...ref].filter((r) => r.ok === false).map((r) => clauseText(r.x)).join("; ")} fails)`);
  }
  if (result !== "inconclusive") {
    const used = result === "supported" ? sup : ref;
    reasons.push(...used.map((r) => `${clauseText(r.x)}: holds (${values[r.x.of]![r.x.metric]!.value.toPrecision(4)} vs ${r.x.vs ? values[r.x.vs]![r.x.metric]!.value.toPrecision(4) : r.x.value})`));
  }
  return { result, reasons, pilot: o.pilot, batch: o.batch.id, at: o.at };
}

/** What the evaluator check must show: the sample yields every metric; the wrong output does not satisfy `supports`. */
export function evalCheckProblems(c: ContractBody, sample: Record<string, number> | null, wrong: Record<string, number> | null): string[] {
  const problems: string[] = [];
  if (!sample) problems.push("the evaluator gave no metrics on the sample output");
  else {
    const missing = c.metrics.filter((m) => typeof sample[m.key] !== "number").map((m) => m.key);
    if (missing.length) problems.push(`the evaluator's metrics on the sample lack ${missing.join(", ")}`);
  }
  if (!wrong) problems.push("the evaluator gave no metrics on the wrong output");
  else {
    // The wrong output stands for every run: if the supports rule holds when every run scores like it, the rule passes
    // rubbish. Only `supports` counts (equal scores make a relative refutes rule hold too, which would hide it).
    const values = aggregated(c, c.runs.map((r) => ({ name: r.name, metrics: wrong }) as unknown as ExpRun));
    const holds = (x: RuleClause): boolean => {
      const left = values[x.of]?.[x.metric]?.value;
      const right = x.vs !== null ? values[x.vs]?.[x.metric]?.value : x.value;
      return left !== undefined && right !== undefined && right !== null && compare(left, x.op, x.vs !== null ? right + (x.margin ?? 0) : right);
    };
    if (c.supports.length && c.supports.every(holds)) problems.push("the wrong output satisfies the supports rule: the rule or the evaluator lets a wrong result through");
  }
  return problems;
}

// ------------------------------------------------------------------ the turns' answers (their schemas: research_contract…)

export type ContractOut = { contract: ContractBody; answers: RevisionOut[]; note: string | null };
export type ContractCheckOut = { verdict: "pass" | "revise"; issues: Array<ReviewIssueOut<IssueSeverity> & { kind: "rule" | "metric" | "evaluator" | "runs" | "other" }> };
export type EnvironmentOut = { files: string[]; check: string; install: string };
export type EngineerOut = {
  summary: string; files: string[]; environment: EnvironmentOut | null; batch: { runs: BatchRunOut[] }; answers: Array<{ finding: string; answer: string }>; note: string | null;
};
export type RunReviewOut = { verdict: RunReview["verdict"]; findings: Array<{ key: string; severity: IssueSeverity; issue: string; evidence: string }>; note: string | null };

/** The PI answers every issue of the check it follows. */
export function answersProblems(answers: ReadonlyArray<{ issue?: string; finding?: string }>, owed: readonly string[], what: string): string[] {
  const given = new Set(answers.map((a) => a.issue ?? a.finding));
  const missing = owed.filter((id) => !given.has(id));
  return missing.length ? [`answers must answer every ${what} of the last review: ${missing.join(", ")} has no answer`] : [];
}

/**
 * What is wrong with an engineer's environment: it names its files (each one there, inside code/), and gives both
 * commands. `exists` says whether a path relative to the experiment's folder is there.
 */
export function environmentProblems(env: EnvironmentOut | null, exists: (path: string) => boolean): string[] {
  if (!env) return [];
  const problems: string[] = [];
  const files = env.files.map((f) => f.trim().replace(/\\/g, "/")).filter(Boolean);
  if (!files.length) problems.push("environment.files is empty: name the files that list what the code needs (code/requirements.txt), or give environment null when it needs nothing");
  for (const f of files) {
    if (!f.startsWith("code/") || f.split("/").includes("..")) problems.push(`environment.files: ${f} must be a path from your folder into code/ (code/requirements.txt)`);
    else if (!exists(f)) problems.push(`environment.files: ${f} does not exist; write it first`);
  }
  if (!env.check.trim()) problems.push("environment.check is empty: give a command, run in code/, that exits 0 only when everything the runs need is there");
  if (!env.install.trim()) problems.push("environment.install is empty: give a command, run in code/, that installs what is missing");
  return problems;
}

/** A batch's runs (its commands, or its evaluator runs), without its environment's steps. */
export const batchRuns = (s: Pick<ResearchState, "runs">, id: string): ExpRun[] => s.runs.filter((r) => r.batch === id && r.kind !== "env");

/** How an older run worded an experiment that ended at the fix limit (it also gave it an inconclusive verdict). */
const FIX_LIMIT = /^the (pilot|full batch) still needed a fix after \d+ round/;

/**
 * Where an experiment stopped because the critic still asked for a fix at its last allowed round: its pilot, or its full
 * batch's audit (null: it did not). An older run's experiment has no `fixStopped`: the reason it ended says it.
 */
export function stoppedAtFixes(e: Pick<Experiment, "step" | "fixStopped" | "ended">): "pilot" | "audit" | null {
  if (e.step !== "done") return null;
  if (e.fixStopped) return e.fixStopped;
  const m = FIX_LIMIT.exec(e.ended ?? "");
  return m ? (m[1] === "pilot" ? "pilot" : "audit") : null;
}
