/**
 * Bundle `ui/src/app.mjs` + `ui/src/styles.css` into a single self-contained
 * `ui/settings.html` document for Antigravity MCP Apps strict CSP.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as esbuild from 'esbuild'
import { pluginRootDir } from './paths.mjs'

async function main() {
  const root = pluginRootDir()
  const entry = join(root, 'ui', 'src', 'app.mjs')
  const cssPath = join(root, 'ui', 'src', 'styles.css')
  const outPath = join(root, 'ui', 'settings.html')

  const [css, result] = await Promise.all([
    readFile(cssPath, 'utf8'),
    esbuild.build({
      entryPoints: [entry],
      bundle: true,
      format: 'esm',
      platform: 'browser',
      target: ['es2022'],
      minify: true,
      write: false,
    }),
  ])

  const js = result.outputFiles[0].text
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MATLAB &amp; Simulink MCP 设置</title>
  <style>${css}</style>
</head>
<body>
  <div id="app"></div>
  <script type="module">${js}</script>
</body>
</html>
`
  await writeFile(outPath, html, 'utf8')
  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)
  console.log(`Built ${outPath} (${kb} KB)`)
}

main().catch((err) => {
  console.error('build-ui failed:', err)
  process.exit(1)
})
