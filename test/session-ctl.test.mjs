import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { getSessionStatus, setSessionMode } from '../scripts/session-ctl.mjs'

test('setSessionMode updates sessionMode while preserving other config fields', async () => {
  const prevHome = process.env.AGY_MATLAB_MCP_HOME
  const tempHome = await mkdtemp(join(tmpdir(), 'agy-matlab-ctl-'))
  process.env.AGY_MATLAB_MCP_HOME = tempHome
  try {
    await writeFile(
      join(tempHome, 'config.json'),
      JSON.stringify({ displayMode: 'nodesktop', allowMirrorDownload: true }, null, 2),
    )

    const res = await setSessionMode('auto')
    assert.equal(res.ok, true)
    assert.equal(res.sessionMode, 'auto')

    const saved = JSON.parse(await readFile(join(tempHome, 'config.json'), 'utf8'))
    assert.equal(saved.sessionMode, 'auto')
    assert.equal(saved.displayMode, 'nodesktop')
    assert.equal(saved.allowMirrorDownload, true)

    const status = getSessionStatus()
    assert.equal(status.sessionMode, 'auto')
    assert.equal(status.displayMode, 'nodesktop')

    await assert.rejects(() => setSessionMode('invalid'), /Invalid sessionMode/)
  } finally {
    if (prevHome === undefined) delete process.env.AGY_MATLAB_MCP_HOME
    else process.env.AGY_MATLAB_MCP_HOME = prevHome
    await rm(tempHome, { recursive: true, force: true })
  }
})
