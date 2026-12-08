export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Questions from the agents",
  description: "When Claude Code, the planner, a team’s PM or the research advisor asks you something: the form, answering now, later or from a file, interruptions, and what an answer can change.",
  lead: p("When something only you know would change the scope or the result, an agent asks you before it goes on. It looks in the repository first and asks only what the repository cannot tell. A clear task goes straight to the plan: there is no separate requirements pass."),
  sections: [
    {
      id: "who-asks",
      title: "Who asks, and how",
      html: `${table({
  caption: "Where questions come from",
  head: ["Who", "How it asks"],
  rows: [
    ["<strong>Claude, inside a turn</strong>: a chat answer, a " + c("/discuss") + " turn, any pipeline step Claude plays", "Its own " + c("AskUserQuestion") + " tool: up to 4 questions at a time, each with 2 to 6 options, one choice or several, and room for your own words. Claude goes on in the same turn with your answers."],
    ["<strong>The builder while it plans</strong> (a pipeline run, either CLI)", "It ends a planning turn with questions instead of a plan. AgentDuo shows them at once, before any plan check or code, then runs the planning step again with your answers. It may ask this way at most 3 times in a run; after that, it plans on assumptions it states in the plan."],
    ["<strong>A team’s PM and the research advisor</strong>", "AgentDuo’s own askers in " + link("docs/team", "team mode") + " and " + link("docs/research", "research mode") + ", the only members who talk to you. Their questions and the approvals they ask for come in the same form. They may also ask an open question, with no options."],
    ["<strong>Codex in the chat or in " + c("/discuss") + "</strong>", "No form: " + c("codex exec") + " cannot ask in the middle of a turn, so Codex asks in plain text and you answer in your next message."],
  ],
})}
${ul([
  "A question from the builder while it plans is not a failed planning round: it adds no plan version and does not count toward a stalled plan. Every call is still budgeted and counted.",
  `In ${c("/discuss")}, only Claude’s turns have the form; what you chose also reaches Codex at the revision and the synthesis.`,
  "Members of a team never ask you: their questions go to their techlead.",
])}`,
    },
    {
      id: "form",
      title: "The form",
      html: `${p("Every question shows whole: its header, the question, and each option with its description. Under it:")}
${ul([
  "<strong>Choose one</strong>, or <strong>any number that apply</strong> when the question allows several.",
  "<strong>Your own words</strong>, in a field under the options. With a choice they are its details (<em>Only CPU</em>, then “32 cores, 128 GB”); alone they are another answer. An open question has only this field. Up to 4,000 characters.",
  "Nothing is chosen for you. <em>Submit answers</em> stays off until every question has an answer, and the form says what is missing.",
])}
${table({
  caption: "The form’s buttons",
  head: ["Button", "What it does"],
  rows: [
    ["Submit answers", "Sends your answers to the agent that asked."],
    ["Answer later", "Puts the question off. What that means depends on who asked: " + link("docs/questions#interrupted", "below") + "."],
    ["Don’t answer", "Tells Claude it got no answer, so it goes on without one. Only for Claude’s question while its call still waits."],
    ["Hide / Show", "Folds the form into a bar so you can read the conversation. Nothing is sent: the question keeps waiting, with what you chose and typed."],
  ],
})}
${ul([
  `<strong>Desktop app and VS Code</strong>: the form appears above the composer. In the desktop sidebar, a conversation with questions waiting shows how many.`,
  `<strong>Terminal chat</strong>: the form replaces the input line. ${kbd("↑")} ${kbd("↓")} move, ${kbd("Enter")} or ${kbd("Space")} chooses, ${kbd("←")} ${kbd("→")} go between questions, ${kbd("Esc")} is Answer later.`,
  `<strong>Plain mode on a terminal</strong> (${c("--plain")}): each question is a line. Reply with an option’s number (several, separated by commas, when it allows several), add details after a ${c("|")} (${c("2 | 32 cores")}), or write your own answer. ${c("other:")} starts words that are only a number. Enter alone answers later.`,
])}
${p("The agent gets the label you chose and your words, never an option’s description. Questions asked together do not depend on one another: one that matters only for some answer (“if it runs here…”) comes in the agent’s next turn.")}`,
    },
    {
      id: "answering",
      title: "Answering now or later",
      html: `${p("Answer in the interface you are using when the question appears. A question that waits is saved with the run or the conversation as soon as it is asked, and so is your answer as soon as you give it; reopening shows both.")}
${h3("nobody-answers", "When nobody can answer")}
${p("In CI, in the background or with output piped elsewhere, nobody can answer. Claude is then not offered its question tool, and a planning turn’s questions are saved: the run stops with the reason " + c("clarification_required") + " and exit code 2. Nothing is chosen for you.")}
${code(`duo status                          # the questions, their option ids, and an answers file template
duo resume                          # in a terminal: asks the saved questions again
duo resume --answers answers.json   # answers them from a file`, { lang: "sh", label: "Terminal" })}
${h3("answers-file", "The answers file")}
${p(c("duo status") + " prints the template for the request the run waits on. Fill in " + c("options") + " with option ids and/or " + c("other") + " with your own words, for every question:")}
${code(`{
  "requestId": "clq-3f9a2c1d7b40",
  "answers": {
    "q1": { "options": ["q1o2"], "other": null },
    "q2": { "options": [], "other": "only the API" }
  }
}`, { lang: "json", label: "answers.json" })}
${ul([
  "The file is refused, and the run keeps waiting, when it answers another request, names an option the question does not have, gives two options to a question that takes one, or leaves a question without an answer.",
  `${c("--answers")} and ${c("--decision")} do not go together, and ${c("--note")} is never read as an answer.`,
  `In the chat, ${c("/resume")} asks the run’s waiting questions again.`,
])}`,
    },
    {
      id: "interrupted",
      title: "When a question is interrupted",
      html: `${p(kbd("Esc") + ", Stop, closing the app or the terminal, and <em>Answer later</em> end the Claude call that was waiting on a question: AgentDuo never keeps a tool call alive. What happens next depends on where Claude asked.")}
${table({
  caption: "A question put off or interrupted",
  head: ["Where", "What happens"],
  rows: [
    ["A chat answer or a " + c("/discuss"), "The question is saved as interrupted and the turn is not restarted for you: ask again. Answers you had already given in a turn that then failed, was stopped or lost its process stay in the conversation and still reach both agents."],
    ["A pipeline step (Claude’s question)", "The question is still yours to answer. The run stops with " + c("clarification_required") + " and calls no agent; a plain " + c("resume") + " or " + c("--decision resume") + " does not get past it. Answer it in the chat (" + c("/resume") + "), the terminal (" + c("duo resume") + ") or with " + c("--answers") + ": the step then runs again with the question and your answer in its prompt. Only " + c("abort") + " ends the run without an answer."],
    ["The planner’s questions", "They stay saved, also across a restart, and are asked again when you resume."],
    ["A team’s PM or the research advisor", "The question stays saved with the run, which waits; " + c("/resume") + " in its conversation asks it again."],
  ],
})}
${p("An answer given in one attempt of a call reaches every later attempt of that call, so a retry never asks you twice.")}`,
    },
    {
      id: "effect",
      title: "What an answer can and cannot do",
      html: `${p("An answer is information. It goes to the agents it concerns, also in a session that goes on, and the run or conversation keeps it.")}
${ul([
  "It never widens the task, waives a gate or a review, raises a limit or the budget, or accepts a finding.",
  `If an answer would change the scope already agreed, the agent says so instead of acting on it (a builder implementing reports itself blocked), and the change goes through ${c("revise")} and your approval of the wider scope, as any other: ${link("docs/decisions-resume", "decisions")}.`,
  "There is no “always allow”: a question is never a permission prompt, and answering one allows no tool. " + link("docs/permissions#questions", "Questions and permission prompts") + ".",
  `For a builder that reported itself blocked, an answer you gave since counts as something new, as a note does, so ${c("resume")} runs it again.`,
])}`,
    },
    {
      id: "time",
      title: "Waiting time is not counted",
      html: `${p("While a question waits for you, the agent’s timeouts (" + c("limits.agent_timeout_sec") + ", " + c("limits.agent_idle_timeout_sec") + ") stop, and the time is taken off the pipeline’s minutes (" + c("limits.max_run_minutes") + ", " + link("docs/pipeline#budget", "the run’s budget") + "). A question and a permission prompt that wait at the same time are counted once.")}`,
    },
    {
      id: "settings",
      title: "Turning questions off",
      html: `${code("clarification:\n  enabled: false", { lang: "yaml", label: ".agentduo/config.yaml" })}
${ul([
  `${c("clarification.enabled")} is ${c("true")} by default. Set it in a config file, or in the desktop app under Settings → Configuration → Workflow roles → <em>Questions from the agents</em>. It applies from the next agent call.`,
  "Off, Claude is not offered its question tool, and the builder plans on assumptions it states in the plan instead of asking.",
  `It is independent of ${c("claude.permission_prompts")}: with questions on and permission prompts ${c("deny")}, Claude still gets the form, while every other tool request is denied as before. AgentDuo adds no permission mode, rule or flag for it.`,
])}
${note(p("The keys: " + link("docs/config-reference", "configuration reference") + "."))}`,
    },
  ],
  related: ["docs/decisions-resume", "docs/permissions", "docs/pipeline", "docs/team", "docs/research"],
});
