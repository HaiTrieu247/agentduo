// The fake CLIs the tests run, as POSIX scripts and as Windows .cmd shims, and how agentduo finds and starts such
// shims: PATH/Path and PATHEXT as Windows reads them, quoting, and arguments with spaces and Unicode.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CMD_LINE_MAX, runProcess, shimTarget, windowsShimCommand } from "../../src/agents/process.js";
import { envValue, resolveBinary } from "../../src/agents/resolve.js";
import { FakeClis, fakeShim } from "../helpers/fake-clis.js";
import { tempDir } from "../helpers/tmp.js";

const dirs: Array<{ cleanup(): void }> = [];
afterEach(() => {
  while (dirs.length) dirs.pop()!.cleanup();
});
const tmp = () => {
  const t = tempDir();
  dirs.push(t);
  return t.path;
};

describe("fake CLI shims", () => {
  it("are .cmd files on Windows that pass every argument and the runtime's environment", () => {
    const shim = fakeShim("codex", { exec: "C:\\Program Files\\agentduo\\agentduo.exe", env: { ELECTRON_RUN_AS_NODE: "1" } }, "win32", "C:\\fake agent.mjs");
    expect(shim.file).toBe("codex.cmd");
    expect(shim.text).toBe('@echo off\r\nset "ELECTRON_RUN_AS_NODE=1"\r\n"C:\\Program Files\\agentduo\\agentduo.exe" "C:\\fake agent.mjs" codex %*\r\n');
  });

  it("are shell scripts elsewhere, with the runtime named explicitly, never left to process.execPath", () => {
    const shim = fakeShim("claude", { exec: "/Applications/agentduo.app/Contents/MacOS/agentduo", env: { ELECTRON_RUN_AS_NODE: "1", X: "it's" } }, "darwin", "/f.mjs");
    expect(shim).toEqual({ file: "claude", text: `#!/bin/sh\nELECTRON_RUN_AS_NODE='1' X='it'\\''s' exec "/Applications/agentduo.app/Contents/MacOS/agentduo" "/f.mjs" claude "$@"\n` });
  });

  it.skipIf(process.platform === "win32")("run the fake agent with arguments holding spaces, quotes and Unicode, unchanged", async () => {
    const dir = tmp();
    const fake = new FakeClis(dir).install();
    try {
      const args = ["--version", "Dự án mẫu", "a b", `it's "quoted"`];
      const r = await runProcess(fake.path("codex"), args, { cwd: dir, timeoutMs: 15_000 });
      expect(r.code).toBe(0);
      expect(r.stdout).toContain("codex-fake 1.0.0");
    } finally {
      fake.restore();
    }
  });
});

describe("Windows: finding and starting CLI shims", () => {
  it("reads PATH and PATHEXT whatever their case, as Windows does", () => {
    expect(envValue({ Path: "C:\\bin" }, "PATH", "win32")).toBe("C:\\bin");
    expect(envValue({ PATH: "C:\\a", Path: "C:\\b" }, "PATH", "win32")).toBe("C:\\a");
    expect(envValue({ Path: "x" }, "PATH", "darwin")).toBeUndefined();
  });

  it("finds codex.cmd on a Path, and never the bare shell script npm puts beside it", () => {
    const dir = join(tmp(), "npm");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "codex"), "#!/bin/sh\n");
    writeFileSync(join(dir, "codex.cmd"), "@echo off\r\n");
    writeFileSync(join(dir, "claude.exe"), "");
    const env = { Path: `C:\\none;${dir}`, PATHEXT: ".COM;.EXE;.BAT;.CMD", USERPROFILE: dir };
    expect(resolveBinary("codex", "codex", env, "win32")).toBe(join(dir, "codex.cmd"));
    expect(resolveBinary("claude.exe", "claude", env, "win32")).toBe(join(dir, "claude.exe"));
    expect(resolveBinary("claude", "claude", env, "win32")).toBe(join(dir, "claude.exe"));
  });

  it("quotes the shim's command line for cmd.exe: spaces, quotes and shell characters stay one word each", () => {
    expect(windowsShimCommand("C:\\Users\\Mai Anh\\AppData\\Roaming\\npm\\codex.cmd", ["exec", "--cd", "C:\\Dự án\\x", 'say "hi"', "a&b", "plain"]))
      .toBe('"C:\\Users\\Mai Anh\\AppData\\Roaming\\npm\\codex.cmd" exec --cd "C:\\Dự án\\x" "say ""hi""" "a&b" plain');
  });

  it("reads what a shim runs, for a command line too long for cmd.exe: npm's, with or without node.exe beside it, and the fake CLIs'", () => {
    // npm's cmd-shim, as `npm install -g @anthropic-ai/claude-code` writes it.
    const npm = [
      "@ECHO off", "GOTO start", ":find_dp0", "SET dp0=%~dp0", "EXIT /b", ":start", "SETLOCAL", "CALL :find_dp0", "",
      'IF EXIST "%dp0%\\node.exe" (', '  SET "_prog=%dp0%\\node.exe"', ") ELSE (", '  SET "_prog=node"', "  SET PATHEXT=%PATHEXT:;.JS;=;%", ")", "",
      'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*', "",
    ].join("\r\n");
    const shim = "C:\\Users\\Mai Anh\\AppData\\Roaming\\npm\\claude.cmd";
    const cli = "C:\\Users\\Mai Anh\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js";
    expect(shimTarget(shim, npm, () => false)).toEqual({ cmd: "node", args: [cli], env: {} });
    expect(shimTarget(shim, npm, (p) => p === "C:\\Users\\Mai Anh\\AppData\\Roaming\\npm\\node.exe"))
      .toEqual({ cmd: "C:\\Users\\Mai Anh\\AppData\\Roaming\\npm\\node.exe", args: [cli], env: {} });
    const fake = fakeShim("claude", { exec: "C:\\Program Files\\agentduo\\agentduo.exe", env: { ELECTRON_RUN_AS_NODE: "1" } }, "win32", "C:\\fake agent.mjs");
    expect(shimTarget("C:\\bin\\claude.cmd", fake.text))
      .toEqual({ cmd: "C:\\Program Files\\agentduo\\agentduo.exe", args: ["C:\\fake agent.mjs", "claude"], env: { ELECTRON_RUN_AS_NODE: "1" } });
    // Anything else goes through cmd.exe as always.
    expect(shimTarget("C:\\bin\\x.cmd", '@echo off\r\n"%APPDATA%\\tool\\x.exe" %*\r\n')).toBeNull();
    expect(shimTarget("C:\\bin\\x.cmd", "@echo off\r\nx.exe %* --more\r\n")).toBeNull();
    expect(shimTarget("C:\\bin\\x.cmd", "@echo off\r\necho hi\r\n")).toBeNull();
  });

  it.runIf(process.platform === "win32")("gives a .cmd shim an argument longer than cmd.exe takes, whole (a JSON schema for Claude)", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "echo.mjs"), "process.stdout.write(JSON.stringify(process.argv.slice(2)));\n");
    writeFileSync(join(dir, "echo.cmd"), `@echo off\r\n"${process.execPath}" "${join(dir, "echo.mjs")}" %*\r\n`);
    const schema = JSON.stringify({ type: "object", properties: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`field_${i}`, { type: "string", description: `say "hi" & 50% <${i}>` }])) });
    expect(schema.length).toBeGreaterThan(CMD_LINE_MAX);
    const short = await runProcess(join(dir, "echo.cmd"), ["-p", "plain words"], { cwd: dir, timeoutMs: 15_000 });
    expect(JSON.parse(short.stdout)).toEqual(["-p", "plain words"]);
    const long = await runProcess(join(dir, "echo.cmd"), ["-p", "--json-schema", schema], { cwd: dir, timeoutMs: 15_000 });
    expect(long.code).toBe(0);
    expect(JSON.parse(long.stdout)).toEqual(["-p", "--json-schema", schema]);
  });
});
