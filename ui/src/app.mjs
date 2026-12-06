import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps'

const DEFAULT_GROUPS = [
  'matlab-core',
  'matlab-programming',
  'matlab-software-development',
  'matlab-data-import-and-analysis',
  'model-based-design-core',
  'simulink-simulation',
]

const root = document.getElementById('app')
const state = {
  payload: null,
  busy: false,
  logs: [],
  banner: null,
}

const app = new App({ name: 'MATLAB MCP Settings', version: '0.2.0' }, {})

function appendLog(lines) {
  const arr = Array.isArray(lines) ? lines : [lines]
  for (const line of arr) {
    if (line !== undefined && line !== null && String(line).trim() !== '') {
      state.logs.push(String(line))
    }
  }
  if (state.logs.length > 200) state.logs = state.logs.slice(-200)
}

function setBanner(text, ok = true) {
  state.banner = { text, ok }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function readFormConfig() {
  const current = state.payload?.config ?? {}
  const matlabRoot = document.getElementById('cfg-matlab-root')?.value.trim() ?? current.matlabRoot ?? ''
  const sessionMode = document.getElementById('cfg-session-mode')?.value ?? current.sessionMode ?? 'new'
  const displayMode = document.getElementById('cfg-display-mode')?.value ?? current.displayMode ?? 'desktop'
  const initialWorkingFolder =
    document.getElementById('cfg-working-folder')?.value.trim() ?? current.initialWorkingFolder ?? ''
  const logLevel = document.getElementById('cfg-log-level')?.value ?? current.logLevel ?? 'info'
  const enableSimulinkTools = document.getElementById('cfg-simulink')?.checked ?? true
  const initializeOnStartup = document.getElementById('cfg-init-startup')?.checked ?? false
  const allowMirrorDownload = document.getElementById('cfg-allow-mirror')?.checked ?? false
  const mirrorsRaw = document.getElementById('cfg-mirrors')?.value ?? ''
  const mirrors = mirrorsRaw
    .split(/[\r\n,]+/)
    .map((m) => m.trim())
    .filter(Boolean)

  const checkedGroups = Array.from(document.querySelectorAll('input[name="skill-group"]:checked')).map(
    (el) => el.value,
  )

  return {
    ...current,
    matlabRoot,
    sessionMode,
    displayMode,
    initialWorkingFolder,
    logLevel,
    enableSimulinkTools,
    initializeOnStartup,
    allowMirrorDownload,
    mirrors: mirrors.length > 0 ? mirrors : current.mirrors,
    skillGroups: checkedGroups,
  }
}

async function callServer(name, args = {}) {
  state.busy = true
  render()
  try {
    const result = await app.callServerTool({ name, arguments: args })
    const sc = result?.structuredContent ?? {}
    if (Array.isArray(sc.logs)) appendLog(sc.logs)
    if (sc.status) state.payload = sc.status
    return result
  } finally {
    state.busy = false
    render()
  }
}

async function handleSaveConfig(silent = false) {
  const config = readFormConfig()
  const res = await callServer('app_save_config', { config })
  if (!silent) {
    setBanner(res?.isError ? '保存配置失败' : '配置已保存到 ~/.agy-matlab-mcp/config.json', !res?.isError)
    render()
  }
}

async function handleRunSetup() {
  await handleSaveConfig(true)
  appendLog('--- 开始一键安装 / 修复 ---')
  const res = await callServer('app_run_setup', {})
  setBanner(
    res?.isError ? '安装/修复过程中出现错误，请查看下方日志' : '安装/修复完成！',
    !res?.isError,
  )
  render()
}

async function handleProbeMirrors() {
  const config = readFormConfig()
  appendLog('--- 开始镜像测速 ---')
  const res = await callServer('app_probe_mirrors', { mirrors: config.mirrors })
  setBanner(res?.isError ? '镜像测速失败' : '镜像测速完成，已按速度排序并保存', !res?.isError)
  render()
}

async function handleSyncSkills() {
  await handleSaveConfig(true)
  const config = readFormConfig()
  appendLog('--- 同步 MathWorks 技能库 ---')
  const res = await callServer('app_sync_skills', { skillGroups: config.skillGroups })
  const count = res?.structuredContent?.synced?.length ?? 0
  setBanner(res?.isError ? '技能同步失败' : `已同步 ${count} 个技能到插件 skills/ 目录`, !res?.isError)
  render()
}

async function handleCheckAndUpdate() {
  appendLog('--- 检查插件更新 ---')
  const check = await callServer('app_check_update', {})
  const sc = check?.structuredContent ?? {}
  appendLog(sc.message ?? '')
  if (sc.canUpdate) {
    appendLog('正在拉取最新代码 (git pull --ff-only)...')
    const apply = await callServer('app_apply_update', {})
    const applySc = apply?.structuredContent ?? {}
    if (applySc.output) appendLog(applySc.output)
    setBanner(
      applySc.ok ? '插件已更新到最新版本！请重启 MCP Server 或开启新对话生效。' : '插件更新失败，请查看日志。',
      Boolean(applySc.ok),
    )
  } else {
    setBanner(sc.message || '已是最新版本', !check?.isError)
  }
  render()
}

function render() {
  if (!state.payload) {
    root.innerHTML = `<div class="container"><div class="card">正在加载 MATLAB MCP 设置...</div></div>`
    return
  }

  const p = state.payload
  const cfg = p.config ?? {}
  const st = p.state ?? {}
  const candidates = st.matlab?.candidates ?? []
  const availableGroups = p.availableSkillGroups ?? DEFAULT_GROUPS
  const selectedGroups = new Set(cfg.skillGroups ?? DEFAULT_GROUPS)
  const disabled = state.busy ? 'disabled' : ''

  const readyBadge = st.ready
    ? `<span class="badge badge-ok">环境已就绪</span>`
    : `<span class="badge badge-warn">待安装配置</span>`

  const bannerHtml = state.banner
    ? `<div class="banner ${state.banner.ok ? 'banner-ok' : 'banner-err'}">${escapeHtml(state.banner.text)}</div>`
    : ''

  const candidateOptions = [
    `<option value="">自动探测（优先最新版本）</option>`,
    ...candidates.map(
      (c) => `<option value="${escapeHtml(c)}" ${cfg.matlabRoot === c ? 'selected' : ''}>${escapeHtml(c)}</option>`,
    ),
  ].join('')

  const tkStatus = (st.toolkits ?? [])
    .map((t) => `${t.name.replace('-agentic-toolkit', '')}: ${t.present ? 'OK' : '缺失'}`)
    .join(' / ')

  const groupCheckboxes = availableGroups
    .map(
      (g) => `
      <label class="check-row">
        <input type="checkbox" name="skill-group" value="${escapeHtml(g)}" ${selectedGroups.has(g) ? 'checked' : ''} ${disabled} />
        <span>${escapeHtml(g)}</span>
      </label>`,
    )
    .join('')

  const logoHtml =
    typeof __MATLAB_LOGO_URI__ === 'string' && __MATLAB_LOGO_URI__ !== ''
      ? `<img class="header-logo" src="${__MATLAB_LOGO_URI__}" alt="MATLAB" width="22" height="22" />`
      : ''

  root.innerHTML = `
  <div class="container">
    <div class="header">
      <div class="title-row">
        ${logoHtml}
        <h1 class="title">MATLAB &amp; Simulink MCP 设置</h1>
        ${readyBadge}
      </div>
      <div class="actions">
        <button id="btn-refresh" ${disabled}>刷新状态</button>
        <button id="btn-update" ${disabled}>检查/更新插件</button>
        <button id="btn-setup" class="primary" ${disabled}>一键安装 / 修复</button>
      </div>
    </div>

    ${bannerHtml}

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">环境状态总览</h2>
        <span class="hint">${escapeHtml(p.platform)} · Node ${escapeHtml(p.node)}${p.git?.localCommit ? ` · git ${escapeHtml(p.git.localCommit)}` : ''}</span>
      </div>
      <div class="status-grid">
        <div class="stat-item">
          <div class="stat-label">MATLAB 安装</div>
          <div class="stat-value">${escapeHtml(st.matlab?.root ?? '未检测到')}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">MCP Server 二进制</div>
          <div class="stat-value">${st.binary?.present ? `已安装 (v${escapeHtml(st.binary.version ?? '?')})` : '未安装'}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">MATLAB 工具箱 (.mltbx)</div>
          <div class="stat-value">${st.toolbox?.present ? '已下载' : '未下载'}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">Agentic Toolkits</div>
          <div class="stat-value">${escapeHtml(tkStatus || '未下载')}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">Simulink 扩展工具</div>
          <div class="stat-value">${st.simulink?.present ? '可用 (tools.json)' : '未就绪'}</div>
        </div>
        <div class="stat-item">
          <div class="stat-label">已同步技能</div>
          <div class="stat-value">${(p.syncedSkills ?? []).length} 个</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">运行参数与下载配置</h2>
        <button id="btn-save" class="primary" ${disabled}>保存配置</button>
      </div>
      <div class="form-grid">
        <div class="field">
          <label class="field-label" for="cfg-matlab-select">检测到的 MATLAB 版本</label>
          <select id="cfg-matlab-select" ${disabled}>${candidateOptions}</select>
        </div>
        <div class="field">
          <label class="field-label" for="cfg-matlab-root">自定义 MATLAB 根目录（留空自动探测）</label>
          <input id="cfg-matlab-root" type="text" value="${escapeHtml(cfg.matlabRoot ?? '')}" placeholder="例如 D:\\Program Files\\MatLab R2024a" ${disabled} />
        </div>
        <div class="field">
          <label class="field-label" for="cfg-session-mode">会话模式 (sessionMode)</label>
          <select id="cfg-session-mode" ${disabled}>
            <option value="new" ${cfg.sessionMode === 'new' ? 'selected' : ''}>new（独立受控 MATLAB 会话）</option>
            <option value="auto" ${cfg.sessionMode === 'auto' ? 'selected' : ''}>auto（优先连接共享会话）</option>
            <option value="existing" ${cfg.sessionMode === 'existing' ? 'selected' : ''}>existing（连接已运行 shareMATLABSession）</option>
          </select>
        </div>
        <div class="field">
          <label class="field-label" for="cfg-display-mode">显示模式 (displayMode)</label>
          <select id="cfg-display-mode" ${disabled}>
            <option value="desktop" ${cfg.displayMode === 'desktop' ? 'selected' : ''}>desktop（显示 MATLAB 桌面）</option>
            <option value="nodesktop" ${cfg.displayMode === 'nodesktop' ? 'selected' : ''}>nodesktop（无界面后台模式）</option>
          </select>
        </div>
        <div class="field">
          <label class="field-label" for="cfg-working-folder">初始工作目录（留空使用默认目录）</label>
          <input id="cfg-working-folder" type="text" value="${escapeHtml(cfg.initialWorkingFolder ?? '')}" placeholder="默认 ~/.agy-matlab-mcp/workspace" ${disabled} />
        </div>
        <div class="field">
          <label class="field-label" for="cfg-log-level">日志级别</label>
          <select id="cfg-log-level" ${disabled}>
            <option value="info" ${cfg.logLevel === 'info' ? 'selected' : ''}>info</option>
            <option value="debug" ${cfg.logLevel === 'debug' ? 'selected' : ''}>debug</option>
            <option value="warn" ${cfg.logLevel === 'warn' ? 'selected' : ''}>warn</option>
            <option value="error" ${cfg.logLevel === 'error' ? 'selected' : ''}>error</option>
          </select>
        </div>
        <div class="field field-full">
          <div class="toggles">
            <label class="check-row">
              <input id="cfg-simulink" type="checkbox" ${cfg.enableSimulinkTools !== false ? 'checked' : ''} ${disabled} />
              <span>启用 Simulink 扩展工具</span>
            </label>
            <label class="check-row">
              <input id="cfg-init-startup" type="checkbox" ${cfg.initializeOnStartup ? 'checked' : ''} ${disabled} />
              <span>启动时预热 MATLAB</span>
            </label>
            <label class="check-row">
              <input id="cfg-allow-mirror" type="checkbox" ${cfg.allowMirrorDownload ? 'checked' : ''} ${disabled} />
              <span>允许 GitHub 镜像下载</span>
            </label>
          </div>
        </div>
        <div class="field field-full">
          <div class="card-header">
            <label class="field-label" for="cfg-mirrors">GitHub 镜像模板（每行或逗号分隔）</label>
            <button id="btn-probe-mirrors" ${disabled}>镜像测速并排序</button>
          </div>
          <textarea id="cfg-mirrors" ${disabled}>${escapeHtml((cfg.mirrors ?? []).join('\n'))}</textarea>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">MathWorks 知识库技能组 (skills/)</h2>
        <div class="actions">
          <button id="btn-groups-default" ${disabled}>默认 6 组</button>
          <button id="btn-groups-all" ${disabled}>全选</button>
          <button id="btn-groups-none" ${disabled}>清空</button>
          <button id="btn-sync-skills" class="primary" ${disabled}>同步技能库</button>
        </div>
      </div>
      <div class="skill-groups">${groupCheckboxes}</div>
      <div class="hint">修改技能组后点击「同步技能库」，下一轮对话自动加载更新后的 Skills。</div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">操作日志</h2>
        <button id="btn-clear-log" ${disabled}>清空日志</button>
      </div>
      <div class="log-box">${escapeHtml(state.logs.length > 0 ? state.logs.join('\n') : '暂无日志。可点击右上角「一键安装 / 修复」或「刷新状态」。')}</div>
    </div>
  </div>`

  document.getElementById('cfg-matlab-select')?.addEventListener('change', (e) => {
    const input = document.getElementById('cfg-matlab-root')
    if (input) input.value = e.target.value
  })
  document.getElementById('btn-refresh')?.addEventListener('click', () => callServer('app_get_status'))
  document.getElementById('btn-save')?.addEventListener('click', () => handleSaveConfig(false))
  document.getElementById('btn-setup')?.addEventListener('click', handleRunSetup)
  document.getElementById('btn-probe-mirrors')?.addEventListener('click', handleProbeMirrors)
  document.getElementById('btn-sync-skills')?.addEventListener('click', handleSyncSkills)
  document.getElementById('btn-update')?.addEventListener('click', handleCheckAndUpdate)
  document.getElementById('btn-clear-log')?.addEventListener('click', () => {
    state.logs = []
    render()
  })
  document.getElementById('btn-groups-default')?.addEventListener('click', () => {
    const defaults = new Set(DEFAULT_GROUPS)
    document.querySelectorAll('input[name="skill-group"]').forEach((el) => {
      el.checked = defaults.has(el.value)
    })
  })
  document.getElementById('btn-groups-all')?.addEventListener('click', () => {
    document.querySelectorAll('input[name="skill-group"]').forEach((el) => {
      el.checked = true
    })
  })
  document.getElementById('btn-groups-none')?.addEventListener('click', () => {
    document.querySelectorAll('input[name="skill-group"]').forEach((el) => {
      el.checked = false
    })
  })
}

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    state.payload = result.structuredContent
    render()
  }
}

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme)
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables)
}

async function main() {
  render()
  await app.connect()
  const ctx = app.getHostContext()
  if (ctx?.theme) applyDocumentTheme(ctx.theme)
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables)
  if (!state.payload) {
    await callServer('app_get_status')
  }
}

main().catch((err) => {
  root.innerHTML = `<div class="container"><div class="banner banner-err">MCP App 连接失败: ${escapeHtml(err?.message ?? String(err))}</div></div>`
})
