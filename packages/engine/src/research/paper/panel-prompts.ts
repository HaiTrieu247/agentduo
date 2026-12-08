// The prompts of the simulated conference review. A reviewer and the area chair get no team frame: their identity, the
// venue's criteria and the submission (the files in their folder), then the discussion as the panel has it, nothing of
// the run. The PI's author response is a team turn (its frame and the brief), shown the same submission.
import type { Part } from "../../crew/parts.js";
import { render } from "../../crew/parts.js";
import type { ResearchMember } from "../config.js";
import type { Rebuttal, ReaderReview, ResearchBrief, Triage } from "../model.js";
import { frame, json, type ResearchParts } from "../prompts.js";
import { available, owedOf, readings } from "./panel.js";
import { approvedWork, openErrors } from "./revision.js";
import { recommendationText, rubricText } from "./rubrics.js";

const header = (kind: string, m: ResearchMember) => `[orchestrator-role: research_${kind}]\n[agentduo-member: ${m.name}]\n`;

/** The submission as a reviewer (or the chair, or the PI) is given it: the files, what was not rendered, the paper's text. */
export function submissionPart(r: Rebuttal, text: string | null, where = "your folder"): string {
  return [
    `## The submission\nOne paper submitted to ${r.rubric.venue}${r.proxy ? ` (the criteria stand in for ${r.proxy})` : ""}. Its files are in ${where}; ` +
      "they alone make up the submission (cite them by these names):",
    ...r.packet.files.map((f) => `- ${f.path}${f.kind === "paper" ? (r.packet.form === "pdf" ? " (the paper)" : " (the paper as submitted, rendered from its LaTeX)") : " (supplementary)"}`),
    r.packet.unrendered.length ? `Not rendered: ${r.packet.unrendered.join("; ")}. Judge without them, and say where a claim rests on one.` : "",
    text ? `\n## The paper (${r.packet.files[0]!.path})\n${text.trim()}` : "",
  ].filter(Boolean).join("\n");
}

const commentLine = (c: ReaderReview["comments"][number]) =>
  `- ${c.id} [${c.severity} ${c.kind}${c.affects ? ", bears on the recommendation" : ""}] ${c.location}: ${c.grounds}${c.resolve.trim() ? ` (to resolve: ${c.resolve})` : ""}`;

/** A reading as the others in the discussion see it: the reviewer's recommendation, its summary, its comments by id. */
export function readingPart(r: Rebuttal, x: ReaderReview, title = x.member): string {
  return [
    `### ${title}: ${recommendationText(r.rubric, x.recommendation)}, confidence ${x.confidence}`,
    x.summary.trim(),
    ...x.criteria.map((c) => `- ${c.id}: ${c.score ?? "—"} — ${c.judgment} (${c.locator})`),
    x.strengths.length ? `Strengths: ${x.strengths.join("; ")}` : "",
    x.weaknesses.length ? `Weaknesses: ${x.weaknesses.join("; ")}` : "",
    ...x.comments.map(commentLine),
    x.related.length ? `Related work cited: ${x.related.map((w) => `${w.ident} (${w.connection})`).join("; ")}` : "",
    `Rationale: ${x.rationale}${x.decisive.length ? ` (decisive: ${x.decisive.join(", ")})` : ""}`,
  ].filter(Boolean).join("\n");
}

const RETURN_READING = "## What to return\n" +
  "- summary: the question, the claimed contribution and the main finding, in your own words.\n" +
  "- criteria: one entry per criterion id above, each with your judgment, a locator in the submission (a section, a table, a figure, an appendix, " +
  "a supplementary file) and its score on the criterion's scale.\n" +
  "- strengths and weaknesses.\n" +
  "- comments, keyed c1, c2…: each a question, a problem, a suggestion, or a claim you could not verify (unverifiable); major or minor; its location; " +
  "its grounds (in the submission, or a prior work you cite in related); whether it bears on your recommendation; and what would resolve it (for a " +
  "question, the answer that settles it; for a claim you could not verify, the information that was missing).\n" +
  "- related: prior work you cite, each with its arXiv id, DOI or URL and how it bears on a claim.\n" +
  "- recommendation (a value of the scale above), rationale (the decisive reasons) and decisive (the keys of the comments that decided it).\n" +
  "- confidence and confidence_reason: what you actually checked.\n" +
  "- limitations and ethics_concerns (each concern with its basis; empty when there is none).";

/** A reviewer's first reading: its identity, the criteria, the submission, nothing else. */
export function readerPrompt(p: { member: ResearchMember; identity: string | null; r: Rebuttal; text: string | null }): string {
  return [
    header("reader", p.member) + (p.identity ?? ""),
    submissionPart(p.r, p.text),
    rubricText(p.r.rubric, p.r.contribution),
    RETURN_READING,
    "Read the submission's files yourself; nothing else of the work exists for this review. Write your own judgment.",
    json,
  ].join("\n\n");
}

/** The chair's short initial note to the authors (NeurIPS), from the submission and the reviews. */
export function chairNotePrompt(p: { member: ResearchMember; identity: string | null; r: Rebuttal; text: string | null }): string {
  return [
    header("chair_note", p.member) + (p.identity ?? ""),
    submissionPart(p.r, p.text),
    rubricText(p.r.rubric, p.r.contribution),
    "## The reviews",
    ...readings(p.r).map((x) => readingPart(p.r, x)),
    "## What to do now\nBefore the authors respond, write them a short initial meta-review: the decisive feedback by id (RC…), why it matters, and what " +
      "could change the assessment.",
    json,
  ].join("\n\n");
}

/** The PI answers the reviews: every comment it owes, by id, with only what the submission shows counted as submitted. */
export function responsePrompt(p: ResearchParts & { brief: ResearchBrief; r: Rebuttal; text: string | null; folder: string }): string {
  const r = p.r;
  const note = r.rubric.chairNote
    ? available(r.chairNote)
      ? `## The chair's initial note\n${r.chairNote.note}\n${r.chairNote.decisive.map((x) => `- ${x.id}: ${x.why}; what could change it: ${x.change}`).join("\n")}`
      : "## The chair's initial note\nUnavailable: the chair's call failed."
    : "";
  const owed = readings(r).flatMap((x) => owedOf(x));
  const parts: Part[] = [
    ...frame("author_response", p, p.brief),
    `## The simulated conference review\nagentduo had the version the critic kept (v${r.readVersion}) read by ${readings(r).length} outside reviewer(s) under ` +
      `${r.rubric.venue}'s criteria (a simulation). They know nothing of the run: only the submission below.`,
    submissionPart(r, p.text, p.folder),
    "## The reviews",
    ...readings(r).map((x) => readingPart(r, x)),
    note,
    "## What to do now\nWrite the authors' response. Answer by id every comment you owe an answer " +
      `(${owed.join(", ") || "none"}: those that bear on a recommendation, the decisive ones, every question); you may answer the others too. ` +
      "Each answer is one of: a pointer (the submission already shows it: give its location, a section title, an appendix, a table or a supplementary " +
      "file as the reviewers have them), a clarification, an error you acknowledge, future work (a promise: it carries no measured outcome, and claims " +
      "nothing the submission does not show), or a rebuttal (you disagree, with reasons). Only what the submission shows counts as submitted: the " +
      "run's records do not reach the reviewers.",
    json,
  ];
  return render(parts, p);
}

/** A reviewer's final reading: its own first reading, the response, and the others' readings. */
export function finalPrompt(p: { member: ResearchMember; identity: string | null; r: Rebuttal; text: string | null; own: ReaderReview }): string {
  const r = p.r;
  const owed = owedOf(p.own);
  const response = available(r.response)
    ? `## The authors' response\n${r.response.answers.map((a) => `- ${a.id} (${a.kind.replace("_", " ")}${a.location ? `, ${a.location}` : ""}): ${a.answer}`).join("\n")}` +
      `${r.response.note ? `\n${r.response.note}` : ""}`
    : "## The authors' response\nUnavailable: the authors sent none.";
  return [
    header("reader_final", p.member) + (p.identity ?? ""),
    submissionPart(r, p.text),
    rubricText(r.rubric, r.contribution),
    `## Your review, as you wrote it\n${readingPart(r, p.own, "You")}`,
    response,
    readings(r).length > 1 ? `## The other reviews\n${readings(r).filter((x) => x.member !== p.own.member).map((x) => readingPart(r, x, "Another reviewer")).join("\n\n")}` : "",
    "## What to do now\nGive your final judgment. For each of your points the authors owed an answer " +
      `(${owed.join(", ") || "none"}), say whether it is resolved, partly resolved or open, with grounds in the submission as submitted: a promise or a ` +
      "planned experiment can acknowledge a problem while the submitted claim stays open. You may address a substantive disagreement with another " +
      "reviewer. Then your final recommendation and confidence, and what kept or changed your recommendation.",
    json,
  ].filter(Boolean).join("\n\n");
}

/** The chair's meta-review: the submission, every reading, the response, the final readings. */
export function metaPrompt(p: { member: ResearchMember; identity: string | null; r: Rebuttal; text: string | null }): string {
  const r = p.r;
  const finals = readings(r).map((x) => {
    const f = r.finals[x.member];
    return available(f)
      ? `### ${x.member}: ${recommendationText(r.rubric, x.recommendation)} → ${recommendationText(r.rubric, f.recommendation)}, confidence ${f.confidence}\n` +
        `${f.points.map((y) => `- ${y.id} ${y.status === "partly" ? "partly resolved" : y.status}: ${y.grounds}`).join("\n")}\nWhat kept or changed it: ${f.changed}`
      : `### ${x.member}: ${recommendationText(r.rubric, x.recommendation)} (initial: its final reading is missing)`;
  });
  return [
    header("meta_review", p.member) + (p.identity ?? ""),
    submissionPart(r, p.text),
    rubricText(r.rubric, r.contribution),
    "## The reviews, as first written",
    ...readings(r).map((x) => readingPart(r, x)),
    r.rubric.chairNote && available(r.chairNote) ? `## Your initial note to the authors\n${r.chairNote.note}\n${r.chairNote.decisive.map((x) => `- ${x.id}: ${x.why}`).join("\n")}` : "",
    available(r.response)
      ? `## The authors' response\n${r.response.answers.map((a) => `- ${a.id} (${a.kind.replace("_", " ")}${a.location ? `, ${a.location}` : ""}): ${a.answer}`).join("\n")}`
      : "## The authors' response\nUnavailable.",
    `## The final reviews\n${finals.join("\n\n")}`,
    "## What to do now\nWrite the meta-review: where the reviewers agree, their material disagreements (by ids, and the weight you give each side), the " +
      "decisive evidence and the concerns left unresolved (by ids), then your recommendation, accept or reject, for the version the reviewers read" +
      `${r.rubric.chairNote ? ", accounting for the concerns of your initial note" : ""}. Explain the weight of the arguments, especially where you depart ` +
      "from the reviewers' recommendations.",
    json,
  ].filter(Boolean).join("\n\n");
}

// ------------------------------------------------------------------ after the review: the sorting, the rewrite

/** The whole discussion as the panel left it: each reading, the chair's note, the response, the final readings, the meta-review. */
export function discussionPart(r: Rebuttal): string {
  const answer = (a: { id: string; kind: string; location: string | null; answer: string }) => `- ${a.id} (${a.kind.replace("_", " ")}${a.location ? `, ${a.location}` : ""}): ${a.answer}`;
  const finals = readings(r).map((x) => {
    const f = r.finals[x.member];
    return available(f)
      ? `- ${x.member}: ${recommendationText(r.rubric, x.recommendation)} → ${recommendationText(r.rubric, f.recommendation)}; ` +
        `${f.points.map((y) => `${y.id} ${y.status === "partly" ? "partly resolved" : y.status} (${y.grounds})`).join("; ")}. ${f.changed}`
      : `- ${x.member}: ${recommendationText(r.rubric, x.recommendation)} (initial: its final reading is missing)`;
  });
  return [
    `## The simulated review of version ${r.readVersion} (${r.rubric.venue}, a simulation)`,
    "### The reviews, as first written", ...readings(r).map((x) => readingPart(r, x)),
    r.rubric.chairNote && available(r.chairNote) ? `### The chair's initial note\n${r.chairNote.note}\n${r.chairNote.decisive.map((x) => `- ${x.id}: ${x.why}`).join("\n")}` : "",
    available(r.response) ? `### The authors' response\n${r.response.answers.map(answer).join("\n")}` : "### The authors' response\nUnavailable.",
    `### The final reviews\n${finals.join("\n")}`,
    available(r.meta)
      ? `### The meta-review: ${r.meta.recommendation} (simulated), by ${r.meta.by}\nAgreement: ${r.meta.agreement}\n` +
        `${r.meta.disagreements.map((x) => `- ${x.ids.join(", ")}: ${x.about} — ${x.weight}`).join("\n")}\nDecisive: ${r.meta.decisive.join(", ") || "none"}; ` +
        `unresolved: ${r.meta.unresolved.join(", ") || "none"}.\n${r.meta.reasoning}`
      : "### The meta-review\nUnavailable.",
  ].filter(Boolean).join("\n\n");
}

const TRIAGE_HOW = "## What to do now\nSort the feedback. Give every feedback id (RC…) once: settled (the response settled it), declined (no work: " +
  "say why, for instance an extension outside the brief, or an objection the submission answers), or action (it needs work). A resolved question may " +
  "still lead to a small text clarification for later readers; the chair's recommendation alone creates no work. Each item of work (your keys w1, " +
  "w2…) is one shared action: several feedback ids asking for one thing lead to one item (one experiment, one correction of an experiment's " +
  "code with every fault it needs, one work to cite). Its kind gives what you specify: text (the claim or " +
  "passage to change, and what a corrected passage must convey), literature (the missing work's DOI, arXiv id or URL, why it matters and where the " +
  "paper needs it), code (the experiment's id, the result it affects and the code or log that shows the fault), experiment (the idea or experiment " +
  "it extends, the comparison still needed and the claim of the brief it can settle). Mark as an error (e1…) only a verified error that affects a " +
  "scientific claim: its feedback ids, the claim, the evidence that shows it (the paper's table, a run, a ledger id; the PI may have acknowledged " +
  "it), where it stands, what a corrected version must show, and the work that corrects it. A reader's objection or a low rating alone is no error. " +
  "Where the evidence is not there, the team can narrow the claim instead.";

/** The internal critic sorts the feedback: the team frame, the submission, the whole discussion and the run's records. */
export function triagePrompt(p: ResearchParts & { brief: ResearchBrief; r: Rebuttal; text: string | null; packet: string; records: string }): string {
  return render([
    ...frame("review_triage", p, p.brief),
    submissionPart(p.r, p.text, p.packet),
    discussionPart(p.r),
    p.records,
    TRIAGE_HOW,
    json,
  ], p);
}

/** What the PI's rewrite after the review is given: the discussion, the sorting, your decision, the work's outcomes, the errors to correct. */
export function revisionPart(r: Rebuttal, t: Triage, version: number): string {
  const work = approvedWork(r, t);
  const open = openErrors(t, version - 1);
  return [
    discussionPart(r),
    `## The critic's sorting\n${t.feedback.map((x) => `- ${x.id} ${x.disposition}${x.work ? ` → ${x.work}` : ""}: ${x.reason}`).join("\n")}`,
    `## The revision you make (the user approved it${r.approved?.by === "autopilot" ? " through the autopilot" : ""})\n` +
      `${work.map((w) => `- ${w.id} ${w.kind}: ${w.action} (answers ${w.feedback.join(", ")})` +
        `${w.text ? `. Passage: ${w.text.passage}. A corrected passage conveys: ${w.text.convey}` : ""}` +
        `${w.literature ? `. The work: ${w.literature.ident} (${w.literature.relevance}), needed in ${w.literature.where}` : ""}` +
        `${w.code ? `. ${w.code.experiment}: ${w.code.result} (${w.code.evidence})` : ""}` +
        `${w.experiment ? `. From ${w.experiment.parent}: ${w.experiment.comparison}, for ${w.experiment.claim}` : ""}` +
        `${w.outcome ? `\n  What came of it: ${w.outcome}` : ""}`).join("\n") || "(none)"}` +
      `${r.approved?.omitted.length ? `\nLeft out by the user (do not do them): ${r.approved.omitted.join(", ")}.` : ""}` +
      `${r.approved?.note ? `\nThe user's words: ${r.approved.note}` : ""}`,
    t.errors.length
      ? `## Verified errors (a version is exported only once each is resolved in its own text, tables and evidence: your assurance alone resolves none; deleting or narrowing the claim can)\n` +
        t.errors.map((e) => `- ${e.id} (${e.feedback.join(", ")}): ${e.claim}. Evidence: ${e.evidence}. Where: ${e.location}. Resolved when: ${e.check}.` +
          `${e.checks[String(version - 1)] ? ` In version ${version - 1}: ${e.checks[String(version - 1)]!.status} (${e.checks[String(version - 1)]!.grounds}).` : ""}`).join("\n") +
        `${open.length && version - 1 > r.readVersion ? `\nStill open: ${open.map((e) => e.id).join(", ")}.` : ""}`
      : "",
  ].filter(Boolean).join("\n\n");
}

/** What the critic checks in a version of the rewrite besides the usual review: each verified error, in this version. */
export function errorsPart(t: Triage): string {
  return `## Verified errors to check in this version\n${t.errors.map((e) => `- ${e.id}: ${e.claim}. Evidence: ${e.evidence}. Where: ${e.location}. Resolved when: ${e.check}.`).join("\n")}\n` +
    "Give each id's status in this version (errors: resolved or open), with grounds in its actual text, tables and cited evidence: a PI's assurance " +
    "alone resolves none; deleting or narrowing the unsupported claim does.";
}
