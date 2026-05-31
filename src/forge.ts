import type { TuiPluginApi } from "@opencode-ai/plugin/tui"
import type { RegistryItem, ScopeChoice, SidecarConfig } from "./config.js"
import { debugLog, personalityDescription, splitModelRef } from "./config.js"
import { scopeLabel } from "./install.js"

type ApiResult<T> = T | { data?: T }

export async function openForge(api: TuiPluginApi, config: SidecarConfig, items: RegistryItem[], scope: ScopeChoice) {
  debugLog("Forge open start", `${items.length} item(s) -> ${scopeLabel(scope)}; model=${config.forge.agent.model}; variant=${config.forge.agent.variant ?? "default"}`)
  const model = splitModelRef(config.forge.agent.model)
  const title = items.length === 1 ? `Souk Forge: ${items[0]?.name ?? "item"}` : `Souk Forge: ${items.length} items`
  const client = api.client as unknown as {
    session?: {
      create?: (input: unknown) => Promise<ApiResult<{ id: string }>>
      promptAsync?: (input: unknown) => Promise<unknown>
      prompt?: (input: unknown) => Promise<unknown>
    }
  }
  if (!client.session?.create || (!client.session.promptAsync && !client.session.prompt)) {
    throw new Error("This OpenCode build does not expose session create/prompt APIs to TUI plugins.")
  }
  const created = unwrap(await client.session.create({
    title,
    agent: "kāf-plan",
    ...(model ? { model: { providerID: model.providerID, id: model.modelID, variant: config.forge.agent.variant } } : {}),
    permission: planPermission(),
  }))
  if (!created?.id) throw new Error("Failed to create Souk Forge session.")
  const prompt = forgePrompt(config, items, scope)
  const payload = {
    sessionID: created.id,
    agent: "kāf-plan",
    ...(model ? { model: { providerID: model.providerID, modelID: model.modelID }, variant: config.forge.agent.variant } : {}),
    parts: [{ type: "text", text: prompt }],
  }
  if (client.session.promptAsync) await client.session.promptAsync(payload)
  else await client.session.prompt?.(payload)
  api.route.navigate("session", { sessionID: created.id })
  debugLog("Forge open complete", created.id)
  return created.id
}

function forgePrompt(config: SidecarConfig, items: RegistryItem[], scope: ScopeChoice) {
  return [
    "You are Kāf, the dedicated OpenCode Souk Forge agent.",
    "",
    "Before doing anything else, load these skills with the skill tool:",
    "- customize-opencode",
    "- souk-installer",
    "",
    `Personality preset: ${config.forge.agent.personality}`,
    personalityDescription(config.forge.agent.personality),
    "",
    "You are in PLAN MODE. You must not edit files, write config, run install commands, or mutate the system yet.",
    "You may use MCP tools for research, inspection, and appraisal in plan mode when available. Do not use MCP tools to mutate files, config, accounts, remote services, or project state before action approval.",
    "Analyze security first. Inspect provenance, install scripts, requested permissions, config writes, network/token handling, and stale docs risk.",
    "When and only when you have a clear plan, call souk_request_action to ask the user yes/no before action mode.",
    "If the user says no, continue planning and propose switching again only when appropriate.",
    "",
    `Requested scope: ${scopeLabel(scope)}`,
    "Selected items:",
    JSON.stringify(items, null, 2),
  ].join("\n")
}

function planPermission() {
  return [
    { permission: "edit", pattern: "*", action: "deny" },
    { permission: "write", pattern: "*", action: "deny" },
    { permission: "patch", pattern: "*", action: "deny" },
    { permission: "bash", pattern: "*", action: "deny" },
    { permission: "skill", pattern: "*", action: "allow" },
    { permission: "read", pattern: "*", action: "allow" },
    { permission: "grep", pattern: "*", action: "allow" },
    { permission: "glob", pattern: "*", action: "allow" },
    { permission: "webfetch", pattern: "*", action: "allow" },
    { permission: "websearch", pattern: "*", action: "allow" },
    { permission: "souk_request_action", pattern: "*", action: "allow" },
    { permission: "souk_registry_search", pattern: "*", action: "allow" },
    { permission: "souk_native_preview", pattern: "*", action: "allow" },
    { permission: "souk_native_install", pattern: "*", action: "deny" },
  ]
}

function unwrap<T>(result: ApiResult<T>): T {
  if (result && typeof result === "object" && "data" in result) return (result as { data?: T }).data as T
  return result as T
}
