export default ({ c, link, code, ex, p, ul, table, steps, note, h3 }) => ({
  title: "Team mode",
  description: "Hand a request to a team of agents: a PM you talk to, a techlead, members in their own Git worktrees, your three approvals, groups, the team’s rules and its configuration.",
  lead: p(c("/team <request>") + " hands a request to a department of agents, and from then on you talk only to its PM. A techlead plans the work as tasks, the members build and test them in parallel, each in a Git worktree of its own, and your folder changes only once you accept the result."),
  sections: [
    {
      id: "start",
      title: "Starting a team",
      html: `${table({
  caption: "Ways to start a team",
  head: ["Where", "How"],
  rows: [
    ["Chat (any interface)", c("/team <request>") + ", or <em>Team</em> in the recipient menu of the desktop app and VS Code: your next message is the request"],
    ["Terminal", c('duo team "<request>"') + " opens the chat with " + c("/team <request>") + " already sent. It takes " + c("--accept-edits") + ", " + c("--dir") + " and " + c("--config") + " like " + c("duo") + "."],
  ],
})}
${code("/team Add a CSV export to the reports page", { label: "duo" })}
${ul([
  "AgentDuo checks the team’s configuration first: a problem is listed and no team starts. The CLI of every member must be found.",
  `A team merges its members’ work with ${c("git merge-tree --write-tree")}, so it needs Git 2.38 or later; ${c("duo doctor")} checks it (<em>git can merge a team's work (2.38 or later)</em>). The folder need not be a Git repository: ${link("docs/workspace", "the workspace")}.`,
  "Until you save a team (in a config file or in Settings → Team), " + c("/team") + " runs AgentDuo’s own: a PM and a techlead on Codex, two devs and a QA on Claude.",
  `The chat says <em>The team takes it from here</em> with the run’s id, such as ${c("20261208-101500Z-add-a-csv-export-to-the-reports-page")}. From then on your plain messages go to the PM, and the input shows <em>PM</em>.`,
])}`,
    },
    {
      id: "flow",
      title: "How a team works",
      html: `${steps([
  ["Brief (INTAKE)", p("The PM asks until the goal, the scope, what is out of scope, the constraints and the acceptance criteria are clear, in words or with a question form. It writes them as a brief and asks you to approve it.")],
  ["Plan (PLANNING)", p("Once you approve the brief, AgentDuo takes a snapshot of your folder (the base). The techlead plans the work as tasks, each with an assignee, its testers, the files or areas it touches, the tasks it depends on, the criteria it serves and a test focus. AgentDuo checks the plan’s structure, the PM checks it against the brief (every criterion covered, nothing out of scope) and sends it back or shows it to you.")],
  ["Work (EXECUTION)", p("A task starts once the tasks it depends on are merged and its assignee is free, with at most " + c("team.max_parallel") + " member calls at once. The assignee codes while its tester writes tests from the plan and the criteria, without seeing the code. Then the code is reviewed, AgentDuo merges code and tests into a candidate, the testers run them (and AgentDuo your gates), and a candidate that passes is merged into the team’s integration branch.")],
  ["Whole check (INTEGRATION)", p("Once every task is merged, the testers run every test, and AgentDuo every gate, on the whole result. Failures go to the techlead, who adds tasks that fix them.")],
  ["Acceptance (ACCEPTANCE)", p("The PM reports each criterion with its evidence, and you accept the result or ask for changes.")],
  ["Apply (APPLY, then DONE)", p("AgentDuo writes the result into your folder, nothing committed: " + link("docs/team#apply", "writing the result") + ".")],
])}`,
    },
    {
      id: "roles",
      title: "Who does what",
      html: `${p("Every role has one of four kinds. AgentDuo’s own roles are " + c("pm") + ", " + c("techlead") + ", " + c("dev") + " and " + c("qa") + "; you can add others (" + c("designer") + ", " + c("security") + "…) of any kind.")}
${table({
  caption: "Role kinds",
  head: ["Kind", "AgentDuo’s role", "What it does"],
  rows: [
    [c("pm"), c("pm"), "Talks with you: asks, writes the brief, checks the plan against it, tells you how the work goes, answers the team’s questions or asks you. A team has exactly one PM in no group."],
    [c("lead"), c("techlead"), "Plans the tasks and assigns them by level (and by role, when roles are described), reviews code, decides what to do about a failure, answers the members’ questions and resolves merge conflicts."],
    [c("worker"), c("dev"), "Takes tasks and codes them in its worktree."],
    [c("checker"), c("qa"), "Writes the tests of a task while it is coded, from the plan rather than the code, then runs them on the candidate."],
  ],
})}
${ul([
  `<strong>Review.</strong> A member whose level cannot review (${c("can_review: false")}: junior and mid by default) is reviewed by a worker whose level can, from its own group first, then its own role, then the highest level. A member whose level can review is reviewed by the techlead, as is everyone when no worker can review. Changes requested go back to the same member, at most ${c("team.limits.max_review_rounds")} times; then the techlead decides.`,
  `<strong>Failures.</strong> When a review stays unresolved or a check fails, the techlead decides: try again with guidance, give the task to another worker (maybe of a higher level), fix the tests, or ask the PM. A task gets at most ${c("team.limits.max_task_attempts")} attempts.`,
  "<strong>Questions.</strong> Members never ask you. A member’s question goes to the techlead, who answers it or asks the PM; the PM answers or asks you, and the answer goes back down the same way.",
  "<strong>One voice.</strong> The PM’s words are the only agent text the screens show. Notices no agent wrote (a budget reached, an agent that failed) are AgentDuo’s own.",
])}`,
    },
    {
      id: "talking",
      title: "Talking to the PM while it works",
      html: `${ul([
  "Your messages go to the PM, which answers at once while the team keeps working. A clarification becomes a note for the techlead; a change of scope becomes a new brief for you to approve, then a change of the plan.",
  "The PM tells you of milestones (a task merged, the whole result passing) in its own words, at most once a minute.",
  `${c("/team status")} shows the phase, each task with its assignee and where it stands, and the calls, cost and tokens used. ${c("/team members")} lists the team: each member’s role, level, CLI, model and effort.`,
  "In the terminal, the footer shows the board: the phase, the tasks merged and each member at work. In the desktop app and VS Code, the PM’s messages and documents (the brief, the plan, the acceptance report) are in the timeline, and a read-only team card above the composer shows who works on what and the task board.",
])}
${h3("files", "Files for the team")}
${p("Files you attach to the request or to a message for the PM (a screenshot to imitate, a spec) go to every member, as a pipeline’s steps get them: images as images, other files by path. The run keeps its own copies in its " + c("attachments/") + " folder. A member’s session that goes on gets only the files it has not had yet. How to attach: " + link("docs/attachments", "files and images") + ".")}`,
    },
    {
      id: "approvals",
      title: "Your approvals",
      html: `${p("The team stops for your decision three times, always through the PM, as a question with two options; a fourth question comes only when your folder conflicts with the result. You answer it like " + link("docs/questions", "any question from the agents") + ".")}
${table({
  caption: "The questions the team asks you",
  head: ["Question", "Options", "What follows"],
  rows: [
    ["Brief", "<em>Approve</em>, <em>Ask for changes</em>", "Approve: the techlead plans the work (words you add go to it as a note). Ask for changes: your words go to the PM, which revises the brief."],
    ["Plan", "<em>Approve</em>, <em>Ask for changes</em>", "Approve: the team starts working. Ask for changes: the techlead plans again with your words."],
    ["Acceptance", "<em>Accept</em>, <em>Ask for changes</em>", "Accept: the result is written into your folder. Ask for changes: within the scope the techlead adds tasks; beyond it the PM writes a new brief for you to approve."],
    ["Conflicts", "<em>Let the techlead resolve it</em>, <em>Write it with conflict markers</em>", "Asked when your folder changed while the team worked and the result conflicts with it. The techlead resolves the conflict on top of your changes, and the result is checked again before it is written; or the result is written with the markers, for you to resolve."],
  ],
})}
${ul([
  `If you put a question off or close the app, the team waits: the chat says <em>The team waits (for your approval of the brief). /resume continues it.</em>, and ${c("/resume")} asks again.`,
  `A request for an exception to the team’s rules is a question of its own: ${link("docs/team#exceptions", "exceptions")}.`,
])}`,
    },
    {
      id: "stop",
      title: "Stopping, resuming and aborting",
      html: `${table({
  caption: "Stopping and continuing a team",
  head: ["You", "What happens"],
  rows: [
    ["Esc (or Stop)", "The running calls stop and the team is saved where it was."],
    [c("/resume"), "Continues this conversation’s team run; " + c("/resume <message>") + " also tells the PM something. Calls that were running start again."],
    [c("/resume <run id>"), "Continues that team run."],
    [c("/team abort"), "Ends the team run, running or stopped. Nothing of it goes into your folder."],
  ],
})}
${ul([
  `<strong>Budget.</strong> The run’s budget is the pipeline’s ${c("limits.max_run_*")}, counted over every member. When a limit is reached, the team stops and says so; ${c("/resume")} raises each limit it reached by the configured amount.`,
  "<strong>The team stops itself</strong> when the PM fails twice: nobody else can talk to you.",
  `<strong>Questions for the PM.</strong> A task out of review rounds or attempts, a task that fails the same way after two rounds of fixes, a whole result still failing after ${c("team.limits.max_task_attempts")} rounds of fixes, a planning that took ${c("limits.max_planning_rounds")} plans without agreement, a member that failed twice, or a question the techlead cannot answer goes to the PM. The PM answers it, which lets the work go on, or asks you.`,
])}`,
    },
    {
      id: "folder",
      title: "Worktrees, merges and your folder",
      html: `${ul([
  `Each member works in a Git worktree of its own, under AgentDuo’s data folder: ${c("<data>/agentduo/teams/<run id>/<member>/")}, where ${c("<data>")} is ${c("$XDG_DATA_HOME")} or ${c("~/.local/share")} on macOS and Linux, and ${c("%LOCALAPPDATA%")} (else ${c("%APPDATA%")}) on Windows. A task starts from the work merged so far.`,
  "AgentDuo takes a snapshot of your folder when you approve the brief (the base), and writes into it only to apply the result you accepted, or to undo it.",
  `The team’s commits are refs under ${c("refs/agentduo/team/<run id>/")} (the base, the integration branch, each task’s work), not branches. Members need not commit.`,
  "AgentDuo merges without a working tree. A conflict goes to the techlead, who resolves it in its worktree; a resolution that leaves a conflict marker is refused.",
  `Your ${link("docs/pipeline#gates", "gates")} run on every candidate and on the whole result.`,
  `${c("team.worktree.setup")} runs commands once in each new worktree (${c("npm ci")}, say); ${c("team.worktree.link")} shares folders your workspace ignores (${c("node_modules")}, say) with every worktree through a symlink. Both are empty by default: members install what they need.`,
  `Your ${c(".claude/settings.local.json")} is linked into each worktree, so your “always allow” rules hold there, and new ones are saved to your file.`,
  `Claude’s members edit with the permission mode you set (${c("/mode")}, Shift+Tab, ${c("--accept-edits")}), as in a pipeline’s implementation step; with Manual, each of their edits asks you. Codex’s members follow your Codex sandbox settings. ${link("docs/permissions#chat-settings", "Permission commands")}.`,
  "The worktrees are removed when the run is done or aborted; the refs stay.",
])}
${h3("apply", "Writing the result into your folder")}
${ul([
  `First AgentDuo keeps your folder as it is now (${c("refs/agentduo/team/<run id>/backup")}). Then it writes the changed, added and deleted files. Nothing is committed.`,
  "Only the result that passed the last check of the whole is written.",
  "If you changed the folder while the team worked, your changes are merged with the result. A clean merge is a result nobody tested, so the testers check it again as a whole before it is written; a conflict asks you (<em>Conflicts</em> above).",
  `When it is written the chat says how many files changed. ${c("git status")} and ${c("git diff")} show them.`,
])}
${h3("undo", "Undo")}
${ul([
  `${c("/team undo")} takes the latest team result written into this folder back out; ${c("/team undo <run id>")} a given run’s. The files are as they were before it was written.`,
  "It is refused when the folder changed since the result was written, and names the files, so nothing of yours is lost.",
  `In a terminal, ${c("duo team undo <run id>")} opens the chat with that command.`,
])}`,
    },
    {
      id: "groups",
      title: "Groups",
      html: `${p("Give members a " + c("group") + " (" + c("frontend") + ", " + c("backend") + "…) to split a bigger team:")}
${ul([
  "The one PM in no group is the head PM, the only one who talks with you. Each group has exactly one techlead, at least one worker and one checker, and at most one PM of its own. Every other member is in a group.",
  `Names follow the group: ${c("techlead-frontend")}, ${c("pm-backend")}, ${c("dev-frontend-1")}… A member’s ${c("name")} names it instead.`,
  "After you approve the brief, the head PM gives each group its part: what it builds and the criteria it answers for. The techleads plan their parts at the same time, each with tasks for its own group. A group’s PM checks its plan, the head PM the whole set, and you approve it once.",
  "A task’s review, decisions, answers and merge conflicts are its group’s techlead’s. Its reviewer comes from the same group first.",
  "Questions go up: a member → its techlead → its group’s PM → the head PM → you. A failure of the whole result goes to the groups that answer for the failing criteria.",
])}
${code(`team:
  members:
    - { role: pm, level: senior, cli: codex }                           # the head PM: pm
    - { role: techlead, level: senior, cli: codex, group: frontend }    # techlead-frontend
    - { role: dev, level: mid, cli: claude, count: 2, group: frontend } # dev-frontend-1, dev-frontend-2
    - { role: qa, level: mid, cli: claude, group: frontend }            # qa-frontend-1
    - { role: pm, level: mid, cli: codex, group: backend }              # pm-backend, the backend's own PM
    - { role: techlead, level: senior, cli: codex, group: backend }     # techlead-backend
    - { role: dev, level: senior, cli: claude, group: backend }         # dev-backend-1
    - { role: qa, level: mid, cli: claude, group: backend }             # qa-backend-1`, { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "rules",
      title: "The team’s rules",
      html: `${p("Each team keeps a " + c("RULES.md") + " of what it learned. Every run of that team reads it and adds to it.")}
${h3("rules-file", "Whose file it is")}
${ul([
  `${c("team.id")} names the team (default ${c("default")}). Its rules are in ${c("<data>/agentduo/team-rules/<folder key>/<team id>/RULES.md")}, where the folder key is your workspace folder’s name and a hash of its path.`,
  `The file lives apart from every run: a run, its worktrees, ${c("/team undo")} and their cleanup never touch it. Two teams (another id, or another folder) never share one.`,
  `A run keeps the team it started with, also if you change ${c("team.id")} before ${c("/resume")}. A team whose file cannot be created does not start.`,
])}
${h3("lessons", "How a rule is added")}
${ul([
  "An incident is something the team had to correct: a review that asked for changes, a failed check, a failed check of the whole result, a plan the PM sent back, a member reporting a disagreement or a result that differs from what you asked, you asking to change the brief, the plan or the result, or a planning, task or whole result that did not converge.",
  "Once the team settled it (the fix approved, the task merged, you approved), the head PM writes a short rule that would prevent it, or says why none is needed; one rule may answer several incidents of one cause. One PM turn covers every incident settled so far: while members work, it waits until they are idle, at most a minute.",
  "The result is written into your folder only once the lessons it owes are written.",
  `Rules are only appended, as ${c("R1")}, ${c("R2")}…, each with its source. Nothing in the file is deleted or rewritten, and lines you write yourself stay as they are.`,
  "Every member call is given the rules as the file holds them at that moment, a continued session too, so a rule added during a run reaches the calls after it, and the next runs. A member gets each rule’s id and text; the source stays in the file.",
])}
${h3("exceptions", "Exceptions")}
${ul([
  "A member for whom a rule does not fit its work asks for an exception: the rules, why, and what it would do instead. That work waits; the rest goes on.",
  "A group’s own PM may refuse it or pass it up. The head PM refuses it, or shows it to you with the reason, the alternative and the exact work it covers. When the PM cannot tell, it asks you first; your answer to that question is information and approves nothing.",
  "The question, <em>Exception</em>, has two options: <em>Approve for this work only</em> and <em>Refuse</em>. Only an option chosen with no words of your own decides. Words of your own, with an option or without, go to the PM, and the same proposal is asked again.",
  `A request you put off, close or leave unanswered is asked again when the run goes on (${c("/resume")}), never taken as a yes. ${c("/team status")} says how many wait for you.`,
  "An approved exception covers that work in that run only. The rule stays as written, and another task or a later run gets nothing of it.",
])}
${note(p("Only your answer to that very request grants an exception. No agent, no setting and no earlier answer can."))}`,
    },
    {
      id: "config",
      title: "Configuration",
      html: `${p("The team is " + c("team:") + " in the config, layered like every other key (" + link("docs/configuration#files", "where the files are") + "). A complete example:")}
${ex("config/team.yaml", { label: ".agentduo/config.yaml" })}
${table({
  caption: "team keys",
  head: ["Key", "Default", "What it sets"],
  rows: [
    [c("id"), c("default"), "The team’s name for its " + c("RULES.md") + ": lowercase letters, digits, " + c("-") + " or " + c("_") + ", at most 40."],
    [c("levels"), c("junior") + ", " + c("mid") + ", " + c("senior"), "Ranked lowest first: AgentDuo’s junior, mid and senior, then levels of your own in the order you write them. Each level has " + c("can_review") + " and a " + c("model") + " and " + c("effort") + " per CLI (" + c("claude") + ", " + c("codex") + "). A model left out or null is " + c("claude.model") + " or " + c("codex.model") + ", else the CLI’s own; an effort left out is the CLI’s own. Merged level by level."],
    [c("roles"), c("pm") + ", " + c("techlead") + ", " + c("dev") + ", " + c("qa"), "Each role has a " + c("kind") + " (" + c("pm") + ", " + c("lead") + ", " + c("worker") + ", " + c("checker") + ") and may have a " + c("description") + ". Merged role by role."],
    [c("members"), "AgentDuo’s team", "Each entry has a " + c("role") + ", a " + c("level") + " and a " + c("cli") + " (" + c("claude") + " or " + c("codex") + "), and may have " + c("count") + ", " + c("name") + ", " + c("group") + ", " + c("model") + ", " + c("effort") + " and " + c("args") + ". A list: a later file’s list replaces it whole."],
    [c("max_parallel"), c("3"), "Member calls at once. The PM’s turns do not count: you wait for them."],
    [c("limits.max_review_rounds"), c("3"), "Review rounds of one attempt of a task before the techlead decides."],
    [c("limits.max_task_attempts"), c("3"), "Attempts of one task (a retry, another worker, a fix of its tests) before the PM is asked; also the rounds of fixes of the whole result."],
    [c("worktree.setup"), c("[]"), "Commands run once in each new worktree."],
    [c("worktree.link"), c("[]"), "Folders your workspace ignores, shared with every worktree by a symlink: relative paths inside the workspace."],
  ],
})}
${h3("members", "Members, levels and roles")}
${ul([
  `${c("count")} makes several members: a PM or techlead is named after its role (and group), everyone else numbered per role across entries (${c("dev-1")}, ${c("dev-2")}…). ${c("name")} names one member (with a count of 1).`,
  `A member’s ${c("model")} and ${c("effort")} win over its level’s. Its ${c("args")} come after the ones every call of its CLI gets (${c("claude.args")}, ${c("codex.args")}).`,
  "A team needs exactly one PM in no group, exactly one techlead (one per group), and at least one worker and one checker (per group). Names are lowercase words; every role and level a member names must exist. Anything else is a config error, and no team starts.",
  `${c("team.roles.<role>.description")} says in one line (at most 300 characters) what a role does. Every team prompt lists it after the role’s members, and when a role that takes tasks has one, the techlead assigns by role as well as by level. Without it, the techlead sees only the role’s name.`,
  `A layer drops a role with ${c("null")}: ${c("team.roles.qa: null")}. Roles merge role by role, so without it a role of AgentDuo’s own, or one another file has, would come back. A later file may define the role again.`,
])}
${h3("identities", "Identity files")}
${p("Each member’s prompt carries its role’s " + c("IDENTITY.md") + ", its level’s " + c("IDENTITY.md") + " and its own " + c("AGENT.md") + ". Each is one whole text: the project’s file, else the user config’s (every project), else AgentDuo’s own.")}
${table({
  caption: "Identity files",
  head: ["Identity", "In the project", "In the user config folder"],
  rows: [
    ["A role", c(".agentduo/team/roles/<role>/IDENTITY.md"), c("team/roles/<role>/IDENTITY.md")],
    ["A level", c(".agentduo/team/levels/<level>/IDENTITY.md"), c("team/levels/<level>/IDENTITY.md")],
    ["A member", c(".agentduo/team/agents/<name>/AGENT.md"), c("team/agents/<name>/AGENT.md")],
  ],
})}
${ul([
  `The user config folder is the one that holds your user ${c("config.yaml")}, such as ${c("~/.config/agentduo/")}.`,
  "A file starts as AgentDuo’s text, and you add to it or rewrite it. Front matter and HTML comments are left out of the prompt.",
  "A role of your own with no file uses its kind’s text, and a warning says so. A level of your own with no file has none. A member’s " + c("AGENT.md") + " is optional.",
])}
${h3("running", "What reaches a team that is already working")}
${ul([
  "A team run keeps its makeup as it started: its roles, members, CLIs, levels and groups. New runs take a change.",
  "Each member’s model, effort and args follow the configuration in force from that member’s next call, in a run that is going or resumed: a member of the run with the same name, role and CLI takes them. This holds for a change saved in Settings → Team or in the files. The chat says which members changed, and what of the makeup the run keeps.",
  "A run keeps the identity texts it started with: a change to them applies to the next team run.",
  `More on when settings apply: ${link("docs/configuration#when-it-applies", "when a change applies")}.`,
])}
${p("Other keys a team uses: " + c("limits.max_planning_rounds") + " (4: plans a techlead may write for one brief before the planning goes to the PM), the budget " + c("limits.max_run_*") + ", " + c("gates") + ", " + c("quality_gates.blocking_severities") + " (which review findings block a task), " + c("limits.max_diff_chars") + " (the diff a reviewer gets) and " + c("display.usage_summary") + ". Every key: " + link("docs/config-reference", "configuration reference") + ".")}`,
    },
    {
      id: "desktop",
      title: "Settings → Team in the desktop app",
      html: `${p("Settings → Team edits the team (its members, roles and levels, and how many work at once) and the identity texts. It has two panels side by side, Team and Roles. Drag the divider between them to resize them; <em>Show</em>, with its <em>Team</em> and <em>Roles</em> buttons, hides either one (one always shows). In a narrow window they stack, Roles first.")}
${ul([
  "<strong>Roles</strong> lists every role with its kind (PM, Lead, Dev, Test), what it does and how many members have it; hovering a role marks its members in Team. <em>Add a role</em> opens a form with <em>Name</em>, <em>Kind</em> and <em>What it does</em> (up to 300 characters). A role’s name stays once it is made. Any role can be removed: one that members have asks first and takes them out with it. A role of AgentDuo’s own that you remove is saved as " + c("null") + ".",
  "<strong>Team</strong> lists the members as the team runs: <em>Talks with you</em> (the head PM), then each group, or <em>The team</em>. A row shows the member’s kind, names, role and level, what it runs on and whether it reviews others’ code, with buttons for its identity, to edit it and to remove it.",
  "<em>Add a member</em> opens a form: <em>Role</em> (from Roles, with what it does and <em>Edit role</em>), <em>Level</em> (or <em>New level…</em>, with <em>Reviews others' code</em>), <em>CLI</em>, <em>Model</em> and <em>Effort</em> (empty: the level’s), <em>Group</em> (<em>No group</em> or <em>New group…</em>), <em>How many</em> and <em>Name</em>, with a preview of the names it makes. <em>Add to the team</em> puts it in the list.",
  "A line above the list says <em>Ready</em>, or <em>Not ready yet: /team does not start with this team.</em> with what is missing, per group too. <em>At most at once</em> sets " + c("team.max_parallel") + ".",
  "When no file sets " + c("team.members") + ", the list starts empty and " + c("/team") + " runs AgentDuo’s team; <em>Start from agentduo's team</em> puts it in the list to change.",
  "<em>Save in</em> picks <em>This project</em> (" + c(".agentduo/config.yaml") + ") or <em>Every project</em> (the user config), and <em>Save the team</em> writes " + c("team.members") + ", " + c("team.roles") + ", " + c("team.levels") + " and " + c("team.max_parallel") + ". A team that could not start is not saved. A project’s team wins over the one for every project, so saving for every project while this project has its own asks whether to remove the project’s.",
  "The note button on a member’s row opens its role’s, its level’s and its own text, edited in place: <em>Where it is saved</em>, <em>Save</em>, <em>Back to the default</em>, <em>Open in editor</em>. <em>Write the default files into this project</em> writes AgentDuo’s " + c("IDENTITY.md") + " of every role and level the team uses into " + c(".agentduo/team") + ", where there is none yet.",
  c("team.id") + ", " + c("team.limits") + " and " + c("team.worktree") + " are not on this page: set them in a config file. " + c("limits.max_planning_rounds") + " is <em>Team planning rounds</em> under Configuration → <em>Rounds &amp; limits</em>.",
])}`,
    },
    {
      id: "run-files",
      title: "Where team runs live",
      html: `${table({
  caption: "What a team run keeps, and where",
  head: ["Where", "What"],
  rows: [
    [c("<runs>/teams/<run id>/"), "The run: " + c("state.json") + " (its state, which makes it resumable), " + c("config.json") + " (the configuration it started with), " + c("identities.json") + " (the identity texts it started with), " + c("logs/") + " (every member call and the gates’ output) and " + c("attachments/") + " (copies of your files). " + c("<runs>") + " is " + c(".agentduo/runs") + " by default: " + link("docs/data-diagnostics#runs-dir", "the runs directory") + "."],
    [c("<data>/agentduo/teams/<run id>/<member>/"), "Each member’s worktree, removed when the run is done or aborted."],
    [c("<data>/agentduo/team-rules/<folder key>/<team id>/RULES.md"), "The team’s rules, kept across runs."],
    [c("refs/agentduo/team/<run id>/"), "The run’s commits in the repository: the base, the integration branch, each task’s work, the backup and the result written."],
  ],
})}`,
    },
  ],
  related: ["docs/research", "docs/pipeline", "docs/questions", "docs/configuration#when-it-applies", "docs/config-reference"],
});
