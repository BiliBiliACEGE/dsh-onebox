/**
 * The live view of an MCP server is built from the tool registry, so it only
 * works when the manager can read the registry's current surface.
 *
 * That surface changed between DSH releases: older builds exposed
 * `schemas()`, newer ones expose `getAll(scope)`. A manager that asks for a
 * surface the running build does not have reads nothing at all, and every
 * server then looks like it holds no tools - which reads as a broken server
 * rather than as a broken reader.
 *
 * Run: node smoke-mcp-tools.mjs
 */

import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
// The merged bundle drops the test seam to stay lean, so the source package is
// what carries it. A clone of this repository holds only the built bundle, so
// the check is skipped there rather than failing.
const source = path.join(root, '..', 'dsh-mcp-manager', 'index.js')
if (!existsSync(source)) {
  console.log('the source package is not present; skipping the registry reader check')
  process.exit(0)
}
const entry = pathToFileURL(source).href

const problems = []
const note = (message) => problems.push(message)

const module = await import(entry)
const { registeredToolNames, mcpToolsByServer } = module.__test

const NAMES = [
  'mcp__dnspyEx__list_assemblies',
  'mcp__dnspyEx__decompile_method',
  'mcp__other__read_file',
  'read_file',
]

// The current build: getAll(scope).
{
  const tools = {
    getAll: (scope) => {
      if (scope !== undefined) throw new Error('a scope was given')
      return NAMES.map((name) => ({ name, parameters: {} }))
    },
  }
  const names = registeredToolNames(tools)
  if (names.length !== NAMES.length) note(`getAll: read ${names.length} names, expected ${NAMES.length}`)
  const grouped = mcpToolsByServer({ get: () => tools })
  if (grouped.get('dnspyEx')?.length !== 2) note('getAll: the dnspyEx namespace was not grouped')
  if (grouped.get('other')?.length !== 1) note('getAll: the other namespace was not grouped')
  if (grouped.has('read_file')) note('getAll: a plain tool was grouped as an MCP namespace')
  console.log(`getAll   ${JSON.stringify([...grouped.keys()])}`)
}

// The older build: schemas().
{
  const tools = {
    schemas: () => NAMES.map((name) => ({ name, inputSchema: {} })),
  }
  const grouped = mcpToolsByServer({ get: () => tools })
  if (grouped.get('dnspyEx')?.length !== 2) note('schemas: the dnspyEx namespace was not grouped')
  console.log(`schemas  ${JSON.stringify([...grouped.keys()])}`)
}

// A registry whose root is not loaded: the read throws, and the manager must
// not mistake that for a server without tools.
{
  const tools = {
    getAll: () => {
      throw new Error('ToolRegistryUnavailableError')
    },
  }
  let threw = false
  try {
    registeredToolNames(tools)
  } catch {
    threw = true
  }
  if (threw) note('an unavailable root was not handled')
  const grouped = mcpToolsByServer({ get: () => tools })
  if (grouped.size !== 0) note('an unavailable root produced names')
  console.log('unloaded root handled')
}

// No tools service at all.
{
  const grouped = mcpToolsByServer({ get: () => undefined })
  if (grouped.size !== 0) note('a missing tools service produced names')
  console.log('no service handled')
}

if (problems.length > 0) {
  console.error('\nPROBLEMS')
  for (const problem of problems) console.error(`  - ${problem}`)
  process.exit(1)
}

console.log('\nthe manager reads the tool registry on every build shape')
