// A revision after a critic's review (a plan, an experiment's contract) fixes only what the review's issues find wrong,
// and the critic reviews the change, not the whole anew. The PI names, in each answer, the parts it changed for it;
// agentduo compares the versions part by part and takes no revision that changed a part no answer names. The critic is
// shown the changes sentence by sentence (line by line for a contract and eval/'s files), not the whole again when its
// session was given the version before; it keeps an issue's id only for the concern it raised (saying why the answer does
// not settle it), and raises new issues only on what changed (on the rest, only a critical one, with a late reason).
// Design: docs/superpowers/specs/2026-11-20-agentduo-research-design.md, "Revisions".

export const PLAN_PARTS = [
  "hypothesis", "predictions", "supports", "refutes", "baselines", "data", "metrics", "ablations", "threats", "steps", "compute", "risks",
] as const;
export type PlanPart = (typeof PLAN_PARTS)[number];

/** The contract's parts; `evaluator` is the files of eval/. */
export const CONTRACT_PARTS = [
  "metrics", "runs", "seeds", "aggregate", "supports", "refutes", "eval", "notes", "comparisons", "datasets", "baselines", "primary", "constraints", "dev_seeds",
  "check_seeds", "tuning", "evaluator",
] as const;
export type ContractPart = (typeof CONTRACT_PARTS)[number];

/** What a revision answers besides the review's issues: the user's words for this version, and a failed evaluator check. */
export const USER_REQUEST = "user";
export const EVALUATOR_CHECK = "evaluator_check";
/** The answer a protocol revision owes the asset review that sent it back (the develop flow). */
export const ASSET_REVIEW = "asset_review";
/** The owed id of a contract revision the PI asked for during development (`Experiment.devRevision`). */
export const DEV_REVISION = "development";

/** An answer of a revision as the PI gives it, and an issue of a review as the critic gives it. */
export type RevisionOut = { issue: string; answer: string; parts: string[] };
export type ReviewIssueOut<S extends string = string> = { key: string; severity: S; issue: string; parts: string[]; unsettled: string | null; late_reason: string | null };

/** An answer of a revision: the issue, what was changed or why not, and the parts changed for it (absent in an older run). */
export interface RevisionAnswer {
  issue: string;
  answer: string;
  parts?: string[];
}

// White space aside: a part kept as it was is the same part, however the agent laid it out.
const norm = (v: unknown): unknown =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim()
    : Array.isArray(v) ? v.map(norm)
      : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x)]))
        : v;

export const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(norm(a) ?? null) === JSON.stringify(norm(b) ?? null);

/** The parts of `after` that differ from `before`. */
export function changedParts<K extends string>(before: Partial<Record<K, unknown>>, after: Partial<Record<K, unknown>>, parts: readonly K[]): K[] {
  return parts.filter((k) => !sameValue(before[k], after[k]));
}

/** The changed parts no answer names. */
export function unnamedChanges(changed: readonly string[], answers: ReadonlyArray<{ parts?: readonly string[] }>): string[] {
  const named = new Set(answers.flatMap((a) => a.parts ?? []));
  return changed.filter((p) => !named.has(p));
}

/** A key a review has not used yet: the form of its keys with a number above every one (p14), or null when they have none. */
export function nextKey(used: readonly string[]): string | null {
  let prefix: string | null = null;
  let max = 0;
  for (const k of used) {
    const m = /^([A-Za-z_-]*)(\d+)$/.exec(k);
    if (!m) continue;
    prefix ??= m[1]!;
    if (m[1] === prefix) max = Math.max(max, Number(m[2]));
  }
  return prefix === null ? null : `${prefix}${max + 1}`;
}

/** An issue of a review, as the critic gives it. */
export interface ReviewedIssue {
  key: string;
  severity: string;
  parts: readonly string[];
  unsettled: string | null;
  late_reason: string | null;
}

/** What a review of `version` is checked against: the review of the version before, and what the revision changed. */
export interface ReviewContext {
  version: number;
  /** The keys of the review of the version before; null when this is the first review. */
  previous: readonly string[] | null;
  /** Every key an earlier review of it used. */
  used: readonly string[];
  /** The parts that changed since the version before. */
  changed: readonly string[];
  blocking: readonly string[];
}

/** The review context of a loop's latest version (`versions`, from 1), given each earlier review's version and keys. */
export function reviewContext<B extends object>(versions: readonly B[], reviews: ReadonlyArray<{ version: number; issues: ReadonlyArray<{ id: string }> }>, parts: readonly string[],
  blocking: readonly string[], extra: readonly string[] = []): ReviewContext {
  const version = versions.length;
  const before = reviews.find((r) => r.version === version - 1);
  const changed = version >= 2 ? changedParts(versions[version - 2] as Record<string, unknown>, versions[version - 1] as Record<string, unknown>, parts) : [];
  return {
    version, previous: before ? before.issues.map((x) => x.id) : null, used: reviews.flatMap((r) => r.issues.map((x) => x.id)),
    changed: [...changed, ...extra], blocking,
  };
}

/** An issue as agentduo keeps it: why it is still open only when kept, the late reason only when new. */
export function keptIssue<S extends string, K extends string>(x: Omit<ReviewedIssue, "severity"> & { severity: S; kind: K; issue: string }, c: ReviewContext) {
  const kept = !!c.previous?.includes(x.key);
  return {
    id: x.key, severity: x.severity, kind: x.kind, issue: x.issue.trim(), parts: [...x.parts],
    unsettled: kept ? x.unsettled?.trim() || null : null, late: !kept && c.previous ? x.late_reason?.trim() || null : null,
  };
}

/**
 * What is wrong with a review's issues. Each names its parts. A revision is reviewed on what it changed: a kept id says
 * why the answer does not settle it, a new concern has a new key and is about a part the revision changed; one about
 * parts it left alone is taken only when critical, with the reason it was not raised before.
 */
export function reviewProblems(issues: readonly ReviewedIssue[], c: ReviewContext): string[] {
  const problems: string[] = [];
  const next = nextKey(c.used);
  const fresh = next ? ` (${next} or above)` : ", one no review of it used";
  issues.forEach((x, i) => {
    const at = `issues[${i}] (${x.key})`;
    if (!x.parts.length) problems.push(`${at}.parts: name the parts the issue is about`);
    if (!c.previous) return;
    if (c.previous.includes(x.key)) {
      if (!x.unsettled?.trim()) {
        problems.push(`${at} keeps an issue of your review of v${c.version - 1}: say in unsettled why the PI's answer and change do not settle it as ` +
          `you raised it; a concern that is left after the fix, or that the fix brings, is a new issue with a new key${fresh}`);
      }
      return;
    }
    if (c.used.includes(x.key)) {
      problems.push(`${at}: ${x.key} was an issue of an earlier review that a revision settled; a new concern takes a new key${fresh}`);
    } else if (x.parts.length && !x.parts.some((p) => c.changed.includes(p)) && (x.severity !== "critical" || !x.late_reason?.trim())) {
      problems.push(`${at} is a new issue on ${x.parts.join(", ")}, which v${c.version} did not change: a revision is reviewed on what it changed ` +
        `(${c.changed.join(", ") || "nothing"}). Leave it out, unless it is critical (what is there cannot be used as it stands); then say in ` +
        `late_reason why you did not raise it on v${c.version - 1}`);
    }
  });
  return problems;
}

/** A part's text in the units a diff compares: a text's sentences, a list's items (each marked •) cut the same way. */
export function diffUnits(v: unknown): string[] {
  const sentences = (t: string) => t.split(/\n+|(?<=[.;!?])\s+(?=\S)/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (Array.isArray(v)) return v.flatMap((item) => sentences(typeof item === "string" ? item : JSON.stringify(item)).map((x, i) => (i ? x : `• ${x}`)));
  return v === null || v === undefined ? [] : sentences(typeof v === "string" ? v : JSON.stringify(v));
}

/** The units that differ between `a` and `b` (a longest common subsequence): `- ` removed, `+ ` added, unchanged runs counted. */
export function unitDiff(a: readonly string[], b: readonly string[]): string {
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const out: string[] = [];
  let same = 0;
  const flush = () => {
    if (same) out.push(`  (${same} unchanged)`);
    same = 0;
  };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      same++;
      i++;
      j++;
    } else if (j < m && (i >= n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      flush();
      out.push(`+${b[j] ? ` ${b[j]}` : ""}`);
      j++;
    } else {
      flush();
      out.push(`-${a[i] ? ` ${a[i]}` : ""}`);
      i++;
    }
  }
  if (out.length) flush();
  return out.join("\n");
}

/** Each changed part's diff, under its title and the answers that changed it. */
export function partsDiff(before: object, after: object, changed: readonly string[], answers: readonly RevisionAnswer[], title: (part: string) => string = (p) => p): string {
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  return changed.filter((p) => p in b || p in a).map((p) => {
    const by = answers.filter((x) => x.parts?.includes(p)).map((x) => x.issue);
    return `### ${title(p)}${by.length ? ` (for ${by.join(", ")})` : ""}\n${unitDiff(diffUnits(b[p]), diffUnits(a[p])) || "(white space only)"}`;
  }).join("\n");
}

/** For the critic: what the revision changed from the version before, and the answers that changed each part. */
export function changesText(version: number, changed: readonly string[], all: readonly string[], answers: readonly RevisionAnswer[], detail = ""): string {
  const by = (p: string) => answers.filter((a) => a.parts?.includes(p)).map((a) => a.issue);
  const kept = all.filter((p) => !changed.includes(p));
  return [
    `## What changed from v${version - 1}`,
    changed.length ? `Changed: ${changed.map((p) => (by(p).length ? `${p} (for ${by(p).join(", ")})` : p)).join("; ")}.` : `Nothing changed: every part is as v${version - 1} had it.`,
    changed.length && kept.length ? `Unchanged, as v${version - 1} had them: ${kept.join(", ")}.` : "",
    detail,
  ].filter(Boolean).join("\n");
}

/** An answer for a prompt: its issue, the parts it changed, its words. */
export const answerLine = (a: RevisionAnswer): string =>
  `- ${a.issue}${a.parts ? (a.parts.length ? ` (changed: ${a.parts.join(", ")})` : " (changed nothing)") : ""}: ${a.answer}`;

/** An issue for a prompt: its id, severity, kind and parts, its words, and why it is still open when kept. */
export const reviewIssueLine = (x: { id: string; severity: string; kind: string; issue: string; parts?: readonly string[]; unsettled?: string | null }): string =>
  `- ${x.id} [${x.severity}, ${x.kind}${x.parts?.length ? `; ${x.parts.join(", ")}` : ""}] ${x.issue}${x.unsettled ? `\n  Still open: ${x.unsettled}` : ""}`;

const MAX_FILES_DIFF = 16_000;

/**
 * What changed in a folder's text files (`before`, `after`: path → text, null for a binary or large one), line by
 * line, at most MAX_FILES_DIFF characters: past that, the files themselves are to be read.
 */
export function filesDiff(before: Readonly<Record<string, string | null>>, after: Readonly<Record<string, string | null>>, prefix = ""): string {
  const lines = (t: string) => t.replace(/\r\n/g, "\n").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l, i, all) => l || i < all.length - 1);
  const out: string[] = [];
  for (const f of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const a = before[f];
    const b = after[f];
    if (a === b && f in before && f in after) continue;
    if (!(f in after)) out.push(`### ${prefix}${f} (removed)`);
    else if (a === null || b === null) out.push(`### ${prefix}${f}${f in before ? "" : " (new)"}\n(binary or large: read it)`);
    else out.push(`### ${prefix}${f}${f in before ? "" : " (new)"}\n${unitDiff(f in before ? lines(a ?? "") : [], lines(b ?? "")) || "(white space only)"}`);
  }
  const text = out.join("\n");
  return text.length > MAX_FILES_DIFF ? `${text.slice(0, MAX_FILES_DIFF)}\n… (cut: read the files for the rest)` : text;
}

