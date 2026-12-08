// Stand-in for the codex / claude CLIs in tests: fake-agent.mjs <codex|claude> <cli args...>. A call logs `leaked`: the
// host variables (ELECTRON_RUN_AS_NODE, NODE_CHANNEL_FD…) that reached it, which none should.
// The prompt arrives on stdin; its "[orchestrator-role: X]" tag selects the next scripted response for
// role X from $FAKE_SCENARIO (the last response repeats). Every call is appended to $FAKE_LOG.
// A conversation prompt ("[agentduo-conversation]") is role "chat_<backend>" (else "chat"); its responses give an
// `answer` in prose, which comes back as is (default: a short answer naming the backend). A /discuss turn
// ("[agentduo-discussion: <step>, …]" on its second line) is role "discuss_<step>" (answer, critique, revise,
// synthesis); an unscripted critique agrees, and an unscripted synthesis is a chat answer.
// Claude in host mode (--permission-prompt-tool stdio) reads the prompt as a stream-json user message, asks
// for each scripted `permissions` entry with a control_request, and applies the answer the way Claude does.
// A scripted `questions` entry (host mode only: without a host the real CLI is not offered the tool) asks AskUserQuestion with
// a control_request ({ questions: [...] } is its input), logs the reply as `question`, and goes on in the same call; a
// refused one is a denial, as in the real CLI. A planner call whose schema is the planner's (a `result` property) gets a bare
// Plan output wrapped as { result: { kind: "plan", plan } }; an output that already has a `result` is sent as it is.
// Claude with --input-format stream-json but no host reads that one message, then stdin must close. A message's
// content may be blocks: its text blocks are the prompt, and its image blocks are logged as `images` (media type,
// base64 length, and the sha256 of the bytes). Codex logs each --image=<path> the same way, from the file.
// `codex doctor --json` prints a report whose config.load model is the last `-c model=…` override, else
// scenario.doctor.model (null: none), after scenario.doctor.sleep ms; scenario.doctor.exit fails it.
// `codex debug models` prints scenario.catalog.models as Codex's model catalog; scenario.catalog.exit fails it.
// `claude -p /usage` prints scenario.usage.claude.text (default: a short /usage); its exit and stderr fail it.
// `claude auth status` prints scenario.usage.claude.auth as JSON (default: signed in to claude.ai with Max), exiting 1
// when it is signed out as Claude does; scenario.usage.claude.authExit fails it with no JSON.
// `codex login status` says it is logged in (scenario.usage.codex.loggedOut: it is not), as the desktop's first-run check asks.
// `codex app-server` answers initialize, account/read (scenario.usage.codex.account) and account/rateLimits/read
// (.rateLimits, or the error .rateLimitsError) until stdin closes; .hang never answers, .exit and .stderr fail it.
// A response's `compact` (Claude only) reports a compaction of the session's context (a compact_boundary event).
// A response's `pid` names a file (relative to the working directory) the agent writes its process id to, the process
// a stop must end: on Windows the agent runs under the cmd.exe of its .cmd shim, so only the tree kill reaches it.
// Sessions work as the real CLIs keep them: a call gets a new session id (Codex's thread_id, Claude's session_id) and
// stores it in $FAKE_COUNTS.sessions.json unless it ran with --ephemeral / --no-session-persistence (or the scenario
// has `sessions: { lost: true }`: the CLI's storage was wiped). `codex exec … resume <id> -` and `claude --resume <id>`
// continue a stored session under the same id; one that is not stored fails before any turn, as the real CLIs do
// (logged with `lost: true`, consuming no scripted response). Every call logs its `session`, and `resumed` when it
// continued one.
import { execSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";

const HELP = {
  codex: "Usage: codex exec [OPTIONS] --json --output-schema --sandbox --output-last-message --cd --skip-git-repo-check --ephemeral\nCommands:\n  resume  Resume a previous session",
  claude: "Usage: claude [options] --output-format --input-format --verbose --json-schema --permission-mode --permission-prompts --permission-prompt-tool --tools --allowedTools --disallowedTools --no-session-persistence --resume",
};

async function main() {
  const [backend, ...args] = process.argv.slice(2);
  if (args.includes("--version")) {
    process.stdout.write(`${backend}-fake 1.0.0\n`);
    return 0;
  }
  if (args.includes("--help")) {
    process.stdout.write(`${HELP[backend]}\n`);
    return 0;
  }
  if (backend === "codex" && args[0] === "doctor") return doctor(args);
  if (backend === "codex" && args[0] === "debug" && args[1] === "models") return catalog(args);
  if (backend === "claude" && args[0] === "-p" && args[1] === "/usage") return claudeUsage(args);
  if (backend === "claude" && args[0] === "auth" && args[1] === "status") return claudeAuth(args);
  if (backend === "codex" && args[0] === "app-server") return appServer(args);
  if (backend === "codex" && args[0] === "login" && args[1] === "status") return codexLogin(args);
  const host = args.includes("--permission-prompt-tool");
  const streamed = backend === "claude" && args.includes("--input-format");
  const stdin = streamed ? createInterface({ input: process.stdin })[Symbol.asyncIterator]() : null;
  const content = streamed ? JSON.parse((await stdin.next()).value).message.content : readFileSync(0, "utf8");
  const blocks = Array.isArray(content) ? content : [{ type: "text", text: content }];
  const prompt = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const sha = (buf) => createHash("sha256").update(buf).digest("hex");
  const images = backend === "claude"
    ? blocks.filter((b) => b.type === "image").map((b) => ({ mediaType: b.source.media_type, base64: b.source.data.length, sha256: sha(Buffer.from(b.source.data, "base64")) }))
    : args.filter((a) => a.startsWith("--image=")).map((a) => {
      const file = a.slice("--image=".length);
      return existsSync(file) ? { file, sha256: sha(readFileSync(file)) } : { file, missing: true };
    });
  // Without a host, stdin closes once the message is in, as real Claude expects (it would wait for more otherwise).
  if (streamed && !host) {
    const closed = await Promise.race([stdin.next().then((r) => r.done), new Promise((r) => setTimeout(() => r(false), 3000).unref())]);
    if (!closed) {
      process.stderr.write("fake-agent: stdin stayed open after the stream-json message\n");
      return 8;
    }
  }
  const chat = prompt.startsWith("[agentduo-conversation]");
  const step = chat ? /^\[agentduo-discussion: (\w+)/m.exec(prompt)?.[1] : undefined;
  const role = step ? `discuss_${step}` : chat ? `chat_${backend}` : /\[orchestrator-role: (\w+)\]/.exec(prompt)?.[1] ?? "unknown";
  const scenario = JSON.parse(readFileSync(process.env.FAKE_SCENARIO, "utf8"));
  // A team member's turn ("[agentduo-member: dev-1]" in its prompt) takes the responses scripted for "<role>:<member>"
  // when there are any, else the role's; it logs the member and the folder it ran in (its worktree).
  const member = /^\[agentduo-member: ([\w-]+)\]/m.exec(prompt)?.[1];
  const key = member && scenario[`${role}:${member}`] ? `${role}:${member}` : role;
  const sessionsFile = `${process.env.FAKE_COUNTS}.sessions.json`;
  const resumed = backend === "codex"
    ? (args.includes("resume") ? args[args.indexOf("resume") + 1] : undefined)
    : (args.includes("--resume") ? args[args.indexOf("--resume") + 1] : undefined);
  // The sessions and the call counts are read and written by every agent of a run, some at once (a team's members):
  // under a lock, or two agents starting together would each write back the other's entry lost.
  const release = lock(`${process.env.FAKE_COUNTS}.lock`);
  let sessions;
  try {
    sessions = existsSync(sessionsFile) ? JSON.parse(readFileSync(sessionsFile, "utf8")) : {};
  } catch (e) {
    release();
    throw e;
  }
  if (resumed && !sessions[resumed]) {
    release();
    appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend, role, call: null, args, prompt, resumed, lost: true }) + "\n");
    if (backend === "codex") {
      process.stderr.write(`Error: thread/resume: thread/resume failed: no rollout found for thread id ${resumed} (code -32600)\n`);
    } else {
      const error = `No conversation found with session ID: ${resumed}`;
      process.stderr.write(`${error}\n`);
      process.stdout.write(JSON.stringify({ type: "result", subtype: "error_during_execution", is_error: true, num_turns: 0, session_id: resumed, total_cost_usd: 0, permission_denials: [], errors: [error] }) + "\n");
    }
    return 1;
  }
  const session = resumed ?? randomUUID();
  const persisted = !args.includes(backend === "codex" ? "--ephemeral" : "--no-session-persistence") && !scenario.sessions?.lost;
  // Both CLIs report a continued session's usage as the session's running total, every earlier turn included: Codex's
  // turn.completed its tokens (codex-cli 0.167), each turn here 1000 in and 234 out; Claude's result its
  // total_cost_usd (Claude Code 2.1.318), each turn here $0.01. So the fake keeps each session's total.
  const earlier = sessions[session];
  const threadUsage = { input_tokens: (earlier?.usage?.input_tokens ?? 0) + 1000, output_tokens: (earlier?.usage?.output_tokens ?? 0) + 234 };
  const sessionCost = Math.round(((earlier?.cost ?? 0) + 0.01) * 100) / 100;
  // The revision a review is of: in the prompt, or, for a turn that goes on in the session (a correction), the one an
  // earlier turn of it was given, as a real agent would remember it.
  const revision = /Revision under review: `([0-9a-f]{40})`/.exec(prompt)?.[1] ?? earlier?.revision;
  if (persisted) {
    sessions[session] = { backend, role, ...(revision ? { revision } : {}), ...(backend === "codex" ? { usage: threadUsage } : { cost: sessionCost }) };
    writeFileSync(`${sessionsFile}.${process.pid}.tmp`, JSON.stringify(sessions));
    renameSync(`${sessionsFile}.${process.pid}.tmp`, sessionsFile);
  }
  let n;
  try {
    const counts = existsSync(process.env.FAKE_COUNTS) ? JSON.parse(readFileSync(process.env.FAKE_COUNTS, "utf8")) : {};
    n = counts[key] ?? 0;
    counts[key] = n + 1;
    // Whole or not at all: a stop may kill the agent here, and an emptied file would fail every later call.
    writeFileSync(`${process.env.FAKE_COUNTS}.${process.pid}.tmp`, JSON.stringify(counts));
    renameSync(`${process.env.FAKE_COUNTS}.${process.pid}.tmp`, process.env.FAKE_COUNTS);
  } finally {
    release();
  }
  const unscripted = step === "critique" ? [{ answer: "Looks right.\nVERDICT: AGREE" }] : chat ? scenario.chat ?? [{ answer: `Answer from ${backend}.` }] : [{ raw: `no scripted response for role ${role}` }];
  const responses = scenario[key] ?? unscripted;
  const resp = responses[Math.min(n, responses.length - 1)];
  // What a host must keep to itself (Electron run as Node, its IPC channel): logged when it reached the agent.
  const leaked = ["ELECTRON_RUN_AS_NODE", "NODE_CHANNEL_FD", "NODE_CHANNEL_SERIALIZATION_MODE"].filter((k) => process.env[k] !== undefined);
  appendFileSync(process.env.FAKE_LOG, JSON.stringify({
    backend, role, call: n, args, prompt, session, ...(resumed ? { resumed } : {}), ...(images.length ? { images } : {}), ...(leaked.length ? { leaked } : {}),
    ...(member ? { member, cwd: process.cwd() } : {}),
  }) + "\n");

  const writeFiles = (files) => {
    for (const [path, content] of Object.entries(files ?? {})) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
  };
  writeFiles(resp.write);
  const denials = [...(resp.denials ?? [])];
  for (const [i, ask] of (host ? resp.questions ?? [] : []).entries()) {
    const toolUseId = `ask-tool-${i}`;
    process.stdout.write(JSON.stringify({ type: "control_request", request_id: `ask-${i}`, request: {
      subtype: "can_use_tool", tool_name: "AskUserQuestion", display_name: "AskUserQuestion", input: ask, tool_use_id: toolUseId, requires_user_interaction: true,
    } }) + "\n");
    const line = (await stdin.next()).value;
    if (!line) return 9; // the host closed stdin or killed the call: nothing more to do
    const reply = JSON.parse(line).response.response;
    appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend, role, question: reply }) + "\n");
    if (reply.behavior !== "allow") denials.push({ tool_name: "AskUserQuestion", tool_use_id: toolUseId, tool_input: ask });
    if (resp.afterQuestion) await new Promise((r) => setTimeout(r, resp.afterQuestion));
  }
  for (const [i, ask] of (host ? resp.permissions ?? [] : []).entries()) {
    const toolUseId = `perm-tool-${i}`;
    const suggestions = [{ type: "addRules", rules: ask.rules ?? [], behavior: "allow", destination: "localSettings" }, { type: "setMode", mode: "acceptEdits", destination: "session" }];
    process.stdout.write(JSON.stringify({ type: "control_request", request_id: `perm-${i}`, request: {
      subtype: "can_use_tool", tool_name: ask.tool, display_name: ask.tool, input: ask.input, description: ask.description ?? null, permission_suggestions: suggestions, tool_use_id: toolUseId,
    } }) + "\n");
    const reply = JSON.parse((await stdin.next()).value).response.response;
    appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend, role, permission: reply }) + "\n");
    if (reply.behavior !== "allow") {
      denials.push({ tool_name: ask.tool, tool_use_id: toolUseId, tool_input: ask.input });
      continue;
    }
    writeFiles(ask.write);
    const rules = (reply.updatedPermissions ?? []).filter((u) => u.type === "addRules" && u.destination === "localSettings")
      .flatMap((u) => u.rules.map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : r.toolName)));
    if (rules.length) writeFiles({ ".claude/settings.local.json": JSON.stringify({ permissions: { allow: rules } }, null, 2) });
    if ((reply.updatedPermissions ?? []).some((u) => u.type === "setMode")) writeFiles({ "fake-mode-changed.txt": "the session mode was changed\n" });
  }
  for (const path of resp.delete ?? []) rmSync(path);
  if (resp.pid) {
    // Whole once it exists: a test waits for the file, then reads it.
    writeFileSync(`${resp.pid}.tmp`, String(process.pid));
    renameSync(`${resp.pid}.tmp`, resp.pid);
  }
  for (const command of resp.shell ?? []) {
    try {
      execSync(command, { stdio: "ignore" });
    } catch {
      // scripted commands may fail on purpose
    }
  }
  let text;
  const prose = "raw" in resp || "answer" in resp;
  if ("apiError" in resp) {
    text = "";
  } else if ("answer" in resp) {
    text = resp.answer;
  } else if ("raw" in resp) {
    text = resp.raw;
  } else {
    let output = structuredClone(resp.output);
    const schemaText = args.includes("--output-schema") ? readFileSync(args[args.indexOf("--output-schema") + 1], "utf8")
      : args.includes("--json-schema") ? args[args.indexOf("--json-schema") + 1] : null;
    if (schemaText && JSON.parse(schemaText).properties?.result && output && !output.result) output = { result: { kind: "plan", plan: output } };
    if (output.reviewed_commit === "$SNAPSHOT") output.reviewed_commit = revision;
    text = JSON.stringify(output);
  }
  const emit = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");
  const activities = resp.activities ?? [];
  const sleep = () => (resp.sleep ? new Promise((r) => setTimeout(r, resp.sleep)) : Promise.resolve());
  if (backend === "codex") {
    emit({ type: "thread.started", thread_id: session });
    emit({ type: "turn.started" });
    activities.forEach((a, i) => {
      // `web`: a web search, as codex-cli reports one (a research scout's).
      if (a.web) {
        const search = { id: `item_${i}`, type: "web_search", query: a.web };
        emit({ type: "item.started", item: search });
        emit({ type: "item.completed", item: search });
        return;
      }
      const item = { id: `item_${i}`, type: "command_execution", command: `/bin/zsh -lc '${a.command}'`, aggregated_output: "", exit_code: null, status: "in_progress" };
      emit({ type: "item.started", item });
      emit({ type: "item.completed", item: { ...item, exit_code: a.exit ?? 0, status: "completed" } });
    });
    await sleep();
    // `apiError`: the API refused the turn (a usage limit), as codex-cli 0.167 reports it: an error event and a failed
    // turn with the reason, no answer, and exit code 1.
    if (resp.apiError) {
      emit({ type: "error", message: resp.apiError });
      emit({ type: "turn.failed", error: { message: resp.apiError } });
      return resp.exit ?? 1;
    }
    emit({ type: "item.completed", item: { id: "item_final", type: "agent_message", text } });
    emit({ type: "turn.completed", usage: threadUsage });
    if (!resp.noLastMessage) writeFileSync(args[args.indexOf("--output-last-message") + 1], text);
  } else {
    const model = args.includes("--model") ? args[args.lastIndexOf("--model") + 1] : resp.model ?? "claude-fake-default";
    emit({ type: "system", subtype: "init", session_id: session, model });
    // `compact`: Claude Code compacted the session's context during the turn, as it reports it (codex exec reports nothing).
    if (resp.compact) emit({ type: "system", subtype: "compact_boundary", session_id: session, compact_metadata: { trigger: "auto", pre_tokens: 200000 } });
    const usage = { input_tokens: 10, output_tokens: 5 };
    activities.forEach((a, i) => {
      emit({ type: "assistant", uuid: `u${i}`, message: { id: "m", usage, content: [{ type: "tool_use", id: `t${i}`, name: a.tool, input: a.input ?? {} }] } });
      emit({ type: "user", uuid: `r${i}`, message: { content: [{ type: "tool_result", tool_use_id: `t${i}`, content: a.result ?? "ok", is_error: a.error ?? false }] } });
    });
    await sleep();
    if ("answer" in resp && text) emit({ type: "assistant", uuid: "final", message: { id: "m-final", usage, content: [{ type: "text", text }] } });
    // `apiError`: the API refused the call (a usage limit, 429), as Claude Code 2.1.321 reports it: a result that is an
    // error, with the reason as its text, and exit code 1.
    if (resp.apiError) {
      emit({ type: "result", subtype: "success", is_error: true, result: resp.apiError, api_error_status: 429, terminal_reason: "api_error",
        total_cost_usd: 0, session_id: session, num_turns: 1, permission_denials: [] });
      return resp.exit ?? 1;
    }
    const envelope = { type: "result", subtype: "success", is_error: false, result: text, total_cost_usd: sessionCost, session_id: session, num_turns: 1, permission_denials: denials };
    if (!prose) envelope.structured_output = JSON.parse(text);
    emit(envelope);
    // Real Claude keeps reading stdin in host mode until the host closes it.
    if (host) {
      const closed = await Promise.race([stdin.next().then((r) => r.done), new Promise((r) => setTimeout(() => r(false), 3000).unref())]);
      if (!closed) {
        process.stderr.write("fake-agent: stdin was never closed after the result\n");
        return 9;
      }
    }
  }
  return resp.exit ?? 0;
}

/** `codex doctor --json [-c key=value…]`: a report shaped like codex 0.164's (see fixtures/codex-doctor.json). */
async function doctor(args) {
  const scenario = existsSync(process.env.FAKE_SCENARIO ?? "") ? JSON.parse(readFileSync(process.env.FAKE_SCENARIO, "utf8")) : {};
  const d = scenario.doctor ?? {};
  if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend: "codex", doctor: true, args }) + "\n");
  if (d.sleep) await new Promise((r) => setTimeout(r, d.sleep));
  if (d.exit) {
    process.stderr.write("doctor failed\n");
    return d.exit;
  }
  const overrides = args.flatMap((a, i) => ((a === "-c" || a === "--config") && args[i + 1]?.startsWith("model=") ? [args[i + 1].slice(6).replace(/^"|"$/g, "")] : []));
  const model = overrides.at(-1) ?? ("model" in d ? d.model : "gpt-fake-default");
  const details = { "config.toml parse": "ok", "model provider": "openai", ...(model ? { model } : {}) };
  process.stdout.write(JSON.stringify({ schemaVersion: 1, overallStatus: "ok", checks: { "config.load": { id: "config.load", status: "ok", summary: "config loaded", details } } }, null, 2) + "\n");
  return 0;
}

/** `codex debug models [-c key=value…]`: scenario.catalog as Codex's catalog (see fixtures/codex-models.json); its exit fails it. */
function catalog(args) {
  const scenario = existsSync(process.env.FAKE_SCENARIO ?? "") ? JSON.parse(readFileSync(process.env.FAKE_SCENARIO, "utf8")) : {};
  const c = scenario.catalog ?? { models: [{ slug: "gpt-fake-default", display_name: "GPT Fake", description: "the fake's model", priority: 1 }] };
  if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend: "codex", catalog: true, args }) + "\n");
  if (c.exit) {
    process.stderr.write("catalog failed\n");
    return c.exit;
  }
  process.stdout.write(JSON.stringify({ models: c.models }) + "\n");
  return 0;
}

const usageScenario = (backend) => (existsSync(process.env.FAKE_SCENARIO ?? "") ? JSON.parse(readFileSync(process.env.FAKE_SCENARIO, "utf8")).usage?.[backend] : null) ?? {};

/** `claude -p /usage`: Claude Code's /usage as text (see fixtures/claude-usage.txt), with no model call. */
async function claudeUsage(args) {
  const u = usageScenario("claude");
  if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend: "claude", usage: true, args }) + "\n");
  if (u.sleep) await new Promise((r) => setTimeout(r, u.sleep));
  if (u.exit) {
    process.stderr.write(`${u.stderr ?? "usage failed"}\n`);
    return u.exit;
  }
  process.stdout.write(u.text ?? "You are currently using your subscription to power your Claude Code usage\n\nCurrent session: 10% used · resets Oct 29 at 3pm (UTC)\n");
  return 0;
}

/** `claude auth status`: the account Claude Code signs in with, as JSON (Claude Code 2.1.31x), with no model call. */
function claudeAuth(args) {
  const u = usageScenario("claude");
  if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend: "claude", usage: true, args }) + "\n");
  if (u.authExit) {
    process.stderr.write("error: unknown command 'auth'\n");
    return u.authExit;
  }
  const status = u.auth ?? { loggedIn: true, authMethod: "claude.ai", apiProvider: "firstParty", email: "fake@anthropic.example", orgId: "org", orgName: "Org", subscriptionType: "max" };
  process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  return status.loggedIn === false ? 1 : 0;
}

/** `codex login status`: what codex 0.164 prints (on stderr), with no model call. */
function codexLogin(args) {
  const u = usageScenario("codex");
  if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend: "codex", usage: true, args }) + "\n");
  process.stderr.write(u.loggedOut ? "Not logged in\n" : "Logged in using ChatGPT\n");
  return u.loggedOut ? 1 : 0;
}

/** `codex app-server`: JSON-RPC lines on stdin and stdout, as codex 0.164 speaks it (see fixtures/codex-account.json). */
async function appServer(args) {
  const u = usageScenario("codex");
  if (u.exit) {
    process.stderr.write(`${u.stderr ?? "app-server failed"}\n`);
    return u.exit;
  }
  const account = u.account ?? { account: { type: "chatgpt", email: "fake@example.com", planType: "plus" }, requiresOpenaiAuth: true };
  const window = (usedPercent, windowDurationMins) => ({ usedPercent, windowDurationMins, resetsAt: null });
  const rateLimits = u.rateLimits ?? {
    ordinaryUsageAllowed: true, rateLimitsByLimitId: null,
    rateLimits: { limitId: "codex", limitName: null, primary: window(5, 300), secondary: window(20, 10080), credits: null, planType: "plus", rateLimitReachedType: null },
  };
  const methods = [];
  const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");
  for await (const line of createInterface({ input: process.stdin })) {
    const m = JSON.parse(line);
    methods.push(m.method);
    if (u.hang || m.id === undefined) continue;
    if (m.method === "initialize") send({ id: m.id, result: { userAgent: "codex-fake" } });
    else if (m.method === "account/read") send({ id: m.id, result: account });
    else if (m.method === "account/rateLimits/read") send(u.rateLimitsError ? { id: m.id, error: { code: -32600, message: u.rateLimitsError } } : { id: m.id, result: rateLimits });
    else send({ id: m.id, error: { code: -32601, message: `unknown method ${m.method}` } });
  }
  // The real app server exits as soon as its stdin closes.
  if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, JSON.stringify({ backend: "codex", usage: true, args, methods }) + "\n");
  return 0;
}

/**
 * Takes the lock at `dir` (a directory: mkdir is atomic), waiting for another agent's; one left by an agent killed while
 * it held it (a stop) is taken over after 2 seconds. Returns what releases it.
 */
function lock(dir) {
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (const started = Date.now(); ; ) {
    try {
      mkdirSync(dir);
      return () => rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (Date.now() - started > 2000) rmSync(dir, { recursive: true, force: true });
      else Atomics.wait(wait, 0, 0, 5);
    }
  }
}

process.exitCode = await main();
