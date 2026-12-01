// What the code editor compares a file with on the Git side ("Mở", design docs/superpowers/specs/
// 2026-11-18-desktop-open-markdown-design.md, section 10): the file as it is in the last commit (HEAD) of the repository
// that holds it, found from the file's own folder. Main reads it from the session's resolved path, never from a request.
//
// Only reads: `rev-parse`, `ls-tree`, `check-ignore` and `cat-file`, with no optional locks, literal paths (a `*` in a
// name is that character) and git's own variables left out of the environment (a GIT_DIR the app was started with must
// not point the read at another repository). A file git does not track yet was not there: every line is new. No
// repository, no commit, an ignored file, a binary or too large one: nothing to compare with, and `reason` says why.
import { execFile } from "node:child_process";
import { promises as fsp } from "node:fs";
import { dirname, isAbsolute, relative, sep } from "node:path";
import { decodeUtf8Strict, type DocumentBaseText } from "../shared/documents.js";

export type BaseReason = "not-a-repository" | "no-commit" | "ignored" | "binary" | "too-large" | "outside" | "submodule" | "git-missing" | "failed";

/** There is nothing to compare the file with on this side; `message` says why in the user's words. */
export class BaseUnavailable extends Error {
  constructor(readonly reason: BaseReason, message: string) {
    super(message);
  }
}

export interface HeadBaseOptions {
  /** The environment the agents get (the app's PATH, which finds git). */
  env: NodeJS.ProcessEnv;
  /** A larger committed file is not compared. */
  maxBytes: number;
}

const GLOBAL = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotepath=off"];
const TIMEOUT_MS = 15_000;

/** The environment without git's own variables (GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE…): the file's folder decides. */
export function gitEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!/^GIT_/i.test(k)) out[k] = v;
  return out;
}

interface Run {
  code: number;
  stdout: Buffer;
}

/** `literal`: the paths given are names, never patterns (`check-ignore` reads only names and refuses the flag). */
function git(args: string[], cwd: string, env: NodeJS.ProcessEnv, maxBuffer = 1024 * 1024, literal = true): Promise<Run> {
  return new Promise((resolve, reject) => {
    execFile("git", [...GLOBAL, ...(literal ? ["--literal-pathspecs"] : []), ...args], { cwd, env, encoding: "buffer", maxBuffer, timeout: TIMEOUT_MS, windowsHide: true }, (err, stdout) => {
      if (!err) return resolve({ code: 0, stdout });
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return reject(new BaseUnavailable("git-missing", "git was not found on this computer"));
      if (typeof code === "number") return resolve({ code, stdout });
      reject(new BaseUnavailable("failed", `git could not read it (${err.message.split("\n")[0]})`));
    });
  });
}

/** The file (a resolved real path) in its repository's last commit; throws `BaseUnavailable` when there is none to compare with. */
export async function readHeadBase(real: string, o: HeadBaseOptions): Promise<DocumentBaseText> {
  const env = gitEnv(o.env);
  const top = await git(["rev-parse", "--show-toplevel"], dirname(real), env);
  if (top.code !== 0) throw new BaseUnavailable("not-a-repository", "the file is not in a git repository");
  let root: string;
  try {
    root = await fsp.realpath(top.stdout.toString("utf8").trim());
  } catch {
    throw new BaseUnavailable("not-a-repository", "the file is not in a git repository");
  }
  const rel = relative(root, real);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new BaseUnavailable("outside", "the file is not inside its repository's work tree");
  const path = rel.split(sep).join("/");

  const head = await git(["rev-parse", "--verify", "--quiet", "HEAD^{commit}"], root, env);
  if (head.code !== 0) throw new BaseUnavailable("no-commit", "the repository has no commit yet");
  const commit = head.stdout.toString("utf8").trim();

  // `<mode> <type> <object> <size>\t<path>\0`, or nothing when the commit has no such file.
  const entry = await git(["ls-tree", "-z", "-l", "--full-tree", commit, "--", path], root, env);
  if (entry.code !== 0) throw new BaseUnavailable("failed", "git could not list the file in HEAD");
  const line = entry.stdout.toString("utf8").split("\0").find((l) => l.endsWith(`\t${path}`));
  const short = commit.slice(0, 12);
  if (!line) {
    const ignored = await git(["check-ignore", "-q", "--", path], root, env, undefined, false);
    if (ignored.code === 0) throw new BaseUnavailable("ignored", "git ignores this file");
    return { kind: "head", text: "", present: false, commit: short, runId: null };
  }
  const [, type, object, size] = line.slice(0, line.indexOf("\t")).split(/\s+/);
  if (type === "commit") throw new BaseUnavailable("submodule", "the path is a submodule in HEAD");
  if (type !== "blob" || !object) throw new BaseUnavailable("failed", `HEAD has a ${type ?? "different"} entry there`);
  if (Number(size) > o.maxBytes) throw new BaseUnavailable("too-large", "the committed file is too large to compare");
  const blob = await git(["cat-file", "blob", object], root, env, o.maxBytes + 1);
  if (blob.code !== 0) throw new BaseUnavailable("failed", "git could not read the committed file");
  const text = decodeUtf8Strict(blob.stdout);
  if (text === null) throw new BaseUnavailable("binary", "the committed file is not text");
  return { kind: "head", text, present: true, commit: short, runId: null };
}
