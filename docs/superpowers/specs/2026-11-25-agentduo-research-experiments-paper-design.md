# agentduo: Research mode, phases 2 and 3 (experiments and a paper)

Status: implemented. Builds on `2026-11-20-agentduo-research-design.md` (phase 1: from a question to a signed dossier),
whose six rules, roles, ledgers and orchestration it keeps. The design was agreed in chat on 2026-11-25, one question
and one section at a time; the spec and plan review gates were skipped at the user's request.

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
  that ended phase 1 before phases 2 and 3 existed.
- `state.stage` (1, 2, 3) is where the run is; `state.gates` records each answer. Phases: `EXPERIMENTS` and `PAPER`
  after `DOSSIER`. `DONE` follows "Stop here" or the paper.
- Each phase ends the same way: the advisor's last answer of the phase (agentduo's words and the phase's links, posted as
  the advisor's message), then the gate. REPORT.md gains agentduo's numbers of the phase.

## Roles

A fifth role, `engineer`: writes an experiment's code and proposes its batches. Default: one on each CLI. A run whose
configuration has none (one that began before phase 2) uses its scouts as engineers. The PI writes the contract, the
evaluator and the paper; a critic on another CLI than the author checks the contract, reviews the pilot, audits the full
batch and reviews the paper.

## Phase 2: experiments

### Run setup

Right after gate 1→2, the advisor asks how and where to run (action `questions`), then writes a run setup (action
`run_setup`), which the user approves or sends back (like the brief):

| Field | Holds |
|---|---|
| `local` | this machine: hardware, environment (an existing conda env, or a venv the engineer makes), notes |
| `elsewhere` | `none`, `colab`, `server` or `cluster`, how one runs there, its hardware |
| `ideas[]` | per idea: where the pilot and the full batch run by default, and the code's form (`scripts`, `notebook`, `slurm`) |
| `data` | where the data comes from and where it goes |
| `max_run_minutes`, `max_compute_hours` | a run's time limit; the hours of runs on this machine in all |

The approval shows each plan's own compute next to it. A message to the advisor may lead to a new setup version, which
is approved again and applies to the batches not yet run.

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
3. **Evaluator check:** a batch of agentduo's own (two runs of the evaluator, on `sample` and `wrong`), approved like
   any batch, on this machine. `sample` must yield every metric; `wrong`, standing for every run, must not satisfy `supports` (that rule alone:
   equal scores also make a relative `refutes` hold, which would hide it). A failure goes
   back to the PI with the output (a contract round).
4. **Freeze:** agentduo copies `eval/` into the run's folder with its digest. Every later score is computed by that
   copy (in its own folder), so an edit of `eval/` in the workspace changes nothing (agentduo warns). Changing the
   contract after a result exists is a deviation only the user can grant; the paper must mention it.
5. **Code and pilot batch** (engineer, `research_engineer`): code in `code/` in the setup's form, and a batch: runs with
   a name from the contract, kind, purpose, command (run in `code/`, `{out}` is the run's output folder), seed, subset,
   minutes. A pilot runs on a subset: at least the idea and a baseline.
6. **Batches.** agentduo shows the batch (a `batch` document: every command) and asks: *Run on this machine*, *I'll
   run them elsewhere*, *Skip this batch*; the setup's choice comes first. Only the listed commands run; a changed one is
   a new batch.
   - *This machine:* each run starts detached under a small Node wrapper (`runs/R12/`: `stdout.log`, `stderr.log`,
     `exit.json`), at most `max_parallel_runs` at once, killed after `max_run_minutes`. It survives Esc, a closed app or
     a stopped run; `/resume` reads `exit.json`, waits for a wrapper still alive, and marks one gone without it `lost`.
     `/research abort` kills them.
   - *Elsewhere:* agentduo asks to bring back each run's outputs into `runs/R12/outputs/` and its log into
     `runs/R12/log.txt`, then *Done*; it then scores them here with the frozen evaluator (the question says so).
   - Every finished run is scored by the frozen evaluator (approved with the batch). Hours on this machine count against
     `max_compute_hours`; reaching it stops the run, and `/resume` raises it.
7. **Pilot review** (critic on another CLI than the engineer, `research_run_review`): reads the code, logs and metrics:
   `good` (go on), `fix` (the engineer fixes, at most `max_fix_rounds`, then the experiment ends inconclusive), `bad` (the
   experiment stops; its verdict is the rule on the pilot, marked as such). A `fix` or `bad` needs a finding of blocking
   severity whose evidence names a file of the experiment that exists (agentduo checks it).
8. **Full batch** (engineer): every required run × seed, not a subset. Approved, run, scored.
9. **Verdict** (agentduo, `verdictOf`): `supported` when every `supports` clause holds, `refuted` when every `refutes`
   clause holds, else (both, neither, a missing run or metric) `inconclusive`, with the reasons.
10. **Audit** (critic on another CLI than the engineer, `research_run_review`): reads the process (logs, code, diff,
    the commands against the approved batch). `fix` sends it back to the engineer (a fix round, a new full batch); `bad`
    makes the experiment inconclusive; `good` keeps the verdict. An audit never makes a result supported.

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
too at `max_paper_rounds` versions, or when no blocking issue is left. `REVIEW.md` records every round.

`research/<slug>/paper/` holds `main.tex`, `refs.bib`, `results.tex`, `data/`, `REVIEW.md` and, compiled, `main.pdf`
(compiled in the run's folder; only the PDF is copied). The advisor's last answer gives the abstract, the links, the
scores round by round, and what the user should check themselves.

## Configuration

- `research.members` takes role `engineer` (optional; default: one per CLI).
- `research.limits`: `max_contract_rounds` (2), `max_fix_rounds` (2), `max_parallel_runs` (1), `max_paper_rounds` (3),
  `max_compute_hours` (24: the cap when a setup names none). Settings → Research shows them; next-run, as the others.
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
  review score that falls; no `latexmk`; `/research continue` on a finished run.
- **e2e desktop:** a gate and a batch approval.
