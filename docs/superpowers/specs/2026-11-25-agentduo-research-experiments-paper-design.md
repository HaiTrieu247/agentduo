# agentduo: Research mode, phases 2 and 3 (experiments and a paper)

Status: implemented. Builds on `2026-11-20-agentduo-research-design.md` (phase 1: from a question to a signed dossier),
whose six rules, roles, ledgers and orchestration it keeps. The design was agreed in chat on 2026-11-25, one question
and one section at a time; the spec and plan review gates were skipped at the user's request. The autopilot
(`2026-12-01-agentduo-research-autopilot-design.md`) answers these stops by fixed rules when the user turns it on at
the gate to the experiments, and runs batches on a server over SSH. Since 2026-12-07, a new experiment follows
`2026-12-07-agentduo-research-develop-confirm-design.md` instead of this design's contract, pilot and full batch: the
protocol and its assets are frozen first, the method is developed on dev, and the selected version is confirmed on
test; an experiment started before keeps the flow described here. Since 2026-12-07 too, when the approved paper setup
names a venue and the team has a reviewer, phase 3 goes on after the paper's review rounds with a simulated conference
review of the kept version (`2026-12-07-agentduo-research-reviewer-design.md`): outside readers, the authors' response,
a meta-review, the critic's sorting, the work you approve (text, literature, a code correction, an added experiment) and
one more rewrite; a setup without a venue, or a team with no reviewer, finishes as described here.

## Problem

Phase 1 ends with plans whose success and failure criteria are fixed before any result exists. Nothing tests them, and
nothing turns what was found into a paper. Agents asked to do either in one turn quietly change the evaluation (6 of 24
executed ideas, arXiv 2506.20803), report numbers no run produced, and accept their own work.

## What the user gets

After the dossier, a research run can go on, one phase at a time, and only when the user says so:

- **Phase 2, experiments:** for each frozen plan the user picks, a contract and an evaluator fixed before any result,
  code, a pilot batch and a full batch of runs (each batch shown and approved before anything runs, on this machine or
  elsewhere), and a verdict agentduo computes itself: supported, refuted or inconclusive.
- **Phase 3, a paper:** one LaTeX paper on the results the user picks, every citation from the source ledger, every
  number from the run ledger, reviewed by a critic on the other CLI who reads the process, kept only when its score rises.

## Stages and gates

```
Phase 1 (unchanged) → signature → REPORT.md → the advisor's last answer
  Gate 1→2 (when a plan is frozen and the dossier is in the folder): "Go on to experiments?" [I1] [I3] | Stop here
Phase 2: run setup (approved) → per idea: contract → evaluator check → code → pilot → review → full → audit → verdict
  → the advisor's last answer of the phase (EXPERIMENTS.md)
  Gate 2→3 (when an experiment has a verdict): "Go on to the paper?" [I1 supported] [I3 refuted] | Stop here
Phase 3: paper setup (approved) → draft → agentduo's checks → compile → review rounds → the best version → DONE
```

- A gate is an approval of agentduo's (source `research`, through the decider and the broker), multi-select over what
  may go on, with "Stop here". It can be put off; `/resume` asks it again. "Stop here" ends the run (`DONE`), keeping
  everything. A refuted idea can go into the paper: a refuted idea is a result.
- `/research continue` asks the next gate again for this conversation's own run: a run that stopped at a gate, or one
  that ended phase 1 before phases 2 and 3 existed. A run with contested plans is asked about them first (the research
  design's "Contested plans"), and a run that ended phase 2 with contested contracts, before any gate to the paper, is
  asked about those (`Experiments.reopenContested`): phase 2 ends again, its `EXPERIMENTS.md` and last answer written
  anew, then the gate to the paper. A run with an experiment stopped at the fix limit is asked about it again
  (`reopenFixes`), also after its paper (added 2026-12-04, see step 7). A run whose paper is written (and nothing else
  to reopen) is asked the gate to the paper again (added 2026-12-07, `PaperStage.reopen`: back to the end of phase 2,
  `reopenedAfter` past the gates so far, phase 3's last answer and milestone owed again), for a new paper: going on sets
  the one written aside in `paper-<n>/` (`setAside`), and every new paper after an earlier one asks its paper setup
  again (`approvedPaperSetup` cleared): the same one, or the advisor's new version when you ask for a change (anonymous
  authors for a blind review, a venue's template). Your words at the gate reach the advisor before the setup is asked
  (it waits while they are unread), and the advisor is told the setup in force and the papers set aside. "Stop here"
  leaves the paper as it is; `/research continue` asks again.
- `state.stage` (1, 2, 3) is where the run is; `state.gates` records each answer. Phases: `EXPERIMENTS` and `PAPER`
  after `DOSSIER`. `DONE` follows "Stop here" or the paper.
- Each phase ends the same way: the advisor tells you what came of it, then the gate. REPORT.md gains agentduo's numbers
  of the phase. (Revised 2026-11-30: phases 2 and 3 ended with agentduo's English text, and a hand-over said nothing in
  the chat; the user asked for a summary in their language at each milestone.) A milestone is an advisor turn of its own
  (`MILESTONES`: `handover`, `experiments_done`, `paper_done`, action `none`, a message required), recorded in
  `state.told` (`handover:<ids>`, `phase 2`, `phase 3`); `tell` posts one message, the advisor's words and then agentduo's
  facts and links (`handoverFacts`, `experimentsFacts`, `paperFacts`). What follows it waits for it: the outputs asked
  for after a hand-over, the gate after phase 2, `DONE` after phase 3. A turn that fails is told in agentduo's words
  (`experimentsAnswer`, `paperAnswer`, a warning first), so the run goes on. Phase 2's verdicts stay agentduo's: the
  advisor is given them (`verdictsSection`) and explains them. A run saved before counts the phases it ended as told.
  Phase 1's summary (the chat's last word on it) also says each frozen plan's idea, steps, data and source, baselines
  and metrics (`frozenPlansSection` in its prompt).

## Roles

A fifth role, `engineer`: writes an experiment's code and proposes its batches. Default: one on each CLI. A run whose
configuration has none (one that began before phase 2) uses its scouts as engineers. The PI writes the contract, the
evaluator and the paper; a critic on another CLI than the author checks the contract, reviews the pilot, audits the full
batch and reviews the paper.

## Phase 2: experiments

### Run setup

Right after gate 1→2, the advisor asks how and where to run (action `questions`), then writes a run setup (action
`run_setup`), which the user approves or sends back (like the brief). A fact only the user can write (the CPU's cores,
the memory, the GPU's model, hours) is an open question, with no options (revised 2026-11-27): the answer carries only
the chosen option's label and the user's words, never an option's description, so a detail asked inside an option
never arrived. Hours in all are asked only when runs are on this machine (`max_compute_hours` counts it alone).
The questions come in order (revised 2026-11-30): where the runs go first, as a question of its own whose options ask
for the hardware there (the user writes it with the choice); then only what that leaves open, about the places chosen.
Questions asked together never depend on one another (`QUESTION_FORM`): a run of 2026-11-29 asked "where?" and "if
here, how many cores?" at once, and the user, who chose a server, had to answer the second for the server. The advisor
is told this machine's system, CPU and memory as agentduo reads them (`thisMachine`; never its GPU). With no
experiment's run on this machine, `local.hardware` is null and nothing about it is asked (`setupProblems` wants it only
when an idea runs here), and `max_run_minutes` may be null: no limit (before, "no limit" became 2147483647 minutes).

| Field | Holds |
|---|---|
| `local` | this machine: hardware (null with no run here), environment (an existing conda env, or a venv the engineer makes), notes |
| `elsewhere` | `none`, `colab`, `server` or `cluster`, how one runs there, its hardware |
| `ideas[]` | per idea: where the pilot and the full batch run by default, and the code's form (`scripts`, `notebook`, `slurm`) |
| `handover` | batches run elsewhere: `each` on its own as soon as it is ready, or `together` (every experiment's pilots at once, then every full batch); an older setup has none: `each` |
| `data` | where the data comes from and where it goes |
| `max_run_minutes`, `max_compute_hours` | a run's time limit on this machine (null: none); the hours of runs on this machine in all |

The approval shows each plan's own compute next to it. A message to the advisor may lead to a new setup version, which
is approved again and applies to the batches not yet run: approving it asks again about every batch it changes (where it
runs, or how it is handed over) that has not run (queued here, or handed over with nothing brought back), and an open
batch or outputs question is closed when the advisor writes it (`reopen`, revised 2026-11-30).

**Your words on a decision** (revised 2026-11-30). Words alone on a batch, the evaluator check or a batch's outputs go
to the advisor, which acts on them, not only answers: a question is answered and the decision asked again after its
turn; a change of where or how the runs go, or of the hand-over, is a new run setup (action `run_setup`); a change of a
waiting batch goes back to its author with what to change (action `send_back`, allowed while a batch waits, checked by
`sendBackProblems`). The advisor never decides a batch: approving runs is the user's. Before, it could only answer, so
a user who asked for everything at once (a setup note the flow could not express) was asked the same question again.

### One experiment

Each chosen idea gets `research/<slug>/experiments/<idea>/` (`eval/`, `code/`, `runs/R…/`) and goes through:

1. **Contract** (PI, `research_contract`): the metrics (key, what it measures, which way is better), the required runs
   (name, kind: `baseline`, `idea` or `ablation`), the seeds, how seeds aggregate (`mean`, `median`), and the verdict
   rule: `supports` and `refutes`, each a list of clauses `of.metric op (value | vs.metric + margin)`. The PI writes the
   evaluator into `eval/` (its turn writes files there), with a command (`{outputs}`, `{metrics}` placeholders) that
   reads a run's outputs and writes `metrics.json`, plus two output folders of its own: `sample` (a run's output) and
   `wrong` (an output that must not satisfy `supports`).
2. **Contract check** (critic on another CLI than the PI, `research_contract_check`): the rule says what the frozen
   plan's *supports* and *refutes* say, no looser; the evaluator computes the metrics as the plan defines them. `revise`
   goes back to 1, at most `max_contract_rounds`; then the contract is contested and the experiment ends inconclusive.
   `until_agreed` goes on until a version passes both checks, and ends once two versions in a row leave no fewer
   problems (a revise's blocking issues, or one for a failed evaluator check).
   A contested contract (`Experiment.contested`; an older run's is read from its `ended`, `contractContested`) the
   user was not asked about at its latest version (`roundsAsked`) is asked about (revised 2026-11-27, `waiting.kind`
   `contracts`, the experiments as its subject): *One more version*, *Until agreed* or *Leave contested*, and with
   several, which of them, as for contested plans. One sent back goes on at step `contract` with `allowed` (one more
   version, or `until_agreed`) over the run's limit, the user's words reach the PI with it (`contractNote`), and words
   alone ask for one more version. Phase 2 ends only once every contested contract was asked about.
   A revision (revised 2026-12-04, as plans: the research design's "Revisions") changes only what it owes: the check's
   issues, the user's words (answered as `user`) and a failed evaluator check (`evaluator_check`). It keeps every other
   key of the contract and every file of eval/ as they were, and each answer names the parts it changed (`evaluator`
   for eval/'s files, compared by digest before and after the PI's turn, `Experiment.evalChanges`); a change no answer
   names is refused. The next check is shown the changes line by line, the contract's and eval/'s files' (`evalDiffs`),
   not the contract again when its session was given the version before; it reviews the revision, not the contract
   anew: it keeps an id only with `unsettled`, gives a problem a change brings a new key, asks for anything no issue
   asked for to be taken out, and raises nothing on the parts left alone unless critical, with `late_reason`.
3. **Evaluator check:** a batch of agentduo's own (two runs of the evaluator, on `sample` and `wrong`), approved like
   any batch, on this machine. `sample` must yield every metric; `wrong`, standing for every run, must not satisfy `supports` (that rule alone:
   equal scores also make a relative `refutes` hold, which would hide it). A failure goes
   back to the PI with the output (a contract round). Its question (revised 2026-11-30) says that only the evaluator
   runs, and offers *Run on this machine*, *Send it back to the PI* (a contract round; the user's words are its
   `evalFailure`) and *Skip it*. Words alone are for the advisor: they become the user's message, the batch is held
   (`Batch.heldUntil`) until the advisor has answered them, and then asked again. Before, words alone sent it back, so a
   user asking how heavy the check was cost a contract version; the advisor's prompt now lists the batches waiting for a
   decision, with their commands.
4. **Freeze:** agentduo copies `eval/` into the run's folder with its digest. Every later score is computed by that
   copy (in its own folder), so an edit of `eval/` in the workspace changes nothing (agentduo warns). Changing the
   contract after a result exists is a deviation only the user can grant; the paper must mention it.
5. **Code and pilot batch** (engineer, `research_engineer`): code in `code/` in the setup's form, and a batch: runs with
   a name from the contract, kind, purpose, command (run in `code/`, `{out}` is the run's output folder), seed, subset,
   minutes. A pilot runs on a subset: at least the idea and a baseline.
6. **Batches.** agentduo shows the batch (a `batch` document: every run's purpose and command) and asks to approve it
   where the approved setup runs it (*I'll run them on the server*, named by `elsewhere.kind`, or *Run on this
   machine*), then the other place only when the setup uses it at all, *Send it back to <engineer>* (the user's words
   are what to change) and *Skip this batch*. Words alone go to the advisor and hold the batch, as for the evaluator
   check. (Revised 2026-11-30: before, every batch offered both places, and words alone sent it back to its engineer,
   so a user asking what a batch runs got no answer and a new batch, asked again.) Only the listed commands run; a
   changed one is a new batch.
   - *Together* (`handover: together`): a pilot or full batch run elsewhere waits until every experiment that will still
     hand over a batch of its kind elsewhere has one waiting (not held for the advisor), then they are asked at once
     ("Pilot batches", "Full batches"; `handoverGroup`, pure), so the pilots go out together, are reviewed, and the full
     batches go out together. Every hand-over elsewhere, one batch or several, writes `experiments/RUNBOOK.md` and
     `run_all.sh` (through `writeDossierFile`): every command in order, each in its experiment's `code/`, what it prints
     into `log.txt` beside its outputs; the batches handed over together (`Batch.handover`) are asked for their outputs
     at once, after the advisor told the user what the runbook holds (`untold`, `handoverSection`: each run and its
     purpose, what a pilot and a full batch serve). A batch asked again under a new setup is told again when handed over.
   - *This machine:* each run starts detached under a small Node wrapper (`runs/R12/`: `stdout.log`, `stderr.log`,
     `exit.json`), at most `max_parallel_runs` at once, killed after `max_run_minutes`. It survives Esc, a closed app or
     a stopped run; `/resume` reads `exit.json`, waits for a wrapper still alive, and marks one gone without it `lost`.
     `/research abort` kills them.
   - *Elsewhere:* agentduo asks to bring back each run's outputs into `runs/R12/outputs/` and its log into
     `runs/R12/log.txt`, then *Done*; it then scores them here with the frozen evaluator (the question says so, and
     names the experiments folder to copy there and each run's folder here, absolute). Words alone go to the advisor
     (whose prompt lists the outputs awaited and where they go) and hold the question; *Done* while every run's
     folder is empty changes nothing and asks again, saying so (`Batch.nothingBack`). (Revised 2026-11-30: before,
     words alone counted as *Done*, every run failed for want of outputs, and the pilot review started a fix round.)
   - Every finished run is scored by the frozen evaluator (approved with the batch). Hours on this machine count against
     `max_compute_hours`; reaching it stops the run, and `/resume` raises it.
   - *Its environment* (added 2026-12-04, after a run on a server whose pilots all failed on a missing numpy: each
     engineer set its environment up inside its run commands, which start at once, so one run installed while the
     others ran on the system's Python, or left a script for nobody to run; and every such failure cost a pilot fix
     round, so the experiments ended at `max_fix_rounds` before the critic's "make the environment" was acted on). The
     engineer's answer gives `environment` with its batch (null only when the code needs nothing beyond its language):
     the files that list what the code needs (each inside `code/`, there; `environmentProblems`), a `check` that passes
     only when all of it is there, and an `install` (into `code/.venv` unless the setup names an environment). Kept as
     `Batch.env`, it is part of what the question shows and the approval covers (`envLines`). Approved for this machine
     or the server, agentduo runs it in `code/` there before any of the batch's runs, each step a run of the ledger
     (kind `env`, in `Batch.env.runs`, never in `Batch.runs`): the check; when it fails, the install, then the check once
     more (`prepare`, `envState`). The batch's runs start only once a check passed; one step at a time per machine, so
     two installs never write one environment at once; under the server's `setup`, with the runs' time limit, its hours
     counted. A failed install, or a check that fails after it, skips the batch's runs and sends the experiment straight
     back to its engineer with the steps' logs (`envFailure`): no critic turn and no fix round, and the engineer
     proposes the batch again (a new batch, approved again). While the autopilot drives, `ENV_TRIES` (3) such batches of
     one experiment in a row (`envRounds`, reset once one is ready) hand the run back to the user (`hold`: something
     there may need a person, a package only `sudo` installs), and the count starts again. A `.venv` is never copied to or from the server (`push`), so the
     environment made there stays. Handed over elsewhere, `run_all.sh` runs the same steps before a batch's runs and
     leaves them out when its check still fails (its log in `runs/<batch>-environment.log`), and `RUNBOOK.md` lists
     them. A batch's runs are `batchRuns` (never its environment's steps) wherever they are scored, aggregated, reviewed
     or shown. The engineer's prompt now names the server and its setup as the place a batch runs (it said
     "elsewhere"), and says a run that failed for something missing means the check missed it.
7. **Pilot review** (critic on another CLI than the engineer, `research_run_review`): reads the code, logs and metrics:
   `good` (go on), `fix` (the engineer fixes, at most `max_fix_rounds`), `bad` (the experiment stops; its verdict is the
   rule on the pilot, marked as such). A `fix` or `bad` needs a finding of blocking severity whose evidence names a file
   of the experiment that exists (agentduo checks it).

   **The fix limit (revised 2026-12-04).** It was a hard stop: the review past the last round ended the experiment
   *inconclusive*, and nothing reopened it. On the user's autopilot run the pilot reviews went 7, 7, 4 blocking findings
   (the first a failed install, from before the environment step) and the experiment ended at 2 rounds with 4 open,
   before any full batch; the paper then reported an "inconclusive" verdict taken from sizing runs. The user asked to go
   on fixing until there is a result. Now:
   - `max_fix_rounds` takes `until_agreed` too (or 0): rounds go on until the critic passes the pilot (or the audit), and
     stop once two reviews of that kind in a row leave no fewer blocking findings (`stalled`, `research/rounds.ts`).
   - A review past the limit (`fixesOver`: `fixRounds` above `fixAllowed ?? max_fix_rounds`, or stalled) stops the
     experiment **without a verdict** (`stopAtFixes`, `fixStopped: pilot | audit`; `ended` names the rounds, and an
     audit's unaudited verdict): a pilot that needs a fix tests nothing yet, and a full batch the audit still sends back
     has a verdict nobody found sound. *Inconclusive* is only what the contract's rule says of a full batch.
   - You are asked **Fixes** (`askFixes`, kind `fixes`, like a contested contract): the batch, the rounds, the blocking
     findings open and the count per review; *One more round* (`fixAllowed` = the rounds so far), *Until agreed*, *Leave
     without a verdict*; your words go to the engineer's next turn (`fixNote`). Going on sends it back to the step the
     review came from (`code` for a pilot, `full` for an audit), where the engineer answers that review's findings. The
     contract and the evaluator stay frozen. The autopilot answers *Until agreed*, then *Leave* when that was tried.
   - `/research continue` asks again (`fixable`, `reopenFixes`), on a run done at phase 2 or 3, an older run's
     experiment included (recognized by its `ended`; its "inconclusive" is dropped when it goes on). Phase 2 goes on,
     ends anew, and the gate to the paper is asked again (`reopenedAfter`: the gates before it are not looked at). A
     paper already written is set aside when the next starts (`PaperStage.setAside`: the dossier's `paper/` and the run's
     drafts to `paper-<n>/`, `written.files` with them, `state.earlierPapers`).
8. **Full batch** (engineer): every required run × seed, not a subset. Approved, run, scored.
9. **Verdict** (agentduo, `verdictOf`): `supported` when every `supports` clause holds, `refuted` when every `refutes`
   clause holds, else (both, neither, a missing run or metric) `inconclusive`, with the reasons.
10. **Audit** (critic on another CLI than the engineer, `research_run_review`): reads the process (logs, code, diff,
    the commands against the approved batch). `fix` sends it back to the engineer (a fix round, a new full batch; past the
    limit, step 7's question); `bad` makes the experiment inconclusive; `good` keeps the verdict. An audit never makes a
    result supported.

The run ledger (`state.runs`, `state.batches`, `state.experiments`) records every batch and run (command, where, times,
exit, outputs' digest, metrics, the evaluator's digest) and every decision; agentduo writes `EXPERIMENTS.md` from it.

## Phase 3: the paper

### Paper setup

Right after gate 2→3, the advisor asks and writes a paper setup (action `paper_setup`), approved like the run setup:
the template (`article`, or a folder or class file the user names: copied into `paper/`), the language, the page limit,
anonymous authors (agentduo never writes the user's name), and whether agentduo compiles here (`latexmk -pdf`; approving
the setup approves that command; without `latexmk` it says so and does not compile).

### Writing and checks

The PI writes the paper (`research_paper`): a title, an abstract and sections, each with a kind (`introduction`,
`related_work`, `method`, `setup`, `results`, `discussion`, `limitations`, `conclusion`, `other`) and LaTeX. agentduo
writes the files: `main.tex`, `refs.bib` (the source ledger, keys `S12`), `results.tex` (`\res{I1.idea.acc.mean}`,
`\res{I1.verdict}`…, from the run ledger), `data/<idea>.csv` (for pgfplots), and `\ev{…}`, an empty macro.

Before any agent reads it (`paperProblems`), agentduo checks: every `\cite` key is in the ledger and not `not_found` or
`mismatch`; every `\res` key exists; every `\ev` id exists (`C…`, `S…`, `R…`, `D…`, `code:<path>` under the
experiments); every sentence of the abstract, results, discussion and conclusion points to evidence (`\cite`, `\res` or
`\ev`); no decimal number or percentage is typed in those parts outside `\res`; every deviation is cited (`\ev{D1}`). Then
it compiles (when set): a LaTeX error or a page count over the limit goes back to the PI.

### Review

A critic on another CLI than the PI reviews each version in a fresh session (`research_paper_review`), with the process
at hand (the dossier, the contracts, EXPERIMENTS.md, the runs' folders, the code): scores 1–10 for soundness, evidence,
honesty and clarity, an overall score, and issues. The PI revises; agentduo keeps a revision only when the overall score
rises, or stays equal with no axis lower (PaperOrchestra); otherwise it goes back to the best version and stops. It stops
too at `max_paper_rounds` versions (`until_agreed`: once two reviews in a row find no fewer blocking issues), or when no
blocking issue is left. `REVIEW.md` records every round.

`research/<slug>/paper/` holds `main.tex`, `refs.bib`, `results.tex`, `data/`, `REVIEW.md` and, compiled, `main.pdf`
(compiled in the run's folder; only the PDF is copied). The run's last answer is short: the advisor says everything is
done and to read the paper, and agentduo adds the link (the PDF when compiled, else `main.tex`). The title, the abstract,
the files and what the user should check themselves are in REPORT.md (`paperNumbers`), the scores round by round in
`REVIEW.md`.

## Configuration

- `research.members` takes role `engineer` (optional; default: one per CLI).
- `research.limits`: `max_contract_rounds` (2), `max_fix_rounds` (2), `max_parallel_runs` (1), `max_paper_rounds` (3),
  `max_compute_hours` (24: the cap when a setup names none). Settings → Research shows them; next-run, as the others.
  `max_contract_rounds`, `max_paper_rounds` and `max_fix_rounds` also take `until_agreed` (the *Until agreed* box).
- No new dependency; LaTeX is the user's `latexmk`, found on PATH.

## Surfaces

- Protocol 16: `research.run` (a run of the ledger, whole, as it changes), `research.progress` (the card's step line),
  and documents of kind `setup`, `batch`, `experiments`, `paper`.
- Each run is a row in the chat (`kind: "exprun"`): its id, idea, batch and name; state, where, time, exit, metrics;
  opened, its command, folder and logs. The CLI prints a line per state.
- `/research continue [run]`; `/research status` lists the experiments and the paper.
- `/research undo` removes what agentduo wrote (the dossier, EXPERIMENTS.md, the paper's files) while unchanged, and
  keeps `experiments/`: its code and outputs are the agents' and the runs'.

## Tests

- **Pure:** the rule and the verdict; contract, engineer, review and paper checks; `refs.bib`, the macros and the CSV;
  the review acceptance; the run wrapper's exit records.
- **Scenarios** (fake agents that write files, real subprocesses: `node` scripts as runs and as the evaluator): the
  whole way from gate 1→2 to the paper; "Stop here" at each gate; an evaluator edited after the freeze; a batch run
  elsewhere and brought back; a run still alive after a stop, read on resume; an audit that sends the code back; a
  review score that falls; no `latexmk`; `/research continue` on a finished run; a batch's environment readied on the
  server (check, install, check again; the full batch's check passes at once), one that cannot be readied (back to the
  engineer with its logs, no review, no fix round), the autopilot handing the run back after `ENV_TRIES` of them, and
  `run_all.sh` readying it elsewhere; a pilot past the fix limit asked about and going on until agreed; an audit left
  without a verdict, then `/research continue` and one more round; an older run's "inconclusive" pilot reopened after
  its paper, the paper set aside and written again.
- **e2e desktop:** a gate and a batch approval.
