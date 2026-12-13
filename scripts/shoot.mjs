/**
 * Capture the storefront screenshots for dsh-onebox.
 *
 * The browser is driven over the DevTools protocol because no automation
 * library is installed here: the Playwright browser binaries are on disk but
 * the package that speaks to them is not.
 *
 * Usage: node scripts/shoot.mjs <output dir>
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'

const OUT = process.argv[2] ?? path.join(process.env.TEMP, 'shots')
const VIEWPORT = { width: 1440, height: 900, deviceScaleFactor: 2 }

// --- The browser-session cookie ---------------------------------------------
// The credential store lives under the DSH home, which the harness reports.
const dshHome = process.env.DSH_HOME ?? path.join(process.env.USERPROFILE, '.dsh')
const credentialLines = fs
  .readFileSync(path.join(dshHome, '.credentials.yaml'), 'utf8')
  .split('\n')
let secret
let inBlock = false
for (const line of credentialLines) {
  if (/^\s{2}client-connection\/browser-session:/.test(line)) {
    inBlock = true
    continue
  }
  if (inBlock) {
    if (/^\s{2}\S/.test(line) && !/^\s{4}/.test(line)) break
    const match = line.match(/^\s+secret:\s*['"]?([^'"\s]+)['"]?\s*$/)
    if (match) {
      secret = match[1]
      break
    }
  }
}
if (!secret) throw new Error('no browser-session secret in the credential store')

const url = new URL(process.env.DSH_WEB_URL)
const authority = url.host
const b64 = (buf) => Buffer.from(buf).toString('base64url')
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
const signature = b64(
  crypto.createHmac('sha256', Buffer.from(secret, 'base64url')).update(body).digest(),
)
const cookieValue = `v1.${body}.${signature}`

// --- The browser ------------------------------------------------------------
// Playwright's browser downloads are cached per user; find the chromium build
// rather than hard-coding a versioned path.
const playwrightCache = path.join(process.env.USERPROFILE, 'AppData/Local/ms-playwright')
function findChromium() {
  if (!fs.existsSync(playwrightCache)) return undefined
  for (const entry of fs.readdirSync(playwrightCache)) {
    if (!entry.startsWith('chromium-')) continue
    for (const relative of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe']) {
      const candidate = path.join(playwrightCache, entry, relative)
      if (fs.existsSync(candidate)) return candidate
    }
  }
  return undefined
}
const shell = findChromium()
if (!shell) throw new Error(`no chromium under ${playwrightCache}`)

const userDir = path.join(process.env.TEMP, 'dsh-shot-profile')
fs.rmSync(userDir, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })

const port = 9340
const child = spawn(
  shell,
  [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
)
let browserLog = ''
child.stderr.on('data', (d) => {
  browserLog += d.toString()
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (res.ok) break
    } catch {}
    await sleep(500)
  }
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const target = list.find((t) => t.type === 'page')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id !== undefined) {
      const p = pending.get(msg.id)
      if (p) {
        pending.delete(msg.id)
        if (msg.error) p.reject(new Error(JSON.stringify(msg.error)))
        else p.resolve(msg.result)
      }
    }
  })
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve)
    ws.addEventListener('error', reject)
  })
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id
      pending.set(mid, { resolve, reject })
      ws.send(JSON.stringify({ id: mid, method, params }))
    })
  return { ws, send }
}

async function main() {
  const { ws, send } = await connect()

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text)
    return r.result.value
  }

  const shoot = async (name) => {
    const s = await send('Page.captureScreenshot', { format: 'png' })
    const file = path.join(OUT, name)
    fs.writeFileSync(file, Buffer.from(s.data, 'base64'))
    console.log(`saved ${name} (${Math.round(fs.statSync(file).size / 1024)} KB)`)
  }

  /**
   * Report text on screen that looks private: local paths, session ids, or
   * the account name. A shot taken from a live profile can carry any of
   * those, and the repository is public.
   */
  const scanPrivacy = async (label) => {
    const text = await evaluate('document.body.innerText')
    const findings = []
    const push = (kind, value) => findings.push(`${kind}: ${value}`)
    for (const line of text.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed) continue
      // A Windows drive letter, or a unix home path.
      const looksLikePath =
        /[A-Za-z]:/.test(trimmed) ||
        trimmed.includes('\\Users\\') ||
        trimmed.startsWith('/home/') ||
        trimmed.startsWith('/root/') ||
        trimmed.startsWith('/mnt/')
      if (looksLikePath) {
        push('path', trimmed.slice(0, 90))
        continue
      }
      if (trimmed.includes('session-')) {
        push('session id', trimmed.slice(0, 90))
        continue
      }
      if (trimmed.includes('@') && trimmed.includes('.')) {
        push('email', trimmed.slice(0, 90))
        continue
      }
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(trimmed)) {
        push('ip', trimmed.slice(0, 90))
      }
    }
    if (findings.length === 0) {
      console.log(`privacy ${label}: clean`)
    } else {
      console.log(`privacy ${label}: ${findings.length} finding(s)`)
      for (const f of findings) console.log('   !', f)
    }
    return findings
  }

  const clickText = async (text, exact = true) => {
    const r = await evaluate(`(() => {
      const nodes = [...document.querySelectorAll('a,button,[role="button"],[role="link"]')]
      const hit = nodes.find((n) => {
        const t = (n.textContent || '').trim()
        return ${exact ? `t === ${JSON.stringify(text)}` : `t.includes(${JSON.stringify(text)})`} && t.length < 40
      })
      if (!hit) return 'not found'
      hit.scrollIntoView({ block: 'center' })
      hit.click()
      return 'clicked'
    })()`)
    await sleep(3500)
    return r
  }

  /**
   * Collapse the left sidebar.
   *
   * The control is the shell's only toggle button, labelled "collapse the
   * left sidebar"; it sits in the top-right of the sidebar itself. It is
   * matched by that class rather than by its label, because the label is
   * translated and the screenshot runs in the account's language.
   */
  const collapseSidebar = async () => {
    const r = await evaluate(`(() => {
      const hit = document.querySelector('button[class*="iconButton"][class*="toggle"]')
      if (!hit) return 'not found'
      hit.click()
      return 'clicked'
    })()`)
    await sleep(1200)
    const width = await evaluate(`(() => {
      const n = document.querySelector('[class*="sidebar"]')
      return n ? Math.round(n.getBoundingClientRect().width) : -1
    })()`)
    console.log(`sidebar collapse: ${r} (width now ${width}px)`)
    return width
  }

  /** Bring the sidebar back, so its entries can be clicked again. */
  const expandSidebar = async () => {
    const r = await evaluate(`(() => {
      const hit = document.querySelector('button[class*="iconButton"][class*="toggle"]')
      if (!hit) return 'not found'
      hit.click()
      return 'clicked'
    })()`)
    await sleep(1200)
    const width = await evaluate(`(() => {
      const n = document.querySelector('[class*="sidebar"]')
      return n ? Math.round(n.getBoundingClientRect().width) : -1
    })()`)
    console.log(`sidebar expand: ${r} (width now ${width}px)`)
    return width
  }

  await send('Network.enable')
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, mobile: false })
  await send('Network.setCookie', {
    name: cookieName,
    value: cookieValue,
    domain: url.hostname,
    path: '/',
    httpOnly: true,
    sameSite: 'Strict',
  })

  await send('Page.navigate', { url: process.env.DSH_WEB_URL })
  await sleep(7000)

  // The skin must be off, or the shots show someone else's theme.
  const skin = await evaluate(`document.documentElement.getAttribute('data-ds-theme-source') || ''`)
  console.log('theme source:', skin || '(default)')

  // The sidebar carries the shell's own navigation, which a shot of the
  // plugin's surface does not need. It is collapsed once the page it leads
  // to is already open, because a collapsed sidebar hides its entries.
  // 1. The main window. An existing conversation would put the shooter's own
  //    messages in the frame, so the empty composer is what gets captured.
  await collapseSidebar()
  await shoot('01-main.png')
  await scanPrivacy('main')

  // 2. The recycle bin panel: open it first, then collapse.
  await expandSidebar()
  console.log('recycle bin:', await clickText('回收站'))
  await collapseSidebar()
  await shoot('02-recycle-bin.png')
  await scanPrivacy('recycle-bin')

  // 3. The unassigned task panel.
  await expandSidebar()
  console.log('unassigned:', await clickText('未分配任务'))
  await collapseSidebar()
  await shoot('03-unassigned.png')
  await scanPrivacy('unassigned')

  // 4. The plugin's own settings page with the switches.
  await send('Page.navigate', { url: process.env.DSH_WEB_URL })
  await sleep(6000)
  console.log('plugins:', await clickText('插件'))
  await sleep(4000)
  const opened = await evaluate(`(() => {
    const nodes = [...document.querySelectorAll('a,button,[role="button"],h1,h2,h3,span')]
    const hit = nodes.find((n) => /万宝箱/.test(n.textContent || '') && (n.textContent || '').trim().length < 40)
    if (!hit) return 'not found'
    hit.scrollIntoView({ block: 'center' })
    hit.click()
    return 'clicked'
  })()`)
  console.log('onebox:', opened)
  await sleep(4500)
  await collapseSidebar()
  await evaluate(`(async () => {
    const heading = [...document.querySelectorAll('h1,h2,h3,div,span')].find((n) => (n.textContent || '').trim() === '功能开关')
    if (heading) heading.scrollIntoView({ block: 'start' })
    await new Promise((r) => setTimeout(r, 900))
    window.scrollBy(0, -90)
    return true
  })()`)
  await sleep(1500)
  await shoot('04-switches.png')
  await scanPrivacy('switches')

  // 5. The MCP server manager. It registers as a settings section, so the
  //    shell renders it as one of the panes on the plugins page.
  const mcpNav = await evaluate(`(() => {
    const nodes = [...document.querySelectorAll('a,button,[role="button"],[role="link"]')]
    const hit = nodes.find((n) => {
      const t = (n.textContent || '').trim()
      return /MCP/.test(t) && t.length < 24
    })
    if (!hit) return 'not found'
    hit.scrollIntoView({ block: 'center' })
    hit.click()
    return 'clicked: ' + hit.textContent.trim()
  })()`)
  console.log('mcp nav:', mcpNav)
  if (mcpNav !== 'not found') {
    await sleep(4000)
    await shoot('05-mcp.png')
    await scanPrivacy('mcp')
  }

  ws.close()
  child.kill()
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.log('FAILED:', e.message, browserLog.slice(-400))
    child.kill()
    process.exit(1)
  })
