// Settings → Configuration → Research: who plays each research role (research.members). One row per entry of the list,
// each with its role, CLI, level, model and effort (its own, else its level's: team.levels), how many (scouts, critics,
// engineers and reviewers) and a name of its own; the list is checked as you edit it with the engine's own check
// (`researchConfigErrors`), and saved whole, into the user config or the project's file, through main, which checks it
// again before it writes. The page's scope ("Apply changes to") says where; a session holds no list of its own.
import { CLAUDE_EFFORTS, CLAUDE_MODELS, CODEX_EFFORTS, modelName, type ModelChoice } from "@agentduo/engine/chat/commands";
import type { ConfigScope, ResearchInfo } from "@agentduo/engine/config/configuration";
import { NO_ENGINEER, RESEARCH_DEFAULTS, RESEARCH_ROLES, researchConfigErrors, type ResearchMemberEntry } from "@agentduo/engine/research/config";
import type { ResearchRole } from "@agentduo/engine/research/model";
import { busy, button, call, el, icon } from "./bridge.js";
import { confirmDialog } from "./dialog.js";
import { input, select } from "./form-controls.js";

type Cli = ResearchMemberEntry["cli"];

export const ROLE_WORD: Record<ResearchRole, string> = { advisor: "Advisor", pi: "PI", scout: "Scout", critic: "Critic", engineer: "Engineer", reviewer: "Reviewer" };
/** What each role does, in a line (the research design's table). */
export const ROLE_DUTY: Record<ResearchRole, string> = {
  advisor: "Talks with you: the brief, the ideas to choose from, the summary. Exactly one.",
  pi: "Splits the survey into topics, writes the gap map and the plans. Exactly one.",
  scout: "Surveys a topic and proposes ideas. At least one.",
  critic: "Checks claims against their sources, novelty and plans, on the other CLI than the author's. At least one.",
  engineer: "Writes an experiment's code (phase 2); without one, the scouts do.",
  reviewer: "Reads the finished paper as an outside conference reviewer, told nothing of the run (phase 3); without one, the paper is not reviewed.",
};
/** The roles several members can play (scout-1, scout-2…): the others are one each. */
const COUNTED: ReadonlySet<ResearchRole> = new Set(["scout", "critic", "engineer", "reviewer"]);
const CLI_WORD: Record<Cli, string> = { claude: "Claude", codex: "Codex" };
const SCOPE_WORD = { global: "every project (your user config)", project: "this project (.agentduo/config.yaml)" } as const;
/** The model menu's "Other model…": never a model name, which has no control characters. */
const OTHER_MODEL = "\u0000other";
const effortsOf = (cli: Cli): readonly string[] => (cli === "codex" ? CODEX_EFFORTS : CLAUDE_EFFORTS);
const NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/** The names an entry makes, as the run names them: its own, else its role's (advisor, pi), numbered for the others. */
export function researchNames(members: readonly ResearchMemberEntry[]): string[][] {
  const numbered = new Map<string, number>();
  return members.map((e) => {
    if (e.name) return [e.name];
    if (!COUNTED.has(e.role)) return [e.role];
    return Array.from({ length: Math.max(1, e.count ?? 1) }, () => {
      const n = (numbered.get(e.role) ?? 0) + 1;
      numbered.set(e.role, n);
      return `${e.role}-${n}`;
    });
  });
}

/**
 * What stops research from starting with this list, in words, and which rows each problem is about: the engine's
 * messages, its `research.members[i]` turned into that row's names, and the missing roles said as what to add.
 */
export function researchReadiness(members: readonly ResearchMemberEntry[], levels: ResearchInfo["levels"]): { messages: string[]; rows: Map<number, string[]> } {
  const names = researchNames(members);
  const rows = new Map<number, string[]>();
  const messages: string[] = [];
  const errors = researchConfigErrors({ ...structuredClone(RESEARCH_DEFAULTS), members: structuredClone([...members]) }, levels);
  for (const e of errors) {
    const row = /^research\.members\[(\d+)\](?:\.(\w+))?:? ?(.*)$/.exec(e);
    if (row) {
      const i = Number(row[1]);
      // "effort must be one of …" keeps its field's name; "unknown level 'staff' (…)" says it already.
      const text = row[2] && /^(must|is|has)\b/.test(row[3]!) ? `${row[2]} ${row[3]}` : row[3]!;
      rows.set(i, [...(rows.get(i) ?? []), text]);
      messages.push(`${names[i]?.join(", ") || `Row ${i + 1}`}: ${text}`);
      continue;
    }
    const one = /must have exactly one (advisor|pi)(?: \(found \d+: (.*)\))?/.exec(e);
    if (one) {
      const word = ROLE_WORD[one[1] as ResearchRole];
      messages.push(one[2] ? `One ${word} only (now ${one[2]}): remove the others or make them another role.` : `Add ${word === "Advisor" ? "an" : "a"} ${word}: research needs one.`);
      continue;
    }
    const some = /must have at least one (scout|critic)/.exec(e);
    if (some) {
      messages.push(`Add a ${ROLE_WORD[some[1] as ResearchRole]}: research needs at least one.`);
      continue;
    }
    // Not about the members (a limit, a source): Settings shows it at its own row.
    if (!e.startsWith("research.members")) continue;
    messages.push(e);
  }
  return { messages, rows };
}

/** The level a new member of `role` starts at, from the levels there are: mid for a scout, senior else (the ones that judge, and the engineers). */
function levelFor(role: ResearchRole, levels: string[]): string {
  const want = role === "scout" ? "mid" : "senior";
  return levels.includes(want) ? want : levels.at(want === "mid" ? 0 : -1) ?? want;
}

/** A row as the list keeps it: only what was set (a model or effort left to the level is no key). */
function tidy(e: ResearchMemberEntry): ResearchMemberEntry {
  const out: ResearchMemberEntry = { role: e.role, level: e.level, cli: e.cli };
  if (COUNTED.has(e.role) && !e.name && (e.count ?? 1) > 1) out.count = e.count;
  if (e.name) out.name = e.name;
  if (e.model) out.model = e.model;
  if (e.effort) out.effort = e.effort;
  if (e.args?.length) out.args = [...e.args];
  return out;
}

export interface ResearchMembersHost {
  projectId(): string | null;
  /** Codex's models, as a chat's worker listed them; null until one has. Claude's are its aliases. */
  codexModels(): readonly ModelChoice[] | null;
  /** After a save or a reset: the page reads the configuration again (its notices, the research errors). */
  saved(): void;
}

/** The members editor, kept by the Settings page while it shows one project, so a redraw of the page keeps the draft. */
export class ResearchMembersEditor {
  private info: ResearchInfo | null = null;
  private draft: ResearchMemberEntry[] = [];
  /** Rows whose model is typed in ("Other model…"), not picked from what the CLI lists. */
  private typed = new Set<number>();
  private scope: ConfigScope = "global";
  private loading: Promise<void> | null = null;
  private readonly root = el("section", { class: "research-members", attrs: { "aria-label": "Research members" } });
  private readonly status = el("p", { class: "small status-line", attrs: { role: "status" } });
  private addRole: ResearchRole = "scout";

  constructor(private readonly host: ResearchMembersHost) {}

  /** The editor for the page's scope, loading the members the first time. */
  view(scope: ConfigScope): HTMLElement {
    this.scope = scope;
    if (this.info) this.draw();
    else {
      this.root.replaceChildren(el("p", { class: "muted small", text: "Loading the research members…" }));
      this.loading ??= this.load();
    }
    return this.root;
  }

  private async load(): Promise<void> {
    try {
      this.take(await call({ method: "research.read", projectId: this.host.projectId() }));
    } catch (e) {
      this.root.replaceChildren(el("p", { class: "error small", text: `The research members could not be read: ${e instanceof Error ? e.message : String(e)}` }));
      this.loading = null;
      return;
    }
    this.draw();
  }

  private take(info: ResearchInfo): void {
    this.info = info;
    this.draft = info.members.map(tidy);
    this.typed = new Set(this.draft.flatMap((e, i) => (e.model && !this.listed(e.cli).some((m) => m.id === e.model) ? [i] : [])));
  }

  private listed(cli: Cli): readonly ModelChoice[] {
    return cli === "claude" ? CLAUDE_MODELS : this.host.codexModels() ?? [];
  }

  private dirty(): boolean {
    return JSON.stringify(this.draft.map(tidy)) !== JSON.stringify((this.info?.members ?? []).map(tidy));
  }

  // ------------------------------------------------------------------ a row

  private row(i: number, names: string[], problems: string[]): HTMLElement {
    const e = this.draft[i]!;
    const levels = this.info!.levels;
    const fromLevel = levels[e.level]?.[e.cli] ?? {};
    const levelWord = `${e.level}'s`;
    const listed = this.listed(e.cli);
    const labelOf = (id: string) => listed.find((m) => m.id === id)?.label ?? modelName(id);
    const changed = (focus?: string) => {
      this.status.textContent = "";
      this.draw(focus ? { row: i, label: focus } : undefined);
    };

    const role = select(RESEARCH_ROLES.map((r): [string, string] => [r, ROLE_WORD[r]]), e.role, (v) => {
      e.role = v as ResearchRole;
      if (!COUNTED.has(e.role)) delete e.count;
      changed("Role");
    }, "Role", "rm-role");
    const remove = button("", () => {
      this.draft.splice(i, 1);
      this.typed = new Set([...this.typed].flatMap((x) => (x === i ? [] : [x > i ? x - 1 : x])));
      this.status.textContent = `${names.join(", ")} is out of the list. Save to keep it.`;
      this.draw();
    }, { class: "ghost small", icon: "trash", title: `Remove ${names.join(", ")}` });

    const cli = select([["claude", "Claude"], ["codex", "Codex"]], e.cli, (v) => {
      if (v === e.cli) return;
      // A model is one CLI's: the other CLI starts from its level's.
      e.cli = v as Cli;
      delete e.model;
      this.typed.delete(i);
      if (e.effort && !effortsOf(e.cli).includes(e.effort)) delete e.effort;
      changed("CLI");
    }, "CLI");
    const level = select(Object.keys(levels).map((l): [string, string] => [l, l]), e.level, (v) => {
      e.level = v;
      changed("Level");
    }, "Level");

    const typed = this.typed.has(i);
    const model = select([
      ["", fromLevel.model ? `${labelOf(fromLevel.model)} · ${levelWord}` : `${CLI_WORD[e.cli]}'s own model`],
      ...(e.model && !typed && !listed.some((m) => m.id === e.model) ? [[e.model, modelName(e.model)] as [string, string]] : []),
      ...listed.map((m): [string, string] => [m.id, m.label]),
      [OTHER_MODEL, "Other model…"],
    ], typed ? OTHER_MODEL : e.model ?? "", (v) => {
      if (v === OTHER_MODEL) this.typed.add(i);
      else {
        this.typed.delete(i);
        if (v) e.model = v;
        else delete e.model;
      }
      changed(v === OTHER_MODEL ? "Model name" : "Model");
    }, "Model");
    const modelInput = typed ? input(e.model ?? "", (v) => {
      if (v.trim()) e.model = v.trim();
      else delete e.model;
      this.refreshChecks();
    }, "Model name", { placeholder: "as the CLI takes it" }) : null;
    modelInput?.addEventListener("change", () => this.draw({ row: i, label: "Model name" }));

    // Codex says which efforts each of its models takes; otherwise every effort the CLI takes.
    const picked = e.model || fromLevel.model || null;
    const modelEfforts = e.cli === "codex" && picked ? listed.find((m) => m.id === picked)?.efforts ?? null : null;
    const efforts: readonly string[] = modelEfforts?.length ? modelEfforts : effortsOf(e.cli);
    const effort = select([
      ["", fromLevel.effort ? `${fromLevel.effort} (${levelWord})` : `${CLI_WORD[e.cli]}'s own effort`],
      ...(e.effort && !efforts.includes(e.effort) ? [[e.effort, e.effort] as [string, string]] : []),
      ...efforts.map((x): [string, string] => [x, x]),
    ], e.effort ?? "", (v) => {
      if (v) e.effort = v;
      else delete e.effort;
      changed("Effort");
    }, "Effort");

    const field = (label: string, ...controls: Array<Node | null>) =>
      el("label", { class: "rm-field" }, el("span", { class: "form-label", text: label }), ...controls);
    const counted = COUNTED.has(e.role);
    const count = counted ? input(String(e.count ?? 1), (v) => {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 1 && n <= 20) {
        if (n > 1) {
          e.count = n;
          delete e.name;
        } else delete e.count;
      }
      this.refreshChecks();
    }, "How many", { type: "number", class: "w-num" }) : null;
    if (count) {
      count.min = "1";
      count.max = "20";
      count.addEventListener("change", () => this.draw({ row: i, label: "How many" }));
    }
    const name = input(e.name ?? "", (v) => {
      const n = v.trim();
      if (n) e.name = n;
      else delete e.name;
      this.refreshChecks();
    }, "Name", { placeholder: this.madeName(i), class: "w-name" });
    name.disabled = (e.count ?? 1) > 1;
    name.title = name.disabled ? "A name is for one member: set how many to 1 first" : "A name of its own (optional): lowercase letters, digits, - and _";
    name.addEventListener("change", () => this.draw({ row: i, label: "Name" }));

    return el("div", { class: `rm-row${problems.length ? " bad" : ""}`, attrs: { "data-member": names[0] ?? "", "data-role": e.role } },
      el("div", { class: "rm-head" },
        role,
        el("span", { class: "rm-names" }, el("strong", { text: names.join(", ") }), (e.count ?? 1) > 1 ? el("span", { class: "tag count", text: `×${e.count}` }) : null),
        remove),
      el("p", { class: "rm-duty muted small", text: ROLE_DUTY[e.role] }),
      el("div", { class: "rm-fields" },
        field("CLI", cli), field("Level", level), field("Model", model, modelInput), field("Effort", effort),
        // An advisor or a PI is one: its How many cell stays empty, so the rows' columns line up.
        counted ? field("How many", count) : el("span", { class: "rm-field rm-none", attrs: { "aria-hidden": "true" } }), field("Name", name)),
      ...problems.map((p) => el("p", { class: "error small rm-error", text: p })));
  }

  /** The name row `i` gets without a name of its own (its Name field's placeholder). */
  private madeName(i: number): string {
    const unnamed = this.draft.map((x, j) => {
      if (j !== i) return x;
      const { name: _name, ...rest } = x;
      return { ...rest, count: 1 };
    });
    return researchNames(unnamed)[i]![0]!;
  }

  // ------------------------------------------------------------------ the editor

  /** The readiness strip and the rows' problems again, as a field is typed in, without drawing the rows anew. */
  private refreshChecks(): void {
    const strip = this.root.querySelector(".rm-strip");
    const next = this.strip();
    if (strip) strip.replaceWith(next);
    this.saveBar();
  }

  private strip(): HTMLElement {
    const r = researchReadiness(this.draft, this.info!.levels);
    if (!r.messages.length) {
      const count = (role: ResearchRole) => researchNames(this.draft).filter((_, i) => this.draft[i]!.role === role).flat().length;
      const parts = RESEARCH_ROLES.flatMap((role) => {
        const n = count(role);
        return n ? [`${n} ${ROLE_WORD[role]}${n > 1 ? "s" : ""}`] : [];
      });
      return el("div", { class: "team-strip ok rm-strip", attrs: { role: "status" } }, icon("check"), el("span", { class: "grow", text: `Ready: ${parts.join(", ")}.` }));
    }
    return el("div", { class: "team-strip warn rm-strip", attrs: { role: "status" } }, icon("warning"),
      el("div", { class: "grow" }, el("strong", { text: "Not ready: /research does not start with this list." }),
        el("ul", {}, ...r.messages.map((m) => el("li", { text: m })))));
  }

  private readonly bar = el("div", { class: "rm-save" });

  /** The save bar: where the list comes from, where it saves, and Save, Discard and Reset as they apply. */
  private saveBar(): void {
    const info = this.info!;
    const projectId = this.host.projectId();
    const scope = this.scope === "session" ? null : this.scope;
    const ready = !researchReadiness(this.draft, info.levels).messages.length;
    const dirty = this.dirty();
    const from = info.membersFrom === "project" ? "this project's members" : info.membersFrom === "global" ? "your members for every project" : "agentduo's members (none saved yet)";
    const save = button("Save members", () => void busy(save, this.status, async () => {
      if (!scope) return;
      if (!ready) throw new Error("Not saved: research cannot start with this list yet (what it needs is above).");
      // Saving for every project while this project has a list of its own: that one wins here, so ask first.
      const dropProject = scope === "global" && !!projectId && info.saved.project && await confirmDialog({
        title: "This project has research members of its own",
        message: "A project's members win over the ones for every project, so this project would keep its own. Remove them, so the list you save is used here too?",
        confirm: "Remove them",
        cancel: "Keep them",
      });
      let next = await call({ method: "research.save", projectId, scope, members: this.draft.map(tidy) });
      if (dropProject) next = await call({ method: "research.reset", projectId, scope: "project" });
      this.take(next);
      this.status.textContent = dropProject
        ? "Saved for every project, and this project's own list removed: research runs here use it too."
        : scope === "global" && next.membersFrom === "project"
          ? "Saved for every project. This project keeps its own members, which are the ones shown."
          : `Saved for ${SCOPE_WORD[scope]}: research runs started from now on use it.`;
      this.draw();
      this.host.saved();
    }), { class: "primary", icon: "save", disabled: !scope || !ready || !dirty });
    const discard = dirty ? button("Discard", () => {
      this.take(info);
      this.status.textContent = "Back to the saved list.";
      this.draw();
    }, { class: "small ghost", icon: "discard" }) : null;
    const reset = scope && info.saved[scope] ? button("Reset", () => void busy(null, this.status, async () => {
      const other = scope === "project" && info.saved.global ? "your members for every project" : "agentduo's members";
      if (!await confirmDialog({
        title: `Remove the research members saved for ${scope === "project" ? "this project" : "every project"}?`,
        message: `The list is taken out of ${SCOPE_WORD[scope]}, and ${other} hold again. Its other settings stay.`,
        confirm: "Remove them",
        cancel: "Keep them",
      })) return;
      this.take(await call({ method: "research.reset", projectId, scope }));
      this.status.textContent = `Removed: research runs started from now on use ${other}.`;
      this.draw();
      this.host.saved();
    }), { class: "small ghost reset", icon: "discard", title: `Remove the list saved for ${scope === "project" ? "this project" : "every project"}: ${scope === "project" && info.saved.global ? "your members for every project" : "agentduo's"} hold again` }) : null;
    const parts: Array<HTMLElement | null> = [
      el("span", { class: "muted small from", text: `/research runs ${from}.` }),
      scope ? el("span", { class: "muted small", text: `Saves for ${scope === "project" ? "this project" : "every project"}` })
        : el("span", { class: "warn-text small", text: "A session holds no list of its own: choose All projects or This project above." }),
      el("span", { class: "unsaved", text: dirty ? "Unsaved changes" : "" }), discard, reset, save,
    ];
    this.bar.replaceChildren(...parts.filter((n): n is HTMLElement => n !== null));
  }

  private draw(focus?: { row: number; label: string }): void {
    const info = this.info!;
    const names = researchNames(this.draft);
    const r = researchReadiness(this.draft, info.levels);
    const rows = this.draft.map((_, i) => this.row(i, names[i]!, r.rows.get(i) ?? []));
    const add = button("Add", () => {
      const levels = Object.keys(info.levels);
      const cli: Cli = this.addRole === "advisor" || this.addRole === "critic" ? "codex" : "claude";
      this.draft.push({ role: this.addRole, level: levelFor(this.addRole, levels), cli });
      const made = researchNames(this.draft).at(-1)!;
      this.status.textContent = `Added ${made.join(", ")}. Save to keep it.`;
      this.draw({ row: this.draft.length - 1, label: "CLI" });
    }, { class: "small", icon: "add" });
    const addLine = el("div", { class: "rm-add" }, el("span", { class: "muted small", text: "Add a member" }),
      select(RESEARCH_ROLES.map((x): [string, string] => [x, ROLE_WORD[x]]), this.addRole, (v) => (this.addRole = v as ResearchRole), "Role of the new member"), add);
    this.saveBar();
    const projectWins = this.scope === "global" && !!this.host.projectId() && info.saved.project;
    const nodes: Array<Node | null> = [
      el("h3", { text: "Members" }),
      el("p", { class: "muted small", text: "Who plays each role, on which CLI, with which model and effort. A member with no model or effort of its own runs at its level's (team.levels). " +
        "Research runs started after a save use it. One that is going or resumed keeps who plays which role on which CLI, " +
        "and each of its members takes the model, effort and args saved here from its next call." }),
      this.strip(),
      el("div", { class: "rm-list" }, ...rows, addLine),
      this.bar,
      !this.draft.some((m) => m.role === "engineer") ? el("p", { class: "small warn-note", attrs: { role: "note" } }, icon("warning"), el("span", { text: NO_ENGINEER })) : null,
      projectWins ? el("p", { class: "small warn-note", attrs: { role: "note" } }, icon("warning"),
        el("span", { text: "This project has research members of its own, which win here: saving for every project asks whether to remove them." })) : null,
      this.status,
    ];
    this.root.replaceChildren(...nodes.filter((n): n is Node => n !== null));
    if (focus) this.root.querySelectorAll<HTMLElement>(".rm-row")[focus.row]?.querySelector<HTMLElement>(`[aria-label="${focus.label}"]`)?.focus();
  }
}
