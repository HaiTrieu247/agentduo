export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Command line",
  description: "Every duo command and option: the chat and saved conversations, run, team, research, resume (decisions and answers), status, list, stats, doctor, init, the keys of a run, and the exit codes.",
  lead: p("The npm package installs one program under two names, " + c("duo") + " and " + c("agentduo") + ". " + c("duo") + " alone opens the chat; with a task it runs the pipeline once and exits."),
  sections: [
    {
      id: "commands",
      title: "Commands",
      html: `${table({
  caption: "duo commands",
  head: ["Command", "What it does"],
  rows: [
    [c("duo"), "Opens the " + link("docs/conversations", "chat") + " in a new conversation in this workspace (an interactive terminal only)."],
    [c("duo chat [conversation]"), "Opens the chat in a new conversation, or in a saved one: its id, the start of its id, or " + c("latest") + ", also one started in VS Code or the desktop app. " + link("docs/cli#conversations", "Saved conversations") + "."],
    [c("duo chat --list") + ", " + c("--archive") + ", " + c("--restore") + ", " + c("--delete"), "Lists the saved conversations, or archives, restores or deletes one, without opening the chat."],
    [c('duo "<task>"') + ", " + c('duo run "<task>"'), "Starts a pipeline run with the task, shows it until it ends, and exits with its " + link("docs/cli#exit-codes", "exit code") + "."],
    [c('duo team "<request>"'), "Opens the chat and hands the request to a " + link("docs/team", "team") + ": you talk to its PM."],
    [c('duo research "<question>"'), "Opens the chat and hands the question to a " + link("docs/research", "research team") + ": you talk to its advisor."],
    [c("duo resume [runId]"), "Continues the latest run, or the one named, optionally answering its pending decision or the agents’ questions."],
    [c("duo status [runId]"), "Shows a run’s phase, rounds, cost and tokens, its last steps, and where its files are; for a run waiting on questions, the questions and an answers file to fill in."],
    [c("duo list"), "Lists the pipeline runs of this workspace: id, phase, last update and task."],
    [c("duo stats"), "Sums up this workspace’s pipeline runs by the mode they ended in: calls, time, first-pass rate, decisions, cost."],
    [c("duo doctor"), "Checks the CLIs, the config and the workspace, without calling any model."],
    [c("duo init"), "Creates " + c(".agentduo/config.yaml") + " and " + c(".agentduo/.gitignore") + "; in a folder without a Git repository it offers " + c("git init") + ", which nothing needs."],
    [c("duo --help") + ", " + c("duo <command> --help"), "Prints the usage."],
    [c("duo -V") + ", " + c("duo --version"), "Prints the version."],
  ],
})}
${p(c("duo") + " and " + c("agentduo") + " are the same program: every example on this site works with either name.")}`,
    },
    {
      id: "options",
      title: "Common options",
      html: `${p("Every command takes these options, before or after the command name (" + c("duo --dir ../api list") + " and " + c("duo list --dir ../api") + " are the same).")}
${table({
  caption: "Options every command takes",
  head: ["Option", "Effect"],
  rows: [
    [c("--dir <path>"), "The workspace: this directory, not the repository root above it. Default: the current directory."],
    [c("--config <path>"), "The config file to use instead of " + c("<dir>/.agentduo/config.yaml") + ". The user config is still read first."],
    [c("--plain"), "Plain timestamped lines instead of the live terminal UI. It is the default when stdout is not a terminal, when " + c("CI=true") + ", or when the process runs in the background (" + c("duo … &") + ")."],
    [c("-v") + ", " + c("--verbose"), "Shows every agent activity, thoughts included."],
    [c("--no-color"), "No colours. Setting " + c("NO_COLOR") + " in the environment does the same."],
  ],
})}
${table({
  caption: "Options of the commands that start or continue work",
  head: ["Option", "Commands", "Effect"],
  rows: [
    [c("--task-file <file>"), c("duo") + ", " + c("duo run"), "Reads the task from a file. With words as well, the file’s text comes after them."],
    [c("--mode <mode>"), c("duo") + ", " + c("duo run") + ", " + c("duo chat"), "The " + link("docs/pipeline#modes", "pipeline mode") + " of the runs started now: " + c("auto") + ", " + c("fast") + ", " + c("balanced") + " or " + c("deep") + ", over " + c("pipeline.mode") + ". A run keeps its own once started."],
    [c("--accept-edits"), c("duo") + ", " + c("duo run") + ", " + c("duo resume") + ", " + c("duo chat") + ", " + c("duo team") + ", " + c("duo research"), "The implementation step edits files without asking: Claude’s " + c("acceptEdits") + " mode, as " + c("/mode acceptEdits") + " in the chat. On a command that opens the chat it sets the chat’s mode."],
    [c("--decision <decision>"), c("duo resume"), "Answers a run waiting for you: " + c("resume") + ", " + c("revise") + " or " + c("abort") + "."],
    [c("--note <text>"), c("duo resume"), "An instruction for the agents, recorded with the decision. Only together with " + c("--decision") + "."],
    [c("--answers <file>"), c("duo resume"), "Answers the questions the run waits on, from a JSON file (" + c("duo status") + " prints its template). Not together with " + c("--decision") + ". " + link("docs/cli#answers", "Answering questions") + "."],
    [c("--reload-config"), c("duo resume"), "Uses the current config instead of the one the run started with."],
    [c("--json"), c("duo stats"), "Prints the numbers as JSON."],
  ],
})}
${p("The options of " + c("duo chat") + " that manage saved conversations are in " + link("docs/cli#conversations", "Saved conversations") + ".")}`,
    },
    {
      id: "chat",
      title: "The chat: duo",
      html: `${p(c("duo") + " with no task opens the chat, but only where someone can type: an interactive terminal, in the foreground, outside CI, without " + c("--plain") + ". Anywhere else it stops with exit code 1 and asks for a task. The same goes for " + c("duo chat") + ", " + c("duo team") + " and " + c("duo research") + ".")}
${ul([
  "The chat opens in any folder, even without the CLIs, " + c("git") + " or a repository; each question checks its agent’s CLI, and " + c("/discuss") + " needs no git either. " + c("/pipeline") + " and " + c("/team") + " check that " + c("git") + " is installed and that the folder is one a run accepts: " + link("docs/workspace", "Workspaces and windows") + ".",
  "It takes the workspace’s lock only while its work runs (an answer, a discussion, a run, and their waits for you). An idle chat holds nothing, so another window, or a " + c("duo run") + ", can work in the same workspace meanwhile.",
  "Leaving (" + c("/quit") + ", or " + kbd("Ctrl") + "+" + kbd("C") + " twice) stops a running pipeline at its current step, or a running team or research run; they stay resumable. The exit code is 0.",
])}
${p("Everything you type in it is described in " + link("docs/slash-commands", "Slash commands") + ".")}`,
    },
    {
      id: "conversations",
      title: "Saved conversations: duo chat",
      html: `${code("duo chat --list\nduo chat latest\nduo chat 20261208-1015\nduo chat --archive latest\nduo chat --list --archived\nduo chat --delete 20261208-1015 --yes", { lang: "sh", label: "Terminal" })}
${table({
  caption: "duo chat and its options",
  head: ["Command", "Effect"],
  rows: [
    [c("duo chat"), "Opens the chat in a new conversation, as " + c("duo") + " does."],
    [c("duo chat <conversation>"), "Opens a saved conversation: its id, the start of an id (refused if it fits several), or " + c("latest") + " (the one changed last). A conversation another AgentDuo is working in is refused until that work is done."],
    [c("--list"), "Lists the saved conversations of this workspace, newest first: id, last update, title, and the process that is using one."],
    [c("--list --archived"), "Lists the archived conversations."],
    [c("--archive <conversation>"), "Archives a conversation: it leaves the list, whole."],
    [c("--restore <conversation>"), "Brings an archived conversation back to the list."],
    [c("--delete <conversation>"), "Deletes a conversation with its logs and attached files, after asking; it cannot be undone. Without a terminal to ask on, it needs " + c("--yes") + "."],
    [c("--yes"), "With " + c("--delete") + ": does not ask."],
  ],
})}
${ul([
  "Only one of " + c("--archive") + ", " + c("--restore") + " and " + c("--delete") + " at a time. These and " + c("--list") + " need no interactive terminal.",
  "The list is the same as the desktop app’s sidebar and VS Code’s conversation list: a conversation started in one opens in the others. More in " + link("docs/conversations", "Conversations") + ".",
])}`,
    },
    {
      id: "team-research",
      title: "Team and research: duo team and duo research",
      html: `${code('duo team "Add a CSV export to the reports page"\nduo research "How can LLM judges be made robust to position bias?"', { lang: "sh", label: "Terminal" })}
${ul([
  c("duo team <request>") + " opens the chat in a new conversation and sends " + c("/team <request>") + " as if you had typed it; " + c("duo research <question>") + " does the same with " + c("/research <question>") + ". From there you talk to the team’s PM, or the research team’s advisor.",
  "Like the chat, they need an interactive terminal. They take the common options and " + c("--accept-edits") + ".",
  "A team checks " + c("git") + " as a pipeline does, and the CLIs its members use; a research run checks its members’ CLIs. Who is in each team comes from the configuration: " + link("docs/config-reference#team", "team") + " and " + link("docs/config-reference#research", "research") + ".",
  "The chat commands of each, and " + c("/resume") + " to continue a stopped run: " + link("docs/slash-commands#team", "/team") + ", " + link("docs/slash-commands#research", "/research") + ". How the modes work: " + link("docs/team", "Team mode") + ", " + link("docs/research", "Research mode") + ".",
])}`,
    },
    {
      id: "run",
      title: "Starting a run: duo \"<task>\" and duo run",
      html: `${code('duo "Add refresh tokens to the auth service"\nduo run "Fix the flaky upload test" --accept-edits\nduo run --mode fast "Fix the typo in the README"\nduo --task-file task.md\nduo -- "-x is ignored by the parser"', { lang: "sh", label: "Terminal" })}
${ul([
  "The task is every word after the command, joined. A task that starts with " + c("-") + " would be read as an option: put " + c("--") + " before it.",
  "A single word close to a command name (" + c("duo stauts") + ") is refused rather than sent as a paid task; " + c("duo run <word>") + " runs it anyway.",
  "Before anything starts, " + c("git") + " must be installed (a repository is not needed), the folder must be one a run accepts, and the CLIs of the builder and the verifier must be found; otherwise the run does not start (exit code 1). In a folder without a repository, the run keeps its snapshots in a repository of AgentDuo’s own, outside the folder; it refuses your home folder, and a folder that holds AgentDuo’s data folder. " + link("docs/workspace", "Workspaces and windows") + ".",
  "A " + c("duo run") + " is refused while another run, or the work of an open chat (an answer, a discussion, a run), holds the workspace.",
  "The run gets a folder of its own under the runs directory (" + link("docs/data-diagnostics#run-files", "run files") + ") and keeps the config it started with in " + c("config.json") + ".",
])}
${p("What happens next is described in " + link("docs/pipeline", "The pipeline") + ".")}`,
    },
    {
      id: "terminal-run",
      title: "Watching a run in the terminal",
      html: `${p("In an interactive terminal a run shows a live view. These keys work while it runs:")}
${table({
  caption: "Keys of a terminal run",
  head: ["Key", "Effect"],
  rows: [
    [kbd("v"), "Shows or hides every agent activity, as " + c("--verbose") + "."],
    [kbd("q"), "Stops after the step that is running now. The run stays resumable (exit code 130)."],
    [kbd("Ctrl") + "+" + kbd("C"), "Stops the running agent or gate now; that step runs again on resume (exit code 130)."],
    [kbd("Ctrl") + "+" + kbd("C") + " twice", "Kills the agents and exits at once (exit code 130)."],
  ],
})}
${ul([
  "When the run needs you, a menu replaces the view: Resume, Revise (with a note), view the plan, the review, the plan feedback or the diff stat, Abort, or Decide later. " + kbd("Ctrl") + "+" + kbd("C") + " at the menu also means Decide later (exit code 2). See " + link("docs/decisions-resume", "Decisions and resume") + ".",
  "In a terminal Claude’s permission prompts come to you, in plain mode too. Where nobody can answer (CI, a pipe, the background), Claude denies them itself and the run reports the denied tools: " + link("docs/permissions", "Permissions") + ".",
  "The agents’ questions are asked in the terminal too, when " + c("clarification.enabled") + " is on. Where nobody can answer, Claude is not offered its question tool, and the planner’s questions are saved: the run stops with " + c("clarification_required") + " (exit code 2) until " + c("duo resume") + " answers them. " + link("docs/questions", "Questions from the agents") + ".",
  "In plain mode a run that needs a decision exits with code 2; answer it with " + c("duo resume --decision …") + ".",
])}`,
    },
    {
      id: "resume",
      title: "Continuing a run: duo resume",
      html: `${code('duo resume\nduo resume 20261031-101500-add-refresh-tokens\nduo resume --decision revise --note "Keep the old endpoint until v2"\nduo resume --answers answers.json\nduo resume --reload-config', { lang: "sh", label: "Terminal" })}
${ul([
  "Without an id it continues the latest pipeline run of the runs directory. A step that was interrupted runs again. Team and research runs are continued in the chat, with " + c("/resume") + ".",
  "The run keeps the config it started with (its " + c("config.json") + "). " + c("--reload-config") + " uses your current config files instead, and saves it as the run’s config.",
  c("--decision") + " answers a run waiting in " + c("HUMAN_REVIEW") + ": " + c("resume") + " goes on, " + c("revise") + " goes back to planning with your note, " + c("abort") + " ends the run (exit code 3). A run that is not waiting refuses a decision (exit code 1).",
  c("--note") + " is accepted only with " + c("--decision") + ", and is never read as an answer to a question.",
  "A run belongs to the workspace it started in. Resuming it from another one is refused; run it from there, or pass " + c("--dir") + ".",
  "It needs the CLIs and takes the workspace’s lock. The run keeps its snapshots where it started them (the folder’s repository, or AgentDuo’s own) and checks them before its next step; if they cannot be used, the run is left unchanged and the command exits with code 1.",
])}
${h3("answers", "Answering questions: --answers")}
${p("A run that stopped with " + c("clarification_required") + " waits for your answers. " + c("duo resume") + " in a terminal asks them; elsewhere, " + c("duo status") + " prints the questions, their option ids and a template of the answers file. Fill in " + c("options") + " with option ids, " + c("other") + " with your own words, or both, for each question:")}
${code('{\n  "requestId": "clq-3f9a2c41b7d0",\n  "answers": {\n    "q1": { "options": ["q1o2"], "other": null },\n    "q2": { "options": [], "other": "Keep the v1 endpoint until March" }\n  }\n}', { lang: "json", label: "answers.json" })}
${p("A file that answers another request, names an option the question does not have, or leaves a question unanswered is refused, and the run keeps waiting. " + c("--answers") + " and " + c("--decision") + " do not go together; " + c("--decision abort") + " ends the run without answers. More in " + link("docs/questions", "Questions from the agents") + ".")}
${note(p("In the chat, " + c("/resume") + " does the same, and takes a note or a run id: " + link("docs/slash-commands#runs", "/resume") + "."))}`,
    },
    {
      id: "inspect",
      title: "Looking at runs: duo status, duo list and duo stats",
      html: `${p(c("duo status [runId]") + " shows the latest run, or the one named: its phase, the plan versions and fix rounds against their limits, open findings, its mode and metrics (the mode and why, each rise, the switch, the fix rounds), cost and tokens, its budget, its last twelve steps, its warnings and its folder. A run waiting for you also shows the reason and the " + c("duo resume") + " command that answers it; one waiting on questions shows them, with the template of an answers file.")}
${p(c("duo list") + " prints one line per pipeline run of this workspace’s runs directory.")}
${p(c("duo stats") + " sums up the workspace’s pipeline runs by the mode they ended in, one row per mode and one for all: agent calls and tokens per run, the median and 95th percentile of minutes of work of the runs that ended DONE, the share whose first review approved, the runs that took a fix round, decisions per run, the share verified (the final code passed the gates and was approved) and the cost of every run divided by the runs that ended DONE (Codex reports no cost, so its calls are counted apart). A run that went up counts in the mode it ended in. " + c("--json") + " prints the numbers alone.")}
${p("None of these commands calls an agent or needs a Git repository. A team run’s state is " + c("/team status") + " in the chat, a research run’s " + c("/research status") + ".")}`,
    },
    {
      id: "setup",
      title: "Setting up: duo doctor and duo init",
      html: `${h3("doctor", "duo doctor")}
${p("Checks the CLIs, the config and the workspace without calling a model, and prints one line per check: " + c("✓") + " passed, " + c("✗") + " a required check failed, " + c("!") + " a warning. It ends with " + c("doctor: ready") + " (exit code 0) or " + c("doctor: problems found") + " (exit code 1). Run it after upgrading Codex or Claude Code.")}
${h3("init", "duo init")}
${ul([
  "Creates " + c(".agentduo/config.yaml") + " in the workspace, with every key commented out, or keeps the one that exists.",
  "Suggests gates it detects (the " + c("test") + ", " + c("lint") + " and " + c("typecheck") + " scripts of package.json, pytest, go test, cargo test, a Makefile test target), commented out.",
  "Creates " + c(".agentduo/.gitignore") + ", which keeps run data out of Git.",
  "In a folder without a Git repository it says that a pipeline run does not need one (AgentDuo keeps the snapshots in a repository of its own, outside the folder), and in a terminal offers " + c("git init") + " anyway. When the folder is one a run refuses, it says why.",
])}`,
    },
    {
      id: "exit-codes",
      title: "Exit codes",
      html: `${table({
  caption: "Exit codes",
  head: ["Code", "Meaning"],
  rows: [
    [c("0"), "Done: the run reached " + c("DONE") + ", or the command (" + c("status") + ", " + c("list") + ", " + c("init") + ", a ready " + c("doctor") + ", the chat, " + c("--help") + ") succeeded."],
    [c("1"), "Config or environment error: an invalid option or config, no task, an unreadable task or answers file, a missing CLI, no " + c("git") + " or a folder a run refuses, a workspace that is busy, " + c("doctor") + " problems, a decision or answers the run cannot take, the chat without an interactive terminal. Nothing new ran."],
    [c("2"), "The run waits for you (" + c("HUMAN_REVIEW") + "): a decision or answers to questions, in plain mode or after Decide later. Answer with " + c("duo resume") + "."],
    [c("3"), "The run was aborted."],
    [c("130"), "The run was stopped (" + kbd("q") + ", " + kbd("Ctrl") + "+" + kbd("C") + ", a signal). It is resumable."],
  ],
})}
${code('duo --plain "Upgrade the logger"\ncase $? in\n  0) echo done ;;\n  2) duo status ;;          # waiting for a decision or answers\n  130) duo resume ;;        # stopped; continue it\nesac', { lang: "sh", label: "Terminal" })}`,
    },
  ],
  related: ["learn/cli", "docs/slash-commands", "docs/decisions-resume", "docs/questions", "docs/workspace", "troubleshooting"],
});
