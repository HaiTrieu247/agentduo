export default ({ c, link, code, ext, p, ul, steps, note, table }) => ({
  title: "Troubleshooting",
  description: "Fix common AgentDuo problems: CLIs not found or signed out, denied tool calls, config and Git errors, a busy workspace, costs, Windows paths, installers, updates, the research autopilot’s SSH.",
  lead: p("Most problems come from the two CLIs AgentDuo runs: where they are, how they sign in, and what their own settings allow. Start with " + c("duo doctor") + " (or Settings → Diagnostics in the desktop app): it checks all of that without calling a model."),
  sections: [
    {
      id: "cli-not-found",
      title: "Claude Code or Codex is not found",
      html: `${p(c("duo doctor") + " lists " + c("claude CLI not found (bin: 'claude')") + " or the same for " + c("codex") + " when it cannot find a CLI. It checks only the CLIs the builder and the verifier use.")}
${ul([
  `A name such as ${c("claude")} is looked up on the ${c("PATH")} that ${c("duo")} (or the app) was started with. A value with a slash, or starting with ${c("~")}, is taken as a path to the file itself.`,
  `If Claude Code is not on the PATH, AgentDuo also looks in ${c("~/.claude/local")} and in the Claude Code extension of VS Code, Cursor or Windsurf.`,
  `Run ${c("claude --version")} and ${c("codex --version")} in the same terminal. If they work there and AgentDuo still cannot find them, set the full path in your configuration:`,
])}
${code("claude:\n  bin: /opt/homebrew/bin/claude\ncodex:\n  bin: ~/.npm-global/bin/codex", { lang: "yaml", label: "~/.config/agentduo/config.yaml" })}
${p("In the desktop app, the first-run check and Settings → Claude &amp; Codex let you pick the binary instead; it is saved as " + c("claude.bin") + " or " + c("codex.bin") + " in your user configuration, which every interface reads.")}
${note(p("A line such as " + c("codex supports --json, … — missing: --output-schema") + " means the CLI is found but too old or too new for the flags AgentDuo passes. Update the CLI, then run " + c("duo doctor") + " again."))}`,
    },
    {
      id: "not-signed-in",
      title: "A CLI is not signed in",
      html: `${p("AgentDuo holds no credential: each CLI signs in on its own. When one is signed out, its calls fail, and " + c("/usage") + ", the desktop app’s first-run check and its Account &amp; Usage box say so.")}
${table({
  caption: "How each CLI signs in",
  head: ["CLI", "Sign in", "Check"],
  rows: [
    ["Claude Code", c("claude") + ", then " + c("/login") + " (or " + c("claude auth login") + ")", c("claude auth status")],
    ["Codex", c("codex login"), c("/usage") + " in a chat"],
  ],
})}
${p("Sign in in a terminal, then choose <em>Recheck</em> in the app, or start the chat again. " + link("docs/accounts-usage", "Accounts and usage") + ".")}`,
    },
    {
      id: "launcher-path",
      title: "The app cannot find a CLI the terminal finds",
      html: `${p("An app opened from the Dock, Finder, the Start menu or a desktop launcher does not get your terminal’s PATH. The desktop app therefore builds the PATH the agents get from:")}
${ul([
  "the PATH it was started with;",
  `on macOS and Linux, your login shell’s PATH (it asks ${c("$SHELL")} once, with a 5-second timeout);`,
  `the usual install folders: Homebrew, ${c("~/.local/bin")}, npm’s global folder, ${c("%APPDATA%\\npm")}, nvm’s Node versions and others.`,
])}
${p("A binary picked in Settings always wins. Settings → Diagnostics shows the PATH the agents get and where each entry came from. If your shell takes longer than the timeout to start, or the CLI lives somewhere unusual, pick the binary instead.")}
${p("A CLI installed with npm may also need its own Node.js on that PATH, even though the app itself needs none; Diagnostics shows that separately.")}`,
    },
    {
      id: "denied",
      title: "Tool calls are denied",
      html: `${p("AgentDuo passes no permission flags of its own: what an agent may do comes from Claude Code’s and Codex’s own settings. When a call is denied, the run shows a warning that names the tools and where to allow them, for example:")}
${code('Claude was denied 2 tool call(s) (Edit, Bash); allow them in your Claude Code settings (permissions.defaultMode "acceptEdits" for edits; permissions.allow rules for Bash (e.g. "Bash(npm test:*)")) or via claude.role_args.implementer (a resumed run picks up config changes only with --reload-config)', { label: "Warning" })}
${ul([
  `Without a terminal to ask in (CI, background, piped output), Claude Code denies every tool call its settings do not allow. ${c("duo doctor")} warns when the builder, or the verifier that implements after a switch, has no edit permission configured.`,
  `${c("codex exec")} is read-only unless configured otherwise: set ${c("sandbox_mode")} in ${c("~/.codex/config.toml")}, or ${c("codex.role_args.implementer: [--sandbox, workspace-write]")}.`,
  `A resumed run keeps the configuration it started with; pass ${c("--reload-config")} to use your changes.`,
])}
${p(link("docs/permissions", "Permissions") + " explains each mode and the prompts in the chat.")}`,
    },
    {
      id: "config-errors",
      title: "Configuration errors",
      html: `${p("A configuration file that is not valid YAML, or holds a value AgentDuo does not accept, stops a run before anything starts. " + c("duo doctor") + " prints the error on its " + c("config:") + " line; otherwise that line lists the files it read.")}
${table({
  caption: "Where the configuration files are",
  head: ["File", "Path"],
  rows: [
    ["User (macOS, Linux)", c("~/.config/agentduo/config.yaml") + " (or " + c("$XDG_CONFIG_HOME/agentduo/config.yaml") + ")"],
    ["User (Windows)", c("%APPDATA%\\agentduo\\config.yaml")],
    ["Project", c(".agentduo/config.yaml") + " in the workspace"],
  ],
})}
${p("The desktop app leaves a file that is not valid YAML alone: Settings shows the error and its line, and opens the file for you. It never writes a change that would make the configuration invalid. " + link("docs/configuration", "Configuration") + ".")}`,
    },
    {
      id: "git",
      title: "Git errors",
      html: `${p("The chat and " + c("/discuss") + " need no Git at all. A pipeline (" + c("/pipeline") + ", " + c("duo run") + ") and team mode need " + c("git") + " installed, but no repository: in a folder without one, a run keeps its snapshots in a repository of AgentDuo’s own, outside the folder. " + c("duo doctor") + " says where a pipeline’s snapshots would go.")}
${table({
  caption: "Git messages and what to do",
  head: ["Message", "What to do"],
  rows: [
    [c("Git is not installed (or not on PATH)"), "Install Git. The chat and " + c("/discuss") + " work meanwhile."],
    [c("… is your home folder: run the pipeline from a project folder (it needs no git repository)"), "Open a project folder (or " + c("cd") + " into one). Chats with no folder open, in the desktop app and VS Code, work in your home folder, where a pipeline does not run."],
    [c("agentduo keeps the snapshots of a folder with no git repository in …, which is inside …"), "The workspace contains AgentDuo’s data folder. Run the pipeline from a project folder, or set " + c("XDG_DATA_HOME") + " (" + c("LOCALAPPDATA") + " on Windows) to a folder outside it."],
    [c("git cannot use the repository of …"), "The folder is in a repository Git refuses (for example for its ownership, or damage). Fix it with Git; AgentDuo does not hide it behind a repository of its own."],
    [c("… cannot use its snapshot repository …") + ", " + c("the snapshots of run … are damaged"), "On resume: the run’s own repository was moved or deleted, or files were deleted from it. Abort the run and start a new one."],
    [c("git is older than 2.38: /team needs `git merge-tree --write-tree`"), "In " + c("duo doctor") + ": update Git for team mode. The chat and " + c("/pipeline") + " work."],
  ],
})}
${p(c("codex exec") + " refuses to start outside a repository, so AgentDuo passes " + c("--skip-git-repo-check") + " for conversation turns and for every Codex call of a run in a folder without one. It changes nothing inside a repository and grants no permission. " + link("docs/workspace", "Workspace and windows") + ".")}`,
    },
    {
      id: "workspace-busy",
      title: "Another agentduo is working in this workspace",
      html: `${p("One piece of work runs in a workspace at a time. Another window (" + c("duo") + ", VS Code, the desktop app) is answering, discussing or running a pipeline there, or waits for your answer or decision in it.")}
${code("another agentduo is working in this workspace (pid 4242); wait for it to finish or stop it there first", { label: "Terminal" })}
${ul([
  "In VS Code and the desktop app, a banner names the process (and the conversation). A message you send is not sent: it comes back to the composer with its files, to send again once that work is done. Nothing in the other window is interrupted.",
  c('duo "<task>"') + " and " + c("duo resume") + " say the same and exit with code 1.",
  "Answer or stop the work in that window, or wait. A window holds the workspace only while its work runs, so an idle one holds nothing.",
  "A lock left by a process that is gone is taken over by itself; " + c("ps -p <pid>") + " tells whether that process still runs.",
])}
${p(link("docs/workspace", "Workspace and windows") + ".")}`,
    },
    {
      id: "windows-paths",
      title: "Windows paths",
      html: `${ul([
  `In ${c("/attach")}, a backslash is the path separator on Windows, never an escape: ${c("/attach C:\\Users\\me\\shot.png")} reads as typed. Put a path with spaces in quotes: ${c('/attach "C:\\Users\\me\\My notes.pdf"')}. ${c("~\\")} is your home folder. Attach one path at a time.`,
  `Windows reads environment variable names in any case, and a copied environment may say ${c("Path")} rather than ${c("PATH")}. AgentDuo reads them the same way, including ${c("PATHEXT")}.`,
  `npm installs Codex as ${c("codex.cmd")} (beside a ${c("codex")} script for Git Bash that Windows cannot start). AgentDuo finds the ${c(".cmd")} through ${c("PATHEXT")} and starts it through the shell, as Node requires for ${c(".cmd")} and ${c(".bat")} files.`,
  `To set a path in YAML, use single quotes or no quotes: in double quotes, YAML reads a backslash as an escape.`,
])}
${code("codex:\n  bin: 'C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd'", { lang: "yaml", label: "%APPDATA%\\agentduo\\config.yaml" })}`,
    },
    {
      id: "unsigned-app",
      title: "The installer or app is blocked",
      html: `${p("The published Mac app is not notarized and the Windows installer is not code-signed, so the system warns the first time. Do this only for a file you downloaded from the project’s " + ext("https://github.com/HaiTrieu247/agentduo/releases", "GitHub releases") + ".")}
${steps([
  ["macOS: Gatekeeper", p("Open <em>System Settings → Privacy &amp; Security</em>, find the message about AgentDuo, choose <em>Open Anyway</em> and confirm. For a build you trust, " + c("xattr -dr com.apple.quarantine /Applications/AgentDuo.app") + " does the same.")],
  ["Windows: SmartScreen", p("On <em>Windows protected your PC</em>, choose <em>More info</em>, check the file, then <em>Run anyway</em>.")],
])}
${p(link("download#desktop", "The download page") + " walks through each system.")}`,
    },
    {
      id: "linux-sandbox",
      title: "The app does not start on Linux (sandbox)",
      html: `${p("Ubuntu 24.04 and later restrict unprivileged user namespaces, which Chromium’s sandbox needs. AgentDuo never turns its sandbox off by itself, so an app that cannot start it does not open.")}
${ul([
  `The ${c(".deb")} installs to ${c("/opt/AgentDuo")} with an AppArmor profile that allows user namespaces and confines nothing else, and makes ${c("chrome-sandbox")} ${c("root:root")} mode ${c("4755")} where user namespaces are unavailable. Install it if the AppImage fails.`,
  "An AppImage gets neither. Install the .deb instead, or add an AppArmor profile for the AppImage’s path.",
  `As a last resort, and less safe, allow unprivileged user namespaces for the whole system: ${c("sudo sysctl kernel.apparmor_restrict_unprivileged_userns=0")}.`,
])}`,
    },
    {
      id: "updates",
      title: "Update errors",
      html: `${table({
  caption: "Update messages",
  head: ["Message", "What it means"],
  rows: [
    ["<em>No AgentDuo release is published on GitHub yet.</em>", "There is nothing to update to yet."],
    ["<em>Could not reach GitHub. Check your connection.</em>", "The check could not connect. It runs again later, or choose <em>Check now</em>."],
    ["<em>GitHub is limiting requests for now. Try again later.</em>", "GitHub rate-limited the check."],
    ["<em>Get AgentDuo x.y.z</em>", "A Mac app without a Developer ID signature cannot replace itself: it opens the release page so you can download the new .dmg."],
  ],
})}
${ul([
  `A development build (${c("npm run dev")}) and an app started with a profile of its own (${c("AGENTDUO_DESKTOP_USER_DATA")}) never update from GitHub.`,
  `The .deb installs only when you choose <em>Restart to update</em>, through ${c("pkexec")}, which asks for your password.`,
  "The updater writes its lines to the app’s log, which Settings → Diagnostics shows.",
])}
${p(link("docs/desktop-updates", "How updates work") + ".")}`,
    },
    {
      id: "costs",
      title: "Runs cost more than expected",
      html: `${ul([
  c("claude.args: [--strict-mcp-config]") + " skips loading your MCP servers for AgentDuo’s calls, which makes each call noticeably cheaper (in the desktop app, the <em>Skip MCP servers</em> option).",
  c("claude.max_budget_usd") + " caps each Claude call; the " + c("limits.max_run_*") + " keys cap a whole run. " + link("faq#budget", "Run budgets") + ".",
  "Continued sessions save the most: keep " + c("--no-session-persistence") + " (Claude) and " + c("--ephemeral") + " (Codex) out of your " + c("args") + " (the desktop app’s <em>Don’t save sessions</em>).",
  "If every step starts afresh (no " + c("--resume") + " or " + c("resume") + " in the run’s " + c("logs/*.cmd.json") + "), your " + c("args") + " or " + c("role_args") + " list one of those flags, or the run started with a config that did; " + c("duo resume --reload-config") + " picks up the change.",
])}
${p(link("docs/accounts-usage", "Accounts and usage") + " shows what each CLI used.")}`,
    },
    {
      id: "terminal",
      title: "Terminal quirks",
      html: ul([
  "A task that starts with " + c("-") + " is read as an option. Put " + c("--") + " before it: " + c('duo -- "-x is broken"') + ".",
  "After AgentDuo was killed with " + c("kill -9") + ", the terminal may behave oddly: run " + c("reset") + ". A SIGKILL gives no process a chance to restore the terminal.",
]),
    },
    {
      id: "research-ssh",
      title: "The research autopilot cannot log in over SSH",
      html: `${p("To run experiments on a server, the " + link("docs/research-autopilot", "research autopilot") + " logs in with your SSH key only (it never types a password) and checks the server first: it logs in, finds " + c("timeout") + " and " + c("rsync") + " there (" + c("tar") + " from Windows), and makes the folder. Until that check passes, the autopilot decides nothing and nothing runs there. A failed check shows a guide for your system with what it got, and asks again.")}
${table({
  caption: "What the SSH check got and what to do",
  head: ["What it got", "What to do"],
  rows: [
    [c("Permission denied (publickey…)"), "The key is not on the server (" + c("ssh-copy-id") + "), or its passphrase is not remembered (an " + c("ssh-agent") + ", or macOS’s Keychain)."],
    [c("Host key verification failed"), "Log in once with " + c("ssh <host>") + " and answer yes."],
    [c("Could not resolve hostname"), "The name is unknown on this machine: write " + c("user@address") + ", or add a " + c("Host") + " to your SSH config."],
    [c("Connection timed out") + ", " + c("refused"), "The server does not answer there: check its address, a VPN, or the " + c("Port") + "."],
    [c("<host> has no rsync") + ", " + c("no timeout"), "Install them on the server (" + c("sudo apt install rsync coreutils") + ", or " + c("dnf") + "), or ask its admin. The server must run Linux or another Unix."],
    [c("rsync is not installed on this machine"), "Install " + c("rsync") + " here too (a Mac has it). From Windows, AgentDuo uses Windows’ own " + c("ssh") + " and " + c("tar") + "."],
  ],
})}
${p("Check it the way AgentDuo does: " + c('ssh -o BatchMode=yes <host> "command -v rsync timeout"') + " prints two paths and asks nothing when the key works. Then answer <em>Done, check it</em>; your words may name another server (" + c("host:folder; setup") + "), or choose <em>Run on this machine instead</em> or <em>Turn the autopilot off</em>. AgentDuo never makes a key or changes " + c("~/.ssh") + ".")}`,
    },
    {
      id: "still-stuck",
      title: "Still stuck",
      html: `${p("Each run keeps its prompts, the agents’ raw output and an event log in its own folder: " + link("docs/data-diagnostics#run-files", "run files") + ". The desktop app’s Settings → Diagnostics can export what it shows, without credentials, prompts or attachments.")}
${p("Then " + link("docs/contributing#report", "report the problem") + ", with the details it lists and nothing private.")}`,
    },
  ],
  related: ["learn/prerequisites", "docs/workspace", "docs/permissions", "docs/configuration", "docs/data-diagnostics", "docs/research-autopilot"],
});
