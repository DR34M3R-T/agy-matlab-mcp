# agy-matlab-mcp

面向 **Antigravity (AGY)** 的 MATLAB 与 Simulink 插件：通过 MathWorks 官方 [MATLAB MCP Server](https://github.com/matlab/matlab-mcp-server) 桥接本地 MATLAB/Simulink 环境，注入 [MATLAB Agentic Toolkit](https://github.com/matlab/matlab-agentic-toolkit) 与 [Simulink Agentic Toolkit](https://github.com/matlab/simulink-agentic-toolkit) 专业知识库（Skills），并提供原生的 **Antigravity MCP App 图形化设置面板**。

> **运行时零依赖**：已将前端 UI 预打包为单文件 [ui/settings.html](./ui/settings.html) 并提交到仓库，普通用户克隆后**无需运行 `npm install`**，仅需 Node.js >= 20 即可开箱即用。

---

## 灵感来源与致谢 / Inspiration & Credits

本项目移植并改编自 [MCviseron/dsh-matlab-mcp](https://github.com/MCviseron/dsh-matlab-mcp)（DeepSeek Harness 端的 MATLAB/Simulink 桥接插件）。在保留其核心工程实践的基础上，针对 **Antigravity 插件体系** 做了原生重构：

| 维度 | 原版 `dsh-matlab-mcp` (DSH) | 本项目 `agy-matlab-mcp` (AGY) |
| :--- | :--- | :--- |
| **插件形态** | Cordis/DSH 运行时插件 | AGY 声明式插件包（`plugin.json` + `rules/` + `skills/` + `mcp_config.json`） |
| **图形设置界面** | React 设置卡片（依赖 DSH WebUI 插槽） | **AGY 原生 MCP App**（`agy-matlab-ui`，支持侧边栏与全局视图） |
| **运行时依赖** | 需要 TypeScript 构建及 `@deepseek-ai/*` 依赖 | **运行时零第三方 npm 依赖**，纯 Node.js ESM 开箱即用 |
| **技能注入** | 通过 DSH `SkillProvider` 运行时动态注册 | `sync-skills.mjs` 按组同步到 `skills/`，由 `.synced-skills.json` 精准追踪 |
| **MCP 挂载** | 通过 `@deepseek-ai/dsh-mcp-client` 托管 | `mcp_config.json` 使用 `${PLUGIN_ROOT}` 自动拉起 `agy-matlab` 与 `agy-matlab-ui` |

同时致谢 MathWorks 官方开源项目：[matlab/matlab-mcp-server](https://github.com/matlab/matlab-mcp-server)、[matlab/matlab-agentic-toolkit](https://github.com/matlab/matlab-agentic-toolkit) 与 [matlab/simulink-agentic-toolkit](https://github.com/matlab/simulink-agentic-toolkit)。

---

## 核心功能 / Features

1. **官方 MATLAB MCP 工具（5 个）**：`detect_matlab_toolboxes`、`check_matlab_code`、`evaluate_matlab_code`、`run_matlab_file`、`run_matlab_test_file`。
2. **Simulink 扩展工具（9 个）**：`model_overview`、`model_read`、`model_query_params`、`model_resolve_params`、`model_edit`、`model_read_diagnostics`、`model_check`、`model_scan`、`model_test`。
3. **MathWorks 知识库与常驻规范**：
   - [rules/AGENTS.md](./rules/AGENTS.md)：自动约束 Agent 先探测工具箱、传 `project_path`、导出 PNG 复核图窗/Simulink 模型、优先使用 Simulink 专用工具及遵循 MathWorks 编码规范。
   - [skills/matlab-mcp-setup/SKILL.md](./skills/matlab-mcp-setup/SKILL.md)：内置安装与排错技能（`/matlab-mcp-setup`）。
   - [skills/matlab-mcp/SKILL.md](./skills/matlab-mcp/SKILL.md)：对话内斜杠命令技能（`/matlab-mcp new|auto|existing|open|ui|status`）。
   - 可按需同步的 `matlab-*` / `simulink-*` / `model-based-design-core` 技能组。
4. **交互式 UI 设置面板（`agy-matlab-ui`）**：在 AGY 侧边栏或左侧全局栏直接查看环境状态、调整配置、对 GitHub 镜像测速排序、勾选同步技能组、执行一键安装/修复以及检查更新插件。

---

## 前置要求 / Prerequisites

1. **Node.js >= 20.0.0**（无需安装第三方 npm 包）。
2. **MATLAB**（建议 R2021a 或更高版本；Simulink 扩展工具建议 R2023a+）。
3. **Git**（推荐；用于插件一键更新与拉取 Toolkit；无 Git 时会自动回退为 zipball 下载）。

---

## 快速部署 / Quick Start

### 1. 克隆到 AGY 插件目录

- **Windows (PowerShell)**:
  ```powershell
  git clone https://github.com/DR34M3R-T/agy-matlab-mcp.git "$HOME\.gemini\config\plugins\agy-matlab-mcp"
  ```
- **macOS / Linux**:
  ```bash
  git clone https://github.com/DR34M3R-T/agy-matlab-mcp.git ~/.gemini/config/plugins/agy-matlab-mcp
  ```

> 克隆完成后，Antigravity 会自动发现该插件及其中的 `agy-matlab-ui` 设置面板，**无需手动修改路径**。

### 2. 初始化环境（UI 或 CLI 二选一）

- **方式 A（图形界面，推荐）**：在 AGY 中打开 **「MATLAB MCP 设置」** 面板（见下文），按需勾选「允许 GitHub 镜像下载」并点击 **「一键安装 / 修复」**。
- **方式 B（命令行）**：
  ```bash
  cd ~/.gemini/config/plugins/agy-matlab-mcp   # Windows 进入 $HOME\.gemini\config\plugins\agy-matlab-mcp
  node scripts/setup.mjs --probe-mirrors --mirror
  ```

---

## 设置方法 / Settings Guide

本插件提供 **图形设置界面**、**命令行参数** 与 **配置文件** 三种配置方式，所有配置统一持久化在 `~/.agy-matlab-mcp/config.json`（可通过环境变量 `AGY_MATLAB_MCP_HOME` 修改根目录）。

### 1. 使用图形设置界面（MCP App）

克隆插件后，`mcp_config.json` 会自动启动 `agy-matlab-ui` 服务。你可以通过以下任意方式打开 **「MATLAB MCP 设置」** 面板：
- 点击 AGY **右侧边栏的 `+` 菜单** → 选择 **「MATLAB MCP 设置」**；
- 点击 AGY **左侧导航栏** 中的 **「MATLAB MCP 设置」** 入口（全局视图）；
- 或直接在对话中让 Agent 调用 `open_matlab_settings` 工具。

面板内可配置项与操作：
- **环境状态总览**：实时显示当前探测到的 MATLAB 根目录、MCP Server 二进制版本、`.mltbx` 工具箱、两个 Agentic Toolkits 及已同步技能数量。
- **MATLAB 根目录**：从自动探测列表中选择，或手动填写自定义路径（留空则自动选择最新版本）。
- **会话模式 (`sessionMode`)**：
  - `new`（默认）：插件独立启动并管理一个 MATLAB 会话；
  - `auto`：优先连接已通过 `shareMATLABSession` 共享的桌面会话，不存在时自动新建；
  - `existing`：强制连接已共享的 MATLAB 会话（会自动忽略根路径与显示模式参数）。
- **显示模式 (`displayMode`)**：`desktop`（显示 MATLAB 桌面窗口）或 `nodesktop`（后台无界面运行）。
- **下载与镜像**：开启「允许 GitHub 镜像下载」后，可点击 **「镜像测速并排序」** 自动测试内置镜像速度并按最快优先保存。
- **知识库技能组**：按需勾选要注入到 `skills/` 的 MathWorks 技能组（支持 `默认 6 组` / `全选` / `清空`），点击 **「同步技能库」** 立即生效。
- **一键安装 / 修复**：自动完成二进制下载、`.mltbx` 工具箱安装、Toolkit 拉取、Simulink 路径保存与技能同步。

### 2. 使用命令行或手动编辑配置

- 命令行初始化/覆盖配置：
  ```bash
  node scripts/setup.mjs --matlab-root "D:\Program Files\MatLab R2024a" --session-mode new --display-mode desktop --skill-groups all --mirror
  ```
- 或直接编辑 `~/.agy-matlab-mcp/config.json`（字段参考 [config.example.json](./config.example.json)）。若修改了 `skillGroups`，运行一次 `node scripts/sync-skills.mjs` 即可同步。

---

## 斜杠命令 / Slash Command (`/matlab-mcp`)

在 Antigravity 对话中可直接输入 `/matlab-mcp` 快速切换会话模式、手动打开 MATLAB 或呼出设置面板：

| 命令 | 作用 |
| :--- | :--- |
| `/matlab-mcp new` | 切换为独立受控 MATLAB 会话（`sessionMode = "new"`）并刷新 `agy-matlab` |
| `/matlab-mcp auto` | 切换为优先复用共享会话（`sessionMode = "auto"`），自动以 `-r shareMATLABSession` 打开 MATLAB 桌面并刷新 MCP |
| `/matlab-mcp existing` | 切换为严格连接已有共享会话（`sessionMode = "existing"`）并刷新 MCP |
| `/matlab-mcp open` | 按当前配置模式打开 MATLAB 桌面窗口（`auto`/`existing` 自动附带 `-r shareMATLABSession`） |
| `/matlab-mcp ui` | 直接打开 **「MATLAB MCP 设置」** 图形界面 |
| `/matlab-mcp status` | 查看当前 `sessionMode`、MATLAB 路径、MCP 二进制与工具箱就绪状态 |

> **`new` / `auto` / `existing` 区别**：
> - `new`（默认）：总是新开一个隔离的 MATLAB 进程，零手动操作、最稳定，支持无界面模式（`nodesktop`）。
> - `existing`：只连接你已打开并执行过 `shareMATLABSession` 的 MATLAB 窗口，绝不新建，适合复用现有工作区/Simulink 窗口。
> - `auto`：优先连接已共享的 MATLAB 窗口；若当前没有共享窗口，再自动新建一个。

---

## 插件更新方法 / Updating the Plugin

### 方法 A：在 UI 设置面板中一键更新（推荐）

1. 打开 **「MATLAB MCP 设置」** 面板；
2. 点击顶部 **「检查/更新插件」** 按钮（后台会执行 `git fetch` 检查 `origin` 是否有新提交，若有则自动执行 `git pull --ff-only`）；
3. 更新完成后，如提示代码有变更，在 AGY 的 **MCP Servers** 设置中重启 `agy-matlab` 与 `agy-matlab-ui`（或重启 Antigravity / 开启新对话）即可生效。

### 方法 B：通过命令行更新

1. 进入插件安装目录拉取最新代码：
   ```bash
   cd ~/.gemini/config/plugins/agy-matlab-mcp   # Windows: $HOME\.gemini\config\plugins\agy-matlab-mcp
   git pull --ff-only
   ```
2. （可选）如果你同时希望把本地缓存的 **MathWorks 官方 MATLAB MCP Server** 或 **Agentic Toolkits 知识库** 升级到上游最新版本，再运行一次：
   ```bash
   node scripts/setup.mjs --mirror   # 若直连 GitHub 畅通可省略 --mirror
   ```
3. 重启 MCP Server 或开启新的对话使新版本工具与技能生效。

### 校验与排错命令

```bash
# 健康检查（检测 MATLAB、二进制、工具箱、Toolkit、MCP 配置与 UI 产物）
node scripts/selftest.mjs

# 预览 MCP 启动参数（不启动 MATLAB）
node scripts/launcher.mjs --print-config

# 运行单元测试
node --test test/*.test.mjs
```

---

## 开发者：修改与重新构建设置 UI

普通用户无需执行此步骤。如果你修改了 `ui/src/app.mjs` 或 `ui/src/styles.css`，请重新打包单文件 HTML 后再提交：

```bash
npm install
npm run build:ui
```

---

## 目录结构 / Repository Layout

```text
agy-matlab-mcp/
├── plugin.json                    # AGY 插件清单
├── mcp_config.json                # 开箱即用的 MCP 配置（通过 ${PLUGIN_ROOT} 定位脚本）
├── package.json                   # 包元信息与开发构建脚本
├── config.example.json            # 用户配置模板（持久化于 ~/.agy-matlab-mcp/config.json）
├── docs/tools.md                  # MATLAB & Simulink 14 个 MCP 工具参考
├── rules/AGENTS.md                # 常驻 Agent 规范
├── skills/
│   ├── matlab-mcp/                # 内置 /matlab-mcp 斜杠命令技能
│   └── matlab-mcp-setup/          # 内置安装与排错技能（其余同步技能在 .gitignore 中排除）
├── ui/
│   ├── settings.html              # 预构建的单文件 MCP App UI（提交到仓库，免编译使用）
│   └── src/                       # UI 源码（app.mjs / styles.css）
├── scripts/                       # 下载、探测、安装、同步、MCP 启动器与 UI 设置服务端
└── test/                          # 基于 node:test 的单元测试
```

---

## 相关文档 / Documentation

- [工具参考 / Tool Reference](./docs/tools.md)
- [配置模板 / Config Example](./config.example.json)
- [MCP 配置模板 / MCP Config Example](./mcp_config.example.json)
