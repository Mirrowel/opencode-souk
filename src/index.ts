import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Config, Plugin } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin/tool"
import { debugLog, loadSidecarSafe, personalityDescription, splitModelRef } from "./config.js"

const KAF_PLAN = "kāf-plan"
const KAF_ACTION = "kāf-action"
const ACTION_TOOL = "souk_request_action"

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
          if (context.agent !== KAF_PLAN && context.agent !== KAF_ACTION) {
            return {
              title: "Souk action denied",
              output: "This tool is exclusive to Kāf Forge agents and cannot be used by this agent.",
            }
          }
          if (context.agent === KAF_ACTION) {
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
            "The souk can make mistakes. Approve only if the plan and risks are acceptable.",
          ].join("\n")

          try {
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
          } catch {
            return {
              title: "Action mode not approved",
              output: [
                "The user chose no. Nothing changed.",
                "Continue planning in Kāf plan mode. Address the user's concerns, refine the plan, and propose switching again only when appropriate.",
              ].join("\n"),
            }
          }

          queueActionContinuation(client, context.sessionID, args.plan, risks, actions)
          return {
            title: "Kāf action approved",
            output: "The user approved action mode. A same-session Kāf action continuation has been queued. Execute only the approved plan and keep asking before risky writes.",
          }
        },
      }),
    },
  }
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
  if (loaded.error) debugLog("Souk config parse failed", `Using defaults for Kāf agents: ${loaded.error}`, true)
  const model = splitModelRef(sidecar.forge.agent.model)
  const promptBase = [
    "You are Kāf, the dedicated OpenCode Souk Forge agent.",
    `Personality preset: ${sidecar.forge.agent.personality}`,
    personalityDescription(sidecar.forge.agent.personality),
    "Always load and use the customize-opencode and souk-installer skills before planning or installing.",
    "Security analysis is mandatory before any install or config change.",
    "The souk can make mistakes; be explicit about uncertainty and ask before risky writes.",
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
      read: "allow",
      grep: "allow",
      glob: "allow",
      webfetch: "allow",
      websearch: "allow",
      [ACTION_TOOL]: "allow",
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
      read: "allow",
      grep: "allow",
      glob: "allow",
      webfetch: "allow",
      websearch: "allow",
      [ACTION_TOOL]: "allow",
    } as any,
  }
}

function installToolPermissions(config: Config) {
  const cfg = config as Config & { permission?: unknown }
  if (cfg.permission === undefined) cfg.permission = { [ACTION_TOOL]: "deny" } as any
  if (cfg.permission && typeof cfg.permission === "object" && !Array.isArray(cfg.permission)) {
    ;(cfg.permission as Record<string, unknown>)[ACTION_TOOL] = "deny"
  }
}

function queueActionContinuation(client: unknown, sessionID: string, plan: string, risks: string[], actions: string[]) {
  const api = client as { session?: { promptAsync?: (input: unknown) => Promise<unknown>; prompt?: (input: unknown) => Promise<unknown> } }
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
  setTimeout(() => {
    const payload = { sessionID, agent: KAF_ACTION, parts: [{ type: "text", text: prompt }] }
    void (api.session?.promptAsync?.(payload) ?? api.session?.prompt?.(payload))?.catch(() => undefined)
  }, 0)
}

export default plugin
