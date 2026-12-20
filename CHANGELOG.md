# Changelog

## [0.1.0] - 2026-12-20

- Core iPhone model naming rule engine (`Pro Max`, `Pro`, `Plus`, standard base, `e`, `SE`, plus optional `ultra` and `air-mini` presets and `showOriginal` mode).
- OpenCode v2 (`ctx.model.transform`) and v1 (`config` hook) native in-place plugin support.
- Pi Coding Agent extension (`/applefy` command and non-destructive `models.json` `modelOverrides` sync/reset).
- Claude Code plugin manifest, `/applefy:setup` command, and `statusLine` formatter/installer.
- Universal `applefy` CLI and zero-dependency local transparent HTTP/HTTPS proxy (`/v1/models` rewriting, OpenAI/Anthropic JSON body translation, Gemini path rewriting, and SSE streaming).
