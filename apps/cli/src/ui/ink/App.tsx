import { Box, Static, Text, useInput, useStdout } from "ink";
import { useEffect, useReducer, useState } from "react";
import { decisionCommand } from "@agentduo/engine/workflow/decisions";
import type { Decision, EventBus, PermissionAnswer } from "@agentduo/engine/events";
import { permissionAnswerText, whoLabel } from "@agentduo/engine/format";
import { HumanReviewPrompt, VIEWS, type ViewKind } from "./HumanReviewPrompt.js";
import { LiveFooter } from "./LiveFooter.js";
import { PermissionPrompt } from "./PermissionPrompt.js";
import { QuestionPrompt } from "./QuestionPrompt.js";
import type { QuestionReply } from "./session.js";
import { AnswerBlock, DiscussionBlock, StepBlock } from "./StepBlock.js";
import { initialView, reduce, type StaticItem } from "./store.js";

export interface AppProps {
  bus: EventBus;
  version: string;
  verbose: boolean;
  interactive: boolean;
  onStop(): void;
  onInterrupt(): void;
  onDecision(d: Decision | "defer"): void;
  /** The user's answer to a relayed permission prompt. */
  onPermission?(id: string, answer: PermissionAnswer): void;
  /** The user's reply to an agent's question. */
  onQuestion?(id: string, reply: QuestionReply): void;
  views(): ViewKind[];
  readView(kind: ViewKind): Promise<string | null>;
  /** Called once the finish line has been rendered, so the session can unmount without losing it. */
  onSettled?(): void;
}

export function StaticItemView({ item }: { item: StaticItem }) {
  switch (item.kind) {
    case "header":
      return item.chat ? (
        <Box flexDirection="column" marginBottom={1}>
          <Text bold>{`agentduo ${item.version} · chat`}</Text>
          <Text dimColor>{item.repo}</Text>
          <Text dimColor>Ask Codex or Claude anything: your message goes to the agent named under the input (/claude, /codex switch).</Text>
          <Text dimColor>{"/pipeline <task> hands a task to both, from plan to review; /discuss <question> has them agree on an answer."}</Text>
          <Text dimColor>Type / to see every command.</Text>
        </Box>
      ) : (
        <Box flexDirection="column" marginBottom={1}>
          <Text bold>{`agentduo ${item.version} · run ${item.runId}`}</Text>
          <Text dimColor>{item.repo}</Text>
        </Box>
      );
    case "user":
      return (
        <Box marginTop={1}>
          <Text bold wrap="wrap">{`› ${item.text}`}</Text>
        </Box>
      );
    case "info":
      return <Text dimColor wrap="wrap">{item.text}</Text>;
    case "step":
      return <StepBlock step={item.step} />;
    case "answer":
      return <AnswerBlock turn={item.turn} />;
    case "discussion":
      return <DiscussionBlock discussion={item.discussion} />;
    case "note":
      return <Text color="yellow" wrap="truncate-end">{`warning: ${item.text}`}</Text>;
    case "artifact":
      return (
        <Box flexDirection="column" marginBottom={1}>
          <Text bold>{`── ${item.title} ──`}</Text>
          <Text>{item.body}</Text>
        </Box>
      );
    case "finish":
      return <FinishLine phase={item.phase} runId={item.runId} reportPath={item.reportPath} summary={item.summary} chat={item.chat} reason={item.reason} />;
    case "permission":
      return (
        <Text dimColor wrap="truncate-end">
          <Text color={item.answer.decision === "deny" ? "yellow" : "green"}>{item.answer.decision === "deny" ? "⊘" : "✓"}</Text>
          {` ${whoLabel(item.agent, item.role)} ${item.label} — ${permissionAnswerText(item.answer, item.rules)}`}
        </Text>
      );
    case "question":
      return (
        <Text dimColor wrap="wrap">
          <Text color={item.status === "answered" ? "green" : "yellow"}>{item.status === "answered" ? "✓" : "⊘"}</Text>
          {` ${whoLabel(item.agent, item.role, item.member)} asked${item.header ? ` [${item.header}]` : ""} — ${item.text}`}
        </Text>
      );
    case "pm":
      return (
        <Box marginTop={1} flexDirection="column">
          <Text color="magenta" bold>{item.who ?? "PM"}</Text>
          <Text wrap="wrap">{item.text}</Text>
        </Box>
      );
    case "review":
      return (
        <Box flexDirection="column">
          <Text color="yellow" bold wrap="truncate-end">{`⚠ Your decision is needed: ${item.review.reason}`}</Text>
          <Text wrap="wrap">{item.review.message}</Text>
          {item.review.details.slice(0, 8).map((d, i) => (
            <Text key={i} dimColor wrap="truncate-end">{`  - ${d}`}</Text>
          ))}
        </Box>
      );
  }
}

function FinishLine({ phase, runId, reportPath, summary, chat, reason }: {
  phase: string; runId: string; reportPath: string; summary?: string; chat?: boolean; reason?: string;
}) {
  if (phase === "DONE") return <Text><Text color="green" bold>✔ DONE</Text>{` ${summary ?? "finished"}. Report: ${reportPath}`}</Text>;
  if (phase === "ABORTED") return <Text><Text color="yellow" bold>Aborted.</Text>{` Report: ${reportPath}`}</Text>;
  // In a chat the next steps are typed, not shell commands; the chat says which.
  if (chat) return <Text color="yellow" bold>{phase === "INTERRUPTED" ? "■ Stopped." : "Waiting for your decision."}</Text>;
  if (phase === "INTERRUPTED") return <Text><Text color="yellow" bold>Stopped.</Text>{` Resume with: duo resume ${runId}`}</Text>;
  return (
    <Text>
      <Text color="yellow" bold>Waiting for your decision.</Text>
      {` Continue with: ${decisionCommand("duo", runId, reason)}  Report: ${reportPath}`}
    </Text>
  );
}

export function App(p: AppProps) {
  const [view, dispatch] = useReducer(reduce, undefined, () => initialView(p.version, p.verbose));
  const [frame, setFrame] = useState(0);
  // <Static> gives its children no width, so pin each finished item to the terminal width.
  const columns = (useStdout().stdout as NodeJS.WriteStream).columns || 80;

  useEffect(() => p.bus.on((event) => dispatch({ type: "event", event, now: Date.now() })), [p.bus]);
  useEffect(() => {
    const timer = setInterval(() => setFrame((f) => f + 1), 100);
    return () => clearInterval(timer);
  }, []);

  // Raw mode swallows SIGINT, so Ctrl-C arrives as input.
  useInput((input, key) => {
    if (!(key.ctrl && input === "c")) return;
    // At the question or the decision prompt, Ctrl-C means "later"; otherwise it stops the run.
    if (view.questions[0]) p.onQuestion?.(view.questions[0].id, { kind: "defer" });
    else if (view.humanReview && view.humanReview.reason !== "clarification_required") p.onDecision("defer");
    else p.onInterrupt();
  }, { isActive: p.interactive });
  useEffect(() => {
    if (view.finished) p.onSettled?.();
  }, [view.finished]);
  useInput((input, key) => {
    if (key.ctrl || key.meta) return;
    if (input === "v") dispatch({ type: "toggleVerbose" });
    else if (input === "q" && !view.stopping) {
      dispatch({ type: "stopping" });
      p.onStop();
    }
  }, { isActive: p.interactive && !view.humanReview && !view.permissions.length && !view.questions.length });

  const onView = (kind: ViewKind) => {
    void p.readView(kind).then((body) => dispatch({ type: "artifact", title: VIEWS[kind].title, body: body ?? "(not available)" }));
  };

  return (
    <>
      <Static items={view.items}>
        {(item) => (
          <Box key={item.id} width={columns}>
            <StaticItemView item={item} />
          </Box>
        )}
      </Static>
      {view.permissions[0] && p.interactive ? (
        <PermissionPrompt key={view.permissions[0].request.id} ask={view.permissions[0]}
          onAnswer={(answer) => p.onPermission?.(view.permissions[0]!.request.id, answer)} />
      ) : view.questions[0] && p.interactive ? (
        <QuestionPrompt key={view.questions[0].id} request={view.questions[0]}
          onSubmit={(answers) => p.onQuestion?.(view.questions[0]!.id, { kind: "answered", answers })}
          onLater={() => p.onQuestion?.(view.questions[0]!.id, { kind: "defer" })}
          onDismiss={() => p.onQuestion?.(view.questions[0]!.id, { kind: "cancelled" })} />
      ) : view.humanReview && view.humanReview.reason !== "clarification_required" && p.interactive ? (
        <HumanReviewPrompt review={view.humanReview} views={p.views()} onDecision={p.onDecision} onView={onView} />
      ) : view.finished ? null : (
        <LiveFooter view={view} now={Date.now()} frame={frame} interactive={p.interactive} />
      )}
    </>
  );
}
