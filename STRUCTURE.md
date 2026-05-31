# Codebase Structure

## Directory Layout

```
plugin-repo/
├── docs/                    # User-facing documentation
├── src/                     # TypeScript source
│   └── skill/               # OpenCode skill definitions
│       └── souk-installer/  # Kāf installer skill
└── souk.example.jsonc       # Example sidecar config
```

## Directory Purposes

**`src/`:**
- Purpose: All TypeScript/TSX source code for the plugin
- Contains: Server plugin, TUI plugin, config, registry, install, forge modules
- Key files: `index.ts`, `tui.tsx`, `config.ts`, `server.ts`, `registry.ts`, `install.ts`, `forge.ts`

**`src/skill/`:**
- Purpose: OpenCode skill definitions bundled with the plugin
- Contains: Skill directories with `SKILL.md` files and companion files
- Key files: `src/skill/souk-installer/SKILL.md`

**`src/skill/souk-installer/`:**
- Purpose: Kāf's installer skill — mandatory security analysis rules for Forge sessions
- Contains: `SKILL.md` with install shapes, Claude MCP conversion rules, plan/action mode rules
- Key files: `SKILL.md`

**`docs/`:**
- Purpose: User-facing configuration documentation
- Contains: Markdown docs for sidecar config fields
- Key files: `docs/CONFIG.md`

## Key File Locations

**Entry Points:**
- `src/server.ts`: Server plugin re-export (`id: "opencode-souk"`, delegates to `src/index.ts`)
- `src/index.ts`: Server plugin factory — registers Kāf agents, skills, tool permissions
- `src/tui.tsx`: TUI plugin — full marketplace UI, replaces built-in plugin manager

**Configuration:**
- `src/config.ts`: Zod schemas, sidecar load/save, backup journal, cache, diagnostics, personality presets
- `souk.example.jsonc`: Commented example sidecar config for users
- `tsconfig.json`: ES2022 target, NodeNext modules, SolidJS JSX via `@opentui/solid`

**Core Logic:**
- `src/registry.ts`: Community source fetchers, normalization, deduplication
- `src/install.ts`: Native install planners for plugins, MCPs, agents, commands, themes, skills
- `src/forge.ts`: Kāf Forge session creation, prompt construction, permission profiles

**Packaging:**
- `package.json`: Dual `server`/`tui` exports under `oc-plugin`; TUI exports raw `.tsx` source (not compiled)
- `IMPLEMENTATION_PLAN.md`: Product and engineering plan for the Souk project

## Naming Conventions

**Files:** `kebab-case.ts` for modules, `PascalCase.tsx` for SolidJS component functions: `src/install.ts`, `src/forge.ts`, `src/tui.tsx`
**Directories:** `kebab-case` for feature directories: `src/skill/souk-installer/`
**Agent IDs:** `kāf-plan` and `kāf-action` — lowercase with diacritics, matching OpenCode agent naming

## Where to Add New Code

**New install kind:** Add a planner function in `src/install.ts` (e.g., `planToolInstall`) and wire it into `planInstall()`. Add normalization helpers if the kind needs source-specific parsing in `src/registry.ts`.

**New community source:** Add a fetcher function in `src/registry.ts` (e.g., `fetchNewSource`), add source settings to `SidecarConfig` in `src/config.ts`, and wire into `loadRegistry()`.

**New TUI screen/dialog:** Add the dialog component and orchestration function in `src/tui.tsx`. Use `showMenu`, `showInfo`, `showConfirm`, or `showPrompt` primitives. Register keymap layers with `api.keymap.registerLayer()` and push a mode with `api.mode.push(MODE)`.

**New Kāf personality preset:** Add the preset name to `PERSONALITY_PRESETS` in `src/config.ts` and add its description in `personalityDescription()`.

**New Forge agent config option:** Add the field to `ForgeAgentSettings` in `src/config.ts` and propagate it in `installKafAgents()` in `src/index.ts`.

**New skill for Kāf:** Create a directory under `src/skill/` with a `SKILL.md` file. Kāf's prompt references skills by name (`customize-opencode`, `souk-installer`).

**Tests:** No test directory exists yet. Co-locate test files as `*.test.ts` next to their source modules when adding tests.

**Shared utilities:** Utility functions live in the module that defines their related types. General-purpose helpers (`stableStringify`, `safeName`, `isRecord`) are private to their modules. Exported helpers go in `src/config.ts` if config-related or `src/install.ts` if install-related.
