export default ({ c, link, p, ul, steps, note, table, h3 }) => ({
  title: "Get started with the desktop app",
  description: "Install AgentDuo on macOS, Windows or Linux, pass the first-run check, chat, open a project, start a team or research run, open files from the chat, and find runs and Settings.",
  lead: p("The desktop app is AgentDuo in a window of its own: projects and conversations in a sidebar, the three-way chat in the middle, and a panel on the right for the run (plan, changes, checks, report) and for the files you open from the chat."),
  sections: [
    {
      id: "install",
      title: "Install the app",
      html: `${p("Download the installer for your system from " + link("download#desktop", "the download page") + ": a .dmg for macOS (Apple silicon or Intel), an .exe for Windows x64, an AppImage or .deb for Linux x86_64.")}
${note(p("The published Mac app is not notarized and the Windows installer is not code-signed, so Gatekeeper or SmartScreen warns the first time. The download page shows how to open it."), "warning")}
${p("The app needs no Node.js for itself. It needs Claude Code and Codex installed and signed in: " + link("learn/prerequisites", "What you need") + ".")}`,
    },
    {
      id: "first-run",
      title: "The first-run check",
      html: `${p("On its first start the app checks " + c("claude") + " and " + c("codex") + " without calling a model. Each card says whether the CLI is missing, installed, signed in, signed out, or could not be checked.")}
${ul([
  "Signed in, a card shows the email it signs in with, or <em>API</em> for an API key or a cloud provider, and the plan when the CLI reports one. It never shows a key.",
  `Missing or signed out, it links the install guide and names the sign-in command: ${c("claude")} then ${c("/login")}, or ${c("codex login")}. Sign in in a terminal, then choose <em>Recheck</em>.`,
  `If a CLI is installed somewhere the app does not look, pick its binary on the card. The choice is saved as ${c("claude.bin")} or ${c("codex.bin")} in your user configuration, which every interface reads.`,
])}
${p("Then continue straight to a chat, or pick a project folder first.")}`,
    },
    {
      id: "conversations",
      title: "Chat without a project",
      html: `${p("The app opens a chat without asking for a folder. These chats are listed under <em>Conversations</em> at the top of the sidebar; that button brings you back to them from any project.")}
${ul([
  `They work in your home folder, so their history is saved under ${c("~/.agentduo/runs")} by default, and they come back after a restart with their drafts.`,
  `Plain messages and ${c("/discuss")} work there. A pipeline does not run in the home folder itself: open a project folder for it (it needs no Git repository).`,
  `The archive button on a conversation’s row takes it out of the list, whole. The archive button beside <strong>+</strong> lists the archived ones: restore one, or delete it with its logs and files after a confirmation.`,
])}`,
    },
    {
      id: "composer",
      title: "Talk to both agents",
      html: `${p("The composer at the bottom is where you write. Under the input:")}
${table({
  caption: "The composer’s controls",
  head: ["Control", "What it does"],
  rows: [
    ["Recipient and model", "Who your next message goes to (Codex in a new conversation) and on which model. Its menu switches between Codex and Claude, or makes the next message a <em>Discuss</em> question, a <em>Pipeline</em> task, a <em>Team</em> request or a <em>Research</em> question."],
    ["Permission mode", "Claude’s mode in the chat and in the pipeline’s implementation step: Manual (asks before each edit), Edit automatically, or Auto. Shift+Tab in the composer moves to the next mode."],
    ["Attach", "Adds files and images: pick them, paste an image, or drop files on the composer."],
    ["Send / Stop", "While something runs and the input is empty, Send becomes Stop; Esc does the same."],
  ],
})}
${p("Typed commands win over the menu: " + c("/claude <question>") + ", " + c("/codex <question>") + ", " + c("/discuss <question>") + ", " + c("/pipeline <task>") + ", " + c("/team <request>") + ", " + c("/research <question>") + ". Type " + c("/") + " to see them all. " + link("docs/conversations", "Conversations") + " covers the chat in full.")}
${p("When something only you know would change the result, an agent asks you with a form above the composer: each question with its options, and a field for your own words. Submit stays off until every question has an answer, and nothing is chosen for you. " + link("docs/questions", "Questions from the agents") + ".")}`,
    },
    {
      id: "projects",
      title: "Open a project",
      html: `${steps([
  ["Choose Open project…", p("in the sidebar, and pick a folder with the system’s folder picker. It need not be a Git repository: in a folder without one, a pipeline keeps its snapshots in a repository of AgentDuo’s own, outside the folder. " + link("docs/workspace", "Workspace and windows") + ".")],
  ["Work in it", p("The project gets its own conversations and history. Each project runs its own engine in the background, so switching to another project or conversation leaves the first one working, with its draft kept.")],
  ["Watch the dot", p("A slowly pulsing dot marks a project or conversation where an agent is working. A tag counts the questions waiting for you.")],
])}`,
    },
    {
      id: "inspector",
      title: "Plan, changes and checks",
      html: `${p("The inspector is the panel on the right (hide it with its button, or drag its left edge to resize it). Its first tabs show the current conversation’s run:")}
${ul([
  "<strong>Plan</strong>: the plan the agents agreed on.",
  "<strong>Changes</strong>: each changed file as a line diff between the run’s snapshots. A diff you are looking at stays as it is when a new round starts; <em>Newest changes</em> compares the latest snapshot. The open button on a file’s row opens the file as it is now in a tab of the panel.",
  "<strong>Checks</strong>: the run’s phase and what its gates and its end were verified on, then your gates’ results.",
  "<strong>Report</strong>: the run’s report, the review and the plan feedback. Their links to files open in the panel too.",
])}`,
    },
    {
      id: "open-files",
      title: "Open files and links from the chat",
      html: `${p("A link to a file in an agent’s answer, the team PM’s message, a step’s hand-off or the plan or report opens with a click, in a tab of its own in the right-hand panel, beside the chat:")}
${ul([
  "A Markdown file opens formatted, and you edit it in place. Any other text file opens in a code editor (Monaco). Images and other binary files do not open.",
  "In the code editor, the lines changed since Git HEAD are marked, or, for a file opened from a run’s <em>Changes</em>, the lines changed since the run started.",
  "Nothing is written until you press <strong>Lưu</strong> (Save), and only to that file. A file changed on disk since you opened it is not overwritten unless you choose to.",
  "Closing a tab with unsaved edits, closing the window, quitting or restarting to update asks first: <strong>Lưu</strong>, <strong>Bỏ thay đổi</strong> (Discard) or <strong>Tiếp tục chỉnh sửa</strong> (Keep editing).",
  "A link to a web page (http or https) opens in your browser. In a Markdown file, ⌘+click (Ctrl+click) or the link bar’s <strong>Mở</strong> follows a link.",
])}
${p("The file tabs stay open whatever conversation or project the chat shows.")}`,
    },
    {
      id: "team-research",
      title: "Teams and research",
      html: `${p("Two more kinds of work run beside the pipeline. Choose <em>Team</em> or <em>Research</em> in the recipient menu, or type the command:")}
${ul([
  `${c("/team <request>")} hands the request to a team of agents. You talk only to its PM; the members work in worktrees of their own, and the result is written into your folder once you accept it. ${link("docs/team", "Team mode")}.`,
  `${c("/research <question>")} hands a research question to a research team. You talk only to its advisor, and phase 1 ends with a dossier in your folder; experiments and a paper follow only when you say so. ${link("docs/research", "Research mode")}.`,
])}
${p("A card in the chat shows where each one stands and who is at work. Settings → Team and Settings → Configuration → Research set who plays each role (below).")}`,
    },
    {
      id: "stop-and-resume",
      title: "Stop, quit and resume",
      html: `${ul([
  "Stop (or Esc) ends what is running. A stopped answer just ends; a stopped pipeline step can be resumed.",
  "The sidebar lists the project’s stopped or waiting runs under <em>Resumable runs</em>. One click resumes one in the conversation that started it (a run started with " + c("duo run") + ", which has none, in a new one).",
  "A run belongs to the conversation that started it: " + c("/resume") + " in a conversation continues that conversation’s run only. To continue another one, use " + c("/resume <run id>") + ".",
  "Quitting stops every run, answers open questions as a shutdown does, and frees each project’s lock. A run that was going stays resumable, also from the terminal or VS Code.",
])}
${p(link("docs/decisions-resume", "Decisions, stop and resume") + " explains what happens to each kind of work.")}`,
    },
    {
      id: "settings-and-usage",
      title: "Settings, usage and updates",
      html: `${p("<strong>Settings</strong> is the button at the bottom of the sidebar. Its tabs:")}
${table({
  caption: "The Settings tabs",
  head: ["Tab", "What it holds"],
  rows: [
    ["General", "Theme and font size, who a new conversation’s messages go to, <em>Usage summary</em> under Token usage, and Updates."],
    ["Claude &amp; Codex", "A card per CLI: its account, plan, path, version and limits, how it was installed, and its Update (or Install) and Doctor buttons (below)."],
    ["Configuration", "A tab per agent (Claude Code, Codex), <em>Workflow roles</em> (the pipeline mode, who builds and who verifies, questions from the agents), <em>Rounds &amp; limits</em> (with the <em>Budget per pipeline run</em> card) and <em>Research</em> (its limits, its sources and its <em>Members</em> list). A change saves at once into the scope chosen at the top: <em>All projects</em>, <em>This project</em> or <em>Until app closes</em>."],
    ["Team", "The team " + c("/team") + " runs: a <em>Team</em> panel of members (<em>Add a member</em>, or <em>Start from agentduo’s team</em>) and a <em>Roles</em> panel, then each member’s identity texts."],
    ["Data &amp; storage", "Where runs and conversations live, and where the app keeps its own data."],
    ["Diagnostics", "Versions, the PATH the agents get and where each entry came from, both CLIs, and " + c("duo doctor") + "’s checks, with <em>Export</em>."],
    ["About", "The app’s version and its Electron, Chromium and Node versions, links and the license."],
  ],
})}
${p(link("docs/configuration#desktop-settings", "Settings in the desktop app") + " explains scopes and when a change applies.")}
${h3("cli-cards", "A CLI’s card: Update, Install, Doctor")}
${ul([
  "The card says how the CLI was installed and the latest version on npm (only the package’s name is sent).",
  "<strong>Update</strong> (<strong>Install</strong> when the CLI is missing) runs the command for that install, shown in full before it runs: " + c("claude update") + " for Claude Code’s own installer, " + c("npm install --global …@latest") + " for an npm install, " + c("brew upgrade") + " for Homebrew. It runs only once you confirm, for at most 10 minutes; then both CLIs are checked again and that CLI’s Doctor runs. Calls already running keep the version they started with.",
  "Another install (an editor’s extension, winget, a binary of your own) gets no button: <em>How to update</em> opens the CLI’s install page.",
  "<strong>Doctor</strong> checks one CLI as " + c("duo doctor") + " does (found, version, the flags AgentDuo passes it), with no project and no model call.",
])}
${h3("budget-card", "The budget of a pipeline run")}
${p("The <em>Budget per pipeline run</em> card (Configuration → Rounds &amp; limits) caps a whole run: its tokens, its cost as the CLIs report it, its agent calls and its minutes of work. Each limit is off until you set it. A run that reaches one stops with " + c("budget_exhausted") + " and keeps everything; <em>Resume</em> allows one more allowance of each limit reached. A change applies to runs started after it. " + link("faq#budget", "Why did my run stop?") + ".")}
${h3("usage-updates", "Usage and updates")}
${ul([
  "<strong>Account &amp; Usage</strong>, above Settings: each agent’s email and how much of its plan’s limits is used. " + link("docs/accounts-usage", "Account &amp; Usage") + ".",
  "<strong>Updates</strong>: the app checks GitHub Releases. Where it cannot install an update itself (a Mac build without a Developer ID), it tells you a new version is out. " + link("docs/desktop-updates", "Desktop updates") + ".",
])}`,
    },
  ],
  related: ["download", "docs/conversations", "docs/configuration", "docs/data-diagnostics"],
  next: p(link("learn/first-task", "Run your first task") + ": a small project, a test gate and a full pipeline run."),
});
