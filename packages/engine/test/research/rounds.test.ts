// When a loop of critiqued versions (a plan, a contract, the paper) ends without the critic's agreement.
import { describe, expect, it } from "vitest";
import { outOfRounds, stalled, versionOf } from "../../src/research/rounds.js";

describe("research rounds", () => {
  it("a number of versions ends the loop at that version, whatever the issues", () => {
    expect(outOfRounds(3, 2, [5, 4])).toBe(false);
    expect(outOfRounds(3, 3, [5, 4, 1])).toBe(true);
    expect(outOfRounds(1, 1, [2])).toBe(true);
  });

  it("until agreed, the loop ends only once two versions in a row leave no fewer blocking issues", () => {
    expect(outOfRounds("until_agreed", 9, [9, 8, 7, 6, 5, 4, 3, 2, 1])).toBe(false);
    expect(outOfRounds("until_agreed", 2, [1, 1])).toBe(false);
    expect(outOfRounds("until_agreed", 3, [2, 1, 1])).toBe(false);
    expect(outOfRounds("until_agreed", 4, [2, 1, 1, 1])).toBe(true);
    expect(outOfRounds("until_agreed", 3, [1, 2, 3])).toBe(true);
    // A better version in between starts the count again.
    expect(stalled([3, 3, 2, 2])).toBe(false);
    expect(stalled([3, 3, 2, 2, 2])).toBe(true);
  });

  it("says the limit in a prompt's words", () => {
    expect(versionOf(3, 4)).toBe("version 3 of at most 4");
    expect(versionOf(3, "until_agreed")).toBe("version 3; versions go on until the critic passes one, or stop once two in a row leave no fewer blocking issues");
  });
});
