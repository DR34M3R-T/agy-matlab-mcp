---
name: matlab-mcp
description: >-
  Control MATLAB MCP session modes and launch/refresh MATLAB from chat via the
  /matlab-mcp slash command (supports: new, auto, existing, open, ui, status).
  Use when the user invokes /matlab-mcp or asks to switch MATLAB session mode,
  open a shared MATLAB desktop, or check MATLAB MCP connection status.
---

# `/matlab-mcp` Session Control

Handle `/matlab-mcp <subcommand>` requests from the user. Run all scripts from
the `agy-matlab-mcp` plugin directory (typically
`~/.gemini/config/plugins/agy-matlab-mcp` or the active plugin root).

## Subcommands

### 1. `/matlab-mcp new`
Switch to an isolated, plugin-managed MATLAB session:
1. Run `node scripts/session-ctl.mjs set-mode new`.
2. Refresh the `agy-matlab` MCP server so the new launch arguments take effect:
   ```bash
   curl -sf -H "Content-Type: application/json" \
     -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
     -d '{"serverName": "agy-matlab-mcp_agy-matlab"}' \
     "http://${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}/exa.language_server_pb.LanguageServerService/RefreshMcpServers"
   ```
   (On Windows PowerShell, use `Invoke-RestMethod` with the same URL, headers, and JSON body. If the RPC is unreachable, tell the user to click refresh on `agy-matlab` in **MCP Servers**.)

### 2. `/matlab-mcp auto`
Prefer an existing shared MATLAB desktop session, falling back to a new one:
1. Run `node scripts/session-ctl.mjs set-mode auto`.
2. Run `node scripts/session-ctl.mjs open --mode auto` to launch MATLAB with `-r shareMATLABSession` (so the opened window is shared with the MCP server).
3. Refresh `agy-matlab-mcp_agy-matlab` via `RefreshMcpServers` (same as above).

### 3. `/matlab-mcp existing`
Attach strictly to a user-opened shared MATLAB desktop session:
1. Run `node scripts/session-ctl.mjs set-mode existing`.
2. Refresh `agy-matlab-mcp_agy-matlab` via `RefreshMcpServers`.
3. Remind the user: if no MATLAB window is currently sharing a session, run `shareMATLABSession` in MATLAB's Command Window (or run `/matlab-mcp open` first).

### 4. `/matlab-mcp open`
Launch a MATLAB desktop window using the currently configured `sessionMode`
(`-r shareMATLABSession` is automatically passed for `auto` and `existing`):
1. Run `node scripts/session-ctl.mjs open`.

### 5. `/matlab-mcp ui`
Open the interactive **MATLAB MCP 设置** panel:
1. Call the `open_matlab_settings` MCP tool on `agy-matlab-ui`.

### 6. `/matlab-mcp status` (or `/matlab-mcp` with no arguments)
1. Run `node scripts/session-ctl.mjs status` and `node scripts/selftest.mjs`.
2. Summarize the active `sessionMode`, `displayMode`, detected `matlabRoot`, MCP server readiness, and synced skills count.
