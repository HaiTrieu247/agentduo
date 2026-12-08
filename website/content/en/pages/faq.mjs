export default ({ c, link, ext, p, ul }, d) => ({
  title: "Frequently asked questions",
  description: "Answers about AgentDuo: cost, interfaces, systems, signing, your code, folders without Git, stopping and resuming, budgets, questions from the agents, team and research modes.",
  lead: p("Short answers, each with a link to the page that has the details. For error messages and fixes, see " + link("troubleshooting", "Troubleshooting") + "."),
  sections: [
    {
      id: "cost",
      title: "Is AgentDuo free? Does it include Claude or Codex?",
      html: `${p("AgentDuo is free and open source under the MIT license. It does not include Claude Code, Codex, a subscription or API credit: it runs the CLIs you installed, signed in with your own accounts, and their usage counts against your own plans or keys.")}
${p("To see how much of your plans’ limits you have used, open " + link("docs/accounts-usage", "Account &amp; Usage") + ". To cap what one Claude call may cost, set " + c("claude.max_budget_usd") + ".")}`,
    },
    {
      id: "both-clis",
      title: "Do I need both Claude Code and Codex?",
      html: `${p("For the default setup, yes: Claude Code plans and builds, Codex checks the plan and reviews the code, and " + c("/discuss") + " always has Codex write the final synthesis. Both CLIs must be installed and signed in.")}
${p("The " + c("agents") + " keys can make the same CLI both the builder and the verifier. A pipeline run then checks only that CLI, but the conversation and " + c("/discuss") + " still use both. " + link("docs/config-reference#agents", "The agents keys") + ".")}`,
    },
    {
      id: "which-interface",
      title: "Desktop app, terminal or VS Code: which should I use?",
      html: `${ul([
  "<strong>Desktop app</strong> if you want a window of its own, conversations without opening a folder, and nothing else to install besides the two CLIs.",
  `<strong>Terminal (${c("duo")})</strong> if you live in a terminal, or want to run the pipeline from scripts and CI (${c('duo "<task>"')}, exit codes).`,
  "<strong>VS Code extension</strong> if you want the chat next to your editor and the changes in VS Code’s diff editor.",
])}
${p("They share configuration and runs, so you can switch at any time. " + link("about#interfaces", "How the interfaces relate") + ".")}`,
    },
    {
      id: "platforms",
      title: "Which systems are supported?",
      html: `${p("The desktop app is published for macOS (Apple silicon and Intel), Windows x64 and Linux x86_64 (AppImage and .deb). There are no Windows on Arm or Linux arm64 builds. " + link("download", "See the installers") + ".")}
${p("What has been verified is recorded in the repository: the desktop app’s tests, its end-to-end tests and its unpacked package passed in CI on all three systems, and the macOS build has been run on an Apple silicon Mac. Installing the Windows and Linux packages, and self-update end to end, have not been verified yet. " + ext(d.site.links.desktopVerification, "VERIFICATION.md") + " lists what ran where.")}
${p("The terminal command needs Node.js 22.12 or later; its tests run in CI on Windows, macOS and Ubuntu with Node 22 and 24. The VS Code extension works in desktop VS Code 1.95 or later with a local folder; Remote SSH, WSL, containers and the web build are not supported.")}`,
    },
    {
      id: "signing",
      title: "Why does my system warn me when I open the app?",
      html: p(`The published Mac app is ad-hoc signed and not notarized, and the Windows installer is not code-signed, so Gatekeeper and SmartScreen warn the first time. ${link("download#desktop", "The download page")} explains how to open it and how to check the file’s checksum. Signing needs certificates the project does not have yet.`),
    },
    {
      id: "your-code",
      title: "Does AgentDuo send my code anywhere?",
      html: `${p("AgentDuo has no server and sends nothing of its own. The agents work as they always do: Claude Code and Codex read files and talk to their providers according to their own settings. AgentDuo passes them prompts on standard input, reads their output, and keeps run files in your workspace.")}
${p("The desktop app contacts GitHub to check for updates, which you can turn off in Settings → General, and npm for the CLIs’ latest versions (only the package’s name is sent). A research run looks its sources up in arXiv, Crossref and doi.org, sending only an identifier or a title. Account &amp; Usage asks the two CLIs, not a model. " + link("docs/data-diagnostics", "Where data is kept") + ".")}`,
    },
    {
      id: "changes",
      title: "Will it change my files or commit for me?",
      html: p(`The builder changes files in your working tree, as far as its own permission settings allow. AgentDuo never commits, pushes or deploys: review the changes with ${c("git diff")} or the diff view, then commit them yourself. If files change while an agent plans or reviews, or anything changes outside the workspace, you get a warning. ${link("docs/permissions", "Permissions")}.`),
    },
    {
      id: "git",
      title: "Can I use a folder that isn’t a Git repository?",
      html: `${p(`Yes. Chat and ${c("/discuss")} need no Git at all and work in any folder, including your home folder. A pipeline needs ${c("git")} installed, because between rounds it snapshots your files with Git, so the verifier reads the exact diff of each round and the run can be resumed. It needs no repository:`)}
${ul([
  `In a repository, the snapshots go into it, under ${c("refs/agentduo/")}; your branch, index and staged changes are left alone.`,
  `In a folder without one, they go into a bare repository of AgentDuo’s own under its data folder (${c("~/.local/share/agentduo/repositories/")} on macOS and Linux, ${c("%LOCALAPPDATA%\\agentduo\\repositories\\")} on Windows). Nothing is created in your folder.`,
  `A pipeline refuses your home folder itself (open a project folder), a folder that contains AgentDuo’s data folder, and a machine without ${c("git")}.`,
])}
${p(`${c("duo init")} still offers ${c("git init")}, but a run does not need it. Team mode works the same way and needs Git 2.38 or later. ${link("docs/workspace", "Workspace and windows")}.`)}`,
    },
    {
      id: "stop-resume",
      title: "Can I stop a run and continue later?",
      html: `${p(`Yes. Esc (or Stop) ends the step that is running; the run keeps its state and ${c("/resume")} re-runs that step, also after a restart and from another interface. A run that stopped to ask you waits for your decision. ${link("docs/decisions-resume", "Decisions, stop and resume")}.`)}
${p(`A run belongs to the conversation that started it: ${c("/resume")} there continues it, and in another conversation it says there is nothing to resume. ${c("/resume <run id>")} continues a run from anywhere; ${c("duo resume")} continues the workspace’s latest. ${link("docs/concepts#run-conversation", "A run belongs to its conversation")}.`)}`,
    },
    {
      id: "budget",
      title: "Why did my run stop with budget_exhausted?",
      html: `${p(`You set a budget for runs, and the run reached one of its limits: ${c("limits.max_run_tokens")}, ${c("max_run_cost_usd")}, ${c("max_run_agent_calls")} or ${c("max_run_minutes")} (all off by default; in the desktop app, the <em>Budget per pipeline run</em> card). The run starts no further step or agent call, keeps everything (plans, reviews, your files, the report) and waits for you:`)}
${ul([
  `<strong>Resume</strong> allows one more allowance of each limit reached, as much again as the configuration sets, and goes on where the run stopped. In CI: ${c("duo resume --decision resume")}.`,
  `<strong>Revise</strong> re-plans with your note, and raises the limits reached too. <strong>Abort</strong> ends the run.`,
])}
${p(`Codex reports no cost, so ${c("max_run_cost_usd")} counts Claude’s cost only; bound Codex with tokens or calls. A team or research run stops at the same limits, and ${c("/resume")} raises the one it reached. ${link("docs/decisions-resume#reasons", "Why a run stops")}, ${link("docs/config-reference#limits", "the limits keys")}.`)}`,
    },
    {
      id: "questions",
      title: "An agent asked me a question. What does it mean?",
      html: `${p(`Something only you know would change the scope or the result, so the agent asks before it goes on, after looking in the repository. Pick an option (several when the question allows), or write your own words; with an option, your words are its details. Nothing is chosen for you.`)}
${ul([
  "Your answer is information: it never widens the task, waives a gate or a review, or raises a limit.",
  `In a pipeline run, a question you put off is still yours: the run waits with ${c("clarification_required")}, and ${c("/resume")} (or ${c("duo resume --answers <file>")}) asks it again. In the chat, putting off Claude’s question ends that answer.`,
  "Codex has no form: it asks in plain text, and you answer in your next message.",
])}
${p(link("docs/questions", "Questions from the agents") + ".")}`,
    },
    {
      id: "team",
      title: "Can I run a team of agents?",
      html: `${p(`Yes. ${c("/team <request>")} (or ${c('duo team "<request>"')}, or <em>Team</em> in the composer’s menu) hands a request to a team on both CLIs, and you talk to its PM only. The PM agrees a brief with you, a techlead plans the tasks, and the members build and test them in Git worktrees of their own. The result reaches your folder only once you accept it, uncommitted, and ${c("/team undo")} takes it back out.`)}
${p(`Until you save a team of your own (${c("team:")} in the configuration, or Settings → Team in the desktop app), ${c("/team")} runs AgentDuo’s: a PM, a techlead, two devs and a QA. It needs Git 2.38 or later. ${link("docs/team", "Team mode")}.`)}`,
    },
    {
      id: "research",
      title: "What is research mode for?",
      html: `${p(`For a research question: surveying what is known, finding the gaps, and choosing and planning ideas worth testing. ${c("/research <question>")} hands it to a research team, and you talk to its advisor only. Scouts search the literature, AgentDuo looks every source up itself, a critic on the other CLI checks every statement, and phase 1 ends with a dossier you sign, written into ${c("research/<slug>/")} in your folder.`)}
${p(`When a plan was frozen, you may go on to experiments (phase 2) and a paper on their results (phase 3), each only when you say so, and an autopilot can run them for you. ${link("docs/research", "Research mode")}.`)}`,
    },
    {
      id: "api-keys",
      title: "Can I use API keys instead of a subscription?",
      html: p(`AgentDuo uses whatever sign-in each CLI has. If Claude Code or Codex is set up with an API key or a cloud provider, the desktop app shows <em>API</em> for it instead of an email. AgentDuo never reads or stores the key itself.`),
    },
    {
      id: "offline",
      title: "Does it work offline?",
      html: p("No. Claude Code and Codex need a connection to their providers to answer, so every conversation turn and pipeline step needs one too."),
    },
    {
      id: "affiliation",
      title: "Is AgentDuo made by Anthropic or OpenAI?",
      html: p("No. It is an independent open-source project. Claude Code is a product of Anthropic, Codex a product of OpenAI; AgentDuo runs both as they are installed on your machine."),
    },
    {
      id: "report",
      title: "How do I report a bug or ask for a feature?",
      html: p(`Open an issue on ${ext(d.site.links.issues, "GitHub")}. ${link("docs/contributing#report", "What to include")} lists what helps, and what to leave out (prompts, credentials, private code).`),
    },
  ],
  related: ["troubleshooting", "learn/prerequisites", "docs/concepts", "docs/team", "docs/research", "download"],
  next: p(link("learn", "Start with Learn") + " for a step-by-step introduction."),
});
