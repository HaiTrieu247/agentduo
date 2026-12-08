export default ({ c, link, code, ex, p, ul, table, steps, note, h3 }) => ({
  title: "The pipeline",
  description: "Every step of an AgentDuo pipeline run: the builder and the verifier, the modes, planning and the plan check, implementation and fix rounds, command gates, code review, DONE and warnings.",
  lead: p("A pipeline run takes one task through plan → plan check → implement → verify → review. The builder plans and implements; the verifier checks the plan when the mode asks for it and reviews the code, until the run is done or it asks you."),
  sections: [
    {
      id: "start",
      title: "Starting a run",
      html: `${table({
  caption: "Ways to start a pipeline run",
  head: ["Where", "How"],
  rows: [
    ["Chat (any interface)", c("/pipeline <task>") + " or " + c("/pipeline --mode deep <task>") + ", or <em>Pipeline</em> in the recipient menu of the desktop app and VS Code"],
    ["Terminal, one run then exit", c('duo "<task>"') + ", " + c('duo run "<task>"') + ", " + c("duo --task-file task.md") + "; " + c("--mode auto|fast|balanced|deep") + " picks the mode"],
  ],
})}
${ul([
  `The ${c("git")} command must be installed and the CLIs of both sides found; the configuration is checked before anything starts. The workspace needs no Git repository: in a folder with none, the run keeps its snapshots in AgentDuo’s own (${link("docs/workspace#no-repository", "folders without a Git repository")}).`,
  `A workspace runs one piece of work at a time, across every window: the lock in its runs folder is held while the run goes and while it waits for you (${link("docs/workspace#windows", "several windows")}).`,
  `The run gets an id such as ${c("20261031-101500-add-refresh-tokens")} and a folder of its own: ${link("docs/data-diagnostics#run-files", "run files")}.`,
])}`,
    },
    {
      id: "roles",
      title: "The builder and the verifier",
      html: `${p("Two agents share the work by function. The <strong>builder</strong> plans the task and implements it, in one session: the implementation starts from the plan it wrote and is told only what is new. The <strong>verifier</strong> checks the plan and reviews the code, in a session of its own; it never reviews its own work.")}
${table({
  caption: "The steps and who does them",
  head: ["Step", "Done by", "Default agent", "Runs"],
  rows: [
    [c("PLAN"), "the builder (step " + c("planner") + ")", "Claude Code", "always"],
    [c("PLAN_PROPOSAL"), "the verifier, with a plan of its own (as the " + c("plan_reviewer") + " step)", "Codex", "in deep mode"],
    [c("PLAN_REVIEW"), "the verifier: the plan check (" + c("plan_reviewer") + ")", "Codex", "as the mode says"],
    [c("IMPLEMENT"), "the builder (" + c("implementer") + ")", "Claude Code", "always"],
    [c("VERIFY"), "your gates", "AgentDuo runs the commands", "after each implementation round"],
    [c("CODE_REVIEW"), "the verifier (" + c("code_reviewer") + ")", "Codex", "as the mode says"],
  ],
})}
${p("Choose the CLI of each side with " + c("agents.builder") + " and " + c("agents.verifier") + ". Each step keeps its own flags, model and effort on each CLI (" + c("role_args") + ", " + c("role_models") + ", " + c("role_efforts") + ", keyed by step):")}
${ex("config/codex-builder.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "modes",
      title: "Modes: how deep a run goes",
      html: `${p(c("pipeline.mode") + " (or " + c("--mode") + ") sets how much planning and review a run spends: " + c("auto") + " (the default), " + c("fast") + ", " + c("balanced") + " or " + c("deep") + ".")}
${table({
  caption: "What each mode does",
  head: ["", c("fast"), c("balanced"), c("deep")],
  rows: [
    ["The verifier’s own plan, merged by the builder", "no", "no", "yes, before any check"],
    ["Plan check", "never", "when the plan names a risk area", "always"],
    ["Code review", "only when needed", "once the gates pass", "always, also on failing gates"],
    ["Stops for your approval of the plan (" + c("plan_approval: deep") + ")", "no", "no", "yes, before any code"],
    ["Effort, where you set none", "plan low, the rest medium", "plan check high, the rest medium", "high"],
    ["Plan versions / fix rounds (defaults)", "1 / 1", "2 / 2", "3 / 3"],
  ],
})}
${ul([
  `“Only when needed” means: the plan names a risk area, no required gate verifies the code, or the code took more than one implementation round (a round that fixed failing gates, a fix round, or a new plan after implementation began). A plan that names ${c("security")} or ${c("data")} is reviewed in every mode.`,
  "A mode never changes what decides DONE. Every mode keeps the scope and its acceptance criteria, the baseline and the consistency check, the required gates and the final verification, the breakers that stop a loop going nowhere, the run’s budget, and your decisions.",
])}
${h3("auto", "auto: picked from the first plan")}
${p("The builder’s plan names the risk areas it touches. With " + c("auto") + ", AgentDuo reads the first plan:")}
${ul([
  `<strong>deep</strong>: a risk area of ${c("security")}, ${c("data")}, ${c("migration")}, ${c("irreversible")}, ${c("public_api")} or ${c("architecture")}, or more than 15 steps, or more than 30 files;`,
  `<strong>fast</strong>: at most 6 steps and 8 files, no risk area, and a required gate that verifies the code (with ${c("quality_gates.require_tests_pass")} on);`,
  "<strong>balanced</strong>: everything else.",
])}
${p("Until that plan, an auto run plans with balanced’s effort.")}
${h3("mode-rises", "A mode only goes up")}
${ul([
  `${c("plan")}: in an auto run, a later version of the plan that calls for more;`,
  `${c("unplanned_files")}: in a fast run, the implementation changed 3 or more files that no step of the plan names;`,
  `${c("critical_finding")}: a review reported a critical finding.`,
])}
${p("Going up keeps everything the run did and raises its limits to the new mode’s, the more generous of the two. Nothing lowers a mode, and a mode you chose still goes up on " + c("unplanned_files") + " and " + c("critical_finding") + ". Each rise is in the timeline, the report and " + c("duo status") + ".")}
${ex("config/modes.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "planning",
      title: "Planning and the plan check",
      html: `${steps([
  ["PLAN", p("The builder writes a plan with goals, scope, steps and their files, acceptance criteria, risks and risk areas (" + c("plan.v1.md") + "). With " + c("auto") + ", the mode is chosen from it.")],
  ["PLAN_PROPOSAL", p("In deep mode, the verifier writes a plan of its own without seeing the builder’s (" + c("proposal.md") + "). The builder merges the two into its next version.")],
  ["PLAN_REVIEW", p("When the mode asks for it, the verifier checks the plan against the repository and lists issues by severity. It approves only when no issue is blocking; an approval that still lists a blocking issue counts as changes requested, with a warning. Changes requested go back to the builder for a new version.")],
])}
${p("The verifier’s approval makes the plan final (" + c("plan.final.md") + "). In fast, or in balanced when the plan names no risk area, the builder’s plan is final as written. There is no separate sign-off. A plan nobody checks still goes through the consistency check: a contradiction with a required gate stops the run with " + c("requirements_conflict") + " before any code.")}
${p("The mode bounds the plan versions (" + c("pipeline.modes.<mode>.plan_versions") + "). Without an approved plan by then, the run stops with " + c("max_planning_rounds") + " and asks you: resume implements the latest plan, recorded as accepted by you. With " + c("pipeline.plan_approval") + " (" + c("deep") + " by default: deep runs only; or " + c("always") + ", " + c("never") + "), the run also stops with " + c("plan_ready") + " once the plan is final, so you approve it before any code.")}`,
    },
    {
      id: "implementation",
      title: "Implementation and fix rounds",
      html: `${ul([
  "Before the first round AgentDuo snapshots the workspace as the baseline; after each round it snapshots it again.",
  `The builder implements the final plan in the session it planned in (round 1), or answers every blocking finding in one turn (a fix round), and reports ${c("completed")} or ${c("blocked")} with a reason. ${c("blocked")} stops the run with ${c("implementer_blocked")}.`,
  "A builder that does not answer every open finding gets a warning in the report.",
  `Each review that blocks starts a fix round, up to the mode’s ${c("fix_rounds")} (${c("pipeline.modes.<mode>.fix_rounds")}). Then the run stops with ${c("fix_rounds")}: not done, and nothing waived. Resume allows as many fix rounds again; revise plans anew.`,
])}
${h3("switch", "When a fix loop stalls")}
${p("The first time a review blocks on the same findings as the review before it, while fix rounds remain, the builder and the verifier switch sides for the rest of the run. The new builder goes on in the session it reviewed in, so it knows the findings and the code; the new verifier starts a fresh session, so it does not review its own work. Each step’s effort, where you set none, goes up one level (never above high). The switch happens once per run: a stall after it stops the run with " + c("review_stalled") + ". From then on the verifier’s CLI implements, so it needs write access too (" + link("docs/permissions#unattended", "unattended runs") + ").")}`,
    },
    {
      id: "gates",
      title: "Command gates (VERIFY)",
      html: `${p("Gates are commands of yours that AgentDuo runs itself after each implementation round, in the workspace, through the shell. They are optional; without any, the run goes from IMPLEMENT straight to CODE_REVIEW.")}
${ex("config/gates.yaml", { label: ".agentduo/config.yaml" })}
${ul([
  `A gate passes when its command exits with 0. ${c("required")} is true unless you set it to false; an optional gate is only reported.`,
  `Each gate has ${c("timeout_sec")}, or ${c("limits.gate_timeout_sec")} (900 seconds). Its output is logged in the run’s ${c("gates/")} folder, and its last ${c("limits.max_gate_output_chars")} characters (6,000) go to the agents.`,
  `When a required gate fails, the work goes back to the builder for another round, without a review (unless the mode is deep or ${c("quality_gates.review_on_gate_failure")} is true). These rounds are not fix rounds: after ${c("limits.max_consecutive_gate_failures")} failing rounds in a row (3), the run stops with ${c("gates_failing")}.`,
  "If a gate changes files in the working tree, AgentDuo warns and snapshots again, so the verifier sees the tree as the gates left it.",
  `${c("duo init")} suggests gates it detects (package.json scripts, pytest, go test, cargo test, a Makefile test target), commented out.`,
])}
${note(p("Gates are not the same as " + c("quality_gates") + ": " + c("gates") + " are commands that run; " + c("quality_gates") + " is the review policy below, which runs nothing."))}`,
    },
    {
      id: "review",
      title: "Code review",
      html: `${p("When the mode asks for a review, the verifier gets the final plan, the diff from the baseline to the latest snapshot (up to " + c("limits.max_diff_chars") + ", 120,000 characters; longer diffs are cut and it is told so), the diff stat, the gate results, the open findings and the builder’s report. It must name the snapshot it reviewed.")}
${p("It answers with findings, each with a severity (" + c("critical") + ", " + c("high") + ", " + c("medium") + ", " + c("low") + "), and approves or not. A run is " + c("DONE") + " when all of these hold:")}
${ul([
  `the verifier approves (or ${c("quality_gates.require_codex_approval")} is false); a fast run that needs no review is approved by its passing gates;`,
  `no finding has a blocking severity (${c("quality_gates.blocking_severities")}, by default critical and high);`,
  `every required gate passed, if you have gates (and ${c("quality_gates.require_tests_pass")} is true).`,
])}
${p("Otherwise every blocking finding goes to the builder in one fix round. A critical finding raises the mode, and while " + c("quality_gates.stop_on_critical_issue") + " is true it stops the run with " + c("critical_finding") + " first. An approval that still lists blocking findings counts as changes requested, with a warning.")}`,
    },
    {
      id: "review-policy",
      title: "The review policy (quality_gates)",
      html: `${table({
  caption: "quality_gates keys",
  head: ["Key", "Default", "Effect"],
  rows: [
    [c("require_tests_pass"), c("true"), "A failing required gate keeps the run from DONE and sends the work back."],
    [c("require_codex_approval"), c("true"), "The verifier must approve. The name is historical: it applies to whichever agent verifies."],
    [c("stop_on_critical_issue"), c("true"), "A critical finding stops the run and asks you."],
    [c("blocking_severities"), c("[critical, high]"), "Findings and issues of these severities block approval."],
    [c("review_on_gate_failure"), c("false"), "Review a round even though a required gate failed, in every mode (deep always does)."],
  ],
})}
${ex("config/review-policy.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "budget",
      title: "The run’s budget",
      html: `${p("Round limits bound each loop; a budget bounds a whole pipeline run, across all its steps, rounds and retries. Each limit is off unless you set it.")}
${code(`limits:
  max_run_tokens: 2000000      # tokens of every agent call
  max_run_cost_usd: 10         # the cost the CLIs report
  max_run_agent_calls: 40      # agent CLI calls, retries included
  max_run_minutes: 90          # time spent working, not waiting for you`, { lang: "yaml", label: ".agentduo/config.yaml" })}
${table({
  caption: "The four limits and how exactly each holds",
  head: ["Key", "Counts", "How exactly it holds"],
  rows: [
    [c("max_run_agent_calls"), "every agent CLI process started: retries and fallbacks included", "Exact: no call starts past it."],
    [c("max_run_minutes"), "the steps’ working time (agent calls and gates), not the time a decision, question or permission prompt waits for you", "No step or call starts past it; one already running finishes (at most " + c("limits.agent_timeout_sec") + " later)."],
    [c("max_run_tokens"), "the tokens every call reports, failed and stopped attempts included", "Tokens are known only when a call ends, so the call that crosses the limit finishes past it."],
    [c("max_run_cost_usd"), "the cost the CLIs report", "Each Claude call is capped by Claude itself at what the run has left, so it stops close to the limit. Codex reports no cost: see below."],
  ],
})}
${ul([
  "The budget is checked before every step and before every attempt of an agent call. A call that fails once the budget is reached stops the run on the budget, not as an agent error.",
  `The screen shows it at each step (${c("budget 1.2M/2M tok · 31/40 calls")}), as do ${c("duo status")} and the report. A warning comes once a limit is 80% used.`,
  `In the desktop app, Settings → Configuration → Rounds & limits has them in the <em>Budget per pipeline run</em> card; empty means no limit. They apply to the runs started after a change. A run keeps the budget it started with; a run started without one takes one from the configuration it next runs with (${c("duo resume --reload-config")}).`,
  `The chat and ${c("/discuss")} have no budget: they are one question at a time.`,
])}
${h3("cost", "Cost: Codex reports none")}
${p("Cost is what the CLIs report. Claude Code reports a cost for each call; Codex reports none, and its cost is never counted as zero. The run counts its calls as unpriced, and shows the cost as a lower bound: " + c("$1.20+/$10.00 (3 calls unpriced)") + ". Bound Codex with tokens or calls. Each Claude call gets " + c("--max-budget-usd") + " at what the run has left, or " + c("claude.max_budget_usd") + " when that is lower.")}
${h3("budget-reached", "When a limit is reached")}
${p("The run starts no further step or agent call and waits for you with the reason " + c("budget_exhausted") + ", naming each limit reached and how exactly it held. Everything is kept: plans, reviews, your files, the report. In plain mode the run exits with code 2.")}
${ul([
  `<strong>Resume</strong> gives each limit reached one more allowance (what it used, plus as much again as the configuration sets) and runs the step it stopped before.`,
  `<strong>Revise</strong> raises them the same way, then plans anew with your note.`,
  `<strong>Abort</strong> ends the run and raises nothing.`,
])}
${p("Only " + c("resume") + " and " + c("revise") + " raise the limits reached; nothing else does. When the configuration in use no longer sets a limit, going on lifts it. " + link("docs/decisions-resume", "Decisions") + ".")}`,
    },
    {
      id: "warnings",
      title: "Warnings",
      html: `${p("AgentDuo blocks nothing, but it reports. Warnings appear on screen as they happen and in the run’s " + c("report.md") + ":")}
${ul([
  "files changed while an agent planned, checked the plan or reviewed;",
  "files changed outside the workspace during a step, with paths relative to the workspace (" + c("../shared/x.ts") + ");",
  "tool calls Claude was denied, naming the tools;",
  "gates that changed the working tree;",
  "an approval with blocking issues, a builder that skipped findings, a step re-run after an interruption.",
])}`,
    },
    {
      id: "when-done",
      title: "When the run ends",
      html: `${p("Nothing is committed or pushed. The changes are in your working tree:")}
${code("git status\ngit diff", { lang: "sh", label: "Terminal" })}
${p("The run’s " + c("report.md") + " has the timeline, gate results, diff stat, unresolved issues, warnings, cost and tokens, and a <em>Mode and metrics</em> section: the mode and why, each rise, the switch, the calls that went on after a timeout, the first review’s verdict and the fix rounds. " + c("/diff") + ", " + c("/plan") + " and " + c("/status") + " show them in the chat; the desktop app’s inspector and VS Code’s ⋯ menu open them.")}
${p(c("duo stats") + " sums up the workspace’s runs by the mode they ended in: agent calls and tokens per run, minutes of work, the share whose first review approved, the runs that needed a fix round, decisions per run, the verified share and the cost of every run divided by the runs that ended DONE (Codex reports no cost). " + c("--json") + " prints the numbers. " + link("docs/cli#inspect", "duo stats") + ".")}`,
    },
  ],
  related: ["docs/decisions-resume", "docs/config-reference#pipeline", "docs/permissions", "learn/first-task"],
});
