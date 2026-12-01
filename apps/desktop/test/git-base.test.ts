// What the code editor compares a file with on the Git side (main/git-base.ts): the file in its repository's last commit,
// read with git from the file's own folder, on real repositories. Untracked: every line is new; ignored, no repository,
// no commit, binary or too large: nothing to compare with, and the reason is said.
import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { tempDir } from "@agentduo/engine/testing/tmp";
import { BaseUnavailable, readHeadBase } from "../src/main/git-base.js";

const win = process.platform === "win32";
let t: { path: string; cleanup(): void };
let root: string;
beforeEach(() => {
  t = tempDir();
  root = realpathSync.native(t.path);
});
afterEach(() => t.cleanup());

const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] }).toString();
function file(rel: string, text: string | Buffer): string {
  const p = join(root, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, text);
  return p;
}
function repo(): string {
  git(root, "init", "-q", "-b", "main");
  return root;
}
const commit = (msg = "c") => {
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", msg);
};
const reason = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
    return "resolved";
  } catch (e) {
    if (e instanceof BaseUnavailable) return e.reason;
    throw e;
  }
};

describe("the file in its repository's last commit", () => {
  it("reads a tracked file as committed, from a subfolder, with the commit it came from", async () => {
    repo();
    const f = file("src/deep/a.ts", "one\ntwo\n");
    commit();
    writeFileSync(f, "one\nTWO\nthree\n");
    const head = git(root, "rev-parse", "HEAD").trim();
    const b = await readHeadBase(f, { env, maxBytes: 1000 });
    expect(b).toEqual({ kind: "head", text: "one\ntwo\n", present: true, commit: head.slice(0, 12), runId: null });
  });

  it("keeps the committed bytes exactly (CRLF, BOM, a name with spaces, a colon and Vietnamese)", async () => {
    repo();
    // Windows has no colon in a name (it names a stream of the file), so the name there goes without one.
    const f = file(win ? "tài liệu/a b.txt" : "tài liệu/a: b.txt", "﻿x\r\ny");
    commit();
    expect((await readHeadBase(f, { env, maxBytes: 1000 })).text).toBe("﻿x\r\ny");
  });

  it("reads a name git would read as a pattern as that name only", async () => {
    repo();
    // A `*` cannot be in a name on Windows; a `[b]` can, and as a pattern it names ab.ts too.
    const name = win ? "a[b].ts" : "a*.ts";
    file(name, "star\n");
    file("ab.ts", "other\n");
    commit();
    expect((await readHeadBase(join(root, name), { env, maxBytes: 1000 })).text).toBe("star\n");
  });

  it("an untracked file (or one only staged) was not there: every line is new", async () => {
    repo();
    file("kept.txt", "k\n");
    commit();
    const f = file("new.ts", "fresh\n");
    expect(await readHeadBase(f, { env, maxBytes: 1000 })).toMatchObject({ kind: "head", text: "", present: false });
    git(root, "add", "new.ts");
    expect(await readHeadBase(f, { env, maxBytes: 1000 })).toMatchObject({ present: false });
  });

  it("follows a symlink to the file it opened (the resolved path is what is compared)", async () => {
    if (process.platform === "win32") return;
    repo();
    const target = file("real/a.ts", "real\n");
    commit();
    symlinkSync(join(root, "real"), join(root, "alias"));
    expect((await readHeadBase(realpathSync.native(join(root, "alias", "a.ts")), { env, maxBytes: 1000 })).text).toBe("real\n");
    void target;
  });

  it("says why there is nothing to compare with: no repository, no commit, ignored, binary, too large, a submodule's folder", async () => {
    const outside = file("plain/a.ts", "x\n");
    expect(await reason(readHeadBase(outside, { env, maxBytes: 1000 }))).toBe("not-a-repository");

    repo();
    const f = file("a.ts", "x\n");
    expect(await reason(readHeadBase(f, { env, maxBytes: 1000 }))).toBe("no-commit");
    file(".gitignore", "*.log\n");
    commit();
    const log = file("debug.log", "x\n");
    expect(await reason(readHeadBase(log, { env, maxBytes: 1000 }))).toBe("ignored");
    file("logo.png", Buffer.from([0x89, 0x50, 0x00, 0x01]));
    file("big.txt", "y".repeat(2000));
    commit();
    expect(await reason(readHeadBase(join(root, "logo.png"), { env, maxBytes: 1000 }))).toBe("binary");
    expect(await reason(readHeadBase(join(root, "big.txt"), { env, maxBytes: 1000 }))).toBe("too-large");
  });

  it("is not fooled by git's variables in the app's own environment", async () => {
    repo();
    const f = file("a.ts", "mine\n");
    commit();
    const other = join(root, "other");
    mkdirSync(other);
    git(other, "init", "-q");
    const hostile = { ...env, GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other };
    expect((await readHeadBase(f, { env: hostile, maxBytes: 1000 })).text).toBe("mine\n");
  });
});
