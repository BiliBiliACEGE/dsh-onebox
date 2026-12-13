/**
 * Toggle a feature from the plugin page and report what the sidebar does.
 *
 * The switch panel is the only writer of the feature state - it reads the
 * state on mount and writes the whole object back on every change, so a
 * write from anywhere else is overwritten. This drives the real control.
 *
 * Usage: node scripts/check-switch.mjs <feature id>
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'

const feature = process.argv[2] ?? 'mcp'
const dshHome = process.env.DSH_HOME ?? path.join(process.env.USERPROFILE, '.dsh')
const lines = fs.readFileSync(path.join(dshHome, '.credentials.yaml'), 'utf8').split('\n')
let secret
let inBlock = false
for (const line of lines) {
  if (/^\s{2}client-connection\/browser-session:/.test(line)) {
    inBlock = true
    continue
  }
  if (inBlock) {
    if (/^\s{2}\S/.test(line) && !/^\s{4}/.test(line)) break
    const m = line.match(/^\s+secret:\s*['"]?([^'"\s]+)['"]?\s*$/)
    if (m) {
      secret = m[1]
      break
    }
  }
}
const url = new URL(process.env.DSH_WEB_URL)
const authority = url.host
const b64 = (b) => Buffer.from(b).toString('base64url')
const cookieName = `dsh-auth-${b64(crypto.createHash('sha256').update(authority).digest())}`
const issuedAt = Date.now()
const body = b64(
  Buffer.from(
    JSON.stringify({
      version: 1,
      deviceKind: 'desktop',
      nonce: b64(crypto.randomBytes(16)),
      authority,
      issuedAt,
      expiresAt: issuedAt + 86400000,
    }),
    'utf8',
  ),
)
const sig = b64(crypto.createHmac('sha256', Buffer.from(secret, 'base64url')).update(body).digest())

const cache = path.join(process.env.USERPROFILE, 'AppData/Local/ms-playwright')
function findChromium() {
  for (const e of fs.readdirSync(cache)) {
    if (!e.startsWith('chromium-')) continue
    for (const r of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
      const p = path.join(cache, e, r)
      if (fs.existsSync(p)) return p
    }
  }
  return undefined
}
const userDir = path.join(process.env.TEMP, 'dsh-switch-profile')
fs.rmSync(userDir, { recursive: true, force: true })
const port = 9344
const child = spawn(
  findChromium(),
  [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: 'ignore' },
)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (res.ok) break
    } catch {}
    await sleep(500)
  }
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl)
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id !== undefined) {
      const p = pending.get(m.id)
      if (p) {
        pending.delete(m.id)
        m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result)
      }
    }
  })
  await new Promise((res, rej) => {
    ws.addEventListener('open', res)
    ws.addEventListener('error', rej)
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id
      pending.set(mid, { resolve, reject })
      ws.send(JSON.stringify({ id: mid, method, params }))
    })
  const evaluate = async (e) => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text)
    return r.result.value
  }

  await send('Network.enable')
  await send('Page.enable')
  await send('Runtime.enable')
  // Watch what the panel writes, so a failed write is visible.
  const writes = []
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data)
    if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('features/write')) {
      writes.push(`POST ${String(m.params.request.postData).slice(0, 120)}`)
    }
    if (m.method === 'Network.responseReceived' && m.params.response.url.includes('features/write')) {
      writes.push(`  -> HTTP ${m.params.response.status}`)
    }
  })
  await send('Network.setCookie', {
    name: cookieName,
    value: `v1.${body}.${sig}`,
    domain: url.hostname,
    path: '/',
    httpOnly: true,
    sameSite: 'Strict',
  })
  await send('Page.navigate', { url: process.env.DSH_WEB_URL })
  await sleep(8000)

  // The sidebar entry for the feature under test. The search is scoped to the
  // sidebar: the switch panel has a row labelled after the feature too.
  const sidebarHas = async () =>
    evaluate(`(() => {
      const sidebar = document.querySelector('[class*="sidebar"]')
      if (!sidebar) return 'no-sidebar'
      const nodes = [...sidebar.querySelectorAll('a,button,[role="button"]')]
      const labels = nodes.map((n) => (n.getAttribute('aria-label') || n.textContent || '').trim())
      return labels.some((l) => /MCP/.test(l) && l.length < 24) ? 'present' : 'absent'
    })()`)

  console.log('sidebar before:', await sidebarHas())

  // Open the plugin page and the switch panel.
  await evaluate(`(() => {
    const n = [...document.querySelectorAll('a,button,[role="button"]')].find((x) => (x.textContent||'').trim() === '插件')
    if (n) n.click()
    return true
  })()`)
  await sleep(4500)
  await evaluate(`(() => {
    const nodes = [...document.querySelectorAll('a,button,[role="button"],h1,h2,h3,span')]
    const hit = nodes.find((n) => /万宝箱/.test(n.textContent || '') && (n.textContent||'').trim().length < 40)
    if (hit) { hit.scrollIntoView({block:'center'}); hit.click() }
    return true
  })()`)
  await sleep(4500)

  // Click the switch for the feature.
  const toggled = await evaluate(`(() => {
    const row = document.querySelector('[data-feature="${feature}"]')
    if (!row) return 'no row for ${feature}'
    const sw = row.querySelector('button[role="switch"]')
    if (!sw) return 'no switch'
    const before = sw.getAttribute('aria-checked')
    sw.click()
    return 'was ' + before
  })()`)
  console.log('toggle:', toggled)
  await sleep(4000)

  console.log('sidebar after :', await sidebarHas())
  const state = await evaluate(`(() => {
    const row = document.querySelector('[data-feature="${feature}"]')
    const sw = row && row.querySelector('button[role="switch"]')
    return sw ? sw.getAttribute('aria-checked') : 'gone'
  })()`)
  console.log('switch state  :', state)
  console.log('writes        :', writes.length ? writes.join(', ') : '(none seen)')

  ws.close()
  child.kill()
  process.exit(0)
})().catch((e) => {
  console.log('FAILED:', e.message)
  child.kill()
  process.exit(1)
})
