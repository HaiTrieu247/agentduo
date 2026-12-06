// The final report of a research run (REPORT.md in its dossier): after the dossier is signed, the advisor writes what was
// done from agentduo's record of the run (`processRecord`), and agentduo appends its own numbers (`reportNumbers`), which
// no agent writes. When the advisor's turn fails, the report holds the numbers alone and says the text is missing.
import { autopilotText } from "./autopilot.js";
import { checkTable } from "./dossier.js";
import { experimentNumbers } from "./experiments/render.js";
import { paperNumbers } from "./paper/review.js";
import { duration, jobSeconds } from "./jobs.js";
import type { ResearchJobRecord, ResearchState } from "./model.js";

const CLI = { claude: "Claude Code", codex: "Codex" } as const;

/** A time of the record as every reader sees the same: UTC, to the minute. */
const when = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

const cell = (text: string | number | null | undefined): string => String(text ?? "—").replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|");
const money = (usd: number): string => `$${usd.toFixed(2)}`;

/** Each phase the run entered, when, and for how long (to the next one; the last, to `end`). */
function phaseRows(s: ResearchState, end: string): Array<{ phase: string; at: string; sec: number }> {
  return s.phases.map((p, i) => ({ phase: p.phase, at: p.at, sec: Math.max(0, (Date.parse(s.phases[i + 1]?.at ?? end) - Date.parse(p.at)) / 1000) }));
}

const jobLine = (j: ResearchJobRecord): string => {
  const took = duration(jobSeconds(j, Date.parse(j.endedAt ?? j.startedAt)));
  const attempts = j.attempt > 1 ? `, ${j.attempt} attempts` : "";
  const outcome = j.state === "done" ? `done in ${took}${attempts}: ${j.result ?? ""}` : `${j.state} after ${took}${attempts}: ${j.error ?? "no reason given"}`;
  return `- ${j.id} · ${j.member} (${CLI[j.cli]}${j.model ? ` · ${j.model}` : ""}) · ${j.title} · ${outcome}`;
};

/** What the ledgers hold, in a few lines (statements: those in force). */
function ledgerLines(s: ResearchState): string[] {
  const t = checkTable(s);
  const inForce = s.claims.length - t.withdrawn;
  return [
    `Sources: ${s.sources.length} (${t.sources.verified} verified, ${t.sources.mismatch} another work than cited, ${t.sources.not_found} not found, ${t.sources.unchecked} unchecked).`,
    `Statements in force: ${inForce} (${t.claims.supported} supported, ${t.claims.partly} partly, ${t.claims.unsupported} unsupported, ${t.claims.unchecked} not checked); ` +
      `${t.withdrawn} withdrawn.`,
    `Checked against: ${t.basis.full_text} full text, ${t.basis.abstract} abstract only, ${t.basis.none} not read.`,
    `Critics on the same CLI as the author: ${t.sameCli} item(s); statements agentduo's own check found wrong: ${t.mechanical}.`,
  ];
}

function ideaLines(s: ResearchState): string[] {
  const team = s.ideas.filter((i) => i.origin === "team");
  const verdict = (v: "novel" | "incremental" | "known") => s.ideas.filter((i) => i.novelty?.verdict === v).length;
  return [
    `Ideas: ${s.ideas.length} in ${s.ideaRounds} round(s) (${team.length} the team's, ${s.ideas.length - team.length} yours); ` +
      `${s.ideas.filter((i) => i.duplicateOf).length} duplicate(s); judged ${verdict("novel")} novel, ${verdict("incremental")} incremental, ${verdict("known")} known.`,
    `Chosen: ${s.chosen === null ? "not chosen" : s.chosen.length ? s.chosen.join(", ") : "none"}.`,
    ...s.plans.map((p) => `Plan ${p.idea}: ${p.status}${p.frozen ? ` (version ${p.frozen.version}, digest ${p.frozen.digest})` : ""}, ${p.versions.length} version(s), ` +
      `${p.critiques.length} critique(s)${p.status === "contested" && p.critiques.at(-1) ? `; open: ${p.critiques.at(-1)!.issues.map((x) => x.id).join(", ")}` : ""}.`),
  ];
}

/** What the autopilot did (research/autopilot.ts): its settings, how it ended, and every decision it took. */
function autopilotNumbers(s: ResearchState): string {
  const ap = s.autopilot;
  if (!ap) return "";
  const taken = s.decisions.filter((d) => d.by === "autopilot");
  const state = !ap.on ? " It was turned off." : ap.held ? ` It stopped: ${ap.held}.` : "";
  return [
    "### The autopilot",
    `Turned on ${when(ap.at)}: ${autopilotText(ap)}.${state} It never granted a deviation, raised a limit or deleted a file.`,
    taken.length ? taken.map((d) => `- ${when(d.at)} · ${d.kind}: ${cell(d.text)}`).join("\n") : "It took no decision.",
  ].join("\n");
}

/** agentduo's record of the run, for the advisor's report: everything it may report, and nothing an agent wrote of itself. */
export function processRecord(s: ResearchState, end: string): string {
  const phases = phaseRows(s, end);
  const failed = s.jobs.filter((j) => j.state !== "done");
  const lost = failed.reduce((n, j) => n + jobSeconds(j, Date.parse(j.endedAt ?? j.startedAt)), 0);
  return [
    "## The run's record (agentduo's)",
    `Request: ${s.request}`,
    `From ${when(s.createdAt)} to ${when(end)}.`,
    "### Phases",
    phases.length ? phases.map((p) => `- ${p.phase} from ${when(p.at)}, ${duration(p.sec)}`).join("\n") : "- (not recorded: the run began before phases were recorded)",
    "### Jobs (every member call, in order)",
    s.jobs.length ? s.jobs.map(jobLine).join("\n") : "- (not recorded: the run began before jobs were recorded)",
    !s.jobs.length ? "" : failed.length ? `Jobs that failed or stopped: ${failed.length}, which took ${duration(lost)} in all.` : "No job failed or stopped.",
    "### Your decisions",
    s.decisions.length ? s.decisions.map((d) => `- ${when(d.at)} · ${d.kind}: ${d.text}${d.by === "autopilot" ? " (by the autopilot)" : ""}`).join("\n") : "- (none)",
    s.autopilot ? `The autopilot (turned on ${when(s.autopilot.at)}, ${s.autopilot.on ? "on" : "off"} at the end): ${autopilotText(s.autopilot)}.` +
      `${s.autopilot.held ? ` It stopped: ${s.autopilot.held}.` : ""} The decisions it took are marked; it never granted a deviation or raised a limit.` : "",
    "### The ledgers",
    ...ledgerLines(s),
    "### Ideas and plans",
    ...ideaLines(s),
    "### Usage by member",
    ...usageRows(s).map((r) => `- ${r.member} (${r.role}, ${r.cli}): ${r.calls} call(s), ${r.tokens} tokens, ${r.cost}`),
    s.warnings.length ? `### Warnings\n${s.warnings.map((w) => `- ${w}`).join("\n")}` : "",
  ].filter(Boolean).join("\n");
}

function usageRows(s: ResearchState): Array<{ member: string; role: string; cli: string; calls: number; tokens: number; cost: string }> {
  return s.members.map((m) => {
    const u = s.usage.byMember[m.name] ?? { calls: 0, costUsd: 0, tokens: 0 };
    return { member: m.name, role: m.role, cli: CLI[m.cli], calls: u.calls, tokens: u.tokens, cost: m.cli === "codex" ? "not reported" : money(u.costUsd) };
  });
}

/** agentduo's numbers, appended to the report: tables of the phases, the jobs, the ledgers, the ideas and the usage. */
export function reportNumbers(s: ResearchState, end: string): string {
  const phases = phaseRows(s, end);
  const kinds = [...new Set(s.jobs.map((j) => j.kind))];
  const sec = (jobs: ResearchJobRecord[]) => jobs.reduce((n, j) => n + jobSeconds(j, Date.parse(j.endedAt ?? j.startedAt)), 0);
  const failed = s.jobs.filter((j) => j.state !== "done");
  const u = s.usage;
  return [
    "## The numbers",
    "_agentduo's, from the run's record; no agent wrote them._",
    "### Phases",
    phases.length ? ["| Phase | From | Took |", "|---|---|---|", ...phases.map((p) => `| ${p.phase} | ${when(p.at)} | ${duration(p.sec)} |`)].join("\n") : "Not recorded.",
    "### Jobs",
    s.jobs.length
      ? ["| Kind | Jobs | Done | Failed | Stopped | Time |", "|---|---|---|---|---|---|", ...kinds.map((k) => {
        const of = s.jobs.filter((j) => j.kind === k);
        const n = (state: ResearchJobRecord["state"]) => of.filter((j) => j.state === state).length;
        return `| ${k} | ${of.length} | ${n("done")} | ${n("failed")} | ${n("stopped")} | ${duration(sec(of))} |`;
      })].join("\n")
      : "Not recorded.",
    failed.length ? ["Failed or stopped:", ...failed.map((j) => `- ${cell(j.id)} · ${cell(j.member)} · ${cell(j.title)} · ${j.state} after ${duration(sec([j]))}` +
      `${j.attempt > 1 ? ` (${j.attempt} attempts)` : ""}: ${cell(j.error)}`)].join("\n") : "",
    "### Ledgers, ideas and plans",
    [...ledgerLines(s), ...ideaLines(s)].map((l) => `- ${l}`).join("\n"),
    "### Usage",
    ["| Member | Role | CLI | Calls | Tokens | Cost |", "|---|---|---|---|---|---|",
      ...usageRows(s).map((r) => `| ${cell(r.member)} | ${r.role} | ${r.cli} | ${r.calls} | ${r.tokens} | ${r.cost} |`),
      `| All | | | ${u.calls} | ${u.tokens} | ${money(u.costUsd)}${u.unpricedCalls ? ` + ${u.unpricedCalls} call(s) of unknown cost` : ""} |`].join("\n"),
    `Agent work: ${duration(u.workSec)}, waits for you left out.`,
    autopilotNumbers(s),
    experimentNumbers(s),
    paperNumbers(s),
  ].filter(Boolean).join("\n\n");
}

/**
 * The chat's last answer, once REPORT.md is written: the advisor's signed summary of the dossier (its own words, with the
 * ledger's ids), then where the dossier and the report are, as links a chat can open, and how to take them back out.
 */
export function finalAnswer(s: ResearchState): string {
  const dir = s.written?.dir.replace(/\\/g, "/") ?? null;
  const none = s.outcome === "no_idea" ? "No idea was planned. " : "";
  const where = dir
    ? `${none}The dossier is in [${dir}](${dir}/README.md), and the run's report in [REPORT.md](${dir}/REPORT.md). \`/research undo\` takes it back out.`
    : `${none}The dossier and the run's report are in the run's own folder.`;
  return [s.summary?.trim(), where, noPhaseTwo(s)].filter(Boolean).join("\n\n");
}

/** Why the run does not go on to the experiments when it planned but froze no plan, and how to revise; null otherwise. */
function noPhaseTwo(s: ResearchState): string | null {
  if (s.outcome !== "planned" || s.stage !== 1 || s.plans.some((p) => p.status === "frozen") || !s.plans.some((p) => p.status === "contested")) return null;
  return "No plan was frozen, so the run does not go on to the experiments (only a plan the critic passed can be tested). " +
    "`/research continue` asks again whether the PI should revise the contested plans: one more version, or until the critic agrees.";
}

/**
 * What the chat says once /research continue revised (or left) the contested plans of a signed run: where each plan
 * stands, that the dossier in your folder shows it (when a file changed), and why there is no gate when none is frozen.
 */
export function revisionAnswer(s: ResearchState, changed: boolean): string {
  const dir = s.written?.dir.replace(/\\/g, "/") ?? null;
  const title = (id: string) => s.ideas.find((i) => i.id === id)?.title ?? "";
  const lines = s.plans.map((p) => {
    const last = p.critiques.at(-1);
    const state = p.status === "frozen" ? `frozen at version ${p.frozen!.version}`
      : p.status === "dropped" ? `dropped at your request after ${p.versions.length} version(s)`
      : `contested after ${p.versions.length} version(s)${last ? `; open: ${last.issues.map((x) => x.id).join(", ")}` : ""}`;
    return `- ${p.idea} · ${title(p.idea)}: ${state}`;
  });
  const where = changed && dir ? `The dossier in [${dir}](${dir}/README.md) and its [REPORT.md](${dir}/REPORT.md) show the new versions.` : "";
  return [`Where the plans stand:\n${lines.join("\n")}`, where, noPhaseTwo(s)].filter(Boolean).join("\n\n");
}

/** REPORT.md: the advisor's text (or why it is missing), then agentduo's numbers. */
export function renderReport(s: ResearchState): string {
  const r = s.report;
  const title = s.briefs.find((b) => b.version === s.approvedBrief)?.title ?? s.request;
  const end = r?.at ?? s.updatedAt;
  const body = r?.text ?? `> The advisor's report is missing (${r?.missing ?? "it was not written"}); agentduo's numbers follow.`;
  return `# Report: ${title}\n\n${body.trim()}\n\n${reportNumbers(s, end)}\n`;
}
