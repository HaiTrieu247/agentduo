# agentduo: Research mode, develop then confirm (phase 2 builds the method)

Status: implemented 2026-12-07 (the plan, `docs/superpowers/plans/2026-12-07-research-develop-confirm.md`, records the
decisions taken while building it; the end-to-end acceptance is `packages/engine/test/research/acceptance.test.ts`).
Changes phase 2 of `2026-11-25-agentduo-research-experiments-paper-design.md`
and how the brief and the paper use its results. It keeps the run setup and batches of
`2026-12-01-agentduo-research-autopilot-design.md`. The evaluation is fixed early and the method chosen late.
Development batches run on one approval, with a decision after three rounds without meaningful improvement and no
default hours limit.

## Problem

Phase 2 tests an idea instead of developing one. In the 12 research runs on the author's machine (2026-11-25 to
2026-12-04), four reached a pilot and none reached a full batch:

- **The contract is frozen before any code, whole.** It names every run, prediction and check up front (in one run a
  theory gate, the B5–B7 grid, ablations A5–A10, 401 paired seeds), so a pilot asks "does the code match the frozen
  plan", never "does the method work". The method is never developed: the code is fixed toward the contract until the
  fix limit, and the experiment ends with no verdict. The paper is then written on nothing.
- **The assets are not real.** The engineer wrote the baselines "recalled from memory, not checked against papers or
  author code", an "invented S2 surrogate", a "CMM-lite" metric, while River ships these. Datasets stayed placeholders,
  and one run learned at its pilot that its stream had 3 of the 15 events the plan needed. No prompt asks for an
  established implementation or a check of the data.
- **The fix loop does not converge.** The same finding (`literature_baseline_substitutes`) came back in five reviews in
  a row; fix turns made one or two shell calls. That team had no engineer, so a scout wrote the code (`engineersOf`).
- **The environment failed** (Python 3.14, NumPy that would not build, a broken venv reused). The batch environment
  step of 2026-12-04 addresses that part.

The critic already knows the field's practice: it found tuning on the evaluation prefix (leakage), a DenStream
assignment taken after the update, a confounded control, memory measured unequally, caches reused without provenance.
Nobody gave that practice to the people doing the work before they did it.

## What the user gets

The approved brief states the question the paper should answer and what the team would have to measure to answer it.
Each selected idea goes through four steps.

1. **The evaluation protocol**, frozen early: datasets with their dev/test split, metrics, baselines, the tuning
   budget, seeds, the prediction and its rule. The method is not part of it.
2. **The assets**: the data, the baselines and the metrics fetched from their real sources, pinned and checked (a
   baseline reproduces a published number, a metric matches its reference on a small case, a dataset holds what the
   protocol needs). Only then is the protocol frozen.
3. **Development**, on dev only: the PI proposes a version of the method, the engineer builds it, it runs beside the
   baselines on dev, the critic reviews the round, the PI analyses the results and proposes the next version. It goes
   on while the candidate improves by the amount the protocol specifies. After three rounds without such a change, or
   once a candidate meets the joint dev target, the user is asked what next.
4. **Confirmation** uses the saved code and settings of the selected round. The frozen evaluator scores the core
   comparisons on test. A sound result that refutes the prediction can answer the brief.

Then the **extended** runs (ablations, more datasets) the protocol named, which never change the core verdict.

Before drafting, the PI and critic check the selected results against the brief. A missing measurement goes back to
the team. The paper states what the completed comparisons establish, including where the method loses.

The user approves an idea's run setup once, and that covers its assets and every development batch. The confirm batch
and the extended batch are asked about as every batch is today.

A field protocol (`PROTOCOL.md`) states the field's standard practice; PI, engineer and critic get it, and the
critic's findings cite its items.

## From the brief to the experiment

The advisor uses the existing brief approval to agree on the main question, the intended contribution and the minimum
evidence for each part of the answer. Each required comparison gets a stable id within that brief version. The brief's
existing ranking criteria still guide the choice of ideas. The PI carries the comparisons into the selected plans
and assigns each to the core runs, metrics and baselines that can settle it. The critic checks coverage across those
plans before development. Several ideas can contribute to one answer.

For example, “Can we reduce peak memory in stream clustering while preserving quality?” needs both peak memory and
clustering quality measured against the agreed baseline on the same streams. The protocol fixes how much quality loss
is acceptable. A lower memory reading by itself settles only half the question. The PI is free to change the
implementation on dev while those comparisons stay fixed.

## The field protocol (`research/protocol.ts`, `PROTOCOL.md`)

- A whole text like an identity: the project's `.agentduo/research/PROTOCOL.md`, else the user config's
  `research/PROTOCOL.md`, else agentduo's own (`research/defaults.ts`, `PROTOCOL`). Items are `## <slug>` sections;
  agentduo reads the slugs (`protocolItems`).
- agentduo's own is written for empirical machine learning, from the REFORMS reporting standard (Kapoor et al., Science
  Advances 2024), the NeurIPS paper checklist and the leakage taxonomy of Kapoor and Narayanan (Patterns 2023):

  | Slug | What it asks |
  |---|---|
  | `data` | each dataset named with its source, version and checksum, its license; what the protocol needs of it (counts, labels, order) checked before freezing |
  | `split` | fix dev and test before development by the field's practice (time order for a stream, by group when samples share a source). Asset preparation may split and hash test files. Keep test examples, labels and performance out of development |
  | `leakage` | nothing from test, or from the future in a stream, reaches features, preprocessing statistics, tuning or model selection |
  | `baselines` | the authors' code or a maintained library at a pinned version, reproducing a published number before use; a reimplementation only when none exists, marked homemade and checked against the paper's description |
  | `metrics` | a reference implementation, or a test against one on a small known case; a variant never carries the metric's name |
  | `tuning` | the same tuning budget and search for the method and every baseline, on dev only |
  | `seeds` | the protocol's seeds for every run, reported as mean and spread; no claim rests on one seed |
  | `stats` | the rule names how methods are compared (paired over seeds and datasets, an interval or a test) |
  | `compute` | time and memory measured the same way for every method, preparation apart |
  | `reporting` | every confirm run reported, failed ones included; development results reported as development, never as the evidence |

- Every phase 2 call of the PI, the engineers and the critic carries it (a kept part of `frame`, so a session that goes
  on gets it once). The critic's findings and issues gain `protocol: <slug> | null`; agentduo refuses a slug the text
  does not have.

## 1. The evaluation protocol (the contract, changed)

`ContractBody` keeps its metrics, runs, seeds, aggregate, rule and evaluator, and gains:

- `datasets`: `{ name, source, version, license, needs, dev, test }`, `dev` and `test` the split's files relative to
  the experiment's folder (`data/…`), `needs` what the protocol needs of it, in words and as checks the asset batch
  runs.
- `baselines` and the metrics' references: `{ name, source, version, reproduces }` (a package and version, a repository
  and commit; `reproduces`: the published number it must give, and where).
- `primary`: the metric development follows, its aggregation across the named datasets, and the smallest meaningful
  improvement in that metric's units (positive, fixed before development). Use the metric's existing `better`
  direction. Record any secondary constraints, such as the allowed loss of quality when minimizing memory.
- `dev_seeds`: fix the actual seed ids shared by the method and baselines. A cheap round may start with one seed
  (the default). When it does, the protocol also names additional paired dev seeds to check the selection before test.
- `tuning`: the search and budget every method gets, on dev.
- `tiers`: each required run is `core` or `extended`. The core is the smallest set that settles the prediction (the
  method and the strongest baselines on the main datasets). Every run referenced by `supports` or `refutes` must be
  core. The contract check names any extended run used in the rule. Each core comparison identifies the brief
  requirement it serves. The critic checks that the support rule includes every condition needed for the joint claim.
  No required run depends on a proof: theory belongs to the paper.

The PI writes it (the `contract` occasion), a critic on another CLI checks it against the field protocol
(`contract_check`, `max_contract_rounds`), and the evaluator check runs as today. It is frozen only after the assets
(step 2).

## 2. The assets (`research/experiments/assets.ts`)

- Once the run setup covering the idea is approved, the engineer gets the assets: an **asset batch** (kind `assets`)
  whose runs fetch the data, prepare the split, install the baselines (in the batch's environment) and run each check
  the protocol names. Its outputs include `assets.json`: per asset its version as found (a package's installed
  version, a repository's commit, each split file's SHA-256) and each check's result.
- agentduo records them in the run's asset ledger, ids `A1, A2…` (`state.assets`; `A` is no other ledger's prefix):
  kind (`dataset`, `baseline`, `metric`, `library`), source, version, checksums, checks, `homemade`.
- A critic reviews the asset batch (`run_review`, kind `assets`) against the protocol: provenance, the checks passed,
  the data holds what `needs` says. A baseline that does not reproduce its number, or a dataset short of what the
  protocol needs, goes back to the PI as a protocol revision (the D1 case is caught here, before any development); a
  wrong download or install goes back to the engineer as a fix.
- Then the protocol is **frozen** with its evaluator (as today) and the assets' versions and checksums.
- Before every later batch, the environment step (`prepare`) also checks the assets: the split files' checksums and
  the baselines' versions against the frozen ones (a `data` run of the ledger, outside `Batch.runs`). A change stops
  the batch and goes back to the engineer.

## 3. Development (`research/experiments/develop.ts`)

A round is:

1. **The PI's proposal** (`research_dev_proposal`) names the method version, the observation from the previous round
   that motivates its change (a run, log or error case), and what measurement would show whether the change helped.
   Round 1 implements the idea as planned.
2. **The engineer's code and batch** (kind `dev`) run the candidate and the baselines on the same dev split and seeds.
   Before dispatch, save the executable source, effective settings and any fixed model artifacts the run consumes in
   the run store. Record their digest and run that copy. Each fix attempt gets its own copy. Keep the one that
   produced each accepted round's scores, including across a stop and resume. Record a training recipe and its
   pinned inputs when the protocol calls for fresh training per seed.
3. **The runs** are scored by the frozen evaluator. A baseline value can be reused for the same protocol version,
   code, settings, assets, execution conditions and seed. With a one-seed first pass, a candidate that could become
   the best or meet the target runs on the additional dev seeds as well. Compare it with the incumbent and baselines
   on the same full set before accepting an improvement or declaring the target met. The setup approval covers these runs.
4. **The critic's round review** (`run_review`, kind `dev`): correctness and the field protocol (test touched, tuning
   unequal, a leak), as a pilot review is today. `fix` sends it back to the engineer within the round
   (`max_fix_rounds`); `good` closes it. The fix limit reached asks the user as it does today.
5. **The PI's analysis**, in its next proposal or its own turn when development stops, records what the paired
   measurements showed, which errors remain and why the next change is worth running.

Each accepted round records its version, saved copy, protocol version, batch and run ids, dev values, review and
analysis in `Experiment.rounds`. In `experiments/<idea>/DEVELOPMENT.md` the user can see which change helped, the
paired comparison, which constraints held and which version is currently selected.

**How a version is selected.** Among accepted rounds under the same protocol, prefer a version that meets the joint
target, then one satisfying the secondary constraints, then compare the primary metric in its declared direction.
Within the same class, replace the incumbent only when the gain reaches the specified minimum. A tie keeps the
earlier version. If every candidate misses a constraint, the best measured candidate can still go to confirmation
with the unmet constraint shown.

**When it stops.** The first accepted candidate establishes the reference. A candidate meets the dev target when the
core support rule and the secondary constraints hold on the paired dev measurements. A higher selection class or a
meaningful gain resets patience. After `research.limits.dev_patience` consecutive closed rounds without either
(default 3, next-run), development has stalled. A fix attempt does not consume a closed round.

Either way the advisor tells the user (milestones `dev_target`, `dev_stalled`), and agentduo asks (source `research`):
"I1: development of method v3 met its target on dev (NMI 0.71 against 0.68)". Choices:

- **Confirm** selects the saved version shown in the question, with its paired measurements (default when the target is met).
- **More rounds** restarts patience. After this choice, ask about the same target again when a new candidate
  replaces the incumbent or development stalls.
- **Change direction**: the PI proposes a larger change of the method (the protocol stays), then development goes on.
- **Stop this idea**: the experiment ends with no verdict, by the user's word.

Before confirmation the PI can propose a protocol revision for an unusable dataset or an unsuitable baseline. The
critic checks it against the approved question, the assets are checked again and the new protocol is frozen. When
a split, metric, evaluator, baseline, seed set or selection rule changes, remeasure the saved incumbent and baselines
on the new comparison before ranking another candidate. Other old candidates must be remeasured to compete.
Start patience anew from that reference. Earlier scores keep their protocol version in the ledger and paper.

### Fewer runs (amended 2026-12-13)

Plan and decisions: `docs/superpowers/plans/2026-12-13-research-fewer-runs.md`. Development selects a version and the
confirmation gives the verdict, so a run that does not serve the selection does not run in development, and a result
already measured is not measured again:

- **Decision runs.** A development batch, its check pass and a remeasure run only the decision runs (the method's runs
  of kind `idea` and every run a `supports` or `constraints` clause names) and the diagnostics a round names (a core
  run, with why, from the PI's proposal or the engineer's answer). The engineer still writes every core run's command;
  the round keeps them (`DevRound.templates`).
- **The rehearsal.** Before the confirmation, the selected copy runs once on dev (first dev seed) every core run it
  never ran in development. A failure goes to the engineer; the fix is the method's (`method.fixed`), not a deviation,
  counted in the fix rounds, and shown to the confirmation's audit.
- **Seeds.** A contract run may say `per_seed: false` (never a run of kind `idea`): it runs once and its value counts
  for every seed. A run that says `per_seed: true` and gives the same metrics on two seeds stops its development batch
  and goes back to the engineer.
- **Fixes and assets.** A fix of a round runs again only what the engineer says it affects (`affected`); the rest keep
  their results (`Batch.keeps`). An asset batch after a review keeps the earlier checks that passed (`keep`).
- **The code review.** The critic reads the whole code in the first reviewed round, then the changes since its last
  review. When a result is poor, the PI looks for the cause in the plan first, and only then asks a critic to read the
  code (`code_reading`, once per round).
- **Places.** On a server the number of runs at once is asked (`RunSetup.parallel`); a run marked `alone` runs with
  nothing else at its place. Runs go to the server's own queue at once and keep starting while agentduo does not
  look, within the run's hours (the autopilot design's "Runs on a server").
- **Two layers.** The PI writes the whole contract and the critic checks it whole, but a core run marked `evidence`
  (one that reports beside the verdict: an external method, a reproduction, a measurement no rule names; never the
  method's own run or one a rule or constraint names) and every extended run form the evidence layer. Its baselines
  are not fetched in the first asset batch, and development needs no command for its runs. Once the user confirms a
  version, an asset batch of the evidence layer fetches them, a critic reviews it, and the freeze adds them to the
  decision layer's assets; the rehearsal then has the engineer build those runs on the selected copy (not a
  deviation), and the confirmation runs every core run. A bad review of that batch sends the protocol back to the PI,
  whose revision may change the evidence layer only (its runs, their baselines, the comparisons): the selected
  version is confirmed under it with no remeasure. An idea that loses on dev never pays for the evidence layer.

## Test isolation

agentduo cannot stop code from reading a file. What it does:

- Every run command and the evaluator take `{split}`. agentduo gives `dev` in asset checks and development batches and
  `test` only in confirm and extended batches. The evaluator scores only the split its run was for.
- agentduo refuses a development batch whose commands name a test file of the protocol (`batchProblems`).
- The split files' checksums are checked before every batch (above).
- The critic checks code, logs and what reached the PI or engineer. If a dev round used test information, invalidate
  its score and record the exposure in the run, keyed by dataset version and held-out observations (split manifest
  and checksum). Every idea using those observations sees the record, including on resume and after paper review.
  Record which results were visible and when the method and comparisons were fixed. Several methods fixed before
  those results were seen may share a planned evaluation.
- Once test information has informed a change of method, settings, protocol or candidate selection, an independent
  confirmation needs fresh held-out observations, disjoint from what informed the change. Renaming or reshuffling
  the same samples keeps their exposure history. If fresh data is unavailable, retain the result as exploratory,
  identify the exposure in the dossier and paper, and leave the independent comparison unanswered.
- `Experiment.testLooks` counts the distinct scored test batches, including extended work. The exposure record also
  captures information observed outside a scored batch. An asset hash or a completed file transfer alone reveals no
  performance and counts as neither.

## 4. Confirmation

- “Confirm” records the chosen round, saved copy, settings and protocol version in `Experiment.method`. Restore that
  copy to a separate execution folder and verify its digest where it runs, including on the server or on hand-over.
  An unavailable or mismatched copy leaves confirmation pending. Resume uses the same selection.
- The engineer proposes the confirm batch (kind `confirm`) for every core run and prescribed seed on test. Approval
  and audit follow the full batch flow. For this flow, `batchProblems` checks the proposal against the core subset,
  and `verdictOf` evaluates both completeness and the frozen rule on that same subset. A missing core measurement is
  identified by run, seed and metric. Extended runs can still be pending when the core verdict is recorded.
- A lost job or crash can retry the missing run with the same copy, settings, seed and split under the original
  batch. Keep attempts and reuse completed runs. This adds no new scored batch or opportunity to select a result.
- A change to the code after any confirm run was scored is a **deviation**: possible only by the user's answer (the
  audit's fix question says so), recorded in `Experiment.deviations`, shown in `EXPERIMENTS.md`, and the paper must
  state it. The verdict before it is kept. A correction informed by test results follows the same fresh-data rule
  as a development round exposed to test.

## 5. The extended runs

After the verdict, the extended runs on test (kind `extended`), asked about as a batch, scored, reviewed. Their values
join `resultValues` and the experiments' document; they never change the core verdict.

## Approvals and the autopilot

- **The run setup** (its form kept; `pilot`/`full` places read as development and confirmation places) is the
  development approval: once it is approved, the evaluator check, the asset batch and every development batch of the
  ideas it covers start without a batch question (`startable`). Its environment runs first, as today. Batches run
  elsewhere still wait for the user to bring their outputs back.
- **No hours limit on development.** The setup's `max_compute_hours` is null unless the user asks for a limit, and
  `research.limits.max_compute_hours` may be `null` (no limit), its new default; a user who set a number keeps it. The
  per-run time limit (`max_run_minutes`) stays.
- **The autopilot's rules** (`autopilotAnswers`): the confirm and extended batches as it answers a full batch today;
  development's question: the target met → Confirm; stalled → Change direction the first time, Confirm the second (a
  verdict either way); the protocol revision and the fix limit as today.

## The paper

### Is there enough evidence to answer the brief?

At the end of phase 2, including when no experiment has a verdict yet, the PI answers each required comparison from
the approved brief. Each entry cites the protocol version, audited core run ids and measured values, or names the
specific evidence missing. The critic checks the entries against the artifacts. A completed comparison can support
the prediction, refute it or remain inconclusive under its frozen rule. All three are reportable. The team revisits
a comparison when a measurement is missing or invalid.

For example, if every quality score is present but peak memory is absent for the baseline, the PI assigns that
measurement to the engineer. Keep the method, comparison conditions and usable results. Use the existing batch
approval and audit to complete the affected comparison, rerunning the pair if equal measurement conditions require
it. Record which missing run, seed and metric each follow-up fills. Compute the verdict from the complete set of
compatible core measurements, counting each once and preserving the previous verdict and its inputs. A change of
method or protocol after a test look follows the deviation and exposure rules above. Keep the requirement, work item
and outcome on the run so resuming cannot queue the same measurement twice. An explicit stop or a declined batch
closes its outstanding work and leaves the corresponding limitation in the report.

The advisor shows this evidence at the gate to the paper. The user's choice of experiments determines which answers
the paper can give. If a measurement cannot be obtained, or the user leaves out its experiment, name the unanswered
part and narrow the conclusion. With no audited core comparison to report, keep the dossier and explain what is
missing. A sound negative result proceeds to the usual paper gate without a request to improve its score.

### What the draft may claim

Each empirical conclusion about the brief cites its comparison and the specific confirm results that support its
wording. `resultValues` retains the origin of each value (experiment, method, protocol version, split, batch, run
ids and tier). The draft may show `dev:` values when explaining how the method was selected, and extended values for
the additional analyses they measure. The draft check verifies the cited evidence for each main comparison. The
critic checks that the abstract and conclusion answer the approved question, state the observed direction and respect
any unanswered parts. A dev win followed by a test loss is reported as a test loss.

The paper reports the method's versions in brief (`DEVELOPMENT.md`), the assets with their versions (`ASSETS.md`),
protocol revisions, test exposures affecting the interpretation, and every deviation.

## Members

- With no engineer in the team, phase 2 tells the user once that the scouts write the code (`engineersOf`), instead of
  doing so silently, and Settings → Research shows the same note.
- The default engineers become `senior` (`RESEARCH_DEFAULTS`): the code is where these runs failed.
- The engineer's identity and the code prompt say: use the asset ledger's implementations, at their versions; never
  write a baseline or a metric from memory; a homemade one is an asset marked as such, checked by the critic.

## Older runs

An experiment started before this design keeps its flow (`Experiment.flow` absent: contract, pilot, full). New
experiments, and a new experiment of a reopened run, use the new one (`flow: "develop"`). Every reader of
`Experiment.step` allows for both. A legacy-only run keeps its paper gate. For new work under an older brief,
the PI derives its comparisons from the approved question, evidence and frozen plan. Surface an ambiguity through the
advisor before development. A mixed paper labels the origin of the older results, including a pilot-only verdict.

## Changes to other designs

- `2026-11-25-agentduo-research-experiments-paper-design.md`: the contract before code, pilot and full batches, and the
  verdict on the pilot are the older flow; this design replaces them for new experiments.
- `2026-12-07-agentduo-research-reviewer-design.md`: a `code` item after confirmation is a deviation (as above); an
  `experiment` item is a new experiment through this flow (protocol, assets, development, confirmation).
- `2026-12-01-agentduo-research-autopilot-design.md`: the autopilot's rules above.

## State and screens

- `ResearchBrief` records the intended contribution and required comparisons alongside its question. The run keeps
  the current evidence for each comparison, the critic's assessment, any outstanding measurement, and the shared
  history of test exposure. The gate and the draft use the same record for the selected experiments.
- `Experiment` records `flow`, `rounds`, `method`, `testLooks` and `deviations`. Each accepted round points to the
  recoverable copy and measurements for its protocol version. The selected round and patience count survive resume.
  `ExperimentStep` gains `assets`, `asset_review`, `develop`, `confirm`, `confirm_review`, `extended` and
  `extended_review`.
  `Batch.kind` gains `assets`, `dev`, `confirm` and `extended`. The asset ledger lives in `ResearchState.assets`.
- Jobs: "I1: assets", "I1: round 3 (v3)", "I1: round 3 review", "I1: confirm"; progress "I1: developing, round 3,
  best NMI 0.71 on dev (target 0.70)".
- Dossier: `experiments/ASSETS.md`, `experiments/<idea>/DEVELOPMENT.md`, both through `writeDossierFile`.
- OpenAI-strict schemas cover the brief comparisons, their mapping in the contract, `research_dev_proposal`, the
  engineer's `assets` result, the PI's evidence for each comparison, its critic check and the main claims' evidence
  in the draft. The critic's findings gain `protocol`.

## Tests

Scenarios in `packages/engine/test/research/research.test.ts`, the fake agent scripting each turn by occasion:

- The field protocol: the project's file wins; a finding citing a slug the text lacks is refused and retried.
- Assets: `assets.json` read into the ledger; a dataset short of `needs` goes back to the PI as a protocol revision
  before any development; a baseline that does not reproduce its number likewise; the frozen checksums checked before a
  later batch, a changed split file stops it.
- Development under one setup approval reuses matching baseline runs. Three closed rounds of sub-threshold gains
  trigger the stall question. A cheap one-seed win that disappears on paired seeds leaves the incumbent in place.
  A primary gain that violates a secondary constraint loses to a feasible incumbent. A joint target met on paired
  seeds triggers the target question. “More rounds”, “Change direction” and “Stop this idea” keep their stated effects.
- On a revised split or metric, preserve the old scores, remeasure the saved incumbent and baselines, and restart
  patience. A higher number under the new protocol cannot displace an old incumbent by cross-version comparison.
- Test isolation covers a dev command that names test, a leak found in review, and the exposed results informing a
  second idea or a post-review correction. Resuming retains the exposure. Fresh disjoint data allows independent
  confirmation. With none available the evidence and draft carry the limitation.
- Confirmation restores the selected copy even after the working directory changes or the run resumes. A mismatched
  copy stops dispatch. A crashed confirm run retries its original seed without duplicating a successful measurement
  or test look. A code change after scoring is a deviation and preserves the earlier verdict.
- A rule referencing an extended operand fails contract review. A complete core batch gets its verdict while an
  extended ablation is pending. A missing core metric is named and routed back even if the run has other metrics.
  When the missing result returns, only the affected comparison is reassessed. Resuming queues its work once.
- At the paper gate, omit a selected idea's only evidence for one part of the question and verify that the paper
  leaves that part open. A draft grounding a main conclusion solely in a `dev:` or extended value goes back to the PI.
- Autopilot: target met → confirm; stalled → change direction, then confirm.
- An older run's experiment keeps contract, pilot and full.
- `max_compute_hours: null` sets no limit.

**End-to-end acceptance.** Use a small deterministic stream fixture with separate dev and test samples and a baseline
with known quality and peak memory. Start at the brief asking whether memory can be reduced while preserving quality.
Drive the fake agents through real run and evaluator subprocesses. In v1 the log shows retained state growing and the
method loses to the baseline. The PI cites the log, v2 changes how that state is discarded, and v3 tries a more
aggressive change that loses quality. Script “More rounds” if v2 meets the target early, then reach the stall decision
with v2 still selected. Resume with later code in the working folder. Assert that the confirm job ran v2 on untouched
test data and that the abstract reports its lower peak memory and retained quality from those core results.
Run the same dev history with a second
test fixture where v2 fails the quality comparison. The paper must report that the proposed trade-off failed on test
and cite both measurements. Neither run needs a reviewer to reach the paper.

## Not in this design

- Sandboxing the test split: agentduo checks names, checksums and the critic's reading of the code; it cannot make a
  file unreadable to code it runs.
- Field protocols other than agentduo's machine-learning one: a user writes their own `PROTOCOL.md`.
- Hyperparameter search frameworks, multiple-comparison corrections, power analysis: the protocol's `tuning` and
  `stats` items say what the team does; agentduo does not run them.

## Order for the plan

The change is large; build it in three parts, each shippable:

1. The brief's required comparisons, their mapping into the protocol, the field protocol, the asset step and ledger,
   and the engineer's instructions. Keep the existing path for already-started experiments.
2. Development rounds and saved candidates, paired selection and patience, confirmation of the core runs, exposure
   tracking, the autopilot's rules and the optional hours limit.
3. Extended runs, the check for missing evidence, targeted work before drafting, the paper's evidence and dossier
   files. Verify both end-to-end outcomes from the brief through the abstract.
