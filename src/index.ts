import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Config, Plugin } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin/tool"
import { debugLog, debugLogData, loadSidecarSafe, personalityDescription, RegistryItem as RegistryItemSchema, splitModelRef, type RegistryItem, type ScopeChoice } from "./config.js"
import { nativeInstall, previewNativeInstall, scopeLabel } from "./install.js"
import { loadRegistry } from "./registry.js"

const KAF_PLAN = "kāf-plan"
const KAF_ACTION = "kāf-action"
const ACTION_TOOL = "souk_request_action"
const REGISTRY_SEARCH_TOOL = "souk_registry_search"
const NATIVE_PREVIEW_TOOL = "souk_native_preview"
const NATIVE_INSTALL_TOOL = "souk_native_install"
const ACTION_APPROVAL_TTL_MS = 6 * 60 * 60 * 1000

const approvedActionSessions = new Map<string, { plan: string; risks: string[]; actions: string[]; approvedAt: number }>()

const plugin: Plugin = async ({ client }) => {
  return {
    async config(config) {
      installSoukSkillPath(config)
      installKafAgents(config)
      installToolPermissions(config)
    },
    tool: {
      [ACTION_TOOL]: tool({
        description: "Kāf-only tool. Ask the user yes/no before switching a Souk Forge session from plan mode to action mode. Include security risks and planned writes/actions.",
        args: {
          plan: tool.schema.string().describe("The approved plan Kāf wants to execute."),
          security_risks: tool.schema.array(tool.schema.string()).describe("Security risks the user must review before action mode."),
          planned_actions: tool.schema.array(tool.schema.string()).describe("Concrete writes, installs, commands, or config changes planned."),
        },
        async execute(args, context) {
          debugLogData("Kāf action request tool called", { sessionID: context.sessionID, agent: context.agent, risks: args.security_risks.length, actions: args.planned_actions.length, planLength: args.plan.length })
          if (context.agent !== KAF_PLAN && context.agent !== KAF_ACTION) {
            debugLogData("Kāf action request denied", { sessionID: context.sessionID, agent: context.agent, reason: "non-Kāf agent" })
            return {
              title: "Souk action denied",
              output: "This tool is exclusive to Kāf Forge agents and cannot be used by this agent.",
            }
          }
          if (context.agent === KAF_ACTION) {
            debugLogData("Kāf action request already action", { sessionID: context.sessionID, agent: context.agent })
            return {
              title: "Already in action mode",
              output: "This Forge session is already using Kāf action mode. Continue executing only the approved plan.",
            }
          }

          const risks = args.security_risks.length ? args.security_risks : ["No specific risks were supplied. Treat this as incomplete and continue planning if unsure."]
          const actions = args.planned_actions.length ? args.planned_actions : ["No concrete actions were supplied. Do not proceed without a concrete plan."]
          const summary = [
            "Kāf is asking to switch this Souk Forge session from plan mode to action mode.",
            "",
            "Security risks:",
            ...risks.map((risk) => `- ${risk}`),
            "",
            "Planned actions:",
            ...actions.map((action) => `- ${action}`),
            "",
            "The souk can make mistakes. Souk is a map, not an oracle. Approve only if the plan and risks are acceptable.",
          ].join("\n")

          try {
            debugLogData("Kāf action approval prompt", { sessionID: context.sessionID, risks, actions })
            await context.ask({
              permission: ACTION_TOOL,
              patterns: ["Switch Kāf Forge session to action mode"],
              always: [],
              metadata: {
                title: "Approve Kāf action mode?",
                summary,
                risks,
                actions,
              },
            })
          } catch (error) {
            debugLogData("Kāf action approval denied", { sessionID: context.sessionID, error: error instanceof Error ? error.message : String(error) })
            return {
              title: "Action mode not approved",
              output: [
                "The user chose no. Nothing changed.",
                "Continue planning in Kāf plan mode. Address the user's concerns, refine the plan, and propose switching again only when appropriate.",
              ].join("\n"),
            }
          }

          approvedActionSessions.set(context.sessionID, { plan: args.plan, risks, actions, approvedAt: Date.now() })
          debugLogData("Kāf action approval recorded", { sessionID: context.sessionID, risks, actions, ttlMs: ACTION_APPROVAL_TTL_MS })
          queueActionContinuation(client, context.sessionID, args.plan, risks, actions)
          return {
            title: "Kāf action approved",
            output: "The user approved action mode. A same-session Kāf action continuation will switch this Forge session to Kāf action mode when the current turn is idle. Execute only the approved plan and keep asking before risky writes.",
          }
        },
      }),
      [REGISTRY_SEARCH_TOOL]: tool({
        description: "Kāf-only read-only tool. Search Souk's deduped registry cache/source results and return combo item metadata with all source provenance.",
        args: {
          query: tool.schema.string().describe("Search text. Matches name, description, kind, tags, source, aliases, repo URL, and install specs."),
          limit: tool.schema.number().int().min(1).max(50).default(10).describe("Maximum result count."),
          refresh: tool.schema.boolean().default(false).describe("Fetch sources before searching instead of using cache."),
        },
        async execute(args, context) {
          debugLogData("Kāf registry search called", { sessionID: context.sessionID, agent: context.agent, query: args.query, limit: args.limit, refresh: args.refresh })
          if (!isKaf(context.agent)) {
            debugLogData("Kāf registry search denied", { sessionID: context.sessionID, agent: context.agent })
            return deniedTool(REGISTRY_SEARCH_TOOL)
          }
          const loaded = loadSidecarSafe()
          const cache = await loadRegistry(loaded.config, { force: args.refresh })
          const terms = args.query.toLowerCase().split(/\s+/).filter(Boolean)
          const results = cache.items.filter((item) => terms.every((term) => registryHaystack(item).includes(term))).slice(0, args.limit)
          debugLogData("Kāf registry search result", { sessionID: context.sessionID, query: args.query, cacheItems: cache.items.length, resultCount: results.length, resultIds: results.map((item) => item.id) })
          return {
            title: `Souk registry search: ${results.length} result(s)`,
            output: JSON.stringify({ fetchedAt: cache.fetchedAt, sourceStatus: cache.sourceStatus, results }, null, 2),
          }
        },
      }),
      [NATIVE_PREVIEW_TOOL]: tool({
        description: "Kāf-only read-only tool. Preview Souk deterministic native install actions for selected registry item JSON and scope.",
        args: nativeToolArgs(),
        async execute(args, context) {
          debugLogData("Kāf native preview called", { sessionID: context.sessionID, agent: context.agent, scopeKind: args.scope_kind, projectPath: args.project_path, itemsJsonLength: args.items_json.length })
          if (!isKaf(context.agent)) {
            debugLogData("Kāf native preview denied", { sessionID: context.sessionID, agent: context.agent })
            return deniedTool(NATIVE_PREVIEW_TOOL)
          }
          const loaded = loadSidecarSafe()
          const scope = parseToolScope(args.scope_kind, args.project_path, context)
          const items = parseToolItems(args.items_json)
          debugLogData("Kāf native preview parsed", { sessionID: context.sessionID, scope: scopeLabel(scope), items: items.map(debugItem) })
          const preview = await previewNativeInstall(items, scope, loaded.config.install)
          debugLogData("Kāf native preview result", { sessionID: context.sessionID, supported: preview.supported, warningCount: preview.warnings.length })
          return {
            title: `Souk native preview: ${preview.supported ? "supported" : "unsupported"}`,
            output: [`Scope: ${scopeLabel(scope)}`, "", preview.summary, "", "Warnings:", ...preview.warnings.map((warning) => `- ${warning}`)].join("\n"),
            metadata: { supported: preview.supported, warnings: preview.warnings },
          }
        },
      }),
      [NATIVE_INSTALL_TOOL]: tool({
        description: "Kāf action-mode-only tool. Execute Souk deterministic native install actions for approved registry item JSON and scope. Prefer this over manual config edits for supported items.",
        args: nativeToolArgs(),
        async execute(args, context) {
          debugLogData("Kāf native install called", { sessionID: context.sessionID, agent: context.agent, scopeKind: args.scope_kind, projectPath: args.project_path, itemsJsonLength: args.items_json.length })
          if (context.agent !== KAF_ACTION) {
            debugLogData("Kāf native install denied", { sessionID: context.sessionID, agent: context.agent, reason: "not action mode" })
            return {
              title: "Souk native install denied",
              output: "souk_native_install is only available to Kāf action mode after the user approves souk_request_action. In plan mode, use souk_native_preview instead.",
            }
          }
          if (!hasActionApproval(context.sessionID)) {
            debugLogData("Kāf native install denied", { sessionID: context.sessionID, agent: context.agent, reason: "missing action approval" })
            return {
              title: "Souk native install denied",
              output: "This Forge session has not been approved by souk_request_action. Return to Kāf plan mode and ask for action approval before installing.",
            }
          }
          const loaded = loadSidecarSafe()
          const scope = parseToolScope(args.scope_kind, args.project_path, context)
          const items = parseToolItems(args.items_json)
          debugLogData("Kāf native install parsed", { sessionID: context.sessionID, scope: scopeLabel(scope), items: items.map(debugItem) })
          const preview = await previewNativeInstall(items, scope, loaded.config.install)
          debugLogData("Kāf native install approval prompt", { sessionID: context.sessionID, scope: scopeLabel(scope), itemCount: items.length, supported: preview.supported, warnings: preview.warnings })
          await context.ask({
            permission: NATIVE_INSTALL_TOOL,
            patterns: [`Native install ${items.length} item(s) to ${scopeLabel(scope)}`],
            always: [],
            metadata: { title: "Approve Souk native install?", scope: scopeLabel(scope), summary: preview.summary, warnings: preview.warnings },
          })
          const result = await nativeInstall({}, items, scope, {
            confirm: async (title, message) => {
              debugLogData("Kāf native install nested approval", { sessionID: context.sessionID, title, messageLength: message.length })
              await context.ask({ permission: NATIVE_INSTALL_TOOL, patterns: [title], always: [], metadata: { title, summary: message } })
              return true
            },
          }, loaded.config.install)
          debugLogData("Kāf native install result", { sessionID: context.sessionID, installed: result.installed, failed: result.failed })
          return {
            title: "Souk native install result",
            output: ["Installed:", ...result.installed.map((line) => `- ${line}`), "", "Failed:", ...result.failed.map((line) => `- ${line}`)].join("\n"),
            metadata: result,
          }
        },
      }),
    },
  }
}

function nativeToolArgs() {
  return {
    items_json: tool.schema.string().describe("JSON array of Souk RegistryItem objects, usually copied from souk_registry_search or the Forge prompt selected items."),
    scope_kind: tool.schema.enum(["global", "project"]).describe("Install scope."),
    project_path: tool.schema.string().optional().describe("Project root for project scope. Defaults to current worktree when omitted."),
  }
}

function isKaf(agent: string) {
  return agent === KAF_PLAN || agent === KAF_ACTION
}

function deniedTool(name: string) {
  return { title: "Souk tool denied", output: `${name} is exclusive to Kāf Forge agents and cannot be used by this agent.` }
}

function debugItem(item: RegistryItem) {
  return { id: item.id, name: item.name, kind: item.kind, confidence: item.confidence, source: item.source, repoUrl: item.repoUrl, install: item.install ? { type: item.install.type, spec: item.install.spec, specs: item.install.specs, name: item.install.name, verified: item.install.verified } : undefined }
}

function parseToolItems(json: string): RegistryItem[] {
  const parsed = JSON.parse(json) as unknown
  const list = Array.isArray(parsed) ? parsed : [parsed]
  return list.map((item) => RegistryItemSchema.parse(item))
}

function parseToolScope(kind: "global" | "project", projectPath: string | undefined, context: { worktree: string }): ScopeChoice {
  if (kind === "global") return { kind: "global" }
  return { kind: "project", path: projectPath?.trim() || context.worktree }
}

function registryHaystack(item: RegistryItem) {
  return [
    item.name,
    item.description,
    item.kind,
    item.confidence,
    item.source,
    item.sourceType,
    item.repoUrl,
    item.homepageUrl,
    item.install?.spec,
    ...(item.install?.specs ?? []),
    ...item.tags,
    ...item.aliases,
    ...item.alternateKinds,
    ...item.sources.flatMap((source) => [source.source, source.sourceType, source.name, source.description, source.repoUrl, source.kind, source.confidence]),
  ].filter(Boolean).join(" ").toLowerCase()
}

function installSoukSkillPath(config: Config) {
  const base = dirname(fileURLToPath(import.meta.url))
  const skillDir = join(base, "..", "src", "skill")
  const cfg = config as Config & { skills?: { paths?: string[] } }
  cfg.skills = cfg.skills ?? {}
  cfg.skills.paths = Array.from(new Set([...(cfg.skills.paths ?? []), skillDir]))
}

function installKafAgents(config: Config) {
  const loaded = loadSidecarSafe()
  const sidecar = loaded.config
  if (loaded.error) debugLog("Souk config parse failed", `Using defaults for Kāf agents: ${loaded.error}`)
  const model = splitModelRef(sidecar.forge.agent.model)
  const promptBase = [
    "You are Kāf, the dedicated OpenCode Souk Forge agent.",
    `Personality preset: ${sidecar.forge.agent.personality}`,
    personalityDescription(sidecar.forge.agent.personality),
    "Always load and use the customize-opencode and souk-installer skills before planning or installing.",
    "Security analysis is mandatory before any install or config change.",
    "The souk can make mistakes. Souk is a map, not an oracle. Be explicit about uncertainty and ask before risky writes.",
    "You may use the built-in question tool for clarification, but question answers never switch modes. Only souk_request_action may request plan-to-action transition.",
  ].join("\n")
  const cfg = config as Config & { agent?: Record<string, Record<string, unknown>> }
  cfg.agent = cfg.agent ?? {}
  cfg.agent[KAF_PLAN] = {
    description: "Kāf Forge planning agent for OpenCode Souk installs. Read-only; asks before action mode.",
    mode: "primary",
    hidden: true,
    ...(model ? { model: `${model.providerID}/${model.modelID}` } : {}),
    ...(sidecar.forge.agent.variant ? { variant: sidecar.forge.agent.variant } : {}),
    ...(sidecar.forge.agent.temperature !== undefined ? { temperature: sidecar.forge.agent.temperature } : {}),
    ...(sidecar.forge.agent.top_p !== undefined ? { top_p: sidecar.forge.agent.top_p } : {}),
    options: sidecar.forge.agent.options ?? {},
    prompt: [promptBase, "You are in plan mode. Do not edit, write, patch, run install commands, or mutate the system. You may use MCP tools for research, inspection, and appraisal, but not for mutation. Use souk_request_action when ready to ask for action mode."].join("\n\n"),
    permission: {
      edit: "deny",
      bash: "deny",
      skill: "allow",
      question: "allow",
      read: "allow",
      grep: "allow",
      glob: "allow",
      webfetch: "allow",
      websearch: "allow",
      [ACTION_TOOL]: "ask",
      [REGISTRY_SEARCH_TOOL]: "allow",
      [NATIVE_PREVIEW_TOOL]: "allow",
      [NATIVE_INSTALL_TOOL]: "deny",
    } as any,
  }
  cfg.agent[KAF_ACTION] = {
    description: "Kāf Forge action agent for approved OpenCode Souk install plans.",
    mode: "primary",
    hidden: true,
    ...(model ? { model: `${model.providerID}/${model.modelID}` } : {}),
    ...(sidecar.forge.agent.variant ? { variant: sidecar.forge.agent.variant } : {}),
    ...(sidecar.forge.agent.temperature !== undefined ? { temperature: sidecar.forge.agent.temperature } : {}),
    ...(sidecar.forge.agent.top_p !== undefined ? { top_p: sidecar.forge.agent.top_p } : {}),
    options: sidecar.forge.agent.options ?? {},
    prompt: [promptBase, "You are in action mode. Execute only the approved Souk Forge plan. Ask before risky writes, network installs, or ambiguous changes."].join("\n\n"),
    permission: {
      edit: "ask",
      bash: "ask",
      skill: "allow",
      question: "allow",
      read: "allow",
      grep: "allow",
      glob: "allow",
      webfetch: "allow",
      websearch: "allow",
      [ACTION_TOOL]: "allow",
      [REGISTRY_SEARCH_TOOL]: "allow",
      [NATIVE_PREVIEW_TOOL]: "allow",
      [NATIVE_INSTALL_TOOL]: "ask",
    } as any,
  }
}

function installToolPermissions(config: Config) {
  const cfg = config as Config & { permission?: unknown }
  if (cfg.permission === undefined) cfg.permission = { [ACTION_TOOL]: "deny" } as any
  if (cfg.permission && typeof cfg.permission === "object" && !Array.isArray(cfg.permission)) {
    ;(cfg.permission as Record<string, unknown>)[ACTION_TOOL] = "deny"
    ;(cfg.permission as Record<string, unknown>)[REGISTRY_SEARCH_TOOL] = "deny"
    ;(cfg.permission as Record<string, unknown>)[NATIVE_PREVIEW_TOOL] = "deny"
    ;(cfg.permission as Record<string, unknown>)[NATIVE_INSTALL_TOOL] = "deny"
  }
}

function queueActionContinuation(client: unknown, sessionID: string, plan: string, risks: string[], actions: string[]) {
  const api = client as { session?: { status?: (input?: unknown) => Promise<{ data?: Record<string, { type?: string }> }>; promptAsync?: (input: unknown) => Promise<unknown>; prompt?: (input: unknown) => Promise<unknown> } }
  const prompt = [
    "User approved Kāf action mode for this Souk Forge session.",
    "Execute only the approved plan below. Do not expand scope without asking.",
    "",
    "Approved plan:",
    plan,
    "",
    "Security risks acknowledged:",
    ...risks.map((risk) => `- ${risk}`),
    "",
    "Planned actions:",
    ...actions.map((action) => `- ${action}`),
  ].join("\n")
  void waitForIdleThenPrompt(api, sessionID, prompt).catch((error) => {
    debugLog("Kāf action continuation failed", error instanceof Error ? error.message : String(error))
  })
}

async function waitForIdleThenPrompt(api: { session?: { status?: (input?: unknown) => Promise<{ data?: Record<string, { type?: string }> }>; promptAsync?: (input: unknown) => Promise<unknown>; prompt?: (input: unknown) => Promise<unknown> } }, sessionID: string, prompt: string) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const status = await api.session?.status?.().catch(() => undefined)
    const current = status?.data?.[sessionID]
    if (attempt === 0 || attempt % 20 === 0 || current?.type === "idle") debugLogData("Kāf action continuation poll", { sessionID, attempt, status: current?.type ?? "unknown" })
    if (!current || current.type === "idle") {
      const payload = { sessionID, agent: KAF_ACTION, parts: [{ type: "text", text: prompt }] }
      await (api.session?.promptAsync?.(payload) ?? api.session?.prompt?.(payload))
      debugLogData("Kāf action continuation queued", { sessionID, agent: KAF_ACTION, promptLength: prompt.length })
      return
    }
    await sleep(500)
  }
  debugLog("Kāf action continuation failed", `Session ${sessionID} did not become idle before timeout.`)
}

function hasActionApproval(sessionID: string) {
  const approval = approvedActionSessions.get(sessionID)
  if (!approval) {
    debugLogData("Kāf action approval missing", { sessionID })
    return false
  }
  if (Date.now() - approval.approvedAt <= ACTION_APPROVAL_TTL_MS) {
    debugLogData("Kāf action approval valid", { sessionID, ageMs: Date.now() - approval.approvedAt })
    return true
  }
  approvedActionSessions.delete(sessionID)
  debugLogData("Kāf action approval expired", { sessionID, ageMs: Date.now() - approval.approvedAt })
  return false
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export default plugin
