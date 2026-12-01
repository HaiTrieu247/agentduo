// The code editor's frame in the right-hand panel ("Mở", design docs/superpowers/specs/
// 2026-11-18-desktop-open-markdown-design.md, section 10). Monaco runs in its own page, editor.html, on the app's
// origin: that page's policy lets Monaco write the styles it needs (style attributes, <style> elements) while the
// chat's page keeps `style-src 'self'` (main/resources.ts). This page drives it through the frame's `agentduoMonaco`
// (renderer/monaco/entry.ts): one frame for every open file, each file a box of its own in the frame's body
// (renderer/code-viewer.ts). The frame is loaded the first time a file needs it, so the window starts as before.
//
// Monaco's theme is made from the app's tokens (styles/tokens.css) and follows the app's theme and text size; the
// colours of the gutter's marks go into the frame's own variables, which its stylesheet reads (monaco/frame.css).
import type * as Monaco from "monaco-editor/editor/editor.api";
import { cssColorToHex } from "./code-marks.js";

export type MonacoApi = typeof Monaco;

/** The colours Monaco's theme takes from the tokens, by Monaco's name. */
const THEME_COLORS: Readonly<Record<string, string>> = {
  "editor.background": "--bg",
  "editor.foreground": "--fg",
  "editorLineNumber.foreground": "--fg-placeholder",
  "editorLineNumber.activeForeground": "--fg",
  "editorCursor.foreground": "--fg",
  "editor.selectionBackground": "--select-bg",
  "editor.inactiveSelectionBackground": "--hover-bg",
  "editor.lineHighlightBackground": "--hover-bg",
  "editorIndentGuide.background1": "--line",
  "editorIndentGuide.activeBackground1": "--line-strong",
  "editorWhitespace.foreground": "--line-strong",
  "editorWidget.background": "--bg-elev",
  "editorWidget.border": "--line",
  "editorHoverWidget.background": "--bg-elev",
  "editorHoverWidget.border": "--line",
  "input.background": "--bg-input",
  "input.border": "--line",
  "input.foreground": "--fg",
  "focusBorder": "--focus-c",
  "scrollbarSlider.background": "--fill-control",
  "scrollbarSlider.hoverBackground": "--fill-control-hover",
  "scrollbarSlider.activeBackground": "--line-strong",
  "menu.background": "--bg-elev",
  "menu.foreground": "--fg",
  "menu.selectionBackground": "--select-bg",
  "menu.separatorBackground": "--line",
  "diffEditor.insertedLineBackground": "--add-bg",
  "diffEditor.removedLineBackground": "--del-bg",
  "diffEditor.insertedTextBackground": "--add-bg",
  "diffEditor.removedTextBackground": "--del-bg",
  "diffEditorGutter.insertedLineBackground": "--add-bg",
  "diffEditorGutter.removedLineBackground": "--del-bg",
};

/** The gutter's marks, as the frame's stylesheet names them, by token. */
const MARK_COLORS: Readonly<Record<string, string>> = { "--mark-added": "--ok-c", "--mark-modified": "--mod-c", "--mark-deleted": "--err-c" };

export interface EditorLook {
  fontFamily: string;
  fontSize: number;
  /** The marks' colours for the overview ruler (the scrollbar's lane), as hex. */
  marks: { added: string; modified: string; deleted: string };
}

/** The frame and the Monaco in it, shared by every open file. */
export class CodeHost {
  readonly frame: HTMLIFrameElement;
  private loading: Promise<MonacoApi> | null = null;
  private api: MonacoApi | null = null;
  private readonly lookers = new Set<(look: EditorLook) => void>();
  private observer: MutationObserver | null = null;
  private sizer: ResizeObserver | null = null;
  private readonly waiting = new Set<() => void>();

  constructor(private readonly doc: Document = document, private readonly src = "editor.html") {
    this.frame = doc.createElement("iframe");
    this.frame.className = "code-frame";
    this.frame.title = "Trình soạn mã";
    this.frame.hidden = true;
  }

  /** Monaco, once the frame's page has it. The first call loads the page; the frame must be in the document by then. */
  load(): Promise<MonacoApi> {
    if (this.loading) return this.loading;
    const loading = new Promise<MonacoApi>((resolve, reject) => {
      this.frame.addEventListener("load", () => {
        const api = (this.frame.contentWindow as (Window & { agentduoMonaco?: MonacoApi }) | null)?.agentduoMonaco;
        if (!api) return reject(new Error("Không tải được trình soạn mã."));
        this.api = api;
        this.applyLook();
        this.follow();
        resolve(api);
      }, { once: true });
      this.frame.src = this.src;
    });
    // A page that did not load is loaded again by the next file that asks.
    loading.catch(() => {
      if (this.loading === loading) this.loading = null;
    });
    this.loading = loading;
    return loading;
  }

  /** The frame's document, where each file puts its box; null until the page has loaded. */
  get frameDocument(): Document | null {
    return this.api ? this.frame.contentDocument : null;
  }

  /** The frame has a size on the screen (the panel shows it): Monaco measures the font when an editor starts. */
  visible(): boolean {
    return this.frame.clientWidth > 0 && this.frame.clientHeight > 0;
  }

  /** Calls `fn` once the frame has a size on the screen (at once when it has one). */
  whenVisible(fn: () => void): void {
    if (this.visible()) return fn();
    this.waiting.add(fn);
    if (this.sizer || typeof ResizeObserver === "undefined") return;
    this.sizer = new ResizeObserver(() => {
      if (!this.visible()) return;
      const due = Array.from(this.waiting);
      this.waiting.clear();
      for (const f of due) f();
    });
    this.sizer.observe(this.frame);
  }

  /** How the editors look now (the app's text size and the marks' colours). */
  look(): EditorLook {
    const style = this.doc.defaultView?.getComputedStyle(this.doc.documentElement);
    const token = (name: string): string => style?.getPropertyValue(name).trim() ?? "";
    const px = Number.parseFloat(token("--font-size")) || 14;
    return {
      fontFamily: token("--font-mono") || "monospace",
      // Code a little smaller than the text around it, as in the chat's code blocks.
      fontSize: Math.max(10, Math.round(px * 0.93)),
      marks: {
        added: cssColorToHex(token("--ok-c")) ?? "#16723a",
        modified: cssColorToHex(token("--mod-c")) ?? "#0969da",
        deleted: cssColorToHex(token("--err-c")) ?? "#b91f2a",
      },
    };
  }

  /** `fn` is told whenever the app's theme or text size changes; returns how to stop. */
  onLook(fn: (look: EditorLook) => void): () => void {
    this.lookers.add(fn);
    return () => this.lookers.delete(fn);
  }

  /** The theme from the tokens, and the marks' colours into the frame's variables. */
  applyLook(): void {
    const api = this.api;
    if (!api) return;
    const style = this.doc.defaultView?.getComputedStyle(this.doc.documentElement);
    const token = (name: string): string | null => cssColorToHex(style?.getPropertyValue(name) ?? "");
    const colors: Record<string, string> = {};
    for (const [key, name] of Object.entries(THEME_COLORS)) {
      const hex = token(name);
      if (hex) colors[key] = hex;
    }
    // The line under the caret is a fill of its own: no border around it.
    colors["editor.lineHighlightBorder"] = "#00000000";
    const dark = this.doc.documentElement.dataset.theme === "dark";
    api.editor.defineTheme("agentduo", { base: dark ? "vs-dark" : "vs", inherit: true, rules: [], colors });
    api.editor.setTheme("agentduo");
    const root = this.frame.contentDocument?.documentElement;
    if (root) {
      root.style.colorScheme = dark ? "dark" : "light";
      for (const [name, from] of Object.entries(MARK_COLORS)) root.style.setProperty(name, style?.getPropertyValue(from).trim() ?? "");
    }
    const look = this.look();
    for (const fn of this.lookers) fn(look);
  }

  /** The theme and the text size are on the page's root (renderer/theme.ts): the editors follow them. */
  private follow(): void {
    if (this.observer || typeof MutationObserver === "undefined") return;
    this.observer = new MutationObserver(() => this.applyLook());
    this.observer.observe(this.doc.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
  }
}
