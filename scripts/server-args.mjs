/**
 * Pure CLI argument builder and environment passthrough for the official
 * MathWorks MATLAB MCP Server (`matlab-mcp-server`).
 */
import { MCP_SERVER_NAME } from './paths.mjs'

export const SESSION_MODES = ['new', 'auto', 'existing']
export const DISPLAY_MODES = ['desktop', 'nodesktop']
export const SERVER_NAME = MCP_SERVER_NAME

/**
 * Build CLI arguments for `matlab-mcp-server`.
 * `--matlab-session-mode=existing` must not be combined with `--matlab-root`,
 * `--initial-working-folder`, or `--matlab-display-mode`.
 */
export function buildServerArgs(input) {
  const args = []
  const existing = input.sessionMode === 'existing'
  if (!existing && input.matlabRoot !== undefined && input.matlabRoot !== '') {
    args.push('--matlab-root=' + input.matlabRoot)
  }
  args.push('--matlab-session-mode=' + input.sessionMode)
  if (!existing) {
    args.push('--matlab-display-mode=' + input.displayMode)
  }
  if (!existing && input.initialWorkingFolder !== undefined && input.initialWorkingFolder !== '') {
    args.push('--initial-working-folder=' + input.initialWorkingFolder)
  }
  for (const file of input.extensionFiles ?? []) {
    args.push('--extension-file=' + file)
  }
  if (input.logFolder !== undefined && input.logFolder !== '') {
    args.push('--log-folder=' + input.logFolder)
  }
  args.push('--log-level=' + (input.logLevel ?? 'info'))
  args.push('--disable-telemetry=' + (input.telemetry === true ? 'false' : 'true'))
  if (input.initializeOnStartup === true) {
    args.push('--initialize-matlab-on-startup=true')
  }
  return args
}

/**
 * Environment handed to the MCP server child process.
 * On Windows, MATLAB & Simulink require system roots and PATH to be preserved.
 */
export function buildServerEnv(source = process.env, extra = {}) {
  const env = { ...extra }
  const passthrough = [
    'PATH',
    'Path',
    'SystemRoot',
    'SystemDrive',
    'windir',
    'WINDIR',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'USERNAME',
    'COMPUTERNAME',
    'NUMBER_OF_PROCESSORS',
    'PROCESSOR_ARCHITECTURE',
    'ProgramData',
    'ProgramFiles',
    'ProgramFiles(x86)',
    'ProgramW6432',
    'CommonProgramFiles',
    'LOCALAPPDATA',
    'APPDATA',
    'HOMEDRIVE',
    'HOMEPATH',
    'HOME',
    'LANG',
    'TZ',
  ]
  for (const name of passthrough) {
    const value = source[name]
    if (typeof value === 'string' && value !== '' && env[name] === undefined) {
      env[name] = value
    }
  }
  return env
}

export function buildMatlabDesktopArgs(sessionMode) {
  return sessionMode === 'new' ? [] : ['-r', 'shareMATLABSession']
}
