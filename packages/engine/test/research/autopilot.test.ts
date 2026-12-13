import { describe, expect, it } from "vitest";
import type { ClarificationAnswer, ClarificationRequest } from "../../src/clarification/clarification.js";
import {
  autopilotAnswers, autopilotSetup, awaitsServer, fitsAutopilot, formQuestions, guideSystem, KEY_CHECK, KEY_GUIDE, KEY_LOCAL, KEY_OFF, KEY_READY, keyQuestion, parseBudget,
  parseCompute, parseForm, parseRemote, problemHint, REMOTE_DIR, sshGuide,
} from "../../src/research/autopilot.js";
import type { Autopilot, Batch, Experiment, ResearchState, ResearchWaiting, RunSetup } from "../../src/research/model.js";
import { emptyResearch } from "../helpers/research-builders.js";

const AT = "2026-12-01T00:00:00.000Z";
const answer = (questionId: string, optionIds: string[], otherText: string | null = null): ClarificationAnswer => ({ questionId, optionIds, otherText });
const form = (over: Partial<Record<"where" | "compute" | "budget" | "paper", ClarificationAnswer>> = {}): ClarificationAnswer[] => [
  over.where ?? answer("where", ["local"]), over.compute ?? answer("compute", ["h24"]), over.budget ?? answer("budget", ["t50"]), over.paper ?? answer("paper", ["auto"]),
];
const autopilot = (over: Partial<Autopilot> = {}): Autopilot => ({
  on: true, at: AT, place: "local", remote: null, hours: 24, runMinutes: 240, parallel: null, budget: { tokens: 50e6, cost: null }, paper: "As the plans suggest",
  retries: 0, held: null, checked: null, keyReady: false, serverProblem: null, guided: false, ...over,
});
const request = (questions: ClarificationRequest["questions"]): ClarificationRequest =>
  ({ id: "rq-1", source: "research", callId: "c", agent: "claude", questions, at: AT }) as ClarificationRequest;
const opt = (id: string) => ({ id, label: id, description: "" });

describe("the autopilot's form", () => {
  it("asks where, the hours, the budget and the paper, each with options", () => {
    const qs = formQuestions();
    expect(qs.map((q) => q.id)).toEqual(["where", "compute", "budget", "paper"]);
    expect(qs.every((q) => q.options.length >= 2 && !q.multiSelect)).toBe(true);
    expect(formQuestions("say the budget")[0]!.question).toMatch(/^Your last answer could not be used: say the budget\./);
  });

  it("reads a server as host:folder; setup, and refuses what a shell would read as more", () => {
    expect(parseRemote("gpu1:~/runs; conda activate exp")).toEqual({ host: "gpu1", dir: "~/runs", setup: "conda activate exp" });
    expect(parseRemote("me@10.0.0.5")).toEqual({ host: "me@10.0.0.5", dir: REMOTE_DIR, setup: null });
    expect(parseRemote("lab:/data/runs/")).toEqual({ host: "lab", dir: "/data/runs", setup: null });
    expect(parseRemote("")).toMatch(/server is missing/);
    expect(parseRemote("-oProxyCommand=x:runs")).toMatch(/not a host name/);
    expect(parseRemote("gpu1:runs $(rm -rf ~)")).toMatch(/not a folder/);
  });

  it("reads the hours in all, per run and at once, in English or Vietnamese", () => {
    expect(parseCompute("30 h in all, 3 h per run, 2 at once")).toEqual({ hours: 30, runMinutes: 180, parallel: 2 });
    expect(parseCompute("48 giờ, 90 phút mỗi run, 3 song song")).toEqual({ hours: 48, runMinutes: 90, parallel: 3 });
    expect(parseCompute("30 giờ, 3 giờ mỗi lượt chạy, 2 cùng lúc")).toEqual({ hours: 30, runMinutes: 180, parallel: 2 });
    expect(parseCompute("12")).toEqual({ hours: 12, runMinutes: null, parallel: null });
    expect(parseCompute("as long as needed")).toEqual({ hours: null, runMinutes: null, parallel: null });
  });

  it("reads a budget in dollars or tokens", () => {
    expect(parseBudget("$40")).toEqual({ tokens: null, cost: 40 });
    expect(parseBudget("25 usd")).toEqual({ tokens: null, cost: 25 });
    expect(parseBudget("80M tokens")).toEqual({ tokens: 80e6, cost: null });
    expect(parseBudget("80 triệu")).toEqual({ tokens: 80e6, cost: null });
    expect(parseBudget("none")).toBeNull();
  });

  it("turns the answers into the autopilot, or says what is missing", () => {
    // Who approves a simulated review's revision plan is not asked yet (null); an older autopilot has no such field.
    expect(parseForm(form(), AT)).toEqual(autopilot({ revisions: null }));
    expect(parseForm(form({ where: answer("where", ["remote"], "gpu1:runs; source venv/bin/activate"), compute: answer("compute", ["h12"], "20 h, 2 at once") }), AT))
      .toMatchObject({ place: "remote", remote: { host: "gpu1", dir: "runs", setup: "source venv/bin/activate" }, hours: 20, runMinutes: 120, parallel: 2 });
    expect(parseForm(form({ budget: answer("budget", [], "$30"), paper: answer("paper", ["anon"], "Vietnamese, 8 pages") }), AT))
      .toMatchObject({ budget: { tokens: null, cost: 30 }, paper: "Anonymous, for review: Vietnamese, 8 pages" });
    expect(parseForm(form({ where: answer("where", ["remote"]) }), AT)).toEqual({ problem: expect.stringMatching(/server is missing/) });
    // On a server, how many runs go at once is asked, never 1 by default.
    expect(parseForm(form({ where: answer("where", ["remote"], "gpu1:runs"), compute: answer("compute", ["h12"], "20 h") }), AT))
      .toEqual({ problem: "say under Hours how many runs may run at once on gpu1 (4 at once)" });
    expect(parseForm(form({ compute: answer("compute", [], "until it is done") }), AT)).toEqual({ problem: expect.stringMatching(/how many hours/) });
    expect(parseForm(form({ budget: answer("budget", [], "plenty") }), AT)).toEqual({ problem: expect.stringMatching(/the budget/) });
  });

  it("tells a run setup written before it (or for another place) from its own", () => {
    const server = { host: "gpu1", dir: "runs", setup: null };
    const setup = (pilot: RunSetup["ideas"][number]["pilot"], full: RunSetup["ideas"][number]["full"], remote?: typeof server) =>
      ({ ideas: [{ idea: "I1", pilot, full, form: "scripts" }], ...(remote ? { remote } : {}) }) as unknown as Omit<RunSetup, "version">;
    const here = autopilot();
    const there = autopilot({ place: "remote", remote: server });
    expect(fitsAutopilot(setup("local", "local"), here)).toBe(true);
    expect(fitsAutopilot(setup("elsewhere", "local"), here)).toBe(false);
    expect(fitsAutopilot(setup("remote", "remote", server), here)).toBe(false);
    expect(fitsAutopilot(setup("remote", "remote", server), there)).toBe(true);
    expect(fitsAutopilot(setup("local", "local"), there)).toBe(false);
    expect(fitsAutopilot(setup("remote", "remote", { ...server, host: "gpu2" }), there)).toBe(false);
    // Its own version of one is its own.
    expect(fitsAutopilot(autopilotSetup(setup("elsewhere", "local"), there), there)).toBe(true);
  });

  it("runs every batch at its place, with its hours and time per run, whatever the advisor wrote", () => {
    const u: Omit<RunSetup, "version"> = {
      local: { hardware: "a laptop", environment: "a venv", notes: null }, elsewhere: { kind: "server", how: "ssh", hardware: null },
      ideas: [{ idea: "I1", pilot: "local", full: "elsewhere", form: "scripts" }], handover: "together", data: "public", max_run_minutes: 10, max_compute_hours: 99, notes: null,
    };
    const remote = autopilotSetup(u, autopilot({ place: "remote", remote: { host: "gpu1", dir: "runs", setup: null }, hours: 12, runMinutes: null, parallel: 3 }));
    expect(remote).toMatchObject({ ideas: [{ idea: "I1", pilot: "remote", full: "remote" }], handover: "each", max_compute_hours: 12, max_run_minutes: 10, remote: { host: "gpu1" }, parallel: 3 });
    expect(remote.notes).toContain("on gpu1, in runs");
    expect(autopilotSetup(u, autopilot({ parallel: 3 }))).toMatchObject({ ideas: [{ pilot: "local", full: "local" }], max_run_minutes: 240, parallel: null });
    expect(autopilotSetup({ ...u, remote: { host: "old", dir: "x", setup: null } }, autopilot()).remote).toBeUndefined();
  });
});

describe("the autopilot's rules", () => {
  const state = (over: Partial<ResearchState> = {}) => emptyResearch({ stage: 2, autopilot: autopilot(), ...over } as Partial<ResearchState>);
  const waiting = (kind: ResearchWaiting["kind"], subject?: string): ResearchWaiting => ({ kind, requestId: "rq-1", ...(subject ? { subject } : {}) });
  const decision = (...ids: string[]) => [{ id: "decision", header: "", question: "", multiSelect: false, options: ids.map(opt) }];

  it("approves the run setup and the paper setup, and leaves the advisor's questions unanswered", () => {
    expect(autopilotAnswers(state(), waiting("run_setup"), request(decision("approve", "change")))).toEqual([answer("decision", ["approve"])]);
    expect(autopilotAnswers(state(), waiting("paper_setup"), request(decision("approve", "change")))).toEqual([answer("decision", ["approve"])]);
    expect(autopilotAnswers(state(), waiting("questions"), request(decision("a", "b")))).toBe("dismiss");
  });

  it("runs an evaluator check here, and every other batch at its place", () => {
    const batches = [{ id: "B1", idea: "I1", kind: "eval" }, { id: "B2", idea: "I1", kind: "pilot" }] as Batch[];
    const remote = state({ batches, autopilot: autopilot({ place: "remote", remote: { host: "gpu1", dir: "runs", setup: null }, keyReady: true, checked: AT }) });
    expect(autopilotAnswers(remote, waiting("batch", "B1"), request(decision("local", "back", "skip")))).toEqual([answer("decision", ["local"])]);
    expect(autopilotAnswers(remote, waiting("batch", "B2"), request(decision("remote", "back", "skip")))).toEqual([answer("decision", ["remote"])]);
    expect(autopilotAnswers(state({ batches }), waiting("batch", "B2"), request(decision("local", "elsewhere", "back", "skip")))).toEqual([answer("decision", ["local"])]);
    // A place the question does not offer is yours to decide.
    expect(autopilotAnswers(remote, waiting("batch", "B2"), request(decision("elsewhere", "skip")))).toBeNull();
  });

  it("sends a contested contract back until the checks agree, and leaves one that already had that", () => {
    const rounds = [{ id: "rounds", header: "", question: "", multiSelect: false, options: ["one_more", "until_agreed", "leave"].map(opt) }];
    const exp = (idea: string, allowed?: "until_agreed") => ({ idea, ...(allowed ? { allowed } : {}) }) as Experiment;
    expect(autopilotAnswers(state({ experiments: [exp("I1")] }), waiting("contracts", "I1"), request(rounds))).toEqual([answer("rounds", ["until_agreed"])]);
    expect(autopilotAnswers(state({ experiments: [exp("I1", "until_agreed")] }), waiting("contracts", "I1"), request(rounds))).toEqual([answer("rounds", ["leave"])]);
    const which = [...rounds, { id: "which", header: "", question: "", multiSelect: true, options: ["I1", "I3"].map(opt) }];
    expect(autopilotAnswers(state({ experiments: [exp("I1", "until_agreed"), exp("I3")] }), waiting("contracts", "I1,I3"), request(which)))
      .toEqual([answer("rounds", ["until_agreed"]), answer("which", ["I3"])]);
  });

  it("lets an experiment stopped at the fix limit go on until the critic agrees, and leaves one that already had that", () => {
    const rounds = [{ id: "rounds", header: "", question: "", multiSelect: false, options: ["one_more", "until_agreed", "leave"].map(opt) }];
    const exp = (idea: string, fixAllowed?: "until_agreed") => ({ idea, ...(fixAllowed ? { fixAllowed } : {}) }) as Experiment;
    expect(autopilotAnswers(state({ experiments: [exp("I1")] }), waiting("fixes", "I1"), request(rounds))).toEqual([answer("rounds", ["until_agreed"])]);
    expect(autopilotAnswers(state({ experiments: [exp("I1", "until_agreed")] }), waiting("fixes", "I1"), request(rounds))).toEqual([answer("rounds", ["leave"])]);
    const which = [...rounds, { id: "which", header: "", question: "", multiSelect: true, options: ["I1", "I3"].map(opt) }];
    expect(autopilotAnswers(state({ experiments: [exp("I1", "until_agreed"), exp("I3")] }), waiting("fixes", "I1,I3"), request(which)))
      .toEqual([answer("rounds", ["until_agreed"]), answer("which", ["I3"])]);
  });

  it("confirms a version that met the dev target; a stall changes direction once, then confirms (stops with nothing to confirm); a confirmation's fix is yours", () => {
    const options = (...ids: string[]) => request(decision(...ids));
    const dev = (why: "target" | "stalled", directions = 0) => ({ idea: "I1", step: "develop", devDue: { why, round: 2 }, directions }) as Experiment;
    expect(autopilotAnswers(state({ experiments: [dev("target")] }), waiting("develop", "I1"), options("confirm", "more", "direction", "stop"))).toEqual([answer("decision", ["confirm"])]);
    expect(autopilotAnswers(state({ experiments: [dev("stalled")] }), waiting("develop", "I1"), options("confirm", "more", "direction", "stop"))).toEqual([answer("decision", ["direction"])]);
    expect(autopilotAnswers(state({ experiments: [dev("stalled", 1)] }), waiting("develop", "I1"), options("confirm", "more", "direction", "stop"))).toEqual([answer("decision", ["confirm"])]);
    expect(autopilotAnswers(state({ experiments: [dev("stalled", 1)] }), waiting("develop", "I1"), options("more", "direction", "stop"))).toEqual([answer("decision", ["stop"])]);
    // A fix of a confirmation changes its code after the test results: a deviation, which the autopilot never grants.
    const rounds = [{ id: "rounds", header: "", question: "", multiSelect: false, options: ["one_more", "until_agreed", "leave"].map(opt) }];
    expect(autopilotAnswers(state({ experiments: [{ idea: "I1", fixStopped: "confirm" } as Experiment] }), waiting("fixes", "I1"), request(rounds))).toBeNull();
  });

  it("goes on to the paper with every experiment that has a verdict; the gate to the experiments and the outputs you took are yours", () => {
    expect(autopilotAnswers(state(), waiting("gate", "3"), request(decision("I1", "I3", "stop")))).toEqual([answer("decision", ["I1", "I3"])]);
    expect(autopilotAnswers(state(), waiting("gate", "2"), request(decision("I1", "autopilot", "stop")))).toBeNull();
    expect(autopilotAnswers(state(), waiting("upload", "B3"), request(decision("done", "skip")))).toBeNull();
    expect(autopilotAnswers(state(), waiting("autopilot"), request(formQuestions()))).toBeNull();
  });

  it("answers nothing once it is off or handed the run back", () => {
    const q = request(decision("approve", "change"));
    expect(autopilotAnswers(state({ autopilot: autopilot({ on: false }) }), waiting("run_setup"), q)).toBeNull();
    expect(autopilotAnswers(state({ autopilot: autopilot({ held: "the token limit" }) }), waiting("run_setup"), q)).toBeNull();
    expect(autopilotAnswers(state({ autopilot: null }), waiting("run_setup"), q)).toBeNull();
  });

  it("waits for its server: until agentduo logged in there it answers nothing, and the SSH key question is always yours", () => {
    const server = { host: "gpu1", dir: "runs", setup: null };
    const q = request(decision("approve", "change"));
    const waits = state({ autopilot: autopilot({ place: "remote", remote: server, keyReady: true }) });
    expect(awaitsServer(waits)).toBe(true);
    expect(autopilotAnswers(waits, waiting("run_setup"), q)).toBeNull();
    expect(autopilotAnswers(waits, waiting("ssh_key"), request([keyQuestion("gpu1", null, false)]))).toBeNull();
    const ready = state({ autopilot: autopilot({ place: "remote", remote: server, keyReady: true, checked: AT }) });
    expect(awaitsServer(ready)).toBe(false);
    expect(autopilotAnswers(ready, waiting("run_setup"), q)).toEqual([answer("decision", ["approve"])]);
    expect(autopilotAnswers(ready, waiting("ssh_key"), request([keyQuestion("gpu1", null, true)]))).toBeNull();
    // This machine needs no login; in phase 3 no run is left to need the server.
    expect(awaitsServer(state())).toBe(false);
    expect(awaitsServer(state({ stage: 3, autopilot: autopilot({ place: "remote", remote: server }) }))).toBe(false);
  });
});

describe("the SSH key to the autopilot's server", () => {
  it("asks whether the key logs in, then, after the guide, to check it, to run here instead or to turn the autopilot off", () => {
    const first = keyQuestion("gpu1", null, false);
    expect(first).toMatchObject({ id: "ssh_key", header: "SSH key", multiSelect: false });
    expect(first.options.map((o) => [o.id, o.label])).toEqual([[KEY_READY, "Yes, it's set up"], [KEY_GUIDE, "Not yet, show me how"]]);
    expect(first.question).toMatch(/^Can “ssh gpu1” log in from this machine without asking for a password\?/);
    expect(first.question).toContain("it never makes a key or changes anything in ~/.ssh");
    const after = keyQuestion("gpu1", "gpu1 has no rsync", true);
    expect(after.options.map((o) => [o.id, o.label])).toEqual([[KEY_CHECK, "Done, check it"], [KEY_LOCAL, "Run on this machine instead"], [KEY_OFF, "Turn the autopilot off"]]);
    expect(after.question).toMatch(/^gpu1 has no rsync\. Set the key up with the guide above/);
    expect(after.question).toContain("another server instead (host:folder; setup)");
  });

  it("guides each system with its own commands, the server's name in every one", () => {
    expect([guideSystem("darwin"), guideSystem("win32"), guideSystem("linux")]).toEqual(["macos", "windows", "linux"]);
    const mac = sshGuide("gpu1", "macos", null);
    expect(mac).toMatch(/^## Set up your SSH key for gpu1\n/);
    for (const line of ["ls ~/.ssh/*.pub", 'ssh-keygen -t ed25519 -C "agentduo"', "ssh-copy-id -i ~/.ssh/id_ed25519.pub gpu1", "ssh-add --apple-use-keychain ~/.ssh/id_ed25519",
      "  UseKeychain yes", "  AddKeysToAgent yes", 'ssh -o BatchMode=yes gpu1 "command -v rsync timeout"', "sudo apt install rsync coreutils"]) {
      expect(mac).toContain(line);
    }
    expect(mac).toContain("in Terminal on this Mac");
    expect(mac).not.toContain("PowerShell");
    const win = sshGuide("gpu1", "windows", null);
    for (const line of ["```powershell", "ssh -V", "Get-ChildItem $env:USERPROFILE\\.ssh\\*.pub", "OpenSSH Client", "Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0",
      'Get-Content $env:USERPROFILE\\.ssh\\id_ed25519.pub | ssh gpu1 "umask 077; mkdir -p ~/.ssh; cat >> ~/.ssh/authorized_keys"',
      "Get-Service ssh-agent | Set-Service -StartupType Automatic", "Start-Service ssh-agent", "ssh-add $env:USERPROFILE\\.ssh\\id_ed25519", "**as administrator**",
      'ssh -o BatchMode=yes gpu1 "command -v tar timeout"', "sudo apt install tar coreutils", "Windows' own ssh and tar"]) {
      expect(win).toContain(line);
    }
    expect(win).not.toMatch(/^ssh-copy-id/m);
    expect(win).not.toContain("UseKeychain");
    const linux = sshGuide("gpu1", "linux", null);
    for (const line of ["ssh-copy-id -i ~/.ssh/id_ed25519.pub gpu1", 'eval "$(ssh-agent -s)"', "ssh-add ~/.ssh/id_ed25519", "sudo apt install rsync"]) expect(linux).toContain(line);
    expect(linux).not.toContain("UseKeychain");
    // Nothing of it runs: every command is in a block for the user to copy.
    expect(mac.match(/```/g)!.length % 2).toBe(0);
    expect(win.match(/```/g)!.length % 2).toBe(0);
  });

  it("names a user@host server in a Host of its own, and shows what the check got first, with the step that fixes it", () => {
    const g = sshGuide("alice@gpu1.lab.edu", "linux", "alice@gpu1.lab.edu could not be reached with your SSH key: alice@gpu1.lab.edu: Permission denied (publickey).");
    expect(g).toContain("Host gpu1\n  HostName gpu1.lab.edu\n  User alice\n  Port 22");
    expect(g).toContain("Then write `gpu1` in your answer below (host:folder)");
    expect(g.indexOf("**What agentduo got:** alice@gpu1.lab.edu could not be reached")).toBeLessThan(g.indexOf("### 1."));
    expect(g).toContain("refused the key: it is not on the server yet (step 3), or its passphrase is not remembered (step 4).");
    expect(sshGuide("gpu1", "macos", null)).toContain("agentduo uses gpu1 as you wrote it");
    expect(sshGuide("me@10.0.0.5", "macos", null)).toContain("Host server\n  HostName 10.0.0.5\n  User me");
    expect(problemHint("ssh: connect to host down port 22: Connection refused", "down")).toMatch(/^down did not answer/);
    expect(problemHint("Host key verification failed.", "gpu1")).toMatch(/does not know gpu1's host key/);
    expect(problemHint("ssh: Could not resolve hostname gpu9: nodename nor servname provided", "gpu9")).toMatch(/^The name gpu9 is unknown here/);
    expect(problemHint("gpu1 has no rsync", "gpu1")).toMatch(/step 6/);
  });
});
