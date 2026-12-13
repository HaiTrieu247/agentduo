// What phase 2 shows (pure): the run setup and a batch as the user approves them, a contract as a prompt shows it,
// EXPERIMENTS.md (from the run ledger), the phase's last answer and its numbers for REPORT.md. agentduo's words only.
import type { Batch, ContractBody, Experiment, ExpRun, ResearchState, RunSetup } from "../model.js";
import { aggregated, batchRuns, clauseText, stoppedAtFixes } from "./contract.js";
import { coreContract, verdictRuns } from "./develop.js";
import { evidenceText, verdictContract } from "./evidence.js";
import { planIdea } from "../state.js";

const PLACE = { local: "this machine", elsewhere: "elsewhere", remote: "the server" } as const;
const posix = (p: string): string => p.replace(/\\/g, "/");
const cell = (text: string | number | null | undefined): string => String(text ?? "—").replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|");
const num = (v: number): string => (Number.isInteger(v) ? String(v) : v.toPrecision(4));

/** Whether an experiment's batch runs on this machine by the setup (its evaluator checks and the scoring always do). */
export const runsHere = (u: RunSetup): boolean => u.ideas.some((x) => x.pilot === "local" || x.full === "local");

/** What a run on this machine is held to: stopped after the setup's minutes, or never. */
export const stopsText = (u: RunSetup | null): string => (u?.max_run_minutes == null ? (u ? "is not stopped (no limit)" : "stops after its limit") : `stops after ${u.max_run_minutes} min`);

/** This machine's line of a setup: its hardware, or that no experiment's run is on it; the environment. */
export const localLine = (u: RunSetup): string =>
  `This machine: ${u.local.hardware?.trim() || "no experiment's run (only the evaluator checks and the scoring run here)"}; environment: ${u.local.environment}${u.local.notes ? ` (${u.local.notes})` : ""}.`;

export function setupText(u: RunSetup, s: ResearchState): string {
  const plan = (idea: string) => s.plans.find((p) => p.idea === idea);
  return [
    `## Run setup v${u.version}`,
    localLine(u),
    u.elsewhere.kind === "none" ? "Elsewhere: nowhere (every batch runs on this machine)." : `Elsewhere: ${u.elsewhere.kind}${u.elsewhere.hardware ? `, ${u.elsewhere.hardware}` : ""}${u.elsewhere.how ? `: ${u.elsewhere.how}` : ""}.`,
    u.remote ? `The server: ${u.remote.host}, in ${u.remote.dir}${u.remote.setup ? `; each run starts with \`${u.remote.setup}\`` : ""}` +
      `${u.parallel ? `; ${u.parallel} run(s) at once there` : ""}. agentduo copies the experiments ` +
      "folder there over SSH, runs each command in its experiment's code/ folder, and brings each run's folder back to score it here." : "",
    // The list ends with a blank line, so the lines after it are not read as part of its last item (the chat draws this
    // text as Markdown).
    ["Per idea:", ...u.ideas.map((x) => {
      const p = plan(x.idea);
      const compute = p?.frozen ? p.versions[p.frozen.version - 1]?.compute : null;
      return `- ${x.idea}: the pilot on ${PLACE[x.pilot]}, the full batch on ${PLACE[x.full]}; code as ${x.form}${compute ? `; the plan's compute: ${compute}` : ""}`;
    })].join("\n") + "\n",
    u.ideas.some((x) => x.pilot === "elsewhere" || x.full === "elsewhere")
      ? `Hand-over of batches run ${awayText(u)}: ${u.handover === "together" ? "together (every experiment's pilots at once, then every full batch, with one runbook of every command)" : "each on its own, as soon as it is ready"}.`
      : "",
    `Data: ${u.data}`,
    runsHere(u) ? `Each run on this machine ${stopsText(u)}${u.max_compute_hours !== null ? `; at most ${u.max_compute_hours} hour(s) of runs here in all` : ""}.` : `An evaluator check here ${stopsText(u)}.`,
    u.notes ? `Notes: ${u.notes}` : "",
  ].filter(Boolean).join("\n");
}

export function contractText(c: ContractBody): string {
  const list = <T>(title: string, xs: readonly T[] | undefined, line: (x: T) => string) => (xs?.length ? `${title}:\n${xs.map((x) => `- ${line(x)}`).join("\n")}` : "");
  return [
    `Metrics:\n${c.metrics.map((m) => `- ${m.key} (${m.better} is better): ${m.description}${m.reference ? ` [reference: ${m.reference}]` : ""}`).join("\n")}`,
    `Required runs:\n${c.runs.map((r) => `- ${r.name} (${r.kind}${r.tier ? `, ${r.tier}` : ""}${r.kind !== "idea" && r.per_seed === false ? ", once: its result does not depend on the seed" : ""}` +
      `${r.alone ? ", alone: nothing else runs beside it" : ""}${r.evidence === true ? ", evidence layer: fetched and built after development" : ""}): ${r.purpose}`).join("\n")}`,
    list("The brief's comparisons it settles", c.comparisons, (x) => `${x.brief}: ${x.runs.join(", ")} on ${x.metrics.join(", ")}: ${x.how}`),
    list("Datasets", c.datasets, (d) => `${d.name}: ${d.source}, version ${d.version}, ${d.license}; needs ${d.needs}; dev ${d.dev.join(", ")}; test ${d.test.join(", ")}`),
    list("Baselines' implementations", c.baselines, (b) => `${b.run}: ${b.source} ${b.version}${b.reproduces ? `; reproduces ${b.reproduces}` : ""}`),
    c.primary ? `Development follows ${c.primary.metric} (${c.primary.across}); the smallest meaningful gain: ${c.primary.min_gain}.` : "",
    list("Constraints (on dev and test)", c.constraints, clauseText),
    c.dev_seeds?.length ? `Dev seeds: ${c.dev_seeds.join(", ")}${c.check_seeds?.length ? `; check seeds: ${c.check_seeds.join(", ")}` : ""}.` : "",
    c.tuning ? `Tuning: ${c.tuning}` : "",
    `Seeds: ${c.seeds} per run${c.dev_seeds?.length ? " on test" : ""}, aggregated by the ${c.aggregate}.`,
    `Supported when all hold:\n${c.supports.map((x) => `- ${clauseText(x)}`).join("\n")}`,
    `Refuted when all hold:\n${c.refutes.map((x) => `- ${clauseText(x)}`).join("\n")}`,
    `Evaluator: \`${c.eval.command}\` (in eval/; sample output eval/${c.eval.sample}, wrong output eval/${c.eval.wrong})`,
    c.notes ? `Notes: ${c.notes}` : "",
  ].filter(Boolean).join("\n");
}

const runLabel = (r: ExpRun): string => `${r.id} ${r.name}${r.seed !== null ? ` seed ${r.seed}` : ""}${r.subset ? " (subset)" : ""}`;

/** A batch's runs as the approval lists them: what each is for, and its command exactly as it would run. */
export function batchLines(runs: readonly ExpRun[]): string {
  return runs.map((r) => `- ${runLabel(r)}${r.minutes ? `, about ${r.minutes} min` : ""}: ${r.purpose.replace(/\s*\n\s*/g, " ").trim()}\n  \`${r.command}\``).join("\n");
}

/** Where a setup's elsewhere is, as a place: "on the server". */
export const awayText = (u: RunSetup | null): string => (u && u.elsewhere.kind !== "none" ? `on the ${u.elsewhere.kind}` : "elsewhere");

/**
 * A batch's environment as its approval shows it, before its runs (empty when it has none): what its code needs, and
 * the steps agentduo runs first on the machine it runs on, or the runbook's (`away`).
 */
export function envLines(b: Batch, away = false): string {
  if (!b.env) return "";
  const steps = away ? "run_all.sh runs first" : "agentduo runs first, there";
  return `Its environment (what the code needs: ${b.env.files.join(", ")}), which ${steps}, in code/: \`${b.env.check}\`; if that fails, \`${b.env.install}\`, ` +
    "then the check again. Its runs start only once the check passes.\n";
}

export function batchText(b: Batch, runs: readonly ExpRun[], cwd: string): string {
  const what = b.kind === "eval" ? "the evaluator check" : `the ${b.kind} batch`;
  return [`## ${b.id}: ${b.idea}, ${what}`, `Proposed by ${b.by}. Each command runs in ${posix(cwd)}:`, envLines(b).trimEnd(), batchLines(runs)].filter(Boolean).join("\n");
}

const stateWord = (r: ExpRun): string => {
  if (r.state === "done") return r.exit === null ? "brought back" : `exit ${r.exit}`;
  if (r.state === "failed") return `failed${r.exit !== null ? ` (exit ${r.exit})` : ""}${r.error ? `: ${r.error}` : ""}`;
  if (r.state === "timed_out") return "stopped at its time limit";
  return r.state;
};

const metricsText = (r: ExpRun): string => (r.metrics ? Object.entries(r.metrics).map(([k, v]) => `${k} ${num(v)}`).join(", ") : r.scoreError ? `not scored: ${r.scoreError}` : "—");

const resultWord = (e: Experiment): string =>
  (e.verdict ? `${e.verdict.result}${e.verdict.pilot ? " (on the pilot)" : ""}${e.verdict.exploratory ? " (exploratory)" : ""}` : e.ended ? `no verdict (${e.ended})` : "running");

/**
 * What a simulated review did to an experiment: added it (I1-RC5, its parent's verdict left as it was), or reopened it
 * to correct its code (each time, the verdict, method and protocol it had, kept on record); and why its verdict is
 * exploratory.
 */
export function reviewLines(e: Experiment): string[] {
  const out: string[] = [];
  if (e.review) {
    out.push(`Added after the simulated review (${e.review.work}, for ${e.review.feedback.join(", ")}): ${e.review.comparison}, for the claim: ${e.review.claim}. ` +
      `It follows ${e.review.parent}'s plan; ${e.review.parent}'s own verdict stays as it was.`);
  }
  for (const r of e.reopens ?? []) {
    const before = r.verdict ? `${r.verdict.result} (${r.verdict.batch ?? "no batch"})` : `no verdict${r.ended ? ` (${r.ended})` : ""}`;
    out.push(`Reopened after the simulated review (${r.work}, for ${r.feedback.join(", ")}) to correct its code; before: ${before}` +
      `${r.method ? `, method ${r.method.version}` : ""}${r.contract ? `, protocol v${r.contract}` : ""}, kept on record.`);
  }
  if (e.verdict?.exploratory) out.push(`Exploratory: ${e.verdict.exploratory}.`);
  return out;
}

/** EXPERIMENTS.md: every experiment, its contract, batches and runs, and agentduo's verdict with its reasons. */
export function experimentsDoc(s: ResearchState): string {
  const out = ["# Experiments", "", "_agentduo's record of every batch and run; the verdicts are agentduo's, computed by each contract's rule._", ""];
  for (const e of s.experiments) {
    const idea = s.ideas.find((i) => i.id === planIdea(e));
    const c = e.frozen ? e.contracts[e.frozen.version - 1] : e.contracts.at(-1);
    out.push(`## ${e.idea}${idea ? ` · ${idea.title}` : ""}`, "", `**Verdict:** ${resultWord(e)}`, "");
    if (e.verdict) out.push(...e.verdict.reasons.map((r) => `- ${r}`), "");
    if (reviewLines(e).length) out.push(...reviewLines(e), "");
    out.push(`Folder: ${posix(e.dir)} (code/, eval/, runs/). Engineer: ${e.engineer}.`);
    if (e.frozen) out.push(`Contract v${e.frozen.version}, frozen ${e.frozen.at.slice(0, 16).replace("T", " ")} UTC (digest ${e.frozen.digest}; evaluator ${e.frozen.evalDigest}).`);
    if (e.flow) {
      out.push(`Development: ${e.rounds?.length ?? 0} round(s), every one in [DEVELOPMENT.md](experiments/${e.idea}/DEVELOPMENT.md)` +
        `${e.method ? `; the method confirmed: ${e.method.version} (round ${e.method.round}, protocol v${e.method.contract})` : ""}. Looks at test: ${e.testLooks ?? 0}.`);
      if (e.verdicts?.length) out.push(`Verdicts before the latest: ${e.verdicts.map((v) => `${v.result} (${v.batch}${v.fills?.length ? ` + ${v.fills.map((f) => f.batch).join(", ")}` : ""})`).join(", ")}.`);
      if (e.verdict?.fills?.length) out.push(`Its verdict rests on ${e.verdict.batch}, filled by ${e.verdict.fills.map((f) => `${f.batch} (${f.metrics.join(", ")})`).join(", ")}.`);
      if (e.missing?.length) out.push(`Measurements missing: ${e.missing.map((x) => `${x.run} seed ${x.seed}: ${x.metric}`).join("; ")}.`);
      if (e.extendedNote) out.push(`Its extended runs give no values: ${e.extendedNote}.`);
    }
    out.push("");
    if (c) out.push("### Contract", "", contractText(c), "");
    if (e.checks.length) out.push("### Contract checks", "", ...e.checks.map((k) => `- v${k.version} by ${k.by}${k.sameCli ? " (same CLI)" : ""}: ${k.verdict}${k.issues.length ? `: ${k.issues.map((x) => `${x.id} [${x.severity}] ${x.issue}`).join("; ")}` : ""}`), "");
    if (e.reviews.length) out.push("### Reviews", "", ...e.reviews.map((r) => `- ${r.kind} of ${r.batch} by ${r.by}${r.sameCli ? " (same CLI)" : ""}: ${r.verdict}` +
      `${r.findings.length ? `: ${r.findings.map((f) => `${f.id} [${f.severity}] ${f.issue} (${f.evidence})`).join("; ")}` : ""}`), "");
    for (const b of s.batches.filter((x) => x.idea === e.idea)) {
      const runs = batchRuns(s, b.id);
      const steps = (b.env?.runs ?? []).map((id) => s.runs.find((r) => r.id === id)).filter((r): r is ExpRun => !!r);
      out.push(`### ${b.id}: ${b.kind === "eval" ? "the evaluator check" : `${b.kind} batch`} (${b.decision === null ? "not decided" : b.decision === "skip" ? "skipped" : `run ${PLACE[b.decision]}`})`, "",
        ...(b.env ? [`Environment: ${b.env.files.join(", ")}; check \`${cell(b.env.check)}\`, install \`${cell(b.env.install)}\`` +
          `${steps.length ? `; ${steps.map((r) => `${r.id} ${r.name.replace(/^environment /, "")}: ${stateWord(r)}`).join(", ")}` : ""}.`, ""] : []),
        "| Run | Name | Seed | Where | State | Took | Metrics | Command |", "|---|---|---|---|---|---|---|---|",
        ...runs.map((r) => `| ${r.id} | ${cell(r.name)} | ${r.seed ?? "—"} | ${r.where ?? "—"} | ${cell(stateWord(r))} | ${r.startedAt && r.endedAt && r.where === "local" ? `${Math.round((Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 1000)} s` : "—"} | ${cell(metricsText(r))} | \`${cell(r.command)}\` |`), "");
    }
    if (c && e.verdict?.batch) {
      const values = aggregated(e.flow ? coreContract(c) : c, verdictRuns(e.verdict, (id) => batchRuns(s, id)));
      const rows = Object.entries(values).flatMap(([run, ms]) => Object.entries(ms).map(([m, v]) => `| ${cell(run)} | ${cell(m)} | ${num(v.value)} | ${num(v.sd)} | ${v.n} |`));
      if (rows.length) out.push(`### Aggregated (${c.aggregate} over seeds, ${e.verdict.batch})`, "", "| Run | Metric | Value | SD | n |", "|---|---|---|---|---|", ...rows, "");
    }
  }
  if (s.deviations.length) out.push("## Deviations you granted", "", ...s.deviations.map((d) => `- ${d.id} (${d.idea}): ${d.text}`), "");
  if (s.exposures?.length) out.push("## Test information that reached development", "", ...s.exposures.map((x) => `- ${x.id} (${x.idea}, ${x.by}): ${x.what}`), "");
  if (s.followups?.length) out.push("## Follow-ups", "", ...s.followups.map((f) => `- ${f.id} (${f.idea}, from evidence v${f.evidence}): ${f.items.map((x) => `${x.run}, seed(s) ${x.seeds.join(", ")}: ${x.metric}`).join("; ")} — ${f.state}${f.outcome ? `: ${f.outcome}` : ""}`), "");
  const ev = s.evidence?.at(-1);
  const qs = s.briefs.find((b) => b.version === s.approvedBrief)?.comparisons ?? [];
  if (ev) out.push("## The evidence for the brief", "", evidenceText(ev, qs, s.followups ?? []), "");
  return `${out.join("\n").trimEnd()}\n`;
}

/**
 * What agentduo adds below the advisor's words at the phase's end: each experiment's verdict as agentduo computed it, and
 * where the record is.
 */
export function experimentsFacts(s: ResearchState): string {
  const dir = posix(s.written?.dir ?? "");
  const lines = s.experiments.map((e) => `- ${e.idea}: ${resultWord(e)}${e.verdict?.reasons.length ? ` — ${e.verdict.reasons[0]}` : ""}`);
  const local = s.runs.filter((r) => r.where === "local").length;
  return [
    `agentduo's verdicts, from each contract's rule on the runs' own metrics:\n${lines.join("\n")}`,
    s.evidence?.length ? `The brief's comparisons, as the PI answered them${s.evidence.at(-1)!.check ? ` and ${s.evidence.at(-1)!.check!.by} checked them` : ""}:\n` +
      s.evidence.at(-1)!.entries.map((x) => `- ${x.comparison}: ${x.status}${x.result ? ` (${x.result})` : ""}`).join("\n") : "",
    `${s.runs.length} run(s) in all, ${local} on this machine (${(s.compute.sec / 3600).toFixed(1)} h). Every batch, command and number is in ` +
      `[EXPERIMENTS.md](${dir}/EXPERIMENTS.md); the code and the runs' logs are in [${dir}/experiments](${dir}/experiments).`,
    s.experiments.some((e) => e.contested && !e.frozen)
      ? "A contract the checks did not pass ended its experiment without a verdict: `/research continue` asks again whether the PI should revise it " +
        "(one more version, or until the checks agree)."
      : "",
    s.experiments.some((e) => stoppedAtFixes(e))
      ? "An experiment the critic still sent back at its fix limit ended without a verdict: `/research continue` asks again whether its engineer goes on " +
        "fixing it (one more round, or until the critic agrees)."
      : "",
  ].filter(Boolean).join("\n\n");
}

/** The phase's last answer when the advisor's turn failed: agentduo's words alone. */
export const experimentsAnswer = (s: ResearchState): string => `The experiments are done.\n\n${experimentsFacts(s)}`;

/** What the advisor is told at the phase's end: each experiment's hypothesis, verdict with every reason, and its aggregated numbers. */
/** The latest evidence for the brief's comparisons (the advisor shows it at the gate to the paper), or "" without one. */
export function evidenceSection(s: ResearchState): string {
  const ev = s.evidence?.at(-1);
  if (!ev) return "";
  const qs = s.briefs.find((b) => b.version === s.approvedBrief)?.comparisons ?? [];
  return `## The evidence for the brief's comparisons (show it at the gate: the experiments the user chooses decide which the paper answers)\n` +
    evidenceText(ev, qs, s.followups ?? []);
}

export function verdictsSection(s: ResearchState): string {
  return ["## The experiments' verdicts (agentduo's)", ...s.experiments.map((e) => {
    const idea = s.ideas.find((i) => i.id === planIdea(e));
    const c = verdictContract(e);
    const values = c && e.verdict?.batch ? aggregated(e.flow ? coreContract(c) : c, verdictRuns(e.verdict, (id) => batchRuns(s, id))) : {};
    const rows = Object.entries(values).flatMap(([run, ms]) => Object.entries(ms).map(([m, v]) => `- ${run}, ${m}: ${num(v.value)} (SD ${num(v.sd)}, n ${v.n})`));
    return [
      `### ${e.idea}${idea ? ` · ${idea.title}` : ""}`,
      idea ? `Hypothesis: ${idea.hypothesis}` : "",
      `Verdict: ${resultWord(e)}`,
      ...(e.verdict?.reasons ?? []).map((r) => `- ${r}`),
      ...reviewLines(e),
      c ? `Metrics: ${c.metrics.map((m) => `${m.key} (${m.better} is better)`).join(", ")}` : "",
      rows.length ? `Aggregated (${c!.aggregate} over seeds, ${e.verdict!.batch}${e.verdict!.fills?.length ? ` filled by ${e.verdict!.fills.map((f) => f.batch).join(", ")}` : ""}):\n${rows.join("\n")}` : "",
      e.method ? `The method confirmed: ${e.method.version} (development round ${e.method.round}); looks at test: ${e.testLooks ?? 0}` : "",
      e.extendedNote ? `Its extended runs give no values: ${e.extendedNote}` : "",
    ].filter(Boolean).join("\n");
  }), evidenceSection(s)].filter(Boolean).join("\n\n");
}

/** agentduo's numbers of phase 2, for REPORT.md. */
export function experimentNumbers(s: ResearchState): string {
  if (!s.experiments.length) return "";
  const n = (state: ExpRun["state"]) => s.runs.filter((r) => r.state === state).length;
  return [
    "### Experiments",
    ["| Idea | Verdict | Contract versions | Fix rounds | Batches | Runs |", "|---|---|---|---|---|---|", ...s.experiments.map((e) =>
      `| ${e.idea} | ${cell(resultWord(e))} | ${e.contracts.length} | ${e.fixRounds} | ${s.batches.filter((b) => b.idea === e.idea).length} | ${s.runs.filter((r) => r.idea === e.idea).length} |`)].join("\n"),
    `Runs: ${s.runs.length} (${n("done")} done, ${n("failed")} failed, ${n("timed_out")} stopped at their limit, ${n("lost")} lost, ${n("skipped")} skipped); ` +
      `${(s.compute.sec / 3600).toFixed(2)} h on this machine.`,
  ].join("\n\n");
}
