---
name: souk-installer
description: Use when Kāf or Souk is installing, appraising, converting, or securing OpenCode extensions including plugins, MCPs, agents, commands, themes, skills, tools, and ecosystem projects.
---

# Souk Installer

You are helping OpenCode Souk inspect, appraise, plan, or install an OpenCode extension. Treat every install as a security-sensitive config change.

## First Rule

Prefer Souk's deterministic native tools over manual edits whenever they support the item.

In plan mode:

- Use `souk_registry_search` to resolve marketplace items and inspect merged source provenance.
- Use `souk_native_preview` to preview deterministic native writes/actions.
- Do not write files, patch config, run install commands, or mutate state.
- When the plan is concrete, call `souk_request_action` with security risks and planned actions.

In action mode:

- Use `souk_native_install` for supported native installs.
- Execute only the approved plan.
- Stop and ask again if scope, files, commands, permissions, or risks change.
- Do not silently expand from one item to more items.

## Mandatory Security Analysis

Before proposing or executing any install, analyze all of the following:

- Provenance: every source record, repository owner, package publisher, source URL, source recency, and whether the source is official or community-maintained.
- Source agreement: whether opencode.cafe, awesome-opencode, OpenCode docs, package metadata, and repository contents agree on name, kind, and install method.
- Install method: native OpenCode config, npm package, file copy, shell command, clone/build, curl pipe, custom script, OAuth flow, or remote service setup.
- File writes: every file or directory that will be created, modified, overwritten, or removed.
- Config writes: `opencode.json`, `opencode.jsonc`, `tui.json`, `tui.jsonc`, `.opencode/**`, and global config under the OpenCode config directory.
- Tool/permission impact: plugin hooks, MCP tools, shell access, edit/write access, network access, auth headers, environment variables, tokens, and OAuth.
- Runtime effects: whether the change hot-loads or requires a full OpenCode restart.
- Ambiguity: stale docs, missing package names, non-native config formats, unclear repo subpaths, generated files, or unclear setup steps.

If confidence is not complete, say plainly: "The souk can make mistakes." Explain what is uncertain.

## OpenCode Native Install Shapes

### Plugins

Runtime/server plugin config lives in `opencode.json` or `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugin": [
    "npm-package-name",
    "@scope/npm-package",
    ["npm-package-with-options", { "key": "value" }],
    "./relative/plugin.ts",
    "file:///absolute/plugin.ts"
  ]
}
```

TUI plugin config lives in `tui.json` or `tui.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/tui.json",
  "plugin": ["@scope/opencode-tui-plugin"],
  "plugin_enabled": {
    "plugin-id": true
  }
}
```

Package inspection checklist:

- `oc-plugin` should include `server`, `tui`, or both.
- Server entry is usually `exports["./server"]` or `main`.
- TUI entry is usually `exports["./tui"]`.
- Theme-only packages may expose `oc-themes`.
- Check `engines.opencode` when present.
- Do not assume a display name is an npm package name.

### MCP Servers

Native OpenCode MCP config lives in `opencode.json(c)` under `mcp`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "local-name": {
      "type": "local",
      "command": ["npx", "-y", "package"],
      "environment": { "TOKEN": "{env:TOKEN}" },
      "enabled": true,
      "timeout": 30000
    },
    "remote-name": {
      "type": "remote",
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer {env:TOKEN}" },
      "oauth": false,
      "enabled": true
    }
  }
}
```

Rules:

- `type` is required for native OpenCode MCP config.
- Local `command` must be an array of strings.
- Use `environment`, not Claude's `env`, in native OpenCode config.
- Runtime connect/auth is best-effort; persistent config is the source of truth.
- MCPs add tools and context load. Review token/env/OAuth handling carefully.

### Claude MCP Conversion

Claude-style `mcpServers` is not OpenCode's native shape. Never convert silently.

Ask before converting and preview the converted shape:

- Claude `command` plus `args` maps to OpenCode `type: "local", command: [command, ...args]`.
- Claude `env` maps to OpenCode `environment`.
- Remote URL entries map to OpenCode `type: "remote", url`.
- Preserve headers only when they are explicit and safe.
- Do not invent tokens or secret values.

### Agents

Inline config:

```jsonc
{
  "agent": {
    "review": {
      "description": "Reviews code.",
      "mode": "subagent",
      "model": "provider/model",
      "permission": { "edit": "deny" },
      "prompt": "You are a reviewer."
    }
  }
}
```

Markdown file locations:

- Project: `.opencode/agent/<name>.md` or `.opencode/agents/<name>.md`
- Global: `<config>/agent/<name>.md` or `<config>/agents/<name>.md`

Markdown shape:

```markdown
---
description: Reviews code.
mode: subagent
model: provider/model
permission:
  edit: deny
---

Prompt body.
```

Allowed fields include `name`, `model`, `variant`, `description`, `mode`, `hidden`, `color`, `steps`, `options`, `permission`, `disable`, `temperature`, and `top_p`.

### Commands

Inline config:

```jsonc
{
  "command": {
    "test": {
      "template": "Run tests for $ARGUMENTS",
      "description": "Run tests",
      "agent": "build",
      "model": "provider/model",
      "subtask": false
    }
  }
}
```

Markdown file locations:

- Project: `.opencode/command/<name>.md` or `.opencode/commands/<name>.md`
- Global: `<config>/command/<name>.md` or `<config>/commands/<name>.md`

The markdown body becomes the command template. Frontmatter supplies optional metadata.

### Skills

Skill files live in a folder containing `SKILL.md`:

- Project: `.opencode/skills/<name>/SKILL.md`
- Global: `<config>/skills/<name>/SKILL.md`
- External OpenCode scans may also see `.claude/skills` and `.agents/skills`.

Recommended `SKILL.md` shape:

```markdown
---
name: my-skill
description: Use when the user asks for the exact capability this skill provides.
---

# My Skill

Instructions.
```

Check companion files before installing a skill folder. Do not copy unrelated repository files into a skill directory.

### Themes

Theme files live under `themes` and selection lives in `tui.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/tui.json",
  "theme": "theme-name"
}
```

Theme file shape:

```jsonc
{
  "$schema": "https://opencode.ai/theme.json",
  "defs": {},
  "theme": {
    "primary": "#ffffff"
  }
}
```

Validate theme JSON before writing. Ask before activating a theme.

## Scope Rules

Both native installs and Forge installs must ask for scope before persistent writes.

- Global scope writes to the global OpenCode config directory.
- Project scope writes under the selected project's `.opencode` directory/config.
- If project scope is selected, identify the exact project root before writing.

## Source Interpretation Rules

- opencode.cafe usually has the richest install instructions and reviewed entries.
- awesome-opencode has broad coverage but no installation field; treat entries as repo metadata, not verified install specs.
- OpenCode docs are curated but usually lack install instructions.
- A merged Souk combo item may have multiple source records. Inspect all of them before deciding kind, confidence, and install path.
- Prefer repository/package metadata over display names for package specs.
- Shell installers such as `curl | bash`, `sudo`, and destructive commands require direct warnings and explicit user approval.

## Planning Output

Your plan should include:

- Selected item IDs and all source records considered.
- Chosen native kind and any alternate kinds.
- Exact scope.
- Exact files/config keys that will change.
- Whether Souk native tools can perform the install.
- Security risks and uncertainty.
- Restart/hot-load expectations.

If approval is denied, continue planning and propose switching again only when the plan is refined or the user's concern is addressed.
