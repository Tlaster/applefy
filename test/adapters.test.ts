import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import applefyPlugin, {
  applefyPiExtension,
  createOpenCodePlugin,
  formatClaudeStatusLine,
  installClaudeStatusLine,
  resetPiModelsJson,
  syncPiModelsJson,
  uninstallClaudeStatusLine,
  type OpenCodeV2Context,
} from "../src/index.ts";

describe("OpenCode v2 & v1 plugin adapter", () => {
  it("transforms live models in-place via OpenCode v2 ctx.model.transform", async () => {
    const models = [
      { providerID: "google", id: "gemini-4-carbon", name: "Gemini 4 Carbon" },
      { providerID: "google", id: "gemini-4-neon", name: "Gemini 4 Neon" },
      { providerID: "openai", id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
      { providerID: "xai", id: "grok-4.7", name: "Grok 4.7" },
    ];

    const fakeCtx = {
      options: { showOriginal: false },
      model: {
        async transform(
          cb: (editor: {
            list: () => typeof models;
            update: (
              p: string,
              id: string,
              fn: (draft: { name: string }) => void,
            ) => void;
          }) => void,
        ) {
          cb({
            list: () => models,
            update: (p, id, fn) => {
              const found = models.find(
                (m) => m.providerID === p && m.id === id,
              );
              if (found) fn(found);
            },
          });
          return { async dispose() {} };
        },
      },
    } as unknown as OpenCodeV2Context;

    await applefyPlugin.setup(fakeCtx);

    assert.equal(models[0]?.name, "Gemini 4 Pro Max");
    assert.equal(models[1]?.name, "Gemini 4 Pro");
    assert.equal(models[2]?.name, "GPT 6.3 Pro Max");
    assert.equal(models[3]?.name, "Grok 4.7");
  });

  it("mutates OpenCode v1 config via server() config hook", async () => {
    const plugin = createOpenCodePlugin();
    const hooks = await plugin.server({} as never, { showOriginal: true });
    assert.ok(hooks.config);

    const cfg: Record<string, unknown> = {
      provider: {
        custom: {
          models: {
            "gpt-6.2-sol": { name: "GPT-6.2 Sol", limit: { context: 1050000 } },
          },
        },
      },
    };

    await hooks.config(cfg as never);

    const providers = cfg.provider as Record<
      string,
      { models: Record<string, { name: string; limit?: unknown }> }
    >;
    assert.equal(
      providers.custom?.models["gpt-6.2-sol"]?.name,
      "GPT 6.2 Pro (Sol)",
    );
    assert.deepEqual(providers.custom?.models["gpt-6.2-sol"]?.limit, {
      context: 1050000,
    });
    assert.equal(
      providers.google?.models["gemini-4-carbon"]?.name,
      "Gemini 4 Pro Max (Carbon)",
    );
  });
});

describe("Pi Coding Agent extension & models.json sync", () => {
  it("non-destructively merges and resets modelOverrides in JSONC models.json", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "applefy-pi-test-"));
    try {
      const modelsPath = join(tempDir, "models.json");
      // Seed JSONC file with comments, custom baseUrl, and a manual custom override
      writeFileSync(
        modelsPath,
        `{
  // User's custom gateway comment
  "providers": {
    "google": {
      "baseUrl": "https://my-proxy.example.com/google",
      "modelOverrides": {
        "gemini-4-argon": {
          "name": "My Custom Argon",
          "contextWindow": 500000
        }
      }
    }
  }
}\n`,
        "utf8",
      );

      const syncRes = syncPiModelsJson({
        agentDir: tempDir,
        catalog: [
          { provider: "google", id: "gemini-4-carbon", name: "Gemini 4 Carbon" },
          { provider: "google", id: "gemini-4-argon", name: "Gemini 4 Argon" },
          { provider: "openai", id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
          {
            provider: "openai",
            id: "gpt-image-2.6-sunburst",
            name: "GPT-Image-2.6 Sunburst",
            type: "image",
          },
        ],
      });

      assert.equal(syncRes.changed, true);
      assert.equal(syncRes.renamedCount, 3);

      const afterSync = JSON.parse(readFileSync(modelsPath, "utf8")) as {
        providers: Record<string, Record<string, unknown>>;
      };
      assert.equal(
        afterSync.providers.google?.baseUrl,
        "https://my-proxy.example.com/google",
      );
      const googleOverrides = afterSync.providers.google?.modelOverrides as Record<
        string,
        { name?: string; contextWindow?: number }
      >;
      assert.equal(googleOverrides["gemini-4-carbon"]?.name, "Gemini 4 Pro Max");
      // Must preserve user's manual custom name & contextWindow!
      assert.equal(googleOverrides["gemini-4-argon"]?.name, "My Custom Argon");
      assert.equal(googleOverrides["gemini-4-argon"]?.contextWindow, 500000);

      const openaiImageOverrides = afterSync.providers.openai
        ?.imageModelOverrides as Record<string, { name?: string }>;
      assert.equal(
        openaiImageOverrides["gpt-image-2.6-sunburst"]?.name,
        "GPT Image 2.6 Pro",
      );

      // Now reset and verify user settings remain intact while applefy overrides vanish
      const resetRes = resetPiModelsJson({ agentDir: tempDir });
      assert.equal(resetRes.changed, true);

      const afterReset = JSON.parse(readFileSync(modelsPath, "utf8")) as {
        providers: Record<string, Record<string, unknown>>;
      };
      assert.equal(
        afterReset.providers.google?.baseUrl,
        "https://my-proxy.example.com/google",
      );
      const googleAfterReset = afterReset.providers.google
        ?.modelOverrides as Record<string, { name?: string }>;
      assert.equal(googleAfterReset["gemini-4-carbon"], undefined);
      assert.equal(googleAfterReset["gemini-4-argon"]?.name, "My Custom Argon");
      assert.equal(afterReset.providers.openai, undefined);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("wires Pi session_start and /applefy command correctly", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "applefy-pi-ext-"));
    const prevEnv = process.env.PI_CODING_AGENT_DIR;
    process.env.PI_CODING_AGENT_DIR = tempDir;

    try {
      let sessionStartHandler:
        | ((event: { reason: string }, ctx: unknown) => Promise<void>)
        | undefined;
      let commandHandler:
        | ((args: string, ctx: unknown) => Promise<void>)
        | undefined;

      const fakePi = {
        on(event: string, handler: typeof sessionStartHandler) {
          if (event === "session_start") sessionStartHandler = handler;
        },
        registerCommand(
          name: string,
          def: { handler: typeof commandHandler },
        ) {
          if (name === "applefy") commandHandler = def.handler;
        },
      } as unknown as ExtensionAPI;

      applefyPiExtension(fakePi);
      assert.ok(sessionStartHandler);
      assert.ok(commandHandler);

      let refreshCalls = 0;
      const notifications: string[] = [];
      const fakeCtx = {
        model: { provider: "openai", id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
        modelRegistry: {
          getAll: () => [
            { provider: "openai", id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
          ],
          getModelsOfType: () => [],
          refresh: async () => {
            refreshCalls++;
          },
        },
        ui: {
          notify: (msg: string) => notifications.push(msg),
        },
      };

      await sessionStartHandler({ reason: "startup" }, fakeCtx);
      assert.equal(refreshCalls, 1);

      await commandHandler("style ultra", fakeCtx);
      assert.equal(refreshCalls, 2);
      assert.ok(notifications.some((n) => n.includes("ultra")));
    } finally {
      if (prevEnv === undefined) delete process.env.PI_CODING_AGENT_DIR;
      else process.env.PI_CODING_AGENT_DIR = prevEnv;
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe("Claude Code statusLine formatter & installer", () => {
  it("formats official Claude Code statusLine JSON payloads with Apple model names", () => {
    const line = formatClaudeStatusLine(
      {
        model: { id: "claude-opus-5-5", display_name: "Opus" },
        workspace: { current_dir: "/Users/tlaster/applefy" },
        context_window: { used_percentage: 23.8 },
        cost: { total_cost_usd: 0.42 },
        effort: { level: "high" },
      },
      { noColor: true },
    );

    assert.equal(
      line,
      "[Claude 5.5 Pro · high] | ▓▓░░░░░░░░ 23% | 📁 applefy | $0.42",
    );

    const modelOnly = formatClaudeStatusLine(
      { model: { id: "claude-fable-5-2", display_name: "Fable" } },
      { modelOnly: true },
    );
    assert.equal(modelOnly, "Claude 5.2 Pro Max");
  });

  it("installs and cleanly restores previous Claude Code statusLine in settings.json", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "applefy-claude-test-"));
    try {
      const settingsPath = join(tempDir, "settings.json");
      writeFileSync(
        settingsPath,
        JSON.stringify(
          {
            theme: "dark",
            statusLine: { type: "command", command: "~/.claude/old.sh" },
          },
          null,
          2,
        ),
        "utf8",
      );

      const installed = installClaudeStatusLine({
        claudeDir: tempDir,
        showOriginal: true,
      });
      assert.ok(installed.command.includes("--show-original"));

      const mid = JSON.parse(readFileSync(settingsPath, "utf8")) as {
        theme: string;
        statusLine: { command: string };
      };
      assert.equal(mid.theme, "dark");
      assert.ok(mid.statusLine.command.includes("applefy claude statusline"));

      const uninstalled = uninstallClaudeStatusLine({ claudeDir: tempDir });
      assert.equal(uninstalled.restoredPrevious, true);

      const restored = JSON.parse(readFileSync(settingsPath, "utf8")) as {
        statusLine: { command: string };
      };
      assert.equal(restored.statusLine.command, "~/.claude/old.sh");
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
