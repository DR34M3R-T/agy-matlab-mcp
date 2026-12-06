/**
 * Stdio MCP launcher invoked by `mcp_config.json`.
 * Reads `~/.agy-matlab-mcp/config.json`, resolves MATLAB root & extension files,
 * and spawns `matlab-mcp-server` with `stdio: 'inherit'`.
 *
 * IMPORTANT: Never write non-MCP output to stdout during normal launch!
 * Use `--print-config` to inspect the resolved launch parameters as JSON.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { binaryPath, configFilePath, logsDir, pickMatlabRoot } from './paths.mjs'
import { resolvedWorkspace, serverLogFolder, simulinkExtensionFile } from './provision.mjs'
import { DISPLAY_MODES, SESSION_MODES, buildServerArgs, buildServerEnv } from './server-args.mjs'

export function loadUserConfig() {
  const defaults = {
    matlabRoot: '',
    sessionMode: 'new',
    displayMode: 'desktop',
    initialWorkingFolder: '',
    enableSimulinkTools: true,
    initializeOnStartup: false,
    logLevel: 'info',
    telemetry: false,
  }
  const file = configFilePath()
  if (!existsSync(file)) return defaults
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    return {
      ...defaults,
      ...raw,
      sessionMode: SESSION_MODES.includes(raw.sessionMode) ? raw.sessionMode : defaults.sessionMode,
      displayMode: DISPLAY_MODES.includes(raw.displayMode) ? raw.displayMode : defaults.displayMode,
    }
  } catch {
    return defaults
  }
}

export function resolveLaunchSpec(config = loadUserConfig()) {
  const binary = binaryPath()
  const matlabRoot = pickMatlabRoot({ preferred: config.matlabRoot })
  const cwd = resolvedWorkspace(config.initialWorkingFolder)
  const logFolder = serverLogFolder()
  const extFile = simulinkExtensionFile()
  const extensionFiles =
    config.enableSimulinkTools !== false && existsSync(extFile) ? [extFile] : []

  const args = buildServerArgs({
    matlabRoot,
    sessionMode: config.sessionMode,
    displayMode: config.displayMode,
    initialWorkingFolder: cwd,
    logFolder,
    extensionFiles,
    logLevel: config.logLevel,
    telemetry: config.telemetry === true,
    initializeOnStartup: config.initializeOnStartup === true,
  })

  return {
    binary,
    args,
    cwd,
    logFolder,
    env: buildServerEnv(process.env),
  }
}

const printOnly = process.argv.includes('--print-config')
const spec = resolveLaunchSpec()

if (printOnly) {
  console.log(JSON.stringify(spec, null, 2))
  process.exit(0)
}

if (!existsSync(spec.binary)) {
  console.error(
    `[agy-matlab-mcp] MCP server binary not found at: ${spec.binary}\n` +
      'Run `node scripts/setup.mjs` inside the agy-matlab-mcp plugin directory first.',
  )
  process.exit(1)
}

mkdirSync(logsDir(), { recursive: true })
mkdirSync(spec.cwd, { recursive: true })

const child = spawn(spec.binary, spec.args, {
  cwd: spec.cwd,
  env: spec.env,
  stdio: 'inherit',
  windowsHide: true,
})

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (!child.killed) child.kill(sig)
  })
}

child.on('error', (err) => {
  console.error(`[agy-matlab-mcp] Failed to spawn MCP server: ${err.message}`)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
  } else {
    process.exit(code ?? 0)
  }
})
