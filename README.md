# OpenCode Souk

`@mirrowel/opencode-souk` replaces OpenCode's built-in plugin manager with a TUI marketplace for extensions.

Souk can browse deduped community sources, show installed plugins separately, select multiple marketplace items, preview native installs, and optionally open an experimental Kāf Forge session for LLM-assisted installation.

## Current Status

Initial implementation. See `IMPLEMENTATION_PLAN.md` for the product and engineering plan.

The marketplace fetches three sources by default: opencode.cafe, awesome-opencode, and the OpenCode ecosystem docs. Deduped combo items preserve all source records and choose the richest source for display.

Native installers currently support:

- OpenCode plugins through the native plugin installer.
- MCP servers through persistent `mcp` config patching, Claude `mcpServers` conversion with explicit approval, and best-effort runtime add/connect.
- Agents from inline config, markdown snippets, or conventional GitHub repo paths.
- Commands from inline config, markdown snippets, or conventional GitHub repo paths.
- Themes from theme JSON snippets or conventional GitHub repo paths, with optional activation.
- Skills from `SKILL.md` snippets or conventional GitHub repo paths, including companion files under the skill folder.

Native installs create a pre-install backup snapshot before supported install actions, then refuse to overwrite existing files or conflicting config entries.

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
- `/`: search marketplace items.
- `i`: inspect item details and security appraisal.
- `r`: refresh sources.
- `Shift+Up/Down` or `Ctrl+Up/Down`: jump kind groups.
- `Shift+Left/Right`: jump tag groups.
- `Esc`: close/back.

Installed plugins are managed from the separate `Installed plugins` view. There, `Enter` toggles the highlighted plugin active/inactive; no batch install or Forge flow is available.

## Verification

```powershell
npm run verify:registry:live
npm run verify:install-plans
npm run ci
```

The live registry check verifies source counts, parsing, classification, dedupe provenance, and the integrated `loadRegistry()` path. The install-plan check uses a temporary OpenCode config directory and verifies plugin, MCP, Claude MCP conversion, agent, command, skill, and theme plans.

## Safety

The souk can make mistakes. Low-confidence installs are marked, Forge mode is experimental, and Kāf is instructed to perform security analysis before proposing changes.

Souk keeps sidecar config backups in `~/.config/opencode/souk.backup.json`, creates native install snapshots under `~/.config/opencode/souk-install-backups/`, and writes debug logs to `~/.config/opencode/souk.debug.log` when debug mode is enabled.
