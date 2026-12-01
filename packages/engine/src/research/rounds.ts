// When a loop of critiqued versions (a plan, an experiment's contract, the paper) ends without the critic's agreement. A
// number of versions ends it at that version, as before; `until_agreed` goes on until the critic passes a version, and
// ends it only once the versions stop getting better, so a critic that always finds something new cannot keep it going
// for ever (a run's budget is unlimited unless you set one).
import { UNTIL_AGREED, type RoundLimit } from "./config.js";

/**
 * Versions that stopped getting better: the blocking issues of each version, the latest last, no fewer than the
 * version's before, twice in a row. Counts, not ids: a critic in a fresh session for each version numbers its issues anew.
 */
export function stalled(blocking: readonly number[]): boolean {
  const n = blocking.length;
  return n >= 3 && blocking[n - 1]! >= blocking[n - 2]! && blocking[n - 2]! >= blocking[n - 3]!;
}

/** Whether a loop still blocked after `version` is over: its last version reached, or (until agreed) it stalled. */
export function outOfRounds(limit: RoundLimit, version: number, blocking: readonly number[]): boolean {
  return limit === UNTIL_AGREED ? stalled(blocking) : version >= limit;
}

/** The limit in a prompt's words: "version 3 of at most 4", or "version 3; versions go on until the critic agrees". */
export function versionOf(version: number, limit: RoundLimit): string {
  return limit === UNTIL_AGREED
    ? `version ${version}; versions go on until the critic passes one, or stop once two in a row leave no fewer blocking issues`
    : `version ${version} of at most ${limit}`;
}
