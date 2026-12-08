export default ({ c, link, code, ex, p, ul, table, steps, note, h3 }) => ({
  title: "Research mode",
  description: "Research mode hands a question to a team you reach through its advisor: a checked survey, gaps, ranked ideas and frozen plans in a dossier, then experiments and a paper if you go on.",
  lead: p(c("/research <question>") + " hands a research question to a team of agents, and from then on you talk to its advisor only. Phase 1 surveys the literature, maps the gaps, ranks ideas and plans the ones you choose. It ends with a dossier in your folder in which every statement points to a source that AgentDuo looked up itself. Two more phases follow only when you say so: experiments on the frozen plans, and a paper on their results."),
  sections: [
    {
      id: "when",
      title: "When to use it",
      html: `${p("Use it before you build anything: when you want to know what is already known about a question, where the open gaps are, which ideas are new enough to try and how one would test them. An agent asked to do all that in one turn tends to invent sources, call known ideas new and judge its own work. Research mode splits the work among several members, checks every pointer to a source itself, and has each piece judged by a member on the other CLI than its author's.")}
${ul([
  "It runs wherever the chat runs, in any folder, also one without a Git repository. The members return structured answers and AgentDuo writes every file; in phase 1 they are told to write nothing in your folder.",
  "“Nothing worth doing was found” is a result. A run can end with no idea planned, and its dossier still holds the survey, the gaps, and the ideas that were dropped with the reason for each.",
  `It answers questions; it does not change your code. To build something, use the ${link("docs/pipeline", "pipeline")} or ${link("docs/team", "team mode")}.`,
])}`,
    },
    {
      id: "start",
      title: "Starting a run",
      html: `${table({
  caption: "Ways to start a research run",
  head: ["Where", "How"],
  rows: [
    ["Chat (any interface)", c("/research <question>") + ", or <em>Research</em> in the recipient menu of the desktop app and VS Code, then your question"],
    ["Terminal", c('duo research "<question>"') + " opens the chat with " + c("/research <question>") + " already sent"],
  ],
})}
${ul([
  "Before anything starts, AgentDuo checks the team’s configuration (exactly one advisor and one PI, at least one scout and one critic) and that the CLIs its members use are installed.",
  "The run gets an id such as " + c("20261120-093000-llm-judges-and-position-bias") + " and belongs to the conversation that started it. A conversation holds one team or research run at a time.",
  "Files you attach to the question, or to a later message for the advisor, are copied into the run, and every member is given them.",
  "While the run is open, your plain messages go to the advisor. It answers them; only a new research question changes the brief.",
])}
${table({
  caption: "Commands of a research run",
  head: ["Command", "What it does"],
  rows: [
    [c("/research <question>"), "Starts a run with this question."],
    [c("/research status"), "Where the run stands: its phase, what waits for you, the topics, how many sources were verified and statements supported, the gaps, ideas and plans, where the dossier is, and the experiments and paper once they exist."],
    [c("/research abort"), "Ends the run for good. Runs of its experiments that are still going are stopped too."],
    [c("/research continue [run]"), "Goes on with this conversation’s latest research run (or the one named), also one that has ended: see " + link("docs/research#continue-undo", "below") + "."],
    [c("/research undo [run]"), "Takes the dossier back out of your folder, while no file of it changed."],
    [c("/research autopilot on|off"), "Hands the decisions of phases 2 and 3 to the " + link("docs/research-autopilot", "autopilot") + ", or back to you."],
    [c("/resume"), "Continues this conversation’s research run that stopped or waits for you, and raises a budget limit it reached. " + c("/resume <message>") + " also tells the advisor something; " + c("/resume <run id>") + " names a run."],
    ["Esc", "Stops the members’ calls. The run is stopped, not ended: " + c("/resume") + " goes on."],
  ],
})}`,
    },
    {
      id: "members",
      title: "The advisor and the team",
      html: `${p("You talk to the <strong>advisor</strong> only. It asks you what it needs to know, introduces the ideas you choose from, and sums up what the team found. Every wait for you is a question card in the chat: an approval, a choice, or the advisor’s own questions. The other members never ask you anything.")}
${table({
  caption: "Research roles",
  head: ["Role", "What it does", "Default team"],
  rows: [
    [c("advisor"), "Talks with you: the brief, the ideas to choose from, the summary of the dossier, the milestones, the final answer. Exactly one.", "one, on Codex"],
    [c("pi"), "Splits the survey into topics, writes the gap map and the plans. In phase 2 it writes each experiment’s contract; in phase 3, the paper. Exactly one.", "one, on Claude Code"],
    [c("scout"), "Surveys one topic with a web search, and proposes ideas from the open gaps. At least one.", "one on each CLI"],
    [c("critic"), "Checks statements against their sources, tries to close each gap, checks the ideas’ novelty, ranks them, and criticises the plans; later the contracts, the runs and the paper. At least one.", "one on each CLI"],
    [c("engineer"), "Writes and fixes the experiments’ code (phase 2). Without one, the scouts write it.", "one on each CLI"],
    [c("reviewer"), "Reads the finished paper as an outside conference reviewer, told nothing of the run (phase 3). Without one, the paper gets no simulated review.", "one on each CLI"],
  ],
})}
${ul([
  "Whoever judges a piece of work runs on the other CLI than its author. When the team has no free critic on the other CLI, one on the same CLI does the job, AgentDuo warns, and the dossier lists the item as judged on its author’s CLI.",
  `Every call of a member is a <strong>job</strong>, a row in the chat. Open it to see who runs it, on which CLI and model, whether it is running, retrying, done, failed or stopped, since when and when it last showed output, its attempts, its searches, pages and files, its tokens and cost, and a line of AgentDuo’s on what came of it. The research card shows the phase and who is at work; each name opens that member’s job. In the terminal, ${c("duo")} prints a line as each job starts and ends.`,
])}`,
    },
    {
      id: "phases",
      title: "Three phases and the gates between them",
      html: `${steps([
  ["Phase 1: the question", p("The brief, the survey, the gaps, the ideas, the plans and the dossier. This page describes it.")],
  ["Phase 2: experiments", p("Experiments on the frozen plans you choose. " + link("docs/research-experiments", "Experiments") + ".")],
  ["Phase 3: a paper", p("A paper on the results you choose, and a simulated conference review. " + link("docs/research-paper", "The paper and its review") + ".")],
])}
${p("A run goes from one phase to the next only through a gate, a question titled <em>Next phase</em>. After the dossier it lists the frozen plans (choose any), <em>Autopilot to the paper</em>, and <em>Stop here</em>; after the experiments, the experiments that have a verdict and <em>Stop here</em>. <em>Stop here</em> ends the run and keeps everything; " + c("/research continue") + " asks the gate again later. Only a frozen plan can go on to the experiments: a run that froze none ends with the dossier, and its last answer says so.")}
${h3("milestones", "Milestones")}
${p("When the run reaches a milestone, the advisor tells you in a message of its own: a batch of runs handed over for you to run elsewhere, a stop in an experiment’s development, the end of the experiments, the end of the paper, the simulated review coming in. Its words come first, in your language, then AgentDuo’s facts and links below them. What comes next (the next question, the gate, the end of the run) waits for that message. When the advisor’s turn fails, AgentDuo says it in its own words and the run goes on.")}`,
    },
    {
      id: "brief",
      title: "The brief and the topics",
      html: `${p("The advisor asks you questions, a few at a time, until the question, the scope, what counts as evidence and how to choose between ideas are clear. Then it writes a <strong>brief</strong>:")}
${ul([
  "the question, what is in scope and what is out of it;",
  "seeds: sources you name or attach, and whether to survey only them (then no web search is needed);",
  "what counts as evidence, the criteria for choosing between ideas, and a cutoff date after which a work is not prior art;",
  "when the study will test something, the contribution you are after and the comparisons an answer needs (" + c("Q1") + ", " + c("Q2") + "…). The experiments and the paper are held to them.",
])}
${p("A question titled <em>Brief</em> asks you to <em>Approve</em> it or <em>Ask for changes</em> in your own words. Once you approve, the PI splits the question into topics (up to " + c("research.limits.max_topics") + ", 5 by default), each with its own questions and a scout. If you later ask the advisor a new research question, it writes a new brief for you to approve, and the survey starts again; the sources already verified stay verified.")}`,
    },
    {
      id: "survey",
      title: "The survey and web searches",
      html: `${p("Scouts survey their topics in parallel (" + c("research.max_parallel") + " member calls at once). A survey returns its sources, its statements and a short summary. It counts only if the scout’s turn shows a search:")}
${ul([
  "Claude Code’s " + c("WebSearch") + " or " + c("WebFetch") + ", Codex’s web search, or another tool the scout names (a literature MCP server, for example) whose call succeeded;",
  "a survey written without a search is not used, the scout is marked as one that cannot search, and its topic goes to another scout;",
  "when no scout can search, the advisor tells you what was seen for each CLI and the run waits. " + c("/resume") + " tries again;",
  "a brief that names its seeds and says to survey only them needs no search.",
])}
${note(p("Whether a member can search is up to its CLI’s own configuration; AgentDuo adds no permission. If the scouts cannot search, allow web search and page fetching in Claude Code’s or Codex’s settings, or name the sources to survey in the brief. " + link("docs/permissions", "Permissions") + "."))}`,
    },
    {
      id: "ledgers",
      title: "The source and claim ledgers",
      html: `${p("Everything the team finds goes into two ledgers. The agents write their own keys in an answer (" + c("s1") + ", " + c("c1") + "); AgentDuo gives each entry an id of its own and rewrites the references, so later prompts and the dossier use the ledger’s ids.")}
${table({
  caption: "The two ledgers",
  head: ["Ledger", "Ids", "Holds"],
  rows: [
    ["Sources", c("S1") + ", " + c("S2") + "…", "Each work cited: its identifier (an arXiv id, a DOI or a URL), what the agent claimed (title, authors, year), and AgentDuo’s lookup of it. Two members naming one work get one source."],
    ["Claims (statements)", c("C1") + ", " + c("C2") + "…", "Each statement: reported from sources (with quotes when the agent gives them) or inferred from other statements; who wrote it and where (" + c("survey:T2") + ", " + c("gap:G3") + "…); the checks below."],
  ],
})}
${p("In prose, a statement carries its markers: " + c("[C12]") + ", " + c("[S3]") + ". A marker that names no ledger entry makes AgentDuo refuse the answer, and the rendered dossier is checked the same way. Each statement is checked twice, in this order:")}
${steps([
  ["AgentDuo’s own check", p("A reported statement names at least one source of the ledger, and none of them was found to be missing or another work. A quote is looked for in the abstract AgentDuo found (not finding it is no failure: most quotes come from the body). An inferred statement rests on statements that exist, with no cycle.")],
  ["A critic on the other CLI", p("It marks the statement <em>supported</em>, <em>partly</em> or <em>unsupported</em>, and says what it read: the source’s full text when it could open it, or the abstract AgentDuo gave it. A statement that cites a work that does not exist is unsupported without a critic.")],
])}
${p("An unsupported statement goes back to its scout once, to correct or withdraw it. A withdrawn statement leaves the dossier; one neither corrected nor withdrawn stays, flagged.")}`,
    },
    {
      id: "lookups",
      title: "How AgentDuo looks sources up",
      html: `${p("The agents find sources; AgentDuo checks them, with its own requests to public services:")}
${table({
  caption: "Source lookups",
  head: ["Identifier", "Looked up in"],
  rows: [
    ["arXiv id (or an arXiv DOI)", "arXiv’s API, many ids per request, at least three seconds apart"],
    ["DOI", "Crossref; then OpenAlex, with your key; then doi.org, which says whether the DOI exists at all"],
    ["URL alone", "Crossref’s title search (then OpenAlex’s, with your key), accepted only when a record’s title matches"],
  ],
})}
${table({
  caption: "What a lookup finds",
  head: ["Status", "Meaning"],
  rows: [
    ["verified", "The identifier exists and the claimed title matches the record’s."],
    ["another work", "The identifier exists, but names a different work."],
    ["not found", "The service has no such identifier."],
    ["unchecked", "A URL with no title match, a service that could not be reached, a DOI Crossref has no record of, or lookups turned off."],
  ],
})}
${ul([
  "Only the identifier or the title leaves your machine, with " + c("agentduo/<version>") + " as the User-Agent and no contact details. A request times out after 10 seconds and is tried twice.",
  "A service that cannot be reached leaves its sources unchecked, with one warning; they are looked up once more before the dossier is offered.",
  "OpenAlex is asked only with your API key: add " + c("openalex") + " to " + c("research.sources.resolvers") + " and name the environment variable that holds the key in " + c("research.sources.openalex_key_env") + ". The key itself is never saved in a config file.",
  c("research.sources.resolvers: []") + " turns every lookup off: every source stays unchecked.",
])}`,
    },
    {
      id: "ideas",
      title: "Gaps and ideas",
      html: `${steps([
  ["Gaps", p("The PI maps the gaps from the surveyed statements: limitations, unexplored questions, contradictions, weak evaluations. A critic tries to close each one by finding the work that already did it, and answers <em>open</em>, <em>closed</em> or <em>unclear</em>. An unclear gap is surveyed once more.")],
  ["Ideas", p("The scouts propose ideas from the open gaps, each with a hypothesis an experiment could refute, the nearest works and how the idea differs from them. A critic checks their novelty with a search: a known idea is dropped, a duplicate is merged, an incremental one is kept and flagged. When fewer than three ideas are left, another round runs (" + c("research.limits.max_idea_rounds") + " in all).")],
  ["Ranking", p("Two critics, on different CLIs when the team has them, rank the ideas in opposite orders, without their authors, scoring each against the brief’s criteria. AgentDuo orders them by mean rank. A pair near the shortlist’s cut that the two order oppositely is judged once more by each critic, reading the other’s reasons (" + c("research.limits.max_duels") + " pairs); a pair they still disagree on stays marked contested.")],
  ["Your choice", p("The advisor explains the ranking, then a question titled <em>Ideas</em> lists the top ideas (" + c("research.limits.shortlist") + ", at most 5) by their pitch, and <em>None of these</em>. Choose any. Your own words are an idea of yours: its novelty is checked and shown, but it is never dropped.")],
])}`,
    },
    {
      id: "plans",
      title: "Plans, the critic and rounds",
      html: `${p("The PI writes a plan for each idea you chose: the hypothesis and its predictions, what result would support it and what would refute it (fixed before any result exists), the baselines, data, metrics, ablations, threats to validity, steps, a compute estimate and risks. A critic on the other CLI criticises each version, and the PI answers every issue in the next.")}
${ul([
  "A version with no issue of a blocking severity (" + c("quality_gates.blocking_severities") + ", by default critical and high) is <strong>frozen</strong>, with a digest. Phase 2 holds its experiment to exactly that text.",
  "A revision changes only what the issues (and your words) find wrong. The PI names in each answer the parts it changed, and AgentDuo refuses a revision that changed a part no answer names. The critic is shown the changes, not the whole plan again, and raises nothing new on the parts left alone unless it is critical.",
  "A plan still blocked at its last version (" + c("research.limits.max_plan_rounds") + ", 3 by default), or whose blocking issues come back unchanged, is <strong>contested</strong>.",
  c("max_plan_rounds: until_agreed") + " lets versions go on until the critic passes one, and stops them once two versions in a row leave no fewer blocking issues. The same setting exists for the contracts and the paper.",
])}
${h3("contested", "Contested plans")}
${p("Before the dossier, a question titled <em>Plans</em> asks what becomes of a contested plan: <em>One more version</em> (still blocked, you are asked again), <em>Until agreed</em>, or <em>Leave contested</em>. With several, a second question asks which of them. Your own words go to the PI with its next version.")}
${h3("dropped", "Dropping plans")}
${p("To stop planning some ideas, tell the advisor (“drop I4, go on with I6 only”). It never drops a plan itself: a question titled <em>Drop plans</em> names each plan’s status and the plans kept, and asks <em>Drop them</em> or <em>Keep planning</em>. On <em>Drop them</em>, the plans you named stop at once, a call running for them included. A dropped plan is planned no further, stays in the dossier as it was, and goes on to no experiment. A frozen plan cannot be dropped.")}`,
    },
    {
      id: "dossier",
      title: "The dossier, REPORT.md and the final answer",
      html: `${p("Once every plan is frozen, contested or dropped, the advisor sums up the dossier: what was found and how far it can be trusted, marked with the ledger’s ids, then each frozen plan. A question titled <em>Dossier</em> gives the counts (sources verified, statements supported, how many were checked against full texts and how many against abstracts only) and asks you to <em>Sign</em> or <em>Ask for changes</em>. Once you sign, the dossier is written into your folder:")}
${table({
  caption: "The dossier’s files, in research/<slug>/",
  head: ["File", "What it holds"],
  rows: [
    [c("README.md"), "The advisor’s summary, the outcome, the table of what was checked and how far, and who did what: each phase’s members with their CLI and model, every item judged on its author’s CLI, and your decisions with their dates."],
    [c("brief.md"), "The approved brief."],
    [c("survey.md"), "The survey by topic; every sentence carries its " + c("[C…]") + " and " + c("[S…]") + " markers."],
    [c("gaps.md"), "The gaps, the closed ones too, with the work that closed them."],
    [c("ideas.md"), "The ranking, where the critics differ, and the dropped ideas with the reason for each."],
    [c("plans/<idea>.md"), "Each plan: frozen, contested or dropped, with its critique and open issues."],
    [c("sources.md") + ", " + c("sources.json") + ", " + c("claims.json"), "The two ledgers."],
    [c("REPORT.md"), "The report of the whole run, written after you sign."],
  ],
})}
${p("The folder is " + c("research/<slug>/") + ", named after the brief; if that folder exists, " + c("<slug>-2") + " and so on.")}
${h3("report", "The report and the final answer")}
${p("After your signature the advisor writes a report of the whole run from AgentDuo’s record of it: the phases and their times, every job and what came of it, what failed and what that cost, your decisions, the ledgers, the ideas and plans, and the usage per member. It adds no claim of its own. AgentDuo appends its own tables of numbers and writes the result as " + c("REPORT.md") + " beside the dossier. When the advisor cannot write it, " + c("REPORT.md") + " holds the numbers alone and says so.")}
${p("The chat then ends phase 1 with the advisor’s last answer: its signed summary of the dossier (what was found and how far it can be trusted, then each frozen plan: the idea, what the plan does, its data and where that comes from, its baselines and metrics), with links to the dossier and to " + c("REPORT.md") + ". If a plan is frozen, the gate to the experiments comes next.")}`,
    },
    {
      id: "later-phases",
      title: "Phases 2 and 3",
      html: `${p("<strong>Experiments.</strong> For each plan you take through the gate, the PI writes a contract fixed before any code: the brief’s comparisons it settles, the metrics and how they are computed, the datasets with their dev and test splits, the baselines, the seeds, the smallest gain that counts, the rules that would support or refute the hypothesis, and an evaluator that AgentDuo checks and freezes. The engineer develops the method on the dev split only; the chosen version is confirmed on the test split from a saved copy of its code. You approve the run setup and the batches that run on the test split, on this machine or elsewhere, and AgentDuo computes the verdict itself from the contract’s rule: supported, refuted or inconclusive. " + link("docs/research-experiments", "Experiments") + ".")}
${p("<strong>The paper.</strong> After a second gate, the advisor writes a paper setup you approve (venue, template, language, pages, anonymity). The PI writes the sections in LaTeX; AgentDuo builds the bibliography from the source ledger and the numbers from the runs, and refuses a draft that cites an unknown source or types a number by hand. A critic on the other CLI reviews each version, and a revision is kept only when its score rises. With reviewers in the team and a venue in the paper setup, outside readers then review the paper as a conference would. " + link("docs/research-paper", "The paper and its review") + ".")}
${p("From the gate to the experiments, the " + link("docs/research-autopilot", "autopilot") + " can answer those phases’ questions for you and run the batches on a server over SSH.")}`,
    },
    {
      id: "continue-undo",
      title: "Continuing and undoing",
      html: `${h3("continue", "/research continue")}
${p(c("/research continue") + " picks up this conversation’s latest research run; " + c("/research continue <run id>") + " names another. It raises a budget limit the run reached, like " + c("/resume") + ".")}
${ul([
  "A run that is not over simply goes on.",
  "A run that stopped at a gate asks that gate again: the experiments after the dossier, the paper after the experiments, or a new paper after a written one.",
  "A signed run with contested plans first asks <em>Plans</em> again. AgentDuo writes the revised plans into the dossier in your folder (a file you changed since is left as you made it, with a warning) and updates " + c("REPORT.md") + "’s numbers, then asks the gate once a plan is frozen.",
  "Experiments that ended with a contested contract or at the fix limit are asked about again in the same way (" + link("docs/research-experiments", "Experiments") + ").",
  "An aborted run cannot go on.",
])}
${h3("undo", "/research undo")}
${p(c("/research undo") + " removes the dossier the latest run wrote into this folder; " + c("/research undo <run id>") + " names the run. It works only while every file the run wrote, " + c("REPORT.md") + " included, is as the run wrote it: otherwise it refuses and names the changed files. Folders the dossier made are removed once empty; the experiments’ folder (their code and runs) stays. It does not run while work is going on in the chat.")}`,
    },
    {
      id: "stops",
      title: "When a run stops",
      html: `${table({
  caption: "Why a research run stops, and how to go on",
  head: ["What happened", "What you see", "To go on"],
  rows: [
    ["A job failed twice", "The run stops starting work. The advisor first tells you what failed and what you can do; the job’s row shows it failed.", c("/resume") + " tries the job again; " + c("/research abort") + " ends the run"],
    ["No scout could search", "The advisor says what it saw for each CLI; the run waits.", "Allow web search in the CLI’s settings, then " + c("/resume")],
    ["A budget limit reached", "A warning names the limit (" + c("limits.max_run_tokens") + ", " + c("max_run_cost_usd") + ", " + c("max_run_agent_calls") + ", " + c("max_run_minutes") + "; none by default).", c("/resume") + " raises each limit reached: what was used, plus the configured amount again"],
    ["Esc", "The members’ calls stop; the run is stopped.", c("/resume") + ", or " + c("/resume <message>") + " to tell the advisor something first"],
    ["A question you put off", "The run waits for your answer.", c("/resume") + " asks it again"],
  ],
})}
${p("A job’s result enters the run only when the job succeeded, so a job run again never writes anything twice. When you open the conversation again, a waiting or stopped run is named with a hint to " + c("/resume") + ".")}`,
    },
    {
      id: "config",
      title: "Configuration",
      html: `${p("The team and its limits are the " + c("research:") + " key of " + c("config.yaml") + ". A complete example:")}
${ex("config/research.yaml", { label: ".agentduo/config.yaml" })}
${h3("members-config", "research.members")}
${p("One entry per role, or per group of members of one role. " + c("research.members") + " is a list, so a config file that sets it replaces the earlier list whole: give every member.")}
${table({
  caption: "Keys of a research.members entry",
  head: ["Key", "Value"],
  rows: [
    [c("role"), c("advisor") + ", " + c("pi") + ", " + c("scout") + ", " + c("critic") + ", " + c("engineer") + " or " + c("reviewer")],
    [c("level"), "A level of " + c("team.levels") + " (" + c("junior") + ", " + c("mid") + ", " + c("senior") + " by default); a member with no model or effort of its own takes its level’s"],
    [c("cli"), c("claude") + " or " + c("codex")],
    [c("count"), "Several members of this entry: " + c("scout-1") + ", " + c("scout-2") + "…"],
    [c("name"), "A name of its own (lowercase letters, digits, " + c("-") + " and " + c("_") + "); with a name, " + c("count") + " is 1"],
    [c("model") + ", " + c("effort") + ", " + c("args"), "What this member’s calls run with on its CLI; " + c("effort") + " must be one the CLI takes"],
  ],
})}
${p("A team needs exactly one advisor and one PI, and at least one scout and one critic; otherwise " + c("/research") + " does not start and says why. Each role’s identity, the text that tells a member what it is, is " + c(".agentduo/research/roles/<role>/IDENTITY.md") + " in the project, else " + c("research/roles/<role>/IDENTITY.md") + " beside your user " + c("config.yaml") + ", else AgentDuo’s own.")}
${h3("limits-config", "Limits and sources")}
${table({
  caption: "research keys for phase 1",
  head: ["Key", "Default", "In Settings", "What it sets"],
  rows: [
    [c("research.max_parallel"), "3", "Calls at once", "Member calls at the same time; the advisor’s turns do not count, since you wait for them"],
    [c("research.limits.max_topics"), "5", "Survey topics", "The most topics the PI may split the survey into"],
    [c("research.limits.max_ideas"), "12", "Ideas per round", "Ideas asked for in one round, split among the scouts"],
    [c("research.limits.shortlist"), "5", "Ideas you choose from", "Ranked ideas offered to you, 1 to 5"],
    [c("research.limits.max_idea_rounds"), "2", "Idea rounds", "Rounds of ideas, the first included"],
    [c("research.limits.max_plan_rounds"), "3", "Plan versions", "Versions of a plan, the first included, or " + c("until_agreed")],
    [c("research.limits.max_duels"), "2", "Close pairs judged again", "Contested pairs near the shortlist’s cut judged once more; 0 for none"],
    [c("research.sources.resolvers"), c("[arxiv, crossref]"), "Source lookups", "The services AgentDuo looks sources up in: " + c("arxiv") + ", " + c("crossref") + ", " + c("openalex") + "; " + c("[]") + " for none"],
    [c("research.sources.openalex_key_env"), c("null"), "OpenAlex key variable", "The name of the environment variable that holds your OpenAlex key"],
  ],
})}
${p("The keys for phases 2 and 3 (" + c("max_contract_rounds") + ", " + c("max_fix_rounds") + ", " + c("dev_patience") + ", " + c("max_parallel_runs") + ", " + c("max_compute_hours") + ", " + c("max_paper_rounds") + ") are on " + link("docs/research-experiments", "Experiments") + " and " + link("docs/research-paper", "The paper and its review") + ". A run’s budget is the general " + c("limits.max_run_*") + " keys (" + link("docs/config-reference#limits", "configuration reference") + ").")}
${h3("when-applies", "When a change applies")}
${ul([
  "A research run keeps the configuration and identities it started with, also when you resume it: every " + c("research.*") + " key reaches only the runs started after the change.",
  "One exception: a member’s model, effort and args follow the configuration in force from that member’s next call, also in a run that is going or resumed. The chat says which members changed.",
  "Who plays which role, on which CLI, and how many stay as the run started; a change there reaches new runs only.",
])}
${p(link("docs/configuration#when-it-applies", "When a change applies") + " covers the other keys.")}
${h3("settings", "In the desktop app")}
${p("Settings → Configuration → <em>Research</em> sets all of it, for <em>All projects</em>, <em>This project</em> or <em>Until app closes</em> (<em>Apply changes to</em>, at the top). Its cards are Calls, Rounds, Experiments, Paper and Sources; each loop a critic ends has an <em>Until agreed</em> box.")}
${p("Its <strong>Members</strong> list edits " + c("research.members") + ": one row per entry, with the role, <em>CLI</em>, <em>Level</em>, <em>Model</em> and <em>Effort</em> (the level’s when the row has none), <em>How many</em> for scouts, critics, engineers and reviewers, and a <em>Name</em>. The list is checked as you edit it, and <em>Save members</em> saves it whole, for all projects or this project; a session holds no list of its own. <em>Reset</em> takes the list out of that file again.")}`,
    },
    {
      id: "files",
      title: "Where runs and the dossier live",
      html: `${table({
  caption: "Research files",
  head: ["What", "Where"],
  rows: [
    ["A research run", c(".agentduo/runs/research/<run id>/") + " (under " + c("paths.runs_dir") + "): " + c("state.json") + ", saved after every change; " + c("config.json") + " and " + c("identities.json") + ", what the run started with; " + c("logs/") + ", every member call; the copies of your attached files; " + c("dossier/") + ", the dossier as it stands"],
    ["The signed dossier", c("research/<slug>/") + " in your folder, with " + c("REPORT.md")],
    ["Your own identities", c(".agentduo/research/roles/<role>/IDENTITY.md") + ", or " + c("research/roles/<role>/IDENTITY.md") + " beside your user " + c("config.yaml")],
  ],
})}
${p("Research runs live apart from pipeline runs and need no Git repository. The runs folder is described in " + link("docs/data-diagnostics#runs-dir", "Data and diagnostics") + ".")}`,
    },
  ],
  related: ["docs/research-experiments", "docs/research-paper", "docs/research-autopilot", "docs/team", "docs/configuration#when-it-applies", "docs/data-diagnostics#runs-dir"],
});
