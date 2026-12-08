import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import YAML from "yaml";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyColorPreference, chatAvailable, isBackgroundFromPs, main, pinTerminalSize, type CliIO } from "../src/cli.js";
import { acquireWorkspaceLock, RunStore } from "@agentduo/engine/workflow/state";
import { Conversation } from "@agentduo/engine/chat/conversation";
import { packageVersion } from "@agentduo/engine/paths";
import { critique, finding, impl, plan, plannerAsk, review } from "@agentduo/engine/testing/builders";
import { GIT_MISSING } from "@agentduo/engine/git/run-git";
import { type ConfigOverrides, testConfig, userConfigEnv, userDataEnv, fixRounds } from "@agentduo/engine/testing/config";
import { FakeClis } from "@agentduo/engine/testing/fake-clis";
import { CHECK_SCRIPT, git, makeRepo } from "@agentduo/engine/testing/repo";
import { tempDir } from "@agentduo/engine/testing/tmp";

let t: { path: string; cleanup(): void };
let fake: FakeClis;
let repo: string;

beforeEach(() => {
  t = tempDir();
  repo = makeRepo(t.path);
  fake = new FakeClis(t.path).install();
});
afterEach(() => {
  fake.restore();
  t.cleanup();
});

function writeConfig(dir: string, overrides: ConfigOverrides = {}): void {
  mkdirSync(join(dir, ".agentduo"), { recursive: true });
  writeFileSync(join(dir, ".agentduo", "config.yaml"), YAML.stringify(testConfig(fake, overrides)));
}

async function cli(args: string[], cwd = repo, extra: Partial<CliIO> = {}): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const io: CliIO = {
    stdout: { write: (s: string) => { out += s; } },
    stderr: { write: (s: string) => { err += s; } },
    stdin: {},
    env: { ...process.env, ...userConfigEnv(join(t.path, "xdg")), CI: "" },
    cwd,
    ...extra,
  };
  const code = await main(args, io);
  return { code, out, err };
}

/** `env` with a PATH that has no git on it. */
function withoutGit(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const empty = join(t.path, "no-git-bin");
  mkdirSync(empty, { recursive: true });
  const kept = Object.fromEntries(Object.entries(env).filter(([key]) => key.toUpperCase() !== "PATH"));
  return { ...kept, PATH: empty };
}

const happy = () => ({
  planner: [{ output: plan() }],
  plan_reviewer: [{ output: critique(true) }],
  implementer: [{ write: { "app.txt": "fixed\n" }, output: impl() }],
  code_reviewer: [{ output: review(true) }],
});

describe("cli", () => {
  it("prints the version", async () => {
    const r = await cli(["--version"]);
    expect([r.code, r.out.trim()]).toEqual([0, packageVersion()]);
  });

  it("runs a task in the current directory, on a dirty tree, with plain output", async () => {
    writeConfig(repo);
    writeFileSync(join(repo, "README.md"), "local edit\n");
    fake.setScenario(happy());
    const r = await cli(["Make app.txt fixed"]);
    expect(r.code, r.err).toBe(0);
    for (const s of [`agentduo ${packageVersion()} · run`, "▶ builder · plan", "Claude → Codex  Plan v1", "Codex → Claude  approved", "✓ gate check", "[DONE]"]) expect(r.out).toContain(s);
    expect((await cli(["list"])).out).toContain("DONE");
    // The runs by mode: the one run ended DONE in balanced (auto chose it), with its 4 agent calls.
    expect((await cli(["stats"])).out.split("\n")[1]).toMatch(/^balanced\s+1\s+1\s+0\s+4\s/);
    expect(JSON.parse((await cli(["stats", "--json"])).out).at(-1)).toMatchObject({ mode: "all", runs: 1, done: 1, firstPassRate: 1 });
    const status = (await cli(["status"])).out;
    expect(status).toMatch(/Run \S+ — DONE/);
    expect(status).toMatch(/verification: verified: every required quality gate passed on the final code \(`[0-9a-f]{12}`\), and the review of round 1 approved it/);
    expect(status).toContain("verification: gates: check passed (ran ");
    expect(status).toContain("  mode: balanced (auto) — the plan names the risk area(s) cross_module\n  agent calls: 4 (");
    // Files changed after DONE: status says they are not what was verified.
    writeFileSync(join(repo, "app.txt"), "changed after the run\n");
    expect((await cli(["status"])).out).toContain("verification: the workspace has changed since DONE verified it: the files there now are not verified");
  });

  it("starts a run in the mode --mode names, which it keeps, and refuses one it does not know", async () => {
    writeConfig(repo);
    fake.setScenario(happy());
    const r = await cli(["run", "Make app.txt fixed", "--mode", "fast"]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("  mode: fast\n");
    const st = RunStore.open(join(repo, ".agentduo", "runs")).loadState();
    // Fast: nobody checks the plan.
    expect([st.mode, st.history.some((e) => e.phase === "PLAN_REVIEW")]).toEqual([expect.objectContaining({ choice: "fast", name: "fast", changes: [] }), false]);
    expect((await cli(["status"])).out).toContain("  mode: fast — chosen for the run\n  agent calls: ");
    const bad = await cli(["Make app.txt fixed", "--mode", "quick"]);
    expect([bad.code, bad.err]).toEqual([1, expect.stringContaining("Allowed choices are auto, fast, balanced, deep")]);
  });

  it("treats a subdirectory (or --dir) as the workspace", async () => {
    const ws = join(repo, "gói pkg");
    mkdirSync(ws);
    writeFileSync(join(ws, "check.mjs"), 'import { existsSync, readFileSync } from "node:fs";\nprocess.exit(existsSync("app.txt") && readFileSync("app.txt", "utf8").includes("fixed") ? 0 : 1);\n');
    git(repo, "add", "-A");
    git(repo, "commit", "-q", "-m", "add pkg");
    writeConfig(ws);
    fake.setScenario(happy());
    const r = await cli(["Make app.txt fixed", "--dir", ws], t.path);
    expect(r.code, r.err).toBe(0);
    expect(existsSync(join(ws, "app.txt"))).toBe(true);
    expect(existsSync(join(repo, "app.txt"))).toBe(false);
    expect(RunStore.list(join(ws, ".agentduo", "runs"))).toHaveLength(1);
    expect(existsSync(join(repo, ".agentduo", "runs"))).toBe(false);
  });

  it("accepts the common options before a subcommand too", async () => {
    const init = await cli(["--dir", repo, "init"], t.path);
    expect(init.code, init.err).toBe(0);
    expect(existsSync(join(repo, ".agentduo", "config.yaml"))).toBe(true);
    expect(existsSync(join(t.path, ".agentduo"))).toBe(false);
    expect((await cli(["--dir", repo, "list"], t.path)).out).toContain(`no runs in ${join(repo, ".agentduo", "runs")}`);
  });

  it("falls back to the default runs dir when paths.runs_dir is empty", async () => {
    mkdirSync(join(repo, ".agentduo"), { recursive: true });
    writeFileSync(join(repo, ".agentduo", "config.yaml"), "paths:\n  runs_dir:\n");
    expect((await cli(["list"])).out).toContain(`no runs in ${join(repo, ".agentduo", "runs")}`);
    expect((await cli(["Fix"])).err).toContain("paths.runs_dir must be a non-empty string");
  });

  it("prints config warnings, expands ~ in runs_dir and reads --config relative to the current directory", async () => {
    mkdirSync(join(repo, ".agentduo"), { recursive: true });
    writeFileSync(join(repo, ".agentduo", "config.yaml"), "codex:\n  extra_args: [x]\npaths:\n  runs_dir: ~/duo-runs\n");
    const home = join(t.path, "home");
    const r = await cli(["list"], repo, { env: { ...process.env, HOME: home, ...userConfigEnv(join(t.path, "xdg")), CI: "" } });
    expect(r.out).toContain(`no runs in ${join(home, "duo-runs")}`);
    expect(r.err).toContain("warning: ");
    expect(r.err).toContain("'codex.extra_args' was renamed to 'codex.args' (ignored)");
    writeFileSync(join(t.path, "alt.yaml"), `paths:\n  runs_dir: ${JSON.stringify(join(t.path, "alt-runs"))}\n`);
    expect((await cli(["--dir", "repo", "--config", "alt.yaml", "list"], t.path)).out).toContain(`no runs in ${join(t.path, "alt-runs")}`);
    expect((await cli(["list", "--config", "missing.yaml"])).err).toContain(`config file not found: ${join(repo, "missing.yaml")}`);
  });

  it("keeps run data out of git even without duo init", async () => {
    const other = makeRepo(join(t.path, "bare"), { ignoreRuns: false });
    writeConfig(other);
    git(other, "add", "-A");
    git(other, "commit", "-q", "-m", "config");
    fake.setScenario(happy());
    const r = await cli(["Make app.txt fixed"], other);
    expect(r.code, r.err).toBe(0);
    expect(git(other, "status", "--porcelain", "-uall")).toBe("?? app.txt");
  });

  it("leaves no run behind when another run holds the workspace", async () => {
    writeConfig(repo, { pipeline: fixRounds(1) });
    fake.setScenario({ ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }] });
    expect((await cli(["Make app.txt fixed"])).code).toBe(2);
    const runsDir = join(repo, ".agentduo", "runs");
    const latest = readFileSync(join(runsDir, "LATEST"), "utf8");
    const store = RunStore.open(runsDir);
    const saved = readFileSync(store.path("config.json"), "utf8");
    const release = acquireWorkspaceLock(runsDir);
    try {
      const busy = await cli(["Another task"]);
      expect([busy.code, busy.err.includes(`another agentduo is working in this workspace (pid ${process.pid})`)]).toEqual([1, true]);
      writeConfig(repo, { pipeline: fixRounds(3) });
      expect((await cli(["resume", "--reload-config", "--decision", "resume"])).code).toBe(1);
    } finally {
      release();
    }
    expect(RunStore.list(runsDir)).toHaveLength(1);
    expect(readFileSync(join(runsDir, "LATEST"), "utf8")).toBe(latest);
    expect(readFileSync(store.path("config.json"), "utf8")).toBe(saved);
  });

  it("refuses to resume a run from another workspace", async () => {
    const shared = join(t.path, "shared-runs");
    writeConfig(repo, { pipeline: fixRounds(1), paths: { runs_dir: shared } });
    fake.setScenario({ ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }] });
    expect((await cli(["Make app.txt fixed"])).code).toBe(2);
    const ws = join(repo, "pkg");
    mkdirSync(ws);
    writeConfig(ws, { paths: { runs_dir: shared } });
    const r = await cli(["resume", "--decision", "abort"], ws);
    expect([r.code, r.err.includes(`belongs to the workspace ${repo}`)]).toEqual([1, true]);
  });

  it("refuses bad starts before calling any agent", async () => {
    writeConfig(repo);
    fake.setScenario(happy());
    const bare = await cli([]);
    expect(bare.err).toContain("a task description is required");
    expect(bare.err).toContain("in a terminal, `duo` alone opens a chat");
    const outside = join(t.path, "plain folder");
    mkdirSync(outside);
    writeConfig(outside);
    // A folder with no git repository is fine; the home folder is not, and nothing runs without Git.
    const home = await cli(["Fix"], outside, { env: { ...process.env, ...userConfigEnv(join(t.path, "xdg")), CI: "", HOME: outside } });
    expect([home.code, home.err]).toEqual([1, `error: ${outside} is your home folder: run the pipeline from a project folder (it needs no git repository)\n`]);
    const noGit = await cli(["Fix"], outside, { env: withoutGit({ ...process.env, ...userConfigEnv(join(t.path, "xdg")), CI: "" }) });
    expect([noGit.code, noGit.err]).toEqual([1, `error: ${GIT_MISSING}\n`]);
    // Refused before the lock and the run: no run, no LATEST, no lock.
    expect(readdirSync(join(outside, ".agentduo"))).toEqual(["config.yaml"]);
    const missingFile = await cli(["--task-file", join(t.path, "nope.md")]);
    expect([missingFile.code, missingFile.err.includes("cannot read task file")]).toEqual([1, true]);
    expect((await cli(["stauts"])).err).toContain("did you mean 'status'");
    expect((await cli(["teem"])).err).toContain("did you mean 'team'");
    writeConfig(repo, { codex: { bin: join(t.path, "missing") } });
    expect((await cli(["Fix"])).err).toContain("CLI not found: codex");
    writeFileSync(join(t.path, "a-file"), "x\n");
    expect((await cli(["Fix", "--dir", join(t.path, "a-file")])).err).toContain("not a directory");
    expect(fake.calls()).toEqual([]);
  });

  it("lets the implementer edit without asking with --accept-edits", async () => {
    writeConfig(repo);
    fake.setScenario(happy());
    const r = await cli(["--accept-edits", "Make app.txt fixed"]);
    expect(r.code, r.err).toBe(0);
    const args = fake.calls("implementer")[0]!.args;
    expect(args.slice(-2)).toEqual(["--permission-mode", "acceptEdits"]);
    expect(fake.calls("plan_reviewer")[0]!.args).not.toContain("--permission-mode");
    const before = await cli(["--accept-edits", "run", "Make app.txt fixed"]);
    expect(before.code, before.err).toBe(0);
    expect(fake.calls("implementer").at(-1)!.args.slice(-2)).toEqual(["--permission-mode", "acceptEdits"]);
  });

  it("accepts a task that starts with a dash after --", async () => {
    writeConfig(repo);
    fake.setScenario(happy());
    const r = await cli(["--", "-fix app.txt"]);
    expect(r.code, r.err).toBe(0);
    expect(fake.calls("planner")[0]!.prompt).toContain("-fix app.txt");
  });

  it("resumes with the run's saved config unless --reload-config", async () => {
    writeConfig(repo, { pipeline: fixRounds(1) });
    fake.setScenario({ ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }] });
    const first = await cli(["Make app.txt fixed"]);
    expect(first.code).toBe(2);
    expect(first.out).toContain("HUMAN_REVIEW needed (fix_rounds)");
    writeConfig(repo, { codex: { bin: join(t.path, "missing") } });
    expect((await cli(["resume", "--reload-config", "--decision", "resume"])).err).toContain("CLI not found: codex");
    writeConfig(repo, { pipeline: fixRounds(1) });
    const store = RunStore.open(join(repo, ".agentduo", "runs"));
    writeFileSync(store.path("config.json"), JSON.stringify(testConfig(fake, { pipeline: fixRounds(1) })));
    writeConfig(repo, { codex: { bin: join(t.path, "missing") } });
    expect((await cli(["resume", "--decision", "resume"])).code).toBe(2);
    writeFileSync(store.path("config.json"), JSON.stringify(testConfig(fake, { codex: { bin: join(t.path, "missing") } })));
    writeConfig(repo, { pipeline: fixRounds(1) });
    const stale = await cli(["resume", "--decision", "resume"]);
    expect([stale.err.includes("CLI not found: codex"), stale.err.includes("--reload-config")]).toEqual([true, true]);
    writeFileSync(store.path("config.json"), JSON.stringify(testConfig(fake, { pipeline: fixRounds(1) })));
    expect((await cli(["resume", "--note", "x"])).err).toContain("--note is only accepted together with --decision");
    unlinkSync(store.path("config.json"));
    writeConfig(repo, { pipeline: fixRounds(1) });
    expect((await cli(["resume", "--decision", "abort"])).code).toBe(3);
    expect(existsSync(store.path("config.json"))).toBe(true);
  });

  it("runs and resumes in a folder with no git repository, keeping its snapshots in agentduo's own", async () => {
    const plain = join(t.path, "plain project");
    mkdirSync(plain);
    writeFileSync(join(plain, "check.mjs"), CHECK_SCRIPT);
    writeConfig(plain, { pipeline: fixRounds(1) });
    const data = join(t.path, "data");
    const env = { ...process.env, ...userConfigEnv(join(t.path, "xdg")), ...userDataEnv(data), CI: "" };
    // Its one fix round does not settle F1: the run stops for you, and a new process resumes it.
    fake.setScenario({
      ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }, { output: review(false, [finding("F1")]) }, { output: review(true, [], ["F1"]) }],
    });
    const first = await cli(["Make app.txt fixed"], plain, { env });
    expect(first.code, first.err).toBe(2);
    expect(first.out).toContain("This run keeps its snapshots in agentduo's own Git repository");
    const store = RunStore.open(join(plain, ".agentduo", "runs"));
    const st = store.loadState();
    expect(st.git).toMatchObject({ mode: "internal", gitDir: expect.stringContaining(join(data, "agentduo", "repositories")) });
    expect(existsSync(join(plain, ".git"))).toBe(false);
    for (const call of fake.calls().filter((c) => c.backend === "codex")) expect(call.args).toContain("--skip-git-repo-check");
    // A new process resumes with the same repository and base.
    const resumed = await cli(["resume", "--decision", "resume"], plain, { env });
    expect(resumed.code, resumed.err).toBe(0);
    const done = store.loadState();
    expect([done.phase, done.git, done.base]).toEqual(["DONE", st.git, st.base]);
    expect(existsSync(join(plain, ".git"))).toBe(false);
    expect(store.readText("report.md")).toContain(`agentduo's own Git repository \`${(st.git as { gitDir: string }).gitDir}\``);
  });

  it("leaves a run as it was when its snapshot repository is gone, and still aborts it", async () => {
    const plain = join(t.path, "plain");
    mkdirSync(plain);
    writeFileSync(join(plain, "check.mjs"), CHECK_SCRIPT);
    writeConfig(plain, { pipeline: fixRounds(1) });
    const env = { ...process.env, ...userConfigEnv(join(t.path, "xdg")), ...userDataEnv(join(t.path, "data")), CI: "" };
    fake.setScenario({ ...happy(), code_reviewer: [{ output: review(false, [finding("F1")]) }] });
    expect((await cli(["Make app.txt fixed"], plain, { env })).code).toBe(2);
    const store = RunStore.open(join(plain, ".agentduo", "runs"));
    const before = store.loadState();
    rmSync((before.git as { gitDir: string }).gitDir, { recursive: true, force: true });
    const calls = fake.calls().length;
    const r = await cli(["resume", "--decision", "resume"], plain, { env });
    expect(r.code).toBe(1);
    expect(r.err).toContain("it is missing (deleted or moved)");
    expect(r.err).toContain(`'duo resume ${before.taskId}'`);
    expect(fake.calls()).toHaveLength(calls);
    // Nothing changed, and nothing is left locked.
    const after = store.loadState();
    expect([after.phase, after.humanReview, after.history.length]).toEqual(["HUMAN_REVIEW", before.humanReview, before.history.length]);
    expect([existsSync(store.path("lock")), existsSync(join(plain, ".agentduo", "runs", ".lock"))]).toEqual([false, false]);
    // No other repository stands in: git init now makes no difference.
    git(plain, "init", "-q");
    expect((await cli(["resume", "--decision", "resume"], plain, { env })).code).toBe(1);
    expect((await cli(["resume", "--decision", "abort"], plain, { env })).code).toBe(3);
    expect(store.loadState().phase).toBe("ABORTED");
  });

  it("init writes the config, and offers git init outside a repository", async () => {
    const other = join(t.path, "new project");
    mkdirSync(other);
    const asked: string[] = [];
    const r = await cli(["init"], other, { stdin: { isTTY: true }, ask: async (q) => { asked.push(q); return "y"; } });
    expect(r.code).toBe(0);
    expect(asked[0]).toContain("a pipeline run does not need one");
    expect(asked[0]).toContain("Run 'git init' here anyway?");
    expect(existsSync(join(other, ".git"))).toBe(true);
    expect(existsSync(join(other, ".agentduo", "config.yaml"))).toBe(true);
    const third = join(t.path, "third");
    mkdirSync(third);
    const quiet = await cli(["init"], third);
    expect(quiet.out).toContain("'duo run' works here without one");
    expect(existsSync(join(third, ".git"))).toBe(false);
  });

  it("runs doctor, also with a broken config", async () => {
    writeConfig(repo);
    const ok = await cli(["doctor"]);
    expect(ok.code, ok.out).toBe(0);
    expect(ok.out).toContain("✓ codex CLI:");
    writeFileSync(join(repo, ".agentduo", "config.yaml"), "codex:\n  bin: 5\n");
    const bad = await cli(["doctor"]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain("codex.bin must be a non-empty string");
  });

  it("opens the chat only for `duo` alone on an interactive terminal", () => {
    const io = (over: Partial<CliIO> = {}): CliIO => ({ stdout: { write: () => true, isTTY: true }, stderr: { write: () => true }, stdin: { isTTY: true }, env: {}, cwd: repo, ...over });
    expect(chatAvailable(io(), {})).toBe(true);
    expect(chatAvailable(io(), { plain: true })).toBe(false);
    expect(chatAvailable(io({ env: { CI: "true" } }), {})).toBe(false);
    expect(chatAvailable(io({ stdin: {} }), {})).toBe(false);
    expect(chatAvailable(io({ stdout: { write: () => true } }), {})).toBe(false);
    expect(chatAvailable(io({ isBackground: () => true }), {})).toBe(false);
  });

  it("gives a terminal that reports no size a fixed one, so Ink never falls back to probing /dev/tty", () => {
    const sized: NodeJS.ProcessEnv = {};
    pinTerminalSize({ isTTY: true, columns: 120, rows: 40 }, sized);
    expect(sized).toEqual({});
    const zero: NodeJS.ProcessEnv = {};
    pinTerminalSize({ isTTY: true, columns: 0, rows: 0 }, zero);
    expect(zero).toEqual({ COLUMNS: "80", LINES: "24" });
    const mine: NodeJS.ProcessEnv = { COLUMNS: "100", LINES: "30" };
    pinTerminalSize({ isTTY: true, columns: 0, rows: 0 }, mine);
    expect(mine).toEqual({ COLUMNS: "100", LINES: "30" });
    const piped: NodeJS.ProcessEnv = {};
    pinTerminalSize({}, piped);
    expect(piped).toEqual({});
  });

  it("detects background runs and colour preferences", () => {
    expect(isBackgroundFromPs(" 4242  4242\n")).toBe(false);
    expect(isBackgroundFromPs(" 4242  5151\n")).toBe(true);
    expect(isBackgroundFromPs(" 4242  -1\n")).toBe(false);
    const env: NodeJS.ProcessEnv = {};
    applyColorPreference({ color: false }, env);
    expect(env.FORCE_COLOR).toBe("0");
    const env2: NodeJS.ProcessEnv = { NO_COLOR: "1" };
    applyColorPreference({}, env2);
    expect(env2.FORCE_COLOR).toBe("0");
    const env3: NodeJS.ProcessEnv = {};
    applyColorPreference({}, env3);
    expect(env3.FORCE_COLOR).toBeUndefined();
  });

  it("asks permission questions on a terminal in plain mode, and lets Claude deny them without one", async () => {
    writeConfig(repo);
    const asking = { ...happy(), implementer: [{ write: { "app.txt": "fixed\n" }, permissions: [{ tool: "Bash", input: { command: "npm test" }, rules: [] }], output: impl() }] };
    fake.setScenario(asking);
    const questions: string[] = [];
    let shown = "";
    const tty = await cli(["--plain", "Make app.txt fixed"], repo, {
      stdin: { isTTY: true }, stdout: { write: (s: string) => { shown += s; }, isTTY: true },
      ask: async (q) => { questions.push(q); return "o"; },
    });
    expect(tty.code, tty.err).toBe(0);
    expect(questions).toHaveLength(1);
    expect(shown).toContain("⚠ asks to use Bash: Bash  npm test");
    expect(fake.permissionAnswers().map((a) => a.behavior)).toEqual(["allow"]);
    const piped = await cli(["Make app.txt fixed"]);
    expect(piped.code, piped.err).toBe(0);
    const last = fake.calls("implementer").at(-1)!.args;
    expect(last[last.indexOf("--permission-prompts") + 1]).toBe("none");
  });

  it("uses the plain renderer when running in the background", async () => {
    writeConfig(repo);
    fake.setScenario(happy());
    let shown = "";
    const r = await cli(["Make app.txt fixed"], repo, { stdout: { write: (s: string) => { shown += s; }, isTTY: true }, isBackground: () => true });
    expect(r.code).toBe(0);
    expect(shown).toContain("[DONE]");
  });
});


describe("cli: the questions the agents ask", () => {
  const asked = () => ({ ...happy(), planner: [{ output: plannerAsk() }, { output: plan() }] });
  const loadRun = () => RunStore.open(join(repo, ".agentduo", "runs")).loadState();
  const writeAnswers = (name: string, body: unknown) => {
    const file = join(t.path, name);
    writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body));
    return file;
  };

  it("waits, saved, when nobody can answer; says what the questions are and what answers them; and goes on only with the answers", async () => {
    writeConfig(repo);
    fake.setScenario(asked());
    const first = await cli(["Make app.txt fixed"]);
    expect(first.code).toBe(2);
    expect(first.out).toContain("HUMAN_REVIEW needed (clarification_required)");
    expect(first.out).toContain("[Database] Which database? — SQLite / Postgres");
    expect(first.out).toContain("duo resume");
    expect(first.out).toContain("--answers <file>");
    expect(fake.calls().map((c) => c.role)).toEqual(["planner"]);
    const pending = loadRun().clarifications![0]!;
    expect(pending.status).toBe("pending");

    // status gives what a file needs.
    const status = (await cli(["status"])).out;
    expect(status).toContain("waiting for your answers (clarification_required)");
    expect(status).toContain("q1 [Database]: Which database?");
    expect(status).toContain("q1o1  SQLite — one file, no server");
    expect(status).toContain(`"requestId": "${pending.id}"`);

    // A resume with nobody to answer calls no agent; a decision does not answer; a decision and an answers file are two things.
    expect((await cli(["resume"])).code).toBe(2);
    expect(fake.calls()).toHaveLength(1);
    const decided = await cli(["resume", "--decision", "resume"]);
    expect([decided.code, decided.err]).toEqual([1, expect.stringContaining("waits for your answers to the planner's questions")]);
    const both = await cli(["resume", "--decision", "resume", "--answers", writeAnswers("a.json", {})]);
    expect([both.code, both.err]).toEqual([1, expect.stringContaining("--answers answers the questions a run waits on")]);

    // A file that is not one, another request's, and one that does not answer everything leave the run as it is.
    expect((await cli(["resume", "--answers", join(t.path, "missing.json")])).err).toContain("cannot read the answers file");
    expect((await cli(["resume", "--answers", writeAnswers("bad.json", "{ nope")])).err).toContain("cannot read the answers file");
    const other = await cli(["resume", "--answers", writeAnswers("other.json", { requestId: "clq-other", answers: { q1: { options: ["q1o1"] } } })]);
    expect([other.code, other.err]).toEqual([1, expect.stringContaining("the file answers request clq-other")]);
    const partial = await cli(["resume", "--answers", writeAnswers("partial.json", { requestId: pending.id, answers: {} })]);
    expect([partial.code, partial.err]).toEqual([1, expect.stringContaining('question q1 ("Which database?") is not answered')]);
    expect(loadRun().clarifications![0]!.status).toBe("pending");
    expect(fake.calls()).toHaveLength(1);

    const ok = await cli(["resume", "--answers", writeAnswers("ok.json", { requestId: pending.id, answers: { q1: { options: ["q1o2"] } } })]);
    expect(ok.code, ok.err).toBe(0);
    expect(loadRun().phase).toBe("DONE");
    expect(fake.calls("planner")[1]!.prompt).toContain("Which database?\n  → Postgres");
    // Answered once: the same file again has nothing left to answer.
    const again = await cli(["resume", "--answers", writeAnswers("again.json", { requestId: pending.id, answers: { q1: { options: ["q1o1"] } } })]);
    expect(again.code).toBe(1);
  });

  it("asks in a plain terminal, one numbered question at a time, and takes nothing for an answer until the user gives one", async () => {
    writeConfig(repo);
    fake.setScenario(asked());
    let out = "";
    const prompts: string[] = [];
    const replies = ["7", "", "2"];
    const terminal: Partial<CliIO> = {
      stdin: { isTTY: true }, stdout: { write: (s: string) => { out += s; }, isTTY: true }, isBackground: () => false,
      ask: async (q: string) => { prompts.push(q); return replies[prompts.length - 1] ?? ""; },
    };
    // "7" is no option (asked again with why); an empty reply puts it off, and the run waits.
    const first = await cli(["--plain", "--no-color", "Make app.txt fixed"], repo, terminal);
    expect(first.code).toBe(2);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("Question [Database]: Which database?");
    expect(prompts[0]).toContain("1) SQLite — one file, no server");
    expect(prompts[0]).toContain("2) Postgres — a server, concurrent writers");
    expect(prompts[1]).toContain("(7 is not one of the options (1 to 2))");
    expect(out).toContain("asks you a question");
    expect(out).toContain("to be answered later");
    expect(loadRun().clarifications![0]!.status).toBe("pending");

    // Resumed in a terminal, it asks again and goes on with the answer.
    const second = await cli(["--plain", "--no-color", "resume"], repo, { ...terminal, ask: async (q: string) => { prompts.push(q); return "2"; } });
    expect(second.code, second.err).toBe(0);
    expect(loadRun().clarifications).toMatchObject([{ status: "answered", answers: [{ optionIds: ["q1o2"] }] }]);
    expect(out).toContain("answered: Database: Postgres");
  });

  it("takes `resume --answers` for a question of Claude's that a crash left open, without a resume first, and calls no agent before the step runs again", async () => {
    writeConfig(repo);
    const flag = {
      questions: [{
        question: "Which flag should the build use?", header: "Flag", multiSelect: false,
        options: [{ label: "--fast", description: "skips the slow checks" }, { label: "--safe", description: "keeps every check" }],
      }],
    };
    fake.setScenario({
      ...happy(),
      implementer: [{ questions: [flag], afterQuestion: 5000, write: { "app.txt": "fixed\n" }, output: impl() }, { write: { "app.txt": "fixed\n" }, output: impl() }],
    });
    const terminal: Partial<CliIO> = {
      stdin: { isTTY: true }, stdout: { write: () => undefined, isTTY: true }, isBackground: () => false, ask: async () => "",
    };
    // Put off in a terminal: the question is saved and still owed.
    const first = await cli(["--plain", "--no-color", "Make app.txt fixed"], repo, terminal);
    expect(first.code, first.err).toBe(2);
    const pending = loadRun().clarifications![0]!;
    expect(pending).toMatchObject({ source: "claude", role: "implementer", status: "pending" });
    expect(fake.calls("implementer")).toHaveLength(1);

    // The process is killed instead: the run is left in the middle of the step, with no decision recorded.
    const store = RunStore.open(join(repo, ".agentduo", "runs"));
    const crashed = store.loadState();
    crashed.humanReview = null;
    crashed.phase = "IMPLEMENT";
    crashed.inProgress = { phase: "IMPLEMENT", startedAt: new Date().toISOString() };
    store.saveState(crashed);

    // A file for another request is refused; the run holds on the question for the next try, and no agent has run.
    const other = await cli(["resume", "--answers", writeAnswers("other.json", { requestId: "clq-other", answers: { q1: { options: ["q1o1"] } } })]);
    expect([other.code, other.err]).toEqual([1, expect.stringContaining("the file answers request clq-other")]);
    expect(loadRun()).toMatchObject({ phase: "HUMAN_REVIEW", humanReview: { reason: "clarification_required", resumePhase: "IMPLEMENT" } });
    expect(fake.calls("implementer")).toHaveLength(1);

    // Crashed again, the right file is taken as it is, in the same command.
    store.saveState({ ...loadRun(), humanReview: null, phase: "IMPLEMENT", inProgress: { phase: "IMPLEMENT", startedAt: new Date().toISOString() } });
    const ok = await cli(["resume", "--answers", writeAnswers("ok.json", { requestId: pending.id, answers: { q1: { options: ["q1o2"] } } })]);
    expect(ok.code, ok.err).toBe(0);
    expect(loadRun().phase).toBe("DONE");
    expect(fake.calls("implementer")).toHaveLength(2);
    expect(fake.calls("implementer")[1]!.prompt).toContain("Which flag should the build use?\n  → --safe");
    expect(loadRun().clarifications).toMatchObject([{ status: "answered", answers: [{ optionIds: ["q1o2"] }] }]);
    expect(ok.out).not.toContain("previous run was interrupted");
  });
});

describe("cli: archiving and deleting conversations", () => {
  const runsDir = () => join(repo, ".agentduo", "runs");
  const saved = (id: string, title: string) => {
    const c = new Conversation(runsDir(), { id });
    c.title = title;
  };

  it("archives one, lists the archived, restores it, and deletes one after asking", async () => {
    writeConfig(repo);
    saved("conv-a", "First");
    saved("conv-b", "Second");
    const archived = await cli(["chat", "--archive", "conv-a"]);
    expect(archived.code, archived.err).toBe(0);
    expect(archived.out).toContain("archived conv-a («First»)");
    expect((await cli(["chat", "--list"])).out).not.toContain("conv-a");
    const list = await cli(["chat", "--list", "--archived"]);
    expect(list.out).toMatch(/^conv-a {2}archived \S+ {2}First\n/);
    expect(list.out).toContain("duo chat --restore <id>");
    expect((await cli(["chat", "--restore", "conv-a"])).out).toContain("restored conv-a («First»)");
    expect((await cli(["chat", "--list"])).out).toContain("conv-a");
    // Deleting asks on a terminal, and needs --yes without one.
    const refused = await cli(["chat", "--delete", "conv-b"]);
    expect([refused.code, refused.err]).toEqual([1, expect.stringContaining("--yes")]);
    const asked: string[] = [];
    const kept = await cli(["chat", "--delete", "conv-b"], repo, { stdin: { isTTY: true }, ask: async (q) => {
      asked.push(q);
      return "n";
    } });
    expect([kept.code, kept.out]).toEqual([0, expect.stringContaining("kept conv-b")]);
    expect(asked[0]).toContain("cannot be undone");
    expect(existsSync(join(runsDir(), "conversations", "conv-b"))).toBe(true);
    const deleted = await cli(["chat", "--delete", "conv-b", "--yes"]);
    expect([deleted.code, deleted.out]).toEqual([0, expect.stringContaining("deleted conv-b («Second»)")]);
    expect(existsSync(join(runsDir(), "conversations", "conv-b"))).toBe(false);
    expect((await cli(["chat", "--archive", "--delete", "conv-a"])).code).toBe(1);
    const none = await cli(["chat", "--archive"]);
    expect([none.code, none.err]).toEqual([1, expect.stringContaining("needs a conversation")]);
  });
});
