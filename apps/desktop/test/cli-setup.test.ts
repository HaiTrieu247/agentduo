import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cliSetup, latestVersion, outputText, readSetup, runSetup, type Fetch, type SetupProbe, type SetupRunner } from "../src/main/cli-setup.js";
import { compareVersions, updateAvailable, versionIn } from "../src/shared/cli-versions.js";

/** A machine as `cliSetup` sees it: the files that exist, and npm on the PATH. */
const mac = (real: string | null, files: string[] = [], npm: string | null = "/usr/local/bin/npm"): SetupProbe =>
  ({ platform: "darwin", home: "/Users/u", real, exists: (p) => files.includes(p), npm });
const windows = (real: string | null, files: string[] = [], npm: string | null = "C:\\Program Files\\nodejs\\npm.cmd"): SetupProbe =>
  ({ platform: "win32", home: "C:\\Users\\u", real, exists: (p) => files.includes(p), npm });

describe("how a CLI was installed, and what updates it", () => {
  it("updates Claude Code's own install with `claude update`, on every system", () => {
    expect(cliSetup("claude", "/Users/u/.local/bin/claude", mac("/Users/u/.local/share/claude/versions/2.1.318")))
      .toEqual({ method: "native", how: "Claude Code's installer", command: ["/Users/u/.local/bin/claude", "update"], hint: null });
    const exe = "C:\\Users\\u\\.local\\bin\\claude.exe";
    expect(cliSetup("claude", exe, windows(exe, ["C:\\Users\\u\\.local\\share\\claude\\versions"])).command).toEqual([exe, "update"]);
    // The same place with no versions folder is not the installer's.
    expect(cliSetup("claude", exe, windows(exe)).method).toBe("unknown");
    expect(cliSetup("claude", "/Users/u/.claude/local/claude", mac("/Users/u/.claude/local/claude")).command).toEqual(["/Users/u/.claude/local/claude", "update"]);
  });

  it("updates a global npm install with the npm beside it (nvm's), into the prefix it is in", () => {
    const prefix = "/Users/u/.nvm/versions/node/v24.20.0";
    const setup = cliSetup("codex", `${prefix}/bin/codex`, mac(`${prefix}/lib/node_modules/@openai/codex/bin/codex.js`, [`${prefix}/bin/npm`]));
    expect(setup).toEqual({
      method: "npm", how: `npm, in ${prefix}`, hint: null,
      command: [`${prefix}/bin/npm`, "install", "--global", "--prefix", prefix, "@openai/codex@latest"],
    });
    // No npm of its own there: the PATH's, still into that prefix; none at all: what to run instead.
    const claude = mac("/opt/node/lib/node_modules/@anthropic-ai/claude-code/cli.js");
    expect(cliSetup("claude", "/opt/node/bin/claude", claude).command).toEqual(["/usr/local/bin/npm", "install", "--global", "--prefix", "/opt/node", "@anthropic-ai/claude-code@latest"]);
    expect(cliSetup("claude", "/opt/node/bin/claude", { ...claude, npm: null })).toMatchObject({ method: "npm", command: null, hint: expect.stringContaining("npm install --global @anthropic-ai/claude-code@latest") });
  });

  it("finds a Windows npm install by its .cmd shim, and never hands cmd.exe a word it would read", () => {
    const shim = "C:\\Users\\u\\AppData\\Roaming\\npm\\codex.cmd";
    const pkg = "C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\package.json";
    expect(cliSetup("codex", shim, windows(shim, [pkg])).command)
      .toEqual(["C:\\Program Files\\nodejs\\npm.cmd", "install", "--global", "--prefix", "C:\\Users\\u\\AppData\\Roaming\\npm", "@openai/codex@latest"]);
    const odd = "C:\\Users\\a%b\\AppData\\Roaming\\npm\\codex.cmd";
    const setup = cliSetup("codex", odd, windows(odd, ["C:\\Users\\a%b\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\package.json"]));
    expect(setup).toMatchObject({ method: "npm", command: null, hint: expect.stringMatching(/^Run it in a terminal: /) });
  });

  it("updates Homebrew's casks and formulas it knows by name, with the brew of that Homebrew", () => {
    expect(cliSetup("codex", "/opt/homebrew/bin/codex", mac("/opt/homebrew/Caskroom/codex/0.167.2/codex-aarch64-apple-darwin", ["/opt/homebrew/bin/brew"])))
      .toEqual({ method: "brew", how: "Homebrew (cask codex)", command: ["/opt/homebrew/bin/brew", "upgrade", "--cask", "codex"], hint: null });
    expect(cliSetup("codex", "/usr/local/bin/codex", mac("/usr/local/Cellar/codex/0.167.2/bin/codex", ["/usr/local/bin/brew"])).command)
      .toEqual(["/usr/local/bin/brew", "upgrade", "codex"]);
    expect(cliSetup("claude", "/opt/homebrew/bin/claude", mac("/opt/homebrew/Caskroom/claude-code/2.1.318/claude", ["/opt/homebrew/bin/brew"])).command)
      .toEqual(["/opt/homebrew/bin/brew", "upgrade", "--cask", "claude-code"]);
    // A name Homebrew may have but the app does not know, or no brew: no command.
    expect(cliSetup("claude", "/opt/homebrew/bin/claude", mac("/opt/homebrew/Caskroom/claude-x/1/claude", ["/opt/homebrew/bin/brew"]))).toMatchObject({ method: "unknown", command: null });
    expect(cliSetup("codex", "/opt/homebrew/bin/codex", mac("/opt/homebrew/Caskroom/codex/1/codex"))).toMatchObject({ method: "brew", command: null, hint: "Run it in a terminal: brew upgrade --cask codex" });
  });

  it("offers nothing for an install it does not know, and npm's install for a missing CLI", () => {
    expect(cliSetup("codex", "/usr/bin/codex", mac("/usr/bin/codex"))).toMatchObject({ method: "unknown", command: null, hint: expect.stringContaining("How to update") });
    const ext = "/Users/u/.vscode/extensions/anthropic.claude-code-2.1.337-darwin-arm64/resources/native-binary/claude";
    expect(cliSetup("claude", ext, mac(ext))).toMatchObject({ method: "unknown", command: null, hint: "The extension brings this binary and updates it." });
    expect(cliSetup("claude", null, mac(null))).toEqual({ method: "none", how: "not installed", command: ["/usr/local/bin/npm", "install", "--global", "@anthropic-ai/claude-code@latest"], hint: null });
    expect(cliSetup("codex", null, mac(null, [], null))).toMatchObject({ method: "none", command: null, hint: expect.stringContaining("No npm was found") });
  });
});

describe.skipIf(process.platform === "win32")("readSetup on disk", () => {
  let dir: string;
  beforeEach(() => {
    // Real, as the links resolve (macOS's /var is /private/var).
    dir = realpathSync(mkdtempSync(join(tmpdir(), "agentduo-cli-setup-")));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const file = (path: string) => {
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "#!/bin/sh\n");
    chmodSync(path, 0o755);
  };

  it("follows the links to where each CLI really is", () => {
    file(join(dir, ".local", "share", "claude", "versions", "9.0.0"));
    mkdirSync(join(dir, ".local", "bin"), { recursive: true });
    symlinkSync(join(dir, ".local", "share", "claude", "versions", "9.0.0"), join(dir, ".local", "bin", "claude"));
    const env = { HOME: dir, PATH: "" };
    expect(readSetup("claude", join(dir, ".local", "bin", "claude"), env, "darwin").command).toEqual([join(dir, ".local", "bin", "claude"), "update"]);
    const prefix = join(dir, "node");
    file(join(prefix, "lib", "node_modules", "@openai", "codex", "bin", "codex.js"));
    file(join(prefix, "bin", "npm"));
    symlinkSync(join(prefix, "lib", "node_modules", "@openai", "codex", "bin", "codex.js"), join(prefix, "bin", "codex"));
    expect(readSetup("codex", join(prefix, "bin", "codex"), env, "darwin").command).toEqual([join(prefix, "bin", "npm"), "install", "--global", "--prefix", prefix, "@openai/codex@latest"]);
    // Missing, with npm on the PATH.
    expect(readSetup("codex", null, { HOME: dir, PATH: join(prefix, "bin") }, "darwin").command).toEqual([join(prefix, "bin", "npm"), "install", "--global", "@openai/codex@latest"]);
  });
});

describe("the latest version", () => {
  it("asks npm's registry for the package's latest tag, and says why it is not known", async () => {
    const urls: string[] = [];
    const answer = (status: number, body: unknown): Fetch => async (url) => {
      urls.push(url);
      return { ok: status === 200, status, json: async () => body };
    };
    expect(await latestVersion("codex", { fetch: answer(200, { name: "@openai/codex", version: "0.168.0" }) })).toEqual({ version: "0.168.0", error: null });
    expect(await latestVersion("claude", { fetch: answer(200, { version: "2.1.340" }), registry: "http://127.0.0.1:9/npm/" })).toEqual({ version: "2.1.340", error: null });
    expect(urls).toEqual(["https://registry.npmjs.org/@openai%2Fcodex/latest", "http://127.0.0.1:9/npm/@anthropic-ai%2Fclaude-code/latest"]);
    expect(await latestVersion("codex", { fetch: answer(404, {}) })).toEqual({ version: null, error: "npm answered 404" });
    expect(await latestVersion("codex", { fetch: answer(200, { version: "<script>" }) })).toEqual({ version: null, error: "npm gave no version" });
    const slow: Fetch = async () => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    };
    expect(await latestVersion("codex", { fetch: slow })).toEqual({ version: null, error: "npm did not answer in time" });
    // A test profile looks nothing up.
    const before = urls.length;
    expect(await latestVersion("codex", { fetch: answer(200, { version: "1.0.0" }), registry: null })).toEqual({ version: null, error: "not looked up in a test profile" });
    expect(urls).toHaveLength(before);
  });

  it("compares what a CLI printed with npm's version", () => {
    expect(versionIn("2.1.318 (Claude Code)")).toBe("2.1.318");
    expect(versionIn("codex-cli 0.167.2")).toBe("0.167.2");
    expect(versionIn("codex-cli 0.168.0-alpha.3")).toBe("0.168.0-alpha.3");
    expect(versionIn("dev build")).toBeNull();
    expect(compareVersions("2.1.340", "2.1.318")).toBeGreaterThan(0);
    expect(compareVersions("0.168.0-alpha.3", "0.168.0")).toBeLessThan(0);
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(updateAvailable("2.1.318 (Claude Code)", "2.1.340")).toBe(true);
    expect(updateAvailable("codex-cli 0.167.2", "0.167.2")).toBe(false);
    expect(updateAvailable("codex-cli 0.168.0", "0.167.2")).toBe(false);
    expect(updateAvailable(null, "0.167.2")).toBeNull();
    expect(updateAvailable("0.1.0", null)).toBeNull();
  });
});

describe("running an update", () => {
  it("runs the command as given, with its own folder first on the PATH, and keeps the readable tail of what it printed", async () => {
    const calls: Array<{ cmd: string; args: string[]; path: string | undefined; timeoutMs: number }> = [];
    const run: SetupRunner = async (cmd, args, o) => {
      calls.push({ cmd, args, path: o.env.PATH, timeoutMs: o.timeoutMs });
      return { code: 0, stdout: "\u001b[32mchanged 1 package\u001b[0m\n", stderr: "fetching 10%\rfetching 100%\n", timedOut: false };
    };
    const command = ["/Users/u/.nvm/versions/node/v24.20.0/bin/npm", "install", "--global", "--prefix", "/Users/u/.nvm/versions/node/v24.20.0", "@openai/codex@latest"];
    const ran = await runSetup(command, { env: { PATH: "/usr/bin:/bin" }, cwd: "/tmp", run, platform: "darwin" });
    expect(ran).toEqual({ command, code: 0, timedOut: false, output: "changed 1 package\nfetching 100%" });
    expect(calls).toEqual([{ cmd: command[0], args: command.slice(1), path: "/Users/u/.nvm/versions/node/v24.20.0/bin:/usr/bin:/bin", timeoutMs: 600_000 }]);
    const windowsRun = await runSetup(["C:\\nodejs\\npm.cmd", "install"], { env: { Path: "C:\\Windows" }, cwd: "C:\\", run: async (_c, _a, o) => ({ code: 1, stdout: "", stderr: `EBUSY ${o.env.Path}`, timedOut: false }), platform: "win32" });
    expect(windowsRun).toMatchObject({ code: 1, output: "EBUSY C:\\nodejs;C:\\Windows" });
    const failed = await runSetup(["/nope"], { env: {}, cwd: "/", run: async () => {
      throw new Error("spawn /nope ENOENT");
    }, platform: "linux" });
    expect(failed).toEqual({ command: ["/nope"], code: null, timedOut: false, output: "spawn /nope ENOENT" });
  });

  it("keeps the tail of a long output", () => {
    const text = outputText("x".repeat(9000) + "end", "");
    expect(text.length).toBe(8001);
    expect(text.startsWith("…")).toBe(true);
    expect(text.endsWith("end")).toBe(true);
  });
});
