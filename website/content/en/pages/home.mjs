import { flowFigure } from "../../../lib/figures.mjs";

export const FLOW = {
  label: "The pipeline with its default agents: Claude Code builds, Codex verifies. The mode decides whether the verifier writes its own plan, checks the plan and reviews the code; either side can be given to the other CLI.",
  plan: { title: "Plan and check", back: "plans to merge, or changes requested: back to Plan" },
  build: { title: "Build and verify", back: "blocking findings: a fix round" },
  steps: [["Plan", "Claude Code"], ["Proposal", "Codex, deep mode"], ["Plan check", "Codex, by mode"], ["Implement", "Claude Code"], ["Verify", "your gates"], ["Review", "Codex, by mode"]],
  handoff: "the final plan: the builder implements it",
  done: "Required gates pass, no blocking finding, approved: done. You review and commit.",
  legend: ["Codex (verifier)", "Claude Code (builder)", "your commands (optional)"],
  motion: ["Pause the animation", "Play the animation"],
};

export default ({ c, link, btn, code, table }, d) => ({
  htmlTitle: "AgentDuo: Codex and Claude Code, checking each other's work",
  title: "Let Codex and Claude Code check each other’s work",
  description: "AgentDuo connects Codex and Claude Code: one plans and builds, the other checks the plan and reviews the code. Desktop app, terminal command and VS Code extension.",
  lead: `<div class="lead"><p>AgentDuo connects the two coding CLIs you already use. Claude Code plans the task and builds it; Codex checks the plan when the task calls for it and reviews the diff. You see every handoff and make the calls that need a person.</p></div>`,
  actions: `<div class="actions">${btn("download", d.release ? `Download AgentDuo ${d.release.version}` : "Download", true)}${btn("learn", "Get started")}</div>
<p class="hero-meta">A desktop app for macOS, Windows and Linux, the ${c("duo")} command for your terminal, and a VS Code extension. Free and open source; you bring your own Claude Code and Codex accounts.</p>`,
  visual: flowFigure(FLOW),
  sections: [
    {
      id: "why",
      title: "What two agents give you that one does not",
      html: `<ul class="benefits">
<li><strong>A plan before any code</strong>Claude Code writes goals, scope, steps, acceptance criteria and risks, and AgentDuo picks how deep to go from it. Codex checks a risky plan before a file changes, and on a large or risky task writes a plan of its own for Claude Code to merge.</li>
<li><strong>A second reader for the diff</strong>The verifier gets the real diff of your workspace between snapshots, not the builder’s summary of it, and reports findings by severity. Only a small task your tests can verify skips it, unless something calls for a review.</li>
<li><strong>Your checks, not the agents’ word</strong>Add your own commands as gates (${c("npm test")}, a linter). They run after each implementation round, and their results go to both agents and decide as much as the review does.</li>
<li><strong>You decide what a person should decide</strong>When the fix rounds run out, an agent blocks, or a critical finding appears, the run stops and asks you: resume, revise with a note, or abort.</li>
<li><strong>No new rules to trust</strong>AgentDuo passes only the flags its protocol needs. What each agent may do comes from its own CLI settings and your repository’s ${c("AGENTS.md")} or ${c("CLAUDE.md")}.</li>
<li><strong>Nothing is committed for you</strong>The changes stay in your working tree. Review them with ${c("git diff")} or the diff view, then commit them yourself.</li>
</ul>`,
    },
    {
      id: "how-they-work-together",
      title: "How the two agents work together",
      html: `<p class="band-lead">One agent builds, the other verifies. A pipeline run has two stages, and its mode (fast, balanced or deep, picked from the first plan) decides how much checking each one gets.</p>
<div class="split">
<div>
<p><strong>Plan and check.</strong> Claude Code (the builder) writes a plan, and AgentDuo picks the mode from it. When the plan names a risk area or the task is large, Codex (the verifier) checks the plan against the repository and approves it or requests changes; on a deep task Codex first writes a plan of its own, which Claude Code merges. Otherwise the plan goes straight to building. If no plan is approved within the mode’s plan versions (1 to 3 by default), the run asks you.</p>
</div>
<div>
<p><strong>Build and verify.</strong> Claude Code builds the final plan, in the session that planned it. Your gates run, if you configured any. Codex reviews the diff; Claude Code answers every blocking finding in one fix round, for up to the mode’s fix rounds (1 to 3 by default). If the fix loop stalls, the two switch sides once.</p>
</div>
</div>
<p>Each agent is a real CLI process with your settings, run by AgentDuo in your workspace. Which CLI plays which side is configurable: you can make Codex build and Claude Code verify. ${link("docs/concepts", "Read how AgentDuo works")}.</p>`,
    },
    {
      id: "team-and-research",
      title: "When a pair is not enough: a team or a research group",
      html: `<p class="band-lead">Beyond the pipeline, AgentDuo can hand a request to a whole crew of agents on both CLIs. You talk to one of them, and the decisions that need a person still come to you.</p>
<div class="split">
<div>
<p><strong>Team mode.</strong> ${c("/team <request>")} hands a request to a department of agents, and you talk only to its PM. The PM agrees a brief with you, a techlead plans the tasks, and the members work in parallel, each in a Git worktree of its own outside your folder: workers build, testers test, seniors review. Once you accept the result, the changed files are written into your folder, uncommitted. ${link("docs/team", "Read about team mode")}.</p>
</div>
<div>
<p><strong>Research mode.</strong> ${c("/research <question>")} hands a research question to a research team, and you talk only to its advisor. Scouts survey the literature, AgentDuo looks every source up itself, a critic on the other CLI checks every statement, and the ideas you pick are planned. Phase 1 ends with a dossier in your folder; experiments and a paper follow only when you say so. ${link("docs/research", "Read about research mode")}.</p>
</div>
</div>`,
    },
    {
      id: "interfaces",
      className: "band-wide",
      title: "Three ways to run it, one engine",
      html: `<p class="band-lead">The desktop app, the terminal command and the VS Code extension run the same engine, read the same configuration files and keep runs in the same folder, so a run stopped in one can be resumed in another.</p>
<div class="interfaces">
<div class="interface"><h3>Desktop app</h3><p>A window with your projects and conversations, the three-way chat, an inspector for the plan, the diff and the checks, and Settings. Chat without opening a folder; open a project when you want to work on code.</p><p class="needs">Needs Claude Code and Codex installed and signed in. No Node installation of its own.</p><p>${link("learn/desktop", "Start with the desktop app")}</p></div>
<div class="interface"><h3>Terminal: ${c("duo")}</h3><p>The chat in your terminal with a live view of both agents, plus commands for scripts and CI: ${c('duo "<task>"')}, ${c("duo resume")}, ${c("duo status")}.</p><p class="needs">Needs Node.js 22.12 or later: ${c("npm i -g agentduo")}.</p><p>${link("learn/cli", "Start in the terminal")}</p></div>
<div class="interface"><h3>VS Code extension</h3><p>Each conversation in an editor tab, decisions and permission prompts above the composer, and the run’s changes in VS Code’s diff editor.</p><p class="needs">Needs VS Code 1.95 or later and Node.js 22.12 or later.</p><p>${link("learn/vscode", "Start in VS Code")}</p></div>
</div>`,
    },
    {
      id: "example",
      className: "band-wide",
      title: "What a session looks like",
      html: `<p class="band-lead">Ask either agent a question, let both discuss it, then hand the task to the pipeline. This is the terminal chat; the desktop app and the extension show the same conversation.</p>
<div class="split">
<div>
${code(`› /claude What would it take to add refresh tokens here?
  … Claude Code answers, with the whole conversation in context …
› Is that plan safe for the existing sessions?
  … Codex answers, with Claude's answer in its context …
› /discuss Should refresh tokens rotate on every use?
  … one answers, the other reviews until they agree; Codex sums up …
› /pipeline Add refresh tokens as discussed
  … Claude plans and implements, Codex checks the plan and reviews …`, { label: "duo" })}
</div>
<div>
${code(`● PLAN r1  Claude (builder · plan)               52s · Claude 41k tok ($0.21)
  └ Claude → Codex  Plan v1 "Add refresh tokens" · 6 steps · risk areas: security
● PLAN_PROPOSAL r1  Codex (verifier · own plan)  47s · Codex 31k tok
  └ Codex → Claude  The verifier's plan "Refresh tokens" · 5 steps
 PLAN ● › PROPOSAL ✓ › PLAN CHECK › IMPLEMENT › VERIFY › REVIEW    deep · plan 1/3 · fix 0/3`, { label: "The live view of a run (shortened)" })}
<p>Messages go to the agent named under the input. ${c("/claude")} and ${c("/codex")} pick who answers, ${c("/discuss")} has both work out one answer, and ${c("/pipeline")} runs the full workflow. ${link("docs/conversations", "Learn the chat")}.</p>
</div>
</div>`,
    },
    {
      id: "before-you-start",
      title: "Before you start",
      html: `${table({
        caption: "What AgentDuo needs",
        head: ["You need", "Why"],
        rows: [
          ["Claude Code CLI, signed in", "Claude Code is one of the two agents. AgentDuo runs your installed CLI with your account."],
          ["Codex CLI, signed in", "Codex is the other agent, also run as your installed CLI with your account."],
          ["A Claude and an OpenAI plan or API access", "AgentDuo includes no subscription and no API credit. Each agent’s usage counts against your own plan or key."],
          ["Git, for the pipeline and teams", "A pipeline run snapshots and diffs your files with Git: in your repository, or, in a folder without one, in a repository of AgentDuo’s own, so no " + c("git init") + " is needed. Team mode needs Git 2.38 or later. Chat and discussions need no Git."],
          ["Node.js 22.12 or later, for the terminal and VS Code", "The desktop app brings its own runtime for the engine; the npm package and the extension use your Node."],
        ],
      })}
<div class="actions">${btn("learn/prerequisites", "Check what you need", true)}${btn("download", "See all downloads")}</div>`,
    },
  ],
});
