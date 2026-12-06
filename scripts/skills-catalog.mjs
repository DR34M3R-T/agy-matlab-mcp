/**
 * MathWorks Agentic Toolkit skill catalog parser and selector.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isKebabSkillName(name) {
  return KEBAB.test(name) && name.length <= 64
}

/**
 * Parse a leading YAML frontmatter block, supporting flat scalars and
 * YAML block scalars (`>` folded / `|` literal).
 */
export function parseFrontmatter(text) {
  const normalized = text.replace(/^\uFEFF/, '')
  if (!normalized.startsWith('---')) return { data: {}, body: normalized }
  const end = normalized.indexOf('\n---', 3)
  if (end < 0) return { data: {}, body: normalized }
  const block = normalized.slice(normalized.indexOf('\n', 3) + 1, end)
  const body = normalized.slice(normalized.indexOf('\n', end + 1) + 1)
  const lines = block.split(/\r?\n/)
  const data = {}
  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index]
    if (/^\s/.test(rawLine)) continue
    const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(rawLine)
    if (match === null) continue
    const key = match[1]
    const inline = match[2].trim()
    if (/^[|>][+-]?\d*$/.test(inline)) {
      const collected = []
      let cursor = index + 1
      for (; cursor < lines.length; cursor += 1) {
        const line = lines[cursor]
        if (line.trim() === '') {
          collected.push('')
          continue
        }
        if (!/^\s/.test(line)) break
        collected.push(line.trim())
      }
      index = cursor - 1
      while (collected.length > 0 && collected[collected.length - 1] === '') collected.pop()
      const value = inline.startsWith('>')
        ? collected.reduce((acc, line) => {
            if (line === '') return acc + '\n'
            if (acc === '' || acc.endsWith('\n')) return acc + line
            return acc + ' ' + line
          }, '')
        : collected.join('\n')
      if (value.trim() !== '') data[key] = value.trim()
      continue
    }
    if (inline === '') continue
    data[key] = inline.replace(/^["']/, '').replace(/["']$/, '')
  }
  return {
    data: {
      ...(data.name === undefined ? {} : { name: data.name }),
      ...(data.description === undefined ? {} : { description: data.description }),
      ...(data.whenToUse === undefined ? {} : { whenToUse: data.whenToUse }),
      ...(data.license === undefined ? {} : { license: data.license }),
      ...(data.version === undefined ? {} : { version: data.version }),
    },
    body,
  }
}

export function readRequiresProducts(manifestPath) {
  if (!existsSync(manifestPath)) return []
  let text = ''
  try {
    text = readFileSync(manifestPath, 'utf8')
  } catch {
    return []
  }
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((line) => /^requires-products:\s*$/.test(line))
  if (start < 0) return []
  const products = []
  for (const line of lines.slice(start + 1)) {
    const match = /^\s+-\s+(.+?)\s*$/.exec(line)
    if (match === null) break
    products.push(match[1].replace(/^["']|["']$/g, ''))
  }
  return products
}

export const DEFAULT_SKILL_GROUPS = [
  'matlab-core',
  'matlab-programming',
  'matlab-software-development',
  'matlab-data-import-and-analysis',
  'model-based-design-core',
  'simulink-simulation',
]

export const SKILL_GROUPS_NONE = 'none'
export const SKILL_GROUPS_ALL = 'all'

/**
 * Resolve configured skill groups.
 * Returns `undefined` when `'all'` is selected (meaning no group filter),
 * `[]` when `'none'` is selected, or the explicit/default array of group names.
 */
export function resolveSkillGroups(configured = []) {
  if (!Array.isArray(configured) || configured.length === 0) return [...DEFAULT_SKILL_GROUPS]
  if (configured.some((group) => group.toLowerCase() === SKILL_GROUPS_NONE)) return []
  if (configured.some((group) => group.toLowerCase() === SKILL_GROUPS_ALL)) return undefined
  return [...configured]
}

export function listToolkitSkills(catalogRoot, toolkit, groups) {
  if (!existsSync(catalogRoot)) return []
  const wanted = groups === undefined ? undefined : new Set(groups)
  const entries = []
  for (const group of readdirSync(catalogRoot)) {
    if (wanted !== undefined && !wanted.has(group)) continue
    const groupDir = join(catalogRoot, group)
    try {
      if (!statSync(groupDir).isDirectory()) continue
    } catch {
      continue
    }
    for (const skill of readdirSync(groupDir)) {
      const dir = join(groupDir, skill)
      const file = join(dir, 'SKILL.md')
      if (!existsSync(file)) continue
      let parsed
      try {
        parsed = parseFrontmatter(readFileSync(file, 'utf8'))
      } catch {
        continue
      }
      const name = parsed.data.name ?? skill
      if (!isKebabSkillName(name)) continue
      if (typeof parsed.data.description !== 'string' || parsed.data.description.trim() === '') continue
      entries.push({
        name,
        description: parsed.data.description.trim(),
        ...(parsed.data.whenToUse === undefined ? {} : { whenToUse: parsed.data.whenToUse }),
        group,
        toolkit,
        dir,
        file,
        requiresProducts: readRequiresProducts(join(dir, 'manifest.yaml')),
      })
    }
  }
  return entries.sort((left, right) => left.name.localeCompare(right.name))
}

export function readSkillBody(file) {
  try {
    return parseFrontmatter(readFileSync(file, 'utf8')).body.trim()
  } catch {
    return undefined
  }
}
