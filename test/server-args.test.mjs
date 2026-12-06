import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildMatlabDesktopArgs, buildServerArgs, buildServerEnv } from '../scripts/server-args.mjs'

test('buildServerArgs includes root/display/cwd in new and auto modes', () => {
  const args = buildServerArgs({
    matlabRoot: 'D:\\Program Files\\MatLab R2024a',
    sessionMode: 'new',
    displayMode: 'desktop',
    initialWorkingFolder: 'C:\\work',
    extensionFiles: ['C:\\ext\\tools.json'],
    logFolder: 'C:\\logs',
    logLevel: 'debug',
    telemetry: false,
    initializeOnStartup: true,
  })
  assert.ok(args.includes('--matlab-root=D:\\Program Files\\MatLab R2024a'))
  assert.ok(args.includes('--matlab-session-mode=new'))
  assert.ok(args.includes('--matlab-display-mode=desktop'))
  assert.ok(args.includes('--initial-working-folder=C:\\work'))
  assert.ok(args.includes('--extension-file=C:\\ext\\tools.json'))
  assert.ok(args.includes('--log-folder=C:\\logs'))
  assert.ok(args.includes('--log-level=debug'))
  assert.ok(args.includes('--disable-telemetry=true'))
  assert.ok(args.includes('--initialize-matlab-on-startup=true'))
})

test('buildServerArgs omits incompatible flags in existing mode', () => {
  const args = buildServerArgs({
    matlabRoot: 'D:\\Program Files\\MatLab R2024a',
    sessionMode: 'existing',
    displayMode: 'nodesktop',
    initialWorkingFolder: 'C:\\work',
  })
  assert.ok(args.includes('--matlab-session-mode=existing'))
  assert.equal(args.some((a) => a.startsWith('--matlab-root=')), false)
  assert.equal(args.some((a) => a.startsWith('--matlab-display-mode=')), false)
  assert.equal(args.some((a) => a.startsWith('--initial-working-folder=')), false)
})

test('buildServerEnv preserves essential Windows/POSIX variables', () => {
  const env = buildServerEnv({ PATH: 'C:\\bin', SystemRoot: 'C:\\Windows', SECRET_TOKEN: 'ignore' })
  assert.equal(env.PATH, 'C:\\bin')
  assert.equal(env.SystemRoot, 'C:\\Windows')
  assert.equal(env.SECRET_TOKEN, undefined)
})

test('buildMatlabDesktopArgs attaches shareMATLABSession outside new mode', () => {
  assert.deepEqual(buildMatlabDesktopArgs('new'), [])
  assert.deepEqual(buildMatlabDesktopArgs('auto'), ['-r', 'shareMATLABSession'])
  assert.deepEqual(buildMatlabDesktopArgs('existing'), ['-r', 'shareMATLABSession'])
})
