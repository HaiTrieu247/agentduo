# Plan: research reviewer (simulated conference review)

Spec: `docs/superpowers/specs/2026-12-07-agentduo-research-reviewer-design.md`. Implemented on main, uncommitted.
Tests: `npx vitest run packages/engine/test/research` after each step; `npm test` and `npm run typecheck` at each
part's end; the desktop's `npm --prefix apps/desktop run typecheck` and its tests when Settings changes.

## Decisions taken before building (the spec's "Risks to settle in the plan", and its open points)

- **Feedback ids are `RC1`, `RC2`…**, not `F…`: develop-confirm's follow-ups already own F ids (also `\ev{F1}` in a
  draft). A review experiment is `I1-RC5`.
- **A review experiment's `idea` is its own id** (`I1-RC5`): the ~250 readers of `e.idea` as the experiment's identity
  (job units, folders, `resultValues` keys, the gate, the documents) stay as they are. Only the ~20 lookups of its plan,
  its idea's title and its run-setup entry go through helpers (`planIdea(s, e)`: `e.review?.parent ?? e.idea`).
  `Experiment.review = { parent, feedback: string[], request, comparison, claim }`.
- **Only a setup with a venue is reviewed.** `PaperSetup` gains `venue` (a rubric id), `contribution` (NeurIPS's type,
  else null) and `supplements` (dossier paths). A run whose approved setup has no `venue` (older), or whose team has no
  reviewer, finishes as before.
- **Rubrics are data** (`research/paper/rubrics.ts`), pinned into `Paper.rebuttal.rubric` (a copy, with its
  `revision`) when the review starts: a resumed review reads the copy, never the module.
- **Fresh calls**: `CrewCall.persist: false` makes `callMember` keep no session and resume none (the runner then adds
  `--ephemeral` / `--no-session-persistence`). `ResearchRun.call` gains `fresh` and `identity` (the chair's fixed
  identity, not the critic's team one). Readers and the chair run in folders of their own under the run's store
  (`review/<paper>/<member>/`), each with a private copy of the packet.
- **The packet** is built once from `Paper.best`: `paper.pdf` when the kept version compiled, else `paper.md`, a
  reader-facing copy (resolved `\res`, numbered references to cited sources only, `\ev`, comments and labels stripped,
  tables as rows, each figure noted as not rendered with its caption); plus the setup's supplements as
  `supplementary/<n>-<name>`. `Rebuttal.packet` lists each file and its SHA-256 and a digest of the list. The PI's
  rewrite starts from `Rebuttal.source`, a copy of the kept `PaperBody`.

## Part 1: rubrics, the reviewer role, fresh calls

- [x] rubrics.ts: three presets (criteria, scales, recommendation values and labels, confidence, contribution types, sources)
- [x] paper setup: venue, contribution, supplements (model, advisor schema, setupProblems, setupText, question, prompts)
- [x] reviewer role: model, config (zero or more), defaults (two senior, codex + claude), REVIEWER identity, ROLE_WORDS, desktop Settings
- [x] fresh calls: `persist: false` in callMember, `fresh`/`identity` in ResearchRun.call
- [x] tests (`test/research/paper/reviewer.test.ts`; `testConfig` leaves reviewers out unless a test adds them)

## Part 2: the panel

- [x] packet (pdf or reader copy, supplements, manifest, digest, unrendered elements)
- [x] independent reads (`research_reader`, readerProblems, RC ids), NeurIPS initial chair note, author response,
      final reads, meta-review; failures and resume
- [x] READER.md (the panel's part), REPORT.md, jobs and progress lines

Built: `paper/packet.ts` (the reader copy and the packet), `paper/panel.ts` (the checks, RC ids, READER.md's first
part, the verdict line), `paper/panel-prompts.ts`, five strict schemas, and `PaperStage`'s review steps (`startReview`
when the rounds end with a kept version, a setup with a venue and a reviewer in the team; `reviewJobs`; one turn per
step, each in a folder of its own with its own copy of the packet; readers and the chair `fresh`, the chair as
`AREA_CHAIR`). A call that fails after its retries is recorded `{ unavailable }` with a warning, never a failed job;
Esc and a budget stop still throw (`Interrupted`), so the work stays owed for `/resume`. Until Part 3, the meta-review
ends the review (`done`) and the paper's end follows as before, with READER.md and the verdict line in the last answer
and REPORT.md. Tests: `reviewer.test.ts` (packet, checks), `research.test.ts` ("the simulated conference review":
two reviewers on NeurIPS, one on ICLR, failures, no reading, a resume after one reading; and no reviewers).

## Part 3: triage, the revision plan, the rewrite

- [x] triage (`research_review_triage`, triageProblems), `review_in` milestone
- [x] the revision plan question (Approve all / Choose items in pages / Skip), `rebuttal.approved`
- [x] autopilot: `Autopilot.revisions` (form question when a reviewer is in the team), its rule
- [x] the rewrite from `readVersion`, per-version checks of verified errors, eligibility, export, READER.md's second part, the last answer

Built: `paper/revision.ts` (pure: `triageProblems`, `commitTriage` with W and E ids, `revisionQuestion` and
`revisionAnswer` for the pages, `openErrors`, `revisionLine`, READER.md's second part `revisionDoc`), the schemas
`research_review_triage` and `research_revision_review` (the usual review plus each E id's status; its prompt's role is
`research_revision_review`), and in `PaperStage`: the `triage` step (a critic chosen by `chooseCritic`, in the
dossier's folder; READER.md written at once), `deciding` (the advisor's `review_in` milestone first, `s.told` key
`review P1`; nothing proposed is recorded by agentduo without a question), `working` (until Part 4 only text work,
which has no step of its own), `rewriting` (p.status writing/reviewing again; the first version from `Rebuttal.source`,
`owed` = the approved work's feedback ids plus the last review's issues; `exported` starts at `readVersion` only when
there is no verified error; a version is eligible when every E id is resolved in it; rounds counted from
`revisionStart` under `max_paper_rounds`; `stop` sets `p.best` to the exported version, else the version read, and
`unresolved` to the E ids still open in it). Decisions: `revision` (yours or the autopilot's), the owner question
`revision_owner` (asked once the form and the SSH key are settled, when a reviewer is in the team; an older autopilot
has `revisions` absent and leaves the plan to you). Your words on any page go to the advisor and never change the
choice; words alone ask the same page again.

## Part 4: approved work beyond text

- [x] literature: review topics in phase 3 (search, look-up, support check)
- [x] code: reopening an experiment (a deviation after a scored confirm run, exploratory without fresh held-out data)
- [x] experiment: `I1-RC5` through the develop flow in phase 3 (`reworking`)

Built: `paper/work.ts` (`ReviewWork`: while `rebuttal.step` is `working`, `start` begins the approved items beyond text
one at a time, links saved first; `jobs` and `settle` run beside phase 2's machinery, and `startRewrite` waits until
every one has an outcome). Literature: a topic of its own (`Topic.review`), given to a scout that can search ("yes"
first, the least loaded next), surveyed, looked up, checked and fixed by phase 1's jobs (`topicJobs`, now exported by
`board.ts`; `refuteMechanical` from `claims.ts`); its outcome is `verified: S1 is <ident> …: cite it as \cite{S1} where
…` only when agentduo's lookup made the named source citable and a critic found a statement resting on it supported,
else `unverifiable: …` with the sources verified instead. Code: `Experiments.reopenFor` keeps the verdict, method and
protocol on record (`Experiment.reopens`, `Reopen`) and gives the engineer the fault (`reviewFault`, the prompt's "The
fault the simulated review found"); in the develop flow after a look at test it is a deviation only you allow (waiting
kind `correction`, options Allow / Leave, your words alone ask again; the autopilot answers null): code/ is restored
from the method's saved copy, the new confirm batch is asked of you, and D and X ids are recorded (X `by` "the
deviation you allowed (D1)"); a legacy experiment runs its full batch again with an exposure of no files. Experiment:
`Experiments.addReview` adds `I1-RC5` (`Experiment.review`: parent, work, feedback, request, comparison, claim) on its
parent's frozen plan (`planIdea`, `planOf`; `placeOf` falls back to the parent's setup), its contract mapping the one
comparison `RC5` (`reviewComparison`), with an exposure of the parent's test files. Phase 2's machinery runs for it in
stage 3 only while `reworking(s, e)` (`state.ts`; `Experiments.live`): jobs, advance loops, the develop question and
the contested, fix and untold questions; evidence, follow-ups and the gate stay stage 2's. A verdict is exploratory
(`Verdict.exploratory`, `exploratoryOf`) when an exposure covers the test files it ran on (same SHA-256, or no files
and the same idea): `paperComparisons` then leaves the comparison unanswered, the values carry `added`/`exploratory`
(`ValueOrigin`), and EXPERIMENTS.md, the verdicts and the PI's prompt say so (`reviewLines`). An added experiment with a
verdict joins `paper.ideas`. Tests: research.test.ts ("the approved work beyond text": a verified and an unverifiable
source, a legacy reopen, an added experiment) and acceptance.test.ts (the correction in the develop flow; the added
experiment through the develop flow on the parent's data, exploratory, and on fresh test data, not).

## Part 5: acceptance and docs

- [x] the spec's end-to-end case; zero, one and two reviewers; failures; paging; autopilot ownership
- [x] docs: AGENTS.md, README, specs amended

Built: research.test.ts covers the spec's end-to-end case ("the revision after the simulated review"), zero, one (ICLR,
no chair's note) and two reviewers, the chair given no score and nothing of the run, each reader's calls on its own CLI,
a failed reading, final reading and meta-review, no reading at all, a stop after one reading, a resume after the presets
changed (the pinned rubric and contribution still decide the prompts), skip, exhaustion, paging with a restart, both
autopilot owners, and `/research continue` after a review (the reviews set aside with `paper-1/READER.md`, the new
paper reviewed as P2). reviewer.test.ts adds duplicate and missing ids in the response, the final readings and the
sorting, and one work item per thing asked for: `triageProblems` now refuses two items that ask for the same experiment
(its parent and comparison, case and spacing aside), the same experiment's correction or the same work to cite, and the
triage prompt says so. acceptance.test.ts adds a confirmation run of `I1-RC1` lost while agentduo was away (no exit
record, no wrapper): on resume it runs once more in the same batch, and the work ends with one `I1-RC1`; and REPORT.md
shows the exploratory label. Docs: an AGENTS.md bullet, the README's simulated review, this spec's status, and
amendments in the experiments-and-paper and autopilot specs.
