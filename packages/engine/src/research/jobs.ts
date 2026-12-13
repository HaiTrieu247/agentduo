// Each member call of a research run, as the screens and the final report show it: who did what, on which CLI and
// model, in which state, for how long, with how many retries, and what came of it. agentduo writes every line here from
// the run's state and the call's validated result, never from an agent's own words. No Node: the screens read it too.
import type { Activity } from "../events.js";
import type { ResearchJobRecord, ResearchState } from "./model.js";
import type {
  AdvisorOut, CritiqueOut, GapCheckOut, GapsOut, IdeasOut, NoveltyOut, PlanOut, RankingOut, SupportOut, SurveyOut, TopicsOut,
} from "./turns.js";

/** The longest error a job keeps (its first line). */
const MAX_ERROR = 300;

const plural = (n: number, word: string, many = `${word}s`): string => `${n} ${n === 1 ? word : many}`;

/** What a job of `kind` about `unit` is asked to do, in a line. */
export function jobTitle(s: Pick<ResearchState, "topics" | "ideas" | "plans">, kind: string, unit: string | null): string {
  const topic = (id: string | null) => s.topics.find((t) => t.id === id);
  const idea = (id: string | null) => s.ideas.find((i) => i.id === id);
  switch (kind) {
    case "topics": return "Split the survey into topics";
    case "survey": return `Survey ${unit}${topic(unit) ? `: ${topic(unit)!.title}` : ""}`;
    case "fix": return `Fix the statements of ${unit}`;
    case "support": return unit === "gaps" ? "Check the gaps' statements against their sources" : `Check the statements of ${unit} against their sources`;
    case "gaps": return "Map the gaps";
    case "gap-check": return "Check that the gaps are still open";
    case "ideas": return `Propose ideas (round ${String(unit ?? "").replace(/^r/, "")})`;
    case "novelty": return unit === "user" ? "Judge the novelty of your ideas" : `Judge the novelty of the ideas of ${String(unit ?? "").replace(/^r\d+-/, "")}`;
    case "ranking": return `Rank the ideas (${String(unit ?? "").endsWith("reverse") ? "in reverse order" : "in order"})`;
    case "duel": return `Judge ${String(unit ?? "").replace(/^duel-/, "").split("|").join(" against ")} again`;
    case "plan": {
      const versions = s.plans.find((p) => p.idea === unit)?.versions.length ?? 0;
      return `Plan ${unit}, version ${versions + 1}${idea(unit) ? `: ${idea(unit)!.title}` : ""}`;
    }
    case "critique": {
      const versions = s.plans.find((p) => p.idea === unit)?.versions.length ?? 0;
      return `Criticise the plan for ${unit}, version ${versions}`;
    }
    default: return kind;
  }
}

/** The advisor's turn, by what it is for. */
export const ADVISOR_TITLE: Record<string, string> = {
  conversation: "Talk with you",
  ideas: "Introduce the ranked ideas",
  summary: "Summarise the dossier",
  search: "Tell you the scouts cannot search",
  failure: "Tell you a job failed",
  report: "Write the final report",
  run_setup: "Ask how and where to run the experiments",
  paper_setup: "Ask how to write the paper",
  handover: "Tell you what the runbook holds",
  experiments_done: "Tell you what the experiments found",
  development: "Tell you how development went",
  review_in: "Tell you what the reviewers said",
  paper_done: "Tell you the paper is done",
};

const count = <T extends string>(items: readonly T[], words: Record<T, string>): string =>
  (Object.keys(words) as T[]).map((k) => [k, items.filter((x) => x === k).length] as const).filter(([, n]) => n).map(([k, n]) => `${n} ${words[k]}`).join(", ");

/** What came of a job, in a line, from its validated result. */
export function jobResult(kind: string, data: unknown): string {
  switch (kind) {
    case "advisor": {
      const d = data as AdvisorOut;
      const said = d.message?.trim() ? "wrote to you" : "";
      const did = d.action.kind === "questions" ? `asked ${plural(d.action.questions.length, "question")}`
        : d.action.kind === "brief" || d.action.kind === "change_brief" ? `wrote a brief: ${d.action.brief.title}`
          : d.action.kind === "summary" ? "wrote the dossier's summary"
            : d.action.kind === "report" ? "wrote the final report"
              : d.action.kind === "run_setup" ? "wrote a run setup" : d.action.kind === "paper_setup" ? "wrote a paper setup"
                : d.action.kind === "send_back" ? `sent ${d.action.send_back.batch} back to its author` : "";
      return [said, did].filter(Boolean).join("; ") || "nothing to say";
    }
    case "topics": return plural((data as TopicsOut).topics.length, "topic");
    case "survey": case "fix": {
      const d = data as SurveyOut;
      const parts = [plural(d.sources.length, "source"), plural(d.claims.length, "statement")];
      if (d.withdrawn.length) parts.push(`${d.withdrawn.length} withdrawn`);
      if (!d.search.available) parts.push("could not search");
      return parts.join(", ");
    }
    case "support": {
      const v = (data as SupportOut).verdicts;
      return `${plural(v.length, "statement")} checked: ${count(v.map((x) => x.status), { supported: "supported", partly: "partly", unsupported: "unsupported" }) || "none"}`;
    }
    case "gaps": return plural((data as GapsOut).gaps.length, "gap");
    case "gap-check": {
      const v = (data as GapCheckOut).verdicts;
      return `${plural(v.length, "gap")} checked: ${count(v.map((x) => x.verdict), { open: "open", closed: "closed", unclear: "unclear" }) || "none"}`;
    }
    case "ideas": return plural((data as IdeasOut).ideas.length, "idea");
    case "novelty": {
      const v = (data as NoveltyOut).verdicts;
      return `${plural(v.length, "idea")} judged: ${count(v.map((x) => x.verdict), { novel: "novel", incremental: "incremental", known: "known" }) || "none"}`;
    }
    case "ranking": {
      const d = data as RankingOut;
      return `ranked ${plural(d.order.length, "idea")}${d.order.length ? `, ${d.order[0]} first` : ""}`;
    }
    case "duel": {
      const d = data as RankingOut;
      return d.duel ? `${d.duel.winner} wins` : "no winner";
    }
    case "plan": {
      const d = data as PlanOut;
      return d.answers.length ? `a revised plan, answering ${plural(d.answers.length, "issue")}` : "a plan";
    }
    case "critique": case "contract_check": {
      const d = data as CritiqueOut;
      const blocking = d.issues.filter((i) => i.severity === "critical" || i.severity === "high").length;
      return `${d.verdict === "pass" ? "passes" : "asks for a revision"}: ${plural(d.issues.length, "issue")}${blocking ? ` (${blocking} critical or high)` : ""}`;
    }
    case "contract": {
      const d = data as { contract: { metrics: unknown[]; runs: unknown[]; seeds: number } };
      return `a contract: ${plural(d.contract.metrics.length, "metric")}, ${plural(d.contract.runs.length, "required run")}, ${plural(d.contract.seeds, "seed")}`;
    }
    case "code": {
      const d = data as { files: string[]; batch: { runs: unknown[] } };
      return `${plural(d.files.length, "file")} of code; a batch of ${plural(d.batch.runs.length, "run")}`;
    }
    case "assets": {
      const d = data as { assets: unknown[]; batch: { runs: unknown[] } };
      return `${plural(d.assets.length, "asset")}; a batch of ${plural(d.batch.runs.length, "run")} to fetch and check them`;
    }
    case "dev": {
      const d = data as { version: string; protocol: string | null; code_reading?: string | null };
      if (d.code_reading) return "asks the critic to read the code";
      return d.protocol !== null ? "a revision of the protocol" : `a proposal of ${d.version.trim()}`;
    }
    case "evidence": {
      const d = data as { entries: Array<{ status: string }> };
      const n = (st: string) => d.entries.filter((x) => x.status === st).length;
      return [`${n("answered")} answered`, n("missing") ? `${n("missing")} missing a measurement` : "", n("open") ? `${n("open")} open` : ""].filter(Boolean).join(", ");
    }
    case "evidence_check": {
      const d = data as { verdict: string; issues: unknown[] };
      return `${d.verdict === "agree" ? "agrees" : "asks for a revision"}: ${plural(d.issues.length, "issue")}`;
    }
    case "run_review": {
      const d = data as { verdict: string; findings: unknown[] };
      return `${d.verdict}: ${plural(d.findings.length, "finding")}`;
    }
    case "paper": {
      const d = data as { title: string; sections: unknown[] };
      return `${d.title} (${plural(d.sections.length, "section")})`;
    }
    case "paper_review": {
      const d = data as { overall: number; issues: unknown[] };
      return `${d.overall}/10, ${plural(d.issues.length, "issue")}`;
    }
    case "read": {
      const d = data as { recommendation: number; confidence: number; comments: unknown[] };
      return `recommends ${d.recommendation}, confidence ${d.confidence}; ${plural(d.comments.length, "comment")}`;
    }
    case "chair_note": {
      const d = data as { decisive: unknown[] };
      return `an initial note naming ${plural(d.decisive.length, "decisive point")}`;
    }
    case "response": {
      const d = data as { answers: unknown[] };
      return plural(d.answers.length, "answer");
    }
    case "read_final": {
      const d = data as { recommendation: number; points: Array<{ status: string }> };
      const n = (st: string) => d.points.filter((x) => x.status === st).length;
      return `recommends ${d.recommendation}; ${n("resolved")} resolved, ${n("partly")} partly, ${n("open")} open`;
    }
    case "triage": {
      const d = data as { feedback: Array<{ disposition: string }>; work: unknown[]; errors: unknown[] };
      return `${plural(d.work.length, "item")} of work, ${plural(d.errors.length, "verified error")}; ${d.feedback.filter((x) => x.disposition === "declined").length} declined`;
    }
    case "meta_review": {
      const d = data as { recommendation: string; unresolved: unknown[] };
      return `${d.recommendation} (simulated); ${plural(d.unresolved.length, "concern")} unresolved`;
    }
    default: return "done";
  }
}

/** The first line of a failure, short enough for a row. */
export const jobError = (message: string): string => {
  const line = message.split("\n")[0]!.trim();
  return line.length > MAX_ERROR ? `${line.slice(0, MAX_ERROR - 1)}…` : line;
};

/** Counts an activity once (by id) as a search, a page fetched or a file read. */
export function countActivity(job: ResearchJobRecord, activity: Activity, seen: Set<string>): boolean {
  if (seen.has(activity.id)) return false;
  seen.add(activity.id);
  if (activity.kind === "search" && activity.web) job.searches++;
  else if (activity.kind === "read" && activity.web) job.fetches++;
  else if (activity.kind === "read") job.reads++;
  else return false;
  return true;
}

/** Seconds a job ran (to now while it runs). */
export const jobSeconds = (job: Pick<ResearchJobRecord, "startedAt" | "endedAt">, now = Date.now()): number =>
  Math.max(0, ((job.endedAt ? Date.parse(job.endedAt) : now) - Date.parse(job.startedAt)) / 1000);

/** A duration as a person reads it: 45 s, 3 min, 1 h 12 min. */
export function duration(sec: number): string {
  if (sec < 60) return `${Math.round(sec)} s`;
  const min = Math.round(sec / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}
