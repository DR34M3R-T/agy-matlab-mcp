import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  DEFAULT_MIRRORS,
  PE_MAGIC,
  ZIP_MAGIC,
  downloadPlan,
  expandMirror,
  hasMagic,
  orderBySpeed,
  parseMirrors,
} from '../scripts/download.mjs'

test('parseMirrors splits comma-separated templates and falls back to defaults', () => {
  assert.deepEqual(parseMirrors(' https://a.com/{url} , , https://b.com/{path} '), [
    'https://a.com/{url}',
    'https://b.com/{path}',
  ])
  assert.deepEqual(parseMirrors('   '), [...DEFAULT_MIRRORS])
})

test('expandMirror supports {url}, {path}, and prefix templates', () => {
  const url = 'https://github.com/matlab/matlab-mcp-server/releases/latest/download/file.exe'
  assert.equal(
    expandMirror('https://gh-proxy.com/{url}', url),
    'https://gh-proxy.com/' + url,
  )
  assert.equal(
    expandMirror('https://kkgithub.com/{path}', url),
    'https://kkgithub.com/matlab/matlab-mcp-server/releases/latest/download/file.exe',
  )
  assert.equal(
    expandMirror('https://mirror.example.com', url),
    'https://mirror.example.com/' + url,
  )
})

test('downloadPlan puts mirrors first when enabled and only direct URL when disabled', () => {
  const url = 'https://github.com/example/asset.zip'
  assert.deepEqual(downloadPlan(url, { allowMirror: false }), [url])
  const plan = downloadPlan(url, {
    allowMirror: true,
    mirrors: ['https://m1.test/{url}', 'https://m2.test/{url}'],
  })
  assert.deepEqual(plan, [
    'https://m1.test/' + url,
    'https://m2.test/' + url,
    url,
  ])
})

test('orderBySpeed ranks reachable mirrors fastest-first before failures', () => {
  const ordered = orderBySpeed([
    { template: 'dead', ok: false },
    { template: 'slow', ok: true, mbps: 1.2 },
    { template: 'fast', ok: true, mbps: 8.5 },
  ])
  assert.deepEqual(ordered, ['fast', 'slow', 'dead'])
})

test('hasMagic checks PE and ZIP headers accurately', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'agy-matlab-magic-'))
  try {
    const exe = join(dir, 'test.exe')
    const zip = join(dir, 'test.zip')
    await writeFile(exe, Buffer.from([0x4d, 0x5a, 0x90, 0x00]))
    await writeFile(zip, Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    assert.equal(await hasMagic(exe, PE_MAGIC), true)
    assert.equal(await hasMagic(exe, ZIP_MAGIC), false)
    assert.equal(await hasMagic(zip, ZIP_MAGIC), true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
