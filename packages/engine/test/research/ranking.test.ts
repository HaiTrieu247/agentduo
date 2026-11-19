import { describe, expect, it } from "vitest";
import type { Duel, Ranking } from "../../src/research/model.js";
import { aggregate, duelsNeeded } from "../../src/research/ranking.js";

const ranking = (by: string, order: string[], score = 3): Ranking => ({
  by, cli: by.endsWith("codex") ? "codex" : "claude", reversed: false, order,
  scores: Object.fromEntries(order.map((id) => [id, { K1: score, K2: score }])), notes: {},
});

describe("aggregate", () => {
  it("orders by mean rank, then mean score, then id", () => {
    const r = aggregate(["I1", "I2", "I3"], [
      ranking("critic-codex", ["I2", "I1", "I3"]),
      { ...ranking("critic-claude", ["I1", "I2", "I3"]), scores: { I1: { K1: 5, K2: 5 }, I2: { K1: 2, K2: 2 }, I3: { K1: 1, K2: 1 } } },
    ], [], 2);
    expect(r.order.map((x) => [x.idea, x.meanRank])).toEqual([["I1", 1.5], ["I2", 1.5], ["I3", 3]]);
    expect(r.order[0]!.meanScore).toBe(4);
  });

  it("an idea a ranking left out counts as last in it", () => {
    const r = aggregate(["I1", "I2"], [ranking("a", ["I1"]), ranking("b", ["I1", "I2"])], [], 1);
    expect(r.order.map((x) => [x.idea, x.meanRank])).toEqual([["I1", 1], ["I2", 2]]);
  });

  it("a pair across the shortlist's cut that the rankings order oppositely is contested", () => {
    const r = aggregate(["I1", "I2", "I3", "I4"], [
      ranking("critic-codex", ["I1", "I2", "I3", "I4"]),
      ranking("critic-claude", ["I1", "I3", "I2", "I4"]),
    ], [], 2);
    expect(r.contested).toEqual([["I2", "I3"]]);
    expect(r.order.find((x) => x.idea === "I2")!.contested).toBe(true);
    expect(r.order.find((x) => x.idea === "I1")!.contested).toBe(false);
  });

  it("a pair both rankings agree on, or one away from the cut, is not contested", () => {
    const r = aggregate(["I1", "I2", "I3", "I4", "I5", "I6"], [
      ranking("a", ["I2", "I1", "I3", "I4", "I6", "I5"]),
      ranking("b", ["I1", "I2", "I3", "I4", "I5", "I6"]),
    ], [], 3);
    expect(r.contested).toEqual([]);
  });

  it("duels the critics agree on settle a pair, in the winner's favour; a split duel leaves it contested", () => {
    const rankings = [ranking("critic-codex", ["I1", "I2", "I3", "I4"]), ranking("critic-claude", ["I1", "I3", "I2", "I4"])];
    const agree: Duel[] = [
      { pair: ["I2", "I3"], by: "critic-codex", winner: "I3", reason: "r" },
      { pair: ["I2", "I3"], by: "critic-claude", winner: "I3", reason: "r" },
    ];
    const settled = aggregate(["I1", "I2", "I3", "I4"], rankings, agree, 2);
    expect(settled.order.map((x) => x.idea)).toEqual(["I1", "I3", "I2", "I4"]);
    expect(settled.contested).toEqual([]);
    const split: Duel[] = [agree[0]!, { ...agree[1]!, winner: "I2" }];
    expect(aggregate(["I1", "I2", "I3", "I4"], rankings, split, 2).contested).toEqual([["I2", "I3"]]);
  });
});

describe("duelsNeeded", () => {
  it("names the contested pairs not judged yet, at most max", () => {
    const rankings = [ranking("critic-codex", ["I1", "I2", "I3", "I4"]), ranking("critic-claude", ["I1", "I3", "I2", "I4"])];
    expect(duelsNeeded(["I1", "I2", "I3", "I4"], rankings, [], 2, 2)).toEqual([["I2", "I3"]]);
    expect(duelsNeeded(["I1", "I2", "I3", "I4"], rankings, [], 2, 0)).toEqual([]);
    const judged: Duel[] = [{ pair: ["I2", "I3"], by: "critic-codex", winner: "I2", reason: "r" }];
    expect(duelsNeeded(["I1", "I2", "I3", "I4"], rankings, judged, 2, 2)).toEqual([]);
  });
});
