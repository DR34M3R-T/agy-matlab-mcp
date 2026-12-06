# MATLAB & Simulink MCP (agy-matlab-mcp)

本机已启用 `agy-matlab-mcp` 插件（Antigravity ↔ MathWorks 官方 MATLAB MCP Server）。它通过 MCP 服务器 **`agy-matlab`** 将 MATLAB 与 Simulink 能力暴露给当前会话。

## 可用工具

- **内置工具（5 个）**：
  - `detect_matlab_toolboxes`：列出本机已安装的 MATLAB 版本与产品/工具箱。
  - `check_matlab_code`：对 `.m` 文件做静态代码分析（不执行）。
  - `evaluate_matlab_code`：执行一段 MATLAB 代码（需传 `code` 与 `project_path`）。
  - `run_matlab_file`：执行 `.m` 脚本文件。
  - `run_matlab_test_file`：执行 `matlab.unittest` 单元测试文件。
- **Simulink 扩展工具（9 个，需启用 Simulink 工具包路径）**：
  - `model_overview`、`model_read`、`model_query_params`、`model_resolve_params`、`model_edit`、`model_read_diagnostics`、`model_check`、`model_scan`、`model_test`。

## 核心工作流与铁律

1. **自主执行与环境修复**：
   默认由你自主完成全部 MATLAB/Simulink 操作，不要让用户手动打开 MATLAB 或手动敲命令。如果 `agy-matlab` 工具不可用或报未配置/缺失二进制，请先加载 `matlab-mcp-setup` 技能，或在插件目录执行 `node scripts/setup.mjs`（若直连 GitHub 失败则加 `--mirror`）完成配置与诊断。

2. **先探测再动手**：
   不确定本机安装了哪些工具箱时，先调用 `detect_matlab_toolboxes`。只有确认已安装对应产品（如 Simulink、Simulink Test、Control System Toolbox、Deep Learning Toolbox 等）才使用相关函数，否则给出替代方案或提示安装。

3. **时间预期与长任务处理**：
   MATLAB 冷启动通常需要 20–45 秒（首次调用最慢），Simulink 编译与仿真可能需要数分钟。耗时较长的仿真不要依赖拉高单次工具超时，应将仿真写成 `.m` 脚本并配合日志输出，使用 `run_matlab_file` 执行或拆分步骤检查结果文件。

4. **始终指定 `project_path`**：
   调用 `evaluate_matlab_code` 时务必传入当前工作区的 `project_path` 绝对路径，使 MATLAB 将其设为当前文件夹；生成的 `.mat`、`.csv`、`.png`、`.slx` 等产物也会落在该目录，便于后续读取与检查。

5. **图形与模型可视化复核**：
   MATLAB 图窗不会自动出现在对话中。需要查看绘图结果时，必须在代码中显式导出图片，例如：
   - `exportgraphics(gcf, "out.png", Resolution=150)` 或 `saveas(gcf, "out.png")`
   - Simulink 模型截图：`print("-s<model>", "-dpng", "model.png")`
   然后用 `read_file` 读取导出的 `.png` 文件进行视觉复核。

6. **Simulink 专用工具优先**：
   处理 `.slx`/`.mdl` 模型时优先使用专用工具，不要凭记忆猜测块路径或参数名：
   `model_overview` → `model_read` → `model_query_params` / `model_resolve_params` → `model_edit` → `model_check` / `model_read_diagnostics` → `model_test`（或脚本 `sim()`）。

7. **MATLAB 代码质量与知识库技能**：
   - 修改代码前先用 `check_matlab_code` 做静态检查。
   - 遵循 MathWorks 编码规范：使用 `arguments` 块校验参数、优先 `table`/`timetable` 与向量化写法、避免 `eval` 与全局变量。
   - 需要深入专业工作流时，按需加载已同步的 MathWorks 技能（如 `matlab-debug-code`、`matlab-review-code`、`matlab-write-tests`、`matlab-create-live-script`、`matlab-read-documentation`、`simulink-*`、`model-based-design-core` 等）。遇到报错优先加载 `matlab-debug-code`，写测试优先 `matlab-write-tests`，评审优先 `matlab-review-code`。

8. **会话模式说明**：
   - 默认 `sessionMode` 为 `new`（MCP 服务器独立启动受控 MATLAB 会话，零手动干预）。
   - 若用户配置了 `auto` 或 `existing`，则可连接已运行并执行过 `shareMATLABSession` 的共享 MATLAB 桌面会话。
   - 用户在对话中输入 `/matlab-mcp`（如 `/matlab-mcp new`、`/matlab-mcp auto`、`/matlab-mcp existing`、`/matlab-mcp open`、`/matlab-mcp ui`、`/matlab-mcp status`）时，加载 `matlab-mcp` 技能执行对应切换与启动操作。
