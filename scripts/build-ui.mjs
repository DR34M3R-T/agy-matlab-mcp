/**
 * Bundle `ui/src/app.mjs` + `ui/src/styles.css` + `assets/logo.png` into a
 * single self-contained `ui/settings.html` document for Antigravity MCP Apps.
 */
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as esbuild from 'esbuild'
import { pluginRootDir } from './paths.mjs'

async function main() {
  const root = pluginRootDir()
  const entry = join(root, 'ui', 'src', 'app.mjs')
  const cssPath = join(root, 'ui', 'src', 'styles.css')
  const logoPath = join(root, 'assets', 'logo.png')
  const outPath = join(root, 'ui', 'settings.html')

  let logoDataUri = ''
  if (existsSync(logoPath)) {
    const logoBuf = await readFile(logoPath)
    logoDataUri = `data:image/png;base64,${logoBuf.toString('base64')}`
  }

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
      define: {
        __MATLAB_LOGO_URI__: JSON.stringify(logoDataUri),
      },
    }),
  ])

  const faviconTag = logoDataUri
    ? `\n  <link rel="icon" type="image/png" href="${logoDataUri}" />`
    : ''

  const js = result.outputFiles[0].text
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MATLAB &amp; Simulink MCP 设置</title>${faviconTag}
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
