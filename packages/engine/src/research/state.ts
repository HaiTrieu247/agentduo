// A research run's folder: <runs>/research/<id>/ with state.json (saved whole after every change), the configuration
// and identities it started with, its logs, the user's files, and the dossier as it stands (dossier/).
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWrite, slugify, stamp } from "../workflow/state.js";
import type { Experiment, IdeaPlan, ResearchBrief, ResearchState } from "./model.js";

export const RESEARCH_STATE_VERSION = 1;

export const researchDir = (runsDir: string): string => join(runsDir, "research");

export const nowIso = (): string => new Date().toISOString();

export function newResearchState(id: string, request: string): ResearchState {
  const at = nowIso();
  return {
    version: RESEARCH_STATE_VERSION, kind: "research", id, request, phase: "BRIEF", createdAt: at, updatedAt: at,
    briefs: [], approvedBrief: null, topics: [], sources: [], claims: [], gaps: [], ideas: [], ideaRounds: 0, proposals: [], ideasIntroduced: false, sourcesRetried: false, rankings: [], duels: [], chosen: null,
    plans: [], summary: null, decisions: [], members: [], searchable: {}, searchNotes: {}, blocked: null, outcome: null, written: null,
    messages: [{ seq: 1, at, from: "user", text: request }], advisorSeen: 0, sessions: {}, clarifications: [], waiting: null,
    usage: { calls: 0, unpricedCalls: 0, costUsd: 0, tokens: 0, workSec: 0, byMember: {} }, budget: null, warnings: [], seq: 1,
    jobs: [], phases: [{ phase: "BRIEF", at }], report: null, ...laterStages(), told: [], autopilot: null,
  };
}

/** What phases 2 and 3 hold before they start (a run saved before they existed holds none of it). */
export const laterStages = (): Pick<ResearchState, "stage" | "gates" | "runSetups" | "approvedRunSetup" | "experiments" | "batches" | "runs" | "compute" |
  "deviations" | "paperSetups" | "approvedPaperSetup" | "paper" | "answered"> => ({
  stage: 1, gates: [], runSetups: [], approvedRunSetup: null, experiments: [], batches: [], runs: [], compute: { sec: 0, limitHours: null },
  deviations: [], paperSetups: [], approvedPaperSetup: null, paper: null, answered: [],
});

/** The next number of the run's sequence (messages, request ids). */
export const nextSeq = (state: ResearchState): number => ++state.seq;

export const latestBrief = (state: ResearchState): ResearchBrief | null => state.briefs.at(-1) ?? null;
export const approvedBrief = (state: ResearchState): ResearchBrief | null => state.briefs.find((b) => b.version === state.approvedBrief) ?? null;

/** The idea whose plan an experiment follows: its own, or, for one a simulated review added (I1-RC5), its parent's. */
export const planIdea = (e: Pick<Experiment, "idea" | "review">): string => e.review?.parent ?? e.idea;
/** An experiment's plan (its parent's, for one a simulated review added). */
export const planOf = (state: ResearchState, e: Pick<Experiment, "idea" | "review">): IdeaPlan | undefined => state.plans.find((p) => p.idea === planIdea(e));

export class ResearchStore {
  readonly dir: string;

  constructor(readonly runsDir: string, readonly id: string) {
    this.dir = join(researchDir(runsDir), id);
  }

  static create(runsDir: string, request: string, now = new Date()): { store: ResearchStore; state: ResearchState } {
    const base = `${stamp(now)}-${slugify(request) || "research"}`;
    let id = base;
    for (let n = 2; existsSync(join(researchDir(runsDir), id)); n++) id = `${base}-${n}`;
    const store = new ResearchStore(runsDir, id);
    mkdirSync(join(store.dir, "logs"), { recursive: true });
    const state = newResearchState(id, request);
    store.save(state);
    return { store, state };
  }

  static open(runsDir: string, id: string): ResearchStore {
    let name = id;
    if (id === "latest") {
      const all = ResearchStore.list(runsDir);
      if (!all.length) throw new Error(`no research runs in ${researchDir(runsDir)}`);
      name = all.at(-1)!.id;
    }
    const store = new ResearchStore(runsDir, name);
    if (!existsSync(store.path("state.json"))) throw new Error(`research run '${name}' not found in ${researchDir(runsDir)}`);
    return store;
  }

  /** Every research run, oldest first. */
  static list(runsDir: string): ResearchState[] {
    const dir = researchDir(runsDir);
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().flatMap((name) => {
      try {
        return [new ResearchStore(runsDir, name).load()];
      } catch {
        return [];
      }
    });
  }

  path(name: string): string {
    return join(this.dir, name);
  }

  load(): ResearchState {
    const state = JSON.parse(readFileSync(this.path("state.json"), "utf8")) as ResearchState;
    if (state.kind !== "research" || state.version !== RESEARCH_STATE_VERSION) throw new Error(`unsupported research state in ${this.dir}`);
    // A run saved before jobs, phases and the report were recorded.
    state.jobs ??= [];
    state.phases ??= [];
    state.report ??= null;
    // A run saved before phases 2 and 3 existed.
    for (const [key, value] of Object.entries(laterStages())) (state as unknown as Record<string, unknown>)[key] ??= value;
    // A run saved before the advisor told its milestones: a phase it ended was answered then, in agentduo's words.
    state.told ??= state.answered.map((n) => `phase ${n}`);
    state.autopilot ??= null;
    // An autopilot of before the SSH key question: a server it checked counts as said ready.
    if (state.autopilot) Object.assign(state.autopilot, { keyReady: state.autopilot.keyReady ?? !!state.autopilot.checked, serverProblem: state.autopilot.serverProblem ?? null, guided: state.autopilot.guided ?? false });
    return state;
  }

  save(state: ResearchState): void {
    state.updatedAt = nowIso();
    atomicWrite(this.path("state.json"), `${JSON.stringify(state, null, 2)}\n`);
  }

  writeJson(name: string, data: unknown): void {
    atomicWrite(this.path(name), `${JSON.stringify(data, null, 2)}\n`);
  }

  readJson<T>(name: string): T {
    return JSON.parse(readFileSync(this.path(name), "utf8")) as T;
  }

  /** The dossier as it stands, in the run's folder (refreshed after every phase). */
  writeDossier(files: Record<string, string | Uint8Array>): void {
    for (const [rel, text] of Object.entries(files)) {
      const path = join(this.dir, "dossier", ...rel.split("/"));
      mkdirSync(join(path, ".."), { recursive: true });
      atomicWrite(path, text);
    }
  }
}

/**
 * An experiment the approved work of a simulated review reopened or added, while that work goes on (phase 3): phase 2's
 * steps run for it, and for no other experiment.
 */
export function reworking(s: ResearchState, e: Pick<Experiment, "idea">): boolean {
  const r = s.paper?.rebuttal;
  const t = r?.triage;
  if (s.stage !== 3 || r?.step !== "working" || !t || "unavailable" in t || !r.approved) return false;
  const approved = new Set(r.approved.work);
  return t.work.some((w) => approved.has(w.id) && w.outcome === null && w.links?.experiment === e.idea);
}
