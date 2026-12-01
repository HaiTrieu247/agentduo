import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ResearchStore } from "../../src/research/state.js";
import { tempDir } from "../helpers/tmp.js";

let t: { path: string; cleanup(): void };
beforeEach(() => {
  t = tempDir();
});
afterEach(() => t.cleanup());

describe("a research run saved before the advisor told its milestones", () => {
  it("counts every phase it ended as told, so the advisor does not tell it again; a hand-over waiting for its outputs is still told", () => {
    const { store } = ResearchStore.create(t.path, "What is known about X?");
    const saved = JSON.parse(readFileSync(store.path("state.json"), "utf8")) as Record<string, unknown>;
    delete saved.told;
    writeFileSync(store.path("state.json"), JSON.stringify({ ...saved, answered: [2] }));
    expect(store.load().told).toEqual(["phase 2"]);
    // A new run starts with nothing told.
    expect(ResearchStore.create(t.path, "Another question?").state.told).toEqual([]);
  });
});
