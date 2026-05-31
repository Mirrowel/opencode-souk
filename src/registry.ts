import type { CacheFile, Confidence, ItemKind, RegistryItem, SidecarConfig } from "./config.js"
import { CacheFile as CacheSchema, debugLog, loadCache, saveCache } from "./config.js"

type FetchResult = {
  source: string
  items: RegistryItem[]
  error?: string
}

export async function loadRegistry(config: SidecarConfig, options: { force?: boolean } = {}): Promise<CacheFile> {
  const cached = loadCache()
  if (!options.force && cached.items.length > 0) {
    debugLog("Registry cache hit", `${cached.items.length} item(s); fetched=${cached.fetchedAt ?? "never"}`)
    return cached
  }
  const started = Date.now()
  const fetches: Promise<FetchResult>[] = [
    config.sources.opencode_cafe.enabled ? fetchCafe(config.sources.opencode_cafe.url) : Promise.resolve({ source: "opencode-cafe", items: [] }),
    config.sources.awesome_opencode.enabled ? fetchAwesome(config.sources.awesome_opencode.url) : Promise.resolve({ source: "awesome-opencode", items: [] }),
    config.sources.opencode_docs.enabled ? fetchDocs(config.sources.opencode_docs.url) : Promise.resolve({ source: "opencode-docs", items: [] }),
  ]
  const results = await Promise.allSettled(fetches)

  const items: RegistryItem[] = []
  const errors: Record<string, string> = {}
  for (const result of results) {
    if (result.status === "rejected") {
      errors.unknown = String(result.reason)
      continue
    }
    items.push(...result.value.items)
    if (result.value.error) errors[result.value.source] = result.value.error
  }

  const next = CacheSchema.parse({
    version: 1,
    fetchedAt: new Date().toISOString(),
    items: dedupe(items),
    errors,
  })
  debugLog("Registry refresh", `${next.items.length} item(s), ${Object.keys(errors).length} error(s), ${Date.now() - started}ms`)
  if (next.items.length > 0 || Object.keys(errors).length > 0) saveCache(next)
  return next.items.length > 0 ? next : cached
}

async function fetchCafe(url: string | undefined): Promise<FetchResult> {
  const source = "opencode-cafe"
  if (!url) return { source, items: [], error: "No URL configured" }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: "extensions:listAllApproved", args: {}, format: "json" }),
    })
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
    const json = await response.json() as unknown
    const raw = Array.isArray(json) ? json : Array.isArray((json as { value?: unknown })?.value) ? (json as { value: unknown[] }).value : []
    return { source, items: raw.map(normalizeCafe).filter(Boolean) as RegistryItem[] }
  } catch (error) {
    return { source, items: [], error: error instanceof Error ? error.message : String(error) }
  }
}

async function fetchAwesome(url: string | undefined): Promise<FetchResult> {
  const source = "awesome-opencode"
  if (!url) return { source, items: [], error: "No URL configured" }
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
    const json = await response.json() as unknown
    const list = Array.isArray(json) ? json : Array.isArray((json as { items?: unknown })?.items) ? (json as { items: unknown[] }).items : flattenRegistry(json)
    return { source, items: list.map(normalizeAwesome).filter(Boolean) as RegistryItem[] }
  } catch (error) {
    return { source, items: [], error: error instanceof Error ? error.message : String(error) }
  }
}

async function fetchDocs(url: string | undefined): Promise<FetchResult> {
  const source = "opencode-docs"
  if (!url) return { source, items: [], error: "No URL configured" }
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
    const markdown = await response.text()
    return { source, items: parseDocs(markdown) }
  } catch (error) {
    return { source, items: [], error: error instanceof Error ? error.message : String(error) }
  }
}

function normalizeCafe(raw: unknown): RegistryItem | undefined {
  if (!isRecord(raw)) return
  const name = stringValue(raw.displayName) ?? stringValue(raw.name) ?? stringValue(raw.productId)
  if (!name) return
  const sourceType = stringValue(raw.type)
  const kind = cafeKind(sourceType)
  const installation = stringValue(raw.installation)
  return {
    id: `opencode-cafe:${slug(name)}`,
    source: "opencode-cafe",
    sourceType,
    kind,
    confidence: confidenceFor(kind, installation),
    name,
    description: stringValue(raw.description) ?? "",
    repoUrl: stringValue(raw.repoUrl),
    homepageUrl: stringValue(raw.homepageUrl),
    tags: stringArray(raw.tags),
    installationMarkdown: installation,
    install: extractInstallHint(installation, kind),
    warnings: warningsFor(kind, installation),
    updatedAt: numberDate(raw.updatedAt) ?? stringValue(raw.updatedAt),
  }
}

function normalizeAwesome(raw: unknown): RegistryItem | undefined {
  if (!isRecord(raw)) return
  const name = stringValue(raw.name)
  if (!name) return
  const sourceType = stringValue(raw.type) ?? stringValue(raw.category)
  const kind = awesomeKind(sourceType, raw)
  const installation = stringValue(raw.installation)
  return {
    id: `awesome-opencode:${slug(name)}`,
    source: "awesome-opencode",
    sourceType,
    kind,
    confidence: confidenceFor(kind, installation),
    name,
    description: stringValue(raw.description) ?? stringValue(raw.tagline) ?? "",
    repoUrl: stringValue(raw.repo),
    homepageUrl: stringValue(raw.homepage),
    tags: stringArray(raw.tags),
    installationMarkdown: installation,
    install: extractInstallHint(installation, kind) ?? (kind === "plugin" ? { type: "plugin", spec: name, reason: "Awesome registry plugin entry" } : undefined),
    warnings: warningsFor(kind, installation),
  }
}

function parseDocs(markdown: string): RegistryItem[] {
  const lines = markdown.split(/\r?\n/)
  let section = "unknown"
  const items: RegistryItem[] = []
  for (const line of lines) {
    const header = /^##\s+(.+)$/.exec(line)
    if (header) {
      section = header[1]?.trim().toLowerCase() ?? "unknown"
      continue
    }
    const row = /^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*([^|]+)\|/.exec(line)
    if (!row) continue
    const name = row[1]?.trim()
    const repo = row[2]?.trim()
    if (!name) continue
    const kind = docsKind(section)
    items.push({
      id: `opencode-docs:${slug(name)}`,
      source: "opencode-docs",
      sourceType: section,
      kind,
      confidence: kind === "plugin" ? "partial" : "unmapped",
      name,
      description: row[3]?.trim() ?? "",
      repoUrl: repo,
      tags: [],
      warnings: kind === "plugin" ? ["Docs entry does not always include a package spec; inspect before installing."] : ["Docs ecosystem entries may need Forge or manual installation."],
    })
  }
  return items
}

function extractInstallHint(text: string | undefined, kind: ItemKind) {
  if (!text) return undefined
  const plugin = /["']plugin["']\s*:\s*\[\s*["']([^"']+)["']/m.exec(text)
  if (plugin?.[1]) return { type: "plugin" as const, spec: plugin[1], reason: "Found opencode plugin config snippet" }
  const barePlugin = /opencode\s+(?:plugin|plug)\s+([^\s`]+)/m.exec(text)
  if (barePlugin?.[1]) return { type: "plugin" as const, spec: barePlugin[1], reason: "Found opencode plugin install command" }
  const mcp = /["']mcp["']\s*:\s*\{/m.exec(text)
  if (mcp) return { type: "mcp" as const, reason: "Found opencode mcp config snippet" }
  if (kind === "plugin" && /^(@?[\w.-]+\/[\w.-]+|@?[\w.-]+)$/.test(text.trim())) return { type: "plugin" as const, spec: text.trim() }
  return undefined
}

function confidenceFor(kind: ItemKind, installation: string | undefined): Confidence {
  if (kind === "plugin" && extractInstallHint(installation, kind)?.spec) return "verified"
  if (["plugin", "mcp", "agent", "command", "theme", "skill"].includes(kind) && installation) return "partial"
  if (["tool", "app", "project", "resource"].includes(kind)) return "unmapped"
  return "unvetted"
}

function warningsFor(kind: ItemKind, installation: string | undefined) {
  const warnings: string[] = []
  if (!installation) warnings.push("No installation instructions were found in the source.")
  if (installation && /curl\s+[^|]+\|\s*(?:sh|bash)|rm\s+-rf|sudo\s+/i.test(installation)) warnings.push("Installation text contains shell commands that need security review.")
  if (["tool", "app", "project", "resource", "unknown"].includes(kind)) warnings.push("This item is not a deterministic native install target yet; use Forge if needed.")
  return warnings
}

function cafeKind(type: string | undefined): ItemKind {
  if (type === "mcp-server") return "mcp"
  if (type === "slash-command") return "command"
  if (type === "plugin" || type === "theme" || type === "tool") return type
  if (type === "web-view" || type === "fork") return "project"
  return "unknown"
}

function awesomeKind(type: string | undefined, raw: Record<string, unknown>): ItemKind {
  const normalized = (type ?? "").toLowerCase()
  if (normalized === "plugins") return "plugin"
  if (normalized === "themes") return "theme"
  if (normalized === "agents") return "agent"
  if (normalized === "commands") return "command"
  if (normalized === "resources") return "resource"
  if (normalized === "projects") return "project"
  const haystack = `${stringValue(raw.name) ?? ""} ${stringValue(raw.description) ?? ""} ${stringArray(raw.tags).join(" ")}`.toLowerCase()
  if (haystack.includes("mcp")) return "mcp"
  return "unknown"
}

function docsKind(section: string): ItemKind {
  if (section.includes("plugin")) return "plugin"
  if (section.includes("agent")) return "agent"
  if (section.includes("theme")) return "theme"
  if (section.includes("command")) return "command"
  return "project"
}

function flattenRegistry(raw: unknown): unknown[] {
  if (!isRecord(raw)) return []
  return Object.entries(raw).flatMap(([type, value]) => Array.isArray(value) ? value.map((entry) => isRecord(entry) ? { ...entry, type } : entry) : [])
}

function dedupe(items: RegistryItem[]) {
  const map = new Map<string, RegistryItem>()
  for (const item of items) {
    const key = `${item.repoUrl ?? item.name}:${item.kind}`.toLowerCase()
    const existing = map.get(key)
    if (!existing) {
      map.set(key, item)
      continue
    }
    map.set(key, {
      ...existing,
      tags: Array.from(new Set([...existing.tags, ...item.tags])),
      warnings: Array.from(new Set([...existing.warnings, ...item.warnings])),
      installationMarkdown: existing.installationMarkdown ?? item.installationMarkdown,
      install: existing.install ?? item.install,
    })
  }
  return Array.from(map.values()).sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()) : []
}

function numberDate(value: unknown) {
  return typeof value === "number" ? new Date(value).toISOString() : undefined
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9@._/-]+/g, "-").replace(/^-+|-+$/g, "")
}
