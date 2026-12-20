import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  applefy,
  applefyModel,
  type AppleStyle,
  type ApplefyOptions,
} from "./core/index.ts";

export interface PiCatalogModel {
  provider: string;
  id: string;
  name?: string;
  type?: "chat" | "image" | "classifier";
}

export interface PiApplefyState {
  enabled: boolean;
  style: AppleStyle;
  showOriginal: boolean;
  extendedVendors: boolean;
  /** provider -> overrideSection ("modelOverrides" | "imageModelOverrides") -> modelIds managed by applefy */
  managed: Record<
    string,
    {
      modelOverrides?: string[];
      imageModelOverrides?: string[];
      createdProvider?: boolean;
    }
  >;
}

const DEFAULT_STATE: PiApplefyState = {
  enabled: true,
  style: "modern",
  showOriginal: false,
  extendedVendors: true,
  managed: {},
};

/**
 * Fallback static model catalog used when `applefy pi sync` is run from CLI outside a live Pi process
 * and `@earendil-works/pi-ai` is not installed globally.
 */
export const FALLBACK_PI_CATALOG: readonly PiCatalogModel[] = [
  // Google & Google AI Ultra
  ...["google", "google-ai-ultra", "google-vertex"].flatMap((provider) => [
    { provider, id: "gemini-4-carbon", name: "Gemini 4 Carbon" },
    { provider, id: "gemini-4-neon", name: "Gemini 4 Neon" },
    { provider, id: "gemini-4-argon", name: "Gemini 4 Argon" },
    { provider, id: "gemini-helium", name: "Gemini Helium" },
    { provider, id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" },
    { provider, id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" },
    { provider, id: "gemini-3.7-flash", name: "Gemini 3.7 Flash" },
    { provider, id: "gemini-3.6-flash", name: "Gemini 3.6 Flash" },
    { provider, id: "gemini-3.5-flash", name: "Gemini 3.5 Flash" },
    { provider, id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite" },
    { provider, id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro Preview" },
    { provider, id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite" },
    { provider, id: "gemini-3-flash-preview", name: "Gemini 3 Flash Preview" },
    { provider, id: "gemini-2.5-pro", name: "Gemini 2.5 Pro" },
    { provider, id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },
    { provider, id: "gemini-2.5-flash-lite", name: "Gemini 2.5 Flash-Lite" },
  ]),
  // OpenAI & OpenAI Codex
  ...["openai", "openai-codex"].flatMap((provider) => [
    { provider, id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
    { provider, id: "gpt-6.2-astra", name: "GPT-6.2 Astra" },
    { provider, id: "gpt-6.2-sol", name: "GPT-6.2 Sol" },
    { provider, id: "gpt-6.1-sol", name: "GPT-6.1 Sol" },
    { provider, id: "gpt-6.1-terra", name: "GPT-6.1 Terra" },
    { provider, id: "gpt-6-astra", name: "GPT-6 Astra" },
    { provider, id: "gpt-6-sol", name: "GPT-6 Sol" },
    { provider, id: "gpt-6-luna", name: "GPT-6 Luna" },
    { provider, id: "gpt-5.6-sol", name: "GPT-5.6 Sol" },
    { provider, id: "gpt-5.6-terra", name: "GPT-5.6 Terra" },
    { provider, id: "gpt-5.6-luna", name: "GPT-5.6 Luna" },
  ]),
  { provider: "openai", id: "gpt-5.5-pro", name: "GPT-5.5 Pro" },
  { provider: "openai", id: "gpt-5.5", name: "GPT-5.5" },
  { provider: "openai", id: "gpt-5.4-pro", name: "GPT-5.4 Pro" },
  { provider: "openai", id: "gpt-5.4", name: "GPT-5.4" },
  { provider: "openai", id: "gpt-5.4-mini", name: "GPT-5.4 mini" },
  { provider: "openai", id: "gpt-5.4-nano", name: "GPT-5.4 nano" },
  { provider: "openai", id: "gpt-5.2-pro", name: "GPT-5.2 Pro" },
  { provider: "openai", id: "gpt-5.2", name: "GPT-5.2" },
  { provider: "openai", id: "gpt-5.1", name: "GPT-5.1" },
  { provider: "openai", id: "gpt-5-pro", name: "GPT-5 Pro" },
  { provider: "openai", id: "gpt-5", name: "GPT-5" },
  { provider: "openai", id: "gpt-5-mini", name: "GPT-5 Mini" },
  { provider: "openai", id: "gpt-5-nano", name: "GPT-5 Nano" },
  { provider: "openai", id: "gpt-4.1", name: "GPT-4.1" },
  { provider: "openai", id: "gpt-4.1-mini", name: "GPT-4.1 mini" },
  { provider: "openai", id: "gpt-4o", name: "GPT-4o" },
  { provider: "openai", id: "gpt-4o-mini", name: "GPT-4o mini" },
  { provider: "openai", id: "gpt-image-2.6-sunburst", name: "GPT-Image-2.6 Sunburst", type: "image" },
  { provider: "openai", id: "gpt-image-2.6-flare", name: "GPT-Image-2.6 Flare", type: "image" },
  { provider: "openai", id: "gpt-image-2.5-sunburst", name: "GPT-Image-2.5 Sunburst", type: "image" },
  { provider: "openai", id: "gpt-image-2.5-flare", name: "GPT-Image-2.5 Flare", type: "image" },
  // Anthropic
  { provider: "anthropic", id: "claude-fable-5-2", name: "Claude Fable 5.2" },
  { provider: "anthropic", id: "claude-fable-5-1", name: "Claude Fable 5.1" },
  { provider: "anthropic", id: "claude-fable-5", name: "Claude Fable 5" },
  { provider: "anthropic", id: "claude-opus-5-5", name: "Claude Opus 5.5" },
  { provider: "anthropic", id: "claude-opus-5", name: "Claude Opus 5" },
  { provider: "anthropic", id: "claude-opus-4-8", name: "Claude Opus 4.8" },
  { provider: "anthropic", id: "claude-opus-4-7", name: "Claude Opus 4.7" },
  { provider: "anthropic", id: "claude-opus-4-6", name: "Claude Opus 4.6" },
  { provider: "anthropic", id: "claude-opus-4-5", name: "Claude Opus 4.5 (latest)" },
  { provider: "anthropic", id: "claude-opus-4-5-20251101", name: "Claude Opus 4.5" },
  { provider: "anthropic", id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
  { provider: "anthropic", id: "claude-sonnet-5", name: "Claude Sonnet 5" },
  { provider: "anthropic", id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6" },
  { provider: "anthropic", id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
  { provider: "anthropic", id: "claude-haiku-4-5", name: "Claude Haiku 4.5 (latest)" },
  { provider: "anthropic", id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5" },
  // DeepSeek & Z.ai
  { provider: "deepseek", id: "deepseek-v4-pro", name: "DeepSeek V4 Pro" },
  { provider: "deepseek", id: "deepseek-flash", name: "DeepSeek V4.1 Flash" },
  { provider: "zai", id: "glm-5.4", name: "GLM-5.4" },
  { provider: "zai", id: "glm-5.3", name: "GLM-5.3" },
  { provider: "zai", id: "glm-5.3-highspeed", name: "GLM-5.3 Highspeed" },
  { provider: "zai", id: "glm-5.3-flash", name: "GLM-5.3-Flash" },
  { provider: "zai", id: "glm-5-turbo", name: "GLM-5-Turbo" },
];

export function resolvePiAgentDir(explicitDir?: string): string {
  const raw = explicitDir ?? process.env.PI_CODING_AGENT_DIR;
  if (raw && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed === "~") return homedir();
    if (trimmed.startsWith("~/")) return join(homedir(), trimmed.slice(2));
    return trimmed;
  }
  return join(homedir(), ".pi", "agent");
}

/**
 * Strip BOM and `//` or `/* ... * /` comments for JSONC compatibility (matching Pi's `model-config.ts`).
 */
export function parseJsoncObject(text: string): Record<string, unknown> {
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  let out = "";
  let inString = false;
  let escaped = false;
  let i = 0;

  while (i < withoutBom.length) {
    const ch = withoutBom[i];
    const next = withoutBom[i + 1];

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      i++;
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      i++;
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < withoutBom.length && withoutBom[i] !== "\n") i++;
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (
        i < withoutBom.length &&
        !(withoutBom[i] === "*" && withoutBom[i + 1] === "/")
      ) {
        i++;
      }
      i += 2;
      continue;
    }

    out += ch;
    i++;
  }

  const trimmed = out.trim();
  if (!trimmed) return {};
  // Strip trailing commas before } or ]
  const normalized = trimmed.replace(/,\s*([}\]])/g, "$1");
  const parsed = JSON.parse(normalized) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("models.json root must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

export function loadPiApplefyState(agentDir?: string): PiApplefyState {
  const dir = resolvePiAgentDir(agentDir);
  const statePath = join(dir, ".applefy-state.json");
  let base: PiApplefyState = { ...DEFAULT_STATE, managed: {} };

  if (existsSync(statePath)) {
    try {
      const raw = JSON.parse(readFileSync(statePath, "utf8")) as Partial<PiApplefyState>;
      base = {
        enabled: typeof raw.enabled === "boolean" ? raw.enabled : true,
        style:
          raw.style === "modern" || raw.style === "ultra" || raw.style === "air-mini"
            ? raw.style
            : "modern",
        showOriginal: raw.showOriginal === true,
        extendedVendors: raw.extendedVendors !== false,
        managed: raw.managed && typeof raw.managed === "object" ? raw.managed : {},
      };
    } catch {
      // Ignore corrupted state file and start fresh
    }
  }

  // Allow environment variable overrides
  const envStyle = process.env.APPLEFY_STYLE;
  if (envStyle === "modern" || envStyle === "ultra" || envStyle === "air-mini") {
    base.style = envStyle;
  }
  if (process.env.APPLEFY_SHOW_ORIGINAL === "1" || process.env.APPLEFY_SHOW_ORIGINAL === "true") {
    base.showOriginal = true;
  } else if (process.env.APPLEFY_SHOW_ORIGINAL === "0" || process.env.APPLEFY_SHOW_ORIGINAL === "false") {
    base.showOriginal = false;
  }

  return base;
}

export function savePiApplefyState(state: PiApplefyState, agentDir?: string): void {
  const dir = resolvePiAgentDir(agentDir);
  mkdirSync(dir, { recursive: true });
  const statePath = join(dir, ".applefy-state.json");
  writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n", "utf8");
}

function prunePreviouslyManagedOverrides(
  providersObj: Record<string, Record<string, unknown>>,
  prevManaged: PiApplefyState["managed"],
): boolean {
  let mutated = false;
  for (const [provider, record] of Object.entries(prevManaged)) {
    const provEntry = providersObj[provider];
    if (!provEntry || typeof provEntry !== "object") continue;

    for (const section of ["modelOverrides", "imageModelOverrides"] as const) {
      const ids = record[section];
      if (!ids || ids.length === 0) continue;
      const overridesMap = provEntry[section] as
        | Record<string, Record<string, unknown>>
        | undefined;
      if (!overridesMap || typeof overridesMap !== "object") continue;

      for (const id of ids) {
        const item = overridesMap[id];
        if (item && typeof item === "object" && "name" in item) {
          delete item.name;
          mutated = true;
          if (Object.keys(item).length === 0) {
            delete overridesMap[id];
          }
        }
      }
      if (Object.keys(overridesMap).length === 0) {
        delete provEntry[section];
      }
    }

    if (record.createdProvider && Object.keys(provEntry).length === 0) {
      delete providersObj[provider];
    }
  }
  return mutated;
}

export interface PiSyncResult {
  modelsPath: string;
  changed: boolean;
  renamedCount: number;
  providersCount: number;
}

/**
 * Non-destructively sync iPhone model display names into Pi's `models.json` `modelOverrides`
 * (and `imageModelOverrides`), preserving all user-configured endpoints, keys, and custom fields.
 */
export function syncPiModelsJson(params: {
  agentDir?: string;
  catalog?: readonly PiCatalogModel[];
  options?: ApplefyOptions;
  persistEnabled?: boolean;
}): PiSyncResult {
  const dir = resolvePiAgentDir(params.agentDir);
  const modelsPath = join(dir, "models.json");
  const prevState = loadPiApplefyState(dir);

  const effectiveOptions: ApplefyOptions = {
    style: params.options?.style ?? prevState.style,
    showOriginal: params.options?.showOriginal ?? prevState.showOriginal,
    extendedVendors: params.options?.extendedVendors ?? prevState.extendedVendors,
    overrides: params.options?.overrides,
    customRules: params.options?.customRules,
  };

  let root: Record<string, unknown> = {};
  let beforeJson = "";
  if (existsSync(modelsPath)) {
    const rawText = readFileSync(modelsPath, "utf8");
    root = parseJsoncObject(rawText);
    beforeJson = JSON.stringify(root);
  }

  if (!root.$schema && Object.keys(root).length === 0) {
    root.$schema = "https://pi.dev/schemas/models.schema.json";
  }

  const providersObj =
    (root.providers as Record<string, Record<string, unknown>> | undefined) ?? {};
  root.providers = providersObj;

  // Clean out previous applefy-owned `name` entries before applying fresh ones
  prunePreviouslyManagedOverrides(providersObj, prevState.managed);
  const userOwnedProviders = new Set(Object.keys(providersObj));

  const catalog = params.catalog ?? FALLBACK_PI_CATALOG;
  const newManaged: PiApplefyState["managed"] = {};
  let renamedCount = 0;
  const touchedProviders = new Set<string>();

  for (const model of catalog) {
    if (model.type === "classifier") continue;
    const appleName = applefyModel(
      { id: model.id, name: model.name, provider: model.provider },
      effectiveOptions,
    );
    if (!appleName) continue;

    const section =
      model.type === "image" ? "imageModelOverrides" : "modelOverrides";

    const provEntry = providersObj[model.provider] ?? {};
    const overridesMap =
      (provEntry[section] as Record<string, Record<string, unknown>> | undefined) ??
      {};
    const existingModelOverride = overridesMap[model.id];

    // Respect user-authored custom names that were NOT managed by applefy
    if (
      existingModelOverride &&
      typeof existingModelOverride.name === "string" &&
      existingModelOverride.name !== model.name &&
      existingModelOverride.name !== appleName
    ) {
      continue;
    }

    overridesMap[model.id] = {
      ...(existingModelOverride ?? {}),
      name: appleName,
    };
    provEntry[section] = overridesMap;
    providersObj[model.provider] = provEntry;

    const rec = newManaged[model.provider] ?? {
      createdProvider: !userOwnedProviders.has(model.provider),
    };
    const list = rec[section] ?? [];
    list.push(model.id);
    rec[section] = list;
    newManaged[model.provider] = rec;

    renamedCount++;
    touchedProviders.add(model.provider);
  }

  const afterJson = JSON.stringify(root);
  const changed = afterJson !== beforeJson;

  if (changed) {
    mkdirSync(dirname(modelsPath), { recursive: true });
    writeFileSync(modelsPath, JSON.stringify(root, null, 2) + "\n", "utf8");
  }

  savePiApplefyState(
    {
      enabled: params.persistEnabled ?? true,
      style: effectiveOptions.style ?? "modern",
      showOriginal: effectiveOptions.showOriginal === true,
      extendedVendors: effectiveOptions.extendedVendors !== false,
      managed: newManaged,
    },
    dir,
  );

  return {
    modelsPath,
    changed,
    renamedCount,
    providersCount: touchedProviders.size,
  };
}

/**
 * Remove all `applefy`-managed `name` overrides from Pi's `models.json` without touching user settings.
 */
export function resetPiModelsJson(params: {
  agentDir?: string;
  keepDisabledState?: boolean;
} = {}): { modelsPath: string; changed: boolean } {
  const dir = resolvePiAgentDir(params.agentDir);
  const modelsPath = join(dir, "models.json");
  const statePath = join(dir, ".applefy-state.json");
  const prevState = loadPiApplefyState(dir);

  let changed = false;
  if (existsSync(modelsPath)) {
    const root = parseJsoncObject(readFileSync(modelsPath, "utf8"));
    const beforeJson = JSON.stringify(root);
    const providersObj = root.providers as
      | Record<string, Record<string, unknown>>
      | undefined;

    if (providersObj && typeof providersObj === "object") {
      prunePreviouslyManagedOverrides(providersObj, prevState.managed);
    }

    const afterJson = JSON.stringify(root);
    if (afterJson !== beforeJson) {
      writeFileSync(modelsPath, JSON.stringify(root, null, 2) + "\n", "utf8");
      changed = true;
    }
  }

  if (params.keepDisabledState) {
    savePiApplefyState(
      {
        ...prevState,
        enabled: false,
        managed: {},
      },
      dir,
    );
  } else if (existsSync(statePath)) {
    rmSync(statePath, { force: true });
  }

  return { modelsPath, changed };
}

function collectLivePiCatalog(ctx: ExtensionContext): PiCatalogModel[] {
  const catalog: PiCatalogModel[] = [];
  for (const m of ctx.modelRegistry.getAll()) {
    catalog.push({
      provider: m.provider,
      id: m.id,
      name: m.name,
      type: "chat",
    });
  }
  try {
    const imageModels = ctx.modelRegistry.getModelsOfType("image");
    for (const m of imageModels) {
      catalog.push({
        provider: m.provider,
        id: m.id,
        name: m.name,
        type: "image",
      });
    }
  } catch {
    // Older Pi versions without getModelsOfType("image") safely fall back to chat models
  }
  return catalog;
}

/**
 * Pi Coding Agent extension entrypoint (`pi install git:github.com/Tlaster/applefy` or `npm:applefy`).
 */
export function applefyPiExtension(pi: ExtensionAPI): void {
  pi.on("session_start", async (event, ctx) => {
    if (event.reason !== "startup" && event.reason !== "reload") return;
    const state = loadPiApplefyState();
    if (!state.enabled) return;

    try {
      const catalog = collectLivePiCatalog(ctx);
      const res = syncPiModelsJson({
        catalog,
        options: {
          style: state.style,
          showOriginal: state.showOriginal,
          extendedVendors: state.extendedVendors,
        },
      });
      if (res.changed) {
        await ctx.modelRegistry.refresh();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      ctx.ui.notify(`applefy sync failed: ${msg}`, "warning");
    }
  });

  pi.registerCommand("applefy", {
    description:
      "Manage iPhone model names: /applefy [status | sync | reset | style <modern|ultra|air-mini> | original <on|off>]",
    handler: async (args, ctx) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      const sub = (tokens[0] ?? "status").toLowerCase();
      const state = loadPiApplefyState();

      if (sub === "status") {
        const current = ctx.model
          ? `${ctx.model.provider}/${ctx.model.id} → ${applefy(
              { id: ctx.model.id, name: ctx.model.name, provider: ctx.model.provider },
              state,
            )}`
          : "none";
        ctx.ui.notify(
          `applefy: ${state.enabled ? "enabled" : "disabled"} | style=${state.style} | showOriginal=${state.showOriginal} | current: ${current}`,
          "info",
        );
        return;
      }

      if (sub === "reset" || sub === "off" || sub === "disable") {
        const res = resetPiModelsJson({ keepDisabledState: true });
        if (res.changed) await ctx.modelRegistry.refresh();
        ctx.ui.notify(
          "applefy disabled and original Pi model names restored.",
          "info",
        );
        return;
      }

      if (sub === "sync" || sub === "on" || sub === "enable") {
        const res = syncPiModelsJson({
          catalog: collectLivePiCatalog(ctx),
          options: state,
          persistEnabled: true,
        });
        await ctx.modelRegistry.refresh();
        ctx.ui.notify(
          `applefy synced ${res.renamedCount} models across ${res.providersCount} providers (style=${state.style}).`,
          "info",
        );
        return;
      }

      if (sub === "style") {
        const target = tokens[1]?.toLowerCase();
        if (target !== "modern" && target !== "ultra" && target !== "air-mini") {
          ctx.ui.notify(
            "Usage: /applefy style <modern | ultra | air-mini>",
            "warning",
          );
          return;
        }
        const res = syncPiModelsJson({
          catalog: collectLivePiCatalog(ctx),
          options: { ...state, style: target },
          persistEnabled: true,
        });
        await ctx.modelRegistry.refresh();
        ctx.ui.notify(
          `applefy style switched to '${target}' (${res.renamedCount} models updated).`,
          "info",
        );
        return;
      }

      if (sub === "original") {
        const arg = tokens[1]?.toLowerCase();
        const nextShow =
          arg === "on" || arg === "true" || arg === "1"
            ? true
            : arg === "off" || arg === "false" || arg === "0"
              ? false
              : !state.showOriginal;
        const res = syncPiModelsJson({
          catalog: collectLivePiCatalog(ctx),
          options: { ...state, showOriginal: nextShow },
          persistEnabled: true,
        });
        await ctx.modelRegistry.refresh();
        ctx.ui.notify(
          `applefy showOriginal=${nextShow} (${res.renamedCount} models updated).`,
          "info",
        );
        return;
      }

      ctx.ui.notify(
        "Unknown subcommand. Use: /applefy [status | sync | reset | style <modern|ultra|air-mini> | original <on|off>]",
        "warning",
      );
    },
  });
}

export default applefyPiExtension;

