import type { Approval, Critique, Finding, Implementation, Issue, IssueScope, Origin, Plan, PlannerOutput, PlannerQuestion, Review, Severity } from "../../src/workflow/outputs.js";

export function plan(title = "Demo plan", extra: Partial<Plan> = {}): Plan {
  return {
    title, summary: "Do the thing.", goals: ["make app.txt fixed"], scope_in: ["app.txt"],
    scope_out: ["everything else"], architecture: "single file",
    steps: [{ id: "S1", description: "write app.txt", files: ["app.txt"] }],
    acceptance_criteria: [{ id: "AC1", criterion: "check.mjs exits 0" }], risks: [{ risk: "none", mitigation: "n/a" }],
    // A risk area that is not deep: auto picks balanced, which checks the plan and reviews the code (the pipeline as most scenarios test it).
    risk_areas: ["cross_module"],
    test_strategy: "run check.mjs", open_questions: [], feedback_resolution: [],
    // The test repository's check gate fails before any change (no app.txt yet): fixing it is the task.
    baseline_failures: [{ gate: "check", in_scope: true, rationale: "the task makes app.txt pass the check" }], repo_notes: [], ...extra,
  };
}

export const issue = (id: string, severity: Severity = "high", description = "problem", scope: IssueScope = "task"): Issue =>
  ({ id, severity, description, suggestion: "fix it", scope });

export const critique = (approved: boolean, issues: Issue[] = []): Critique => ({
  status: approved ? "approved" : "changes_requested", approved, summary: "critique", issues,
  accepted: [], disputed: [], proposed_changes: [], conflicts: [], repo_notes: [],
});

export const approval = (approved: boolean, issues: Issue[] = []): Approval =>
  ({ status: approved ? "approved" : "changes_requested", approved, summary: "final decision", issues });

export const impl = (status: Implementation["status"] = "completed", addressed: string[] = [],
  blockingReason: string | null = null): Implementation => ({
  status, summary: `implementation ${status}`, files_changed: ["app.txt"],
  tests_run: [{ command: "node check.mjs", passed: true, notes: "" }],
  addressed_findings: addressed.map((finding_id) => ({ finding_id, resolution: "fixed" as const, notes: "" })),
  blocking_reason: blockingReason, repo_notes: [],
});

export const finding = (id: string, severity: Severity = "high", file = "app.txt", origin: Origin = "regression", criteria: string[] = []): Finding => ({
  id, severity, file, line: 1, issue: "bad", recommendation: "fix", origin, criteria, late_reason: null,
  evidence: origin === "pre_existing" ? "the same at the base revision" : origin === "out_of_scope" ? "" : "the change causes it",
});

export const review = (approved: boolean, findings: Finding[] = [], resolved: string[] = [],
  commit = "$SNAPSHOT"): Review => ({
  status: approved ? "approved" : "changes_requested", approved, reviewed_commit: commit,
  summary: "review", findings, resolved_findings: resolved, gate_failures: [], repo_notes: [],
});

/** A question for the user with two annotated options. */
export const plannerQuestion = (question = "Which database?", multi = false): PlannerQuestion => ({
  header: "Database", question, multi_select: multi,
  options: [{ label: "SQLite", description: "one file, no server" }, { label: "Postgres", description: "a server, concurrent writers" }],
});

/** What a planner answers when it needs the user before it can plan. */
export const plannerAsk = (questions: PlannerQuestion[] = [plannerQuestion()]): PlannerOutput => ({ result: { kind: "needs_clarification", questions } });

/** The planner's answer that carries a plan. */
export const plannerPlan = (p: Plan = plan()): PlannerOutput => ({ result: { kind: "plan", plan: p } });
