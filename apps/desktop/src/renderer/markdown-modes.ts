// A Markdown file in two views ("Mở", design docs/superpowers/specs/2026-11-18-desktop-open-markdown-design.md,
// section 10): Xem, the formatted editor (markdown-editor.ts), and Mã nguồn, its text in the code editor with the changed
// lines marked (code-viewer.ts). What is typed in one goes with it to the other; a view whose text cannot be written
// without loss (the formatted editor's refusals) does not hand it over, and says why, so nothing is lost on the way.
import { createCodeViewer, type CodeViewer } from "./code-viewer.js";
import { createMarkdownViewer, type DocumentViewer, type ViewerContext } from "./markdown-editor.js";

export type MarkdownMode = "view" | "source";

export interface MarkdownModesViewer extends DocumentViewer {
  mode(): MarkdownMode;
  /** Shows the other view; false (and why, under the switch) when the text could not go across. */
  setMode(mode: MarkdownMode): boolean;
}

export function createMarkdownModes(
  ctx: ViewerContext,
  makeFormatted: (ctx: ViewerContext) => DocumentViewer = createMarkdownViewer,
  makeCode: (ctx: ViewerContext) => CodeViewer = createCodeViewer,
): MarkdownModesViewer {
  const doc = ctx.doc ?? document;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const original = ctx.info.text;
  /** While a view is given the other's text, its own change is not a new edit (it was counted when typed). */
  let quiet = false;
  const changed = () => {
    if (!quiet) ctx.changed();
  };

  let mode: MarkdownMode = "view";
  let visible = false;
  let formattedFrom = original;
  let formatted = makeFormatted({ ...ctx, changed });
  let code: CodeViewer | null = null;
  /** The source's text when it was last shown: a change since is given to the formatted view when it comes back. */
  let codeAtSwitch: string | null = null;

  const element = make("div", "md-modes-wrap");
  const bar = make("div", "md-modes");
  const segment = make("div", "segmented");
  segment.setAttribute("role", "group");
  segment.setAttribute("aria-label", "Cách xem");
  const buttons = new Map<MarkdownMode, HTMLButtonElement>();
  for (const [m, label] of [["view", "Xem"], ["source", "Mã nguồn"]] as const) {
    const b = make("button", "seg", label);
    b.type = "button";
    b.addEventListener("click", () => void viewer.setMode(m));
    buttons.set(m, b);
    segment.append(b);
  }
  const problem = make("div", "md-modes-problem");
  problem.setAttribute("role", "alert");
  problem.hidden = true;
  bar.append(segment);
  const toolsSlot = make("div", "md-modes-tools");
  const page = make("div", "md-modes-page");
  page.append(formatted.element);
  element.append(bar, problem, toolsSlot, page);

  const draw = (): void => {
    for (const [m, b] of buttons) {
      b.setAttribute("aria-pressed", String(m === mode));
      b.classList.toggle("active", m === mode);
    }
    toolsSlot.hidden = mode !== "source";
    page.hidden = mode !== "view";
    code?.shown?.(visible && mode === "source");
    formatted.shown?.(visible && mode === "view");
  };

  const say = (reasons: string[] | null): void => {
    problem.replaceChildren();
    problem.hidden = !reasons;
    if (!reasons) return;
    problem.append(make("strong", undefined, "Chưa chuyển được sang mã nguồn: phần đang sửa chưa ghi lại được nguyên văn."));
    const list = make("ul");
    for (const r of reasons) list.append(make("li", undefined, r));
    problem.append(list);
  };

  const viewer: MarkdownModesViewer = {
    element,
    mode: () => mode,
    inFrame: () => mode === "source",
    setMode(next: MarkdownMode): boolean {
      if (next === mode) return true;
      if (next === "source") {
        const t = formatted.text();
        if (!t.ok) {
          say(t.reasons);
          return false;
        }
        say(null);
        if (!code) {
          code = makeCode({ ...ctx, info: { ...ctx.info, text: original }, changed });
          toolsSlot.append(code.element);
        }
        if (code.current() !== t.text) {
          quiet = true;
          try {
            code.reset(t.text);
          } finally {
            quiet = false;
          }
        }
        codeAtSwitch = code.current();
        mode = "source";
      } else {
        const text = code?.current() ?? formattedFrom;
        if (code && text !== codeAtSwitch) {
          // Typed in the source: the formatted view starts again from that text.
          formatted.destroy();
          formattedFrom = text;
          formatted = makeFormatted({ ...ctx, info: { ...ctx.info, text }, changed });
          page.replaceChildren(formatted.element);
        }
        mode = "view";
      }
      // The pane shows (or hides) the frame first, then the source is told it is shown, so it can measure its box.
      ctx.reshaped?.();
      draw();
      viewer.focus();
      return true;
    },
    shown(v: boolean) {
      visible = v;
      draw();
    },
    edited: () => (mode === "source" && code ? code.edited() : formattedFrom !== original || formatted.edited()),
    text: () => (mode === "source" && code ? code.text() : formatted.text()),
    notices: () => formatted.notices(),
    reveal(position, anchor) {
      if (mode === "source" && code) code.reveal(position, anchor);
      else formatted.reveal(position, anchor);
    },
    focus() {
      if (mode === "source" && code) code.focus();
      else formatted.focus();
    },
    destroy() {
      formatted.destroy();
      code?.destroy();
      element.remove();
    },
  };
  draw();
  return viewer;
}
