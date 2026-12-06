/**
 * Health check and diagnostics CLI for agy-matlab-mcp.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { configFilePath, pluginRootDir } from './paths.mjs'
import { inspectState } from './provision.mjs'

async function main() {
  const jsonOutput = process.argv.includes('--json')
  const pluginRoot = pluginRootDir()

  let configuredRoot
  const cfgPath = configFilePath()
  if (existsSync(cfgPath)) {
    try {
      configuredRoot = JSON.parse(readFileSync(cfgPath, 'utf8')).matlabRoot
    } catch {
      configuredRoot = undefined
    }
  }

  const state = await inspectState(configuredRoot)
  const mcpConfigPath = join(pluginRoot, 'mcp_config.json')
  let mcpConfigValid = false
  let uiMcpValid = false
  if (existsSync(mcpConfigPath)) {
    try {
      const parsed = JSON.parse(readFileSync(mcpConfigPath, 'utf8'))
      mcpConfigValid = Boolean(parsed?.mcpServers?.['agy-matlab']?.command)
      uiMcpValid = Boolean(parsed?.mcpServers?.['agy-matlab-ui']?.command)
    } catch {
      mcpConfigValid = false
      uiMcpValid = false
    }
  }

  const uiHtmlPath = join(pluginRoot, 'ui', 'settings.html')
  const skillsDir = join(pluginRoot, 'skills')
  const skillCount = existsSync(skillsDir)
    ? readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).length
    : 0

  const report = {
    node: process.version,
    platform: `${process.platform}/${process.arch}`,
    pluginRoot,
    configFile: { path: cfgPath, present: existsSync(cfgPath) },
    mcpConfig: { path: mcpConfigPath, present: existsSync(mcpConfigPath), valid: mcpConfigValid, uiValid: uiMcpValid },
    uiBundle: { path: uiHtmlPath, present: existsSync(uiHtmlPath) },
    skillsCount: skillCount,
    ...state,
  }

  if (jsonOutput) {
    console.log(JSON.stringify(report, null, 2))
    return
  }

  console.log('=== agy-matlab-mcp Self-Test ===')
  console.log(`Node.js      : ${report.node} (${report.platform})`)
  console.log(`Plugin Root  : ${report.pluginRoot}`)
  console.log(`Cache Home   : ${report.home}`)
  console.log(`Config File  : ${report.configFile.present ? 'OK' : 'not created yet'} (${report.configFile.path})`)
  console.log(`MCP Config   : ${report.mcpConfig.valid && report.mcpConfig.uiValid ? 'OK (agy-matlab + agy-matlab-ui)' : 'missing/incomplete'} (${report.mcpConfig.path})`)
  console.log(`Settings UI  : ${report.uiBundle.present ? 'OK' : 'MISSING'} (${report.uiBundle.path})`)
  console.log(`MATLAB Root  : ${report.matlab.root ?? 'not detected'}`)
  if (report.matlab.candidates.length > 0) {
    console.log(`Candidates   : ${report.matlab.candidates.join(', ')}`)
  }
  console.log(`MCP Binary   : ${report.binary.present ? `OK (v${report.binary.version ?? '?'})` : 'MISSING'} (${report.binary.path})`)
  console.log(`Toolbox      : ${report.toolbox.present ? 'OK' : 'MISSING'} (${report.toolbox.path})`)
  for (const tk of report.toolkits) {
    console.log(`Toolkit      : ${tk.name} -> ${tk.present ? 'OK' : 'MISSING'}`)
  }
  console.log(`Simulink Ext : ${report.simulink.present ? 'OK' : 'MISSING'} (${report.simulink.extensionFile})`)
  console.log(`Skills       : ${report.skillsCount} skill(s) in skills/`)
  console.log(`Overall      : ${report.ready && report.mcpConfig.valid ? 'READY' : 'NOT PROVISIONED (run: node scripts/setup.mjs)'}`)
}

main().catch((err) => {
  console.error('Selftest failed:', err)
  process.exit(1)
})
