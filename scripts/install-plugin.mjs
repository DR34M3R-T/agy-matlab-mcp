/**
 * Optional helper for users who cloned agy-matlab-mcp elsewhere and want to
 * install it into `~/.gemini/config/plugins/agy-matlab-mcp`.
 */
import { execFileSync } from 'node:child_process'
import { cp, mkdir, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { pluginRootDir } from './paths.mjs'

function parseArgs(argv) {
  let target = join(homedir(), '.gemini', 'config', 'plugins', 'agy-matlab-mcp')
  let runSetupAfter = false
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--target' && argv[i + 1]) target = resolve(argv[++i])
    else if (argv[i] === '--setup') runSetupAfter = true
  }
  return { target, runSetupAfter }
}

async function main() {
  const src = pluginRootDir()
  const { target, runSetupAfter } = parseArgs(process.argv.slice(2))

  if (resolve(src) === resolve(target)) {
    console.log(`Plugin is already at ${target}.`)
  } else {
    await rm(target, { recursive: true, force: true })
    await mkdir(target, { recursive: true })
    await cp(src, target, {
      recursive: true,
      filter: (item) => !item.includes('.git') && !item.includes('node_modules'),
    })
    console.log(`Installed agy-matlab-mcp to: ${target}`)
  }

  if (runSetupAfter) {
    execFileSync(process.execPath, [join(target, 'scripts', 'setup.mjs')], {
      cwd: target,
      stdio: 'inherit',
    })
  } else {
    console.log(`\nNext step:\n  cd "${target}"\n  node scripts/setup.mjs`)
  }
}

main().catch((err) => {
  console.error('Install failed:', err)
  process.exit(1)
})
