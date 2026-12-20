# 🍎 applefy

> Rename cryptic AI model codenames (`Carbon`, `Neon`, `Helium`, `Hydrogen`, `Astra`, `Sol`, `Terra`, `Luna`, `Fable`, `Opus`, `Sonnet`, `Haiku`...) using intuitive **iPhone naming rules** across **OpenCode**, **Pi Coding Agent**, **Claude Code**, and **any OpenAI / Anthropic / Gemini-compatible harness**.

Zero runtime dependencies. Pure ESM TypeScript. Preserves native OAuth logins, API keys, prompt caching, and pricing.

---

## Lineup at a Glance

AI labs replaced intuitive size names with periodic tables, celestial bodies, and literary genres. `applefy` translates them into a clean iPhone product lineup:

| iPhone Tier  | Google Gemini                   | OpenAI GPT                     | Anthropic Claude                 |
| :----------- | :------------------------------ | :----------------------------- | :------------------------------- |
| **Pro Max**  | **Gemini 4 Pro Max** (`Carbon`) | **GPT 6.3 Pro Max** (`Astra`)  | **Claude 5.2 Pro Max** (`Fable`) |
| **Pro**      | **Gemini 4 Pro** (`Neon`)       | **GPT 6.2 Pro** (`Sol`)        | **Claude 5.5 Pro** (`Opus`)      |
| **Standard** | **Gemini 4** (`Helium`)         | **GPT 6.1** (`Terra`)          | **Claude 5.5** (`Sonnet`)        |
| **e**        | **Gemini 4e** (`Hydrogen`)      | **GPT 6e** (`Luna`)            | **Claude 5.5e** (`Haiku`)        |

---

## Quick Start by Harness

### 1. OpenCode (v2 & v1 Native Plugin)

Add `applefy` to `opencode.json` or `opencode.jsonc` — it uses `ctx.model.transform` on OpenCode v2 (and `config` hook on v1) to rename every model display name in-place across TUI, Desktop GUI, and `/models` without touching underlying `providerID`, `model.id`, OAuth sessions, or prompt caching:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "applefy"
  ]
}
```

With optional configuration:

```jsonc
{
  "plugins": [
    {
      "package": "applefy",
      "options": {
        "style": "modern",       // "modern" | "ultra" | "air-mini"
        "showOriginal": false,   // true -> "Gemini 4 Pro Max (Carbon)"
        "extendedVendors": true, // false -> only Google, OpenAI, Anthropic
        "overrides": {
          "grok-4.7": "Grok 4.7 Pro"
        }
      }
    }
  ]
}
```

*(Note: On OpenCode v1, use `"plugin": ["applefy"]`.)*

---

### 2. Pi Coding Agent (Native Extension + `modelOverrides`)

Install directly from GitHub or npm:

```bash
pi install git:github.com/Tlaster/applefy
# or:
pi install npm:applefy
```

On startup, the extension non-destructively writes `modelOverrides` (and `imageModelOverrides`) into `~/.pi/agent/models.json` and refreshes Pi's model registry — preserving all custom `baseUrl`, `apiKey`, and user-authored overrides, while making `/model` search and `pi --model "gemini 4 pro max"` work natively.

Interactive slash commands inside Pi:
- `/applefy status` — Check current preset and active model mapping
- `/applefy style <modern|ultra|air-mini>` — Switch Apple lineup preset live
- `/applefy original <on|off>` — Toggle `(Carbon)` / `(Astra)` original codename hint
- `/applefy reset` — Disable and cleanly restore original Pi model names
- `/applefy sync` — Re-enable and sync overrides

Or manage Pi from your terminal without launching a session:

```bash
npx applefy pi sync
npx applefy pi reset
```

---

### 3. Claude Code (`statusLine` & Plugin)

Configure `~/.claude/settings.json` in one command (automatically backs up any existing `statusLine` so `uninstall` restores it cleanly):

```bash
npx applefy claude install
# Example output in Claude Code status bar:
# [Claude 5.5 Pro · high] | ▓▓░░░░░░░░ 23% | 📁 my-repo | $0.42
```

To restore your previous status line:

```bash
npx applefy claude uninstall
```

If you already use a custom status line script and just want the Apple-fied model name string:

```bash
MODEL=$(cat | npx applefy claude statusline --model-only)
```

---

### 4. Codex CLI / Cursor / Generic Harnesses (Local Transparent Proxy)

For harnesses that don't expose a model-renaming plugin hook, start the zero-dependency local pass-through proxy:

```bash
npx applefy proxy --port 11435 --target https://api.openai.com
```

- Rewrites `GET /v1/models` (and Gemini `GET /v1beta/models`) to expose iPhone model IDs (`gpt-6.3-pro-max`, `gpt-6.2-pro`, `gemini-4-pro-max`, `claude-5.5-pro`) and display names.
- Pre-seeds all known model slugs so `codex -m gpt-6.3-pro-max` works on the very first request without needing `/v1/models` discovery first.
- Streams SSE (`text/event-stream`) directly without buffering.

Example `~/.codex/config.toml` custom provider:

```toml
model = "gpt-6.3-pro-max"
model_provider = "applefy"

[model_providers.applefy]
name = "OpenAI (Applefy)"
base_url = "http://127.0.0.1:11435/v1"
env_key = "OPENAI_API_KEY"
wire_api = "responses"
```

---

## Model Mapping Reference

`applefy` parses model families, version numbers, and tier codenames structurally — so future versions (e.g. `GPT-6.4 Astra` → **GPT 6.4 Pro Max**, `Gemini 4.5 Neon` → **Gemini 4.5 Pro**) work automatically, while preserving provider prefixes (`Anthropic: `) and region/mode tags (`(AU)`, `(Fast)`).

### Google Gemini

| Original Model          | Applefy Name           | Proxy / Virtual ID  |
| :---------------------- | :--------------------- | :------------------ |
| `Gemini 4 Carbon`       | **Gemini 4 Pro Max**   | `gemini-4-pro-max`  |
| `Gemini 4 Neon`         | **Gemini 4 Pro**       | `gemini-4-pro`      |
| `Gemini 4 Argon`        | **Gemini 4 Plus**      | `gemini-4-plus`     |
| `Gemini Helium`         | **Gemini 4**           | `gemini-4`          |
| `Gemini 4 Hydrogen`     | **Gemini 4e**          | `gemini-4e`         |
| `Gemini 3.5 Pro`        | **Gemini 3.5 Pro**     | `gemini-3.5-pro`    |
| `Gemini 3.5 Flash`      | **Gemini 3.5**         | `gemini-3.5`        |
| `Gemini 3.5 Flash-Lite` | **Gemini 3.5e**        | `gemini-3.5e`       |

### OpenAI GPT & Image

| Original Model           | Applefy Name          | Proxy / Virtual ID  |
| :----------------------- | :-------------------- | :------------------ |
| `GPT-6.3 Astra`          | **GPT 6.3 Pro Max**   | `gpt-6.3-pro-max`   |
| `GPT-6.2 Sol`            | **GPT 6.2 Pro**       | `gpt-6.2-pro`       |
| `GPT-6.1 Terra`          | **GPT 6.1**           | `gpt-6.1`           |
| `GPT-6 Luna`             | **GPT 6e**            | `gpt-6e`            |
| `GPT-5.4 Pro`            | **GPT 5.4 Pro**       | `gpt-5.4-pro`       |
| `GPT-5.4`                | **GPT 5.4**           | `gpt-5.4`           |
| `GPT-5.4 mini`           | **GPT 5.4e**          | `gpt-5.4e`          |
| `GPT-5.4 nano`           | **GPT 5.4 SE**        | `gpt-5.4-se`        |
| `GPT-4o mini`            | **GPT 4o SE**         | `gpt-4o-se`         |
| `GPT-Image-2.6 Sunburst` | **GPT Image 2.6 Pro** | `gpt-image-2.6-pro` |
| `GPT-Image-2.6 Flare`    | **GPT Image 2.6**     | `gpt-image-2.6`     |

### Anthropic Claude

| Original Model      | Applefy Name           | Proxy / Virtual ID   |
| :------------------ | :--------------------- | :------------------- |
| `Claude Fable 5.2`  | **Claude 5.2 Pro Max** | `claude-5.2-pro-max` |
| `Claude Opus 5.5`   | **Claude 5.5 Pro**     | `claude-5.5-pro`     |
| `Claude Sonnet 5.5` | **Claude 5.5**         | `claude-5.5`         |
| `Claude Haiku 5.5`  | **Claude 5.5e**        | `claude-5.5e`        |

### Extended Families *(optional, enabled by default)*

| Vendor       | Original Model        | Applefy Name         | Proxy / Virtual ID |
| :----------- | :-------------------- | :------------------- | :----------------- |
| **Qwen**     | `Qwen3.8 Max`         | **Qwen 3.8 Pro Max** | `qwen-3.8-pro-max` |
| **Qwen**     | `Qwen3.7 Plus`        | **Qwen 3.7 Pro**     | `qwen-3.7-pro`     |
| **Qwen**     | `Qwen3.8 Flash`       | **Qwen 3.8**         | `qwen-3.8`         |
| **DeepSeek** | `DeepSeek V4 Pro`     | **DeepSeek 4 Pro**   | `deepseek-4-pro`   |
| **DeepSeek** | `DeepSeek V4.1 Flash` | **DeepSeek 4.1**     | `deepseek-4.1`     |
| **GLM**      | `GLM-5.3`             | **GLM 5.3**          | `glm-5.3`          |
| **GLM**      | `GLM-5.3 Highspeed`   | **GLM 5.3 Air**      | `glm-5.3-air`      |
| **GLM**      | `GLM-5.3-Flash`       | **GLM 5.3e**         | `glm-5.3e`         |

---

## Lineup Presets (`style`)

| Original Model      | `modern` *(default)*   | `ultra`                | `air-mini`             |
| :------------------ | :--------------------- | :--------------------- | :--------------------- |
| `Claude Fable 5.2`  | **Claude 5.2 Pro Max** | **Claude 5.2 Ultra**   | **Claude 5.2 Pro Max** |
| `Claude Opus 5.5`   | **Claude 5.5 Pro**     | **Claude 5.5 Pro Max** | **Claude 5.5 Pro**     |
| `Claude Sonnet 5.5` | **Claude 5.5**         | **Claude 5.5 Pro**     | **Claude 5.5 Air**     |
| `Claude Haiku 5.5`  | **Claude 5.5e**        | **Claude 5.5e**        | **Claude 5.5 mini**    |
| `Gemini 4 Carbon`   | **Gemini 4 Pro Max**   | **Gemini 4 Pro Max**   | **Gemini 4 Pro Max**   |
| `Gemini 4 Neon`     | **Gemini 4 Pro**       | **Gemini 4 Pro**       | **Gemini 4 Pro**       |
| `Gemini Helium`     | **Gemini 4**           | **Gemini 4**           | **Gemini 4 Air**       |
| `Gemini 4 Hydrogen` | **Gemini 4e**          | **Gemini 4e**          | **Gemini 4 mini**      |
| `GPT-6.3 Astra`     | **GPT 6.3 Pro Max**    | **GPT 6.3 Pro Max**    | **GPT 6.3 Pro Max**    |
| `GPT-6.2 Sol`       | **GPT 6.2 Pro**        | **GPT 6.2 Pro**        | **GPT 6.2 Pro**        |
| `GPT-6.1 Terra`     | **GPT 6.1**            | **GPT 6.1**            | **GPT 6.1 Air**        |
| `GPT-6 Luna`        | **GPT 6e**             | **GPT 6e**             | **GPT 6 mini**         |

---

## CLI & Programmatic API

### CLI

```bash
# Instant conversion
npx applefy "gemini 4 carbon"          # => Gemini 4 Pro Max
npx applefy gpt-6.3-astra -o           # => GPT 6.3 Pro Max (Astra)
npx applefy claude-fable-5-2 -s ultra  # => Claude 5.2 Ultra

# Print full comparison showcase table
npx applefy list
npx applefy list --style air-mini --show-original
```

### TypeScript / JavaScript SDK

```ts
import { applefy, matchAndApplefy } from "applefy/core";

applefy("gemini-4-carbon");
// => "Gemini 4 Pro Max"

applefy({ id: "claude-opus-5-5", name: "Opus" }, { showOriginal: true });
// => "Claude 5.5 Pro (Opus)"

matchAndApplefy("gpt-6.3-astra");
// => {
//   name: "GPT 6.3 Pro Max",
//   coreName: "GPT 6.3 Pro Max",
//   slug: "gpt-6.3-pro-max",
//   family: "GPT",
//   version: "6.3",
//   appleTier: "Pro Max",
//   originalCodename: "Astra",
//   changed: true
// }
```

## License

[MIT](./LICENSE) © Tlaster
