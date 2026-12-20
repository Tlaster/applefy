import type { Plugin as OpenCodeV2PluginNamespace } from "@opencode/plugin";
import type {
  Hooks as OpenCodeV1Hooks,
  Plugin as OpenCodeV1Plugin,
  PluginInput as OpenCodeV1Input,
  PluginOptions as OpenCodeV1Options,
} from "@opencode-ai/plugin";
import {
  applefyModel,
  parseApplefyOptions,
  type ApplefyOptions,
} from "./core/index.ts";

type OpenCodeV2Definition = Parameters<typeof OpenCodeV2PluginNamespace.define>[0];
export type OpenCodeV2Context = Parameters<OpenCodeV2Definition["setup"]>[0];

/**
 * Common built-in provider -> model IDs seeded for OpenCode v1 `config` hook
 * (OpenCode v2 does not need a static list because `ctx.model.transform` inspects all live models dynamically).
 */
const V1_KNOWN_PROVIDER_MODELS: Record<string, readonly string[]> = {
  google: [
    "gemini-4-carbon",
    "gemini-4-neon",
    "gemini-4-argon",
    "gemini-helium",
    "gemini-4-hydrogen",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.1-pro-preview",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
  ],
  openai: [
    "gpt-6.3-astra",
    "gpt-6.2-astra",
    "gpt-6.2-sol",
    "gpt-6.1-sol",
    "gpt-6.1-terra",
    "gpt-6-astra",
    "gpt-6-sol",
    "gpt-6-luna",
    "gpt-5.6-sol",
    "gpt-5.6-terra",
    "gpt-5.6-luna",
    "gpt-5.5-pro",
    "gpt-5.5",
    "gpt-5.4-pro",
    "gpt-5.4",
    "gpt-5.4-mini",
    "gpt-5.4-nano",
    "gpt-5.2-pro",
    "gpt-5.2",
    "gpt-5.1",
    "gpt-5-pro",
    "gpt-5",
    "gpt-5-mini",
    "gpt-5-nano",
    "gpt-4.1",
    "gpt-4.1-mini",
    "gpt-4o",
    "gpt-4o-mini",
  ],
  anthropic: [
    "claude-fable-5-2",
    "claude-fable-5-1",
    "claude-fable-5",
    "claude-opus-5-5",
    "claude-opus-5",
    "claude-opus-4-8",
    "claude-opus-4-7",
    "claude-opus-4-6",
    "claude-opus-4-5",
    "claude-sonnet-5-5",
    "claude-sonnet-5",
    "claude-sonnet-4-6",
    "claude-haiku-5-5",
    "claude-haiku-4-5",
  ],
  deepseek: ["deepseek-v4-pro", "deepseek-v4.1-flash", "deepseek-flash"],
};

function mergeOptions(
  defaults: ApplefyOptions | undefined,
  runtime: unknown,
): ApplefyOptions {
  const parsed = parseApplefyOptions(runtime);
  if (!defaults) return parsed;
  return {
    ...defaults,
    ...parsed,
    overrides: {
      ...defaults.overrides,
      ...parsed.overrides,
    },
    customRules: [
      ...(parsed.customRules ?? []),
      ...(defaults.customRules ?? []),
    ],
  };
}

/**
 * Apply iPhone naming transforms to an OpenCode v2 plugin context via `ctx.model.transform`.
 * Runs after all provider transforms so both built-in and dynamically discovered models are renamed in-place.
 */
export async function setupOpenCodeV2(
  ctx: OpenCodeV2Context,
  defaultOptions?: ApplefyOptions,
): Promise<void> {
  const options = mergeOptions(defaultOptions, ctx.options);

  await ctx.model.transform((editor) => {
    for (const model of editor.list()) {
      const renamed = applefyModel(
        {
          id: String(model.id),
          name: model.name,
          provider: String(model.providerID),
        },
        options,
      );
      if (renamed) {
        editor.update(model.providerID, model.id, (draft) => {
          draft.name = renamed;
        });
      }
    }
  });
}

/**
 * Mutate an OpenCode v1 `Config` object in-place to apply iPhone display names.
 */
export function applyOpenCodeV1Config(
  config: Record<string, unknown>,
  options: ApplefyOptions = {},
): void {
  const rawProviders =
    (config.provider as Record<string, Record<string, unknown>> | undefined) ??
    {};
  config.provider = rawProviders;

  // 1. Rename any explicitly configured models across all providers
  for (const [providerId, providerEntry] of Object.entries(rawProviders)) {
    if (!providerEntry || typeof providerEntry !== "object") continue;
    const models = providerEntry.models as
      | Record<string, Record<string, unknown>>
      | undefined;
    if (!models || typeof models !== "object") continue;

    for (const [modelId, modelConfig] of Object.entries(models)) {
      if (!modelConfig || typeof modelConfig !== "object") continue;
      const currentName =
        typeof modelConfig.name === "string" ? modelConfig.name : undefined;
      const renamed = applefyModel(
        { id: modelId, name: currentName, provider: providerId },
        options,
      );
      if (renamed) {
        modelConfig.name = renamed;
      }
    }
  }

  // 2. Seed lightweight `{ name }` overrides for standard built-in catalog models
  for (const [providerId, modelIds] of Object.entries(
    V1_KNOWN_PROVIDER_MODELS,
  )) {
    const providerEntry = rawProviders[providerId] ?? {};
    const models =
      (providerEntry.models as
        | Record<string, Record<string, unknown>>
        | undefined) ?? {};

    let touched = false;
    for (const modelId of modelIds) {
      const existing = models[modelId];
      if (existing && typeof existing.name === "string") continue;
      const renamed = applefyModel(
        { id: modelId, provider: providerId },
        options,
      );
      if (renamed) {
        models[modelId] = { ...(existing ?? {}), name: renamed };
        touched = true;
      }
    }

    if (touched) {
      providerEntry.models = models;
      rawProviders[providerId] = providerEntry;
    }
  }
}

/**
 * Legacy OpenCode v1 functional plugin export (`Plugin` signature from `@opencode-ai/plugin`).
 */
export const ApplefyOpenCodeV1Plugin: OpenCodeV1Plugin = async (
  _input: OpenCodeV1Input,
  rawOptions?: OpenCodeV1Options,
): Promise<OpenCodeV1Hooks> => {
  const options = parseApplefyOptions(rawOptions);
  return {
    async config(cfg) {
      applyOpenCodeV1Config(cfg as unknown as Record<string, unknown>, options);
    },
  };
};

export interface DualOpenCodePlugin extends OpenCodeV2Definition {
  server: OpenCodeV1Plugin;
}

/**
 * Create a unified OpenCode plugin object compatible with BOTH OpenCode v2 (`setup(ctx)`)
 * and OpenCode v1 (`server(input, options)`).
 */
export function createOpenCodePlugin(
  defaultOptions?: ApplefyOptions,
): DualOpenCodePlugin {
  return {
    id: "applefy",
    async setup(ctx) {
      await setupOpenCodeV2(ctx, defaultOptions);
    },
    async server(_input, rawOptions) {
      const options = mergeOptions(defaultOptions, rawOptions);
      return {
        async config(cfg) {
          applyOpenCodeV1Config(
            cfg as unknown as Record<string, unknown>,
            options,
          );
        },
      };
    },
  };
}

const applefyOpenCodePlugin: DualOpenCodePlugin = createOpenCodePlugin();
export default applefyOpenCodePlugin;
