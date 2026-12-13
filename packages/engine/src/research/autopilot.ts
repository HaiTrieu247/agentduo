// The research autopilot (docs/superpowers/specs/2026-12-01-agentduo-research-autopilot-design.md): the form the user
// answers once at the gate to phase 2, and the rules it then answers every stop of phases 2 and 3 by. Pure: ResearchRun
// asks the form, keeps the autopilot in its state, and sends the rules' answers down the path the user's answers take.
import type { ClarificationAnswer, ClarificationQuestion, ClarificationRequest } from "../clarification/clarification.js";
import { UNTIL_AGREED } from "./config.js";
import type { Autopilot, RemoteHost, ResearchState, ResearchWaiting, RunSetup } from "./model.js";

/** The option of the gate to the experiments that turns the autopilot on (with the plans chosen; alone, with every one). */
export const AUTOPILOT = "autopilot";
/** Minutes before the autopilot starts a job that failed twice again; there are as many retries as delays. */
export const RETRY_MINUTES = [5, 15, 45] as const;
/** The server out of reach this long stops the run. */
export const UNREACHABLE_MS = 30 * 60_000;
/** Where a remote run's folder is when the user named a host and no folder (relative to its home). */
export const REMOTE_DIR = "agentduo-runs";

const HOURS: Record<string, { hours: number; runMinutes: number }> = { h12: { hours: 12, runMinutes: 120 }, h24: { hours: 24, runMinutes: 240 }, h72: { hours: 72, runMinutes: 720 } };
const TOKENS: Record<string, number> = { t20: 20e6, t50: 50e6, t100: 100e6 };

/** The gate's option that turns the autopilot on. */
export function autopilotOption(): { id: string; label: string; description: string } {
  return {
    id: AUTOPILOT, label: "Autopilot to the paper",
    description: "With the plans you choose (alone: every one). agentduo answers every later question by its rules, to the paper; a short form next asks where the runs go, their hours and the budget",
  };
}

/** The autopilot's form: where the runs go, their hours, the budget, the paper. `problem`: what was wrong with the last answer. */
export function formQuestions(problem: string | null = null): ClarificationQuestion[] {
  return [
    {
      id: "where", header: "Where to run", multiSelect: false,
      question: `${problem ? `Your last answer could not be used: ${problem}. ` : ""}Where should the experiments run? On a server, agentduo copies the experiments ` +
        "folder there over SSH, starts each run detached, looks every minute whether it ended, and brings its outputs back to score them here. It logs in " +
        "with your SSH key only (it never types a password), and needs timeout and rsync there (tar instead, from Windows).",
      options: [
        { id: "local", label: "This machine", description: "Every batch runs here (choose this when agentduo itself runs on the server)" },
        { id: "remote", label: "A server over SSH", description: "Write host:folder in your words (a name of ~/.ssh/config, or user@host), then ; and a command each run starts with, if any: gpu1:~/runs; conda activate exp. Say under Hours how many runs at once there" },
      ],
    },
    {
      id: "compute", header: "Hours", multiSelect: false,
      question: "How many hours may the runs take in all? Reached, the run stops and tells you; the autopilot never raises it. Your words may give other " +
        "numbers: 30 h in all, 3 h per run, 2 at once. On a server, say how many runs at once there (4 at once): agentduo never assumes one.",
      options: Object.entries(HOURS).map(([id, h]) => ({ id, label: `${h.hours} hours`, description: `Of runs in all; each run stops after ${h.runMinutes / 60} h` })),
    },
    {
      id: "budget", header: "Budget", multiSelect: false,
      question: "How much may the agents use from here to the paper? Reached, the run stops and tells you. Your words may give another number of tokens, " +
        "or dollars ($40: what Claude Code reports; Codex reports no cost).",
      options: Object.entries(TOKENS).map(([id, n]) => ({ id, label: `${n / 1e6}M tokens`, description: "Every agent's tokens, both CLIs" })),
    },
    {
      id: "paper", header: "Paper", multiSelect: false,
      question: "What should the paper be like? Your words may say its language, its length, a template in your folder, or a venue.",
      options: [
        { id: "auto", label: "As the plans suggest", description: "English, LaTeX's article, compiled here when latexmk is" },
        { id: "anon", label: "Anonymous, for review", description: "English, without authors, compiled here when latexmk is" },
      ],
    },
  ];
}

/** A server as the user wrote it (host:folder; setup), or what is wrong with it. */
export function parseRemote(words: string): RemoteHost | string {
  const [target = "", ...rest] = words.split(";");
  const setup = rest.join(";").trim() || null;
  const t = target.trim();
  const colon = t.indexOf(":");
  const host = (colon < 0 ? t : t.slice(0, colon)).trim();
  const dir = (colon < 0 ? "" : t.slice(colon + 1)).trim() || REMOTE_DIR;
  if (!host) return "the server is missing: write host:folder (a name of ~/.ssh/config, or user@host)";
  if (!/^[A-Za-z0-9][A-Za-z0-9._@-]*$/.test(host)) return `'${host}' is not a host name: letters, digits and . _ @ - only`;
  if (!/^[A-Za-z0-9_.~/-]+$/.test(dir)) return `'${dir}' is not a folder agentduo uses on a server: letters, digits and . _ ~ / - only`;
  if (setup && /[\r\n]/.test(setup)) return "the command each run starts with must be one line";
  return { host, dir: dir.replace(/\/+$/, "") || "/", setup };
}

const number = (text: string): number => Number(text.replace(",", "."));

/** Hours in all, minutes per run and runs at once from the user's words (each null when they do not say it). */
export function parseCompute(words: string): { hours: number | null; runMinutes: number | null; parallel: number | null } {
  let rest = ` ${words} `;
  let runMinutes: number | null = null;
  const per = /(\d+(?:[.,]\d+)?)\s*(h|hours?|giờ|min|minutes?|phút|m)\s*(?:per run|each|a run|\/\s*run|mỗi run|mỗi lượt chạy|mỗi lần chạy|một run)/i.exec(rest);
  if (per) {
    runMinutes = Math.round(number(per[1]!) * (/^(h|hours?|giờ)$/i.test(per[2]!) ? 60 : 1));
    rest = rest.replace(per[0], " ");
  }
  let parallel: number | null = null;
  const par = /(\d+)\s*(?:at once|in parallel|parallel|song song|cùng lúc)/i.exec(rest);
  if (par) {
    parallel = Number(par[1]);
    rest = rest.replace(par[0], " ");
  }
  const total = /(\d+(?:[.,]\d+)?)\s*(?:h\b|hours?|giờ)?/i.exec(rest);
  return { hours: total ? number(total[1]!) : null, runMinutes: runMinutes && runMinutes > 0 ? runMinutes : null, parallel: parallel && parallel > 0 ? parallel : null };
}

/** A budget from the user's words: dollars ($40, 40 usd) or tokens (80M, 80 million tokens). */
export function parseBudget(words: string): { tokens: number | null; cost: number | null } | null {
  const dollars = /\$\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:usd|dollars?|đô)/i.exec(words);
  if (dollars) return { tokens: null, cost: number(dollars[1] ?? dollars[2]!) };
  const tokens = /(\d+(?:[.,]\d+)?)\s*(k|m|tr|triệu|million|b|billion|tỷ)?/i.exec(words);
  if (!tokens) return null;
  const unit = (tokens[2] ?? "").toLowerCase();
  const scale = unit === "k" ? 1e3 : unit === "b" || unit === "billion" || unit === "tỷ" ? 1e9 : unit ? 1e6 : 1;
  const n = Math.round(number(tokens[1]!) * scale);
  return n > 0 ? { tokens: n, cost: null } : null;
}

/** The autopilot the form's answers set (turned on at `at`), or what is wrong with them. */
export function parseForm(answers: readonly ClarificationAnswer[], at: string): Autopilot | { problem: string } {
  const of = (id: string) => answers.find((a) => a.questionId === id);
  const words = (id: string) => of(id)?.otherText?.trim() || "";
  const picked = (id: string) => of(id)?.optionIds[0] ?? null;
  const placeWords = words("where");
  const remoteChosen = picked("where") === "remote" || (picked("where") === null && placeWords.length > 0);
  let remote: RemoteHost | null = null;
  if (remoteChosen) {
    const r = parseRemote(placeWords);
    if (typeof r === "string") return { problem: r };
    remote = r;
  }
  const preset = HOURS[picked("compute") ?? ""];
  const given = parseCompute(words("compute"));
  const hours = given.hours ?? preset?.hours ?? null;
  if (!hours || hours <= 0) return { problem: "say how many hours the runs may take in all (12 h, 30 h…)" };
  // A server runs as many at once as it can hold: only the user knows how many, so it is asked, never one by default.
  if (remote && !given.parallel) return { problem: `say under Hours how many runs may run at once on ${remote.host} (4 at once)` };
  const budget = words("budget") ? parseBudget(words("budget")) : null;
  const tokens = TOKENS[picked("budget") ?? ""];
  if (!budget && !tokens) return { problem: "say the budget: a number of tokens (80M) or dollars ($40)" };
  const paperChoice = picked("paper") === "anon" ? "Anonymous, for review" : picked("paper") === "auto" ? "As the plans suggest" : "";
  return {
    on: true, at, place: remote ? "remote" : "local", remote, hours, runMinutes: given.runMinutes ?? preset?.runMinutes ?? null, parallel: given.parallel,
    budget: budget ?? { tokens: tokens!, cost: null }, paper: [paperChoice, words("paper")].filter(Boolean).join(": ") || "As the plans suggest",
    retries: 0, held: null, checked: null, keyReady: false, serverProblem: null, guided: false, revisions: null,
  };
}

export const OWNER_USER = "user";
export const OWNER_AUTOPILOT = "autopilot";

/**
 * Who approves the revision plan of a simulated review (asked after the form and the SSH key, when the team has a
 * reviewer): you, or the autopilot, which then approves every item the critic proposes.
 */
export function revisionsQuestion(): ClarificationQuestion {
  return {
    id: "revisions", header: "Revision plan", multiSelect: false,
    question: "The team has outside reviewers: once the paper is written, a simulated conference review reads it and the critic proposes work to revise " +
      "it (text, literature, code, experiments). Who approves that revision plan?",
    options: [
      { id: OWNER_USER, label: "I will approve the revision plan", description: "The run waits for you there; everything else stays the autopilot's" },
      { id: OWNER_AUTOPILOT, label: "Let autopilot approve", description: "It approves every item the critic proposes (Approve all); a deviation stays yours" },
    ],
  };
}

/** Where the autopilot runs every batch, in words. */
export const placeText = (ap: Pick<Autopilot, "place" | "remote">): string =>
  ap.place === "remote" && ap.remote ? `on ${ap.remote.host}, in ${ap.remote.dir}${ap.remote.setup ? ` (each run starts with \`${ap.remote.setup}\`)` : ""}` : "on this machine";

/** What the autopilot was set to, in a line. */
export function autopilotText(ap: Autopilot): string {
  const budget = [ap.budget.tokens !== null ? `${Math.round(ap.budget.tokens / 1e5) / 10}M tokens` : "", ap.budget.cost !== null ? `$${ap.budget.cost}` : ""].filter(Boolean).join(" and ");
  return `runs ${placeText(ap)}; ${ap.hours} h of runs in all${ap.runMinutes ? `, each at most ${ap.runMinutes} min` : ""}${ap.parallel ? `, ${ap.parallel} at once` : ""}; ` +
    `a budget of ${budget} more; the paper: ${ap.paper}`;
}

/** A run setup as the autopilot runs it: every batch at its place, with its limits; the rest as the advisor wrote it. */
export function autopilotSetup(u: Omit<RunSetup, "version">, ap: Autopilot): Omit<RunSetup, "version"> {
  const place = ap.place === "remote" ? "remote" : "local";
  const out: Omit<RunSetup, "version"> = {
    ...u, ideas: u.ideas.map((x) => ({ ...x, pilot: place, full: place })), handover: "each", max_compute_hours: ap.hours, parallel: place === "remote" ? ap.parallel : null,
    max_run_minutes: ap.runMinutes ?? u.max_run_minutes,
    notes: [u.notes, `The autopilot runs every batch ${placeText(ap)}.`].filter(Boolean).join(" "),
  };
  if (ap.remote) out.remote = structuredClone(ap.remote);
  else delete out.remote;
  return out;
}

/**
 * Whether a run setup runs every batch where the autopilot does, on its server when that is where: one written before
 * the autopilot was turned on (or before its place changed) may not, and the autopilot then writes its own version of it.
 */
export function fitsAutopilot(u: Omit<RunSetup, "version">, ap: Autopilot): boolean {
  const place = ap.place === "remote" ? "remote" : "local";
  if (!u.ideas.every((x) => x.pilot === place && x.full === place)) return false;
  if (place === "local") return !u.remote;
  const [r, h] = [u.remote, ap.remote];
  return !!r && !!h && r.host === h.host && r.dir === h.dir && r.setup === h.setup;
}

/** What the advisor is told of the autopilot while it drives. */
export function autopilotSection(ap: Autopilot): string {
  return [
    "## The autopilot",
    "The user turned the autopilot on: agentduo answers every decision of the experiments and the paper by its rules, and the user is asked nothing " +
      "until the paper is written. So ask nothing (there is no questions action): write what is asked of you from what the user said, and what you " +
      "cannot know, decide as a careful researcher would and say so in notes.",
    `- Runs: every batch runs ${placeText(ap)}.${ap.place === "remote" ? " agentduo copies the experiments folder there over SSH, starts each " +
      "command in its experiment's code/ folder, and brings each run's folder back to score it here with the frozen evaluator. The code must get its data " +
      "itself there (download it, or read it where the user keeps it on that server)." : ""}`,
    `- Hours of runs: ${ap.hours} in all${ap.runMinutes ? `; each run is stopped after ${ap.runMinutes} min` : ""}.`,
    `- The paper: ${ap.paper}.`,
    "agentduo approves your run setup and your paper setup as you write them, with every batch at the place above.",
  ].join("\n");
}

// ------------------------------------------------------------------ the SSH key to the server

/** The SSH key question's options: before the guide, and after it (or after a check that failed). */
export const KEY_READY = "key_ready";
export const KEY_GUIDE = "key_guide";
export const KEY_CHECK = "key_check";
export const KEY_LOCAL = "key_local";
export const KEY_OFF = "key_off";

/**
 * The autopilot waits for its server: its runs go there and agentduo has not logged in yet. Until then it decides
 * nothing (the SSH key question, then the check); in phase 3 no run is left to need it.
 */
export function awaitsServer(s: ResearchState): boolean {
  const ap = s.autopilot;
  return s.stage === 2 && !!ap?.on && ap.place === "remote" && !!ap.remote && !ap.checked;
}

/**
 * Asked after the form when the runs go to a server, and again after the guide: whether `ssh <host>` logs in from here
 * without a password. `problem`: what the last check found, or what was wrong with the last answer.
 */
export function keyQuestion(host: string, problem: string | null, guided: boolean): ClarificationQuestion {
  const words = " Your words may name another server instead (host:folder; setup).";
  if (!guided) {
    return {
      id: "ssh_key", header: "SSH key", multiSelect: false,
      question: `${problem ? `${problem}. ` : ""}Can “ssh ${host}” log in from this machine without asking for a password? The autopilot logs in with ` +
        "your SSH key only: it never types a password, and it never makes a key or changes anything in ~/.ssh. Until it has logged in, it decides " +
        `nothing and nothing runs on ${host}.${words}`,
      options: [
        { id: KEY_READY, label: "Yes, it's set up", description: `agentduo checks it now (logs in to ${host}, finds what it needs there), and the autopilot goes on` },
        { id: KEY_GUIDE, label: "Not yet, show me how", description: "A step-by-step guide for this machine's system, with the commands for this server" },
      ],
    };
  }
  return {
    id: "ssh_key", header: "SSH key", multiSelect: false,
    question: `${problem ? `${problem}. ` : ""}Set the key up with the guide above, then tell agentduo to check it. Until it has logged in to ${host}, ` +
      `the autopilot decides nothing and nothing runs there.${words}`,
    options: [
      { id: KEY_CHECK, label: "Done, check it", description: `agentduo logs in to ${host} with your key now; if it still cannot, it says why` },
      { id: KEY_LOCAL, label: "Run on this machine instead", description: "The autopilot goes on, with every batch on this machine" },
      { id: KEY_OFF, label: "Turn the autopilot off", description: "The run asks you at each step again, where each batch runs too" },
    ],
  };
}

/** The system a guide is written for. */
export type GuideSystem = "macos" | "windows" | "linux";
export const guideSystem = (platform: string): GuideSystem => (platform === "darwin" ? "macos" : platform === "win32" ? "windows" : "linux");

/** What a check's error most likely means, and the step of the guide that fixes it. */
export function problemHint(problem: string, host: string): string {
  if (/permission denied/i.test(problem)) return `${host} refused the key: it is not on the server yet (step 3), or its passphrase is not remembered (step 4).`;
  if (/host key verification failed|REMOTE HOST IDENTIFICATION/i.test(problem)) {
    return `This machine does not know ${host}'s host key yet (or it changed): log in once with ssh ${host}, check it, and answer yes.`;
  }
  if (/could not resolve|name or service not known|nodename nor servname|no such host/i.test(problem)) {
    return `The name ${host} is unknown here: write user@address in your answer below, or give it a Host in your SSH config (step 5).`;
  }
  if (/timed out|refused|no route|unreachable|network is/i.test(problem)) {
    return `${host} did not answer: check its address, whether it needs a VPN, and its port (Port in step 5).`;
  }
  if (/ has no /.test(problem)) return "The server lacks a program agentduo runs there: install it (step 6).";
  if (/not installed (on this machine|here)/.test(problem)) return "This machine lacks a program agentduo uses: install it (step 6).";
  if (/cannot make/.test(problem)) return "agentduo could not make its folder there: choose a folder you may write in (your words below: host:folder).";
  return "Step 6 checks it the way agentduo does, and says what each answer means.";
}

const fence = (lang: string, ...lines: string[]): string => ["```" + lang, ...lines, "```"].join("\n");

/**
 * The guide to a key login to `host`, for this machine's system (macOS, Windows, Linux): every command with the host in
 * it, what each answer means, and what the server needs. `problem`: what the last check found (shown first, with a hint).
 * agentduo only shows it; it never makes a key or writes ~/.ssh itself.
 */
export function sshGuide(host: string, system: GuideSystem, problem: string | null): string {
  const win = system === "windows";
  const shell = win ? "powershell" : "bash";
  const terminal = system === "macos" ? "Terminal on this Mac" : win ? "PowerShell on this PC (Windows 10 and 11 have OpenSSH)" : "a terminal on this machine";
  const ssh = win ? "$env:USERPROFILE\\.ssh" : "~/.ssh";
  const key = `${ssh}${win ? "\\" : "/"}id_ed25519`;
  const copier = win ? "tar" : "rsync";
  const at = host.indexOf("@");
  const user = at > 0 ? host.slice(0, at) : null;
  const address = at > 0 ? host.slice(at + 1) : null;
  const short = address ? (/^[\d.:]+$/.test(address) ? "server" : address.split(".")[0]!) : host;
  const steps: string[] = [
    `## Set up your SSH key for ${host}`,
    `The autopilot logs in to **${host}** the way \`ssh -o BatchMode=yes ${host}\` does: with your SSH key, never with a password. agentduo never ` +
      `makes a key or changes anything in ${win ? "your .ssh folder" : "~/.ssh"}: you set the key up once, with the steps below, in ${terminal}. Skip the steps you have done.`,
  ];
  if (problem) steps.push(`**What agentduo got:** ${problem}\n\n${problemHint(problem, host)}`);
  steps.push(
    "### 1. Look for a key you have",
    win ? fence(shell, "ssh -V", `Get-ChildItem ${ssh}\\*.pub`) : fence(shell, `ls ${ssh}/*.pub`),
    (win ? "`ssh -V` prints a version when OpenSSH is there; if it is not found, add it in Settings → System → Optional features → Add a feature → " +
      "**OpenSSH Client** (or, in PowerShell as administrator: `Add-WindowsCapability -Online -Name OpenSSH.Client~~~~0.0.1.0`). " : "") +
      "A file such as `id_ed25519.pub` is a key you have: go to step 3. None: step 2.",
    "### 2. Make a key",
    fence(shell, 'ssh-keygen -t ed25519 -C "agentduo"'),
    `Press Enter to keep the file it offers (\`${key}\`). Then a passphrase: it protects the key if this machine is lost, and step 4 has it ` +
      "remembered, so no run ever waits for it. An empty one works too.",
    "### 3. Put the key on the server",
    win ? fence(shell, `Get-Content ${key}.pub | ssh ${host} "umask 077; mkdir -p ~/.ssh; cat >> ~/.ssh/authorized_keys"`)
      : fence(shell, `ssh-copy-id -i ${key}.pub ${host}`),
    `${win ? "Windows has no ssh-copy-id; this line does what it does. " : ""}It asks for your password on ${host} one last time and adds the key to ` +
      "`~/.ssh/authorized_keys` there. The first login also asks whether to trust the server's host key: answer yes (agentduo cannot answer that " +
      `question for you). A key of another name (id_rsa, say): its .pub file in the command. A server that takes no password: ask its admin to add ` +
      `the line of \`${key}.pub\` for you.`,
    "### 4. Have the passphrase remembered (skip it for a key without one)",
  );
  if (system === "macos") {
    steps.push(
      fence(shell, `ssh-add --apple-use-keychain ${key}`),
      "So it holds after a restart too, put these lines at the top of `~/.ssh/config` (`touch ~/.ssh/config && open -e ~/.ssh/config`):",
      fence("", "Host *", "  UseKeychain yes", "  AddKeysToAgent yes", `  IdentityFile ${key}`),
    );
  } else if (win) {
    steps.push(
      "In PowerShell **as administrator**, once (the agent then starts with Windows):",
      fence(shell, "Get-Service ssh-agent | Set-Service -StartupType Automatic", "Start-Service ssh-agent"),
      "Then, in a normal PowerShell (Windows keeps the key in its agent across restarts):",
      fence(shell, `ssh-add ${key}`),
    );
  } else {
    steps.push(
      fence(shell, `ssh-add ${key}`),
      "Desktops (GNOME, KDE) run an agent that keeps it for the session. In a terminal without one (`Could not open a connection to your " +
        "authentication agent`), start one first, in the shell you then start agentduo from:",
      fence(shell, 'eval "$(ssh-agent -s)"', `ssh-add ${key}`),
    );
  }
  steps.push(
    "### 5. A short name for the server (optional)",
    `${address ? `Instead of ${host}, a name of your own: put` : `agentduo uses ${host} as you wrote it: a Host of your SSH config, or the server's address. A Host is`} ` +
      `these lines in ${win ? "`$env:USERPROFILE\\.ssh\\config` (`notepad $env:USERPROFILE\\.ssh\\config`; save it without an extension)" : "`~/.ssh/config`"}:`,
    fence("", `Host ${short}`, `  HostName ${address ?? "<the server's address>"}`, `  User ${user ?? "<your user name there>"}`, "  Port 22",
      `  IdentityFile ${win ? "~/.ssh/id_ed25519" : key}`),
    address ? `Then write \`${short}\` in your answer below (host:folder), and agentduo uses it.` : "",
    "### 6. Check it the way agentduo will",
    fence(shell, `ssh -o BatchMode=yes ${host} "command -v ${copier} timeout"`),
    "Two paths printed, and no question asked: the key works. Otherwise:",
    [
      "- `Permission denied (publickey…)`: the key is not on the server (step 3), or its passphrase is not remembered (step 4).",
      `- \`Host key verification failed\`: log in once with \`ssh ${host}\` and answer yes.`,
      "- `Could not resolve hostname`: the name is unknown here; use user@address, or a Host (step 5).",
      "- `Connection timed out` or `refused`: the server does not answer there: its address, a VPN, or `Port` (step 5).",
      `- One path, or none: install what is missing on the server: \`sudo apt install ${copier} coreutils\` (Debian, Ubuntu), ` +
        `\`sudo dnf install ${copier} coreutils\` (Fedora, RHEL), or ask its admin. The server must run Linux or another Unix: agentduo runs sh there.`,
    ].join("\n"),
    system === "macos" ? "This Mac has rsync already, which agentduo uses here too."
      : win ? "On this PC agentduo uses Windows' own ssh and tar: nothing else to install here."
        : "agentduo uses rsync on this machine too: `sudo apt install rsync` (or `sudo dnf install rsync`) if `rsync --version` finds none.",
    "Then answer **Done, check it** below.",
  );
  return steps.filter(Boolean).join("\n\n");
}

const one = (questionId: string, optionId: string): ClarificationAnswer => ({ questionId, optionIds: [optionId], otherText: null });
const offers = (q: ClarificationQuestion | undefined, id: string): boolean => !!q?.options.some((o) => o.id === id);

/**
 * The autopilot's answer to what the run waits on (`w`, asked as `request`): the answers, "dismiss" (the advisor's
 * questions: the autopilot answers none), or null when it is the user's to answer (a gate to phase 2, the form, the SSH
 * key question, the outputs of a batch the user took to run elsewhere), and while it waits for its server.
 */
export function autopilotAnswers(s: ResearchState, w: ResearchWaiting, request: ClarificationRequest): ClarificationAnswer[] | "dismiss" | null {
  const ap = s.autopilot;
  // Waiting for its server (the SSH key question is always yours), it answers nothing.
  if (!ap?.on || ap.held || awaitsServer(s)) return null;
  const q = request.questions;
  const first = q[0];
  switch (w.kind) {
    case "questions":
      return "dismiss";
    case "run_setup": case "paper_setup":
      return offers(first, "approve") ? [one(first!.id, "approve")] : null;
    case "batch": {
      const ids = (w.subject ?? "").split(",");
      const evalCheck = s.batches.some((b) => ids.includes(b.id) && b.kind === "eval");
      const place = evalCheck || ap.place === "local" ? "local" : "remote";
      return offers(first, place) ? [one(first!.id, place)] : null;
    }
    case "contracts": {
      const ids = (w.subject ?? "").split(",");
      // Versions until the checks agree (bounded by research/rounds.ts); a contract that already had them is left as it is.
      const again = s.experiments.some((e) => ids.includes(e.idea) && e.allowed !== UNTIL_AGREED);
      const rounds = q.find((x) => x.id === "rounds");
      const which = q.find((x) => x.id === "which");
      if (!rounds) return null;
      const answers = [one(rounds.id, again ? "until_agreed" : "leave")];
      if (which) {
        const picked = which.options.filter((o) => s.experiments.some((e) => e.idea === o.id && e.allowed !== UNTIL_AGREED)).map((o) => o.id);
        answers.push({ questionId: which.id, optionIds: picked.length ? picked : [which.options[0]!.id], otherText: null });
      }
      return answers;
    }
    case "develop": {
      // The dev target met: Confirm. Stalled: a change of direction the first time, then Confirm (Stop with nothing to confirm).
      const e = s.experiments.find((x) => x.idea === w.subject);
      if (!e?.devDue || !first) return null;
      const confirm = first.options.find((o) => o.id === "confirm");
      if (e.devDue.why === "target") return confirm ? [one(first.id, confirm.id)] : null;
      if (!(e.directions ?? 0)) return [one(first.id, "direction")];
      return [one(first.id, confirm ? confirm.id : "stop")];
    }
    case "fixes": {
      // Rounds until the critic agrees (bounded by research/rounds.ts); an experiment that already had them is left without a verdict.
      const ids = (w.subject ?? "").split(",");
      // A confirmation's fix changes its code after its test results were seen (a deviation): only the user grants it.
      if (s.experiments.some((e) => ids.includes(e.idea) && e.fixStopped === "confirm")) return null;
      const again = s.experiments.some((e) => ids.includes(e.idea) && e.fixAllowed !== UNTIL_AGREED);
      const rounds = q.find((x) => x.id === "rounds");
      const which = q.find((x) => x.id === "which");
      if (!rounds) return null;
      const answers = [one(rounds.id, again ? "until_agreed" : "leave")];
      if (which) {
        const picked = which.options.filter((o) => s.experiments.some((e) => e.idea === o.id && e.fixAllowed !== UNTIL_AGREED)).map((o) => o.id);
        answers.push({ questionId: which.id, optionIds: picked.length ? picked : [which.options[0]!.id], otherText: null });
      }
      return answers;
    }
    case "revision":
      // Approve all, when you let it (an older autopilot, or "I will approve", leaves the plan to you); never a page of the choice.
      return ap.revisions === OWNER_AUTOPILOT && first?.id === "decision" && offers(first, "all") ? [one(first.id, "all")] : null;
    case "correction":
      // Correcting an experiment's code after its test results were seen is a deviation: only the user allows it.
      return null;
    case "gate": {
      // To the paper with every experiment that has a verdict; the gate to phase 2 is where the user turned it on.
      if (w.subject !== "3" || !first) return null;
      const ideas = first.options.filter((o) => o.id !== "stop").map((o) => o.id);
      return ideas.length ? [{ questionId: first.id, optionIds: ideas, otherText: null }] : null;
    }
    default:
      return null;
  }
}
