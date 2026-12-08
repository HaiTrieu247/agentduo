export default ({ c, link, code, p, ul, table, note, h3 }) => ({
  title: "Data and diagnostics",
  description: "Where AgentDuo keeps runs, conversations, team and research runs and its own data folder, what each run file holds, and how to check a setup with duo doctor and Diagnostics.",
  lead: p("AgentDuo keeps what it writes as plain files you can read: in your workspace’s runs directory (each run’s plans, reviews, report and the logs of every CLI call), and a few things in a data folder of its own. Your work goes only to the two CLIs; a research run also looks its sources up by identifier or title."),
  sections: [
    {
      id: "runs-dir",
      title: "The runs directory",
      html: `${p("By default it is " + c(".agentduo/runs") + " in the workspace; " + c("paths.runs_dir") + " moves it. AgentDuo creates it with a " + c(".gitignore") + " of " + c("*") + ", so its data stays out of Git, and every snapshot excludes it.")}
${table({
  caption: "What the runs directory holds",
  head: ["Path", "What it is"],
  rows: [
    [c("<run id>/"), "one pipeline run, e.g. " + c("20261031-101500-add-refresh-tokens")],
    [c("conversations/<id>/"), "one chat conversation: " + c("conversation.json") + " once something was said, its logs, and its " + c("attachments/")],
    [c("conversations/<id>/.lock"), "held by the window that works in the conversation, while it works"],
    [c("conversations/<id>/archived"), "present while the conversation is archived (" + link("docs/conversations#archive", "archiving") + ")"],
    [c("teams/<id>/"), "one team run: " + link("docs/data-diagnostics#crew-runs", "below")],
    [c("research/<id>/"), "one research run: " + link("docs/data-diagnostics#crew-runs", "below")],
    [c("LATEST"), "the id of the latest run, which " + c("duo resume") + " picks"],
    [c(".lock"), "the workspace lock: held by the window whose work runs in the workspace (an answer, a discussion, a run), with its process id. " + link("docs/workspace#windows", "Several windows")],
  ],
})}
${note(p("Change " + c("paths.runs_dir") + " only with every AgentDuo closed: the workspace lock lives there."), "warning")}`,
    },
    {
      id: "run-files",
      title: "Run files",
      html: `${p("Everything about a pipeline run lives in " + c(".agentduo/runs/<run id>/") + ":")}
${table({
  caption: "Files of one run",
  head: ["File", "What it holds"],
  rows: [
    [c("state.json"), "the run’s state, rewritten after every step; it makes the run resumable, and records where its snapshots are"],
    [c("config.json"), "the configuration the run started with (" + c("duo resume --reload-config") + " replaces it)"],
    [c("report.md"), "timeline, mode and metrics, gate results, diff stat, unresolved issues, warnings, usage, the budget, cost and tokens"],
    [c("metrics.json"), "the numbers " + c("duo stats") + " compares: the mode, the calls, tokens and cost by step, the rounds, the decisions, the minutes and the outcome"],
    [c("verification.json"), "what " + c("DONE") + " rests on: the final code’s snapshot, each gate’s outcome and the approving review"],
    [c("events.jsonl"), "the run’s events, one JSON object per line, each with its time"],
    [c("plan.v<n>.md") + ", " + c("plan.v<n>.json") + ", " + c("plan.md"), "each version of the plan, and the latest one"],
    [c("proposal.json") + ", " + c("proposal.md"), "the verifier’s own plan, in deep mode"],
    [c("critique.r<n>.json") + ", " + c("plan-feedback.md"), "each plan check, and all of them as Markdown"],
    [c("plan.final.md"), "the final plan (a run of AgentDuo 0.19 or earlier also has the planner’s sign-off, " + c("approval.r<n>.json") + ")"],
    [c("clarification.<n>.json"), "each question the builder asked while planning, and your answers (" + link("docs/questions", "questions") + ")"],
    [c("review.r<n>.json") + ", " + c("review.json"), "each code review, and the latest one"],
    [c("diff.r<n>.patch"), "the whole diff each code review was given"],
    [c("gates/"), "the output of each gate, one " + c(".log") + " per gate and round"],
    [c("attachments/"), "copies of the files attached to the task"],
    [c("logs/"), "every CLI call, below"],
  ],
})}
${p("Each agent JSON carries the task id, round, timestamp, Git SHA and plan version.")}
${h3("call-logs", "The logs of each call")}
${p("Each CLI call writes files named after its step, round and attempt (" + c("<step>.a<attempt>.*") + ") in " + c("logs/") + ":")}
${ul([
  `${c(".prompt.md")}: the prompt as the agent got it (attached images are listed, never their bytes);`,
  `${c(".cmd.json")}: the command line;`,
  `${c(".events.jsonl")}: the CLI’s raw event stream; ${c(".stderr.txt")}: its error output;`,
  `${c(".output.json")} or ${c(".answer.md")}: the answer AgentDuo read;`,
  `${c(".answers.jsonl")}: your answers to Claude’s permission prompts; ${c(".attachments.json")}: the files the call got.`,
])}
${p("A step that failed with an error leaves " + c("logs/error-step<n>.txt") + ". Conversations keep the same call logs in their own folder.")}`,
    },
    {
      id: "crew-runs",
      title: "Team and research runs",
      html: `${table({
  caption: "Where team and research runs keep their files",
  head: ["Path", "What it holds"],
  rows: [
    [c("<runs>/teams/<id>/"), "a team run: its " + c("state.json") + ", the configuration and identities it started with, and its logs. " + link("docs/team", "Team mode")],
    [c("<runs>/research/<id>/"), "a research run: its " + c("state.json") + ", the configuration and identities it started with, its logs, your files, and the dossier as it stands (" + c("dossier/") + "). " + link("docs/research", "Research mode")],
    [c("research/<name>/") + " in the workspace", "a research run’s dossier, once you sign it (another name when that folder exists); its experiments and the paper of later phases go into the same folder"],
  ],
})}
${p("A team’s members work in worktrees of their own, and a team keeps its rules, in AgentDuo’s data folder, below: never in your workspace.")}`,
    },
    {
      id: "data-folder",
      title: "AgentDuo’s data folder",
      html: `${p("A few things live outside every workspace, in a data folder of AgentDuo’s own:")}
${table({
  caption: "Where the data folder is",
  head: ["System", "Folder"],
  rows: [
    ["macOS, Linux", c("$XDG_DATA_HOME/agentduo") + ", else " + c("~/.local/share/agentduo")],
    ["Windows", c("%LOCALAPPDATA%\\agentduo") + ", else " + c("%APPDATA%\\agentduo")],
  ],
})}
${table({
  caption: "What the data folder holds",
  head: ["Path", "What it is"],
  rows: [
    [c("repositories/<id>.git"), "the snapshots of a run in a folder with no Git repository, one repository per run (" + link("docs/workspace#internal-repository", "AgentDuo’s own repository") + "). They stay after the run: delete one once you no longer need that run."],
    [c("teams/<run id>/"), "the Git worktrees of a team run’s members"],
    [c("team-rules/<workspace>/<team>/RULES.md"), "a team’s rules, kept from run to run; AgentDuo only ever adds to them"],
    [c("codex-threads/") + ", " + c("claude-sessions/"), "the running usage total of each session that goes on, so a continued call counts only what it added"],
  ],
})}`,
    },
    {
      id: "attachments",
      title: "Attached files",
      html: `${ul([
  `AgentDuo copies each attached file, bytes unchanged, into ${c("conversations/<id>/attachments/")}, or into a run’s ${c("attachments/")} for a pipeline task, so ${c("/resume")} needs neither the original nor the chat.`,
  "The copies are never part of a snapshot or of the diff the verifier sees.",
  "A file waiting to be sent is dropped by " + c("/new") + " and when the chat closes; a sent one stays.",
])}
${p("More: " + link("docs/attachments", "attached files") + ".")}`,
    },
    {
      id: "doctor",
      title: "duo doctor",
      html: `${code("duo doctor", { lang: "sh", label: "Terminal" })}
${p("Checks your setup without calling a model:")}
${ul([
  "Node (22.12 or later), and Git: its version (team mode needs 2.38 or later), and where a pipeline’s snapshots would go, the workspace’s repository or AgentDuo’s own;",
  "the configuration files and the output schemas;",
  "each CLI: found, its version, and the protocol flags AgentDuo needs;",
  "permission notes, such as Codex as the builder relying on your Codex sandbox;",
  "each gate’s command, and whether the runs directory is ignored by Git.",
])}
${p("Run it after installing or upgrading Claude Code or Codex. The desktop app shows the same checks in Settings → Diagnostics.")}`,
    },
    {
      id: "desktop",
      title: "Desktop app diagnostics",
      html: `${ul([
  "<strong>Settings → Diagnostics</strong> shows the versions, the PATH the agents get and where each entry came from, both CLIs’ status, " + c("duo doctor") + "’s checks and the app’s recent log lines, including the updater’s.",
  "<strong>Export</strong> writes exactly what the preview shows. It leaves out credentials, prompts, attachments and the environment; your home folder is written as " + c("~") + ", and long tokens become " + c("[redacted]") + ".",
  "<strong>Settings → Data & storage</strong> (read only) shows where runs and conversations live and where the app keeps its own data.",
])}
${table({
  caption: "The desktop app’s own data (preferences, known projects, drafts, logs)",
  head: ["System", "Folder"],
  rows: [
    ["macOS", c("~/Library/Application Support/AgentDuo")],
    ["Windows", c("%APPDATA%\\AgentDuo")],
    ["Linux", c("~/.config/AgentDuo")],
  ],
})}`,
    },
  ],
  related: ["docs/pipeline", "docs/decisions-resume", "docs/workspace", "docs/attachments", "docs/permissions"],
});
