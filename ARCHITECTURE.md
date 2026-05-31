# Architecture

## Pattern Overview

**Overall:** OpenCode plugin with dual server/TUI entry points — a TUI marketplace for extensions with deterministic native installers and an experimental LLM-assisted Forge mode.

**Key Characteristics:**
- Dual export: server plugin (`src/index.ts`) and TUI plugin (`src/tui.tsx`)
- Registry pipeline fetches community sources, normalizes to `RegistryItem`, and caches locally
- Native installers for plugins, MCPs, agents, commands, themes, and skills with conflict-safe writes
- Kāf Forge agents: plan-mode (read-only) and action-mode (approved writes) with `souk_request_action` gate
- Sidecar config with JSONC comments, atomic file writes, and patch-based backup journal
- SolidJS TUI using `@opentui/solid` with imperative dialog/mode/keymap APIs

## Layers

**Server Plugin Layer:**
- Purpose: Registers Kāf agents, skill paths, and tool permissions in OpenCode config at startup
- Location: `src/index.ts`
- Contains: Plugin factory, agent definitions, tool registration
- Depends on: `@opencode-ai/plugin`, `src/config.ts`
- Used by: OpenCode plugin loader via `src/server.ts`

**TUI Layer:**
- Purpose: Full interactive marketplace UI with browsing, inspection, install, Forge, diagnostics, settings, and backups
- Location: `src/tui.tsx`
- Contains: SolidJS components, dialog orchestration, keymap layers, menu/scroll/slider primitives
- Depends on: `@opentui/solid`, `solid-js`, `@opencode-ai/plugin/tui`, all other `src/` modules
- Used by: OpenCode TUI plugin loader

**Config Layer:**
- Purpose: Zod-validated sidecar config, cache, backup journal, debug logging, model catalog, diagnostics
- Location: `src/config.ts`
- Contains: Zod schemas, config load/save, backup journal, hash verification, personality presets
- Depends on: `zod`, `comment-json`, Node `fs`/`crypto`/`os`
- Used by: All other layers

**Registry Layer:**
- Purpose: Fetch and normalize community registry items from multiple sources
- Location: `src/registry.ts`
- Contains: Source fetchers (opencode.cafe, awesome-opencode, opencode docs), deduplication, normalization
- Depends on: `src/config.ts` (types, cache)
- Used by: TUI layer (`loadRegistry`)

**Install Layer:**
- Purpose: Deterministic native install planning and execution for supported item kinds
- Location: `src/install.ts`
- Contains: Install planners for each kind, JSONC patching, GitHub repo discovery, MCP conversion
- Depends on: `src/config.ts`, `comment-json`, `@opencode-ai/plugin/tui`
- Used by: TUI layer, Forge layer

**Forge Layer:**
- Purpose: Open Kāf Forge sessions with plan/action agent handoff
- Location: `src/forge.ts`
- Contains: Session creation, prompt construction, permission profiles
- Depends on: `src/config.ts`, `src/install.ts`, `@opencode-ai/plugin/tui`
- Used by: TUI layer

## Data Flow

**Registry Refresh Pipeline:**

1. User triggers refresh (empty cache, manual refresh, or `r` key) — `src/tui.tsx`
2. `loadRegistry` dispatches parallel fetches to configured sources — `src/registry.ts`
3. Each source normalizes raw API/markdown data into `RegistryItem` — `src/registry.ts`
4. Items are deduplicated by `repoUrl:name:kind` and sorted — `src/registry.ts`
5. Validated cache is written to `souk-cache.json` — `src/config.ts`

**Native Install Pipeline:**

1. User selects items and chooses Safe install — `src/tui.tsx`
2. `previewNativeInstall` plans each item's install path — `src/install.ts`
3. User confirms preview; `nativeInstall` executes each plan — `src/install.ts`
4. Plugin installs use OpenCode's `api.plugins.install`; MCP/agent/command/theme/skill installs patch JSONC config or write files — `src/install.ts`
5. Config saves use atomic write (write `.tmp` + rename) — `src/install.ts`

**Kāf Forge Pipeline:**

1. User selects items and chooses Forge with Kāf — `src/tui.tsx`
2. `openForge` creates a `kāf-plan` session via client API — `src/forge.ts`
3. Kāf plan agent analyzes security, loads skills, proposes plan — `src/index.ts` (agent definitions)
4. Kāf calls `souk_request_action` for plan→action transition — `src/index.ts` (tool)
5. User approves; action continuation is queued in `kāf-action` session — `src/index.ts`

**Sidecar Config Save Pipeline:**

1. Config mutation in TUI settings/diagnostics — `src/tui.tsx`
2. `saveSidecar` validates with Zod, compares hash, writes patch backup — `src/config.ts`
3. Atomic write via `.tmp` file + rename — `src/config.ts`
4. Backup journal records reverse-patch for undo — `src/config.ts`

## Key Abstractions

**`RegistryItem`:**
- Purpose: Normalized representation of a marketplace extension from any source
- Location: `src/config.ts` (Zod schema + TypeScript type)
- Pattern: Zod-validated discriminated record with `kind`, `confidence`, `source`, optional `install` hint

**`SidecarConfig`:**
- Purpose: User-configurable Souk settings (UI, cache, install, forge, sources, hidden items)
- Location: `src/config.ts` (Zod schema)
- Pattern: Nested Zod objects with defaults; persisted as JSONC at `~/.config/opencode/souk.jsonc`

**`BackupJournal`:**
- Purpose: Patch restore points and full config snapshots for safe undo
- Location: `src/config.ts` (Zod schema)
- Pattern: Append-only journal with reverse-patch operations and SHA-256 hash chain verification

**`PlannedInstall`:**
- Purpose: Pre-computed install plan with actions list, warnings, and deferred executor
- Location: `src/install.ts` (TypeScript type)
- Pattern: Command pattern — plan is built first, then optionally executed

**Kāf Agent Pair:**
- Purpose: Two-phase LLM-assisted install with mandatory security review
- Location: `src/index.ts` (agent definitions), `src/forge.ts` (session orchestration)
- Pattern: Plan/action gate using `souk_request_action` tool with user-facing yes/no approval

## Entry Points

**Server entry (`src/server.ts` → `src/index.ts`):**
- Location: `src/server.ts`
- Triggers: OpenCode plugin loader (`"server"` export in `package.json`)
- Responsibilities: Registers `kāf-plan` and `kāf-action` agents, `souk_request_action` tool, skill path, and default tool permissions

**TUI entry (`src/tui.tsx`):**
- Location: `src/tui.tsx`
- Triggers: OpenCode TUI plugin loader (`"tui"` export in `package.json`)
- Responsibilities: Deactivates `internal:plugin-manager`, registers `Plugin Manager > Souk` palette command, opens marketplace UI

## Error Handling

**Strategy:** Fail safe with user-facing feedback. Native installs refuse conflicting overwrites. Debug logging is best-effort and never fatal. Forge agent errors surface as toast messages. Config parse failures fall back to defaults with a warning toast.

## Cross-Cutting Concerns

**Logging:** Best-effort append to `~/.config/opencode/souk.debug.log` when `debug: true`. Debug writes never throw. Controlled by `debugLog()` in `src/config.ts`.

**Caching:** Registry cache at `~/.config/opencode/souk-cache.json`. Fetch-on-empty by default. Stale threshold configurable (`stale_after_hours`).

**Storage:** Sidecar config at `~/.config/opencode/souk.jsonc` (JSONC with comments). Backup journal at `~/.config/opencode/souk.backup.json`. Config directory respects `$OPENCODE_CONFIG_DIR`, `$XDG_CONFIG_HOME`, `%APPDATA%`, or `~/.config/opencode`.
