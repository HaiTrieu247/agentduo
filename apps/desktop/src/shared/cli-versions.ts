// A CLI's version as its `--version` prints it ("2.1.318 (Claude Code)", "codex-cli 0.167.2") against the latest one
// npm has. No Node: the renderer draws the card's "Latest" line with it.

/** The first x.y.z (with its pre-release, if any) in what a CLI printed; null when there is none. */
export function versionIn(text: string | null): string | null {
  return text ? (/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/.exec(text)?.[0] ?? null) : null;
}

/** Below 0 when `a` is older than `b`, 0 when the same, above 0 when newer; a pre-release comes before its release. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core = "", pre = ""] = v.split("-", 2);
    return { nums: core.split(".").map((n) => Number(n) || 0), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

/** Whether npm's latest is newer than what the CLI printed; null when either is unknown. */
export function updateAvailable(installed: string | null, latest: string | null): boolean | null {
  const v = versionIn(installed);
  return v && latest ? compareVersions(latest, v) > 0 : null;
}
