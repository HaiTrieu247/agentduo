// A research member's identity is its role's IDENTITY.md: the project's (.agentduo/research/roles/<role>/IDENTITY.md), else
// the user config's (research/roles/<role>/IDENTITY.md beside config.yaml), else agentduo's own (research/defaults.ts).
// A file is the whole text. A run keeps the identities it started with.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { userConfigPath } from "../config/config.js";
import { ROLE_IDENTITIES } from "./defaults.js";
import type { ResearchRole } from "./model.js";

export interface ResearchIdentities {
  roles: Record<ResearchRole, { text: string; source: string }>;
}

export function researchIdentityDirs(workspace: string, env: NodeJS.ProcessEnv = process.env): string[] {
  return [join(workspace, ".agentduo", "research"), join(dirname(userConfigPath(env)), "research")];
}

/** A file's text without HTML comments (notes for whoever edits it) and front matter. */
function read(path: string): string {
  const raw = readFileSync(path, "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "").trimStart();
  return raw.replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
}

export function researchIdentities(dirs: readonly string[]): ResearchIdentities {
  const roles = {} as ResearchIdentities["roles"];
  for (const role of Object.keys(ROLE_IDENTITIES) as ResearchRole[]) {
    const path = dirs.map((d) => join(d, "roles", role, "IDENTITY.md")).find((p) => existsSync(p));
    roles[role] = path ? { text: read(path), source: path } : { text: ROLE_IDENTITIES[role], source: "default" };
  }
  return { roles };
}
