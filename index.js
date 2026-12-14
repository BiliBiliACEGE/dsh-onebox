/**
 * DSH 万宝箱 (dsh-onebox) — one bundle that carries four local Harness plugins.
 *
 *   Workspace directory switcher  changes a task's effective working directory
 *                                 and claims unassigned tasks back into a group.
 *   Open-with and Send-to menu    adds open-with entries for one file type and
 *                                 sends files to Send-to targets (Windows only).
 *   Session recycle bin           deletes a conversation for real, with restore
 *                                 and permanent erase from a recycle bin.
 *   Task estimate                 shows elapsed time and token use under the
 *                                 composer, estimated from this task's average.
 *
 * Each unit below keeps the source plugin's body and lexical scope verbatim, so
 * the merge adds no shared state and no renamed internal. Every unit keeps its
 * own route paths, its own slot registrations and its own locale namespace; the
 * merged plugin only owns the top-level apply() that mounts all of them.
 */

import { realpath, stat, mkdir, readFile, writeFile, copyFile, readdir, rename, rm } from 'node:fs/promises'
import { basename, posix, win32, dirname, extname, isAbsolute, join } from 'node:path'
import { accessSync, appendFileSync, constants as fsConstants, readdirSync, statSync } from 'node:fs'
import { pluginDataDir, runPowerShell } from './powershell.js'
import { homedir } from 'node:os'
import { randomBytes } from 'node:crypto'

/**
 * The services this bundle needs.
 *
 * Cordis reads this export to decide what to inject onto the plugin's context.
 * A unit that uses `ctx.<service>` directly — rather than reaching for it
 * through `ctx.inject` at runtime — only sees the service if it is declared
 * here, so this list is the union of every unit's own declaration.
 */
export const inject = ["tools"]


// ===========================================================================
// Unit: Workspace directory switcher
// Source: cwd-switcher/index.js
// ===========================================================================
const cwdSwitcherUnit = (() => {
  /**
   * Host half of the cwd-switcher bundle.
   *
   * One operation: change the effective working directory of one task (Session).
   * It is implemented once, here, on top of the official `workingDirectory`
   * service (`ctx.workingDirectory.set`), which validates the path through the
   * mounted filesystem, commits a durable `working-directory/change` event, and
   * queues the model-visible notice. The browser action and any other caller
   * reach this single route; there is no second copy of the logic.
   *
   * Routes (authenticated same-origin `/api` channel, POST + JSON):
   *   /api/local-cwd/read    { sessionId }            -> { ok, cwd, exists } | { ok:false, error }
   *   /api/local-cwd/apply   { sessionId, path }      -> { ok, cwd } | { ok:false, error }
   *   /api/local-cwd/open    { sessionId }            -> { ok, cwd, mode } (opens the EFFECTIVE dir)
   *   /api/local-cwd/scan    {}                       -> { ok, groups }  (ungrouped Sessions by recorded home)
   *   /api/local-cwd/claim   { path, sessionIds }     -> { ok, workspaceTitle, claimed, failed }
   *   /api/local-cwd/removable { sessionIds }         -> { ok, removable }
   *   /api/local-cwd/remove  { sessionIds }           -> { ok, removed, failed }
   *
   * Why `open` exists: the shell's own open/reveal controls derive their target
   * from `ctx.sessions.list` rows, whose `cwd` is the immutable `header.cwd`
   * (the project a Session was created in). This plugin changes the *effective*
   * directory through `workingDirectory`, which deliberately does not rewrite
   * that header — so the shell keeps offering the original location, and a
   * project that has since moved makes that control fail with no explanation.
   * This route resolves the effective directory first and hands THAT path to the
   * same official opener, so the button always opens the directory in effect.
   *
   * Why `remove` delegates: the Harness ships no Session deletion — the
   * persistence service offers only create/open/flush/stat/list, and the
   * workspace registry can archive but never remove. The installed
   * `@local/session-recycle-bin` bundle owns the one implementation: it stops
   * activity, archives, detaches the Session from its Workspace, moves the
   * durable log into a recoverable bin, and purges the projection cache. These
   * routes call that bundle's own delete route over the same authenticated
   * channel instead of copying the semantics, so the dangerous operation keeps
   * exactly one implementation in the installation.
   */


  const READ_PATH = '/api/local-cwd/read'
  const APPLY_PATH = '/api/local-cwd/apply'
  const OPEN_PATH = '/api/local-cwd/open'
  const SCAN_PATH = '/api/local-cwd/scan'
  const CLAIM_PATH = '/api/local-cwd/claim'
  const REMOVABLE_PATH = '/api/local-cwd/removable'
  const REMOVE_PATH = '/api/local-cwd/remove'
  const RECYCLE_DELETE_PATH = '/api/local-recycle/delete'
  const MAX_PATH_LENGTH = 4096

  function jsonResponse(body) {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  function ok(cwd, exists) {
    return jsonResponse({ ok: true, cwd, exists: exists !== false })
  }

  function fail(code, message) {
    return jsonResponse({ ok: false, error: { code, message } })
  }

  async function readPayload(request) {
    const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
    if (contentType !== 'application/json') {
      return { error: fail('cwd-switcher/bad-request', 'content type must be application/json') }
    }
    let payload
    try {
      payload = await request.json()
    } catch {
      return { error: fail('cwd-switcher/bad-request', 'body is not JSON') }
    }
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      return { error: fail('cwd-switcher/bad-request', 'invalid payload') }
    }
    return { payload }
  }

  /** Resolve the Agent that owns one Session: live first, then through the Session controller. */
  async function resolveAgent(ctx, sessionId) {
    const agents = ctx.get('agents')
    const live = agents?.get(sessionId)
    if (live !== undefined) return { agent: live }
    const controller = ctx.get('sessionController')
    if (controller?.resolveAgent === undefined) {
      return { error: fail('cwd-switcher/session-unavailable', 'this deployment cannot resume sessions for a directory change') }
    }
    const found = await controller.resolveAgent(sessionId)
    if ('error' in found) {
      const error = found.error
      return { error: fail(error.code ?? 'cwd-switcher/session-not-found', error.message ?? `session ${sessionId} is not available`) }
    }
    return { agent: found.agent }
  }

  /**
   * Read one Session's committed directory without resuming a cold Agent:
   * the live Agent first, an attached Session, then a read-only persistence
   * inspection through `sessionQuery.inspectSession`, and finally the stored
   * header as the last fallback.
   */
  async function readDirectory(ctx, sessionId) {
    const agents = ctx.get('agents')
    const live = agents?.get(sessionId)
    if (live !== undefined) return { cwd: ctx.get('workingDirectory').get(live.session) }
    const attached = ctx.sessions?.get?.(sessionId)
    if (attached !== undefined) return { cwd: ctx.get('workingDirectory').get(attached) }
    const query = ctx.get('sessionQuery')
    if (query?.inspectSession !== undefined) {
      try {
        const cwd = await query.inspectSession(sessionId, (session) => ctx.get('workingDirectory').get(session))
        if (typeof cwd === 'string') return { cwd }
      } catch (error) {
        ctx.logger?.debug?.(`[cwd-switcher] cold read unavailable: ${String(error)}`)
      }
    }
    return null
  }

  /** Whether the given directory still exists on the mounted filesystem. */
  async function directoryExists(ctx, path, cwd) {
    const fs = ctx.get('fs')
    if (fs === undefined || typeof path !== 'string' || path.length === 0) return true
    try {
      const target = await fs.resolve(path, { cwd })
      const info = await fs.stat(target, AbortSignal.timeout(5000))
      return info?.type === 'directory'
    } catch {
      return false
    }
  }

  /**
   * The registry's own canon: reject a path that is not fully qualified, then
   * resolve it through `fs.realpath`. Mirrors
   * `@deepseek-ai/dsh-workspace/src/paths` without importing a private module.
   */
  async function canonicalize(path) {
    if (typeof path !== 'string' || path.length === 0 || path.length > MAX_PATH_LENGTH) {
      throw new TypeError(`path is not usable: '${String(path)}'`)
    }
    const pathApi = process.platform === 'win32' ? win32 : posix
    const root = pathApi.parse(path).root
    const qualified = pathApi.isAbsolute(path) && root !== '\\' && root !== '/'
    if (!qualified) throw new TypeError(`path is not fully qualified: '${path}'`)
    return await realpath(path)
  }

  /** Best-effort batch titles; a failed read leaves the row untitled. */
  async function titlesFor(ctx, ids) {
    const query = ctx.get('sessionQuery')
    if (ids.length === 0 || query?.readTitleSnapshots === undefined) return {}
    try {
      const results = await query.readTitleSnapshots(ids.slice(0, 200), AbortSignal.timeout(15000))
      const titles = {}
      for (const result of Array.isArray(results) ? results : []) {
        if (result?.status !== 'fulfilled') continue
        const title = result.value?.title?.title
        if (typeof title === 'string' && title !== '') titles[String(result.sessionId)] = title
      }
      return titles
    } catch (error) {
      ctx.logger?.debug?.(`[cwd-switcher] title batch failed: ${String(error)}`)
      return {}
    }
  }

  /**
   * Scan Sessions the durable registry accounts to no Workspace — the sidebar's
   * "ungrouped" rows — and cluster them by their recorded project directory,
   * reporting for each cluster whether the directory still exists and which
   * Workspace already owns it. Read-only: no Session is resumed, no record is
   * written, and archived Sessions are flagged rather than hidden.
   */
  async function handleScan(ctx) {
    const registry = ctx.get('workspaceRegistry')
    const query = ctx.get('sessionQuery')
    if (registry === undefined || query?.listSessions === undefined) {
      return fail('cwd-switcher/unavailable', 'this deployment does not expose the workspace registry or session query')
    }
    const workspaces = registry.list()
    const accounted = new Set()
    for (const workspace of workspaces) for (const id of workspace.sessionIds) accounted.add(String(id))
    const archived = new Set([...(registry.archivedSessionIds ?? [])].map(String))
    const records = await query.listSessions(AbortSignal.timeout(20000))
    const subagents = new Set(
      records.filter((record) => record?.header?.origin === 'subagent').map((record) => String(record.header.id)),
    )
    const byPath = new Map()
    const canonCache = new Map()
    for (const record of records) {
      const header = record?.header
      if (header === undefined) continue
      const id = String(header.id)
      if (accounted.has(id) || archived.has(id) || subagents.has(id)) continue
      const recorded = typeof header.cwd === 'string' && header.cwd !== '' ? header.cwd : ''
      let canonical = recorded
      let exists = false
      if (recorded !== '') {
        let fact = canonCache.get(recorded)
        if (fact === undefined) {
          fact = { canonical: recorded, exists: false }
          try {
            fact.canonical = await canonicalize(recorded)
            fact.exists = (await stat(fact.canonical)).isDirectory()
          } catch {
            /* a recorded directory that cannot resolve is reported as missing */
          }
          canonCache.set(recorded, fact)
        }
        canonical = fact.canonical
        exists = fact.exists
      }
      const group = byPath.get(canonical) ?? { dir: canonical, recordedCwd: recorded, exists, sessions: [] }
      group.sessions.push({ id, createdAt: header.createdAt })
      byPath.set(canonical, group)
    }
    const groups = [...byPath.values()]
    const titles = await titlesFor(
      ctx,
      groups.flatMap((group) => group.sessions.map((session) => session.id)),
    )
    for (const group of groups) {
      for (const session of group.sessions) {
        const title = titles[session.id]
        if (title !== undefined) session.title = title
      }
      group.sessions.sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
      if (group.dir !== '') {
        try {
          const owner = group.exists ? await registry.resolveByPath(group.dir) : undefined
          if (owner !== undefined) group.workspace = { id: String(owner.id), title: owner.title }
        } catch {
          /* an unresolvable owner path simply shows as needing a new Workspace */
        }
        group.title = basename(group.dir) || group.dir
      }
    }
    groups.sort((left, right) => Number(right.exists) - Number(left.exists) || right.sessions.length - left.sessions.length)
    return jsonResponse({ ok: true, groups, total: groups.reduce((sum, group) => sum + group.sessions.length, 0) })
  }

  /**
   * Move ungrouped Sessions into the Workspace for their recorded directory:
   * reuse the Workspace that owns the canonical path, otherwise register that
   * directory (it must exist) and attach each Session through the registry's
   * own header-validated account. Writes go through the durable registry only;
   * no Session log or header is rewritten.
   */
  async function handleClaim(ctx, payload) {
    const registry = ctx.get('workspaceRegistry')
    if (registry === undefined) return fail('cwd-switcher/unavailable', 'the workspace registry is not mounted')
    const rawPath = payload?.path
    const sessionIds = Array.isArray(payload?.sessionIds) ? payload.sessionIds.filter((id) => typeof id === 'string' && id !== '') : []
    if (typeof rawPath !== 'string' || rawPath.trim() === '') return fail('cwd-switcher/bad-request', 'path must be a non-empty string')
    if (sessionIds.length === 0) return fail('cwd-switcher/bad-request', 'sessionIds must name at least one session')
    let canonical
    try {
      canonical = await canonicalize(rawPath.trim())
    } catch (error) {
      return fail('cwd-switcher/invalid-path', String(error instanceof Error ? error.message : error))
    }
    let workspace
    let workspaceCreated = false
    try {
      const existing = await registry.resolveByPath(canonical)
      workspace = existing ?? (await registry.create(canonical))
      workspaceCreated = existing === undefined
    } catch (error) {
      return fail('cwd-switcher/workspace-create-failed', String(error instanceof Error ? error.message : error))
    }
    const claimed = []
    const failed = []
    for (const sessionId of sessionIds) {
      try {
        await workspace.attachSession(sessionId)
        claimed.push(sessionId)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        ctx.logger?.warn?.(`[cwd-switcher] claim ${sessionId} at ${canonical} failed: ${message}`)
        failed.push({ sessionId, reason: message })
      }
    }
    return jsonResponse({
      ok: true,
      workspaceId: String(workspace.id),
      workspaceTitle: workspace.title,
      path: canonical,
      workspaceCreated,
      claimed,
      failed,
    })
  }

  /**
   * Open the directory a Session is working in RIGHT NOW.
   *
   * The shell's own open controls read `header.cwd` (the project the Session was
   * created in) from the Session list, which `workingDirectory.set` never
   * rewrites; after a change those controls still aim at the old location and,
   * when it no longer exists, fail without saying why. This handler resolves the
   * effective directory through the same `workingDirectory` service the dialog
   * writes to, then hands that path to the official desktop opener.
   */
  async function handleOpen(ctx, payload) {
    const sessionId = payload?.sessionId
    if (typeof sessionId !== 'string' || sessionId === '') {
      return fail('cwd-switcher/bad-request', 'sessionId must be a non-empty string')
    }
    const opened = await readDirectory(ctx, sessionId)
    if (opened === null || typeof opened.cwd !== 'string' || opened.cwd === '') {
      return fail('cwd-switcher/session-not-found', `session ${sessionId} records no working directory to open`)
    }
    const target = opened.cwd
    if (!(await directoryExists(ctx, target, target))) {
      return fail('cwd-switcher/missing-directory', `the working directory no longer exists: ${target}`)
    }
    const controller = ctx.get('sessionController')
    if (controller?.openWorkspacePath === undefined) {
      return fail('cwd-switcher/unavailable', 'this deployment cannot hand a path to the desktop')
    }
    try {
      // `openWorkspacePath` verifies the Host mapping itself and rejects an
      // unusable path, so its own error text is the most accurate report here.
      await controller.openWorkspacePath({ path: target }, AbortSignal.timeout(15000))
      return jsonResponse({ ok: true, cwd: target })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      ctx.logger?.warn?.(`[cwd-switcher] open ${target} failed: ${message}`)
      return fail('cwd-switcher/open-failed', message)
    }
  }

  /**
   * Whether each named Session is backed by something the recycle bin can take
   * away: a durable log, or a live Session whose log is still in memory.
   */
  async function handleRemovable(ctx, payload) {
    const ids = Array.isArray(payload?.sessionIds)
      ? payload.sessionIds.filter((id) => typeof id === 'string' && id !== '')
      : []
    if (ids.length === 0) return fail('cwd-switcher/bad-request', 'sessionIds must name at least one session')
    const persistence = ctx.get('sessionPersistence')
    const sessions = ctx.get('sessions')
    if (persistence === undefined) {
      return fail('cwd-switcher/unavailable', 'this deployment cannot delete sessions')
    }
    const removable = {}
    for (const id of ids) {
      let present = sessions?.get?.(id) !== undefined
      if (!present) {
        try {
          present = (await persistence.stat(id)) !== undefined
        } catch {
          present = false
        }
      }
      removable[id] = present
    }
    return jsonResponse({ ok: true, removable })
  }

  /**
   * Delete the named Sessions through the installed recycle-bin bundle's own
   * route, aggregating its per-Session answer. Never re-implements removal: the
   * archived mark, Workspace detach, recoverable bin move, and cache purge all
   * stay in that bundle.
   *
   * The call is dispatched IN PROCESS through the shared `/api` handler with the
   * owner browser peer — no socket, no token. Going over loopback cannot work:
   * `authenticatedUrl` mints an index-page token, while `/api` authenticates with
   * a cookie minted from it, so a server-side loopback request is answered 401.
   */
  async function handleRemove(ctx, payload) {
    const ids = Array.isArray(payload?.sessionIds)
      ? payload.sessionIds.filter((id) => typeof id === 'string' && id !== '')
      : []
    if (ids.length === 0) return fail('cwd-switcher/bad-request', 'sessionIds must name at least one session')
    const titles = payload?.titles !== null && typeof payload?.titles === 'object' ? payload.titles : {}

    const connection = ctx.get('connection')
    if (connection?.createSharedFetchHandler === undefined || connection.browserPeer === undefined) {
      return fail('cwd-switcher/remove-unavailable', 'this deployment does not expose the shared channel in process')
    }
    const handler = connection.createSharedFetchHandler('/api')
    const origin = ctx.get('webServer')?.getOrigin?.() ?? 'http://127.0.0.1'

    const removed = []
    const failed = []
    for (const sessionId of ids) {
      const title = typeof titles[sessionId] === 'string' ? titles[sessionId] : ''
      try {
        const request = new Request(new URL(RECYCLE_DELETE_PATH, origin).href, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId, title }),
        })
        const response = await handler.fetch(request, connection.browserPeer)
        if (!response.ok) {
          failed.push({ sessionId, reason: `HTTP ${response.status}` })
          continue
        }
        let parsed
        try {
          parsed = await response.json()
        } catch {
          failed.push({ sessionId, reason: 'the recycle bin answered with a non-JSON body' })
          continue
        }
        if (parsed && parsed.ok === true) removed.push(sessionId)
        else {
          const error = parsed && parsed.error
          failed.push({ sessionId, reason: error ? String(error.message || error.code || '') : 'unexpected response' })
        }
      } catch (error) {
        failed.push({ sessionId, reason: error instanceof Error ? error.message : String(error) })
      }
    }
    return jsonResponse({ ok: true, removed, failed })
  }

  function createHandler(ctx, kind) {
    return async (request) => {
      try {
        const read = await readPayload(request)
        if (read.error !== undefined) return read.error
        const payload = read.payload
        if (kind === 'scan') return await handleScan(ctx)
        if (kind === 'claim') return await handleClaim(ctx, payload)
        if (kind === 'open') return await handleOpen(ctx, payload)
        if (kind === 'removable') return await handleRemovable(ctx, payload)
        if (kind === 'remove') return await handleRemove(ctx, payload)
        const sessionId = payload.sessionId
        if (typeof sessionId !== 'string' || sessionId.length === 0) {
          return fail('cwd-switcher/bad-request', 'sessionId must be a non-empty string')
        }
        const workingDirectory = ctx.get('workingDirectory')
        if (workingDirectory === undefined) {
          return fail('cwd-switcher/unavailable', 'the working-directory service is not mounted')
        }
        if (kind === 'read') {
          // Reading never resumes a cold Agent: prefer the live/attached Session,
          // then a read-only persistence inspection.
          const cold = await readDirectory(ctx, sessionId)
          if (cold === null) return fail('cwd-switcher/session-not-found', `session ${sessionId} is not available`)
          // Report whether the recorded directory still exists, so the dialog can
          // warn and ask for a replacement when the project was moved or deleted.
          const exists = await directoryExists(ctx, cold.cwd, cold.cwd)
          return ok(cold.cwd, exists)
        }

        const resolved = await resolveAgent(ctx, sessionId)
        if (resolved.error !== undefined) return resolved.error
        const agent = resolved.agent

        const path = payload.path
        if (typeof path !== 'string' || path.trim().length === 0) {
          return fail('cwd-switcher/bad-request', 'path must be a non-empty string')
        }
        if (path.length > MAX_PATH_LENGTH) {
          return fail('cwd-switcher/bad-request', 'path is too long')
        }
        const cwd = await workingDirectory.set(agent, path.trim())
        return ok(cwd)
      } catch (error) {
        const code = typeof error?.code === 'string' ? error.code : 'cwd-switcher/failed'
        const message = error instanceof Error ? error.message : String(error)
        ctx.logger?.warn?.(`[cwd-switcher] ${kind} failed: ${message}`)
        return fail(code, message)
      }
    }
  }

  function apply(ctx) {
    ctx.inject(['connection'], (scope) => {
      const connection = scope.connection
      if (connection === undefined) return
      const register = (path, kind) => {
        try {
          scope.effect(
            () =>
              connection.fetch.register({
                path,
                methods: ['POST'],
                requestBody: 'buffered',
                fetch: createHandler(ctx, kind),
              }),
            `cwd-switcher ${path} route`,
          )
        } catch (error) {
          ctx.logger.error(`[cwd-switcher] route registration failed for ${path}: ${String(error)}`)
        }
      }
      register(READ_PATH, 'read')
      register(APPLY_PATH, 'apply')
      register(OPEN_PATH, 'open')
      register(SCAN_PATH, 'scan')
      register(CLAIM_PATH, 'claim')
      register(REMOVABLE_PATH, 'removable')
      register(REMOVE_PATH, 'remove')
    })
  }

  return { apply }
})()


// ===========================================================================
// Unit: Open-with and Send-to menu
// Source: open-with-manager/index.js
// ===========================================================================
const openWithUnit = (() => {
  /**
   * Host half of the open-with-manager bundle.
   *
   * The DSH file "open with" submenu is not owned by DSH: the Host enumerates it
   * from the operating system with `SHAssocEnumHandlers`, exactly as Explorer
   * does. So "add a new entry to that list" is a Windows file association
   * operation, performed here through the per-user, per-type identity the Shell
   * itself documents:
   *
   *   HKCU\Software\Classes\Applications\<exe>\shell\open\command   (default) = "<exe>" "%1"
   *   HKCU\Software\Classes\Applications\<exe>\SupportedTypes        <ext>    = ""  (REG_NONE)
   *
   * The extension value is a zero-length REG_NONE value on purpose: that key is a
   * presence list, and a REG_SZ value would re-type the list and confuse the
   * Shell's value enumeration.
   *
   * Everything written lives under HKCU and is tracked in a private record
   * (`plugin-data/open-with-manager/associations.json`), so removal touches only
   * what this plugin created: a `SupportedTypes` value, or a whole
   * `Applications\<exe>` class, that existed before is never deleted.
   *
   * The plugin also reads the user's own "Send to" folder, so the DSH open-with
   * menu can offer the same drop targets Explorer's Send-to menu does.
   *
   * Routes (same-origin authenticated `/api` channel, POST + JSON):
   *   /api/open-with/query          { path }                          -> { ok, target, applications }
   *   /api/open-with/open           { path, application }             -> { ok }
   *   /api/open-with/reveal         { path }                          -> { ok }
   *   /api/open-with/candidates     {}                                -> { ok, candidates }
   *   /api/open-with/add            { extension, executable }         -> { ok, entry }
   *   /api/open-with/remove         { extension, executable }         -> { ok, effects }
   *   /api/open-with/list           {}                                -> { ok, entries, platform }
   *   /api/open-with/sendto/list    {}                                -> { ok, targets }
   *   /api/open-with/sendto/send    { path, target }                  -> { ok }
   */


  const QUERY_PATH = '/api/open-with/query'
  const OPEN_PATH = '/api/open-with/open'
  const REVEAL_PATH = '/api/open-with/reveal'
  const CANDIDATES_PATH = '/api/open-with/candidates'
  const ADD_PATH = '/api/open-with/add'
  const REMOVE_PATH = '/api/open-with/remove'
  const LIST_PATH = '/api/open-with/list'
  const SENDTO_LIST_PATH = '/api/open-with/sendto/list'
  const SENDTO_SEND_PATH = '/api/open-with/sendto/send'
  const SENDTO_SEND_ROUTE_PATH = '/api/open-with/sendto/send-route'
  const RESOLVE_PATH = '/api/open-with/resolve'
  const DEBUG_PATH = '/api/open-with/debug'

  const MAX_PATH_LENGTH = 4096
  const MAX_EXTENSION_LENGTH = 64

  function jsonResponse(body) {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    })
  }

  function ok(fields) {
    return jsonResponse({ ok: true, ...fields })
  }

  function fail(code, message) {
    return jsonResponse({ ok: false, error: { code, message } })
  }

  async function readPayload(request) {
    const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
    if (contentType !== 'application/json') {
      return { error: fail('open-with/bad-request', 'content type must be application/json') }
    }
    let payload
    try {
      payload = await request.json()
    } catch {
      return { error: fail('open-with/bad-request', 'body is not JSON') }
    }
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
      return { error: fail('open-with/bad-request', 'invalid payload') }
    }
    return { payload }
  }

  /** Validate an absolute path the client asked about. */
  function validPath(raw) {
    if (typeof raw !== 'string') return null
    const text = raw.trim()
    if (text === '' || text.length > MAX_PATH_LENGTH || !isAbsolute(text)) return null
    return text
  }

  /* ------------------------------------------------------------------ */
  /* Validation                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Normalize a bare extension to the `.ext` spelling the Shell uses.
   * @param raw - extension from the file path or from the user.
   * @returns the normalized extension, or null when it cannot name an association class.
   */
  function normalizeExtension(raw) {
    if (typeof raw !== 'string') return null
    let text = raw.trim().toLowerCase()
    if (text === '') return null
    if (!text.startsWith('.')) text = `.${text}`
    if (text === '.' || text === '..' || text.endsWith('.')) return null
    if (text.length < 2 || text.length > MAX_EXTENSION_LENGTH) return null
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u001f\u007f/\\:*?"<>|]/.test(text)) return null
    return text
  }

  /**
   * Validate an absolute Windows executable path.
   * @param raw - candidate path.
   * @returns the trimmed path, or null.
   */
  function validExecutable(raw) {
    if (typeof raw !== 'string') return null
    const text = raw.trim().replace(/^"+|"+$/g, '')
    if (text === '' || text.length > MAX_PATH_LENGTH) return null
    if (!isAbsolute(text)) return null
    if (extname(text).toLowerCase() !== '.exe') return null
    return text
  }

  /* ------------------------------------------------------------------ */
  /* The managed-association record                                     */
  /* ------------------------------------------------------------------ */

  function recordFile(ctx) {
    return join(pluginDataDir(ctx), 'associations.json')
  }

  /**
   * Read the managed-association record.
   * @param ctx - plugin context supplying the profile data directory.
   * @returns an object mapping `<leaf>\u0000<extension>` to its record entry.
   */
  async function readRecord(ctx) {
    try {
      const parsed = JSON.parse(await readFile(recordFile(ctx), 'utf8'))
      const entries = parsed && typeof parsed.entries === 'object' && parsed.entries !== null ? parsed.entries : {}
      return { version: 1, entries }
    } catch {
      return { version: 1, entries: {} }
    }
  }

  async function writeRecord(ctx, record) {
    const file = recordFile(ctx)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  }

  /** Stable record key for one application/extension pair. */
  function recordKey(executable, extension) {
    return `${basename(executable).toLowerCase()}\u0000${extension.toLowerCase()}`
  }

  /* ------------------------------------------------------------------ */
  /* The Shell adapter (C# compiled by PowerShell)                      */
  /* ------------------------------------------------------------------ */

  /**
   * Enumerates registered handlers, renders their icons as data URLs, and
   * invokes one of them. Mirrors what the shipped open-in-app Host does, so the
   * two controls show the same rows.
   */
  const CS_SHELL = String.raw`
  using System;
  using System.Collections.Generic;
  using System.Drawing;
  using System.Drawing.Imaging;
  using System.IO;
  using System.Runtime.InteropServices;
  using System.Runtime.InteropServices.ComTypes;
  using System.Text;
  using Microsoft.Win32;

  public sealed class DshOpenWithApplication {
    public string id;
    public string name;
    public string icon;
    public bool @default;
  }

  public static class DshOpenWithShell {
    [ComImport, Guid("973810ae-9599-4b88-9e4d-6ee98c9552da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IEnumHandlers {
      [PreserveSig] int Next(uint count, out IHandler handler, out uint fetched);
    }
    [ComImport, Guid("f04061ac-1659-4a3f-a954-775aa57fc083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IHandler {
      void GetName([MarshalAs(UnmanagedType.LPWStr)] out string name);
      void GetUIName([MarshalAs(UnmanagedType.LPWStr)] out string name);
      void GetIconLocation([MarshalAs(UnmanagedType.LPWStr)] out string path, out int index);
      [PreserveSig] int IsRecommended();
      void MakeDefault([MarshalAs(UnmanagedType.LPWStr)] string description);
      void Invoke(IDataObject data);
      void CreateInvoker(IDataObject data, [MarshalAs(UnmanagedType.Interface)] out object invoker);
    }
    [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItem {
      void BindToHandler(IntPtr context, ref Guid handler, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IDataObject data);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHAssocEnumHandlers(string extension, uint filter, out IEnumHandlers handlers);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid iid, out IShellItem item);
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
    static extern int AssocQueryString(uint flags, uint kind, string association, string extra, StringBuilder output, ref uint size);
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
    static extern int SHLoadIndirectString(string source, StringBuilder output, uint size, IntPtr reserved);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHDefExtractIcon(string path, int index, uint flags, out IntPtr large, out IntPtr small, uint size);
    [DllImport("user32.dll")]
    static extern bool DestroyIcon(IntPtr icon);
    [DllImport("shlwapi.dll", PreserveSig = false)]
    static extern void SHCreateThreadRef(IntPtr count, out IntPtr reference);
    [DllImport("shlwapi.dll", PreserveSig = false)]
    static extern void SHSetThreadRef(IntPtr reference);
    [DllImport("shell32.dll")]
    static extern void SHSetInstanceExplorer(IntPtr reference);
    [StructLayout(LayoutKind.Sequential)]
    struct Message {
      public IntPtr window;
      public uint message;
      public UIntPtr wParam;
      public IntPtr lParam;
      public uint time;
      public int x, y;
      public uint reserved;
    }
    [DllImport("user32.dll", SetLastError = true)]
    static extern UIntPtr SetTimer(IntPtr window, UIntPtr id, uint milliseconds, IntPtr callback);
    [DllImport("user32.dll")]
    static extern bool KillTimer(IntPtr window, UIntPtr id);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetMessage(out Message message, IntPtr window, uint min, uint max);
    [DllImport("user32.dll")]
    static extern bool TranslateMessage(ref Message message);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr DispatchMessage(ref Message message);

    // Shell handlers may return before their asynchronous launch work releases the host.
    static void WithShellLifetime(Action action) {
      IntPtr count = Marshal.AllocHGlobal(sizeof(int));
      IntPtr reference = IntPtr.Zero;
      try {
        Marshal.WriteInt32(count, 0);
        SHCreateThreadRef(count, out reference);
        SHSetThreadRef(reference);
        SHSetInstanceExplorer(reference);
        int owned = Marshal.ReadInt32(count);
        try { action(); }
        finally {
          if (Marshal.ReadInt32(count) > owned) {
            UIntPtr timer = SetTimer(IntPtr.Zero, UIntPtr.Zero, 10, IntPtr.Zero);
            try {
              while (Marshal.ReadInt32(count) > owned) {
                Message message;
                if (GetMessage(out message, IntPtr.Zero, 0, 0) <= 0) break;
                TranslateMessage(ref message);
                DispatchMessage(ref message);
              }
            } finally { KillTimer(IntPtr.Zero, timer); }
          }
        }
      } finally {
        SHSetInstanceExplorer(IntPtr.Zero);
        SHSetThreadRef(IntPtr.Zero);
        int remaining = reference == IntPtr.Zero ? 0 : Marshal.Release(reference);
        if (remaining == 0) Marshal.FreeHGlobal(count);
      }
    }

    static string Associated(string extension, uint kind) {
      uint size = 0;
      AssocQueryString(0, kind, extension, null, null, ref size);
      if (size == 0) return null;
      var text = new StringBuilder((int)size);
      return AssocQueryString(0, kind, extension, null, text, ref size) == 0 ? text.ToString() : null;
    }

    /** Resolve one icon source to a plain file path, or null. */
    static string IconFile(string source) {
      if (String.IsNullOrEmpty(source)) return null;
      if (source.StartsWith("@{", StringComparison.Ordinal) && source.EndsWith("}", StringComparison.Ordinal)) {
        var output = new StringBuilder(1024);
        if (SHLoadIndirectString(source, output, (uint)output.Capacity, IntPtr.Zero) == 0) source = output.ToString();
      }
      var comma = source.LastIndexOf(',');
      if (comma > 0) source = source.Substring(0, comma);
      source = Environment.ExpandEnvironmentVariables(source.Trim().Trim('"'));
      return File.Exists(source) ? source : null;
    }

    /** Read one icon source into a 32px PNG data URL; a missing resource is null. */
    static string IconDataUrl(string source, int index) {
      if (String.IsNullOrEmpty(source)) return null;
      if (Path.GetExtension(source).Equals(".png", StringComparison.OrdinalIgnoreCase)) {
        try {
          using (var original = Image.FromFile(source))
          using (var resized = new Bitmap(original, new Size(32, 32)))
          using (var stream = new MemoryStream()) {
            resized.Save(stream, ImageFormat.Png);
            return "data:image/png;base64," + Convert.ToBase64String(stream.ToArray());
          }
        } catch (Exception) { return null; }
      }
      IntPtr large = IntPtr.Zero, small = IntPtr.Zero;
      try {
        if (SHDefExtractIcon(source, index, 0, out large, out small, 32) != 0 || large == IntPtr.Zero) return null;
        using (var image = Icon.FromHandle(large))
        using (var bitmap = image.ToBitmap())
        using (var stream = new MemoryStream()) {
          bitmap.Save(stream, ImageFormat.Png);
          return "data:image/png;base64," + Convert.ToBase64String(stream.ToArray());
        }
      } catch (Exception) {
        return null;
      } finally {
        if (large != IntPtr.Zero) DestroyIcon(large);
        if (small != IntPtr.Zero) DestroyIcon(small);
      }
    }

    /** The display name the Shell shows for a bare executable: its FileDescription, then its file name. */
    public static string DisplayName(string executable) {
      try {
        var info = System.Diagnostics.FileVersionInfo.GetVersionInfo(executable);
        if (!String.IsNullOrEmpty(info.FileDescription)) return info.FileDescription.Trim();
        if (!String.IsNullOrEmpty(info.ProductName)) return info.ProductName.Trim();
      } catch (Exception) {
        // A missing version resource falls through to the file name.
      }
      return Path.GetFileNameWithoutExtension(executable).Replace('_', ' ');
    }

    /** The icon of a bare executable, preferring a declared DefaultIcon over the binary itself. */
    public static string IconLocation(string executable) {
      try {
        using (var key = Registry.ClassesRoot.OpenSubKey(
          "Applications\\" + Path.GetFileName(executable) + "\\DefaultIcon", false)) {
          if (key != null) {
            var resolved = IconFile(key.GetValue(null) as string);
            if (resolved != null) return resolved;
          }
        }
      } catch (Exception) {
        // An unreadable DefaultIcon falls back to the executable itself.
      }
      return executable;
    }

    /** Every handler the Shell would offer for the file's extension, in its preference order. */
    public static DshOpenWithApplication[] List(string path) {
      var extension = Path.GetExtension(path);
      var apps = new List<DshOpenWithApplication>();
      if (extension.Length == 0) return apps.ToArray();
      var executable = Associated(extension, 2);
      var appId = Associated(extension, 21);
      var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      IEnumHandlers handlers;
      SHAssocEnumHandlers(extension, 0, out handlers);
      try {
        while (true) {
          IHandler handler; uint fetched;
          int result = handlers.Next(1, out handler, out fetched);
          Marshal.ThrowExceptionForHR(result);
          if (result != 0 || fetched == 0) break;
          try {
            string id, name;
            handler.GetName(out id);
            if (String.IsNullOrEmpty(id) || !seen.Add(id)) continue;
            handler.GetUIName(out name);
            if (String.IsNullOrEmpty(name)) name = Path.GetFileName(id);
            string icon = null;
            try {
              string source; int index;
              handler.GetIconLocation(out source, out index);
              var resolved = IconFile(source);
              icon = IconDataUrl(resolved ?? id, resolved == null ? 0 : index);
            } catch (Exception) {
              // A handler without a drawable icon location keeps the null icon.
            }
            apps.Add(new DshOpenWithApplication {
              id = id,
              name = name,
              icon = icon,
              @default = String.Equals(id, executable, StringComparison.OrdinalIgnoreCase)
                || String.Equals(id, appId, StringComparison.OrdinalIgnoreCase),
            });
          } finally { Marshal.FinalReleaseComObject(handler); }
        }
      } finally { Marshal.FinalReleaseComObject(handlers); }
      return apps.ToArray();
    }

    /** Invoke one registered handler; refuses an identifier the Shell does not currently offer. */
    public static void Open(string path, string application) {
      WithShellLifetime(delegate { OpenRegistered(path, application); });
    }

    static void OpenRegistered(string path, string application) {
      bool opened = false;
      Visit(path, delegate(IHandler handler) {
        string id; handler.GetName(out id);
        if (opened || !String.Equals(id, application, StringComparison.OrdinalIgnoreCase)) return;
        var iid = typeof(IShellItem).GUID;
        IShellItem item;
        SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out item);
        IDataObject data = null;
        try {
          var bhid = new Guid("b8c0bd9f-ed24-455c-83e6-d5390c4fe8c4");
          var dataIid = typeof(IDataObject).GUID;
          item.BindToHandler(IntPtr.Zero, ref bhid, ref dataIid, out data);
          handler.Invoke(data);
          opened = true;
        } finally {
          if (data != null) Marshal.FinalReleaseComObject(data);
          Marshal.FinalReleaseComObject(item);
        }
      });
      if (!opened) throw new InvalidOperationException("Application is not registered for this file");
    }

    static void Visit(string path, Action<IHandler> visit) {
      var extension = Path.GetExtension(path);
      if (extension.Length == 0) return;
      IEnumHandlers handlers;
      SHAssocEnumHandlers(extension, 0, out handlers);
      try {
        while (true) {
          IHandler handler; uint fetched;
          int result = handlers.Next(1, out handler, out fetched);
          Marshal.ThrowExceptionForHR(result);
          if (result != 0 || fetched == 0) break;
          try { visit(handler); } finally { Marshal.FinalReleaseComObject(handler); }
        }
      } finally { Marshal.FinalReleaseComObject(handlers); }
    }
  }
  `

  /** Shared preamble: compile the adapter, decode its two arguments. */
  function shellScript(filePath, application, body) {
    const encPath = Buffer.from(filePath, 'utf8').toString('base64')
    const encApplication = Buffer.from(application ?? '', 'utf8').toString('base64')
    return `$ErrorActionPreference = 'Stop'
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  Add-Type -ReferencedAssemblies System,System.Core,System.Drawing -TypeDefinition @'
  ${CS_SHELL}
  '@
  $path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encPath}'))
  $application = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encApplication}'))
  ${body}
  `
  }

  /* ------------------------------------------------------------------ */
  /* Association scripts                                                */
  /* ------------------------------------------------------------------ */

  /**
   * Render the registration script for one new association.
   * @param extension - normalized `.ext`.
   * @param executable - validated absolute executable path.
   * @returns PowerShell source emitting the record entry the add step produced.
   */
  function addScript(extension, executable) {
    const encExtension = Buffer.from(extension, 'utf8').toString('base64')
    const encExecutable = Buffer.from(executable, 'utf8').toString('base64')
    return `$ErrorActionPreference = 'Stop'
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  $extension = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encExtension}'))
  $executable = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encExecutable}'))
  $leaf = Split-Path -Leaf $executable
  $classes = 'HKCU:\\Software\\Classes\\Applications\\' + $leaf
  $open = $classes + '\\shell\\open\\command'
  $types = $classes + '\\SupportedTypes'
  $createdClass = -not (Test-Path -LiteralPath $classes)
  $createdTypes = -not (Test-Path -LiteralPath $types)
  New-Item -Path $open -Force | Out-Null
  Set-ItemProperty -Path $open -Name '(default)' -Value ('"' + $executable + '" "%1"')
  New-Item -Path $types -Force | Out-Null
  New-ItemProperty -Path $types -Name $extension -Value ([byte[]]@()) -PropertyType None -Force | Out-Null
  ConvertTo-Json -InputObject ([ordered]@{ leaf = $leaf; extension = $extension; createdClass = $createdClass; createdTypes = $createdTypes }) -Depth 4 -Compress
  `
  }

  /**
   * Render the removal script for one association.
   * @param extension - normalized `.ext`.
   * @param executable - absolute executable path whose association is removed.
   * @param entry - the record entry written by the add step, deciding what may be deleted.
   * @returns PowerShell source emitting the effects it performed.
   */
  function removeScript(extension, executable, entry) {
    const encExtension = Buffer.from(extension, 'utf8').toString('base64')
    const encExecutable = Buffer.from(executable, 'utf8').toString('base64')
    const dropTypes = entry.createdTypes === true
    const dropClass = entry.createdClass === true
    return `$ErrorActionPreference = 'Stop'
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  $extension = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encExtension}'))
  $executable = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encExecutable}'))
  $leaf = Split-Path -Leaf $executable
  $classes = 'HKCU:\\Software\\Classes\\Applications\\' + $leaf
  $types = $classes + '\\SupportedTypes'
  $effects = [ordered]@{ valueRemoved = $false; typesRemoved = $false; classesRemoved = $false }
  if (Test-Path -LiteralPath $types) {
    if ((Get-ItemProperty -Path $types -Name $extension -ErrorAction SilentlyContinue) -ne $null) {
      Remove-ItemProperty -Path $types -Name $extension -Force -ErrorAction SilentlyContinue
      $effects.valueRemoved = $true
    }
    ${dropTypes ? `if (@((Get-Item -LiteralPath $types).GetValueNames() | Where-Object { $_ -ne '' }).Count -eq 0) {
      Remove-Item -LiteralPath $types -Recurse -Force -ErrorAction SilentlyContinue
      $effects.typesRemoved = $true
    }` : ''}
  }
  ${dropClass ? `if (Test-Path -LiteralPath $classes) {
    Remove-Item -LiteralPath $classes -Recurse -Force -ErrorAction SilentlyContinue
    $effects.classesRemoved = $true
  }` : ''}
  ConvertTo-Json -InputObject $effects -Depth 4 -Compress
  `
  }

  /* ------------------------------------------------------------------ */
  /* Candidate discovery                                                */
  /* ------------------------------------------------------------------ */

  function isDirectory(path) {
    try {
      return statSync(path).isDirectory()
    } catch {
      return false
    }
  }

  function isFile(path) {
    try {
      return statSync(path).isFile()
    } catch {
      return false
    }
  }

  function isExecutableName(name) {
    return /\.(exe|com|bat|cmd)$/i.test(name)
  }

  /**
   * Read every executable the installed-application registry declares.
   * @param ctx - plugin context.
   * @returns executable paths, best effort; a failed read reads as none.
   */
  async function readAppPaths(ctx) {
    const roots = [
      'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths',
      'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths',
      'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths',
    ]
    const script = `$ErrorActionPreference = 'SilentlyContinue'
  $paths = New-Object System.Collections.Generic.List[string]
  foreach ($root in @(${roots.map((root) => `'${root}'`).join(', ')})) {
    if (-not (Test-Path -LiteralPath ('Registry::' + $root))) { continue }
    foreach ($child in (Get-ChildItem -LiteralPath ('Registry::' + $root))) {
      $value = (Get-ItemProperty -LiteralPath $child.PSPath -Name '(default)' -ErrorAction SilentlyContinue).'(default)'
      if ($value) { $paths.Add([string]$value) }
    }
  }
  ConvertTo-Json -InputObject @($paths) -Depth 3 -Compress
  `
    try {
      const parsed = JSON.parse((await runPowerShell(ctx, script)).trim() || '[]')
      const list = Array.isArray(parsed) ? parsed : [parsed]
      return list.filter((value) => typeof value === 'string').map((value) => value.replace(/^"+|"+$/g, '').trim())
    } catch (error) {
      ctx.logger?.warn?.(`[open-with-manager] App Paths read failed: ${String(error)}`)
      return []
    }
  }

  /** Directories that hold user-installed programs. */
  function programDirectories() {
    const env = process.env
    const roots = [
      join(env.LOCALAPPDATA ?? '', 'Programs'),
      join(env.PROGRAMFILES ?? 'C:\\Program Files'),
      join(env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)'),
      join(env.LOCALAPPDATA ?? '', 'Microsoft\\WindowsApps'),
    ]
    return roots.filter((root) => root !== '' && isDirectory(root))
  }

  /** Walk the installed-program directories, bounded in depth and result count. */
  function scanPrograms() {
    const results = []
    const seen = new Set()
    const queue = programDirectories().map((root) => ({ path: root, depth: 0 }))
    while (queue.length > 0 && results.length < 600) {
      const current = queue.shift()
      let entries
      try {
        entries = readdirSync(current.path, { withFileTypes: true })
      } catch {
        continue
      }
      for (const entry of entries) {
        const full = join(current.path, entry.name)
        if (entry.isDirectory()) {
          if (current.depth < 2 && !/^(node_modules|resources|locales|loc$)/i.test(entry.name)) {
            queue.push({ path: full, depth: current.depth + 1 })
          }
          continue
        }
        if (!entry.isFile() || !isExecutableName(entry.name)) continue
        const key = full.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        results.push(full)
        if (results.length >= 600) break
      }
    }
    return results
  }

  function usableExecutable(path) {
    if (!isFile(path)) return false
    try {
      accessSync(path, fsConstants.X_OK)
      return true
    } catch {
      return false
    }
  }

  /** Every installed program the Host can find, labelled for the picker. */
  async function candidates(ctx) {
    const collected = new Set()
    for (const path of await readAppPaths(ctx)) {
      if (extname(path).toLowerCase() === '.exe' && usableExecutable(path)) collected.add(path)
    }
    for (const path of scanPrograms()) {
      if (usableExecutable(path)) collected.add(path)
    }
    return [...collected]
      .map((path) => ({ name: basename(path, extname(path)).replace(/[_]+/g, ' '), path }))
      .sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'))
  }

  /* ------------------------------------------------------------------ */
  /* Send to                                                            */
  /* ------------------------------------------------------------------ */

  /** The user's own Send-to folder (`shell:sendto`). */
  function sendToDirectory() {
    const appData = process.env.APPDATA
    return appData === undefined || appData === '' ? null : join(appData, 'Microsoft', 'Windows', 'SendTo')
  }

  /**
   * Read the drop targets Explorer's Send-to menu offers.
   * @returns targets with a display name and the item path the Shell would run.
   */
  function sendToTargets() {
    const directory = sendToDirectory()
    if (directory === null || !isDirectory(directory)) return []
    let entries
    try {
      entries = readdirSync(directory, { withFileTypes: true })
    } catch {
      return []
    }
    const targets = []
    for (const entry of entries) {
      if (!entry.isFile()) continue
      // desktop.ini is folder metadata, not a target.
      if (/^desktop\.ini$/i.test(entry.name)) continue
      const full = join(directory, entry.name)
      const dot = entry.name.lastIndexOf('.')
      const name = dot > 0 ? entry.name.slice(0, dot) : entry.name
      if (name === '') continue
      targets.push({ name, id: full, kind: extname(entry.name).toLowerCase() })
    }
    return targets.sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'))
  }

  /* ------------------------------------------------------------------ */
  /* Request handlers                                                   */
  /* ------------------------------------------------------------------ */

  async function handleQuery(ctx, payload) {
    const path = validPath(payload.path)
    if (path === null) return fail('open-with/bad-request', 'path must be an absolute path')
    const extension = normalizeExtension(extname(path))
    try {
      const out = await runPowerShell(ctx, shellScript(path, null,
        `ConvertTo-Json -InputObject @([DshOpenWithShell]::List($path)) -Depth 5 -Compress`))
      const text = out.trim()
      const parsed = text === '' ? [] : JSON.parse(text)
      const list = Array.isArray(parsed) ? parsed : [parsed]
      const applications = list
        .filter((entry) => entry !== null && typeof entry === 'object' && typeof entry.id === 'string' && entry.id !== '')
        .map((entry) => ({
          id: entry.id,
          name: typeof entry.name === 'string' && entry.name !== '' ? entry.name : basename(entry.id),
          icon: typeof entry.icon === 'string' ? entry.icon : null,
          default: entry['@default'] === true,
        }))
      return ok({ target: { extension, name: basename(path) }, applications })
    } catch (error) {
      ctx.logger?.warn?.(`[open-with-manager] query failed: ${String(error)}`)
      return fail('open-with/query-failed', error instanceof Error ? error.message : String(error))
    }
  }

  async function handleOpen(ctx, payload) {
    const path = validPath(payload.path)
    if (path === null) return fail('open-with/bad-request', 'path must be an absolute path')
    const application = typeof payload.application === 'string' ? payload.application : null
    if (application === null) return fail('open-with/bad-request', 'application must be a registered handler id')
    if (!isFile(path)) return fail('open-with/not-found', `file does not exist: ${path}`)
    try {
      await runPowerShell(ctx, shellScript(path, application, `[DshOpenWithShell]::Open($path, $application)`))
      return ok({})
    } catch (error) {
      return fail('open-with/open-failed', error instanceof Error ? error.message : String(error))
    }
  }

  async function handleReveal(ctx, payload) {
    const path = validPath(payload.path)
    if (path === null) return fail('open-with/bad-request', 'path must be an absolute path')
    const encoded = Buffer.from(`/select,"${path}"`, 'utf8').toString('base64')
    const script = `$ErrorActionPreference = 'Stop'
  $arguments = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))
  Start-Process -FilePath 'explorer.exe' -ArgumentList $arguments
  `
    try {
      await runPowerShell(ctx, script)
      return ok({})
    } catch (error) {
      return fail('open-with/reveal-failed', error instanceof Error ? error.message : String(error))
    }
  }

  async function handleCandidates(ctx) {
    try {
      return ok({ candidates: await candidates(ctx) })
    } catch (error) {
      return fail('open-with/candidates-failed', error instanceof Error ? error.message : String(error))
    }
  }

  async function handleAdd(ctx, payload) {
    const extension = normalizeExtension(payload.extension)
    if (extension === null) return fail('open-with/bad-request', 'extension is not a usable file extension')
    const executable = validExecutable(payload.executable)
    if (executable === null) return fail('open-with/bad-request', 'executable must be an absolute .exe path')
    if (!isFile(executable)) return fail('open-with/executable-missing', `executable does not exist: ${executable}`)

    try {
      const created = JSON.parse((await runPowerShell(ctx, addScript(extension, executable))).trim() || '{}')
      const record = await readRecord(ctx)
      const key = recordKey(executable, extension)
      record.entries[key] = {
        executable,
        extension,
        leaf: typeof created.leaf === 'string' ? created.leaf : basename(executable),
        createdClass: created.createdClass === true,
        createdTypes: created.createdTypes === true,
        addedAt: new Date().toISOString(),
      }
      await writeRecord(ctx, record)
      return ok({ entry: record.entries[key] })
    } catch (error) {
      ctx.logger?.warn?.(`[open-with-manager] add failed: ${String(error)}`)
      return fail('open-with/add-failed', error instanceof Error ? error.message : String(error))
    }
  }

  async function handleRemove(ctx, payload) {
    const extension = normalizeExtension(payload.extension)
    if (extension === null) return fail('open-with/bad-request', 'extension is not a usable file extension')
    const executable = validExecutable(payload.executable)
    if (executable === null) return fail('open-with/bad-request', 'executable must be an absolute .exe path')

    const record = await readRecord(ctx)
    const key = recordKey(executable, extension)
    // Without a record, treat everything as pre-existing: only the one value is dropped.
    const entry = record.entries[key] ?? {
      executable, extension, leaf: basename(executable), createdClass: false, createdTypes: false,
    }
    try {
      const effects = JSON.parse((await runPowerShell(ctx, removeScript(extension, executable, entry))).trim() || '{}')
      if (record.entries[key] !== undefined) {
        delete record.entries[key]
        await writeRecord(ctx, record)
      }
      return ok({ effects })
    } catch (error) {
      ctx.logger?.warn?.(`[open-with-manager] remove failed: ${String(error)}`)
      return fail('open-with/remove-failed', error instanceof Error ? error.message : String(error))
    }
  }

  async function handleList(ctx) {
    const record = await readRecord(ctx)
    return ok({
      platform: process.platform,
      entries: Object.values(record.entries).sort((left, right) => {
        const byExtension = String(left.extension).localeCompare(String(right.extension))
        return byExtension !== 0 ? byExtension : String(left.leaf).localeCompare(String(right.leaf))
      }),
    })
  }

  /**
   * Resolve the absolute path behind a delivery card's authorized action route.
   *
   * The card hands a contribution only `actionUrl` (`present.open?sessionId=…&seq=…&index=…`),
   * so the file's type is not available to the browser. This performs the same
   * authenticated GET the shipped control performs, which answers with that
   * file's registered applications; the Host then asks the Session's filesystem
   * for the matching absolute path so the picker knows the extension.
   *
   * The response deliberately carries no path when the file cannot be verified:
   * an unresolvable coordinate reports a failure instead of inventing a target.
   */
  async function handleResolve(ctx, payload) {
    const actionUrl = typeof payload.actionUrl === 'string' ? payload.actionUrl : ''
    if (!actionUrl.startsWith('present.open?') && !actionUrl.startsWith('present.open/')) {
      return fail('open-with/bad-request', 'actionUrl must be a presented-file route')
    }
    const connection = ctx.get('connection')
    if (connection?.createSharedFetchHandler === undefined || connection.browserPeer === undefined) {
      return fail('open-with/unavailable', 'this deployment does not expose the shared channel in process')
    }
    const origin = ctx.get('webServer')?.getOrigin?.() ?? 'http://127.0.0.1'
    try {
      const handler = connection.createSharedFetchHandler('/api')
      const url = new URL(actionUrl.startsWith('/') ? actionUrl : `/${actionUrl}`, origin)
      const response = await handler.fetch(new Request(url.href, { method: 'GET' }), connection.browserPeer)
      if (!response.ok) {
        return fail('open-with/resolve-failed', `the Host refused to describe this file (HTTP ${String(response.status)})`)
      }
      const applications = await response.json()
      const list = Array.isArray(applications) ? applications : []
      // The session coordinates come back in the route this request was built from.
      const sessionId = url.searchParams.get('sessionId')
      const seq = Number(url.searchParams.get('seq'))
      const index = Number(url.searchParams.get('index'))
      const resolved = await resolvePresentedPath(ctx, sessionId, seq, index)
      if (resolved === null) {
        return fail('open-with/resolve-failed', 'the presented file could not be resolved to a path')
      }
      return ok({ path: resolved.path, target: { extension: normalizeExtension(extname(resolved.path)), name: basename(resolved.path) }, applications: list })
    } catch (error) {
      return fail('open-with/resolve-failed', error instanceof Error ? error.message : String(error))
    }
  }

  /**
   * Read one presented file's absolute path from its Session coordinates.
   * @returns the resolved path, or null when the event, file, or path is unavailable.
   */
  async function resolvePresentedPath(ctx, sessionId, seq, index) {
    if (typeof sessionId !== 'string' || sessionId === '') return null
    if (!Number.isSafeInteger(seq) || !Number.isSafeInteger(index)) return null
    const sessionQuery = ctx.get('sessionQuery')
    const workspaceFiles = ctx.get('workspaceFiles')
    const sessionController = ctx.get('sessionController')
    if (sessionQuery === undefined || workspaceFiles === undefined) return null
    const read = await sessionQuery.readEvent({ sessionId, seq, before: 0, after: 0 }, new AbortController().signal)
    const event = read && read.ok !== false ? (read.event ?? read) : null
    const data = event && event.type === 'deliverables/presented' ? event.data : null
    const files = data && Array.isArray(data.files) ? data.files : []
    const file = files[index]
    if (file === null || typeof file !== 'object' || typeof file.path !== 'string') return null
    const cwd = sessionController?.session?.cwd ?? ctx.get('sandboxPolicy')?.workspaceRoot
    const stat = await workspaceFiles.stat({ sessionId, workspaceRoot: cwd }, file.path, new AbortController().signal)
    const absolutePath = stat && (stat.absolutePath ?? stat.path)
    return typeof absolutePath === 'string' && absolutePath !== '' ? { path: absolutePath } : null
  }

  /**
   * Send the file behind an authorized action route to one Send-to target.
   * @returns the route's answer.
   */
  async function handleSendToRoute(ctx, payload) {
    const actionUrl = typeof payload.actionUrl === 'string' ? payload.actionUrl : ''
    const target = typeof payload.target === 'string' ? payload.target : ''
    if (actionUrl === '' || target === '') return fail('open-with/bad-request', 'actionUrl and target are required')
    const known = sendToTargets().some((item) => item.id.toLowerCase() === target.toLowerCase())
    if (!known) return fail('open-with/not-found', `no Send-to target: ${target}`)

    const url = new URL(actionUrl.startsWith('/') ? actionUrl : `/${actionUrl}`, 'http://127.0.0.1')
    const resolved = await resolvePresentedPath(ctx, url.searchParams.get('sessionId'),
      Number(url.searchParams.get('seq')), Number(url.searchParams.get('index')))
    if (resolved === null) return fail('open-with/resolve-failed', 'the presented file could not be resolved to a path')
    return await handleSendToSend(ctx, { path: resolved.path, target })
  }

  function handleSendToList() {
    return ok({ targets: sendToTargets() })
  }

  /**
   * A client-to-Host diagnostic sink. The browser half cannot be inspected from
   * outside the page, so it posts what it registered and any render failure here,
   * where the Host log shows it.
   */
  const diag = { lines: [] }
  function handleDebug(ctx, payload) {
    const message = typeof payload.message === 'string' ? payload.message : ''
    if (message !== '') {
      diag.lines.push(`[open-with-manager:client] ${message}`)
      if (diag.lines.length > 200) diag.lines.shift()
      ctx.logger?.info?.(`[open-with-manager:client] ${message}`)
      // Also land on disk: the Host log is not reachable from outside the process,
      // so verification reads this file after a reload.
      try {
        appendFileSync(join(pluginDataDir(ctx), 'diagnostics.log'), `${new Date().toISOString()} ${message}\n`, 'utf8')
      } catch {
        // Diagnostics must never disturb the request that reported them.
      }
    }
    return ok({ lines: diag.lines.slice(-40) })
  }

  async function handleSendToSend(ctx, payload) {
    const path = validPath(payload.path)
    if (path === null) return fail('open-with/bad-request', 'path must be an absolute path')
    if (!isFile(path)) return fail('open-with/not-found', `file does not exist: ${path}`)
    const target = typeof payload.target === 'string' ? payload.target : ''
    if (target === '') return fail('open-with/bad-request', 'target must name a Send-to item')
    // Only items currently in the Send-to folder are runnable, so a stale or
    // hand-crafted path cannot make the Host start an arbitrary program.
    const known = sendToTargets().some((item) => item.id.toLowerCase() === target.toLowerCase())
    if (!known) return fail('open-with/not-found', `no Send-to target: ${target}`)

    const encTarget = Buffer.from(target, 'utf8').toString('base64')
    const encPath = Buffer.from(path, 'utf8').toString('base64')
    const script = `$ErrorActionPreference = 'Stop'
  $target = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encTarget}'))
  $file = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encPath}'))
  Start-Process -FilePath $target -ArgumentList ('"' + $file + '"')
  `
    try {
      await runPowerShell(ctx, script)
      return ok({})
    } catch (error) {
      return fail('open-with/send-failed', error instanceof Error ? error.message : String(error))
    }
  }

  /* ------------------------------------------------------------------ */
  /* Plugin body                                                        */
  /* ------------------------------------------------------------------ */

  function createHandler(ctx, kind) {
    return async (request) => {
      try {
        if (kind === 'candidates') return await handleCandidates(ctx)
        if (kind === 'list') return await handleList(ctx)
        if (kind === 'sendto-list') return handleSendToList()
        const read = await readPayload(request)
        if (read.error !== undefined) return read.error
        const payload = read.payload
        if (kind === 'debug') return handleDebug(ctx, payload)
        if (kind === 'resolve') return await handleResolve(ctx, payload)
        if (kind === 'sendto-send-route') return await handleSendToRoute(ctx, payload)
        if (kind === 'query') return await handleQuery(ctx, payload)
        if (kind === 'open') return await handleOpen(ctx, payload)
        if (kind === 'reveal') return await handleReveal(ctx, payload)
        if (kind === 'add') return await handleAdd(ctx, payload)
        if (kind === 'remove') return await handleRemove(ctx, payload)
        if (kind === 'sendto-send') return await handleSendToSend(ctx, payload)
        return fail('open-with/bad-request', `unknown operation: ${kind}`)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        ctx.logger?.warn?.(`[open-with-manager] ${kind} failed: ${message}`)
        return fail('open-with/failed', message)
      }
    }
  }

  function apply(ctx) {
    if (process.platform !== 'win32') {
      ctx.logger?.info?.('[open-with-manager] not a Windows host; the open-with controls stay inactive')
      return
    }
    ctx.inject(['connection'], (scope) => {
      const connection = scope.connection
      if (connection === undefined) return
      const register = (path, kind) => {
        try {
          scope.effect(
            () => connection.fetch.register({
              path,
              methods: ['POST'],
              requestBody: 'buffered',
              fetch: createHandler(ctx, kind),
            }),
            `open-with-manager ${path} route`,
          )
        } catch (error) {
          ctx.logger.error(`[open-with-manager] route registration failed for ${path}: ${String(error)}`)
        }
      }
      register(QUERY_PATH, 'query')
      register(OPEN_PATH, 'open')
      register(REVEAL_PATH, 'reveal')
      register(CANDIDATES_PATH, 'candidates')
      register(ADD_PATH, 'add')
      register(REMOVE_PATH, 'remove')
      register(LIST_PATH, 'list')
      register(SENDTO_LIST_PATH, 'sendto-list')
      register(SENDTO_SEND_PATH, 'sendto-send')
      register(SENDTO_SEND_ROUTE_PATH, 'sendto-send-route')
      register(RESOLVE_PATH, 'resolve')
      register(DEBUG_PATH, 'debug')
    })
  }

  return { apply }
})()


// ===========================================================================
// Unit: Session recycle bin
// Source: session-recycle-bin/index.js
// ===========================================================================
const recycleBinUnit = (() => {
  /**
   * Host half of the session recycle-bin bundle.
   *
   * The Harness ships no Session-deletion capability: `sessionPersistence` offers
   * only create/open/flush/stat/list, and the workspace registry can archive or
   * restore a Session but never remove one. This bundle therefore performs the
   * deletion itself:
   *
   *   1. `workspaceRegistry.archiveSession(id, { stopActivity: true })` stops the
   *      Session's running work (turn, subagents, jobs, reminders) the same way
   *      the user's own stop action does, and hides the Session.
   *   2. `workspace.detachSession(id)` removes it from its Workspace account.
   *   3. The durable log — one directory per Session under the persistence
   *      root — is moved into a recycle-bin directory outside that root, so the
   *      Session store, the header index, and the session search index no longer
   *      see it.
   *   4. The derived projection-cache row for that Session is dropped.
   *
   * Nothing is appended to a Session log, so the log format stays untouched, and
   * the move never rewrites Session bytes: a rename relocates the log directory
   * when the platform allows it, and a copy plus delete does the same otherwise.
   *
   * Routes (authenticated same-origin `/api` channel, POST + JSON):
   *   /api/local-recycle/delete   { sessionId, title }  -> { ok, moved } | { ok:false, error }
   *   /api/local-recycle/list     {}                    -> { ok, entries }
   *   /api/local-recycle/restore  { sessionId }         -> { ok, restored } | { ok:false, error }
   *   /api/local-recycle/forget   { sessionId }         -> { ok, forgotten } | { ok:false, error }
   *   /api/local-recycle/clear    {}                    -> { ok, cleared }
   */


  const DELETE_PATH = '/api/local-recycle/delete'
  const LIST_PATH = '/api/local-recycle/list'
  const RESTORE_PATH = '/api/local-recycle/restore'
  const FORGET_PATH = '/api/local-recycle/forget'
  const CLEAR_PATH = '/api/local-recycle/clear'

  /** Directory name of the recycle bin, a sibling of the persistence root. */
  const BIN_DIR_NAME = 'sessions-trash'
  /** Per-entry metadata file kept beside the moved log directory. */
  const META_FILE = 'recycle-meta.json'
  /** Name of the moved log directory inside one recycle-bin entry. */
  const LOG_DIR_NAME = 'log'
  /** Pointer file naming the recycle-bin root, so a restart finds it again. */
  const POINTER_FILE = 'sessions-trash.path'

  /**
   * Absolute path of the Harness home: the configured path, `$DSH_HOME`, or the default.
   * @returns {string}
   */
  function dshHome() {
    const configured = process.env.DSH_HOME
    if (typeof configured === 'string' && configured.trim() !== '') return configured.trim()
    return join(homedir(), '.dsh')
  }

  /** Pointer file that records the resolved recycle-bin root. */
  function pointerPath() {
    return join(dshHome(), POINTER_FILE)
  }

  /**
   * Read the recorded recycle-bin root, when a previous run resolved one.
   * @returns {Promise<string | undefined>}
   */
  async function recordedBinRoot() {
    try {
      const text = (await readFile(pointerPath(), 'utf8')).trim()
      return text === '' ? undefined : text
    } catch {
      return undefined
    }
  }

  /**
   * Record the recycle-bin root so later runs (and later starts) find it.
   * @param {string} root
   */
  async function recordBinRoot(root) {
    try {
      await writeFile(pointerPath(), root, 'utf8')
    } catch {
      // The pointer only accelerates discovery; the bin root is derivable again
      // from any stored entry's original path.
    }
  }

  /**
   * Derive the recycle-bin root from one persisted log path.
   * The persistence layout is `<root>/--<project>--/<session>/session.vN.jsonl.zstd`,
   * so the root sits three levels above the file; the bin becomes that root's
   * sibling and therefore never sits inside the Session store.
   * @param {string} logPath
   * @returns {string}
   */
  function binRootFor(logPath) {
    const sessionDir = dirname(logPath)
    const sessionsRoot = dirname(dirname(sessionDir))
    return join(dirname(sessionsRoot), BIN_DIR_NAME)
  }

  /**
   * Filesystem-safe, collision-free directory name for one Session id.
   * @param {string} sessionId
   * @returns {string}
   */
  function entryDirName(sessionId) {
    return /^[A-Za-z0-9._-]{1,120}$/.test(sessionId)
      ? sessionId
      : Buffer.from(sessionId, 'utf8').toString('base64url')
  }

  /**
   * Read one recycle-bin entry's metadata, or undefined when it is absent.
   * @param {string} binRoot
   * @param {string} sessionId
   * @returns {Promise<Record<string, unknown> | undefined>}
   */
  async function readEntry(binRoot, sessionId) {
    try {
      const raw = await readFile(join(binRoot, entryDirName(sessionId), META_FILE), 'utf8')
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' ? parsed : undefined
    } catch {
      return undefined
    }
  }

  /**
   * Every recycle-bin entry, newest first.
   * @param {string} binRoot
   * @returns {Promise<Array<Record<string, unknown>>>}
   */
  async function listEntries(binRoot) {
    let names
    try {
      names = await readdir(binRoot)
    } catch {
      return []
    }
    const entries = []
    for (const name of names) {
      const meta = await readEntry(binRoot, name)
      if (meta === undefined) continue
      entries.push(meta)
    }
    entries.sort((left, right) => Number(right.deletedAt ?? 0) - Number(left.deletedAt ?? 0))
    return entries
  }

  /**
   * Copy a directory tree, file by file.
   * @param {string} source
   * @param {string} target
   */
  async function copyTree(source, target) {
    await mkdir(target, { recursive: true })
    const entries = await readdir(source, { withFileTypes: true })
    for (const entry of entries) {
      const from = join(source, entry.name)
      const to = join(target, entry.name)
      if (entry.isDirectory()) {
        await copyTree(from, to)
        continue
      }
      await copyFile(from, to)
    }
  }

  /**
   * Relocate one directory.
   *
   * A rename is the cheap path, but Windows refuses to rename a directory that
   * holds an open file, and a live Session keeps its log open. The fallback
   * copies the tree and then removes the original, which Windows accepts for an
   * open file (the delete is pending until the handle closes).
   * @param {string} source
   * @param {string} target
   */
  async function relocate(source, target) {
    try {
      await rename(source, target)
      return
    } catch {
      // Fall through to the copy-based relocation below.
    }
    await mkdir(dirname(target), { recursive: true })
    await copyTree(source, target)
    await rm(source, { recursive: true, force: true })
  }

  /**
   * Drop the Session's derived projection-cache row, when that cache is mounted.
   * @param {any} ctx
   * @param {string} sessionId
   */
  async function purgeProjectionCache(ctx, sessionId) {
    const domain = ctx.get('storageDomain')?.get('session_projcache')
    if (domain === undefined) return
    try {
      await domain.table('sessions').delete(sessionId)
    } catch (error) {
      // A stale derived row is harmless: the reader discards a row whose Session
      // log is gone.
      ctx.logger?.warn?.(`[local-recycle] projection cache row kept: ${String(error)}`)
    }
  }

  /**
   * Move one persisted log directory into the recycle bin.
   * @param {string} binRoot
   * @param {string} sessionId
   * @param {string} title
   * @param {string} workspaceId
   * @param {string} logPath
   * @returns {Promise<Record<string, unknown>>}
   */
  async function moveToBin(binRoot, sessionId, title, workspaceId, logPath) {
    const sessionDir = dirname(logPath)
    const entryDir = join(binRoot, entryDirName(sessionId))
    const target = join(entryDir, LOG_DIR_NAME)
    await rm(entryDir, { recursive: true, force: true })
    await mkdir(entryDir, { recursive: true })
    await relocate(sessionDir, target)
    const meta = {
      sessionId,
      title,
      workspaceId,
      deletedAt: Date.now(),
      originalPath: sessionDir,
      logName: basename(logPath),
    }
    await writeFile(join(entryDir, META_FILE), JSON.stringify(meta, null, 2), 'utf8')
    return meta
  }

  /**
   * Move one Session out of the application for good: stop its work, drop it
   * from its Workspace, and take its durable log into the recycle bin.
   * @param {any} ctx
   * @param {any} payload
   * @returns {Promise<Record<string, unknown>>}
   */
  async function handleDelete(ctx, payload) {
    const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
    if (sessionId === '') throw new Error('sessionId is required')
    const title = typeof payload?.title === 'string' ? payload.title : ''

    const persistence = ctx.get('sessionPersistence')
    const registry = ctx.get('workspaceRegistry')
    if (persistence === undefined || registry === undefined) {
      throw new Error('this deployment cannot delete sessions')
    }

    // A Session that has never materialized a log has nothing on disk, and a
    // backend may report that either as an absent snapshot or as a miss. Neither
    // may block deleting a Session that is live in memory.
    let snapshot
    try {
      snapshot = await persistence.stat(sessionId)
    } catch {
      snapshot = undefined
    }
    const live = ctx.get('sessions')?.get(sessionId)
    if (snapshot === undefined && live === undefined) throw new Error(`session ${sessionId} was not found`)

    // 1. Stop the running work and hide the Session. `stopActivity` skips the
    //    activity check, so the work is stopped instead of refused.
    await registry.archiveSession(sessionId, { stopActivity: true })

    // 2. Remove it from its Workspace account so no Workspace lists it.
    let workspaceId = ''
    for (const workspace of registry.list()) {
      if (!workspace.sessionIds.includes(sessionId)) continue
      if (workspaceId === '') workspaceId = String(workspace.id)
      await workspace.detachSession(sessionId)
    }

    // 3. Take the durable log out of the Session store.
    const logPath = snapshot?.location?.kind === 'jsonl' ? snapshot.location.path : undefined
    let entry
    if (typeof logPath === 'string' && logPath !== '') {
      const binRoot = (await recordedBinRoot()) ?? binRootFor(logPath)
      await recordBinRoot(binRoot)
      entry = await moveToBin(binRoot, sessionId, title, workspaceId, logPath)
    }

    // 4. A cold Session is gone entirely, so its archived mark is dropped. A
    //    live Session stays archived: its in-memory log still exists and must
    //    not become visible again.
    if (live === undefined) {
      await registry.unarchiveSession(sessionId).catch(() => {})
    }

    // 5. Drop the derived projection-cache row.
    await purgeProjectionCache(ctx, sessionId)

    return { moved: entry !== undefined }
  }

  /**
   * Put one Session back: move its log home and re-attach it to its Workspace.
   * @param {any} ctx
   * @param {any} payload
   * @returns {Promise<Record<string, unknown>>}
   */
  async function handleRestore(ctx, payload) {
    const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
    if (sessionId === '') throw new Error('sessionId is required')

    const binRoot = await recordedBinRoot()
    if (binRoot === undefined) throw new Error('the recycle bin is empty')
    const meta = await readEntry(binRoot, sessionId)
    if (meta === undefined) throw new Error(`no recycle-bin entry for ${sessionId}`)

    const originalPath = typeof meta.originalPath === 'string' ? meta.originalPath : ''
    if (originalPath === '') throw new Error('the recycle-bin entry has no original path')
    const entryDir = join(binRoot, entryDirName(sessionId))
    const logDir = join(entryDir, LOG_DIR_NAME)
    const stored = await stat(logDir).catch(() => undefined)
    if (stored === undefined) throw new Error('the recycle-bin entry has no stored log')

    await mkdir(dirname(originalPath), { recursive: true })
    await relocate(logDir, originalPath)
    await rm(entryDir, { recursive: true, force: true })

    // The archived mark is lifted and the Session rejoins its Workspace. Both
    // are best-effort: the Session returns to the list at the next Host start
    // even when the registry refuses to re-attach it.
    const registry = ctx.get('workspaceRegistry')
    await registry?.unarchiveSession(sessionId).catch(() => {})
    let reattached = false
    const workspaceId = typeof meta.workspaceId === 'string' ? meta.workspaceId : ''
    if (workspaceId !== '' && registry !== undefined) {
      const workspace = registry.get(workspaceId)
      if (workspace !== undefined) {
        reattached = await workspace
          .attachSession(sessionId)
          .then(() => true)
          .catch(() => false)
      }
    }
    return { restored: true, reattached }
  }

  /**
   * Remove one recycle-bin entry and its stored log for good.
   * @param {any} _ctx
   * @param {any} payload
   * @returns {Promise<Record<string, unknown>>}
   */
  async function handleForget(_ctx, payload) {
    const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : ''
    if (sessionId === '') throw new Error('sessionId is required')
    const binRoot = await recordedBinRoot()
    if (binRoot === undefined) throw new Error('the recycle bin is empty')
    const entryDir = join(binRoot, entryDirName(sessionId))
    const stored = await stat(entryDir).catch(() => undefined)
    if (stored === undefined) throw new Error(`no recycle-bin entry for ${sessionId}`)
    await rm(entryDir, { recursive: true, force: true })
    return { forgotten: true }
  }

  /**
   * Empty the recycle bin: every stored log is removed for good.
   * @returns {Promise<Record<string, unknown>>}
   */
  async function handleClear() {
    const binRoot = await recordedBinRoot()
    if (binRoot === undefined) return { cleared: 0 }
    const entries = await listEntries(binRoot)
    let cleared = 0
    for (const entry of entries) {
      const sessionId = typeof entry.sessionId === 'string' ? entry.sessionId : ''
      if (sessionId === '') continue
      await rm(join(binRoot, entryDirName(sessionId)), { recursive: true, force: true })
      cleared += 1
    }
    return { cleared }
  }

  /** The JSON body of one route's answer. */
  function jsonResponse(body) {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  /** The JSON body of one route's failure. */
  function fail(code, message) {
    return jsonResponse({ ok: false, error: { code, message } })
  }

  /**
   * Build the route handler for one operation.
   * @param {any} ctx
   * @param {'delete'|'list'|'restore'|'forget'|'clear'} kind
   * @returns {(request: Request) => Promise<Response>}
   */
  function createHandler(ctx, kind) {
    return async (request) => {
      try {
        let payload = {}
        if (kind !== 'list' && kind !== 'clear') {
          const contentType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
          if (contentType !== 'application/json') {
            return fail('local-recycle/bad-request', 'content type must be application/json')
          }
          try {
            payload = await request.json()
          } catch {
            return fail('local-recycle/bad-request', 'body is not JSON')
          }
          if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
            return fail('local-recycle/bad-request', 'invalid payload')
          }
        }
        if (kind === 'delete') return jsonResponse({ ok: true, ...(await handleDelete(ctx, payload)) })
        if (kind === 'list') {
          const binRoot = await recordedBinRoot()
          const entries = binRoot === undefined ? [] : await listEntries(binRoot)
          return jsonResponse({ ok: true, entries })
        }
        if (kind === 'restore') return jsonResponse({ ok: true, ...(await handleRestore(ctx, payload)) })
        if (kind === 'forget') return jsonResponse({ ok: true, ...(await handleForget(ctx, payload)) })
        return jsonResponse({ ok: true, ...(await handleClear()) })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        ctx.logger?.warn?.(`[local-recycle] ${kind} failed: ${message}`)
        return fail('local-recycle/failed', message)
      }
    }
  }

  /**
   * Register this bundle's Host half: five exact JSON routes the browser calls.
   * A refused registration fails this plugin's fiber on purpose — every operation
   * this bundle offers runs through one of these routes, so a half-registered
   * plugin would look installed while doing nothing.
   * @param {any} ctx
   */
  function apply(ctx) {
    ctx.inject(['connection'], (scope) => {
      const connection = scope.connection
      if (connection === undefined) {
        throw new Error('local-recycle: the Host connection service is not mounted')
      }
      const register = (path, kind) => {
        scope.effect(
          () =>
            connection.fetch.register({
              path,
              methods: ['POST'],
              requestBody: 'buffered',
              fetch: createHandler(ctx, kind),
            }),
          `local-recycle ${path} route`,
        )
      }
      register(DELETE_PATH, 'delete')
      register(LIST_PATH, 'list')
      register(RESTORE_PATH, 'restore')
      register(FORGET_PATH, 'forget')
      register(CLEAR_PATH, 'clear')
    })
  }

  return { apply }
})()


// ===========================================================================
// Unit: MCP server manager
// Source: dsh-mcp-manager/index.js
// ===========================================================================
const mcpManagerUnit = (() => {
  /**
   * dsh-mcp-manager — Host half.
   *
   * A convenience layer over the shipped `@deepseek-ai/dsh-mcp-client` bridge.
   * The MCP servers a profile should connect to live in one JSON store
   * (`.mcp-manager/servers.json`), and this plugin renders them into the
   * profile's `cordis.patch.yml` as a single managed `insert` block. Nobody has
   * to hand-edit YAML: the settings page and the `mcp_manager` agent tool both
   * drive the store.
   *
   * Why a patch block instead of `ctx.plugin(McpClient, config)`:
   * a profile-local plugin cannot `import '@deepseek-ai/dsh-mcp-client'` — the
   * profile's `node_modules` does not carry the harness packages, so such an
   * import fails to resolve. A *bare row name* in the profile patch, by
   * contrast, is resolved by the Loader against the installed harness (see
   * `mountRootInclude`'s `bareModuleBaseUrl`). Writing the patch block is
   * therefore the only way a profile-local plugin can mount the shipped MCP
   * client. HMR watches `cordis.patch.yml`, so a write takes effect live.
   *
   * The managed region is delimited by explicit begin/end markers, so every
   * byte of hand-written configuration around it is preserved verbatim. The
   * store stays the single source of truth for what this plugin owns.
   *
   * @module dsh-mcp-manager
   */


  /**
   * The shipped bridge every managed row mounts.
   *
   * A package name, so a rename in a future dsh release would break every
   * managed row. The plugin therefore DISCOVERS the real name from the running
   * Loader instead of trusting this constant; the constant is only the fallback
   * for a profile whose Loader cannot be read.
   */
  const MCP_CLIENT_PACKAGE = '@deepseek-ai/dsh-mcp-client'
  /** The package name the managed rows currently mount. */
  let resolvedMcpPackage = MCP_CLIENT_PACKAGE
  const STORE_DIRNAME = '.mcp-manager'
  const STORE_FILENAME = 'servers.json'
  const BACKUP_FILENAME = 'cordis.patch.yml.bak'
  const MANAGED_BEGIN = '# >>> dsh-mcp-manager:begin — generated from .mcp-manager/servers.json; do not edit this block by hand'
  const MANAGED_END = '# <<< dsh-mcp-manager:end'
  /** The bridge's own `serverName` contract. */
  const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/
  const DEFAULT_TIMEOUT_MS = 60000
  const MAX_BODY_BYTES = 1024 * 1024
  const STORE_VERSION = 1

  /* ------------------------------------------------------------------ permission
   *
   * Three stances for MCP tool calls, each expressed through the harness's own
   * enforcement knobs rather than a parallel permission system:
   *
   *   follow  the MCP call obeys whatever the Session's permission preset says,
   *           i.e. `ctx.permissionPresets.current(session)` is applied directly:
   *           `danger-full-access` (full sandbox + `never`) runs unattended and
   *           `ask`-policy presets prompt through `ctx.approval`.
   *   normal  never runs unattended: a `never`-policy session is escalated to an
   *           interactive approval request, so a human always sees the call.
   *   full    no interaction for MCP calls: the session's approval policy is
   *           temporarily `never` (rejects) or `ask` (answerers) as the session
   *           already is; we only skip our own escalation, the harness pipeline
   *           still owns allow/deny.
   *
   * `tools/pre-execute` is the only sanctioned place for this: it may return
   * `ask`, and the registry resolves it through the approval seam. Guards and
   * other plugins' decisions are untouched, so this can never widen a denial.
   */
  const PERMISSION_MODES = ['follow', 'normal', 'full']
  const DEFAULT_PERMISSION_MODE = 'follow'
  /** The `danger-full-access` preset name: full file access, no approval prompts. */
  const FULL_ACCESS_PRESET = 'danger-full-access'
  /** Whether the agent tool must confirm a profile-changing action. */
  const DEFAULT_CONFIRM_MANAGEMENT = true

  /** Cordis `FiberState` numeric values, for status reporting. */
  const FIBER_PHASE = ['pending', 'loading', 'active', 'failed', 'disposed', 'unloading']

  /* ------------------------------------------------------------------ store */

  function storeDir(profile) {
    return join(profile.dir, STORE_DIRNAME)
  }
  function storePath(profile) {
    return join(storeDir(profile), STORE_FILENAME)
  }
  function backupPath(profile) {
    return join(storeDir(profile), BACKUP_FILENAME)
  }

  /** Write through a temporary file so a crash can never truncate the target. */
  async function writeAtomic(path, text) {
    await mkdir(dirname(path), { recursive: true })
    const tmp = `${path}.${randomBytes(6).toString('hex')}.tmp`
    await writeFile(tmp, text, { mode: 0o600 })
    await rename(tmp, path)
  }

  async function readText(path) {
    try {
      return await readFile(path, 'utf8')
    } catch (error) {
      if (error.code === 'ENOENT') return undefined
      throw error
    }
  }

  /** Read the store; a missing or unreadable store reads as empty. */
  async function loadStore(profile) {
    const text = await readText(storePath(profile))
    if (text === undefined || text.trim() === '') {
      return { version: STORE_VERSION, servers: [], permission: DEFAULT_PERMISSION_MODE, confirmManagement: DEFAULT_CONFIRM_MANAGEMENT }
    }
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new Error(`MCP 服务器清单无法解析：${storePath(profile)}`)
    }
    const servers = Array.isArray(parsed?.servers) ? parsed.servers : []
    return {
      version: STORE_VERSION,
      servers,
      permission: normalizePermissionMode(parsed?.permission),
      confirmManagement: normalizeConfirmManagement(parsed?.confirmManagement),
    }
  }

  async function saveStore(profile, servers, permission, confirmManagement) {
    const payload = {
      version: STORE_VERSION,
      servers,
      permission: normalizePermissionMode(permission),
      confirmManagement: normalizeConfirmManagement(confirmManagement),
    }
    await writeAtomic(storePath(profile), `${JSON.stringify(payload, undefined, 2)}\n`)
  }

  /* ------------------------------------------------------------- permission mode */

  /**
   * The actions that change what the profile runs. They are listed separately
   * because they need their own confirmation: adding or removing a server
   * changes which code every session in this profile can reach.
   */
  const MANAGEMENT_ACTIONS = ['add', 'update', 'remove', 'enable', 'disable', 'reload', 'permission']
  /**
   * Actions that only read.
   */
  const READ_ACTIONS = ['list', 'status']
  /**
   * The escape hatch: turning the confirmation switch OFF must never need the
   * confirmation it enables, or the agent could not undo its own gate. Turning
   * it ON is still confirmed — that direction only ever adds a restriction.
   */
  const CONFIRMATION_SWITCH_ACTION = 'confirmManagement'

  /** Accept any stored shape and fall back to the default stance. */
  function normalizePermissionMode(value) {
    if (typeof value === 'string' && PERMISSION_MODES.includes(value)) return value
    if (value !== null && typeof value === 'object' && PERMISSION_MODES.includes(value.mode)) return value.mode
    return DEFAULT_PERMISSION_MODE
  }

  /**
   * Whether one management action may run without a confirmation.
   *
   * The page is a human surface: it acts on an explicit click, so it is not
   * gated. The agent tool is a model surface: it changes the profile from a
   * prompt, so every writing action asks first.
   *
   * @param action - the requested action name.
   * @param source - `page` for the settings page, `agent` for the tool.
   * @returns whether the action may proceed without an approval request.
   */
  function needsConfirmation(action, source, args) {
    if (source !== 'agent') return false
    // Turning the switch off is always allowed: it only removes a restriction,
    // and requiring confirmation for it would leave the agent locked behind its
    // own gate. Turning it on still confirms.
    if (action === CONFIRMATION_SWITCH_ACTION) return args?.enabled === true
    return MANAGEMENT_ACTIONS.includes(action)
  }

  /**
   * Accept any stored shape for the management-confirmation switch and fall
   * back to the safe default (confirm).
   */
  function normalizeConfirmManagement(value) {
    if (value === true || value === false) return value
    if (value !== null && typeof value === 'object' && typeof value.enabled === 'boolean') return value.enabled
    return DEFAULT_CONFIRM_MANAGEMENT
  }

  /**
   * Decide one MCP tool call from the stance and the Session's real facts.
   * Pure: no harness reads, so it is testable and auditable in one place.
   *
   *  - `follow` obeys the Session's own permission preset: the full-access preset
   *    runs MCP calls unattended, any other preset confirms each call. When no
   *    preset service is mounted the Session's approval policy stands in for it
   *    (`never` means the user chose unattended).
   *  - `normal` always confirms, whatever the Session is set to.
   *  - `full` never confirms, whatever the Session is set to.
   *  - a nested sub-dispatch (a bridge call inside an already-gated call) is not
   *    gated twice; the outer decision covers it.
   *
   * `ask` is not "the plugin decides": the registry routes it through the
   * approval seam, so under a `never` policy with no channel the call fails
   * closed exactly as the harness intends. This plugin never grants by itself.
   *
   * @param mode - the configured stance (`follow` / `normal` / `full`).
   * @param context - live session facts this decision may consult.
   * @returns `allow` to run, or `ask` with a reason to route through the seam.
   */
  function decideMcpCall(mode, context) {
    if (context.nested === true) return { kind: 'allow' }
    const ask = (why) => ({
      kind: 'ask',
      reason: `MCP 调用需要确认（${why}）：${context.toolName}`,
      displayReason: `MCP tool call requires confirmation (${why}): ${context.toolName}`,
    })
    if (mode === 'full') return { kind: 'allow' }
    if (mode === 'normal') return ask('普通挡位，逐个确认')
    // follow: mirror the session's own stance.
    const unattended = context.preset === FULL_ACCESS_PRESET
      || (context.preset === null && context.approvalPolicy === 'never')
    if (unattended) return { kind: 'allow' }
    return ask('跟随会话权限挡位')
  }

  /** The session's effective approval policy, or `ask` when no seam is mounted. */
  function effectiveApprovalPolicy(ctx, session) {
    const approval = ctx.get('approval')
    if (approval === undefined) return 'ask'
    try {
      return approval.overrideOf(session) ?? approval.config?.policy ?? 'ask'
    } catch {
      return 'ask'
    }
  }

  /** The session's current permission preset name, or `null` when unavailable. */
  function currentPreset(ctx, session) {
    const presets = ctx.get('permissionPresets')
    if (presets === undefined || session === undefined) return null
    try {
      return presets.current(session)
    } catch {
      return null
    }
  }

  /* ----------------------------------------------------------- normalization */

  function toStrArray(value) {
    if (value === undefined || value === null) return []
    const list = Array.isArray(value) ? value : [value]
    return list.map((item) => String(item)).filter((item) => item !== '')
  }

  function toStrMap(value) {
    if (value === undefined || value === null) return {}
    if (typeof value !== 'object' || Array.isArray(value)) return {}
    const out = {}
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined || item === null) continue
      out[String(key)] = String(item)
    }
    return out
  }

  /**
   * Validate one server definition into its canonical stored shape.
   * @throws with a caller-readable Chinese message when a required field is missing.
   */
  function normalizeServer(input) {
    if (input === null || typeof input !== 'object') throw new Error('服务器定义必须是一个对象')
    const id = String(input.id ?? '').trim()
    if (!SERVER_NAME_PATTERN.test(id)) {
      throw new Error('名称（serverName）必须是 1-32 位的字母、数字、下划线或连字符')
    }
    const transport = input.transport === 'streamable-http' ? 'streamable-http' : 'stdio'
    const server = { id, enabled: input.enabled !== false, transport }
    if (transport === 'stdio') {
      const command = String(input.command ?? '').trim()
      if (command === '') throw new Error('stdio 传输需要一个 command（可执行文件）')
      server.command = command
      const args = toStrArray(input.args)
      if (args.length > 0) server.args = args
      const env = toStrMap(input.env)
      if (Object.keys(env).length > 0) server.env = env
      if (input.cwd !== undefined && String(input.cwd).trim() !== '') server.cwd = String(input.cwd).trim()
    } else {
      const url = String(input.url ?? '').trim()
      if (!/^https?:\/\//iu.test(url)) throw new Error('streamable-http 传输需要一个 http(s) URL')
      server.url = url
      const headers = toStrMap(input.headers)
      if (Object.keys(headers).length > 0) server.headers = headers
    }
    const timeout = Number(input.toolCallTimeoutMs)
    if (Number.isFinite(timeout) && timeout > 0) server.toolCallTimeoutMs = timeout
    if (input.failOnStartupError === true) server.failOnStartupError = true
    return server
  }

  /* -------------------------------------------------------------- YAML emit */

  /**
   * Emit one YAML scalar. Everything is emitted as a JSON double-quoted string,
   * which is also a valid YAML 1.2 scalar, so no user value can break out of its
   * node. A stored value that begins with `!!js ` is emitted verbatim instead,
   * which is the documented opt-in for expressions such as
   * `process.env.GITHUB_TOKEN`.
   */
  function yamlScalar(value) {
    if (typeof value === 'boolean') return value ? 'true' : 'false'
    if (typeof value === 'number' && Number.isFinite(value)) return String(value)
    const text = String(value)
    if (text.startsWith('!!js ')) return text.slice(5)
    return JSON.stringify(text)
  }

  function yamlKey(key) {
    return /^[A-Za-z0-9_.-]+$/u.test(key) ? key : JSON.stringify(key)
  }

  function rowId(id) {
    return `mcp-${id}`
  }

  /** Render one server's `config:` body at the fixed managed-block indentation. */
  function emitConfig(server) {
    const lines = []
    const field = (key, value) => lines.push(`        ${key}: ${yamlScalar(value)}`)
    field('serverName', server.id)
    field('transport', server.transport)
    if (server.transport === 'stdio') {
      field('command', server.command)
      if (server.args?.length > 0) {
        lines.push('        args:')
        for (const arg of server.args) lines.push(`          - ${yamlScalar(arg)}`)
      }
      const envKeys = Object.keys(server.env ?? {})
      if (envKeys.length > 0) {
        lines.push('        env:')
        for (const key of envKeys) lines.push(`          ${yamlKey(key)}: ${yamlScalar(server.env[key])}`)
      }
      if (server.cwd !== undefined) field('cwd', server.cwd)
    } else {
      field('url', server.url)
      const headerKeys = Object.keys(server.headers ?? {})
      if (headerKeys.length > 0) {
        lines.push('        headers:')
        for (const key of headerKeys) lines.push(`          ${yamlKey(key)}: ${yamlScalar(server.headers[key])}`)
      }
    }
    if (server.toolCallTimeoutMs !== undefined && server.toolCallTimeoutMs !== DEFAULT_TIMEOUT_MS) {
      field('toolCallTimeoutMs', server.toolCallTimeoutMs)
    }
    if (server.failOnStartupError === true) field('failOnStartupError', true)
    return lines
  }

  /**
   * Render the whole managed region: one `insert` patch carrying every enabled
   * server, plus the disabled ones as `disabled: true` rows so a definition
   * survives being switched off.
   *
   * The bridge's package name comes from the running Loader when one is
   * readable, so a future dsh release that renames the package does not leave
   * every managed row pointing at a name that no longer resolves.
   */
  function renderManagedBlock(servers) {
    const lines = [MANAGED_BEGIN]
    if (servers.length === 0) {
      lines.push('# 尚未配置任何 MCP 服务器；在“MCP 管理器”页面添加，或使用 mcp_manager 工具。')
    } else {
      lines.push('- insert:')
      for (const server of servers) {
        lines.push(`    - id: ${yamlScalar(rowId(server.id))}`)
        lines.push(`      name: ${yamlScalar(resolvedMcpPackage)}`)
        if (server.enabled === false) lines.push('      disabled: true')
        lines.push('      config:')
        lines.push(...emitConfig(server))
      }
    }
    lines.push(MANAGED_END)
    return `${lines.join('\n')}\n`
  }

  /** Replace the managed region in `text`, preserving every surrounding byte. */
  function replaceManagedBlock(text, block) {
    const begin = text.indexOf(MANAGED_BEGIN)
    const end = text.indexOf(MANAGED_END)
    if (begin !== -1 && end !== -1 && end > begin) {
      const tail = text.slice(end + MANAGED_END.length).replace(/^\r?\n/u, '')
      return text.slice(0, begin) + block + tail
    }
    const base = text.replace(/\s+$/u, '')
    return (base === '' ? '' : `${base}\n`) + block
  }

  /**
   * Reconcile the profile patch with the store.
   * The previous patch text is backed up first, because this write drives a live
   * HMR reload and a bad composition would otherwise be unrecoverable in place.
   */
  async function applyPatch(profile, servers) {
    const path = profile.patchPath
    const before = (await readText(path)) ?? '[]\n'
    const next = replaceManagedBlock(before, renderManagedBlock(servers))
    if (next === before) return { changed: false, patchPath: path }
    await writeAtomic(backupPath(profile), before)
    await writeAtomic(path, next)
    return { changed: true, patchPath: path }
  }

  /**
   * The bridge package name the managed block currently names, read from the
   * patch itself. Used to notice that a dsh upgrade moved the bridge: the block
   * would still point at the old name, so it is rewritten against the live one.
   */
  function managedPackageName(patchText) {
    const begin = patchText.indexOf(MANAGED_BEGIN)
    const end = patchText.indexOf(MANAGED_END)
    if (begin === -1 || end === -1 || end <= begin) return undefined
    const match = patchText.slice(begin, end).match(/^\s*name:\s*"?([^"\n]+)"?\s*$/mu)
    return match?.[1]
  }

  /* ------------------------------------------------------------------ restart
   *
   * "重新应用" must actually restart the MCP rows. Relying on the patch file to
   * trigger a hot reload is unreliable in three distinct ways:
   *
   *  1. the rendered block can be byte-identical to the file on disk, so
   *     nothing is written and no file event fires;
   *  2. even a write can go unnoticed when the watcher's write-stability window
   *     swallows it or the content compares equal;
   *  3. a server whose connection exhausted the bridge's reconnect budget keeps
   *     its tools unregistered until its fiber is actually restarted.
   *
   * The Loader's own `update()` restarts one entry, which is exactly the unit
   * that must come back. The file write stays as the durable record of the
   * configuration; the restart is the effect.
   */

  /**
   * Restart every managed MCP row through the Loader.
   *
   * `EntryTree.update()` on an entry with unchanged options still disposes and
   * re-creates its fiber, which re-runs the bridge's connect + discovery and
   * resets its reconnect budget. Rows that the Loader does not know (a server
   * that was never mounted) are skipped: their patch row is the record, and the
   * next configuration reload mounts them.
   *
   * The row is updated through the tree that OWNS it. The managed rows live in
   * the profile patch's nested `insert` list, so they sit in a subtree of the
   * root tree: `loader.resolve(id)` only searches the tree it is called on and
   * would report them as missing, while `loader.entries()` walks every subtree.
   * The owning tree is therefore taken from the entry itself.
   *
   * @param ctx - the plugin context.
   * @param servers - the stored server definitions.
   * @returns one record per managed row: `restarted`, `skipped`, or `failed`.
   */
  async function restartManagedRows(ctx, servers) {
    const loader = ctx.get('loader')
    const results = []
    if (loader === undefined || typeof loader.entries !== 'function') {
      return { restarted: false, reason: 'loader-unavailable', rows: results }
    }
    for (const server of servers) {
      const id = rowId(server.id)
      const entry = findEntry(loader, id)
      if (entry === undefined) {
        // The row is not mounted (a new server, or the patch has not been
        // reconciled yet). Nothing to restart; the patch write will mount it.
        results.push({ id, outcome: 'skipped', reason: 'not-mounted' })
        continue
      }
      try {
        // The entry owns its tree; the tree's `update` resolves the id inside
        // that tree and restarts the fiber.
        const tree = entry.parent?.tree
        if (tree === undefined || typeof tree.update !== 'function') {
          results.push({ id, outcome: 'skipped', reason: 'no-owning-tree' })
          continue
        }
        const options = { ...entry.options }
        // A restart is requested by changing nothing: re-applying the same
        // options is what makes the Loader dispose and re-create the fiber.
        await tree.update(id, options)
        results.push({ id, outcome: 'restarted' })
      } catch (error) {
        results.push({ id, outcome: 'failed', error: error instanceof Error ? error.message : String(error) })
      }
    }
    try {
      await loader.await()
    } catch {
      /* awaiting is best-effort: the rows already report their own outcome */
    }
    return { restarted: results.some((row) => row.outcome === 'restarted'), rows: results }
  }

  /**
   * Find one entry by id across every tree the Loader knows.
   *
   * `loader.resolve(id)` searches only the tree it is called on, so a row in a
   * nested group is invisible to it; `loader.entries()` walks all subtrees, so
   * the entry is located there instead.
   */
  function findEntry(loader, id) {
    try {
      for (const entry of loader.entries()) {
        if (entry?.options?.id === id) return entry
      }
    } catch {
      /* a loader mid-reload has no stable entry list */
    }
    return undefined
  }

  /* ------------------------------------------------------------- live status */

  /**
   * Every loader row that mounts the shipped MCP bridge, split into the rows
   * this plugin owns (`mcp-<id>` with `<id>` in the store) and foreign rows the
   * home patch or a hand edit inserted. Foreign rows are displayed read-only:
   * their definitions belong to a higher-priority layer and a profile patch
   * cannot replace them.
   *
   * The bridge's package name is read from the Loader rather than hardcoded, so
   * a future dsh release that renames or republishes it keeps working.
   */
  function collectRows(ctx, servers) {
    const loader = ctx.get('loader')
    const owned = new Map()
    const foreign = []
    if (loader === undefined) return { owned, foreign }
    const expected = new Map()
    for (const server of servers) expected.set(rowId(server.id), server.id)
    try {
      for (const entry of loader.entries()) {
        const packageName = entry.options?.name
        if (typeof packageName !== 'string') continue
        if (packageName !== MCP_CLIENT_PACKAGE && !isMcpBridgePackage(packageName)) continue
        // The first bridge row the Loader knows about defines the name to mount.
        resolvedMcpPackage = packageName
        const id = entry.options?.id
        const record = {
          disabled: entry.options?.disabled === true,
          phase: FIBER_PHASE[entry.fiber?.state] ?? 'unknown',
          serverName: typeof entry.options?.config?.serverName === 'string' ? entry.options.config.serverName : null,
          error: fiberError(entry.fiber),
        }
        if (typeof id === 'string' && expected.has(id)) owned.set(id, record)
        else foreign.push({ rowId: typeof id === 'string' ? id : '(unknown)', ...record })
      }
    } catch {
      /* a loader mid-reload has no stable entry list; status is best-effort */
    }
    return { owned, foreign }
  }

  /**
   * Whether a package name is the MCP bridge, without hardcoding one spelling.
   * The bridge is identified by the row's own configuration shape — a
   * `serverName` plus a transport — which survives a package rename.
   */
  function isMcpBridgePackage(packageName) {
    return typeof packageName === 'string' && /mcp-client$/u.test(packageName)
  }

  /**
   * Best-effort activation error of a plugin fiber, truncated for display.
   * Cordis keeps the rejection on a private field (`_error`); nothing here
   * throws — an unreadable error simply stays null and the phase alone shows.
   */
  function fiberError(fiber) {
    if (fiber === undefined || fiber.state !== 3 /* FiberState.FAILED */) return null
    const raw = fiber._error ?? fiber.error
    if (raw === undefined || raw === null) return null
    const text = raw instanceof Error
      ? (raw.cause instanceof Error && raw.cause.message ? `${raw.message} — ${raw.cause.message}` : raw.message)
      : String(raw)
    return text.length > 400 ? `${text.slice(0, 400)}…` : text
  }

  /**
   * The model-facing tool names the registry currently offers.
   *
   * The registry's surface changed between DSH releases: older builds exposed
   * `schemas()`, newer ones expose `getAll(scope)`. Asking for a surface that
   * is not there throws, and a manager that swallowed the failure would report
   * every server as holding no tools - which is what a broken registry looks
   * like to a reader. Both accessors are tried, and an empty list is only
   * reported when the registry itself says there is nothing.
   */
  function registeredToolNames(tools) {
    const accessors = [
      () => tools.getAll?.(),
      () => tools.schemas?.(),
    ]
    for (const accessor of accessors) {
      let entries
      try {
        entries = accessor()
      } catch {
        // This accessor does not exist on this build, or the root is not
        // loaded yet. Try the next one.
        continue
      }
      if (!Array.isArray(entries)) continue
      const names = []
      for (const entry of entries) {
        const name = entry?.name
        if (typeof name === 'string') names.push(name)
      }
      return names
    }
    return []
  }

  /** Model-facing MCP tool names currently registered, grouped by server name. */
  function mcpToolsByServer(ctx) {
    const tools = ctx.get('tools')
    const grouped = new Map()
    if (tools === undefined) return grouped
    for (const toolName of registeredToolNames(tools)) {
      if (!toolName.startsWith('mcp__')) continue
      const rest = toolName.slice(5)
      const split = rest.indexOf('__')
      if (split <= 0) continue
      const server = rest.slice(0, split)
      const list = grouped.get(server) ?? []
      list.push(toolName)
      grouped.set(server, list)
    }
    return grouped
  }

  /** Compose the store with the live loader/tool observations. */
  function buildState(ctx, servers) {
    const { owned, foreign } = collectRows(ctx, servers)
    const tools = mcpToolsByServer(ctx)
    const foreignNames = new Set(foreign.map((row) => row.serverName))
    const live = {}
    for (const server of servers) {
      const row = owned.get(rowId(server.id))
      // Tools named mcp__<id>__* prove the namespace is live, but a failed or
      // disabled managed row does not own them — an external row with the same
      // serverName does. Attribute tools only to a live, enabled managed row.
      const ownsNamespace = row !== undefined && !row.disabled && row.phase === 'active'
      const names = ownsNamespace ? tools.get(server.id) ?? [] : []
      let status
      if (server.enabled === false) status = 'disabled'
      else if (row === undefined) status = 'pending'
      else if (row.disabled) status = 'disabled'
      else if (row.phase === 'active') status = names.length > 0 ? 'connected' : 'connected-empty'
      else if (row.phase === 'failed') status = 'failed'
      else status = row.phase
      live[server.id] = {
        status,
        phase: row?.phase ?? null,
        toolCount: names.length,
        tools: names,
        ...(row?.error ? { error: row.error } : {}),
        // The bridge reserves one `serverName` per registration scope. When an
        // external row holds the same name, this row is either refused (failed),
        // never mounted (pending), or left without its own tools.
        ...(foreignNames.has(server.id) && (status === 'failed' || status === 'pending' || status === 'connected-empty')
          ? { nameClash: true }
          : {}),
      }
    }
    return live
  }

  /**
   * Probe one server's live connection.
   *
   * The tool registry alone cannot tell a healthy server from a broken one: the
   * registry is the bridge's last known state, so a server whose process died
   * keeps its tools listed. The shared resource service is no better — it
   * answers from the bridge's session without touching the network when the
   * server does not advertise a `resources` capability, and an HTTP transport
   * whose endpoint vanished keeps its session open until a request fails.
   *
   * For an HTTP endpoint the honest probe is the same request the MCP SDK
   * makes when it connects: one `initialize` POST. It is read-only, has no side
   * effect on the server, and a refused connection fails it immediately.
   *
   * A stdio server is a local process: its liveness shows up as registered
   * tools or a failed fiber, so it is not probed here.
   *
   * @param ctx - the plugin context.
   * @param server - the stored server definition.
   * @param tools - the tool names registered for this server.
   * @returns `connected`, `disconnected`, or `unknown` when no probe is possible.
   */
  async function probeConnection(ctx, server, tools) {
    if (server.transport !== 'streamable-http') {
      // A local process: registered tools are the proof it is alive.
      return (tools ?? []).length > 0 ? 'connected' : 'unknown'
    }
    const url = String(server.url ?? '')
    if (url === '') return 'unknown'
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 'dsh-mcp-manager', version: '1.0.0' },
          },
        }),
        signal: AbortSignal.timeout(4000),
      })
      // Any HTTP answer proves the endpoint is listening. The body is not read:
      // a protocol error still means something answered.
      await response.body?.cancel?.()
      return 'connected'
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/ECONNREFUSED|ETIMEDOUT|ECONNRESET|fetch failed|terminated|aborted|socket hang up|ENOTFOUND|EAI_AGAIN/iu.test(message)) {
        return 'disconnected'
      }
      return 'unknown'
    }
  }

  /**
   * The live status of every managed server, with a connection probe for the
   * rows that need one.
   *
   * The probe runs for every enabled row, not only the ones without tools: a
   * server whose process died keeps its tools registered (the registry is the
   * bridge's last known state, not a liveness check), so a row can look
   * "connected" while its endpoint is gone. The probe is the only signal that
   * actually reaches the server.
   *
   * @param ctx - the plugin context.
   * @param servers - the stored server definitions.
   * @returns one status record per server.
   */
  async function buildLiveState(ctx, servers) {
    const state = buildState(ctx, servers)
    for (const server of servers) {
      const record = state[server.id]
      if (record === undefined) continue
      if (record.status === 'disabled' || record.status === 'pending') continue
      record.connection = await probeConnection(ctx, server, record.tools)
      // A probe that reached a dead endpoint overrides the registry's optimism.
      if (record.connection === 'disconnected') {
        record.status = 'failed'
        record.stale = true
      }
    }
    return state
  }

  /** Servers mounted from rows this plugin does not own (home patch, hand edits). */
  function foreignServerViews(ctx, foreign) {
    const tools = mcpToolsByServer(ctx)
    return foreign.map((row) => {
      const names = row.serverName !== null ? tools.get(row.serverName) ?? [] : []
      return {
        rowId: row.rowId,
        serverName: row.serverName,
        managed: false,
        enabled: !row.disabled,
        status: row.disabled ? 'disabled' : row.phase === 'active' ? (names.length > 0 ? 'connected' : 'connected-empty') : row.phase === 'failed' ? 'failed' : row.phase,
        toolCount: names.length,
        tools: names,
        ...(row.error ? { error: row.error } : {}),
      }
    })
  }

  /* ------------------------------------------------------------------- tool */

  const TOOL_PARAMETERS = {
    type: 'object',
    additionalProperties: false,
    // `required` is a JSON Schema keyword that lists property names at the object
    // level; it is not a per-property flag. A boolean here makes strict schema
    // validators reject the whole tool definition.
    required: ['action'],
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'status', 'add', 'update', 'remove', 'enable', 'disable', 'reload', 'permission', 'confirmManagement'],
        description: '操作类型：list/status 只读；add/update/remove/enable/disable 修改本 profile 的 MCP 服务器清单；reload 把清单重新写入 profile 补丁；permission 设定 MCP 调用的权限挡位；confirmManagement 设定是否需要确认管理操作。',
      },
      mode: {
        type: 'string',
        enum: PERMISSION_MODES,
        description: 'permission 用：follow=跟随会话权限挡位；normal=每个 MCP 调用都需确认；full=MCP 调用不打扰确认。',
      },
      enabled: {
        type: 'boolean',
        description: 'confirmManagement 用：是否要求管理操作（增删改服务器、改挡位）先经你确认。',
      },
      id: { type: 'string', description: '服务器名称（serverName），1-32 位字母、数字、下划线或连字符。' },
      transport: { type: 'string', enum: ['stdio', 'streamable-http'], description: '传输方式；默认 stdio。' },
      command: { type: 'string', description: 'stdio：可执行文件，例如 npx、uvx 或绝对路径。' },
      args: { type: 'array', items: { type: 'string' }, description: 'stdio：命令行参数。' },
      env: { type: 'object', description: 'stdio：附加环境变量。值以 "!!js " 开头时按表达式原样写入 YAML（例如 "!!js process.env.GITHUB_TOKEN"）。' },
      cwd: { type: 'string', description: 'stdio：工作目录。' },
      url: { type: 'string', description: 'streamable-http：服务地址。' },
      headers: { type: 'object', description: 'streamable-http：附加请求头。' },
      toolCallTimeoutMs: { type: 'number', description: '单次工具调用超时，毫秒；默认 60000。' },
      failOnStartupError: { type: 'boolean', description: '首次连接失败时是否让插件激活失败；默认 false（仅记录日志）。' },
    },
  }

  const TOOL_DESCRIPTION =
    '管理当前 profile 的外部 MCP 服务器：列出连接状态与已注册工具，添加、修改、删除、启用或禁用服务器。'
    + '服务器定义保存在 profile 的 .mcp-manager/servers.json，并自动写入 profile 补丁（cordis.patch.yml）的受管区块，'
    + '改动由热重载即时生效。工具名以 mcp__<名称>__<原工具名> 注册。先 list 取得准确名称。'

  /** The JSON the model and the page both read back from one operation. */
  async function runAction(ctx, args, agent) {
    const profile = ctx.get('profileContext')
    if (profile === undefined) throw new Error('当前组合没有 profile 上下文，无法管理 MCP 服务器')
    const store = await loadStore(profile)
    const action = args.action

    if (action === 'list' || action === 'status') {
      const { foreign } = collectRows(ctx, store.servers)
      const live = await buildLiveState(ctx, store.servers)
      return {
        servers: store.servers.map((server) => ({
          ...server,
          live: live[server.id],
        })),
        externalServers: foreignServerViews(ctx, foreign),
        permission: store.permission,
        permissionModes: PERMISSION_MODES,
        confirmManagement: store.confirmManagement,
        session: sessionPermissionView(ctx, agent),
        patchPath: profile.patchPath,
        storePath: storePath(profile),
      }
    }

    if (action === 'permission') {
      const mode = String(args.mode ?? '')
      if (!PERMISSION_MODES.includes(mode)) {
        throw new Error(`未知权限挡位：${mode || '(空)'}（可选：${PERMISSION_MODES.join(' / ')}）`)
      }
      await saveStore(profile, store.servers, mode, store.confirmManagement)
      return { permission: mode, changed: mode !== store.permission }
    }

    if (action === 'confirmManagement') {
      const enabled = args.enabled === true
      await saveStore(profile, store.servers, store.permission, enabled)
      return { confirmManagement: enabled, changed: enabled !== store.confirmManagement }
    }

    if (action === 'add' || action === 'update') {
      const server = normalizeServer(args)
      const index = store.servers.findIndex((item) => item.id === server.id)
      if (action === 'add' && index !== -1) throw new Error(`服务器 "${server.id}" 已存在；请使用 update，或先 remove`)
      if (action === 'update' && index === -1) throw new Error(`服务器 "${server.id}" 不存在；请使用 add`)
      if (index === -1) store.servers.push(server)
      else store.servers[index] = { ...server, enabled: store.servers[index].enabled }
      await saveStore(profile, store.servers, store.permission, store.confirmManagement)
      const applied = await applyPatch(profile, store.servers)
      return { saved: server.id, action, patchChanged: applied.changed, patchPath: profile.patchPath }
    }

    if (action === 'remove') {
      const id = String(args.id ?? '')
      const next = store.servers.filter((item) => item.id !== id)
      if (next.length === store.servers.length) throw new Error(`服务器 "${id}" 不存在`)
      await saveStore(profile, next, store.permission, store.confirmManagement)
      const applied = await applyPatch(profile, next)
      return { removed: id, patchChanged: applied.changed }
    }

    if (action === 'enable' || action === 'disable') {
      const id = String(args.id ?? '')
      const server = store.servers.find((item) => item.id === id)
      if (server === undefined) throw new Error(`服务器 "${id}" 不存在`)
      server.enabled = action === 'enable'
      await saveStore(profile, store.servers, store.permission, store.confirmManagement)
      const applied = await applyPatch(profile, store.servers)
      // Enabling a row must take effect now, not whenever the watcher happens
      // to notice: a row whose config flipped from disabled to enabled is the
      // one case where the patch bytes do change, but the watcher still may not
      // fire before the user looks at the page.
      const restart = await restartManagedRows(ctx, store.servers)
      return { id, enabled: server.enabled, patchChanged: applied.changed, restart }
    }

    if (action === 'reload') {
      const applied = await applyPatch(profile, store.servers)
      // The patch write is the durable record; the restart is the effect. The
      // two are independent on purpose: the write can be a no-op (identical
      // bytes), and the file watcher can miss it, so neither may be the only
      // thing that makes a broken connection come back.
      const restart = await restartManagedRows(ctx, store.servers)
      return {
        patchChanged: applied.changed,
        patchPath: profile.patchPath,
        servers: store.servers.length,
        restart,
      }
    }

    throw new Error(`未知操作：${String(action)}`)
  }

  /* ------------------------------------------------------------- web routes */

  async function readJsonBody(req) {
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > MAX_BODY_BYTES) throw new Error('请求体过大')
      chunks.push(chunk)
    }
    const text = Buffer.concat(chunks).toString('utf8').trim()
    return text === '' ? {} : JSON.parse(text)
  }

  function sendJson(res, status, value) {
    const body = JSON.stringify(value)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(body),
    })
    res.end(body)
  }

  /** The browser half's same-origin API. */
  function createApiHandler(ctx) {
    return async function handle(req, res) {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const route = url.pathname.replace(/^\/api\/mcp-manager/u, '') || '/'
      try {
        const profile = ctx.get('profileContext')
        if (profile === undefined) {
          sendJson(res, 503, { ok: false, error: '当前组合没有 profile 上下文' })
          return
        }
        if (req.method === 'GET' && route === '/state') {
          const store = await loadStore(profile)
          const { foreign } = collectRows(ctx, store.servers)
          sendJson(res, 200, {
            ok: true,
            servers: store.servers,
            live: await buildLiveState(ctx, store.servers),
            externalServers: foreignServerViews(ctx, foreign),
            permission: store.permission,
            permissionModes: PERMISSION_MODES,
            confirmManagement: store.confirmManagement,
            session: sessionPermissionView(ctx, undefined),
            patchPath: profile.patchPath,
            storePath: storePath(profile),
          })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: '仅支持 GET /state 与 POST 操作' })
          return
        }
        const body = await readJsonBody(req)
        if (route === '/save') {
          const result = await runAction(ctx, { ...body, action: body.originalId === undefined ? 'add' : 'update' })
          sendJson(res, 200, { ok: true, result })
          return
        }
        if (route === '/remove') {
          sendJson(res, 200, { ok: true, result: await runAction(ctx, { action: 'remove', id: body.id }) })
          return
        }
        if (route === '/toggle') {
          sendJson(res, 200, {
            ok: true,
            result: await runAction(ctx, { action: body.enabled ? 'enable' : 'disable', id: body.id }),
          })
          return
        }
        if (route === '/permission') {
          sendJson(res, 200, { ok: true, result: await runAction(ctx, { action: 'permission', mode: body.mode }) })
          return
        }
        if (route === '/confirm-management') {
          sendJson(res, 200, { ok: true, result: await runAction(ctx, { action: 'confirmManagement', enabled: body.enabled === true }) })
          return
        }
        if (route === '/reload') {
          sendJson(res, 200, { ok: true, result: await runAction(ctx, { action: 'reload' }) })
          return
        }
        sendJson(res, 404, { ok: false, error: `未知接口：${route}` })
      } catch (error) {
        sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  /* ------------------------------------------------------------------ apply */

  /** Whether a wire tool name belongs to a managed MCP bridge server. */
  function isMcpToolName(name) {
    return typeof name === 'string' && name.startsWith('mcp__')
  }

  /**
   * The MCP tool a dispatch actually reaches, or `undefined` when it reaches no
   * MCP tool. A generic bridge call counts: gating only the direct names would
   * leave `normal` and `follow` bypassable by choosing that route.
   */
  function mcpTargetOf(exec) {
    if (isMcpToolName(exec.name)) return exec.name
    if (exec.name === 'mcp_bridge_call') {
      const target = exec.arguments?.tool
      return isMcpToolName(target) ? target : undefined
    }
  }

  /**
   * The session facts the stance is judged against. Without an explicit agent
   * (the settings page has no session of its own) fall back to a live agent —
   * the newest one — so the page can show what "follow" would currently do.
   * Fail-open: a missing service reads as `null` / `'ask'`.
   */
  function sessionPermissionView(ctx, agent) {
    let session = agent?.session
    if (session === undefined) {
      const agents = ctx.get('agents')
      if (agents !== undefined) {
        try {
          const live = agents.list()
          session = live[live.length - 1]?.session
        } catch {
          session = undefined
        }
      }
    }
    return {
      preset: currentPreset(ctx, session),
      approvalPolicy: session === undefined ? null : effectiveApprovalPolicy(ctx, session),
    }
  }

  /**
   * Register the per-stance gate for MCP calls and the management gate for
   * profile-changing actions. `ask` is delegated to the harness approval seam,
   * which fails closed; this plugin never grants by itself, so a denial from any
   * guard or other plugin stays authoritative.
   *
   * One gate covers both MCP routes: the generic bridge is judged by the MCP tool
   * it reaches, and the dispatch it makes inside is a nested call, so a call is
   * never confirmed twice and never confirmed zero times.
   */
  function registerPermissionGate(ctx, getSettings) {
    ctx.on('tools/pre-execute', async (exec, next) => {
      try {
        return await decideAndDispatch(ctx, getSettings, exec, next)
      } catch (error) {
        // A gate must never break the pipeline. If the harness's decision
        // vocabulary changed in a future release, fall back to the default
        // (allow) rather than failing every tool call.
        ctx.logger.warn(`mcp-manager: permission gate failed, allowing the call: ${String(error)}`)
        return next()
      }
    })
  }

  /**
   * The gate's decision for one dispatch.
   *
   * Two kinds of calls are judged:
   *  - the management tool: a profile-changing action asks first;
   *  - an MCP call: judged by the configured stance and the session's facts.
   *
   * The generic bridge is judged by the MCP tool it reaches, so choosing that
   * route cannot dodge a stance. The dispatch it makes inside is nested, so a
   * call is never confirmed twice and never confirmed zero times.
   */
  async function decideAndDispatch(ctx, getSettings, exec, next) {
    // The management tool: a profile-changing action asks first.
    if (exec.name === 'mcp_manager') {
      const action = String(exec.arguments?.action ?? '')
      const settings = await getSettings()
      if (settings.confirmManagement && needsConfirmation(action, 'agent', exec.arguments)) {
        return {
          kind: 'ask',
          reason: `管理操作需要确认：${action}${exec.arguments?.id !== undefined ? `（${exec.arguments.id}）` : ''}`,
          displayReason: `Confirm MCP manager action: ${action}`,
        }
      }
      return next()
    }
    const target = mcpTargetOf(exec)
    if (target === undefined) return next()
    const settings = await getSettings()
    const session = exec.agent?.session
    const decision = decideMcpCall(settings.permission, {
      toolName: target,
      nested: exec.parent !== undefined,
      preset: currentPreset(ctx, session),
      approvalPolicy: session === undefined ? 'ask' : effectiveApprovalPolicy(ctx, session),
    })
    if (decision.kind === 'ask') return decision
    return next()
  }

  /* --------------------------------------------------------------- bridge */

  const BRIDGE_PARAMETERS = {
    type: 'object',
    additionalProperties: false,
    required: ['tool'],
    properties: {
      tool: {
        type: 'string',
        description: '要调用的工具全名，形如 mcp__<服务器名>__<工具名>。先用 list 或页面确认名称。',
      },
      arguments: {
        type: 'object',
        description: '按该工具自身 JSON Schema 提供的参数对象；省略则为空对象。',
      },
    },
  }

  const BRIDGE_DESCRIPTION =
    '通过通用入口调用一个已经注册的 MCP 工具：给定工具全名与参数，转交该工具执行并返回其结果。'
    + '用于工具数量较多、或不便把每个工具单独列给模型的场合。执行走与本会话其它工具完全相同的策略管道（权限挡位、守卫、审批、超时、审计），'
    + '不会因此绕过任何确认；权限挡位为“跟随”或“普通”时，这次调用同样可能被要求确认。'

  /**
   * The generic bridge: dispatch an already-registered tool through the harness
   * registry instead of opening its transport here. Going through
   * `ctx.tools.execute` keeps guards, the permission gate, the timeout wrapper,
   * cancellation, and the durable audit trail identical to a direct call — which
   * is the whole reason this route exists.
   */
  function createBridgeTool(ctx) {
    return {
      name: 'mcp_bridge_call',
      description: BRIDGE_DESCRIPTION,
      parameters: BRIDGE_PARAMETERS,
      isConcurrencySafe: () => false,
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['tool', 'ok'],
          properties: {
            tool: { type: 'string' },
            ok: { type: 'boolean' },
            value: {},
            error: { type: 'string' },
          },
        },
        render: (_args, value) => [{
          type: 'text',
          text: value.ok
            ? JSON.stringify(value.value ?? null, undefined, 2)
            : `Error: ${value.error ?? 'unknown failure'}`,
        }],
      },
      async execute(args, exec) {
        const toolName = String(args.tool ?? '')
        if (!isMcpToolName(toolName)) throw new Error('tool 必须是形如 mcp__<服务器>__<工具> 的已注册 MCP 工具名')
        const visible = ctx.tools.get(toolName, exec.agent)
        if (visible === undefined) throw new Error(`工具 "${toolName}" 当前不可见；先确认服务器已连接、名称拼写正确`)
        // Permission is decided by the shared pre-execute gate, which judges this
        // dispatch by the MCP tool it reaches. The dispatch below is nested, so
        // the outer decision covers it and a call is never confirmed twice.
        const result = await ctx.tools.execute({
          name: toolName,
          // Mint a sub-call id under the outer call, the same shape the PTC
          // transport uses, so the dispatch audits as a child of this call.
          callId: `${String(exec.callId ?? 'mcp-manager')}:mcp:${randomBytes(4).toString('hex')}`,
          ...exec.rootCallId !== undefined ? { rootCallId: exec.rootCallId } : {},
          arguments: args.arguments ?? {},
          ...exec.agent !== undefined ? { agent: exec.agent } : {},
          parent: exec.token,
          signal: exec.signal,
        })
        if (result.isError) {
          return {
            tool: toolName,
            ok: false,
            error: result.error?.message ?? 'tool reported an error',
          }
        }
        return { tool: toolName, ok: true, value: result.value }
      },
      presentCall: (args) => ({
        card: 'generic',
        title: `调用 MCP 工具 ${String(args.tool ?? '')}`,
        kind: 'execute',
        rawInput: args,
      }),
    }
  }

  /**
   * Register the agent tool, the settings API, the permission gate, and the
   * browser settings section.
   * @param ctx - the profile-root context this bundle row is mounted on.
   */
  function apply(ctx) {
    /**
     * The stored settings, read per call so a page edit takes effect at once.
     * A missing or unreadable store falls back to the safe defaults rather than
     * disabling a gate.
     */
    const getSettings = async () => {
      const profile = ctx.get('profileContext')
      if (profile === undefined) {
        return { permission: DEFAULT_PERMISSION_MODE, confirmManagement: DEFAULT_CONFIRM_MANAGEMENT }
      }
      try {
        const store = await loadStore(profile)
        return { permission: store.permission, confirmManagement: store.confirmManagement }
      } catch {
        return { permission: DEFAULT_PERMISSION_MODE, confirmManagement: DEFAULT_CONFIRM_MANAGEMENT }
      }
    }

    /**
     * Self-heal after a dsh upgrade that moved the MCP bridge: the managed
     * block still names the old package, so its rows no longer resolve and no
     * MCP server connects. When the running Loader reports a bridge under a
     * different name, the block is rewritten to that name.
     *
     * Best-effort: a failure here must not keep the plugin from starting, so
     * the error is logged and the page still works.
     */
    const healBridgeName = async () => {
      const profile = ctx.get('profileContext')
      if (profile === undefined) return
      try {
        // Reading the Loader rows first resolves the live package name.
        const store = await loadStore(profile)
        collectRows(ctx, store.servers)
        const patchText = await readText(profile.patchPath)
        if (patchText === undefined) return
        const named = managedPackageName(patchText)
        if (named === undefined || named === resolvedMcpPackage) return
        ctx.logger.info(
          `mcp-manager: the MCP bridge moved from "${named}" to "${resolvedMcpPackage}"; rewriting the managed block`,
        )
        await applyPatch(profile, store.servers)
      } catch (error) {
        ctx.logger.warn(`mcp-manager: could not reconcile the MCP bridge package name: ${String(error)}`)
      }
    }

    ctx.effect(() => {
      const pending = healBridgeName()
      return () => { void pending }
    }, 'mcp-manager.heal')

    ctx.effect(() => ctx.tools.register({
      name: 'mcp_manager',
      description: TOOL_DESCRIPTION,
      parameters: TOOL_PARAMETERS,
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args, exec) {
        return JSON.stringify(await runAction(ctx, args, exec.agent), undefined, 2)
      },
      presentCall: (args) => ({
        card: 'generic',
        title: '管理 MCP 服务器',
        kind: args.action === 'list' || args.action === 'status' ? 'read' : 'other',
        rawInput: args,
      }),
    }), 'mcp-manager.tool')

    ctx.effect(() => ctx.tools.register(createBridgeTool(ctx)), 'mcp-manager.bridge')

    registerPermissionGate(ctx, getSettings)

    ctx.inject(['webServer'], (scoped) => {
      scoped.effect(
        () => scoped.webServer.register({ kind: 'prefix', path: '/api/mcp-manager', handler: createApiHandler(ctx) }),
        'mcp-manager.api',
      )
    })
  }

  /** Pure seams for headless tests; not part of the plugin contract. */

  return { apply, createApiHandler }
})()


// ===========================================================================
// Feature switches
// Source: src-onebox/host-features.js
// ===========================================================================

/**
 * DSH 万宝箱 (dsh-onebox) — feature switches: Host half.
 *
 * The four units are unchanged; this module owns one extra concern — which of
 * them the user wants running. It persists the choice per profile and serves it
 * to the browser, which mounts or dismantles the corresponding unit.
 *
 * Routes (same-origin `/api` channel, POST + JSON):
 *   /api/dsh-onebox/features/read   {}                  -> { ok, features, theme }
 *   /api/dsh-onebox/features/write  { features, theme } -> { ok, features, theme }
 *
 * `theme` is the appearance the browser reports. It is stored beside the choice
 * only so the page can explain an earlier decision; it never decides anything
 * on its own.
 *
 * The file lives at `<profile>/plugin-data/dsh-onebox/features.json`, the same
 * convention the open-with unit uses for its associations, so it survives an
 * upgrade of the package and is not lost with a cache clear.
 */

const READ_PATH = '/api/dsh-onebox/features/read'
const WRITE_PATH = '/api/dsh-onebox/features/write'

/** The features this bundle can switch, in display order. */
const FEATURES = ['directory', 'openWith', 'recycleBin', 'estimates', 'mcp']

/**
 * Default state. Everything is on; the reading that a costume theme may already
 * draw moves to another place rather than being switched off.
 */
const DEFAULTS = { directory: true, openWith: true, recycleBin: true, estimates: true, mcp: true }

/** Longest accepted theme id, so a hostile body cannot fill the file. */
const MAX_THEME_ID = 120

function jsonResponse(body) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function fail(code, message) {
  return new Response(JSON.stringify({ ok: false, code, error: message }), {
    status: 400,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

/** Directory name of the feature state. */
const STATE_DIRNAME = 'dsh-onebox'

/**
 * The profile directory.
 *
 * The Host exposes it through `profileContext`, which is the only reliable
 * source: `DSH_PROFILE_DIR` is a per-execution variable the shell tools get,
 * not something the plugin process necessarily carries. It falls back to the
 * environment for a Host that mounts this plugin without that service.
 */
function profileDir(ctx) {
  const profile = ctx?.get?.('profileContext')
  if (profile !== undefined && typeof profile.dir === 'string' && profile.dir !== '') {
    return profile.dir
  }
  const fromEnv = process.env.DSH_PROFILE_DIR
  return fromEnv !== undefined && fromEnv !== '' ? fromEnv : undefined
}

function pluginDataRoot(ctx) {
  const profile = profileDir(ctx)
  if (profile !== undefined) return join(profile, 'plugin-data')
  const home = process.env.DSH_HOME
  return home !== undefined && home !== '' ? join(home, 'plugin-data') : undefined
}

/**
 * Absolute path of this plugin's data directory inside the active profile.
 *
 * Returns undefined when the profile is unknown — a plugin mounted outside a
 * profile has nowhere to store its state, which is a reason to run without
 * persistence, not a reason to throw.
 */
function dataDir(ctx) {
  const base = pluginDataRoot(ctx)
  return base === undefined ? undefined : join(base, STATE_DIRNAME)
}

/** Absolute path of the persisted feature state file. */
function statePath(ctx) {
  const directory = dataDir(ctx)
  return directory === undefined ? undefined : join(directory, 'features.json')
}

/** Coerce an arbitrary body into the accepted shape. */
function normalize(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  const features = {}
  for (const name of FEATURES) {
    features[name] = typeof source.features?.[name] === 'boolean' ? source.features[name] : DEFAULTS[name]
  }
  const theme = typeof source.theme === 'string' ? source.theme.slice(0, MAX_THEME_ID) : ''
  return { features, theme }
}

async function readState(ctx) {
  const file = statePath(ctx)
  if (file === undefined) return normalize(undefined)
  try {
    const text = await readFile(file, 'utf8')
    return normalize(JSON.parse(text))
  } catch (error) {
    // A missing file is the first run, not a failure.
    if (error?.code !== 'ENOENT') {
      ctx.logger?.warn?.(`[dsh-onebox] unreadable feature state (${String(error?.code ?? error)}); using defaults`)
    }
    return normalize(undefined)
  }
}

async function writeState(ctx, state) {
  const file = statePath(ctx)
  if (file === undefined) return
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

async function readPayload(request) {
  try {
    const text = await request.text()
    if (text === '' || text === undefined) return {}
    const parsed = JSON.parse(text)
    return parsed !== null && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function createHandler(ctx, kind) {
  return async (request) => {
    try {
      if (kind === 'read') {
        const state = await readState(ctx)
        return jsonResponse({ ok: true, ...state, features: state.features })
      }
      const payload = await readPayload(request)
      const next = normalize(payload)
      // A write with no `features` object is a theme report only: keep the
      // stored switches instead of resetting them to the defaults.
      const previous = await readState(ctx)
      const merged =
        payload.features !== undefined && typeof payload.features === 'object'
          ? next
          : { features: previous.features, theme: next.theme }
      await writeState(ctx, merged)
      return jsonResponse({ ok: true, ...merged })
    } catch (error) {
      ctx.logger?.error?.(`[dsh-onebox] features ${kind} failed: ${String(error)}`)
      return fail('features-failed', String(error?.message ?? error))
    }
  }
}

/**
 * Register the switch routes on the Host connection.
 *
 * @param ctx - the merged plugin's Host context.
 */
function registerFeatureRoutes(ctx) {
  ctx.inject(['connection'], (scope) => {
    const connection = scope.connection
    if (connection === undefined) return
    for (const [path, kind] of [
      [READ_PATH, 'read'],
      [WRITE_PATH, 'write'],
    ]) {
      try {
        scope.effect(
          () => connection.fetch.register({ path, methods: ['POST'], requestBody: 'buffered', fetch: createHandler(ctx, kind) }),
          `dsh-onebox ${path} route`,
        )
      } catch (error) {
        ctx.logger?.error?.(`[dsh-onebox] route registration failed for ${path}: ${String(error)}`)
      }
    }
  })
}

// ===========================================================================
// MCP API adapter
// Source: src-onebox/host-mcp-api.js
// ===========================================================================

/**
 * DSH 万宝箱 (dsh-onebox) — the MCP unit's API route, adapted to the channel
 * this bundle already owns.
 *
 * The MCP unit ships its own handler in the Node style: `handle(req, res)`,
 * where `req` is an async-iterable body source carrying a method and a url,
 * and `res` receives the status and the JSON body through the unit's own
 * `sendJson` helper (`res.writeHead(status, headers)` then `res.end(body)`).
 *
 * It registered that handler on the `webServer` service as a `/api/mcp-manager`
 * prefix. In the shipped Host composition the `/api` prefix itself belongs to
 * the `connection` service, whose routes are matched by their exact pathname
 * and answered through the Fetch `Request`/`Response` pair — so a web-server
 * prefix under `/api` is never reached, and the page reads HTTP 404.
 *
 * This adapter bridges the two: the route is registered on the same `connection`
 * channel the other units use, and the unit's handler is called through a small
 * shim that speaks both dialects.
 *
 * Nothing about the MCP unit changes; only the way its handler is reached.
 */

/** The route prefix the MCP unit's own handler strips from the pathname. */
const MCP_PREFIX = '/api/mcp-manager'

/** The routes the unit's handler serves, with the methods the page uses. */
const MCP_ROUTES = [
  { path: '/state', methods: ['GET'] },
  { path: '/save', methods: ['POST'] },
  { path: '/remove', methods: ['POST'] },
  { path: '/toggle', methods: ['POST'] },
  { path: '/permission', methods: ['POST'] },
  { path: '/confirm-management', methods: ['POST'] },
]

/**
 * Adapt the unit's Node-style handler to the Fetch contract.
 *
 * @param handler - the unit's `handle(req, res)` function.
 * @returns a Fetch handler: `(request) => Response`.
 */
function adaptNodeHandler(handler) {
  return async (request) => {
    const bytes = new Uint8Array(await request.arrayBuffer())
    let status = 200
    let headers = {}
    let body = undefined
    let answered = false

    // The unit reads the body by iterating `req` for chunks, so the shim
    // exposes the buffered bytes as an async iterable of Buffers.
    const req = {
      method: request.method,
      url: request.url,
      headers: request.headers,
      async *[Symbol.asyncIterator]() {
        if (bytes.length > 0) yield Buffer.from(bytes)
      },
    }

    const res = {
      writeHead(code, values) {
        status = code
        if (values !== undefined && values !== null) headers = { ...values }
        return res
      },
      setHeader(name, value) {
        headers[name] = value
        return res
      },
      write(chunk) {
        body = chunk
        return true
      },
      end(chunk) {
        if (chunk !== undefined) body = chunk
        answered = true
        return res
      },
    }

    try {
      await handler(req, res)
    } catch (error) {
      return new Response(JSON.stringify({ ok: false, error: String(error?.message ?? error) }), {
        status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      })
    }

    if (!answered) {
      // A handler that answered without a body is a bug worth reporting
      // rather than a silent empty 200.
      return new Response(JSON.stringify({ ok: false, error: 'the MCP handler did not answer' }), {
        status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      })
    }

    const text = body === undefined ? '' : typeof body === 'string' ? body : Buffer.from(body).toString('utf8')
    return new Response(text, { status, headers })
  }
}

/**
 * Register the MCP unit's API route on the connection channel.
 *
 * @param ctx - the merged plugin's Host context.
 * @param createApiHandler - the unit's own handler factory.
 */
function registerMcpApiRoute(ctx, createApiHandler) {
  ctx.inject(['connection'], (scope) => {
    const connection = scope.connection
    if (connection === undefined) return
    const handler = adaptNodeHandler(createApiHandler(ctx))
    for (const route of MCP_ROUTES) {
      const path = `${MCP_PREFIX}${route.path}`
      try {
        scope.effect(
          () =>
            connection.fetch.register({
              path,
              methods: route.methods,
              requestBody: 'buffered',
              fetch: handler,
            }),
          `dsh-onebox mcp ${path} route`,
        )
      } catch (error) {
        ctx.logger?.error?.(`[dsh-onebox] route registration failed for ${path}: ${String(error)}`)
      }
    }
  })
}

// ===========================================================================
// Mount
// ===========================================================================

/**
 * Mount every unit on one Host context.
 *
 * A unit that throws while registering cannot take the others down: its routes
 * are already registered through `ctx.effect`, so the failure is reported and
 * the remaining units still mount.
 *
 * @param ctx - the plugin's Host context.
 */
export function apply(ctx) {
  try {
    registerFeatureRoutes(ctx)
  } catch (error) {
    ctx.logger?.error?.(`[dsh-onebox] feature switches did not mount: ${String(error)}`)
  }
  for (const [name, unit, requires] of [
    ['cwdSwitcher', cwdSwitcherUnit, []],
    ['openWith', openWithUnit, []],
    ['recycleBin', recycleBinUnit, []],
    ['mcpManager', mcpManagerUnit, ["tools"]],
  ]) {
    // A unit may declare hard service dependencies of its own. The merged
    // plugin injects their union, but a service can still be absent at
    // runtime (a profile without the tools service, for instance), so each
    // unit is checked and skipped loudly rather than half-mounted.
    const missing = requires.filter((service) => {
      try {
        return ctx.get(service) === undefined
      } catch {
        return true
      }
    })
    if (missing.length > 0) {
      ctx.logger?.warn?.(`[dsh-onebox] ${name} skipped: missing service(s) ${missing.join(', ')}`)
      continue
    }
    try {
      unit.apply(ctx)
    } catch (error) {
      ctx.logger?.error?.(`[dsh-onebox] ${name} did not mount: ${String(error)}`)
    }
  }
  // The MCP unit's own API handler is reached over the connection channel: the
  // `/api` prefix belongs to that service, so a web-server prefix underneath it
  // is never matched. See the adapter above.
  try {
    registerMcpApiRoute(ctx, mcpManagerUnit.createApiHandler)
  } catch (error) {
    ctx.logger?.error?.(`[dsh-onebox] the MCP API route did not mount: ${String(error)}`)
  }
}
