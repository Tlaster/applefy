#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  applefy,
  matchAndApplefy,
  type AppleStyle,
  type ApplefyOptions,
} from "./core/index.ts";
import {
  formatClaudeStatusLine,
  installClaudeStatusLine,
  uninstallClaudeStatusLine,
  type ClaudeStatusLinePayload,
} from "./claude.ts";
import {
  loadPiApplefyState,
  resetPiModelsJson,
  syncPiModelsJson,
  type PiCatalogModel,
} from "./pi.ts";
import { startApplefyProxy } from "./proxy.ts";

interface ParsedCliArgs {
  positionals: string[];
  style?: AppleStyle;
  showOriginal?: boolean;
  noExtended?: boolean;
  json: boolean;
  help: boolean;
  modelOnly: boolean;
  noColor: boolean;
  port?: number;
  host?: string;
  target?: string;
  modelsMode?: "replace" | "alias";
  agentDir?: string;
  claudeDir?: string;
  command?: string;
}

function parseCliArgs(argv: string[]): ParsedCliArgs {
  const out: ParsedCliArgs = {
    positionals: [],
    json: false,
    help: false,
    modelOnly: false,
    noColor: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") {
      out.help = true;
    } else if (arg === "--json") {
      out.json = true;
    } else if (arg === "--show-original" || arg === "-o") {
      out.showOriginal = true;
    } else if (arg === "--no-extended") {
      out.noExtended = true;
    } else if (arg === "--model-only") {
      out.modelOnly = true;
    } else if (arg === "--no-color") {
      out.noColor = true;
    } else if (arg === "--style" || arg === "-s") {
      const val = argv[++i];
      if (val === "modern" || val === "ultra" || val === "air-mini") {
        out.style = val;
      } else {
        throw new Error(`Invalid --style "${val}". Expected: modern | ultra | air-mini`);
      }
    } else if (arg.startsWith("--style=")) {
      const val = arg.slice("--style=".length);
      if (val === "modern" || val === "ultra" || val === "air-mini") {
        out.style = val;
      } else {
        throw new Error(`Invalid --style "${val}". Expected: modern | ultra | air-mini`);
      }
    } else if (arg === "--port" || arg === "-p") {
      out.port = Number(argv[++i]);
    } else if (arg.startsWith("--port=")) {
      out.port = Number(arg.slice("--port=".length));
    } else if (arg === "--host") {
      out.host = argv[++i];
    } else if (arg.startsWith("--host=")) {
      out.host = arg.slice("--host=".length);
    } else if (arg === "--target" || arg === "-t") {
      out.target = argv[++i];
    } else if (arg.startsWith("--target=")) {
      out.target = arg.slice("--target=".length);
    } else if (arg === "--models-mode") {
      const val = argv[++i];
      if (val === "replace" || val === "alias") out.modelsMode = val;
    } else if (arg === "--agent-dir") {
      out.agentDir = argv[++i];
    } else if (arg === "--claude-dir") {
      out.claudeDir = argv[++i];
    } else if (arg === "--command") {
      out.command = argv[++i];
    } else {
      out.positionals.push(arg);
    }
  }

  return out;
}

function toApplefyOptions(args: ParsedCliArgs): ApplefyOptions {
  return {
    style: args.style ?? "modern",
    showOriginal: args.showOriginal === true,
    extendedVendors: !args.noExtended,
  };
}

const SHOWCASE_MODELS: ReadonlyArray<{ family: string; id: string; name: string }> = [
  { family: "Gemini 4", id: "gemini-4-carbon", name: "Gemini 4 Carbon" },
  { family: "Gemini 4", id: "gemini-4-neon", name: "Gemini 4 Neon" },
  { family: "Gemini 4", id: "gemini-4-argon", name: "Gemini 4 Argon" },
  { family: "Gemini 4", id: "gemini-helium", name: "Gemini Helium" },
  { family: "Gemini 4", id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
  { family: "Gemini 3.5", id: "gemini-3.5-flash", name: "Gemini 3.5 Flash" },
  { family: "Gemini 3.5", id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite" },
  { family: "GPT 6.x", id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
  { family: "GPT 6.x", id: "gpt-6.2-sol", name: "GPT-6.2 Sol" },
  { family: "GPT 6.x", id: "gpt-6.1-terra", name: "GPT-6.1 Terra" },
  { family: "GPT 6.x", id: "gpt-6-luna", name: "GPT-6 Luna" },
  { family: "GPT 5.4", id: "gpt-5.4-pro", name: "GPT-5.4 Pro" },
  { family: "GPT 5.4", id: "gpt-5.4", name: "GPT-5.4" },
  { family: "GPT 5.4", id: "gpt-5.4-mini", name: "GPT-5.4 mini" },
  { family: "GPT 5.4", id: "gpt-5.4-nano", name: "GPT-5.4 nano" },
  { family: "GPT Image", id: "gpt-image-2.6-sunburst", name: "GPT-Image-2.6 Sunburst" },
  { family: "GPT Image", id: "gpt-image-2.6-flare", name: "GPT-Image-2.6 Flare" },
  { family: "Claude 5.x", id: "claude-fable-5-2", name: "Claude Fable 5.2" },
  { family: "Claude 5.x", id: "claude-opus-5-5", name: "Claude Opus 5.5" },
  { family: "Claude 5.x", id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
  { family: "Claude 5.x", id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
  { family: "Qwen", id: "qwen3.8-max", name: "Qwen3.8 Max" },
  { family: "Qwen", id: "qwen3.7-plus", name: "Qwen3.7 Plus" },
  { family: "Qwen", id: "qwen3.8-flash", name: "Qwen3.8 Flash" },
  { family: "DeepSeek", id: "deepseek-v4-pro", name: "DeepSeek V4 Pro" },
  { family: "DeepSeek", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash" },
  { family: "GLM", id: "glm-5.3", name: "GLM-5.3" },
  { family: "GLM", id: "glm-5.3-highspeed", name: "GLM-5.3 Highspeed" },
  { family: "GLM", id: "glm-5.3-flash", name: "GLM-5.3-Flash" },
];

function printHelp(): void {
  console.log(`applefy — Rename cryptic AI model codenames with clean iPhone rules

Usage:
  applefy <model...> [options]           Rename one or more model IDs / names
  applefy list [options]                 Show full iPhone naming showcase table
  applefy pi [sync|reset|status]         Sync or reset Pi Coding Agent models.json overrides
  applefy claude statusline [options]    Format Claude Code statusLine JSON from stdin
  applefy claude install [options]       Configure ~/.claude/settings.json statusLine
  applefy claude uninstall               Restore previous Claude Code statusLine
  applefy proxy [options]                Start local transparent model-renaming HTTP proxy

Options:
  -s, --style <modern|ultra|air-mini>    Apple tier preset (default: modern)
  -o, --show-original                    Append original codename, e.g. "Gemini 4 Pro Max (Carbon)"
      --no-extended                      Only rename Google, OpenAI, and Anthropic models
      --json                             Output structured JSON match metadata
      --model-only                       (claude statusline) Print only the Apple model name
      --no-color                         (claude statusline) Disable ANSI terminal colors
  -p, --port <port>                      (proxy) Local listen port (default: 11435)
      --host <host>                      (proxy) Local bind host (default: 127.0.0.1)
  -t, --target <url>                     (proxy) Upstream base URL (default: https://api.openai.com)
      --models-mode <replace|alias>      (proxy) Replace /v1/models IDs or add aliases (default: replace)
  -h, --help                             Show this help message
`);
}

async function tryLoadInstalledPiCatalog(): Promise<readonly PiCatalogModel[] | undefined> {
  try {
    const { getBuiltinModels, getBuiltinProviders } = await import(
      "@earendil-works/pi-ai/providers/all"
    );
    const out: PiCatalogModel[] = [];
    for (const provider of getBuiltinProviders()) {
      for (const info of getBuiltinModels(provider)) {
        out.push({ provider, id: info.id, name: info.name, type: "chat" });
      }
    }
    return out.length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const opts = toApplefyOptions(args);

  if (args.help || args.positionals.length === 0) {
    printHelp();
    return;
  }

  const cmd = args.positionals[0]!;

  if (cmd === "list") {
    const rows = SHOWCASE_MODELS.map((m) => {
      const match = matchAndApplefy({ id: m.id, name: m.name }, opts);
      return {
        original: m.name,
        id: m.id,
        appleName: match?.name ?? m.name,
        appleSlug: match?.slug ?? m.id,
      };
    });

    if (args.json) {
      console.log(JSON.stringify(rows, null, 2));
      return;
    }

    const col1 = Math.max(20, ...rows.map((r) => r.original.length));
    const col2 = Math.max(22, ...rows.map((r) => r.appleName.length));
    console.log(
      `${"Original Name".padEnd(col1)}  →  ${"Applefy Name".padEnd(col2)}  (${"Proxy / Virtual ID"})`,
    );
    console.log(`${"-".repeat(col1)}     ${"-".repeat(col2)}  ${"-".repeat(24)}`);
    for (const r of rows) {
      console.log(
        `${r.original.padEnd(col1)}  →  ${r.appleName.padEnd(col2)}  (${r.appleSlug})`,
      );
    }
    return;
  }

  if (cmd === "pi") {
    const sub = (args.positionals[1] ?? "sync").toLowerCase();
    if (sub === "status") {
      const state = loadPiApplefyState(args.agentDir);
      console.log(JSON.stringify(state, null, 2));
      return;
    }
    if (sub === "reset") {
      const res = resetPiModelsJson({ agentDir: args.agentDir });
      console.log(
        res.changed
          ? `Restored original Pi model names in ${res.modelsPath}`
          : `No applefy overrides found in ${res.modelsPath}`,
      );
      return;
    }
    if (sub === "sync") {
      const dynamicCatalog = await tryLoadInstalledPiCatalog();
      const res = syncPiModelsJson({
        agentDir: args.agentDir,
        catalog: dynamicCatalog,
        options: {
          style: args.style,
          showOriginal: args.showOriginal,
          extendedVendors: args.noExtended ? false : undefined,
        },
        persistEnabled: true,
      });
      console.log(
        `Synced ${res.renamedCount} Apple-fied model overrides across ${res.providersCount} providers in ${res.modelsPath}`,
      );
      return;
    }
    throw new Error(`Unknown 'applefy pi' subcommand "${sub}". Use: sync | reset | status`);
  }

  if (cmd === "claude") {
    const sub = (args.positionals[1] ?? "statusline").toLowerCase();
    if (sub === "statusline") {
      const stdinText = readFileSync(0, "utf8").trim();
      const payload: ClaudeStatusLinePayload = stdinText
        ? (JSON.parse(stdinText) as ClaudeStatusLinePayload)
        : {};
      const line = formatClaudeStatusLine(payload, {
        ...opts,
        modelOnly: args.modelOnly,
        noColor: args.noColor,
      });
      console.log(line);
      return;
    }
    if (sub === "install") {
      const res = installClaudeStatusLine({
        claudeDir: args.claudeDir,
        command: args.command,
        style: args.style,
        showOriginal: args.showOriginal,
      });
      console.log(`Installed applefy Claude Code statusLine in ${res.settingsPath}`);
      console.log(`Command: ${res.command}`);
      return;
    }
    if (sub === "uninstall" || sub === "reset") {
      const res = uninstallClaudeStatusLine({ claudeDir: args.claudeDir });
      console.log(
        res.restoredPrevious
          ? `Restored previous Claude Code statusLine in ${res.settingsPath}`
          : res.changed
            ? `Removed applefy statusLine from ${res.settingsPath}`
            : `No applefy statusLine found in ${res.settingsPath}`,
      );
      return;
    }
    throw new Error(
      `Unknown 'applefy claude' subcommand "${sub}". Use: statusline | install | uninstall`,
    );
  }

  if (cmd === "proxy") {
    const target =
      args.target ?? process.env.APPLEFY_TARGET ?? "https://api.openai.com";
    const running = await startApplefyProxy({
      ...opts,
      target,
      port: args.port ?? 11435,
      host: args.host ?? "127.0.0.1",
      modelsMode: args.modelsMode ?? "replace",
    });

    console.log(`🍎 applefy proxy listening at ${running.url} → ${running.target}`);
    console.log(`   Inspect live slug mappings: ${running.url}/_applefy/mappings`);
    console.log(`   Example Base URL for Codex / Cursor / SDKs: ${running.url}/v1`);
    console.log(`   Example model IDs: gpt-6.3-pro-max, gemini-4-pro-max, claude-5.5-pro`);

    const shutdown = () => {
      void running.close().finally(() => process.exit(0));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    return;
  }

  // Default: rename positional model argument(s)
  if (args.positionals.length === 1) {
    const targetModel = args.positionals[0]!;
    if (args.json) {
      const match = matchAndApplefy(targetModel, opts);
      console.log(JSON.stringify(match ?? { name: targetModel, changed: false }, null, 2));
    } else {
      console.log(applefy(targetModel, opts));
    }
    return;
  }

  // If user passed unquoted words like `applefy gemini 4 carbon`, treat as a single model phrase!
  const joined = args.positionals.join(" ");
  const joinedMatch = matchAndApplefy(joined, opts);
  if (joinedMatch) {
    if (args.json) {
      console.log(JSON.stringify(joinedMatch, null, 2));
    } else {
      console.log(joinedMatch.name);
    }
    return;
  }

  // Otherwise process each positional argument separately
  const results = args.positionals.map((item) =>
    args.json
      ? (matchAndApplefy(item, opts) ?? { input: item, name: item, changed: false })
      : applefy(item, opts),
  );
  if (args.json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) console.log(r);
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`applefy error: ${msg}`);
  process.exit(1);
});
