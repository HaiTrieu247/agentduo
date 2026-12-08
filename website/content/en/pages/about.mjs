export default ({ c, link, ext, table, p }, d) => ({
  title: "About AgentDuo",
  description: "Why AgentDuo exists, how it relays work between Codex and Claude Code, the default side of each agent, team and research modes, how its three interfaces relate, and its license.",
  lead: p("AgentDuo is a channel between two coding agents. It runs Codex and Claude Code as they are installed on your machine, passes each one’s structured output to the other, and shows you what both are doing."),
  sections: [
    {
      id: "goal",
      title: "The goal",
      html: `${p("A single coding agent plans, writes and judges its own work. AgentDuo splits those jobs between two agents from different vendors, so that a risky plan is checked before it is built and the diff is read by an agent that did not write it.")}
${p("It does this without adding a layer of its own rules. Permissions, sandboxes and conventions stay where you already keep them: in each CLI’s configuration and in your repository’s " + c("AGENTS.md") + " or " + c("CLAUDE.md") + ". AgentDuo reports what the agents did, warns about unexpected changes, and leaves decisions and commits to you.")}`,
    },
    {
      id: "how-it-works",
      title: "How it works",
      html: `${p("AgentDuo starts each agent as a subprocess: " + c("codex exec") + " for Codex and " + c("claude -p") + " for Claude Code, in the workspace folder. It passes the flags its protocol needs (streaming JSON output, the output schema for the step, the prompt on standard input) plus the arguments you configure, and reads the agent’s event stream to show tools and messages as they happen.")}
${p("In a pipeline run, every step answers with JSON that must match a schema: a plan, a check of the plan, an implementation report, a review. AgentDuo validates it, saves it under the run’s folder, and hands it to the next step. Between implementation rounds it snapshots your working tree with Git (in your repository, or in a repository of its own outside a folder that has none), so the verifier sees the exact diff of that round.")}
${p("In a conversation there is no schema: you talk with both agents, each sees the conversation so far, and " + c("/pipeline") + " hands a task from the conversation to the workflow. " + link("docs/concepts", "How AgentDuo works") + " goes through the details.")}`,
    },
    {
      id: "roles",
      title: "Default sides",
      html: `${table({
        caption: "Who does what by default",
        head: ["Side", "Default agent", "What it does"],
        rows: [
          ["Builder", "Claude Code", "Writes the plan: goals, scope, steps, acceptance criteria, risks and the risk areas it touches. Implements it in the same session, revises it when the verifier asks, and fixes the verifier’s findings round by round."],
          ["Verifier", "Codex", "Checks the plan against the repository when the mode asks for it, and on a deep task first writes a plan of its own for the builder to merge. Reviews the diff between snapshots with the gate results, and approves or reports findings by severity. It never reviews its own work."],
        ],
      })}
${p("Each side can be given to either CLI with " + c("agents.builder") + " and " + c("agents.verifier") + ". When a fix loop stalls, the two switch sides once for the rest of the run. In " + c("/discuss") + ", Codex always writes the final synthesis. " + link("docs/pipeline#roles", "The builder and the verifier") + ".")}`,
    },
    {
      id: "team-and-research",
      title: "Teams and research",
      html: `${p("The same idea, one agent’s work checked by another, scales to a crew. Two modes run beside the pipeline and change nothing in it:")}
${table({
  caption: "The crews",
  head: ["Mode", "You talk to", "What it does"],
  rows: [
    [link("docs/team", "Team") + " (" + c("/team") + ")", "the PM", "A techlead plans the request as tasks; workers build them and testers test them, each in a Git worktree of its own outside your folder; seniors review. The result is written into your folder only once you accept it, uncommitted and with a backup. The team keeps a " + c("RULES.md") + " of what it learned, which its next runs read."],
    [link("docs/research", "Research") + " (" + c("/research") + ")", "the advisor", "Scouts survey the literature; AgentDuo looks every source up itself and keeps ledgers of sources and statements; critics on the other CLI check them. Phase 1 ends with a dossier you sign. Experiments (phase 2) and a paper on their results (phase 3), reviewed as a conference would when you name a venue, each start only when you say so."],
  ],
})}
${p("Each member is a call of Claude Code or Codex like any other, with the model and effort of its level. Who plays which role is set in the configuration (" + c("team:") + ", " + c("research:") + "), or in the desktop app’s Settings → Team and Settings → Configuration → Research.")}`,
    },
    {
      id: "interfaces",
      title: "Three interfaces, one engine",
      html: `${table({
        caption: "The three interfaces",
        head: ["Interface", "What it is", "Engine runs on"],
        rows: [
          ["Desktop app (AgentDuo)", "An Electron app for macOS, Windows and Linux: projects and conversations in a sidebar, the chat, an inspector, Settings.", "The Node.js inside Electron; no Node installation needed"],
          [c("duo") + " / " + c("agentduo"), "The npm package: the terminal chat with a live view, and commands for scripts and CI.", "Your Node.js 22.12 or later"],
          ["VS Code extension", "The chat as editor tabs, with an Account &amp; Usage view and VS Code’s diff editor.", "Your Node.js 22.12 or later (VS Code’s own Node is not used)"],
        ],
      })}
${p("All three read the same configuration (" + c("~/.config/agentduo/config.yaml") + " and the workspace’s " + c(".agentduo/config.yaml") + ") and keep runs and conversations in the same runs folder, guarded by the same lock, which a window holds only while its work runs. A run or a conversation started in the terminal can go on in the desktop app or VS Code, and the other way round. " + link("docs/workspace", "Workspace and windows") + ".")}`,
    },
    {
      id: "what-it-is-not",
      title: "What AgentDuo does not do",
      html: `<ul>
<li>It does not include Claude Code, Codex, a subscription or API credit. You install both CLIs and sign in with your own accounts.</li>
<li>It does not grant permissions. Claude Code and Codex decide what they may do from their own settings; AgentDuo only relays Claude’s permission prompts to you when someone can answer them.</li>
<li>It does not commit, push or deploy. Your changes stay in the working tree.</li>
<li>It sends nothing to a server of its own. The agents talk to their providers as they always do; the website you are reading has no analytics. AgentDuo itself goes on the network only to look up a research run’s sources (arXiv, Crossref and doi.org, sending only an identifier or a title; OpenAlex only with your key), and, in the desktop app, to check GitHub for updates and npm for the CLIs’ latest versions.</li>
</ul>`,
    },
    {
      id: "source-and-license",
      title: "Source code and license",
      html: `${p("AgentDuo is open source under the " + ext(d.site.links.license, "MIT license") + ". The source of all three interfaces is in one repository: " + ext(d.site.links.github, "github.com/HaiTrieu247/agentduo") + ". Report problems in its " + ext(d.site.links.issues, "issue tracker") + "; " + link("docs/contributing", "Build and contribute") + " explains how to build from source and send a change.")}
${p("AgentDuo is an independent project and is not affiliated with Anthropic or OpenAI. Claude Code and Codex are their products and trademarks.")}`,
    },
  ],
  related: ["docs/concepts", "docs/team", "docs/research", "download", "releases", "docs/contributing"],
  next: p(link("learn", "Learn AgentDuo") + ": install it and run your first task, one step at a time."),
});
