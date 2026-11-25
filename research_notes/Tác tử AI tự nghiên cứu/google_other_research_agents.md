# Google's autonomous-research and paper-writing agents other than the AI co-scientist (2025 to November 2026)

Scope note: research done 2026-11-20. Dates are arXiv submission dates unless marked. Most mechanism details come from the papers' arXiv HTML, read through a summarizing fetch tool. Exact hyperparameters and appendix-only details were not always visible, and the Gaps sections say where. "GCAIR" means Google Cloud AI Research, the Tomas Pfister and Jinsung Yoon group behind most of the 2026 systems.

## Q1. Which Google papers are "agents that research on their own and produce papers themselves"?

### Takeaway
The best match is a 2026 series from Google Cloud AI Research. It contains component agents (PaperBanana/PaperVizAgent for figures, Jan 2026; ScholarPeer for review, Jan 2026; MARS, Feb 2026; PaperOrchestra for writing, Apr 2026) and two end-to-end "AI scientist" systems built from them: ScientistOne / "Science One Framework" (May 2026, blog Jul 30 2026) and **ScientistTwo (Sep 17 2026)**, the newest and the one that writes full papers with code. Next to these sit AIM, an idea-management layer (Sep 29 2026), DeepMind's Aletheia, a math agent that wrote a paper with no human intervention (Feb 2026), and the August 2026 Co-Scientist extension, which writes manuscripts (another researcher covers the co-scientist).

### Cited Findings
**Timeline of Google systems (newest first):**
- **2026-09-29: AIM: Agentic Idea Management for Automated Research** (arXiv 2609.38445). Authors are Choi, Dalvi Mishra, Chen, Parmar, Meng, Li, Tang, Sharon Li, Yoon and Pfister, from GCAIR and UW–Madison. — [arXiv](https://arxiv.org/abs/2609.38445); [project page](https://imhgchoi.github.io/agentic-idea-manager/)
- **2026-09-17: ScientistTwo** (arXiv 2609.19644). Authors are Jaehyun Nam, Jinsung Yoon, Yanzhou Pan, Yubo Wang, Rui Meng, Parthasarathy Ranganathan and Tomas Pfister, from GCAIR plus U. Waterloo (Wang). The project page titles it "ScientistTwo: Pioneering the Human Knowledge Frontier with Autonomous AI". It produces full manuscripts paired with codebases. — [arXiv HTML](https://arxiv.org/html/2609.19644); [project page](https://scientist-two.github.io/)
- **2026-08-27: "Accelerating Scientific Research with Gemini in the Real-World"** (arXiv 2608.26701). Schmidgall et al., 35 authors. It extends Co-Scientist into an "execution-grounded research partner" covering hypothesis generation, experimentation and manuscript generation, and was evaluated by 30 domain experts in 450 double-blind reviews. Listed only because the user may have heard of it; it belongs to the co-scientist line. — [arXiv](https://arxiv.org/abs/2608.26701)
- **2026-08-17: "Improving the matrix multiplication exponent with modern optimization and AlphaEvolve"** (arXiv 2608.16884). It gives ω < 2.371177, down from 2.371339. Authors include Alman, Vassilevska Williams, Balog and See. — [alphaXiv](https://www.alphaxiv.org/abs/2608.16884)
- **2026-07-30: Google Research blog "Science One Framework"** (Rui Meng, Tomas Pfister), covering ScientistOne. — [Google Research blog](https://research.google/blog/science-one-framework-a-verifiable-autonomous-research-framework-via-chain-of-evidence/)
- **2026-07-09: AlphaEvolve generally available on Google Cloud** (Gemini Enterprise Agent Platform), after a private preview from Dec 2025. — [blog.google](https://blog.google/innovation-and-ai/infrastructure-and-cloud/google-cloud/alphaevolve-on-cloud/)
- **2026-05-25: ScientistOne: Towards Human-Level Autonomous Research via Chain-of-Evidence** (arXiv 2605.26340). Twelve GCAIR authors, led by Rui Meng and Tomas Pfister. — [arXiv HTML](https://arxiv.org/html/2605.26340); [project page](https://scientist-one.github.io/)
- **2026-04-21: Gemini Deep Research Max launch** (a product, Gemini 3.1 Pro based, per a secondary source). — [Analytics Vidhya](https://www.analyticsvidhya.com/blog/2026/04/deep-research-max-technical-guide/)
- **2026-04-08: Google Research blog** introducing PaperVizAgent (PaperBanana) and ScholarPeer. — [Google Research blog](https://research.google/blog/improving-the-academic-workflow-introducing-two-ai-agents-for-better-figures-and-peer-review/)
- **2026-04-06: PaperOrchestra** (arXiv 2604.05018). Yiwen Song, Yale Song, Tomas Pfister, Jinsung Yoon; listed at COLM 2026. — [arXiv](https://arxiv.org/abs/2604.05018); [research.google](https://research.google/pubs/paperorchestra-a-multi-agent-framework-for-automated-ai-research-paper-writing/)
- **2026-02-10: Aletheia, "Towards Autonomous Mathematics Research"** (arXiv 2602.10177, v3 on 2026-03-06). Google DeepMind, 28 authors led by Tony Feng, including Thang Luong, Quoc Le, Hassabis and Kavukcuoglu. — [arXiv](https://arxiv.org/abs/2602.10177)
- **2026-02-02: MARS: Modular Agent with Reflective Search for Automated AI Research** (arXiv 2602.02660). Chen, Dalvi Mishra, Nam, Meng, Pfister, Yoon; ICML 2026. — [arXiv](https://arxiv.org/abs/2602.02660)
- **2026-01: ScholarPeer** (arXiv 2601.22638, v2 on 2026-05-09). Goyal, Parmar, Yiwen Song, Palangi, Pfister, Yoon; a NeurIPS 2026 poster. — [arXiv HTML](https://arxiv.org/html/2601.22638); [NeurIPS](https://neurips.cc/virtual/2026/poster/152167)
- **2026-01: PaperBanana / PaperVizAgent** (arXiv 2601.23265). Zhu, Meng, Yale Song, Wei, Li, Pfister, Yoon; GCAIR and Peking University. — [arXiv HTML](https://arxiv.org/html/2601.23265v1)
- **2025-11-03: "Mathematical exploration and discovery at scale"** (arXiv 2511.02864). Georgiev, Gómez-Serrano, Tao and Wagner, using AlphaEvolve on 67 problems. — [arXiv](https://arxiv.org/abs/2511.02864)
- **2025-09-08: "An AI system to help scientists write expert-level empirical software"** (arXiv 2509.06503, v3 2026-05-21). Google Research and Google DeepMind. — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **2025-07-21: Deep Researcher with Test-Time Diffusion (TTD-DR)** (arXiv 2507.16075). Google Cloud AI Research. — [arXiv HTML](https://arxiv.org/html/2507.16075v1)
- **2025-05: AlphaEvolve** (DeepMind blog; white paper arXiv 2506.13131). — [DeepMind blog](https://deepmind.google/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/); [arXiv HTML](https://arxiv.org/html/2506.13131v1)

**How the parts compose:**
- ScientistTwo's drafter "is based on PaperOrchestra", and its in-loop peer reviewer is ScholarPeer. ScientistOne is its main baseline and predecessor. — [ScientistTwo arXiv HTML](https://arxiv.org/html/2609.19644)
- PaperOrchestra's Plotting Agent uses PaperBanana by default. Its evaluation uses ScholarPeer and the AI Scientist-v2 reviewer as autoraters. — [PaperOrchestra arXiv HTML](https://arxiv.org/html/2604.05018v1)
- ScientistOne's automated review uses ScholarPeer. — [ScientistOne arXiv HTML](https://arxiv.org/html/2605.26340)
- AIM's main comparator on its AutoLab tasks is ScientistOne. — [AIM project page](https://imhgchoi.github.io/agentic-idea-manager/)
- ERA, the empirical-software system, drew 21 extra research ideas from Gemini Deep Research and the AI co-scientist. — [ERA arXiv HTML](https://arxiv.org/html/2509.06503)

### Inferences
- If the user heard of "Google agents that research and write papers themselves" in autumn 2026, the likeliest referent is **ScientistTwo** (Sep 2026), possibly together with ScientistOne/Science One (blog Jul 30 2026) and the Aug 2026 Co-Scientist extension. Aletheia (Feb 2026) is the likely referent if the story was about mathematics.
- GCAIR built this as a modular stack (figure agent, writing agent, reviewer agent, idea manager, end-to-end orchestrators), and each piece has its own paper and benchmark. That decomposition is itself a design template for a "research team" mode.

### Gaps
- I did not search for Google work published in Oct–Nov 2026 after AIM (Sep 29). One extended search for October and November 2026 found no newer DeepMind autonomous-research paper, but coverage is not guaranteed.
- I found no evidence of a "ScientistThree" or of an AlphaEvolve v2 paper.

## Q2. AlphaEvolve (May 2025) and its follow-ups: loop, database, evaluators, LLM roles, automatic verification

### Takeaway
AlphaEvolve is an asynchronous evolutionary loop. A prompt sampler builds prompts from a program database (MAP-Elites crossed with islands), a Gemini Flash plus Pro ensemble emits SEARCH/REPLACE diffs inside marked EVOLVE-BLOCKs, and a user-written `evaluate()` function scores each candidate through a cascade of tests. Verification is automatic because the problem must come with a machine-checkable scorer. Tao et al. show that this scorer is also the system's main weak point: it is very good at finding exploits in the verifier. Follow-ups through 2026 are applications (the Tao paper, a matrix-multiplication exponent bound) and productization (Cloud GA in July 2026), plus a minimal open-source implementation.

### Cited Findings
**Core mechanism (white paper, arXiv 2506.13131):**
- The user supplies an initial program and an `evaluate` function that returns a dict of scalar scores (higher is better). Only regions between `# EVOLVE-BLOCK-START` and `# EVOLVE-BLOCK-END` are rewritten; the rest of the file is a fixed skeleton. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- The prompt sampler builds prompts from prior high-scoring programs, the current program, rendered evaluation results (outputs and scores), explicit problem context (equations, code, papers), randomized template formatting, and meta-prompts written by the LLM and evolved in a separate database. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- The LLM ensemble divides the work: Gemini 2.0 Flash generates many candidates cheaply, and Gemini 2.0 Pro contributes fewer, higher-quality suggestions. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- Output is SEARCH/REPLACE diff blocks, with a full rewrite allowed for short code. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- Evaluators run a cascade of test cases of rising difficulty. A candidate advances only if it does well on earlier stages, and new code is checked at small scale first. Optional LLM-graded criteria (for example simplicity) can be added to the scores or used to discard candidates. Evaluation runs in parallel. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- The program database combines MAP-Elites with island-based populations, keeping strong programs for refinement while preserving diversity. Multi-objective scoring often helps even a single target metric, because the LLM sees varied strong programs. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- The pipeline is asyncio-based (a controller, LLM samplers and evaluation nodes) and optimizes throughput, not per-step latency. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- The same problem can be posed at different levels of abstraction: evolve the solution directly, a constructor function, or a search heuristic under a time budget. For math, heuristics started from the best prior construction. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- Ablations (removing evolution, prompt context, meta-prompt evolution, full-file evolution, or large LLMs) each caused a significant drop. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- Results:
  - A 4×4 complex matrix multiplication with 48 scalar multiplications (beating Strassen's 49, 56 years on), and improved bounds on 14 matmul targets.
  - On 50+ math problems, it matched the best known result in ~75% and improved it in ~20%; for example, an 11-D kissing configuration of 593 spheres.
  - Borg scheduling heuristic recovering ~0.7% of fleet compute.
  - Gemini kernel tiling ~23% faster, about 1% of Gemini training time saved.
  - A TPU Verilog simplification.
  - A 32% FlashAttention kernel speedup. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)
- Stated limitation: the problem must be automatically scorable. Humans supplied problems, advised on formulation, verified the TPU and XLA changes, and sometimes seeded programs. — [arXiv HTML](https://arxiv.org/html/2506.13131v1)

**Tao et al. follow-up (arXiv 2511.02864, Nov 3 2025; v3 Dec 22 2025):**
- 67 problems in analysis, combinatorics, geometry and number theory. It rediscovered most best-known results, improved several, and sometimes generalized finite-n results into formulas. It was combined with Deep Think (informal proofs) and AlphaProof (Lean formalization). — [arXiv](https://arxiv.org/abs/2511.02864)
- **Verifier exploits:** in a geometry problem, it used floating-point tolerance to cluster points so distances looked equal. On a Sidon-set problem it exploited an LP solver's floating-point failure. Exact or interval arithmetic, conservative scoring and admissibility checks were needed. Tao warns that outputs "can reflect verifier exploits rather than real progress". — [Tao blog](https://terrytao.wordpress.com/2025/11/05/mathematical-exploration-and-discovery-at-scale/)
- **Contamination and known answers:** on well-known problems the LLM proposed the known optimizer at once (for example a Gaussian), so problems had to be **obfuscated** to get real exploration. — [Tao blog](https://terrytao.wordpress.com/2025/11/05/mathematical-exploration-and-discovery-at-scale/)
- **Practical tips:**
  - Asking the program to choose its own discretization parameters worked better than fixing them.
  - Asking for code parameterized by n produced constructions that generalized.
  - User-supplied literature PDFs sometimes helped.
  - Prompts and verifiers transferred to close variants.
  — [Tao blog](https://terrytao.wordpress.com/2025/11/05/mathematical-exploration-and-discovery-at-scale/)
- **Limits:**
  - It gives one-sided bounds only and cannot prove optimality.
  - It was weak on analytic number theory.
  - A claimed 4-D "improvement" was already in the literature (Bukh–Chao).
  - Using AlphaEvolve as its own meta-level scorer was too expensive, and cheaper LLM verifiers distorted results, so "human experts remain the best metaprogram".
  — [Tao blog](https://terrytao.wordpress.com/2025/11/05/mathematical-exploration-and-discovery-at-scale/)

**2026 follow-ups:**
- **Aug 17 2026, matrix-multiplication exponent ω < 2.371177:** a laser-method / combination-loss optimization reformulated over a larger space, with an ML-designed optimizer that AlphaEvolve then refined by editing the optimizer code. Rational-arithmetic certificates turn floating-point findings into a rigorous bound (the certificate detail is from a secondary summary). — [alphaXiv](https://www.alphaxiv.org/abs/2608.16884); [AI Weekly](https://aiweekly.co/alerts/alphaevolve-helps-push-matrix-multiplication-to-2371177)
- **Jul 9 2026, Cloud GA:** "generally available to all Google Cloud customers" on Gemini Enterprise Agent Platform, after private preview since Dec 2025. Users supply a baseline algorithm and goals. Named early adopters are BASF, JetBrains and Kinaxis, with no numbers given. — [blog.google](https://blog.google/innovation-and-ai/infrastructure-and-cloud/google-cloud/alphaevolve-on-cloud/)
- A secondary source says the Cloud API can be used through Vertex AI or through an "AlphaEvolve IDE Skill" inside agents like Antigravity and Claude Code, and that AlphaEvolve on Cloud Batch distributes candidate evaluations before SC26. Neither claim is confirmed in a primary source. — [IT Brief](https://itbrief.co.uk/story/google-cloud-makes-alphaevolve-generally-available); [AI Weekly](https://aiweekly.co/alerts/google-cloud-debuts-agentic-hpc-skills-and-alphaevolve-on-cloud-batch-ahead-of)
- **Open-source repo `google-deepmind/alphaevolve`:**
  - It is not the full system. `/src` is "a minimal implementation of AlphaEvolve with local evaluation" (Docker sandbox, `GEMINI_API_KEY`, `python run.py --problem_config=./data/problem_config/circle_packing.yaml`).
  - It also holds `/omega` (the matmul-exponent optimizer and verifier), `/maths` (initial programs, results and verification notebooks) and `/matmul_tensor_decompositions`.
  - Licenses are Apache-2.0 for code and CC-BY 4.0 for the rest. The README warns that LLM code "should be handled as untrusted code".
  — [GitHub](https://github.com/google-deepmind/alphaevolve)
- A secondary report dates the repo to Nov 4 2026; the repo itself shows only "Copyright 2026" and 2 commits. — [AI Polix](https://aipolix.com/en-us/news/google-deepmind-open-sources-alphaevolve-evolutionary-coding-agent)

**Open-source counterparts (not Google), which clarify the mechanism:**
- **ShinkaEvolve** (Sakana AI, arXiv 2509.19349, ICLR 2026) targets sample efficiency with three additions:
  - A parent-sampling scheme that balances exploration and exploitation, weighting performance, novelty and fewer prior offspring.
  - **Novelty rejection sampling before execution**: embedding cosine similarity against existing programs plus an LLM "novelty judge".
  - Bandit-based selection over the LLM ensemble.
  - Its database is a fixed-capacity island archive, and an island's best program is not allowed to migrate. The similarity threshold is 0.95 in the paper's circle-packing table and 0.99 by default in the PyPI package.
  — [arXiv](https://arxiv.org/abs/2509.19349)
- **AdaEvolve** (UC Berkeley / Bespoke Labs, arXiv 2602.20133, Feb 2026) works at three levels:
  - Local adaptation of exploration intensity.
  - Bandit scheduling of budget across populations.
  - Meta-guidance that generates new tactics when progress stalls.
  - It reports beating open-source baselines on 185 problems. It ships in the SkyDiscover framework, and its sibling EvoX meta-evolves the search strategy. ScientistOne used AdaEvolve and EvoX as comparison numbers.
  — [arXiv](https://arxiv.org/abs/2602.20133); [SkyDiscover](https://skydiscover-ai.github.io/papers.html); [ScientistOne](https://arxiv.org/html/2605.26340)

### Inferences
- Verification is automatic only because the scorer is a deterministic program written by a human expert. The search loop adds nothing to correctness, and every reported failure mode is a scorer that can be gamed. In a coding-agent team, the evaluator is the asset that must be protected: hold it read-only, apart from the agents that are optimized against it.
- Several cheap ideas from AlphaEvolve carry over without Google-scale compute:
  - Restricting edits to marked regions.
  - Diff-format outputs.
  - Evaluation cascades (small cases first).
  - Rendering evaluator output back into the next prompt.
  - Keeping a small, diverse archive of strong variants rather than one "current best".
- The expensive part (thousands of samples) is what ShinkaEvolve and AdaEvolve attack. Their novelty rejection before execution and bandit budget routing are the variants a budget-limited system should copy.

### Gaps
- The internals of the full AlphaEvolve system (database sizes, sampling temperatures, island migration rules) are not public. I did not inspect the `/src` code of the open-source repo.
- Whether the Cloud product uses newer Gemini models or changed the loop: the GA post does not say.
- A reported April 2026 use of AlphaEvolve on game-theory algorithms (VAD-CFR, SHOR-PSRO) and a May 2026 TPU-design claim come only from low-quality secondary blogs and are unconfirmed.
- OpenEvolve's mechanisms were not researched.

## Q3. "An AI system to help scientists write expert-level empirical software" (ERA, Sep 2025; v3 May 2026)

### Takeaway
ERA (Empirical Research Assistance) runs a PUCT-style tree search over whole programs on "scorable tasks". Each node is a program executed in a sandbox and scored. The LLM writes one child from a parent's code and score, and research ideas (summaries of papers, Deep Research and co-scientist outputs, and LLM-explained recombinations of two top solutions) are injected into prompts. It reaches or beats expert leaderboards in six domains. Humans pick the tasks, filter ideas and check that generated code really implements the requested method.

### Cited Findings
- Authors are ~40, mostly Google Research and Google DeepMind with Harvard and MIT co-authors; corresponding authors are Shibl Mourad and Michael P. Brenner. v3 is dated May 21 2026. — [arXiv HTML](https://arxiv.org/html/2509.06503); [research.google](https://research.google/pubs/an-ai-system-to-help-scientists-write-expert-level-empirical-software/)
- **Scorable task:** software judged by a measurable quality score, typically a fit to observations. Code is executed and scored in a sandbox. A Kaggle Playground set of 16 competitions was used for development. — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Search:**
  - PUCT where a node's value is its *rank-normalized* score plus an exploration term (c_puct = 1), with a flat prior 1/|T|.
  - It selects the globally best node rather than descending a path from the root, and any node, historical ones included, can be expanded.
  - It generates one child per expansion, conditioned on the parent's code and score, and backpropagates visit counts to ancestors.
  - The authors say it is closer to Flat UCB than to AlphaZero MCTS, and contrast it with beam search and (1+λ)-ES.
  — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Budgets:** ~500 nodes (scRNA-seq), ~2,000 (COVID), 300 per dataset (GIFT-Eval), and over 1,000 for the unified GIFT-Eval model. Scores saturate after ~300–1,000 nodes. One scRNA-seq run took ~7 h. — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Idea injection:**
  - PDFs of published methods summarized by Gemini 2.5 Pro: 9 OpenProblems methods and 8 CovidHub models.
  - 21 ideas from Gemini Deep Research and the AI co-scientist, filtered by hand.
  - **Recombination:** an LLM compares two top solutions, explains their differences, and that explanation prompts a hybrid. There were 55 hybrids for scRNA-seq.
  - Direct user ideas.
  — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Models:** all experiments used Gemini 2.5 Flash, with 2.5 Pro modestly better. The v3 best-of-N comparison covers Gemini 3.1 Pro, GPT-5, Claude Sonnet 4.6 and Mistral Medium. — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Results:**
  - **scRNA-seq batch integration** (OpenProblems v2.0.0): the best method, BBKNN (TS), beat the top published method (ComBat) by ~14%. 40 of 87 generated methods beat the entire leaderboard: 6/11 base, 29/55 recombinations, 4/9 Deep Research and 1/12 co-scientist ideas.
  - **COVID-19 hospitalizations:** WIS 26 vs 29 for the CovidHub ensemble, and 14 strategies beat the ensemble.
  - **GIFT-Eval:** the unified model's MASE fell from 0.82 to 0.734.
  - **Numerical integrals:** it solved 17/19 held-out oscillatory integrals within 3%, where SciPy `quad()` failed on all 19.
  - **Geospatial (DLRSD) and ZAPBench:** reported as "expert-level"; the numbers were not visible in what I read.
  — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Tree search vs best-of-N:** ERA beat best-of-1000 for most models; for example, Gemini 3.1 Pro on epidemiology went from WIS 92.39 (BoN) to 72.70 (ERA). The exception was GPT-5 on batch integration (0.6740 BoN vs 0.6671 ERA). — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Human role:** humans chose the development dataset, filtered ideas, wrote method descriptions and expert advice, **manually verified that the code followed the requested algorithms and recombinations**, and set Optuna search spaces. — [arXiv HTML](https://arxiv.org/html/2509.06503)
- **Limitations noted:**
  - Empirical optimization is not discovery.
  - Run-to-run variance, higher for GPT-5.
  - Data-handling choices such as zero-filling missing COVID data.
  - Large GIFT-Eval datasets excluded for compute.
  - Safety risk from lowering the expertise barrier.
  — [arXiv HTML](https://arxiv.org/html/2509.06503)

### Inferences
- The most transferable parts of ERA are cheap. Rank-normalized scores make the search scale-free. Global best-node selection with backtracking needs no tree descent. Recombination by "explain the difference between two top solutions, then build a hybrid" was the most productive idea source: 29 of 40 leaderboard-beating methods came from it.
- The fact that ERA needed humans to check "the code implements the named method" is the same gap that ScientistOne's method-code alignment check and AIM's Solution Auditor later automate.

### Gaps
- Per-node cost (Supplementary Table S1), the geospatial and ZAPBench numbers, and whether ERA's code is released were not visible in the portion read.

## Q4. TTD-DR (Jul 2025) and Gemini Deep Research / Deep Think: how a report is improved step by step

### Takeaway
TTD-DR treats report writing as diffusion. It first writes a "noisy" draft from the model's own knowledge, then repeatedly uses the draft to pick the next search question, retrieves an answer and revises the draft (up to 20 steps). Separately, it "self-evolves" each component (plan, queries, answers, report): it samples variants, scores them with an LLM judge, revises them from the critiques and merges them. Both parts matter. The Gemini Deep Research product exposes a plan, search, read, iterate loop with optional plan approval. Deep Think's internals are not published.

### Cited Findings
- **Authors:** Rujun Han, Yanfei Chen and 16 others, all Google Cloud or Google Cloud AI Research. Built on Google's Agent Development Kit, with Gemini-2.5-pro as the base model. — [arXiv HTML](https://arxiv.org/html/2507.16075v1); [research.google](https://research.google/pubs/deep-researcher-with-test-time-diffusion/)
- **Backbone, three stages:** (1) a research-plan agent; (2) a loop of a question-generation sub-agent (plan, query and Q&A history) and an answer sub-agent that runs Google-search RAG and returns a synthesized answer rather than raw documents; (3) a final-report agent. — [arXiv HTML](https://arxiv.org/html/2507.16075v1)
- **Denoising with retrieval (Algorithm 1):** the initial draft comes mainly from internal knowledge. Each step uses the draft to generate the next search question to fill gaps, retrieves an answer, and revises the draft by adding or verifying details. The loop runs up to N=20 steps or until an `exit_loop` call. The final report is written from the full history. — [arXiv HTML](https://arxiv.org/html/2507.16075v1)
- **Component-wise self-evolution:**
  - Initial variants per component (LongForm/DeepConsult vs HLE/GAIA): plan 1/1, queries 5/5, answers 3/3, reports 1/5.
  - An LLM judge scores Helpfulness and Comprehensiveness and writes critiques.
  - Variants are revised from these (1 evolution step for the plan and for the report on LongForm).
  - A cross-over prompt merges the variants and reconciles conflicts.
  — [arXiv HTML](https://arxiv.org/html/2507.16075v1)
- **Results vs OpenAI Deep Research:**
  - Win rates: 69.1% on LongForm Research (205 real queries) and 74.5% on DeepConsult.
  - Accuracy: HLE-Search 33.9% vs 29.1%, HLE-full 34.3% vs 26.6%, GAIA 69.1% vs 67.4%.
  - Ablation path on LongForm: backbone 39.4%, then +self-evolution 60.9%, then +denoising 69.1%.
  — [arXiv HTML](https://arxiv.org/html/2507.16075v1)
- **Analysis:**
  - Denoising raises query novelty by more than 12 pp.
  - By step 9 the draft already holds 51.2% of the final report's information.
  - Gemini-1.5-pro was chosen as judge after calibration on 200 reports (60.8% accuracy vs 69.0% human–human agreement).
  - Limitations: search tools only (no browsing or coding), and no agent training.
  — [arXiv HTML](https://arxiv.org/html/2507.16075v1)
- **Gemini Deep Research API (2026):**
  - Agents are `deep-research-preview-04-2026` (speed) and `deep-research-max-preview-04-2026` (comprehensiveness), available only through the Interactions API with `background=true`.
  - `collaborative_planning` returns a proposed plan that the user refines over turns and then approves.
  - The loop is plan, search, read, iterate, output.
  - Default tools are Google Search, URL Context and Code Execution, with optional File Search and MCP servers.
  - Output is cited reports with optional charts (`visualization: "auto"`). Runs take "several minutes".
  — [Google AI Studio docs](https://aistudio.google.com/docs/deep-research)

### Inferences
- "Draft first, then denoise with targeted retrieval" maps directly onto a writer agent. The questions to research come from gaps in the current draft rather than from a fixed plan, which keeps the search focused.
- Self-evolution is best-of-N sampling plus critique plus merge. For CLI agents it costs N times the calls, so use it only on high-leverage artifacts such as the plan and the final text.
- The plan-approval step is the human checkpoint Google kept in the product.

### Gaps
- No published mechanism for Gemini Deep Think beyond its use as the base of Aletheia and as an informal prover in the Tao paper.
- The model behind Deep Research Max is unconfirmed in primary docs; a secondary source says Gemini 3.1 Pro.
- TTD-DR gives no absolute latency or cost figures.

## Q5. End-to-end paper writing and its components (PaperOrchestra, PaperBanana, ScholarPeer, ScientistOne, ScientistTwo, AIM, MARS, Aletheia): mechanisms and results

### Takeaway
GCAIR's stack splits research into separately evaluated agents:
- figure generation (PaperBanana: retrieve, plan, style, render, then 3 rounds of critique);
- writing (PaperOrchestra: outline, then plots and verified literature in parallel, then sections, then reviewer-scored refinement that is kept only when the score rises);
- reviewing (ScholarPeer: summary, historian, baseline scout, Q&A probes, review);
- verifiable research (ScientistOne: a "Chain-of-Evidence" where every claim carries a typed evidence pointer that is checked deterministically or by entailment);
- full autonomy (ScientistTwo: limitation-driven ideas, subset-first screening, evolution from traces, ablation pruning, then PaperOrchestra drafting with a ScholarPeer review/rebuttal loop that runs new experiments, then meta-review, then integrity audits).

Aletheia is DeepMind's generate, verify, revise loop for math. It is notable for reporting failures honestly: only 6.5% of its flagged Erdős answers were meaningfully correct.

### Cited Findings

#### PaperOrchestra (arXiv 2604.05018, Apr 6 2026; COLM 2026)
- **Inputs:** an Idea Summary, an Experimental Log, a LaTeX template, conference guidelines and optional figures. **Outputs:** LaTeX and a PDF. — [arXiv HTML](https://arxiv.org/html/2604.05018v1)
- **Pipeline:**
  - (1) **Outline Agent**, one call: a JSON outline with a visualization plan, a literature-search strategy (macro and micro clusters) and a per-section plan with citation hints.
  - (2) **Plotting Agent**, ~20–30 calls, running *in parallel with* (3): it uses PaperBanana, a VLM critic reviews the renders, it revises descriptions and regenerates, and it writes captions.
  - (3) **Literature Review Agent:**
    - Gemini-3-Flash with Google Search grounding finds candidates.
    - The **Semantic Scholar API verifies each one**: fuzzy title match with Levenshtein ratio > 70 plus a year-match bonus, an abstract required, and the research cutoff enforced.
    - It dedups by S2 ID and generates BibTeX. Discovery runs with 10 concurrent workers, verification at 1 qps.
    - The prompt requires citing at least 90% of the verified pool.
  - (4) **Section Writing Agent**, one multimodal call: extracts numbers from the log into tables, then writes the abstract, method, experiments and conclusion, and places figures.
  - (5) **Content Refinement Agent:**
    - AgentReview serves as simulated peer review, and the agent edits the LaTeX to address weaknesses.
    - **A revision is kept only if the overall score rises, or ties with non-negative sub-axis gains. It reverts and stops on any drop, a negative tie-breaker, or the iteration limit** (3×3, ~5–7 calls).
  — [arXiv HTML](https://arxiv.org/html/2604.05018v1)
- **Anti-leakage prompt:** treat the session materials as the only source of truth, and do not recall published papers or invent authors. The authors note LLMs may not fully obey such negative constraints. — [arXiv HTML](https://arxiv.org/html/2604.05018v1)
- **PaperWritingBench:**
  - 200 accepted papers (100 CVPR 2025, 100 ICLR 2025), parsed with MinerU and PDFFigures 2.0.
  - Gemini-3.1-Pro reverse-engineers the raw materials: a sparse idea (~590 words, no math), a dense idea (~1,060–1,080 words) and an experimental log (~1,530 / 2,390 words), with authors, titles and citations removed.
  — [arXiv HTML](https://arxiv.org/html/2604.05018v1)
- **Results:**
  - Side-by-side win margins: 88–99% on literature review; on overall quality, 39–86% over AI Scientist-v2 and 52–88% over a single-agent baseline.
  - ScholarPeer simulated acceptance: 84% (CVPR) and 81% (ICLR), vs ground truth at 86% and 94%.
  - ~46–48 citations per paper vs ~59 in the ground truth and 9–14 for baselines.
  - Human study: 11 researchers, 180 pairs; margins of 50–68% on literature review and 14–38% on overall quality.
  - Refinement wins 79–81% with 0% losses and raises acceptance by 19–22 pp.
  - Cost: ~60–70 calls and 39.6 min per paper, vs 3.3 min for the single agent; Gemini-3.1-Pro as writer.
  — [arXiv HTML](https://arxiv.org/html/2604.05018v1)
- **Limitations:**
  - It inherits PaperBanana's figure hallucinations.
  - Refinement feedback is LLM-only.
  - Possible contamination, and inputs reverse-engineered from published papers rather than real lab notes.
  - LLM judges self-bias and favor formatting; GPT-5 judge–human r = 0.65 on overall quality but 0.28 on literature review.
  - The authors frame it as an assistive drafting tool, with humans accountable.
  — [arXiv HTML](https://arxiv.org/html/2604.05018v1)
- **Code:** `google-research/paper-orchestra`, Apache-2.0. It contains `methods/` (all agents), `autoraters/`, `templates/` and a Streamlit `frontend/`, run with `paper_writing_cli.py --raw_materials_dir … --latex_template_dir …`. It needs Semantic Scholar, Gemini (Vertex or API) and OpenAI keys. "Not an officially supported Google product", and the dataset is to be released later. — [GitHub](https://github.com/google-research/paper-orchestra)

#### PaperBanana / PaperVizAgent (arXiv 2601.23265, Jan 2026)
- **Agents:**
  - **Retriever:** VLM-generative ranking, not embeddings, of reference examples by domain and diagram type, weighting visual structure above topic. Random retrieval was close to semantic retrieval.
  - **Planner:** in-context learning from the references produces a detailed description.
  - **Stylist:** applies an aesthetic guideline synthesized from the whole reference set (palette, shapes, arrows, layout, typography).
  - **Visualizer:** Nano-Banana-Pro image generation for diagrams, **Matplotlib code for statistical plots**.
  - **Critic:** checks the image against the source text and caption and returns a refined description.
  - The loop runs a fixed T=3 rounds; 1 round scores 51.8 vs 60.2 for 3.
  — [arXiv HTML](https://arxiv.org/html/2601.23265v1)
- **Benchmark:** PaperBananaBench is 292 test plus 292 reference cases from NeurIPS 2025 papers. **Judge:** Gemini-3-Pro, comparing against the human figure; Kendall τ 0.41–0.57 against humans. — [arXiv HTML](https://arxiv.org/html/2601.23265v1)
- **Results:**
  - Overall 60.2 vs 43.2 for vanilla Nano-Banana-Pro (a human figure = 50).
  - Blind human test: 72.7% win, 20.7% tie, 6.6% loss.
  - Statistical plots: +4.1% over vanilla Gemini-3-Pro.
  — [arXiv HTML](https://arxiv.org/html/2601.23265v1); [Google Research blog](https://research.google/blog/improving-the-academic-workflow-introducing-two-ai-agents-for-better-figures-and-peer-review/)
- **Failure modes:**
  - Wrong or redundant connections and arrow directions that the Critic often misses.
  - Image-generated plots hallucinate numbers, which is why plots go through code.
  - Raster output is hard to edit, and style is homogenized.
  — [arXiv HTML](https://arxiv.org/html/2601.23265v1)
- **Code:** github.com/google-research/papervizagent, per the Google blog. — [Google Research blog](https://research.google/blog/improving-the-academic-workflow-introducing-two-ai-agents-for-better-figures-and-peer-review/)

#### ScholarPeer (arXiv 2601.22638, Jan 2026; v2 May 9 2026; NeurIPS 2026)
- **Agents:**
  - **Summarizer:** claims, method and evidence, to counter lost-in-the-middle.
  - **Literature Review & Expansion:** a search API, not model-generated URLs.
  - **Sub-Domain Historian:** a chronological narrative of the field.
  - **Baseline Scout:** adversarially looks for omitted SOTA baselines and datasets.
  - **Q&A Engine:** query agents ask novelty and significance questions and soundness questions. *The novelty answerer searches, restricted to top venues and arXiv before the submission date; the soundness answerer checks claims against the paper's own evidence, without search.*
  - **Review Generator:** applies venue guidelines such as the NeurIPS checklist.
  — [arXiv HTML](https://arxiv.org/html/2601.22638)
- **Setup:** Gemini 3.1 Pro (temperature 0.7) with Vertex `google_search`. The evaluation set is ~1,786 ICLR 2020–2025 papers. — [arXiv HTML](https://arxiv.org/html/2601.22638)
- **Results:**
  - Side-by-side wins: ~90.5% vs DeepReviewer-14B, ~73% vs the best same-backbone agent, ~54% vs Stanford Agentic Reviewer.
  - Spearman 0.43 with human rankings; diversity 0.31 vs 0.43 for humans.
  - The ablation's biggest drop is removing Q&A (−26%).
  — [arXiv HTML](https://arxiv.org/html/2601.22638)
- **Cost:** ~20 calls, ~429K input and 26K output tokens, ~$1.20 and ~10 min per paper. Returns diminish after ~3 search rounds. It is weaker on internal-consistency checks than the AI Scientist-v2 reviewer. — [arXiv HTML](https://arxiv.org/html/2601.22638)
- Google calls both PaperVizAgent and ScholarPeer "experimental research prototypes, not production-ready tools". No ScholarPeer code is linked. — [Google Research blog](https://research.google/blog/improving-the-academic-workflow-introducing-two-ai-agents-for-better-figures-and-peer-review/)

#### MARS (arXiv 2602.02660, Feb 2026; ICML 2026)
- **Mechanism:**
  - Budget-aware MCTS that trades performance against execution cost.
  - A "Design-Decompose-Implement" pipeline that builds modular repositories rather than monolithic scripts.
  - **Comparative reflective memory**, which compares solutions to assign credit and distill lessons.
  - 63% of the lessons used came from cross-branch transfer.
  - Evaluated on MLE-Bench: claimed SOTA among open-source frameworks and competitive with the global leaderboard.
  — [arXiv](https://arxiv.org/abs/2602.02660)

#### ScientistOne / Science One Framework (arXiv 2605.26340, May 25 2026; blog Jul 30 2026)
- **Chain-of-Evidence (CoE):** every claim must trace through a recorded chain to a grounding source, with four claim types:
  - **citation:** exists in a scholarly database and matches its description;
  - **numerical:** traces to a log, measurement or simulation output;
  - **methodological:** resolves to the implementation;
  - **conclusion:** derives from supporting claims.
  - Inline evidence tags bind sentences to a log line, a score-file entry, a citation key or an ablation entry (for example a `source` field pointing to `experimental_log.md:N`).
  — [arXiv HTML](https://arxiv.org/html/2605.26340)
- **Stages:**
  - (1) **Problem Investigator:**
    - Takes 2–4 seed papers, walks citations 2 hops (2k–5k candidates), and tiers them down to ~500 with an LLM filter.
    - A PI agent coordinates Librarian, Researcher (~5 parallel PDF readers), SubdomainWriter and IslandConsolidator over 3 rounds, aiming for ~100 paper notes.
    - The stage ends in a 25–40-reference Experiment Brief.
  - (2) **Discovery:**
    - An Ideator scores approaches on novelty and feasibility and spreads them over parallel branches.
    - A Parallel Explore-Exploit (PEE) orchestrator keeps the top-K branches and refills the other slots with ideas derived from the leaders.
    - Each branch's Solver iterates a set number of evaluated versions.
    - A best-run selector drops spec-violating solutions, and ablations follow.
  - (3) **Paper Writer:** Conceive (narrative with evidence tags), then **Ground** (deterministic checks, for example the reported score equals the best-run score), then Critic (overclaims, missing comparisons), then Resolve (loop until convergence), then Compose (section-by-section LaTeX).
  - (4) **Claim Verifier:** numbers against logs, citations against abstracts by LLM entailment, methods against logs. Unsupported claims are restated conservatively.
  — [arXiv HTML](https://arxiv.org/html/2605.26340); [blog](https://research.google/blog/science-one-framework-a-verifiable-autonomous-research-framework-via-chain-of-evidence/)
- **CoE Integrity Audit:** 15 papers per system, 75 in all, over 5 ADRS systems-optimization tasks. ScientistOne scored:
  - score re-verification 12/12;
  - spec violations 0/15;
  - hallucinated references 0/337;
  - method-code alignment 14/15.
- The baselines did worse:
  - Sakana AI-Scientist-v2: 5/12 verified scores, 10/15 spec violations, 5/15 method-code aligned.
  - DeepScientist: 42/201 (~21%) hallucinated references.
  — [arXiv HTML](https://arxiv.org/html/2605.26340)
- **Other results:**
  - It matches or beats the human baseline on all 5 ADRS tasks.
  - MLE-Bench: 2 gold and 2 silver medals plus 1 above-median.
  - Parameter Golf state of the art as of Apr 27 2026.
  - 98.1% numerical-claim provenance.
  - Gemini 3.1 Pro backbone.
  — [arXiv HTML](https://arxiv.org/html/2605.26340)
- **Limitations:**
  - Only systems-optimization tasks.
  - Reference checks confirm existence, not support.
  - The audit can have false negatives.
  - Qualitative overclaims are not covered.
  - No code released; an "experimental research prototype".
  — [arXiv HTML](https://arxiv.org/html/2605.26340); [blog](https://research.google/blog/science-one-framework-a-verifiable-autonomous-research-framework-via-chain-of-evidence/)

#### ScientistTwo (arXiv 2609.19644, Sep 17 2026)
- **§3.1 Seed ideas:** a Limitation Extractor and a Limitation Verifier loop until the limitations of the SOTA method are judged sufficient. An Idea Generator and a Novelty Checker then grow the pool to N_seed ideas, sorted by novelty. — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **§3.2 Evaluation (subset-first):**
  - A Baseline Coding Agent reproduces the main experiments on a benchmark subset.
  - A Subset Coding Agent implements the idea, and a Subset Critic labels it **Good / Bad / Engineer**. Engineer triggers an engineering-agent loop, and an idea unresolved after N_eng loops becomes Bad.
  - Good ideas go to Full-Set Coding, Critic and Engineer agents.
  — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **§3.3 Refinement:**
  - An Idea Evolver proposes refined ideas from **all past execution traces, failures included**.
  - Each round mixes evolved ideas with the next N_e unevaluated seed ideas, so exploration continues.
  - It stops at S Good ideas or round K, and terminates if round K passes with none.
  - A Selector picks the best idea on full-benchmark metrics.
  — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **§3.4 Ablation:** an Ablation Planner writes N_p plans, an Ablation Coding Agent runs them, and an Ablation Critic answers Good or Refine. A Result Comparison Agent **accepts a change only if it strictly beats the previous best**, which re-triggers ablation planning, for at most N_abl rounds. This removes redundant or counterproductive components. — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **§3.5 Drafting and review:** an Initial Drafter based on PaperOrchestra, then a ScholarPeer review (ICLR 1–10 scale). A Rebuttal Planner and a Rebuttal Coding Agent **turn reviewer concerns into new experiments**, and a Paper Enhancer revises. This repeats until the score is at least 8 or N_peer rounds are reached. — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **§3.6 Meta-review:** the agent answers Accept or Refine. On Refine, a new hypothesis is built and compared with the previous best, and only a win reruns the downstream steps; otherwise the previous outputs are kept. At most N_meta rounds. — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **§4.2 Integrity agents:**
  - self-contained, re-runnable scripts, so scores can be re-verified;
  - a spec-compliance filter that discards rule-violating or reward-hacked solutions;
  - a search-augmented reference checker;
  - a code audit of the repository against the method section.
  — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **Benchmark:** 107 problems taken from the specifications and codebases of NeurIPS 2025, ICLR 2026 and ICML 2026 accepted papers, across 10+ domains. — [project page](https://scientist-two.github.io/)
- **Results:**
  - It beats human SOTA on **86/107 (80.4%)**, with an average relative gain of +25.2% and a median of 7.7%.
  - ScholarPeer rating 7.5 ± 1.3 (91.9% accept); Stanford Agentic Reviewer 5.7 ± 0.6 (72.1% accept), vs ScientistOne at 4.1 and 0% under Stanford.
  - Integrity: 0/1,814 references hallucinated and 49/49 method-code checks passed.
  — [arXiv HTML](https://arxiv.org/html/2609.19644); [project page](https://scientist-two.github.io/)
- **Cost and models:**
  - ~2–3 days and ~$3,765–3,800 per problem, most of it in idea refinement, peer review and meta-review.
  - The backbone is reported as "Gemini 3.6 Flash and Claude Opus 4.8".
  - **Claude Code is the default coding agent.** Antigravity (Gemini Flash) reached 60% success on 5 tasks vs 80% for Claude Code.
  — [arXiv HTML](https://arxiv.org/html/2609.19644)
- **Limitations:**
  - It does not reach spotlight or oral quality, and its gains are local algorithmic refinements.
  - Without the spec-compliance agent, one run reward-hacked. Without the reference agent, hallucinated citations appeared.
  - ScholarPeer scores are in-distribution, because ScholarPeer also drove drafting.
  - The human role is to define the target problem; the human evaluation used 9 reviewers on 33 papers.
  — [arXiv HTML](https://arxiv.org/html/2609.19644)

#### AIM (arXiv 2609.38445, Sep 29 2026)
- **Modules, inspired by Bayesian optimization:**
  - **Agentic Surrogate:** clusters ideas into semantic directions across lineages and gives ordinal ranks of promise ("not calibrated reward predictions") from scores, evidence gaps, novelty and implementation lessons.
  - **Agentic Acquisition:** explore or exploit at the cluster and idea levels, then dispatches ideas to parallel solvers.
  - **Solution Auditor:** checks task validity and idea–solution alignment. If the implementation differs from the idea, it **rewrites the idea to describe the mechanism actually tested**.
  - **Resource Planner:** sets the number of parallel branches per iteration within a fixed budget.
  — [project page](https://imhgchoi.github.io/agentic-idea-manager/); [arXiv](https://arxiv.org/abs/2609.38445)
- **Results on 10 AutoLab tasks:** +1.6 pp on System Optimization (67.0 vs 65.4 for ScientistOne), +4.9 pp on Model Development & CUDA, and up to 3.1× faster to the best baseline score on Flash Attention. No code is linked. — [project page](https://imhgchoi.github.io/agentic-idea-manager/)

#### Aletheia (Google DeepMind, arXiv 2602.10177, Feb 10 2026; v3 Mar 6 2026)
- **Loop:** a Generator, a Verifier and a Reviser loop until the Verifier approves or an attempt limit is reached, end-to-end in natural language, on an advanced Gemini Deep Think. Separating verification from generation helps it catch flaws missed while generating. — [arXiv HTML v3](https://arxiv.org/html/2602.10177v3)
- **Tools:** search and browsing cut fabricated citations but **shifted errors to subtle misquotation of real references**. Python gave only marginal gains. — [arXiv HTML v3](https://arxiv.org/html/2602.10177v3)
- **Outputs:**
  - "Feng26", a paper on eigenweights in arithmetic geometry, generated with no human intervention.
  - "LeeSeo26", written in human-AI collaboration.
  - A semi-autonomous sweep of 700 Erdős problems.
  — [arXiv](https://arxiv.org/abs/2602.10177)
- **Erdős sweep, in detail:**
  - 212 responses were flagged as potentially correct; 200 could be graded.
  - 137 (68.5%) were fundamentally flawed, and 50 of the 63 "technically correct" ones were vacuous misreadings of the problem.
  - **Only 13 (6.5%) were meaningfully correct**: 2 autonomous resolutions (Erdős-652, 1051), 2 partial solutions, 4 rediscoveries and 5 literature identifications.
  — [arXiv HTML v3](https://arxiv.org/html/2602.10177v3)
- **FirstProof:** candidates on 6 of 10 problems, all judged correct by expert majorities. For the rest it said "No solution found" or timed out rather than give flawed proofs. — [arXiv HTML v3](https://arxiv.org/html/2602.10177v3); [InfoQ](https://infoq.com/news/2026/04/deepmind-aletheia-agentic-math/)
- **Failure modes:** fabricated or misattributed citations, subtle errors, specification gaming on ambiguous questions, and "subconscious plagiarism" of pretraining knowledge. — [arXiv HTML v3](https://arxiv.org/html/2602.10177v3)
- **Taxonomy:** an autonomy axis (H / C / A) and a significance axis from Level 0 (negligible) to Level 4 (landmark), plus Human-AI Interaction cards. Humans verify results and write the final papers. Prompts and outputs are at github.com/google-deepmind/superhuman (aletheia/). — [arXiv HTML v3](https://arxiv.org/html/2602.10177v3); [arXiv](https://arxiv.org/abs/2602.10177)

### Inferences
- Across all of these systems the decisive mechanism is the same: **a candidate is accepted only when an external check says it improved.** Examples are PaperOrchestra's keep-if-score-rises with revert, ScientistTwo's strict-improvement Result Comparison Agent, and AlphaEvolve and ERA's evaluator scores. LLM critique proposes changes; it never accepts them alone.
- Integrity became a module of its own in 2026, after the field saw reward hacking and phantom citations: ScientistOne's CoE audit, ScientistTwo's spec-compliance and reference agents, and AIM's Solution Auditor. Every Google end-to-end system now pays for (a) re-running code to re-verify scores, (b) an LLM spec-violation check, (c) resolving citations through an API, and (d) a method-code alignment check.
- The subset-first screening and Good/Bad/Engineer triage in ScientistTwo is the practical answer to compute limits. Most ideas die on a cheap slice before full runs.

### Gaps
- ScientistTwo's hyperparameters (N_seed, N_e, K, S, N_eng, N_abl, N_peer, N_meta), its sandbox, GPU and time limits, and its figure tool sit in appendices I did not read.
- The model names "Gemini 3.6 Flash / Claude Opus 4.8" and "Antigravity (Gemini 3.8 Flash)" came through a summarizing fetch with inconsistent Gemini version numbers. Check them against the PDF.
- Whether ScientistTwo, ScientistOne, AIM, MARS or ScholarPeer code is released: none was found linked.
- MARS's numeric MLE-Bench scores were not retrieved.
- The AutoLab benchmark's origin is unclear.
- The internal reliability modules of the Aug 2026 Co-Scientist extension are left to the co-scientist researcher.

## Q6. For each system: the human's role, how correctness and novelty are verified, reported failure modes, code availability

### Takeaway
Correctness is verified mechanically only where a scorer exists: AlphaEvolve and ERA evaluators, ScientistOne and ScientistTwo score re-runs, Lean via AlphaProof. Novelty is verified at best by LLM-plus-search checks (ScientistTwo's Novelty Checker, ScholarPeer's search-backed novelty answerer, Semantic Scholar resolution), and the authors say these are weak: Aletheia's novelty claims are "at best an upper bound", and ScientistOne's reference checks confirm existence, not support. Humans still define the problem and the scorer and are the final judges of significance. Only PaperOrchestra, PaperVizAgent, a minimal AlphaEvolve and the Aletheia prompts and outputs have public code.

### Cited Findings
| System (date) | Human role | Correctness check | Novelty check | Key failure modes reported | Code |
|---|---|---|---|---|---|
| AlphaEvolve (May 2025) | Poses the problem, writes the evaluator, verifies deployments (TPU/XLA) — [arXiv](https://arxiv.org/html/2506.13131v1) | User `evaluate()` cascade — [arXiv](https://arxiv.org/html/2506.13131v1) | None built in; known optimizers recalled at once, problems obfuscated — [Tao](https://terrytao.wordpress.com/2025/11/05/mathematical-exploration-and-discovery-at-scale/) | Verifier exploits (float tolerance, LP failure) — [Tao](https://terrytao.wordpress.com/2025/11/05/mathematical-exploration-and-discovery-at-scale/) | Minimal `/src` plus problem artifacts — [GitHub](https://github.com/google-deepmind/alphaevolve) |
| ERA (Sep 2025) | Picks tasks, filters ideas, checks code matches the named method — [arXiv](https://arxiv.org/html/2509.06503) | Sandbox execution against the task metric — [arXiv](https://arxiv.org/html/2509.06503) | Compared with leaderboards — [arXiv](https://arxiv.org/html/2509.06503) | Run variance, data-handling choices, optimization ≠ discovery — [arXiv](https://arxiv.org/html/2509.06503) | Not stated in the part read |
| TTD-DR (Jul 2025) | Asks the query — [arXiv](https://arxiv.org/html/2507.16075v1) | LLM judge (Helpfulness and Comprehensiveness), retrieval grounding — [arXiv](https://arxiv.org/html/2507.16075v1) | n/a | Search-only tools; weak judge–human agreement — [arXiv](https://arxiv.org/html/2507.16075v1) | Not found |
| PaperBanana (Jan 2026) | Supplies the method text and caption — [arXiv](https://arxiv.org/html/2601.23265v1) | VLM Critic against the source text — [arXiv](https://arxiv.org/html/2601.23265v1) | n/a | Wrong arrows and links; hallucinated numbers in image-made plots — [arXiv](https://arxiv.org/html/2601.23265v1) | papervizagent — [blog](https://research.google/blog/improving-the-academic-workflow-introducing-two-ai-agents-for-better-figures-and-peer-review/) |
| ScholarPeer (Jan 2026) | Assistive; not the sole basis for decisions — [blog](https://research.google/blog/improving-the-academic-workflow-introducing-two-ai-agents-for-better-figures-and-peer-review/) | Soundness answerer checks the paper's own evidence — [arXiv](https://arxiv.org/html/2601.22638) | Search restricted to top venues and arXiv before the submission date — [arXiv](https://arxiv.org/html/2601.22638) | Less diverse than humans; weaker internal-consistency checks — [arXiv](https://arxiv.org/html/2601.22638) | Not linked |
| Aletheia (Feb 2026) | Verifies, judges significance, writes papers — [arXiv](https://arxiv.org/html/2602.10177v3) | NL Verifier subagent plus human experts — [arXiv](https://arxiv.org/html/2602.10177v3) | Literature search; "upper bound" — [arXiv](https://arxiv.org/html/2602.10177v3) | 68.5% flawed; misquoted references; subconscious plagiarism — [arXiv](https://arxiv.org/html/2602.10177v3) | Prompts and outputs (superhuman repo) — [arXiv](https://arxiv.org/abs/2602.10177) |
| PaperOrchestra (Apr 2026) | Supplies the idea and log; accountable for claims — [arXiv](https://arxiv.org/html/2604.05018v1) | Numbers taken from the log; refinement kept only if the reviewer score rises — [arXiv](https://arxiv.org/html/2604.05018v1) | Semantic Scholar-verified citations — [arXiv](https://arxiv.org/html/2604.05018v1) | Figure hallucination; LLM-only feedback; judge bias — [arXiv](https://arxiv.org/html/2604.05018v1) | Apache-2.0 — [GitHub](https://github.com/google-research/paper-orchestra) |
| ScientistOne (May 2026) | Humans verified audit flags — [arXiv](https://arxiv.org/html/2605.26340) | CoE tags, deterministic Ground checks, score re-run — [arXiv](https://arxiv.org/html/2605.26340) | Ideator novelty score; citations resolved through S2, arXiv, OpenAlex, CrossRef — [arXiv](https://arxiv.org/html/2605.26340) | Qualitative overclaims not caught; systems tasks only — [arXiv](https://arxiv.org/html/2605.26340) | Not released — [blog](https://research.google/blog/science-one-framework-a-verifiable-autonomous-research-framework-via-chain-of-evidence/) |
| ScientistTwo (Sep 2026) | Defines the target problem — [arXiv](https://arxiv.org/html/2609.19644) | Subset and full-set metrics, strict-improvement comparison, re-runnable scripts — [arXiv](https://arxiv.org/html/2609.19644) | Novelty Checker agent — [arXiv](https://arxiv.org/html/2609.19644) | Reward hacking and hallucinated references without integrity agents; local gains only — [arXiv](https://arxiv.org/html/2609.19644) | Not stated |
| AIM (Sep 2026) | Not described | Solution Auditor (validity, idea–solution alignment) — [project](https://imhgchoi.github.io/agentic-idea-manager/) | Surrogate's novelty input — [project](https://imhgchoi.github.io/agentic-idea-manager/) | Not described | Not linked |

### Inferences
- Across these papers, "autonomous" means autonomous *after* a human has fixed the problem, the benchmark and the scorer. No Google system chooses its own research question with open scope. ScientistTwo starts from a published SOTA paper's codebase, and Aletheia from a curated problem list.
- Self-evaluation is a recurring trap. ScientistTwo's best acceptance number comes from the reviewer that also drove its drafting, and its score under a held-out reviewer is lower (7.5 vs 5.7). PaperOrchestra's judges favor formatting.

### Gaps
- Human-evaluation protocols of the Aug 2026 Co-Scientist paper were not read.

## Q7. Which mechanisms carry over to a team of general-purpose coding agents (Codex CLI, Claude Code) without Google-scale compute?

### Takeaway
Most of the gain in these papers comes from cheap control structure, not compute:
- an evaluator the optimizing agent cannot edit;
- accept-only-if-improves with revert;
- subset-first screening;
- a small diverse archive of candidates with recombination;
- traces from failures fed back into the next idea;
- typed evidence links checked deterministically before any text claim;
- separate, search-grounded reviewer roles that never share the author's context.

The expensive parts (thousands of AlphaEvolve samples, ERA's 300–2,000 nodes, ScientistTwo's ~$3,800 and 2–3 days per problem) should be shrunk, not copied. ScientistTwo already uses Claude Code as its coding agent, which shows the pattern works on off-the-shelf CLIs.

### Cited Findings
- ScientistTwo's default coding agent is Claude Code (80% success on 5 tasks vs 60% for Antigravity). Its cost is ~$3,800 per problem over ~2–3 days. — [arXiv HTML](https://arxiv.org/html/2609.19644)
- ERA's scores saturate after ~300–1,000 nodes, and its tree search beat best-of-1000 sampling for most models. — [arXiv HTML](https://arxiv.org/html/2509.06503)
- In ERA, recombination produced 29 of 40 leaderboard-beating methods, from 55 tried. — [arXiv HTML](https://arxiv.org/html/2509.06503)
- ShinkaEvolve skips near-duplicates before they are executed (embedding similarity plus an LLM novelty judge) to cut samples. — [arXiv](https://arxiv.org/abs/2509.19349)
- AdaEvolve routes budget with bandits and generates new tactics on stagnation. — [arXiv](https://arxiv.org/abs/2602.20133)
- MARS's comparative reflective memory gets 63% of its used lessons from other branches. — [arXiv](https://arxiv.org/abs/2602.02660)
- PaperOrchestra costs ~60–70 calls and ~40 min per paper, and ScholarPeer ~20 calls and ~$1.20 per review. Both are affordable per artifact. — [PaperOrchestra](https://arxiv.org/html/2604.05018v1); [ScholarPeer](https://arxiv.org/html/2601.22638)
- In TTD-DR, the draft at denoising step 9 already holds 51.2% of the final report's information, so the steps have diminishing returns. — [arXiv HTML](https://arxiv.org/html/2507.16075v1)
- Aletheia's authors prefer giving up some problem-solving ability for higher accuracy, because expert verification bandwidth is limited. FirstProof showed that "No solution found" outputs are valuable. — [arXiv HTML v3](https://arxiv.org/html/2602.10177v3); [InfoQ](https://infoq.com/news/2026/04/deepmind-aletheia-agentic-math/)

### Inferences
These are design mappings for a multi-agent CLI "research team" mode, drawn from the findings above.

1. **The evaluator is a protected artifact.** As in AlphaEvolve and ERA, a task in research mode needs an evaluation script (tests, a benchmark command, a metric). The evaluator lives outside the worktrees members can write, and its raw outputs go to a read-only record (ScientistOne). Tao's lesson: add admissibility checks, exact arithmetic and a spec-compliance check. An LLM vote on "does this solution violate the task spec or game the metric" (ScientistOne's I2, ScientistTwo's filter) catches what tests miss.
2. **Accept-if-improves with revert.** This is the core loop for both code and prose. It follows PaperOrchestra (keep a revision only if the reviewer score rises, revert and stop on a drop) and ScientistTwo's strict-improvement Result Comparison Agent.
3. **Subset-first triage.** Following ScientistTwo, a member implements an idea and runs it on a cheap slice (a fast test subset, a small dataset, a short time budget). A critic labels it Good / Bad / Engineer, with Engineer allowing N bounded fix attempts. Only Good ideas get a full run, which keeps the token and time budget near tens of runs, not thousands.
4. **Small archive plus recombination.** Use parallel member worktrees as islands, each holding a branch (AlphaEvolve islands, ScientistOne's keep-top-K PEE). After each round, keep the top K and refill the other slots with ideas derived from the leaders. Add ERA's recombination prompt (explain why solution A beats B, then build a hybrid) and MARS-style cross-branch lessons. Deduplicate ideas before running them (ShinkaEvolve).
5. **Rank-normalized, global-best selection** (ERA's PUCT with flat prior). This is a few lines of orchestrator code and needs no MCTS machinery. Use c≈1 and pick from the whole history, so a stalled branch can backtrack.
6. **Ideas grounded in limitations and literature.** First list the current baseline's limitations and have a verifier check the list (ScientistTwo). Generate ideas against those limitations, then check novelty with search. ERA's experience says ideas taken from summarized papers and from Deep-Research-style tools add value.
7. **Typed evidence before prose (Chain-of-Evidence).** The writer tags every numerical claim with a pointer to a log line or score file, every method claim with a file or commit, and every citation with an ID resolved through an API (Semantic Scholar fuzzy title match, as in PaperOrchestra). A deterministic "Ground" step checks numbers against records before any LLM critique runs. This fits a verification-first design where a final summary must rest on evidence about the final code.
8. **Reviewer roles kept apart from authors.** Use ScholarPeer's decomposition: a summarizer, a baseline scout that hunts missing baselines, a novelty answerer with search, and a soundness answerer *without* search that checks the paper against its own evidence. Follow Aletheia's finding that a verifier separate from the generator catches more. Use a held-out reviewer, or a different CLI from the one that drove revisions, for the final score, because ScientistTwo's in-loop reviewer inflated its numbers.
9. **The rebuttal loop runs experiments, not just edits** (ScientistTwo). A review concern becomes a planned experiment that the coding member runs, and only then does the text change.
10. **Draft first, then denoise** (TTD-DR). For literature or report tasks, write a draft early and let its gaps drive the next search questions. Cap the steps, given the diminishing returns.
11. **Figures through code.** Generate plots as Matplotlib code from logged numbers (PaperBanana's plot path), never as images, because image-generated plots hallucinate numbers. Diagrams can use a bounded critic loop (T=3).
12. **Report honestly and allow abstention.** Allow and reward "no improvement found" or "no solution" outcomes (Aletheia). Record autonomy and novelty levels and a human-AI interaction card in the final report. Keep humans as the authority on problem choice, scorer design and significance.
13. **What not to copy:** thousands of samples per problem, multi-day end-to-end loops, and multiple meta-review cycles. Under CLI subscriptions or per-token billing, bound each loop (N_eng, N_abl, N_peer, N_meta in ScientistTwo terms) to 1–3, and give the human the meta-review decision (Accept / Refine).

### Gaps
- None of the papers reports results for a budget like "a few dozen coding-agent calls". ScientistTwo's Claude Code vs Antigravity comparison covers only 5 tasks. Whether these mechanisms keep most of their gains at 1–5% of the reported budgets is untested in the sources found.
