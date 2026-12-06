/**
 * Zero-dependency Antigravity MCP App server (`agy-matlab-ui`) providing an
 * interactive Settings UI (`ui://agy-matlab-mcp/settings.html`) for configuring
 * MATLAB/Simulink paths, session modes, mirrors, skill groups, one-click
 * setup/repair, and plugin updates.
 *
 * IMPORTANT: stdout is reserved exclusively for JSON-RPC 2.0 messages.
 */
import { execFile } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { DEFAULT_MIRRORS, measureMirrors, orderBySpeed } from './download.mjs'
import {
  MATLAB_MCP_SERVER_RELEASE_BASE,
  agyMatlabHome,
  binaryAssetName,
  configFilePath,
  pluginRootDir,
} from './paths.mjs'
import { inspectState, runSetup } from './provision.mjs'
import { DISPLAY_MODES, SESSION_MODES } from './server-args.mjs'
import { DEFAULT_SKILL_GROUPS } from './skills-catalog.mjs'
import { syncSkills } from './sync-skills.mjs'

const run = promisify(execFile)

export const APP_URI = 'ui://agy-matlab-mcp/settings.html'
export const PROTOCOL_VERSION = '2025-03-26'

let cachedIcons
function getIcons() {
  if (cachedIcons !== undefined) return cachedIcons
  const logoPath = join(pluginRootDir(), 'assets', 'logo.png')
  if (!existsSync(logoPath)) {
    cachedIcons = []
    return cachedIcons
  }
  try {
    const b64 = readFileSync(logoPath).toString('base64')
    cachedIcons = [{ src: `data:image/png;base64,${b64}`, mimeType: 'image/png', sizes: ['256x256'] }]
  } catch {
    cachedIcons = []
  }
  return cachedIcons
}

export const SERVER_INFO = {
  name: 'agy-matlab-ui',
  version: '0.2.0',
  ...(getIcons().length > 0 ? { icons: getIcons() } : {}),
}

const VALID_LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error'])

export function defaultUserConfig() {
  return {
    matlabRoot: '',
    sessionMode: 'new',
    displayMode: 'desktop',
    initialWorkingFolder: '',
    enableSimulinkTools: true,
    initializeOnStartup: false,
    logLevel: 'info',
    telemetry: false,
    allowMirrorDownload: false,
    mirrors: [...DEFAULT_MIRRORS],
    skillGroups: [...DEFAULT_SKILL_GROUPS],
  }
}

export function loadConfig() {
  const defaults = defaultUserConfig()
  const file = configFilePath()
  if (!existsSync(file)) return defaults
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    return sanitizeConfig(raw, defaults)
  } catch {
    return defaults
  }
}

export function sanitizeConfig(raw, base = defaultUserConfig()) {
  const next = { ...base }
  if (typeof raw?.matlabRoot === 'string') next.matlabRoot = raw.matlabRoot.trim()
  if (SESSION_MODES.includes(raw?.sessionMode)) next.sessionMode = raw.sessionMode
  if (DISPLAY_MODES.includes(raw?.displayMode)) next.displayMode = raw.displayMode
  if (typeof raw?.initialWorkingFolder === 'string') {
    next.initialWorkingFolder = raw.initialWorkingFolder.trim()
  }
  if (typeof raw?.enableSimulinkTools === 'boolean') {
    next.enableSimulinkTools = raw.enableSimulinkTools
  }
  if (typeof raw?.initializeOnStartup === 'boolean') {
    next.initializeOnStartup = raw.initializeOnStartup
  }
  if (VALID_LOG_LEVELS.has(raw?.logLevel)) next.logLevel = raw.logLevel
  if (typeof raw?.telemetry === 'boolean') next.telemetry = raw.telemetry
  if (typeof raw?.allowMirrorDownload === 'boolean') {
    next.allowMirrorDownload = raw.allowMirrorDownload
  }
  if (Array.isArray(raw?.mirrors)) {
    const cleaned = raw.mirrors.map((m) => String(m).trim()).filter(Boolean)
    if (cleaned.length > 0) next.mirrors = cleaned
  } else if (typeof raw?.mirrors === 'string') {
    const cleaned = raw.mirrors.split(/[\r\n,]+/).map((m) => m.trim()).filter(Boolean)
    if (cleaned.length > 0) next.mirrors = cleaned
  }
  if (Array.isArray(raw?.skillGroups)) {
    next.skillGroups = raw.skillGroups.map((g) => String(g).trim()).filter(Boolean)
  } else if (typeof raw?.skillGroups === 'string') {
    next.skillGroups = raw.skillGroups.split(',').map((g) => g.trim()).filter(Boolean)
  }
  return next
}

async function saveConfig(next) {
  await mkdir(agyMatlabHome(), { recursive: true })
  await writeFile(configFilePath(), JSON.stringify(next, null, 2) + '\n', 'utf8')
  return next
}

function listAvailableSkillGroups(state) {
  const groups = new Set(DEFAULT_SKILL_GROUPS)
  for (const tk of state.toolkits ?? []) {
    const catalog = join(tk.dir, 'skills-catalog')
    if (!existsSync(catalog)) continue
    try {
      for (const entry of readdirSync(catalog, { withFileTypes: true })) {
        if (entry.isDirectory()) groups.add(entry.name)
      }
    } catch {
      // ignore unreadable catalog dir
    }
  }
  return [...groups].sort()
}

function readSyncedSkills(pluginRoot) {
  const file = join(pluginRoot, '.synced-skills.json')
  if (!existsSync(file)) return []
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(parsed.skills) ? parsed.skills : []
  } catch {
    return []
  }
}

async function getGitSummary(pluginRoot) {
  if (!existsSync(join(pluginRoot, '.git'))) {
    return { isGitRepo: false }
  }
  try {
    const { stdout: branch } = await run('git', ['-C', pluginRoot, 'rev-parse', '--abbrev-ref', 'HEAD'], {
      timeout: 5000,
      windowsHide: true,
    })
    const { stdout: commit } = await run('git', ['-C', pluginRoot, 'rev-parse', '--short', 'HEAD'], {
      timeout: 5000,
      windowsHide: true,
    })
    return {
      isGitRepo: true,
      branch: branch.trim(),
      localCommit: commit.trim(),
    }
  } catch {
    return { isGitRepo: true }
  }
}

export async function buildDashboardPayload() {
  const pluginRoot = pluginRootDir()
  const config = loadConfig()
  const state = await inspectState(config.matlabRoot)
  const syncedSkills = readSyncedSkills(pluginRoot)
  const availableSkillGroups = listAvailableSkillGroups(state)
  const git = await getGitSummary(pluginRoot)
  return {
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    pluginRoot,
    configFile: configFilePath(),
    config,
    state,
    syncedSkills,
    availableSkillGroups,
    git,
  }
}

function readUiHtml() {
  const override = process.env.AGY_MATLAB_UI_HTML
  const htmlPath =
    override && override.trim() !== ''
      ? override.trim()
      : join(pluginRootDir(), 'ui', 'settings.html')
  if (!existsSync(htmlPath)) {
    return '<!doctype html><html><body><p>UI bundle missing: ui/settings.html. Run <code>npm run build:ui</code>.</p></body></html>'
  }
  return readFileSync(htmlPath, 'utf8')
}

export const TOOLS = [
  {
    name: 'open_matlab_settings',
    title: 'MATLAB MCP 设置',
    description:
      'Open the interactive MATLAB & Simulink MCP settings dashboard to view environment status, configure MATLAB root/session mode/mirrors/skill groups, run one-click setup, or update the plugin.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'MATLAB MCP 设置' },
          { type: 'global', title: 'MATLAB MCP 设置' },
        ],
      },
    },
    ...(getIcons().length > 0 ? { icons: getIcons() } : {}),
  },
  {
    name: 'app_get_status',
    description: 'Fetch latest MATLAB MCP environment state and configuration.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_save_config',
    description: 'Persist MATLAB MCP user configuration to ~/.agy-matlab-mcp/config.json.',
    inputSchema: {
      type: 'object',
      properties: {
        config: { type: 'object' },
      },
      required: ['config'],
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_probe_mirrors',
    description: 'Benchmark GitHub download mirrors and save them sorted fastest-first.',
    inputSchema: {
      type: 'object',
      properties: {
        mirrors: { type: 'array', items: { type: 'string' } },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_run_setup',
    description: 'Run one-click provisioning (binary, .mltbx, toolkits, MATLAB install, skill sync).',
    inputSchema: {
      type: 'object',
      properties: {
        skipMatlab: { type: 'boolean' },
        localDir: { type: 'string' },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_sync_skills',
    description: 'Sync selected MathWorks Agentic Toolkit skill groups into plugin skills/.',
    inputSchema: {
      type: 'object',
      properties: {
        skillGroups: { type: 'array', items: { type: 'string' } },
      },
    },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_check_update',
    description: 'Check git remote for agy-matlab-mcp plugin updates.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  {
    name: 'app_apply_update',
    description: 'Pull latest agy-matlab-mcp plugin commits via git pull --ff-only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    _meta: { ui: { visibility: ['app'] } },
  },
]

function toolResult(text, structuredContent, isError = false) {
  return {
    content: [{ type: 'text', text }],
    structuredContent,
    ...(isError ? { isError: true } : {}),
  }
}

export async function handleToolCall(name, args = {}) {
  if (name === 'open_matlab_settings' || name === 'app_get_status') {
    const status = await buildDashboardPayload()
    const summary = [
      `MATLAB Root: ${status.state.matlab.root ?? 'not detected'}`,
      `MCP Binary: ${status.state.binary.present ? `v${status.state.binary.version ?? '?'}` : 'MISSING'}`,
      `Toolbox: ${status.state.toolbox.present ? 'OK' : 'MISSING'}`,
      `Synced Skills: ${status.syncedSkills.length}`,
      `Ready: ${status.state.ready ? 'YES' : 'NO'}`,
    ].join(' | ')
    return toolResult(summary, status)
  }

  if (name === 'app_save_config') {
    const current = loadConfig()
    const updated = await saveConfig(sanitizeConfig(args?.config ?? {}, current))
    const status = await buildDashboardPayload()
    return toolResult('Configuration saved.', { ok: true, config: updated, status })
  }

  if (name === 'app_probe_mirrors') {
    const current = loadConfig()
    const logs = []
    const mirrors = Array.isArray(args?.mirrors) && args.mirrors.length > 0 ? args.mirrors : current.mirrors
    const asset = binaryAssetName() ?? 'MATLABMCPServerToolbox.mltbx'
    const probeUrl = `${MATLAB_MCP_SERVER_RELEASE_BASE}/${asset}`
    const measurements = await measureMirrors(probeUrl, mirrors, {
      log: (msg) => logs.push(msg),
    })
    const sorted = orderBySpeed(measurements)
    const updated = await saveConfig({ ...current, mirrors: sorted })
    const status = await buildDashboardPayload()
    return toolResult(`Probed ${measurements.length} mirrors.`, {
      ok: true,
      measurements,
      mirrors: sorted,
      logs,
      config: updated,
      status,
    })
  }

  if (name === 'app_sync_skills') {
    const current = loadConfig()
    const logs = []
    const groups = Array.isArray(args?.skillGroups) ? args.skillGroups : current.skillGroups
    const synced = await syncSkills({
      skillGroups: groups,
      log: (msg) => logs.push(msg),
    })
    const status = await buildDashboardPayload()
    return toolResult(`Synced ${synced.synced.length} skills.`, {
      ok: true,
      ...synced,
      logs,
      status,
    })
  }

  if (name === 'app_run_setup') {
    const current = loadConfig()
    const logs = []
    const log = (msg) => logs.push(msg)
    try {
      await runSetup({
        policy: {
          allowMirror: current.allowMirrorDownload === true,
          mirrors: current.mirrors,
          localDir: typeof args?.localDir === 'string' && args.localDir.trim() !== '' ? args.localDir.trim() : undefined,
        },
        matlabRoot: current.matlabRoot,
        workingFolder: current.initialWorkingFolder,
        installToolboxInto: args?.skipMatlab !== true,
        registerSimulink: args?.skipMatlab !== true && current.enableSimulinkTools !== false,
        log,
      })
      const synced = await syncSkills({ skillGroups: current.skillGroups, log })
      const status = await buildDashboardPayload()
      return toolResult(`Setup complete (${synced.synced.length} skills synced).`, {
        ok: true,
        logs,
        status,
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      logs.push('ERROR: ' + msg)
      const status = await buildDashboardPayload()
      return toolResult('Setup failed: ' + msg, { ok: false, error: msg, logs, status }, true)
    }
  }

  if (name === 'app_check_update') {
    const pluginRoot = pluginRootDir()
    const git = await getGitSummary(pluginRoot)
    if (!git.isGitRepo) {
      return toolResult('Not a git repository.', {
        isGitRepo: false,
        canUpdate: false,
        message: '当前插件目录不是 Git 仓库，无法通过 git 检查更新。',
      })
    }
    try {
      await run('git', ['-C', pluginRoot, 'fetch', '--quiet', 'origin'], {
        timeout: 20_000,
        windowsHide: true,
      })
      const branch = git.branch || 'main'
      const { stdout: countOut } = await run(
        'git',
        ['-C', pluginRoot, 'rev-list', '--count', `HEAD..origin/${branch}`],
        { timeout: 5000, windowsHide: true },
      )
      const behindCount = Number.parseInt(countOut.trim(), 10) || 0
      const message =
        behindCount > 0
          ? `发现 ${behindCount} 个新提交可更新（当前 ${git.localCommit}）。`
          : `已是最新版本（${branch} @ ${git.localCommit}）。`
      return toolResult(message, {
        ...git,
        behindCount,
        canUpdate: behindCount > 0,
        message,
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return toolResult('Check update failed: ' + msg, {
        ...git,
        canUpdate: false,
        error: msg,
        message: '检查更新失败：' + msg,
      }, true)
    }
  }

  if (name === 'app_apply_update') {
    const pluginRoot = pluginRootDir()
    try {
      const { stdout, stderr } = await run('git', ['-C', pluginRoot, 'pull', '--ff-only'], {
        timeout: 60_000,
        windowsHide: true,
      })
      const output = (stdout + '\n' + stderr).trim()
      const status = await buildDashboardPayload()
      return toolResult(output || 'Updated.', { ok: true, output, status })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return toolResult('Update failed: ' + msg, { ok: false, output: msg }, true)
    }
  }

  throw { code: -32601, message: `Unknown tool: ${name}` }
}

export async function handleRpcRequest(msg) {
  const { id, method, params } = msg
  if (method === 'initialize') {
    return {
      protocolVersion: params?.protocolVersion ?? PROTOCOL_VERSION,
      capabilities: { tools: {}, resources: {} },
      serverInfo: SERVER_INFO,
    }
  }
  if (method === 'ping') return {}
  if (method === 'tools/list') return { tools: TOOLS }
  if (method === 'tools/call') {
    return await handleToolCall(params?.name, params?.arguments ?? {})
  }
  if (method === 'resources/list') {
    return {
      resources: [
        {
          uri: APP_URI,
          name: 'MATLAB MCP Settings UI',
          mimeType: 'text/html;profile=mcp-app',
          ...(getIcons().length > 0 ? { icons: getIcons() } : {}),
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    }
  }
  if (method === 'resources/read') {
    if (params?.uri !== APP_URI) {
      throw { code: -32002, message: `Resource not found: ${params?.uri}` }
    }
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: 'text/html;profile=mcp-app',
          text: readUiHtml(),
          _meta: { ui: { prefersBorder: false } },
        },
      ],
    }
  }
  throw { code: -32601, message: `Method not found: ${method}` }
}

function sendJson(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n')
}

export function startServer() {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity })
  rl.on('line', async (line) => {
    const trimmed = line.trim()
    if (trimmed === '') return
    let msg
    try {
      msg = JSON.parse(trimmed)
    } catch {
      sendJson({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
      return
    }
    // Notifications have no id
    if (msg.id === undefined || msg.id === null) return
    try {
      const result = await handleRpcRequest(msg)
      sendJson({ jsonrpc: '2.0', id: msg.id, result })
    } catch (err) {
      const code = typeof err?.code === 'number' ? err.code : -32603
      const message = typeof err?.message === 'string' ? err.message : String(err)
      sendJson({ jsonrpc: '2.0', id: msg.id, error: { code, message } })
    }
  })
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  startServer()
}
