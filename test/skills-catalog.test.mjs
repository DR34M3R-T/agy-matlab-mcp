import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  DEFAULT_SKILL_GROUPS,
  listToolkitSkills,
  parseFrontmatter,
  readRequiresProducts,
  resolveSkillGroups,
} from '../scripts/skills-catalog.mjs'

test('parseFrontmatter handles inline, quoted, folded (>), and literal (|) scalars', () => {
  const folded = `---
name: matlab-debug-code
description: >
  Debug MATLAB code
  step by step.
---
# Body`
  const res1 = parseFrontmatter(folded)
  assert.equal(res1.data.name, 'matlab-debug-code')
  assert.equal(res1.data.description, 'Debug MATLAB code step by step.')
  assert.equal(res1.body.trim(), '# Body')

  const literal = `---
name: test-skill
description: |
  Line 1
  Line 2
---
Content`
  const res2 = parseFrontmatter(literal)
  assert.equal(res2.data.description, 'Line 1\nLine 2')
})

test('resolveSkillGroups handles empty, none, all, and explicit lists', () => {
  assert.deepEqual(resolveSkillGroups([]), [...DEFAULT_SKILL_GROUPS])
  assert.deepEqual(resolveSkillGroups(['none']), [])
  assert.equal(resolveSkillGroups(['all']), undefined)
  assert.deepEqual(resolveSkillGroups(['matlab-core']), ['matlab-core'])
})

test('listToolkitSkills and readRequiresProducts discover valid skills', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agy-matlab-skills-'))
  try {
    const skillDir = join(root, 'matlab-core', 'matlab-debug-code')
    await mkdir(skillDir, { recursive: true })
    await writeFile(
      join(skillDir, 'SKILL.md'),
      '---\nname: matlab-debug-code\ndescription: "Debug MATLAB code"\n---\n# Debug\n',
    )
    await writeFile(
      join(skillDir, 'manifest.yaml'),
      'requires-products:\n  - MATLAB\n  - Simulink\n',
    )

    const badDir = join(root, 'matlab-core', 'Invalid_Name')
    await mkdir(badDir, { recursive: true })
    await writeFile(join(badDir, 'SKILL.md'), '---\nname: Invalid_Name\ndescription: bad\n---\n')

    const skills = listToolkitSkills(root, 'matlab', ['matlab-core'])
    assert.equal(skills.length, 1)
    assert.equal(skills[0].name, 'matlab-debug-code')
    assert.deepEqual(skills[0].requiresProducts, ['MATLAB', 'Simulink'])
    assert.deepEqual(readRequiresProducts(join(skillDir, 'manifest.yaml')), ['MATLAB', 'Simulink'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
