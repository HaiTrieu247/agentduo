export default ({ c, code, link, ex, p, ul, table, note, h3 }) => ({
  title: "Configuration reference",
  description: "Every key of AgentDuo's config.yaml with its type, default, effect and when a change applies: the pipeline, limits and budget, gates, questions, display, claude, codex, team and research.",
  lead: p("Every key AgentDuo reads, with its type, its built-in default and when a change reaches work that is already going. All keys are optional; " + link("docs/configuration", "Configuration") + " explains where the files live and how they merge."),
  sections: [
    {
      id: "overview",
      title: "Top-level keys",
      html: `${table({
  caption: "Top-level keys",
  head: ["Key", "What it holds"],
  rows: [
    [c("agents"), "Which CLI is the pipeline’s builder, and which its verifier"],
    [c("pipeline"), "The pipeline’s modes, their rounds, and when you approve the plan"],
    [c("limits"), "Rounds, retries, timeouts, sizes and the budget of a run"],
    [c("quality_gates"), "The review policy: when a run is DONE or stops for you. It runs nothing"],
    [c("gates"), "Commands AgentDuo runs after each implementation round (VERIFY)"],
    [c("clarification"), "Whether the agents may ask you questions"],
    [c("display"), "What the chat shows beyond the work itself"],
    [c("claude"), "How Claude Code is called"],
    [c("codex"), "How Codex is called"],
    [c("paths"), "Where runs and conversations are kept"],
    [c("team"), "Team mode: levels, roles, members and limits"],
    [c("research"), "Research mode: members, limits and where sources are checked"],
  ],
})}
${p("Each key is <em>next call</em> (a run or discussion that is going takes it from its next agent call) or <em>next run</em> (only work started after the change); each section says which. More in " + link("docs/configuration#when-it-applies", "When a change applies") + ".")}
${p("The keys of the pipeline and the two CLIs, set to their defaults (the run budget, " + c("clarification") + ", " + c("display") + ", " + c("team") + " and " + c("research") + " are in their own sections below):")}
${ex("config/defaults.yaml", { label: "config.yaml" })}
${ul([
  `An unknown key is a warning and is ignored. ${c("codex.extra_args")} and ${c("claude.extra_args")}, from agentduo v1, are now ${c("codex.args")} and ${c("claude.args")}: the old names are ignored with a warning that says so.`,
  `Keys of agentduo 0.19 and earlier are read with a warning: ${c("agents.implementer")} as ${c("agents.builder")}, ${c("agents.code_reviewer")} as ${c("agents.verifier")}, ${c("pipeline.profile")} as ${c("pipeline.mode")} (${c("lightweight")} as fast, ${c("standard")} as balanced, ${c("thorough")} as deep), and ${c("safety.pause_before_implement: true")} as ${c("pipeline.plan_approval: always")}. ${c("agents.planner")}, ${c("agents.plan_reviewer")}, ${c("quality_gates.require_plan_approval")} and ${c("limits.max_review_rounds")} are ignored, with a warning. Saving or resetting a new key in the desktop app’s Settings removes the older spelling from that file.`,
  `A value of the wrong type is an error that names the file. Flags must be ${c("true")} or ${c("false")}: YAML reads ${c("yes")} and ${c("no")} as text, and those are rejected.`,
])}`,
    },
    {
      id: "agents",
      title: "agents",
      html: `${p("Each side takes " + c("codex") + " or " + c("claude") + ". Both may be the same CLI. A change applies to the next run, never to one that is going (" + link("docs/configuration#when-it-applies", "when a change applies") + ").")}
${table({
  caption: "agents keys",
  head: ["Key", "Default", "Does"],
  rows: [
    [c("agents.builder"), c("claude"), "Plans the task (PLAN) and implements it (IMPLEMENT) in one session, and fixes the findings"],
    [c("agents.verifier"), c("codex"), "Writes a plan of its own in deep mode (PLAN_PROPOSAL), checks the plan when the mode asks for it (PLAN_REVIEW), and reviews the code (CODE_REVIEW)"],
  ],
})}
${p("The steps stay the keys of " + c("role_args") + ", " + c("role_models") + " and " + c("role_efforts") + ": " + c("planner") + " and " + c("implementer") + " for the builder, " + c("plan_reviewer") + " and " + c("code_reviewer") + " for the verifier. A run whose fix loop stalls switches the two sides once: " + link("docs/pipeline#switch", "when a fix loop stalls") + ".")}
${ex("config/codex-builder.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "pipeline",
      title: "pipeline",
      html: `${p("How much planning and review a pipeline run spends. Every key applies to the next run: a run keeps its mode, its sides and its limits, which move only when its mode goes up or you decide. " + link("docs/pipeline#modes", "Modes") + " explains what each mode does.")}
${table({
  caption: "pipeline keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("mode"), c("auto") + ", " + c("fast") + ", " + c("balanced") + " or " + c("deep"), c("auto"), "The mode new runs start with. " + c("auto") + " picks it from the builder’s first plan. A run’s mode only goes up. " + c("--mode") + " on " + c("duo") + ", " + c("duo run") + " and " + c("duo chat") + ", and " + c("/pipeline --mode") + ", choose it for the runs they start"],
    [c("plan_approval"), c("deep") + ", " + c("always") + " or " + c("never"), c("deep"), "When the run stops with " + c("plan_ready") + " and the final plan, before any code: in deep runs only, in every run, or never"],
    [c("modes.<mode>.plan_versions"), "integer ≥ 1", c("1") + ", " + c("2") + ", " + c("3") + " (fast, balanced, deep)", "Versions of the plan before the run stops with " + c("max_planning_rounds") + " and asks you"],
    [c("modes.<mode>.fix_rounds"), "integer ≥ 1", c("1") + ", " + c("2") + ", " + c("3") + " (fast, balanced, deep)", "Fix rounds after a review that blocks, before the run stops with " + c("fix_rounds") + ". Nothing is waived when they run out"],
  ],
})}
${ex("config/modes.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "limits",
      title: "limits",
      html: `${p("Every limit applies to the next run, discussion or question; work that is going keeps the limits it started with.")}
${table({
  caption: "limits keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("max_planning_rounds"), "integer ≥ 1", c("4"), "Team mode only: planning rounds before a plan that has not converged goes to the PM. Once the PM answers, the techlead gets as many rounds again (the PM may ask you first). A pipeline run’s plan versions come from its mode (" + c("pipeline.modes") + ")"],
    [c("max_discussion_rounds"), "integer ≥ 1", c("3"), c("/discuss") + ": reviews at most before Codex writes the final answer"],
    [c("max_retries"), "integer ≥ 0", c("1"), "Extra attempts for an agent call (a pipeline step’s, or a team or research member’s) that failed, or whose answer could not be read (corrected in the same session). A call that timed out or went silent goes on in the same session without using one, and a usage limit is never retried. Conversation turns get one attempt"],
    [c("max_consecutive_gate_failures"), "integer ≥ 1", c("3"), "Rounds in a row with a failing required gate before the run stops with " + c("gates_failing")],
    [c("agent_timeout_sec"), "integer ≥ 1", c("1800"), "Longest an agent call may take"],
    [c("agent_idle_timeout_sec"), "integer ≥ 0", c("900"), "Stops an agent that prints nothing for this long; " + c("0") + " turns the check off"],
    [c("gate_timeout_sec"), "integer ≥ 1", c("900"), "Timeout of a gate without a " + c("timeout_sec") + " of its own"],
    [c("max_diff_chars"), "integer ≥ 1", c("120000"), "Characters of the diff the verifier gets for a review; a longer diff is cut, and the verifier is told"],
    [c("max_gate_output_chars"), "integer ≥ 1", c("6000"), "Last characters of each gate’s output that go to the agents"],
  ],
})}
${p("The agents’ timeouts stop while a permission prompt or a question waits for you.")}
${h3("run-budget", "The budget of a run: max_run_*")}
${p("Four limits on a whole run, across all its phases, rounds and retries. Each is off (" + c("null") + ") unless set. A pipeline run checks them before every step and every agent call; team and research runs take the same limits for their own budget. At 80% of a limit the run warns once; when one is reached it starts nothing more and stops for you (" + c("budget_exhausted") + " in a pipeline: " + link("docs/decisions-resume#reasons", "reasons a run stops") + "). Going on (" + c("resume") + " or " + c("revise") + ", or " + c("/resume") + ") gives each limit reached one more allowance, as much again as the config sets, or lifts it if the config no longer sets it. A run keeps the budget it started with; a change applies to the next run.")}
${table({
  caption: "Run budget keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("max_run_tokens"), "integer ≥ 1 or " + c("null"), c("null"), "Tokens of every agent call, failed and stopped attempts included. Known only when a call ends, so the call that crosses the limit finishes"],
    [c("max_run_cost_usd"), "number &gt; 0 or " + c("null"), c("null"), "The cost the CLIs report. A pipeline caps each Claude call at what is left (" + c("--max-budget-usd") + "). Codex reports no cost: its calls are counted as unpriced and are not in it, so bound Codex with tokens or calls"],
    [c("max_run_agent_calls"), "integer ≥ 1 or " + c("null"), c("null"), "Agent CLI calls, retries included. Exact: no call starts past it"],
    [c("max_run_minutes"), "integer ≥ 1 or " + c("null"), c("null"), "Minutes of work, not of waiting for you. No step or call starts past it; one already running finishes"],
  ],
})}
${code("limits:\n  max_run_tokens: 2000000\n  max_run_cost_usd: 10\n  max_run_agent_calls: 40\n  max_run_minutes: 90", { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "quality-gates",
      title: "quality_gates",
      html: `${p("The review policy. These keys decide when a run is DONE, goes back to the builder or stops for you. They run no commands; commands are under " + c("gates") + ". A run keeps the policy it started with (its " + c("config.json") + "); a change applies to the next run.")}
${table({
  caption: "quality_gates keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("require_tests_pass"), "boolean", c("true"), "A failing required gate keeps the run from DONE and sends the work back"],
    [c("require_codex_approval"), "boolean", c("true"), "The verifier must approve. The name is historical: it applies to whichever agent verifies"],
    [c("stop_on_critical_issue"), "boolean", c("true"), "A critical finding stops the run with " + c("critical_finding") + " and asks you"],
    [c("blocking_severities"), "list of " + c("critical") + ", " + c("high") + ", " + c("medium") + ", " + c("low"), c("[critical, high]"), "Findings and plan issues of these severities block approval; team and research reviews use the same list. A list: it replaces the earlier value"],
    [c("review_on_gate_failure"), "boolean", c("false"), "Review a round even though a required gate failed, in every mode (deep always does)"],
  ],
})}
${ex("config/review-policy.yaml", { label: ".agentduo/config.yaml" })}
${p("How these decide the end of a run: " + link("docs/pipeline#review", "Code review") + ".")}`,
    },
    {
      id: "gates",
      title: "gates",
      html: `${p("A list of commands AgentDuo runs in the workspace, through the shell, after each implementation round (the VERIFY step). A team runs them too, as one more check of a task and of the integrated work. Default: none, and the run goes from IMPLEMENT straight to CODE_REVIEW. A run keeps the gates it started with; a change applies to the next run.")}
${table({
  caption: "Fields of a gate",
  head: ["Field", "Type", "Default", "Effect"],
  rows: [
    [c("name"), "string, required", "—", "The gate’s name in the report and the logs; unique within " + c("gates")],
    [c("command"), "string, required", "—", "The command; it passes when it exits with 0"],
    [c("required"), "boolean", c("true"), "A failing required gate sends the work back; an optional one is only reported"],
    [c("timeout_sec"), "integer ≥ 1", c("limits.gate_timeout_sec"), "Timeout of this gate"],
  ],
})}
${p("Any other field is an error. " + c("gates") + " is a list, so a project’s list replaces the user config’s.")}
${ex("config/gates.yaml", { label: ".agentduo/config.yaml" })}
${note(p(c("gates") + " are commands that run; " + c("quality_gates") + " is the review policy, which runs nothing. More in " + link("docs/pipeline#gates", "Command gates") + "."))}`,
    },
    {
      id: "clarification",
      title: "clarification",
      html: `${table({
  caption: "clarification keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("clarification.enabled"), "boolean", c("true"), "The agents may ask you questions with choices when someone can answer: Claude inside a chat turn or a pipeline step, and the pipeline’s planner between its turns. " + c("false") + ": they never ask, and the planner writes its plan with its assumptions as open questions. Independent of " + c("claude.permission_prompts") + ": an answer never allows a tool. Team and research runs do not read it. Applies from the next call"],
  ],
})}
${p("How questions reach you, and how to answer them later (" + c("duo resume --answers") + "): " + link("docs/questions", "Questions from the agents") + ".")}`,
    },
    {
      id: "display",
      title: "display",
      html: `${table({
  caption: "display keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("display.usage_summary"), "boolean", c("false"), c("true") + ": when a pipeline run finishes or stops, a " + c("/discuss") + " ends, or a team or research run stops, the chat adds one line of what each CLI used (Claude’s tokens and cost, Codex’s tokens; Codex reports no cost). A team or research run’s line covers the stretch since it last stopped, and the run’s total once an earlier stretch counted. Off, the running totals by CLI still show. Applies from the next call"],
  ],
})}
${p("In the desktop app it is <em>Usage summary</em> under Settings → General → Token usage, saved for all projects.")}`,
    },
    {
      id: "claude",
      title: "claude",
      html: `${p("Every key here applies from the next call, also in a run that is going.")}
${table({
  caption: "claude keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("bin"), "string", c("claude"), "The executable: a name looked up on the PATH, or a path"],
    [c("model"), "string or " + c("null"), c("null"), "Passed as " + c("--model") + "; " + c("null") + " lets Claude Code’s own settings decide"],
    [c("max_budget_usd"), "number &gt; 0 or " + c("null"), c("null"), "Passed as " + c("--max-budget-usd") + ": Claude stops a call that would cost more"],
    [c("permission_prompts"), c("ask") + " or " + c("deny"), c("ask"), c("ask") + " relays Claude’s permission prompts to you when someone can answer; " + c("deny") + " never asks, and Claude denies what its settings do not allow"],
    [c("args"), "list of strings", c("[]"), "Flags for every call to Claude. A list: it replaces the earlier value. " + c("--no-session-persistence") + " here turns off the sessions the pipeline continues; AgentDuo adds it itself to every call it will not continue"],
    [c("role_args"), "mapping of step to list of strings", c("{}"), "Flags for one step’s pipeline calls (" + c("planner") + ", " + c("plan_reviewer") + ", " + c("implementer") + ", " + c("code_reviewer") + "), after " + c("args") + ". Merged step by step across files. A conversation call gets only the implementer’s " + c("--permission-mode")],
    [c("role_models"), "mapping of step to string or " + c("null"), c("{}"), "One step’s model when Claude plays it, over " + c("model")],
    [c("role_efforts"), "mapping of step to " + c("low") + ", " + c("medium") + ", " + c("high") + ", " + c("xhigh") + ", " + c("max") + " or " + c("null"), c("{}"), "One step’s effort when Claude plays it. A step with no effort set (here, in " + c("args") + " or in its " + c("role_args") + ") runs with its mode’s effort"],
  ],
})}
${p("The chat’s settings commands write " + c("--effort") + ", " + c("--allowedTools") + ", " + c("--disallowedTools") + " and " + c("--add-dir") + " into " + c("claude.args") + ", and " + c("/mode") + " writes " + c("--permission-mode") + " into " + c("claude.role_args.implementer") + ".")}`,
    },
    {
      id: "codex",
      title: "codex",
      html: `${p("Every key here applies from the next call, also in a run that is going.")}
${table({
  caption: "codex keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("bin"), "string", c("codex"), "The executable: a name looked up on the PATH, or a path"],
    [c("model"), "string or " + c("null"), c("null"), "Passed as " + c("--model") + "; " + c("null") + " lets " + c("~/.codex/config.toml") + " decide"],
    [c("args"), "list of strings", c("[]"), "Flags for every call to Codex. A list: it replaces the earlier value. " + c("--ephemeral") + " here turns off the sessions the pipeline continues; AgentDuo adds it itself to every call it will not continue"],
    [c("role_args"), "mapping of step to list of strings", c("{}"), "Flags for one step’s pipeline calls, after " + c("args") + ". Merged step by step across files. Conversation calls do not get them"],
    [c("role_models"), "mapping of step to string or " + c("null"), c("{}"), "One step’s model when Codex plays it, over " + c("model")],
    [c("role_efforts"), "mapping of step to " + c("minimal") + ", " + c("low") + ", " + c("medium") + ", " + c("high") + ", " + c("xhigh") + ", " + c("max") + " or " + c("null"), c("{}"), "One step’s reasoning effort when Codex plays it. A step with no effort set (here, in " + c("args") + " or in its " + c("role_args") + ") runs with its mode’s effort"],
  ],
})}
${p(c("/codex model <name> <effort>") + " writes " + c("-c model_reasoning_effort=<effort>") + " into " + c("codex.args") + ", and " + c("/codex permissions") + " writes " + c("--sandbox") + ". " + c("codex exec") + " is read-only unless told otherwise, so Codex as the builder needs " + c("codex.role_args.implementer: [--sandbox, workspace-write]") + " or a sandbox set in Codex’s own config.")}`,
    },
    {
      id: "paths",
      title: "paths",
      html: `${table({
  caption: "paths keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("runs_dir"), "non-empty string", c(".agentduo/runs"), "Where runs, conversations and the workspace lock live. Relative to the workspace; " + c("~") + " is your home folder"],
  ],
})}
${p("Change it with every AgentDuo closed: the workspace lock lives there. The desktop app shows it but does not edit it. What is in it: " + link("docs/data-diagnostics#run-files", "Run files") + ".")}`,
    },
    {
      id: "team",
      title: "team",
      html: `${p("Team mode (" + c("/team") + ", " + c("duo team") + "): who is in the team, at which level, and its limits. How a team works: " + link("docs/team", "Team mode") + ". A team run keeps its makeup and these keys as it started; only each member’s model, effort and args follow the configuration, from the member’s next call (" + link("docs/configuration#crew", "team and research runs") + "). A team also uses " + c("limits.max_planning_rounds") + ", the " + link("docs/config-reference#run-budget", "run budget") + ", " + c("gates") + " and " + c("quality_gates.blocking_severities") + ".")}
${table({
  caption: "team keys",
  head: ["Key", "Type", "Default", "Effect", "Applies"],
  rows: [
    [c("team.id"), "name", c("default"), "The team’s name for what it keeps across runs: its rules (" + c("RULES.md") + "). A workspace’s teams with the same id share them. A run keeps the team it started with", "Next run"],
    [c("team.levels.<level>"), "mapping", c("junior") + ", " + c("mid") + ", " + c("senior"), "A level: " + c("can_review") + ", and a model and effort per CLI. Merged level by level over the defaults, which keep their order: " + c("junior") + ", " + c("mid") + " and " + c("senior") + " always rank lowest, and a level of your own ranks above " + c("senior") + " wherever you write it. Research members use these levels too", c("can_review") + ": next run; model, effort: next call"],
    [c("team.levels.<level>.can_review"), "boolean", c("false") + " (" + c("senior") + ": " + c("true") + ")", "Members of this level review the code of members whose level cannot; their own code is reviewed by the techlead", "Next run"],
    [c("team.levels.<level>.claude") + ", " + c(".codex"), "mapping of " + c("model") + " and " + c("effort") + " (each a value or " + c("null") + ")", "junior: " + c("sonnet") + ", " + c("low") + "; mid: " + c("sonnet") + ", " + c("medium") + "; senior: " + c("opus") + ", " + c("high") + " (Codex: the same efforts, no model)", "The model and effort of a member at this level on that CLI, unless the member sets its own; absent or " + c("null") + ": the CLI’s own", "Next call"],
    [c("team.roles.<role>"), "mapping of " + c("kind") + " and " + c("description") + ", or " + c("null"), c("pm") + " (pm), " + c("techlead") + " (lead), " + c("dev") + " (worker), " + c("qa") + " (checker)", "The team’s roles. Merged role by role across files; " + c("null") + " drops a role, also one of AgentDuo’s own", "Next run"],
    [c("team.roles.<role>.kind"), c("pm") + ", " + c("lead") + ", " + c("worker") + " or " + c("checker"), "—", c("pm") + " talks with you; " + c("lead") + " plans, reviews, triages and merges; " + c("worker") + " takes tasks; " + c("checker") + " writes and runs tests", "Next run"],
    [c("team.roles.<role>.description"), "one line, at most 300 characters", "none", "What the role does. Every team prompt shows it after the role’s members, so the techlead gives the role the work it is for", "Next run"],
    [c("team.members"), "list of members", "five members (below)", "Who is in the team. A list: a file’s list replaces the earlier one whole", "Makeup: next run; model, effort, args: next call"],
    [c("team.max_parallel"), "integer ≥ 1", c("3"), "Member calls at once; the PM’s turns do not count", "Next run"],
    [c("team.limits.max_review_rounds"), "integer ≥ 1", c("3"), "Review rounds of one attempt of a task before the techlead must decide", "Next run"],
    [c("team.limits.max_task_attempts"), "integer ≥ 1", c("3"), "Attempts of one task (a retry, a reassignment, a fix of its tests) before the task goes to the PM. Also the rounds of fixes to the whole merged result before it goes to the PM", "Next run"],
    [c("team.worktree.setup"), "list of strings", c("[]"), "Commands run once in each new worktree, e.g. " + c("npm ci"), "Next run"],
    [c("team.worktree.link"), "list of relative paths", c("[]"), "Folders the workspace ignores, shared with every worktree by a symlink, e.g. " + c("node_modules") + ". Inside the workspace, without " + c(".."), "Next run"],
  ],
})}
${table({
  caption: "Fields of a member (team.members)",
  head: ["Field", "Type", "Effect"],
  rows: [
    [c("role") + ", " + c("level") + ", " + c("cli"), "required", "A role of " + c("team.roles") + ", a level of " + c("team.levels") + ", and " + c("claude") + " or " + c("codex")],
    [c("count"), "integer ≥ 1, default " + c("1"), "How many members this entry makes"],
    [c("name"), "name", "The member’s own name, for an entry of one member"],
    [c("group"), "name", "The group (an area of the work) the member is in. Each group has one techlead, at most one PM of its own, and at least one worker and one checker; the one PM in no group leads and is the only one who talks with you"],
    [c("model") + ", " + c("effort"), "value or " + c("null"), "Over the level’s, on the member’s CLI"],
    [c("args"), "list of strings", "After the args every call of its CLI gets"],
  ],
})}
${ul([
  "A team without groups has exactly one member of kind pm, one of kind lead, and at least one worker and one checker. With groups, every member but the head PM is in a group.",
  "A PM or techlead is named after its role (and group: " + c("techlead-api") + "); everyone else is numbered per role and group (" + c("dev-1") + ", " + c("dev-api-1") + "). A name, id, level, role or group is lowercase letters, digits, " + c("-") + " or " + c("_") + " (at most 40), starting with a letter or digit.",
  "The default team: " + c("pm") + " (senior, Codex), " + c("techlead") + " (senior, Codex), " + c("dev-1") + " (senior, Claude), " + c("dev-2") + " (mid, Claude), " + c("qa-1") + " (mid, Claude).",
  "In the desktop app, Settings → Team edits " + c("team.members") + ", " + c("team.roles") + ", " + c("team.levels") + " and " + c("team.max_parallel") + " (a role removed there is written as " + c("null") + "); the other team keys are edited in the file.",
])}
${code(`team:
  id: web
  roles:
    designer: { kind: worker, description: "Writes the pages' markup and styles" }
    qa: null                 # drops AgentDuo's qa role
    tester: { kind: checker }
  members:
    - { role: pm, level: senior, cli: codex }
    - { role: techlead, level: senior, cli: codex }
    - { role: dev, level: mid, cli: claude, count: 2 }
    - { role: designer, level: mid, cli: claude }
    - { role: tester, level: mid, cli: codex, effort: high }
  max_parallel: 3
  worktree:
    link: [node_modules]`, { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "research",
      title: "research",
      html: `${p("Research mode (" + c("/research") + ", " + c("duo research") + "): who plays each role, how far a run goes, and where AgentDuo checks the sources the agents cite. How it works: " + link("docs/research", "Research mode") + ". Every key here applies to research runs started after the change; a run that is going or resumed keeps its own, except each member’s model, effort and args, which follow the configuration from the member’s next call (" + link("docs/configuration#crew", "team and research runs") + ").")}
${table({
  caption: "research keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("research.members"), "list of members", "ten members (below)", "Who plays each role. A list: a file’s list replaces the earlier one whole. The desktop app edits it whole in Settings → Configuration → Research"],
    [c("research.max_parallel"), "integer ≥ 1", c("3"), "Member calls at once; the advisor’s turns do not count"],
    [c("research.sources.resolvers"), "list of " + c("arxiv") + ", " + c("crossref") + ", " + c("openalex"), c("[arxiv, crossref]"), "Where AgentDuo looks up each cited source; it sends only an identifier or a title. " + c("[]") + ": none, and every source stays unchecked. OpenAlex is asked only with a key"],
    [c("research.sources.openalex_key_env"), "name of an environment variable, or " + c("null"), c("null"), "The variable that holds your OpenAlex key (the key itself is never written in the config); " + c("null") + ": OpenAlex is not asked"],
  ],
})}
${p("A member has " + c("role") + " (" + c("advisor") + ", " + c("pi") + ", " + c("scout") + ", " + c("critic") + ", " + c("engineer") + " or " + c("reviewer") + "), " + c("level") + " (a level of " + c("team.levels") + ") and " + c("cli") + ", and may have " + c("count") + ", " + c("name") + ", " + c("model") + ", " + c("effort") + " and " + c("args") + ", as a team member. The list needs exactly one advisor and one PI, and at least one scout and one critic. Without an engineer, the scouts write the experiments’ code; the paper’s simulated review needs a reviewer (" + link("docs/research-paper", "The paper") + "). The default: advisor (senior, Codex), pi (senior, Claude), two scouts (mid, one per CLI), and two critics, two engineers and two reviewers (senior, one per CLI).")}
${h3("research-limits", "research.limits")}
${table({
  caption: "research.limits keys",
  head: ["Key", "Type", "Default", "Effect"],
  rows: [
    [c("max_topics"), "integer ≥ 1", c("5"), "Topics the PI may split the survey into"],
    [c("max_ideas"), "integer ≥ 1", c("12"), "Ideas asked for in one round, split among the scouts"],
    [c("shortlist"), "1 to 5", c("5"), "Ranked ideas you choose from"],
    [c("max_idea_rounds"), "integer ≥ 1", c("2"), "Rounds of ideas, the first included"],
    [c("max_plan_rounds"), "integer ≥ 1 or " + c("until_agreed"), c("3"), "Versions of a plan, the first included. A plan still blocked at the last is contested, and you are asked"],
    [c("max_duels"), "integer ≥ 0", c("2"), "Pairs near the shortlist’s cut that the critics judge once more"],
    [c("max_contract_rounds"), "integer ≥ 1 or " + c("until_agreed"), c("2"), "Versions of an experiment’s contract (" + link("docs/research-experiments", "experiments") + ")"],
    [c("max_fix_rounds"), "integer ≥ 0 or " + c("until_agreed"), c("2"), "Times the engineer fixes an experiment a review of its runs sent back; at the last, you are asked whether the fixes go on"],
    [c("dev_patience"), "integer ≥ 1", c("3"), "Development rounds in a row with no better version before you are asked what next"],
    [c("max_parallel_runs"), "integer ≥ 1", c("1"), "Approved runs at once on this machine"],
    [c("max_compute_hours"), "integer ≥ 1 or " + c("null"), c("null"), "Hours of runs on this machine in all, when the run setup you approve names none. Reaching it stops the run; " + c("/resume") + " goes on with as many hours more"],
    [c("max_paper_rounds"), "integer ≥ 1 or " + c("until_agreed"), c("3"), "Versions of the paper, the first included (" + link("docs/research-paper", "the paper") + ")"],
  ],
})}
${p(c("until_agreed") + ": versions go on until the critic passes one, and stop once two in a row leave no fewer blocking issues. A run’s " + link("docs/config-reference#run-budget", "budget") + " still applies, and the autopilot never raises a limit (" + link("docs/research-autopilot", "Research autopilot") + ").")}
${code(`research:
  members:
    - { role: advisor, level: senior, cli: codex }
    - { role: pi, level: senior, cli: claude }
    - { role: scout, level: mid, cli: claude, count: 2 }
    - { role: critic, level: senior, cli: codex }
    - { role: engineer, level: senior, cli: claude }
  max_parallel: 2
  limits:
    max_plan_rounds: until_agreed
    max_compute_hours: 12
  sources:
    resolvers: [arxiv, crossref, openalex]
    openalex_key_env: OPENALEX_API_KEY`, { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
  ],
  related: ["docs/configuration", "docs/pipeline", "docs/team", "docs/research", "docs/cli"],
});
