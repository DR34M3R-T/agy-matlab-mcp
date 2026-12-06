# agy-matlab-mcp

面向 **Antigravity (AGY)** 的 MATLAB 与 Simulink 插件：通过 MathWorks 官方 [MATLAB MCP Server](https://github.com/matlab/matlab-mcp-server) 桥接本地 MATLAB/Simulink 环境，并同步注入 [MATLAB Agentic Toolkit](https://github.com/matlab/matlab-agentic-toolkit) 与 [Simulink Agentic Toolkit](https://github.com/matlab/simulink-agentic-toolkit) 专业知识库（Skills）。

> **零外部依赖**：全部脚本基于纯 Node.js ESM（Node >= 20）编写，无需 `npm install` 或 `pnpm install`，克隆到任何设备即可直接配置运行。

---

## 灵感来源与致谢 / Inspiration & Credits

本项目移植并改编自 [MCviseron/dsh-matlab-mcp](https://github.com/MCviseron/dsh-matlab-mcp)（DeepSeek Harness 端的 MATLAB/Simulink 桥接插件）。在保留其核心设计理念与工作流经验的基础上，针对 **Antigravity 插件体系** 做了彻底的原生化重构：

| 维度 | 原版 `dsh-matlab-mcp` (DSH) | 本项目 `agy-matlab-mcp` (AGY) |
| :--- | :--- | :--- |
| **插件形态** | Cordis/DSH 运行时插件 + React 设置卡片 | AGY 声明式插件包（`plugin.json` + `rules/` + `skills/` + `mcp_config.json`） |
| **依赖体积** | 需要 TypeScript 构建及 `@deepseek-ai/*` 依赖 | **零第三方 npm 依赖**，纯 Node.js ESM 开箱即用 |
| **技能注入** | 通过 DSH `SkillProvider` 运行时动态注册 | `sync-skills.mjs` 按组同步到 `skills/`，由 `.synced-skills.json` 精准追踪 |
| **MCP 挂载** | 通过 `@deepseek-ai/dsh-mcp-client` 托管 | 生成 `mcp_config.json` 调用 `scripts/launcher.mjs` 启动官方二进制 |

同时致谢 MathWorks 官方开源项目：[matlab/matlab-mcp-server](https://github.com/matlab/matlab-mcp-server)、[matlab/matlab-agentic-toolkit](https://github.com/matlab/matlab-agentic-toolkit) 与 [matlab/simulink-agentic-toolkit](https://github.com/matlab/simulink-agentic-toolkit)。

---

## 核心功能 / Features

### 1. 官方 MATLAB MCP 工具（5 个）
通过 MCP 服务器 `agy-matlab` 暴露给 Antigravity 会话：
- `detect_matlab_toolboxes`：探测本机 MATLAB 版本及已安装的工具箱/产品。
- `check_matlab_code`：对 `.m` 文件做静态代码分析（不执行脚本）。
- `evaluate_matlab_code`：在指定 `project_path` 下执行 MATLAB 代码片段并返回输出。
- `run_matlab_file`：运行 `.m` 脚本文件。
- `run_matlab_test_file`：运行 `matlab.unittest` 单元测试文件。

### 2. Simulink 扩展工具（9 个）
由 `launcher.mjs` 自动挂载 `simulink-agentic-toolkit/tools/tools.json`，支持对 `.slx` / `.mdl` 与 Stateflow 模型进行结构化读写与验证：
- `model_overview` / `model_read`：查看子系统层级、端口接口、块拓扑与数学表达式。
- `model_query_params` / `model_resolve_params`：查询块/信号/配置参数并解析工作区变量引用。
- `model_edit`：在指定作用域内添加/删除模块、连线、修改参数。
- `model_check` / `model_read_diagnostics`：检查悬空端口/信号线与最近一次编译诊断信息。
- `model_scan`：对 `.slx` 磁盘文件执行毫秒级正则搜索。
- `model_test`：基于 Gherkin `.feature` 规格执行模型行为测试。

### 3. MathWorks 知识库（Skills）与常驻规范（Rules）
- **常驻规则（[rules/AGENTS.md](./rules/AGENTS.md)）**：自动约束 Agent 先探测工具箱、传 `project_path`、导出 PNG 复核图窗/Simulink 模型、优先使用 Simulink 专用工具及遵循 MathWorks 编码规范。
- **内置设置技能（[skills/matlab-mcp-setup/SKILL.md](./skills/matlab-mcp-setup/SKILL.md)）**：教导 Agent 在环境缺失或异常时自主诊断与修复。
- **可同步知识库（`skills/`）**：默认同步 `matlab-core`、`matlab-programming`、`matlab-software-development`、`matlab-data-import-and-analysis`、`model-based-design-core`、`simulink-simulation` 六大技能组（支持 `--skill-groups all` 全量同步）。

### 4. 一键部署、镜像测速与离线支持
- **跨平台自动探测**：自动发现 Windows（含 `C:\Program Files\MATLAB`、`D:\Program Files\MatLab R2024a` 等大小写混合路径）、macOS 与 Linux 上的最新 MATLAB 安装。
- **原子下载与校验**：使用 `.partial` 暂存写入 + PE(`MZ`)/ZIP(`PK`) 魔数校验，避免损坏已安装二进制。
- **镜像测速与离线包**：支持 `--probe-mirrors --mirror` 对内置 GitHub 镜像测速并按最快优先回退，也支持 `--local-dir` 离线部署。

---

## 前置要求 / Prerequisites

1. **Node.js >= 20.0.0**（无需安装第三方 npm 包）。
2. **MATLAB**（建议 R2021a 或更高版本；Simulink 扩展工具建议 R2023a+）。
3. **Git**（可选；若系统无 Git，安装脚本会自动回退为 zipball 下载并用系统 `tar` 解压）。

---

## 多设备快速部署 / Quick Start

### 1. 克隆到 AGY 插件目录

- **Windows (PowerShell)**:
  ```powershell
  git clone https://github.com/DR34M3R-T/agy-matlab-mcp.git "$HOME\.gemini\config\plugins\agy-matlab-mcp"
  cd "$HOME\.gemini\config\plugins\agy-matlab-mcp"
  ```
- **macOS / Linux**:
  ```bash
  git clone https://github.com/DR34M3R-T/agy-matlab-mcp.git ~/.gemini/config/plugins/agy-matlab-mcp
  cd ~/.gemini/config/plugins/agy-matlab-mcp
  ```

> 若先克隆到了其他目录，也可执行 `node scripts/install-plugin.mjs` 将其安装到 `~/.gemini/config/plugins/agy-matlab-mcp`。

### 2. 运行一键安装

```bash
# 直连 GitHub
node scripts/setup.mjs

# 若直连 GitHub 较慢或受限，开启镜像测速与回退：
node scripts/setup.mjs --probe-mirrors --mirror
```

常用参数：
- `--matlab-root "<path>"`：手动指定 MATLAB 安装根目录
- `--skill-groups all` / `--skill-groups matlab-core,simulink-simulation` / `--skill-groups none`：自定义同步的 MathWorks 技能组
- `--session-mode <new|auto|existing>`：会话模式（默认 `new`；`auto`/`existing` 可连接已执行 `shareMATLABSession` 的桌面会话）
- `--display-mode <desktop|nodesktop>`：是否显示 MATLAB 桌面（默认 `desktop`）
- `--local-dir "<path>"`：离线本地资产目录（不走公网）
- `--skip-matlab`：跳过 `matlab -batch` 工具箱安装与路径保存

### 3. 验证与生效

```bash
# 环境健康检查
node scripts/selftest.mjs

# 查看 MCP 启动参数（不启动 MATLAB）
node scripts/launcher.mjs --print-config

# 运行单元测试
node --test test/*.test.mjs
```

完成后，在 Antigravity 中开启新对话即可使用 `agy-matlab` MCP 工具与 MathWorks 技能库。

---

## 目录结构 / Repository Layout

```text
agy-matlab-mcp/
├── plugin.json                    # AGY 插件清单
├── package.json                   # 包元信息与快捷脚本（零外部依赖）
├── config.example.json            # 用户配置模板（持久化于 ~/.agy-matlab-mcp/config.json）
├── mcp_config.example.json        # MCP 配置模板（setup.mjs 会生成本机 mcp_config.json）
├── docs/tools.md                  # MATLAB & Simulink 14 个 MCP 工具参考
├── rules/AGENTS.md                # 常驻 Agent 规范
├── skills/matlab-mcp-setup/       # 内置安装与排错技能（其余同步技能在 .gitignore 中排除）
├── scripts/                       # 跨平台下载、探测、安装、同步与 MCP 启动器
└── test/                          # 基于 node:test 的单元测试
```

---

## 配置文件 / Configuration

用户配置保存在 `~/.agy-matlab-mcp/config.json`（可通过环境变量 `AGY_MATLAB_MCP_HOME` 自定义路径），完整字段参考 [config.example.json](./config.example.json)。

修改 `skillGroups` 后只需重新运行：
```bash
node scripts/sync-skills.mjs
```

---

## 相关文档 / Documentation

- [工具参考 / Tool Reference](./docs/tools.md)
- [配置模板 / Config Example](./config.example.json)
- [MCP 配置模板 / MCP Config Example](./mcp_config.example.json)
