/**
 * Assert that a packed copy of the plugin carries the behaviour it claims.
 *
 * A release asset is built by copying files, and a copy can silently miss a
 * file or take a stale one. This checks the things that were fixed against a
 * bug report, so a package that predates one of them is caught before it is
 * handed out.
 *
 * Usage: node scripts/check-package.cjs [package directory]
 *        (defaults to the repository root, i.e. the built files in place)
 */
const fs = require('node:fs')
const path = require('node:path')

const root = process.argv[2] ?? path.join(__dirname, '..')

const read = (name) => {
  const file = path.join(root, name)
  if (!fs.existsSync(file)) {
    console.log(`FAIL missing ${name}`)
    process.exit(1)
  }
  return fs.readFileSync(file, 'utf8')
}

const index = read('index.js')
const client = read('client.js')

const checks = [
  // The tool registry has carried two shapes; the manager must read both, or
  // every server reports as connected with no tools.
  ['registry reader handles getAll()', index.includes('tools.getAll?.()')],
  ['registry reader handles schemas()', index.includes('tools.schemas?.()')],
  // A Host started from the desktop has no DSH_PROFILE_DIR, so the switch
  // state must resolve its path from profileContext or nothing persists.
  ['profile resolves from profileContext', index.includes("ctx?.get?.('profileContext')")],
  // The MCP page needs its own padding once it is a main view.
  ['MCP page carries its own padding', client.includes('mcpm_page')],
  // The MCP page must be reachable at all.
  ['MCP page has a sidebar entry', client.includes("name: 'sidebar.panellist'")],
  // User-facing copy names the plugin the way it is published.
  ['switch panel names the plugin', client.includes('DSH OneBox')],
]

let failed = 0
for (const [label, ok] of checks) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`)
  if (!ok) failed += 1
}

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`)
  process.exit(1)
}
console.log('\nthe package carries every fix it should')
