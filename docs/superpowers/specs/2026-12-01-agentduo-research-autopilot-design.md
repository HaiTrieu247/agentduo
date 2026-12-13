# agentduo: Research mode autopilot (phases 2 and 3 without the user)

Status: implemented. Builds on `2026-11-25-agentduo-research-experiments-paper-design.md` (phases 2 and 3), whose stops,
gates and checks it keeps: it answers them, it does not remove them. Agreed in chat on 2026-12-01; the spec and plan
review gates were skipped at the user's request. Amended 2026-12-07 by
`2026-12-07-agentduo-research-develop-confirm-design.md`: in the develop flow the run setup approves the evaluator
check, the asset batch and every development batch; the autopilot answers the confirm, extended and follow-up batches as
a full batch, and development's question by its rule (the dev target met: Confirm; stalled: Change direction the first
time, Confirm the second). It never grants a confirmation's fix, which is a deviation. Amended 2026-12-07 again by
`2026-12-07-agentduo-research-reviewer-design.md`: when a reviewer is in the team, it asks once (after its form and the
SSH key) whether it or you approve a simulated review's revision plan (`revisions`); it approves all only when you let
it, and never answers the correction of an experiment's code after its test results were seen (a deviation, yours).

## Problem

Phases 2 and 3 stop for the user about a dozen times: the run setup, each evaluator check, each batch, a contested
contract, the gate to the paper, the paper setup, and, when runs go to a server, the question whether their outputs are
back. A user who wants the research to run on its own (overnight, on a lab server) has to sit through every one, and
copy files to and from the server by hand.

## What the user gets

- At the gate to the experiments, *Autopilot to the paper*: one form (where the runs go, the hours, the budget, the
  paper), then no question until the paper is written or the run has to stop.
- Two places: this machine (agentduo on the server itself, or a laptop), or a server over SSH, where agentduo copies the
  code, starts the runs, notices that they ended and brings their folders back itself.
- `/research autopilot on|off` during a run; a conversation whose run the autopilot drives goes on by itself when it
  opens again; the desktop app keeps the computer awake and tells the user when it ends.

## The form (`research/autopilot.ts`: `formQuestions`, `parseForm`)

Four single-choice questions, each with options and room for words:

| Question | Options | Words |
|---|---|---|
| Where to run | This machine; A server over SSH | `host:folder; setup` (folder default `~/agentduo-runs`; the setup is one line) |
| Hours | 12 h (120 min a run), 24 h (240), 72 h (720) | "30 h, 3 h per run, 2 at once" (English or Vietnamese) |
| Budget | 20M, 50M, 100M tokens | tokens (k, M, triệu…) or dollars ("$40") |
| Paper | As the plans suggest; Anonymous, for review | the venue, the language, the pages |

A host must look like one (`[A-Za-z0-9][A-Za-z0-9._@-]*`: no option can pass as one), a folder must be a plain path, and
the setup one line. An answer that cannot be used asks the form again with the reason at its top. The budget counts from
what the run has used when the form is answered: the token or cost limit becomes used + the form's, calls and minutes
used + the configured allowance, and the hours of runs `compute.sec` + the form's hours. `state.autopilot` keeps it all.

## The rules (`autopilotAnswers`)

Every stop goes through `ask()` → `Approvals.listen`. When the autopilot drives (`on`, not `held`, stage ≥ 2), its
`auto` hook answers the request in a microtask, through the same `decided()` path as the user's answer, so every check
and every record stays the same; no card is shown. Each decision it took is marked `by: "autopilot"` and said in a
`research.autopilot` line.

| Stop | Answer |
|---|---|
| Run setup, paper setup | approve (the advisor writes them without questions; agentduo normalizes the run setup: every batch at the form's place, hand-over `each`, the form's hours and time per run) |
| Evaluator check | run on this machine |
| Batch | at the form's place (`local`, or `remote`), only when the question offers it |
| Contested contract | *Until agreed*; *leave* (the experiment ends without a verdict) when it already had that |
| Experiment stopped at the fix limit (added 2026-12-04) | *Until agreed*; *leave* (no verdict) when it already had that |
| Gate to the paper | every experiment that has a verdict |
| The advisor's questions | left unanswered (the advisor's prompt says to ask none, and its `questions` action is removed) |
| Anything else (the gate to the experiments, outputs the user brings back, the form, the SSH key question) | not answered: the user's |

It never grants a deviation, raises a limit or deletes a file.

Turned on during phase 2 (`/research autopilot on`, its form first; agreed in chat on 2026-12-02), the run setup in
force was written for the user, so its batches may run where the autopilot cannot answer for them (elsewhere, or on no
server). While it drives and the latest setup does not run every batch at its place (`fitsAutopilot`), the stage's first
step writes its own version of that setup (`autopilotSetup`: every batch at the place, its hours, its server), which it
then approves like any. Approving it asks again about the batches it moves that have not run (queued, or handed over
with nothing brought back: `reopen`), and the autopilot answers them. Runs done or running stay as they are.

## Failures and limits

- A job that fails twice: started again after 5, 15 and 45 minutes (`RETRY_MINUTES`), with its failure count forgotten;
  after the third, or at once for a limit, the run stops.
- A limit reached (tokens, cost, calls, minutes, hours of runs), Esc, an unreachable server for 30 minutes:
  `holdAutopilot` sets `held` with the reason, posts it, and the run stops as before
  (`research.finished` `waiting`, with `autopilot: true`). The autopilot never raises a limit: `/resume` does (as for
  any run) and clears `held`, and the autopilot drives again.
- An experiment whose environment could not be readied in `ENV_TRIES` (3) batches in a row (added 2026-12-04; see the
  experiments design, "Its environment"): `hold` sets `held` with the reason and the log's path, the run goes on, and
  its next batch is asked of the user; the count starts again, so `/resume` gives it 3 more. Something there may need a
  person (a package only `sudo` installs), which the autopilot never does.
- Closing the app does not hold it: the conversation's run goes on when it opens again (`Chat.greet`), without raising a
  limit.

## The SSH key (`keyQuestion`, `sshGuide`; agreed in chat on 2026-12-02)

A server is reached with the user's key only, so the autopilot asks about it before it drives:

- Right after a form that names a server, the question **SSH key** (`ssh_key`, never answered by the autopilot): can
  `ssh <host>` log in from here without a password? *Yes, it's set up* (`keyReady`), or *Not yet, show me how*.
- *Not yet*: the guide, then the question again with *Done, check it*, *Run on this machine instead* (`place: local`)
  and *Turn the autopilot off*. Words name another server (`parseRemote`), checked in its place.
- `keyReady` starts the `server` job (`checkServer`: this machine's copier, the login, `timeout` and the copier there,
  the folder). It passes: `checked`, and the autopilot drives. It fails: `keyRefuted` keeps the reason
  (`serverProblem`), shows the guide with it and the step that likely fixes it (`problemHint`), and asks again
  (`guided`); the run never stops for it.
- Until the check passed (`awaitsServer`: stage 2, on, a server, not checked), the autopilot drives nothing:
  `autopiloted` is false, `autopilotAnswers` answers nothing, the advisor's run setup waits, phase 2's own steps ask
  and propose nothing (what they would ask is the autopilot's once it drives), and `remoteDue` starts nothing there. `/research autopilot off` closes the question; `on` asks it again.
- The guide (`sshGuide`) is written for the system agentduo runs on (`guideSystem`: macOS, Windows, Linux), the host in
  every command: look for a key; `ssh-keygen -t ed25519`; put it on the server (`ssh-copy-id`, or on Windows
  `Get-Content … | ssh <host> "umask 077; mkdir -p ~/.ssh; cat >> ~/.ssh/authorized_keys"`); remember the passphrase
  (macOS `ssh-add --apple-use-keychain` and `UseKeychain`; Windows the `ssh-agent` service; Linux `ssh-agent`); a
  `Host` (for `user@host`, one named after it); the check agentduo runs, with what each answer means; what the server
  and this machine need. It is a `research.message` in the advisor's place but not in `state.messages`, so no prompt
  carries it. agentduo only shows it: it never makes a key or writes `~/.ssh`.

## Runs on a server (`research/experiments/remote.ts`)

- `ssh` with `BatchMode=yes` (the user's key or agent only), `ConnectTimeout=20` and keep-alives; scripts go on stdin
  to `sh -s`, so nothing passes through a local shell (tar's copies name their one command of agentduo's, its paths
  plain). `AGENTDUO_SSH`/`AGENTDUO_RSYNC` name other programs (tests).
- Checked once, after the SSH key question (`checkServer`, the `server` job): this machine has the copier, the login
  works, `timeout` and the copier are there, the folder can be made.
- Copies (`transferOf`): `rsync -az -e ssh` from macOS and Linux; from Windows, `tar` through `ssh` (`piped`: Windows 10
  and 11 have both, and rsync would read `C:\` as a host), the server then needing `tar`. `AGENTDUO_TRANSFER` names one.
- `push`: the experiments folder into `<folder>/<run id>/`, every experiment's `runs/` and every `.git` left out.
- `enqueue` (amended 2026-12-13, `docs/superpowers/plans/2026-12-13-research-fewer-runs.md`, Part 2): every run that
  may start (a batch's once its environment is ready there; one environment step at a time) is handed over at once,
  to a queue of the research run's own beside its folder there (`<folder>/<run id>/.agentduo-queue/`). For each run,
  `cmd.sh` (the setup in braces, which ends the run when it fails; `cd` into the command's folder; the approved
  command, as approved), `run.sh` (agentduo's wrapper: `timeout -k 30 <limit> bash cmd.sh`, `stdout.log`, `stderr.log`,
  a TERM trap set before it writes `started`, so a stop at any moment from then on is recorded and one before its
  command starts means the command never runs, `start.epoch` and `end.epoch`, and `exit.json` written through a
  temporary file before it ends), a `queued` marker in its folder, and an entry (its folder, `alone` or not) named by its order. The run is
  `sent` and stays `queued` here until a look finds it started.
- The queue runner (`queue.sh`, one per research run, detached, its pid in `runner/`) starts the entries in order,
  `parallel` at once, a run marked `alone` with nothing beside it and nothing after it until it ended, whether
  agentduo looks or not. Its hours: `budget` is the limit's seconds less what agentduo counted (and its running time
  here), `counted` the runs agentduo brought back; the runner adds the others it started (`start.epoch` to `end.epoch`
  or now) and starts none once they reach it (no limit: no file). It writes a run's pid before it takes its `queued`
  marker away, and ends when nothing waits or runs, or when the budget is spent and nothing runs.
- `poll`, one ssh call for every run running or waiting there: queued while its marker is there; running while the
  wrapper lives and no exit record is there (since its `started`); ended with its record (looked for again once the
  wrapper is gone, since it may have ended between the two looks); lost otherwise. The same call writes the queue's
  settings when they changed (the hours counted or raised, the runs at once) and starts the runner again while runs
  wait and none runs. Each ended run's folder comes back with `fetch` and is scored here with the frozen evaluator, as
  a run on this machine; its start and end are the server's.
- The `remote` job loops hand over, poll, wait (`remotePollMs`, a minute) until something changed; with the hours
  reached and nothing running there, it stops so the run asks (`heldByCompute`). Out of reach: told once, tried every
  minute, and after 30 minutes the run stops (its runs there go on, and the queue keeps starting them within its
  hours; `/resume` looks again). Esc and a closed app leave the queue going.
- A stop (`/research abort`, an abort of a paused run, the identical-seeds stop, a skipped run) goes through
  `stopRemote`: a waiting run is taken out of the queue (`cancelled`, its marker gone; the runner drops it, or stops
  it if it was starting it), and a running one gets `kill -TERM` (its wrapper writes its exit record with
  `error: "stopped"`).
- Slurm, Colab and password logins are out of scope.

## Screens

- `research.autopilot { runId, text, on, held }`: an info line "Autopilot: …" in every chat (protocol 18).
- `research.started` and `research.finished` carry `autopilot: true` when it drives.
- `WorkspaceSession.onAutopilot(conversation, running, ended)`: the desktop keeps the computer from sleeping
  (`powerSaveBlocker`, `prevent-app-suspension`) while any such run runs, and notifies when one is done or stopped (not
  for a stop the user made). A stopped worker ends them all.
- `REPORT.md`'s numbers have a section "The autopilot": its settings, how it ended, every decision it took; the
  advisor's record (`processRecord`) marks them too.

## Tests

`test/research/autopilot.test.ts` (the form, every rule, the SSH key question and each system's guide),
`test/research/experiments/remote.test.ts` (a fake ssh and rsync, `test/helpers/fake-server.ts`: a run handed over with
a setup, several runs, a time limit, a stop, lost, unreachable, the queue starting runs in order and `parallel` at once
with an `alone` one while nothing looks, its hours, a waiting run stopped, an abort of a paused run, the copy without
runs' folders, the tar way, a copier missing here), `test/research/research.test.ts` "the autopilot" (from the gate to DONE with nothing asked after the form; a form
answered again; a retry; a limit and `/resume`; Esc, off and on; every batch on a server, with rsync and with tar; the
guide, then *Done*; a failed check, the guide with its error, another server; *Run on this machine instead*; *Turn the
autopilot off*; turned on later at a pilot handed over to Colab, its own setup, the pilot run on its server), the chat (`/research autopilot`, a run that goes on when its conversation opens), the host session's
hook and the desktop's keep-awake.
