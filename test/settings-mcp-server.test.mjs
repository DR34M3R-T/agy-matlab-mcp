import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'

function createMcpClient(homeDir) {
  const child = spawn(process.execPath, ['scripts/settings-mcp-server.mjs'], {
    cwd: process.cwd(),
    env: { ...process.env, AGY_MATLAB_MCP_HOME: homeDir },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const rl = createInterface({ input: child.stdout })
  const pending = new Map()
  let nextId = 1

  rl.on('line', (line) => {
    if (!line.trim()) return
    const msg = JSON.parse(line)
    const resolver = pending.get(msg.id)
    if (resolver) {
      pending.delete(msg.id)
      resolver(msg)
    }
  })

  function request(method, params = {}) {
    const id = nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`Timeout waiting for ${method}`))
      }, 10_000)
      pending.set(id, (msg) => {
        clearTimeout(timer)
        resolve(msg)
      })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  function close() {
    rl.close()
    child.kill()
  }

  return { request, close }
}

test('settings-mcp-server handles initialize, resources, tools, and config persistence', async () => {
  const tempHome = await mkdtemp(join(tmpdir(), 'agy-matlab-ui-test-'))
  const client = createMcpClient(tempHome)
  try {
    const init = await client.request('initialize', { protocolVersion: '2025-03-26' })
    assert.equal(init.result.serverInfo.name, 'agy-matlab-ui')
    assert.ok(Array.isArray(init.result.serverInfo.icons))
    assert.equal(init.result.serverInfo.icons[0].mimeType, 'image/png')
    assert.ok(init.result.serverInfo.icons[0].src.startsWith('data:image/png;base64,'))
    assert.ok(init.result.capabilities.tools)
    assert.ok(init.result.capabilities.resources)

    const resList = await client.request('resources/list')
    assert.equal(resList.result.resources.length, 1)
    assert.equal(resList.result.resources[0].uri, 'ui://agy-matlab-mcp/settings.html')
    assert.equal(resList.result.resources[0].mimeType, 'text/html;profile=mcp-app')
    assert.ok(Array.isArray(resList.result.resources[0].icons))

    const resRead = await client.request('resources/read', { uri: 'ui://agy-matlab-mcp/settings.html' })
    assert.equal(resRead.result.contents[0].mimeType, 'text/html;profile=mcp-app')
    assert.ok(resRead.result.contents[0].text.includes('id="app"'))
    assert.ok(resRead.result.contents[0].text.includes('data:image/png;base64,'))
    assert.ok(resRead.result.contents[0].text.length > 1000)

    const toolsList = await client.request('tools/list')
    const openTool = toolsList.result.tools.find((t) => t.name === 'open_matlab_settings')
    assert.ok(openTool)
    assert.ok(Array.isArray(openTool.icons))
    assert.equal(openTool._meta.ui.resourceUri, 'ui://agy-matlab-mcp/settings.html')
    assert.equal(openTool._meta['com.google.antigravity/ui'].entrypoints.length, 2)

    const saveTool = toolsList.result.tools.find((t) => t.name === 'app_save_config')
    assert.deepEqual(saveTool._meta.ui.visibility, ['app'])

    const openRes = await client.request('tools/call', { name: 'open_matlab_settings', arguments: {} })
    assert.ok(openRes.result.structuredContent.config)
    assert.ok(openRes.result.structuredContent.state)

    const saveRes = await client.request('tools/call', {
      name: 'app_save_config',
      arguments: {
        config: {
          sessionMode: 'auto',
          displayMode: 'nodesktop',
          allowMirrorDownload: true,
        },
      },
    })
    assert.equal(saveRes.result.structuredContent.ok, true)
    assert.equal(saveRes.result.structuredContent.config.sessionMode, 'auto')

    const cfgPath = join(tempHome, 'config.json')
    assert.equal(existsSync(cfgPath), true)
    const persisted = JSON.parse(await readFile(cfgPath, 'utf8'))
    assert.equal(persisted.sessionMode, 'auto')
    assert.equal(persisted.displayMode, 'nodesktop')
    assert.equal(persisted.allowMirrorDownload, true)
  } finally {
    client.close()
    await rm(tempHome, { recursive: true, force: true })
  }
})
