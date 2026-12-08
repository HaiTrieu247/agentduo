# agentduo: Simulated conference review of a research paper

Status: implemented 2026-12-07 (the plan, `docs/superpowers/plans/2026-12-07-research-reviewer.md`, records the
decisions taken while building it: feedback ids are `RC1`, `RC2`… rather than `F…`, which develop–confirm's follow-ups
already own, so a review experiment is `I1-RC5`; it keeps `e.idea` as its own id and reaches its parent's plan through
`planIdea`). Builds on the [experiments and paper design](2026-11-25-agentduo-research-experiments-paper-design.md),
[autopilot](2026-12-01-agentduo-research-autopilot-design.md) and [develop then confirm](2026-12-07-agentduo-research-develop-confirm-design.md)
(implemented 2026-12-07: a `code` item after the confirmation is a deviation, an `experiment` item a new experiment
through that flow, and the submission's results carry their origin from `resultEntries`).

## What the user gets

The internal critic can check the ledger and code. A conference reviewer has to decide whether the submitted paper
itself makes a convincing case. A comparison visible only in the team's logs can explain a result to the critic
while leaving a reviewer unable to evaluate it.

Once the internal critic has chosen a version, agentduo runs one simulated conference review on a frozen submission.
Reviewers independently assess it under one venue's rubric. The PI answers, each reviewer explains their final
recommendation, and an area chair writes a meta-review of that submission. The user then chooses which comments the
team acts on. `paper/READER.md` preserves the initial and final judgments alongside what actually changed in the
exported version. A simulated rejection can be a useful outcome even when the user chooses to keep the paper.

## Choosing the review criteria

Paper setup selects one of three bundled main-track rubrics for machine learning. Use the venue the user named when
supported. Otherwise propose **NeurIPS 2026 Main Track** in the existing setup, showing the venue/year and contribution
type for approval. If the requested track has no preset, identify the available rubric as a proxy in setup and in the
report. All reviewers of one submission use the same rubric. Autopilot follows the same choices through paper setup.

| Pinned rubric | What each reviewer must assess | Overall recommendation |
|---|---|---|
| NeurIPS 2026 Main Track (default) | Quality, clarity, significance and originality, each scored 1–4 and justified. Apply the guidance for the declared contribution type. | 1–6, with borderline reject at 3 and borderline accept at 4. [Main Track Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook) · [Contribution types](https://neurips.cc/Conferences/2026/ReviewerGuidelines) |
| ICML 2026 Main Track | Soundness, presentation, significance and originality, each scored 1–4. Discuss the evidence for the claims, reproducibility, limitations and questions whose answers could change the assessment. | 1–6, with weak reject at 3 and weak accept at 4. [Reviewer instructions](https://icml.cc/Conferences/2026/ReviewerInstructions) |
| ICLR 2026 Conference | Assess soundness, presentation and contribution on a 1–4 scale in the simulation. Explain the problem, motivation, support for the claims and value of the findings, with specific strengths and weaknesses. | 0, 2, 4, 6, 8 or 10, with 4 below and 6 above the acceptance threshold. [Reviewer guide](https://iclr.cc/Conferences/2026/ReviewerGuide) · [Analysis of archived rating scales, Appendix B](https://arxiv.org/html/2611.40199v1) |

For NeurIPS, setup records General, Theory, Use-Inspired, Concept & Feasibility, or Negative Results, according to
the contribution the paper claims. For Negative Results, reviewers look for credible analysis of why a finding
matters and which expectation it changes. A failed experiment alone establishes little. In a theory submission the
reader examines the arguments and assumptions supporting its main result. [NeurIPS contribution guidelines](https://neurips.cc/Conferences/2026/ReviewerGuidelines)

Each preset contains its criterion ids and explanations, the allowed rating values and their meanings, and source
links. Confidence is recorded on a separate 1–5 scale with an explanation of what the reviewer actually checked.
Record relevant limitations and ethics concerns with their basis. Persist the rubric content, revision, contribution
type and source links with the submission so a later software update cannot change a resumed review. These are
agentduo simulations of the published scientific criteria. The report names the preset and its scale.

## Roles

- `ResearchRole` and `RESEARCH_ROLES` gain `reviewer`, optional with zero or more members. For new default rosters add
  two senior reviewers, one on Codex and one on Claude, to get two independent readings. User-defined rosters and
  saved runs keep their members. One reviewer still gets an author response and a meta-review. With zero reviewers
  the paper follows its existing finish path.
- The default `REVIEWER` identity tells the reader to summarize the claimed contribution in its own words, assess
  each criterion, locate the evidence it checked, and identify the issues that determined its recommendation.
  A question names what answer would settle it. Advice can be useful without affecting the recommendation.
  The identity may be overridden in `roles/reviewer/IDENTITY.md`. `ROLE_WORDS` and desktop Settings expose the role.
- The PI writes the author response. An existing critic serves as simulated area chair with only the submission
  and the discussion available to it.
  `chooseCritic` prefers a different CLI from the PI's and records any same-CLI fallback. Internal triage and
  verification use separate calls with the team's evidence. A chair assigns no extra reviewer vote.

## The submission reviewers read

Trigger review once for the kept `Paper.best` version before `finish()`. With no kept version, record that there was
no submission to review. Save the kept paper id, `readVersion`, rubric and a manifest with a digest for each file.
Give every reviewer a private copy of the same submission. Include the
kept PDF and only the supplementary files explicitly designated for submission in paper setup. Give supplements
stable names so that responses can point to an exact appendix, figure or file.

Without a readable PDF, build a reader-facing copy from the kept draft: visible title, abstract, sections, figures,
tables, resolved values and cited references. Strip comments, internal evidence markers, unused result macros and
uncited ledger entries. Record which elements could not be rendered so a reviewer can explain the limit of its
assessment. A missing figure that bears on a claim stays missing. Raw LaTeX sources, the full bibliography, raw run
CSVs, logs and role transcripts stay in the working files unless a specific artifact was selected as a supplement.
The manifest defines what a reviewer may cite as part of the submission. A separate working directory supplies this
context within the CLI's own configured permissions. Keep a private snapshot of the editable source of that same
version for the PI's later rewrite.

## Independent reviews

Each reviewer starts a separate `research_reader` job through `ResearchRun.call`, within `max_parallel`. Pass
`persist: false` through `callMember` to `--ephemeral` or `--no-session-persistence`. Request a fresh session on
every attempt and save no continuation id. Use the existing outside-repository protocol flag when the packet needs
it. Build the prompt from the reviewer identity, pinned rubric and submitted files. A reader receives no team frame,
earlier agent sessions, internal scores
or other reviewers' opinions. A cited related work gets an identifier and a stated connection to the claim.

`research_reader.schema.json` returns the following fields. All role outputs in this design use OpenAI-strict schemas.

| Field | Content |
|---|---|
| `summary` | The question, claimed contribution and main finding in the reader's words. |
| `criteria` | One entry per preset criterion with its id, judgment, a locator in the submission and numeric score when the preset specifies a criterion scale. Qualitative entries use a nullable score. |
| `strengths`, `weaknesses` | What the paper establishes and where the evidence or presentation falls short. |
| `comments` | Numbered questions, problems or suggestions. Each has a key, severity, location, grounds, whether it affects the recommendation, and what would resolve it. A question may identify missing evidence. |
| `recommendation`, `rationale` | A value on this venue's scale, with the decisive reasons and any relevant comment keys. |
| `confidence`, `confidenceReason` | Confidence in this assessment and the evidence or expertise behind it. |
| `limitations`, `ethicsConcerns` | Relevant limitations and any specific concern the paper raises. An empty concerns list is valid. |

`readerProblems` checks required criteria exactly once, scale membership, referenced keys, unique comment keys,
and reasons for judgments. A low rating or major concern needs a specific argument grounded in the submission or
identifiable prior work. An inability to verify a claim is recorded with the missing information. The engine assigns
stable `F1`, `F2`… ids once per committed read and preserves the original text.

## Author response, final reviews and meta-review

For the NeurIPS preset, the chair first gives the authors a short initial meta-review once the independent reads
have been committed. It names the decisive feedback ids, why they matter and what could change the assessment.
The final meta-review revisits them. A failed initial chair note after retries still leaves the reviews available
to the PI. [NeurIPS Main Track Handbook](https://neurips.cc/Conferences/2026/MainTrackHandbook)

1. The PI receives the frozen submission, collected initial reviews and the chair's initial note when available.
   In one `research_author_response` it
   answers every decision-relevant comment and question by id. A pointer to an existing appendix, a clarification,
   an acknowledged error and proposed future work are distinct answers. Only evidence visible in the frozen
   submission can be cited as already submitted. Promised experiments carry no measured outcome.
2. Each original reviewer gets one fresh `research_reader_final` call with the same submission, rubric, its own
   initial review and the author response. At this stage it can read the other committed reviews to address a
   substantive disagreement. For each point the PI owed it, the reviewer records resolved, partly
   resolved or open, with grounds. It gives a final recommendation and confidence and explains what kept or changed
   the recommendation. Keep both readings. A promise can acknowledge an error while the submitted claim remains open.
3. The chair reads the submission, all available reviews and the response and writes `research_meta_review`.
   It identifies agreement, material disagreements, the decisive evidence and unresolved concerns by id, then
   recommends accept or reject for `readVersion`. The chair explains the weight of the arguments, especially when
   departing from the reviewers' recommendations. The report labels this a **simulated recommendation**. The later
   revision cannot retroactively change it. This design uses one author response and one final judgment per reader.
   [ICML area chair instructions](https://icml.cc/Conferences/2026/AreaChairInstructions) · [ICLR area chair guide](https://iclr.cc/Conferences/2026/AreaChairGuide)

A failed initial read after retries is recorded as missing. A missing final review retains its initial recommendation
labelled as initial. A missing author response is marked unavailable and passed on as such. With no completed
initial read, finish with “review unavailable”. If the chair's call fails after retries, preserve the individual
reviews and proceed to internal triage with the meta-review marked unavailable. Budget stops and interruptions
retain pending work for resume.

## The critic's sorting and the revision plan

After the meta-review, the internal critic calls `research_review_triage` in the team frame with the brief, the
submission, the completed discussion and the research records. Address every feedback id once. Record which point
the response settled, which is declined with a reason, and which needs action. A resolved reader question can still
motivate a small clarification for future readers. A chair's recommendation alone creates no work.

| Kind of accepted work | What the critic specifies |
|---|---|
| `text` | The claim or passage to change, and what a corrected passage must convey. |
| `literature` | The missing work's DOI, arXiv id or URL, its relevance and where the paper needs it. |
| `code` | The experiment id, the affected result and the code or log evidence for the fault. |
| `experiment` | The parent idea or experiment, the comparison still needed and which in-scope claim it can settle. |

Mark any **verified error affecting a scientific claim** with its id, evidence, affected location and a check that
would demonstrate its correction. The critic may confirm it from the paper or the ledger, including when the PI
has already acknowledged it. A reader's objection or low rating by itself does not establish an error. If several
readers identify one problem, retain their separate ids and link them to the same work item. Record why a proposed
extension falls outside the brief. Where evidence is unavailable, the team can narrow its claim.

`triageProblems` checks coverage of the committed feedback ids, work-specific inputs and links to existing
experiments. Preserve the triage and its reasons even when the user skips revision.

The advisor's `review_in` milestone explains the decisive concerns and proposed work. The revision plan is a
`research` decision through the existing decider and broker.

- Offer **Approve all**, **Choose items**, and **Skip revision**. With no proposed work, record the outcome directly.
  In item selection, show the action and its feedback ids. Use stable option ids. For a long list, use pages of up to
  five items plus an explicit “None on this page” option. The final page leads to a summary with “Confirm selection”,
  “Change selection” and “Skip revision”. Validate mutually exclusive choices. A free-text message is a note for
  the advisor and can accompany a choice. A message alone leaves the decision pending. “Prioritize F3” cannot
  silently remove F3.
- Record approved and omitted ids and linked work items in `rebuttal.approved`. Run one job per shared action.
  A skipped fix for a verified error stays open in the report.
- When a run has a reviewer, the autopilot form retains its separate question after the existing form and SSH
  question, if applicable. “I will approve the revision plan” sets `Autopilot.revisions` to `user`.
  “Let autopilot approve” sets it to `autopilot`. In the latter case `autopilotAnswers` selects Approve all.
  An older saved autopilot without this answer waits at the revision plan. `/research autopilot on` can set it
  again. A decision about revision items grants only that work.

## Doing the approved work

The run stays in phase 3. `ResearchRun` schedules the survey and experiment jobs belonging to approved work items.
`Experiments.jobs` and `advance` accept only those experiments in phase 3, using `reworking(s, e)`. Persist each
work item's links to its topic, experiment, batch and outcome before scheduling dependent work.

- **Text** goes to the PI for the rewrite.
- **Literature** creates a review topic (`Topic.review` points to its feedback id). A scout searches as in phase 1,
  `resolveSources` checks the identity of the cited work, and a critic checks support for the statement. A work the
  team cannot verify is recorded with that outcome. A citation can be added only after the usual checks.
- **Code** reopens the affected experiment at the correction it needs. Preserve the previous audited verdict with
  its method, settings, protocol and run references. Under develop–confirm, a code change after any scored confirm
  run is a deviation requiring the user's explicit decision. Start the repair from the saved method actually
  evaluated. If observed test information informed the correction, independent confirmation requires fresh disjoint
  held-out observations. With none available, mark the new result exploratory and reconsider the affected claim.
- **Experiment** creates a distinct `I1-F5` with its parent and request recorded in `Experiment.review`. It follows
  the new-experiment flow of develop–confirm, including assets, dev selection, frozen method and core confirmation.
  The shared exposure record follows the observations across idea ids. A requested ablation identified as extended
  evidence can support the ablation claim. Its outcome leaves the parent's original core verdict in the record.
  Label each new result “added after review”.
- Follow each experiment's recorded flow for setup, batch approvals, contract disputes, fixes and audit. Legacy
  repairs retain the pilot/full path and record any prior test exposure. For new experiments, the approved setup
  covers assets and dev. Confirm and extended work follow their respective batch decisions. The revision plan
  cannot grant a deviation. A skipped batch, unavailable evidence, or an experiment that ends without a verdict
  leaves an explicit outcome for the rewrite. Work ends once every approved item has an outcome.

## The rewrite and the version exported

1. Start `paperTurn` from the private editable snapshot of exactly `readVersion`, including when a later, lower-scoring
   draft exists. Give the PI the triage, decisions, evidence and outcomes. `owed` includes every approved feedback id.
   Each answer identifies the passage, source or measurement changed, or explains the outstanding limitation.
2. Apply the usual `paperProblems`, citation, result-key, compilation and develop–confirm evidence checks. For
   every verified error affecting a claim, the internal critic checks the actual candidate text, tables and cited
   evidence against the recorded correction condition. Track the status and grounds per id **per version**.
   Deleting or narrowing an unsupported claim can resolve the error. A PI assurance alone cannot do so.
3. A version is eligible for the revised export when its claims use current evidence and every verified error
   affecting those claims is resolved. Reuse `keepRevision` to compare eligible versions. This also applies to a
   text-only correction. A higher earlier score cannot put a known false abstract back in the exported paper. When
   an audit changes a result, reassess any version that used it. A newly added experiment by itself leaves earlier
   numbers intact, but any claim its outcome contradicts needs correction. Retain `max_paper_rounds` for rewrites.
4. Save and verify the chosen version and its evidence when copying it to `paper/`. On skip, keep the submitted
   version. If this leaves a verified scientific error, or the round limit leaves no eligible version, label the
   retained draft “draft with unresolved issues”. Identify its exact version and outstanding errors next to its link
   in `READER.md`, `REPORT.md` and the final message. Skipping optional suggestions alone leaves the paper eligible.
5. Finish with `paper_done` and links to `REVIEW.md` and `READER.md`. The venue recommendation continues to name the
   submitted version. A new paper from `/research continue` gets its own packet and simulated review after
   `PaperStage.setAside` archives the earlier paper.

## State, jobs and reporting

`Paper.rebuttal` records the paper id, `readVersion`, packet manifest and rubric snapshot, assigned reviewers,
initial reads, any initial chair note, PI response, final reads, meta-review, triage, approval, work outcomes,
per-version checks and the exported version. Use explicit steps for reading, responding, final reviews, meta-review,
sorting and work. Reuse
writing and reviewing for the revision. Loader defaults let older runs without this record finish as before.

Key a job by the paper, submitted version, stage of review and member or work item. A successful call commits its
output and ids once. A resume schedules only missing work and retains each reviewer's initial position even if a
later call fails. Budget checks, retries, parallelism, usage by CLI and agent sessions go through `ResearchRun.call`
and the existing crew machinery. Clean calls for readers and the chair use independent folders and sessions.

`paper/READER.md` preserves the rubric and its sources, packet identity and file list, initial reviews as written,
PI response, changes of recommendation and confidence with reasons, the chair's reasoning, and any unavailable
reads. A second part traces each `F…` through triage, the user's selection, new evidence, the PI's edit and its
status in the exported version. A reader can distinguish what the panel knew from what the team learned afterwards.
Write it through `writeDossierFile` for undo and archive it with its paper. `REPORT.md` summarizes the two versions,
simulated recommendation, outstanding errors and links. The CLI and desktop show progress, review documents and
questions through the existing research card and events.

## Acceptance tests

Exercise the complete path in `packages/engine/test/research/research.test.ts` with scripted member turns. Add
focused checks for rubric validation, packet construction, selection and export eligibility.

- Validate all three presets, including ICML's weak vs NeurIPS's borderline labels and ICLR's nonconsecutive
  overall scores. Reject a missing criterion, an invalid score, or an unsupported recommendation. Resume after a
  preset update and verify that the stored rubric and contribution type still determine the review.
- Run with zero, one and two reviewers. Check per-reader fresh sessions, identical packet digests, raw initial
  opinions withheld from other initial reviewers, per-CLI usage and stable feedback ids across a stop. Test one
  failed reader, a missing final response, an unavailable meta-review and the case where no reader succeeds.
- Put a measurement only in unused `results.tex` macros or a raw CSV, and its collection procedure in a submitted
  appendix. The reviewer can cite the procedure and correctly flags the missing measurement. Exercise PDF, the
  reader-facing fallback, and an unrendered figure. The chair receives no internal ledger or score.
- Test duplicate and missing ids in the response, final reviews and triage. Two comments requesting the same
  experiment produce one authorized job. “Prioritize F3” keeps F3's selection. Cover skip, one item, more than
  one page, restart during selection, and both autopilot ownership choices. With the NeurIPS preset, verify the PI
  receives the initial chair note and the final meta-review accounts for its concerns.
- Exercise all four work kinds, including an unverifiable citation, a lost experiment on resume, a post-test code
  correction with explicit deviation approval, and a follow-up with and without fresh held-out data. Check the
  original verdict, exposure provenance and exploratory label through the paper and report.
- With `readVersion` older than the newest draft, verify the PI starts from the submitted version. An older draft
  with a known false claim remains ineligible even if it scored higher. Exercise user skip and exhaustion with an
  open verified error, plus `/research continue` archiving the reviews and starting a fresh submission.

**End-to-end case.** Submit v2 as a NeurIPS Negative Results paper. Its appendix documents identical conditions for
both baselines. Its abstract claims the method preserves quality on every dataset, but Table 2 shows one loss. One
reader questions fairness and says the setup could change its rating. The other challenges the abstract and cites
the row. The PI points the first to the appendix and acknowledges the overclaim to the second. The first withdraws
its objection and revises its recommendation. The second keeps the issue open and explains why a promise leaves the
submitted abstract unsupported. The chair weighs both arguments and gives its recommendation for v2. The team
corrects the abstract using Table 2. Verify that the exported file contains the correction even if the old draft
had a better prose score, and that the report still attributes the simulated decision to v2.

## Risks to settle in the plan

- An experiment is keyed by its idea (`e.idea`) in many places: job units, `runningOn`, the gate's choices,
  `resultValues`' keys, folders, the experiments' document. A review experiment needs an id of its own (`I1-F5`) while
  its plan is `I1`'s: every reader of `e.idea` as identity goes through one helper (`experimentId(e)`), found and
  changed before the rest.
- Phase 2's machinery gated on `s.stage === 2` (`advance`, `jobs`, `finish`, polls, the run setup in force) must run for
  the revision's experiments in stage 3 without running phase 2 again for the others.
- `PaperStage.setAside` and `/research continue` keep their meaning with `Paper.rebuttal` set.
