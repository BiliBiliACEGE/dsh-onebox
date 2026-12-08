/**
 * PowerShell carrier for the open-with-manager host half.
 *
 * Scripts travel as a UTF-8 temporary file with a BOM, never as command-line
 * text: the registration and enumeration scripts embed a C# type definition
 * larger than the Windows command line allows, and PowerShell 5.1 decodes a
 * `-File` script as ANSI unless the file carries a byte-order mark.
 *
 * Paths reach the scripts as base64 arguments embedded by the caller, so no
 * user-supplied string is ever parsed as PowerShell source.
 */

import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

/** Longest a single Windows Shell script may run before it is terminated. */
const DEFAULT_TIMEOUT_MS = 30_000

/**
 * Resolve this plugin's private data directory inside the active profile.
 * @param ctx - plugin context, used only for a diagnostic when no directory is known.
 * @returns an absolute directory path, created on first use.
 */
export function pluginDataDir(ctx) {
  const profile = process.env.DSH_PROFILE_DIR
  const home = process.env.DSH_HOME
  const base = profile !== undefined && profile !== ''
    ? join(profile, 'plugin-data')
    : home !== undefined && home !== ''
      ? join(home, 'plugin-data')
      : undefined
  if (base === undefined) {
    throw new Error('no profile data directory is configured for this Harness')
  }
  const directory = join(base, 'open-with-manager')
  mkdirSync(directory, { recursive: true })
  return directory
}

/**
 * Run one PowerShell script and return its standard output.
 * @param ctx - plugin context; only `logger` is used, to report a terminated run.
 * @param script - complete PowerShell source.
 * @param timeoutMs - longest run before the process tree is killed.
 * @returns standard output decoded as UTF-8.
 * @throws Error when the process exits non-zero, cannot start, or times out;
 * the message carries the script's standard error.
 */
export async function runPowerShell(ctx, script, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-open-with-'))
  const scriptPath = join(directory, `script-${randomUUID()}.ps1`)
  try {
    // The BOM is functional: PowerShell 5.1 reads a BOM-less -File script as ANSI.
    await writeFile(scriptPath, `\uFEFF${script}`, 'utf8')
    return await new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath,
      ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      const stdout = []
      const stderr = []
      let settled = false
      const finish = (settle, value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        settle(value)
      }
      const timer = setTimeout(() => {
        ctx.logger?.warn?.(`[open-with-manager] PowerShell script exceeded ${String(timeoutMs)}ms; terminating it`)
        child.kill()
        finish(reject, new Error(`PowerShell script timed out after ${String(timeoutMs)}ms`))
      }, timeoutMs)
      child.stdout.on('data', (chunk) => { stdout.push(chunk) })
      child.stderr.on('data', (chunk) => { stderr.push(chunk) })
      child.on('error', (error) => {
        finish(reject, new Error(`PowerShell could not start: ${error.message}`))
      })
      child.on('close', (code) => {
        const out = Buffer.concat(stdout).toString('utf8')
        const err = Buffer.concat(stderr).toString('utf8').trim()
        if (code === 0) {
          finish(resolve, out)
          return
        }
        finish(reject, new Error(err === '' ? `PowerShell exited with code ${String(code)}` : err))
      })
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
