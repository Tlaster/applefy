import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { applefy, type ApplefyOptions } from "./core/index.ts";

export interface ClaudeStatusLinePayload {
  cwd?: string;
  session_id?: string;
  session_name?: string;
  model?: {
    id?: string;
    display_name?: string;
  };
  workspace?: {
    current_dir?: string;
    project_dir?: string;
    git_worktree?: string;
  };
  cost?: {
    total_cost_usd?: number | null;
    total_duration_ms?: number | null;
  };
  context_window?: {
    used_percentage?: number | null;
    total_input_tokens?: number | null;
    context_window_size?: number | null;
  };
  fast_mode?: boolean;
  effort?: {
    level?: string;
  };
  worktree?: {
    name?: string;
    branch?: string;
  };
}

export interface ClaudeStatusLineFormatOptions extends ApplefyOptions {
  /** Only output the Apple-fied model name without context bar, directory, or cost */
  modelOnly?: boolean;
  /** Disable ANSI color codes */
  noColor?: boolean;
}

const ANSI = {
  reset: "\x1b[0m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  dim: "\x1b[2m",
};

/**
 * Format a Claude Code `statusLine` stdin JSON payload with an iPhone-styled model name.
 */
export function formatClaudeStatusLine(
  payload: ClaudeStatusLinePayload,
  options: ClaudeStatusLineFormatOptions = {},
): string {
  const modelName = applefy(
    {
      id: payload.model?.id,
      name: payload.model?.display_name,
      provider: "anthropic",
    },
    options,
  ) || "Claude";

  if (options.modelOnly) {
    return modelName;
  }

  const useColor =
    options.noColor !== true && process.env.NO_COLOR === undefined;
  const c = (code: string, text: string) =>
    useColor ? `${code}${text}${ANSI.reset}` : text;

  const badgeExtras: string[] = [];
  if (payload.effort?.level) badgeExtras.push(payload.effort.level);
  if (payload.fast_mode) badgeExtras.push("fast");
  const modelLabel =
    badgeExtras.length > 0
      ? `${modelName} · ${badgeExtras.join(" · ")}`
      : modelName;

  const segments: string[] = [c(ANSI.cyan, `[${modelLabel}]`)];

  // Context window progress bar
  const rawPct = payload.context_window?.used_percentage;
  if (typeof rawPct === "number" && Number.isFinite(rawPct)) {
    const pct = Math.max(0, Math.min(100, Math.floor(rawPct)));
    const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
    const bar = "▓".repeat(filled) + "░".repeat(10 - filled);
    const barColor =
      pct >= 90 ? ANSI.red : pct >= 70 ? ANSI.yellow : ANSI.green;
    segments.push(`${c(barColor, bar)} ${pct}%`);
  }

  // Workspace folder & worktree
  const dirPath = payload.workspace?.current_dir ?? payload.cwd;
  if (dirPath) {
    const folder = basename(dirPath);
    const wt = payload.worktree?.branch ?? payload.workspace?.git_worktree;
    segments.push(wt ? `📁 ${folder} (${wt})` : `📁 ${folder}`);
  }

  // Session cost
  const cost = payload.cost?.total_cost_usd;
  if (typeof cost === "number" && cost > 0) {
    segments.push(c(ANSI.dim, `$${cost.toFixed(2)}`));
  }

  return segments.join(" | ");
}

export function resolveClaudeConfigDir(explicitDir?: string): string {
  const raw = explicitDir ?? process.env.CLAUDE_CONFIG_DIR;
  if (raw && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed === "~") return homedir();
    if (trimmed.startsWith("~/")) return join(homedir(), trimmed.slice(2));
    return trimmed;
  }
  return join(homedir(), ".claude");
}

/**
 * Install `applefy` as the Claude Code `statusLine` command in `~/.claude/settings.json`,
 * backing up any previously configured `statusLine` for clean uninstallation.
 */
export function installClaudeStatusLine(params: {
  claudeDir?: string;
  command?: string;
  style?: ApplefyOptions["style"];
  showOriginal?: boolean;
} = {}): { settingsPath: string; command: string } {
  const dir = resolveClaudeConfigDir(params.claudeDir);
  const settingsPath = join(dir, "settings.json");
  const backupPath = join(dir, ".applefy-prev-statusline.json");

  let settings: Record<string, unknown> = {};
  if (existsSync(settingsPath)) {
    settings = JSON.parse(readFileSync(settingsPath, "utf8")) as Record<
      string,
      unknown
    >;
  }

  const flags: string[] = [];
  if (params.style && params.style !== "modern") {
    flags.push(`--style ${params.style}`);
  }
  if (params.showOriginal) {
    flags.push("--show-original");
  }
  const suffix = flags.length > 0 ? ` ${flags.join(" ")}` : "";
  const command = params.command ?? `npx -y applefy claude statusline${suffix}`;

  const existingStatusLine = settings.statusLine as
    | Record<string, unknown>
    | undefined;
  const isAlreadyApplefy =
    existingStatusLine &&
    typeof existingStatusLine.command === "string" &&
    existingStatusLine.command.includes("applefy");

  if (existingStatusLine && !isAlreadyApplefy) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      backupPath,
      JSON.stringify({ statusLine: existingStatusLine }, null, 2) + "\n",
      "utf8",
    );
  }

  settings.statusLine = {
    type: "command",
    command,
  };

  mkdirSync(dirname(settingsPath), { recursive: true });
  writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + "\n", "utf8");

  return { settingsPath, command };
}

/**
 * Remove `applefy` from `~/.claude/settings.json` and restore any backed-up previous `statusLine`.
 */
export function uninstallClaudeStatusLine(params: {
  claudeDir?: string;
} = {}): { settingsPath: string; restoredPrevious: boolean; changed: boolean } {
  const dir = resolveClaudeConfigDir(params.claudeDir);
  const settingsPath = join(dir, "settings.json");
  const backupPath = join(dir, ".applefy-prev-statusline.json");

  if (!existsSync(settingsPath)) {
    return { settingsPath, restoredPrevious: false, changed: false };
  }

  const settings = JSON.parse(readFileSync(settingsPath, "utf8")) as Record<
    string,
    unknown
  >;
  let restoredPrevious = false;
  let changed = false;

  if (existsSync(backupPath)) {
    try {
      const backup = JSON.parse(readFileSync(backupPath, "utf8")) as {
        statusLine?: unknown;
      };
      if (backup.statusLine) {
        settings.statusLine = backup.statusLine;
        restoredPrevious = true;
        changed = true;
      }
    } catch {
      // Ignore invalid backup
    }
    rmSync(backupPath, { force: true });
  }

  if (!restoredPrevious && settings.statusLine) {
    const sl = settings.statusLine as Record<string, unknown>;
    if (typeof sl.command === "string" && sl.command.includes("applefy")) {
      delete settings.statusLine;
      changed = true;
    }
  }

  if (changed) {
    writeFileSync(
      settingsPath,
      JSON.stringify(settings, null, 2) + "\n",
      "utf8",
    );
  }

  return { settingsPath, restoredPrevious, changed };
}
