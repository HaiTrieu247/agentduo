import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cliChecks, runDoctor, type Probe } from "../../src/system/doctor.js";
import { testConfig, userDataEnv } from "../helpers/config.js";
import { FakeClis } from "../helpers/fake-clis.js";
import { makeRepo } from "../helpers/repo.js";
import { tempDir } from "../helpers/tmp.js";

const dirs: Array<{ cleanup(): void }> = [];
afterEach(() => {
  while (dirs.length) dirs.pop()!.cleanup();
});

describe("runDoctor", () => {
  it("passes with working CLIs and notes where Claude's edit permission comes from", async () => {
    const t = tempDir();
    dirs.push(t);
    const repo = makeRepo(t.path);
    const checks = await runDoctor({ dir: repo, cfg: testConfig(new FakeClis(t.path)), sources: ["ws.yaml"], runsDir: join(repo, ".agentduo", "runs") });
    expect(checks.filter((c) => !c.ok && c.required)).toEqual([]);
    const text = checks.map((c) => c.message).join("\n");
    for (const s of ["codex CLI:", "codex-fake 1.0.0", "claude supports --output-format, --verbose, --json-schema, --permission-prompts, --no-session-persistence, --resume, --input-format, --permission-prompt-tool",
      "codex supports --json, --output-schema, --output-last-message, --cd, --skip-git-repo-check, --ephemeral, resume",
      "schema review", ".agentduo/runs/ is git-ignored", "config: ws.yaml", "Claude asks you in the terminal before a tool call its settings do not allow"]) {
      expect(text).toContain(s);
    }
    const cfg = testConfig(new FakeClis(join(t.path, "b")));
    cfg.claude.permission_prompts = "deny";
    const denying = (await runDoctor({ dir: repo, cfg, sources: [], runsDir: join(repo, ".agentduo", "runs") })).map((c) => c.message).join("\n");
    expect(denying).toContain("implementer edits rely on your Claude Code permission settings");
    expect(denying).toContain("claude supports --output-format, --verbose, --json-schema, --permission-prompts");
    // Claude's questions need the host protocol whatever the permission prompts do; with both off, it is not needed.
    expect(denying).toContain("--permission-prompt-tool");
    cfg.clarification.enabled = false;
    const neither = (await runDoctor({ dir: repo, cfg, sources: [], runsDir: join(repo, ".agentduo", "runs") })).map((c) => c.message).join("\n");
    expect(neither).not.toContain("--permission-prompt-tool");
    cfg.clarification.enabled = true;
    cfg.claude.role_args = { implementer: ["--permission-mode", "acceptEdits"] };
    const quiet = await runDoctor({ dir: repo, cfg, sources: [], runsDir: join(repo, ".agentduo", "runs") });
    expect(quiet.map((c) => c.message).join("\n")).not.toContain("implementer edits rely on");
    cfg.claude.role_args = { implementer: ["--permission-mode=acceptEdits"] };
    const equals = await runDoctor({ dir: repo, cfg, sources: [], runsDir: join(repo, ".agentduo", "runs") });
    expect(equals.map((c) => c.message).join("\n")).not.toContain("implementer edits rely on");
    // A stalled fix loop makes the verifier implement: Codex writes only with a sandbox that allows it.
    expect(equals.map((c) => c.message).join("\n")).toContain("after a stalled fix loop the verifier (Codex) implements");
    cfg.codex.role_args = { implementer: ["--sandbox", "workspace-write"] };
    const writing = await runDoctor({ dir: repo, cfg, sources: [], runsDir: join(repo, ".agentduo", "runs") });
    expect(writing.map((c) => c.message).join("\n")).not.toContain("after a stalled fix loop");
  });

  it("notes where a Codex implementer's write access comes from", async () => {
    const t = tempDir();
    dirs.push(t);
    const repo = makeRepo(t.path);
    const cfg = testConfig(new FakeClis(t.path));
    cfg.agents.builder = "codex";
    const text = (await runDoctor({ dir: repo, cfg, sources: [], runsDir: join(repo, ".agentduo", "runs") })).map((c) => c.message).join("\n");
    expect(text).toContain("implementer edits rely on your Codex sandbox settings");
    expect(text).not.toContain("Claude Code permission settings");
    cfg.codex.role_args = { implementer: ["--sandbox", "workspace-write"] };
    const quiet = (await runDoctor({ dir: repo, cfg, sources: [], runsDir: join(repo, ".agentduo", "runs") })).map((c) => c.message).join("\n");
    expect(quiet).not.toContain("implementer edits rely on");
  });

  it("says where pipeline snapshots go outside a git repository, and when a pipeline cannot run there", async () => {
    const t = tempDir();
    dirs.push(t);
    const plain = join(t.path, "plain");
    mkdirSync(plain);
    const env = { ...process.env, ...userDataEnv(join(t.path, "data")) };
    const checks = await runDoctor({ dir: plain, cfg: testConfig(new FakeClis(t.path)), sources: [], runsDir: join(plain, ".agentduo", "runs"), env });
    expect(checks.filter((c) => !c.ok && c.required)).toEqual([]);
    expect(checks.find((c) => c.message.startsWith("workspace"))).toEqual({
      ok: true, required: false,
      message: `workspace not inside a git repository: ${plain} (pipeline snapshots go to agentduo's own repository under ${join(t.path, "data", "agentduo", "repositories")}; no git init needed)`,
    });
    expect(checks.find((c) => c.message.startsWith("codex supports"))).toMatchObject({ ok: true, message: expect.stringContaining("--skip-git-repo-check") });
    // The home folder (VS Code with no folder open): a pipeline needs a project folder.
    const home = await runDoctor({ dir: plain, cfg: testConfig(new FakeClis(t.path)), sources: [], runsDir: join(plain, ".agentduo", "runs"), env: { ...env, HOME: plain } });
    expect(home.find((c) => c.message.startsWith("workspace"))).toEqual({
      ok: false, required: false, message: `workspace is your home folder: ${plain} (the chat and /discuss work; a pipeline run needs a project folder)`,
    });
    // agentduo's data root inside the workspace: its snapshots would take in themselves.
    const inside = await runDoctor({ dir: plain, cfg: testConfig(new FakeClis(t.path)), sources: [], runsDir: join(plain, ".agentduo", "runs"), env: { ...process.env, ...userDataEnv(join(plain, "data")) } });
    expect(inside.find((c) => c.message.startsWith("pipeline snapshots:"))).toMatchObject({ ok: false, required: false, message: expect.stringContaining(`which is inside ${plain}`) });
  });

  it("checks a runs dir anywhere in the repository, which agentduo ignores itself", async () => {
    const t = tempDir();
    dirs.push(t);
    const repo = makeRepo(t.path, { ignoreRuns: false });
    mkdirSync(join(repo, "pkg"));
    const checks = await runDoctor({ dir: join(repo, "pkg"), cfg: testConfig(new FakeClis(t.path)), sources: [], runsDir: join(repo, "shared-runs") });
    expect(checks.find((c) => c.message.startsWith("../shared-runs/"))).toMatchObject({ ok: true, message: "../shared-runs/ gets its own .gitignore on the first run" });
  });

  it("reports missing CLIs, missing flags and config errors, and skips the ignore check outside the repository", async () => {
    const t = tempDir();
    dirs.push(t);
    const repo = makeRepo(t.path);
    const cfg = testConfig(new FakeClis(t.path));
    cfg.codex.bin = join(t.path, "missing");
    const oldClaude = join(t.path, "old-claude");
    writeFileSync(oldClaude, "#!/bin/sh\necho claude 0.1\n");
    chmodSync(oldClaude, 0o755);
    cfg.claude.bin = oldClaude;
    const checks = await runDoctor({ dir: repo, cfg, sources: [], configError: "bad gates", runsDir: join(t.path, "elsewhere") });
    expect(checks.find((c) => c.message.startsWith("codex CLI not found"))?.ok).toBe(false);
    expect(checks.find((c) => c.message.startsWith("claude supports"))?.message).toContain("missing: --output-format");
    expect(checks.find((c) => c.message.startsWith("config:"))).toMatchObject({ ok: false, message: "config: bad gates" });
    expect(checks.some((c) => c.message.includes("git-ignored"))).toBe(false);
  });
});

describe("cliChecks", () => {
  it("checks one CLI alone, with the runner it is given: found, its version and the flags agentduo passes it", async () => {
    const t = tempDir();
    dirs.push(t);
    const clis = new FakeClis(t.path);
    const calls: string[][] = [];
    const probe: Probe = async (bin, args) => {
      calls.push([bin, ...args]);
      return args[0] === "--version" ? { ok: true, out: "2.1.400 (Claude Code)\n" } : { ok: true, out: "--output-format --verbose --json-schema --permission-prompts --no-session-persistence --resume" };
    };
    const checks = await cliChecks({ backend: "claude", bin: clis.path("claude"), hostFlags: true, dir: t.path, env: process.env, probe });
    expect(calls.map((c) => c.slice(1))).toEqual([["--version"], ["--help"]]);
    expect(checks).toEqual([
      { ok: true, required: true, message: `claude CLI: ${clis.path("claude")} (2.1.400 (Claude Code))` },
      { ok: false, required: true, message: "claude supports --output-format, --verbose, --json-schema, --permission-prompts, --no-session-persistence, --resume, --input-format, --permission-prompt-tool — missing: --input-format, --permission-prompt-tool" },
    ]);
    // Without the host protocol, the flags it lacks are not asked for.
    expect((await cliChecks({ backend: "claude", bin: clis.path("claude"), hostFlags: false, dir: t.path, env: process.env, probe }))[1]!.ok).toBe(true);
    expect(await cliChecks({ backend: "codex", bin: join(t.path, "nowhere"), hostFlags: false, dir: t.path, env: process.env, probe }))
      .toEqual([{ ok: false, required: true, message: `codex CLI not found (bin: '${join(t.path, "nowhere")}')` }]);
  });
});
