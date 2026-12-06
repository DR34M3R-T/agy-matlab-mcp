import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { syncSkills } from '../scripts/sync-skills.mjs'

test('syncSkills copies selected skills, preserves built-in skills, and prunes deselected ones', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agy-matlab-sync-'))
  try {
    const pluginRoot = join(root, 'plugin')
    const builtinSkill = join(pluginRoot, 'skills', 'matlab-mcp-setup')
    await mkdir(builtinSkill, { recursive: true })
    await writeFile(join(builtinSkill, 'SKILL.md'), '---\nname: matlab-mcp-setup\ndescription: setup\n---\n')

    const matlabCatalog = join(root, 'matlab-tk', 'skills-catalog')
    const simulinkCatalog = join(root, 'simulink-tk', 'skills-catalog')

    await mkdir(join(matlabCatalog, 'matlab-core', 'matlab-debug-code'), { recursive: true })
    await writeFile(
      join(matlabCatalog, 'matlab-core', 'matlab-debug-code', 'SKILL.md'),
      '---\nname: matlab-debug-code\ndescription: Debug MATLAB\n---\n# Debug\n',
    )

    await mkdir(join(simulinkCatalog, 'simulink-simulation', 'sim-run'), { recursive: true })
    await writeFile(
      join(simulinkCatalog, 'simulink-simulation', 'sim-run', 'SKILL.md'),
      '---\nname: sim-run\ndescription: Run Simulink\n---\n# Sim\n',
    )

    const toolkitDirs = {
      matlab: join(root, 'matlab-tk'),
      simulink: join(root, 'simulink-tk'),
    }

    const first = await syncSkills({
      pluginRoot,
      toolkitDirs,
      skillGroups: ['matlab-core', 'simulink-simulation'],
    })
    assert.deepEqual(first.synced.sort(), ['matlab-debug-code', 'sim-run'])
    assert.equal(existsSync(join(pluginRoot, 'skills', 'matlab-debug-code', 'SKILL.md')), true)
    assert.equal(existsSync(join(pluginRoot, 'skills', 'sim-run', 'SKILL.md')), true)
    assert.equal(existsSync(join(builtinSkill, 'SKILL.md')), true)

    // Re-sync with only matlab-core: sim-run should be removed, matlab-mcp-setup preserved
    const second = await syncSkills({
      pluginRoot,
      toolkitDirs,
      skillGroups: ['matlab-core'],
    })
    assert.deepEqual(second.synced, ['matlab-debug-code'])
    assert.equal(second.removed, 1)
    assert.equal(existsSync(join(pluginRoot, 'skills', 'sim-run')), false)
    assert.equal(existsSync(join(builtinSkill, 'SKILL.md')), true)

    const tracking = JSON.parse(await readFile(join(pluginRoot, '.synced-skills.json'), 'utf8'))
    assert.deepEqual(tracking.skills, ['matlab-debug-code'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
