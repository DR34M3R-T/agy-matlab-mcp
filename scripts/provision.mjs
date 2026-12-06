/**
 * One-click provisioning of everything agy-matlab-mcp needs:
 *   1. Official MathWorks MATLAB MCP Server binary
 *   2. MATLABMCPServerToolbox.mltbx (`shareMATLABSession` provider)
 *   3. matlab-agentic-toolkit & simulink-agentic-toolkit checkouts
 *   4. MATLAB-side toolbox install + Simulink toolkit path registration
 */
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { downloadWithFallback, hasMagic, PE_MAGIC, ZIP_MAGIC } from './download.mjs'
import {
  MATLAB_AGENTIC_TOOLKIT_REPO,
  MATLAB_MCP_SERVER_RELEASE_BASE,
  SIMULINK_AGENTIC_TOOLKIT_REPO,
  agyMatlabHome,
  binaryAssetName,
  binaryPath,
  defaultWorkspaceDir,
  listMatlabRoots,
  logsDir,
  pickMatlabRoot,
  toolboxPath,
  toolkitDirs,
  toolkitsDir,
} from './paths.mjs'

const run = promisify(execFile)

function sourceSuffix(result) {
  if (result.local) return ' (local)'
  return result.mirrored ? ' (via mirror)' : ''
}

export function serverLogFolder() {
  return logsDir()
}

export function resolvedWorkspace(configured) {
  const trimmed = configured?.trim()
  return trimmed !== undefined && trimmed !== '' ? trimmed : defaultWorkspaceDir()
}

export function simulinkExtensionFile() {
  return join(toolkitsDir(), 'simulink-agentic-toolkit', 'tools', 'tools.json')
}

async function sizeOf(filePath) {
  try {
    return (await stat(filePath)).size
  } catch {
    return undefined
  }
}

export function parseServerVersion(output) {
  const match = /v(\d+\.\d+\.\d+(?:[-+][\w.]+)?)/.exec(output)
  return match?.[1]
}

export async function probeServerVersion(binary, timeoutMs = 15_000) {
  if (!existsSync(binary)) return { error: 'binary not found: ' + binary }
  try {
    const { stdout, stderr } = await run(binary, ['--version'], { timeout: timeoutMs, windowsHide: true })
    const version = parseServerVersion(stdout + stderr)
    return version === undefined
      ? { error: 'unexpected --version output: ' + (stdout + stderr).trim().slice(0, 200) }
      : { version }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

export async function inspectState(configuredRoot) {
  const binary = binaryPath()
  const toolbox = toolboxPath()
  const dirs = toolkitDirs()
  const matlabCandidates = listMatlabRoots()
  const root = pickMatlabRoot({ preferred: configuredRoot, available: matlabCandidates })
  const binaryPresent = existsSync(binary)
  const toolboxPresent = existsSync(toolbox)
  const toolkits = [
    {
      name: 'matlab-agentic-toolkit',
      repo: MATLAB_AGENTIC_TOOLKIT_REPO,
      dir: dirs.matlab,
      present: existsSync(join(dirs.matlab, 'skills-catalog')),
    },
    {
      name: 'simulink-agentic-toolkit',
      repo: SIMULINK_AGENTIC_TOOLKIT_REPO,
      dir: dirs.simulink,
      present: existsSync(join(dirs.simulink, 'skills-catalog')),
    },
  ]
  const extensionFile = simulinkExtensionFile()
  const extensionPresent = existsSync(extensionFile)
  const version = binaryPresent ? (await probeServerVersion(binary)).version : undefined
  const binaryBytes = binaryPresent ? await sizeOf(binary) : undefined
  const toolboxBytes = toolboxPresent ? await sizeOf(toolbox) : undefined
  return {
    home: agyMatlabHome(),
    binary: {
      path: binary,
      present: binaryPresent,
      ...(version === undefined ? {} : { version }),
      ...(binaryBytes === undefined ? {} : { bytes: binaryBytes }),
    },
    toolbox: {
      path: toolbox,
      present: toolboxPresent,
      ...(toolboxBytes === undefined ? {} : { bytes: toolboxBytes }),
    },
    toolkits,
    simulink: { extensionFile, present: extensionPresent },
    matlab: { ...(root === undefined ? {} : { root }), candidates: matlabCandidates },
    ready: binaryPresent && toolboxPresent && toolkits.every((toolkit) => toolkit.present),
  }
}

export async function ensureBinary(policy, log, signal) {
  const target = binaryPath()
  const asset = binaryAssetName()
  if (asset === undefined) {
    throw new Error('No official MATLAB MCP Server prebuilt binary for this platform/arch.')
  }
  if (existsSync(target)) {
    const probe = await probeServerVersion(target)
    if (probe.version !== undefined) {
      log(`MCP server already present: v${probe.version}`)
      return { path: target, version: probe.version, downloaded: false }
    }
    log(`Existing binary unusable, replacing via staged download: ${probe.error ?? ''}`)
  }
  const url = MATLAB_MCP_SERVER_RELEASE_BASE + '/' + asset
  const result = await downloadWithFallback(url, target, policy, {
    signal,
    log,
    validate: async (filePath) => {
      if (process.platform === 'win32' && !(await hasMagic(filePath, PE_MAGIC))) {
        throw new Error('not a Windows executable (MZ magic missing)')
      }
    },
  })
  if (process.platform !== 'win32') await run('chmod', ['+x', target]).catch(() => {})
  const probe = await probeServerVersion(target)
  if (probe.version === undefined) {
    throw new Error(
      `Downloaded MCP server failed to run: ${probe.error ?? 'unknown'}\n` +
        `File: ${target}\n` +
        'Common cause on Windows: antivirus quarantined the fresh executable. Whitelist the directory and retry.',
    )
  }
  log(`Downloaded MCP server: v${probe.version} (${result.bytes} bytes${sourceSuffix(result)})`)
  return { path: target, version: probe.version, downloaded: true }
}

export async function ensureToolbox(policy, log, signal) {
  const target = toolboxPath()
  if (existsSync(target) && (await hasMagic(target, ZIP_MAGIC))) {
    log('MATLAB toolbox (.mltbx) already present.')
    return { path: target, downloaded: false }
  }
  const url = MATLAB_MCP_SERVER_RELEASE_BASE + '/MATLABMCPServerToolbox.mltbx'
  const result = await downloadWithFallback(url, target, policy, {
    signal,
    log,
    validate: async (filePath) => {
      if (!(await hasMagic(filePath, ZIP_MAGIC))) {
        throw new Error('not an .mltbx package (zip magic missing)')
      }
    },
  })
  log(`Downloaded MATLAB toolbox (${result.bytes} bytes${sourceSuffix(result)})`)
  return { path: target, downloaded: true }
}

async function gitAvailable() {
  try {
    await run('git', ['--version'], { timeout: 10_000, windowsHide: true })
    return true
  } catch {
    return false
  }
}

async function cloneOrUpdate(repo, dir, log, signal) {
  await mkdir(join(dir, '..'), { recursive: true })
  if (existsSync(join(dir, '.git'))) {
    log(`Updating toolkit repo: ${repo}`)
    await run('git', ['-C', dir, 'fetch', '--depth', '1', 'origin', 'main'], {
      timeout: 600_000,
      windowsHide: true,
    })
    await run('git', ['-C', dir, 'reset', '--hard', 'FETCH_HEAD'], {
      timeout: 120_000,
      windowsHide: true,
    })
    return
  }
  log(`Cloning toolkit repo: ${repo}`)
  await rm(dir, { recursive: true, force: true })
  await run('git', ['clone', '--depth', '1', '--branch', 'main', repo, dir], {
    timeout: 900_000,
    windowsHide: true,
  })
  if (signal?.aborted === true) throw new Error('aborted')
}

async function zipFallback(repo, dir, policy, log, signal) {
  const archive = dir + '.zip'
  log(`Downloading toolkit zipball: ${repo}`)
  await downloadWithFallback(repo + '/archive/refs/heads/main.zip', archive, policy, {
    signal,
    log,
    validate: async (filePath) => {
      if (!(await hasMagic(filePath, ZIP_MAGIC))) throw new Error('not a zip archive')
    },
  })
  const staging = dir + '.extract'
  await rm(staging, { recursive: true, force: true })
  await mkdir(staging, { recursive: true })
  await run('tar', ['-xf', archive, '-C', staging], { timeout: 300_000, windowsHide: true })
  const entries = await readdir(staging)
  const root = entries.find((entry) => entry.endsWith('-main')) ?? entries[0]
  if (root === undefined) throw new Error('archive contained no directory')
  const previous = dir + '.previous'
  await rm(previous, { recursive: true, force: true })
  if (existsSync(dir)) await rename(dir, previous)
  await rename(join(staging, root), dir)
  await rm(staging, { recursive: true, force: true })
  await rm(previous, { recursive: true, force: true })
  await rm(archive, { force: true })
}

export async function ensureToolkits(policy, log, signal) {
  const dirs = toolkitDirs()
  const repos = [
    { name: 'matlab-agentic-toolkit', repo: MATLAB_AGENTIC_TOOLKIT_REPO, dir: dirs.matlab },
    { name: 'simulink-agentic-toolkit', repo: SIMULINK_AGENTIC_TOOLKIT_REPO, dir: dirs.simulink },
  ]
  const usableGit = await gitAvailable()
  const order = policy.allowMirror ? ['zip', 'git'] : ['git', 'zip']
  const states = []
  for (const entry of repos) {
    const failures = []
    for (const step of order) {
      try {
        if (step === 'git') {
          if (!usableGit) throw new Error('git not available')
          await cloneOrUpdate(entry.repo, entry.dir, log, signal)
        } else {
          await zipFallback(entry.repo, entry.dir, policy, log, signal)
        }
        failures.length = 0
        break
      } catch (error) {
        const message = step + ': ' + (error instanceof Error ? error.message : String(error))
        failures.push(message)
        log(`Toolkit fetch (${step}) failed for ${entry.name}: ${message}`)
      }
    }
    if (failures.length > 0) {
      throw new Error(`Failed to fetch ${entry.name}: ${failures.join(' | ')}`)
    }
    states.push({
      name: entry.name,
      repo: entry.repo,
      dir: entry.dir,
      present: existsSync(join(entry.dir, 'skills-catalog')),
    })
  }
  return states
}

export function quoteMatlab(value) {
  return "'" + value.replace(/'/g, "''") + "'"
}

function matlabExecutable(root) {
  return join(root, 'bin', process.platform === 'win32' ? 'matlab.exe' : 'matlab')
}

export async function runMatlabBatch(root, code, timeoutMs = 600_000) {
  const dir = join(agyMatlabHome(), 'tmp')
  await mkdir(dir, { recursive: true })
  const scriptName = 'agy_matlab_step_' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36)
  const scriptPath = join(dir, scriptName + '.m')
  await writeFile(scriptPath, code.endsWith('\n') ? code : code + '\n', 'utf8')
  try {
    const { stdout, stderr } = await run(matlabExecutable(root), ['-batch', scriptName], {
      timeout: timeoutMs,
      cwd: dir,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    })
    return { ok: true, stdout, stderr }
  } catch (error) {
    return {
      ok: false,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
      error: error.message ?? String(error),
    }
  } finally {
    await rm(scriptPath, { force: true })
  }
}

export async function installToolbox(root, mltbx, log) {
  if (!existsSync(mltbx)) throw new Error('toolbox package missing: ' + mltbx)
  log(`Installing MATLAB toolbox into ${root}...`)
  const code = `matlab.addons.toolbox.installToolbox(${quoteMatlab(mltbx)}); disp("AGY_MATLAB_MCP_TOOLBOX_OK")`
  const result = await runMatlabBatch(root, code, 900_000)
  const ok = result.ok && result.stdout.includes('AGY_MATLAB_MCP_TOOLBOX_OK')
  log(ok ? 'MATLAB toolbox installed.' : 'MATLAB toolbox install failed: ' + (result.stderr || result.stdout || result.error || '').trim().slice(-300))
  return { ...result, ok }
}

export async function registerSimulinkPaths(root, log) {
  const dirs = toolkitDirs()
  const tools = join(dirs.simulink, 'tools')
  log('Registering Simulink toolkit path in MATLAB...')
  const code = [
    `addpath(genpath(${quoteMatlab(tools)}));`,
    'status = savepath;',
    'disp("AGY_MATLAB_MCP_PATHS_OK " + string(status))',
  ].join(' ')
  const result = await runMatlabBatch(root, code, 300_000)
  const saved = result.stdout.includes('AGY_MATLAB_MCP_PATHS_OK 0')
  log(saved ? 'Simulink toolkit path saved.' : 'Simulink path save failed: ' + (result.stderr || result.stdout || result.error || '').trim().slice(-300))
  return { ...result, ok: saved }
}

export async function runSetup(options) {
  const { log } = options
  await mkdir(agyMatlabHome(), { recursive: true })
  await mkdir(logsDir(), { recursive: true })
  await mkdir(resolvedWorkspace(options.workingFolder), { recursive: true })

  const binary = await ensureBinary(options.policy, log, options.signal)
  const toolbox = await ensureToolbox(options.policy, log, options.signal)
  const toolkits = await ensureToolkits(options.policy, log, options.signal)

  const root = pickMatlabRoot({ preferred: options.matlabRoot })
  let toolboxInstall
  let simulinkPaths
  if (root !== undefined && options.installToolboxInto) {
    toolboxInstall = await installToolbox(root, toolbox.path, log)
  }
  if (root !== undefined && options.registerSimulink) {
    simulinkPaths = await registerSimulinkPaths(root, log)
  }
  if (root === undefined) {
    log('No MATLAB installation found; skipping MATLAB-side toolbox/path steps.')
  }

  const state = await inspectState(options.matlabRoot)
  return {
    binary,
    toolbox,
    toolkits,
    matlab: {
      root,
      ...(toolboxInstall === undefined ? {} : { toolboxInstall }),
      ...(simulinkPaths === undefined ? {} : { simulinkPaths }),
    },
    state,
  }
}
