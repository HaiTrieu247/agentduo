<img src="apps/desktop/resources/icon.png" alt="" width="96">

# agentduo

A channel between two coding agents. By default **Claude Code** is the builder, which plans the task and implements it, and **Codex** the verifier, which checks the plan and reviews the code. agentduo relays their structured messages, runs the loop, and shows in a live terminal UI what each agent is doing and what they hand each other.

agentduo adds no rules of its own: permissions, sandboxes and conventions come from each CLI's configuration and your repository's `AGENTS.md` / `CLAUDE.md`.

Website: [agentduo.netlify.app](https://agentduo.netlify.app/) · Tiếng Việt: [docs/README.vi.md](docs/README.vi.md)

```text
● PLAN r1  Claude (builder · plan)                  48s · Claude 21k tok ($0.17)
  │ Read  src/calc.ts ✓
  └ Claude → Codex  Plan v1 "Add subtraction" · 3 steps · 6 criteria · 1 risks · risk areas: cross_module

● PLAN_REVIEW r1  Codex (verifier · plan check)            32s · Codex 33k tok
  │ exec  rg --files ✓
  └ Codex → Claude  approved · 2 suggestion(s)
──────────────────────────────────────────────────────────────────────────────
 PLAN ✓ › PLAN CHECK ✓ › IMPLEMENT ● r1 › VERIFY › REVIEW    balanced · plan 1/2 · fix 0/2
 ⠋ Claude (builder · implement) · 0:21
   │ Edit  src/calc.ts  +4 −0 ✓
 Claude 34k tok ($0.33) · Codex 33k tok   [v] details  [q] stop after this step  [ctrl-c] stop now
```

## How it works

1. **Plan.** The builder (Claude) writes a plan with goals, scope, steps, acceptance criteria, risks and the risk areas
   it touches. agentduo picks the run's [mode](#pipeline-modes) from it. Depending on the mode, the verifier (Codex)
   checks the plan and the builder revises it; in deep mode the verifier first writes a plan of its own, which the
   builder merges into its plan.
2. **Implement and verify.** The builder implements the plan in the session it planned in. Optional quality gates run,
   and their results go to the verifier. The verifier reviews the diff, and the builder fixes the findings, one fix
   round per blocking review, until the run reaches `DONE` or has used the mode's fix rounds.

```
PLAN (builder) → [PROPOSAL (verifier, deep) → PLAN (builder merges)] → [PLAN CHECK (verifier) ⇄ PLAN]
  → [plan approval] → IMPLEMENT (builder) → VERIFY (gates) → [REVIEW (verifier)] → DONE
                      ↑_____ fix round (every blocking finding) ______|
```

A run reaches `DONE` when all of these hold for the code in your workspace at the end, not for an earlier revision of
it:
- the verifier approves that code (in a fast run that needs no review, the required gates verify it instead);
- no blocking finding is left;
- if you configured gates, every required gate passes on that code, with the gate configuration as it is then.

The only way past one of these is your own decision to accept a pre-existing failure. `DONE` then says *with accepted
exceptions* and names them; an accepted failure is never reported as a pass. With no gates configured, `DONE` says
that nothing was verified automatically.

**DONE is checked against the final code.** Just before `DONE`, agentduo compares the workspace with what the gates
and the review were about: the files (dirty, untracked and deleted ones included) and the gate configuration. It
checks again on a resume, since you may have edited files while the run waited. When nothing changed, nothing runs
again. When only the gate configuration changed, the gates run again and the review's approval stands. When the code
changed after the approval (your edits, a tool, the verifier's own edits, a gate that writes files), the gates run
again and the code is reviewed again; in a fast run that needed no review, the gates run again and decide anew whether
it needs one. If the files keep changing, the run stops after two such refreshes in a row
with `verification_stale` instead of ending on evidence about other code. The record of what `DONE` rests on is
`verification.json` in the run directory, and `duo status` and the report show it. The design is in
[docs/superpowers/specs/2026-11-03-agentduo-final-verification-design.md](docs/superpowers/specs/2026-11-03-agentduo-final-verification-design.md).

**Planning that does not converge stops.** agentduo tracks the verifier's plan-check issues across checks, also when
they are renumbered or reworded. When two checks in a row block on the same issues (or the builder returns the same
plan), the run stops with `planning_stalled` instead of using up its plan versions. *Implement latest plan* (`resume`)
implements it as it is, recorded as accepted by you; `revise` with a note re-plans.

When a limit is reached, an agent fails or blocks, or a critical finding appears, the run asks you what to do.

**Requirements that cannot all hold.** Before the first plan, agentduo runs your gates once, to learn what already
fails before any change. The plan must say, for each required gate that fails then, whether it fixes it. When the
verifier checks the plan, it checks it against the task, its scope and that baseline, and lists contradictions that
only you can settle, such as a criterion that needs something the task puts out of scope. A contradiction, or a
required gate that the plan leaves failing (checked also when no plan check runs), stops the run before any
implementation (`requirements_conflict`). After implementation, the verifier gives, for every blocking problem, where
it comes from and the evidence for it: the change caused it, or it was there before and lies outside the plan's scope.
If all that still fails is pre-existing and outside the scope, another fix round could not settle it, so the run asks
you (`preexisting_failures`) instead of looping. The task's
requirements are never changed for you, and no failure is waived without your decision. What you accept is the failure
as it was before the task: every later review still attributes that gate, and a failure the change made worse, or a
gate whose command changed, is the task's to fix again. The design is in
[docs/superpowers/specs/2026-11-03-agentduo-acceptance-design.md](docs/superpowers/specs/2026-11-03-agentduo-acceptance-design.md).

**The task's scope does not grow on its own.** The plan's acceptance criteria have ids (`AC1`, `AC2`, …). With the
plan's scope they are the task's contract, and once implementation starts only your `revise` changes them. The
verifier classifies what it reports, in a plan check or a review, against that contract:

- *Findings the task must fix*: a regression the change causes, or an `in_scope` finding that names the criteria it
  fails (agentduo checks that those criteria exist).
- *Pre-existing failures*: problems that were there before the task.
- *Out of scope*: improvements or concerns beyond the task. These are suggestions. They never block, and the
  builder is not asked to act on them. A plan check or review that withholds approval on them alone is asked again.

Two things widen the scope, and each stops the run for your decision:

- A critical problem outside the scope, which the verifier must justify (`out_of_scope_critical`).
- A revised plan that adopts a suggestion the verifier marked out of scope (`scope_expansion`).

The design is in
[docs/superpowers/specs/2026-11-03-agentduo-scope-design.md](docs/superpowers/specs/2026-11-03-agentduo-scope-design.md).

### Pipeline modes

A mode sets how much planning and review a run spends, never what decides `DONE`. You choose the mode new runs start
with in `pipeline.mode` (`auto`, the default, `fast`, `balanced` or `deep`), with `--mode` on `duo`, `duo run` and
`duo chat`, or with `/pipeline --mode <mode> <task>` in the chat:

| | fast | balanced | deep |
|---|---|---|---|
| The verifier's own plan, merged by the builder | no | no | yes, before any check |
| Plan check | never | when the plan names a risk area | always |
| Code review | only when needed | once the gates pass | always, also on failing gates |
| Plan approval (with `plan_approval: deep`) | no | no | yes, before any code |
| Effort, where you set none | planning low, the rest medium | plan check high, the rest medium | high |
| Plan versions / fix rounds (defaults) | 1 / 1 | 2 / 2 | 3 / 3 |

- **`auto`** picks the mode from the builder's first plan, which names its own risk areas (`risk_areas`):
  - deep: a risk area of `security`, `data`, `migration`, `irreversible`, `public_api` or `architecture`, or more
    than 15 steps or 30 files;
  - fast: at most 6 steps and 8 files, no risk area, and a required gate that verifies the code
    (`quality_gates.require_tests_pass` on, the default);
  - balanced: everything else.

  Until that first plan, the run plans with balanced's effort and limits.
- **"Only when needed"** (fast) means: the plan names a risk area, no required gate verifies the code, or the code
  took more than one implementation round. A plan naming `security` or `data` is reviewed in every mode, and
  `quality_gates.review_on_gate_failure: true` makes every mode review on failing gates.
- **The mode only goes up**, on its own, on a signal the run records in its timeline, its report and `duo status`:
  - `plan`: in an auto run, a later plan version that calls for a higher mode;
  - `unplanned_files`: a fast run's implementation changed 3 or more files that no step of the plan names;
  - `critical_finding`: a review reported a critical finding.

  Going up keeps everything the run did and raises its limits to the new mode's (the higher of the two). A mode you
  chose (not auto) still goes up on `unplanned_files` and `critical_finding`. Nothing lowers a mode, and a run keeps
  its mode on resume.
- **Plan approval.** `pipeline.plan_approval` (`deep`, the default, `always` or `never`) says when a run stops in
  `HUMAN_REVIEW` (`plan_ready`) with the final plan, before any code: in deep runs, in every run, or never. `resume`
  starts the implementation; `revise` re-plans with your note.
- **When the plan is final.** There is no sign-off step: the verifier's approval in the plan check makes the plan
  final. In fast, or in balanced when the plan names no risk area, the builder's plan is final as written.
- **Rounds.** `pipeline.modes.<mode>.plan_versions` bounds the plan versions: reaching it without an approved plan
  stops the run with `max_planning_rounds`. `pipeline.modes.<mode>.fix_rounds` bounds the fix rounds: each review that
  blocks starts one, in which the builder answers every blocking finding in one turn. When they are spent and the
  review still blocks, the run stops with `fix_rounds`: not done, nothing waived. `resume` gives as many fix rounds
  again; `revise` re-plans. Where the mode does not review failing gates, they send the code back to the builder
  without using a fix round, at most `limits.max_consecutive_gate_failures` times in a row (`gates_failing`).
- **When a fix loop stalls, the builder and the verifier switch.** The first time the review loop stalls (see
  [When a run needs you](#when-a-run-needs-you)) while fix rounds remain, the two agents switch sides for the rest of
  the run, and each step's effort, where you set none, goes up one level (never above high). The new builder goes on
  in the session it reviewed in, so it knows the findings and the code; the new verifier starts a fresh session. The
  switch is recorded and happens once per run; a stall after it stops the run with `review_stalled`. With the default
  sides, Codex then implements: see **Codex** under [Permissions and scope](#permissions-and-scope) for the write
  access that needs.
- **Every mode keeps every check:** the scope contract with its criterion ids; the baseline and the consistency check
  (also in fast, where no plan check runs); pre-existing failures; the required gates and the final verification; the
  planning, review-loop and no-progress breakers; the run's budget; and your decisions on conflicts, scope and accepted
  failures.
- **What a run spent.** The report and `duo status` have a *Mode and metrics* section: the mode and why, each rise,
  the switch, the calls that went on after a stop, the first review's verdict and the fix rounds. `metrics.json` holds
  the numbers, and `duo stats` compares the workspace's runs by the mode they ended in.
- **Older runs and configs.** A run started before modes reads its profile as its mode (lightweight as fast, standard
  as balanced, thorough as deep), and a run stopped at the old plan sign-off goes on to the implementation. An older
  config is read with warnings (see [Configuration](#configuration)).

The design is in
[docs/superpowers/specs/2026-12-08-agentduo-adaptive-pipeline-design.md](docs/superpowers/specs/2026-12-08-agentduo-adaptive-pipeline-design.md).

### What each agent is given

Each agent keeps one CLI session for the whole run: the builder's holds its planning and its implementation, the
verifier's its plan checks and reviews (and, in deep mode, its own plan).

- **First call:** the full picture. That is the task, the chat before it, your notes and what earlier steps
  recorded.
- **Later calls:** they continue that session (`claude --resume`, `codex exec resume`) and get only what is new. That
  is the files changed since the agent's last turn, your new notes, and the work to act on. The verifier, for example,
  gets the diff since the revision it last reviewed. So a fix round does not re-read the repository from scratch.
- **The implementation goes on in the session that planned**, so the builder starts from what it read and planned. A
  turn that changes step (from planning to implementing, from a plan check to a review) says so, with the new step's
  whole instructions. The implementation gets the final plan (only a pointer to it when it is the version the builder
  wrote last), what was decided about it since, and the files changed.
- **No session passes from one agent to the other**, so the verifier never sees the builder's reasoning. The one
  exception is the switch after a stalled fix loop: the new builder goes on in the session it reviewed in, and the new
  verifier starts afresh.
- **Sessions off:** a step whose `args` or `role_args` turn sessions off runs on its own, with no session kept.

Both agents also leave short notes about the repository: what a file holds, a convention, the test command. Each note
names its file or folder. Later steps get the notes that still hold: a note is dropped once anything under its path
changes. The verifier never gets the builder's notes, at the plan check or the review, since it judges that work. After
a switch, the new builder is given the notes it was withheld.

Review findings stay tied to the code they are about. Each one names the revision its review was of. Once the
builder answers a finding (`fixed`, `disputed`, `not_applicable`), it is not asked about it again until the next
review checks the answer. That holds even when the attempt that answered it ended blocked, or the round's gates then
failed. A finding whose file changed since its revision is marked as possibly out of date. When an attempt is re-run,
it is told what the earlier attempt left in your files, so it goes on from there instead of starting over. Before the
gates run, and before a review, agentduo takes the workspace as it is now, including edits you made while the run
waited. If the gates passed on an earlier revision or with another configuration, they run once more first, so a review
rests on gated code. If the files keep changing even after that, the review gets the earlier results with a warning,
and `DONE` waits until the gates have run on the code it ends with.
The design is in
[docs/superpowers/specs/2026-11-03-agentduo-review-state-design.md](docs/superpowers/specs/2026-11-03-agentduo-review-state-design.md).

If a CLI has lost a session, the call starts a fresh one with the full prompt, without spending a retry. A call stopped
by `agent_timeout_sec` or `agent_idle_timeout_sec` goes on in the same session, told to finish from where it stopped,
instead of starting over (up to 3 times, none of them a retry). Kept sessions show up in each CLI's own session list.
To start every call afresh instead, put `--no-session-persistence` in `claude.args` or `--ephemeral` in `codex.args`
(or in `role_args` for one step). The design is in
[docs/superpowers/specs/2026-11-03-agentduo-context-sharing-design.md](docs/superpowers/specs/2026-11-03-agentduo-context-sharing-design.md).

## Requirements

- Node.js ≥ 22.12 and git. A pipeline run (`duo "<task>"`, `/pipeline`) snapshots and diffs your files with git, in
  your repository or, in a folder that has none, in a repository of agentduo's own (see
  [Folders without a git repository](#folders-without-a-git-repository)): no `git init` needed. The chat and `/discuss`
  work in any folder, also without git.
- [Codex CLI](https://developers.openai.com/codex/cli/): run `npm i -g @openai/codex`, then `codex login`.
- [Claude Code](https://code.claude.com/docs/en/overview): the `claude` command. If it is installed only through the VS Code, Cursor or Windsurf extension, agentduo finds the bundled binary.

## Install and quick start

```bash
npm i -g agentduo
cd my-project            # or any subdirectory: that directory is the workspace
duo init                 # .agentduo/config.yaml (everything optional) and .agentduo/.gitignore
duo doctor               # checks the CLIs and config; no model calls
duo                      # opens the chat
```

`agentduo` is the same command as `duo`. Use `agentduo` if another tool already owns the name `duo`.

## Chat

Run `duo` (or `agentduo`) without a task in a terminal. The chat is a three-way conversation between you, Claude Code
and Codex; the full pipeline runs only when you ask for it:

```
agentduo 0.5.0 · chat
› /claude What would it take to add refresh tokens here?
◆ Anthropic · Claude Code · default → sonnet (claude-sonnet-…)
  … Claude's whole answer, paragraphs and code as written …
› Is that plan safe for the existing sessions?
⬡ OpenAI · Codex · default → gpt-5.5 (codex doctor)
  … Codex answers, with Claude's answer in its context …
› /pipeline Add refresh tokens as discussed
── run 20261027-101500-add-refresh-tokens ──
  … Claude plans and implements, Codex checks the plan and reviews the code …
```

- **A message** goes to the agent named under the input: Codex in a new chat, then whoever you picked last.
  `/claude <question>` and `/codex <question>` ask one of them directly; `/claude` or `/codex` alone switches who your
  next messages go to. Each answer is shown whole, once, with the provider's mark (Anthropic / OpenAI) and the model it
  ran on. Both agents see the whole conversation (up to 120,000 characters of it; older exchanges are dropped whole, and
  the chat says so).
- **`/pipeline <task>`** runs the full workflow (plan → plan check → implement → verify → review, as deep as the run's
  [mode](#pipeline-modes) asks). Both agents are told what was said in the conversation before the task, and what
  earlier pipeline tasks of the chat did. `/pipeline --mode fast <task>` runs it in another mode than the config's
  (`auto`, `fast`, `balanced` or `deep`).
- **`/discuss <question>`** has both agents work out one answer. The agent named under the input answers, the other
  reviews it and ends with `VERDICT: AGREE` or `VERDICT: REVISE`, and the first revises until the reviewer agrees, for
  at most `limits.max_discussion_rounds` reviews (3 by default; a review without a verdict counts as REVISE). Then
  Codex, in a call of its own, synthesizes the whole discussion into the final answer. It keeps what holds up from both
  agents, adds the points of the reviews the last version still misses, and leaves out what the discussion showed to
  be wrong. If the last review still asked for changes, the answer ends with a short section on what is still
  disputed. Codex always writes the synthesis, so when Codex also answered, the synthesis comes from the same model, in
  a resumed session asked to be neutral. A discussion makes 3 to 2N+1 agent calls, N being the review limit, plus one
  for each step asked again in a new session (see conversation sessions below). Each turn is
  shown as it ends (in the terminal by its first lines; `--verbose` shows them whole), then the final answer, whole.
  Only that answer joins the conversation, as Codex's answer discussed with Claude. If the synthesis fails, a warning
  says so and the latest version is the answer, from the agent that wrote it.
- **A message while the pipeline works** is a note: every step from the next one on carries it. `/claude`, `/codex`,
  `/pipeline` and `/discuss` say the workspace is busy instead; only one agent call runs at a time.
- **Esc** stops what runs. A stopped answer or discussion just ends, and nothing of it joins the conversation. A stopped pipeline step stays resumable: `/resume [note]`
  re-runs it (Enter on an empty line only reminds you). `/pipeline` while a run is stopped starts a new one; the stopped
  one keeps its id and stays resumable. `/new` forgets the conversation and starts over.
- **Conversation sessions.** Each conversation keeps one Codex session and one Claude session, shared by ordinary
  messages and every `/discuss` step, including synthesis. Reopening the same conversation resumes them; `/new` or a
  new conversation starts new sessions. Continued calls receive new exchanges and discussion messages (when those no
  longer fit what a prompt carries, the prompt says how many it leaves out). A continued call that fails is asked again
  once in a new session with the whole conversation, and a warning says so; one that timed out or went silent just
  fails. A failed or stopped answer leaves no session to continue, nor does a discussion that ends without an answer,
  for either agent: nothing of it is continued. A pipeline run keeps sessions of its own, one for the builder and one for
  the verifier. Explicit `--ephemeral` or
  `--no-session-persistence` in the backend's `args` disables conversation session reuse for that backend.
- **Models.** The input shows both agents' models. Before the first answer agentduo looks them up locally, without a
  model call: Codex's with `codex doctor --json` (with your `-c`/`--enable`/`--disable` overrides; a `--profile` is not
  something doctor takes, so the model then shows as unresolved, with the reason), Claude's from `--model`,
  `ANTHROPIC_MODEL` and Claude Code's settings files. A settings alias shows as `default → sonnet (configured alias)`
  until Claude's first answer names the exact model. Each question and run looks again, so an edited
  `~/.codex/config.toml` or Claude settings file shows from the next one. A Claude model is shown with its version
  (`opus → Opus 5.5`, `default → Fable 5.1`), and so is the model of each research or team call. The model pickers
  list Claude's models by version (Fable 5.2, Fable 5.1, Opus 5.5, Sonnet 5.5, Haiku 5.5, and their 1M-context
  forms), which pass that exact model, then the aliases (`fable`, `opus`, …), which follow the newest model your
  Claude Code knows: with Claude Code 2.1.318 `fable` is Fable 5.1, and Fable 5.2 needs a newer Claude Code (2.1.337
  knows it).
- **Typing `/`** opens a list of the commands and their words, each with what it does, filtered as you type: Up/Down
  picks, Tab or Enter fills it in, Enter again sends, Esc closes the list.
- **Permission prompts and decisions** appear in place of the input line.
- **`/usage`** opens a panel in place of the input, like Claude Code's own `/usage`: each agent's account (plan and
  email), how much of its plan's limits it has used, with a bar per limit and when it resets, then Claude's "What's
  contributing to your limits usage?". Neither lookup calls a model: Claude's is `claude -p /usage`, with
  `claude auth status` for its account; Codex's comes from `codex app-server` (`account/read`
  and `account/rateLimits/read`, as Codex's IDE extension asks it, with your `-c`/`--enable`/`--disable` overrides),
  because Codex's own `/status` exists only in its TUI. The panel opens at once and each agent's part fills in as it
  answers (in about two seconds; each gets 15 s); if one fails, only its part says why. ↑↓ scroll it, `r` looks again,
  and Esc closes it and nothing else: an answer under way goes on. `/status` is unchanged.
- **Attached files.** `/attach <path>` attaches one file of any kind (images, PDFs, text, code…) to your next message,
  question, `/discuss`, `/pipeline` task or note. Quote a path with spaces or escape them, the way the shell reads one word:
  `/attach "~/Desktop/My notes.pdf"`, `/attach shots/bug\ 2.png`. A literal `'` goes in double quotes (`"it's.png"`);
  `'it''s'` reads as `its`, as in the shell. A relative path starts from the workspace, `~/` from your home directory,
  quoted or not (`\~` or `./~` for a folder named `~`); nothing is globbed or expanded. On Windows a backslash separates
  folders and escapes nothing, so a path with spaces goes in quotes (`/attach "C:\Users\me\My notes.pdf"`), and `~\` is
  your home directory too. `/attachments` lists the waiting files, `/detach <n|all>` removes them. Enter on an
  empty line sends the files alone (to the agent named under the input, or as a note while the pipeline works). The
  terminal does not read images from the clipboard: save the image, then `/attach` it.
  - agentduo copies each file, bytes unchanged, into `.agentduo/runs/conversations/<id>/attachments/` (a pipeline task's
    into its run's `attachments/`, so `/resume` needs neither the original nor the chat), and never into a snapshot.
    Limits: 20 files, 20 MB per file and 50 MB per message. A file waiting to be sent is dropped by `/new` and when the
    chat closes; a sent one stays.
  - Every prompt lists the files with the paths of their copies, so both agents can read them with their own tools
    (whether they can make sense of a given binary file is up to them). PNG, JPEG, GIF and WebP images also go to the
    model as images: to Claude as image blocks of a `stream-json` message, to Codex with `--image=<path>`. Claude takes
    at most 20 images per call, each up to 8000 pixels on a side and 5 MB once base64-encoded, and 20 MB of them in all;
    an image past those (or one agentduo cannot read the size of, or an SVG) goes as a path only, and a warning says so.
  - Images are sent again with every call of a `/discuss` and of a pipeline (each step, retry and repair is a call of
    its own), which costs tokens and time each time. A later question only lists an earlier message's files by path.
  - At a HUMAN_REVIEW decision, waiting files do not go with the decision: send them with a message first (a note for
    the run's next step), or decide later and `/resume` with a note.
- **Tagging workspace files with @.** Type `@` in the input and a list of the workspace's files and folders opens (the
  top level, folders first); type more and it narrows to the paths that have those letters in order, best first, as a
  quick-open does. ↑↓ choose, Tab opens a folder (its own entries come next) or puts a file in, Enter puts the path in
  and closes the list, Esc closes it. A path with spaces is written in quotes (`@"my docs/notes.md"`). The list is what
  git lists in the workspace (tracked files and untracked ones it does not ignore), or the folder walked without `.git`
  and `node_modules` outside a repository; agentduo's runs are never in it. The same works in the VS Code extension and
  the desktop app.
  - The message keeps `@path` as you typed it, and its prompt adds a list of the tagged files and folders that exist in
    the workspace (others, and anything outside it, are left out), for the agent to read with its own tools: nothing is
    copied, unlike `/attach`. It works in questions, `/discuss`, `/pipeline` tasks (the first prompt of each agent's
    session) and notes.
- **Commands:** `/claude`, `/codex`, `/pipeline`, `/discuss`, `/plan`, `/diff`, `/status`, `/usage`, `/attach`,
  `/attachments`, `/detach`, `/resume` (continue this conversation's stopped or waiting run, also from an earlier session; `/resume <id>` another), `/new`,
  `/settings`, `/config`, `/help`, `/quit`. Ctrl-C twice also quits; a running run stops at its current step and stays
  resumable.

### Settings from the chat

The settings commands of Claude Code and Codex work in the chat too: `/settings claude …` and `/settings codex …` is
the canonical form, and gives the usage when the words do not fit. `/claude model …` and the like are shortcuts, taken
as a setting only when the words fit it exactly (`/claude model opus`); anything else, such as
`/claude model which is best for this repo?`, goes to Claude as a question, word for word, `--save` included.
`/claude -- <question>` is always a question. A change applies from the next question or agent call; an answer already
running keeps the model it started with. It lasts for this chat only, unless the command ends with `--save`, which writes it to `.agentduo/config.yaml` and keeps the file's comments, or with `--global`, which writes it to `~/.config/agentduo/config.yaml` for every workspace. `--global` saves the change as made to that file alone, so nothing of this workspace's config goes along. A key the workspace's config sets too still wins there: the chat says so, and `--save --global` writes both files.

| Command | Same as | What it changes |
|---|---|---|
| Shift+Tab, `/mode manual\|acceptEdits\|auto` | Shift+Tab in Claude Code | Claude's permission mode, in the chat and in the pipeline's implementation step: Manual asks before each edit, Edit automatically (`acceptEdits`) edits files without asking, Auto approves what passes Claude Code's safety check and pauses for anything risky; Claude's other steps (planning, plan check, review) are not affected. Not the pipeline's mode, which is `/pipeline --mode` |
| `/claude model <name\|default>` | `/model` | Claude's model |
| `/claude effort low\|medium\|high\|xhigh\|max\|default` | `/effort` | Claude's effort level |
| `/claude permissions [allow\|deny\|remove <rule>]` | `/permissions` | tool rules for agentduo's Claude calls, e.g. `Bash(npm test:*)` |
| `/claude add-dir <path>` | `/add-dir` | another directory Claude may work in |
| `/codex model <name\|default> [effort]` | `/model` in Codex | Codex's model and reasoning effort |
| `/codex permissions read-only\|auto\|full-access\|default` | `/permissions` in Codex | Codex's sandbox; `full-access` asks you to confirm with `--yes` |
| `/config` | `/config`, `/status` | shows what both agents run with now |

Outside the chat, `duo --accept-edits "<task>"` does what `/mode acceptEdits` does.

`duo "<task>"` and `duo run "<task>"` still run the pipeline on a single task and exit; that is the form for scripts and CI.

## Team mode

`/team <request>` in the chat (or `duo team "<request>"`, or **Team** in the composer's menu in VS Code and the desktop
app) hands the request to a department of agents, and from then on you talk to its PM only:

- **The PM** asks until your goal, scope and acceptance criteria are clear, writes a brief, and asks you to approve it.
- **The techlead** plans the work as tasks, each with an assignee, testers, the files it touches and the criteria it
  serves. The PM checks the plan against the brief before you approve it.
- **The members** work in parallel, each in a git worktree of its own under agentduo's data folder: workers take tasks,
  testers write tests for each task while it is coded (from the plan, not the code), then run them. A junior's or mid's
  code is reviewed by a senior; a senior's by the techlead. A failure goes to the techlead, who has the task retried,
  reassigned, its tests fixed, or asks the PM (and the PM asks you only what the team cannot decide).
- **You accept the result.** Once every task is merged and the whole passes its testers' checks (and your gates), the
  PM reports each criterion. Only then is the result written into your folder: the changed files, nothing committed,
  with a backup (`/team undo` takes it back out). If you edited the folder meanwhile, your changes are merged in and the
  whole is checked again first.

While it works the PM answers you at once (`/team status` shows the board), and Esc stops the team (`/resume` goes on).
Files you attach to the request or to a message for the PM (a screenshot to imitate, a spec) go to every member, images as
images, as a pipeline's steps get them.
Claude's members edit with the permission mode you set (`/mode`, Shift+Tab, `--accept-edits`), as Claude does in a pipeline's implementation step;
with Manual, each of their edits asks you.
The team is `team:` in the config, layered like every other key:

```yaml
team:
  id: default   # the team's name for what it keeps across runs: its RULES.md (below)
  levels:   # junior, mid and senior rank in that order, a level of your own above them; a level's model and effort per CLI, and whether it reviews others
    junior: { can_review: false, claude: { model: sonnet, effort: low },  codex: { effort: low } }
    senior: { can_review: true,  claude: { model: opus,   effort: high }, codex: { effort: high } }
  roles:    # a role's kind (pm, lead, worker, checker), and what it does: the techlead gives a role the work its description names
    pm: { kind: pm }
    techlead: { kind: lead }
    dev: { kind: worker }
    designer: { kind: worker, description: "Designs and builds the UI: layout, styles, components." }
    # qa: null   # null drops a role, one of agentduo's own too
    qa: { kind: checker }
    security: { kind: checker, description: "Looks for security holes in each task." }
  members:
    - { role: pm, level: senior, cli: codex }
    - { role: techlead, level: senior, cli: codex }
    - { role: dev, level: senior, cli: claude }
    - { role: dev, level: junior, cli: claude, count: 2 }   # dev-2, dev-3
    - { role: designer, level: mid, cli: claude }
    - { role: qa, level: mid, cli: claude }
  max_parallel: 3
  limits: { max_review_rounds: 3, max_task_attempts: 3 }
  worktree: { setup: ["npm ci"], link: [] }   # commands run in each new worktree; ignored folders shared by a symlink
```

**Groups.** Give members a `group` (frontend, backend…) to split a bigger team: the one PM in no group is the head PM, the
only one who talks with you; each group has its own techlead, members and testers, and at most one PM of its own. The
head PM gives each group its part of the brief; the techleads plan their parts at the same time; a group's PM checks its
plan, the head PM the whole, and you approve it once. A techlead's question goes to its group's PM, then the head PM,
then you.

```yaml
  members:
    - { role: pm, level: senior, cli: codex }                          # the head PM
    - { role: techlead, level: senior, cli: codex, group: frontend }   # techlead-frontend
    - { role: dev, level: mid, cli: claude, count: 2, group: frontend } # dev-frontend-1, dev-frontend-2
    - { role: qa, level: mid, cli: claude, group: frontend }
    - { role: pm, level: mid, cli: codex, group: backend }             # the backend's own PM
    - { role: techlead, level: senior, cli: codex, group: backend }
    - { role: dev, level: senior, cli: claude, group: backend }
    - { role: qa, level: mid, cli: claude, group: backend }
```

**The team's rules.** Each team keeps a `RULES.md` of what it learned, which every run of that team reads and adds to:

- **Whose it is.** `team.id` names the team (default `default`). Its rules are in
  `<data>/agentduo/team-rules/<folder key>/<team id>/RULES.md` (`<data>` as in [Folders without a git repository](#folders-without-a-git-repository)),
  apart from every run: a run, its worktrees, `/team undo` and their cleanup never touch it, and two teams (another id, or
  another folder) never share one. A run keeps the team it started with, also if you change `team.id` before `/resume`.
- **Every member works by it.** Each member call is given the rules as the file holds them at that moment, a continued
  session too, so a rule added in a run reaches the calls after it, and the next runs.
- **The PM adds to it.** When a review asked for changes, a check failed, the whole result failed its check, the PM sent a
  plan back, a member reported a disagreement or a result that differs from what you asked, or you asked to change the
  brief, the plan or the result, that is an incident. Once the team settled it (the fix was approved, the task merged, you
  approved), the head PM writes a short preventive rule for it, or says why none is needed (one rule for several incidents
  of one cause), before the result is written into your folder. It learns from every incident settled so far in one turn:
  while members work, that turn waits until they are idle (at most a minute), so incidents settled meanwhile go in it
  too. Rules are only appended (`R1`, `R2`…, each with where it came from): nothing in the file is deleted or
  rewritten, and lines you write yourself stay as they are.
- **An exception goes through the PM to you.** A member for whom a rule does not fit its work asks for an exception (the
  rules, why, what it would do instead); that work waits, while the rest goes on. A group's own PM may refuse it or pass
  it up; the head PM refuses it, or shows it to you with the reason, the alternative and the exact work it covers, and you
  approve or refuse; when the PM cannot tell, it asks you first. Only your approval of that very request lets the team
  depart from the rule, for that work of that run only: the rule itself stays, another task and a later run get nothing
  of it, and a request you put off, close or leave unanswered is asked again when the run goes on (`/resume`), never
  taken as a yes.

Each member's prompt carries its role's `IDENTITY.md`, its level's, and its own `AGENT.md`. Each is one whole text: the
project's file (`.agentduo/team/roles/<role>/IDENTITY.md`, `levels/<level>/IDENTITY.md`, `agents/<name>/AGENT.md`), else
the user config's `team/` file (every project), else agentduo's own. A file starts as agentduo's text, and you add to it
or rewrite it. The desktop app's Settings → Team has two panels side by side, Team and Roles: drag the divider between
them to resize them, hide either one with its button at the top (one always shows), and in a narrow window they stack,
Roles first. Roles lists every role with its kind, what it does and who has it: add one, change its kind or
description, or remove any role (one that members have asks first and takes them out with it; a role of agentduo's own
you remove is written `null`, which drops it from the defaults). In Team, "Add a member" opens a form that sets its role
(picked from Roles, with what it does and a link to edit it), level, CLI, model, group and how many (and can make a new
level or group), and the list says what the team still needs before it can start. Until you save a team, `/team` runs agentduo's own (a PM, a techlead, two devs and a
QA); "Start from agentduo's team" puts it in the list to change. Each row opens its role's, level's and own identity
text, edited in place (saved for every project or this one, or back to the default), and the page can write the default
files into the project. A member's model, effort and args, saved here or in the files, reach a team run that is going
or resumed from that member's next call (the chat says which changed); the team's makeup (its roles, members, CLIs,
levels and groups) stays as the run started, and new runs take it. Team runs live in
`<runs>/teams/<id>/`; they need git 2.38 or later (`duo doctor` checks). The design is in
[docs/superpowers/specs/2026-11-12-agentduo-team-design.md](docs/superpowers/specs/2026-11-12-agentduo-team-design.md).

## Research mode

`/research <question>` in the chat (or `duo research "<question>"`, or **Research** in the composer's menu in VS Code and
the desktop app) hands a research question to a team of agents, and from then on you talk to its advisor only. Phase 1
ends with a dossier in your folder. Two more phases can follow, each only when you say so: experiments on the plans
(phase 2) and a paper on their results, which outside reviewers then review as a conference would (phase 3).

- **The advisor** asks until the question, the scope, what counts as evidence and how to choose between ideas are
  clear, writes a brief, and asks you to approve it. The brief also names the contribution you are after and the
  comparisons an answer needs (`Q1`, `Q2`…: "does the method keep less in memory than the baseline, at the same
  quality?"); the experiments and the paper are held to them.
- **The survey.** The PI splits the question into topics, and each scout surveys one. A scout must search (Claude's
  WebSearch and WebFetch, Codex's web search, or a literature MCP server): a survey written without a search is not
  used, its topic goes to a scout that can search, and when none can, the advisor tells you what was seen and the run
  waits (`/resume` tries again). A brief that names its seeds and says to survey only them needs no search.
- **Every source is looked up by agentduo itself** in arXiv (many ids per request, three seconds apart) and Crossref
  (then doi.org for a DOI Crossref lacks), by its identifier, or by its title for a URL: *verified*, *another work*
  (a wrong id), *not found*, or *unchecked*. Only the identifier or the title is sent, with `agentduo/<version>` as the
  User-Agent. OpenAlex is asked only with your key (`research.sources.openalex_key_env`) and `openalex` in
  `research.sources.resolvers`. This is the one place
  agentduo itself goes on the network; `research.sources.resolvers: []` turns it off.
- **Every statement is checked** by a critic on the other CLI than its author's, against the source's full text when it
  can open it, else the abstract agentduo found; a statement citing a work that does not exist is unsupported without a
  critic. An unsupported statement goes back to its scout once, to correct or withdraw it.
- **Gaps and ideas.** The PI maps the gaps, and a critic tries to close each one (an unclear gap is surveyed again).
  Scouts propose ideas from the open gaps, each with a hypothesis an experiment could refute; a critic checks their
  novelty with a search and drops known ideas and duplicates (another round when too few are left). Two critics rank
  the rest in opposite orders; you choose the ideas to plan (your own words are an idea of yours, checked and planned
  too), or none.
- **Plans.** The PI plans each chosen idea, with what result would support and what would refute it fixed before any
  result exists; a critic criticises every version, the PI answers every issue, and the plan the critic passes is
  frozen (with a digest). One still blocked at its last version (`max_plan_rounds`), or whose blocking issues come back
  unchanged, is *contested*: before the dossier you are asked **"Plans"**, whether the PI revises it (*One more version*,
  or *Until agreed*: versions go on until the critic passes one, and stop once two in a row leave no fewer blocking
  issues) or it stays contested; with several, which of them. Your own words go to the PI with its next version. Only a
  frozen plan can go on to the experiments: a run that froze none ends with the dossier and says so.
  A revision fixes only what the issues (and your words) find wrong: the PI leaves every other part as it was, word for
  word, and names in each answer the parts it changed; agentduo refuses a revision that changed a part no answer names.
  The critic is shown only the changes, sentence by sentence (the whole plan only when its session never saw the
  version before), and reviews them, not the plan anew: it asks for anything no issue asked for to be taken out, keeps
  an issue's id only while the concern it raised stands (saying why the answer does not settle it), gives a problem a
  change brings a new id, and raises nothing on the parts left alone unless it is critical, saying why it was not
  raised before. The PI is shown its plan's statements under their ledger ids and gives only new ones: a statement
  an earlier version gave, given again word for word, keeps its id and is not added twice.
  To stop planning ideas, say so to the advisor ("drop I4, go on with I6 only"): you are asked **"Drop plans"** to
  confirm, and the plans you named stop at once, a call running for them included. A dropped plan is planned no
  further, stays in the dossier as it was, and goes on to no experiment. A frozen plan cannot be dropped.
- **The dossier.** The advisor sums it up, you sign it, and it is written into `research/<slug>/` in your folder:
  `README.md` (the outcome, the table of what was checked and how far, who did what), `brief.md`, `survey.md`,
  `gaps.md`, `ideas.md`, `plans/<idea>.md`, `sources.md`, and the two ledgers as JSON. `/research undo` takes it back out
  while no file of it changed.
- **The report.** Once you sign, the advisor writes a report of the whole run from agentduo's record of it (the phases
  and their times, every job and what came of it, what failed and what that cost, your decisions, the ledgers, the ideas
  and plans, the usage per member), adding no claim of its own; agentduo appends its own tables of numbers, and writes it
  as `REPORT.md` beside the dossier (undo removes it too). When the advisor cannot write it, `REPORT.md` holds the
  numbers alone and says so. The chat then ends with the advisor's last answer: its summary of the dossier you signed
  (what was found and how far it can be trusted, then each frozen plan: the idea, what the plan does, its data and where
  that comes from, its baselines and metrics), and links to the dossier and to `REPORT.md`.

### Experiments and a paper

After the report, a run with a frozen plan asks **"Next phase"**: the plans to test (choose any), or *Stop here*, which
ends the run and keeps everything. Every gate between two phases asks the same way; `/research continue` asks it again
for this conversation's run (also one that ended phase 1 before these phases existed). On a run with contested plans it
first asks "Plans" again: the revised plans are written into the dossier in your folder (a file you changed since is
left as you made it) and into `REPORT.md`'s numbers, then the gate is asked when a plan is frozen. On a run whose
experiments ended with a contested contract, it asks "Contracts" again, and the experiments end anew. On a run with an
experiment stopped at the fix limit, it asks "Fixes" again, also once the paper is written: phase 2 goes on, then the
gate to the paper is asked again, and a new paper is written beside the earlier one (moved to `paper-1/`). On a run
whose paper is written, it asks the gate to the paper again: choose the results and say what to change ("anonymous this
time, for a blind review"), the paper written so far moves to `paper-1/`, and you approve the new paper's setup (the
same, or the advisor's new version) before the PI writes it.

- **Run setup.** The advisor first asks where the runs go (this machine, Colab, a server or a cluster of yours), and you
  can write the hardware there with your choice ("64 cores, 128 GB"). Then it asks only what your answer leaves open,
  about the places you chose: the hardware (this machine's CPU and memory agentduo reads itself), the environment, the
  data, the code's form and, only when runs are on this machine, the time a run may take (or no limit) and the hours of
  runs here in all. It writes a setup you approve.
- **The protocol**, before any code of the method: the PI writes each experiment's contract, which the method never
  changes: the brief's comparisons it settles and with which runs and metrics, each metric's implementation, the
  datasets with their dev and test splits, the baselines at their versions, the core runs and the extended ones
  (ablations, more datasets), the dev seeds and the test seeds, the smallest gain that counts, the rule that would
  support and the one that would refute the hypothesis, and an evaluator (`eval/` of the experiment, with a sample
  output and a deliberately wrong one). The field's practice (how to split, which baselines, how to tune, what to
  report) is `PROTOCOL.md`: your project's `.agentduo/research/PROTOCOL.md`, else `research/PROTOCOL.md` in your user
  config, else agentduo's own. The PI, the engineer and the critic get it, and a critic's finding names the item it
  rests on. A critic on the other CLI checks the contract;
  agentduo then runs the evaluator on both outputs, on this machine, under the run setup you approved (an experiment of
  an older run asks first: *Run on this machine*, *Send it back to the PI* with what to change, or *Skip it*; your words
  alone go to the advisor, which answers, and the check is asked again), and freezes it (a copy and a digest) only when the sample gives every metric and the wrong output does not
  satisfy the rule. Every run is scored with that frozen copy. Then the engineer fetches the assets (the datasets and
  their splits, the baselines, the metrics' implementations) in a batch whose runs write what they found, with each
  file's SHA-256; a critic reviews that ledger, and the protocol is frozen with it (`experiments/ASSETS.md` lists every
  asset and its version). A fix of the asset batch runs again only the checks that failed or that the review found
  wanting; the others keep their results. Before every later batch agentduo checks the frozen files where the batch runs.
  The protocol may mark a core run that only reports beside the verdict (an external method, a reproduction) as its
  *evidence layer*, with every extended run: their baselines are fetched only once you confirm a version, in an asset
  batch of their own that a critic reviews before the confirmation, so an idea that loses on dev never pays for them;
  if that layer cannot be met, the PI may revise it alone, and the chosen version goes on under it. A contract still not
  passed at its last version (`max_contract_rounds`) is contested: you are asked **"Contracts"**, whether the PI revises
  it (*One more version*, or *Until agreed*), or the experiment ends without a verdict; your own words go to the PI with
  the next version. A contract's revision follows the plans' rules: only what the issues find wrong, every change named
  (the files of `eval/` too), and the critic reviews the changes, shown line by line.
- **Development, on dev only.** The PI proposes a version of the method (what the last runs show, citing a log or a
  line of code, and the one change to make), the engineer builds it in `code/`, and it runs beside the baselines on the
  dev seeds; a critic reviews the round. Every command takes `{split}`, agentduo gives it `dev`, and a command that
  names a test file is refused. Development runs only what the selection reads: the method's own runs and the runs its
  rule and constraints compare it with (the *decision runs*), plus a core run the PI or the engineer names as a
  diagnostic, with why. The engineer still writes a command for every core run (but the evidence layer's, built once
  you confirm a version); the others wait for the rehearsal. A
  run the protocol marks as not depending on the seed runs once, and its value counts for every seed; one marked
  *alone* (a time or memory measurement) runs with nothing else beside it. A result already measured is not measured
  again: a fix runs again only the runs the engineer says it affects, and a run that depends on the seed but gives the
  same metrics on two seeds stops its batch and goes back to the engineer. When a round's result is poor, the PI looks
  for the cause in the plan first; only when the plan does not explain it does it ask a critic to read the code (once a
  round). The critic reads the whole code once, then the changes since its last review. agentduo compares each version with the best so far, paired by seed: it replaces it
  only when it meets more of what the protocol asks on dev (its constraints, then its dev target), or else gains at
  least the smallest gain that counts. These batches run without a question:
  the run setup you approved covers them, and there is no limit on their hours unless you set one. You are asked
  **"I1 development"** when a version meets the dev target, or after `dev_patience` rounds (3) without a gain: *Confirm v2*
  (the best version, named), *More rounds* (your words go to the PI), *Change direction*, or *Stop this idea*. Every round, with its
  change, its numbers and why it was kept or not, is in `experiments/<idea>/DEVELOPMENT.md`.
- **Confirmation, on test.** First a rehearsal, on dev, without a question: the chosen version's saved copy runs once,
  on the first dev seed, every core run it never ran in development, so no command meets test for the first time there.
  A run that fails goes back to the engineer; the fix is no deviation (nothing on test was seen), is shown with the
  confirmation and to its audit, and the rehearsal runs again for what it affects. Then the confirmation runs the core
  runs on the test seeds from the saved copy of the chosen
  version (never what `code/` holds by then; a copy that changed stops it until it is whole again), on the frozen test
  split. A run of the confirmation or of a follow-up that crashes on this machine or the server runs once more. A fix of the confirmation after its results are seen is yours to allow, and
  is recorded as a deviation beside the verdict before it; test results that reach development are recorded as an
  exposure. After a sound confirmation, the extended runs the protocol named run the same way, beside the verdict,
  never changing it.
- **Batches.** The confirmation, the extended runs and any follow-up are each a question that lists what every run is
  for and its command exactly as it runs, and asks you to approve it where the run setup put it: *I'll run them on the server* (or the colab, the
  cluster: you bring each run's outputs back into its folder and agentduo scores them) or *Run on this machine*; the
  other place is offered only when the setup uses it. *Send it back* gives the batch to its engineer with your words (a
  confirmation agentduo built from the chosen version has none: there is nothing for an engineer to change), *Skip*
  ends the experiment. Your own words alone go to the advisor, who answers them, and the batch is asked again
  after. Run elsewhere, agentduo writes `experiments/RUNBOOK.md` and `run_all.sh` (every command, in order) and the next
  question says which folder to copy there and where each run's outputs go back here; *Done* scores them (with nothing
  back yet, it is asked again). Before that question, the advisor tells you in a message what the runbook holds: each
  run and what it is for, and what the results serve (a pilot shows the pipeline works before the full runs; the full
  batch gives the verdict), with links to `RUNBOOK.md` and `run_all.sh`. With the run setup's hand-over *together*, every experiment's pilots are asked at once,
  with one runbook and one request for their outputs, then every full batch the same way. Your words on any of these
  go to the advisor, which acts on them: it answers a question, writes a new run setup for a change of where or how the
  runs go (approving it asks again about the batches it changes that have not run), or sends a batch back to its
  engineer with what to change. Approving runs stays yours.
  Nothing else runs. A run on this machine runs
  detached under a small wrapper of agentduo's (its `stdout.log`, `stderr.log` and `exit.json` in `runs/R…/`), stops
  after its time limit, and outlives Esc and a closed app: the next `/resume` reads how it ended.
- **The environment.** With each batch the engineer lists what its code needs (`code/requirements.txt` or the like),
  a command that checks it is all there, and one that installs what is missing (into `code/.venv`); the batch's
  question shows them. On this machine or the server, agentduo first runs the check there; when it fails, the install,
  then the check once more. The batch's runs start only once the check passes, and each step is a run of its own in
  `runs/R…/` with its logs. When the install fails, or the check still fails after it, the runs do not start: the
  engineer gets the logs, mends the environment and proposes the batch again, without a review and without using a
  fix round. A `.venv` is never copied between this machine and the server. Run elsewhere, `run_all.sh` does the same
  before each batch's runs.
- **Reviews and the verdict.** A critic reviews each round and audits the confirmation against the code, the logs and
  the outputs. Each fix goes back to the engineer, up to `max_fix_rounds`. An audit the critic still sends back at the
  last round stops the experiment without a verdict, and you are asked **"Fixes"**: *One more round*, *Until agreed* (rounds go on until the critic
  passes it, and stop once two reviews in a row leave no fewer blocking findings), or *Leave without a verdict*; your own
  words go to the engineer. The contract and the evaluator stay frozen through every round, so a fix makes the code follow
  the contract and never changes what counts as a result. agentduo computes the verdict itself from the contract's rule
  on the core runs' metrics on test: *supported*, *refuted* or *inconclusive* (also when a core measurement is
  missing, named). Development results never count toward it.
- **The evidence for the brief.** Before the phase ends, the PI answers each of the brief's comparisons from the audited
  core runs (answered, open, or missing a named measurement) and a critic on the other CLI checks it against the files.
  A missing measurement becomes a follow-up: the engineer builds only what it lacks, from the confirmed method's code,
  you approve its batch, a critic audits it, and its values complete the verdict, which agentduo computes again (the
  one before it stays on record). A follow-up you skip leaves its comparison open. `EXPERIMENTS.md` in the dossier
  lists every batch, command, run, metric, review, verdict and the evidence for each comparison. The phase ends with
  the advisor's message in your language (what came of each experiment and what it means), then agentduo's verdict
  lines and the links, then the gate to the paper, whose options say which comparisons each experiment answers.
  An experiment started before this flow keeps its own (contract, pilot, full batch).
- **The paper**, after a second gate (the experiments with a verdict, a refuted one too): the advisor asks for the venue's
  template or class, the language, the page limit and anonymity, and writes a paper setup you approve. The PI writes the
  sections in LaTeX; agentduo writes `main.tex` around them, `refs.bib` from the source ledger (`\cite{S12}`),
  `results.tex` from the run ledger (`\res{I1.idea.acc.mean}`), and `data/<idea>.csv`, and refuses a draft that cites a
  source the ledger lacks, types a number by hand, or has a sentence of its results with no pointer to its evidence.
  Each value keeps where it comes from (the confirmation, the extended runs, or development: `\res{dev:I1.v2.idea.acc}`,
  for how the method was chosen), and the draft must cite each of the brief's comparisons (`\ev{Q1}`), state an
  answered one with the confirmation's values, and name every exposure of a chosen idea. The PI is told, and the
  critic checks, that a dev win followed by a test loss is reported as a test loss.
  With `latexmk` on your PATH it compiles it. A critic on the other CLI reviews each version in a fresh session with the
  process at hand, and agentduo keeps a revision only when its overall score rises, or stays equal with no axis lower. `paper/` (and `REVIEW.md`, the rounds) go
  into the dossier; agentduo never writes an author's name. The run ends with a short message: everything is done, read
  the paper (a link to it); the abstract, the files and what to check yourself are in `REPORT.md`.
- **The simulated review**, after the paper's rounds, when the team has reviewers (two by default, one on each CLI; with
  none, the paper ends as above): outsiders who know nothing of the run, each in a fresh session of its own, read the
  kept version as submitted (the PDF if it compiled, else a reader's copy with the values filled in and the references
  numbered, plus the supplements the paper setup names) and review it alone under the criteria of the setup's venue
  (NeurIPS, ICML or ICLR 2026's main track, or NeurIPS standing in for another: a simulation, not the venue). Then as
  at the venue: NeurIPS's chair writes an initial note, the PI answers every comment (`RC1`…), each reviewer reads the
  answers and says what is resolved and whether its recommendation changed, and the chair weighs the discussion and
  recommends accept or reject for that version. A critic on the other CLI sorts the feedback (settled, declined, or
  work: a passage, a source to cite, a correction of an experiment's code, one more experiment) and marks the verified
  errors (`E1`…); you approve the revision plan (all, chosen in pages, or skip; with the autopilot, it or you, as you
  told it once). The work runs as in phases 1 and 2: a source counts only once agentduo looked it up and a critic found
  it supports the statement; correcting code after its test results were seen is a deviation you allow or refuse; and a
  result measured again on the test data the reviewers already saw, or by an experiment added after the review
  (`I1-RC1`, on I1's plan), is exploratory: the paper says so, and the comparison stays unanswered. The PI rewrites from
  the version the reviewers read. A version with a verified error still open is never exported, even if it scored
  higher; skipped, or out of rounds with one open, the version read stays as "a draft with unresolved issues", named
  so wherever it is linked. `paper/READER.md` holds the reviews, the discussion and what the team did after them;
  `REPORT.md` and the last message give the simulated decision on the version read.

### The autopilot

At the gate to the experiments, *Autopilot to the paper* (with the plans you choose; alone, every frozen plan) runs
phases 2 and 3 without asking you anything after one form:

- **Where to run**: *This machine*, or *A server over SSH*, written `host:folder; setup` (`gpu1:~/runs; conda activate
  exp`): the folder defaults to `~/agentduo-runs`, and the setup is one line run before every command.
- **Hours**: the hours of runs in all (12, 24 or 72, or your words: "30 h, 3 h per run, 2 at once"). On a server, say
  how many runs may go at once there ("4 at once"): agentduo never assumes one, and asks the form again without it.
- **Budget**: the tokens (or dollars: "$40") the rest of the run may use, on top of what it has used.
- **Paper**: as the plans suggest, or anonymous for review; your words add the venue, the language, the pages.

From then on agentduo answers every stop by fixed rules, through the same path as your answer, marks each decision as
the autopilot's and says it in a line of the chat. It approves the run setup (every batch at the place you chose, with
your hours), runs every evaluator check on this machine and every batch at that place, sends a contested contract back
until the checks agree (or ends it when that was already tried), lets an experiment stopped at the fix limit go on until
the critic agrees (or leaves it without a verdict when that was already tried), confirms a version that meets its dev
target, changes direction the first time development stalls and confirms the best version the second, goes on to the paper with every experiment that has a
verdict, approves the paper setup, and leaves the advisor's questions unanswered (the advisor is told to ask none). It
never grants a deviation, raises a limit or deletes a file.

On a server, agentduo logs in with your SSH key only (`BatchMode`: it never types a password). Right after the form it
asks one question, **SSH key**: can `ssh <host>` log in from this machine without a password?

- *Yes, it's set up*: agentduo checks it at once (it logs in, finds `timeout` and `rsync` there, makes the folder), and
  the autopilot goes on.
- *Not yet, show me how*: a guide in the chat for this machine's system (macOS, Windows or Linux), with your host in
  every command: look for a key, make one (`ssh-keygen -t ed25519`), put it on the server (`ssh-copy-id`; on Windows,
  a PowerShell line that does the same), have its passphrase remembered (macOS's Keychain, Windows' `ssh-agent`
  service, or an agent on Linux), an optional `Host` in your SSH config, and the check agentduo itself runs
  (`ssh -o BatchMode=yes <host> "command -v rsync timeout"`) with what each answer means. Then *Done, check it*, *Run on
  this machine instead* or *Turn the autopilot off*.

A check that fails shows the guide with what it got (`Permission denied`, an unknown name, no answer…) and the step that
fixes it, and asks again; your words in that answer may name another server (`host:folder; setup`). Until agentduo has
logged in, the autopilot decides nothing and nothing runs there. agentduo never makes a key or changes `~/.ssh`.

It copies the experiments folder into `<folder>/<run id>/` (the runs' folders left out) with `rsync` from macOS and
Linux, and from Windows with Windows' own `tar` through `ssh` (the server then needs `tar` instead of `rsync`). It hands
every run that may start to a queue of the research run's own on the server, each under a wrapper of its own (`run.sh`:
`timeout`, `stdout.log`, `stderr.log`, `exit.json`); a small runner there starts them in order, as many at once as you
said, a run marked *alone* with nothing beside it, and none once the run's hours are spent, so the server keeps working
while this computer sleeps or the app is closed. agentduo looks once a minute with one ssh call, and brings each ended
run's folder back to score it here with the frozen evaluator. You never copy a file or say a run ended. A server out of
reach for 30 minutes stops the run (its runs there go on, and `/resume` looks at them again); `/research abort` stops
them, and takes the waiting ones out of the queue. Slurm and Colab are not driven.

A job that fails twice is started again after 5, 15 and 45 minutes. After that, at a limit (tokens, cost, hours of
runs) or on Esc, the run stops, says why, and hands the decisions back until `/resume` (which raises a limit reached):
then the autopilot drives again. An experiment whose environment could not be installed in 3 batches in a row hands
the decisions back too (something there may need you, such as a package only `sudo` installs); `/resume` gives it 3
more. `/research autopilot off` hands them back to you at any time; `/research autopilot on`
gives them back to it (a stopped run then goes on). Turned on later in phase 2 (its form is asked first), it writes its
own version of the run setup you approved, with every batch at its place and its hours, and approves it: the batches
that have not run yet (a pilot you handed over to Colab with nothing brought back, too) are asked again under it, and it
runs them there; runs already done or running stay as they are. A conversation whose run the autopilot drives goes on by itself
when it opens again. The desktop app keeps the computer from sleeping while such a run runs, and a notification says
when it is done or why it stopped. `REPORT.md` lists the autopilot's settings and every decision it took. The design is
in [docs/superpowers/specs/2026-12-01-agentduo-research-autopilot-design.md](docs/superpowers/specs/2026-12-01-agentduo-research-autopilot-design.md).

Every call of a member is a **job**, a row in the chat: open it for who runs it, on which CLI and model, whether it is
running, retrying, done, failed or stopped, since when and when it last showed output, its attempts and why each was
made again, its searches, pages and files, its tokens and cost, and a line of agentduo's on what came of it. The research
card's members at work are buttons to their job's row, and `duo` prints a line as each job starts and ends. Each run of an
experiment is a row too (its command, where it ran, how it ended, its metrics), and the card says where phase 2 or 3
stands. Claude Code's
own retries of its API show in a job as failed steps. When a job fails twice the run stops starting work, and the advisor
first tells you what failed and what you can do (`/resume` tries it again). When the advisor cannot write one of the
messages above (a hand-over, a phase's end), agentduo says it in its own words and the run goes on.

While it works the advisor answers you, `/research status` shows where it stands, `/research autopilot on|off` hands the decisions to the [autopilot](#the-autopilot) or back, and Esc stops it (`/resume` goes on).
The team is `research:` in config.yaml (members on `team.levels`; `max_parallel`; `limits`: `max_topics`, `max_ideas`,
`shortlist`, `max_idea_rounds`, `max_plan_rounds`, `max_duels`, and for phases 2 and 3 `max_contract_rounds`,
`max_fix_rounds`, `max_parallel_runs`, `max_compute_hours` (none by default), `dev_patience`, `max_paper_rounds`;
`sources`). The loops a critic ends
(`max_plan_rounds`, `max_contract_rounds`, `max_paper_rounds`, and `max_fix_rounds`, which may also be 0) also take
`until_agreed`: versions go on until the critic passes one, and stop once two in a row leave no fewer blocking issues
(in Settings, the *Until agreed* box). The desktop app's Settings → Configuration →
Research sets all of it, for every project, this project or until the app closes; a change reaches the research runs
started after it (a run that is going or resumed keeps its own). Its **Members** list edits who plays each role, one row
each: the role, the CLI, the level, the model and effort (its own, else its level's), how many (scouts, critics,
engineers) and a name of its own. The list is checked as you edit it (one advisor and one PI, at least a scout and a
critic, efforts the CLI takes) and saved whole, for every project or this project, with Save; Reset takes it out of
that file again. A member's model, effort and args reach a run that is going or resumed too, from that member's next
call (the chat says which changed); who plays which role, on which CLI, stays as the run started. Each role's identity is
`.agentduo/research/roles/<role>/IDENTITY.md` (else the user config's `research/roles/…`, else agentduo's). Research runs
live in `<runs>/research/<id>/` and need no git repository. The design is in
[docs/superpowers/specs/2026-11-20-agentduo-research-design.md](docs/superpowers/specs/2026-11-20-agentduo-research-design.md),
phases 2 and 3 in
[docs/superpowers/specs/2026-11-25-agentduo-research-experiments-paper-design.md](docs/superpowers/specs/2026-11-25-agentduo-research-experiments-paper-design.md),
and the simulated review in
[docs/superpowers/specs/2026-12-07-agentduo-research-reviewer-design.md](docs/superpowers/specs/2026-12-07-agentduo-research-reviewer-design.md).

## VS Code extension

`apps/vscode` holds the same chat as a VS Code sidebar. It has a timeline of both agents, the HUMAN_REVIEW and
permission prompts above the composer, and buttons that open the plan, review and report, plus the run's changes in
the diff editor. Its Activity Bar view shows both agents' accounts and limits (**Account & Usage**) above the
workspace's conversations. It runs this package's engine with your Node (≥ 22.12) and shares the configuration, runs,
conversations and lock with `duo` and the desktop app, so work started in one goes on in another
([Working from several windows](#working-from-several-windows)). With no folder open, it works in your home folder, as `duo`
started there does. Install it from the Marketplace
(`HaiTrieuThinh.agentduo-vscode`), or build a VSIX with `npm run package:vscode` and install it with
`code --install-extension apps/vscode/agentduo-vscode-*.vsix`.
See [apps/vscode/README.md](apps/vscode/README.md) for requirements, usage and current limits.

## Desktop app

`apps/desktop` is AgentDuo, agentduo as an Electron app for macOS, Windows and Linux, on the same engine as `duo` and
the extension: a sidebar of projects and conversations, the three-way chat, an inspector for the plan, the changes as a
diff and the checks, Settings with global/project/session scopes, a first-run check of both CLIs (and in Settings, an
Update, Install and Doctor button on each CLI's card, which run the command for how it was installed once you confirm it),
and *Mở*: a link to a
file in the chat (or Open on a changed file of a run) opens it in a tab of the right-hand panel beside the chat, a
`.md` file formatted and any other text file in a code editor (Monaco) with the lines changed since Git HEAD (or since
the run started) marked, to edit in place and save on purpose; a link to a web page opens in your browser. Every link
drawn as one opens: in the chat, in a step's hand-off and in the plan or report (a click), and in a `.md` file in Mở
(⌘/Ctrl+click, or Open in its link bar). It runs the engine
on the Node inside Electron, so it needs no Node of its own; it does need Claude Code and Codex CLI installed and signed
in.
Build it from source (`npm ci`, then `npm ci --prefix apps/desktop`, then `npm --prefix apps/desktop run dev`). A pushed
`v*` tag builds its installers on all three systems and publishes them as a GitHub Release, which installed apps update
from. Packaging, updates, releasing, signing and what has been verified on which OS are in
[apps/desktop/README.md](apps/desktop/README.md).

## Working from several windows

`duo`, the VS Code extension and the desktop app can all be open on one workspace at the same time, and you can move
from one to another without quitting the first.

- **One piece of work at a time, held only while it runs.** A window takes the workspace (the lock in
  `.agentduo/runs/.lock`) and the conversation it works in (`.agentduo/runs/conversations/<id>/.lock`) when work starts,
  and gives them back as soon as it is over: an answer from the moment you send it until it is saved, a `/discuss` until
  its last turn, and a pipeline run from its start until it finishes or stops. A question to you or a permission prompt
  inside that work keeps them held, and so does a run waiting for your decision. *Decide later*, Esc or Stop end that
  wait: the run's state is saved and its agents stopped, then the workspace goes back. An idle window holds nothing,
  so you never need `/quit` to work elsewhere.
- **While another window works**, you can read, scroll, type and attach files here. A banner says which process works
  (and in which conversation). A message you send is not sent: the window says so, and gives the message back to the
  composer with its files, so you can send it again once that work is done. Nothing in the other window is interrupted.
  `duo "<task>"` and `duo resume` say the same and exit with code 1.
- **Going on with a conversation elsewhere.** The VS Code list, the desktop sidebar and `duo chat --list` show every
  conversation of the workspace, wherever it was started. Opening one continues it: what was said, the questions you
  answered, the recipient, and the agents' own sessions, so each agent goes on where it left off and is told only what
  it has not seen. Switching back and forth keeps each exchange once. A tab that stays open and idle follows what
  another window says in its conversation (within about two seconds), without touching what you are typing or the
  files waiting in its composer. Answers given in the terminal appear without their tool activity, which only the
  window that ran them shows.
- **From the terminal:** `duo chat --list` lists the saved conversations, newest first (one in use elsewhere is marked
  with its pid); `duo chat <id>` (or the start of an id, or `latest`) opens one. `duo` alone still opens a new
  conversation. An unknown id, or a conversation another window is working in, is refused with the reason.
- **Archiving and deleting.** Archive a conversation to take it out of the list, whole: the archive button on its row
  (the desktop sidebar, VS Code's Conversations view), or `duo chat --archive <id>`. The archive button beside **+**
  (desktop, VS Code) lists the archived ones: pick one to restore and open it, restore it, or delete it with its logs
  and attached files after a confirmation (`duo chat --list --archived`, `--restore <id>`, `--delete <id>`, which asks
  first or takes `--yes`). Runs keep their own copies of what they used. A conversation an agent works in, or that
  waits for you, is not archived or deleted until that is done. Working again in an archived conversation that is
  still open in a window brings it back to the list; a window still showing a deleted one sends nothing more in it
  (`/new` starts another) and never writes it back.
- **Runs** stopped or waiting for you can be resumed in any window. A run belongs to the conversation that started it:
  `/resume` there continues it (never another conversation's: it says so, and `/resume <run id>` continues that one),
  the desktop's *Resumable runs* opens its conversation and resumes it there (a run with none, from `duo run`, in a new
  one), and `duo resume` continues the latest.
- **Settings.** A setting saved to a file (`--save`, `--global`, the desktop's Settings) reaches every window before its
  next agent call or new work, with the usual timing (*next call* settings reach a run that is going, *next run* ones
  only new work). A setting changed without saving it stays in the window that changed it, and wins there over the
  files.
- **Limits.** Work that is running is never moved to another window: stop it where it runs. Two windows never work in
  one workspace at once (within one VS Code window or the desktop app, several tabs can still answer side by side, and
  run one pipeline at a time). A window that crashed or was killed leaves its locks behind; the next window to start
  work sees that their process is gone and takes them over.

## The workspace

`duo` works in the directory you call it from, or in `--dir PATH`:

- both agents run there;
- `.agentduo/` (config and runs) lives there;
- the diff sent to the verifier only contains changes inside it.

If an agent changes files outside the workspace (elsewhere in the same repository), agentduo warns on screen and in the report, with paths relative to the workspace (`../shared/x.ts`), but does not stop the run.

### Folders without a git repository

In a workspace inside a git repository, a run keeps its snapshots there, as unreferenced commits under
`refs/agentduo/<run-id>/` (your index, HEAD and branches are never touched). In a folder with no git repository, it
keeps them in a bare repository of its own, made for that run, and says so when it starts:

- where: `<data>/agentduo/repositories/<id>.git`, with `<data>` being `$XDG_DATA_HOME` or `~/.local/share` on Linux and
  macOS, `%LOCALAPPDATA%` (else `%APPDATA%`) on Windows. Nothing is created in your folder: no `.git`, no index. The run
  records the repository in its `state.json`, and checks it again (its place under that folder, and a marker naming the
  run and the workspace) each time it opens it, and before it goes on, that its snapshots are whole;
- what: every file of the workspace, as `git add` would take it: your `.gitignore` files (nested ones too) are followed,
  and the run's data, `.claude/settings.local.json` and every `.git` are left out. A nested repository's files are
  snapshotted as plain files (committed or not), so a change inside it is in the diff; that repository's own index,
  HEAD and `info/exclude` play no part and are left as they are;
- a resume, the report's diff stat, `/diff`, and Changes in the extension and the app read the run's own repository,
  also if the folder got a `git init` later; the run never switches to another repository. If that repository is gone,
  the run says so and waits: `--decision abort` still ends it;
- Codex starts outside a repository there, so its calls get the protocol flag `--skip-git-repo-check`;
- the verifier gets the diff in its prompt, and the whole diff is kept as `diff.r<round>.patch` in the run directory;
  the report shows the `git --git-dir … diff` that reads the snapshots from anywhere.

Limits: the home folder itself takes no pipeline run (open a project folder); neither does a folder that contains
agentduo's data folder. A large folder without a `.gitignore` (a `node_modules`, build output) is snapshotted whole,
which takes time and space; the run reuses its stat cache between snapshots. The repositories stay after the run so
its history can be read; delete `<data>/agentduo/repositories/<id>.git` yourself once you no longer need that run.
One pipeline runs at a time in a workspace.

## Permissions and scope

agentduo passes only the flags its protocol needs: streaming JSON, the output schema, and the prompt on stdin. None of them grants a permission.

**Claude's permission prompts come to you.** When Claude wants a tool that its settings do not allow, the run pauses and agentduo shows Claude's own prompt:

```
⚠ Claude (builder · implement) asks to use Bash
  Bash  npm test
❯ Allow once
  Always allow Bash(npm test:*)  saved by Claude to .claude/settings.local.json
  Deny
  Deny with a message…
```

- **Always allow** hands Claude back the rule it suggested, and Claude saves it in its own settings, as it does when you answer its prompt directly. That file is never part of a snapshot or of the diff the verifier sees.
- **Deny with a message** tells Claude what to do instead.
- The agent's timeouts stop while the prompt waits for you.
- In plain mode on a terminal, the same choices are a one-line question.
- Where nobody can answer (CI, the background, output piped elsewhere) Claude runs with `--permission-prompts none` and denies such calls itself. `claude.permission_prompts: deny` does that everywhere.

What each agent may do without asking is up to its own configuration:

- **Claude Code**: your settings (`~/.claude/settings.json`, `.claude/settings.json`). In non-interactive mode Claude can only use a tool that your settings allow:
  - `"permissions": { "defaultMode": "acceptEdits" }` allows edits, but not commands;
  - allow rules allow commands, for example `"permissions": { "allow": ["Bash(npm test:*)"] }`. Without gates the builder runs the project's checks itself, so allow those commands.

  Denied tool calls appear as `⊘ denied`, followed by a warning that names the tools.
- **Codex**: `~/.codex/config.toml` (for example `sandbox_mode`). `codex exec` is read-only unless configured otherwise. Codex implements when it is the builder (`agents.builder: codex`), and also when it takes over as the builder after a stalled fix loop ([Pipeline modes](#pipeline-modes)); for that it needs `sandbox_mode = "workspace-write"` or `codex.role_args.implementer: [--sandbox, workspace-write]`.
- **Per step, only for agentduo runs**, add flags in `.agentduo/config.yaml` (the steps: `planner`, `plan_reviewer`, `implementer`, `code_reviewer`):

```yaml
claude:
  role_args:
    implementer: [--permission-mode, acceptEdits]
codex:
  role_args:
    code_reviewer: [--sandbox, read-only]
```

agentduo reports what the agents did; it does not block it. Two kinds of change produce a warning:
- files changed during a planning, plan-check or review step;
- files changed outside the workspace.

Nothing is ever committed or pushed by agentduo: review the changes with `git diff` (or the report's command, in a
folder without a repository) and commit them yourself.

## Questions from the agents

When something only you know would change the scope or the result, an agent asks you before it goes on, with choices that carry a short description. It looks in the repository first and asks only what the repository cannot tell. A clear task goes straight to the plan: there is no separate requirements pass. What each backend can do differs:

| Where | What happens |
|---|---|
| **Claude, inside any turn** (chat, `/discuss`, any pipeline step it plays) | Claude's own `AskUserQuestion` tool opens a form: each question with its header, every option with its description, one choice or several, and a field for your own words. Nothing is chosen for you, and Submit stays off until every question has an answer. Claude goes on in the same turn with your answers. The agent's timeouts stop while it waits, and the waiting time does not count toward the run's minutes. If you put it off, the chat ends that answer; a pipeline step waits for your answer and runs again with it. There is no "always allow": an answer is information, not a permission. |
| **The builder while it plans** (a pipeline run, either CLI) | The builder may end a planning turn with a list of questions instead of a plan. agentduo shows them straight away, before any plan check or code, then runs the planning step again with your answers. A question is not a failed planning round: it adds no plan version and no stalled-planning signal, but every call is budgeted and counted as usual. The builder asks this way at most three times in a run. |
| **Codex in the chat or in `/discuss`** | No form. `codex exec` cannot ask in the middle of a turn, so Codex asks in plain text and you answer in your next message. |

In `/discuss`, only Claude's turns have the form; what you chose reaches Codex at the revision and the synthesis too.

**The form.** A question has one choice or several, and always a field for your own words: with a choice they are its
details (*Only CPU*, then "32 cores, 128 GB"), alone they are another answer. agentduo's own askers (the builder while it
plans, a team's PM, the research advisor) may also ask an open question, with no options, for what only you can write: a number,
a model, a path. The agent gets the label you chose and your words, never an option's description. Questions asked
together do not depend on one another: one that matters only for some answer ("if it runs here…") comes after it.

**Your answers.** They are saved with the run or the conversation as soon as they are given, shown again when you reopen it, and passed to the agents they concern (also in a continued session). An answer never widens the task, waives a gate or a review, raises a limit or accepts a finding. If an answer would change the scope already agreed, the agent says so and the run goes through `revise` and scope acceptance as before.

**When nobody can answer** (CI, the background, output piped elsewhere), Claude is not offered the question tool, and the questions of a planning turn are saved: the run stops with the reason `clarification_required` and exit code 2. Nothing is chosen for you.

```bash
duo status                      # prints the questions, their option ids, and an answers file template
duo resume                      # in a terminal: asks the saved questions again
duo resume --answers answers.json   # structured: the file names the request and each question's options
```

```json
{ "requestId": "clq-…", "answers": { "q1": { "options": ["q1o2"], "other": null }, "q2": { "options": [], "other": "only the API" } } }
```

`--answers` is refused if the file answers another request, names an option the question does not have, or leaves a question without an answer; the run then keeps waiting. `--note` is never read as an answer. Closing the app or the terminal ends the Claude call that was waiting on a question; agentduo never keeps a tool call alive. In the chat, that question is saved as interrupted and the turn is not restarted for you, but answers you had already given in a turn that then failed, was stopped or lost its process are kept in the conversation and still reach both agents. In a pipeline run, a Claude question that was put off (*Answer later*, a closed app, Esc, a killed process) is still yours to answer: the run stops with `clarification_required` (the same as for a planning turn's question), calls no agent, and no plain `resume` or `--decision` gets past it; you answer it in the terminal or with `--answers`, and only then does the step run again with the question and your answer in its prompt (the old tool call is not answered). A planning turn's pending question survives a restart and is asked again on `resume`.

**Settings.** `clarification.enabled` (default `true`; set it in the config file, or in Settings in the desktop app; it applies from the next agent call) turns the questions on or off. It is independent of `claude.permission_prompts`: with questions on and permission prompts `deny`, Claude still gets the form, while every other tool request is denied as before. agentduo adds no permission mode, rule or flag for it.

## Commands

| Command | What it does |
|---|---|
| `duo` | Open the [chat](#chat) (in a terminal), in a new conversation |
| `duo chat [id\|latest]`, `duo chat --list` | Continue a saved conversation, also one from VS Code or the desktop app (an id, the start of one, or `latest`); `--list` lists them ([Working from several windows](#working-from-several-windows)) |
| `duo chat --archive\|--restore\|--delete <id>`, `duo chat --list --archived` | Archive a conversation (it leaves the list, whole), bring one back, or delete one with its files (asks first, or `--yes`); list the archived ones |
| `duo "<task>"`, `duo run "<task>"` | Start a run (`--task-file F`; `--mode auto\|fast\|balanced\|deep`, which `duo` and `duo chat` also take for the chat's `/pipeline` runs; use `duo -- "-x …"` for a task that starts with `-`) |
| `duo team "<request>"` | Open the chat and hand the request to a [team](#team-mode): you talk to its PM |
| `duo research "<question>"` | Open the chat and hand the question to a [research team](#research-mode): you talk to its advisor |
| `duo resume [id]` | Continue the latest (or given) run with the config it started with (`--reload-config` to use today's); `--decision resume\|revise\|abort [--note "..."]` answers a pending decision; `--answers F` answers the agents' [questions](#questions-from-the-agents) |
| `duo status [id]`, `duo list` | Progress, history, the mode and its metrics, what the gates and `DONE` were verified on, and where the files are |
| `duo stats [--json]` | The workspace's pipeline runs by the [mode](#pipeline-modes) they ended in: agent calls and tokens per run, P50/P95 minutes of work of the runs that ended `DONE`, the first-pass rate (the first review approved), the runs that needed a fix round, decisions per run, the verified rate, and the cost per run that ended `DONE` (Codex reports no cost); `--json` prints the numbers |
| `duo doctor` | Check the CLIs and config without calling models |
| `duo init` | Create `.agentduo/config.yaml` and `.agentduo/.gitignore`, and offer `git init` (a run does not need it) |

Every command also takes `--dir PATH`, `--config PATH`, `--plain`, `-v/--verbose` and `--no-color`, before or after the command name. The UI switches to plain timestamped lines with `--plain`, in CI, when stdout is not a terminal, or when the process runs in the background (`duo … &`).

## When a run needs you

In a terminal, agentduo shows the reason and a menu: Resume, Revise (with a note), view the plan, the review, the plan feedback or the diff stat, Abort, or Decide later. Ctrl-C at the menu also means Decide later. In plain mode the run exits with code 2, and you answer with `duo resume --decision …`.

| Reason | What `resume` does |
|---|---|
| `max_planning_rounds` (the mode's plan versions are used up) | Implements the latest plan, recorded as accepted by you |
| `planning_stalled` (shown as *Implement latest plan*) | Implements the latest plan, recorded as accepted by you; `revise` with a note that settles the verifier's issues re-plans instead |
| `clarification_required` | Waits for your answers (the terminal asks them, or `--answers F`); a plain `resume` or `--decision resume` never goes past an unanswered question. `abort` ends the run. See [Questions from the agents](#questions-from-the-agents) |
| `plan_ready` (a deep run, or every run with `pipeline.plan_approval: always`) | Starts implementing |
| `fix_rounds` (the mode's fix rounds are used up and the review still blocks: not done) | Allows as many fix rounds again as the mode gives, and starts the first of them |
| `critical_finding`, `gates_failing`, an older run's `max_review_rounds` | Starts another fix round |
| `implementer_blocked`, `no_progress` | Re-runs the implementation round, but only with something new (see below) |
| `review_stalled` (shown as *Unblock and retry*) | Starts another fix round, but only with something new (see below) |
| `usage_limit` (a CLI's account reached its usage limit; nothing was retried) | Runs the step again. Resume once the limit has reset: the stop quotes the CLI's message, which says when |
| `agent_error`, `orchestrator_error` | Re-runs the failed step |
| `budget_exhausted` | Raises each limit the run reached by one more allowance, then runs the step it stopped before |
| `requirements_conflict` (shown as *Implement as planned*) | Implements the plan as it is, accepting the contradiction. `revise` with a note that settles it re-plans instead |
| `preexisting_failures` (shown as *Accept as pre-existing*) | Accepts them for this run. The run ends `DONE`, naming them, or the verifier reviews once more first if it had not approved |
| `verification_stale` (shown as *Verify again*) | Verifies the files as they are then: the gates run again, and the code is reviewed again if it changed. Stop whatever keeps changing them first; a gate that writes files should write ignored ones |
| `out_of_scope_critical` (shown as *Keep the scope*) | Leaves the critical problems outside the task's scope unfixed in this run, and goes on: the fix round for the task's own findings, `DONE` (naming them), or another review. `revise` with a note brings them into the scope instead |
| `scope_expansion` (shown as *Approve wider scope*) | Approves the suggestions outside the task that the revised plan adopted, and the verifier checks that plan. `revise` with a note re-plans instead, for example to keep to the task |

`revise` goes back to planning with your note (after `budget_exhausted` it raises the limits reached too). `abort` ends the run.

**A blocked builder needs something from you.** When the builder reports that it is blocked while implementing
(`implementer_blocked`: a missing credential, a file or service it needs, a question only you can answer), running it
again with what it already had would repeat the same call at the same cost. So `resume` (shown as *Unblock and retry*)
runs it again only when something it is given has changed since: a note (with the decision, or sent while the run
waits), the workspace's files, or the implementation step's settings (agentduo's, or its CLI's own settings files, such
as a rule in `.claude/settings.local.json`). With nothing new, nothing runs: the run keeps waiting with the reason
`no_progress` and says what it needs. If you fixed something agentduo cannot see (a credential, a service, a tool),
say so in a note. A note always lets it try again. When it reports the same blocker several times in a row, the decision says so,
and `revise` or `abort` may serve you better. A failed call (`agent_error`: a timeout, a crash, output it could not
use) is not a blocker: `resume` retries it as before.

**A review loop that does not converge stops.** agentduo tracks each review finding across reviews, even when the
verifier renumbers or rewords it. Matching is conservative: when unsure, it keeps two findings apart. A finding counts
as resolved only when a later review leaves it out; the builder saying "fixed" does not resolve it. A fix round
makes progress when one of these happens:

- the review resolves a blocking finding;
- a finding stops blocking;
- a required gate starts passing;
- a file of a blocking finding changes.

Repeated reports and reworded findings do not count. After two rounds in a row without progress, or one in which no
file changed at all, the loop has stalled. The first time, while fix rounds remain, the builder and the verifier switch
sides and the loop goes on ([Pipeline modes](#pipeline-modes)). A stall after the switch stops the run with
`review_stalled` instead of reviewing the same findings again. The stop lists each finding that keeps blocking, where
it was raised, and what the builder did. As with a blocker, `resume` runs another round only with something new.
`revise` re-plans and keeps your files. Nothing is waived: the findings stay open.

A verifier that raises a new critical or high finding on code that has not changed since its last review must say
why it did not raise it then (`late_reason`), or reuse the old finding's id.

When agentduo rejects an agent's answer (not JSON, not the schema, or failing the step's checks), the agent corrects
it in the same session: it is told only what to correct, at low effort when only the form was wrong (unless you set
the step's effort). An attempt in a fresh session (sessions turned off, or the old one lost) is told what to correct
and shown the rejected answer. If the same invalid answer comes back, the call stops.

The report and `duo status` show:

- findings that are new, still open, resolved or reopened;
- each review round's progress;
- the rejected answers.

The design is in
[docs/superpowers/specs/2026-11-03-agentduo-convergence-design.md](docs/superpowers/specs/2026-11-03-agentduo-convergence-design.md).

## Configuration

Settings are merged in this order, later sources winning: built-in defaults, then `~/.config/agentduo/config.yaml` (or `$XDG_CONFIG_HOME/agentduo/` or `%APPDATA%\agentduo\` on Windows), then `<workspace>/.agentduo/config.yaml` or `--config`. A misspelled key produces a warning. A value of the wrong type produces an error that names the file.

- **Mappings** are merged key by key, and `role_args`, `role_models` and `role_efforts` step by step.
- **Lists** (`args`, `gates`, `blocking_severities`) replace the earlier value. A workspace's `claude.args: [--strict-mcp-config]` therefore drops the flags your user config lists in `claude.args`, unless you list them too.

```yaml
agents: { builder: claude, verifier: codex }   # the builder plans and implements; the verifier checks the plan and reviews the code
pipeline:
  mode: auto            # auto | fast | balanced | deep: the mode new runs start with (auto: picked from the first plan)
  plan_approval: deep   # deep | always | never: when a run stops for your approval of the plan, before any code
  modes:                # each mode's plan versions and fix rounds before the run asks you
    fast: { plan_versions: 1, fix_rounds: 1 }
    balanced: { plan_versions: 2, fix_rounds: 2 }
    deep: { plan_versions: 3, fix_rounds: 3 }
clarification: { enabled: true }   # agents may ask you questions with choices; independent of claude.permission_prompts
display: { usage_summary: false }  # true: a line of what each CLI used when a run, a /discuss or a team or research stretch ends
limits: { max_planning_rounds: 4, max_discussion_rounds: 3, agent_timeout_sec: 1800, agent_idle_timeout_sec: 900 }   # max_planning_rounds: team mode's
gates:                       # optional
  - name: tests
    command: "npm test"
    required: true
codex:  { model: null, args: [], role_args: {}, role_models: {}, role_efforts: {} }          # args: [--ephemeral] starts every call afresh
claude: { model: null, max_budget_usd: null, permission_prompts: ask, args: [], role_args: {}, role_models: {}, role_efforts: {} }   # or [--no-session-persistence]
```

`agent_idle_timeout_sec` stops an agent that prints nothing for that long; set it to 0 to turn the check off.

`agents` and `pipeline` apply to the runs started after a change: a run keeps its mode, its builder and its verifier,
and its round limits move only with its mode and your decisions. A pipeline run's plan versions come from its mode;
`limits.max_planning_rounds` bounds a team's planning only.

An older config is read with a warning that names the file:

| Older key | Read as |
|---|---|
| `agents.implementer` | `agents.builder` |
| `agents.code_reviewer` | `agents.verifier` |
| `agents.planner`, `agents.plan_reviewer` | ignored |
| `pipeline.profile` | `pipeline.mode` (lightweight as fast, standard as balanced, thorough as deep) |
| `safety.pause_before_implement: true` | `pipeline.plan_approval: always` |
| `quality_gates.require_plan_approval`, `limits.max_review_rounds` | ignored |

Saving one of the new keys in the desktop's Settings removes the older key it replaces from that file, and so does
resetting it, so no file keeps both.

Every line that shows tokens names the CLI that spent them: a step's `Codex 33k tok` or `Claude 21k tok ($0.17)`, and
each total (the progress line, a discussion, the composer's session, a research job, `/status`) split as
`Claude 700k tok ($1.20) · Codex 300k tok`. Codex reports no cost, so its part has none. With
`display.usage_summary: true` (Settings → General → Token usage, saved for all projects), a pipeline run that finishes
or stops, a `/discuss` that ends, and a team or research run that stops add one line of what each CLI used, with its
calls: `This run used: Claude 700k tok ($1.20), 14 calls · Codex 300k tok, 9 calls`. A team or research run says what
that stretch used, and the run's whole so far once an earlier stretch counted.

### A model and effort per step

The builder plays two steps, `planner` (planning) and `implementer` (implementation); the verifier plays
`plan_reviewer` (the plan check, and in deep mode its own plan) and `code_reviewer` (the review). Each step can run
with its own model and effort, set on the CLI that plays it:

```yaml
claude:
  model: sonnet                                    # every Claude call
  role_models: { planner: opus }                   # the builder plans on Opus
  role_efforts: { planner: high, implementer: medium }
codex:
  role_efforts: { plan_reviewer: high, code_reviewer: medium }   # Codex's model_reasoning_effort
```

- A step without a value of its own (absent, or `null`) uses the CLI's `model`, and the effort in its `args`, else
  the effort the run's [mode](#pipeline-modes) gives the step. A workspace's `null` hides a value from your user
  config.
- The values belong to the CLI: if Codex is the builder instead (or becomes it after a switch),
  `claude.role_models.planner` stays saved but is not used, and `codex.role_models.planner` applies.
- A `--model`, `--effort` (Claude) or `-c model_reasoning_effort=…` (Codex) in the step's `role_args` still comes last
  and wins.
- They apply from a running pipeline's next call, as `model` does. Chat turns and `/discuss` keep the CLI's model
  and effort.
- `/config` lists the steps that have their own. In the desktop app, Settings → Configuration → Workflow roles has
  "Pipeline mode", "Plan approval", a "Rounds per mode" card ("Fast: plan versions", "Fast: fix rounds"…), and under
  "Builder and verifier" a card for each side: its CLI, then its steps' model and effort ("Planning: model",
  "Plan check: effort"…).

### Budget per run

Round limits bound each loop; a budget bounds a whole pipeline run, across all its phases, rounds and retries. Each
limit is off unless you set it:

```yaml
limits:
  max_run_tokens: 2000000      # tokens of every agent call
  max_run_cost_usd: 10         # the cost the CLIs report
  max_run_agent_calls: 40      # agent CLI calls, retries included
  max_run_minutes: 90          # time spent working, not waiting for you
```

- The screen shows the budget at each step (`budget 1.2M/2M tok · 31/40 calls`), as do `duo status` and the report.
  A warning comes once a limit is 80% used.
- When a limit is reached, the run starts no further step or agent call and waits for you, with the reason
  `budget_exhausted`. Everything is kept: plans, reviews, your files, the report. `resume` allows one more allowance
  of each limit reached (as much again as the config sets) and goes on where the run stopped. A run in CI exits with
  code 2 until you run `duo resume --decision resume`.
- **Hard and best-effort limits.** `max_run_agent_calls` is exact: no call starts past it. No step or call starts past
  `max_run_minutes`, but a call already running finishes (up to `agent_timeout_sec`). Tokens are known only when a
  call ends, so the call that crosses `max_run_tokens` finishes past it.
- **Cost.** Only Claude reports a cost. Codex reports none, and its cost is never counted as zero: the run counts its
  calls as unpriced, and shows the cost as a lower bound (`$1.20+/$10.00 (3 calls unpriced)`). Bound Codex with
  tokens or calls. Each Claude call is capped by Claude itself at what the run has left (`--max-budget-usd`, or
  `claude.max_budget_usd` if that is lower), so Claude's part of the cost stops close to the limit.
- A run keeps the budget it started with. A run started without a budget takes one from the config it next runs with
  (`duo resume --reload-config`).

## Run files

Everything about a run lives in `.agentduo/runs/<run-id>/`:

- `state.json`: makes the run resumable; it also keeps the run's mode, the sessions' ids (one for the builder, one for the verifier), the agents' notes about the repository, and the run's budget and usage;
- `config.json`: the config the run started with;
- `report.md`: timeline, gates, diff stat, unresolved issues, warnings, usage (tokens, reported cost, unpriced calls, agent calls, minutes), the budget, and the mode with its metrics;
- `metrics.json`: the run's mode (as chosen, and each rise), whether the agents switched, the calls that went on after a stop, the first review's verdict, fix rounds, agent calls, tokens and cost by step, rounds, steps, decisions, minutes and outcome: what `duo stats` compares;
- `verification.json`: what `DONE` rests on (the final code's snapshot, each gate's outcome, the approving review, or the gates when a fast run needed none);
- the plans (in deep mode also the verifier's own, `proposal.md`), the plan checks, and every agent's JSON (with task id, round, timestamp, git SHA and plan version);
- `clarification.<n>.json`: each question the builder asked while planning and your answers, as asked and answered (`state.json` keeps the same ledger);
- `diff.r<round>.patch`: the whole diff each code review was given;
- `logs/`: the prompt, the command line, the raw event stream and stderr of every CLI call.

The runs directory carries its own `.gitignore`, so run data stays out of `git status` and out of commits, even without `duo init`.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | done |
| 1 | config or environment error |
| 2 | waiting for your decision |
| 3 | aborted |
| 130 | stopped (resumable) |

## Troubleshooting

- **Tool calls are denied.** In a terminal, Claude asks you first (see [Permissions and scope](#permissions-and-scope)). Unattended runs need the permission in advance; the warning names the denied tools.
  - Edits (`Edit`, `Write`): set `permissions.defaultMode` to `"acceptEdits"` in your Claude Code settings, or add `claude.role_args.implementer: [--permission-mode, acceptEdits]`.
  - Commands (`Bash`): add allow rules such as `"Bash(npm test:*)"`.
  - When Codex implements (as the builder, or after the agents switched), see **Codex** under [Permissions and scope](#permissions-and-scope).
- **A config change has no effect on `duo resume`.** A run keeps the config it started with. Use `duo resume --reload-config` to apply your `config.yaml` changes. Changes to Claude Code or Codex settings apply without it.
- **"another agentduo is working in this workspace (pid N)"**: another window (`duo`, VS Code, the desktop app) runs
  something there now, or waits for your answer or decision in it. Answer or stop it there, or wait; then send again (the
  extension and the desktop give your message back for that). A lock left by a process that is gone is taken over by
  itself; `ps -p N` tells whether that process still runs.
- **A task that starts with `-`** is read as an option. Put `--` before it: `duo -- "-x is broken"`.
- **"Git is not installed"** when a run starts: install git (the chat and `/discuss` work without it). **"cannot use its
  snapshot repository"** or **"the snapshots of run … are damaged"** on resume: the run's own repository was moved or
  deleted, or files were deleted from it (see [Folders without a git repository](#folders-without-a-git-repository));
  abort the run and start a new one.
- **The terminal behaves oddly after agentduo was killed with `kill -9`.** Run `reset`. A SIGKILL gives no process a chance to restore the terminal.
- **Costs.** `claude.args: [--strict-mcp-config]` skips loading your MCP servers for agentduo runs, which makes each call noticeably cheaper. `claude.max_budget_usd` caps the cost of each call. Continued sessions save the most: keep `--no-session-persistence` and `--ephemeral` out of your args.
- **Every step starts afresh** (no `--resume` or `resume` in `logs/*.cmd.json`). Your `args` or `role_args` list `--no-session-persistence` (Claude) or `--ephemeral` (Codex), or the run started with a config that did; `duo resume --reload-config` picks up a change. A retry that says "the earlier session could not be continued" means the CLI no longer had the session, and the step went on in a fresh one.
- **Windows** is experimental (CI runs the tests on it too).

## Development

The repository is an npm workspace:

| Folder | What it is |
| --- | --- |
| `apps/cli` | `duo`, published to npm as `agentduo` |
| `apps/vscode` | the VS Code extension |
| `apps/desktop` | the desktop app (its own lockfile, outside the workspace) |
| `packages/engine` | the engine every app runs: pipeline, agents, chat, config (`@agentduo/engine`) |
| `packages/host` | what the extension and the desktop app share: the worker, its protocol and the view state (`@agentduo/host`) |
| `packages/webview` | the chat's page, drawn by the extension's webviews and the desktop window (`@agentduo/webview`) |
| `website` | the website |

```bash
npm install
npm test             # unit + end-to-end (fake agents) + UI tests, every package
npm run typecheck    # every package
npm run test:pack    # build, pack, install into a temp prefix, run the binaries
npm run demo:ui      # watch the live UI with scripted fake agents (free)
npm run smoke:real   # REAL agents on a demo repo — costs money

npm run typecheck:vscode   # the VS Code extension (F5 in VS Code runs it in a development host)
npm run build:vscode       # apps/vscode/dist (host, webview) and runtime/ (engine worker + schemas)
npm run test:vscode        # smoke test in a downloaded VS Code; on Linux run it under xvfb-run
npm run package:vscode     # apps/vscode/agentduo-vscode-<version>.vsix (local, not published)
npm run test:pack:vscode   # package, check the VSIX contents, run its worker outside the checkout

npm version patch          # bump every package's version, commit and tag (publishes nothing)
npm publish -w agentduo    # publish the CLI (its README is this one, copied in by prepack)
```

The extension's design notes are in `docs/superpowers/specs/2026-10-28-agentduo-vscode-design.md`.

## License

MIT
