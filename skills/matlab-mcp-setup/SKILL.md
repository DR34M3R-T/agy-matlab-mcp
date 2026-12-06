---
name: matlab-mcp-setup
description: >-
  Provision, repair, configure, or diagnose the agy-matlab-mcp plugin (MathWorks
  MATLAB MCP Server binary, MATLABMCPServerToolbox.mltbx, MathWorks Agentic
  Toolkits, synced skills, and mcp_config.json). Use this skill when agy-matlab
  MCP tools are missing or failing, or when the user asks to set up, update,
  configure mirrors, change session/display mode, or sync MATLAB/Simulink skills.
---

# MATLAB MCP Setup & Diagnostics

Use this runbook to provision, configure, or troubleshoot `agy-matlab-mcp`.

All commands below assume you are running inside the `agy-matlab-mcp` plugin
directory (either the cloned repository or `~/.gemini/config/plugins/agy-matlab-mcp`).

## 1. Diagnose Current State

Run the built-in self-test first:

```bash
node scripts/selftest.mjs
```

Pass `--json` for machine-readable output. It reports:
- Detected MATLAB installations (e.g. `C:\Program Files\MATLAB\R2025b`, `D:\Program Files\MatLab R2024a`)
- Official `matlab-mcp-server` binary status and `--version`
- `MATLABMCPServerToolbox.mltbx` status
- `matlab-agentic-toolkit` & `simulink-agentic-toolkit` checkout status
- Simulink `tools/tools.json` presence
- Synced toolkit skills count
- `mcp_config.json` validity

## 2. One-Click Provisioning (`setup.mjs`)

Run setup to download the official MathWorks MCP Server binary, `.mltbx`
toolbox, and both Agentic Toolkits, register them with MATLAB, sync skills into
`skills/`, and generate `mcp_config.json`:

```bash
node scripts/setup.mjs
```

### Common Flags

- **Use GitHub mirrors** (recommended if direct GitHub download is slow/blocked):
  ```bash
  node scripts/setup.mjs --mirror
  ```
- **Benchmark mirrors and sort fastest-first**:
  ```bash
  node scripts/setup.mjs --probe-mirrors --mirror
  ```
- **Offline / local asset directory** (no network calls for artifacts present in `<dir>`):
  ```bash
  node scripts/setup.mjs --local-dir /path/to/assets
  ```
- **Specify MATLAB installation root explicitly**:
  ```bash
  node scripts/setup.mjs --matlab-root "D:\Program Files\MatLab R2024a"
  ```
- **Select skill groups** (comma-separated, `all`, or `none`):
  ```bash
  node scripts/setup.mjs --skill-groups all
  ```
- **Skip MATLAB-side `matlab -batch` steps** (if MATLAB is not installed yet or you only want skills/binary):
  ```bash
  node scripts/setup.mjs --skip-matlab
  ```
- **Configure session/display mode**:
  ```bash
  node scripts/setup.mjs --session-mode auto --display-mode desktop
  ```

## 3. Configuration File (`~/.agy-matlab-mcp/config.json`)

User settings persist in `~/.agy-matlab-mcp/config.json` (or `$AGY_MATLAB_MCP_HOME/config.json`).
See `config.example.json` in the plugin root for all supported keys:
- `matlabRoot`: Explicit MATLAB root path (leave `""` for auto-detect newest release).
- `sessionMode`: `"new"` (default, isolated), `"auto"`, or `"existing"`.
- `displayMode`: `"desktop"` (default) or `"nodesktop"`.
- `enableSimulinkTools`: `true` (default) passes `--extension-file=.../simulink-agentic-toolkit/tools/tools.json`.
- `allowMirrorDownload`: `false` by default; `true` enables mirror fallback.
- `skillGroups`: Array of toolkit skill groups to sync into `skills/`.

After editing `config.json` (especially `skillGroups`), re-run:
```bash
node scripts/sync-skills.mjs
```

## 4. Verify MCP Launcher Without Starting MATLAB

```bash
node scripts/launcher.mjs --print-config
```

This prints the exact `{ binary, args, cwd, env }` JSON that `mcp_config.json`
launches, without starting a MATLAB process.

## 5. Troubleshooting

- **Windows Antivirus Quarantine**: If `matlab-mcp-server-windows-x64.exe` fails to run right after download, add `~/.agy-matlab-mcp/bin/` to Windows Defender / antivirus exclusions and re-run `node scripts/setup.mjs`.
- **Direct GitHub Download Fails**: Re-run with `--mirror` or `--probe-mirrors --mirror`.
- **`existing` Session Mode Error**: In MATLAB, run `shareMATLABSession` first. Note that `--matlab-root`, `--matlab-display-mode`, and `--initial-working-folder` are automatically omitted in `existing` mode.
- **Changes Not Reflected in AGY**: After `setup.mjs` generates `mcp_config.json` or updates `skills/`, start a new conversation or reload the plugin in AGY Customizations.
