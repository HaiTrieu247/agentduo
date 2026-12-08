export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Decisions, stop and resume",
  description: "When an AgentDuo run stops to ask you, what resume, revise, abort and decide later do for each reason, how Stop and Esc work, and how to resume a run from any interface.",
  lead: p("A run stops in two ways: it asks you (" + c("HUMAN_REVIEW") + "), or you stop it. Either way its state is saved, and it continues from the step it was in."),
  sections: [
    {
      id: "reasons",
      title: "When a run asks you",
      html: `${p("The decision names its reason. For some reasons the resume choice has a label of its own, which says what it does.")}
${table({
  caption: "Reasons a run stops for a decision, and what resume does",
  head: ["Reason", "When", "Resume does"],
  rows: [
    [c("clarification_required"), "The builder asked questions while planning, or Claude’s question in a step was put off, and nobody answered", "Nothing: the questions are answered, not decided. Answer them (the chat or the terminal asks them again, or " + c("duo resume --answers <file>") + "); the step then runs again with your answers. Only abort ends the run without them. " + link("docs/questions", "Questions from the agents") + "."],
    [c("max_planning_rounds"), "No approved plan within the mode’s plan versions", "Implements the latest plan, recorded as accepted by you."],
    [c("planning_stalled"), "The plan check blocked on the same issues as the one before, and the new plan resolved none of them", "<em>Implement latest plan</em>: implements the latest plan as it is, recorded as accepted by you; the issues stay listed. Revise with a note that settles them plans anew instead."],
    [c("requirements_conflict"), "Before any code: the plan check reported a contradiction, or the plan leaves a failing required gate out of scope while " + c("quality_gates.require_tests_pass") + " is on", "<em>Implement as planned</em>: implements the plan as it is, accepting the contradiction. Revise with a note that settles it plans anew instead."],
    [c("scope_expansion"), "A revised plan adopted a reviewer’s suggestion that lies outside the task", "<em>Approve wider scope</em>: approves what the plan adds to the task, and the verifier checks that plan. Revise with a note plans anew instead, for example to keep to the task."],
    [c("plan_ready"), "The plan is final and " + c("pipeline.plan_approval") + " asks for your approval (in deep runs, by default)", "Starts implementing."],
    [c("implementer_blocked"), "The builder reported it is blocked: a missing credential, a file or service it needs, a question only you can answer", "<em>Unblock and retry</em>: re-runs the implementation round, but only with something new (below)."],
    [c("no_progress"), "You resumed a blocked builder, and nothing it is given had changed since it stopped", "<em>Unblock and retry</em>: the same, once something changed."],
    [c("gates_failing"), "Required gates failed several rounds in a row (" + c("limits.max_consecutive_gate_failures") + ")", "Starts another fix round."],
    [c("critical_finding"), "The verifier reported a critical finding (with " + c("quality_gates.stop_on_critical_issue") + ")", "Starts another fix round."],
    [c("out_of_scope_critical"), "The review reported a critical problem outside the task’s scope", "<em>Keep the scope</em>: leaves those problems unfixed in this run and goes on: the fix round for the task’s own findings, " + c("DONE") + " naming them, or another review. Revise with a note brings them into the scope instead."],
    [c("preexisting_failures"), "Only problems that were there before the task still block: required gates that failed before the first plan, findings the verifier marked as pre-existing", "<em>Accept as pre-existing</em>: accepts them for this run. The run ends " + c("DONE") + ", naming them, or the verifier reviews once more first if it had not approved."],
    [c("fix_rounds"), "The review still blocks after the mode’s fix rounds: not done, nothing waived", "Allows as many fix rounds again as the mode gives, and starts the first of them."],
    [c("review_stalled"), "The review loop stalled again after the builder and the verifier switched sides", "<em>Unblock and retry</em>: starts another fix round, but only with something new (below). Nothing is waived: the findings stay open."],
    [c("verification_stale"), "The files or the gate configuration kept changing after the gates ran or the review approved, so the final check could not confirm the code", "<em>Verify again</em>: verifies the files as they are then: the gates run again, and the code is reviewed again if it changed. Stop whatever keeps changing them first."],
    [c("budget_exhausted"), "A limit of the run’s budget (" + c("limits.max_run_*") + ") was reached", "Gives each limit reached one more allowance and runs the step it stopped before. " + link("docs/pipeline#budget", "The run’s budget") + "."],
    [c("usage_limit"), "A CLI refused a call because its account reached a usage limit; nothing was retried", "Runs the step again. Resume once the limit has reset: the stop quotes the CLI’s message, which says when."],
    [c("agent_error") + ", " + c("orchestrator_error"), "An agent call failed after its retries, or AgentDuo hit an error", "Re-runs the failed step."],
    [c("max_review_rounds"), "Only in a run of an older AgentDuo", "Starts another fix round."],
  ],
})}
${h3("something-new", "When resume needs something new")}
${p("Running a blocked builder again with what it already had would repeat the same call at the same cost. So after " + c("implementer_blocked") + ", " + c("no_progress") + " or " + c("review_stalled") + ", resume runs another round only when something the builder is given has changed since it stopped:")}
${ul([
  "a note, with the decision or sent while the run waits (a note always counts);",
  "the workspace’s files;",
  "the plan, or the open findings;",
  "your answers to the agents’ questions;",
  "the implementation step’s settings, AgentDuo’s or its CLI’s own (such as a rule in " + c(".claude/settings.local.json") + ").",
])}
${p("With nothing new, nothing runs: the run keeps waiting (a blocked builder with " + c("no_progress") + ") and says what it needs. If you fixed something AgentDuo cannot see (a credential, a service, a tool), say so in a note. A failed call (" + c("agent_error") + ") is not a blocker: resume retries it as before.")}
${h3("accepted", "What resume accepts")}
${p("Resuming after " + c("requirements_conflict") + ", " + c("preexisting_failures") + ", " + c("out_of_scope_critical") + " or " + c("scope_expansion") + " is your acceptance: the run records it, and " + c("DONE") + " and the report name what you accepted. Nothing else is ever waived. Revise plans anew and clears what you had accepted.")}`,
    },
    {
      id: "answers",
      title: "Your answers",
      html: `${table({
  caption: "The four answers",
  head: ["Answer", "Effect"],
  rows: [
    ["Resume", "Continues as the table above says, optionally with a note for the agents. Its label names the choice for the reasons that have one."],
    ["Revise", "Goes back to planning with your note, which should settle the disagreement. After " + c("budget_exhausted") + " it raises the limits reached too."],
    ["Abort", "Ends the run. Its files stay; the working tree keeps whatever changes were made."],
    ["Decide later", "Leaves the run waiting. Answer it later from any interface."],
  ],
})}
${ul([
  `<strong>Terminal chat and a ${c('duo "<task>"')} run in a terminal</strong>: a menu shows the reason with Resume (or its label), Revise (with a note), views of the plan, the review, the plan feedback and the diff stat, Abort, and Decide later. ${kbd("Ctrl")}+${kbd("C")} at the menu also means Decide later.`,
  "<strong>Desktop app and VS Code</strong>: the decision appears above the composer, with a note field. It stays there when you switch conversations.",
  `<strong>Plain mode</strong> (CI, background, piped output): the run exits with code 2. Answer with ${c("duo resume --decision …")}, or with ${c("duo resume --answers <file>")} for ${c("clarification_required")}.`,
])}
${code(`duo resume --decision resume
duo resume --decision revise --note "Keep the public API; change only the parser"
duo resume 20261031-101500-add-refresh-tokens --decision abort`, { lang: "sh", label: "Terminal" })}
${note(p("Files waiting to be attached do not go with a decision. Send them with a message first (a note for the run’s next step), or choose Decide later and resume with a note."))}`,
    },
    {
      id: "stop",
      title: "Stop and Esc",
      html: `${table({
  caption: "What stopping does to each kind of work",
  head: ["Work", "Stopped with Esc or Stop", "Afterwards"],
  rows: [
    ["An answer", "It ends; nothing of it joins the conversation", "Ask again"],
    ["A discussion", "It ends; nothing of it joins the conversation", "Ask again"],
    ["A pipeline step", "The step ends; the run is saved as interrupted", c("/resume [note]") + " re-runs that step"],
  ],
})}
${ul([
  `In a pipeline run in the terminal (${c('duo "<task>"')}), ${kbd("q")} stops after the current step and ${kbd("Ctrl")}+${kbd("C")} stops now. A second ${kbd("Ctrl")}+${kbd("C")} ends the process at once; the exit code is 130.`,
  `Enter on an empty line only reminds you of ${c("/resume")}. ${c("/pipeline")} while a run is stopped starts a new run; the stopped one keeps its id and stays resumable.`,
  `Closing the chat, quitting the desktop app or reloading VS Code stops the current step the same way: decisions are deferred, unanswered permission prompts are denied, questions are put off (${link("docs/questions#interrupted", "what happens to them")}), the lock is freed, and the run stays resumable.`,
])}`,
    },
    {
      id: "resume",
      title: "Resuming a run",
      html: `${table({
  caption: "Ways to resume",
  head: ["Where", "How"],
  rows: [
    ["Chat", c("/resume") + " continues this conversation’s stopped or waiting run; " + c("/resume <note>") + " adds a note; " + c("/resume <run id>") + " picks another run, also one from an earlier session"],
    ["Terminal", c("duo resume") + " (the latest run) or " + c("duo resume <run id>")],
    ["Desktop app", "<em>Resumable runs</em> in the sidebar lists the project’s stopped and waiting runs; one click opens the run’s conversation and resumes it there"],
    ["VS Code", "<em>Resume This Conversation’s Run</em> in a tab’s title bar"],
  ],
})}
${ul([
  `Runs are shared: a run started in one interface can be resumed in another, in the same workspace. A run belongs to the conversation that started it, and ${c("/resume")} without an id never picks another conversation’s: ${link("docs/workspace#runs", "a run belongs to its conversation")}. A run belongs to its workspace too; resuming it from another folder is refused.`,
  `A resumed run keeps the configuration it started with (its ${c("config.json")}). ${c("duo resume --reload-config")} uses today’s ${c("config.yaml")} instead; Claude Code’s and Codex’s own settings always apply as they are now.`,
  `Settings changed in the chat that apply from the next call (model, effort, permission mode and the like) reach a resumed run too; settings that apply from the next run (${c("agents.*")}, ${c("pipeline.*")}, ${c("limits.*")}) do not. ${link("docs/configuration#when-it-applies", "When a change applies")}.`,
])}`,
    },
    {
      id: "conversation-vs-run",
      title: "Continuing a conversation is not resuming a run",
      html: `${p("Opening an earlier conversation (in the desktop app’s sidebar, VS Code’s Conversations view or with " + c("duo chat <id>") + ") lets you keep talking: the next question carries what was said. It does not restart any work. Resuming continues a pipeline run from its saved step; it does not need the conversation, nor the original attached files, which the run copied.")}`,
    },
  ],
  related: ["docs/pipeline", "docs/questions", "docs/workspace", "docs/cli#resume", "docs/conversations#history"],
});
