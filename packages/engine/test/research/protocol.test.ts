import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { userConfigPath } from "../../src/config/config.js";
import { researchIdentityDirs } from "../../src/research/identity.js";
import { protocolItems, protocolPart, protocolRefProblems, readProtocol } from "../../src/research/protocol.js";
import { userConfigEnv } from "../helpers/config.js";
import { tempDir } from "../helpers/tmp.js";

let t: { path: string; cleanup(): void };
beforeEach(() => {
  t = tempDir();
});
afterEach(() => t.cleanup());

describe("the field protocol", () => {
  it("is agentduo's own for machine learning, item by item, unless a PROTOCOL.md says otherwise: the project's first, then the user config's", () => {
    const workspace = join(t.path, "study");
    const env = userConfigEnv(join(t.path, "config"));
    const dirs = researchIdentityDirs(workspace, env);
    const own = readProtocol(dirs);
    expect(own.source).toBe("default");
    expect(own.items).toEqual(["data", "split", "leakage", "baselines", "metrics", "tuning", "seeds", "stats", "compute", "reporting"]);
    const user = join(dirname(userConfigPath(env)), "research", "PROTOCOL.md");
    mkdirSync(dirname(user), { recursive: true });
    writeFileSync(user, "<!-- for whoever edits it -->\r\n## Data: every corpus is pinned\r\nText.\r\n## ethics\r\nConsent.\r\n");
    expect(readProtocol(dirs)).toEqual({ text: "## Data: every corpus is pinned\nText.\n## ethics\nConsent.", source: user, items: ["data", "ethics"] });
    const project = join(workspace, ".agentduo", "research", "PROTOCOL.md");
    mkdirSync(dirname(project), { recursive: true });
    writeFileSync(project, "## splits\nBy patient.\n");
    expect(readProtocol(dirs)).toMatchObject({ source: project, items: ["splits"] });
  });

  it("is a kept part of a prompt that lists its items; a citation of an item it lacks is refused, and what to give instead is said", () => {
    expect(protocolItems("## a\n### not\n##b\n## a-2 x\n## a")).toEqual(["a", "a-2"]);
    const own = readProtocol([]);
    expect(protocolPart(own).key).toBe("protocol");
    expect(protocolPart(own).text).toContain("names its item in `protocol` (data, split, leakage, baselines, metrics, tuning, seeds, stats, compute, reporting)");
    expect(protocolRefProblems([{ protocol: "leakage" }, { protocol: null }, { protocol: "Split" }, { protocol: "ethics" }], "findings", own.items)).toEqual([
      "findings[3].protocol 'ethics' is not an item of the field protocol (data, split, leakage, baselines, metrics, tuning, seeds, stats, compute, reporting); name one of them, or null",
    ]);
  });
});
