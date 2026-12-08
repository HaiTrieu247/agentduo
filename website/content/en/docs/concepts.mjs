import { flowFigure } from "../../../lib/figures.mjs";
import { FLOW } from "../pages/home.mjs";

export default ({ c, link, p, ul, table, h3 }) => ({
  title: "How AgentDuo works",
  description: "The ideas behind AgentDuo: two agents run as CLIs, builder and verifier, the workspace, conversations and runs, snapshots, questions from the agents, team and research modes, and why it enforces nothing.",
  lead: p("AgentDuo is a relay. It starts Codex and Claude Code as processes in your workspace, gives each the right prompt for its role, checks what comes back, and passes it on. These are the pieces it works with."),
  sections: [
    {
      id: "agents",
      title: "Two agents, run as CLIs",
      html: `${p("Each agent is the CLI you installed: " + c("codex") + " (run as " + c("codex exec") + ") and " + c("claude") + " (run as " + c("claude -p") + "). AgentDuo does not talk to a model API itself, holds no credentials, and adds nothing to the agents’ own tools.")}
${p("For each call AgentDuo passes only the flags its protocol needs: streaming JSON events, the output schema of the step (" + c("--output-schema") + " for Codex, " + c("--json-schema") + " for Claude), and the prompt on standard input. Your configured " + c("args") + " and " + c("role_args") + " come along. Everything else (model defaults, permissions, sandboxes, MCP servers) is each CLI’s own configuration.")}`,
    },
    {
      id: "roles",
      title: "The builder and the verifier",
      html: `${table({
        caption: "The two sides of a pipeline run",
        head: ["Side", "Config key", "Default", "Steps", "Answers with"],
        rows: [
          ["Builder", c("agents.builder"), "Claude Code", "plans (" + c("planner") + ") and implements (" + c("implementer") + "), in one session", "a plan; an implementation report: completed or blocked"],
          ["Verifier", c("agents.verifier"), "Codex", "checks the plan (" + c("plan_reviewer") + ", also its own plan in deep mode) and reviews the code (" + c("code_reviewer") + "), in a session of its own", "a check of the plan, or a review: approved, or issues and findings by severity"],
        ],
      })}
${p("How much of this a run does depends on its " + link("docs/pipeline#modes", "mode") + ": a small task the gates can verify may need no plan check and no review, a large or risky one gets both, and a plan of the verifier’s own. If a fix loop stalls, the builder and the verifier switch sides once.")}
${p("Each answer is JSON that must match a strict schema (the repository’s " + c("packages/engine/schemas/") + " folder). An answer that does not match is corrected in the same session, told only what to fix, up to " + c("limits.max_retries") + " more attempts (1 by default). A call that times out or goes silent goes on in the same session, and a usage limit is never retried: the run stops and asks you.")}`,
    },
    {
      id: "workspace",
      title: "The workspace",
      html: `${p("The workspace is the folder AgentDuo runs in: the folder you started " + c("duo") + " in (or " + c("--dir") + "), the project you opened in the desktop app, or the VS Code folder. With no folder, the desktop app and the extension use your home folder.")}
${ul([
  "Both agents run there.",
  `${c(".agentduo/")} lives there: the project configuration and, by default, the runs folder.`,
  "Only changes inside it go to the verifier. A change elsewhere in the same repository produces a warning, with its path relative to the workspace.",
])}
${p("The terminal, VS Code and the desktop app can be open on one workspace at once. Each takes it only while its work runs, so they take turns: a message sent while another window works comes back to your composer. " + link("docs/workspace", "Workspace and windows") + ".")}`,
    },
    {
      id: "conversation-and-run",
      title: "Conversations and pipeline runs",
      html: `${p("There are two kinds of work, and they are kept apart:")}
${table({
  caption: "Conversation and run compared",
  head: ["", "Conversation", "Pipeline run"],
  rows: [
    ["Started by", "a message, a question to an agent, " + c("/discuss"), c("/pipeline <task>") + " or " + c('duo "<task>"')],
    ["Answers", "plain text, shown whole", "JSON per step, validated"],
    ["Needs Git", "no", "Git installed, to snapshot and diff the workspace; no repository needed"],
    ["Saved in", c("<runs>/conversations/<id>/"), c("<runs>/<run-id>/")],
    ["Stopped with Esc", "the answer ends; nothing of it is kept", "the step ends; the run can be resumed"],
  ],
})}
${p("A pipeline run started from a conversation is told what was said before the task, and what the conversation’s earlier pipeline tasks did. " + link("docs/conversations", "Conversations") + " and " + link("docs/pipeline", "The pipeline") + " go into each.")}
${h3("run-conversation", "A run belongs to its conversation")}
${p("A pipeline run, like a team run, belongs to the conversation that started it. " + c("/resume") + " in that conversation continues it, and never another conversation’s run: that one goes on in its own conversation, or anywhere with " + c("/resume <run id>") + ". The desktop app’s <em>Resumable runs</em> open a run’s own conversation and resume it there. From the shell, " + c("duo resume") + " continues the workspace’s latest run, or the one you name.")}`,
    },
    {
      id: "flow",
      title: "The pipeline at a glance",
      html: `${flowFigure(FLOW, "concepts-flow")}
${p("A run reaches " + c("DONE") + " when every required gate passes, no blocking finding is left, and the verifier approves (or, in a fast run that needs no review, the gates do). When a limit is reached, an agent fails or blocks, or a critical finding appears, it stops in " + c("HUMAN_REVIEW") + " and asks you. " + link("docs/decisions-resume", "Decisions, stop and resume") + ".")}`,
    },
    {
      id: "snapshots",
      title: "Snapshots and the diff",
      html: `${p("Before the first implementation round, AgentDuo records the state of the workspace as a Git snapshot, and records another after each round. Snapshots are commit objects kept under " + c("refs/agentduo/<run-id>/") + "; they use a temporary index, so your branch, your index and your staged changes are left alone. The verifier gets the diff between the baseline and the latest snapshot, up to " + c("limits.max_diff_chars") + " characters. Changes you made before the run are part of the baseline, so they are not in the diff.")}
${p("Run data, attachments and " + c(".claude/settings.local.json") + " are excluded from every snapshot. Nothing is ever committed to your branch or pushed.")}
${h3("no-repository", "In a folder without a repository")}
${p("A folder with no Git repository needs no " + c("git init") + ". The run keeps its snapshots in a bare repository of AgentDuo’s own, made for that run under its data folder: " + c("~/.local/share/agentduo/repositories/") + " (or " + c("$XDG_DATA_HOME/agentduo/repositories/") + ") on macOS and Linux, " + c("%LOCALAPPDATA%\\agentduo\\repositories\\") + " on Windows. Nothing is created in your folder. The snapshot takes every file as " + c("git add") + " would, following your " + c(".gitignore") + " files; a nested repository’s files count as plain files. The run records that repository and reads it on every resume, also after a later " + c("git init") + ".")}
${p("A pipeline does not run in your home folder itself, nor in a folder that contains AgentDuo’s data folder, nor without " + c("git") + " installed. " + link("docs/workspace", "Workspace and windows") + " has the details.")}`,
    },
    {
      id: "questions",
      title: "Questions from the agents",
      html: `${p("When something only you know would change the scope or the result, an agent asks you before it goes on. It looks in the repository first and asks only what the repository cannot tell.")}
${ul([
  "Claude asks inside any turn with its own question tool. You get a form: each question with its options and their descriptions, one choice or several, and a field for your own words.",
  "The builder may end a planning turn with questions instead of a plan. AgentDuo asks you, then runs the planning step again with your answers.",
  "Codex cannot ask in the middle of a turn: in the chat it asks in plain text, and you answer in your next message.",
])}
${p("An answer is information. It never widens the task, waives a gate or a review, or raises a limit. When nobody can answer (in CI), a pipeline run stops with " + c("clarification_required") + ", and " + c("duo resume --answers <file>") + " answers it. " + c("clarification.enabled") + " turns the questions off. " + link("docs/questions", "Questions from the agents") + ".")}`,
    },
    {
      id: "team",
      title: "Team mode",
      html: `${p(c("/team <request>") + " (or " + c('duo team "<request>"') + ") hands a request to a department of agents. It runs beside the pipeline and changes nothing in it.")}
${ul([
  "<strong>You talk to the PM only.</strong> The PM asks until your goal, scope and acceptance criteria are clear, and writes a brief for you to approve. Every wait for you (its questions, the brief, the plan, the result) comes to you as a request in the chat. Members never ask you: their questions go to the techlead.",
  "<strong>A techlead plans</strong> the work as tasks, each with an assignee, testers, the files it touches and the criteria it serves.",
  "<strong>Members work in worktrees.</strong> Each works in a Git worktree of its own under AgentDuo’s data folder. AgentDuo merges their work, and writes your folder only once you accept the result: the changed files, nothing committed, with a backup that " + c("/team undo") + " restores.",
  "<strong>The team learns.</strong> It keeps a " + c("RULES.md") + " outside every run: the PM adds a rule after an incident the team settled, and every member works by it.",
])}
${p("Team runs live in " + c("<runs>/teams/<id>/") + " and need Git 2.38 or later. " + link("docs/team", "Team mode") + ".")}`,
    },
    {
      id: "research",
      title: "Research mode",
      html: `${p(c("/research <question>") + " (or " + c('duo research "<question>"') + ") hands a research question to a research team. It too runs beside the pipeline.")}
${ul([
  "<strong>You talk to the advisor only.</strong> It agrees a brief with you: the question, the scope, what counts as evidence and the comparisons an answer needs.",
  "<strong>Ledgers.</strong> Scouts survey the literature with a search. AgentDuo looks every source up itself (arXiv, Crossref, doi.org) and records sources and statements in two ledgers, with ids such as " + c("S12") + " and " + c("C31") + ". A critic on the other CLI checks every statement.",
  "<strong>A dossier.</strong> Ideas are proposed, ranked and chosen by you, then planned and frozen. Phase 1 ends with a dossier you sign, written into " + c("research/<slug>/") + " in your folder, and a " + c("REPORT.md") + " of the whole run.",
  "<strong>Phases behind gates.</strong> Experiments (phase 2) and a paper (phase 3) start only when you answer <em>Next phase</em>. An optional autopilot can drive them, also on a server over SSH.",
])}
${p("Research runs live in " + c("<runs>/research/<id>/") + " and need no Git repository. " + link("docs/research", "Research mode") + ", " + link("docs/research-experiments", "Experiments") + ", " + link("docs/research-paper", "The paper and its review") + " and " + link("docs/research-autopilot", "Research autopilot") + ".")}`,
    },
    {
      id: "no-rules",
      title: "AgentDuo enforces nothing",
      html: `${p("AgentDuo has no permission system of its own and blocks nothing. What an agent may do is decided by its CLI’s settings; what it should do, by your prompt and your repository’s " + c("AGENTS.md") + " or " + c("CLAUDE.md") + ".")}
${p("What AgentDuo does is report. Files changed while an agent plans, checks the plan or reviews, and files changed outside the workspace, produce a " + c("warning") + " on screen and in the run’s report; tool calls Claude was denied are listed. " + link("docs/permissions", "Permissions") + ".")}`,
    },
  ],
  related: ["docs/pipeline", "docs/conversations", "docs/questions", "docs/workspace", "docs/team", "docs/research", "docs/permissions"],
});
