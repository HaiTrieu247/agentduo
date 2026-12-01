// The right-hand panel (renderer/panel.ts, renderer/resizer.ts): the width it is given beside the chat, and the labels of
// its file tabs, which tell two files of the same name apart by their folder.
import { describe, expect, it } from "vitest";
import { tabLabels } from "../src/renderer/panel.js";
import { panelWidth } from "../src/renderer/resizer.js";
import { PANEL_WIDTHS } from "../src/shared/protocol.js";

describe("the panel's width", () => {
  it("keeps the width asked for within the limits and the room the chat leaves", () => {
    expect(panelWidth(600, 1000)).toBe(600);
    expect(panelWidth(100, 1000)).toBe(PANEL_WIDTHS.min);
    expect(panelWidth(5000, 4000)).toBe(PANEL_WIDTHS.max);
    expect(panelWidth(900, 700)).toBe(700);
    // Never narrower than its least, even when the window leaves less (it floats over the chat then).
    expect(panelWidth(500, 120)).toBe(PANEL_WIDTHS.min);
    expect(panelWidth(Number.NaN, 1000)).toBe(PANEL_WIDTHS.default);
  });
});

describe("the file tabs' labels", () => {
  it("adds the folder only to names another open file has too", () => {
    const labels = tabLabels([
      { key: "t1", name: "index.ts", location: "/repo/src/main/index.ts" },
      { key: "t2", name: "index.ts", location: "C:\\repo\\src\\renderer\\index.ts" },
      { key: "t3", name: "README.md", location: "/repo/README.md" },
      { key: "t4", name: "notes", location: null },
    ]);
    expect(labels.get("t1")).toEqual({ name: "index.ts", folder: "main" });
    expect(labels.get("t2")).toEqual({ name: "index.ts", folder: "renderer" });
    expect(labels.get("t3")).toEqual({ name: "README.md", folder: null });
    expect(labels.get("t4")).toEqual({ name: "notes", folder: null });
  });
});
