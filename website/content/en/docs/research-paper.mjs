export default ({ c, link, code, p, ul, table, steps, note, h3 }) => ({
  title: "The paper and its review",
  description: "Research phase 3: a LaTeX paper written from checked results, rounds with a critic, and a simulated conference review with outside readers, a chair and a revision plan you choose.",
  lead: p("Phase 3 writes one LaTeX paper on the results you choose. agentduo writes the bibliography and every number from its ledgers and refuses a draft that cites or states what the ledgers do not hold. A critic reviews each version, and, when the setup names a venue and the team has a reviewer, outside readers then review the kept version as a conference would."),
  sections: [
    {
      id: "gate",
      title: "The gate into phase 3",
      html: `${p("Once phase 2 has ended (" + link("docs/research-experiments#evidence", "how phase 2 ends") + "), you are asked <em>Next phase</em> again: choose the results the paper reports, or <em>Stop here</em>, and the run ends with the experiments.")}
${ul([
  "Each option is an experiment with a verdict, such as <em>I1 · supported</em> (the question lists up to five), with the comparisons of the brief it answers. A refuted result is a result too. An experiment that ended without a verdict cannot be chosen.",
  "Leaving an experiment out leaves the comparisons it answers open in the paper, and the paper has to say so.",
  `Your words with the answer go to the advisor. You can put the question off: ${c("/resume")} asks it again, and on a run that stopped here, ${c("/research continue")} does.`,
  "With the autopilot on, it goes on to the paper with every experiment that has a verdict (" + link("docs/research-autopilot", "Research autopilot") + ").",
])}`,
    },
    {
      id: "setup",
      title: "The paper setup",
      html: `${p("The advisor asks what it needs to know, unless your words already said it, then writes a paper setup. You approve it (<em>Approve</em>: the PI writes the paper) or tell the advisor what to change (<em>Ask for changes</em>).")}
${table({
  caption: "What a paper setup holds",
  head: ["Part", "What it says"],
  rows: [
    ["Template", "A venue’s template you name (a folder, or a " + c(".cls") + " file of yours), else LaTeX’s " + c("article")],
    ["Language", "The language the paper is written in"],
    ["Pages", "The page limit, or none"],
    ["Authors", "Anonymous, or none written. agentduo never writes a name: you add the authors yourself"],
    ["Compile", "Whether agentduo compiles each version on this machine with " + c("latexmk -pdf")],
    ["Venue", "The criteria of the simulated review: " + c("neurips-2026") + " (the default), " + c("icml-2026") + " or " + c("iclr-2026") + ". A venue you name that has no preset is recorded as the one these criteria stand in for"],
    ["Contribution", "For " + c("neurips-2026") + " only, the contribution type the paper claims: General, Theory, Use-Inspired, Concept & Feasibility, or Negative Results (a refuted hypothesis is Negative Results)"],
    ["Supplements", "Files of the dossier the simulated reviewers get beside the paper, only those you name"],
  ],
})}
${p("While the paper is written, a change of the template, the language, the page limit or the compile is a new setup version, which you approve again.")}`,
    },
    {
      id: "writing",
      title: "How a version is written",
      html: `${p("The PI writes the title, the abstract and the sections in LaTeX (each with a kind: introduction, related work, method, setup, results, discussion, limitations, conclusion or other). It points to the runs’ numbers and to the references instead of typing them. agentduo writes the rest around it, in a folder of its own for each version in the run’s folder:")}
${table({
  caption: "The files of a version",
  head: ["File", "Written by", "What it holds"],
  rows: [
    [c("main.tex"), "agentduo, around the PI’s sections", "The document class, the packages, the title, " + c("\\author{Anonymous}") + " or an empty author, the abstract, the sections and the bibliography"],
    [c("refs.bib"), "agentduo, from the source ledger", "One entry per citable source, keyed by its id (" + c("@misc{S12, …}") + "); a source agentduo could not look up is marked “not checked by agentduo”"],
    [c("results.tex"), "agentduo, from the run ledger", "Every value the paper may give, as " + c("\\res{<key>}")],
    [c("data/I1.csv"), "agentduo", "Each run the verdict rests on: its id, name, seed and metrics, for tables and plots"],
    ["The template’s files", "copied from your template", "When the setup names one"],
  ],
})}
${ul([
  `When the setup says so, agentduo compiles the version with ${c("latexmk -pdf")}. LaTeX’s errors, or a PDF over the page limit, go back to the PI for the next try. After three failed compiles in a row the rounds stop and the best version so far is kept.`,
  `Without ${c("latexmk")} on this machine’s PATH, agentduo warns once and writes the LaTeX without compiling it: you compile it yourself.`,
])}
${h3("checks", "What a draft must pass")}
${p("Before any agent reads a draft, agentduo checks it against the ledgers. A draft that fails is refused, with what to correct, and the PI writes it again.")}
${table({
  caption: "The checks of a draft",
  head: ["What", "Rule"],
  rows: [
    [c("\\cite{S12}"), "A source of the source ledger that agentduo found or could not look up. One it found missing, or found to be another work than cited, is refused"],
    [c("\\res{I1.idea.peak_mb.mean}"), "A key of " + c("results.tex") + ". In the abstract, results, discussion and conclusion, a decimal or a percentage typed by hand is refused"],
    [c("\\ev{R12, C3}"), "Points to evidence and prints nothing: ids of the ledgers (" + c("C") + " statements, " + c("S") + " sources, " + c("R") + " runs, " + c("D") + " deviations, " + c("Q") + " comparisons, " + c("X") + " exposures, " + c("A") + " assets, " + c("F") + " follow-ups), or a file such as " + c("code:I1/code/train.py") + " under the experiments folder"],
    ["Every sentence", "In the abstract, results, discussion and conclusion, each sentence carries a " + c("\\cite") + ", a " + c("\\res") + " or an " + c("\\ev")],
    ["Deviations and exposures", "Each deviation is mentioned (" + c("\\ev{D1}") + "), and each exposure of the paper’s experiments says how it bears on the result (" + c("\\ev{X1}") + ")"],
    ["Comparisons", "Each comparison of the brief is cited (" + c("\\ev{Q1}") + ") in the abstract, results, discussion or conclusion. An answered one is stated, in a sentence citing it, with a core test value or a verdict of its experiments; an open one is said to stay open, and the conclusion narrowed to what was answered"],
    ["The rest", "A results section; " + c("\\documentclass") + ", " + c("\\usepackage") + ", " + c("\\author") + ", " + c("\\input") + " and " + c("\\bibliography") + " left to agentduo; an answer to every issue of the review the version follows"],
  ],
})}
${p("These rules make every claim traceable: a reader of " + c("main.tex") + " can follow each number to the runs that produced it and each citation to a source agentduo looked up.")}
${h3("values", "The values a paper may give")}
${p("Each key of " + c("results.tex") + " carries its origin, and the checks use it.")}
${table({
  caption: "Keys of results.tex",
  head: ["Key", "Origin", "What it may support"],
  rows: [
    [c("I1.verdict") + ", " + c("I1.seeds") + ", " + c("I1.runs"), "The verdict", "The result and how many seeds and runs it rests on"],
    [c("I1.<run>.<metric>.mean") + " (or " + c(".median") + "), " + c(".sd") + ", " + c(".n"), "Core runs on test", "The main conclusions"],
    ["The same keys for an extended run", "Extended runs on test (given once their review passed)", "Further analyses, never the main conclusion"],
    [c("dev:I1.v2.<run>.<metric>"), "Development on dev", "How the method was chosen, never a conclusion"],
  ],
})}
${p("A value from an exploratory verdict is labelled exploratory, and a value of an experiment added after a simulated review is labelled as added.")}`,
    },
    {
      id: "rounds",
      title: "Rounds with a critic",
      html: `${p("A critic on another CLI than the PI’s reviews each version, in a fresh session each time, so it judges the version and not its memory of the last one. It scores soundness, evidence, honesty and clarity from 1 to 10, gives an overall score, and lists its issues with a severity. The PI’s next version answers every issue.")}
${ul([
  "agentduo keeps a version when its overall score rises, or stays equal with no axis lower.",
  `The rounds end when the kept version has no issue of a blocking severity (${c("quality_gates.blocking_severities")}); when a version is not kept (the earlier one stays); after ${c("research.limits.max_paper_rounds")} versions (3, or ${c("until_agreed")}: they stop once two reviews in a row find no fewer blocking issues); or after three failed compiles in a row.`,
  `${c("REVIEW.md")} lists every version’s scores, the critic’s issues and the PI’s answers, and how the rounds ended.`,
])}
${p("Without a venue in the setup or a reviewer in the team, the paper ends here (" + link("docs/research-paper#end", "the end of the run") + ").")}`,
    },
    {
      id: "review",
      title: "The simulated conference review",
      html: `${p("When the approved setup names a venue and the team has at least one " + c("reviewer") + " (agentduo’s default team has two, one on each CLI), the kept version goes to a simulated conference review before the run ends. It is agentduo’s simulation of a venue’s published criteria, not a review by the venue. If no version passed agentduo’s checks, there is no submission and no review.")}
${p("The paper reviewed gets an id, " + c("P1") + " (" + c("P2") + " for the next paper of the same run). The reviewer ids are agentduo’s: " + c("RC1") + "… for each comment of the reviews, " + c("W1") + "… for work items, " + c("E1") + "… for verified errors. Every answer of the review is checked so that each id is answered once.")}
${h3("submission", "What the reviewers read")}
${ul([
  "The submission: the kept version’s compiled PDF (" + c("paper.pdf") + "), or agentduo’s reader copy of its LaTeX (" + c("paper.md") + ") when it was not compiled; and the supplements the setup named (" + c("supplementary/1-<name>") + "…). Each file is listed with its SHA-256 in " + c("READER.md") + ".",
  "Nothing else of the run: not " + c("results.tex") + ", " + c("refs.bib") + " or " + c("data/") + ", no log, no ledger, not the brief, no score of the critic.",
  "Each reader and the chair works in a fresh call (no session kept or resumed), in a folder of its own in the run’s folder with a private copy of the submission.",
])}
${p("A conference reviewer judges what the paper shows. A reader that had seen the ledgers or the critic’s scores would judge what the team knows instead, and could not tell you whether the paper makes its case on its own.")}
${h3("rubrics", "The venues’ criteria")}
${table({
  caption: "The presets",
  head: ["Venue", "Criteria (1 to 4)", "Recommendation", "Chair’s first note"],
  rows: [
    [c("neurips-2026"), "Quality, Clarity, Significance, Originality", "1 to 6: 3 borderline reject, 4 borderline accept", "yes"],
    [c("icml-2026"), "Soundness, Presentation, Significance, Originality", "1 to 6: 3 weak reject, 4 weak accept", "no"],
    [c("iclr-2026"), "Soundness, Presentation, Contribution (1 to 4 in this simulation)", "0, 2, 4, 6, 8, 10: 4 marginally below, 6 marginally above the threshold", "no"],
  ],
})}
${p("Every reviewer also gives a confidence from 1 to 5, with what it actually checked. The criteria are copied into the run when the review starts, so a review resumed after an agentduo update goes on with the criteria it started with.")}
${h3("panel", "The steps of the review")}
${steps([
  ["Reading", p("Each reviewer reads alone: a summary, a judgment per criterion with where it checked it, strengths, weaknesses, comments (question, problem, suggestion, or a claim it could not verify; major or minor; what would resolve it), related work it knows, a recommendation and a confidence. A reading that fails is left out with a warning; when none succeeds, the review is marked unavailable.")],
  ["The chair’s note", p("For " + c("neurips-2026") + " only: the chair (a critic on another CLI than the PI’s) writes a short note to the authors naming the decisive comments.")],
  ["The authors’ response", p("The PI answers each comment, as a pointer to where the submission already shows it, a clarification, an acknowledged error, a promise of future work (no measured outcome), or a rebuttal. A location must be in the submission as submitted.")],
  ["Final readings", p("Each reviewer marks its own points resolved, partly resolved or open against the submission as submitted (a promise can acknowledge a problem while the claim stays open), and gives its final recommendation and what changed it.")],
  ["The chair’s meta-review", p("Where the reviewers agree and disagree, the decisive and the unresolved comments, and a simulated recommendation, accept or reject, for the version read.")],
  ["The critic’s sorting", p("A critic sorts every comment: settled by the response, declined (with the reason), or needing work. Work becomes items " + c("W1") + "… (text, literature, code or an experiment), one item per thing asked for. A verified error, an error that affects a scientific claim, becomes " + c("E1") + "…, with the claim, what shows the error, where it stands and what a corrected version must show. A reviewer’s objection or a low rating alone is not an error.")],
])}
${p("agentduo writes " + c("paper/READER.md") + " as soon as the sorting is done: the submission, every review, the discussion and the sorting. The advisor then tells you what the reviewers said, and agentduo adds the link, the work proposed and the verified errors.")}`,
    },
    {
      id: "revision-plan",
      title: "The revision plan",
      html: `${p("What the team does after the review is your choice. You are asked <em>Revision</em>; when the critic proposes no work, the decision is recorded without a question.")}
${table({
  caption: "Answers to Revision",
  head: ["Answer", "What happens"],
  rows: [
    ["<em>Approve all</em>", "The team does every item, then the PI revises the submitted version"],
    ["<em>Choose items</em>", "Pages of up to five items (<em>Revision 1/2</em>…, with <em>None on this page</em>), then a summary: <em>Confirm selection</em>, <em>Change selection</em> or <em>Skip revision</em>"],
    ["<em>Skip revision</em>", "The submitted version is kept as it is"],
  ],
})}
${ul([
  "When there are verified errors, the question names the items that correct them: leaving them out leaves the paper a draft with unresolved issues.",
  "Your words go to the advisor as a note and never change the choice; words alone ask the question again.",
  "The autopilot approves the plan (<em>Approve all</em>) only when you let it when you turned it on; otherwise the run waits for you here (" + link("docs/research-autopilot", "Research autopilot") + ").",
])}`,
    },
    {
      id: "work",
      title: "Work beyond the text",
      html: `${p("Text items are done by the rewrite. The other approved items run first, each ending with an outcome the rewrite is given:")}
${table({
  caption: "Work items beyond text",
  head: ["Kind", "What runs", "Outcome"],
  rows: [
    ["Literature", "A survey topic of its own, as in phase 1: a scout searches for the missing work, agentduo looks it up, a critic checks what is said of it", "Verified, or unverifiable; the rewrite cites only what passed agentduo’s checks"],
    ["Code", "The experiment is reopened at the correction it needs. For an experiment confirmed on test, you are asked <em>Correction</em> first (below)", "The corrected confirmation and its verdict, with the earlier verdict kept on record; or the code left as it was"],
    ["Experiment", "A new experiment on the parent’s plan, named after both (" + c("I1-RC5") + "), through phase 2’s steps: contract, development, confirmation, batches you approve (" + link("docs/research-experiments", "Experiments") + ")", "Its verdict, which joins the paper’s results labelled as added after the review"],
  ],
})}
${p("A code correction after the experiment’s confirmation was seen on test is a deviation, so only you allow it. <em>Correction</em> offers <em>Allow the correction</em> (its engineer corrects the code from the method as evaluated, a new confirmation batch is asked of you, and the deviation is recorded) or <em>Leave the code</em> (the verdict stands as audited, and the rewrite narrows the claim the fault bears on). The autopilot never answers it. An experiment of the older flow is reopened without the question, with a new full batch. An experiment with no confirmed result has nothing to correct, and the rewrite states the limitation.")}
${h3("exploratory", "Exploratory verdicts")}
${p("The reviewers read the results on the test files, so work prompted by their reviews is informed by test results: an added experiment on the parent’s test files, or a correction after a look at test, carries an exposure (" + link("docs/research-experiments#deviations", "deviations and exposures") + "). A verdict on test files an exposure covers is exploratory: its values say so, the comparison of the brief it would answer stays unanswered in the paper, and the paper must state the exposure. Only fresh held-out data, disjoint from what informed the change, confirms such a result independently.")}`,
    },
    {
      id: "rewrite",
      title: "The rewrite",
      html: `${p("Once the approved work has its outcomes, the PI rewrites the version the reviewers read: it answers every approved comment and uses each work item’s outcome. Each version passes the same checks and the same compile as before, and a critic on another CLI reviews it, also checking each verified error: resolved or still open in that version.")}
${ul([
  "A version is eligible only when no verified error is open in it. An eligible version is kept by the same rule as the rounds (its overall score rises, or stays equal with no axis lower), and the kept eligible version is the one exported as the revised paper. With no verified error, the version the reviewers read is the one to beat.",
  `The rewrite’s versions are counted from its start and bounded by ${c("research.limits.max_paper_rounds")} (with ${c("until_agreed")}, it stops once two reviews in a row find no fewer blocking issues and open errors).`,
  "A version with an open verified error is never exported. When no version resolves every verified error, the paper stays the version the reviewers read, called a draft with unresolved issues, with the open errors named. The same holds when you skip the revision while there are verified errors.",
])}`,
    },
    {
      id: "end",
      title: "The end of the run",
      html: `${p("When the rounds, and the simulated review if there is one, have ended, agentduo writes the kept version into the dossier and the run is done once the advisor has given its last answer.")}
${code(`research/<slug>/
  REPORT.md        written again: the paper, its versions, the review, and what to check yourself
  paper/
    main.tex       with refs.bib, results.tex, data/ and the template's files
    main.pdf       when agentduo compiled it
    REVIEW.md      the critic's rounds
    READER.md      the simulated review, then what the team did after it`, { label: "What phase 3 leaves in the dossier" })}
${ul([
  c("READER.md") + " has two parts: the panel (the submission, the reviews, the discussion, the chair’s recommendation), then, under “After the review: what the team did”, what the panel never saw: the sorting, your decision, the work and the revision.",
  c("REPORT.md") + " gets the paper’s title and abstract, its files, each version’s scores, how the rounds ended, the simulated review’s outcome, and what to check yourself: that each cited work says what the paper says it does (the critic read them, not you), each number against " + c("EXPERIMENTS.md") + ", the framing of a refuted or inconclusive result, the PDF’s layout (or that it compiles), and the authors, which agentduo never writes.",
  "The advisor’s last answer links the paper, " + c("REVIEW.md") + " and " + c("REPORT.md") + ".",
])}
${note(p("A simulated review is a rehearsal. Its recommendation says how readers holding the venue’s criteria judged this submission, not whether the venue will accept it."), "note")}`,
    },
    {
      id: "continue",
      title: "A new paper with /research continue",
      html: `${p(c("/research continue") + " on a run whose paper is written asks the gate to the paper again. Experiments that stopped at the fix limit are asked about first and can reach a verdict now (" + link("docs/research-experiments#continue", "/research continue in phase 2") + ").")}
${ul([
  "Choosing the results again moves the paper written so far, with its " + c("READER.md") + " and " + c("REVIEW.md") + ", to " + c("paper-1/") + " of the dossier (" + c("paper-2/") + "…), and its drafts beside it in the run’s folder.",
  "You approve the paper setup again, or ask the advisor to change it (anonymous authors this time, another template, a page limit, the language).",
  "The new paper is reviewed as " + c("P2") + ".",
  "If the autopilot was on, it is turned off: writing the paper again is your decision. " + c("/research autopilot on") + " hands it back.",
])}
${code("/research continue")}`,
    },
  ],
  related: ["docs/research", "docs/research-experiments", "docs/research-autopilot"],
});
