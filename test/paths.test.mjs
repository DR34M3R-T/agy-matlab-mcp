import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { binaryAssetName, listMatlabRoots, pickMatlabRoot, releaseRank } from '../scripts/paths.mjs'

test('releaseRank orders MATLAB releases correctly including MatLab R2024a', () => {
  assert.equal(releaseRank('R2025b'), 20252)
  assert.equal(releaseRank('R2025a'), 20251)
  assert.equal(releaseRank('MatLab R2024a'), 20241)
  assert.equal(releaseRank('2023b'), 20232)
  assert.equal(releaseRank('invalid'), -1)
})

test('binaryAssetName resolves supported platforms', () => {
  assert.equal(binaryAssetName('win32', 'x64'), 'matlab-mcp-server-windows-x64.exe')
  assert.equal(binaryAssetName('darwin', 'arm64'), 'matlab-mcp-server-macos-arm64')
  assert.equal(binaryAssetName('darwin', 'x64'), 'matlab-mcp-server-macos-x64')
  assert.equal(binaryAssetName('linux', 'x64'), 'matlab-mcp-server-linux-x64')
  assert.equal(binaryAssetName('win32', 'arm64'), undefined)
})

test('listMatlabRoots and pickMatlabRoot detect standard and mixed-case Program Files dirs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agy-matlab-paths-'))
  try {
    const pf = join(root, 'Program Files')
    const r2024a = join(pf, 'MatLab R2024a')
    const r2025b = join(pf, 'MATLAB', 'R2025b')
    const exeName = process.platform === 'win32' ? 'matlab.exe' : 'matlab'

    await mkdir(join(r2024a, 'bin'), { recursive: true })
    await writeFile(join(r2024a, 'bin', exeName), '')

    await mkdir(join(r2025b, 'bin'), { recursive: true })
    await writeFile(join(r2025b, 'bin', exeName), '')

    const found = listMatlabRoots([pf, join(pf, 'MATLAB')], process.platform)
    assert.equal(found.length, 2)
    assert.equal(found[0], r2025b)
    assert.equal(found[1], r2024a)

    assert.equal(
      pickMatlabRoot({ preferred: r2024a, available: found, platform: process.platform }),
      r2024a,
    )
    assert.equal(
      pickMatlabRoot({ available: found, platform: process.platform }),
      r2025b,
    )
    assert.equal(
      pickMatlabRoot({ available: [], onPath: join(r2024a, 'bin', exeName), platform: process.platform }),
      r2024a,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
