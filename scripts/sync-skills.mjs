/**
 * Sync selected MathWorks Agentic Toolkit skills into `<pluginRoot>/skills/`
 * so Antigravity discovers them natively, while tracking synced directories in
 * `.synced-skills.json` so built-in plugin skills (like `matlab-mcp-setup`) are
 * never touched.
 */
import { existsSync, readFileSync } from 'node:fs'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { configFilePath, pluginRootDir, toolkitDirs } from './paths.mjs'
import { listToolkitSkills, parseFrontmatter, resolveSkillGroups } from './skills-catalog.mjs'

const TRACKING_FILE = '.synced-skills.json'

function readSyncedTracking(pluginRoot) {
  const file = join(pluginRoot, TRACKING_FILE)
  if (!existsSync(file)) return []
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(parsed.skills) ? parsed.skills.filter((s) => typeof s === 'string') : []
  } catch {
    return []
  }
}

/** Ensure copied `SKILL.md` contains valid YAML frontmatter with `name` and `description`. */
async function normalizeSkillMarkdown(destSkillFile, entry) {
  const raw = await readFile(destSkillFile, 'utf8')
  const parsed = parseFrontmatter(raw)
  if (parsed.data.name && parsed.data.description) return
  const name = parsed.data.name ?? entry.name
  const description = (parsed.data.description ?? entry.description).replace(/\r?\n/g, ' ')
  const header = [
    '---',
    `name: ${name}`,
    `description: ${JSON.stringify(description)}`,
    '---',
    '',
  ].join('\n')
  await writeFile(destSkillFile, header + parsed.body.trimStart(), 'utf8')
}

export async function syncSkills(options = {}) {
  const pluginRoot = options.pluginRoot ?? pluginRootDir()
  const dirs = options.toolkitDirs ?? toolkitDirs()
  const groups = resolveSkillGroups(options.skillGroups)
  const skillsRoot = join(pluginRoot, 'skills')
  await mkdir(skillsRoot, { recursive: true })

  const discovered = [
    ...listToolkitSkills(join(dirs.matlab, 'skills-catalog'), 'matlab', groups),
    ...listToolkitSkills(join(dirs.simulink, 'skills-catalog'), 'simulink', groups),
  ]

  // Deduplicate by skill name (first wins)
  const selected = new Map()
  for (const entry of discovered) {
    if (!selected.has(entry.name)) {
      selected.set(entry.name, entry)
    }
  }

  const previouslySynced = readSyncedTracking(pluginRoot)
  let removed = 0
  for (const oldName of previouslySynced) {
    if (!selected.has(oldName)) {
      await rm(join(skillsRoot, oldName), { recursive: true, force: true })
      removed += 1
    }
  }

  const syncedNames = []
  for (const [name, entry] of selected) {
    const destDir = join(skillsRoot, name)
    await rm(destDir, { recursive: true, force: true })
    await cp(entry.dir, destDir, { recursive: true })
    await normalizeSkillMarkdown(join(destDir, 'SKILL.md'), entry)
    syncedNames.push(name)
  }

  await writeFile(
    join(pluginRoot, TRACKING_FILE),
    JSON.stringify({ updatedAt: new Date().toISOString(), skills: syncedNames }, null, 2) + '\n',
    'utf8',
  )

  options.log?.(`Synced ${syncedNames.length} toolkit skills (removed ${removed} deselected).`)
  return { synced: syncedNames, removed }
}

function loadConfiguredSkillGroups() {
  const cfgPath = configFilePath()
  if (!existsSync(cfgPath)) return []
  try {
    const parsed = JSON.parse(readFileSync(cfgPath, 'utf8'))
    return Array.isArray(parsed.skillGroups) ? parsed.skillGroups : []
  } catch {
    return []
  }
}

const isMain = process.argv[1] !== undefined && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isMain) {
  const argGroupsIdx = process.argv.indexOf('--skill-groups')
  const skillGroups =
    argGroupsIdx >= 0 && process.argv[argGroupsIdx + 1]
      ? process.argv[argGroupsIdx + 1].split(',').map((s) => s.trim()).filter(Boolean)
      : loadConfiguredSkillGroups()
  await syncSkills({
    skillGroups,
    log: (msg) => console.log(msg),
  })
}
