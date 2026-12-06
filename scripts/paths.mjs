/**
 * Filesystem layout, upstream artifact coordinates, and MATLAB installation
 * discovery for agy-matlab-mcp.
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, posix, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'

function pathApi(platform) {
  return platform === 'win32' ? win32 : posix
}

/** Root directory of this plugin repository. */
export function pluginRootDir() {
  return dirname(dirname(fileURLToPath(import.meta.url)))
}

/** Cache/config root on this machine (`~/.agy-matlab-mcp` by default). */
export function agyMatlabHome() {
  const fromEnv = process.env.AGY_MATLAB_MCP_HOME
  return fromEnv !== undefined && fromEnv !== '' ? fromEnv : join(homedir(), '.agy-matlab-mcp')
}

export function configFilePath() {
  return join(agyMatlabHome(), 'config.json')
}

/** Launch binary name of the official MathWorks MATLAB MCP Server. */
export function binaryAssetName(platform = process.platform, arch = process.arch) {
  if (platform === 'win32') return arch === 'x64' ? 'matlab-mcp-server-windows-x64.exe' : undefined
  if (platform === 'darwin') return arch === 'arm64' ? 'matlab-mcp-server-macos-arm64' : arch === 'x64' ? 'matlab-mcp-server-macos-x64' : undefined
  if (platform === 'linux') return arch === 'x64' ? 'matlab-mcp-server-linux-x64' : undefined
  return undefined
}

export function binaryPath(platform, arch) {
  const asset = binaryAssetName(platform, arch) ?? 'matlab-mcp-server-windows-x64.exe'
  return join(agyMatlabHome(), 'bin', asset)
}

export function toolboxPath() {
  return join(agyMatlabHome(), 'toolbox', 'MATLABMCPServerToolbox.mltbx')
}

export function toolkitsDir() {
  return join(agyMatlabHome(), 'toolkits')
}

export function toolkitDirs() {
  return {
    matlab: join(toolkitsDir(), 'matlab-agentic-toolkit'),
    simulink: join(toolkitsDir(), 'simulink-agentic-toolkit'),
  }
}

export function logsDir() {
  return join(agyMatlabHome(), 'logs')
}

export function defaultWorkspaceDir() {
  return join(agyMatlabHome(), 'workspace')
}

/** Upstream artifact coordinates (MathWorks-official repositories only). */
export const MATLAB_MCP_SERVER_REPO = 'https://github.com/matlab/matlab-mcp-server'
export const MATLAB_MCP_SERVER_RELEASE_BASE = MATLAB_MCP_SERVER_REPO + '/releases/latest/download'
export const MATLAB_AGENTIC_TOOLKIT_REPO = 'https://github.com/matlab/matlab-agentic-toolkit'
export const SIMULINK_AGENTIC_TOOLKIT_REPO = 'https://github.com/matlab/simulink-agentic-toolkit'

/** MCP server identifier in mcp_config.json (namespaced for AGY). */
export const MCP_SERVER_NAME = 'agy-matlab'

/** Directories searched for MATLAB installations, best-effort per platform. */
export function matlabSearchDirs(platform = process.platform, env = process.env) {
  if (platform === 'win32') {
    return [
      'C:\\Program Files\\MATLAB',
      'C:\\Program Files (x86)\\MATLAB',
      'D:\\Program Files\\MATLAB',
      'D:\\MATLAB',
      'C:\\MATLAB',
      'C:\\Program Files',
      'D:\\Program Files',
    ]
  }
  if (platform === 'darwin') return ['/Applications', join(homedir(), 'MATLAB')]
  return [
    '/usr/local/MATLAB',
    '/opt/MATLAB',
    join(homedir(), 'MATLAB'),
    ...(env.HOME !== undefined ? [join(env.HOME, 'MATLAB')] : []),
  ]
}

/** Whether one directory is a MATLAB installation root (`<root>/bin/matlab[.exe]`). */
export function isMatlabRoot(dir, platform = process.platform) {
  const exe = platform === 'win32' ? 'matlab.exe' : 'matlab'
  return existsSync(pathApi(platform).join(dir, 'bin', exe))
}

/** Parse a release directory name into a sortable rank (`R2025b` / `MatLab R2024a` -> 20241). */
export function releaseRank(name) {
  const match = /(?:^|[^A-Za-z0-9])[Rr]?(\d{4})([ab])(?:$|[^A-Za-z0-9])/.exec(name)
  if (match === null) return -1
  return Number(match[1]) * 10 + (match[2].toLowerCase() === 'b' ? 2 : 1)
}

/** MATLAB installations under the given search dirs, newest release first. */
export function listMatlabRoots(dirs = matlabSearchDirs(), platform = process.platform) {
  const seen = new Set()
  const found = []
  const add = (candidate) => {
    const key = platform === 'win32' ? candidate.toLowerCase() : candidate
    if (seen.has(key)) return
    seen.add(key)
    found.push(candidate)
  }

  for (const dir of dirs) {
    if (!existsSync(dir)) continue
    if (isMatlabRoot(dir, platform)) {
      add(dir)
      continue
    }
    let entries = []
    try {
      entries = readdirSync(dir)
    } catch {
      continue
    }
    const isTopProgramFiles = /[\\/]Program Files(?: \(x86\))?$/i.test(dir)
    for (const entry of entries) {
      if (isTopProgramFiles && !/^matlab/i.test(entry)) continue
      const candidate = pathApi(platform).join(dir, entry)
      try {
        if (statSync(candidate).isDirectory() && isMatlabRoot(candidate, platform)) {
          add(candidate)
        }
      } catch {
        continue
      }
    }
  }
  return found.sort(
    (left, right) =>
      releaseRank(right.split(/[\\/]/).pop() ?? '') - releaseRank(left.split(/[\\/]/).pop() ?? ''),
  )
}

/** First `matlab` / `matlab.exe` reachable through a PATH-style string. */
export function findOnPath(pathValue, exeName, platform = process.platform) {
  if (pathValue === undefined || pathValue === '') return undefined
  const api = pathApi(platform)
  for (const part of pathValue.split(api.delimiter)) {
    if (part === '') continue
    const candidate = api.join(part, exeName)
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/**
 * Resolve the MATLAB installation root:
 * explicit preferred setting > newest installed release > PATH fallback.
 */
export function pickMatlabRoot(options = {}) {
  const platform = options.platform ?? process.platform
  const preferred = options.preferred?.trim()
  if (preferred !== undefined && preferred !== '' && isMatlabRoot(preferred, platform)) return preferred
  const available = [...(options.available ?? listMatlabRoots(undefined, platform))].sort(
    (left, right) =>
      releaseRank(right.split(/[\\/]/).pop() ?? '') - releaseRank(left.split(/[\\/]/).pop() ?? ''),
  )
  if (available.length > 0) return available[0]
  const onPath =
    options.onPath === undefined
      ? findOnPath(process.env.PATH, platform === 'win32' ? 'matlab.exe' : 'matlab', platform)
      : options.onPath.trim() === ''
        ? undefined
        : options.onPath
  if (onPath === undefined) return undefined
  return pathApi(platform).join(onPath, '..', '..')
}
