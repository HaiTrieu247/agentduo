# Plan: research develop-then-confirm

Spec: `docs/superpowers/specs/2026-12-07-agentduo-research-develop-confirm-design.md`. Implemented on main, uncommitted.
Tests: `npx vitest run packages/engine/test/research` after each step; `npm test` and `npm run typecheck` at each part's end.

## Decisions taken while building (not in the spec's words)

- `ResearchOptions.flow?: "contract"` starts experiments as an older run did (absent `Experiment.flow`): the existing
  phase 2 tests pass it, so the older path keeps its coverage; every new experiment otherwise gets `flow: "develop"`.
- Brief comparisons: `ResearchBrief.contribution`, `comparisons: [{ id: "Q1", question, evidence }]` (optional in TS for
  older briefs, required in the advisor's schema).
- Contract (develop flow): `RequiredRun.tier` (`core`|`extended`), `comparisons: [{ brief, runs, metrics, how }]`,
  `datasets`, `baselines: [{ run, source, version, reproduces }]`, `MetricDef.reference`, `primary: { metric,
  across, min_gain }`, `constraints: RuleClause[]`, `dev_seeds: number[]`, `check_seeds: number[]`, `tuning`. All
  optional in TS (older contracts), required in the schema (empty or null when the older flow).
- Field protocol: `research/protocol.ts` (`readProtocol(workspace, env)`, `protocolItems`), default `PROTOCOL` in
  `research/defaults.ts`; read at each phase 2 call; a kept part `protocol` of the frame for PI, engineer, critic.
  Critic findings and contract issues gain `protocol: string | null`.
- Assets: an engineer turn `assets` (schema `research_assets`), batch kind `assets` whose runs write
  `{out}/assets.json`; `ResearchState.assets` (A1…); critic `run_review` kind `assets` (bad = back to the PI as a
  protocol revision, owed id `asset_review`); freeze after it (`frozen.assets`: the sums file). Before every later
  batch the env step list starts with `frozen files check` (sha256sum/shasum -c of `runs/<batch>.sha256`).
- Saved copies: every dev batch snapshots `code/` (minus env and cache dirs) into the store (`copies/<batch>`,
  `Batch.code`: a `SavedCopy` with its path and digest). A dev batch runs in `code/` itself, its sums file listing
  `code/<path>`; a confirm (or remeasure) batch runs in `confirm-<B>`/`remeasure-<B>` beside `code/` (so `../data`
  holds), restored from the selected round's copy, which is checked first (missing or changed: the confirmation stays
  pending, `Experiment.confirmPending`, the run stops with "waiting" once nothing else runs, `heldByConfirm`, and a
  resume looks again); its environment is installed again there (`Batch.cwd`).
- The sums file is `<experiment>/frozen/<batch>.sha256` (runs/ is never pushed to a server); on this machine agentduo
  checks it itself (`checkFilesHere`, an `env` run that ends at once), on a server and in the runbook it is
  `sha256sum -c` (else `shasum -a 256 -c`) in the experiment's folder. Its run is `Batch.filesRun`, beside `env.runs`.
- The develop flow's evaluator check and asset batch are approved by the run setup (`autoApprove`, `AUTO`), at the
  idea's development (pilot) place; a new setup decides them again at once (`reopen`).
- agentduo's own findings on an asset batch (`ledgerProblems`) are shown to the critic, and `good` is refused while any
  stands. `bad` sets `Experiment.assetFailure`, owed as `asset_review` by the next contract version.
- The research tests' `researchRun` defaults to `flow: "contract"`; the develop flow's tests are
  `test/research/develop.test.ts`, with the shared scenarios in `test/helpers/research-scenarios.ts`.
- Development: `Experiment.rounds`, PI turn `dev` (schema `research_dev_proposal`), engineer `code` (step develop),
  critic `run_review` kind `dev`; selection classes (target met > constraints hold > none), min_gain, paired seeds,
  patience `research.limits.dev_patience` (3). Question `develop` (Confirm / More rounds / Change direction / Stop).
- Development rounds need `{split}` in every run command (agentduo gives `dev` in development, `test` in the
  confirmation) and refuse a reference to the test split's files (`devBatchProblems`). The check pass on `check_seeds`
  and the paired comparison are agentduo's; a baseline is reused from an earlier round when its files, settings and
  protocol version are unchanged (`baselineSource`), else run again.
- The PI's dev proposal has `protocol` (string or null): non-null asks to revise the frozen protocol during development
  (`Experiment.devRevision`, owed as `development` by the next contract version, whose schema `parts` now list the
  develop fields); after the new version freezes, the selected round is measured again (`remeasure`) before more rounds.
- Confirm: `Experiment.method`, batch kind `confirm` built by agentduo from the selected round's templates (never the
  engineer; no "send back"), core × test seeds on test, automatic retry of a crashed run once. A confirm audit's fix is
  always asked (the Fixes question) and, allowed, is a deviation (`ResearchState.deviations`, D ids, the verdict before
  it kept; an exposure for the test results seen); an environment failure at confirm goes to the engineer and is a
  deviation only if the code changed. The autopilot never grants a confirm fix. `testLooks`; `ResearchState.exposures`
  (X ids) for test information reaching development.
- Milestone `development` (`development:<idea>:<round>`) tells how development went before the `develop` question;
  `experiments/<idea>/DEVELOPMENT.md` is rewritten at each round's close through `writeDossierFile`.
- `research.limits.max_compute_hours` may be null (its default).
- Extended runs: after a sound confirmation of a contract with `extended` runs, the engineer proposes them (`code` turn,
  mode `later`, `laterBatchProblems`) from a saved copy of `code/`, run in `extended-<B>` beside it on the test seeds;
  the batch is asked, then reviewed (`run_review` kind `extended`, step `extended_review`, shown the files that differ
  from the confirmed method's copy). At the fix limit, or when skipped, the experiment ends with `extendedNote` beside
  its verdict, never a changed verdict. Their values are tier `extended` in `resultEntries`.
- Missing measurements: `missingMeasures` lists each core run × test seed × contract metric the confirmation lacks;
  any missing makes the verdict inconclusive ("measurements missing: …"), and the evidence must name it.
- Evidence (`research/experiments/evidence.ts`, schemas `research_evidence`, `research_evidence_check`): one entry per
  brief comparison (answered, missing or open), its runs only core runs the verdict rests on; a critic on another CLI
  agrees or revises; versions per series ("first", "check", "followup") bounded by `max_contract_rounds` through
  `outOfRounds`. `ResearchState.evidence` (`EvidenceVersion`), agentduo's `result` per entry (`entryResult`).
- Follow-ups (`ResearchState.followups`, F ids): one per experiment, from the evidence's missing items not yet taken
  (`itemKey`); the experiment goes back to step `confirm` with `e.followup`, the engineer builds a batch kind `confirm`
  with `b.followup` (in `followup-<B>`), asked and audited. Its values replace the confirmation's for the metrics it
  names (`Verdict.fills`, merged by `verdictRuns`), the verdict before it kept in `e.verdicts`; a bad audit or a skip
  closes F and restores the verdict. Once follow-ups end, the comparisons they touch are assessed again (`reassessed`).
  `finish()` waits for `evidenceNext()` to be null; the gate's options say which comparisons each experiment answers.
- Paper: `resultEntries` gives every value with its origin (tier core / extended / dev / verdict, split, method,
  batches, runs); dev values are keyed `dev:<idea>.<version>.<run>.<metric>`. `paperComparisons`: a comparison is
  answered only when every experiment it rests on is chosen. `paperProblems` takes `\ev{Q1|X1|A1|F1}`, wants each
  comparison cited and an answered one stated with a core or verdict `\res` of its experiments in a sentence citing
  it, and each exposure of a chosen idea named. EXPERIMENTS.md gains the development line, earlier verdicts, fills,
  missing measurements, the extended note, exposures, follow-ups and "The evidence for the brief";
  `experiments/ASSETS.md` is written at the freeze and at phase 2's end.
- Fixed 2026-12-08 (was a known gap: a deviation confirm batch the user sent back left `e.deviating` null, so the next
  proposal was the original method's confirmation and the deviation was lost). The batch carries its deviation
  (`Batch.deviation`), and `Experiment.deviating` stays until that batch has run: sent back, its engineer proposes again
  with the user's words; skipped, the experiment ends with no deviation recorded. The D (and X) is recorded by
  `recordDeviation` once the batch's runs ran, before its verdict, never at the proposal, so a batch sent back, skipped,
  asked again under a new run setup or whose environment failed leaves none.

## Part 1: comparisons, field protocol, assets

- [x] brief comparisons: model, advisor schema, briefSection, brief problems, builders
- [x] contract fields: model, schema, contractProblems (develop only), contractText, prompts
- [x] field protocol: protocol.ts, defaults PROTOCOL, frame part, schema `protocol` on findings/issues, checks
- [x] flow option + `Experiment.flow`; steps assets/asset_review; engineer assets turn; ledger; critic review; freeze
- [x] frozen files check step before later batches
- [x] engineer identity and prompt; no-engineer notice; engineers senior
- [x] tests (new), old tests with `flow: "contract"`

## Part 2: development and confirmation

- [x] saved copies and confirm-<B>/; {split}; dev batch problems (test names)
- [x] rounds, PI proposal turn, selection, patience, question, milestones, autopilot rules
- [x] protocol revision during development, remeasure
- [x] confirm: method, batch, verdict on core, retry, deviation, testLooks, exposures
- [x] max_compute_hours null
- [x] tests (`test/research/develop.test.ts`, autopilot rules, limits)

## Part 3: evidence and paper

- [x] extended runs
- [x] evidence per comparison (PI), critic check, follow-up work, gate shows it
- [x] draft claims grounded in confirm values; dev:/extended keys; DEVELOPMENT.md, ASSETS.md
- [x] end-to-end acceptance (two test fixtures: `test/research/acceptance.test.ts`)
- [x] docs: AGENTS.md, README, specs amended
