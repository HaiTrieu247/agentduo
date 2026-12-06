// What a crew run's members run with on their CLIs (model, effort, args) follows the configuration while the run goes on.
// A run keeps its makeup as it started (config.json: who plays which role, on which CLI, at which level), since its
// sessions, names and checks rest on it; each member's profile is taken from the configuration in force, from the
// member's next call (`followProfiles`), and kept in the run's state (`CrewProfiles`), so a resume keeps it. Team and
// research share it.

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { modelName } from "../chat/commands.js";

/** What a member's calls run with on its CLI. */
export interface MemberProfile {
  model: string | null;
  effort: string | null;
  args: string[];
}

/** A member as a run holds it: who it is, and what its calls run with. */
export interface ProfiledMember extends MemberProfile {
  name: string;
  role: string;
  backend: string;
}

/** What a crew run's state keeps of it. */
export interface CrewProfiles {
  /** Each member's profile since the run followed a configuration that changed it; absent: config.json's. */
  profiles?: Record<string, MemberProfile>;
  /** The digest of the members of the configuration the run last followed (absent: none yet). */
  followed?: string;
}

export interface ProfileChange {
  member: string;
  from: MemberProfile;
  to: MemberProfile;
}

export interface ProfileFollow {
  /** The members whose profile changed, in the run's order. */
  changes: ProfileChange[];
  /** What the configuration changes in the run's makeup, which the run keeps (new runs take it). */
  kept: string[];
}

const profileOf = (m: MemberProfile): MemberProfile => ({ model: m.model, effort: m.effort, args: [...m.args] });

/** Sets each member's profile from the run's own (its state's `profiles`). */
export function applyProfiles(members: ProfiledMember[], state: CrewProfiles): void {
  for (const m of members) {
    const p = state.profiles?.[m.name];
    if (p) Object.assign(m, profileOf(p));
  }
}

/**
 * Takes into `members` (in place: the run's calls read them at each call) the profile of the member of `now` (the
 * configuration in force) with the same name, role and CLI. Every other difference is the run's makeup, which it keeps.
 */
export function followProfiles(members: ProfiledMember[], now: readonly ProfiledMember[]): ProfileFollow {
  const changes: ProfileChange[] = [];
  const kept: string[] = [];
  for (const m of members) {
    const n = now.find((x) => x.name === m.name);
    if (!n) {
      kept.push(`${m.name} stays in this run (the configuration has no ${m.name} now)`);
      continue;
    }
    if (n.role !== m.role || n.backend !== m.backend) {
      kept.push(`${m.name} stays ${m.role} on ${m.backend} in this run (the configuration has it ${n.role} on ${n.backend})`);
      continue;
    }
    const from = profileOf(m);
    const to = profileOf(n);
    if (isDeepStrictEqual(from, to)) continue;
    Object.assign(m, to);
    changes.push({ member: m.name, from, to });
  }
  for (const n of now) if (!members.some((m) => m.name === n.name)) kept.push(`${n.name} joins new runs only`);
  return { changes, kept };
}

/** The digest of what a configuration gives the members: the run follows it again only once it changed. */
export const membersDigest = (now: readonly ProfiledMember[]): string =>
  createHash("sha256").update(JSON.stringify(now.map((m) => [m.name, m.role, m.backend, m.model, m.effort, m.args]))).digest("hex").slice(0, 16);

/**
 * A run follows the configuration's `now` members (`followProfiles`), at most once per configuration (`state.followed`):
 * the profiles it took are kept in `state.profiles`. Returns what to tell the user (null: nothing new), and whether the
 * state changed.
 */
export function followConfiguration(members: ProfiledMember[], now: readonly ProfiledMember[], state: CrewProfiles, run: string): { text: string | null; changed: boolean } {
  const digest = membersDigest(now);
  if (state.followed === digest) return { text: null, changed: false };
  const { changes, kept } = followProfiles(members, now);
  state.followed = digest;
  if (changes.length) state.profiles = Object.fromEntries(members.map((m) => [m.name, profileOf(m)]));
  const lines = [
    ...(changes.length ? [`${run} takes the new configuration from each member's next call: ${changes.map(changeText).join("; ")}.`] : []),
    ...(kept.length ? [`It keeps its team as it started (new runs take the change): ${kept.join("; ")}.`] : []),
  ];
  return { text: lines.length ? lines.join("\n") : null, changed: true };
}

const shown = (v: string | null): string => v ?? "the CLI's default";

/** A change in words: `pi: model fable → opus, effort the CLI's default → xhigh`. */
/** A model with its version ("Opus 5.5", "Newest Opus (opus)"), or the CLI's default. */
const named = (model: string | null): string => (model ? modelName(model) : shown(model));

export function changeText(c: ProfileChange): string {
  const parts: string[] = [];
  if (c.from.model !== c.to.model) parts.push(`model ${named(c.from.model)} → ${named(c.to.model)}`);
  if (c.from.effort !== c.to.effort) parts.push(`effort ${shown(c.from.effort)} → ${shown(c.to.effort)}`);
  if (!isDeepStrictEqual(c.from.args, c.to.args)) parts.push(`args ${c.from.args.join(" ") || "none"} → ${c.to.args.join(" ") || "none"}`);
  return `${c.member}: ${parts.join(", ")}`;
}
