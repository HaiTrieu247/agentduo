// The dossier (pure): what a research run hands the user, rendered from its state alone. README.md gives the outcome, the
// advisor's summary, the table of what was checked and who did what; the other files hold the brief, the survey, the
// gaps, the ideas, a plan per chosen idea, and the two ledgers. Every [C…] and [S…] in it must name a ledger entry.
import { danglingMarkers } from "./claims.js";
import type { Claim, Gap, Idea, IdeaPlan, ResearchBrief, ResearchState, Source, SourceStatus, SupportVerdict } from "./model.js";
import { aggregate } from "./ranking.js";

export interface CheckTable {
  sources: Record<SourceStatus, number>;
  /** Statements in force (not withdrawn), by the critic's verdict. */
  claims: Record<SupportVerdict, number>;
  /** What the critic read for them. */
  basis: { full_text: number; abstract: number; none: number };
  /** Statements in force whose pointers agentduo's own check found wrong. */
  mechanical: number;
  /** Items judged on their author's CLI. */
  sameCli: number;
  withdrawn: number;
}

const inForce = (claims: readonly Claim[]): Claim[] => claims.filter((c) => !c.withdrawn);

/** Items a critic judged on their author's CLI, as the dossier names them. */
function sameCliItems(s: ResearchState): string[] {
  return [
    ...inForce(s.claims).filter((c) => c.check.sameCli).map((c) => `${c.id} (statement)`),
    ...s.gaps.filter((g) => g.check?.sameCli).map((g) => `${g.id} (gap)`),
    ...s.ideas.filter((i) => i.novelty?.sameCli).map((i) => `${i.id} (novelty)`),
    ...s.plans.flatMap((p) => p.critiques.filter((c) => c.sameCli).map((c) => `plan of ${p.idea}, version ${c.version} (critique)`)),
  ];
}

export function checkTable(s: ResearchState): CheckTable {
  const sources: CheckTable["sources"] = { verified: 0, mismatch: 0, not_found: 0, unchecked: 0 };
  for (const x of s.sources) sources[x.check.status]++;
  const claims: CheckTable["claims"] = { supported: 0, partly: 0, unsupported: 0, unchecked: 0 };
  const basis: CheckTable["basis"] = { full_text: 0, abstract: 0, none: 0 };
  const live = inForce(s.claims);
  for (const c of live) {
    claims[c.check.status]++;
    basis[c.check.basis]++;
  }
  return {
    sources, claims, basis, mechanical: live.filter((c) => c.mechanical.length).length, sameCli: sameCliItems(s).length,
    withdrawn: s.claims.length - live.length,
  };
}

const SOURCE_LABEL: Record<SourceStatus, string> = { verified: "verified", mismatch: "another work", not_found: "not found", unchecked: "unchecked" };
const BASIS_LABEL = { full_text: "full text", abstract: "abstract", none: "unread" } as const;

/** A table cell: one line, no pipe that would end it. */
const cell = (text: string | number | null | undefined): string => String(text ?? "—").replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|");
const num = (n: number): string => String(Number(n.toFixed(2)));
const bullets = (items: readonly string[]): string => (items.length ? items.map((x) => `- ${x}`).join("\n") : "- (none)");

function brief(s: ResearchState): ResearchBrief | null {
  return s.briefs.find((b) => b.version === s.approvedBrief) ?? s.briefs.at(-1) ?? null;
}

function identLink(x: Source): string {
  if (x.ident.kind === "arxiv") return `[arXiv ${x.ident.value}](https://arxiv.org/abs/${x.ident.value})`;
  if (x.ident.kind === "doi") return `[doi:${x.ident.value}](https://doi.org/${x.ident.value})`;
  return x.ident.value;
}

function claimLine(c: Claim, sources: readonly Source[]): string {
  const flagged = c.check.status === "unsupported" || c.mechanical.length > 0;
  const refs = c.kind === "reported"
    ? c.sources.map((r) => `${r.source} ${SOURCE_LABEL[sources.find((x) => x.id === r.source)?.check.status ?? "unchecked"]}`).join(", ")
    : `rests on ${c.restsOn.join(", ")}`;
  const verdict = c.check.status === "unchecked" ? "not checked" : `${c.check.status} (${BASIS_LABEL[c.check.basis]})${c.check.note ? `: ${c.check.note}` : ""}`;
  const mech = c.mechanical.length ? ` · agentduo: ${c.mechanical.join("; ")}` : "";
  return `- **${c.id}** ${flagged ? "⚠ " : ""}${c.text} — ${refs} · ${verdict}${mech}`;
}

const claimsIn = (s: ResearchState, where: string): string[] => inForce(s.claims).filter((c) => c.in === where).map((c) => claimLine(c, s.sources));

function outcome(s: ResearchState): string {
  if (s.outcome === "planned") {
    const ids = s.plans.filter((p) => p.status !== "dropped").map((p) => p.idea);
    const dropped = s.plans.filter((p) => p.status === "dropped").map((p) => p.idea);
    return `a plan for ${ids.length} idea${ids.length === 1 ? "" : "s"}${ids.length ? ` (${ids.join(", ")})` : ""}` +
      `${dropped.length ? `; ${dropped.length} dropped at your request (${dropped.join(", ")})` : ""}`;
  }
  if (s.outcome === "no_idea") return s.chosen?.length === 0 && s.ideas.some((i) => live(i)) ? "no idea to plan: you chose none" : "no idea to plan: none was new enough";
  return "not finished";
}

/** An idea still in the running: not a duplicate, and not known (unless it is the user's own). */
const live = (i: Idea): boolean => !i.duplicateOf && !(i.origin === "team" && i.novelty?.verdict === "known");

function readme(s: ResearchState, t: CheckTable): string {
  const b = brief(s);
  const same = sameCliItems(s);
  return [
    `# ${b?.title ?? s.request}`, "",
    `> ${b?.question ?? s.request}`, "",
    `**Outcome:** ${outcome(s)}`, "",
    s.summary ?? "", "",
    "## What was checked", "",
    "| | |", "|---|---|",
    `| Sources | ${t.sources.verified} verified · ${t.sources.mismatch} another work · ${t.sources.not_found} not found · ${t.sources.unchecked} unchecked |`,
    `| Statements | ${t.claims.supported} supported · ${t.claims.partly} partly · ${t.claims.unsupported} unsupported · ${t.claims.unchecked} not checked |`,
    `| Read for the check | ${t.basis.full_text} full text · ${t.basis.abstract} abstract only · ${t.basis.none} unread |`,
    `| agentduo's own check | ${t.mechanical} statement(s) with a pointer that fails |`,
    `| Withdrawn by their author | ${t.withdrawn} |`, "",
    "A source is *verified* when agentduo found its identifier and the title matched; *another work* when the identifier is a different work.",
    "A statement is judged by a critic on the other CLI than its author's, against the source's full text when it could open it, else its abstract.", "",
    "## Who did what", "",
    "| Member | Role | CLI | Model |", "|---|---|---|---|",
    ...s.members.map((m) => `| ${cell(m.name)} | ${m.role} | ${m.cli} | ${cell(m.model)} |`), "",
    same.length ? same.map((x) => `- ${x} was judged on its author's CLI`).join("\n") : "- Every item was judged on another CLI than its author's.", "",
    "Your decisions:", "",
    bullets(s.decisions.map((d) => `${d.at.slice(0, 10)} — ${d.text}${d.by === "autopilot" ? " (by the autopilot)" : ""}`)), "",
    "## Files", "",
    "- [brief.md](brief.md), [survey.md](survey.md), [gaps.md](gaps.md), [ideas.md](ideas.md)",
    ...s.plans.map((p) => `- [plans/${p.idea}.md](plans/${p.idea}.md)`),
    "- [sources.md](sources.md) (and sources.json, claims.json)", "",
  ].join("\n");
}

function briefFile(s: ResearchState): string {
  const b = brief(s);
  if (!b) return "# Brief\n\n(none)\n";
  return [
    `# Brief v${b.version}: ${b.title}`, "", `**Question:** ${b.question}`, "",
    "**Scope:**", bullets(b.scope), "", "**Out of scope:**", bullets(b.out_of_scope), "",
    "**Seeds:**", bullets(b.seeds), b.seeds_only ? "\nOnly the seeds were surveyed; nothing was searched.\n" : "",
    `**Evidence:** ${b.evidence}`, "",
    ...(b.contribution ? [`**What it should contribute:** ${b.contribution}`, ""] : []),
    ...(b.comparisons?.length ? ["**The comparisons the experiments must make:**", bullets(b.comparisons.map((c) => `${c.id}: ${c.question} (evidence: ${c.evidence})`)), ""] : []),
    "**Criteria for choosing ideas:**", bullets(b.criteria.map((c) => `${c.id}: ${c.criterion}`)), "",
    `**Cutoff:** ${b.cutoff ?? "none"}`, b.notes ? `\n${b.notes}` : "", "",
  ].join("\n");
}

function survey(s: ResearchState): string {
  const parts = ["# Survey", ""];
  for (const t of s.topics) {
    parts.push(`## ${t.id} · ${t.title}${t.gap ? ` (surveyed again for ${t.gap})` : ""}`, "", `By ${t.scout}. Questions:`, bullets(t.questions), "");
    if (t.summary) parts.push(t.summary, "");
    if (t.queries.length) parts.push(`Searched: ${t.queries.map((q) => `\`${q.replace(/`/g, "'")}\``).join(", ")}`, "");
    parts.push(...claimsIn(s, `survey:${t.id}`), "");
  }
  return parts.join("\n");
}

const VERDICT = (g: Gap): "open" | "closed" | "unclear" | "not checked" => g.check?.verdict ?? "not checked";

function gaps(s: ResearchState): string {
  const order = { open: 0, unclear: 1, "not checked": 2, closed: 3 } as const;
  const sorted = [...s.gaps].sort((a, b) => order[VERDICT(a)] - order[VERDICT(b)]);
  const parts = ["# Gaps", ""];
  for (const g of sorted) {
    parts.push(`## ${g.id} · ${g.statement} (${VERDICT(g)})`, "", `Kind: ${g.kind}. By ${g.by}.`, "", `**Why it is open:** ${g.whyOpen}`, "", `Nearest works: ${g.nearest.join(", ") || "none"}`);
    if (g.check?.verdict === "closed") parts.push(`Closed by: ${g.check.counter.join(", ") || "(no source named)"}`);
    if (g.check?.note) parts.push(`Critic (${g.check.by}): ${g.check.note}`);
    if (g.resurveyed) parts.push("It was surveyed again because it was unclear.");
    parts.push("", ...claimsIn(s, `gap:${g.id}`), "");
  }
  return parts.join("\n");
}

function ideas(s: ResearchState, shortlist: number): string {
  const alive = s.ideas.filter(live);
  const { order, contested } = aggregate(alive.map((i) => i.id), s.rankings, s.duels, shortlist);
  const byId = new Map(s.ideas.map((i) => [i.id, i]));
  const parts = ["# Ideas", "", "| Rank | Idea | Title | Mean rank | Mean score | Novelty | |", "|---|---|---|---|---|---|---|"];
  order.forEach((r, n) => {
    const i = byId.get(r.idea)!;
    const mark = [s.chosen?.includes(i.id) ? "chosen" : "", r.contested ? "contested" : "", i.origin === "user" ? "yours" : ""].filter(Boolean).join(", ");
    parts.push(`| ${n + 1} | ${i.id} | ${cell(i.title)} | ${num(r.meanRank)} | ${num(r.meanScore)} | ${i.novelty?.verdict ?? "not checked"} | ${mark} |`);
  });
  parts.push("", `Ranked by ${[...new Set(s.rankings.map((r) => `${r.by} (${r.cli})`))].join(" and ") || "nobody"}, in opposite presentation orders.`, "");
  if (contested.length) {
    parts.push("## Contested pairs", "", ...contested.map(([a, b]) => `- ${a} and ${b}: the critics order them differently`));
    for (const d of s.duels) parts.push(`  - ${d.by} prefers ${d.winner} in ${d.pair.join(" vs ")}: ${d.reason}`);
    parts.push("");
  }
  for (const r of order) {
    const i = byId.get(r.idea)!;
    parts.push(`## ${i.id} · ${i.title}`, "", `From ${i.gap ?? "no gap"}, by ${i.by}${i.origin === "user" ? " (your idea)" : ""}, round ${i.round}.`, "",
      `**Hypothesis:** ${i.hypothesis}`, "", `**Prediction:** ${i.prediction}`, "", `**Approach:** ${i.approach}`, "",
      "**How it differs from the nearest works:**", bullets(i.nearest.map((n) => `${n.source}: ${n.difference}`)), "");
    if (i.novelty) parts.push(`Novelty (${i.novelty.by}): ${i.novelty.verdict}${i.novelty.note ? `: ${i.novelty.note}` : ""}${i.novelty.closest.length ? ` (closest: ${i.novelty.closest.join(", ")})` : ""}`, "");
    parts.push(...claimsIn(s, `idea:${i.id}`), "");
  }
  const dropped = s.ideas.filter((i) => !live(i));
  parts.push("## Dropped", "", bullets(dropped.map((i) => i.duplicateOf
    ? `${i.id} · ${i.title}: a duplicate of ${i.duplicateOf}`
    : `${i.id} · ${i.title}: known (${[i.novelty?.note, i.novelty?.closest.length ? `closest: ${i.novelty.closest.join(", ")}` : ""].filter(Boolean).join("; ")})`)), "");
  return parts.join("\n");
}

function planFile(s: ResearchState, p: IdeaPlan): string {
  const i = s.ideas.find((x) => x.id === p.idea);
  if (!p.versions.length) return `# Plan for ${p.idea}${i ? ` · ${i.title}` : ""}\n\n**Status:** ${p.status === "dropped" ? "dropped at your request before its first version" : "not written yet"}\n`;
  const version = p.frozen?.version ?? p.versions.length;
  const body = p.versions[version - 1] ?? p.versions.at(-1)!;
  const last = p.critiques.at(-1);
  const status = p.status === "frozen" ? `frozen (version ${p.frozen!.version}, digest ${p.frozen!.digest})`
    : p.status === "contested" ? `contested: ${last?.issues.length ?? 0} open issue(s)`
    : p.status === "dropped" ? `dropped at your request after version ${p.dropped?.version ?? p.versions.length} (its last version below, as it was)` : "drafting";
  const parts = [
    `# Plan for ${p.idea}${i ? ` · ${i.title}` : ""}`, "", `**Status:** ${status}`, "",
    `**Hypothesis:** ${body.hypothesis}`, "", "**Predictions:**", bullets(body.predictions), "",
    `**Supports it:** ${body.supports}`, "", `**Refutes it:** ${body.refutes}`, "",
    "**Baselines:**", bullets(body.baselines), "", "**Data:**", bullets(body.data), "", "**Metrics:**", bullets(body.metrics), "",
    "**Ablations:**", bullets(body.ablations), "", "**Threats to validity:**", bullets(body.threats), "",
    "**Steps:**", bullets(body.steps), "", `**Compute:** ${body.compute}`, "", "**Risks:**", bullets(body.risks), "",
    "## Critique", "",
  ];
  for (const c of p.critiques) {
    parts.push(`Version ${c.version}, ${c.by}: ${c.verdict}${c.sameCli ? " (same CLI as its author)" : ""}`);
    for (const x of c.issues) parts.push(`- ${x.id} [${x.severity}, ${x.kind}] ${x.issue}`);
    parts.push("");
  }
  if (p.status === "contested" && last) parts.push("## Open issues", "", bullets(last.issues.map((x) => `${x.id}: ${x.issue}`)), "");
  parts.push(...claimsIn(s, `plan:${p.idea}`), "");
  return parts.join("\n");
}

function sourcesFile(s: ResearchState): string {
  return [
    "# Sources", "", "| Id | Title | Year | Identifier | Status | Note |", "|---|---|---|---|---|---|",
    ...s.sources.map((x) => `| ${x.id} | ${cell(x.check.canonical?.title ?? x.claimed.title)} | ${cell(x.check.canonical?.year ?? x.claimed.year)} | ${cell(identLink(x))} | ${SOURCE_LABEL[x.check.status]} | ${cell(x.check.note ?? "")} |`), "",
  ].join("\n");
}

/** The dossier's files, by path relative to its folder. */
export function renderDossier(s: ResearchState, o: { shortlist?: number } = {}): Record<string, string> {
  const files: Record<string, string> = {
    "README.md": readme(s, checkTable(s)), "brief.md": briefFile(s), "survey.md": survey(s), "gaps.md": gaps(s), "ideas.md": ideas(s, o.shortlist ?? 5),
  };
  for (const p of s.plans) files[`plans/${p.idea}.md`] = planFile(s, p);
  files["sources.md"] = sourcesFile(s);
  files["sources.json"] = `${JSON.stringify(s.sources, null, 2)}\n`;
  files["claims.json"] = `${JSON.stringify(s.claims, null, 2)}\n`;
  return files;
}

/** Every marker of the dossier that no ledger holds, by file. */
export function dossierProblems(s: ResearchState): string[] {
  const out: string[] = [];
  for (const [path, text] of Object.entries(renderDossier(s))) {
    if (!path.endsWith(".md")) continue;
    for (const t of danglingMarkers(text, s.sources, s.claims)) out.push(`${path}: [${t}] is not in the ledger`);
  }
  return out;
}
