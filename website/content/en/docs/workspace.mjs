export default ({ c, link, code, p, ul, table, note, h3 }) => ({
  title: "Workspace and windows",
  description: "The folder AgentDuo works in, pipeline runs in folders without a Git repository, and how duo, VS Code and the desktop app take turns on one workspace.",
  lead: p("The workspace is the folder AgentDuo works in. Several windows can be open on it at once: " + c("duo") + " in a terminal, VS Code and the desktop app. They take turns, and each conversation and run can go on in any of them."),
  sections: [
    {
      id: "workspace",
      title: "The workspace",
      html: `${table({
  caption: "What the workspace is in each interface",
  head: ["Interface", "The workspace"],
  rows: [
    [c("duo"), "The folder you run it in, or " + c("--dir PATH") + ". A subfolder of a repository can be a workspace of its own."],
    ["Desktop app", "The project’s folder. <em>Conversations</em>, the chats without a project, work in your home folder."],
    ["VS Code", "The open folder (<em>Choose Workspace Folder</em> picks one when several are open). With no folder open, your home folder."],
  ],
})}
${ul([
  "Both agents run there, and every Git command of a run runs there.",
  `${c(".agentduo/")}, with the project’s configuration and its runs, lives there.`,
  `The diff the verifier gets holds only changes inside it. If an agent changes files outside it (elsewhere in the same repository), AgentDuo warns on screen and in the report, with paths relative to the workspace (${c("../shared/x.ts")}), but does not stop the run.`,
])}`,
    },
    {
      id: "no-repository",
      title: "Folders without a Git repository",
      html: `${table({
  caption: "What each kind of work needs",
  head: ["Work", "Needs"],
  rows: [
    ["The chat, " + c("/discuss"), "Any folder. No Git at all."],
    ["A pipeline run (" + c("/pipeline") + ", " + c('duo "<task>"') + ")", "The " + c("git") + " command, but no repository: no " + c("git init") + " needed."],
    ["A team run (" + c("/team") + ")", "The same, with Git 2.38 or later. " + link("docs/team", "Team mode") + "."],
  ],
})}
${p("A pipeline run snapshots and diffs your files with Git. Inside a repository, it keeps its snapshots there, as commits on no branch, under " + c("refs/agentduo/<run id>/") + ": your index, HEAD and branches are never touched. In a folder with no repository, it keeps them in a bare repository of its own, made for that run, and says so when it starts. Nothing is created in your folder: no " + c(".git") + ", no index.")}
${h3("internal-repository", "AgentDuo’s own repository")}
${ul([
  `<strong>Where</strong>: ${c("repositories/<id>.git")} in AgentDuo’s data folder (${link("docs/data-diagnostics#data-folder", "where that is")}). The run records it in its ${c("state.json")}, and each time it opens it, checks that it is the run’s own and that its snapshots are whole before it goes on.`,
  `<strong>What</strong>: every file of the workspace, as ${c("git add")} would take it. Your ${c(".gitignore")} files are followed, nested ones too. The run’s data, ${c(".claude/settings.local.json")} and every ${c(".git")} are left out. A nested repository’s files are snapshotted as plain files, committed or not; that repository itself is left as it is.`,
  `<strong>Reading it</strong>: a resume, the report’s diff stat, ${c("/diff")} and <em>Changes</em> in VS Code and the desktop app read the run’s own repository, also if the folder got a ${c("git init")} later. If that repository is gone, the run says so and waits: ${c("--decision abort")} still ends it.`,
  `<strong>The diff</strong>: the verifier gets it in its prompt, and each review’s whole diff is kept as ${c("diff.r<round>.patch")} in the run’s folder. The report shows the ${c("git --git-dir … diff")} command that reads the snapshots from anywhere.`,
  `<strong>Codex</strong> refuses to start outside a repository, so its calls there get ${c("--skip-git-repo-check")}. It is a protocol flag, not a permission: inside a repository it changes nothing.`,
])}
${h3("refused", "When a run is refused")}
${ul([
  `<strong>Git is missing</strong>: “Git is not installed (or not on PATH)”. Install it; the chat and ${c("/discuss")} work without it.`,
  "<strong>Your home folder</strong>, when it is in no repository: open a project folder instead.",
  "<strong>A folder that contains AgentDuo’s data folder</strong>: the snapshots would hold themselves.",
  "<strong>A repository Git cannot use</strong> (dubious ownership, damage): AgentDuo says what Git said, rather than hide it behind a repository of its own.",
])}
${note(p("A large folder without a " + c(".gitignore") + " (a " + c("node_modules") + ", build output) is snapshotted whole, which takes time and space. AgentDuo’s repositories stay after the run so its history can be read: delete one yourself once you no longer need that run. " + c("duo doctor") + " says where a run’s snapshots would go, and " + c("duo init") + " offers a " + c("git init") + " that a run does not need."))}`,
    },
    {
      id: "windows",
      title: "Working from several windows",
      html: `${p(c("duo") + ", the VS Code extension and the desktop app can all be open on one workspace at the same time, and you can move from one to another without quitting the first.")}
${h3("lease", "One piece of work at a time, held only while it runs")}
${p("A window takes the workspace (the lock " + c(".agentduo/runs/.lock") + ") and the conversation it works in (" + c(".agentduo/runs/conversations/<id>/.lock") + ") when work starts, and gives them back as soon as it is over:")}
${ul([
  "an answer, from the moment you send it until it is saved;",
  `a ${c("/discuss")}, until its last turn;`,
  "a pipeline run, from its start until it finishes or stops.",
])}
${p("A question, a permission prompt or a decision waiting for you inside that work keeps them held. <em>Decide later</em>, " + c("Esc") + " or Stop end the wait: the run’s state is saved, its agents stop, and the workspace goes back. An idle window holds nothing, so you never need " + c("/quit") + " to work elsewhere.")}
${h3("busy", "While another window works")}
${ul([
  "You can read, scroll, type and attach files. A banner says which process works, and in which conversation.",
  "A message you send is not sent: the window says so (“Nothing was sent, and nothing there is interrupted”) and gives the message back to your input with its files, so you can send it again once that work is done.",
  `${c('duo "<task>"')} and ${c("duo resume")} say the same and exit with code 1.`,
])}
${h3("follow", "Going on with a conversation elsewhere")}
${ul([
  `The desktop sidebar, VS Code’s Conversations view and ${c("duo chat --list")} show every conversation of the workspace, wherever it was started. ${link("docs/conversations#history", "Lists and history")}.`,
  "Opening one continues it: what was said, the questions you answered, the recipient, and the agents’ own sessions, so each agent goes on where it left off and is told only what it has not seen.",
  "A tab that stays open and idle follows what another window says in its conversation, within about two seconds, without touching what you are typing or the files waiting in its composer. Answers given in the terminal appear without their tool activity, which only the window that ran them shows.",
  `${c("duo chat <id>")} (or the start of an id, or ${c("latest")}) refuses a conversation another window is working in, with the reason.`,
])}
${h3("window-settings", "Settings across windows")}
${p("A setting saved to a file (" + c("--save") + ", " + c("--global") + ", the desktop app’s Settings) reaches every window before its next agent call or new work, with the usual timing: " + link("docs/configuration", "when a change applies") + ". A setting changed without saving it stays in the window that changed it, and wins there over the files.")}
${h3("crashed", "Limits, and windows that crashed")}
${ul([
  "Work that is running never moves to another window: stop it where it runs.",
  "Two windows never work in one workspace at once. Within one VS Code window or the desktop app, several tabs can still answer side by side, and run one pipeline at a time.",
  "A window that crashed or was killed leaves its locks behind; the next window to start work sees that their process is gone and takes them over.",
])}`,
    },
    {
      id: "runs",
      title: "A run belongs to its conversation",
      html: `${p("A pipeline run, a team run and a research run belong to the conversation that started them. Stopped or waiting, they can be resumed from any window, but only by their own conversation unless you name them:")}
${table({
  caption: "How each interface picks the run to continue",
  head: ["Where", "What it acts on"],
  rows: [
    [c("/resume") + " in the chat", "This conversation’s own stopped or waiting run, never another conversation’s: with none, it says so. " + c("/resume <run id>") + " continues that run."],
    [c("/team abort"), "This conversation’s team run."],
    ["Desktop app, <em>Resumable runs</em>", "Opens the run’s conversation and resumes it there. A run with no conversation (one from " + c("duo run") + ", or whose conversation was deleted) goes on in a new one, never in the one that happens to be open."],
    ["VS Code, <em>Resume This Conversation’s Run</em>", "The tab’s own run."],
    [c("duo resume"), "The workspace’s latest run, or " + c("duo resume <run id>") + "."],
  ],
})}
${code(`/resume
/resume 20261031-101500-add-refresh-tokens`, { label: "duo" })}
${p("More: " + link("docs/decisions-resume#resume", "resuming a run") + ".")}`,
    },
  ],
  related: ["docs/conversations", "docs/decisions-resume", "docs/pipeline", "docs/data-diagnostics"],
});
