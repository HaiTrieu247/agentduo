# agentduo: the adaptive dual-agent pipeline (modes, builder and verifier)

Status: implemented. Replaces `2026-11-03-agentduo-profiles-design.md` (profiles and the plan sign-off) and amends
`2026-11-03-agentduo-context-sharing-design.md` (whose sessions pass between steps), `2026-10-27-agentduo-channel-design.md`
(the pipeline's roles and flow) and `2026-11-03-agentduo-convergence-design.md` (what a stalled fix loop does first).
Source: `docs/pipeline_experiment.md` (the "Adaptive Dual-Agent Pipeline"). Team and research modes are unchanged: they
keep their roles (`docs/team-research-roles.md`).

## Problem

`/pipeline` ran four roles on two CLIs, and every task paid for the handoffs between them:

- **Four roles, three handoffs before any code.** The planner wrote the plan, the critic on the other CLI reviewed it,
  the planner signed it off, and the implementer (on the critic's CLI) took it over. Each handoff re-read the task and
  the code.
- **Depth was chosen by hand.** Profiles (`lightweight`, `standard`, `thorough`) existed, but the run never chose one
  from what the task turned out to be, and the sign-off ran in standard whether or not the critique found anything.
- **A stalled fix loop could only stop.** When the review kept blocking on the same findings, the run asked the user.
  The same builder would repeat the same work; nobody else tried.
- **Failures cost whole calls.** A rejected answer, a timeout or a silent agent started a new session with the whole
  prompt; a usage limit was retried as if it were a transient error.

## What the user gets

- **Two agents, by function.**
  - The **builder** (default Claude Code) plans the task and implements it, in one session.
  - The **verifier** (default Codex) checks the plan when the mode asks for it and reviews the code, in one session of
    its own. It never reviews its own work: it does not plan or build.
  - `agents: { builder, verifier }` in the config, Settings → Workflow roles in the desktop app. Each step keeps its own
    model and effort (`<cli>.role_models.<step>`, `<cli>.role_efforts.<step>`; steps: `planner`, `plan_reviewer`,
    `implementer`, `code_reviewer`).
- **Three modes**, `pipeline.mode`: `auto` (the default), `fast`, `balanced` or `deep`. Also `--mode` on `duo` and
  `duo run`, and `/pipeline --mode <mode> <task>` in the chat.

  | | fast | balanced | deep |
  |---|---|---|---|
  | The verifier's own plan, merged by the builder | no | no | yes, before any check |
  | Plan check | never | when the plan names a risk area | always |
  | Code review | only when needed | once the gates pass | always, also on failing gates |
  | Plan approval (`plan_approval: deep`) | no | no | yes, before any code |
  | Effort (where you set none) | plan low, the rest medium | plan check high, the rest medium | high |
  | Plan versions / fix rounds (defaults) | 1 / 1 | 2 / 2 | 3 / 3 |

  With `auto`, agentduo reads the builder's first plan (`chooseMode`):

  - **deep:** the plan names a risk area of `security`, `data`, `migration`, `irreversible`, `public_api` or
    `architecture`, or it has more than 15 steps or touches more than 30 files;
  - **fast:** at most 6 steps and 8 files, no risk area, and a required quality gate that verifies the code
    (`require_tests_pass` on);
  - **balanced:** everything else.

  The plan states its risk areas itself (`risk_areas` in the plan schema). Until the first plan, an auto run plans
  with balanced's effort, and its first prompt names no mode.

  "Only when needed" (fast) means: the plan names a risk area, no required gate verifies the code, or the code took
  more than one implementation round (`implRound > 1`: a round that fixed failing gates, a fix round, or a re-plan
  after implementation). A plan naming `security` or `data` is reviewed in every mode.

- **A mode only goes up, on its own, on a deterministic signal**, recorded in the timeline, the report and
  `duo status`:
  - **`plan`:** in an auto run, a later plan version that calls for more than the mode;
  - **`unplanned_files`:** a fast run's implementation changed 3 or more files that no step of the plan names;
  - **`critical_finding`:** a review reported a critical finding.

  Going up keeps everything the run did and raises its limits to the new mode's (the more generous of the two). Nothing
  lowers a mode. A mode you chose (not auto) still goes up on `unplanned_files` and `critical_finding`.

- **Every mode keeps every check:**
  - the scope contract, with its criterion ids;
  - the baseline and the consistency check (`requirements_conflict`, also in fast, where no plan check runs);
  - pre-existing failures;
  - the required gates and the final verification;
  - the review-loop, planning and no-progress breakers, and the run's budget;
  - your decisions on conflicts, scope and accepted failures.

  A mode changes how much planning and review a run spends, never what decides DONE.

- **Plan approval:** `pipeline.plan_approval: deep | always | never` (default `deep`): the run stops in `HUMAN_REVIEW`
  (`plan_ready`) with the final plan before any code. `safety.pause_before_implement: true` from an older config is read
  as `always`.

- **The plan sign-off is gone.** The verifier's approval makes the plan final. In fast, or in balanced with no risk
  area, the builder's plan is final as written.

- **When a fix loop stalls, the agents switch:**
  - The first time the review blocks on the same findings as the review before it (the convergence check's stall),
    while fix rounds remain, the builder and the verifier switch roles for the rest of the run.
  - The new builder goes on in the session it reviewed in: it knows the findings and the code. The new verifier starts
    a fresh session, so its review is not of its own work.
  - Each step's effort goes up one level (never above high).
  - The switch is recorded (`state.swap`) and happens once per run. A stall after it escalates `review_stalled` as
    before.
  - The verifier's CLI then edits files, so `duo doctor` notes where its write access comes from when its args give
    none (Codex: `codex exec` is read-only unless its sandbox allows writes). agentduo adds no permission flag for it.

- **Fix rounds are the mode's, and running out is a stop, not a pass.** Each blocking review starts a fix round in which
  the builder answers every blocking finding in one turn. Once the mode's `fix_rounds` are spent, the run escalates
  `fix_rounds`: not done, nothing waived. `resume` gives as many fix rounds again; `revise` re-plans.

- **Cheaper recovery in the runner:**
  - **A rejected answer** (not JSON, schema, or the step's check) is corrected in the same session, told only what to
    correct, at low effort when only its form was wrong.
  - **A timeout or a silent agent** goes on in the same session (`continuations` in the metrics) instead of starting
    over.
  - **A usage limit** (either CLI's) escalates `usage_limit` at once, with no retry. `resume` runs the step again once
    the limit has reset.

- **`duo stats`:** the workspace's runs by the mode they ended in:
  - agent calls and tokens per run;
  - P50/P95 minutes of work of the runs that ended DONE;
  - the first-pass rate (the first review approved);
  - the runs that needed a fix round;
  - decisions per run;
  - the verified rate;
  - the cost per run that ended DONE.

  `--json` prints the numbers. Escaped defects and the coordination ratio of `docs/pipeline_experiment.md` §7 are not
  measured: agentduo cannot see them.

## Design

### Roles and steps

The engine keeps its four step roles (`planner`, `plan_reviewer`, `implementer`, `code_reviewer`) and adds
`plan_proposer` (the verifier's plan of its own, phase `PLAN_PROPOSAL`). `STEP_AGENT` (`config/config.ts`) maps each
step to its side:

| Step | Side |
|---|---|
| `planner`, `implementer` | builder |
| `plan_reviewer`, `code_reviewer` | verifier |

`plan_proposer` runs as the `plan_reviewer` step (its model, effort and args). `stepBackend(cfg, role, swapped)` is the
CLI of the step's side, the other one while `state.swap` is set. Prompts call the roles
"Builder (planning)", "Verifier (plan check)" and so on, and a role's prompt names both agents and what each does.

`plan_finalizer` and `PLAN_FINALIZE` remain only to read and resume older runs: `modeRecord` reads an older run's
profile as its mode (lightweight fast, standard balanced, thorough deep), and an older run stopped at a sign-off
continues to the implementation.

### Flow

```
PLAN (builder) → [PLAN_PROPOSAL (verifier, deep) → PLAN (builder merges)] → [PLAN_REVIEW (verifier) ⇄ PLAN]
  → [HUMAN_REVIEW plan_ready] → IMPLEMENT (builder) → VERIFY (gates) → [CODE_REVIEW (verifier)] → DONE
                                      ↑___________ fix round (every blocking finding) _____________|
```

- **The verifier's plan of its own** is written without seeing the builder's. The builder then merges the two (its
  next version, "plans merged"), and the verifier checks the merged plan.
- **A plan with no check** goes through the same consistency check as a critique (`requirementConflicts` with no
  critique). A conflict escalates `requirements_conflict` before any code.
- **Plan versions are bounded** by the mode's `plan_versions` (`state.limits.planningRounds`): reaching it escalates as
  `max_planning_rounds` did, and the planning convergence check (`trackCritique`, `nextStall`) is unchanged.
- **`finalCheck`** is the only way to DONE, as before. A fast run with no review needed is approved by the gates
  (`reviewApproval.by: "gates"`).

### Sessions by function

A session is kept per side, not per role (`sessionSlot(role, keeps)` is `STEP_AGENT[role]`, or null when the user's
args turn sessions off):

- **The `builder` slot** holds the planner's and the implementer's turns: the implementation goes on in the session that
  planned, so it is told only what is new (a pointer to the plan it wrote, the decisions since, the files changed).
- **The `verifier` slot** holds the plan check and the code review.
- **`swapSessions`** moves the verifier's session to the builder slot and leaves the verifier slot empty.
- **The record keeps the role of its last turn, each role's answers it holds, and the notes it was withheld.**
  - A turn that switches roles says so in its opening, with the new role's whole instructions and the mode's text.
  - The verifier is never given the builder's repository notes (`JUDGES`: it judges both the plan and the code).
  - After a swap, the new builder is given the notes it was withheld.
- **Older runs:**
  - The implementer continues the session it shared with the critic (`plan_reviewer+implementer`).
  - Every other role continues only its own role's session.
  - Recording a turn moves either one into the new slot.

### Configuration

```yaml
agents: { builder: claude, verifier: codex }
pipeline:
  mode: auto            # auto | fast | balanced | deep
  plan_approval: deep   # deep | always | never
  modes:
    fast: { plan_versions: 1, fix_rounds: 1 }
    balanced: { plan_versions: 2, fix_rounds: 2 }
    deep: { plan_versions: 3, fix_rounds: 3 }
```

All of these are `next-run`: a run keeps its mode and sides, and its limits move only with the mode or your decisions.
`limits.max_planning_rounds` stays for team mode. `quality_gates.review_on_gate_failure` still makes every mode review
on failing gates.

An older config is read with warnings (`migrateLayer`, prefixed with its file):

| Older key | Read as |
|---|---|
| `agents.implementer` | `agents.builder` |
| `agents.code_reviewer` | `agents.verifier` |
| `agents.planner`, `agents.plan_reviewer` | dropped |
| `pipeline.profile` | `pipeline.mode` (lightweight fast, standard balanced, thorough deep) |
| `safety.pause_before_implement: true` | `pipeline.plan_approval: always` |
| `quality_gates.require_plan_approval`, `limits.max_review_rounds` | dropped, with a warning |
| any other `safety.*` key | warned as unknown |

The Settings view reads migrated layers. A write of a new key deletes the older spellings it replaces (`REPLACED_KEYS`),
and a reset clears them, so no file keeps both.

### Screens

- **The run's mode** is in `run.started` and `phase.started` once it is decided (absent while auto waits for the first
  plan).
- **The step strip** (extension, desktop, `duo`'s footer) shows:
  - the plan check unless the mode is fast;
  - the verifier's plan in deep;
  - a step a raised mode reached, where it runs.
- **The progress line** shows the mode, `plan x/y` and `fix x/y`.
- **The report and `duo status`** add a "Mode and metrics" section:
  - the mode and why;
  - each rise;
  - the switch;
  - continuations;
  - the first review's verdict;
  - the fix rounds.

## Testing

- `test/workflow/modes.test.ts`: `chooseMode`, `raiseMode`, `reviewNeeded`, `planChecked`, `approvesPlan`, `effortFor`,
  `unplannedFiles`.
- `test/workflow/workflow.test.ts`, "pipeline modes": every mode end to end through the fake CLIs:
  - fast with and without a review;
  - balanced with and without a plan check;
  - deep with the proposal, the merge and `plan_ready`;
  - each raise;
  - the switch after a stall;
  - `fix_rounds` and its resume;
  - conflicts in fast;
  - budget and breakers in fast;
  - an older run stopped at a sign-off.
- `test/workflow/context.test.ts`: sessions by function, the swap and older runs' sessions.
- `test/config/config.test.ts`: the defaults, validation, and the migration of every older key; save and reset over
  older spellings.
- `test/workflow/stats.test.ts`: `duo stats`'s numbers and table.
