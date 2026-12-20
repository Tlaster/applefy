Configure the user's Claude Code `statusLine` in `~/.claude/settings.json` so model names use Apple iPhone naming rules (`Claude 5.2 Pro Max`, `Claude 5.5 Pro`, `Claude 5.5`, `Claude 5.5e`).

Follow these steps:

1. Check if `${CLAUDE_PLUGIN_ROOT}/scripts/claude-statusline.mjs` exists. If it does, set the `statusLine` command in `~/.claude/settings.json` to:
   ```json
   {
     "statusLine": {
       "type": "command",
       "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/claude-statusline.mjs\""
     }
   }
   ```
   (Resolve `${CLAUDE_PLUGIN_ROOT}` to its actual absolute path when writing `~/.claude/settings.json`, or run `npx -y applefy claude install` if `applefy` is installed via npm.)
2. Preserve all other existing keys in `~/.claude/settings.json`.
3. Confirm to the user that the iPhone model status line is active.
