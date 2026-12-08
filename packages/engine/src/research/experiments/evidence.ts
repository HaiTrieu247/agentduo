// The evidence for the brief at the end of phase 2 (2026-12-07-agentduo-research-develop-confirm-design.md, "Is there
// enough evidence to answer the brief?"), pure: what agentduo refuses in the PI's entries (checked against the ledgers),
// agentduo's result for an answered one, what it refuses in the critic's check, the key that keeps a missing measurement
// from being queued twice, and the text the gate, the advisor, EXPERIMENTS.md and the paper show. stage.ts drives it.
import type { BriefComparison, EvidenceEntry, EvidenceVersion, Experiment, Followup, MissingItem } from "../model.js";
import { isCore, testSeeds } from "./develop.js";

export interface EvidenceOut {
  entries: Array<Omit<EvidenceEntry, "result">>;
  answers: Array<{ issue: string; answer: string }>;
  note: string | null;
}

export interface EvidenceCheckOut {
  verdict: "agree" | "revise";
  issues: Array<{ key: string; comparison: string; severity: "critical" | "high" | "medium" | "low"; issue: string; evidence: string }>;
  note: string | null;
}

/** A missing measurement's identity: the same run, metric and seeds of the same experiment are one piece of work. */
export const itemKey = (x: Pick<MissingItem, "experiment" | "run" | "metric" | "seeds">): string =>
  `${x.experiment}:${x.run}:${x.metric}:${[...x.seeds].sort((a, b) => a - b).join(",")}`;

/** The contract an experiment's verdict was taken under: its method's protocol version, else its frozen one. */
export function verdictContract(e: Experiment) {
  const v = e.method?.contract ?? e.frozen?.version;
  return v ? e.contracts[v - 1] ?? null : null;
}

/** agentduo's result of an answered entry: the verdicts of the experiments it names ("I1 supported"). */
export function entryResult(entry: Pick<EvidenceEntry, "status" | "experiments">, experiments: readonly Experiment[]): string | null {
  if (entry.status !== "answered") return null;
  return entry.experiments.map((id) => `${id} ${experiments.find((e) => e.idea === id)?.verdict?.result ?? "no verdict"}`).join(", ");
}

/**
 * What is wrong with the PI's evidence: one entry per comparison asked (`asked`), each in its status's shape. An
 * answered one names experiments with a verdict and rests on runs its verdict rests on (`verdictRuns`); a missing
 * measurement names a core run, a metric and test seeds of the experiment's protocol, and work not already done
 * (`followups`); every issue of the critic's that is owed gets an answer.
 */
export function answerProblems(d: EvidenceOut, o: {
  asked: readonly string[]; experiments: readonly Experiment[]; verdictRuns: (e: Experiment) => readonly string[];
  followups: readonly Followup[]; owed: readonly string[];
}): string[] {
  const problems: string[] = [];
  const given = d.entries.map((x) => x.comparison.trim());
  for (const q of o.asked) if (!given.includes(q)) problems.push(`entries has no entry for ${q}: assess ${o.asked.join(", ")}`);
  const done = new Map<string, Followup>();
  for (const f of o.followups) for (const x of f.items) done.set(itemKey(x), f);
  d.entries.forEach((x, i) => {
    const at = `entries[${i}] (${x.comparison})`;
    const q = x.comparison.trim();
    if (!o.asked.includes(q)) problems.push(`${at}: ${q} is not a comparison to assess now (${o.asked.join(", ")})`);
    else if (given.indexOf(q) !== i) problems.push(`${at}: ${q} is given twice`);
    if (!x.text.trim()) problems.push(`${at}.text is empty`);
    const unknown = x.experiments.filter((id) => !o.experiments.some((e) => e.idea === id));
    if (unknown.length) problems.push(`${at}.experiments names ${unknown.join(", ")}, not an experiment of this run (${o.experiments.map((e) => e.idea).join(", ")})`);
    if (x.status !== "missing" && x.missing.length) problems.push(`${at}.missing must be empty unless the status is missing`);
    if (x.status !== "answered" && x.runs.length) problems.push(`${at}.runs must be empty unless the status is answered`);
    if (x.status === "answered") {
      const named = o.experiments.filter((e) => x.experiments.includes(e.idea));
      if (!named.length) problems.push(`${at}: an answered comparison names the experiments that answer it`);
      for (const e of named) if (!e.verdict) problems.push(`${at}: ${e.idea} has no verdict, so it answers nothing: mark the comparison open or missing`);
      if (!x.runs.length) problems.push(`${at}.runs is empty: an answered comparison rests on core test runs of its experiments' confirmation`);
      const allowed = new Set(named.flatMap((e) => o.verdictRuns(e)));
      const wrong = x.runs.filter((r) => !allowed.has(r.trim()));
      if (wrong.length) {
        problems.push(`${at}.runs names ${wrong.join(", ")}, not a core run the verdict of ${named.map((e) => e.idea).join(", ") || "its experiments"} rests on ` +
          `(${[...allowed].join(", ") || "none"}): dev, extended and earlier runs settle no comparison`);
      }
    } else if (x.status === "missing") {
      if (!x.missing.length) problems.push(`${at}.missing is empty: name each measurement missing (run, seeds, metric)`);
      x.missing.forEach((m, j) => {
        const mat = `${at}.missing[${j}]`;
        const e = o.experiments.find((y) => y.idea === m.experiment.trim());
        const c = e ? verdictContract(e) : null;
        if (!e) return void problems.push(`${mat}.experiment '${m.experiment}' is not an experiment of this run`);
        if (!e.flow || !c || !e.verdict?.batch || e.ended) {
          return void problems.push(`${mat}: ${e.idea} has no sound confirmation to complete${e.ended ? ` (${e.ended})` : ""}: mark the comparison open, saying what stays unanswered`);
        }
        if (!c.runs.some((r) => r.name === m.run && isCore(r))) problems.push(`${mat}.run '${m.run}' is not a core run of ${e.idea}'s protocol (${c.runs.filter(isCore).map((r) => r.name).join(", ")})`);
        if (!c.metrics.some((k) => k.key === m.metric)) problems.push(`${mat}.metric '${m.metric}' is not a metric of ${e.idea}'s protocol (${c.metrics.map((k) => k.key).join(", ")})`);
        const seeds = testSeeds(c);
        if (!m.seeds.length || m.seeds.some((s) => !seeds.includes(s))) problems.push(`${mat}.seeds must be test seeds of the protocol (${seeds.join(", ")})`);
        if (!m.why.trim()) problems.push(`${mat}.why is empty`);
        const f = done.get(itemKey({ ...m, experiment: e.idea }));
        if (f?.state === "filled") problems.push(`${mat}: ${f.id} measured it (${f.outcome}): assess ${q} with its values`);
        else if (f?.state === "closed") problems.push(`${mat}: ${f.id} tried and was closed (${f.outcome}): mark ${q} open, saying what stays unanswered`);
      });
    }
  });
  const answered = new Set(d.answers.map((a) => a.issue.trim()));
  const unanswered = o.owed.filter((id) => !answered.has(id));
  if (unanswered.length) problems.push(`answers must answer every blocking issue of the critic's check: ${unanswered.join(", ")} has no answer`);
  return problems;
}

/** What is wrong with the critic's check: issues on the comparisons it was shown, with evidence; revise needs a blocking one. */
export function evidenceCheckProblems(d: EvidenceCheckOut, shown: readonly string[], blocking: readonly string[]): string[] {
  const problems: string[] = [];
  d.issues.forEach((x, i) => {
    if (!shown.includes(x.comparison.trim())) problems.push(`issues[${i}].comparison '${x.comparison}' is not one you were shown (${shown.join(", ")})`);
    if (!x.issue.trim()) problems.push(`issues[${i}].issue is empty`);
    if (!x.evidence.trim()) problems.push(`issues[${i}].evidence is empty: name the run or file that shows it`);
  });
  if (d.verdict === "revise" && !d.issues.some((x) => blocking.includes(x.severity))) problems.push(`verdict revise needs an issue of severity ${blocking.join(" or ")}`);
  return problems;
}

/** One comparison's state in a line or two, for the gate, the advisor, EXPERIMENTS.md and the paper. */
export function entryText(x: EvidenceEntry, q: BriefComparison | undefined, followups: readonly Followup[]): string {
  const head = `${x.comparison}${q ? ` (${q.question})` : ""}: ${x.status}${x.result ? `: ${x.result}` : ""}${x.runs.length ? `; runs ${x.runs.join(", ")}` : ""}`;
  const missing = x.missing.map((m) => {
    const f = followups.find((y) => y.items.some((z) => itemKey(z) === itemKey(m)));
    return `  - missing: ${m.experiment} ${m.run}, seed(s) ${m.seeds.join(", ")}: ${m.metric}${f ? ` (${f.id}, ${f.state}${f.outcome ? `: ${f.outcome}` : ""})` : ""}`;
  });
  return [`- ${head}`, `  ${x.text.trim()}`, ...missing].join("\n");
}

/** The latest evidence, every comparison, with the critic's check of it. */
export function evidenceText(v: EvidenceVersion, comparisons: readonly BriefComparison[], followups: readonly Followup[]): string {
  const check = v.check
    ? `Checked by ${v.check.by}: ${v.check.verdict}${v.check.issues.length ? `\n${v.check.issues.map((x) => `- ${x.id} [${x.severity}] ${x.comparison}: ${x.issue} (${x.evidence})`).join("\n")}` : ""}`
    : "Not checked yet.";
  return [`Evidence v${v.version}, by ${v.by}:`, ...v.entries.map((x) => entryText(x, comparisons.find((q) => q.id === x.comparison), followups)), check].join("\n");
}

/** A comparison of the brief as a paper on `ideas` can give it: answered by those experiments, or open (and why). */
export interface PaperComparison {
  id: string;
  question: string;
  status: "answered" | "open";
  experiments: string[];
  runs: string[];
  result: string | null;
  text: string;
}

/**
 * The brief's comparisons for a paper on the chosen experiments, from the latest evidence: answered when every
 * experiment its answer rests on is chosen; open otherwise (missing, open, or resting on an experiment left out).
 */
export function paperComparisons(s: { evidence?: EvidenceVersion[]; followups?: Followup[]; experiments?: Experiment[] }, comparisons: readonly BriefComparison[], ideas: readonly string[]): PaperComparison[] {
  const last = s.evidence?.at(-1);
  if (!last) return [];
  // An answer resting on an exploratory verdict (test information informed what ran on the same held-out data, as a
  // correction after the results were seen) leaves the independent comparison unanswered.
  const exploratory = (i: string) => s.experiments?.find((e) => e.idea === i)?.verdict?.exploratory;
  return comparisons.map((q) => {
    const x = last.entries.find((y) => y.comparison === q.id);
    const base = { id: q.id, question: q.question, experiments: x?.experiments ?? [], runs: x?.runs ?? [], result: x?.result ?? null };
    const seen = x?.experiments.filter((i) => exploratory(i)) ?? [];
    if (x?.status === "answered" && !seen.length && x.experiments.every((i) => ideas.includes(i))) return { ...base, status: "answered" as const, text: x.text };
    const left = x?.experiments.filter((i) => !ideas.includes(i)) ?? [];
    const why = !x ? "no experiment answered it"
      : x.status === "answered" && seen.length ? `${seen.join(", ")}'s verdict is exploratory (${seen.map((i) => exploratory(i)).join("; ")}): the independent comparison stays unanswered`
      : x.status === "answered" ? `the experiments that answer it (${left.join(", ")}) are left out of this paper`
      : x.status === "missing" ? `a measurement it needs is missing (${x.missing.map((m) => `${m.experiment} ${m.run} ${m.metric}`).join("; ")}${(s.followups ?? []).filter((f) => f.items.some((i) => x.missing.some((m) => itemKey(m) === itemKey(i)))).map((f) => `; ${f.id} ${f.state}${f.outcome ? `: ${f.outcome}` : ""}`).join("")})`
      : x.text;
    return { ...base, status: "open" as const, result: null, text: why };
  });
}
