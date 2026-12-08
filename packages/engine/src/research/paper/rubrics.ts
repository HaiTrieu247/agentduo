// The review criteria a simulated conference review applies (2026-12-07-agentduo-research-reviewer-design.md, "Choosing
// the review criteria"): three main-track rubrics for machine learning, as data. A review pins a copy of its rubric
// (`Rebuttal.rubric`) when it starts, so an update of this file never changes a review already under way. These are
// agentduo's simulations of the venues' published criteria, never the venues' own forms.

export type RubricId = "neurips-2026" | "icml-2026" | "iclr-2026";

export interface RubricCriterion {
  id: string;
  name: string;
  /** What the reviewer assesses under it. */
  explain: string;
  /** Its scale and what each value means (null: a judgment in words only). */
  scale: { min: number; max: number; meanings: Record<string, string> } | null;
}

export interface Rubric {
  id: RubricId;
  /** The venue and track, as the report names it. */
  venue: string;
  /** When agentduo last wrote this preset (a resumed review keeps the copy it started with). */
  revision: string;
  criteria: RubricCriterion[];
  /** The overall recommendation: its allowed values, what each means, and the lowest value on the accepting side. */
  recommendation: { values: number[]; meanings: Record<string, string>; accept: number };
  /** The reviewer's confidence, a scale of its own. */
  confidence: { min: number; max: number; meanings: Record<string, string> };
  /** The contribution types a paper declares (NeurIPS), each with what its reviewers look for; null: none. */
  contributions: Record<string, string> | null;
  /** The chair gives the authors a short initial meta-review before their response (NeurIPS). */
  chairNote: boolean;
  /** What the reviewer writes besides the criteria. */
  asks: string;
  sources: Array<{ title: string; url: string }>;
}

const FOUR = { "1": "poor", "2": "fair", "3": "good", "4": "excellent" };
const scale4 = { min: 1, max: 4, meanings: FOUR };
const CONFIDENCE = {
  min: 1, max: 5, meanings: {
    "1": "an educated guess: the work is outside your area, or you could not follow central parts",
    "2": "willing to defend it, but central parts may have been misunderstood",
    "3": "fairly confident: some parts were not checked carefully",
    "4": "confident, though not absolutely certain",
    "5": "certain: you checked the central parts carefully and know the related work",
  },
};
const REVISION = "2026-12-07";

export const RUBRICS: Record<RubricId, Rubric> = {
  "neurips-2026": {
    id: "neurips-2026", venue: "NeurIPS 2026 Main Track", revision: REVISION,
    criteria: [
      { id: "quality", name: "Quality", explain: "Is the submission technically sound? Are the claims supported by the evidence given (theory, experiments), and are the methods appropriate? Does it state its limitations honestly?", scale: scale4 },
      { id: "clarity", name: "Clarity", explain: "Is it clearly written and organized, and does it give enough information for an expert to reproduce its results?", scale: scale4 },
      { id: "significance", name: "Significance", explain: "Are the results important? Will others use or build on them, or do they change what the field expects?", scale: scale4 },
      { id: "originality", name: "Originality", explain: "Does it give new insights, a new method or a new combination? Is it clear how it differs from earlier work, which it cites?", scale: scale4 },
    ],
    recommendation: {
      values: [1, 2, 3, 4, 5, 6], accept: 4,
      meanings: { "1": "strong reject", "2": "reject", "3": "borderline reject", "4": "borderline accept", "5": "accept", "6": "strong accept" },
    },
    confidence: CONFIDENCE,
    contributions: {
      "General": "Judge the method or finding on the usual criteria.",
      "Theory": "Examine the arguments and assumptions supporting the main result: are they stated, correct and meaningful?",
      "Use-Inspired": "Judge whether the work addresses a real use and whether its evidence reflects that use's conditions.",
      "Concept & Feasibility": "Judge whether a new idea is shown to be feasible and promising, not whether it is already best.",
      "Negative Results": "Look for a credible analysis of why the finding matters and which expectation it changes; a failed experiment alone establishes little.",
    },
    chairNote: true,
    asks: "Justify each criterion's score. Apply the guidance for the paper's declared contribution type.",
    sources: [
      { title: "NeurIPS 2026 Main Track Handbook", url: "https://neurips.cc/Conferences/2026/MainTrackHandbook" },
      { title: "NeurIPS 2026 Reviewer Guidelines (contribution types)", url: "https://neurips.cc/Conferences/2026/ReviewerGuidelines" },
    ],
  },
  "icml-2026": {
    id: "icml-2026", venue: "ICML 2026 Main Track", revision: REVISION,
    criteria: [
      { id: "soundness", name: "Soundness", explain: "Are the claims supported by the evidence (proofs, experiments)? Are the methods and the evaluation appropriate?", scale: scale4 },
      { id: "presentation", name: "Presentation", explain: "Is it clear, well organized and placed in the context of earlier work? Could it be reproduced?", scale: scale4 },
      { id: "significance", name: "Significance", explain: "How important are the results to the community?", scale: scale4 },
      { id: "originality", name: "Originality", explain: "How new are the ideas, the method or the findings, against earlier work?", scale: scale4 },
    ],
    recommendation: {
      values: [1, 2, 3, 4, 5, 6], accept: 4,
      meanings: { "1": "strong reject", "2": "reject", "3": "weak reject", "4": "weak accept", "5": "accept", "6": "strong accept" },
    },
    confidence: CONFIDENCE,
    contributions: null,
    chairNote: false,
    asks: "Discuss the evidence for the claims, reproducibility and the limitations, and ask the questions whose answers could change your assessment.",
    sources: [{ title: "ICML 2026 Reviewer Instructions", url: "https://icml.cc/Conferences/2026/ReviewerInstructions" }],
  },
  "iclr-2026": {
    id: "iclr-2026", venue: "ICLR 2026 Conference", revision: REVISION,
    criteria: [
      { id: "soundness", name: "Soundness", explain: "Are the claims supported, the methods appropriate and the conclusions warranted? (A 1–4 score in this simulation.)", scale: scale4 },
      { id: "presentation", name: "Presentation", explain: "Is it clear and well placed in the context of earlier work? (A 1–4 score in this simulation.)", scale: scale4 },
      { id: "contribution", name: "Contribution", explain: "How valuable are the findings to the community? (A 1–4 score in this simulation.)", scale: scale4 },
    ],
    recommendation: {
      values: [0, 2, 4, 6, 8, 10], accept: 6,
      meanings: {
        "0": "strong reject", "2": "reject, not good enough", "4": "marginally below the acceptance threshold", "6": "marginally above the acceptance threshold",
        "8": "accept, good paper", "10": "strong accept, should be highlighted",
      },
    },
    confidence: CONFIDENCE,
    contributions: null,
    chairNote: false,
    asks: "Explain the problem and its motivation, how well the claims are supported, and the value of the findings, with specific strengths and weaknesses.",
    sources: [
      { title: "ICLR 2026 Reviewer Guide", url: "https://iclr.cc/Conferences/2026/ReviewerGuide" },
      { title: "Analysis of archived rating scales, Appendix B", url: "https://arxiv.org/html/2611.40199v1" },
    ],
  },
};

export const RUBRIC_IDS = Object.keys(RUBRICS) as RubricId[];
export const DEFAULT_RUBRIC: RubricId = "neurips-2026";

export const isRubricId = (v: unknown): v is RubricId => typeof v === "string" && (RUBRIC_IDS as string[]).includes(v);

/** A value of the recommendation in words: `4 (borderline accept)`. */
export const recommendationText = (r: Rubric, v: number): string => `${v} (${r.recommendation.meanings[String(v)] ?? "?"})`;

/** The rubric as a reviewer is given it: its criteria with their scales, the recommendation, the confidence, the sources. */
export function rubricText(r: Rubric, contribution: string | null): string {
  const scale = (x: { min: number; max: number; meanings: Record<string, string> }) =>
    Object.entries(x.meanings).map(([k, v]) => `${k} ${v}`).join(", ");
  return [
    `## The review criteria: ${r.venue} (agentduo's simulation of its published criteria, revision ${r.revision})`,
    ...r.criteria.map((c) => `- \`${c.id}\` ${c.name}: ${c.explain}${c.scale ? ` Score ${c.scale.min}–${c.scale.max}: ${scale(c.scale)}.` : " A judgment in words (score null)."}`),
    `Overall recommendation, one of ${r.recommendation.values.join(", ")}: ${scale({ min: 0, max: 0, meanings: r.recommendation.meanings })}.`,
    `Confidence ${r.confidence.min}–${r.confidence.max}: ${scale(r.confidence)}. Say what you actually checked.`,
    contribution && r.contributions?.[contribution] ? `The paper declares its contribution as **${contribution}**: ${r.contributions[contribution]}` : "",
    r.asks,
    `Sources: ${r.sources.map((x) => `${x.title} (${x.url})`).join("; ")}.`,
  ].filter(Boolean).join("\n");
}
