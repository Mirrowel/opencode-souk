import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const temp = mkdtempSync(join(tmpdir(), "opencode-souk-install-"))
process.env.OPENCODE_CONFIG_DIR = temp

const { RegistryItem } = await import("../dist/config.js")
const { nativeInstall, previewNativeInstall } = await import("../dist/install.js")

const settings = { default_scope: "ask", conflict_policy: "refuse", allow_claude_mcp_conversion: "ask", runtime_mcp_connect: false }
const scope = { kind: "global" }

const plugin = item({
  id: "test:plugin",
  kind: "plugin",
  name: "Test Plugin",
  install: { type: "plugin", spec: "opencode-test-plugin", verified: true },
  installationMarkdown: '{ "plugin": ["opencode-test-plugin"] }',
})
let preview = await previewNativeInstall([plugin], scope, settings)
assert.equal(preview.supported, true, "plugin preview supported")
let result = await nativeInstall({}, [plugin], scope, {}, settings)
assert.equal(result.failed.length, 0, "plugin install should not fail")
const backupLine = result.installed.find((line) => line.startsWith("Pre-install backup created at "))
assert.ok(backupLine, "native installs should create a pre-install backup")
const backupPath = backupLine.replace("Pre-install backup created at ", "")
assert.equal(existsSync(join(backupPath, "manifest.json")), true, "pre-install backup manifest should exist")
assert.match(readFileSync(join(temp, "opencode.jsonc"), "utf8"), /opencode-test-plugin/, "plugin spec should be written")

const mcp = item({
  id: "test:mcp",
  kind: "mcp",
  name: "Test MCP",
  installationMarkdown: '{ "mcp": { "demo": { "type": "local", "command": ["npx", "-y", "demo-mcp"] } } }',
})
preview = await previewNativeInstall([mcp], scope, settings)
assert.equal(preview.supported, true, "mcp preview supported")
result = await nativeInstall({}, [mcp], scope, {}, settings)
assert.equal(result.failed.length, 0, "mcp install should not fail")
assert.match(readFileSync(join(temp, "opencode.jsonc"), "utf8"), /demo-mcp/, "mcp command should be written")

const claudeMcp = item({
  id: "test:claude-mcp",
  kind: "mcp",
  name: "Claude MCP",
  installationMarkdown: '{ "mcpServers": { "demo2": { "command": "node", "args": ["server.js"] } } }',
})
preview = await previewNativeInstall([claudeMcp], scope, { ...settings, allow_claude_mcp_conversion: "never" })
assert.equal(preview.supported, false, "Claude MCP conversion should respect disabled setting")
result = await nativeInstall({}, [claudeMcp], scope, { confirm: async () => true }, settings)
assert.equal(result.failed.length, 0, "approved Claude MCP conversion should install")
assert.match(readFileSync(join(temp, "opencode.jsonc"), "utf8"), /server\.js/, "converted Claude MCP command should be written")

const agent = item({
  id: "test:agent",
  kind: "agent",
  name: "Review Agent",
  installationMarkdown: '```md\n---\ndescription: Reviews things\nmode: subagent\n---\n\nReview carefully.\n```',
})
preview = await previewNativeInstall([agent], scope, settings)
assert.equal(preview.supported, true, "agent markdown preview supported")
result = await nativeInstall({}, [agent], scope, {}, settings)
assert.equal(result.failed.length, 0, "agent install should not fail")
assert.match(result.installed.join("\n"), /installed agent/, "agent install result")

const command = item({
  id: "test:command",
  kind: "command",
  name: "Ship Command",
  installationMarkdown: '```md\n---\ndescription: Ships it\n---\n\nRun deployment for $ARGUMENTS\n```',
})
preview = await previewNativeInstall([command], scope, settings)
assert.equal(preview.supported, true, "command markdown preview supported")
result = await nativeInstall({}, [command], scope, {}, settings)
assert.equal(result.failed.length, 0, "command install should not fail")

const skill = item({
  id: "test:skill",
  kind: "skill",
  name: "Careful Skill",
  installationMarkdown: '```md\n---\nname: careful-skill\ndescription: Use when testing Souk skill installation.\n---\n\n# Careful Skill\n```',
})
preview = await previewNativeInstall([skill], scope, settings)
assert.equal(preview.supported, true, "skill markdown preview supported")
result = await nativeInstall({}, [skill], scope, {}, settings)
assert.equal(result.failed.length, 0, "skill install should not fail")

const theme = item({
  id: "test:theme",
  kind: "theme",
  name: "Test Theme",
  installationMarkdown: '```json\n{ "theme": { "primary": "#ffffff" } }\n```',
})
preview = await previewNativeInstall([theme], scope, settings)
assert.equal(preview.supported, true, "theme JSON preview supported")
result = await nativeInstall({}, [theme], scope, { confirm: async () => false }, settings)
assert.equal(result.failed.length, 0, "theme install should not fail")

console.log(JSON.stringify({ temp, verified: ["plugin", "mcp", "claude-mcp", "agent", "command", "skill", "theme"] }, null, 2))

function item(input) {
  return RegistryItem.parse({
    source: "opencode-cafe",
    sourceType: "test",
    confidence: "partial",
    description: "test item",
    repoUrl: undefined,
    homepageUrl: undefined,
    tags: [],
    aliases: [],
    alternateKinds: [],
    sources: [],
    warnings: [],
    ...input,
  })
}
