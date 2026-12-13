# Plan: fewer runs in the research develop flow

Approved 2026-12-13 (Part 1). Amends `docs/superpowers/specs/2026-12-07-agentduo-research-develop-confirm-design.md`
and its decisions in `docs/superpowers/plans/2026-12-07-research-develop-confirm.md`.
Tests: `npx vitest run packages/engine/test/research` after each step; `npm test` and `npm run typecheck` at the end.

## Why

The research run `20261209-155848` (improving River's textClust) had one experiment, 611 runs and 41 h of compute, and
was stopped in its second development round:

- Development round 1 took 5 batches (B9–B13), 514 runs, about 31 h of compute and nearly 3 days, to learn that the
  idea lost to its control (0.7076 against 0.7206 on every dev seed).
- Every development batch ran all 24 core runs on every seed: the method's runs, and also the runs that only report
  (memory, the author's package, MStreamF, OSDM, FastStream, sweeps, defaults: 49% of the development hours; memory
  alone, 2 h a run, 28%).
- 247 of the 494 scored development runs gave the same metrics as another seed of the same run: 14 of the 24 runs do
  not depend on the seed (tuned once, or fixed settings), and in B11 a bug made seeds 4–9 repeat seeds 1–3 (146 runs).
- A critic's `fix` ran the whole batch again, first pass and check pass; each asset batch ran all 9 checks again
  (5 batches, 47 runs) when one or two had a problem.
- Runs on the server ran one at a time (the autopilot form named no number, so `max_parallel_runs` 1).

## Principle

Development selects a version; the confirmation gives the verdict. A run that does not serve the selection does not
run in development, and a result already measured is not measured again. Nothing that the verdict rests on is loosened.

## Part 1 (to build now)

### A. Development runs what the selection reads

1. **Decision runs.** agentduo derives them from the frozen contract: the method's own core runs (kind `idea`) and every
   run a `supports` or `constraints` clause names (`of` or `vs`). The engineer still gives a command for every core run
   in a round, but a development batch runs only the decision runs, and the diagnostic runs the round names (a core run
   the PI's proposal or the engineer asks for, each with its reason). The other commands are kept with the round, for
   the rehearsal and the confirmation.
   *Done when:* a development batch's runs are the decision runs and the named diagnostics only; a round's commands for
   the other core runs are kept and reach the confirmation; selection (`classOf`, `beats`) is unchanged.
2. **Check pass:** runs the decision runs only on the check seeds.
   *Done when:* a check pass holds no run outside the decision runs.
3. **Remeasure** (after a protocol revision during development): the selected version runs the decision runs only.
   *Done when:* a remeasure batch holds the decision runs only, and a decision run with no command makes it a round the
   engineer builds, as before.
4. **Rehearsal before the confirmation.** Before the confirmation, the selected version's saved copy runs every other
   core run once, on the first dev seed, on dev. A run that fails goes back to the engineer: a fix there is not a
   deviation (nothing on test was seen), and the rehearsal runs again for what failed. The confirmation starts only once
   every core run has passed the rehearsal or a development batch with this copy.
   *Done when:* no core run's command runs on test for the first time; a failed rehearsal run reaches the engineer and
   records no deviation.

### B. Nothing measured is measured again

5. **Reuse of baselines** from any earlier batch under the same frozen contract version (an earlier attempt of the
   same round included, not only an accepted round), when the run's command is unchanged and it was scored on the seeds
   the round needs.
   *Done when:* a fix of round 1 may reuse a baseline its first attempt scored; the critic's review lists what was
   reused.
6. **A fix runs again only what it affects.** The engineer's fix names the runs its change affects; the others keep
   their results (their command unchanged). The critic sees the list.
   *Done when:* a fixed round's new batch holds only the affected runs (and the decision runs the change touches); the
   round's measures merge the kept results.
7. **Runs that do not depend on the seed run once.** A contract run declares whether it depends on the seed
   (`per_seed`); one that does not runs once (the first seed) and its values count for every seed, in development, the
   rehearsal and the confirmation. A decision run of kind `idea` always depends on the seed.
   *Done when:* the contract schema has the field (strict, nullable for older contracts: absent counts as per seed);
   such a run is filled once per batch; aggregation and missing-measure checks read its one value for every seed.
8. **A seed that is ignored is caught.** When a per-seed run gives identical metrics on two different seeds of a batch,
   agentduo stops the batch's remaining runs and sends it back to the engineer with the runs and seeds named.
   *Done when:* the B11 case (seeds 4–9 equal to 1–3) stops after the first identical pair, with a message saying which.
9. **Asset checks run again only where needed.** A later asset batch runs the checks that failed, were found wanting
   by the review, or whose command or files changed; the others keep their results.
   *Done when:* an asset batch after a review holds only those checks, and the asset ledger keeps the passed ones.

### C. Code review, lighter

10. **The whole code once.** The critic reads the whole code in the first development round (when the harness is
    built); in later rounds it reviews the files changed since the last reviewed copy, with the results.
    *Done when:* a later round's review prompt carries the diff since the last reviewed copy, not the whole code.
11. **A poor result goes to the plan first.** When a round's result is poor, the PI's next proposal checks it against
    the plan first; only when the plan does not explain it does the PI ask for a reading of the code (the critic's).
    *Done when:* the PI's proposal can ask for a code reading, which the critic answers before the next round; the
    prompts say the order.
12. **The confirmation's audit stays** as it is.

### D. Faster on a server

13. **Runs at once on a server are asked.** When runs go to a server, the autopilot form and the run setup must give
    the number of runs at once; it is never 1 by default without being asked.
    *Done when:* an autopilot form for a server without a number asks again; the advisor's run setup for a server
    gives `parallel`.
14. **Measuring runs run alone.** A contract run may be marked `alone` (speed, memory): it runs with no other run of
    its place at the same time.
    *Done when:* the scheduler starts an `alone` run only when nothing else runs there, and nothing else beside it.

## Kept

The confirmation runs every core run on every test seed (once for a run that does not depend on the seed); the verdict
is the contract's rule; dev and test stay apart; deviations and exposures are recorded as before; each phase starts
through its gate; a critic is on another CLI than the author.

## Part 2 (to build after Part 1; asked for 2026-12-13)

### E. A contract in two layers

The PI still writes the whole contract before any code, and the critic checks it whole: the brief's comparisons stay
mapped from the start. What moves is the work the evidence layer costs (reproducing external methods, their assets,
their commands): it is done only once development selected a version, and frozen before the first look at test. An
idea that loses on dev never pays for it.

15. **The layer of a run.** A contract run may say `evidence: true` (strict, nullable; null or false: the decision
    layer): a core run that reports beside the verdict (an external method, a reproduction, a resource measurement no
    rule names). The evidence layer is those runs and every extended run, with their baselines. A run of kind `idea`,
    and a run the rule or a constraint names, is never evidence.
    *Done when:* the schema has the field; `protocolProblems` refuses it on such a run; the contract shows it.
16. **The first freeze is the decision layer's.** The first asset batch fetches the datasets and the decision layer's
    baselines; an evidence baseline is refused there, and the critic's asset review is told it comes later.
    Development needs no command for an evidence run, and a diagnostic is never one.
    *Done when:* a first asset batch naming an evidence baseline is refused, one without it freezes; a round without
    evidence commands runs.
17. **The evidence freeze.** Once you confirm a version, when the evidence layer has baselines the ledger lacks, the
    engineer fetches them in an asset batch of the evidence layer (`Batch.layer`), a critic reviews it, and the freeze
    adds them to the decision layer's assets (`frozen.assets`, `sums`); then the rehearsal, where the engineer writes
    the evidence runs' commands, then the confirmation. A fix goes back to the engineer as for any asset batch.
    *Done when:* a confirmed version with an evidence baseline gets an evidence asset batch before its rehearsal, and
    the confirmation's frozen files hold both layers.
18. **The evidence layer cannot be met.** A bad evidence asset review sends the protocol back to the PI, as now, but
    the revision may change only the evidence layer (its runs, their baselines, the comparisons they settle): agentduo
    refuses a change of the decision layer or of `eval/`. The revised version is checked, its evidence assets fetched,
    and the selected version is confirmed under it with no remeasure (its decision layer is the same).
    *Done when:* a revision that changes a decision part is refused with the part named; one that does not reaches
    the confirmation with `method.contract` the new version.

### F. The server keeps its own queue

19. **Runs handed over, not started one by one.** When runs go to a server, agentduo hands it every run that may
    start (its environment ready) at once: each run's scripts written, a queue entry, and a queue runner of its own
    there (detached, one per research run), which starts them in order, as many at once as the run setup says, an
    `alone` run with nothing beside it. agentduo then only looks, brings back what ended and scores it.
    *Done when:* a batch on a server keeps starting runs while agentduo does not look (tested with the fake server).
20. **Its hours.** The runner stops starting runs once the hours agentduo had left when it handed them over are
    spent (no limit: none), so a sleeping machine never lets a server go past the run's hours.
    *Done when:* a queue with a budget starts no run past it.
21. **Stopping.** Stopping a run on the server (`/research abort`, the identical-seeds stop, an aborted paused run)
    takes it out of the queue first. Esc and a closed app leave the queue going, as running runs already outlive them.
    *Done when:* a stopped run that waited in the queue never starts.

## Decisions taken while building (Part 1)

- **Decision runs** are `decisionRuns(contract)` (`experiments/develop.ts`): the core runs of kind `idea` and every run a
  `supports` or `constraints` clause names. The engineer still writes a command for every core run (`RunTemplate`s,
  kept per round in `DevRound.templates`, and on the method once confirmed: `method.templates`). A diagnostic is a core
  run outside the decision runs, named with its reason by the PI's proposal (`diagnostics`) or the engineer's answer;
  `devBatchProblems` and `devProposalProblems` refuse a decision run, an unknown or repeated name, or an empty reason.
- **Reuse.** Across rounds, a baseline is reused only from an accepted round (a rejected round's scores were the reason
  it was rejected), as before. Within a round, a fix keeps the earlier attempt's results through `Batch.keeps`: the
  engineer names the runs its change affects (`affected`, null for all), and a run not named, with its command
  unchanged and scored on dev, keeps its result; `roundRuns` merges the attempts' kept runs. A batch whose every result
  is kept has no run and settles at once (`batchSettled`).
- **Remeasure** still needs a command for every core run (the round's templates go with it, for the rehearsal); a
  missing one makes it a round the engineer builds, as before. Its batch runs the decision runs only.
- **Rehearsal** (`proposeRehearsal`, `rehearsed`, `fixRehearsal` in `experiments/stage.ts`): a dev batch of pass
  `rehearsal`, on the first dev seed, of the core runs the selected copy has not run on dev (`method.rehearsed` starts
  with the runs its own development batches passed; a baseline reused from another round does not count). A failure
  sets `rehearsalFailure` and goes to the engineer, whose fix makes a new saved copy (`method.copy`, the files listed in
  `method.fixed`, which the confirmation's audit is shown); it is no deviation (no look at test yet). The fix may touch
  decision runs too: the runs whose files or command changed run again in the next rehearsal. Failures count in
  `fixRounds`, with the fix limit's kind `rehearsal` (`stopAtFixes`).
- **`per_seed`** is nullable: null or true counts as per seed. A non-`idea` run with `per_seed: false` is filled once
  (`seedsFor`), and its one value counts for every seed (`spreadSeeds` in the round's measures, `missingMeasures`,
  `verdictOf`'s seed count). `protocolProblems` refuses it on an `idea` run.
- **The identical-seeds stop** (`identicalSeeds`, `seedsIgnored`) checks only runs the contract marks `per_seed: true`
  (a null run may well not depend on the seed), in development batches only: it stops the batch's remaining runs,
  names the run and the two seeds, and counts as a development fix round. In a confirmation it is shown to the audit as
  one of agentduo's findings and stops nothing (test is already looked at).
- **Asset keep** (`AssetsOut.keep`, `keepProblems`): the engineer names the earlier checks it keeps; each must be of the
  same protocol version, done, with every check passed, not cited by the review's evidence (`runs/<id>/`), and its name
  not run again in the batch. Kept checks are `Batch.kept` and count with the batch's own (`keptRuns`).
- **Code reading** reuses the `run_review` job and schema (the critic's turn, `readingTurn`), stored in
  `Experiment.readings`, asked by the PI's `code_reading` (`readingAsked`), at most once per closed round; the PI's
  next proposal is given its findings. A later round's review is given the code since the last reviewed copy
  (`codeSinceReview`, `filesDiff`) instead of reading the whole of `code/`.
- **Runs at once on a server** (D13): a server is driven only through the autopilot, so `RunSetup.parallel` is written
  by `autopilotSetup` from the form, and `parseForm` asks again when a server has no number. `alone` runs
  (`ExpRun.alone`) start only on an empty place, and nothing starts beside them, locally and remotely.

## Decisions taken while building (Part 2)

- **The evidence flag** is `RequiredRun.evidence` (strict, nullable). `evidenceRuns(contract)` is the core runs marked
  true and every extended run; `evidenceBaselines` their `baselines` entries. `protocolProblems` refuses it on a run of
  kind `idea`, on a run a `supports` or `constraints` clause names, and on an extended run (already of the layer).
- **The first asset batch** (`assetsProblems(…, "decision")`) refuses an evidence baseline and wants every other one;
  the evidence batch (`"evidence"`) refuses a dataset and wants every evidence baseline. Development
  (`devBatchProblems`'s `development`) needs no evidence command; a diagnostic of the evidence layer is refused by both
  `devBatchProblems` and `devProposalProblems`.
- **The evidence freeze.** "Confirm" sets `Experiment.layer = "evidence"` and the step `assets` when `evidenceOwed(e)`
  (evidence baselines the frozen ledger lacks) is not empty; an older experiment that fetched every baseline owes
  nothing. The asset batch carries `Batch.layer = "evidence"`; `ledgerOf` gives the frozen decision assets with the
  evidence batch's own (one of the same name replaces). The review's good freezes the merged ledger
  (`frozen.assets`, `sums`), sets `method.contract` to the frozen version and goes to `confirm`. A kept asset run must
  be of the same layer (`keepProblems`).
- **Building the evidence runs** reuses the rehearsal: `proposeRehearsal` finds the evidence runs without a command,
  the engineer's turn gets them as `rehearsal.build`, and `fixRehearsal` records them in `method.built` (the files it
  changed in `method.fixed`, as for a fix); the confirmation's question and its audit say the code was given those runs
  before any test result, not a deviation. Its `affected` keeps the decision runs rehearsed unless it names them.
- **An evidence revision** runs the usual contract loop (check, evaluator check, assets) with `e.layer` still
  `evidence`; `evidenceRevisionProblems` refuses a change of `decisionChanges(methodContract, revision)` (the contract
  without the evidence runs, their baselines, the comparisons and the notes) and any change of `eval/`. No remeasure:
  the step after the freeze is `confirm`, never `develop`.
- **The server queue** (`remote.ts`: `enqueue`, `queueScript`, `poll`, `stopRemote`) replaces `launch`. Every remote
  run, environment steps included, goes through it; a batch's runs are handed over once its environment is ready, one
  environment step at a time, as before. A handed run is `ExpRun.sent` and stays `queued` until a look finds it
  started (`running` from the server's `started`); its compute time is the server's (`exit.json`'s start and end).
- **Its hours.** `queueSettings`: the limit's seconds less `compute.sec` and the running time of local runs, with the
  remote runs agentduo counted listed in `counted`; the runner adds the other runs it started (`start.epoch`,
  `end.epoch`), and starts none once they reach the budget. A look rewrites the settings when they change (the key:
  runs at once, the seconds to the minute, the number counted) and starts the runner again while runs wait. With the
  hours reached and nothing running there, `remoteDue` is false, so the run stops and asks as on this machine
  (`heldByCompute`); `/resume` raises the limit and the next look writes it.
- **Stopping** goes through `cancelRemote` (abort, `skipRuns`, the identical-seeds stop) and `killRuns`: running or
  sent runs; `stopRemote` marks a waiting one `cancelled` and takes its `queued` marker away before it looks for a
  pid, and the runner looks for `cancelled` after it wrote one, so a run is never left starting. A run setup approved
  over another does not reopen a batch with a sent run (it is under way).

## Check after building

Each item above against its *Done when*, the tests named for it, `npm test`, `npm run typecheck`, and the docs
(`AGENTS.md`, the develop-confirm spec, `README.md`).

## Result of the check (2026-12-13)

Tests in `packages/engine/test/research/develop.test.ts` ("fewer runs" blocks) and `autopilot.test.ts`; `npm run
typecheck` and the desktop's pass; `npm test`: 1979 passed, one team test failed once under load and passes alone
(team and crew code unchanged).

- A1 done (decision runs and diagnostics only; every command kept and run by the rehearsal and the confirmation).
- A2 done. A3 done for the batch; a missing command still sends the round to the engineer, as before (now for every
  core run, since the rehearsal needs them).
- A4 done (no core command meets test first; a rehearsal failure goes to the engineer, no deviation).
- B5 partly, by decision: within a round through `keeps`; across rounds still from accepted rounds only.
- B6, B7, B8 done. B9 done as the engineer's `keep`, checked by agentduo; a kept check whose script changed is not
  detected (asset batches keep no copy of `code/`): the critic sees the kept list.
- C10, C11, C12 done (the confirmation's audit also sees identical seeds as agentduo's finding).
- D13 done through the autopilot (the only way to a server). D14 done; tested on this machine, the server's
  scheduler has the same rule untested.

## Result of the check, Part 2 (2026-12-13)

Tests: `packages/engine/test/research/experiments/contract.test.ts` ("the contract's two layers"),
`develop.test.ts` ("the contract's two layers: …"), `experiments/remote.test.ts` (the queue), `research.test.ts` "the
autopilot" (every remote batch through the queue, rsync and tar). The research suite: 22 files, 325 tests pass;
`npm run typecheck` and the desktop's pass; `npm test`: 1990 passed, and the same team test as in Part 1 failed once
under load and passes alone (team and crew code unchanged).

- 15 done: the schema's `evidence`, refused on an idea, a ruled and an extended run, shown in the contract.
- 16 done: a first asset batch naming an evidence baseline is refused, one without it freezes; a round with no evidence
  command runs; a diagnostic of the layer is refused.
- 17 done: a confirmed version with an evidence baseline gets an evidence asset batch (B4) before its rehearsal; the
  engineer builds the run, the rehearsal runs it on dev, and the confirmation's frozen files and ledger hold both layers.
- 18 done: a revision changing `dev_seeds` is refused naming it; the next one, changing the evidence baseline only,
  reaches the confirmation with `method.contract` 2 and no remeasure.
- 19 done: four runs handed over at once start in order, two at once, the alone one by itself, with no look from
  agentduo; the runner ends when nothing waits.
- 20 done: with one second left, the runner starts nothing after a two-second run; a look with more hours (and the run
  counted) starts it again.
- 21 done: a waiting run stopped never starts, the running one is stopped; aborting a paused run (`killRuns`) does the
  same. Esc and a closed app do not touch the queue (they never call a stop).
