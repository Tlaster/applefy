import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getBuiltinModels,
  getBuiltinProviders,
} from "@earendil-works/pi-ai/providers/all";
import {
  applefy,
  applefyModel,
  buildAppleSlugTable,
  matchAndApplefy,
} from "../src/index.ts";

describe("applefy core naming engine", () => {
  it("renames freeform user examples accurately", () => {
    assert.equal(applefy("gemini 4 carbon"), "Gemini 4 Pro Max");
    assert.equal(applefy("gemini 4 neon"), "Gemini 4 Pro");
    assert.equal(applefy("gpt 6.3 astra"), "GPT 6.3 Pro Max");
  });

  it("maps the full Google Gemini 4 & 3.x lineup", () => {
    assert.equal(
      applefy({ id: "gemini-4-carbon", name: "Gemini 4 Carbon" }),
      "Gemini 4 Pro Max",
    );
    assert.equal(
      applefy({ id: "gemini-4-neon", name: "Gemini 4 Neon" }),
      "Gemini 4 Pro",
    );
    assert.equal(
      applefy({ id: "gemini-4-argon", name: "Gemini 4 Argon" }),
      "Gemini 4 Plus",
    );
    assert.equal(
      applefy({ id: "gemini-helium", name: "Gemini Helium" }),
      "Gemini 4",
    );
    assert.equal(
      applefy({ id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen" }),
      "Gemini 4e",
    );
    assert.equal(
      applefy({ id: "gemini-3.5-flash", name: "Gemini 3.5 Flash" }),
      "Gemini 3.5",
    );
    assert.equal(
      applefy({ id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash-Lite" }),
      "Gemini 3.5e",
    );
    assert.equal(
      applefy({
        id: "gemini-3.1-pro-preview-customtools",
        name: "Gemini 3.1 Pro Preview Custom Tools",
      }),
      "Gemini 3.1 Pro Preview Custom Tools",
    );
    assert.equal(
      applefy({ id: "gemini-flash-lite-latest", name: "Gemini Flash-Lite Latest" }),
      "Gemini SE Latest",
    );
  });

  it("maps OpenAI GPT-6.x, GPT-5.x, GPT-4o, and GPT-Image families", () => {
    assert.equal(
      applefy({ id: "gpt-6.3-astra", name: "GPT-6.3 Astra" }),
      "GPT 6.3 Pro Max",
    );
    assert.equal(
      applefy({ id: "gpt-6.2-sol", name: "GPT-6.2 Sol" }),
      "GPT 6.2 Pro",
    );
    assert.equal(
      applefy({ id: "gpt-6.1-terra", name: "GPT-6.1 Terra" }),
      "GPT 6.1",
    );
    assert.equal(
      applefy({ id: "gpt-6-luna", name: "GPT-6 Luna" }),
      "GPT 6e",
    );
    assert.equal(
      applefy({
        id: "gpt-6.2-astra-healthcare",
        name: "GPT-6.2 Astra Healthcare",
      }),
      "GPT 6.2 Pro Max Healthcare",
    );
    assert.equal(
      applefy({ id: "gpt-5.4-pro", name: "GPT-5.4 Pro" }),
      "GPT 5.4 Pro",
    );
    assert.equal(applefy({ id: "gpt-5.4", name: "GPT-5.4" }), "GPT 5.4");
    assert.equal(
      applefy({ id: "gpt-5.4-mini", name: "GPT-5.4 mini" }),
      "GPT 5.4e",
    );
    assert.equal(
      applefy({ id: "gpt-5.4-nano", name: "GPT-5.4 nano" }),
      "GPT 5.4 SE",
    );
    assert.equal(
      applefy({ id: "gpt-4o-mini", name: "GPT-4o mini" }),
      "GPT 4o SE",
    );
    assert.equal(
      applefy({
        id: "gpt-image-2.6-sunburst",
        name: "GPT-Image-2.6 Sunburst",
      }),
      "GPT Image 2.6 Pro",
    );
    assert.equal(
      applefy({ id: "gpt-image-2.6-flare", name: "GPT-Image-2.6 Flare" }),
      "GPT Image 2.6",
    );
  });

  it("maps Anthropic Claude 5.x, 4.x, and legacy 3.x formats", () => {
    assert.equal(
      applefy({ id: "claude-fable-5-2", name: "Claude Fable 5.2" }),
      "Claude 5.2 Pro Max",
    );
    assert.equal(
      applefy({ id: "claude-opus-5-5", name: "Claude Opus 5.5" }),
      "Claude 5.5 Pro",
    );
    assert.equal(
      applefy({ id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" }),
      "Claude 5.5",
    );
    assert.equal(
      applefy({ id: "claude-haiku-5-5", name: "Claude Haiku 5.5" }),
      "Claude 5.5e",
    );
    // Claude Code short display_name with full ID
    assert.equal(
      applefy({ id: "claude-opus-5-5", name: "Opus" }),
      "Claude 5.5 Pro",
    );
    // Legacy version-first Claude 3.5 / 3.7 IDs
    assert.equal(
      applefy({ id: "claude-3-5-sonnet-20241022", name: "Claude 3.5 Sonnet" }),
      "Claude 3.5",
    );
  });

  it(" automatically handles future model versions without code changes", () => {
    assert.equal(applefy("gemini-4.5-carbon"), "Gemini 4.5 Pro Max");
    assert.equal(applefy("gpt-6.4-astra"), "GPT 6.4 Pro Max");
    assert.equal(applefy("claude-fable-6-0"), "Claude 6.0 Pro Max");
  });

  it("preserves OpenRouter vendor prefixes and Bedrock/Vercel qualifier tags", () => {
    assert.equal(
      applefy({
        id: "anthropic/claude-fable-5.2",
        name: "Anthropic: Claude Fable 5.2",
      }),
      "Anthropic: Claude 5.2 Pro Max",
    );
    assert.equal(
      applefy({
        id: "~openai/gpt-astra-latest",
        name: "OpenAI: GPT Astra Latest",
      }),
      "OpenAI: GPT Pro Max Latest",
    );
    assert.equal(
      applefy({
        id: "~openai/gpt-luna-latest",
        name: "OpenAI: GPT Luna Latest",
      }),
      "OpenAI: GPT SE Latest",
    );
    assert.equal(
      applefy({
        id: "au.anthropic.claude-opus-5-5",
        name: "Claude Opus 5.5 (AU)",
      }),
      "Claude 5.5 Pro (AU)",
    );
    assert.equal(
      applefy({
        id: "anthropic/claude-fable-5.2-fast",
        name: "Claude Fable 5.2 (Fast)",
      }),
      "Claude 5.2 Pro Max (Fast)",
    );
    assert.equal(
      applefy({
        id: "claude-haiku-4-5",
        name: "Claude Haiku 4.5 (latest)",
      }),
      "Claude 4.5e (latest)",
    );
  });

  it("supports ultra and air-mini presets as well as showOriginal", () => {
    assert.equal(
      applefy("claude-fable-5-2", { style: "ultra" }),
      "Claude 5.2 Ultra",
    );
    assert.equal(
      applefy("claude-opus-5-5", { style: "ultra" }),
      "Claude 5.5 Pro Max",
    );
    assert.equal(
      applefy("claude-sonnet-5-5", { style: "ultra" }),
      "Claude 5.5 Pro",
    );
    assert.equal(
      applefy("gpt-6.1-terra", { style: "air-mini" }),
      "GPT 6.1 Air",
    );
    assert.equal(
      applefy("gpt-6-luna", { style: "air-mini" }),
      "GPT 6 mini",
    );
    assert.equal(
      applefy("gemini-4-carbon", { showOriginal: true }),
      "Gemini 4 Pro Max (Carbon)",
    );
    // Avoid redundant "(Pro)" when original model already used "Pro"
    assert.equal(
      applefy(
        { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro" },
        { showOriginal: true },
      ),
      "Gemini 2.5 Pro",
    );
  });

  it("supports custom overrides and custom regex rules", () => {
    assert.equal(
      applefy("gemini-4-carbon", {
        overrides: { "gemini-4-carbon": "iPhone 18 Pro Max" },
      }),
      "iPhone 18 Pro Max",
    );
    assert.equal(
      applefy("grok-4.7", {
        customRules: [{ match: /^grok-(\d+\.\d+)$/i, replace: "Grok $1 Pro" }],
      }),
      "Grok 4.7 Pro",
    );
  });

  it("leaves open-weight parameter models and non-tier specialty models untouched", () => {
    assert.equal(
      applefyModel({ id: "gemma-4-26b-a4b-it", name: "Gemma 4 26B A4B IT" }),
      null,
    );
    assert.equal(
      applefyModel({ id: "gpt-5.3-codex", name: "GPT-5.3 Codex" }),
      null,
    );
    assert.equal(
      applefyModel({ id: "grok-4.7", name: "Grok 4.7" }),
      null,
    );
  });

  it("processes the entire real 2026 @earendil-works/pi-ai catalog cleanly with unique slugs per provider", () => {
    let totalModels = 0;
    let totalRenamed = 0;

    for (const provider of getBuiltinProviders()) {
      const descriptors = getBuiltinModels(provider).map((m) => ({
        id: m.id,
        name: m.name,
        provider,
      }));
      totalModels += descriptors.length;

      const slugTable = buildAppleSlugTable(descriptors);
      const appleIds = new Set<string>();
      for (const entry of slugTable.entries) {
        assert.ok(
          !appleIds.has(entry.appleId),
          `Duplicate Apple slug "${entry.appleId}" in provider "${provider}"`,
        );
        appleIds.add(entry.appleId);
      }

      for (const d of descriptors) {
        const res = matchAndApplefy(d);
        if (res?.changed) totalRenamed++;
      }
    }

    assert.ok(totalModels > 200, `Expected >200 catalog models, saw ${totalModels}`);
    assert.ok(totalRenamed > 100, `Expected >100 renamed models, saw ${totalRenamed}`);
  });
});
