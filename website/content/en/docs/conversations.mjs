export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Conversations",
  description: "The three-way chat between you, Claude Code and Codex: who answers, models, @ file tags, notes during a run, history, archiving and deleting, and chats without a project.",
  lead: p("A conversation is the chat between you and both agents. Each message goes to one agent, both agents see what was said, and the full pipeline runs only when you ask for it."),
  sections: [
    {
      id: "recipient",
      title: "Who answers",
      html: `${p("A plain message goes to the agent named under the input: Codex in a new conversation, then whoever you picked last.")}
${table({
  caption: "Choosing the recipient",
  head: ["You type or pick", "What happens"],
  rows: [
    [c("/claude <question>"), "Asks Claude Code this once."],
    [c("/codex <question>"), "Asks Codex this once."],
    [c("/claude") + " or " + c("/codex") + " alone", "Your next messages go to that agent."],
    [c("/claude -- <question>"), "Always a question, even when it starts like a setting (see below)."],
    [c("/discuss <question>"), "Both agents work out one answer: " + link("docs/discuss", "discussions") + "."],
    [c("/pipeline <task>"), "Runs the pipeline on the task: " + link("docs/pipeline", "the pipeline") + "."],
    [c("/team <request>"), "Hands the request to a team; you then talk to its PM: " + link("docs/team", "team mode") + "."],
    [c("/research <question>"), "Hands the question to a research team; you then talk to its advisor: " + link("docs/research", "research mode") + "."],
    ["The recipient menu (desktop, VS Code)", "<em>Codex</em> or <em>Claude</em> for your next messages; <em>Discuss</em>, <em>Pipeline</em>, <em>Team</em> or <em>Research</em> for the next message only, as the commands above. A typed command wins over the menu. The terminal has no menu: type the commands."],
  ],
})}
${p("While a team or research run works, or waits for you, plain messages go to its PM or its advisor, and the recipient shows <em>PM</em> or <em>Advisor</em>. Each answer is shown whole, once, with the provider’s mark (Anthropic or OpenAI) and the model it ran on. An agent may also ask you something before it answers: " + link("docs/questions", "questions from the agents") + ".")}
${note(p(c("/claude model opus") + " changes Claude’s model, because the words fit that setting exactly. " + c("/claude model which is best for this repo?") + " does not fit, so it goes to Claude as a question, word for word. " + link("docs/slash-commands#settings", "Settings commands") + "."))}`,
    },
    {
      id: "context",
      title: "What each agent sees",
      html: `${ul([
  `Both agents get the whole conversation, up to 120,000 characters of it. Older exchanges are dropped whole, and the chat says so.`,
  `${c("/pipeline <task>")} gives every step of the run what was said before the task, and what the conversation’s earlier pipeline tasks did.`,
  `A workspace runs one piece of work at a time across windows. In VS Code and the desktop app, conversation tabs answer side by side; a second ${c("/pipeline")} says which conversation’s run is going. ${link("docs/workspace#windows", "Several windows")}.`,
])}`,
    },
    {
      id: "models",
      title: "Models",
      html: `${p("The input shows both agents’ models. Before the first answer AgentDuo looks them up without a model call: Codex’s with " + c("codex doctor --json") + " (with your " + c("-c") + ", " + c("--enable") + " and " + c("--disable") + " overrides), Claude’s from " + c("--model") + ", " + c("ANTHROPIC_MODEL") + " and Claude Code’s settings files.")}
${ul([
  `A Claude settings alias shows as ${c("default → sonnet (configured alias)")} until Claude’s first answer names the exact model.`,
  `With a Codex ${c("--profile")}, the model shows as unresolved, with the reason: ${c("codex doctor")} does not take a profile.`,
  `Each question and run looks again, so an edited ${c("~/.codex/config.toml")} or Claude settings file shows from the next one.`,
  `Change a model for AgentDuo only with ${c("/claude model <name>")} or ${c("/codex model <name> [effort]")}. ${link("docs/configuration", "Configuration")}.`,
])}`,
    },
    {
      id: "mentions",
      title: "Tagging workspace files with @",
      html: `${p("Type " + c("@") + " in the input and a list of the workspace’s files and folders opens: the top level, folders first. Type more and it narrows to the paths that have those letters in order, best first, as a quick-open does.")}
${ul([
  `${kbd("↑")} ${kbd("↓")} choose; ${kbd("Tab")} opens a folder (its own entries come next) or puts a file in; ${kbd("Enter")} puts the path in and closes the list; ${kbd("Esc")} closes it.`,
  `A path with spaces is written in quotes: ${c('@"my docs/notes.md"')}.`,
  `The list is what Git lists in the workspace (tracked files, and untracked ones it does not ignore), or, outside a repository, the folder walked without ${c(".git")} and ${c("node_modules")}. AgentDuo’s runs are never in it.`,
  "It works the same in the terminal, VS Code and the desktop app.",
])}
${code("/claude Why does @src/auth/session.ts refresh twice? Compare with @tests/auth/", { label: "duo" })}
${p("The message keeps " + c("@path") + " as you typed it. Its prompt adds a list of the tagged files and folders that exist in the workspace, up to 50, for the agent to read with its own tools; paths that do not exist, and anything outside the workspace, are left out. Nothing is copied, unlike " + link("docs/attachments", "attached files") + ": the agent reads the file as it is when it looks. Tags work in questions, " + c("/discuss") + ", " + c("/pipeline") + " tasks (the first prompt of each agent’s session) and notes.")}`,
    },
    {
      id: "notes",
      title: "Messages while a pipeline runs",
      html: `${p("While a pipeline step runs, what you type is a note: every step from the next one on carries it. " + c("/claude") + ", " + c("/codex") + ", " + c("/pipeline") + " and " + c("/discuss") + " say the workspace is busy instead. Files you attach go with the note.")}`,
    },
    {
      id: "stop",
      title: "Stopping an answer",
      html: `${p(kbd("Esc") + " (or Stop in the desktop app and VS Code) stops what runs. A stopped answer or discussion just ends, and nothing of it joins the conversation. A stopped pipeline step stays resumable: " + link("docs/decisions-resume#stop", "Stop and resume") + ".")}`,
    },
    {
      id: "new",
      title: "Starting over: /new",
      html: `${p(c("/new") + " starts a new conversation in the same window: the agents no longer see what was said or done before, start new sessions, and your messages go to Codex. The conversation you leave stays saved and listed.")}
${ul([
  "Files waiting to be sent are removed, and the chat says which.",
  `A run of the conversation you leave keeps its files and stays resumable there; from the new one, ${c("/resume <run id>")} continues it.`,
  `It is refused while something runs: press ${kbd("Esc")} first.`,
  "In the desktop app and VS Code, <em>New conversation</em> (+) also starts one, beside the others.",
])}`,
    },
    {
      id: "history",
      title: "History and continuing a conversation",
      html: `${p("Conversations are saved under the runs folder, in " + c(".agentduo/runs/conversations/<id>/") + ": what was said, the questions you answered, the attached files, and the logs of each call. Every interface lists every conversation of the workspace, wherever it was started, and opening one continues it: its next question carries what was said, and each agent goes on in its own session. " + link("docs/workspace#follow", "Going on in another window") + ".")}
${h3("history-desktop", "Desktop app")}
${ul([
  "The sidebar lists each project’s conversations; <em>Conversations</em> at the top holds the chats without a project. Click one to go on with it.",
  "Conversations come back after a restart with what they showed and their drafts.",
])}
${h3("history-vscode", "VS Code")}
${ul([
  "Each conversation is a tab; VS Code reopens them after a reload or restart. The Conversations view lists the workspace’s conversations, open and closed; open a closed one to go on.",
  "A tab keeps up to 400 entries and about 2,000,000 characters of answers; older turns are dropped whole, with a notice of where the full logs are, and the newest answer always stays.",
])}
${h3("history-terminal", "Terminal")}
${ul([
  `${c("duo")} alone starts a new conversation; ${c("/new")} starts another one in the same session.`,
  `${c("duo chat --list")} lists the saved conversations, newest first; one in use elsewhere is marked with its process id. ${c("duo chat <id>")} (or the start of an id, or ${c("latest")}) opens one, with its history.`,
])}
${code(`duo chat --list
duo chat latest`, { lang: "sh", label: "Terminal" })}`,
    },
    {
      id: "archive",
      title: "Archiving and deleting",
      html: `${p("Archiving takes a conversation out of the list (and out of " + c("latest") + "), whole: what was said, its logs and its files stay. Deleting removes it with its logs and attached files, and cannot be undone. Runs keep their own copies of what they used, so neither touches a run.")}
${table({
  caption: "Archiving, restoring and deleting in each interface",
  head: ["Interface", "Archive", "See the archived ones, restore, delete"],
  rows: [
    ["Desktop app", "The archive button on the conversation’s row in the sidebar", "<em>Archived conversations</em>, the archive button beside +: click one to restore and open it; <em>Restore: back in the list</em>; <em>Delete with its logs and files…</em>, after a confirmation"],
    ["VS Code", "<em>Archive Conversation</em> on the conversation’s row in the Conversations view", "<em>Archived Conversations</em> in the view’s title bar: pick one to restore and open it, or use its <em>Restore</em> and <em>Delete</em> buttons; deleting asks first"],
    ["Terminal", c("duo chat --archive <id>"), c("duo chat --list --archived") + "; " + c("duo chat --restore <id>") + "; " + c("duo chat --delete <id>") + ", which asks first, or takes " + c("--yes") + " where nothing can ask"],
  ],
})}
${ul([
  "A conversation an agent works in, or that waits for you, is not archived or deleted until that is done.",
  "The desktop app and VS Code delete only archived conversations; " + c("duo chat --delete") + " deletes any.",
  "New work in an archived conversation that is still open somewhere brings it back to the list, and the chat says so.",
  `A window still showing a conversation deleted elsewhere sends nothing more in it and never writes it back: ${c("/new")} starts another.`,
])}`,
    },
    {
      id: "home-folder",
      title: "Chats without a project",
      html: `${p("Conversations and " + c("/discuss") + " work in any folder, with or without Git. With no folder open, the desktop app and the VS Code extension work in your home folder, as " + c("duo") + " does when you start it there, so those conversations and their configuration go to " + c("~/.agentduo") + ". A pipeline needs no Git repository, but it does need a project folder: in your home folder it is refused, and you are asked to open one. " + link("docs/workspace#no-repository", "Folders without a Git repository") + ".")}`,
    },
  ],
  related: ["docs/discuss", "docs/pipeline", "docs/attachments", "docs/workspace", "docs/slash-commands"],
});
