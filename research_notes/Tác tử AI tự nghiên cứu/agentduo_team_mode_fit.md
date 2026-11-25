# agentduo team mode: how it works today, and its fit for a "team research" mode

All paths are relative to the repository root `/Users/thinhhaitrieu/Documents/MultiAgent`. Line numbers are those of the working tree on 2026-11-20 (branch `feat/open-markdown`, with uncommitted changes elsewhere). This is a local code study: every citation is a file of the repository, not a web page.

## 1. Roles, configuration, scheduling, and what each team turn consumes and produces

### Takeaway
Team mode has four hard-wired role *kinds* (`pm`, `lead`, `worker`, `checker`); every user-named role (`dev`, `qa`, `designer`…) must map to one of them, and the flow (who plans, who reviews, who checks) is keyed on the kind, never on the role name. Work is scheduled by a pure function, `boardJobs`, over a task state machine; each member turn has its own OpenAI-strict schema (`team_pm`, `team_plan`, `team_work`, `team_tests`, `team_review`, `team_check`, `team_triage`, `team_answer`).

### Cited Findings

**Role kinds and members**
- `RoleKind = "pm" | "lead" | "worker" | "checker"`. The doc comment says: pm talks with the user (exactly one); lead plans, reviews, triages and merges (exactly one); worker takes tasks; checker writes and runs tests. — [packages/engine/src/team/config.ts:7-12](packages/engine/src/team/config.ts)
- A role is `{ kind, description? }`; `description` is one line of at most 300 characters, shown in every prompt's roster so the techlead assigns work by role. — [config.ts:27-34](packages/engine/src/team/config.ts), [config.ts:148-149](packages/engine/src/team/config.ts), [prompts.ts:159-166 `roster`](packages/engine/src/team/prompts.ts)
- A member entry is `{ role, level, cli: "codex"|"claude", count?, name?, group?, model?, effort?, args? }`. — [config.ts:36-55](packages/engine/src/team/config.ts)
- `TeamConfig` keys: `id`, `levels`, `roles`, `members`, `max_parallel`, `limits.{max_review_rounds, max_task_attempts}`, `worktree.{setup, link}`. — [config.ts:57-80](packages/engine/src/team/config.ts)
- Defaults (`TEAM_DEFAULTS`): levels `junior` (can_review false, Claude sonnet/low, Codex low), `mid` (false, sonnet/medium), `senior` (true, opus/high); roles `pm: pm`, `techlead: lead`, `dev: worker`, `qa: checker`; members: pm (senior, codex), techlead (senior, codex), dev (senior, claude), dev (mid, claude), qa (mid, claude); `max_parallel: 3`; limits 3/3; worktree setup/link empty. — [config.ts:85-108](packages/engine/src/team/config.ts)
- Names: a PM or techlead is named after its role (and group: `techlead-frontend`), other members numbered per role and group (`dev-1`, `dev-frontend-1`). — [config.ts:151-174](packages/engine/src/team/config.ts)
- Validation: exactly one head PM (kind pm in no group); without groups exactly one lead and at least one worker and one checker; with groups every member but the head PM is in a group, each group has exactly one lead, at most one PM, at least one worker and one checker. Errors are config errors; no team starts. — [config.ts:354-380](packages/engine/src/team/config.ts); design: [docs/superpowers/specs/2026-11-12-agentduo-team-design.md:180-181](docs/superpowers/specs/2026-11-12-agentduo-team-design.md)
- Groups: `teamGroups` is the single source of who leads what; a team without groups is one group named `null`; `headPm` is the PM in no group. — [config.ts:215-240](packages/engine/src/team/config.ts); AGENTS.md "Team mode" bullet.
- Levels rank by their order in `team.levels` (lowest first); `can_review` decides who reviews whom; a member's model/effort override its level's. — [config.ts:63-64, 196-213](packages/engine/src/team/config.ts)
- `team:` is a layered config key (defaults → user config → project); `team.levels` and `team.roles` are open mappings; `team.roles` entries can be dropped with `null` (`DROPPABLE`). — [packages/engine/src/config/config.ts:84-85, 123, 129-134](packages/engine/src/config/config.ts)

**Identity files**
- Each member's identity is three whole texts: `roles/<role>/IDENTITY.md`, `levels/<level>/IDENTITY.md`, `agents/<name>/AGENT.md`; each is the project's file (`.agentduo/team/…`), else the user config's (`<user config dir>/team/…`), else agentduo's built-in text. — [packages/engine/src/team/identity.ts:1-3, 35-42, 62-70](packages/engine/src/team/identity.ts)
- Built-in identities exist for roles `pm`, `techlead`, `dev`, `qa`, for each kind (a user role without a file gets its kind's text: `WORKER`, `CHECKER`…), and for levels `junior`, `mid`, `senior`. The texts are software-specific ("Follow the repository's conventions… run the tests", "Write tests from the acceptance criteria… Never change the product code"). — [packages/engine/src/team/defaults.ts:6-84](packages/engine/src/team/defaults.ts)
- The run keeps the identities it started with in `identities.json`. — [packages/engine/src/team/team.ts:417-427](packages/engine/src/team/team.ts)
- The design doc's summary (lines 29-31) still says user files are "appended, or replace the default with `replace: true`", but its later amendment and the code say each file is the whole text. — [design doc:29-31 vs 186-191](docs/superpowers/specs/2026-11-12-agentduo-team-design.md); [identity.ts:44-60](packages/engine/src/team/identity.ts)

**Scheduling**
- Job kinds: `pm`, `plan`, `work`, `tests`, `review`, `check`, `triage`, `answer`, `resolve`, `gates`, `merge`, `integration_check`, `integration_triage`, `resolve_apply`, `area_pm`. `gates` and `merge` are agentduo's own (no agent) and do not count against `max_parallel`. — [packages/engine/src/team/board.ts:7-25, 44-45](packages/engine/src/team/board.ts)
- `boardJobs` (pure) returns the jobs that can start, most urgent first: in EXECUTION the techlead's `triage`/`answer`/`resolve`, then `review` (reviewer from `chooseReviewer`), `check` per tester and `gates` on a candidate, `merge`, `work` for ready tasks, `tests` for unwritten tests; in INTEGRATION `integration_check` per tester plus `gates`; `integration_triage` per failing group; in APPLY `resolve_apply`. One merge and one gates run at a time; one job per member; held work skipped. — [board.ts:198-261](packages/engine/src/team/board.ts)
- Reviewer choice: a member whose level cannot review is reviewed by a worker who can (same group first, then same role, then highest level, never the author); a member who can review is reviewed by the group's techlead. — [board.ts:62-77](packages/engine/src/team/board.ts)
- `TeamRun.schedule` adds the PM's turn (`pmOccasion`), group PMs' turns (`area_pm`), plan turns, then the board's jobs; PM turns do not count against `max_parallel`; a job that failed twice is not restarted. — [team.ts:978-1009](packages/engine/src/team/team.ts)
- A job that fails twice escalates `agent_error`; a PM that fails twice stops the team. — [team.ts:1011-1051](packages/engine/src/team/team.ts)
- The design doc's file table lists a `scheduler.ts`, but no such file exists; the loop lives in `team.ts` (`run`, `advance`, `schedule`). — [design doc:310](docs/superpowers/specs/2026-11-12-agentduo-team-design.md); `ls packages/engine/src/team/` shows board, config, defaults, identity, model, prompts, rule-governance, rules, state, team, worktrees.

**Task statuses and phases**
- `TeamPhase = INTAKE | PLANNING | EXECUTION | INTEGRATION | ACCEPTANCE | APPLY | DONE | ABORTED`; `TaskStatus = pending | coding | blocked | review | testing | triage | merging | resolving | escalated | merged | cancelled`. — [packages/engine/src/team/model.ts:5-13](packages/engine/src/team/model.ts)

**Schemas: what each turn produces** (all in `packages/engine/schemas/`, registered in `SCHEMA_NAMES`, [packages/engine/src/agents/schema.ts:6-11](packages/engine/src/agents/schema.ts))
- `team_pm` (title "The PM's turn"): `{ message, action }`, where `action.kind` is one of `none`, `questions` (up to 4 questions, options with label/description), `brief` (`title, goal, scope[], out_of_scope[], constraints[], criteria[{id, criterion}], notes`), `plan_review` (`approve, issues[{id, issue, group}], summary`), `lead_note` (`note, group`), `team_answer` (`question_id, answer`), `escalate` (`question_id, question`), `areas` (`[{group, area, criteria}]`), `change_request` (a new brief), `acceptance` (`criteria[{id, status: met|partly|not_met, evidence}], summary`), `rule_lesson` (`lessons[{incident_id, rule|null, rationale}]`), `exception_proposal`, `exception_decline`, `rule_question`. — [team_pm.schema.json](packages/engine/schemas/team_pm.schema.json) (inspected with jq); typed in [team.ts:73-96](packages/engine/src/team/team.ts)
- Which PM actions are allowed depends on occasion and phase (`pmActions`): e.g. INTAKE `none|questions|brief`; EXECUTION/INTEGRATION `none|questions|lead_note|change_request|team_answer`; ACCEPTANCE adds `acceptance`. — [prompts.ts:102-137](packages/engine/src/team/prompts.ts)
- `team_plan`: `summary, tasks[{id, title, description, assignee, testers[], area[], depends_on[], criteria[], test_focus}], risks[], report, governance`. — [team_plan.schema.json](packages/engine/schemas/team_plan.schema.json)
- `team_work`: `status: done|blocked, summary, files_changed[], question|null, notes[], governance`. — [team_work.schema.json](packages/engine/schemas/team_work.schema.json)
- `team_tests`: `summary, test_files[], cases[{id, criterion|null, description}], how_to_run|null, governance`. — [team_tests.schema.json](packages/engine/schemas/team_tests.schema.json)
- `team_review`: `verdict: approve|changes, summary, findings[{id, severity: critical|high|medium|low, file|null, line|null, title, detail, criteria[], origin: in_scope|out_of_scope}], governance`. — [team_review.schema.json](packages/engine/schemas/team_review.schema.json)
- `team_check`: `verdict: pass|fail, summary, results[{case, status: pass|fail|skipped, detail}], failures[{id, title, detail, reproduction, expected, actual, criteria[], suspect: code|test|plan}], added_tests[], governance`. — [team_check.schema.json](packages/engine/schemas/team_check.schema.json)
- `team_triage`: `action: retry|reassign|fix_tests|add_tasks|escalate, assignee|null, guidance, question|null, tasks[] (plan tasks), report, governance`. — [team_triage.schema.json](packages/engine/schemas/team_triage.schema.json)
- `team_answer`: `answer|null, escalate|null, report|null, governance`. — [team_answer.schema.json](packages/engine/schemas/team_answer.schema.json)
- Every member schema carries `governance: { issues[{kind: disagreement|deviation, summary, rule_ids}], exception: {rule_ids, reason, alternative}|null }`. — [team_work.schema.json `governance`](packages/engine/schemas/team_work.schema.json); design doc:275
- What each turn consumes (its prompt builder): `planPrompt` (brief, previous plan, feedback, existing tasks, group area), `workPrompt` (task, other tasks in flight, answer, review findings, guidance, why the last attempt failed), `testsPrompt` (task and criteria, not the code), `reviewPrompt` (task, assignee's report, the git diff or the diff since the last reviewed commit), `checkPrompt` (task, the tester's tests, the candidate checked out), `triagePrompt` (what went wrong, last 12 history entries), `answerPrompt`, `resolvePrompt` (conflict files with markers), `integrationCheckPrompt`, `integrationTriagePrompt`, `areaPmPrompt`, `pmPrompt`. — [prompts.ts:402-697](packages/engine/src/team/prompts.ts)
- agentduo checks a plan's structure before accepting it (`planProblems`): ids, assignee is a worker, at least one tester who is a checker, criteria exist in the brief, no dependency cycle, every required criterion served. — [board.ts:98-142](packages/engine/src/team/board.ts)

### Inferences
- A research team's roles (literature scout, gap analyst, experimenter, statistician/verifier, writer, reviewer) could be declared today as user roles with descriptions, but each must be one of the four kinds. A "writer" or "experimenter" would be `worker`, a "replicator/verifier" `checker`, a "PI" `lead`, the user-facing "advisor" `pm`. The kind fixes behaviour (e.g. every task must have a checker tester), so distinct research behaviours (a reviewer who does not write tests, a scout who only reads) cannot be expressed by role names alone.
- The schemas are where code assumptions are densest: `files_changed`, `test_files`, `how_to_run`, `file/line` findings, `suspect: code|test|plan`, `fix_tests`. A research mode would need its own `research_*` schemas rather than reuse of `team_work`/`team_check` as-is.

### Gaps
- I did not trace the remaining PM-action handling in `pmTurn` line by line (team.ts:1768-1865) beyond its setup; the action semantics above come from the schema, `pmActions` and `pmTask` texts.

## 2. Lifecycle of a team run

### Takeaway
A run goes INTAKE (PM writes a brief, user approves) → PLANNING (base snapshot, techlead plans, PM checks, user approves) → EXECUTION (per-task code+tests in parallel worktrees, review, candidate merge, checks/gates, triage, merge to integration branch) → INTEGRATION (whole-result checks; a pass sets `verifiedTree`) → ACCEPTANCE (PM reports per criterion, user accepts) → APPLY (writes only the verified tree into the workspace, with a backup ref for `duo team undo`) → DONE. Every user decision is a `source: "team"` request through the `ClarificationDecider`; incidents feed an append-only RULES.md.

### Cited Findings

**Flow and approvals**
- The design's flow diagram and phase descriptions (INTAKE, PLANNING, EXECUTION steps 1-5, INTEGRATION, ACCEPTANCE, APPLY). — [design doc:33-79](docs/superpowers/specs/2026-11-12-agentduo-team-design.md)
- Three approvals plus one conflict choice: `Approval.kind = "brief" | "plan" | "acceptance" | "apply_conflict"`. — [packages/engine/src/team/state.ts:214-218](packages/engine/src/team/state.ts)
- An approval is a `ClarificationRequest` with `source: "team"`, `teamRunId`, `member` = head PM, opened in the ledger (`ledgerOpen`), sent through `decider.askClarification`; `defer` or a failure leaves it deferred; the answer is `optionIds` (`approve` / `change`) plus `otherText`. — [team.ts:707-713, 753-781, 793-854](packages/engine/src/team/team.ts)
- Approving the brief moves to PLANNING; asking for changes marks the brief `declined` and records the user's words as an incident (`userChanges`). Approving the plan creates the tasks (`newTask`) and moves to EXECUTION; approving acceptance moves to APPLY. — [team.ts:810-854, 864-886](packages/engine/src/team/team.ts)
- Without a decider the run returns `waiting` when it needs the user. — [team.ts:310-322](packages/engine/src/team/team.ts); `TeamRunOptions.decider` doc: [team.ts:49-64](packages/engine/src/team/team.ts)

**Deterministic steps (`advance`)**
- PLANNING: the base snapshot is taken first (`tg.createBase`), then the plan is asked for approval once the PM presented that plan set. — [team.ts:463-473](packages/engine/src/team/team.ts)
- Before the base exists, the PM's turns run in the workspace itself; after it, in the PM's own worktree at the integration head. — [team.ts:1783-1787](packages/engine/src/team/team.ts)
- EXECUTION: a task in `testing` with all tests written gets a candidate (code and tests merged with `merge-tree`); once every check (each tester's, plus `gates` when gates are configured) is in, `judge` merges it or sends it to triage; when all tasks are merged/cancelled the run moves to INTEGRATION. — [team.ts:483-505, 558-598](packages/engine/src/team/team.ts); `checksComplete`: [board.ts:189-193](packages/engine/src/team/board.ts)
- No-progress detection on a task: failures are keyed by `suspect:normalized title` (`failureKey`), `madeProgress` is true when some previous failure is gone; two stalls escalate `review_stalled`. — [board.ts:82-94](packages/engine/src/team/board.ts), [team.ts:576-598](packages/engine/src/team/team.ts)
- Review blocks only on findings with `origin: in_scope` and a severity in `quality_gates.blocking_severities` (pipeline config reused); out-of-scope is a suggestion; at `max_review_rounds` the task goes to triage. — [board.ts:79-80](packages/engine/src/team/board.ts), [team.ts:2352-2400](packages/engine/src/team/team.ts)
- INTEGRATION: when every tester (and gates) checked the integration head and all pass, `verifiedTree` = that commit's tree and the phase becomes ACCEPTANCE (or APPLY if already accepted); a failure records an incident and goes to `integration_triage` for the failing groups, or escalates `integration_limit` after more than `max_task_attempts` rounds (the integration round limit reuses the task-attempt limit). — [team.ts:507-538](packages/engine/src/team/team.ts)
- `verifiedTree` is documented as "the tree the last whole check passed on: the only tree written into the workspace". — [state.ts:288-289](packages/engine/src/team/state.ts)
- APPLY: `planApply` 3-way merges with the workspace's current state if it changed; a merged tree different from `verifiedTree` goes back to INTEGRATION to be checked; otherwise `tg.write` writes the changed/added/deleted files, records an `applied` ref, sets the summary ("nothing committed… `duo team undo`") and DONE. — [team.ts:676-705](packages/engine/src/team/team.ts)
- `undoTeam` restores the folder from the backup ref and refuses when the folder changed since. — [team.ts:2556-2575](packages/engine/src/team/team.ts)

**Member turns**
- `workTurn`: checkout of the member's worktree at `t.code ?? t.base`, `team_work` call, snapshot of the worktree into `refs/agentduo/team/<run>/task/<task>/<member>`; `blocked` stores a question for the techlead, `done` moves to review. — [team.ts:2297-2330](packages/engine/src/team/team.ts)
- `testsTurn`: tester writes tests in its own worktree from the task base without the code. — [team.ts:2332-2350](packages/engine/src/team/team.ts); prompt: "the code is not there yet, so your tests may fail for now… Never change the product code" — [prompts.ts:549-561](packages/engine/src/team/prompts.ts)
- `checkTurn`: runs on the candidate; tests the checker adds while checking are snapshotted and merged with the task. — [team.ts:2415-2432](packages/engine/src/team/team.ts)
- `gatesRun`: runs the configured `gates` (shell commands, exit code 0 = pass) in a `_gates` worktree on the candidate or integration head; required gate failures become `CheckFailure`s with `suspect: "code"`. — [team.ts:2452-2484](packages/engine/src/team/team.ts), [packages/engine/src/quality/gates.ts:25-56](packages/engine/src/quality/gates.ts)
- `mergeTask`: merges the candidate (plus checkers' added tests) into the integration branch; a conflict sets `resolving` for the techlead. — [team.ts:2486-2507](packages/engine/src/team/team.ts)
- `planTurn`: the techlead plans in its worktree; planning rounds are bounded by the pipeline's `limits.max_planning_rounds`, else an escalation `planning`. — [team.ts:2089-2127](packages/engine/src/team/team.ts)

**Escalations and the chain of questions**
- `Escalation.reason`: `question | planning | task_limit | review_stalled | integration_limit | merge_conflict | agent_error | rule_exception`; stable ids `T1-E1` / `E1`; routed to the group's PM if it has one, else the head PM. — [state.ts:220-241](packages/engine/src/team/state.ts), [team.ts:600-617](packages/engine/src/team/team.ts)
- Members can never ask the user: the runner refuses a member's `AskUserQuestion` with `MEMBER_QUESTIONS` ("put your question in your result… it goes to the techlead"). — [packages/engine/src/agents/runner.ts:236, 296-302, 352](packages/engine/src/agents/runner.ts)
- Reports reach the PM at most once per `REPORT_INTERVAL_MS` (60 s). — [team.ts:65-66, 941-952](packages/engine/src/team/team.ts)

**Sessions and prompts**
- `sessionKey`: `<member>@<task>`, `<member>@<task>:review` for a worker's review, or the member's name for turns of no task. — [state.ts:204-212](packages/engine/src/team/state.ts)
- `MemberSession` keeps `backend, id, files, notes, seen` (digest per kept part) and `compacted`. — [state.ts:180-202](packages/engine/src/team/state.ts)
- A prompt is a list of parts: plain strings (always sent), kept parts `{key, text, digest?, delta?}` and lists `{key, items, heading, changed, unchanged?, empty?}`; `render` sends a continued session only what changed. — [prompts.ts:37-87](packages/engine/src/team/prompts.ts)
- `frame` gives every prompt: header `[orchestrator-role: team_<kind>]` + `[agentduo-member: <name>]`, the intro or the "continues your session" line, the identity, the roster, the brief, `rulesPart`, `exceptionsSection`, and member governance guidance. — [prompts.ts:139-146, 217-231](packages/engine/src/team/prompts.ts)
- `TeamRun.call` builds full and continued prompts, reads RULES.md once per call, passes the member's model/effort/args (Claude members also get the implementer's permission mode), the `CallBudget`, and the user's attachments; it records usage per member, the session and its `seen` view, governance issues and exception holds. — [team.ts:1072-1182](packages/engine/src/team/team.ts) (key lines 1082, 1108, 1128, 1141, 1147, 1173, 1175)

**Rules and incidents**
- RULES.md lives at `<data root>/team-rules/<workspaceKey>/<team id>/RULES.md`, append-only, rule blocks marked `<!-- agentduo-rule id=R<n> op=<opId> at=… -->`; header: "What this team learned from disagreements and mistakes it has settled…". — [packages/engine/src/team/rules.ts:40-64](packages/engine/src/team/rules.ts); design doc:260-289
- Incident sources: `member_report`, `escalation`, `review`, `check`, `user_message`; kinds `disagreement | deviation`; statuses `reported → resolved → recording → recorded | no_lesson`. — [packages/engine/src/team/rule-governance.ts:174-229](packages/engine/src/team/rule-governance.ts)
- `settledBy` resolves incidents on deterministic signals: review approved, task merged/cancelled, a later plan approved, the whole result passes, the user accepted. — [team.ts:1235-1264](packages/engine/src/team/team.ts)
- Exceptions are granted only by the user's exact `approve` answer to the request that showed them; scope units are `planning | integration | apply | acceptance` (plus tasks). — [rule-governance.ts:1-11, 33-66](packages/engine/src/team/rule-governance.ts)

**Storage and events**
- A run lives in `<runs>/teams/<id>/` (`state.json`, `config.json`, `identities.json`, `logs/`, `attachments/`). — [state.ts:374-444](packages/engine/src/team/state.ts); design doc:322-323
- Events: `team.started`, `team.phase`, `team.member`, `team.task`, `team.message`, `team.document` (brief/plan/acceptance), `team.finished`, `team.activity`, `team.usage`, `team.model`, `team.retry`. — [packages/engine/src/events.ts:195-208](packages/engine/src/events.ts)

### Inferences
- The lifecycle is a fixed linear contract with one loop back (scope change → brief v2). Research work is iterative by nature (a literature pass changes the question; an experiment result changes the plan). In today's flow every such pivot outside the brief's scope is a `change_request` that needs a new brief approval by the user, which could be acceptable for big pivots but heavy for routine ones.
- The "tests written in parallel without seeing the code" pattern (testsTurn) maps well onto pre-registration in research: a checker writes the evaluation protocol and success thresholds before seeing the results.

### Gaps
- I did not read `pmTurn`'s action application (team.ts:1800-1865), `triageTurn` (2129-2182) or the exception/lesson internals (1290-1750) in full; behaviour stated above is from their signatures, the design doc and the parts read.

## 3. Code-specific assumptions versus generic, reusable mechanisms

### Takeaway
The git machinery (worktrees, snapshots, `merge-tree` merges, candidate commits, `verifiedTree`, apply/undo) and the verification model (tests + shell gates with exit codes, `suspect: code|test|plan`) are code-specific, though they still work for any text artifacts tracked in git. The orchestration machinery (PM as single voice, decider/broker approvals, escalation chain, rules/incidents/exceptions, per-task sessions with delta prompts, budgets, attachments, events) is generic and reusable.

### Cited Findings

**Code-specific**
- Every member works in a git worktree under `<dataRoot>/teams/<run>/<member>/`, created with `git worktree add --detach`; checkout does `checkout --detach --force` and `git clean -fd`. — [packages/engine/src/team/worktrees.ts:120-151](packages/engine/src/team/worktrees.ts); design doc:121-138
- Refs: `refs/agentduo/team/<run>/{base, integration, backup, applied, task/<task>/<member>, task/<task>/candidate}`. — [worktrees.ts:10-25](packages/engine/src/team/worktrees.ts)
- Merges use `git merge-tree` + `commit-tree` (git ≥ 2.38). — [worktrees.ts:186-208](packages/engine/src/team/worktrees.ts); design doc:133-134
- Snapshots in a native repository use `git add -A` into a temporary index, so files the workspace's `.gitignore` ignores are never in a snapshot. — [packages/engine/src/git/git.ts:168-189](packages/engine/src/git/git.ts)
- `team.worktree.link` shares ignored folders (e.g. `node_modules`) by symlink; `setup` runs commands once per new worktree (e.g. `npm ci`). — [config.ts:75-79](packages/engine/src/team/config.ts), [worktrees.ts:153-176](packages/engine/src/team/worktrees.ts)
- Review input is a git diff truncated to `limits.max_diff_chars` (default 120000). — [team.ts:2359-2360](packages/engine/src/team/team.ts), [config/config.ts:99](packages/engine/src/config/config.ts)
- Gates: `GateConfig = { name, command, required?, timeout_sec? }`; pass = exit code 0; default `gate_timeout_sec` 900; agents: `agent_timeout_sec` 1800, `agent_idle_timeout_sec` 900. — [config/config.ts:20-25, 89-104](packages/engine/src/config/config.ts), [quality/gates.ts:25-52](packages/engine/src/quality/gates.ts)
- The prompts and identities say "software team", "git worktree", "repository's conventions (AGENTS.md / CLAUDE.md)", "Implement the task", "Never change the product code". — [prompts.ts:141-146](packages/engine/src/team/prompts.ts), [defaults.ts:19-57](packages/engine/src/team/defaults.ts)
- `CheckFailure.suspect: "code" | "test" | "plan"`; triage actions `retry | reassign | fix_tests | add_tasks | escalate`. — [state.ts:92-101](packages/engine/src/team/state.ts), [team_triage.schema.json](packages/engine/schemas/team_triage.schema.json)
- A failing check sends a task to triage and counts as a stall when the same failures recur. — [team.ts:576-598](packages/engine/src/team/team.ts)
- Every task must have at least one checker tester. — [board.ts:121](packages/engine/src/team/board.ts)

**Generic and reusable**
- PM as the single voice: only `team.message` from the PM reaches the screens; members cannot ask the user. — AGENTS.md "Team mode"; [runner.ts:236, 352](packages/engine/src/agents/runner.ts)
- Approvals and questions through `ClarificationDecider` and the broker, with an id, `callId`, option ids and a ledger (`state.clarifications`). — [team.ts:707-781](packages/engine/src/team/team.ts); AGENTS.md "Questions to the user" bullet
- Escalation chain worker → techlead → group PM → head PM → user. — design doc:81-82, 117-119
- Rules, incidents, lessons and exceptions are in a pure module ("no Node, no files, no agents"). — [rule-governance.ts:1-11](packages/engine/src/team/rule-governance.ts)
- Per-task sessions and delta prompts (`render`, `MemberSession.seen`, `compacted`). — [prompts.ts:37-87](packages/engine/src/team/prompts.ts), [state.ts:180-212](packages/engine/src/team/state.ts)
- Budget: the run's budget is the pipeline's `limits.max_run_*` over every member; `budgetStop`/`callBudget` check before calls; Codex calls count as `unpricedCalls`. — [team.ts:905-926](packages/engine/src/team/team.ts), [state.ts:243-251](packages/engine/src/team/state.ts); design doc:182
- Attachments: copied into the run and given to every member call, images as images. — design doc:93-97; [team.ts:1098-1106](packages/engine/src/team/team.ts)
- The board, reviewer choice and plan validation are pure (no Node, no git, no agents). — [board.ts:1-2](packages/engine/src/team/board.ts)

### Inferences
- For a research repository whose outputs are text tracked in git (Markdown literature notes, hypotheses, proposals, experiment scripts and configs, result tables as CSV/JSON, LaTeX), the git machinery still functions: diffs, merges, a verified tree and apply/undo all apply. It fails for outputs that are large, binary, or ignored (datasets, checkpoints, `wandb/`/`results/` folders): those never enter a snapshot and are not merged, reviewed or applied.
- Long experiments clash with the timeouts (gates 15 min, agents 30 min with 15 min idle by default) and with the fact that gates re-run on every candidate and on the whole result. A research mode would need experiments as asynchronous, resumable jobs with recorded artifacts (config, seed, commit, metrics), not as gates.
- The pass/fail semantics are the deepest mismatch: in research a refuted hypothesis is a valid, successful result. Today a `fail` from a checker sends the task to triage and can stall-escalate; a research mode needs a verdict model such as "result reproduced / not reproduced / inconclusive" separate from "supports / refutes the hypothesis".
- Diff review with `file`/`line` findings fits reviewing papers and scripts; it does not cover claim-level checks (does a citation exist and support the claim, do numbers in the paper match the logged results).

### Gaps
- Behaviour of snapshots for an internal (non-git) workspace with large binary files was not measured; the code lists files and honours `.gitignore` by path ([AGENTS.md "An internal repository's snapshots…" bullet]), but size limits or performance on data-heavy folders are unknown.

## 4. Relation to the pipeline and the quality layer; what a research mode could reuse

### Takeaway
Team mode reuses only a thin slice of the pipeline: `quality/gates.ts` (runGates), `workflow/budget.ts` (limits), pipeline config values (`max_planning_rounds`, `max_diff_chars`, `blocking_severities`, `gate_timeout_sec`), and `workflow/state.ts` helpers. The richer quality modules (acceptance baseline, scope contract, tracked findings, convergence, final verification) are typed on the pipeline's `RunState`, `Plan`, `Finding`, `Review` and are not used by team mode; team mode has its own simpler versions (brief criteria, `in_scope`/`out_of_scope`, `failureKey`/`madeProgress`, `verifiedTree`).

### Cited Findings
- Team imports from the quality/workflow layers: `describeGates, requiredPassed, runGates` (quality/gates), `configLimits, describeLimit, reachedLimits` (workflow/budget), `relativeInside` (workflow/workflow), `attachmentLines, inlineCode` (workflow/prompts), `RunBudget, RunGit, atomicWrite`, `acquireLockFile` (workflow/state). Nothing from acceptance, scope, findings, progress or verification. — `grep` of imports in [packages/engine/src/team/*.ts](packages/engine/src/team/team.ts) (team.ts:21-23, prompts.ts:7, state.ts:8-9, rules.ts:10)
- The quality modules import pipeline types: `acceptance.ts` (`Critique, Finding, Plan, Review`, `RunState`), `scope.ts` (`Approval, Critique, Criterion, Finding, Issue, Plan, Review`), `findings.ts` (`RunState, TrackedFinding`, git `Change`), `progress.ts` (`ProgressMark, ReviewCycle, Stall`…), `verification.ts` (`FinalCheck, GateSpec, ReviewApproval, RunState, Verification`). — import lines of [quality/acceptance.ts:1-4](packages/engine/src/quality/acceptance.ts), [scope.ts:1-2](packages/engine/src/quality/scope.ts), [findings.ts:1-4](packages/engine/src/quality/findings.ts), [progress.ts:1-9](packages/engine/src/quality/progress.ts), [verification.ts:1-5](packages/engine/src/quality/verification.ts)
- Pipeline phases: `PLAN | PLAN_REVIEW | PLAN_FINALIZE | IMPLEMENT | VERIFY | CODE_REVIEW | HUMAN_REVIEW | DONE | ABORTED`. — [events.ts:6-9](packages/engine/src/events.ts)
- Pipeline contracts (AGENTS.md): acceptance contract with gate baseline and `baseline_failures`; scope as the final plan's acceptance criteria with `origin` classification and `out_of_scope_critical`/`scope_expansion` escalations; tracked findings across reviews with cycle progress and `review_stalled`; final verification `finalCheck` against `gatesTree`/`reviewApproval`; profiles changing depth never checks. — AGENTS.md bullets on acceptance, scope, findings identity, DONE evidence, profiles; designs `2026-11-03-agentduo-{acceptance,scope,convergence,final-verification,profiles}-design.md`
- Profiles: `lightweight` (no sign-off, escalates to standard), `standard`, `thorough` (always sign-off, review even when gates fail). — [workflow/profiles.ts:8-38](packages/engine/src/workflow/profiles.ts)
- Some quality helpers are close to generic: `wordsAlike` (word similarity) and `matchFindings` match findings across reviews by id, file and words. — [quality/findings.ts:123-162](packages/engine/src/quality/findings.ts)
- Team's own equivalents: brief `criteria [{id, criterion}]` (state.ts:19-36), review `origin: in_scope|out_of_scope` with criteria checked against the brief (team.ts:2367-2372), `failureKey`/`madeProgress` (board.ts:82-94), `verifiedTree` gate on apply (team.ts:676-705), PM acceptance report `met|partly|not_met` with evidence (team_pm.schema.json).

### Inferences
- Concepts a research mode could reuse directly (via team mode's versions): numbered acceptance criteria every task must serve and the PM's criterion-by-criterion acceptance with evidence; scope classification of findings (out-of-scope is a suggestion, not work); stall detection by failure identity; "only the verified tree is applied".
- Concepts worth adapting from the pipeline's quality layer, which would need either generalising off `RunState` or reimplementing: the baseline idea (record what already fails before work starts, so pre-existing problems are not blamed on the team; for research, the state of the art or known negative results), tracked findings with identity across reviews (useful for paper reviews over several drafts), and final verification that evidence is about the final artifact (for research: the paper's numbers come from the final logged runs, not from earlier ones).
- Profiles map naturally to research depth (a quick scoping review versus a full study), with the same rule that depth never removes checks.

### Gaps
- I did not check whether `quality/*` functions are exercised by any non-pipeline caller other than gates; the import grep covered `packages/engine/src/team` only.

## 5. How a new mode would plug in: surfaces, config keys, conventions, extension points, hard constraints

### Takeaway
Team mode is reached through one chat command (`/team`) parsed in `chat/commands.ts` and handled in `chat/chat.ts`, one CLI subcommand (`duo team`, which opens the chat with `/team …`), one composer route (`team`, host protocol 13), the `team.*` events rendered by `host/viewState.ts` and the webview/desktop, and one config key (`team:`) with a desktop Settings editor. A research mode would mirror each of these, and must respect AGENTS.md's hard constraints: OpenAI-strict schemas registered in `SCHEMA_NAMES`, no permission flags or guards in prompts, every user wait through `ClarificationDecider` and the broker, every agent call through `CallBudget`, the workspace lease, the package boundaries, and fake-agent scenario tests.

### Cited Findings

**Surfaces**
- Chat command parse: `{ kind: "team"; action: "start"; request } | { action: "status" | "members" | "abort" } | { action: "undo"; runId }`. — [packages/engine/src/chat/commands.ts:98-100, 322-324](packages/engine/src/chat/commands.ts)
- Chat handling: `teamCommand` (status, members, abort, undo, start), `startTeam` (takes the workspace lease, validates `teamConfigErrors`, checks the CLIs with `missingCli`, `TeamRun.create` with `decider: this.o.clarifier`, `permissions`, attachments and `conversationId`), plain messages go to the PM while a team is active, the composer's Team route prefixes `/team`. — [packages/engine/src/chat/chat.ts:221-222, 427-434, 471-476, 1003-1109](packages/engine/src/chat/chat.ts)
- `/resume` continues the conversation's own team run (`conversationTeam`, `teamToResume`). — [chat.ts:1111-1112, 1332-1333](packages/engine/src/chat/chat.ts), [team.ts:2548-2552](packages/engine/src/team/team.ts)
- CLI: `program.command("team")` opens the chat with `/team <words>`. — [apps/cli/src/cli.ts:505, 723-726](apps/cli/src/cli.ts)
- Host protocol 13 added the composer's `team` route and the `team.*` events; `ROUTES = ["message", "pipeline", "discuss", "team"]`. — [packages/host/src/protocol.ts:38-45](packages/host/src/protocol.ts)
- View model: a `TeamCard` per tab, `onTeam` reduces `team.*` events. — [packages/host/src/viewState.ts:17-19, 200-201, 232](packages/host/src/viewState.ts)
- Desktop: `team.read`, `team.save` (`TeamEdit`), `team.reset`, `team.openIdentity`, `team.identity.{read,write,reset,defaults}` methods, validated in `teamEdit`; `updateTeam` writes `TEAM_KEYS = members, roles, levels, max_parallel`. — [apps/desktop/src/shared/protocol.ts:237-250, 506-540](apps/desktop/src/shared/protocol.ts), [packages/engine/src/config/configuration.ts:310-332](packages/engine/src/config/configuration.ts)
- Desktop renderer files for the team: `apps/desktop/src/renderer/team.ts`, `team-roles.ts`, `settings.ts`. — `grep -l team` over `apps/desktop/src`

**Config**
- `team` is a field of `ConfigData`, defaulted to `TEAM_DEFAULTS`, validated with `teamConfigErrors` in the config check. — [config/config.ts:84-85, 123, 381](packages/engine/src/config/config.ts)
- Structure and identity files are `next-run` (copied into the run); a member's model, effort and args are `next-call`. — design doc:142-144; AGENTS.md settings bullet

**Conventions and hard constraints (AGENTS.md)**
- "agentduo enforces nothing. It passes protocol flags only, plus the user's `args` and `role_args`… Do not add permission flags, guards or rules to prompts." — AGENTS.md "Conventions"
- Schemas must be OpenAI-strict (every property in `required`, `additionalProperties: false`, optional as nullable), enforced by `packages/engine/test/agents/schema.test.ts`, which iterates `SCHEMA_NAMES`. — AGENTS.md "Gotchas"; [packages/engine/test/agents/schema.test.ts:2-27](packages/engine/test/agents/schema.test.ts)
- "A new kind of team turn needs its job there [`boardJobs`], its strict `team_*` schema and its prompt in `team/prompts.ts`"; "a new kind of team call goes through `call`"; a call passes the task it is about. — AGENTS.md "Team mode"
- "A new place that waits on the user must go through `ClarificationDecider` and the broker… never a UI-specific path." — AGENTS.md "Questions to the user"
- "A run's budget… is checked before every step and every agent attempt (`CallBudget`); a new kind of agent call or long-running step must pass through those checks." — AGENTS.md budget bullet
- Workspace lease (`Chat.takeWorkspace`) held only while work runs; a run belongs to the conversation that started it. — AGENTS.md lease and run-ownership bullets; [chat.ts:1068-1072](packages/engine/src/chat/chat.ts)
- Package direction engine ← host ← webview ← apps, enforced by `test/boundaries.test.ts`; imports by package name with `.js` suffixes. — AGENTS.md "Conventions"
- Tests: `fake-agent.mjs` selects scripted responses by `[orchestrator-role: X]`, and for team members by `<role>:<member>` from `[agentduo-member: …]`; team tests are scenario-driven (e.g. `team_pm_conversation`, `"team_work:dev-1"`). — [packages/engine/test/fake-agent.mjs:84-92](packages/engine/test/fake-agent.mjs), [packages/engine/test/team/team.test.ts:56-107](packages/engine/test/team/team.test.ts)
- The team test suite is 21 files, about 6,670 lines (`wc -l packages/engine/test/team/*.ts`), e.g. `team.test.ts` scenarios from request to applied result, sessions, delta prompts, gates, merge conflicts, escalations, attachments, Esc/resume, permission mode. — [packages/engine/test/team/team.test.ts:87-467](packages/engine/test/team/team.test.ts)
- Desktop's `team.save` rebuilds the team key by key, so new keys of `team.roles`, `team.levels` or a member must be kept there too. — AGENTS.md "Team mode" (last sentence)

### Inferences
- Two integration strategies follow from the code:
  1. **A research configuration of team mode** (no engine change): roles with descriptions mapped onto the four kinds, research identity files in `.agentduo/team/roles/<role>/IDENTITY.md`, and gates such as "the LaTeX builds" or "scripts run on a smoke config". Cheap, but keeps the software wording of the protocol sections (`intro`, `pmTask`, `workPrompt`…), the code-oriented schemas, and pass/fail semantics.
  2. **A sibling mode** (e.g. `packages/engine/src/research/` with `ResearchRun`, `/research`, `duo research`, route `research` with a host protocol bump, `research.*` events, a `research:` config key): reuse `rule-governance.ts`, `rules.ts`, `render`/parts, `sessionKey`, the decider/broker plumbing, budget, attachments, worktrees (for text artifacts), and the pure-board pattern; add `research_*` schemas, a research board (job kinds such as survey, gap analysis, hypothesis, experiment design, run, analyse, verify/replicate, write, review), and an experiment-run ledger. This matches AGENTS.md's statement that team mode "runs beside the pipeline and changes none of it".
- Much of `TeamRun` (2,575 lines) is not cleanly separable today: approvals, scheduling, governance, sessions and code-specific turns live in one class, so strategy 2 would likely start by extracting generic parts (approval requests, `call`, governance wiring) from `team.ts`.

### Gaps
- I did not read the webview/desktop rendering of the team card (`packages/webview/src/render.ts`, `apps/desktop/src/renderer/team.ts`) to see how tightly it assumes tasks with assignee/testers/attempts.
- `test/boundaries.test.ts` was not read; its rules are cited from AGENTS.md.

## 6. Web access and literature search for team members

### Takeaway
agentduo gives team members no web or literature tools of its own: it passes only protocol flags plus the member's own `args`, so web search, fetch or MCP literature servers exist only if each CLI's own configuration enables them. Claude members' tool permission prompts are relayed to the user (not the PM) when someone can answer, and are denied otherwise; Codex's stream parser already recognises `web_search` and `mcp_tool_call` items.

### Cited Findings
- Codex command line built by agentduo: `exec --json --color never [--skip-git-repo-check] --output-schema … --output-last-message … --cd <worktree> [--model] [--ephemeral] <cfg.args> [-c model_reasoning_effort=…] <member/role args> [resume <id>] [--image=…] -`; no search flag is added. — [packages/engine/src/agents/codex.ts:195-217](packages/engine/src/agents/codex.ts)
- Codex's parser maps a `web_search` item to a "search" activity and `mcp_tool_call` to `<server>.<tool>`. — [codex.ts:154-157](packages/engine/src/agents/codex.ts)
- The design doc lists codex-cli 0.167.2 `exec --json` item types: agent_message, reasoning, command_execution, file_change, mcp_tool_call, web_search, todo_list. — [design doc:255-257](docs/superpowers/specs/2026-11-12-agentduo-team-design.md)
- Claude command line: `--output-format stream-json --verbose --json-schema <schema>`, `--effort`, and either host mode (`--permission-prompts host --permission-prompt-tool stdio`) or `--permission-prompts none`. — [packages/engine/src/agents/claude.ts:220-235](packages/engine/src/agents/claude.ts)
- Host mode for a call runs only when someone can answer permissions or questions; permission prompts go to the user when `claude.permission_prompts` is `ask` and a `PermissionDecider` exists; otherwise a tool that needs permission is denied. This check does not exclude team members (only questions are excluded for members). — [runner.ts:291-311, 319-340](packages/engine/src/agents/runner.ts)
- `startTeam` passes the chat's `permissions` decider to `TeamRun.create`. — [chat.ts:1088-1091](packages/engine/src/chat/chat.ts)
- Each worktree links the workspace's `.claude/settings.local.json`, so the user's "always allow" rules hold for every Claude member and new ones are saved to the user's file. — [worktrees.ts:57, 153-176](packages/engine/src/team/worktrees.ts); design doc:129-130
- Claude members also get the user's permission mode (the implementer's `--permission-mode`). — [team.ts:1126-1128](packages/engine/src/team/team.ts); [config/settings.ts:90-93](packages/engine/src/config/settings.ts)
- A member's `args` come after the args every call of its CLI gets. — [config.ts:53-54](packages/engine/src/team/config.ts)

### Inferences
- For a literature-review role, web search or a paper-search MCP server must be configured in Claude Code's or Codex's own settings (or passed through a member's `args`), not by agentduo; this keeps the "agentduo enforces nothing" convention but means a research mode cannot guarantee that its scouts can search.
- With Claude members, a WebFetch/WebSearch permission prompt would reach the user directly, which cuts across the "PM is the only voice" principle; pre-allowing those tools in `.claude/settings.local.json` (linked into every worktree) avoids the prompts.
- Nothing in team mode records sources: there is no citation ledger, no check that a cited paper exists or says what a note claims. A research mode would need that as a first-class artifact and a verification step (a checker turn or gate that resolves citations), since today a checker's only evidence model is tests and shell gates.

### Gaps
- Which exact flags enable web search in the installed Codex and Claude Code versions was not verified (this study is local-only; the repository does not configure them).
- Whether MCP servers configured for the user's CLIs load inside the team's worktrees (whose working directory differs from the workspace) was not tested.
