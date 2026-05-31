import assert from "node:assert/strict"
import { mkdtempSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const { CacheFile, emptyConfig } = await import("../dist/config.js")
const { loadRegistry, registryTestHooks } = await import("../dist/registry.js")

const CAFE_URL = "https://curious-quail-727.convex.cloud/api/query"
const AWESOME_URL = "https://raw.githubusercontent.com/awesome-opencode/awesome-opencode/main/dist/registry.json"
const DOCS_URL = "https://raw.githubusercontent.com/anomalyco/opencode/dev/packages/web/src/content/docs/ecosystem.mdx"

const cafeResponse = await fetch(CAFE_URL, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ path: "extensions:listAllApproved", args: {}, format: "json" }),
})
assert.equal(cafeResponse.ok, true, `cafe fetch failed: ${cafeResponse.status}`)
const cafeJson = await cafeResponse.json()
const cafeRaw = Array.isArray(cafeJson.value) ? cafeJson.value : []
const cafeItems = cafeRaw.map(registryTestHooks.normalizeCafe).filter(Boolean)

const awesomeResponse = await fetch(AWESOME_URL)
assert.equal(awesomeResponse.ok, true, `awesome fetch failed: ${awesomeResponse.status}`)
const awesomeRaw = await awesomeResponse.json()
assert.equal(Array.isArray(awesomeRaw), true, "awesome registry root should be an array")
const awesomeItems = awesomeRaw.map(registryTestHooks.normalizeAwesome).filter(Boolean)

const docsResponse = await fetch(DOCS_URL)
assert.equal(docsResponse.ok, true, `docs fetch failed: ${docsResponse.status}`)
const docsMarkdown = await docsResponse.text()
const docsRows = docsMarkdown.split(/\r?\n/).filter((line) => /^\|\s*\[[^\]]+\]\([^)]+\)\s*\|\s*[^|]+\|/.test(line))
const docsItems = registryTestHooks.parseDocs(docsMarkdown)

assert.equal(cafeRaw.length, 55, "opencode.cafe raw approved count changed")
assert.equal(cafeItems.length, 55, "opencode.cafe normalized count")
assert.equal(awesomeRaw.length, 111, "awesome-opencode raw count changed")
assert.equal(awesomeItems.length, 111, "awesome-opencode normalized count")
assert.equal(docsRows.length, 50, "OpenCode docs ecosystem table count changed")
assert.equal(docsItems.length, 50, "OpenCode docs normalized count")

for (const item of [...cafeItems, ...awesomeItems, ...docsItems]) {
  assert.ok(item.name, `missing name: ${JSON.stringify(item)}`)
  assert.notEqual(item.kind, undefined, `missing kind: ${item.name}`)
  assert.equal(Array.isArray(item.sources), true, `missing source provenance: ${item.name}`)
  assert.ok(item.sources.length >= 1, `empty source provenance: ${item.name}`)
  assert.equal(item.sources[0].source, item.source, `primary source ref mismatch: ${item.name}`)
}

const awesomeKinds = countBy(awesomeItems, (item) => item.kind)
assert.equal(awesomeKinds.plugin, 68, "awesome plugin classification")
assert.equal(awesomeKinds.project, 32, "awesome project classification")
assert.equal(awesomeKinds.agent, 4, "awesome agent classification")
assert.equal(awesomeKinds.theme, 4, "awesome theme classification")
assert.equal(awesomeKinds.resource, 3, "awesome resource classification")
assert.equal(awesomeItems.some((item) => item.name === "Agent Memory"), true, "awesome displayName should be used")
assert.equal(awesomeItems.some((item) => item.repoUrl?.includes("opencode-agent-memory")), true, "awesome repoUrl should be used")

const allRawItems = [...cafeItems, ...awesomeItems, ...docsItems]
const deduped = registryTestHooks.dedupe(allRawItems)
assert.ok(deduped.length < allRawItems.length, "dedupe should merge overlapping source entries")
assert.ok(deduped.length > 150, "dedupe should not over-merge unrelated entries")

const antigravity = findByRepo(deduped, "github.com", "opencode-antigravity-auth")
assert.ok(antigravity, "expected opencode-antigravity-auth combo item")
assert.ok(new Set(antigravity.sources.map((source) => source.source)).size >= 2, "antigravity should preserve multiple sources")

const portal = findByRepo(deduped, "github.com", "portal")
assert.ok(portal, "expected portal/OpenPortal combo item")
assert.ok(portal.alternateKinds.includes("project") || portal.kind === "project" || portal.kind === "app", "portal should preserve app/project classification")

const opencodePty = findByRepo(deduped, "github.com", "opencode-pty")
assert.ok(opencodePty, "expected opencode-pty combo item")
assert.ok(opencodePty.sources.length >= 1, "opencode-pty should retain source records")

const cache = CacheFile.parse({
  version: 1,
  fetchedAt: new Date().toISOString(),
  items: deduped,
  errors: {},
  sourceStatus: {
    "opencode-cafe": { enabled: true, status: "fetched", rawCount: cafeRaw.length, normalizedCount: cafeItems.length, warnings: [] },
    "awesome-opencode": { enabled: true, status: "fetched", rawCount: awesomeRaw.length, normalizedCount: awesomeItems.length, warnings: [] },
    "opencode-docs": { enabled: true, status: "fetched", rawCount: docsRows.length, normalizedCount: docsItems.length, warnings: [] },
  },
})
assert.equal(cache.items.length, deduped.length, "cache schema should accept deduped combo items")

const config = emptyConfig()
assert.equal(config.sources.opencode_docs.url, DOCS_URL, "default docs URL should be canonical anomalyco raw URL")
process.env.OPENCODE_CONFIG_DIR = mkdtempSync(join(tmpdir(), "opencode-souk-registry-"))
const loaded = await loadRegistry(config, { force: true })
assert.equal(loaded.sourceStatus["opencode-cafe"]?.rawCount, 55, "loadRegistry cafe raw count")
assert.equal(loaded.sourceStatus["awesome-opencode"]?.rawCount, 111, "loadRegistry awesome raw count")
assert.equal(loaded.sourceStatus["opencode-docs"]?.rawCount, 50, "loadRegistry docs raw count")
assert.equal(loaded.sourceStatus["awesome-opencode"]?.normalizedCount, 111, "loadRegistry awesome normalized count")
assert.equal(loaded.items.length, deduped.length, "loadRegistry deduped count should match direct parser")

console.log(JSON.stringify({
  raw: { cafe: cafeRaw.length, awesome: awesomeRaw.length, docs: docsRows.length, total: allRawItems.length },
  normalized: { cafe: cafeItems.length, awesome: awesomeItems.length, docs: docsItems.length },
  deduped: deduped.length,
  loadRegistry: { deduped: loaded.items.length, cacheDir: process.env.OPENCODE_CONFIG_DIR },
  kinds: countBy(deduped, (item) => item.kind),
  multiSourceItems: deduped.filter((item) => item.sources.length > 1).length,
}, null, 2))

function countBy(items, fn) {
  return items.reduce((acc, item) => {
    const key = fn(item)
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})
}

function findByRepo(items, host, repoName) {
  return items.find((item) => [item.repoUrl, ...item.sources.map((source) => source.repoUrl)].filter(Boolean).some((url) => url.toLowerCase().includes(host) && url.toLowerCase().includes(repoName)))
}
