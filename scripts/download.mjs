/**
 * Artifact download with atomic `.partial` staging, opt-in mirror fallback,
 * mirror speed benchmarking, and offline `localDir` support.
 */
import { createWriteStream, existsSync } from 'node:fs'
import { copyFile, mkdir, open, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

export const DEFAULT_MIRRORS = [
  'https://gh-proxy.com/{url}',
  'https://gh.llkk.cc/{url}',
  'https://ghproxy.net/{url}',
]

export const DEFAULT_MIRROR = DEFAULT_MIRRORS[0]
export const DEFAULT_MIRRORS_VALUE = DEFAULT_MIRRORS.join(',')

export class MirrorDisabledError extends Error {
  constructor(url, directError) {
    super(
      'Direct download failed and mirror download is disabled.\n' +
        'Re-run with `--mirror` (or set `"allowMirrorDownload": true` in config.json).\n' +
        'Original error: ' +
        directError,
    )
    this.name = 'MirrorDisabledError'
    this.code = 'MIRROR_DISABLED'
    this.url = url
    this.directError = directError
  }
}

export class DownloadFailedError extends Error {
  constructor(url, attempts) {
    super('Download failed: ' + attempts.map((a) => `${a.url} -> ${a.error}`).join(' | '))
    this.name = 'DownloadFailedError'
    this.code = 'DOWNLOAD_FAILED'
    this.url = url
    this.attempts = attempts
  }
}

export function parseMirrors(value) {
  const raw = typeof value === 'string' ? value.split(',') : (value ?? DEFAULT_MIRRORS)
  const list = [...raw].map((entry) => entry.trim()).filter((entry) => entry !== '')
  return list.length === 0 ? [...DEFAULT_MIRRORS] : list
}

export function expandMirror(template, url) {
  if (template.includes('{url}')) return template.replaceAll('{url}', url)
  if (template.includes('{path}')) {
    const parsed = new URL(url)
    const pathAndQuery = parsed.pathname + parsed.search
    const value = template.includes('/{path}') ? pathAndQuery.replace(/^\//, '') : pathAndQuery
    return template.replaceAll('{path}', value)
  }
  const base = template.endsWith('/') ? template : template + '/'
  return base + url
}

export function downloadPlan(url, policy) {
  if (!policy.allowMirror) return [url]
  const mirrored = parseMirrors(policy.mirrors)
    .map((template) => expandMirror(template, url))
    .filter((entry) => entry !== url)
  return [...mirrored, url]
}

export async function fetchToFile(url, target, timeoutMs, signal, validate) {
  await mkdir(dirname(target), { recursive: true })
  const partial = target + '.partial'
  await rm(partial, { force: true })
  const timeout = AbortSignal.timeout(timeoutMs)
  const composed = signal === undefined ? timeout : AbortSignal.any([timeout, signal])
  try {
    const response = await fetch(url, { redirect: 'follow', signal: composed })
    if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + response.statusText)
    if (response.body === null) throw new Error('empty response body')
    await pipeline(Readable.fromWeb(response.body), createWriteStream(partial))
    const written = await stat(partial)
    if (written.size === 0) throw new Error('downloaded file is empty')
    if (validate !== undefined) await validate(partial)
    await rename(partial, target)
    return written.size
  } catch (error) {
    await rm(partial, { force: true }).catch(() => {})
    throw error
  }
}

/** Check if an artifact already exists in a local offline directory. */
function findLocalArtifact(url, localDir) {
  if (!localDir || !existsSync(localDir)) return undefined
  try {
    const parsed = new URL(url)
    const rel = parsed.pathname.replace(/^\//, '')
    const candidates = [
      join(localDir, rel),
      join(localDir, basename(parsed.pathname)),
    ]
    for (const candidate of candidates) {
      if (existsSync(candidate)) return candidate
    }
  } catch {
    return undefined
  }
  return undefined
}

export async function downloadWithFallback(url, target, policy, options = {}) {
  const localHit = findLocalArtifact(url, policy.localDir)
  if (localHit !== undefined) {
    await mkdir(dirname(target), { recursive: true })
    const partial = target + '.partial'
    await copyFile(localHit, partial)
    try {
      if (options.validate !== undefined) await options.validate(partial)
      await rename(partial, target)
      const bytes = (await stat(target)).size
      options.log?.(`Copied from local directory: ${localHit} (${formatBytes(bytes)})`)
      return { bytes, local: true, mirrored: false, source: localHit }
    } catch (error) {
      await rm(partial, { force: true }).catch(() => {})
      throw error
    }
  }

  const plan = downloadPlan(url, policy)
  const timeoutMs = options.timeoutMs ?? 300_000
  const attempts = []
  for (let index = 0; index < plan.length; index += 1) {
    const source = plan[index]
    const mirrored = source !== url
    options.log?.(`Downloading${mirrored ? ' (via mirror)' : ''}: ${source}`)
    try {
      const bytes = await fetchToFile(source, target, timeoutMs, options.signal, options.validate)
      return { bytes, local: false, mirrored, source }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      attempts.push({ url: source, error: message })
      options.log?.(`Failed: ${source} -> ${message}`)
    }
  }

  if (plan.length === 1 && !policy.allowMirror) {
    throw new MirrorDisabledError(url, attempts[0]?.error ?? 'unknown error')
  }
  throw new DownloadFailedError(url, attempts)
}

export async function measureMirrors(url, mirrors, options = {}) {
  const budgetMs = options.budgetMs ?? 6000
  const sampleBytes = options.sampleBytes ?? 4 * 1024 * 1024
  const results = []
  for (const template of parseMirrors(mirrors)) {
    const target = expandMirror(template, url)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), budgetMs + 2000)
    const started = Date.now()
    try {
      const response = await fetch(target, {
        signal: controller.signal,
        headers: { Range: 'bytes=0-' + String(sampleBytes - 1) },
      })
      if (!response.ok && response.status !== 206) throw new Error('HTTP ' + response.status)
      if (response.body === null) throw new Error('empty response body')
      const reader = response.body.getReader()
      let bytes = 0
      let ttfbMs
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (ttfbMs === undefined) ttfbMs = Date.now() - started
        bytes += value.byteLength
        if (Date.now() - started > budgetMs || bytes >= sampleBytes) {
          await reader.cancel().catch(() => {})
          break
        }
      }
      const elapsed = Math.max(1, Date.now() - started)
      const measurement = {
        template,
        url: target,
        ok: bytes > 0,
        ...(ttfbMs === undefined ? {} : { ttfbMs }),
        mbps: bytes / 1048576 / (elapsed / 1000),
        ...(bytes === 0 ? { note: 'no data received' } : {}),
      }
      options.log?.(`Mirror probe: ${template} -> ${measurement.mbps.toFixed(2)} MB/s`)
      results.push(measurement)
    } catch (error) {
      const note = error.name === 'AbortError' ? 'timeout' : error.message
      options.log?.(`Mirror unavailable: ${template} -> ${note}`)
      results.push({ template, url: target, ok: false, note })
    } finally {
      clearTimeout(timer)
    }
  }
  return results
}

export function orderBySpeed(measurements) {
  return [...measurements]
    .sort((left, right) => {
      if (left.ok !== right.ok) return left.ok ? -1 : 1
      return (right.mbps ?? 0) - (left.mbps ?? 0)
    })
    .map((entry) => entry.template)
}

export async function hasMagic(filePath, magic) {
  const handle = await open(filePath, 'r')
  try {
    const buffer = Buffer.alloc(magic.length)
    const { bytesRead } = await handle.read(buffer, 0, magic.length, 0)
    if (bytesRead !== magic.length) return false
    return magic.every((byte, index) => buffer[index] === byte)
  } finally {
    await handle.close()
  }
}

export const PE_MAGIC = [0x4d, 0x5a]
export const ZIP_MAGIC = [0x50, 0x4b]

export function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}
