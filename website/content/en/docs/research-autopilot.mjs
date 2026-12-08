export default ({ c, link, code, p, ul, table, steps, note, h3 }) => ({
  title: "Research autopilot",
  description: "Let the autopilot answer the questions of research phases 2 and 3 by fixed rules, run the batches on this machine or on a server over SSH, and hand the run back to you at a limit.",
  lead: p("Phases 2 and 3 of a " + link("docs/research", "research run") + " stop for you about a dozen times: the run setup, the batches, contested contracts, the gate to the paper, the paper setup. The autopilot answers those stops for you by fixed rules, after one short form, until the paper is written or the run has to stop. It can run every batch on this machine or on a server over SSH, where AgentDuo copies the code, starts the runs, notices that they ended and brings their outputs back itself."),
  sections: [
    {
      id: "turn-on",
      title: "Turning it on",
      html: `${p("At the gate to the experiments (the question titled <em>Next phase</em> after the dossier), choose the plans to test and <em>Autopilot to the paper</em>. Chosen alone, it goes on with every frozen plan. A form of four questions follows; each takes an option, your own words, or both.")}
${table({
  caption: "The autopilot’s form",
  head: ["Question", "Options", "Your words"],
  rows: [
    ["<em>Where to run</em>", "<em>This machine</em> (also when AgentDuo itself runs on the server); <em>A server over SSH</em>", c("host:folder; setup") + ", for example " + c("gpu1:~/runs; conda activate exp") + ". The host is a name of your SSH config or " + c("user@host") + "; the folder defaults to " + c("~/agentduo-runs") + "; the setup is one line every run starts with."],
    ["<em>Hours</em>", "<em>12 hours</em>, <em>24 hours</em> or <em>72 hours</em> of runs in all; each run then stops after 2, 4 or 12 hours", "Other numbers, in English or Vietnamese: “30 h, 3 h per run, 2 at once”. How many at once applies to a server; on this machine " + c("research.limits.max_parallel_runs") + " decides."],
    ["<em>Budget</em>", "<em>20M tokens</em>, <em>50M tokens</em> or <em>100M tokens</em>, every agent’s, both CLIs", "Another number of tokens (" + c("80M") + "), or dollars (" + c("$40") + "): what Claude Code reports, since Codex reports no cost."],
    ["<em>Paper</em>", "<em>As the plans suggest</em> (English, LaTeX’s article, compiled here when " + c("latexmk") + " is installed); <em>Anonymous, for review</em>", "Its language, its length, a template in your folder, a venue."],
  ],
})}
${ul([
  "An answer AgentDuo cannot use (a host that is not a host name, a folder with other characters than letters, digits and " + c(". _ ~ / -") + ", no hours, no budget) asks the form again, with the reason at its top.",
  "The budget counts from what the run has used when you answer: its token or cost limit becomes what it used plus the form’s budget, and its calls and minutes get the configured allowance again (" + c("limits.max_run_agent_calls") + ", " + c("limits.max_run_minutes") + "; none by default). The hours of runs become the hours used so far plus the form’s.",
  "When the runs go to a server, one question follows the form: whether your SSH key logs in there (" + link("docs/research-autopilot#ssh-key", "below") + ").",
  "When the team has reviewers, one more question asks who approves the revision plan after the simulated review of the paper: <em>I will approve the revision plan</em> (the run waits for you there) or <em>Let autopilot approve</em> (it approves every item the critic proposes).",
])}
${p("From then on each decision it takes is marked as the autopilot’s and said in an <em>Autopilot: …</em> line of the chat. " + c("REPORT.md") + " has a section on the autopilot: its settings, how it ended, and every decision it took.")}
${h3("on-off", "/research autopilot on and off")}
${ul([
  c("/research autopilot off") + " hands every decision back to you at any time. The run asks you at each step again, where each batch runs too.",
  c("/research autopilot on") + " gives them back to the autopilot it had; a stopped run then goes on. What waits for you at that moment is asked again, and the autopilot answers it. A run without an autopilot yet asks the form first.",
  "In phase 1 it cannot be turned on: it starts at the gate to the experiments.",
])}
${h3("mid-run", "Turned on in the middle of phase 2")}
${p("The run setup you approved was written for you, so its batches may run where the autopilot cannot answer for them: on Colab, a cluster, or a server you run things on yourself. When it drives and the setup in force does not run every batch at its place, the autopilot writes its own version of that setup, with every batch at its place and its hours, and approves it. The batches that have not run yet (queued, or handed over to you with nothing brought back) are asked again under it, and it runs them there. Runs already done or running stay as they are.")}`,
    },
    {
      id: "answers",
      title: "What it answers, and what stays yours",
      html: `${p("Every stop of phases 2 and 3 is a request through the same path as your answer. When the autopilot drives, it answers the request at once by these rules, so every check AgentDuo makes on an answer still runs, and no question card is shown:")}
${table({
  caption: "The autopilot’s rules",
  head: ["Stop", "Its answer"],
  rows: [
    ["Run setup", "Approve. The advisor writes it without asking you; it runs every batch at the form’s place, hands nothing over (" + link("docs/research-autopilot#run-setup", "below") + "), with the form’s hours and time per run."],
    ["Evaluator check", "Run it on this machine."],
    ["A batch of runs (a confirmation, extended runs, a follow-up)", "Run it at the form’s place: <em>Run on this machine</em>, or <em>Run on</em> the server."],
    ["Development stops", "The dev target met: <em>Confirm</em> the best version. Stalled: <em>Change direction</em> the first time, <em>Confirm</em> the second (or stop the idea when there is nothing to confirm)."],
    ["A contested contract", "<em>Until agreed</em>; when that was already tried, <em>Leave contested</em>: the experiment ends without a verdict."],
    ["An experiment stopped at the fix limit", "<em>Until agreed</em>; when that was already tried, <em>Leave without a verdict</em>."],
    ["Gate to the paper", "Every experiment that has a verdict."],
    ["Paper setup", "Approve."],
    ["Revision plan after the simulated review", "<em>Approve all</em>, only when you let it."],
    ["The advisor’s own questions", "None are asked: the advisor is told to decide what it cannot know as a careful researcher would, and to say so."],
  ],
})}
${p("It <strong>never</strong> grants a deviation, raises a limit or deletes a file. These stay yours:")}
${ul([
  "the gate to the experiments, where you turn it on, the form, and the SSH key question;",
  "a fix of an experiment’s confirmation after its test results were seen, and in phase 3 a correction of an experiment’s code after its test results were seen: both are deviations;",
  "the revision plan, unless you let it approve it;",
  "the outputs of a batch you took to run elsewhere yourself;",
  "everything, while it waits for its server or after it handed the run back to you.",
])}`,
    },
    {
      id: "held",
      title: "When it hands the run back",
      html: `${p("A job that fails twice is started again after 5 minutes, then 15, then 45. After that, and at once in the other cases below, the autopilot is <em>held</em>: it says why in its line, and every decision is yours again until you send it on. In every case but the last, the run also stops.")}
${table({
  caption: "Why the autopilot hands the run back",
  head: ["Reason", "To go on"],
  rows: [
    ["A job still failed after its three retries", c("/resume") + " tries it again"],
    ["A limit reached: tokens, cost, agent calls, minutes, or hours of runs", c("/resume") + " raises it: a token, cost, call or minute limit by the configured " + c("limits.max_run_*") + " amount (with none configured, that limit is lifted), the hours of runs by as many hours again"],
    ["Esc", c("/resume")],
    ["The server out of reach for 30 minutes (its runs there go on)", c("/resume") + " looks at them again"],
    ["An experiment’s environment could not be installed in 3 batches in a row (it may need something only you can do there, such as a package only " + c("sudo") + " installs)", "Its next batch is asked of you; " + c("/resume") + " gives it 3 more tries"],
  ],
})}
${p(c("/resume") + " clears the hold and the autopilot drives again. " + c("/research autopilot on") + " clears it too, but raises no limit.")}
${h3("unattended", "Leaving it to run")}
${ul([
  "Closing the app or the terminal does not hold it: a conversation whose run the autopilot drives goes on by itself when it opens again, in any interface. It raises no limit when it does. A run held, or stopped with Esc, waits for " + c("/resume") + " instead.",
  "The desktop app keeps the computer from sleeping (the screen may) while such a run runs. While the app is in the background, a notification says when the run is done or why it stopped, unless you stopped it yourself.",
])}`,
    },
    {
      id: "server",
      title: "Running batches on a server over SSH",
      html: `${p("On a server, AgentDuo logs in with your SSH key only: it runs " + c("ssh") + " with " + c("BatchMode=yes") + ", so it never types or asks for a password. The server must run Linux or another Unix (AgentDuo runs " + c("sh") + " there) and have " + c("timeout") + " and " + c("rsync") + " (" + c("tar") + " instead, when AgentDuo runs on Windows).")}
${note(p("AgentDuo never makes a key, never changes anything in " + c("~/.ssh") + ", and never answers SSH’s own questions for you. You set the key up once; it only checks that it works."), "warning")}
${h3("ssh-key", "The SSH key question")}
${p("Right after a form that names a server, a question titled <em>SSH key</em> asks whether " + c("ssh <host>") + " logs in from this machine without a password. It is always yours: the autopilot never answers it, and until AgentDuo has logged in, the autopilot decides nothing and nothing runs on the server.")}
${table({
  caption: "Answers to the SSH key question",
  head: ["Answer", "What happens"],
  rows: [
    ["<em>Yes, it's set up</em>", "AgentDuo checks the server now; when the check passes, the autopilot goes on."],
    ["<em>Not yet, show me how</em>", "The guide below appears in the chat, then the question again with three options."],
    ["<em>Done, check it</em>", "After the guide: AgentDuo checks the server now."],
    ["<em>Run on this machine instead</em>", "The autopilot goes on, with every batch on this machine."],
    ["<em>Turn the autopilot off</em>", "The run asks you at each step again."],
  ],
})}
${p("Your words in that answer may name another server (" + c("host:folder; setup") + "); it is checked in place of the first. " + c("/research autopilot off") + " closes the question, and " + c("on") + " asks it again.")}
${h3("check", "The check")}
${p("AgentDuo makes sure that this machine has its copier (" + c("rsync") + ", or " + c("tar") + " on Windows), logs in to the server with your key, finds " + c("timeout") + " and the copier there, and makes the folder. You can run the same check yourself:")}
${code('ssh -o BatchMode=yes gpu1 "command -v rsync timeout"', { lang: "sh", label: "Terminal" })}
${p("Two paths printed, and no question asked: the key works.")}
${h3("guide", "The guide")}
${p("The guide is written for the system AgentDuo runs on, with your host in every command. Skip the steps you have done:")}
${steps([
  ["Look for a key you have", p(c("ls ~/.ssh/*.pub") + " (on Windows, " + c("ssh -V") + " and " + c("Get-ChildItem $env:USERPROFILE\\.ssh\\*.pub") + " in PowerShell, with how to add the OpenSSH Client if it is missing).")],
  ["Make a key", p(c('ssh-keygen -t ed25519 -C "agentduo"') + ", keeping the file it offers. A passphrase protects the key if the machine is lost; step 4 has it remembered.")],
  ["Put the key on the server", p(c("ssh-copy-id -i ~/.ssh/id_ed25519.pub <host>") + "; on Windows, which has no " + c("ssh-copy-id") + ", a PowerShell line that adds the key to " + c("~/.ssh/authorized_keys") + " there. It asks for your password on the server one last time, and the first login asks whether to trust the server’s host key: answer yes.")],
  ["Have the passphrase remembered", p("macOS: " + c("ssh-add --apple-use-keychain") + " and " + c("UseKeychain yes") + " in " + c("~/.ssh/config") + ". Windows: the " + c("ssh-agent") + " service set to start automatically, then " + c("ssh-add") + ". Linux: the desktop’s agent, or " + c('eval "$(ssh-agent -s)"') + " and " + c("ssh-add") + " in the shell you start AgentDuo from.")],
  ["A short name for the server (optional)", p("A " + c("Host") + " entry in your SSH config, with " + c("HostName") + ", " + c("User") + ", " + c("Port") + " and " + c("IdentityFile") + ".")],
  ["Check it the way AgentDuo will", p("The command above, with what each answer means and how to install what is missing on the server (" + c("sudo apt install rsync coreutils") + ", " + c("sudo dnf install rsync coreutils") + ", or its admin).")],
])}
${h3("failed-check", "When the check fails")}
${p("The run does not stop. AgentDuo shows the guide again with what it got and the step that likely fixes it, and asks the SSH key question again:")}
${table({
  caption: "What a failed check means",
  head: ["What it got", "Likely fix"],
  rows: [
    [c("Permission denied"), "The key is not on the server yet (step 3), or its passphrase is not remembered (step 4)."],
    [c("Host key verification failed"), "This machine does not know the server’s host key yet, or it changed: log in once with " + c("ssh <host>") + ", check it, and answer yes."],
    [c("Could not resolve hostname"), "The name is unknown here: write " + c("user@address") + " in your answer, or give it a " + c("Host") + " (step 5)."],
    [c("Connection timed out") + ", " + c("refused"), "The server does not answer there: its address, a VPN, or its port (step 5)."],
    ["The server lacks a program", "Install " + c("rsync") + " (or " + c("tar") + ") and " + c("timeout") + " there (step 6)."],
    ["This machine lacks a program", "Install " + c("rsync") + " here (macOS has it; Windows uses its own " + c("ssh") + " and " + c("tar") + ")."],
    ["The folder cannot be made", "Choose a folder you may write in: " + c("host:folder") + " in your answer."],
  ],
})}`,
    },
    {
      id: "transfers",
      title: "Copying and running on the server",
      html: `${ul([
  "AgentDuo copies the experiments folder into " + c("<folder>/<run id>/") + " on the server, leaving out each experiment’s " + c("runs/") + " folder, every " + c(".git") + " and every " + c(".venv") + " (an environment is made on the machine it runs on).",
  "From macOS and Linux it copies with " + c("rsync -az") + " over " + c("ssh") + ". From Windows it uses Windows’ own " + c("tar") + " through " + c("ssh") + ", since " + c("rsync") + " would read " + c("C:\\") + " as a host; the server then needs " + c("tar") + " instead of " + c("rsync") + ".",
  "Each run starts detached under a small wrapper of AgentDuo’s, in its own folder: " + c("cmd.sh") + " holds your setup line, a " + c("cd") + " into the command’s folder and the approved command as approved; " + c("run.sh") + " runs it under " + c("timeout") + ", writes " + c("stdout.log") + " and " + c("stderr.log") + ", and writes " + c("exit.json") + " when it ends. Everything is sent as a script on " + c("ssh") + "’s input, so nothing passes through a shell on your machine.",
  "Once a minute, one " + c("ssh") + " call looks at every running run: still running, ended (with its " + c("exit.json") + "), or lost.",
  "A server out of reach is said once and tried every minute; after 30 minutes the run stops, and its runs there go on. " + c("/resume") + " looks at them again.",
  c("/research abort") + " stops the runs on the server too: each wrapper ends its command and writes its exit record.",
])}
${p("Slurm, Colab and password logins are not driven. For those, keep the autopilot off for phase 2 and hand the batches over yourself (" + link("docs/research-experiments", "Experiments") + ").")}`,
    },
    {
      id: "results",
      title: "Results scored on your machine",
      html: `${p("Each ended run’s folder comes back to this machine (" + c("rsync") + ", or " + c("tar") + " through " + c("ssh") + " on Windows) and is scored here with the experiment’s frozen evaluator, as a run on this machine would be. You never copy a file or say that a run ended. The verdict is then computed from the contract’s rule as for any run: the autopilot decides how the work goes on, never what counts as a result.")}`,
    },
    {
      id: "run-setup",
      title: "The run setup and the hand-over",
      html: `${p("The run setup says where each experiment’s batches run (this machine, elsewhere, or the server), the hardware, the environment, the data, the time a run may take and the hours of runs in all. Its <strong>hand-over</strong> (" + c("handover") + ") applies to batches you run elsewhere yourself: <em>each</em> hands every batch over on its own; <em>together</em> hands several experiments’ batches over at once, with one runbook and one request for their outputs. Every hand-over writes " + c("experiments/RUNBOOK.md") + " and " + c("run_all.sh") + " for you to run them.")}
${p("Under the autopilot nothing is handed over: the setup it approves runs every batch at the form’s place, sets the hand-over to <em>each</em>, and takes the form’s hours and time per run. If the advisor’s setup says otherwise, AgentDuo writes the autopilot’s own version of it and approves that one. How the run setup works without the autopilot is on " + link("docs/research-experiments", "Experiments") + ".")}`,
    },
  ],
  related: ["docs/research", "docs/research-experiments", "docs/research-paper", "docs/config-reference#limits"],
});
