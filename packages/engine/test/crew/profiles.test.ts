import { describe, expect, it } from "vitest";
import { applyProfiles, followConfiguration, followProfiles, type CrewProfiles, type ProfiledMember } from "../../src/crew/profiles.js";

const member = (name: string, role: string, backend: string, model: string | null = null, effort: string | null = null, args: string[] = []): ProfiledMember =>
  ({ name, role, backend, model, effort, args });

describe("followProfiles", () => {
  it("takes the profile of the member with the same name, role and CLI, in place, and keeps every other difference", () => {
    const run = [member("pi", "pi", "claude", "fable"), member("scout-1", "scout", "claude", "sonnet"), member("critic-1", "critic", "codex"), member("gone", "scout", "codex")];
    const now = [
      member("pi", "pi", "claude", "opus", "xhigh", ["--x"]), member("scout-1", "scout", "claude", "sonnet"),
      member("critic-1", "critic", "claude", "opus"), member("scout-2", "scout", "codex"),
    ];
    const { changes, kept } = followProfiles(run, now);
    expect(changes).toEqual([{ member: "pi", from: { model: "fable", effort: null, args: [] }, to: { model: "opus", effort: "xhigh", args: ["--x"] } }]);
    expect(run[0]).toMatchObject({ model: "opus", effort: "xhigh", args: ["--x"] });
    // The CLI stays the run's, so does the profile of a member whose CLI changed.
    expect(run[2]).toMatchObject({ backend: "codex", model: null });
    expect(kept).toEqual([
      "critic-1 stays critic on codex in this run (the configuration has it critic on claude)",
      "gone stays in this run (the configuration has no gone now)",
      "scout-2 joins new runs only",
    ]);
    // The args are the member's own copy.
    now[0]!.args.push("--y");
    expect(run[0]!.args).toEqual(["--x"]);
  });
});

describe("followConfiguration", () => {
  it("follows a configuration once, keeps what it took in the state, and says what changed in words", () => {
    const state: CrewProfiles = {};
    const run = [member("pi", "pi", "claude", "fable"), member("advisor", "advisor", "codex", null, "high")];
    const now = [member("pi", "pi", "claude", "opus", "xhigh"), member("advisor", "advisor", "codex", null, "high", ["-c", "x=1"])];
    expect(followConfiguration(run, now, state, "This research run")).toEqual({
      text: "This research run takes the new configuration from each member's next call: pi: model Newest Fable (fable) → Newest Opus (opus), effort the CLI's default → xhigh; advisor: args none → -c x=1.",
      changed: true,
    });
    expect(state.profiles).toEqual({ pi: { model: "opus", effort: "xhigh", args: [] }, advisor: { model: null, effort: "high", args: ["-c", "x=1"] } });
    expect(followConfiguration(run, now, state, "This research run")).toEqual({ text: null, changed: false });
    // A later process: the run's members from its config.json, then what it took.
    const later = [member("pi", "pi", "claude", "fable"), member("advisor", "advisor", "codex", null, "high")];
    applyProfiles(later, state);
    expect(later).toEqual(run);
    // The configuration back as it was: followed again.
    expect(followConfiguration(later, [member("pi", "pi", "claude", "fable"), member("advisor", "advisor", "codex", null, "high")], state, "This research run").text)
      .toBe("This research run takes the new configuration from each member's next call: pi: model Newest Opus (opus) → Newest Fable (fable), effort xhigh → the CLI's default; advisor: args -c x=1 → none.");
  });

  it("records a configuration with nothing to take, and says nothing of it", () => {
    const state: CrewProfiles = {};
    const run = [member("pi", "pi", "claude", "opus")];
    expect(followConfiguration(run, [member("pi", "pi", "claude", "opus")], state, "This team run")).toEqual({ text: null, changed: true });
    expect(state.profiles).toBeUndefined();
    expect(state.followed).toMatch(/^[0-9a-f]{16}$/);
  });
});
