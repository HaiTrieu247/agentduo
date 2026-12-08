// What the team does with a simulated review (2026-12-07-agentduo-research-reviewer-design.md, "The critic's sorting and
// the revision plan" and "The rewrite and the version exported"), pure: the critic's sorting and what agentduo refuses in
// it, the ids it gives the work (W1…) and the verified errors (E1…), the revision plan's questions (pages of five) and
// their answers, which versions may be exported, and READER.md's second part.
import type { ClarificationAnswer, ClarificationQuestion } from "../../clarification/clarification.js";
import type { Paper, Rebuttal, RevisionApproval, Triage, VerifiedError, WorkItem } from "../model.js";
import { allComments, available, IDENT } from "./panel.js";

const KINDS = ["text", "literature", "code", "experiment"] as const;

export type TriageOut = {
  feedback: Array<{ id: string; disposition: Triage["feedback"][number]["disposition"]; reason: string; work: string | null }>;
  work: Array<Pick<WorkItem, "kind" | "action" | "text" | "literature" | "code" | "experiment"> & { key: string }>;
  errors: Array<{ key: string; feedback: string[]; claim: string; evidence: string; location: string; check: string; work: string }>;
  note: string | null;
};

const blank = (v: string | null | undefined): boolean => !v?.trim();

/**
 * What a sorting gets wrong: a feedback id missed, unknown or given twice, an action with no work, a work item missing the
 * inputs of its kind (or naming an experiment the run does not have, `experiments`), an error with no evidence or check.
 */
export function triageProblems(d: TriageOut, r: Rebuttal, experiments: readonly string[]): string[] {
  const problems: string[] = [];
  const ids = allComments(r).map((c) => c.id);
  const keys = d.work.map((w) => w.key.trim());
  const seen = new Set<string>();
  d.feedback.forEach((x, i) => {
    if (!ids.includes(x.id)) problems.push(`feedback[${i}].id '${x.id}' is not a feedback id of the reviews (${ids.join(", ")})`);
    else if (seen.has(x.id)) problems.push(`feedback[${i}]: ${x.id} is given twice: each feedback id once`);
    seen.add(x.id);
    if (blank(x.reason)) problems.push(`feedback[${i}] (${x.id}).reason is empty: what settled it, why it is declined, or what it needs`);
    const w = x.work?.trim() || null;
    if (x.disposition === "action" && !w) problems.push(`feedback[${i}] (${x.id}) needs action: name its work item (work)`);
    if (x.disposition === "declined" && w) problems.push(`feedback[${i}] (${x.id}) is declined: its work must be null`);
    if (w && !keys.includes(w)) problems.push(`feedback[${i}] (${x.id}).work '${w}' is no key of work`);
    else if (w && x.disposition === "settled" && d.work.find((y) => y.key.trim() === w)!.kind !== "text") {
      problems.push(`feedback[${i}] (${x.id}) is settled: only a small text clarification may follow it`);
    }
  });
  const missing = ids.filter((id) => !seen.has(id));
  if (missing.length) problems.push(`feedback has none for ${missing.join(", ")}: give every feedback id once`);
  d.work.forEach((w, i) => {
    const at = `work[${i}]${w.key.trim() ? ` (${w.key.trim()})` : ""}`;
    if (!w.key.trim()) problems.push(`work[${i}].key is empty`);
    else if (keys.indexOf(w.key.trim()) !== i) problems.push(`${at}: the key is used twice`);
    if (blank(w.action)) problems.push(`${at}.action is empty: what to do`);
    for (const k of KINDS) {
      if (k === w.kind && !w[k]) problems.push(`${at} is ${k} work: give its ${k} part`);
      else if (k !== w.kind && w[k]) problems.push(`${at} is ${w.kind} work: ${k} must be null`);
    }
    if (w.kind === "text" && w.text && (blank(w.text.passage) || blank(w.text.convey))) problems.push(`${at}.text: name the passage and what a corrected one must convey`);
    if (w.kind === "literature" && w.literature) {
      if (!IDENT.test(w.literature.ident.trim())) problems.push(`${at}.literature.ident '${w.literature.ident}' is no arXiv id, DOI or URL`);
      if (blank(w.literature.relevance) || blank(w.literature.where)) problems.push(`${at}.literature: say why the work bears on the paper and where the paper needs it`);
    }
    if (w.kind === "code" && w.code) {
      if (!experiments.includes(w.code.experiment.trim())) problems.push(`${at}.code.experiment '${w.code.experiment}' is no experiment of the run (${experiments.join(", ") || "none"})`);
      if (blank(w.code.result) || blank(w.code.evidence)) problems.push(`${at}.code: name the result it affects and the code or log that shows the fault`);
    }
    if (w.kind === "experiment" && w.experiment) {
      if (!experiments.includes(w.experiment.parent.trim())) problems.push(`${at}.experiment.parent '${w.experiment.parent}' is no experiment of the run (${experiments.join(", ") || "none"})`);
      if (blank(w.experiment.comparison) || blank(w.experiment.claim)) problems.push(`${at}.experiment: name the comparison still needed and the claim of the brief it can settle`);
    }
    if (w.key.trim() && !d.feedback.some((x) => x.work?.trim() === w.key.trim())) problems.push(`${at}: no feedback id leads to it`);
  });
  // One job per thing asked for: the same experiment, the same experiment's correction or the same work to cite, asked
  // for in several comments, is one work item that every feedback id asking for it leads to.
  const firsts = new Map<string, number>();
  d.work.forEach((w, i) => {
    const same = sameWork(w);
    if (!same) return;
    const j = firsts.get(same.key);
    if (j === undefined) firsts.set(same.key, i);
    else problems.push(`work[${i}] (${w.key.trim()}) asks for ${same.what}, as work[${j}] (${d.work[j]!.key.trim()}) does: one work item, with every feedback id that asks for it leading to it`);
  });
  const ekeys = d.errors.map((e) => e.key.trim());
  d.errors.forEach((e, i) => {
    const at = `errors[${i}]${e.key.trim() ? ` (${e.key.trim()})` : ""}`;
    if (!e.key.trim()) problems.push(`errors[${i}].key is empty`);
    else if (ekeys.indexOf(e.key.trim()) !== i) problems.push(`${at}: the key is used twice`);
    if (!e.feedback.length) problems.push(`${at}.feedback is empty: the feedback ids that raised it`);
    for (const id of e.feedback) if (!ids.includes(id)) problems.push(`${at}.feedback names '${id}', no feedback id of the reviews`);
    if (blank(e.claim) || blank(e.evidence) || blank(e.location)) problems.push(`${at}: give the claim it affects, the evidence that shows it and where it stands`);
    if (blank(e.check)) problems.push(`${at}.check is empty: what a corrected version must show`);
    if (!keys.includes(e.work.trim())) problems.push(`${at}.work '${e.work}' is no key of work: name the work that corrects it`);
  });
  return problems;
}

/** What a work item asks for, when two items can ask for the same: an experiment (its parent and comparison), a correction of an experiment's code, a work to cite. */
function sameWork(w: TriageOut["work"][number]): { key: string; what: string } | null {
  const words = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.;:]+$/, "");
  if (w.kind === "experiment" && w.experiment) {
    return { key: `experiment ${w.experiment.parent.trim()} ${words(w.experiment.comparison)}`, what: `the experiment on ${w.experiment.parent.trim()}'s plan "${w.experiment.comparison.trim()}"` };
  }
  if (w.kind === "code" && w.code) return { key: `code ${w.code.experiment.trim()}`, what: `a correction of ${w.code.experiment.trim()}'s code (name every fault in one item)` };
  if (w.kind === "literature" && w.literature) return { key: `literature ${words(w.literature.ident)}`, what: `the work ${w.literature.ident.trim()}` };
  return null;
}

/** A sorting committed: its work gets W ids and its errors E ids, in its order; each work item lists the feedback it answers. */
export function commitTriage(d: TriageOut, by: { name: string; sameCli: boolean }, at: string): Triage {
  const wid = new Map(d.work.map((w, i) => [w.key.trim(), `W${i + 1}`]));
  const workOf = (k: string | null) => (k?.trim() ? wid.get(k.trim()) ?? null : null);
  return {
    by: by.name, sameCli: by.sameCli, at,
    feedback: d.feedback.map((x) => ({ id: x.id, disposition: x.disposition, reason: x.reason.trim(), work: workOf(x.work) })),
    work: d.work.map((w, i) => ({
      id: `W${i + 1}`, kind: w.kind, action: w.action.trim(), feedback: d.feedback.filter((x) => workOf(x.work) === `W${i + 1}`).map((x) => x.id),
      text: w.text, literature: w.literature, code: w.code, experiment: w.experiment, outcome: null,
    })),
    errors: d.errors.map((e, i) => ({
      id: `E${i + 1}`, feedback: e.feedback, claim: e.claim.trim(), evidence: e.evidence.trim(), location: e.location.trim(), check: e.check.trim(), work: workOf(e.work)!, checks: {},
    })),
    note: d.note?.trim() || null,
  };
}

// ------------------------------------------------------------------ the revision plan: your decision

export const ALL = "all";
export const CHOOSE = "choose";
export const SKIP = "skip";
export const NONE_HERE = "none";
export const CONFIRM = "confirm";
export const CHANGE = "change";
/** Items of work on one page of the choice (with "None on this page", six options at most). */
export const PAGE = 5;

const pages = (t: Triage): number => Math.ceil(t.work.length / PAGE);
const workLine = (w: WorkItem): string => `${w.id} ${w.kind}: ${w.action} (${w.feedback.join(", ")})`;

/** The question the revision plan is at: the first (all, choose, skip), a page of items, or the summary of the choice. */
export function revisionQuestion(r: Rebuttal, t: Triage, problem: string | null = null): ClarificationQuestion {
  const sel = r.selection ?? null;
  const again = problem ? `${problem} ` : "";
  if (!sel) {
    const errors = t.errors.length ? ` ${t.errors.length} of them correct a verified error (${t.errors.map((e) => `${e.id} by ${e.work}`).join(", ")}): skipping it leaves the paper a draft with unresolved issues.` : "";
    return {
      id: "decision", header: "Revision", multiSelect: false,
      question: `${again}After the simulated review of version ${r.readVersion}, the critic proposes ${t.work.length} item(s) of work (READER.md gives each with its feedback ids): ` +
        `${t.work.map((w) => `${w.id} ${w.kind}`).join(", ")}.${errors} Approve them all, choose, or skip the revision?`.slice(0, 1000),
      options: [
        { id: ALL, label: "Approve all", description: "The team does every item, then the PI revises the submitted version" },
        { id: CHOOSE, label: "Choose items", description: `Pages of up to ${PAGE} items, then a summary to confirm` },
        { id: SKIP, label: "Skip revision", description: "The submitted version is kept as it is" },
      ],
    };
  }
  const n = pages(t);
  if (sel.page < n) {
    const items = t.work.slice(sel.page * PAGE, (sel.page + 1) * PAGE);
    return {
      id: "items", header: `Revision ${sel.page + 1}/${n}`, multiSelect: true,
      question: `${again}Which of these should the team do? (page ${sel.page + 1} of ${n}; the summary follows the last page)`,
      options: [
        ...items.map((w) => ({ id: w.id, label: `${w.id} · ${w.kind}: ${w.action}`.slice(0, 200), description: `Answers ${w.feedback.join(", ")}` })),
        { id: NONE_HERE, label: "None on this page", description: "Go on to the next page" },
      ],
    };
  }
  const chosen = t.work.filter((w) => sel.chosen.includes(w.id));
  const left = t.work.filter((w) => !sel.chosen.includes(w.id));
  return {
    id: "summary", header: "Revision", multiSelect: false,
    question: `${again}You chose ${chosen.length ? chosen.map(workLine).join("; ") : "no item"}${left.length ? `; left out ${left.map((w) => w.id).join(", ")}` : ""}. Confirm the selection?`.slice(0, 1000),
    options: [
      { id: CONFIRM, label: "Confirm selection", description: chosen.length ? "The team does these items, then the PI revises the submitted version" : "Nothing is done: the submitted version is kept" },
      { id: CHANGE, label: "Change selection", description: "Choose again from the first page" },
      { id: SKIP, label: "Skip revision", description: "The submitted version is kept as it is" },
    ],
  };
}

export type RevisionAnswer =
  /** Asked again (with why): your words alone, or a choice that does not hold. */
  | { kind: "again"; problem: string | null; selection: Rebuttal["selection"] }
  /** The next page, or the summary. */
  | { kind: "next"; selection: NonNullable<Rebuttal["selection"]> }
  | { kind: "decided"; approval: Omit<RevisionApproval, "at" | "by"> };

/** What an answer to the revision question does. Your words never change the choice: they are a note for the advisor. */
export function revisionAnswer(r: Rebuttal, t: Triage, a: ClarificationAnswer): RevisionAnswer {
  const sel = r.selection ?? null;
  const words = a.otherText?.trim() || null;
  const notes = [...(sel?.notes ?? []), ...(words ? [words] : [])];
  const ids = a.optionIds;
  const decided = (work: string[], skipped: boolean): RevisionAnswer => ({
    kind: "decided",
    approval: {
      work, omitted: t.work.filter((w) => !work.includes(w.id)).map((w) => w.id), skipped: skipped || !work.length, nothing: false,
      feedback: [...new Set(t.work.filter((w) => work.includes(w.id)).flatMap((w) => w.feedback))], note: notes.join("\n") || null,
    },
  });
  if (!ids.length) return { kind: "again", problem: null, selection: sel ? { ...sel, notes } : null };
  if (!sel) {
    if (ids[0] === ALL) return decided(t.work.map((w) => w.id), false);
    if (ids[0] === SKIP) return decided([], true);
    return { kind: "next", selection: { page: 0, chosen: [], notes } };
  }
  if (sel.page < pages(t)) {
    const items = t.work.slice(sel.page * PAGE, (sel.page + 1) * PAGE).map((w) => w.id);
    if (ids.includes(NONE_HERE) && ids.length > 1) {
      return { kind: "again", problem: "“None on this page” goes alone: choose items, or none.", selection: { ...sel, notes } };
    }
    const picked = ids.filter((id) => items.includes(id));
    return { kind: "next", selection: { page: sel.page + 1, chosen: [...sel.chosen.filter((id) => !items.includes(id)), ...picked], notes } };
  }
  if (ids[0] === CONFIRM) return decided(t.work.filter((w) => sel.chosen.includes(w.id)).map((w) => w.id), false);
  if (ids[0] === SKIP) return decided([], true);
  return { kind: "next", selection: { page: 0, chosen: [], notes } };
}

// ------------------------------------------------------------------ which version may be exported

/** The verified errors open in a version: every one, for a version the critic did not check after the review (the submitted one). */
export const openErrors = (t: Triage, version: number): VerifiedError[] => t.errors.filter((e) => e.checks[String(version)]?.status !== "resolved");

/** The work approved, in its order. */
export const approvedWork = (r: Rebuttal, t: Triage): WorkItem[] => (r.approved ? t.work.filter((w) => r.approved!.work.includes(w.id)) : []);

/** What the PI owes an answer to in the rewrite: every feedback id the approved work answers. */
export const revisionOwed = (r: Rebuttal): string[] => r.approved?.feedback ?? [];

/** Whether the revision left a draft with unresolved issues: the version kept still has a verified error open. */
export const unresolvedDraft = (r: Rebuttal): boolean => !!r.unresolved?.length;

/** The revision in a line, for the last answer and REPORT.md (empty while there is none to tell). */
export function revisionLine(p: Paper): string {
  const r = p.rebuttal;
  if (!r || r.step !== "done" || !r.triage) return "";
  if (!available(r.triage)) return `The critic's sorting of the reviews was unavailable: version ${r.readVersion}, the one reviewed, is kept`;
  const t = r.triage;
  if (r.unresolved?.length) {
    const open = t.errors.filter((e) => r.unresolved!.includes(e.id)).map((e) => `${e.id} (${e.claim})`).join("; ");
    return `Version ${p.best} is a draft with unresolved issues: ${open} still open${r.approved?.skipped ? " (you skipped the revision)" : ""}`;
  }
  if (r.approved?.nothing) return "The critic proposed no work after the review: the submitted version stands";
  if (r.approved?.skipped) return `You skipped the revision: version ${r.readVersion}, the one reviewed, is kept`;
  if (r.exported && r.exported !== r.readVersion) return `Revised after the review: version ${r.exported} is the one exported${t.errors.length ? `, every verified error resolved (${t.errors.map((e) => e.id).join(", ")})` : ""}`;
  return `The revision kept version ${r.readVersion}, the one reviewed${r.ended ? `: ${r.ended}` : ""}`;
}

/** READER.md's second part: what the team learned after the panel, by feedback id. */
export function revisionDoc(p: Paper): string {
  const r = p.rebuttal!;
  const out: string[] = ["## After the review: what the team did", "", "_What follows the panel never saw: the team's sorting, your decision, the work and the revision._", ""];
  if (!r.triage) return "";
  if (!available(r.triage)) {
    out.push(`The critic's sorting was unavailable (${r.triage.unavailable}): nothing was revised, and version ${r.readVersion} is kept.`, "");
    return `${out.join("\n").trimEnd()}\n`;
  }
  const t = r.triage;
  const status = (w: WorkItem) => (!r.approved ? "not decided" : r.approved.work.includes(w.id) ? "approved" : "left out");
  out.push(`### The critic's sorting, by ${t.by}${t.sameCli ? " (on the PI's CLI)" : ""}`, "", "| Feedback | Sorted | Why | Work |", "|---|---|---|---|",
    ...t.feedback.map((x) => `| ${x.id} | ${x.disposition} | ${x.reason.replace(/\|/g, "\\|").replace(/\n+/g, " ")} | ${x.work ?? "—"} |`), "");
  if (t.note) out.push(t.note, "");
  if (t.work.length) {
    out.push("### The work proposed", "", ...t.work.map((w) => `- ${workLine(w)} — ${status(w)}${w.outcome ? `: ${w.outcome}` : ""}`), "");
  }
  if (t.errors.length) {
    out.push("### Verified errors affecting a claim", "");
    for (const e of t.errors) {
      const checks = Object.entries(e.checks).map(([v, c]) => `version ${v} ${c.status} (${c.grounds})`);
      out.push(`- ${e.id} (${e.feedback.join(", ")}): ${e.claim}. Evidence: ${e.evidence}. Where: ${e.location}. Resolved when: ${e.check}. Corrected by ${e.work}.` +
        `${checks.length ? ` Checked: ${checks.join("; ")}.` : ""}`);
    }
    out.push("");
  }
  out.push("### Your decision", "");
  const a = r.approved;
  if (!a) out.push("Not decided yet.", "");
  else if (a.nothing) out.push("Nothing to decide: the critic proposed no work.", "");
  else {
    out.push(`${a.by === "autopilot" ? "The autopilot" : "You"} ${a.skipped ? "skipped the revision" : `approved ${a.work.join(", ")}`}` +
      `${a.omitted.length && !a.skipped ? `; left out ${a.omitted.join(", ")}` : ""}${a.note ? `. Your words: ${a.note}` : ""}.`, "");
  }
  if (r.revisionStart) {
    const last = p.versions.length;
    out.push("### The revision", "", `The PI revised version ${r.readVersion} into version${last > r.revisionStart ? `s ${r.revisionStart}–${last}` : ` ${r.revisionStart}`}.` +
      `${r.ended ? ` It ended: ${r.ended}.` : ""}`, "");
    const shown = r.exported && r.exported !== r.readVersion ? r.exported : null;
    const answers = shown ? p.versions[shown - 1]!.answers.filter((x) => revisionOwed(r).includes(x.issue)) : [];
    if (answers.length) out.push(`The PI's answers in version ${shown}:`, ...answers.map((x) => `- ${x.issue}: ${x.answer}`), "");
  }
  const line = revisionLine(p);
  if (line) out.push(`**${line}.**`, "");
  return `${out.join("\n").trimEnd()}\n`;
}
