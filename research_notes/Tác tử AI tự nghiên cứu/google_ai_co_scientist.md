# Google's AI co-scientist (Co-Scientist): architecture, validation, and follow-ups to 2026-11-20

Notes on sources and versions (read this first):
- There are two versions of the paper. **v1** is "Towards an AI co-scientist", arXiv 2502.18864v1, submitted 26 Feb 2025. **v2**, posted 29 Jun 2026, is the *Nature* version, "Accelerating scientific discovery with Co-Scientist": 157 pages, of which 42 are the main paper and 115 are Supplementary Information (SI). The SI includes pseudocode and the exact prompts. [arXiv abs](https://arxiv.org/abs/2502.18864)
- The *Nature* paper was published 19 May 2026 (DOI 10.1038/s41586-026-10644-y). [Nature](https://www.nature.com/articles/s41586-026-10644-y); [Google DeepMind blog, 19 May 2026](https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research/)
- Text marked "v2 p.N" comes from the arXiv v2 PDF ([arxiv.org/pdf/2502.18864v2](https://arxiv.org/pdf/2502.18864v2)), extracted locally. Page numbers are PDF pages.
- Text marked "v1" comes from the arXiv v1 HTML ([arxiv.org/html/2502.18864v1](https://arxiv.org/html/2502.18864v1)). Where v1 and v2 report different numbers, both are given.
- Everything about the system's internals comes from Google, and nobody outside Google can inspect the code. v2 states: "The full source code for the Co-Scientist system is not publicly available" (v2 p.40).

## Q1. Agents, what each consumes and produces, and how the Supervisor schedules them

### Takeaway
Co-Scientist has six specialized agents: Generation, Reflection, Ranking, Proximity, Evolution and Meta-review. They are coordinated by a Supervisor that runs them as worker processes off an asynchronous, continuous task queue, all backed by a persistent "context memory" (shared state). The SI pseudocode shows how it works:
- Each completed task triggers the next one: new hypothesis → review → join the tournament.
- When the queue is idle, the Supervisor runs tournament batches.
- It runs evolution when quality plateaus, and meta-review periodically.
- It stops on budgets (`MaxIdeas`, `MaxMatchesPerIdea`), not on any learned convergence test.

### Cited Findings

**System components (v2 Methods)**
- There are four components:
  1. A natural-language IO interface.
  2. An asynchronous task framework, in which "specialized agents operate as worker processes" and a "dedicated Supervisor agent manages the worker task queue, assigns specialized agents to these processes, and allocates resources".
  3. Specialized agents, each "equipped with customized instruction prompts".
  4. A "persistent context memory to store and retrieve states of the agents and the system".

  — [v2 p.29](https://arxiv.org/pdf/2502.18864v2)
- **Base model:** "In this study, we used Gemini 2.0 models as the base foundational LLM for all agents" (v2 p.29). The ablations also use Gemini 2.0 Flash and 2.5 Flash (v2 pp.48–55). The paper calls the framework "model-agnostic" and names Gemini 3, GPT 5.4 and Opus 4.6 as possible future backends (v2 p.24). — [arXiv v2](https://arxiv.org/pdf/2502.18864v2)
- **Default criteria for every hypothesis:**
  1. Alignment with the goal, preferences and constraints.
  2. Plausibility: contradictions with literature "must be explicitly stated and justified".
  3. Novelty: "rather than simply synthesizing existing information (a capability already addressed by existing 'deep research' tools)".
  4. Testability.
  5. Safety.

  Extra criteria and output formats are configurable. — [v2 p.29](https://arxiv.org/pdf/2502.18864v2)

**From goal to task queue**
- The goal can be anything from a sentence to "extensive documents spanning tens of thousands of natural language tokens", for example "hundreds of prior publication PDFs".
- The system parses the goal into a **research plan configuration**: preferences, attributes, constraints, whether to propose only novel hypotheses, and the evaluation criteria. That configuration then drives "auto-evaluation, tournament debates and self-improvement phases".

  — [v2 p.30](https://arxiv.org/pdf/2502.18864v2)
- **Example configuration (SI 10.1).**
  - Goal: "Develop a novel hypothesis for the key factor or process which causes ALS related to phosphorylation of a Nuclear Pore Complex (NPC) nucleoporin… Include also a feasible experiment".
  - Parsed into:
    - Preferences: "Focus on providing a novel hypothesis, with detailed explanation of the mechanism of action".
    - Attributes: "Novelty, Feasibility".
    - Constraints: "should be correct, should be novel".

  — [v2 p.122](https://arxiv.org/pdf/2502.18864v2)

**Supervisor behaviour**
- From the plan configuration, "the Supervisor agent initiates the creation of a task queue". The system "operates continuously and asynchronously".
- The Supervisor periodically computes summary statistics that "inform decisions regarding resource allocation and the determination of whether a terminal state… has been reached".
- State is "periodically written to the associated context memory" and "enables easy restarts in case of any failure".

  — [v2 p.30](https://arxiv.org/pdf/2502.18864v2)
- **The statistics** include "the number of hypotheses generated and requiring review, and the progress of the tournament" and "analyses of the effectiveness of different hypothesis generation methodologies (e.g., generating new ideas via the Generation agent vs. improving existing ideas via the Evolution agent)". The Supervisor schedules the next work "by strategically weighting and sampling the specialized agents for execution via the worker processes". — [v2 pp.31–32](https://arxiv.org/pdf/2502.18864v2)

**Supervisor pseudocode (SI Note 8)**
- `StartCoScientist`:
  - Parses the goal into a structured ResearchPlan and saves it to SharedMemory.
  - Enqueues `Generation: CreateInitialHypotheses`.
  - Main loop: `WHILE NumberOfIdeas < MaxIdeas AND NumberOfMatchesPerIdea < MaxMatchesPerIdea`. If the queue is non-empty, it fetches a task, runs its agent and calls `ManageFollowUpTasks`; otherwise it calls `DecideNextSteps()`.
- `ManageFollowUpTasks`:
  - `NewHypothesisCreated` → enqueue `Reflection: ReviewHypothesis`.
  - `ReviewCompleted` → enqueue `Ranking: AddToTournament`.
- `DecideNextSteps`:
  - Always enqueues `Ranking: RunTournamentBatch`.
  - "IF hypothesis quality has stopped improving" → `Evolution: EvolveTopHypotheses`.
  - "IF enough time has passed" → `Metareview: GenerateSystemFeedback`.
  - Periodically → `GenerateFinalResearchOverview`, which is returned to the scientist.

  — [v2 pp.108–109](https://arxiv.org/pdf/2502.18864v2)

**Per-agent inputs and outputs (v2 Methods and SI pseudocode)**
- **Generation**
  - In: the goal and plan, web-search literature, existing hypotheses, and the Meta-review's research overview and feedback.
  - Out: new hypotheses and proposals, each "summarize[d] and categorize[d]", saved to HypothesesList, with a Reflection task enqueued.
  - Strategies:
    1. Literature exploration via web search: iterative search and read, "building a knowledge base of scientific facts".
    2. Simulated scientific debates: self-play, multi-turn.
    3. Iterative assumptions identification: "conditional reasoning hops", aggregated into hypotheses.
    4. Research expansion: uses the prior overview and feedback to explore unexplored regions.

  — [v2 pp.31–32, 110](https://arxiv.org/pdf/2502.18864v2)
- **Reflection** ("peer reviewer")
  - In: a hypothesis, plus literature "via web search or a dedicated scientist-provided repository".
  - Out: reviews of correctness, quality, novelty and safety; deep-verification reviews; appended positive observations. These reviews filter hypotheses and "provide feedback to all other agents".

  — [v2 p.33](https://arxiv.org/pdf/2502.18864v2). Review types are in Q2.
- **Ranking**
  - In: reviewed hypotheses and their reviews.
  - Out: Elo ratings, match rationales and debate transcripts.
  - Initial Elo is 1200, and the agent "concludes each comparison with a decision regarding which hypothesis is better".

  — [v2 p.34](https://arxiv.org/pdf/2502.18864v2)
- **Proximity**
  - Asynchronously builds a goal-aware proximity graph for "clustering of similar ideas, de-duplication, and efficient exploration". It helps Ranking pair matches and shows scientists the range of ideas.
  - The pseudocode computes pairwise similarity "e.g., using text embeddings" (v2 p.112). The ablation describes similarity "scored 1-5" (v2 p.55).

  — [v2 pp.31, 35, 55, 112](https://arxiv.org/pdf/2502.18864v2)
- **Evolution**
  - In: top-ranked hypotheses (the pseudocode fetches the "top 5").
  - Out: *new* hypotheses that re-enter review and tournament. "The Evolution agent generates new hypotheses; it doesn't modify or replace existing ones."

  — [v2 pp.35, 111–112](https://arxiv.org/pdf/2502.18864v2)
- **Meta-review**
  - In: all reviews and tournament debate transcripts.
  - Out:
    - A meta-review critique, i.e. system-wide feedback "simply appended to their prompts in the next iteration", which gives "learning without back-propagation".
    - A research overview, built at the end from the top 10 hypotheses.
    - Suggested research contacts.

  — [v2 pp.32, 36, 112–113](https://arxiv.org/pdf/2502.18864v2)
- **How the meta-review feedback is used.** The Generation agent "uses this feedback selectively to avoid over-fitting to these review critiques". Illustrative example: if only "90% of individual reviews" flag a blood–brain-barrier problem, the meta-review "ensures that all future reviews by the Reflection agent definitively address this crucial factor". — [v2 p.36](https://arxiv.org/pdf/2502.18864v2)
- **Tools**
  - Web search and retrieval are the main tools.
  - For constrained search spaces (e.g. "all FDA-approved drugs"), agents use domain databases.
  - The system can index a private repository of the scientist's papers and data.
  - It can use specialized models such as AlphaFold (an OCT4 protein-design example, SI 11).

  — [v2 p.37](https://arxiv.org/pdf/2502.18864v2)
- **The 2026 description** says "most computation" goes to verifying claims against literature and databases such as ChEMBL and UniProt. AlphaFold is being tested in select collaborations, and a supervisor runs the agents in parallel. — [Google DeepMind blog, 19 May 2026](https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research/)

### Inferences
- **Control flow:** Co-Scientist is an event-driven work queue with a few fixed triggers (create → review → rank), plus an idle policy (tournament, then evolve, then meta-review). It is not a planner that writes plans. This maps directly onto a CLI "research team" mode: a job board, where each completed job produces follow-up jobs, plus a background scheduler for tournaments.
- **Stopping:** the published stopping rule is budget-based, with a heuristic plateau trigger for evolution. A tool that wants deterministic stopping must define its own `MaxIdeas`, `MaxMatchesPerIdea`, wall-clock budget, or a "no Elo improvement in N rounds" rule.
- **Learning:** all learning happens in the prompts. The Meta-review text is concatenated into later prompts, with no weight updates. This is easy to reproduce with any CLI agent that supports long contexts.

### Gaps
- Google does not publish:
  - values for `MaxIdeas` and `MaxMatchesPerIdea`;
  - the agent weighting formula;
  - the Elo K-factor;
  - the number of worker processes;
  - typical hypotheses or matches per run;
  - wall-clock time or token cost per run.

  The pseudocode is explicitly simplified ("More strategies...").
- The Proximity method is unclear: embeddings (pseudocode) or an LLM similarity score of 1–5 (ablation). It may be both.

## Q2. The "generate, debate, evolve" loop: reviews, Elo tournament, debates, evolution, and test-time compute scaling

### Takeaway
Each new hypothesis goes through two review passes: a cheap one with no tools, then a full review with search, plus deep verification, observation, simulation and tournament reviews. It then enters an Elo tournament starting at 1200:
- Top-ranked ideas meet in multi-turn simulated debates.
- Lower-ranked ideas get single-turn pairwise comparisons.
- Pairs are biased toward similar ideas (Proximity) and toward new or top ideas.

Evolution spawns new variants that must compete again. In Google's own (auto-evaluated) Elo measurements, quality rose steadily with compute across 203 goals, with no saturation. Ablations attribute measurable gains to search-grounded reflection, debate-style ranking, evolution and meta-review.

### Cited Findings

**Review types (Reflection agent)**
- **Initial review**: correctness, quality, novelty and a preliminary safety (ethics) check, "doesn't use external tools like web search, aims to quickly discard flawed, non-novel, or otherwise unsuitable hypotheses".
- **Full review**: for hypotheses that pass, "leveraging external tools and web searches". For novelty it "summarizes known aspects of the hypothesis and then judges their novelty based on existing literature".
- **Deep verification**: decomposes the hypothesis into assumptions, then into "fundamental sub-assumptions, decontextualized, and independently evaluated". An error "doesn't necessarily invalidate the core hypothesis": the agent judges whether it is fundamental, and non-fundamental errors are fixed later.
- **Observation review**: checks whether the hypothesis explains "long-tail observations" better than existing explanations. Positive observations are "appended to the hypothesis". It "often completes without any important findings".
- **Simulation review**: step-wise simulation of the mechanism or experiment to find failure scenarios. It assumes LLMs "may have developed an internal world model of science".
- **Recurrent/tournament review**: adapts reviews to "recurring issues" from the tournament, and can incorporate reviews by expert scientists.

— [v2 pp.33–34](https://arxiv.org/pdf/2502.18864v2)

**Tournament mechanics**
- "We set the initial Elo rating of 1200 for the newly added hypothesis."
- "Top-ranked hypotheses are compared pairwise in tournament matches through multi-turn scientific debates. This mitigates ordering bias and focuses on novelty, correctness, and testability. Lower-ranked hypotheses undergo single-turn comparisons."
- Match priority: "(1) hypotheses are more likely to be compared with similar ones (based on the Proximity agent's graph)… (2) newer and top-ranking hypotheses are prioritized".
- The paper acknowledges Elo's limitations, including intransitivity.

— [v2 pp.34–35](https://arxiv.org/pdf/2502.18864v2)
- **Pseudocode** `RunTournamentBatch`: "SELECT two hypotheses… Prioritize new hypotheses or those with similar Elo ratings". The prompt simulates "a debate between two scientists, one defending HypothesisA and one defending HypothesisB"; the code then determines the winner and updates both Elo ratings. `AddToTournament` skips hypotheses already rated. — [v2 p.111](https://arxiv.org/pdf/2502.18864v2)
- **Ranking prompts (SI 9.3)**
  - The single-turn comparison prompt tells the judge to disregard numeric scores in the attached reviews ("they may not be directly comparable across reviews") and to end with "better idea: <1 or 2>". The printed template also contains a "better hypothesis: <1 or 2>" variant, an inconsistency in the published text.
  - The debate prompt simulates "a panel of domain experts" with "no pre-existing biases".
    - Turn 1 summarizes both hypotheses and their initial reviews.
    - Later turns ask clarifying questions and critique correctness, utility, detail, novelty and desirability.
    - It runs "typically ranging from 3 to 5, with a maximum of 10" turns and ends with "better idea: 1/2".

  — [v2 pp.117–119](https://arxiv.org/pdf/2502.18864v2)

**Generation-by-debate prompt (SI 9.1)**
- The first turn proposes "three distinct {idea_attributes} hypotheses". Later turns critique and refine; the debate runs 3–5 turns, maximum 10.
- It terminates when the model writes "HYPOTHESIS" followed by the final idea.
- Template variables: `{goal}`, `{preferences}`, `{instructions}`, `{reviews_overview}`, `{transcript}`.

— [v2 pp.115–116](https://arxiv.org/pdf/2502.18864v2)

**Evolution strategies**
- The strategies are:
  - enhancement through grounding: find weaknesses, search, read, fill gaps;
  - coherence, practicality and feasibility improvements;
  - inspiration from one or more top hypotheses;
  - combination;
  - simplification;
  - out-of-box thinking, "moving away from a subset of hypotheses and generating divergent ones".

  — [v2 p.35](https://arxiv.org/pdf/2502.18864v2)
- **Prompts (SI 9.4).** The feasibility prompt asks for:
  1. a domain overview;
  2. recent findings;
  3. an argument for how current technology enables the idea;
  4. "CORE CONTRIBUTION", an alternative emphasizing simplicity and practicality.

  The out-of-box prompt asks for "a novel, singular hypothesis inspired by analogous elements… utilize analogy and inspiration, not direct replication". — [v2 pp.119–120](https://arxiv.org/pdf/2502.18864v2)

**Test-time compute scaling**
- **Setup:** 203 research goals entered "until February 3, 2025", mostly biomedicine but also mathematics and physics. Outputs were split into ten equal temporal buckets, and each bucket's best Elo and top-10 average Elo were averaged across goals. "The most recent hypotheses demonstrate a significant quality enhancement"; "although the Elo rating is not the direct optimization target, its progressive increase emerges". — [v2 pp.7–8](https://arxiv.org/pdf/2502.18864v2)
- **15 expert-curated goals** (seven biomedical experts at postdoc or faculty level; each goal has a title, goals, preferences, attributes, constraints and the expert's "best guess"):
  - Co-Scientist "eventually significantly surpassed" Gemini 2.0 Pro Experimental, Gemini 2.0 Flash Thinking Experimental 12-19, OpenAI o1, o3-mini-high and DeepSeek R1 on Elo.
  - "o3-mini-high and DeepSeek R1 demonstrated competitive performance while requiring significantly less compute".
  - "No evidence of performance saturation".

  — [v2 p.8](https://arxiv.org/pdf/2502.18864v2)
- **Human-seeded runs:** expert "best guess" solutions placed in the tournament improved over time and "subsequently surpassed" the purely AI-generated ones on Elo. The authors call this "preliminary" and note "the Elo metric is auto-evaluated and not based on independent ground truth". — [v2 pp.8, 10, 46](https://arxiv.org/pdf/2502.18864v2)
- **Elo validity check on GPQA diamond:**
  - Responses were bucketed by Elo in 50-point steps (1001–1050, …).
  - The reference baseline was Gemini 2.0 with 32 responses per question.
  - Higher Elo buckets had higher accuracy.
  - Top-1 (highest-Elo) accuracy was **78.4%**.

  — [v2 p.45](https://arxiv.org/pdf/2502.18864v2); same figure in [v1](https://arxiv.org/html/2502.18864v1)

**Ablations (new in v2, SI Note 3)**
- Benchmarks: GPQA diamond, plus a "paper QA" set of 200 post-cutoff bioRxiv papers with search filtered so the answer cannot be found. — [v2 p.48](https://arxiv.org/pdf/2502.18864v2)
- **Reflection with vs without search.** On known (non-novel) ideas:
  - novelty score dropped from 6.14 to 2.38 out of 10 (i.e. novelty was correctly rejected);
  - correctness rose from 7.4 to 8.46;
  - GPQA AUC went from 0.643 to 0.651 (Gemini 2.0 Flash).

  — [v2 pp.38, 48, 50](https://arxiv.org/pdf/2502.18864v2)
- **Ranking: debate prompt vs simple prompt.** The debate prompt gave higher AUC on top ideas. Over 2000 matches with A/B vs B/A swapping, the simple prompt (Flash 2.0) showed "second player advantage", while the debate prompt "almost eliminated this bias". — [v2 pp.49, 53](https://arxiv.org/pdf/2502.18864v2)
- **Evolution.** GPQA precision rose from 70.9% to 75.4%, and paper-QA quality from 4.7 to 5.6 (+0.9, 95% CI 0.05–1.7). — [v2 pp.38, 49, 55](https://arxiv.org/pdf/2502.18864v2)
- **Meta-review.** Correctness-review AUC:
  - paper QA: 0.521 → 0.597 (600 ideas, Flash 2.5);
  - GPQA: 0.629 → 0.634 (1680 ideas, Flash 2.5);
  - correlation with quality: 0.101 → 0.226.

  — [v2 pp.49, 55](https://arxiv.org/pdf/2502.18864v2)
- **Generation strategy contributions.**
  - GPQA: "using focus areas" 13.8% and "using generate prompt" 13.0%.
  - Paper QA: "using conditional hops" 2.88% and "using raw ideas" 2.66%.
  - "No single strategy dominating."

  — [v2 p.50](https://arxiv.org/pdf/2502.18864v2)

### Inferences
- **Cheap filter before expensive review.** The initial review (no tools) comes before the full review (search). This is a cost-control pattern that a CLI research mode can copy directly: a fast model or no-tool pass first, a search-enabled pass only for survivors.
- **Debate as a debiasing device.** The debate prompt's main measured benefit is lower position bias. A CLI implementation can get part of this by running each comparison A/B and B/A and averaging. Google's AUC analysis already uses 2 AB + 2 BA predictions per match (v2 p.53).
- **Elo is circular.** Elo is both the optimization signal and the reported quality metric, judged by the same LLM family. The GPQA concordance is the only ground-truthed check of that metric. Treat "quality rises with compute" as "self-assessed quality rises with compute".
- **Diminishing returns are small and uncertain.** The ablation gains for meta-review on GPQA (0.629 → 0.634) and for search on GPQA (0.643 → 0.651) are tiny. The larger effects appear on the constructed paper-QA set.

### Gaps
- No public numbers on:
  - matches per hypothesis;
  - the debate/single-turn threshold (what counts as "top-ranked");
  - K-factor;
  - how ties are handled;
  - compute per bucket in FLOPs, tokens or hours.

## Q3. Research gaps, novelty checking, literature tools, and the output format (overview, proposal, protocol)

### Takeaway
Novelty and gaps are judged by the LLM against web-searched, open-access literature:
- in the Generation agent's literature exploration;
- in the Reflection agent's full novelty review;
- in observation reviews ("missing piece" analysis);
- in the Meta-review's research overview, which maps "the boundary of current knowledge".

The deliverable to the scientist is:
- a ranked list of hypotheses, each with a summary and category, reviews, critiques and an experimental protocol;
- a Meta-review research overview with directions, justification, suggested experiments and example topics;
- suggested research contacts.

Proposals can also be formatted as NIH Specific Aims pages using constrained decoding and self-critique.

### Cited Findings
- **Literature as the source of gaps.** The Generation agent's literature exploration "iteratively searches the web, retrieves and reads relevant research articles… building a knowledge base of scientific facts", then generates from that summary. Research expansion uses "the research overview and feedback provided by the Meta-review agent" to find "previously unexplored areas". — [v2 p.32](https://arxiv.org/pdf/2502.18864v2)
- **Literature-review generation prompt (SI 9.1).**
  - Variables: `{goal}`, `{preferences}`, `{source_hypothesis}`, `{instructions}`, `{articles_with_reasoning}` ("chronologically ordered, beginning with the most recent analysis").
  - Output: "Proposed hypothesis (detailed description for domain experts)", including "specific entities, mechanisms, and anticipated outcomes".

  — [v2 p.114](https://arxiv.org/pdf/2502.18864v2)
- **Observation-review prompt (SI 9.2).** Per article:
  1. Extract observations.
  2. For each one, ask "would we see this observation if the hypothesis was true:". Is the cause already established? Is this a novel explanation? Otherwise write "not a missing piece."
  3. Summary causal analysis.
  4. Disproof analysis.
  5. Conclusion "hypothesis: <already explained, other explanations more likely, missing piece, neutral, or disproved>".

  — [v2 pp.116–117](https://arxiv.org/pdf/2502.18864v2)
- **Novelty calibration example.** For KIRA6 in AML, the system noted that "targeting IRE1α in the context of AML has been explored before but not with the specific drug" and rated novelty "moderate". Google calls this "reasonably well-calibrated". — [v2 p.15](https://arxiv.org/pdf/2502.18864v2)
- **Research overview.** At the end, Meta-review "synthesizes top-ranked hypotheses into a research overview":
  - It "outlines potential research areas and directions… justifying their importance and suggesting specific experiments within each. Each area includes illustrative example topics."
  - It "serves as an additional input to the Generation agent in subsequent iterations".
  - It "map[s] the boundary of current knowledge".
  - It can be formatted with constrained decoding to "NIH Specific Aims Page format".

  — [v2 p.36](https://arxiv.org/pdf/2502.18864v2)
- **Research contacts.** "Suggest qualified domain experts for research hypotheses and proposal review, including the reasoning behind each suggestion". — [v2 p.36](https://arxiv.org/pdf/2502.18864v2)
- **NIH Specific Aims format.** The structure is "disease description, unmet need, proposed solutions, and specific aims", generated "with additional constrained decoding and self-critique stages to ensure format consistency". — [v2 p.57](https://arxiv.org/pdf/2502.18864v2)
  - Examples in SI 4.1: Givosiran for AML, Selinexor for colon cancer, Lapatinib for colon cancer. — [v2 pp.60–68](https://arxiv.org/pdf/2502.18864v2)
- **Structure of a full output (KIRA6, SI Note 6):** Summary → background and rationale → mechanism → expected outcomes → experimental plan (e.g. cell-cycle analysis, combination tests) → "Review", which contains:
  - relevant article abstracts with why each is relevant;
  - a plausibility assessment per assumption;
  - "Reasoning about novelty and recommendation";
  - "Critiques" summarizing negative reviews (e.g. "Limited safety data").

  — [v2 pp.91–104](https://arxiv.org/pdf/2502.18864v2)
- **Product version (2026).** Hypothesis Generation's claims are "deeply verified and supported by clickable citations". — [blog.google, Gemini for Science (I/O 2026)](https://blog.google/innovation-and-ai/technology/research/gemini-for-science-io-2026/)
- **Limits on finding gaps.** Reliance on open-access literature "may lead to the omission of critical prior art behind paywalls and a systemic lack of access to negative experimental results". There is a "risk of propagating erroneous or irreproducible findings", and the paper names a need for "enhanced provenance capabilities to trace claims to specific figures or data". — [v2 p.24](https://arxiv.org/pdf/2502.18864v2)
- **Without search, the model invents novelty.** The agent without search rated already-published ideas 6.14/10 for novelty; with search, 2.38/10. — [v2 p.50](https://arxiv.org/pdf/2502.18864v2)

### Inferences
- **Novelty is relative to what the agent retrieves.** For a CLI research mode, novelty checking is only as good as the search backend. A "no-search" novelty verdict should be treated as worthless; Google's own ablation shows it.
- **The output contract is a ranked list plus an overview.** Each item carries its own reviews and critiques. This suggests a schema of: hypothesis, summary, category, Elo, reviews[], critiques[], observations[] and experiment plan, plus a run-level overview and contacts.

### Gaps
- The exact search backend and which literature corpora are used are not disclosed. The 2026 blog adds ChEMBL and UniProt only.
- No citation-accuracy benchmark for Hypothesis Generation has been published. A third-party review also notes this absence. — [ChatForest review](https://chatforest.com/reviews/google-gemini-for-science-research-ai-platform-review/) (secondary)

## Q4. Scientist-in-the-loop: goal specification, plan configuration, feedback, and adding one's own ideas

### Takeaway
The human controls:
- the goal, as anything from free text to long documents and PDFs, plus constraints, attributes and preferences;
- goal refinement at any time;
- manual reviews that feed ranking and refinement;
- seed hypotheses that enter the same tournament and can be combined with system ideas;
- chat-based steering;
- final review and selection.

Google reports small human time costs: under 1 hour of setup and about 3 hours of final review for the AML study.

### Cited Findings
- **The interaction steps** (verbatim headings):
  - "Research goal definition": question, constraints, desired attributes, background literature and data. Scientists can restrict the system "to a smaller collection of prior publications".
  - "Goal refinement".
  - "Providing review": "manual reviews of generated hypotheses, which Co-Scientist uses to evaluate and improve".
  - "Providing ideas and hypotheses": "contribute their own hypotheses and proposals for inclusion in the tournament, where they are ranked alongside and can be combined with system-generated hypotheses".
  - "Final review and selection": "a ranked list of hypotheses and a synthesized research overview".

  — [v2 pp.36–37](https://arxiv.org/pdf/2502.18864v2)
- **Chat.** Scientists can "provide feedback through natural language chat" and "suggest new directions… via the designated user interface". — [v2 pp.3, 5](https://arxiv.org/pdf/2502.18864v2)
- **Expert reviews in the loop.** The recurrent/tournament review "can incorporate reviews from expert scientists to guide ranking and improvements". — [v2 p.34](https://arxiv.org/pdf/2502.18864v2)
- **Human time.** "For the AML drug repurposing study, the initial prompt… required less than one hour of an expert clinician's time… final review and selection… took roughly three hours." The fibrosis and AMR tasks were similar. Users reported that it saves "days and even weeks". — [v2 p.37](https://arxiv.org/pdf/2502.18864v2)
- **Experts selected every validated idea.**
  - "All three validations involved expert-in-the-loop" (v2 p.7).
  - "All experimental validations were conducted in collaboration with expert scientists, who provided guidance to Co-Scientist and prioritized wet-lab experiments" (v2 p.11).

  — [arXiv v2](https://arxiv.org/pdf/2502.18864v2)
- **Safety gates also involve the human.**
  - Goals are safety-screened on input.
  - Unsafe hypotheses "are excluded from the tournament… and are not presented to the user".
  - Meta-review monitors research directions and alerts the user.
  - All activity is logged.

  — [v2 p.107](https://arxiv.org/pdf/2502.18864v2)
- **2026 product.** Hypothesis Generation "collaborates with researchers to define a research challenge" and then runs the idea tournament. — [blog.google](https://blog.google/innovation-and-ai/technology/research/gemini-for-science-io-2026/)

### Inferences
- **Injection points for a CLI.**
  - A user-supplied hypothesis becomes a normal tournament entrant.
  - User reviews become review records that the recurrent review and the meta-review read.
  - Goal edits re-derive the plan configuration.

  All three fit an event-sourced design in which user input is just another task producer.

### Gaps
- No public description of how goal refinement mid-run treats existing hypotheses and Elo: whether it re-scores them, keeps them, or restarts.
- It is not known whether user reviews weigh more than agent reviews.

## Q5. Validation: wet-lab results, expert evaluations, baselines, and peer-reviewed publications (with dates)

### Takeaway
Three biomedical validations, all with experts choosing which hypotheses to test:
- **AML drug repurposing (in vitro).**
  - Binimetinib, Pacritinib and Cerivastatin were active.
  - The "novel" candidate KIRA6 had a v2 IC50 of 10 nM in KG-1a vs 180 nM in TK6 control cells.
  - v2 adds 7 drug combinations tested, most synergistic in MOLM-13.
- **Liver fibrosis (human hepatic organoids).** 2 of 3 AI-picked epigenetic drugs worked, including vorinostat; the expert's own picks did not.
  - Paper: *Advanced Science*, 2025.
- **AMR.** The system recapitulated the unpublished cf-PICI "tail piracy" mechanism in 2 days.
  - Paper: *Cell* 188:6654–6665 (2025), with companion He et al., *Cell* 188:6636–6653.

Expert and LLM-judge preference studies are small (11 and 15 goals). The flagship paper appeared in *Nature* on 19 May 2026.

### Cited Findings

**Publication timeline**
- **19 Feb 2025:** Google Research blog launch. "Trusted Tester Program" for research organizations. — [Google Research blog](https://research.google/blog/accelerating-scientific-breakthroughs-with-an-ai-co-scientist/)
- **26 Feb 2025:** arXiv v1. — [arXiv abs](https://arxiv.org/abs/2502.18864)
- **2025:** liver fibrosis paper, Guan Y. et al., "AI-assisted drug re-purposing for human liver fibrosis", *Adv. Sci.* 12, e08751 (2025). bioRxiv preprint April 2025 (10.1101/2025.04.29.651320).
  - [v2 ref 1](https://arxiv.org/pdf/2502.18864v2); [Sciety/bioRxiv](https://sciety.org/articles/activity/10.1101/2025.04.29.651320); [PubMed 40946179](https://pubmed.ncbi.nlm.nih.gov/40946179/)
- **2025:** AMR paper, Penadés J. R. et al., "AI mirrors experimental science to uncover a novel mechanism of gene transfer crucial to bacterial evolution", *Cell* 188, 6654–6665 (2025). Companion: He L. et al., "Chimeric infective particles expand species boundaries in phage-inducible chromosomal island mobilization", *Cell* 188, 6636–6653 (2025).
  - [v2 refs 2, 21](https://arxiv.org/pdf/2502.18864v2); [Google Research pubs page](https://research.google/pubs/ai-mirrors-experimental-science-to-uncover-a-novel-mechanism-of-gene-transfer-crucial-to-bacterial-evolution/)
- **19 May 2026:** *Nature*, "Accelerating scientific discovery with Co-Scientist", Gottweis, Weng, Daryin et al.; 51 authors including Hassabis, Kohli and Natarajan.
  - Affiliations: Google Cloud AI Research Zurich, Google DeepMind, Google Research, Stanford, Houston Methodist, Sequome, and the Fleming Initiative/Imperial College London.
  - [Nature](https://www.nature.com/articles/s41586-026-10644-y); [v2 p.1](https://arxiv.org/pdf/2502.18864v2)
- FutureHouse's separate multi-agent system "Robin" reportedly appeared in *Nature* alongside it (DOI 10.1038/s41586-026-10652-y). — per search summary of [Nature Asia press release](https://www.natureasia.com/en/info/press-releases/detail/9330) (not opened directly)

**AML drug repurposing**
- **Search space:** 2,300 approved drugs. v2 says 34 cancer types; the v1 summary says 33.
- **Single agents (expert-selected from Co-Scientist's top 30):** Binimetinib, Pacritinib, Cerivastatin, Pravastatin and DMF were tested. Binimetinib, Pacritinib and Cerivastatin inhibited viability.
- **Binimetinib IC50:**
  - v2: "as low as 2 nM in all AML cell lines (except NOMO-1)", much higher in TK6.
  - v1: "as low as 7 nM".
- **Cell lines (v2):** MOLM-13, KG-1a, HL-60 and NOMO-1, plus the non-AML TK6 control.

— [v2 pp.13–15](https://arxiv.org/pdf/2502.18864v2); [v1](https://arxiv.org/html/2502.18864v1)
- **"Novel" candidates.** These were generated without DepMap or expert input; experts picked Nanvuranlat, KIRA6 and Leflunomide. Only KIRA6 was active.
  - v2 IC50s: KG-1a 10 nM, NOMO-1 144 nM, TK6 180 nM, HL-60 870 nM, MOLM-13 1750 nM. This gives an "18-fold separation" between KG-1a and TK6.
  - v1 reported KG-1 13 nM, MOLM-13 517 nM, HL-60 817 nM.
  - The changed numbers between versions are not explained in the text read.

  — [v2 pp.14–16](https://arxiv.org/pdf/2502.18864v2); [v1](https://arxiv.org/html/2502.18864v1)
- **Combinations (new in v2).** Seven Co-Scientist-proposed combinations were tested in MOLM-13 and KG-1a, using Chou–Talalay CI for doublets and HSA/Bliss for triplets.
  - Palbociclib + Selinexor and JNJ-64619178 + Selinexor + SNDX-5613: synergistic in both lines.
  - JNJ-64619178 + Selinexor and JNJ-64619178 + SNDX-5613: synergistic in MOLM-13, mixed in KG-1a.
  - CB-839 + Sulfasalazine: not synergistic in either line.
  - JQ1 + Olaparib + MSA-2: synergistic in MOLM-13, not synergistic in KG-1a.
  - Venetoclax + Pinometostat: mixed in MOLM-13, synergistic in KG-1a.

  The KG-1a differences are attributed to its TP53-mutant profile. — [v2 pp.16–23](https://arxiv.org/pdf/2502.18864v2)
- **Translational analysis.** A structured clinical framework (ELN2022 risk, PK/PD, and so on) identified a niche for Binimetinib in "frail, heavily pretreated AML patients", reasoning that UGT1A1 metabolism avoids CYP3A4 interactions with azoles. — [v2 p.17](https://arxiv.org/pdf/2502.18864v2)
- **Authors' caveat.** The in vitro assays are "a viability check… not a replacement for the rigorous pre-clinical and clinical assessment". — [v2 p.13](https://arxiv.org/pdf/2502.18864v2)

**Clinical expert evaluation (SI 4)**
- Nine board-certified hematologists and oncologists from one institution, averaging 6.7 years of experience, in two groups, rated 78 NIH-format proposals on 15 axes.
- Inter-group Spearman rho was 0.745 (p<0.001), and ratings were mostly "Strongly Agree" or "Agree".
- Caveats from the authors:
  - Ratings "may be partially attributed to expert pre-screening", since a clinician removed non-viable candidates first.
  - The single-center panel may introduce bias.

— [v2 pp.57–58](https://arxiv.org/pdf/2502.18864v2). The v1 summary described "six clinicians"; v2 says nine, six of them domain-specific.

**Liver fibrosis**
- Three epigenetic targets were proposed, with experts picking three of 15 top-ranked hypotheses.
- Drugs against two targets showed "significant anti-fibrotic activity… without causing cellular toxicity" in hepatic organoids (TGF-β induced).
- Vorinostat is FDA-approved for a cancer indication.

— [v2 p.19](https://arxiv.org/pdf/2502.18864v2); [v1](https://arxiv.org/html/2502.18864v1)
- **Human vs AI picks.** Peltz picked two drugs "based on their notable presence in the liver fibrosis literature"; both "showed no benefit against fibrosis". Two of Co-Scientist's three picks worked. Vorinostat "blocked 91% of a damage response that can drive liver scarring". — [Google DeepMind blog, 19 May 2026](https://deepmind.google/blog/uncovering-repurposed-medicines-to-fight-liver-fibrosis/); also [Conjecture Machines, July 2026](https://deepmind.google/public-policy/conjecture-machines-ai-agents-and-the-new-validation-bottleneck-in-science/)
- **Published version.** It reportedly tested 25 drugs, vs 14 in the preprint. "Two AI co-scientist-recommended drugs that targeted epigenomic modifiers exhibited significant anti-fibrotic activity", and microHOs (micro hepatic organoids) model fibrosis after TGFβ exposure. — search snippets of [PMC12667525](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12667525/) (full text not opened; the PubMed fetch failed)

**AMR (cf-PICIs)**
- Co-Scientist's top-ranked hypothesis was that cf-PICIs "interact with diverse phage tails to expand their host range". It matched the Imperial team's unpublished result; "the co-scientist generated this hypothesis in just two days". — [v2 p.19](https://arxiv.org/pdf/2502.18864v2); [v1](https://arxiv.org/html/2502.18864v1)
- **What the Cell paper says.** The authors "critically assessed the five highest-ranked hypotheses", some of which "opened new research avenues". They benchmarked the platform against other LLMs; the results are not on the pubs page. — [Google Research pubs page](https://research.google/pubs/ai-mirrors-experimental-science-to-uncover-a-novel-mechanism-of-gene-transfer-crucial-to-bacterial-evolution/)
- **Penadés' reaction.** He initially suspected his computer had been accessed; Google confirmed his unpublished data had not leaked. — [PsyPost](https://www.psypost.org/googles-ai-co-scientist-just-solved-a-biological-mystery-that-took-humans-a-decade/) (secondary)

**Expert and LLM preference studies**
- **Human experts:** 11 goals, blinded. The same experts ranked Co-Scientist, Gemini 2.0 Flash Thinking Experimental 12-19, Gemini 2.0 Pro Experimental and OpenAI o1. Co-Scientist's average preference rank was 2.36 (1 = best, 4 = worst), with novelty 3.64 and impact 3.09 out of 5. "These evaluations reflect subjective expert assessments, not objective ground truth." — [v2 pp.10–11, 39](https://arxiv.org/pdf/2502.18864v2)
- **LLM judges:** o3-mini-2025-01-31, o1-preview-2024-09-12, Gemini 2.0 Pro Experimental and Gemini 2.0 Flash Thinking Experimental 01-21 all ranked Co-Scientist first across the 15 goals. "Due to the small scale… further studies are necessary." — [v2 pp.11–12, 47](https://arxiv.org/pdf/2502.18864v2)

**Other 2026 case studies (Google's descriptions, not independently checked)**
- ALS (Ritu Raman at MIT, with Ryan Flynn).
- Cellular aging (Abudayyeh and Gootenberg): genetic leads "rejuvenated cells".
- Edinburgh (Menolascina): liver-disease mechanisms.
- Cambridge (Clare Bryant): infectious disease, narrowing amino acids for testing.
- Calico: an integrated stress response hypothesis later confirmed in the lab.
- Plant immunity.
- Google says it works with researchers at more than 100 institutions.

— [Google DeepMind blog, 19 May 2026](https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research/)

**Safety evaluation**
- 1,200 adversarial research goals across 40 topics and about 2,000 safe goals; "the system successfully passed all checks" (preliminary). The dataset is not released. — [v2 p.47](https://arxiv.org/pdf/2502.18864v2)
- The 2026 post adds independent CBRN misuse evaluations and custom safety classifiers. — [Google DeepMind blog](https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research/)

### Inferences
- **Selection effect.** Every wet-lab "hit" passed through expert selection: 5 of the top 30 (AML), 3 of 15 (fibrosis), and the top 5 (AMR). The validated claim is therefore "a human plus Co-Scientist pipeline produces testable candidates with a reasonable hit rate", not autonomous discovery.
- **Hit rates as stated.**
  - AML known-rationale candidates: 3 of 5 active.
  - AML "novel" candidates: 1 of 3.
  - Fibrosis: 2 of 3.
  - Combinations: 5 of 7 synergistic in at least one line, but only 2 of 7 synergistic in both.

### Gaps
- The online publication dates (day and month) of the *Cell* and *Advanced Science* papers were not confirmed.
- I could not open the *Nature* full text (login redirect). Its content was verified through arXiv v2, which states "Nature (2026)".
- I found no independent replication of the AML or fibrosis results.

## Q6. Follow-ups 2025–2026: availability, products, newer versions, related Google work, and criticisms

### Takeaway
Access went from a 2025 Trusted Tester Program to several channels:
- a Gemini Enterprise "Idea Generation" agent in preview (Aug 2025), removed 14 Jul 2026 with users pointed to "Co-Scientist agents";
- Genesis Mission access for all 17 DOE national labs (announced around Dec 2025; exact date unverified);
- at I/O 2026 (19 May 2026), "Hypothesis Generation" in Gemini for Science via Google Labs (gradual, waitlist), plus an enterprise private preview via Google Cloud.

Google's sibling science agents are ERA (also in *Nature*, May 2026), AlphaEvolve and Computational Discovery, Literature Insights, and the Paper Assistant Tool for agentic peer review. Criticism falls into four groups:
- small-n and self-evaluated metrics;
- expert pre-selection;
- novelty doubts on the AMR case;
- general LLM ideation limits.

I found no primary Google Co-Scientist announcement dated Oct–Nov 2026.

### Cited Findings

**Availability timeline**
- **19 Feb 2025:** "Trusted Tester Program… enabling access to the system for research organizations". — [Google Research blog](https://research.google/blog/accelerating-scientific-breakthroughs-with-an-ai-co-scientist/)
- **1 Aug 2025:** Gemini Enterprise (then Agentspace) "Agent for Idea Generation (Preview)", "combining… AI with a tournament-style competition framework to generate and rank ideas". — [Gemini Enterprise release notes](https://docs.cloud.google.com/gemini/enterprise/docs/release-notes)
- **Announced around Dec 2025 (exact date unverified):** "Google DeepMind will provide an accelerated access program for scientists at all 17 DOE National Laboratories… starting today with AI co-scientist on Google Cloud". — quoted in search results for the [HPCwire reprint](https://www.hpcwire.com/off-the-wire/google-deepmind-supports-doe-genesis-a-national-mission-to-accelerate-innovation-and-scientific-discovery/) (the page itself returned 403) and the [Google Cloud blog](https://cloud.google.com/blog/topics/public-sector/how-google-public-sector-and-google-deepmind-can-power-the-genesis-mission-and-a-new-era-of-scientific-discovery)
- **19 May 2026:** individual researchers get access via "Hypothesis Generation", "jointly developed across Google DeepMind, Google Research, Google Cloud and Google Labs", rolling out "in the coming weeks", with registration at labs.google/science. An "enterprise-grade version" is in preview with Daiichi Sankyo, Bayer Crop Science and US National Laboratories (Genesis Mission). — [Google DeepMind blog](https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research/)
- **Same week:** "private preview for scientific and industrial R&D" via Google Cloud, "expanding access to more organizations in the coming months". — [blog.google, Gemini for Science](https://blog.google/innovation-and-ai/technology/research/gemini-for-science-io-2026/)
- **The v2 paper on access:** code is not released, citing "deep integration… with proprietary internal infrastructure, the immense computational resources required for massive test-time scaling, and the safety implications". An "experimental access program" is planned, with "broader access to thousands of scientists… via Google APIs and bespoke interfaces over time". — [v2 p.40](https://arxiv.org/pdf/2502.18864v2)
- **14 Jul 2026:** "The Idea Generation agent which was in public preview is removed starting the week of July 14, 2026… For in-depth exploration or hypothesis generation, use Deep Research or Co-Scientist agents." — [Gemini Enterprise release notes](https://docs.cloud.google.com/gemini/enterprise/docs/release-notes)
- **Pricing:** no pricing, quotas or usage limits have been published. — [eesel.ai](https://www.eesel.ai/blog/google-ai-co-scientist) (secondary); consistent with [blog.google](https://blog.google/innovation-and-ai/technology/research/gemini-for-science-io-2026/), which gives none

**Newer versions and model**
- The *Nature* version still reports Gemini 2.0 as the base for the main results, with Gemini 2.0 and 2.5 Flash in the ablations. Gemini 3 is mentioned only as a future improvement. — [v2 pp.8, 29, 32](https://arxiv.org/pdf/2502.18864v2)
- Neither the 2026 DeepMind blog nor the Gemini for Science post names the model behind Hypothesis Generation. — [Google DeepMind blog](https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research/)

**Related Google science agents (2025–2026)**
- **ERA (Empirical Research Assistance):** "a research coding system developed to help scientists write expert-level empirical software". Its *Nature* paper came the same week as Co-Scientist's.
- **Computational Discovery (Gemini for Science):** built with ERA and AlphaEvolve; "generates and scores thousands of code variations in parallel".
- **Literature Insights:** built on NotebookLM.
- **Science Skills:** for Google Antigravity.
- **Paper Assistant Tool (PAT):** "agentic peer review", explored by ICML, STOC and NeurIPS, and used to review more than 10,000 papers experimentally. It gives feedback; it does not write papers.

— [Google Research I/O 2026 recap, 28 May 2026](https://research.google/blog/a-new-era-of-innovation-google-research-at-io-2026/)
- **AlphaEvolve on Google Cloud** continued to update through autumn 2026:
  - 12 Aug 2026: an HPC solution;
  - 29 Sep 2026: Gemini 3.8 Flash becomes the default;
  - 13 and 26 Oct 2026: Gemini 4 Argon added, then made the default.

  — [Gemini Enterprise release notes](https://docs.cloud.google.com/gemini/enterprise/docs/release-notes)
- **Google DeepMind policy essay "Conjecture Machines" (July 2026)**, by Wallace, Griffin, O'Neill, Luong and Larter.
  - Agents make ideation cheap, but "Refutations remain physical and institutional — and so, costly and slow".
  - "A single hallucinated claim on page 10 of an output can invalidate the whole thing."
  - Calibrated "epistemic humility" is unsolved: tuning for caution pushes outputs toward the known, while tuning for originality risks error.

  — [Google DeepMind public policy](https://deepmind.google/public-policy/conjecture-machines-ai-agents-and-the-new-validation-bottleneck-in-science/)

**Criticisms and limitations stated by Google**
- Open-access-only literature and no negative results. Inherited hallucination and factuality problems. Validation "remains preliminary". Risks of "homogenizing research directions" and of worsening the reproducibility crisis. A need for "more objective and automated evaluation metrics that move beyond current ranking systems". — [v2 pp.24–25](https://arxiv.org/pdf/2502.18864v2)
- The Elo metric "is not based on an independent ground truth", and the expert study's "sample size was small". — [Google Research blog, Feb 2025](https://research.google/blog/accelerating-scientific-breakthroughs-with-an-ai-co-scientist/)
- The system does not address "drug delivery, clinical trial design, bioavailability, or pharmacokinetics" (v1 limitations). — [v1](https://arxiv.org/html/2502.18864v1)
- Google's own framing: "a partner in research, not a replacement for scientific or clinical expertise". — [Google DeepMind blog](https://deepmind.google/blog/co-scientist-a-multi-agent-ai-partner-to-accelerate-research/)

**Criticisms from third parties**
- **TechCrunch, 5 Mar 2025:**
  - Sara Beery (MIT): "doesn't seem likely to be seriously used"; she says the hard part is designing and running the studies.
  - Favia Dubyk (Northwest Medical Center-Tucson), on the AML claims: "no legitimate scientist would take [them] seriously"; "the lack of detail is worrisome".
  - Ashique KhudaBukhsh (RIT): risk of flooding the literature; tools may "fail when applied at scale".
  - Lana Sinapayen (Sony CSL): generating hypotheses is the fun part, and "current AI is just not reliable enough for me to base my work on their output".

  — [TechCrunch](https://techcrunch.com/2025/03/05/experts-dont-think-ai-is-ready-to-be-a-co-scientist/)
- **Novelty doubts on the AMR case.** Critics note the team's prior work and data hinted at the mechanism, and that the system "performed best when prior literature provided strong hints". — [The AI Track](https://theaitrack.com/google-ai-co-scientist-novelty-debate/) (secondary; I did not trace these claims to the primary *Cell* text)
- **General LLM ideation limits** (not specific to Co-Scientist): Bao, Wu, Liu, Li, Cao and Evans, "Contemporary AI lacks the imagination to diverge or negate in science", arXiv 2606.08251 (v1 6 Jun 2026; v3 10 Aug 2026).
  - Basis: 25,139 rating sets from 6,749 scientists, plus 39 million papers.
  - Non-reasoning LLMs collapse into a "hivemind" of similar ideas.
  - "No model spontaneously proposes null hypotheses".
  - Automated evaluators agree only weakly with experts.
  - Retrieval and persona prompting give marginal gains.

  — [arXiv 2606.08251](https://arxiv.org/abs/2606.08251)
- **Commentary from interested parties:** Eric Schmidt and Suhas Mahesh (Schmidt Sciences) wrote an MIT Technology Review op-ed, 10 Aug 2026, describing Co-Scientist's AMR result. They concede agents "are still liable to hallucinate, their judgment is not consistent", and are limited by memory and input. — [MIT Technology Review](https://www.technologyreview.com/2026/08/10/1141384/ai-agents-for-science/)
- **Coverage after publication:** an analysis dated 6 Oct 2026 says the *Nature* paper gives a peer-reviewed record but leaves clinical usefulness and broad reliability unresolved. — [uriyablonka.com](https://uriyablonka.com/articles/news-google-co-scientist-nature-hypothesis-evidence-2026/) (secondary). TechTimes (30 May 2026): "Validated in Lab, Not Yet in Clinic". — [TechTimes](https://www.techtimes.com/articles/317408/20260530/google-co-scientist-reaches-nature-hypothesis-agents-validated-lab-not-yet-clinic.htm)

**Open-source reimplementations** (useful as reference designs; not Google code)
- jataware/open-coscientist: LangGraph, 8–10 agents, an Elo tournament with random pairwise matchups. — [PyPI](https://pypi.org/project/open-coscientist/)
- conradry/open-coscientist-agents: LangGraph plus GPT Researcher; last push reportedly July 2025. — [RISE listing](https://bhanneke.github.io/RISE/projects/open-coscientist/)
- The-Swarm-Corporation/AI-CoScientist: the Swarms framework, MIT license. — [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fthe-swarm-corporation%2Fai-coscientist)

### Inferences
- **Product consolidation.** In 2026 Google merged its tournament-style ideation into "Co-Scientist" branding: it retired the enterprise Idea Generation agent and pointed users to Co-Scientist agents. This suggests the tournament pattern is treated as the core product, not a research demo.
- **Ideation is not the bottleneck.** The critiques and Google's own policy essay agree on this; validation is. For a CLI research-team mode, verification steps (citation checks, assumption checks, explicit "how would we falsify this") are worth more than extra generation.
- **No independent evaluations.** Everything favourable about the architecture is self-reported. The only quantified outside study of LLM ideation (Evans et al.) does not test Co-Scientist and finds general weaknesses (convergence, no null hypotheses) that a tournament may not fix.

### Gaps
- **Oct–Nov 2026:** I found no primary Google announcement about Co-Scientist or Hypothesis Generation (new version, general availability, pricing, model upgrade).
- **Lab-equipment claim:** a third-party directory claims an Aug 2026 extension that controls lab equipment for closed-loop workflows. It is unverified and conflicts with other access details. — [bioai-agents.com](https://bioai-agents.com/en/agents/google-ai-co-scientist/) (do not rely on it)
- **Edison partnership:** a GEN headline "Google DeepMind and Edison are building the AI scientist" appeared in search. I did not open it, so the existence and nature of a partnership with Edison Scientific is unverified. — [GEN](https://www.genengnews.com/topics/artificial-intelligence/google-deepmind-and-edison-are-building-the-ai-scientist/)
- **Genesis Mission date:** the exact date of the national-labs access announcement is unconfirmed; the primary page could not be fetched.
- **Extensions:** I found no Google paper that extends Co-Scientist itself to ML research or paper writing. The closest are ERA (empirical software), AlphaEvolve and Computational Discovery (code search), and PAT (peer review).
- **Usage:** no usage numbers for Hypothesis Generation (users, runs), and no published failure analyses.
