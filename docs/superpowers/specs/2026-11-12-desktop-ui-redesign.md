# agentduo desktop: UI redesign (design system)

Status: implemented. T1 (tokens and the split) by the team run that planned it; T2 (shell, dialogs) and T4 (Settings)
by its devs, reviewed and finished outside it, with its QA's tests (`test/e2e/shell.test.ts`, `test/e2e/settings-ui.test.ts`,
`test/settings-style.test.ts`, `test/dialog-qa.test.ts`); T3 (chat), T5 (work) and the acceptance screenshots
(`docs/verification/desktop-ui-2026-11-12/`) after the run stopped on a usage limit.

Date: 2026-11-12. Scope: the desktop app only (`apps/desktop`), light and dark. The CLI and the VS Code extension are
not redesigned; the shared chat page (`packages/webview`) changes only where the desktop overrides it, scoped to the
desktop (see "The chat"). No feature and no agent, pipeline or team behaviour changes: this is presentation only.

The user's screenshot is the reference for layout, colour, type and spacing: a left sidebar of projects and
conversations on a warm grey, a thin title bar over a near-black reading area, a centred text column, and a composer
fixed at the bottom. We follow its structure and feel, adapted to agentduo's functions; we copy none of its brand,
content or features.

## What the reference measures

Sampled from the attached screenshot (3456×2174, a 2× display):

| Element | Colour | Notes |
|---|---|---|
| Chat background | `#191919` | the whole reading area |
| Title bar | `#1c1c1c` | barely lighter than the chat; separated by a 1px line |
| Title bar line | `#373737` | 1px |
| Sidebar | `#292425` | warm grey-brown |
| Sidebar / chat divider | `#3f3a3b` | 1px |
| Selected sidebar row | `#494545` | a neutral lift, no hue |
| Composer surface | `#303030` | rounded, raised above the chat |
| Inline code | `#2a2a2a` | |
| Body text | `#efefef` | |
| Secondary text, placeholder | `#9c9c9c`, `#878787` | `#878787` is too faint on `#303030` (3.9:1): we use `#9a9a9a` |

Proportions (in CSS pixels): sidebar about 350px; title bar about 48px; text column about 670px (≈ 76 characters);
sidebar rows about 34px; composer radius about 12px; generous space between paragraphs.

## Layout

```
┌──────────────────────┬──────────────────────────────────────────────────────────┬──────────────┐
│ ● ● ●   agentduo     │  Conversation title ▾                 status   ⌘ ☰ ▣    │ (inspector,  │  ← title bar, --topbar-h, drag region
│──────────────────────│──────────────────────────────────────────────────────────│  optional)   │
│ + New conversation   │                                                          │ Plan Changes │
│ ⌕ Search             │        ┌─────────── --read-w (≈76ch) ───────────┐        │ Checks Report│
│                      │        │ user message                           │        │──────────────│
│ PROJECT A        ▾ + │        │ agent turn: text, code blocks, files,  │        │ facts        │
│  ▸ Conversation 1  ● │        │ runs, questions, approvals             │        │ diff         │
│  ▸ Conversation 2    │        │                                        │        │ gates        │
│ PROJECT B        ▾ + │        └────────────────────────────────────────┘        │              │
│  ▸ …                 │        ┌──────── composer (fixed, --r-lg) ──────┐        │              │
│──────────────────────│        │ + @ /   Type / for commands       ➤    │        │              │
│ Account & usage      │        └────────────────────────────────────────┘        │              │
│ ⚙ Settings           │        model · mode · effort                             │              │
└──────────────────────┴──────────────────────────────────────────────────────────┴──────────────┘
  --sidebar-w (resizable)              chat, --bg                                  --inspector-w
```

- The sidebar (`--bg-side`) holds the projects with their conversations, the general conversations, archived ones,
  account and usage, the update notice and Settings. A selected row is `--select-bg`, neutral, never the accent.
- The title bar is part of the chat column (`--bg`), `--topbar-h` high, a 1px `--line` under it; it is a drag region
  and its buttons opt out of dragging. On macOS the sidebar's first row leaves room for the window's buttons.
- The chat centres one column of `--read-w`, with the composer fixed at its bottom, the same width, on `--bg-raised`.
  Long words, paths and code wrap or scroll inside their own block; nothing widens the column.
- The inspector (run plan, changes, checks, report) stays a third column on a wide window and floats over the chat
  (`body.narrow`) below the narrow width.
- Settings and onboarding are full-window pages over the workbench: a sidebar of sections (as the app's sidebar) and
  a page of at most 760px.

At the smallest window the app supports, the sidebar keeps its minimum width (`SIDEBAR_WIDTHS`), the chat its
minimum (`CHAT_MIN`, `resizer.ts`), the composer and its send button stay visible and usable, and the inspector
floats.

## Catalogue of screens and states

Each area is owned by one task and one stylesheet. "States" lists what must be designed and checked in both themes.

| Area | Screen / component | States | Owner (task, stylesheet, code) |
|---|---|---|---|
| Shell | Workbench grid, sidebar edge (resize) | wide, narrow (inspector floats), resizing, keyboard resize | T2 · shell.css · main.ts, resizer.ts |
| Shell | Title bar: title, run status, buttons | idle, running, waiting (decision, permission, question), long title | T2 · shell.css · main.ts |
| Shell | Sidebar: projects, conversations, general, archived, runs | hover, selected, focus, busy dot, missing project, empty list, error, archived toggle on | T2 · shell.css · sidebar.ts |
| Shell | Account & usage box, update notice, Settings button | loading (spinning refresh), signed out, limits (normal, high, full), error note, update ready / download | T2 · shell.css · sidebar.ts, usage.ts, update.ts |
| Shell | Empty centre (no project, no conversation) | first run, no project open | T2 · shell.css · main.ts |
| Shell | Confirm dialogs (remove project, delete conversation, leave with a question) | open, focus trapped, Esc, confirm, cancel, destructive | T2 · shell.css · dialog.ts (replaces `confirm()`) |
| Shell | Toast | error, long text | T2 · shell.css · main.ts |
| Chat | Timeline: user messages, agent turns, markdown, code blocks, tables, quotes | long lines, long paths, wide code, copy button, collapsed rows | T3 · chat.css · chat.ts (+ webview.css) |
| Chat | Attachments and mentions | chips, thumbnails, too big, removing, dropped, pasted | T3 · chat.css |
| Chat | Runs in the chat: stages, progress, discussion, verdicts, finish | running, stopped, done, warning, failed | T3 · chat.css |
| Chat | Waiting for the user: questions, permissions, decisions, team requests | pending, answered, interrupted, held, invalid answer | T3 · chat.css |
| Chat | Composer: input, + menu, @ mentions, / commands, send / stop, pickers (model, mode, effort) | empty, typing, disabled (busy, locked), refused draft, menu open, recipient | T3 · chat.css |
| Chat | Chat empty state, loading, usage sheet | new conversation, reopening, error | T3 · chat.css |
| Work | Inspector: tabs Plan, Changes, Checks, Report; a plan, review or report drawn as Markdown (the chat's `markdownBody`), agentduo's top comment as a short mono line | no run, running, empty lists, long paths | T5 · work.css · inspector.ts |
| Work | Changes list and diff | added, modified, deleted, active, long lines, binary | T5 · work.css · diff.ts |
| Work | Gates | ok, error, running, skipped | T5 · work.css · inspector.ts |
| Work | Running team: board, members, PM messages | working, waiting, done, failed | T5 · work.css (+ chat's team views) |
| Settings | Settings page: sections, cards, rows, scope switch, config tabs, advanced | changed, inherited, invalid, saving, locked by another agentduo, invalid YAML | T4 · settings.css · settings.ts |
| Settings | Claude & Codex: CLI cards, sign-in, usage | found, missing, signed out, error, loading | T4 · settings.css · settings.ts |
| Settings | Option editor (CLI args) and its add menu | empty, draft, menu up / down, invalid | T4 · settings.css · argumentOptions.ts |
| Settings | Settings → Team: Team and Roles panels (divider, show/hide), members, groups, roles, identity editor, member and role forms, preview | empty, invalid team, unsaved, member or role open, one panel hidden, narrow (stacked, Roles first), preview pending / error | T4 · settings.css · team.ts · team-roles.ts |
| Settings | Configuration → Research: the Members list (a row per entry, its fields, the readiness strip, add, save bar with Discard and Reset) | default list, unsaved, not ready (save held), saved in this project / every project, session scope (no save), the project's list wins | settings.css · research-members.ts |
| Settings | General: appearance, the new conversation's recipient, Token usage (the usage summary, saved for all projects), updates | off, on, a project or the session sets its own value (a line says so), saving, error | settings.css · settings.ts |
| Settings | Diagnostics, Data & storage, About | checks ok / failing, long paths | T4 · settings.css · settings.ts |
| Settings | Onboarding | CLIs missing, signed out, ready | T4 · settings.css · onboarding.ts |
| All | Primitives: buttons, icon buttons, fields, selects, segmented, tags, pills, meters, notices | hover, active, focus-visible, disabled, invalid, warning, error | T1 · base.css |

Every state that has a colour also has a word or a mark (the app's rule since the first desktop design): selected
rows have `aria-current`, statuses have a word, a busy dot has a title.

## Tokens

All in `apps/desktop/src/renderer/styles/tokens.css`. Areas read tokens only: `test/styles.test.ts` fails on a raw
colour outside tokens.css, on a variable no file defines, on a theme missing a token the other has, and on a token
that takes a name the shared chat styles define for themselves (`--gap`, `--radius`, `--radius-lg`, `--ok`, `--err`,
`--warn`, `--accent`, `--muted`, `--border`, `--rail`, `--card`, `--surface`, `--code-bg`, `--hover`, `--*-text`).

### Colour

Revised 2026-11-26 to the Claude Code app's design language, measured from its web app (claude.ai shares the app's
design system): neutral greys with no hue, hairlines and fills of the text colour at a low alpha, an off-white
(dark) or near-black (light) primary button, and the accent kept for links, focus and what runs. agentduo keeps its own
accent (Codex teal) and mark; nothing of Claude's brand (its typeface, its clay colour, its logo) is used.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#ffffff` | `#191919` | chat, title bar, pages |
| `--bg-side` | `#f9f9f9` | `#1f1f1f` | app sidebar, settings sidebar, inspector |
| `--bg-card` | `rgba(0,0,0,.02)` | `rgba(255,255,255,.03)` | cards in a page: settings cards, code blocks, the end of a run, jobs |
| `--bg-elev` | `#ffffff` | `#2a2a2a` | what floats: the composer, menus, dialogs, the toast, cards that wait for you, the chosen segment |
| `--bg-raised` | `#f7f7f7` | `#242424` | raised panels inside a page (scope, team form, identity) |
| `--bg-input` | `#ffffff` | `rgba(255,255,255,.05)` | fields |
| `--bubble-bg` | `rgba(0,0,0,.05)` | `rgba(255,255,255,.06)` | your messages in the chat |
| `--fill-control` / `--fill-control-hover` | `rgba(0,0,0,.05)` / `.09` | `rgba(255,255,255,.08)` / `.13` | a button at rest / hovered, the segmented control, meters |
| `--btn-primary-bg` / `--btn-primary-hover` | `#1f1f1f` / `#3a3a3a` | `#ececec` / `#d4d4d4` | the primary button and the send button |
| `--btn-primary-fg` | `#ffffff` | `#191919` | text on the primary button |
| `--fg` | `#1a1a1a` | `#ececec` | text |
| `--fg-muted` | `#666666` | `#a1a1a1` | secondary text, icon buttons at rest |
| `--fg-placeholder` | `#6b6b6b` | `#999999` | placeholders |
| `--fg-on-accent` | `#ffffff` | `#ffffff` | text on `--accent-bg` |
| `--line` | `rgba(0,0,0,.09)` | `rgba(255,255,255,.09)` | dividers, card borders, the composer's edge |
| `--line-strong` | `rgba(0,0,0,.16)` | `rgba(255,255,255,.16)` | field borders, quotes, the scroll bar's thumb |
| `--line-side` | `rgba(0,0,0,.07)` | `rgba(255,255,255,.07)` | the sidebar's edge |
| `--hover-bg` | `rgba(0,0,0,.04)` | `rgba(255,255,255,.06)` | hover |
| `--select-bg` | `rgba(0,0,0,.07)` | `rgba(255,255,255,.1)` | selection, active tab, pressed |
| `--accent-c` | `#08695b` | `#4fd1bd` | links, accent text, active marks, what runs |
| `--accent-bg` / `--accent-bg-hover` | `#0b7d6e` / `#096b5e` | `#0b7d6e` / `#096b5e` | the browser's own check boxes and sliders |
| `--focus-c` | `#08695b` | `#4fd1bd` | focus ring, a focused field's edge |
| `--ok-c` · `--warn-c` · `--err-c` | `#16723a` · `#875a00` · `#b91f2a` | `#5cc97a` · `#e0b341` · `#ff8a80` | semantic text and marks |
| `--mod-c` | `#0969da` | `#58a6ff` | a changed line in the code editor's gutter ("Mở"; added is `--ok-c`, deleted `--err-c`), ≥ 3:1 on the page |
| `--ok-bg` · `--warn-bg` · `--err-bg` | 10% of their colour | 12% of their colour | semantic tints (notices, banners, invalid fields) |
| `--code-c` | `rgba(0,0,0,.05)` | `rgba(255,255,255,.07)` | inline code, documents |
| `--add-bg` · `--del-bg` | green · red tints | green · red tints | diff rows |
| `--scrim` | `rgba(0,0,0,.28)` | `rgba(0,0,0,.55)` | behind a dialog |
| `--shadow-sm` · `--shadow` | soft | deep, with a hairline in dark | raised controls · menus, dialogs, floating inspector |
| `--codex` · `--claude` | `#0f9d8a` · `#d97a2b` | same | the brand dots only (never text) |
| `--busy-c` | `--fg` | white | the busy dot |

The selection is neutral as in the reference; teal is agentduo's accent for links, focus and what runs. The primary
action of a place is neutral, as in the Claude Code app: `#191919` on `#ececec` in dark (14.9:1), white on `#1f1f1f`
in light (16.5:1).

### Measured contrast (WCAG 2, `test/styles.test.ts` and `test/style-contract.test.ts` check each)

Normal text needs 4.5:1 on every surface it can sit on: `--bg`, `--bg-side`, `--bg-elev`, `--bg-raised`,
`--bg-input`, the selection and hover over the sidebar and the chat, and the semantic tints.

| Pair | Light (lowest) | Dark (lowest) |
|---|---|---|
| `--fg` | 14.2:1 (on selection) | 10.3:1 (on selection) |
| `--fg-muted` | 4.7:1 (on selection), 5.7:1 on `--bg` | 4.7:1 (on selection), 6.8:1 on `--bg` |
| `--fg-placeholder` on fields, composer | 5.0:1 | 5.0:1 |
| `--accent-c` | 5.4:1 (on selection) | 6.5:1 (on selection) |
| `--ok-c` | 4.9:1 (on selection) | ≥ 5.9:1 |
| `--warn-c` | 4.9:1 (on selection) | ≥ 6.2:1 |
| `--err-c` | 5.2:1 (on selection) | ≥ 5.3:1 |
| `--btn-primary-fg` on `--btn-primary-bg`, hovered | 16.5:1, 11.4:1 | 14.9:1, 11.9:1 |
| `--focus-c` (non-text, 3:1) | ≥ 5.0:1 | ≥ 5.4:1 |

Disabled controls (opacity .5) are exempt from the contrast minimum, as WCAG allows, and always keep their word.

### Type

- UI font `--font-ui`: the system font (`system-ui`, San Francisco, Segoe UI Variable, Roboto, Noto Sans…), all of
  which cover Vietnamese. Code `--font-mono`: the existing monospace stack (`ui-monospace`, SF Mono, Menlo, Consolas…).
- One base size, the user's (`--font-size`, Settings → Appearance, 11–20px, 14 by default as in the Claude Code app;
  `theme.ts`). Every other size is relative: `--text-xs` .8em (tags), `--text-sm` .9em (secondary), `--text-md` 1em,
  `--text-lg` 1.15em (section titles), `--text-xl` 1.5em (page titles, Settings' title), `--text-2xl` 1.75em.
- Weights stay light; hierarchy comes from size and colour: 400 body, `--weight-medium` 500 (labels, buttons, titles),
  `--weight-strong` 600 (who speaks, headings in prose). Line height `--leading-ui` 1.45 for controls,
  `--leading-read` 1.6 for chat prose.
- Labels and headings are in sentence case at normal tracking, never upper case; a run id keeps its own case. A team
  member's kind is its word (PM, Lead, Dev, Test) in a quiet outlined tag, with no colour of its own. A state shown by
  a mark before its word (running, waiting, unsaved, set here) has a small round dot drawn in CSS, never a glyph.
- Reading width `--read-w`: 76ch of the body text (within the 72–78ch the brief asks).

### Space, radii, sizes

- Space: `--space-1` 4, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32. Within a
  control 4–8, between controls 8–12, between groups 16–24, page margins 24–32.
- Radii: `--r-sm` 6 (inline marks, a segment inside its control), `--r-md` 8 (buttons, fields, rows, tabs), `--r-lg` 12
  (cards, menus, your messages, code blocks), `--r-xl` 16 (the composer, dialogs), `--r-pill`.
- Controls: `--control-sm` 24 (small buttons, icon buttons), `--control-md` 28 (buttons, fields, tabs),
  `--control-lg` 32 (sidebar rows, large buttons, the composer's send button). `--topbar-h` 44. `--icon-size` 16.
- Motion: `--dur-fast` .12s, `--dur-med` .2s, `--ease`; every transition or animation has a
  `prefers-reduced-motion: reduce` rule that turns it off.

### Icons

Codicon only (already bundled, CC BY 4.0, `codicon.css` beside the page), at `--icon-size`, in `--fg-muted` at rest
and `--fg` on hover; a meaningful icon has a word or an `aria-label` beside it.

### Interaction states

| State | Look |
|---|---|
| Hover | `--hover-bg` (a button: `--fill-control-hover`); icon buttons go from `--fg-muted` to `--fg` |
| Active / pressed / selected | `--select-bg` (a selected row also has `aria-current` or `aria-selected`) |
| Keyboard focus | `:focus-visible` ring `--focus-w` (2px) `--focus-c`, offset `--focus-offset` (2px), inset (-2px) inside clipped groups (segmented); never removed without a replacement |
| Disabled | opacity .5 (.55 for fields), default cursor, the word stays |
| Warning / error | `--warn-c` / `--err-c` text, with `--warn-bg` / `--err-bg` tint for a notice, a word or mark (`!`, `✕`), `aria-invalid` fields get an `--err-c` border |

## Stylesheets

```
apps/desktop/src/renderer/
  index.html          codicon.css, webview.css (the shared chat), styles.css; <body class="agentduo-desktop">
  styles.css          the entry: @import of each area, in cascade order, and nothing else
  styles/tokens.css   tokens per theme; --vscode-* mapped onto them for the chat
  styles/base.css     reset and shared primitives
  styles/shell.css    workbench, title bar, sidebar, account box, toast, dialogs          (T2)
  styles/chat.css     the desktop's chat: overrides of webview.css                        (T3)
  styles/work.css     inspector, diff, gates, the running team                            (T5)
  styles/settings.css overlay pages: settings, CLIs, Settings → Team, onboarding          (T4)
```

- Order is part of the design: a later file wins a tie with an earlier one, so the areas come after the base, and all
  come after webview.css. The reset and primitives live in `styles/base.css`, not in `styles.css` itself, because CSS
  allows `@import` only before every rule: primitives written in `styles.css` would come after every area and win
  their ties (for example `.error` over `.nav-empty`, `.btn` over a `.settings-tab`).
- The build (`scripts/build.mjs`) copies the area files beside `dist/renderer/styles.css`, flat (`tokens.css`,
  `base.css`…), and rewrites its imports to those names: the app's protocol serves only the renderer's own folder,
  without subfolders (`appFile`, `main/resources.ts`), and the page's policy (`style-src 'self'`) loads same-origin
  files and no inline style. It fails if an area file would overwrite one of the renderer's files or an import names
  a file it did not ship. No change to the policy or the protocol.
- The split was mechanical first (the old `styles.css`, rule for rule, by area, cascade order kept), then the tokens
  changed; the areas' own restyling is T2–T5.

### The chat (shared with VS Code)

The chat's page is `packages/webview`, drawn by both the VS Code extension and the desktop. It reads `--vscode-*`
variables, which `tokens.css` maps onto the desktop tokens for each theme, and its own `.btn`, `.icon-btn`, `.tag`,
`.notice`, `.muted`, `.small` and `.input`, which `base.css`'s rules of the same name also reach. So:

- The desktop restyles the chat from `styles/chat.css`, every rule under `body.agentduo-desktop` (the marker in
  `index.html`), which also gives it one more class than the shared rule it overrides. VS Code never loads this file.
- A change to `packages/webview` itself is a shared change: run the workspace tests and check the VS Code chat for
  regressions (`npm test`, and the extension's webview), without redesigning it.
- The theme classes `vscode-light` / `vscode-dark` on `<body>` (`theme.ts`) stay: the chat tunes its status colours
  by them.

## Settings that stay

- Theme (system, light, dark) and font size are the user's (`preferences`, applied by `applyAppearance`,
  `theme.ts`): `data-theme` on `<html>` picks the tokens, `--font-size` scales every size, `color-scheme` follows.
- `--sidebar-w` is set by the resizer from the saved width; `--inspector-w` as before.

## Verification

- `test/styles.test.ts` (QA's, from the acceptance criteria): this spec's catalogue and token table, the split, the
  build shipping every stylesheet under the CSP, the saved theme and font size, both themes' tokens and contrast, and
  that the new CSS is the desktop's only.
- `test/style-contract.test.ts` (the design's own rules): the entry imports every area exactly once in cascade order
  and nothing else; the page links the stylesheets in order; every variable used is defined; no token takes a name of
  the shared chat styles; no raw colour outside tokens; contrast on the surfaces QA's test does not cover (raised,
  selection and hover overlays, semantic tints).
- `npm --prefix apps/desktop run typecheck`, `test`, `build`, `test:e2e` (AC7), and the root `npm test` when
  `packages/webview` or `packages/host` change.
- T6 adds the regression and layout checks (narrow window, long names, keyboard focus), T7 the acceptance
  screenshots of both themes (chat with content, Team, Settings, a dialog) beside the reference.
