export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Slash commands",
  description: "Every command the AgentDuo chat accepts: /claude, /codex, /pipeline, /discuss, /team, /research, /resume, /attach, /usage, /mode and /settings, with their words, flags and keys.",
  lead: p("A line that starts with " + c("/") + " is a command; any other line is a message for the agent named below the input, a note for a running pipeline, or a message for a running team’s PM or research run’s advisor. The terminal chat, the desktop app and VS Code read commands the same way."),
  sections: [
    {
      id: "typing",
      title: "Messages and commands",
      html: `${ul([
  "A plain message goes to the current recipient: Codex when a conversation starts, until " + c("/claude") + " or " + c("/codex") + " switches it.",
  "While a pipeline runs, a plain message is a note for it: the agents get it from the next step. See " + link("docs/conversations#notes", "Notes") + ".",
  "While a team or research run goes on in the conversation, a plain message goes to its PM or its advisor, with the waiting files.",
  "Typing " + c("/") + " lists the commands, and the words each one takes as you go on.",
  "A command the chat does not know is not sent anywhere: it answers " + c("unknown command … — /help lists the commands") + ".",
])}`,
    },
    {
      id: "agents",
      title: "Asking an agent",
      html: `${table({
  caption: "Commands that ask an agent",
  head: ["Command", "Effect"],
  rows: [
    [c("/claude <question>"), "Asks Claude Code, whoever the recipient is."],
    [c("/codex <question>"), "Asks Codex, whoever the recipient is."],
    [c("/claude") + ", " + c("/codex"), "Alone: your next messages go to that agent."],
    [c("/claude -- <question>"), "Always a question, even when it starts with a setting’s name (" + c("/claude -- model of the cache?") + ")."],
  ],
})}
${p("Words after " + c("/claude") + " or " + c("/codex") + " are a setting only when they have exactly a setting’s shape (" + link("docs/slash-commands#settings", "below") + "); anything else is a question. When the words start like a setting but do not fit it, they go as a question and the chat says how to set it instead.")}`,
    },
    {
      id: "work",
      title: "Handing work to both agents",
      html: `${table({
  caption: "Commands that start work",
  head: ["Command", "Effect"],
  rows: [
    [c("/pipeline [--mode auto|fast|balanced|deep] <task>"), "Runs the full workflow: the builder plans and implements, the gates run, the verifier checks the plan and reviews the code as far as the mode asks. " + c("--mode") + ", as the first words, chooses the mode of this run over " + c("pipeline.mode") + ". Needs " + c("git") + " installed, but no repository: in a folder without one, AgentDuo keeps the run’s snapshots in a repository of its own (" + link("docs/workspace", "Workspaces and windows") + "). " + link("docs/pipeline", "The pipeline") + "."],
    [c("/discuss <question>"), "The recipient answers, the other agent reviews, they revise until they agree, then Codex sums it up. Works in any folder, without git. " + link("docs/discuss", "Discussions") + "."],
    [c("/team <request>"), "Hands the request to a team (PM, techlead, devs, testers): you talk to its PM only. Checks " + c("git") + " as " + c("/pipeline") + " does. " + link("docs/slash-commands#team", "/team") + " below."],
    [c("/research <question>"), "Hands a research question to a research team (advisor, PI, scouts, critics, engineers): you talk to its advisor only. " + link("docs/slash-commands#research", "/research") + " below."],
  ],
})}
${p("Without words each prints its usage. Files waiting to be sent go with the task, the question or the request.")}`,
    },
    {
      id: "runs",
      title: "Runs",
      html: `${table({
  caption: "Commands about the current run",
  head: ["Command", "Effect"],
  rows: [
    [c("/resume"), "Continues this conversation’s run: the one stopped with " + kbd("Esc") + ", else this conversation’s latest that has not ended (" + c("DONE") + " or " + c("ABORTED") + "). A pipeline, team or research run; never another conversation’s."],
    [c("/resume <note>"), "The same, with words: a note for a pipeline’s agents (and the waiting files), or a message for a team’s PM or a research run’s advisor."],
    [c("/resume <run id>"), "Continues that run of this workspace, also one another conversation started."],
    [c("/plan"), "Shows the final plan of the current run (or its latest plan)."],
    [c("/diff"), "Shows the diff stat of what the current run changed."],
    [c("/status"), "Shows the run’s phase, its planning and implementation rounds, and its cost and tokens; also who is answering or discussing now."],
  ],
})}
${p("The current run of " + c("/plan") + ", " + c("/diff") + " and " + c("/status") + " is the pipeline run going, else the one stopped, else the last one of this chat; " + c("/team status") + " and " + c("/research status") + " show the others. A resumed run keeps its snapshots where it started them, in the folder’s repository or in AgentDuo’s own. At a team or research run’s budget stop, " + c("/resume") + " gives each limit reached one more allowance. What " + c("/resume") + " does at each kind of stop: " + link("docs/decisions-resume", "Decisions and resume") + ".")}`,
    },
    {
      id: "team",
      title: "Team: /team",
      html: `${table({
  caption: "Team commands",
  head: ["Command", "Effect"],
  rows: [
    [c("/team <request>"), "Starts a team run on the request, with the waiting files. Your next messages go to its PM, who is the only one that talks with you."],
    [c("/team status"), "Where the running team run stands (else the workspace’s latest): its phase, what it waits for, its usage, and each task with who has it."],
    [c("/team members"), "The team: the running run’s members, else the team the configuration gives (" + link("docs/config-reference#team", "team") + ")."],
    [c("/team abort"), "Ends this conversation’s team run, running or stopped."],
    [c("/team undo [run]"), "Takes back out of the folder the result the latest team run wrote there, or the named run’s. Refused when the folder changed since, so nothing of yours is lost."],
  ],
})}
${p(c("status") + ", " + c("members") + " and " + c("abort") + " count only as the one word after " + c("/team") + ", and " + c("undo") + " with at most a run id; any other words are a request. " + kbd("Esc") + " stops the team and " + c("/resume") + " goes on. More in " + link("docs/team", "Team mode") + ".")}`,
    },
    {
      id: "research",
      title: "Research: /research",
      html: `${table({
  caption: "Research commands",
  head: ["Command", "Effect"],
  rows: [
    [c("/research <question>"), "Starts a research run on the question, with the waiting files. Your next messages go to its advisor, the only one that talks with you."],
    [c("/research status"), "Where the research run stands: the running one, else this conversation’s stopped one, else the workspace’s latest."],
    [c("/research abort"), "Ends this conversation’s research run, running or stopped; its runs still going on this machine are stopped too."],
    [c("/research continue [run]"), "This conversation’s latest research run, or the one named, goes on: contested plans are asked about again, and a run that ended at a gate between two phases asks it again (the experiments after the dossier, the paper after the experiments, a new paper after a written one). " + link("docs/research-experiments", "Experiments") + ", " + link("docs/research-paper", "The paper") + "."],
    [c("/research autopilot on|off"), "Hands the run’s decisions to the autopilot, or back to you: the running research run’s, or this conversation’s stopped one, which then goes on, driven. " + link("docs/research-autopilot", "Research autopilot") + "."],
    [c("/research undo [run]"), "Takes back out of the folder the dossier the latest research run wrote there, or the named run’s."],
  ],
})}
${p(c("status") + " and " + c("abort") + " count only as the one word after " + c("/research") + ", " + c("undo") + " and " + c("continue") + " with at most a run id, and " + c("autopilot") + " with " + c("on") + " or " + c("off") + "; any other words are a question. " + kbd("Esc") + " stops the run and " + c("/resume") + " goes on. More in " + link("docs/research", "Research mode") + ".")}`,
    },
    {
      id: "files",
      title: "Files",
      html: `${table({
  caption: "Commands for attached files",
  head: ["Command", "Effect"],
  rows: [
    [c("/attach <path>"), "Attaches a copy of a file (image, PDF, text, code…) to your next message. One file at a time; quote a path with spaces or escape them. " + c("~/") + " is your home folder."],
    [c("/attachments"), "Lists the files waiting to go with your next message, numbered."],
    [c("/detach <n>") + ", " + c("/detach all"), "Removes one waiting file (by its number) or all of them."],
  ],
})}
${code('/attach screenshots/bug.png\n/attach "~/Desktop/My notes.pdf"\n/detach 1', { label: "Chat" })}
${p("More in " + link("docs/attachments", "Attachments") + ".")}`,
    },
    {
      id: "settings",
      title: "Settings: /mode, /claude, /codex and /settings",
      html: `${p("These commands mirror the CLIs’ own " + c("/model") + ", " + c("/effort") + ", " + c("/permissions") + " and " + c("/add-dir") + ", and change only the flags AgentDuo passes. Without a value, each one shows the current setting.")}
${table({
  caption: "Setting commands",
  head: ["Command", "Effect"],
  rows: [
    [c("/mode manual|acceptEdits|auto"), "Claude’s permission mode, in the chat and in the pipeline’s implementation step: Manual (asks before each edit), Edit automatically, or Auto. " + kbd("Shift") + "+" + kbd("Tab") + " cycles through them."],
    [c("/claude model <name|default>"), "Claude’s model or alias (" + c("opus") + ", " + c("sonnet") + ", " + c("haiku") + ", a full name)."],
    [c("/claude effort low|medium|high|xhigh|max|default"), "Claude’s effort level."],
    [c("/claude permissions allow|deny <rule>"), "A tool rule for AgentDuo’s calls, on top of Claude Code’s own settings, e.g. " + c("Bash(npm test:*)") + "."],
    [c("/claude permissions remove <rule>"), "Drops an allow or deny rule. Alone, " + c("/claude permissions") + " lists the rules."],
    [c("/claude add-dir <path>"), "Another directory Claude may work in."],
    [c("/codex model <name|default> [effort]"), "Codex’s model, and optionally its reasoning effort: " + c("minimal") + ", " + c("low") + ", " + c("medium") + ", " + c("high") + ", " + c("xhigh") + ", " + c("max") + "."],
    [c("/codex permissions read-only|auto|full-access|default"), "What Codex may do: read only, change files in the workspace, or change any file and use the network. " + c("full-access") + " needs " + c("--yes") + "."],
    [c("/settings claude|codex <setting> …"), "The canonical form of the same settings: a mistake gets the usage instead of becoming a question. " + c("/settings mode …") + " is " + c("/mode") + "."],
    [c("/settings") + ", " + c("/config"), "Shows the settings both agents run with now, and their models."],
  ],
})}
${h3("scope", "This chat, this workspace, or every workspace")}
${table({
  caption: "Where a setting is kept",
  head: ["Flag", "Kept"],
  rows: [
    ["(none)", "In this chat only, until it ends."],
    [c("--save"), "Also written to the workspace’s " + c(".agentduo/config.yaml") + "."],
    [c("--global"), "Also written to your user config (" + c("~/.config/agentduo/config.yaml") + ", or " + c("%APPDATA%\\agentduo\\config.yaml") + " on Windows), for every workspace. If the workspace’s config sets the same key, the chat says that it wins there."],
    [c("--yes"), "Confirms " + c("/codex permissions full-access") + "."],
  ],
})}
${code("/claude model opus --save\n/codex permissions auto --global\n/mode acceptEdits\n/claude permissions allow Bash(npm test:*)", { label: "Chat" })}
${h3("reset", "Going back to the default")}
${p(c("default") + " as a model, an effort or Codex’s permissions leaves the choice to the CLI’s own configuration: AgentDuo passes no flag. " + c("/mode manual") + " is Claude’s default mode, and " + c("/claude permissions remove <rule>") + " drops a rule.")}
${h3("when", "When a change applies")}
${p("A change from these commands reaches the run or discussion going now from its next agent call, and its saved config, so a later resume keeps it. Questions take it from the next question.")}
${note(p("Settings that only start with new work (who builds and who verifies in " + c("agents") + ", the " + c("pipeline") + " mode and rounds, every " + c("limits") + " key, the team and the research keys) are not chat commands; they are in the config files and the desktop app’s Settings: " + link("docs/config-reference", "Configuration reference") + "."))}`,
    },
    {
      id: "session",
      title: "The chat itself",
      html: `${table({
  caption: "Commands about the chat",
  head: ["Command", "Effect"],
  rows: [
    [c("/usage"), "How much of their plans’ limits Claude Code and Codex have used, without calling a model. " + link("docs/accounts-usage", "Accounts and usage") + "."],
    [c("/new"), "A new conversation: the agents no longer see what was said before. A stopped run stays resumable. In VS Code it opens in a tab of its own."],
    [c("/help"), "Lists the commands, the settings and the keys."],
    [c("/quit") + ", " + c("/exit"), "Leaves; a running pipeline stops at its step and stays resumable."],
  ],
})}
${p("Opening, archiving and deleting a saved conversation are not chat commands: use the conversation list of the desktop app or VS Code, or " + c("duo chat") + " in a terminal (" + link("docs/cli#conversations", "duo chat") + "; " + link("docs/conversations", "Conversations") + ").")}`,
    },
    {
      id: "keys",
      title: "Keys",
      html: `${table({
  caption: "Keys in the chat",
  head: ["Key", "Effect"],
  rows: [
    [kbd("Enter"), "Sends the line. With files waiting and no words, the files go on their own."],
    [kbd("Esc"), "Stops what is running: an answer or a discussion ends there; a pipeline’s current step stops, or a team or research run stops, and " + c("/resume") + " continues it."],
    [kbd("Shift") + "+" + kbd("Tab"), "Switches Claude’s mode: Manual, Edit automatically, Auto (as in Claude Code)."],
    [kbd("Ctrl") + "+" + kbd("C") + " twice", "Leaves the terminal chat."],
  ],
})}
${p("In the desktop app and VS Code the recipient menu also offers " + c("Discuss") + ", " + c("Pipeline") + ", " + c("Team") + " and " + c("Research") + ": the text you send is then the question, the task or the request. A typed command still goes as typed.")}`,
    },
  ],
  related: ["docs/conversations", "docs/cli", "docs/permissions", "docs/config-reference"],
});
