export default ({ c, link, code, p, ul, table, steps, note, h3 }) => ({
  title: "Experiments",
  description: "Research phase 2: the contract and the frozen protocol, development on the dev split, one confirmation on test, batches you approve, and verdicts agentduo computes from the metrics.",
  lead: p("Phase 2 turns each frozen plan you choose into an experiment. Its protocol is fixed before any code of the method, the method is developed on the dev split only, the chosen version runs once on the test split, and agentduo computes the verdict from the metrics with the frozen rule. Nothing runs that you did not approve, one batch at a time or through the run setup."),
  sections: [
    {
      id: "gate",
      title: "The gate into phase 2",
      html: `${p("Once you have signed the dossier and " + c("REPORT.md") + " is written, a research run with at least one frozen plan asks <em>Next phase</em>. Choose the frozen plans to test (the question lists up to four), or <em>Stop here</em>: the run ends with the dossier as it is. The same question offers the autopilot, which answers the later stops for you; chosen alone, it goes on with every frozen plan (" + link("docs/research-autopilot", "Research autopilot") + ").")}
${ul([
  "Only a frozen plan can be chosen. Its plan already says which result would support the idea and which would refute it, written before any result existed, and phase 2 holds the experiment to that.",
  `You can put the question off: ${c("/resume")} asks it again. On a run that stopped here, ${c("/research continue")} asks it again (also on a run that ended phase 1 before phases 2 and 3 existed). Contested plans are asked about first (${link("docs/research", "Research mode")}).`,
])}`,
    },
    {
      id: "run-setup",
      title: "The run setup",
      html: `${p("Right after the gate, the advisor asks where and how the runs go, then writes a run setup you approve (<em>Approve</em>) or send back with your words (<em>Ask for changes</em>). It asks first where the runs go (this machine, Colab, a server or a cluster of yours; you can write the hardware there with your choice), then only what your answer leaves open.")}
${table({
  caption: "What a run setup holds",
  head: ["Part", "What it says"],
  rows: [
    ["This machine", "Its hardware (agentduo reads the system, the CPU and the memory itself, never the GPU; none when no experiment runs here), the environment to run in (an existing conda environment, or one the engineer makes), notes."],
    ["Elsewhere", c("none") + ", " + c("colab") + ", " + c("server") + " or " + c("cluster") + ", how one runs there, and its hardware."],
    ["Per idea", "Where its development runs and where its confirmation runs, and the code’s form: " + c("scripts") + ", " + c("notebook") + " or " + c("slurm") + ". The setup and its question still call these places “pilot” and “full”: the pilot place is where the asset batch and the development batches run, the full place where the confirmation, the extended runs and any follow-up run."],
    ["Hand-over", "For batches run elsewhere: " + c("each") + " on its own as soon as it is ready, or " + c("together") + " (" + link("docs/research-experiments#handover", "below") + ")."],
    ["Data", "Where the data comes from and where it goes."],
    ["Time limits", c("max_run_minutes") + ": how long one run on this machine may take (null: no limit). " + c("max_compute_hours") + ": the hours of runs on this machine in all, set only when you ask for a limit (null: " + c("research.limits.max_compute_hours") + ", no limit by default)."],
  ],
})}
${ul([
  "Approving the setup approves the development work of the ideas it covers: the evaluator check, the asset batch and every development batch start without a question. They still appear in the chat, each batch as a document listing every command. When the setup puts development elsewhere, you still run those batches there and bring their outputs back. The confirmation, the extended runs and any follow-up are asked about one batch at a time.",
  "The evaluator checks and the scoring always run on this machine, even when no experiment does: the frozen evaluator scores every run here.",
  "Your words to the advisor can lead to a new setup version. You approve it again; it applies to the batches that have not run, and approving it asks again about each waiting batch it moves to another place.",
  `When this machine’s hours reach the setup’s limit, no new run starts there and the run stops; ${c("/resume")} raises the limit by one more allowance.`,
])}`,
    },
    {
      id: "experiments",
      title: "An experiment and who works on it",
      html: `${p("Each chosen idea becomes an experiment named after it (" + c("I1") + ", " + c("I3") + "), with a folder of its own in the dossier. Three roles work on it, each call running in that folder:")}
${table({
  caption: "Who does what in an experiment",
  head: ["Role", "Writes", "Where"],
  rows: [
    ["PI", "The contract and the evaluator; each development round’s proposal; the evidence for the brief at the end of the phase", c("eval/")],
    ["Engineer", "The code, the asset batch and each batch of runs, with the environment the code needs", c("code/")],
    ["Critic", "Checks the contract, reviews the assets and each development round, audits each batch on test", "reads everything; writes nothing"],
  ],
})}
${ul([
  "Each experiment has one engineer, assigned in turn among the team’s engineers. A team with no engineer has its scouts write the code, and phase 2 tells you so once.",
  "A critic is chosen on another CLI than the author’s whenever the team has a critic there, so the CLI that wrote a piece of work does not judge it.",
  "agentduo keeps its own copies (the frozen evaluator, every saved copy of the code) in the research run’s own folder under the runs folder, not in the dossier: editing " + c("eval/") + " or " + c("code/") + " in the dossier cannot change what was frozen or what ran.",
])}
${code(`research/<slug>/
  EXPERIMENTS.md          every batch, run, metric, review and verdict, and the evidence for the brief
  experiments/
    ASSETS.md             the asset ledger: every asset, its version and its files' SHA-256
    RUNBOOK.md            written when batches are handed over to run elsewhere
    run_all.sh            every command of those batches, in order
    I1/
      eval/               the PI's evaluator, with a sample output and a wrong one
      code/               the engineer's code; development batches run here
      DEVELOPMENT.md      every development round
      frozen/B9.sha256    the files batch B9 checks before it runs
      confirm-B9/         the selected version's saved copy, restored for its confirmation
      runs/R31/           one run: outputs/, metrics.json, score.log, its logs`, { label: "The dossier in your folder" })}
${p("Each run is also a row in the chat: its id, experiment, name and seed, its state and its metrics. Opened, it shows its command, the folder it runs in, its own folder, its batch, where it runs, its exit code and, when it failed, why.")}`,
    },
    {
      id: "contract",
      title: "The contract",
      html: `${p("Before any code of the method, the PI writes the experiment’s contract: how the idea will be judged. The method is not part of it, and nothing about the method changes it.")}
${table({
  caption: "What a contract fixes",
  head: ["Part", "What it fixes"],
  rows: [
    ["The brief’s comparisons", "Each comparison of the approved brief (" + c("Q1") + ", " + c("Q2") + "…) this experiment settles, mapped to the core runs and metrics that settle it, and how"],
    ["Metrics", "Each metric’s key in " + c("metrics.json") + ", what it measures, which way is better, and its reference implementation"],
    ["Runs", "Each required run: a " + c("baseline") + ", the " + c("idea") + " or an " + c("ablation") + "; " + c("core") + " (settles the prediction) or " + c("extended") + " (ablations, more datasets, run after the verdict)"],
    ["Datasets", "Each dataset’s source, version and license, what the protocol needs of it, and its dev files and test files"],
    ["Baselines", "Each baseline’s implementation at a pinned version, and the published number it must reproduce"],
    ["Primary metric", "The metric development follows, across which datasets, and the smallest gain that counts (" + c("min_gain") + ")"],
    ["Constraints", "Conditions that must hold, such as the quality loss allowed while memory goes down"],
    ["Seeds", "The dev seeds, the check seeds, the number of test seeds, and whether seeds are aggregated by the mean or the median"],
    ["Tuning", "The same search and budget for the method and every baseline, on dev"],
    ["The rule", c("supports") + " and " + c("refutes") + ", each a list of clauses such as " + c("idea.peak_mb < baseline.peak_mb - 5")],
    ["Evaluator", "A command in " + c("eval/") + " that reads a run’s outputs (" + c("{outputs}") + ") and writes " + c("metrics.json") + " (" + c("{metrics}") + ") for a split (" + c("{split}") + "), with a sample output and a deliberately wrong one"],
  ],
})}
${p("The core is the smallest set of runs that settles the prediction: the method and the strongest baselines on the main datasets. Every run the rule names must be core. A comparison often needs several measurements: “Can we reduce peak memory while preserving quality?” needs both peak memory and quality, against the agreed baseline, on the same data. A lower memory reading alone settles half of it, so the support rule must include every condition of the joint claim. Several ideas can contribute to one comparison.")}
${h3("contract-check", "The contract check")}
${p("A critic on another CLI checks the contract against the frozen plan and the field protocol: the rule says what the plan’s <em>supports</em> and <em>refutes</em> say, no looser; the evaluator computes the metrics as defined; no extended run is used in the rule. It passes the contract or asks for a revision, up to " + c("research.limits.max_contract_rounds") + " versions (2, or " + c("until_agreed") + ": versions go on until one passes, and stop once two in a row leave no fewer problems). A revision changes only what the issues ask for, names the parts it changed (the files of " + c("eval/") + " are compared by digest), and the critic reviews those changes, shown line by line.")}
${p("A contract still not passed at its last version is contested, and you are asked <em>Contracts</em>:")}
${table({
  caption: "Answers to Contracts",
  head: ["Answer", "What happens"],
  rows: [
    ["<em>One more version</em>", "The PI writes one more; still not passed, you are asked again"],
    ["<em>Until agreed</em>", "Versions go on until the checks pass one, or stop once two in a row leave no fewer problems"],
    ["<em>Leave contested</em>", "The experiment ends without a verdict"],
  ],
})}
${p("With several contested contracts, a second question asks which of them the PI revises. Your words go to the PI with the next version; words alone ask for one more version. Phase 2 does not end before every contested contract was asked about.")}`,
    },
    {
      id: "frozen-protocol",
      title: "The frozen protocol",
      html: `${p("A result means something only if the way it is measured was fixed before it was seen. If the evaluator, the rule, the data or a baseline could change after the results, a method could be made to win by changing what winning means. So agentduo freezes them before development starts, and every later step is checked against the frozen copy.")}
${steps([
  ["The evaluator check", p("agentduo copies " + c("eval/") + " out of your folder and runs the evaluator, on this machine, on the PI’s sample output and on its wrong output. The sample must yield every metric. The wrong output, scored as if every run had produced it, must not satisfy the <em>supports</em> rule: a rule that a wrong result passes tests nothing. A failure goes back to the PI as a new contract version. In the develop flow this check runs at once under the run setup.")],
  ["The assets", p("The engineer fetches the data, the baselines and the metrics’ implementations in an asset batch (" + link("docs/research-experiments#assets", "below") + "), and a critic reviews it.")],
  ["The freeze", p("The contract, the evaluator (a copy and its digest) and the assets (their versions and their files’ SHA-256) are frozen together. " + c("experiments/ASSETS.md") + " lists every asset.")],
])}
${p("Every run is scored by the frozen copy of the evaluator, in its own folder, never by " + c("eval/") + " in your workspace. If " + c("eval/") + " changes there after the freeze, agentduo warns once and goes on with the frozen copy.")}
${h3("field-protocol", "The field protocol (PROTOCOL.md)")}
${p("The field’s standard practice is written down as " + c("PROTOCOL.md") + ": your project’s " + c(".agentduo/research/PROTOCOL.md") + ", else " + c("research/PROTOCOL.md") + " beside your user " + c("config.yaml") + ", else agentduo’s own, written for empirical machine learning after the REFORMS reporting standard, the NeurIPS paper checklist and Kapoor and Narayanan’s leakage taxonomy. Each " + c("## <slug>") + " heading is an item. The PI, the engineer and the critic get it in every phase 2 call (it is read at each call, so an edit reaches the next one), and a critic’s finding names the item it rests on; agentduo refuses an item the file does not have.")}
${table({
  caption: "The items of agentduo's own PROTOCOL.md",
  head: ["Item", "What it asks"],
  rows: [
    [c("data"), "Each dataset with its source, version, each file’s checksum and its license; what the protocol needs of it checked before the freeze"],
    [c("split"), "Dev and test fixed before development by the field’s practice (by time for a stream, by group when samples share a source); test examples, labels and performance kept out of development"],
    [c("leakage"), "Nothing from test, or from the future in a stream, reaches the features, preprocessing statistics, tuning or the choice between models"],
    [c("baselines"), "The authors’ code or a maintained library at a pinned version, reproducing a published number; a reimplementation only when none exists, marked homemade"],
    [c("metrics"), "A reference implementation, or a test against one on a small known case; a variant never carries the metric’s name"],
    [c("tuning"), "The same search and budget for every method, on dev only"],
    [c("seeds"), "The same seeds for every method, mean and spread reported; no claim rests on one seed"],
    [c("stats"), "The rule names how methods are compared: paired, with an interval or a test, and a margin a difference must exceed"],
    [c("compute"), "Time and memory measured the same way for every method, data preparation apart"],
    [c("reporting"), "Every confirm run reported, failed ones too; development results reported as development, never as the evidence"],
  ],
})}
${p("For another field, write your own " + c("PROTOCOL.md") + ": it replaces agentduo’s as a whole.")}
${h3("assets", "The assets and their ledger")}
${p("Once the contract and its evaluator have passed their checks, the engineer writes the scripts that fetch the assets and an asset batch, which the run setup covers. Its runs download the data, prepare the split, install the baselines and run each check the protocol names: a baseline reproduces its published number, a metric matches its reference on a small case, a dataset holds what the protocol needs. Each run writes " + c("assets.json") + " into its outputs: each asset’s version as found and each file’s SHA-256.")}
${ul([
  "agentduo records them in the asset ledger, " + c("A1") + ", " + c("A2") + "…: kind (" + c("dataset") + ", " + c("baseline") + ", " + c("metric") + ", " + c("library") + "), source, version, checksums, checks, and whether it is homemade. The paper can point to them (" + c("\\ev{A1}") + ").",
  "A critic reviews the batch against the protocol: provenance, the checks passed, the data holds what the contract needs. agentduo shows it what it found missing itself, and the critic cannot pass the batch while any of it stands.",
  "A baseline that does not reproduce its number, or a dataset short of what the protocol needs, goes back to the PI as a revision of the contract, before any development. A wrong download or install goes back to the engineer as a fix.",
])}
${h3("frozen-files", "The frozen files check")}
${p("Before every later batch, where that batch runs, the first step is a run named " + c("frozen files check") + ": the protocol’s data files and the code the batch runs are compared with the SHA-256 listed in the experiment’s " + c("frozen/<batch>.sha256") + ". On this machine agentduo checks them itself; on a server and in " + c("run_all.sh") + " it is " + c("sha256sum -c") + " (or " + c("shasum -a 256 -c") + "). A file that changed or is missing stops the batch before any of its runs: the engineer gets the log and proposes the batch again.")}`,
    },
    {
      id: "development",
      title: "Development on dev",
      html: `${p("Choosing a method is a kind of fitting: every comparison made to pick a version uses the data it is made on. If that data were the test split, the winner’s test score would be biased upward and would no longer estimate how the method does on new data. So development reads the dev split only, and the test split is read by the confirmation, by the version development chose.")}
${ul([
  `Every run command takes ${c("{split}")}, ${c("{seed}")} and ${c("{out}")}: agentduo fills in ${c("dev")} in development and ${c("test")} in the confirmation, each seed of the protocol, and the run’s output folder. The evaluator gets the same ${c("{split}")} and scores only the split its run was for.`,
  "A development command that names a test file of the protocol is refused, and the engineer writes it again.",
  "agentduo cannot make a file unreadable to code it runs. What it checks: the commands’ names, the frozen checksums, and the critic’s reading of the code, the logs and what reached the PI or the engineer.",
])}
${p("Development goes in rounds:")}
${steps([
  ["The PI’s proposal", p("A version name (" + c("v2") + ", " + c("v3") + "…), what the last round showed, citing a file of the experiment (a log line such as " + c("runs/R12/stderr.log:40") + "), the one change to make, and the measurement that would show whether it helped. Round 1 implements the idea as the frozen plan describes it.")],
  ["The engineer’s code and batch", p("The engineer builds the version in " + c("code/") + " and gives one command per core run. agentduo saves a copy of " + c("code/") + " (environments and caches left out) with each file’s SHA-256, and runs every core run on the dev seeds; the frozen files check makes sure the code that runs is that copy. A baseline measured by an earlier accepted round under the same protocol is reused, not run again.")],
  ["The scores", p("The frozen evaluator scores every run. A promising candidate (any while no version is selected yet, or one that would beat the selected version on the first seeds) also runs on the protocol’s check seeds, with the baselines it lacks there, before anything is decided.")],
  ["The critic’s review", p("Correctness and the field protocol: test touched, tuning unequal, a leak. " + c("good") + " closes the round, " + c("fix") + " sends it back to the engineer within the round, " + c("bad") + " rejects its scores.")],
  ["The close", p("agentduo compares the round with the selected version, updates " + c("experiments/<idea>/DEVELOPMENT.md") + " and goes on to the next proposal, or stops to ask you.")],
])}
${p("These batches run without a question: the run setup you approved covers them, and their hours have no limit unless you set one. Every round, with its change, its numbers and why it was kept or not, is in " + c("DEVELOPMENT.md") + ".")}
${h3("selection", "How agentduo selects a version")}
${p("agentduo selects, not an agent. It compares each accepted round with the version selected so far on dev, paired by seed: the same seeds for both.")}
${ul([
  "Each version has a class: 2 when the support rule and the constraints hold on dev (the dev target), 1 when the constraints hold, 0 otherwise. A higher class replaces the selected version.",
  `In the same class, a version replaces it only when its paired gain in the primary metric, in the metric’s better direction, reaches the contract’s ${c("min_gain")}. A tie keeps the earlier version. The first accepted round becomes the reference.`,
  "Picking the best of noisy numbers rewards luck. A fixed minimum gain on paired seeds keeps noise from choosing the method: a one-seed win that disappears on the check seeds leaves the selected version in place.",
  `A round that brings a higher class or a gain that counts resets the patience. After ${c("research.limits.dev_patience")} closed rounds in a row without either (3), development has stalled. A fix inside a round does not count as a round.`,
])}
${p("Instead of a round, the PI can say that the frozen protocol cannot stand (an unusable dataset, an unsuitable baseline). The PI writes the protocol’s next version (one more version is allowed for it), which is checked, its assets fetched and frozen again; then agentduo measures the selected version again under it, from its saved copy restored in " + c("remeasure-<batch>/") + ", on every dev and check seed, before the next round.")}
${h3("dev-decision", "Your decision at a target or a stall")}
${p("When the selected version meets the dev target, or development stalls, the advisor first tells you how development went (the rounds, and a link to " + c("DEVELOPMENT.md") + "). Then you are asked <em>I1 development</em>:")}
${table({
  caption: "Answers to the development question",
  head: ["Answer", "What happens"],
  rows: [
    ["<em>Confirm v2</em>", "The selected version’s saved copy goes to the confirmation on test (offered when it has a saved copy). The batch is shown to you first."],
    ["<em>More rounds</em>", "Development goes on and the patience starts again. You are asked again when another version meets the target or development stalls."],
    ["<em>Change direction</em>", "The PI proposes a larger change of the method; the protocol stays."],
    ["<em>Stop this idea</em>", "The experiment ends here, with no verdict."],
  ],
})}
${p("Your words go to the PI with your choice; words alone mean <em>More rounds</em>, with them. Everything shown here is a development result: only the confirmation on test is evidence.")}`,
    },
    {
      id: "confirmation",
      title: "Confirmation on test",
      html: `${p("<em>Confirm</em> records the chosen round, its saved copy and its protocol version as the method. agentduo builds the confirm batch itself:")}
${ul([
  "The saved copy is checked against its digest and restored into " + c("confirm-<batch>/") + " beside " + c("code/") + " (so relative paths such as " + c("../data") + " still hold). What " + c("code/") + " holds by then plays no part. A copy that is missing or changed leaves the confirmation pending; agentduo looks again when the run resumes.",
  "Every core run runs on every test seed of the protocol, with " + c("{split}") + " set to " + c("test") + ".",
  "The batch is asked about like any other (" + link("docs/research-experiments#batches", "below") + "), without <em>Send it back</em>: its commands are the selected round’s own.",
  "On this machine or a server, a run that crashed, was lost or ran out of time runs once more as it was (the same copy, seed and split) in the same batch. That adds no look at test.",
  "agentduo computes the verdict from the core runs alone (" + link("docs/research-experiments#verdicts", "Verdicts") + "). A missing measurement, named by run, seed and metric, makes it inconclusive.",
  "A critic audits the confirmation against the code, the logs and the outputs.",
])}
${h3("test-looks", "Why a look at test counts")}
${p("Every scored batch on test is a look at the test results, and agentduo counts them per experiment. A look is harmless as long as nothing changes because of it. Once test results inform a change of the method, its settings, the protocol or the choice of candidate, the test split has become part of the selection, and a new confirmation on the same test data no longer estimates performance on unseen data. agentduo records any such change as a deviation or an exposure (" + link("docs/research-experiments#deviations", "below") + ").")}
${h3("extended", "The extended runs")}
${p("After a confirmation the audit found sound, the extended runs the contract named (ablations, more datasets) run the same way: the engineer proposes them from a saved copy of " + c("code/") + ", they run in " + c("extended-<batch>/") + " on the test seeds, you approve the batch, and a critic reviews it. Their values go beside the verdict and never change it. Skipped, judged unsound by their review, or still needing a fix at the limit, they are left out and the verdict stays, with a note.")}`,
    },
    {
      id: "deviations",
      title: "Deviations and exposures",
      html: `${p("Two records keep the confirmation honest after test results have been seen. Both have ids the paper must cite.")}
${table({
  caption: "Deviations and exposures",
  head: ["Record", "What it is", "When it is made"],
  rows: [
    ["Deviation (" + c("D1") + ", " + c("D2") + "…)", "A change of the confirmed code after a confirm run was scored", "When the audit asks for a fix of the confirmation and you let it go on (" + link("docs/research-experiments#fix-limit", "Fixes") + "), or a simulated review’s correction you allow. The changed code runs as a new confirm batch you approve; the deviation is recorded once that batch has run, with the files changed, the audit’s findings and the verdict before it. A confirmation whose environment could not be readied and whose engineer changed files to mend it is one too."],
    ["Exposure (" + c("X1") + ", " + c("X2") + "…)", "Test information that reached development", "A critic finds a leak in a development round (its scores are rejected); a correction is allowed after the confirmation’s test results were seen; a simulated review asks for work built on test results the reviewers read."],
  ],
})}
${ul([
  "The verdict before a deviation stays on record beside the new one.",
  "An exposure is keyed by the SHA-256 of the held-out files, so every experiment on the same test files sees it, also after a resume, and renaming a file does not clear it.",
  "A verdict on test files an exposure covers is exploratory: it is kept and reported with that label, and the comparison of the brief it would answer stays unanswered. Only fresh held-out observations, disjoint from what informed the change, give an independent confirmation.",
])}
${note(p("agentduo compares held-out files by their SHA-256. A reshuffled or re-encoded copy of the same samples is a new file to it, so data you present as fresh must really be new observations."), "warning")}`,
    },
    {
      id: "batches",
      title: "Batches and runs",
      html: `${p("A batch is a list of runs, each with what it is for and its command exactly as it will run. Only the listed commands run; a changed command is a new batch.")}
${table({
  caption: "The kinds of batches in the develop flow",
  head: ["Batch", "Proposed by", "Runs at", "Approved by"],
  rows: [
    ["Evaluator check", "agentduo", "this machine", "the run setup"],
    ["Assets", "the engineer", "the development place", "the run setup"],
    ["Development round", "the engineer (agentduo for the check seeds and remeasures)", "the development place", "the run setup"],
    ["Confirmation", "agentduo (the engineer for a deviation or a follow-up)", "the confirmation place", "you"],
    ["Extended runs", "the engineer", "the confirmation place", "you"],
  ],
})}
${p("A batch you approve is a question, <em>Batch B9</em>, that lists every run and its command, and the environment the code needs:")}
${table({
  caption: "Answers to a batch question",
  head: ["Answer", "What happens"],
  rows: [
    ["<em>Run on this machine</em>", "The runs start here, at most " + c("research.limits.max_parallel_runs") + " at once (1)"],
    ["<em>I'll run them on the server</em>", "Named after the setup’s elsewhere (the colab, the server, the cluster): you run them there and bring the outputs back"],
    ["<em>Run on</em> a host", "The autopilot’s server over SSH (" + link("docs/research-autopilot", "Research autopilot") + ")"],
    ["<em>Send it back to</em> the engineer", "It proposes the batch again; your words say what to change. Not offered for agentduo’s own confirmation"],
    ["<em>Skip this batch</em>", "The experiment ends without it. A skipped follow-up closes the follow-up; skipped extended runs leave their values out"],
  ],
})}
${p("The place the approved setup gives is offered first; the other place only when the setup uses it. Your own words alone go to the advisor, and the batch waits until it has answered: it answers a question, writes a new run setup for a change of where or how the runs go, or sends the waiting batch back to its engineer with what to change. Then the batch is asked again. The advisor never approves runs.")}
${h3("this-machine", "On this machine")}
${ul([
  `Each run starts detached under a small wrapper of agentduo’s, which writes ${c("stdout.log")}, ${c("stderr.log")} and, when the command ends, ${c("exit.json")} in ${c("runs/R31/")}. It stops a run after the setup’s ${c("max_run_minutes")}, when there is one.`,
  `A run outlives Esc, a closed app and a stopped research run. The next ${c("/resume")} reads ${c("exit.json")}, waits for a wrapper still alive, and marks a run whose wrapper is gone without a record ${c("lost")}. ${c("/research abort")} kills the runs.`,
  `The frozen evaluator then scores each finished run: ${c("metrics.json")} and ${c("score.log")} in its folder.`,
])}
${h3("elsewhere", "Elsewhere: the runbook")}
${p("For a batch you run elsewhere, agentduo writes " + c("experiments/RUNBOOK.md") + " and " + c("experiments/run_all.sh") + " (every command, in order, each in its experiment’s code folder), and the advisor tells you in a message what the runbook holds: each run and what it is for. Then:")}
${steps([
  ["Copy", p("Copy the experiments folder (every experiment’s " + c("code/") + " and " + c("runs/") + ") to where the runs go.")],
  ["Run", p("In the copy: " + c("bash run_all.sh") + ". It readies each batch’s environment first, then runs every command and writes what it prints into " + c("log.txt") + " beside the run’s outputs.")],
  ["Bring back", p("Copy each run’s folder back into the same place here: its " + c("outputs/") + " and " + c("log.txt") + ". The question lists each run’s folder as an absolute path.")],
  ["Answer", p("<em>Done: the outputs are in place</em>: agentduo scores them here with the frozen evaluator. <em>Done</em> while every outputs folder is still empty changes nothing and is asked again, saying so; a run with nothing brought back fails. <em>Skip this batch</em> ends the experiment without it.")],
])}
${h3("handover", "Handing over together")}
${p("With the run setup’s hand-over " + c("together") + ", batches run elsewhere wait for one another and are asked at once, with one runbook and one request for their outputs: every experiment’s pilots, then every full batch. Pilot and full batches belong to experiments of the older flow (" + link("docs/research-experiments#older-runs", "below") + "); in the develop flow, each batch run elsewhere is handed over on its own, as soon as it is ready.")}`,
    },
    {
      id: "environment",
      title: "A batch’s environment",
      html: `${p("A run that fails on a missing package tests nothing. So with each batch the engineer gives what its code needs: the files that list it (" + c("code/requirements.txt") + " or the like), a check command that passes only when all of it is there, and an install command (into " + c("code/.venv") + " unless the setup names an environment). The batch question shows them, and approving the batch approves them.")}
${steps([
  ["Check", p("Where the batch runs (this machine or the server), agentduo runs the check in the code folder.")],
  ["Install", p("When the check fails, the install.")],
  ["Check again", p("Then the check once more. The batch’s runs start only once a check has passed.")],
])}
${ul([
  `Each step is a run of its own in ${c("runs/R…/")}, with its logs. One step runs at a time per machine, so two installs never write one environment at once.`,
  "When the install fails, or the check still fails after it, the batch’s runs are skipped and the engineer gets the logs, mends the environment and proposes the batch again. That costs no review and no fix round.",
  `A ${c(".venv")} is never copied between this machine and the server: the environment made there stays there.`,
  `Run elsewhere, ${c("run_all.sh")} does the same before each batch’s runs (its log in ${c("runs/<batch>-environment.log")}) and leaves the batch out when the check still fails.`,
])}`,
    },
    {
      id: "verdicts",
      title: "Verdicts",
      html: `${p("agentduo computes each verdict itself: the contract’s frozen rule applied to the metrics the frozen evaluator wrote, aggregated over the seeds by the contract’s mean or median. No agent’s words enter it.")}
${table({
  caption: "The three verdicts",
  head: ["Verdict", "When"],
  rows: [
    [c("supported"), "Every clause of the <em>supports</em> rule holds, and the <em>refutes</em> rule does not"],
    [c("refuted"), "Every clause of the <em>refutes</em> rule holds, and the <em>supports</em> rule does not"],
    [c("inconclusive"), "Both rules hold, neither holds, or a run, seed or metric the rule needs is missing (each one named)"],
  ],
})}
${ul([
  "The verdict rests on the core runs on test only: never on development, extended or earlier runs. A follow-up’s values fill in what it measured.",
  "A refuted result is a result: it can go into the paper.",
  "The audit, by a critic on another CLI than the engineer’s, reads the process: the code, the logs, the outputs, and the commands against the approved batch. " + c("good") + " keeps the verdict, " + c("bad") + " makes it inconclusive, " + c("fix") + " asks for a correction. An audit never makes a result supported.",
])}
${h3("fix-limit", "No verdict at the fix limit")}
${p("Each fix a critic asks for (in an asset review or a development round) is a fix round, up to " + c("research.limits.max_fix_rounds") + ": 2 by default, 0 for none, or " + c("until_agreed") + ", where rounds go on until the critic passes the work and stop once two reviews in a row leave no fewer blocking findings. A review that still asks for a fix past the limit stops the experiment <strong>without a verdict</strong>: work that still needs a fix has a result nobody found sound. <em>Inconclusive</em> is only what the rule says of a sound batch.")}
${p("An audit of the confirmation that asks for a fix stops it at once: changing confirmed code after its test results were seen is a deviation, which only you allow. Either way you are asked <em>Fixes</em>, with the batch, the rounds, the blocking findings review by review and those still open:")}
${table({
  caption: "Answers to Fixes",
  head: ["Answer", "What happens"],
  rows: [
    ["<em>One more round</em>", "The engineer fixes it once more; sent back again, you are asked again"],
    ["<em>Until agreed</em>", "Rounds go on until the critic passes it, or stop once two reviews in a row leave no fewer blocking findings"],
    ["<em>Leave without a verdict</em>", "The experiment ends without a verdict and no paper reports it; " + c("/research continue") + " asks again"],
  ],
})}
${p("With several experiments, a second question asks which of them go on. Your words go to the engineer; words alone mean one more round. Going on sends the experiment back to the step the review came from. The contract and the evaluator stay frozen through every round, so a fix makes the code follow the contract and never changes what counts as a result. Extended runs at their limit are simply left out.")}`,
    },
    {
      id: "evidence",
      title: "The evidence for the brief and follow-ups",
      html: `${p("Before phase 2 ends, the brief’s comparisons are answered from the audited core runs. This step runs when the approved brief names comparisons and at least one experiment uses the develop flow.")}
${steps([
  ["The PI’s answer", p("For each comparison: answered (citing the runs its verdicts rest on), open, or missing a named measurement (an experiment’s core run, its test seeds and a metric).")],
  ["The check", p("A critic on another CLI checks the entries against the files and agrees or asks for a revision; the versions of this answer are bounded like a contract’s (" + c("max_contract_rounds") + ").")],
  ["Follow-ups", p("Each missing measurement becomes part of a follow-up, " + c("F1") + ", " + c("F2") + "…, one per experiment at a time. The engineer builds only what is lacking, from the confirmed method’s code (in " + c("followup-<batch>/") + "), you approve its batch, and a critic audits it. Each missing item is keyed by experiment, run, metric and seeds, so a resume never queues it twice.")],
  ["The verdict again", p("A follow-up audited good fills the measurements it names, and agentduo computes the verdict again; the verdict before it stays on record. An audit that does not pass it, or a skip, closes the follow-up: the verdict stands and the comparison stays open. The comparisons it touched are then assessed again.")],
])}
${p("Phase 2 ends when every experiment has ended, nothing runs or waits, the contested contracts and the experiments stopped at the fix limit were asked about, and every comparison has checked evidence. agentduo writes " + c("EXPERIMENTS.md") + " (every batch, command, run, metric, review, verdict, deviation, exposure, follow-up, and the evidence for each comparison) and " + c("experiments/ASSETS.md") + ". The advisor tells you in your language what came of each experiment, agentduo adds its verdict lines and the links, and the " + link("docs/research-paper#gate", "gate to the paper") + " follows, its options saying which comparisons each experiment answers.")}`,
    },
    {
      id: "continue",
      title: "/research continue",
      html: `${p(c("/research continue") + " goes on with this conversation’s research run. After phase 2 it reopens what a decision of yours left without a verdict:")}
${ul([
  "<strong>Experiments stopped at the fix limit</strong>: <em>Fixes</em> is asked again, also once the paper is written. Phase 2 goes on and ends anew, then the gate to the paper is asked again; a paper already written moves to " + c("paper-1/") + " when the next one starts. An older run’s experiment that ended “inconclusive” at the fix limit counts too, and that label is dropped when it goes on.",
  "<strong>Contested contracts</strong>, before any gate took the run on to the paper: <em>Contracts</em> is asked again; phase 2 ends anew (" + c("EXPERIMENTS.md") + " and the advisor’s message written again), then the gate.",
  "<strong>A run that stopped at a gate</strong>: the gate is asked again.",
])}
${code("/research continue")}`,
    },
    {
      id: "older-runs",
      title: "Experiments from an older run",
      html: `${p("An experiment started before the develop flow existed keeps the flow it started with; a new experiment, also in a reopened run, uses the develop flow. The older flow:")}
${steps([
  ["Contract and evaluator check", p("The contract leaves out what the develop flow fixes: the brief’s comparisons, the datasets and their split, the baselines’ sources, the primary metric. The evaluator check is a question: <em>Run on this machine</em>, <em>Send it back to the PI</em> (a new contract version, your words saying what to change) or <em>Skip it</em>. Passed, the contract and the evaluator are frozen.")],
  ["Code and pilot", p("The engineer writes the code and a pilot batch on a subset (at least the idea and a baseline). A critic reviews the pilot: " + c("good") + " goes on, " + c("fix") + " is a fix round, " + c("bad") + " stops the experiment with the rule applied to the pilot, marked “on the pilot”.")],
  ["Full batch and audit", p("Every required run on every seed, approved, run and scored; agentduo’s verdict; the audit.")],
])}
${p("Its batches are asked about one by one, and the run setup’s pilot and full places mean what they say.")}`,
    },
  ],
  related: ["docs/research", "docs/research-paper", "docs/research-autopilot", "docs/permissions"],
});
