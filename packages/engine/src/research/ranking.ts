// Ranking the ideas (pure): two whole rankings, in opposite presentation orders, by critics on different CLIs, merged by
// mean rank and then mean score. A pair next to the shortlist's cut that the rankings order oppositely is contested; a
// duel both critics agree on settles it, a split one leaves it for the user to see. No Elo: it would look more exact
// than a judge that agrees with experts about half the time.
import type { Duel, Ranking } from "./model.js";

export interface RankedIdea {
  idea: string;
  meanRank: number;
  meanScore: number;
  contested: boolean;
}

/** How far from the shortlist's cut (in places, either side) a disagreement makes a pair contested. */
const NEAR_CUT = 2;

const pairKey = (a: string, b: string): string => [a, b].sort().join("|");

function base(ideas: readonly string[], rankings: readonly Ranking[]): RankedIdea[] {
  const rows = ideas.map((idea) => {
    const ranks = rankings.map((r) => {
      const i = r.order.indexOf(idea);
      return i < 0 ? r.order.length + 1 : i + 1;
    });
    const scores = rankings.flatMap((r) => {
      const s = Object.values(r.scores[idea] ?? {});
      return s.length ? [s.reduce((a, b) => a + b, 0) / s.length] : [];
    });
    return {
      idea, meanRank: ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : 0,
      meanScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0, contested: false,
    };
  });
  return rows.sort((a, b) => a.meanRank - b.meanRank || b.meanScore - a.meanScore || a.idea.localeCompare(b.idea, undefined, { numeric: true }));
}

/** The pairs across the cut, near it, that two rankings order oppositely: in the order they stand. */
function disagreements(order: readonly RankedIdea[], rankings: readonly Ranking[], shortlist: number): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const lo = Math.max(0, shortlist - NEAR_CUT);
  const hi = Math.min(order.length, shortlist + NEAR_CUT);
  for (let i = lo; i < Math.min(shortlist, hi); i++) {
    for (let j = shortlist; j < hi; j++) {
      const a = order[i]!.idea;
      const b = order[j]!.idea;
      const sides = new Set(rankings.filter((r) => r.order.includes(a) && r.order.includes(b)).map((r) => r.order.indexOf(a) < r.order.indexOf(b)));
      if (sides.size > 1) out.push([a, b]);
    }
  }
  return out;
}

/** The ideas merged into one order, with the pairs still contested after the duels. */
export function aggregate(ideas: readonly string[], rankings: readonly Ranking[], duels: readonly Duel[], shortlist: number): { order: RankedIdea[]; contested: Array<[string, string]> } {
  const order = base(ideas, rankings);
  const contested: Array<[string, string]> = [];
  for (const [a, b] of disagreements(order, rankings, shortlist)) {
    const judged = duels.filter((d) => pairKey(...d.pair) === pairKey(a, b));
    const winners = new Set(judged.map((d) => d.winner));
    const judges = new Set(judged.map((d) => d.by));
    const needed = Math.min(2, new Set(rankings.map((r) => r.by)).size);
    if (winners.size === 1 && judges.size >= needed) {
      const winner = [...winners][0]!;
      const loser = winner === a ? b : a;
      const wi = order.findIndex((x) => x.idea === winner);
      const li = order.findIndex((x) => x.idea === loser);
      if (wi > li) [order[wi], order[li]] = [order[li]!, order[wi]!];
      continue;
    }
    contested.push([a, b]);
    for (const x of order) if (x.idea === a || x.idea === b) x.contested = true;
  }
  return { order, contested };
}

/** The contested pairs no critic has judged yet, at most `max` (counting the pairs judged already). */
export function duelsNeeded(ideas: readonly string[], rankings: readonly Ranking[], duels: readonly Duel[], shortlist: number, max: number): Array<[string, string]> {
  const judged = new Set(duels.map((d) => pairKey(...d.pair)));
  const room = Math.max(0, max - judged.size);
  return aggregate(ideas, rankings, duels, shortlist).contested.filter(([a, b]) => !judged.has(pairKey(a, b))).slice(0, room);
}
