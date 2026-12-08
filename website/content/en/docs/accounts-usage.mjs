export default ({ c, kbd, link, code, p, ul, table, note, h3 }) => ({
  title: "Accounts and usage",
  description: "Which accounts Claude Code and Codex use, how much of each plan’s limits is used (/usage, Account & Usage), what each CLI’s calls used, and the usage summary after a run.",
  lead: p("AgentDuo uses your own Claude Code and Codex sign-ins. " + c("/usage") + " and the Account & Usage views show each agent’s account and how much of its plan’s limits it has used, read from the CLIs themselves, without a model call."),
  sections: [
    {
      id: "accounts",
      title: "Your accounts, not AgentDuo’s",
      html: `${ul([
  "AgentDuo includes no subscription and no API credit, and holds no credential. Each CLI signs in its own way: " + c("claude") + " then " + c("/login") + ", and " + c("codex login") + ".",
  "Every agent call counts against that CLI’s plan or API key, as if you had run the CLI yourself.",
  "The account and limit lookups ask the CLIs on your machine; AgentDuo sends the numbers nowhere else.",
])}
${p("Signing in and installing the CLIs: " + link("learn/prerequisites", "prerequisites") + ".")}`,
    },
    {
      id: "usage-command",
      title: "/usage",
      html: `${p("In the chat, " + c("/usage") + " opens a panel in place of the input, like Claude Code’s own " + c("/usage") + ":")}
${ul([
  "each agent’s account: its plan and email;",
  "how much of each plan’s limits it has used, with a bar per limit and when it resets;",
  "then Claude’s “What’s contributing to your limits usage?”.",
])}
${p("The panel opens at once and each agent’s part fills in as it answers, in about two seconds (each gets 15 seconds). If one fails, only its part says why. " + kbd("↑") + kbd("↓") + " scroll, " + kbd("r") + " looks again, and " + kbd("Esc") + " closes the panel and nothing else: an answer under way goes on. In VS Code, " + c("/usage") + " or <em>Usage</em> in the tab’s ⋯ menu opens the same panel above the composer.")}`,
    },
    {
      id: "sources",
      title: "Where the numbers come from",
      html: `${table({
  caption: "How each agent is asked",
  head: ["Agent", "Account", "Limits"],
  rows: [
    ["Claude Code", c("claude auth status") + " (JSON): the plan for a claude.ai login, otherwise how it signs in, and the email", c("claude -p /usage") + ", which prints Claude Code’s " + c("/usage") + " without a model call"],
    ["Codex", c("account/read"), c("account/rateLimits/read") + ", both asked of " + c("codex app-server") + " over JSON-RPC on stdio, as Codex’s IDE extension does, with your " + c("-c") + "/" + c("--enable") + "/" + c("--disable") + " overrides"],
  ],
})}
${note(p("Codex’s own " + c("/status") + " exists only in its terminal interface, and " + c('codex exec "/status"') + " would send the words to the model, so AgentDuo asks the app server instead."))}`,
    },
    {
      id: "by-cli",
      title: "What each CLI used",
      html: `${p("Your plans’ limits are one side. The other is what your work used, which AgentDuo counts from each call’s report and always tells apart by CLI, so a total never hides which one spent it:")}
${ul([
  "Each pipeline step and each answer in the chat shows its CLI’s tokens and cost: " + c("Claude 41k tok ($0.21)") + ", " + c("Codex 31k tok") + ".",
  "The terminal’s live view and the chat in VS Code and the desktop app keep a running total per CLI: " + c("Claude 700k tok ($1.20) · Codex 300k tok") + ".",
  c("duo status") + " and a run’s " + c("report.md") + " add a " + c("by CLI:") + " line, with each CLI’s calls.",
  "Codex reports no cost. Its calls are counted as unpriced, never as free, so a cost you see is Claude’s alone; bound Codex with tokens or calls. A " + link("faq#budget", "run’s budget") + " shows its cost as a lower bound.",
])}`,
    },
    {
      id: "usage-summary",
      title: "A usage summary when work ends",
      html: `${p("With " + c("display.usage_summary") + " on (it is off by default), the chat adds one line of what each CLI used when a piece of work is over:")}
${table({
  caption: "When the summary is shown and what it counts",
  head: ["When", "What the line counts"],
  rows: [
    ["A pipeline run finishes or stops", "The whole run: " + c("This run used: Claude 700k tok ($1.20), 14 calls · Codex 300k tok, 5 calls")],
    ["A " + c("/discuss") + " ends", "The discussion: " + c("This discussion used: …")],
    ["A " + link("docs/team", "team") + " or " + link("docs/research", "research") + " run stops (it is done, stopped, or waits for you)", "The stretch since it last stopped: " + c("This stretch used: …") + ", then " + c("The run so far: …") + " once an earlier stretch counted"],
  ],
})}
${code("display:\n  usage_summary: true", { lang: "yaml", label: "~/.config/agentduo/config.yaml" })}
${p("It applies from the next agent call, also to work that is going. In the desktop app it is the <em>Usage summary</em> switch under Settings → General → Token usage, saved for all projects. Off, the running totals by CLI still show.")}`,
    },
    {
      id: "desktop",
      title: "In the desktop app",
      html: `${h3("sidebar-box", "The sidebar’s Account & Usage box")}
${ul([
  "At the bottom of the sidebar, above Settings: each agent’s email and its limits, a percent and a thin meter each. The plan and when a limit resets are in tooltips.",
  "Click its title to fold it; it stays folded.",
  "It looks the numbers up when the app starts and when you switch project (unless they are a minute old), every 5 minutes while the window shows, after each turn an agent finishes, and on its refresh button. Folded, it looks nothing up.",
])}
${h3("settings-cards", "Settings → Claude & Codex")}
${ul([
  "A card per CLI: the email it signs in with, its plan, path and version, and its limits with a meter each and when they reset.",
  "An API key or a cloud provider shows as <em>API</em> instead of an email.",
  "The limits are looked up when the page opens (unless a minute old), every 5 minutes while it shows, and on <em>Recheck</em>.",
])}
${p("A meter turns amber (the warning colour) from 70% and red (the error colour) from 90%. The VS Code extension’s meters use the same thresholds.")}`,
    },
    {
      id: "vscode",
      title: "In VS Code",
      html: `${p("The AgentDuo view in the Activity Bar has an <strong>Account & Usage</strong> view above the conversations: both accounts (plan and email) and a meter per limit with when it resets.")}
${ul([
  "It looks them up when it shows (again once they are a minute old), on <strong>↻</strong>, every 5 minutes while it shows, and after an answer or a run in any tab, at most once a minute. A collapsed or hidden view looks nothing up.",
  "If one agent cannot say, only its part says why.",
  "<strong>View details</strong> opens the tab’s Usage panel, with Claude’s “What’s contributing to your limits usage?”.",
])}`,
    },
  ],
  related: ["learn/prerequisites", "docs/slash-commands", "docs/config-reference", "docs/data-diagnostics", "learn/vscode"],
});
