# OpenCode Souk Configuration

Souk stores its sidecar config at:

```text
~/.config/opencode/souk.jsonc
```

The cache is stored at:

```text
~/.config/opencode/souk-cache.json
```

Backups and debug logs are stored at:

```text
~/.config/opencode/souk.backup.json
~/.config/opencode/souk.debug.log
```

See `souk.example.jsonc` for a commented starter config.

## Top-Level Fields

- `debug`: enables best-effort debug logging. Logging is hot-read and never fatal.
- `ui`: dialog sizing. `width` is `medium`, `large`, or `xlarge`; `height` is a preset; `height_percent` is clamped to 25-100.
- `ui.browser`: item browser table sizing. It has its own `width` so the browser can be wider than normal menus.
- `cache`: fetch/cache policy. Souk fetches on empty cache and manual refresh by default.
- `install`: native install preferences. Conflict policy is intentionally `refuse`.
- `forge`: experimental Kāf installer-agent settings.
- `sources`: community source URLs and enablement.
- `hidden`: item IDs hidden from normal browsing.

Debug and UI-only saves do not create backup entries. Meaningful settings saves create reverse-patch restore points.

## Forge

Forge mode is experimental and disabled by default.

```jsonc
{
  "forge": {
    "enabled": false,
    "agent": {
      "model": "opencode/big-pickle",
      "personality": "curio-shelf"
    }
  }
}
```

When enabled, Forge opens a dedicated Kāf session for selected items.

Native installs do not require Forge. Forge remains useful for custom installs, ambiguous sources, batch reasoning, or extra security review.

Kāf model and provider variant are selected from OpenCode's provider catalog when available. Souk intentionally does not use named model shortcuts.

## Sources

Souk fetches only when the cache is empty or when the user refreshes manually.

Default sources:

- `opencode.cafe`
- `awesome-opencode`
- OpenCode ecosystem docs
