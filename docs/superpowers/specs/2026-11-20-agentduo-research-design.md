# agentduo: Research mode (a team that finds what is worth studying)

Status: implemented (phase 1). Builds on `2026-10-27-agentduo-channel-design.md` (agentduo enforces nothing),
`2026-11-03-agentduo-run-budget-design.md`, `2026-11-07-agentduo-window-handoff-design.md` and
`2026-11-12-agentduo-team-design.md`, whose orchestration it shares. The pipeline and team mode are unchanged in
behaviour.

The design was agreed in chat on 2026-11-20, one question at a time and in three sections, after a literature study
(`reports/Tác tử AI tự nghiên cứu.md`, not committed). This document is phase 1 of three; phases 2 (experiments) and 3 (a
paper) are `2026-11-25-agentduo-research-experiments-paper-design.md`. The spec and plan review gates
were skipped at the user's request (implementation started right after the spec was written).

**Changed while building it.** The PI names 1 to `max_topics` topics (a narrow question may need one). Ideas come from the
scouts, one turn per scout and round; the PI writes the gaps and the plans. The novelty check of each author's ideas is
shown every idea of the round, so a critic can name a duplicate across scouts. A statement of a plan is checked by
agentduo's own pointers only, not by a critic (the critique judges the plan). The PI's statements in the gap map are
checked like a scout's, without a fix turn. After phase 1, the desktop's Settings got a Research tab for everything but
the members; the spec had said that a member's model, effort and args reach a running run, but a run reads its own
`config.json`, also on resume, so they reach the next run, as every other key.

## Problem

agentduo can plan and build software with two CLIs, alone or as a team. It cannot help with the step before: finding
out what is known about a question, where the gaps are, which ideas are worth trying, and how one would test them. An
agent asked to do this in one turn invents sources, calls known ideas new, and judges its own work.

## What the user gets

`/research <question>` hands the question to a small team and ends with a dossier in the workspace:

- a survey of the literature in which every statement points to a source that exists;
- a map of the gaps, each with the nearest works and a second agent's attempt to show it is already closed;
- ideas ranked by two agents on different CLIs, each with a hypothesis that can be refuted;
- for the ideas the user picks, a research plan whose success and failure criteria are fixed before any result exists;
- a table of what was checked and how far, so the user can tell how much to trust it.

Phase 1 stops there. It runs no experiment and writes no paper.

- **One voice.** The user talks only to the `advisor`, as to the PM of a team.
- **Three approvals:** the brief, the choice of ideas, and the dossier.
- **Any folder.** Agents return structured results and agentduo writes every file, so the mode needs neither git nor
  worktrees. It runs wherever the chat runs.

## Six rules

Every mechanism below serves one of these. Each comes from a measured failure of systems that lacked it.

| # | Rule | Why |
|---|---|---|
| 1 | Whoever judges a piece runs on a different CLI than its author. | Models rate their own output higher (arXiv 2404.13076); 86% of belief-driven analyses passed an AI review (arXiv 2607.01507). |
| 2 | Every statement points to a source or to other statements, and agentduo checks the pointers itself before any agent reviews them. | ScientistOne's deterministic check gave 0 of 337 phantom references against about 21% for a system without it (arXiv 2605.26340). |
| 3 | Success and failure criteria are fixed before results exist. | In executed AI ideas, evaluation was quietly swapped in 6 of 24 (arXiv 2506.20803). |
| 4 | Only a check outside the author accepts its work. | PaperOrchestra keeps a revision only when the reviewer's score rises (arXiv 2604.05018); ScientistTwo only a strictly better result (arXiv 2609.19644). |
| 5 | A reviewer reads the process, not only the product. | An LLM auditor found planted flaws 55% of the time from the paper alone, 82% with logs and code (arXiv 2509.08713). |
| 6 | A refuted idea is a result, and "nothing worth doing was found" is a valid answer. | Aletheia's authors count abstention as a strength: expert time to verify is the scarce resource (arXiv 2602.10177). |

Two more findings shape the flow. LLM ideas are rated more novel than experts' on paper and lose that lead once
executed (arXiv 2409.04109, 2506.20803), and 24% of AI-generated research documents were paraphrased prior work that
detectors missed (arXiv 2502.16487). So novelty is a claim that needs evidence (the nearest works and how the idea
differs), ranking is advice, and the user chooses.

## Roles

Four fixed roles in phase 1. `research.members` lists who plays them; levels are `team.levels`.

| Role | Like | Does |
|---|---|---|
| `advisor` | PM | Talks with the user: the brief, the introduction of the ranked ideas, the dossier's summary. Exactly one. |
| `pi` | techlead | Splits the survey into topics, writes the gap map and the plans. Exactly one. |
| `scout` | worker | Surveys a topic; proposes ideas. At least one. |
| `critic` | checker | Checks statements against their sources, tries to close gaps, checks novelty, ranks ideas, criticises plans. At least one. |

Default: `advisor` on Codex, `pi` on Claude, one `scout` and one `critic` on each CLI. A configuration without exactly
one `advisor` and one `pi`, or without a `scout` and a `critic`, is a config error (`researchConfigErrors`): no run starts.

**Choosing the critic** (`chooseCritic`, pure, in `board.ts`): a free critic whose CLI differs from the author's. When
the team has none, a critic on the same CLI does the job, agentduo emits a `warning`, and the record keeps
`sameCli: true`, which the dossier shows.

Members never ask the user (the runner refuses their `AskUserQuestion`, as for a team). A member that cannot go on says
so in its result; the `pi` answers or passes it to the `advisor`.

## Flow

```
BRIEF ──(you approve)──▶ SURVEY ──▶ GAPS ──▶ IDEAS ──(you choose)──▶ PLAN ──▶ DOSSIER ──(you sign)──▶ DONE
  ▲                        ▲          │         │ too few pass
  │ a new brief            └──────────┘         └──▶ one more round, then "no idea" is the result
  └──────────── (any time: the user asks for another question)
```

- **BRIEF.** The advisor asks until the question is clear, then writes the brief: `question`, `scope`, `out_of_scope`,
  `seeds` (sources the user names or attaches), `seeds_only` (survey those and search nothing), `evidence` (what
  counts as evidence here), `criteria` (`[{id, criterion}]`: how to choose between ideas) and `cutoff` (works after
  this date are not prior art; null: none). The user approves it or asks for changes.
- **SURVEY.** The `pi` names 2 to `limits.max_topics` topics, each with its questions and a scout. Scouts work in
  parallel (`research.max_parallel`). A survey returns sources, statements and a short summary. agentduo resolves the
  sources (see *Sources*), then a critic checks the statements. A statement found unsupported goes back to its scout
  once: it corrects the statement or withdraws it.
- **GAPS.** The `pi` writes the gap map from the surveyed statements. A critic tries to close each gap by finding the
  work that already did it, and answers `open`, `closed` or `unclear`. An `unclear` gap gets one more survey, of that
  gap alone, and one more check.
- **IDEAS.** Scouts and the `pi` propose ideas, each from an open gap. A critic checks novelty with a search and names
  duplicates. Two critics rank what is left. If fewer than 3 ideas remain after the novelty check, another round runs,
  given why the others were dropped (`limits.max_idea_rounds` rounds in all). The user then chooses.
- **PLAN.** The `pi` writes a plan for each chosen idea; a critic criticises it; the `pi` revises, at most
  `limits.max_plan_rounds` times (or `until_agreed`, below). A plan the critic passes is frozen. Once no plan is being
  drafted and one is contested, agentduo asks the user about it before the dossier ("Contested plans", below).
- **DOSSIER.** agentduo renders the dossier and checks its references. The advisor writes the summary, in the user's
  language: what was found and how far it can be trusted (marked with the ledger's ids), then each frozen plan (the idea,
  its main steps, its data and where that comes from, its baselines and metrics; its prompt has the plans whole,
  `frozenPlansSection`), since the chat ends phase 1 with it. The user signs, and the dossier is written into the workspace.

The plan needs no approval of its own: the user asked for three, and phase 1 spends no compute on it. A new question
is a new brief, approved again; the run goes back to SURVEY and keeps its source ledger, since a verified source
stays verified.

**Outcomes.** A run ends DONE with `planned` (at least one idea has a plan) or `no_idea` (none was new enough, or the
user chose none). Both are complete results: a `no_idea` dossier still holds the survey, the gaps, and the ideas that
were dropped with the reason for each.

## Evidence: the two ledgers

### Sources

```ts
interface Source {
  id: string;                       // "S12", agentduo's
  ident: { kind: "arxiv" | "doi" | "url"; value: string };
  claimed: { title: string; authors: string[]; year: number | null };   // what the agent wrote
  addedBy: string;
  check: {
    status: "verified" | "mismatch" | "not_found" | "unchecked";
    resolver: "arxiv" | "crossref" | "openalex" | null;
    canonical: { title: string; authors: string[]; year: number | null; venue: string | null; abstract: string | null } | null;
    at: string | null;
    note: string | null;
  };
}
```

| Status | Meaning |
|---|---|
| `verified` | The identifier exists and the claimed title matches the record's. |
| `mismatch` | The identifier exists and is another work. |
| `not_found` | The resolver has no such identifier. |
| `unchecked` | A URL with no match by title, a resolver that could not be reached, or resolvers turned off. |

**Agents find, agentduo verifies.** Scouts search with their own CLI's tools. agentduo looks each identifier up itself
(`sources.ts`), with Node's `fetch` and no new dependency:

- arXiv ids (and `10.48550/arXiv.*` DOIs) through `export.arxiv.org/api/query?id_list=…`, many ids per request, at
  least 3 seconds apart;
- other DOIs through `api.crossref.org/works/<doi>`;
- a URL alone through Crossref's title search (`query.bibliographic`), accepted only on a title match;
- OpenAlex only when the user names a key (`research.sources.openalex_key_env`): without a key it shares a small daily
  allowance per IP address.

What leaves the machine is an identifier or a title, with a `User-Agent` of `agentduo/<version>` and no contact
details. A request times out after 10 seconds and is tried twice. Titles are compared after normalising case,
punctuation and spaces, by edit-distance ratio (threshold in `sources.ts`, set on recorded fixtures).
`research.sources.resolvers: []` turns every lookup off. Two agents naming one work get one source.

This is the first place agentduo itself talks to the network; README says so.

### Statements

```ts
interface Claim {
  id: string;                       // "C31", agentduo's
  kind: "reported" | "inference";
  text: string;
  sources: Array<{ source: string; quote: string | null; where: string | null }>;   // reported
  restsOn: string[];                // inference: other claims
  by: string;
  in: string;                       // "survey:T2", "gap:G3", "idea:I4", "plan:I4"
  mechanical: string[];             // what agentduo's own check found wrong; empty: nothing
  check: { status: "supported" | "partly" | "unsupported" | "unchecked"; basis: "full_text" | "abstract" | "none"; by: string | null; sameCli: boolean; note: string | null };
  withdrawn: boolean;
}
```

Two layers, in this order:

1. **agentduo, deterministic** (`claims.ts`): a `reported` claim names at least one source of the ledger; none of them
   is `not_found` or `mismatch`; a quote, when the record has an abstract, is looked for in it (found or not is
   recorded, never a failure: most quotes come from the body); an `inference` rests on claims that exist, with no
   cycle.
2. **A critic on the other CLI**: `supported`, `partly` or `unsupported`, and what it read (`full_text` when it could
   open the source, `abstract` when it had only the abstract agentduo gave it, `none`). Its prompt carries the scout's
   queries, the quotes and the canonical abstracts, so a critic with no search can still check at the level of the
   abstract.

An unsupported claim goes back to its author once. A withdrawn claim leaves the dossier. One that is neither fixed nor
withdrawn stays, flagged.

### Ids and references

Agents never invent global ids. A result uses keys of its own (`s1`, `c1`; `[c1]` inside prose) and agentduo maps them
to `S12`, `C31`, rewriting the markers. Later prompts show the global ids. One mechanical check follows: every `[C…]`
or `[S…]` in any prose names an entry of a ledger. It runs when a result is accepted (a dangling marker rejects the
answer, and the retry is told which) and again on the rendered dossier.

## Other records

- **Topic** `T1`: title, questions, scout.
- **Gap** `G2`: statement, kind (`limitation`, `unexplored`, `contradiction`, `evaluation`), nearest sources, why it
  is open, the claims it rests on; `check: { verdict: open | closed | unclear, counter: sources, by, sameCli, note }`.
- **Idea** `I3`: gap, a refutable hypothesis, the prediction, the approach, `nearest: [{ source, difference }]`,
  `pitch` (at most 600 characters, what the user reads when choosing), author, round, origin (`team` or `user`);
  `novelty: { verdict: novel | incremental | known, closest, note, by, sameCli }`; `duplicateOf`; one ranking per
  critic.
- **Plan** per chosen idea, by version: hypothesis, predictions, `supports` and `refutes` (what result would do
  either), baselines, data, metrics, ablations, threats to validity, steps, a compute estimate, risks. A critique has
  issues with a stable id, a severity and a kind (`validity`, `baseline`, `feasibility`, `scope`). A passed plan gets
  `frozen: { at, digest }`, the digest of its JSON: phase 2 will hold experiments to exactly that text.
- **As a team run has:** the conversation with the advisor, sessions, the ledger of questions and approvals, usage,
  budget, warnings, and the user's attached files (the run's own copies, given to every member call).

State lives in `<runs>/research/<id>/state.json`, saved whole after every change (`ResearchStore`, as `TeamStore`).
The run records its conversation (`conversationId`).

## What a verdict does

A critic's answer changes what happens next; an author cannot pass its own work.

| Verdict | Effect |
|---|---|
| claim `unsupported` | One fix turn for its author; then withdrawn, or kept and flagged. |
| gap `closed` | Not offered as the source of an idea; listed in the dossier with the work that closed it. |
| gap `unclear` | One survey of that gap and one more check; still unclear: ideas from it are flagged. |
| idea `known` | Dropped, with the closest work, and listed in the dossier. |
| idea `incremental` | Kept, flagged. |
| idea named a duplicate | Merged into the one it duplicates. |
| plan issue of a blocking severity (`quality_gates.blocking_severities`) | The `pi` revises. |

A plan that reaches `max_plan_rounds`, or whose blocking issues are the same two rounds in a row, is not frozen: it is
`contested`, with its open issues.

### Contested plans (revised 2026-11-26)

`max_plan_rounds` (like `max_contract_rounds` and `max_paper_rounds`) takes a number of versions or `until_agreed`:
versions go on until the critic passes one, and the loop ends contested only once two versions in a row leave no fewer
blocking issues (`research/rounds.ts`, `outOfRounds`; counts, not ids, since a critic in a fresh session numbers anew).
A run's budget is unlimited unless the user sets one, so this is what ends a critic that always finds something new.

A contested plan the user was not asked about at its latest version (`plan.asked`) holds the run in PLAN: agentduo asks
(`waiting.kind` `plans`, source `research`, the plans asked about as the request's subject) *One more version*, *Until
agreed* or *Leave contested* and, with several, which of them. A plan sent back is `drafting` again with
`plan.allowed` (the versions it may reach: one more, or `until_agreed`), over the run's own limit; the user's words
reach the PI with that version (`plan.note`), and alone they ask for one more version. The answer is a decision
(`kind: plans`). Only a frozen plan passes the gate to the experiments; a run that froze none ends with the dossier, and
its last answer says why and how to revise.

Contested contracts in phase 2 are asked about the same way (`contracts`; the experiments design, step 2 of an
experiment).

### Dropped plans (added 2026-12-05)

On the user's run, they told the advisor to drop every plan but one frozen; the advisor had no way to act on it, the
board went on scheduling every drafting plan, and the PI went on revising one and started the next. Now:

- **The action.** In a conversation turn, while a plan is `drafting` or `contested` (`droppablePlans`) and nothing but
  the advisor's questions or the contested plans' question waits for the user, the advisor may take `drop_plans` with
  the ideas the user named (`advisorActions`). agentduo refuses a frozen, unknown, already dropped or twice-named id
  (`advisorProblems`). The prompt tells the advisor to say a drop is asked, never done.
- **The confirmation.** agentduo asks **"Drop plans"** (`waiting.kind` `drop_plans`, the ideas as the request's
  subject; *Drop them* or *Keep planning*), naming each plan's status and versions and the plans kept. A waiting
  "Plans" question is closed first and asked again after it. The answer is a decision (`kind: drop_plans`), and the
  user's words with it go to the advisor.
- **The stop.** On *Drop them*, each named plan still drafting or contested becomes `dropped` (`plan.dropped`: its
  versions then, and when), and its plan or critique call running now is aborted at once: every such call listens to
  its plan's own stop (`planStops`, combined with the loop's signal by `AbortSignal.any`), and ends as a job
  `stopped`, "dropped at your request", never a failure. A late answer of such a call is not taken (`planTurn`,
  `critiqueTurn` act on a drafting plan only).
- **After.** The board schedules drafting plans only, so PLAN ends once none is drafting. A dropped plan goes into the
  dossier as it was (its last version, marked dropped), is counted apart in the outcome and the report, and passes no
  gate: only a frozen plan goes on to the experiments.

### Revisions (revised 2026-12-04)

On the user's run, every revision of a plan rewrote all twelve parts (a few percent of its sentences kept), grew by
half, and the critic kept an issue's id while it asked for something new each round, aimed at what the PI had just
added. The user asked for a strict rule so the loop reaches a conclusion: the PI fixes only what is wrong, reports
exactly what it changed, and the critic reviews that, not the whole plan again (`research/revisions.ts`):

- **The PI.** A revision gives null for every part it keeps (agentduo keeps the version before's text, word for word;
  `revisedPlan`) and gives a part whole only when an issue needs it, keeping in it every sentence the issue does not
  need changed. Each answer names the parts it changed (`parts`). agentduo compares the versions part by part (white
  space aside) and takes no revision that changed a part no answer names (`planProblems`); the user's words for a
  version are answered as the issue `user`. The prompt asks for the smallest change that settles each issue, nothing no
  issue asks for (no criterion loosened or tightened in passing), and says so when only a new design settles one. A
  session that goes on is not sent its own last answer again (*As your last answer gave it*), or only the changes its
  last answer made to the version it was given.
- **What the critic is shown.** The changes, part by part and sentence by sentence (a list's items marked •; `diffUnits`,
  `unitDiff`, `partsDiff`), under the answers that made them, with the parts left as they were named. A critic whose
  session was given the version before is not sent the plan again (the plan part's `delta`, found by its digest); a
  fresh session (another critic, a lost session) is given the whole plan for reference, and still reviews the changes.
- **What the critic reviews.** The revision, not the plan anew: an issue the answer settles is dropped; a kept id stands
  for the same concern and says why the answer does not settle it (`unsettled`); a change no issue asked for, or more
  than its issue needs, is an issue that asks for it to be taken out; a problem a change brings is a new issue with a
  new key (a settled id is never reused). Every issue names its parts, and a new issue must be about a part the
  revision changed: one about the parts left alone is refused, unless it is critical and gives `late_reason`
  (`reviewProblems`).
- **Statements.** On the same run, every version gave again all the statements the plan rests on (some forty, a third
  of each answer): the plan prompt never showed their ledger ids, so the PI could not cite them, and each version added
  them once more (one sentence ten times in the ledger). A revision is now shown the plan's statements in force under
  their ids (a list part: a session that goes on gets the new ones), cites them by id, and gives in `claims` only new
  ones. A statement given again anyway, word for word at the same place once its markers are the ledger's ids (`kind`
  and words, white space aside; `statementKey`), keeps its id and adds nothing (`addClaims` with `reuse`), and the next
  prompt says which (`IdeaPlan.repeated`). agentduo takes it rather than refuse the answer: a refusal would cost a whole
  new answer, in a fresh session, for words it can match itself.
- **Contracts** follow the same rules (the experiments design, step 2): the parts are the contract's keys and
  `evaluator`, the files of eval/, which agentduo compares by digest before and after the PI's turn
  (`contractRevisionProblems`, `Experiment.evalChanges`) and shows the critic line by line (`filesDiff`,
  `Experiment.evalDiffs`, at most 16,000 characters); the contract itself is diffed line by line as `contractText`
  writes it. A failed evaluator check is answered as `evaluator_check`.

The checks hold the form; whether a change is more than its issue needs is the critic's judgement, which sees the
change. An older run's answers and issues without parts are shown as they were.

`/research continue` on a finished run with contested plans whose dossier is still in the folder (and no gate passed)
asks again: the run goes back to PLAN, and once the plans are settled agentduo writes the dossier's files that changed
into the folder (`writeDossierFile`, so undo stays right; a file the user changed since is left, the run's copy updated,
with a warning), REPORT.md's numbers, and a line of where each plan stands, then asks the gate when a plan is frozen.

The user's own idea (the free text of the choice) goes through the same novelty check, but its verdict is shown and
never drops it: the user decided.

## Ranking

A tournament of pairwise matches costs one CLI call per match (56 for 8 ideas in both orders), and its measured benefit
in Co-Scientist is mostly the removal of position bias (arXiv 2502.18864). So:

- two rankings of the whole list, in opposite presentation orders, by two critics on different CLIs (by one critic
  twice when the team has only one), with a score per brief criterion;
- ideas are shown without their authors;
- agentduo orders by mean rank, then mean score (`ranking.ts`, pure);
- a pair next to the shortlist's cut that the two rankings order oppositely is `contested`. Each critic judges such a
  pair once more, alone, reading the other's reasons (at most `limits.max_duels` pairs). A pair they still disagree on
  stays contested, and the user sees both views.

There is no Elo score: it would look more exact than a judge that agrees with experts about half the time.

## The three approvals

Each is a `ClarificationRequest` of source `research` through the decider and the broker, kept in the run's ledger,
re-asked on resume, deferrable (the run then waits).

- **Brief:** approve, or ask for changes in your own words.
- **Ideas:** agentduo builds the question from the ranking, so the advisor cannot misstate the order. Multi-select:
  the top `limits.shortlist` ideas (at most 5: the decider allows 6 options) by `pitch`, and "none of these". The free text
  is an idea of the user's own. The advisor's message before it explains the ranking and the contested pairs.
- **Dossier:** sign, or ask for changes. The question states the counts of the check table.

## Search

A survey needs a search, and whether a member can search is the CLI's configuration, not agentduo's. With Claude's
permission prompts off, a tool that needs permission is denied; with them on, each request reaches the user.

- Parsers mark web activity (`Activity.web`): Claude's `WebSearch` and `WebFetch`, Codex's `web_search`.
- A survey counts as searched when one web activity ended `ok`, or when the scout names another tool it searched with
  (`search.tool`, an MCP server's for example) and the turn shows a call of that tool ending `ok`.
- A survey that did not search is not accepted, and the state records that this member cannot search (`yes`, `no` or
  not known yet, per member). Its topic goes to a scout that can or is not known yet. When none is left, the run waits
  (`search_unavailable`) and the advisor says what was seen for each CLI. `/resume` forgets the `no`s and tries again.
- When only one CLI can search, its scouts take every topic, and the other CLI's critic checks at the level of the
  abstract. The check table shows it.
- `seeds_only` in the brief turns the requirement off: the survey covers the named sources.

No survey is ever written from a model's memory alone.

## Dossier

Rendered by agentduo from the state (`dossier.ts`, pure), refreshed in the run's folder after every phase and copied
into the workspace when the user signs:

```
research/<slug>/
  README.md         the advisor's summary, the outcome, the check table, who did what
  brief.md
  survey.md         by topic; every sentence carries [C…] and [S…]
  gaps.md           closed gaps too, with what closed them
  ideas.md          the ranking, where the critics differ, dropped ideas and why
  plans/<idea>.md   the frozen plan, its critique, open issues
  sources.md  sources.json  claims.json
  REPORT.md         the final report, written after the signature
```

- **The check table** counts sources by status, and claims by verdict and by basis.
- **Who did what** lists, per phase, the members with their CLI and model, every item judged on its author's CLI, and
  the user's three decisions with their dates. It is the disclosure a venue asks for.
- An existing `research/<slug>` is left alone (`<slug>-2`). `/research undo [run]` removes what the run wrote when
  every file still has the digest recorded at writing, and refuses otherwise.

### The final report

After the signature the run is not done yet: the advisor writes a report of the whole run (occasion `report`, action
`report`), from agentduo's record of it (`report.ts`, `processRecord`): the phases with their times (`state.phases`),
every job (who, on which CLI and model, what, what came of it, failures and the time they cost), the user's decisions,
the ledgers' counts (full text, abstract only, not read), the ideas (proposed, duplicates, judged known, chosen), the
plans (frozen or contested) and the usage per member. Its markers are checked as a summary's, so it adds no claim.
agentduo appends its own tables (`reportNumbers`), writes `REPORT.md` into the run's dossier and the workspace's
folder, adds its digest to `state.written.files` (undo checks it like the rest), and only then sets `DONE`. The
report is a file, not a part of the chat, and the report turn's message is not posted: the chat ends with one answer of
the advisor's (`finalAnswer`), its signed summary of the dossier followed by links to the dossier's `README.md` and to
`REPORT.md` and the `/research undo` hint, so no screen adds a line of its own when the run is done. When the advisor's
turn fails, or the run stopped starting work before it, the report holds agentduo's numbers alone and says the
advisor's text is missing; the chat ends the same way. An aborted run writes none.

### Jobs

Every member call is a job (`state.jobs`, `ResearchJobRecord`, by the call's id, which is its logs' prefix): member,
CLI, model (the configured one until the CLI names its own), unit, a title of agentduo's (`jobTitle`), state (running,
done, failed, stopped; running on a later attempt is shown as retrying), start and end, the attempt and why each later
one was made, the searches, pages fetched and files read, tokens and cost, and a result line of agentduo's from the
validated answer (`jobResult`). `ResearchRun.call` keeps it and sends it whole as `research.job` each time it changes;
a job a dead process left running is marked stopped on resume. Claude Code's `system/api_retry` events are activities
(failed steps) of the job.

## Configuration

```yaml
research:
  members:
    - { role: advisor, level: senior, cli: codex }
    - { role: pi,      level: senior, cli: claude }
    - { role: scout,   level: mid,    cli: claude }
    - { role: scout,   level: mid,    cli: codex }
    - { role: critic,  level: senior, cli: codex }
    - { role: critic,  level: senior, cli: claude }
  max_parallel: 3
  limits: { max_topics: 5, max_ideas: 12, shortlist: 5, max_idea_rounds: 2, max_plan_rounds: 3, max_duels: 2 }
  sources: { resolvers: [arxiv, crossref], openalex_key_env: null }
```

A member is as a team's (`count`, `model`, `effort`, `args`). Identities are whole texts, resolved as a team's:
`.agentduo/research/roles/<role>/IDENTITY.md`, else the user config's, else `research/defaults.ts`. The run keeps the
configuration and identities it started with (its `config.json`, also on resume), so every `research.*` key is
`next-run`, but for a member's model, effort and args (revised 2026-12-06: the user changed the PI's model in Settings
and the run went on with the old one): those follow the configuration in force from the member's next call, for a
member of the run with the same name, role and CLI (`crew/profiles.ts`, shared with team mode). The run takes them
when it starts or resumes, and while it goes on when the files' members change (`Chat.followCrew`, called by the
host's `followFiles` after Settings saves and by `duo`'s `ConfigFiles.read` before new work); it keeps them in its
state (`profiles`, applied over `config.json` when it opens), updates `state.members`' model, follows a configuration
once (`followed`, its digest), and the chat says what changed and what of the makeup it kept (another CLI, a member
added or gone: new runs only). A continued session goes on under the new model. The desktop's Settings → Configuration → Research sets
`max_parallel`, the limits and the sources (`SETTING_KEYS`; the shortlist's field stops at 5), and its **Members**
list edits `research.members` (added 2026-11-26): one row per entry (role, CLI, level, model and effort, the level's
when the row has none, `count` for scouts, critics and engineers, a name of its own), checked as it is edited with
`researchConfigErrors`, and saved whole into the user config or the project's file through main (`research.read`,
`research.save`, `research.reset`; `updateResearchMembers` refuses a list research could not start with, and main then
calls `syncConfiguration`, as for the team). The page's scope says where; a session holds no list of its own.

## Failures

- **A resolver fails:** the source is `unchecked`, with one `warning`. Unchecked sources are looked up once more before
  the dossier is offered.
- **A job fails twice:** the run stops starting work. The advisor first gets one turn (occasion `failure`, with the
  job, its last error and the time its attempts took) to tell the user what failed and what they can do (`/resume`
  tries the job again, `/research abort` ends the run); its message may not be empty. Then the run waits. The job's
  row shows it failed. When the advisor itself fails twice, a warning says so.
- **Budget:** `limits.max_run_*` through `CallBudget`; a reached limit makes the run wait, and `/resume` raises it.
- **Esc:** the calls stop; the run is `stopped` and resumable. A job's result enters the state only when the job
  succeeded, so a repeated job writes nothing twice.
- **A deferred approval:** the run waits.
- **A changed workspace:** agents are asked to write nothing. In a repository agentduo compares `git status` before
  and after a phase and emits a `warning` for what changed. Outside one it cannot tell.
- **Codex outside a repository:** calls pass `--skip-git-repo-check` (a protocol flag).

## Structure

### `packages/engine/src/crew/`: what team and research share

Taken out of `TeamRun` without changing its behaviour:

- `loop.ts`: the job loop (`start`, `wake`, failures per job, stop and abort).
- `approvals.ts`: requests through the decider, the open and deferred sets, reopening on resume.
- `member-call.ts`: a member's call in its session (session keys, full and continued prompts, attachments, usage, the
  budget), with hooks where team mode adds its rules and governance.
- `budget.ts`.

`loop.ts` and `approvals.ts` are moves. `member-call.ts` is extracted while research's BRIEF phase is built, so two
users shape it. The team's tests pass unchanged; that is the acceptance of this step.

### `packages/engine/src/research/`

`research.ts` (`ResearchRun`), `board.ts` (`researchJobs`, `chooseCritic`, the phase gates: pure), `ranking.ts`,
`sources.ts`, `claims.ts`, `dossier.ts`, `prompts.ts`, `defaults.ts`, `config.ts`, `state.ts`.

Jobs: `advisor`, `topics`, `survey`, `resolve` (agentduo's own), `support`, `fix`, `gaps`, `gap_check`, `ideas`,
`novelty`, `ranking`, `plan`, `critique`.

A phase ends when its gate (a pure function of the state) says so:

| Phase | Done when |
|---|---|
| SURVEY | every topic is surveyed, every source went through `resolve`, every `reported` claim has a verdict |
| GAPS | every gap has a verdict |
| IDEAS | every idea has a novelty verdict, the rankings are in, the user chose |
| PLAN | every chosen idea's plan is frozen, contested or dropped |
| DOSSIER | no reference dangles, the user signed |

Sessions hold one unit (`<member>@<topic>`, `<member>@<idea>`…), and a critic's check is a session of its own
(`<member>@<unit>:check`). Continued prompts carry only what changed (`render`).

### Schemas

OpenAI-strict, in `packages/engine/schemas/`, listed in `SCHEMA_NAMES`:

| Schema | From | Holds |
|---|---|---|
| `research_advisor` | advisor | a message and one action: none, questions, brief, change of brief, summary, report |
| `research_topics` | pi | topics |
| `research_survey` | scout | search (available, tool, queries), sources, claims, summary, withdrawn claims (a fix turn) |
| `research_support` | critic | a verdict and basis per claim |
| `research_gaps` | pi | gaps and their inference claims |
| `research_gap_check` | critic | a verdict per gap, counter sources |
| `research_ideas` | scout, pi | ideas |
| `research_novelty` | critic | novelty per idea, duplicates, closest sources |
| `research_ranking` | critic | an order, a score per criterion and idea, notes (also a duel) |
| `research_plan` | pi | a plan (in a revision, null for a part kept), answers with the parts each changed |
| `research_critique` | critic | a verdict and issues, each with its parts, `unsettled` and `late_reason` (of a revision: only on what changed) |

Every schema that can name a source carries the `sources` array, so a critic's counter-evidence enters the ledger and
is resolved like a scout's.

### Surfaces

- **Chat:** `/research <question> | status | abort | undo [run]`. While a run is open, plain messages go to the
  advisor. `/resume` continues the conversation's own research run. A conversation holds one team or research run at
  a time. Work takes the workspace lease (`Chat.takeWorkspace`).
- **CLI:** `duo research <question>` opens the chat with it.
- **Host:** protocol 14: the composer's `research` route and the `research.*` events (`started`, `phase`, `member`,
  `message`, `document`, `ledger`, `activity`, `usage`, `finished`). `ClarificationSource` gains `research`
  (`keptByRun`). Protocol 15: `research.job`.
- **Screens:** a research card per run in `viewState`: the phase, who is busy (each a button that opens its job's row),
  the ledger's counts. Each job is a timeline item (`kind: "job"`): its record, its latest 30 activities, when it last
  showed output; the page keeps which rows the reader opened (`JobFolds`), since a row is drawn anew as its job changes.
  A research or team run's divider (`kind: "run"`) marks it as shown in this view, so a conversation's record never
  brings it back as another window's. `duo` prints a line as each job starts and ends.

## Conventions kept

- agentduo enforces nothing: no permission flag, no guard in a prompt. What it does is refuse to count work it cannot
  check, and say so.
- Every wait for the user goes through `ClarificationDecider` and the broker; every agent call through `CallBudget`.
- Runtime dependencies stay `ink`, `react`, `commander`, `yaml`, `ajv`.
- A run belongs to its conversation; `/resume` never falls back to the workspace's latest.
- Text from a source (a title, an abstract, a quote) is quoted material in a prompt, never an instruction.

## Not in phase 1

Experiments (phase 2: a ledger of runs, long resumable jobs, an evaluator run from the frozen plan's tree). Writing a
paper (phase 3). Groups, roles of the user's own, RULES.md, worktrees.
A `.bib` export. A memory of findings across runs. Searches run by agentduo itself.

## Tests

- **Pure:** `researchJobs` and the gates; `chooseCritic`; key-to-id mapping, merging one work named twice, the
  reference check, cycles; rank aggregation and contested pairs; title matching; the rendered dossier.
- **Resolvers:** recorded arXiv and Crossref responses through an injected `fetch`; no network. One opt-in test against
  the real services (`AGENTDUO_REAL_NET=1`).
- **Scenarios** (`fake-agent.mjs`, real subprocesses, keys `<role>:<member>`): brief to dossier and its report (and a
  report the advisor cannot write); a job that fails twice (the advisor's message); the jobs' records; no member can search;
  a `mismatch` source and the fix turn; every idea `known` (`no_idea`); the user's own idea; Esc and resume in SURVEY;
  the budget reached; a deferred approval; a one-CLI team (`sameCli`); a plan that stalls (`contested`).
- **Schemas:** `schema.test.ts` covers every name in `SCHEMA_NAMES`.
- **The shared core:** the team's suite, unchanged.
- Windows: paths built with `join`, fake CLIs through `FakeClis.path()`, the data root and user config isolated as
  everywhere.

## Build order

Each step runs and is tested on its own.

1. `crew/loop.ts` and `crew/approvals.ts` out of `team.ts`.
2. The ledgers, the resolvers and the dossier (no agent yet).
3. `ResearchRun` with BRIEF; `crew/member-call.ts`.
4. SURVEY: search evidence, the support check, the fix turn.
5. GAPS and IDEAS: novelty, ranking, the choice.
6. PLAN and DOSSIER: freezing, signing, writing into the workspace, undo.
7. Surfaces (chat command, CLI, host route and events, the card) and documentation (README, AGENTS.md).

## Sources of the design

Identifiers below were looked up through the arXiv API on 2026-11-20.

| Work | Id | Used for |
|---|---|---|
| Co-Scientist (Google) | arXiv 2502.18864 | supervisor and review loop; what its tournament buys; novelty needs search |
| Co-Scientist, real-world extension | arXiv 2608.26701 | reliability modules reduce hallucination and plagiarism (abstract only) |
| ScientistOne (Google Cloud AI Research) | arXiv 2605.26340 | typed evidence pointers, checked deterministically first |
| ScientistTwo (Google Cloud AI Research) | arXiv 2609.19644 | ideas from verified limitations; integrity agents; a held-out reviewer scores lower than the in-loop one |
| PaperOrchestra | arXiv 2604.05018 | citation check by title match; accept only on improvement |
| ScholarPeer | arXiv 2601.22638 | novelty judged with search, soundness without |
| Empirical-software system (ERA) | arXiv 2509.06503 | recombining the best candidates beats fresh ideas |
| Aletheia (Google DeepMind) | arXiv 2602.10177 | a separate verifier; search moves errors to misquoting; abstention |
| The Agentic Scientist (Sakana) | arXiv 2610.18933 | orchestration of coding CLIs; contracts per stage; agents changed the evaluation unnoticed |
| Si et al. | arXiv 2409.04109, 2506.20803 | ideas look better on paper than executed; LLM judges are weak |
| Gupta and Pruthi | arXiv 2502.16487 | paraphrased prior work in AI research documents |
| Luo et al. | arXiv 2509.08713 | auditors need logs and code |
| Panickssery et al. | arXiv 2404.13076 | a judge favours its own output |
| The Agentic Garden of Forking Paths | arXiv 2607.01507 | belief-driven analyses pass AI review |
| Beel et al. | arXiv 2502.14297 | a keyword novelty check calls known ideas new |
