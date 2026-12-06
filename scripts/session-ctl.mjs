/**
 * Session control helper for the `/matlab-mcp` slash command skill.
 * Supports switching `sessionMode` (`new` | `auto` | `existing`), inspecting
 * current session status, and launching a MATLAB desktop window.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { agyMatlabHome, configFilePath, pickMatlabRoot } from './paths.mjs'
import { SESSION_MODES, buildMatlabDesktopArgs } from './server-args.mjs'

function readConfig() {
  const file = configFilePath()
  if (!existsSync(file)) return {}
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

export async function setSessionMode(mode) {
  if (!SESSION_MODES.includes(mode)) {
    throw new Error(`Invalid sessionMode "${mode}". Expected one of: ${SESSION_MODES.join(', ')}`)
  }
  const current = readConfig()
  const next = {
    sessionMode: 'new',
    displayMode: 'desktop',
    enableSimulinkTools: true,
    ...current,
    sessionMode: mode,
  }
  await mkdir(agyMatlabHome(), { recursive: true })
  await writeFile(configFilePath(), JSON.stringify(next, null, 2) + '\n', 'utf8')
  return {
    ok: true,
    sessionMode: next.sessionMode,
    configFile: configFilePath(),
  }
}

export function getSessionStatus() {
  const current = readConfig()
  const matlabRoot = pickMatlabRoot({ preferred: current.matlabRoot })
  return {
    sessionMode: SESSION_MODES.includes(current.sessionMode) ? current.sessionMode : 'new',
    displayMode: current.displayMode ?? 'desktop',
    matlabRoot: matlabRoot ?? null,
    configFile: configFilePath(),
  }
}

export function openMatlabDesktop(modeOverride) {
  const current = readConfig()
  const mode = modeOverride ?? (SESSION_MODES.includes(current.sessionMode) ? current.sessionMode : 'new')
  if (!SESSION_MODES.includes(mode)) {
    throw new Error(`Invalid sessionMode "${mode}". Expected one of: ${SESSION_MODES.join(', ')}`)
  }
  const matlabRoot = pickMatlabRoot({ preferred: current.matlabRoot })
  if (!matlabRoot) {
    throw new Error('No MATLAB installation detected. Set matlabRoot in config.json or run setup.mjs.')
  }
  const exe = join(matlabRoot, 'bin', process.platform === 'win32' ? 'matlab.exe' : 'matlab')
  const args = buildMatlabDesktopArgs(mode)
  const child = spawn(exe, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  })
  child.unref()
  return {
    ok: true,
    matlabRoot,
    mode,
    args,
    pid: child.pid ?? null,
  }
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2)
  try {
    if (cmd === 'set-mode') {
      const res = await setSessionMode(rest[0])
      console.log(JSON.stringify(res, null, 2))
    } else if (cmd === 'open') {
      const modeIdx = rest.indexOf('--mode')
      const mode = modeIdx >= 0 ? rest[modeIdx + 1] : undefined
      const res = openMatlabDesktop(mode)
      console.log(JSON.stringify(res, null, 2))
    } else if (cmd === 'status' || cmd === undefined) {
      console.log(JSON.stringify(getSessionStatus(), null, 2))
    } else {
      throw new Error(`Unknown command "${cmd}". Use: set-mode <new|auto|existing> | open [--mode <mode>] | status`)
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}
