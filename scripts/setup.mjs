/**
 * One-click CLI setup for agy-matlab-mcp:
 *   1. Persists ~/.agy-matlab-mcp/config.json
 *   2. Optionally benchmarks mirrors (--probe-mirrors)
 *   3. Downloads official binary, .mltbx, and both MathWorks Agentic Toolkits
 *   4. Installs .mltbx & registers Simulink paths in MATLAB (unless --skip-matlab)
 *   5. Syncs selected skill groups into <pluginRoot>/skills/
 *   6. Writes <pluginRoot>/mcp_config.json pointing to scripts/launcher.mjs
 */
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DEFAULT_MIRRORS, measureMirrors, orderBySpeed } from './download.mjs'
import {
  MCP_SERVER_NAME,
  MATLAB_MCP_SERVER_RELEASE_BASE,
  agyMatlabHome,
  binaryAssetName,
  configFilePath,
  pluginRootDir,
} from './paths.mjs'
import { runSetup } from './provision.mjs'
import { DISPLAY_MODES, SESSION_MODES } from './server-args.mjs'
import { DEFAULT_SKILL_GROUPS } from './skills-catalog.mjs'
import { syncSkills } from './sync-skills.mjs'

function printHelp() {
  console.log(`Usage: node scripts/setup.mjs [options]

Options:
  --mirror                     Enable GitHub mirror fallback for downloads
  --mirrors <csv>              Comma-separated mirror templates (e.g. https://gh-proxy.com/{url})
  --probe-mirrors              Benchmark mirrors and sort fastest-first before downloading
  --local-dir <path>           Offline/local directory containing pre-downloaded artifacts
  --matlab-root <path>         Explicit MATLAB installation root
  --session-mode <mode>        new | auto | existing (default: new)
  --display-mode <mode>        desktop | nodesktop (default: desktop)
  --skill-groups <csv>         Comma-separated groups, "all", or "none"
  --skip-matlab                Skip MATLAB -batch toolbox install & savepath
  --skip-simulink              Skip Simulink path registration & extension tools
  --skip-skills                Skip syncing MathWorks skills into skills/
  --help                       Show this help message
`)
}

function parseArgs(argv) {
  const opts = {
    help: false,
    allowMirror: undefined,
    mirrors: undefined,
    probeMirrors: false,
    localDir: undefined,
    matlabRoot: undefined,
    sessionMode: undefined,
    displayMode: undefined,
    skillGroups: undefined,
    skipMatlab: false,
    skipSimulink: false,
    skipSkills: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = () => argv[++i]
    if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--mirror') opts.allowMirror = true
    else if (arg === '--no-mirror') opts.allowMirror = false
    else if (arg === '--mirrors') opts.mirrors = next()?.split(',').map((s) => s.trim()).filter(Boolean)
    else if (arg === '--probe-mirrors') opts.probeMirrors = true
    else if (arg === '--local-dir') opts.localDir = next()
    else if (arg === '--matlab-root') opts.matlabRoot = next()
    else if (arg === '--session-mode') opts.sessionMode = next()
    else if (arg === '--display-mode') opts.displayMode = next()
    else if (arg === '--skill-groups') opts.skillGroups = next()?.split(',').map((s) => s.trim()).filter(Boolean)
    else if (arg === '--skip-matlab') opts.skipMatlab = true
    else if (arg === '--skip-simulink') opts.skipSimulink = true
    else if (arg === '--skip-skills') opts.skipSkills = true
    else throw new Error(`Unknown option: ${arg}`)
  }
  return opts
}

function readExistingConfig() {
  const file = configFilePath()
  if (!existsSync(file)) return {}
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return {}
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    printHelp()
    return
  }

  const existing = readExistingConfig()
  const merged = {
    matlabRoot: opts.matlabRoot ?? existing.matlabRoot ?? '',
    sessionMode: SESSION_MODES.includes(opts.sessionMode)
      ? opts.sessionMode
      : (existing.sessionMode ?? 'new'),
    displayMode: DISPLAY_MODES.includes(opts.displayMode)
      ? opts.displayMode
      : (existing.displayMode ?? 'desktop'),
    initialWorkingFolder: existing.initialWorkingFolder ?? '',
    enableSimulinkTools: opts.skipSimulink ? false : (existing.enableSimulinkTools ?? true),
    initializeOnStartup: existing.initializeOnStartup ?? false,
    logLevel: existing.logLevel ?? 'info',
    telemetry: existing.telemetry ?? false,
    allowMirrorDownload: opts.allowMirror ?? existing.allowMirrorDownload ?? false,
    mirrors: opts.mirrors ?? existing.mirrors ?? [...DEFAULT_MIRRORS],
    skillGroups: opts.skillGroups ?? existing.skillGroups ?? [...DEFAULT_SKILL_GROUPS],
  }

  if (opts.probeMirrors) {
    const asset = binaryAssetName() ?? 'MATLABMCPServerToolbox.mltbx'
    const probeUrl = `${MATLAB_MCP_SERVER_RELEASE_BASE}/${asset}`
    console.log('Benchmarking GitHub mirrors...')
    const measurements = await measureMirrors(probeUrl, merged.mirrors, {
      log: (msg) => console.log('  ' + msg),
    })
    merged.mirrors = orderBySpeed(measurements)
  }

  await mkdir(agyMatlabHome(), { recursive: true })
  await writeFile(configFilePath(), JSON.stringify(merged, null, 2) + '\n', 'utf8')
  console.log(`Saved config: ${configFilePath()}`)

  const result = await runSetup({
    policy: {
      allowMirror: merged.allowMirrorDownload === true,
      mirrors: merged.mirrors,
      localDir: opts.localDir,
    },
    matlabRoot: merged.matlabRoot,
    workingFolder: merged.initialWorkingFolder,
    installToolboxInto: !opts.skipMatlab,
    registerSimulink: !opts.skipMatlab && merged.enableSimulinkTools !== false,
    log: (msg) => console.log('[setup] ' + msg),
  })

  let synced = { synced: [], removed: 0 }
  if (!opts.skipSkills) {
    synced = await syncSkills({
      skillGroups: merged.skillGroups,
      log: (msg) => console.log('[skills] ' + msg),
    })
  }

  const pluginRoot = pluginRootDir()
  const launcherPath = join(pluginRoot, 'scripts', 'launcher.mjs')
  const uiServerPath = join(pluginRoot, 'scripts', 'settings-mcp-server.mjs')
  const mcpConfigPath = join(pluginRoot, 'mcp_config.json')
  const existingMcpRaw = existsSync(mcpConfigPath) ? readFileSync(mcpConfigPath, 'utf8') : ''
  if (!existingMcpRaw.includes('${PLUGIN_ROOT}')) {
    const mcpConfig = {
      mcpServers: {
        [MCP_SERVER_NAME]: {
          command: 'node',
          args: [launcherPath],
        },
        'agy-matlab-ui': {
          command: 'node',
          args: [uiServerPath],
        },
      },
    }
    await writeFile(mcpConfigPath, JSON.stringify(mcpConfig, null, 2) + '\n', 'utf8')
  }

  console.log('\n=== Setup Complete ===')
  console.log(`MCP Server : ${result.binary.path} (v${result.binary.version ?? 'unknown'})`)
  console.log(`Toolbox    : ${result.toolbox.path}`)
  console.log(`MATLAB     : ${result.matlab.root ?? 'not detected'}`)
  console.log(`Skills     : ${synced.synced.length} synced into ${join(pluginRoot, 'skills')}`)
  console.log(`MCP Config : ${mcpConfigPath}`)
  console.log('\nNext: run `node scripts/selftest.mjs` to verify, then start a new AGY session.')
}

main().catch((err) => {
  console.error('\n[setup] ERROR:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
