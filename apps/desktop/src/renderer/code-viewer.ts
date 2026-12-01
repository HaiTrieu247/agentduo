// Every file that is not Markdown, as code ("Mở", design docs/superpowers/specs/2026-11-18-desktop-open-markdown-design.md,
// section 10): Monaco in the panel's frame (renderer/code-host.ts), coloured by the language its name says, with the
// lines added, changed and deleted marked in the gutter and the scrollbar against what the file is compared with: Git
// HEAD (the last commit of its repository) or the start of the conversation's run, which the user switches between. "Show
// old lines" turns the same text into Monaco's inline diff, the old lines between the new ones.
//
// The text is kept byte for byte: Monaco keeps one kind of line ending, so a file with several opens to read only
// (saving would rewrite them), and a byte order mark is given back when the text is saved.
import type * as Monaco from "monaco-editor/editor/editor.api";
import type { DocumentBaseKind, DocumentBaseText } from "../shared/documents.js";
import type { CodeHost, EditorLook, MonacoApi } from "./code-host.js";
import { lineEndings, lineMarks, pickLanguage, type LineMarks } from "./code-marks.js";
import type { DocumentViewer, ViewerContext } from "./markdown-editor.js";

/** How long after typing the marks are worked out again. */
const MARK_DELAY_MS = 250;
const BASE_LABEL: Readonly<Record<DocumentBaseKind, string>> = { head: "Git HEAD", run: "Đầu run" };
const BASE_TITLE: Readonly<Record<DocumentBaseKind, string>> = {
  head: "So với file ở commit cuối (HEAD) của repository chứa nó",
  run: "So với file lúc run của cuộc hội thoại bắt đầu",
};

/** A code viewer, and what the Markdown viewer's source view needs of it. */
export interface CodeViewer extends DocumentViewer {
  /** The text as it is now. */
  current(): string;
  /** Starts over from `text` (the formatted view's edits): the undo history begins there. */
  reset(text: string): void;
}

type Side = { kind: DocumentBaseKind; ok: true; base: DocumentBaseText } | { kind: DocumentBaseKind; ok: false; reason: string };

let modelSeq = 0;

export function createCodeViewer(ctx: ViewerContext): CodeViewer {
  const doc = ctx.doc ?? document;
  const host: CodeHost | undefined = ctx.code;
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const codicon = (name: string): HTMLElement => {
    const s = make("span", `codicon codicon-${name}`);
    s.setAttribute("aria-hidden", "true");
    return s;
  };

  // ---------------------------------------------------------------- the text
  const original = ctx.info.text;
  let seed = original;
  const endings = lineEndings(original);
  /** Why the text is shown to read only, when it is. */
  let lockedBecause: string | null = ctx.readOnly
    ? (ctx.info.save.allowed ? "File chỉ mở để đọc." : ctx.info.save.reason)
    : endings === "mixed" ? "File dùng lẫn nhiều kiểu xuống dòng (LF, CRLF, CR); trình soạn mã sẽ đổi chúng khi lưu, nên file chỉ mở để đọc." : null;

  let api: MonacoApi | null = null;
  let model: Monaco.editor.ITextModel | null = null;
  let initialVersion = 0;
  let editor: Monaco.editor.IStandaloneCodeEditor | null = null;
  let diff: Monaco.editor.IStandaloneDiffEditor | null = null;
  let baseModel: Monaco.editor.ITextModel | null = null;
  let box: HTMLElement | null = null;
  let diffBox: HTMLElement | null = null;
  let visible = false;
  let waitingToMount = false;
  let destroyed = false;
  let failed: string | null = null;
  let pendingReveal: { line: number; column: number } | null = null;
  let decorations: string[] = [];
  let markTimer: ReturnType<typeof setTimeout> | undefined;
  let stopLook: (() => void) | null = null;
  const disposables: Monaco.IDisposable[] = [];

  // ---------------------------------------------------------------- what it is compared with
  const sides = new Map<DocumentBaseKind, Side>();
  let chosen: DocumentBaseKind | null = null;
  let marks: LineMarks | null = null;
  let markNote: string | null = null;
  let loadingBase = false;
  let showOld = false;
  /** Why the side the user just asked for cannot be compared with (shown until a side is chosen that can). */
  let refused: string | null = null;

  // ---------------------------------------------------------------- the controls (in the page)
  const element = make("div", "code-tools");
  element.setAttribute("role", "toolbar");
  element.setAttribute("aria-label", "So sánh thay đổi");
  const compareLabel = make("span", "code-tools-label", "So với");
  const segment = make("div", "segmented");
  segment.setAttribute("role", "group");
  segment.setAttribute("aria-label", "So với");
  const sideButtons = new Map<DocumentBaseKind, HTMLButtonElement>();
  for (const kind of ["head", "run"] as const) {
    const b = make("button", "seg", BASE_LABEL[kind]);
    b.type = "button";
    b.addEventListener("click", () => void choose(kind, false));
    sideButtons.set(kind, b);
    segment.append(b);
  }
  const refreshBtn = make("button", "icon-btn code-refresh");
  refreshBtn.type = "button";
  refreshBtn.title = "Đọc lại bản để so";
  refreshBtn.setAttribute("aria-label", "Đọc lại bản để so");
  refreshBtn.append(codicon("refresh"));
  refreshBtn.addEventListener("click", () => void choose(chosen ?? "head", true));
  const stats = make("span", "code-stats");
  stats.setAttribute("role", "status");
  stats.setAttribute("aria-live", "polite");
  const note = make("span", "code-note");
  const oldBtn = make("button", "btn small code-old");
  oldBtn.type = "button";
  oldBtn.append(codicon("diff"), make("span", undefined, "Hiện dòng cũ"));
  oldBtn.addEventListener("click", () => void toggleOld());
  const language = make("span", "code-language");
  element.append(compareLabel, segment, refreshBtn, stats, note, make("span", "spacer"), language, oldBtn);

  const drawTools = (): void => {
    for (const [kind, b] of sideButtons) {
      const side = sides.get(kind);
      b.setAttribute("aria-pressed", String(chosen === kind));
      b.classList.toggle("active", chosen === kind);
      b.disabled = loadingBase || (side !== undefined && !side.ok);
      b.title = side && !side.ok ? `${BASE_TITLE[kind]}: không có (${side.reason})` : side?.ok
        ? `${BASE_TITLE[kind]} · ${side.base.kind === "run" ? `run ${side.base.runId} · ` : ""}${side.base.commit}`
        : BASE_TITLE[kind];
    }
    refreshBtn.disabled = loadingBase;
    const side = chosen ? sides.get(chosen) : undefined;
    if (loadingBase) {
      stats.textContent = "Đang đọc bản để so…";
    } else if (marks) {
      const s = marks.stats;
      const parts = [s.added ? `+${s.added}` : "", s.modified ? `~${s.modified}` : "", s.deleted ? `−${s.deleted}` : ""].filter(Boolean);
      stats.textContent = parts.length ? parts.join(" ") : "Không đổi";
      stats.title = `${s.added} dòng thêm, ${s.modified} dòng sửa, ${s.deleted} dòng xoá`;
    } else stats.textContent = "";
    const reasons = [...sides.values()].filter((x): x is Extract<Side, { ok: false }> => !x.ok);
    note.textContent = failed ?? refused ?? markNote ?? (side?.ok && !side.base.present ? "File chưa có ở bản này: mọi dòng là mới." : "");
    if (!note.textContent && !chosen && reasons.length === 2) note.textContent = `Không có gì để so: ${reasons.map((r) => `${BASE_LABEL[r.kind]}: ${r.reason}`).join("; ")}`;
    note.title = note.textContent;
    oldBtn.disabled = !side?.ok || !api;
    oldBtn.setAttribute("aria-pressed", String(showOld));
    oldBtn.classList.toggle("active", showOld);
  };

  // ---------------------------------------------------------------- Monaco
  const look = (l: EditorLook): Monaco.editor.IEditorOptions => ({ fontFamily: l.fontFamily, fontSize: l.fontSize });

  const editorOptions = (l: EditorLook): Monaco.editor.IStandaloneEditorConstructionOptions => ({
    ...look(l),
    readOnly: lockedBecause !== null,
    readOnlyMessage: lockedBecause ? { value: lockedBecause } : undefined,
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    lineNumbersMinChars: 3,
    lineDecorationsWidth: 10,
    glyphMargin: false,
    renderLineHighlight: "line",
    stickyScroll: { enabled: false },
    links: false,
    contextmenu: true,
    fixedOverflowWidgets: true,
    "semanticHighlighting.enabled": false,
    unicodeHighlight: { ambiguousCharacters: false },
    accessibilitySupport: "auto",
    ariaLabel: `${ctx.info.name} (${ctx.info.location})`,
  });

  const start = async (): Promise<void> => {
    if (!host) {
      failed = "Không có trình soạn mã ở đây.";
      drawTools();
      return;
    }
    try {
      api = await host.load();
    } catch (e) {
      failed = e instanceof Error ? e.message : String(e);
      drawTools();
      return;
    }
    if (destroyed) return;
    const langId = pickLanguage(ctx.info.name, api.languages.getLanguages());
    const name = api.languages.getLanguages().find((l) => l.id === langId)?.aliases?.[0] ?? (langId === "plaintext" ? "Văn bản" : langId);
    language.textContent = name;
    model = api.editor.createModel(seed, langId, api.Uri.from({ scheme: "agentduo-doc", path: `/${++modelSeq}/${ctx.info.name}` }));
    // Monaco keeps the file's one kind of line ending and its byte order mark (given back by getValue(…, true)): if the
    // text still reads back otherwise, saving it would change bytes nobody edited.
    if (!lockedBecause && model.getValue(undefined, true) !== seed) lockedBecause = "Trình soạn mã không giữ được nguyên văn file này (kiểu xuống dòng), nên file chỉ mở để đọc.";
    initialVersion = model.getAlternativeVersionId();
    disposables.push(model.onDidChangeContent(() => {
      ctx.changed();
      scheduleMarks();
    }));
    stopLook = host.onLook((l) => {
      editor?.updateOptions(look(l));
      diff?.updateOptions(look(l));
      paintMarks();
    });
    drawTools();
    if (visible) mount();
    void choose("head", false, true);
  };

  /** The editor goes into its box in the frame, once the box can be seen (Monaco measures the font when it starts). */
  const mount = (): void => {
    if (!api || !model || editor || destroyed || !visible) return;
    const fdoc = host?.frameDocument;
    if (!fdoc) return;
    if (!host!.visible()) {
      // The panel is hidden (or still laid out): the editor starts once the frame can be seen.
      if (!waitingToMount) {
        waitingToMount = true;
        host!.whenVisible(() => {
          waitingToMount = false;
          mount();
          place();
        });
      }
      return;
    }
    box = fdoc.createElement("div");
    box.className = "code-box";
    fdoc.body.append(box);
    editor = api.editor.create(box, { ...editorOptions(host!.look()), model });
    editor.addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyS, () => ctx.save?.());
    paintMarks();
    if (pendingReveal) revealNow(pendingReveal);
  };

  const revealNow = (p: { line: number; column: number }): void => {
    const target = showOld && diff ? diff.getModifiedEditor() : editor;
    if (!target || !model) return;
    const line = Math.min(Math.max(1, p.line), model.getLineCount());
    const column = Math.min(Math.max(1, p.column), model.getLineMaxColumn(line));
    target.setPosition({ lineNumber: line, column });
    target.revealLineInCenter(line);
    pendingReveal = null;
  };

  // ---------------------------------------------------------------- the marks
  const scheduleMarks = (): void => {
    clearTimeout(markTimer);
    markTimer = setTimeout(computeMarks, MARK_DELAY_MS);
  };

  const computeMarks = (): void => {
    const side = chosen ? sides.get(chosen) : undefined;
    if (!model || !side?.ok) {
      marks = null;
      markNote = null;
    } else {
      const r = lineMarks(side.base.text, model.getValue());
      marks = r.ok ? r.marks : null;
      markNote = r.ok ? null : "Thay đổi quá lớn để đánh dấu từng dòng.";
    }
    paintMarks();
    drawTools();
  };

  const paintMarks = (): void => {
    if (!model || !api) return;
    const colors = host!.look().marks;
    const ruler = (color: string): Monaco.editor.IModelDecorationOverviewRulerOptions => ({ color, position: api!.editor.OverviewRulerLane.Left });
    const list: Monaco.editor.IModelDeltaDecoration[] = [];
    if (marks) {
      for (const [a, b] of marks.added) list.push({ range: new api.Range(a, 1, b, 1), options: { isWholeLine: true, linesDecorationsClassName: "mark mark-added", overviewRuler: ruler(colors.added) } });
      for (const [a, b] of marks.modified) list.push({ range: new api.Range(a, 1, b, 1), options: { isWholeLine: true, linesDecorationsClassName: "mark mark-modified", overviewRuler: ruler(colors.modified) } });
      for (const l of marks.deletedAbove) list.push({ range: new api.Range(l, 1, l, 1), options: { linesDecorationsClassName: "mark mark-deleted-above", overviewRuler: ruler(colors.deleted) } });
      for (const l of marks.deletedBelow) list.push({ range: new api.Range(l, 1, l, 1), options: { linesDecorationsClassName: "mark mark-deleted-below", overviewRuler: ruler(colors.deleted) } });
    }
    decorations = model.deltaDecorations(decorations, list);
  };

  /**
   * Compares with `kind`: read from main (again when `fresh`). On the first look (`auto`), a side with nothing to compare
   * with gives way to the other one, so a folder without git compares with its run's start at once.
   */
  const choose = async (kind: DocumentBaseKind, fresh: boolean, auto = false): Promise<void> => {
    if (!ctx.base || !api) return;
    if (!fresh && sides.get(kind)?.ok) {
      refused = null;
      chosen = kind;
      syncBase();
      computeMarks();
      return;
    }
    loadingBase = true;
    drawTools();
    const read = async (k: DocumentBaseKind): Promise<Side> => {
      try {
        const r = await ctx.base!(k);
        return r.ok ? { kind: k, ok: true, base: r.base } : { kind: k, ok: false, reason: r.error.message };
      } catch (e) {
        return { kind: k, ok: false, reason: e instanceof Error ? e.message : String(e) };
      }
    };
    let side = await read(kind);
    sides.set(kind, side);
    if (!side.ok && auto) {
      const other: DocumentBaseKind = kind === "head" ? "run" : "head";
      side = await read(other);
      sides.set(other, side);
    }
    loadingBase = false;
    if (destroyed) return;
    refused = side.ok || auto ? null : `${BASE_LABEL[side.kind]}: không có (${side.reason})`;
    if (side.ok) chosen = side.kind;
    else if (chosen === side.kind) chosen = null;
    if (!chosen && showOld) void toggleOld(false);
    syncBase();
    computeMarks();
  };

  /** The diff view's old side follows the chosen base. */
  const syncBase = (): void => {
    const side = chosen ? sides.get(chosen) : undefined;
    if (!baseModel || !side?.ok) return;
    if (baseModel.getValue() !== side.base.text) baseModel.setValue(side.base.text);
  };

  // ---------------------------------------------------------------- old lines (Monaco's inline diff)
  const toggleOld = async (force?: boolean): Promise<void> => {
    const next = force ?? !showOld;
    const side = chosen ? sides.get(chosen) : undefined;
    if (next && (!api || !model || !side?.ok)) return;
    showOld = next;
    if (showOld) {
      const fdoc = host?.frameDocument;
      if (!fdoc || !api || !model || !side?.ok) return;
      if (!diff) {
        diffBox = fdoc.createElement("div");
        diffBox.className = "code-box";
        fdoc.body.append(diffBox);
        baseModel = api.editor.createModel(side.base.text, model.getLanguageId());
        diff = api.editor.createDiffEditor(diffBox, {
          ...look(host!.look()),
          renderSideBySide: false,
          useInlineViewWhenSpaceIsLimited: true,
          originalEditable: false,
          readOnly: lockedBecause !== null,
          automaticLayout: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          ignoreTrimWhitespace: false,
          renderOverviewRuler: true,
          renderIndicators: true,
          lineNumbersMinChars: 3,
          stickyScroll: { enabled: false },
          fixedOverflowWidgets: true,
        });
        diff.setModel({ original: baseModel, modified: model });
        diff.getModifiedEditor().addCommand(api.KeyMod.CtrlCmd | api.KeyCode.KeyS, () => ctx.save?.());
      } else syncBase();
      const at = editor?.getPosition();
      place();
      if (at) {
        diff.getModifiedEditor().setPosition(at);
        diff.getModifiedEditor().revealPositionInCenter(at);
      }
      diff.getModifiedEditor().focus();
    } else {
      const at = diff?.getModifiedEditor().getPosition();
      place();
      if (at && editor) {
        editor.setPosition(at);
        editor.revealPositionInCenter(at);
        editor.focus();
      }
    }
    drawTools();
  };

  /** Shows this file's box in the frame (the editor's or the diff's), or neither while another tab is shown. */
  const place = (): void => {
    if (box) box.hidden = !visible || showOld;
    if (diffBox) diffBox.hidden = !visible || !showOld;
  };

  drawTools();
  void start();

  return {
    element,
    inFrame: () => true,
    shown(v: boolean) {
      visible = v;
      if (v) mount();
      place();
      if (v) (showOld ? diff?.getModifiedEditor() : editor)?.layout();
    },
    edited: () => seed !== original || (model !== null && model.getAlternativeVersionId() !== initialVersion),
    text: () => ({ ok: true, text: model ? model.getValue(undefined, true) : seed }),
    current: () => (model ? model.getValue(undefined, true) : seed),
    reset(text: string) {
      seed = text;
      if (model && model.getValue(undefined, true) !== text) model.setValue(text);
      if (model) initialVersion = model.getAlternativeVersionId();
      scheduleMarks();
    },
    notices: () => (lockedBecause && endings === "mixed" ? [lockedBecause] : []),
    reveal(position) {
      if (!position) return;
      pendingReveal = { line: position.line, column: position.column ?? 1 };
      if (editor) revealNow(pendingReveal);
    },
    focus() {
      (showOld && diff ? diff.getModifiedEditor() : editor)?.focus();
    },
    destroy() {
      destroyed = true;
      clearTimeout(markTimer);
      stopLook?.();
      for (const d of disposables) d.dispose();
      diff?.dispose();
      editor?.dispose();
      baseModel?.dispose();
      model?.dispose();
      box?.remove();
      diffBox?.remove();
      element.remove();
    },
  };
}
