# OpenCode Souk

`@mirrowel/opencode-souk` replaces OpenCode's built-in plugin manager with a TUI marketplace for extensions.

Souk can browse community sources, show installed plugins, select multiple items, preview native installs, and optionally open an experimental Kāf Forge session for LLM-assisted installation.

## Current Status

Initial implementation. See `IMPLEMENTATION_PLAN.md` for the product and engineering plan.

Native installers currently support:

- OpenCode plugins through the native plugin installer.
- MCP servers through persistent `mcp` config patching, Claude `mcpServers` conversion with explicit approval, and best-effort runtime add/connect.
- Agents from inline config, markdown snippets, or conventional GitHub repo paths.
- Commands from inline config, markdown snippets, or conventional GitHub repo paths.
- Themes from theme JSON snippets or conventional GitHub repo paths, with optional activation.
- Skills from `SKILL.md` snippets or conventional GitHub repo paths, including companion files under the skill folder.

Native installs refuse to overwrite existing files or conflicting config entries.

## Commands

Souk deactivates OpenCode's built-in plugin manager and adds one palette entry:

- Category: `Plugin Manager`
- Command: `Souk`

The built-in `Plugins` and `Install plugin` entries are intentionally removed while Souk is active.

The palette command opens a normal Souk main menu. Item browsing/selection is one option; diagnostics, settings, debug tools, source refresh, and info are separate menu actions.

## Local Install

Build the local package:

```powershell
npm install
npm run build
```

Then add the local package directory to both configs.

`opencode.jsonc`:

```jsonc
{
  "plugin": ["file:///C:/Projects/OC%20Plugins/plugin-repo"]
}
```

`tui.jsonc`:

```jsonc
{
  "plugin": ["file:///C:/Projects/OC%20Plugins/plugin-repo"]
}
```

No `plugin_enabled` entry should be needed in normal use. Souk deactivates `internal:plugin-manager` during TUI startup and registers its own `Plugin Manager > Souk` palette command.

## Controls

- `Enter`: select/unselect item.
- `Space`: install selected items.
- `i`: inspect item details and security appraisal.
- `r`: refresh sources.
- `Esc`: close/back.

## Safety

The souk can make mistakes. Low-confidence installs are marked, Forge mode is experimental, and Kāf is instructed to perform security analysis before proposing changes.

Souk keeps sidecar config backups in `~/.config/opencode/souk.backup.json` and writes debug logs to `~/.config/opencode/souk.debug.log` when debug mode is enabled.
