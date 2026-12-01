// "Mở" for every file of a codebase (design section 10), in the whole app: an agent's answer links to source files in
// a git repository, each opens in a tab of the right-hand panel beside the chat, in the code editor (Monaco, in its own
// page editor.html), with the lines that differ from Git HEAD marked in the gutter. Typing moves the marks, Save writes
// the file, the other side ("Đầu run") says why it has nothing here, the old lines show under the new ones, and quitting
// with two unsaved tabs asks one question for both.
//   npm run build && npm run test:e2e -- open-code   (in apps/desktop)
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type ElectronApplication, type FrameLocator, type Page } from "playwright";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import YAML from "yaml";
import { userConfigPath } from "@agentduo/engine/config/config";
import { userDataEnv } from "@agentduo/engine/testing/config";
import { FakeClis } from "@agentduo/engine/testing/fake-clis";
import { tempDir } from "@agentduo/engine/testing/tmp";

const desktop = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const SHOWN = ".chat-mount:not([hidden])";
const COMMITTED = 'export function add(a: number, b: number): number {\n  return a + b;\n}\n\nexport const name = "app";\n';
// One line changed, one added since the commit.
const WORKING = 'export function add(a: number, b: number): number {\n  return a + b + 0;\n}\n\nexport const name = "app";\nexport const version = 2;\n';
const UTIL = "def double(x):\n    return x * 2\n";

let scratch: { path: string; cleanup(): void };
let fake: FakeClis;
let env: Record<string, string>;
let repo: string;
let app: ElectronApplication | null = null;
let page: Page;
const log: string[] = [];

/** git in the scratch repository only: none of the environment's GIT_* variables, a fixed author. */
function git(...args: string[]): string {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  return execFileSync("git", ["-c", "user.name=QA", "-c", "user.email=qa@example.test", "-c", "commit.gpgsign=false", ...args], { cwd: repo, env: clean, encoding: "utf8" });
}

const link = (label: string) => page.locator(`${SHOWN} .md-link-open`).filter({ hasText: label });
const modal = () => page.locator('[role="alertdialog"]:visible');
const selectedTab = () => page.getByRole("tab", { selected: true });
const editorFrame = (): FrameLocator => page.frameLocator('iframe[title="Trình soạn mã"]');
/** The editor box shown in the frame (each open file has one; the others are hidden). */
const shownEditor = () => editorFrame().locator(".code-box:not([hidden]) .monaco-editor").first();
/** What a Monaco view shows, its spaces as typed (it draws them as non-breaking ones). */
const textOf = async (locator: ReturnType<typeof shownEditor>): Promise<string> => (await locator.innerText()).replace(/\u00a0/g, " ");
const tools = () => page.locator(".doc-view:not([hidden]) .code-tools").filter({ visible: true });
const stats = () => tools().locator(".code-stats").innerText();
const fileTab = (name: string) => page.getByRole("tab", { name: new RegExp(`^${name.replace(/\./g, "\\.")}`) });

/** Puts the caret at the end of the shown file through Monaco itself, then types as the user does. */
async function typeAtEnd(text: string): Promise<void> {
  await shownEditor().locator(".view-lines").click();
  const frame = page.frames().find((f) => f.url().endsWith("/editor.html"))!;
  await frame.evaluate(() => {
    type Editor = { getDomNode(): HTMLElement | null; getModel(): { getLineCount(): number; getLineMaxColumn(l: number): number } | null; setPosition(p: { lineNumber: number; column: number }): void; focus(): void };
    const api = (window as unknown as { agentduoMonaco: { editor: { getEditors(): Editor[] } } }).agentduoMonaco;
    const editor = api.editor.getEditors().find((e) => (e.getDomNode()?.getBoundingClientRect().width ?? 0) > 0)!;
    const model = editor.getModel()!;
    const last = model.getLineCount();
    editor.setPosition({ lineNumber: last, column: model.getLineMaxColumn(last) });
    editor.focus();
  });
  await page.keyboard.type(text);
}

async function openFile(label: string, name: string): Promise<void> {
  await link(label).click();
  await expect.poll(() => selectedTab().innerText(), { timeout: 10_000 }).toContain(name);
  await shownEditor().waitFor({ timeout: 20_000 });
  await expect.poll(() => textOf(shownEditor().locator(".view-lines")), { timeout: 10_000 }).not.toBe("");
}

beforeAll(async () => {
  scratch = tempDir();
  fake = new FakeClis(scratch.path).install();
  // A repository outside every project: the conversation has no project (so no run), and HEAD is the file's own repo's.
  repo = join(scratch.path, "repo");
  mkdirSync(join(repo, "src"), { recursive: true });
  git("init", "-q");
  writeFileSync(join(repo, "src", "app.ts"), COMMITTED);
  writeFileSync(join(repo, "src", "util.py"), UTIL);
  git("add", ".");
  git("commit", "-q", "-m", "first");
  writeFileSync(join(repo, "src", "app.ts"), WORKING);
  const config = join(scratch.path, "config");
  env = Object.fromEntries(Object.entries({
    ...process.env, AGENTDUO_DESKTOP_USER_DATA: join(scratch.path, "profile"), AGENTDUO_DESKTOP_LOG: "1",
    HOME: join(scratch.path, "home"), USERPROFILE: join(scratch.path, "home"), XDG_CONFIG_HOME: config, APPDATA: config,
    ...userDataEnv(join(scratch.path, "data")),
  }).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "ELECTRON_RUN_AS_NODE" && !/^GIT_/i.test(e[0])));
  mkdirSync(env.HOME!, { recursive: true });
  const user = userConfigPath(env);
  mkdirSync(join(user, ".."), { recursive: true });
  writeFileSync(user, YAML.stringify({ claude: { bin: fake.path("claude") }, codex: { bin: fake.path("codex") } }));
  const electronPath = createRequire(join(desktop, "package.json"))("electron") as unknown as string;
  app = await electron.launch({ executablePath: electronPath, args: [desktop, ...(process.env.AGENTDUO_E2E_NO_SANDBOX ? ["--no-sandbox"] : [])], env, timeout: 60_000 });
  const keep = (d: Buffer) => log.push(...String(d).split("\n").filter(Boolean));
  app.process().stdout?.on("data", keep);
  app.process().stderr?.on("data", keep);
  page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  await page.locator(".overlay.onboarding").getByRole("button", { name: "Continue without a project" }).click();
  await page.locator(`${SHOWN} .composer-input`).waitFor({ timeout: 30_000 });
  const app_ts = join(repo, "src", "app.ts");
  const util_py = join(repo, "src", "util.py");
  fake.setScenario({ chat_codex: [{ answer: `I changed [the app](<${app_ts}>) and read [the helper](<${util_py}>).` }] });
  const input = page.locator(`${SHOWN} .composer-input`);
  await input.fill("Change the app");
  await input.press("Enter");
  await link("the helper").waitFor({ timeout: 30_000 });
});

beforeEach(({ onTestFailed }) => onTestFailed(() => console.log(`the app's log:\n${log.slice(-120).join("\n")}`)));

afterAll(async () => {
  if (app) {
    const a = app;
    const gone = new Promise<void>((r) => (a.process().exitCode !== null ? r() : a.process().once("exit", () => r())));
    await a.evaluate(({ app }) => app.exit(0)).catch(() => undefined);
    await gone;
  }
  fake.restore();
  scratch.cleanup();
});

describe("Mở: a source file in the panel's code editor", () => {
  it("opens in a tab beside the chat, in Monaco, with the lines changed since HEAD marked", async () => {
    await openFile("the app", "app.ts");
    // The chat stays in the middle and usable.
    expect(await page.locator(`${SHOWN} .composer-input`).isVisible()).toBe(true);
    expect(await page.getByRole("region", { name: "Mở: app.ts", exact: true }).count()).toBe(1);
    expect(await textOf(shownEditor().locator(".view-lines"))).toContain("export const version = 2;");
    expect(await tools().locator(".code-language").innerText()).toBe("TypeScript");
    // Git HEAD is the side shown first; one line added, one changed.
    await expect.poll(() => tools().getByRole("button", { name: "Git HEAD", exact: true }).getAttribute("aria-pressed"), { timeout: 10_000 }).toBe("true");
    await expect.poll(stats, { timeout: 10_000 }).toBe("+1 ~1");
    expect(await shownEditor().locator(".mark-modified").count()).toBe(1);
    expect(await shownEditor().locator(".mark-added").count()).toBe(1);
    // Opening wrote nothing.
    expect(readFileSync(join(repo, "src", "app.ts"), "utf8")).toBe(WORKING);
  });

  it("marks what is typed, and writes the file only on Save", async () => {
    await typeAtEnd("// typed");
    await expect.poll(() => page.locator(".doc-view:not([hidden]) .doc-status").innerText()).toMatch(/chưa lưu/i);
    await expect.poll(stats, { timeout: 5000 }).toBe("+2 ~1");
    expect(await selectedTab().getByRole("img", { name: "chưa lưu" }).count()).toBe(1);
    expect(readFileSync(join(repo, "src", "app.ts"), "utf8")).toBe(WORKING);
    await page.locator(".doc-view:not([hidden])").getByRole("button", { name: "Lưu", exact: true }).click();
    await expect.poll(() => readFileSync(join(repo, "src", "app.ts"), "utf8")).toBe(`${WORKING}// typed`);
    await expect.poll(() => selectedTab().getByRole("img", { name: "chưa lưu" }).count()).toBe(0);
  });

  it("says why the run's side has nothing here, keeps HEAD's marks, and reads HEAD again on refresh", async () => {
    await tools().getByRole("button", { name: "Đầu run", exact: true }).click();
    await expect.poll(() => tools().locator(".code-note").innerText()).toMatch(/^Đầu run: không có \(.*not in a project/);
    expect(await tools().getByRole("button", { name: "Git HEAD", exact: true }).getAttribute("aria-pressed")).toBe("true");
    expect(await stats()).toBe("+2 ~1");
    // HEAD moves on (the change is committed): reading it again leaves nothing marked.
    git("commit", "-q", "-am", "second");
    await tools().getByRole("button", { name: "Đọc lại bản để so", exact: true }).click();
    await expect.poll(stats, { timeout: 10_000 }).toBe("Không đổi");
    expect(await shownEditor().locator(".mark-added, .mark-modified").count()).toBe(0);
    await expect.poll(() => tools().locator(".code-note").innerText()).toBe("");
  });

  it("shows the old lines under the new ones, and goes back to the editor", async () => {
    writeFileSync(join(repo, "src", "app.ts"), `${WORKING}// typed`.replace("return a + b + 0;", "return a + b + 0; // kept"));
    git("commit", "-q", "-am", "third");
    await tools().getByRole("button", { name: "Đọc lại bản để so", exact: true }).click();
    // The text open (unchanged since its save) differs from the new HEAD in one line.
    await expect.poll(stats, { timeout: 10_000 }).toBe("~1");
    const old = tools().getByRole("button", { name: "Hiện dòng cũ" });
    await old.click();
    expect(await old.getAttribute("aria-pressed")).toBe("true");
    const diff = editorFrame().locator(".code-box:not([hidden]) .monaco-diff-editor");
    await diff.waitFor({ timeout: 10_000 });
    await expect.poll(() => textOf(diff), { timeout: 10_000 }).toContain("return a + b + 0; // kept");
    await old.click();
    await diff.waitFor({ state: "hidden", timeout: 10_000 });
    await shownEditor().waitFor();
  });

  it("asks one question for two unsaved tabs when the app quits, and Keep editing keeps both", async () => {
    await typeAtEnd("\n// more");
    await openFile("the helper", "util.py");
    expect(await tools().locator(".code-language").innerText()).toBe("Python");
    await expect.poll(stats, { timeout: 10_000 }).toBe("Không đổi");
    await typeAtEnd("\n# note");
    await expect.poll(() => page.locator(".file-tab.dirty").count()).toBe(2);
    await app!.evaluate(({ app }) => app.quit());
    await modal().waitFor({ timeout: 10_000 });
    expect(await modal().innerText()).toMatch(/2 tài liệu/);
    await modal().getByRole("button", { name: "Tiếp tục chỉnh sửa", exact: true }).click();
    await modal().waitFor({ state: "hidden" });
    expect(await app!.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1);
    expect(await page.locator(".file-tab.dirty").count()).toBe(2);
    expect(readFileSync(join(repo, "src", "util.py"), "utf8")).toBe(UTIL);
    // Both tabs are there, each with its own text.
    await fileTab("app.ts").click();
    await expect.poll(() => textOf(shownEditor().locator(".view-lines"))).toContain("// more");
    await fileTab("util.py").click();
    await expect.poll(() => textOf(shownEditor().locator(".view-lines"))).toContain("# note");
  });
});
