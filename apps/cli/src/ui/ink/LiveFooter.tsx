import { Box, Text } from "ink";
import { IMPL_PHASES, PIPELINE, SPINNER, budgetText, discussionDoing, formatClock, partyLabel, roleLabel, usageText } from "@agentduo/engine/format";
import { cliTokensText, cliUsageText, withLive } from "@agentduo/engine/cli-usage";
import { ActivityLine, Speaker } from "./StepBlock.js";
import type { ViewState } from "./store.js";

/** While an agent answers a question: who, with which model, for how long, and its latest activities. */
export function TurnFooter({ view, now, frame }: { view: ViewState; now: number; frame: number }) {
  const turn = view.turn;
  if (!turn) return null;
  const spinner = SPINNER[frame % SPINNER.length]!;
  const usage = cliTokensText(turn.backend, view.live.costUsd, view.live.tokens);
  return (
    <Box flexDirection="column" borderStyle="single" borderLeft={false} borderRight={false} borderBottom={false} borderDimColor>
      <Box>
        <Text color="cyan">{`${spinner} `}</Text>
        <Box flexShrink={1}>
          <Speaker backend={turn.backend} model={turn.model} />
        </Box>
        <Text dimColor>{` · ${turn.discussion ? discussionDoing(turn.discussion) : "answering"} · ${formatClock((now - turn.startedAt) / 1000)}${usage ? ` · ${usage}` : ""}`}</Text>
      </Box>
      {turn.activities.filter((a) => a.kind !== "think").slice(-3).map((a) => (
        <ActivityLine key={a.id} activity={a} spinner={spinner} />
      ))}
    </Box>
  );
}

function Pipeline({ view }: { view: ViewState }) {
  const current = view.current?.phase;
  // The verifier's plan only in deep mode, the plan check in every mode but fast, unless the run reached them anyway.
  const skipped = (phase: string) => (phase === "PLAN_PROPOSAL" && view.runMode !== "deep") || (phase === "PLAN_REVIEW" && view.runMode === "fast");
  const phases = PIPELINE.filter((p) => view.reached.includes(p.phase) || !skipped(p.phase));
  return (
    <Text wrap="truncate-end">
      {phases.map((p, i) => {
        const active = p.phase === current;
        const done = !active && view.reached.includes(p.phase);
        const round = active && IMPL_PHASES.includes(p.phase) ? ` r${view.current!.round}` : "";
        return (
          <Text key={p.phase}>
            {i > 0 ? <Text dimColor>{" › "}</Text> : " "}
            <Text color={active ? "cyan" : done ? "green" : undefined} dimColor={!active && !done} bold={active}>
              {`${p.label}${active ? ` ●${round}` : done ? " ✓" : ""}`}
            </Text>
          </Text>
        );
      })}
      <Text dimColor>{`    ${view.runMode ? `${view.runMode} · ` : ""}plan ${view.planning.round}/${view.planning.limit} · fix ${view.impl.round}/${view.impl.limit}` +
        (view.budget ? ` · ${budgetText(view.budget)}` : "")}</Text>
    </Text>
  );
}

const JOB_WORDS: Record<string, string> = {
  pm: "talking", plan: "planning", work: "coding", tests: "writing tests", review: "reviewing", check: "testing", triage: "deciding",
  answer: "answering", resolve: "resolving a conflict", integration_check: "testing the whole", integration_triage: "deciding", resolve_apply: "resolving a conflict",
};

/** A team run: its phase and tasks, then each member at work, what on, for how long, and its latest activity. */
export function TeamFooter({ view, now, frame }: { view: ViewState; now: number; frame: number }) {
  const team = view.team;
  if (!team) return null;
  const spinner = SPINNER[frame % SPINNER.length]!;
  const merged = team.tasks.filter((t) => t.status === "merged").length;
  const working = Object.entries(team.working);
  return (
    <Box flexDirection="column" borderStyle="single" borderLeft={false} borderRight={false} borderBottom={false} borderDimColor>
      <Text wrap="truncate-end">
        <Text bold>{" TEAM "}</Text>
        <Text color="cyan">{team.phase.toLowerCase()}</Text>
        <Text dimColor>{team.tasks.length ? ` · ${merged}/${team.tasks.length} task(s) merged` : ""}{` · ${working.length} at work`}</Text>
      </Text>
      {working.map(([name, w]) => {
        const member = team.members.find((m) => m.name === name);
        return (
          <Text key={name} wrap="truncate-end">
            <Text color="cyan">{` ${spinner} `}</Text>
            <Text bold>{name.padEnd(10)}</Text>
            <Text dimColor>{`${(member?.level ?? "").padEnd(7)} `}</Text>
            {`${JOB_WORDS[w.job] ?? w.job}${w.task ? ` ${w.task}` : ""} `}
            <Text dimColor>{`${formatClock((now - w.since) / 1000)}${w.last ? ` │ ${w.last}` : ""}`}</Text>
          </Text>
        );
      })}
      {!working.length ? <Text dimColor>{" waiting for you…"}</Text> : null}
    </Box>
  );
}

export function LiveFooter({ view, now, frame, interactive }: { view: ViewState; now: number; frame: number; interactive: boolean }) {
  const cur = view.current;
  const spinner = SPINNER[frame % SPINNER.length]!;
  // Each CLI's share, never one sum: "Claude 700k tok ($1.20) · Codex 300k tok".
  const total = cliUsageText(withLive(view.totalsBy, view.liveBy));
  const hints = view.stopping ? "stopping after this step…" : interactive ? "[v] details  [q] stop after this step  [ctrl-c] stop now" : "";
  return (
    <Box flexDirection="column" borderStyle="single" borderLeft={false} borderRight={false} borderBottom={false} borderDimColor>
      <Pipeline view={view} />
      {cur ? (
        <Box flexDirection="column">
          <Text wrap="truncate-end">
            <Text color="cyan">{spinner}</Text>
            {` ${cur.agent ? partyLabel(cur.agent) : cur.phase}${cur.role ? ` (${roleLabel(cur.role)})` : ""} · ${formatClock((now - cur.startedAt) / 1000)}`}
          </Text>
          {cur.activities.filter((a) => a.kind !== "think").slice(-3).map((a) => (
            <ActivityLine key={a.id} activity={a} spinner={spinner} />
          ))}
        </Box>
      ) : (
        <Text dimColor>waiting…</Text>
      )}
      <Box>
        <Text dimColor wrap="truncate-end">{total || "no usage yet"}</Text>
        <Box flexGrow={1} />
        <Text dimColor wrap="truncate-end">{hints}</Text>
      </Box>
    </Box>
  );
}
