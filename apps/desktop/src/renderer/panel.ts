// The right-hand panel, beside the chat: one strip of tabs, the run's (Plan, Changes, Checks, Report: inspector.ts) and
// then one per open file ("Mở": documents.ts), and below it the shown tab. A file opened from the chat or from Changes
// gets its tab and is shown, the chat staying where it is in the middle. Its left edge sets its width (resizer.ts).
import { el, icon } from "./bridge.js";
import type { DocumentController, DocumentPane, DocumentTab } from "./documents.js";
import { INSPECTOR_TABS, type Inspector, type InspectorTab } from "./inspector.js";

export interface PanelHooks {
  /** The panel must be on the screen (a file was opened). */
  reveal(): void;
  /** The user hides the panel. */
  hide(): void;
}

/** The label of each file tab: its name, and its folder too when another open file has the same name. */
export function tabLabels(tabs: readonly Pick<DocumentTab, "key" | "name" | "location">[]): Map<string, { name: string; folder: string | null }> {
  const count = new Map<string, number>();
  for (const t of tabs) count.set(t.name, (count.get(t.name) ?? 0) + 1);
  const out = new Map<string, { name: string; folder: string | null }>();
  for (const t of tabs) {
    let folder: string | null = null;
    if ((count.get(t.name) ?? 0) > 1 && t.location) {
      const parts = t.location.split(/[\\/]/).filter(Boolean);
      folder = parts.length > 1 ? parts[parts.length - 2]! : null;
    }
    out.set(t.key, { name: t.name, folder });
  }
  return out;
}

export class Panel {
  private view: "inspector" | "document" = "inspector";
  private readonly strip = el("div", { class: "panel-tabs", attrs: { role: "tablist", "aria-label": "Panel" } });
  private readonly refreshBtn: HTMLButtonElement;

  constructor(
    readonly root: HTMLElement,
    private readonly inspector: Inspector,
    private readonly documents: DocumentController,
    private readonly pane: DocumentPane,
    private readonly hooks: PanelHooks,
  ) {
    this.refreshBtn = this.iconButton("refresh", "Refresh", () => void this.inspector.refresh());
    const hide = this.iconButton("layout-sidebar-right-off", "Hide the panel", () => hooks.hide());
    const head = el("header", { class: "inspector-head panel-head" }, this.strip, this.refreshBtn, hide);
    this.strip.addEventListener("keydown", (e) => this.onKey(e));
    root.replaceChildren(head, inspector.element, pane.root);
    documents.onOpen(() => {
      this.view = "document";
      hooks.reveal();
      this.draw();
    });
    documents.onChange(() => {
      if (this.view === "document" && !documents.shown) this.view = "inspector";
      this.draw();
    });
    this.draw();
  }

  private iconButton(name: string, title: string, fn: () => void): HTMLButtonElement {
    const b = el("button", { class: "icon-btn", title, attrs: { type: "button", "aria-label": title } }, icon(name));
    b.addEventListener("click", fn);
    return b;
  }

  /** Which kind of tab is shown. */
  get showing(): "inspector" | "document" {
    return this.view;
  }

  /** Shows one of the run's tabs (and what of it was asked for). */
  showInspector(tab: InspectorTab, artifact?: Parameters<Inspector["show"]>[1]): void {
    this.view = "inspector";
    this.inspector.show(tab, artifact);
    this.draw();
  }

  /** The run's tab shown, read again (the panel was shown, or the conversation changed). */
  refresh(): void {
    if (this.view === "inspector") void this.inspector.refresh();
  }

  private showDocument(key: string): void {
    this.view = "document";
    this.documents.activate(key);
    this.draw();
  }

  private async closeDocument(key: string): Promise<void> {
    await this.documents.close(key);
    this.focusSelected();
  }

  private focusSelected(): void {
    this.strip.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  }

  /** Left and Right move along the tabs, Home and End to the ends; Delete closes a file's tab. */
  private onKey(e: KeyboardEvent): void {
    const tabs = Array.from(this.strip.querySelectorAll<HTMLElement>('[role="tab"]'));
    const at = tabs.indexOf(e.target as HTMLElement);
    if (at < 0) return;
    const go = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (go !== null) {
      e.preventDefault();
      const next = tabs[(go + tabs.length) % tabs.length]!;
      next.focus();
      next.click();
      return;
    }
    const key = (e.target as HTMLElement).dataset.doc;
    if (key && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault();
      void this.closeDocument(key);
    }
  }

  draw(): void {
    const tabs: HTMLElement[] = [];
    for (const [id, label] of INSPECTOR_TABS) {
      const selected = this.view === "inspector" && this.inspector.tab === id;
      const b = el("button", { class: `tab${selected ? " active" : ""}`, text: label, attrs: { type: "button", role: "tab", "aria-selected": String(selected), tabindex: selected ? "0" : "-1" } });
      b.addEventListener("click", () => {
        if (this.view === "inspector" && this.inspector.tab === id) return;
        this.showInspector(id);
      });
      tabs.push(b);
    }
    const docs = this.documents.tabs();
    const labels = tabLabels(docs);
    const active = this.documents.active;
    for (const t of docs) {
      const selected = this.view === "document" && t.key === active;
      const label = labels.get(t.key)!;
      const tab = el("div", {
        class: `tab file-tab${selected ? " active" : ""}${t.dirty ? " dirty" : ""}`,
        title: t.location ?? t.name,
        attrs: { role: "tab", "aria-selected": String(selected), tabindex: selected ? "0" : "-1", "data-doc": t.key },
      },
      icon(t.state === "loading" ? "loading" : t.state === "error" ? "warning" : "file"),
      el("span", { class: "file-tab-name", text: label.name }),
      label.folder ? el("span", { class: "file-tab-folder", text: label.folder }) : null,
      t.dirty ? el("span", { class: "file-tab-dirty", attrs: { "aria-label": "chưa lưu", role: "img" } }) : null);
      if (t.state === "loading") tab.querySelector(".codicon")?.classList.add("codicon-modifier-spin");
      const close = el("button", { class: "file-tab-close", title: `Đóng ${t.name}`, attrs: { type: "button", tabindex: "-1", "aria-label": `Đóng ${t.name}` } }, icon("close"));
      close.addEventListener("click", (e) => {
        e.stopPropagation();
        void this.closeDocument(t.key);
      });
      tab.append(close);
      tab.addEventListener("click", () => this.showDocument(t.key));
      tab.addEventListener("auxclick", (e) => {
        if (e.button === 1) void this.closeDocument(t.key);
      });
      tab.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          this.showDocument(t.key);
        }
      });
      tabs.push(tab);
    }
    const hadFocus = this.strip.contains(this.strip.ownerDocument.activeElement);
    this.strip.replaceChildren(...tabs);
    this.strip.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (hadFocus) this.focusSelected();
    this.inspector.element.hidden = this.view !== "inspector";
    this.refreshBtn.hidden = this.view !== "inspector";
    this.pane.setVisible(this.view === "document");
  }
}
