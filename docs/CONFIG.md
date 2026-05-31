# OpenCode Souk Configuration

[Back to README](../README.md)

Souk runs with sensible defaults. You only need a sidecar config when you want to change the bazaar's behavior, enable Forge, adjust UI sizing, or disable a source.

## Locations

Souk reads its sidecar config from:

```txt
<opencode-config-dir>/souk.jsonc
```

The OpenCode config directory is resolved in this order:

| Priority | Location |
| --- | --- |
| 1 | `OPENCODE_CONFIG_DIR` |
| 2 | `XDG_CONFIG_HOME/opencode` |
| 3 | `%APPDATA%\opencode` on Windows |
| 4 | `~/.config/opencode` |

Related files live in the same directory:

| File | Purpose |
| --- | --- |
| `souk.jsonc` | Your optional sidecar config. |
| `souk-cache.json` | Marketplace cache, merged items, and source fetch status. |
| `souk.backup.json` | Restore journal for meaningful sidecar config saves. |
| `souk.debug.log` | Best-effort debug log when `debug` is enabled. |
| `souk-install-backups/` | Pre-install snapshots for supported native installs. |

Debug and UI-only saves do not create backup entries. Meaningful settings saves create reverse-patch restore points. Native installs create separate pre-install snapshots before supported install actions run.

## Quick Start

Enable experimental Forge mode:

```jsonc
{
  "forge": {
    "enabled": true
  }
}
```

Disable one community source:

```jsonc
{
  "sources": {
    "awesome_opencode": {
      "enabled": false
    }
  }
}
```

Use the full commented starter file when you want every option visible: [`../souk.example.jsonc`](../souk.example.jsonc).

## Defaults

| Field | Default |
| --- | --- |
| `debug` | `false` |
| `ui.width` | `"large"` |
| `ui.height` | `"tall"` |
| `ui.height_percent` | `68` |
| `ui.browser.width` | `"xlarge"` |
| `cache.fetch_on_empty` | `true` |
| `cache.refresh_manually` | `true` |
| `cache.stale_after_hours` | `168` |
| `install.default_scope` | `"ask"` |
| `install.conflict_policy` | `"refuse"` |
| `install.allow_claude_mcp_conversion` | `"ask"` |
| `install.runtime_mcp_connect` | `true` |
| `forge.enabled` | `false` |
| `forge.bulk` | `true` |
| `forge.require_typed_high_risk` | `true` |
| `forge.agent.model` | `"opencode/big-pickle"` |
| `forge.agent.personality` | `"curio-shelf"` |

## `debug`

Type: `boolean`  
Default: `false`

Enables best-effort debug logging to `souk.debug.log`. Logging is hot-read and never fatal. Souk does not write debug output to stdout because that can corrupt the terminal UI.

```jsonc
{
  "debug": true
}
```

Use this while diagnosing source refreshes, native installs, backup behavior, or Forge session creation. Turn it off when you are done.

## `ui`

TUI display preferences for Souk's custom dialogs.

| Key | Type | Default | Values |
| --- | --- | --- | --- |
| `width` | string | `"large"` | `"medium"`, `"large"`, `"xlarge"` |
| `height` | string | `"tall"` | `"compact"`, `"normal"`, `"tall"`, `"max"` |
| `height_percent` | integer | `68` | `25` through `100` |

Height presets map to these percentages:

| Preset | Percent |
| --- | --- |
| `compact` | `32` |
| `normal` | `50` |
| `tall` | `68` |
| `max` | `100` |

`height_percent` is clamped to `25-100` and lets the height slider persist an exact value.

```jsonc
{
  "ui": {
    "width": "large",
    "height": "tall",
    "height_percent": 68
  }
}
```

### `ui.browser`

The marketplace browser has its own width because a table of names, kinds, sources, and confidence labels benefits from more horizontal space than normal menus.

| Key | Type | Default | Values |
| --- | --- | --- | --- |
| `width` | string | `"xlarge"` | `"medium"`, `"large"`, `"xlarge"` |

Browser height follows the normal `ui.height_percent` setting.

```jsonc
{
  "ui": {
    "browser": {
      "width": "xlarge"
    }
  }
}
```

## `cache`

Marketplace cache policy.

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `fetch_on_empty` | boolean | `true` | Fetch sources automatically when the cache has no items. |
| `refresh_manually` | boolean | `true` | Keeps manual refresh enabled as the normal refresh path. |
| `stale_after_hours` | integer | `168` | Diagnostics warn when the cache is older than this many hours. |

Souk intentionally does not constantly refetch in the background. It fetches when the cache is empty or when you explicitly refresh. `168` hours is seven days.

```jsonc
{
  "cache": {
    "fetch_on_empty": true,
    "refresh_manually": true,
    "stale_after_hours": 168
  }
}
```

## `install`

Native install preferences.

| Key | Type | Default | Values |
| --- | --- | --- | --- |
| `default_scope` | string | `"ask"` | `"ask"`, `"global"`, `"project"` |
| `conflict_policy` | string | `"refuse"` | `"refuse"` |
| `allow_claude_mcp_conversion` | string | `"ask"` | `"ask"`, `"never"` |
| `runtime_mcp_connect` | boolean | `true` | `true`, `false` |

Both native install and Forge flows must prompt for scope before persistent writes. `default_scope` records the preferred scope behavior for install flows, but Souk still treats scope as a safety boundary and asks before writing.

`conflict_policy` is intentionally limited to `"refuse"`. Souk should not overwrite an existing file or config entry unless a future flow shows an explicit diff and asks for approval.

`allow_claude_mcp_conversion` controls whether Claude-style `mcpServers` blocks can be converted to OpenCode's `mcp` shape. With `"ask"`, Souk asks before conversion. With `"never"`, deterministic native install refuses those items.

`runtime_mcp_connect` lets Souk attempt best-effort runtime MCP add/connect/auth after writing persistent config. Disable it if you only want config files changed and prefer to reconnect after restart.

```jsonc
{
  "install": {
    "default_scope": "ask",
    "conflict_policy": "refuse",
    "allow_claude_mcp_conversion": "ask",
    "runtime_mcp_connect": true
  }
}
```

## `forge`

Forge is the experimental Kāf-assisted install workshop. It is disabled by default.

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `enabled` | boolean | `false` | Shows Forge as an install option. |
| `bulk` | boolean | `true` | Sends selected items to one dedicated Forge session. |
| `require_typed_high_risk` | boolean | `true` | Reserved safety setting for high-risk approval flows. |
| `agent` | object | see below | Kāf model and behavior settings. |

Forge opens a dedicated Kāf planning session. Kāf starts read-only, performs source/security analysis, and must ask before switching to action mode. Native installs do not require Forge.

```jsonc
{
  "forge": {
    "enabled": true,
    "bulk": true,
    "require_typed_high_risk": true
  }
}
```

### `forge.agent`

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `model` | string | `"opencode/big-pickle"` | OpenCode model reference for Kāf. |
| `variant` | string | unset | Optional provider-specific model variant. |
| `temperature` | number | unset | Optional model temperature. |
| `top_p` | number | unset | Optional nucleus sampling value. |
| `options` | object | `{}` | Provider-specific request options. |
| `personality` | string | `"curio-shelf"` | Kāf tone preset. |

Valid personality presets:

```txt
curio-shelf, expedition-cataloguer, the-fence, wayfinder,
quartermaster, appraiser, the-souk, wary-antiquarian,
friendly-stallkeeper, contract-scribe, pragmatic-artisan, sober-host
```

Personality is flavor only. Warnings and security analysis must stay direct and practical.

```jsonc
{
  "forge": {
    "agent": {
      "model": "opencode/big-pickle",
      "temperature": 0.2,
      "top_p": 0.95,
      "options": {},
      "personality": "curio-shelf"
    }
  }
}
```

## `sources`

Community source URLs and enablement.

| Key | Default URL |
| --- | --- |
| `opencode_cafe` | `https://curious-quail-727.convex.cloud/api/query` |
| `awesome_opencode` | `https://raw.githubusercontent.com/awesome-opencode/awesome-opencode/main/dist/registry.json` |
| `opencode_docs` | `https://raw.githubusercontent.com/anomalyco/opencode/dev/packages/web/src/content/docs/ecosystem.mdx` |

Each source has this shape:

| Key | Type | Default | Meaning |
| --- | --- | --- | --- |
| `enabled` | boolean | `true` | Whether Souk should fetch this source. |
| `url` | string | source default | Source endpoint or raw document URL. |

```jsonc
{
  "sources": {
    "opencode_cafe": {
      "enabled": true,
      "url": "https://curious-quail-727.convex.cloud/api/query"
    },
    "awesome_opencode": {
      "enabled": true,
      "url": "https://raw.githubusercontent.com/awesome-opencode/awesome-opencode/main/dist/registry.json"
    },
    "opencode_docs": {
      "enabled": true,
      "url": "https://raw.githubusercontent.com/anomalyco/opencode/dev/packages/web/src/content/docs/ecosystem.mdx"
    }
  }
}
```

Souk records per-source status in `souk-cache.json`: enabled/skipped/failed, raw count, normalized count, warnings, and errors. Deduplicated combo items preserve all contributing source records and choose the richest primary record for display.

## `hidden`

Type: object map of item ID to boolean  
Default: `{}`

Hide noisy marketplace items from normal browsing. Keys are registry item IDs; values should be `true`.

```jsonc
{
  "hidden": {
    "github:example/noisy-demo": true
  }
}
```

Hidden items are a local browsing preference. They do not uninstall anything and do not affect the separate `Installed plugins` toggle view.

## Complete Example

```jsonc
{
  "debug": false,
  "ui": {
    "width": "large",
    "height": "tall",
    "height_percent": 68,
    "browser": {
      "width": "xlarge"
    }
  },
  "cache": {
    "fetch_on_empty": true,
    "refresh_manually": true,
    "stale_after_hours": 168
  },
  "install": {
    "default_scope": "ask",
    "conflict_policy": "refuse",
    "allow_claude_mcp_conversion": "ask",
    "runtime_mcp_connect": true
  },
  "forge": {
    "enabled": false,
    "bulk": true,
    "require_typed_high_risk": true,
    "agent": {
      "model": "opencode/big-pickle",
      "temperature": 0.2,
      "top_p": 0.95,
      "options": {},
      "personality": "curio-shelf"
    }
  },
  "sources": {
    "opencode_cafe": { "enabled": true },
    "awesome_opencode": { "enabled": true },
    "opencode_docs": { "enabled": true }
  },
  "hidden": {}
}
```
