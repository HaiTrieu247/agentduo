import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataRoot } from "../paths.js";

/**
 * What a CLI last reported as the running total of a session agentduo keeps, one file per session under the data root
 * (`<folder>/<session id>`). Both CLIs report a continued session's total, every earlier turn included, so a continued
 * call's own share is that total less the one the session's previous call reported:
 *  - Codex: the tokens of `turn.completed` after `codex exec resume` (codex-cli 0.167), in `codex-threads/`;
 *  - Claude Code: the result's `total_cost_usd` after `--resume` (2.1.318), in `claude-sessions/`.
 * A session with no total here (one from before agentduo kept them, or with no data root) counts whole, as before. Reads
 * and writes never throw: a total that cannot be kept only makes the session's next call count whole.
 */
export class SessionTotals {
  /** Under the data root of `env`; with none, nothing is kept. */
  static inDataRoot(folder: string, env: NodeJS.ProcessEnv = process.env): SessionTotals {
    const root = dataRoot(env);
    return new SessionTotals(root ? join(root, folder) : null);
  }

  constructor(private readonly dir: string | null) {}

  get(sessionId: string): number | undefined {
    const file = this.file(sessionId);
    if (!file) return undefined;
    try {
      const total = Number(readFileSync(file, "utf8").trim());
      return Number.isFinite(total) && total >= 0 ? total : undefined;
    } catch {
      return undefined;
    }
  }

  set(sessionId: string, total: number): void {
    const file = this.file(sessionId);
    if (!file) return;
    try {
      mkdirSync(this.dir!, { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, `${total}\n`);
      renameSync(tmp, file);
    } catch {
      // See the class: the session's next call counts whole.
    }
  }

  /** A session id is the CLI's (a UUID): anything else names no file. */
  private file(sessionId: string): string | null {
    return this.dir && /^[A-Za-z0-9_-]{1,128}$/.test(sessionId) ? join(this.dir, sessionId) : null;
  }
}
