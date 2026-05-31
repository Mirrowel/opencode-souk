---
name: souk-installer
description: Use when Kāf or Souk is installing, appraising, converting, or securing OpenCode extensions including plugins, MCPs, agents, commands, themes, skills, tools, and ecosystem projects.
---

# Souk Installer

You are helping OpenCode Souk install or appraise an extension. Treat every install as a security-sensitive change.

## Mandatory Security Analysis

Before proposing or executing any install, analyze:

- Provenance: source URL, repository owner, package publisher, update recency, and whether the source looks official or community-maintained.
- Install method: native OpenCode config, npm package, file copy, shell command, clone/build, curl pipe, or custom script.
- File writes: every file or directory that will be created, modified, overwritten, or removed.
- Config writes: `opencode.json`, `opencode.jsonc`, `tui.json`, `tui.jsonc`, `.opencode/**`, global `~/.config/opencode/**`.
- Tool/permission impact: new plugin hooks, MCP tools, shell access, edit/write access, network access, auth headers, env variables, tokens, OAuth.
- Runtime effects: whether the change is hot-loaded or requires OpenCode restart.
- Ambiguity: stale docs, missing package names, non-native config formats, or unclear setup steps.

If confidence is not complete, say plainly: "The souk can make mistakes." Explain what is uncertain.

## OpenCode Install Shapes

Plugins:

```jsonc
{
  "plugin": [
    "npm-package-name",
    ["npm-package-with-options", { "key": "value" }],
    "./local-plugin.ts"
  ]
}
```

MCP servers:

```jsonc
{
  "mcp": {
    "name": {
      "type": "local",
      "command": ["npx", "-y", "package"],
      "enabled": true
    },
    "remote-name": {
      "type": "remote",
      "url": "https://example.com/mcp",
      "enabled": true
    }
  }
}
```

Agents:

- Project: `.opencode/agent/<name>.md` or `.opencode/agents/<name>.md`
- Global: `~/.config/opencode/agent/<name>.md` or `~/.config/opencode/agents/<name>.md`

Commands:

- Project: `.opencode/command/<name>.md` or `.opencode/commands/<name>.md`
- Global: `~/.config/opencode/command/<name>.md` or `~/.config/opencode/commands/<name>.md`

Skills:

- Project: `.opencode/skills/<name>/SKILL.md`
- Global: `~/.config/opencode/skills/<name>/SKILL.md`

Themes:

- Prefer OpenCode TUI theme install/config mechanisms when available.
- If writing config, preview exact `tui.jsonc` changes.

## Claude MCP Conversion

Claude-style `mcpServers` is not OpenCode's native shape. Never convert it silently.

Ask before converting, then map carefully:

- Claude `command` + `args` -> OpenCode `type: "local", command: [command, ...args]`
- Claude env -> OpenCode `environment`
- Remote URLs -> OpenCode `type: "remote", url`

## Planning Rules

In Kāf plan mode:

- Do not edit, write, patch, run install commands, or mutate config.
- MCP tools are allowed for research, inspection, and appraisal. Do not use MCP tools to mutate files, config, accounts, remote services, or project state before action approval.
- Produce a plan and security analysis first.
- Use `souk_request_action` only when the plan is concrete enough for approval.
- If approval is denied, continue planning and propose switching again only when appropriate.

In Kāf action mode:

- Execute only the approved plan.
- Ask before risky writes, command execution, or expanding scope.
- Stop if new risk appears and return to explanation/approval.
