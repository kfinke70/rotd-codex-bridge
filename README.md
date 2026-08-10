# ROTD Codex Bridge

Local-only Foundry VTT bridge module for Kevin's Rise of the Drow campaign automation.

This module polls a local helper server from an active GM browser session and runs trusted jobs. Treat it as equivalent to GM macro execution.

## Files

```text
module.json
scripts/
  bridge.js
package-module.ps1
```

## Build Release Assets

For the simple GitHub raw-file flow, use the repo `dist` folder as the base URL:

```powershell
.\package-module.ps1 -BaseUrl "https://raw.githubusercontent.com/kfinke70/rotd-codex-bridge/main/dist"
```

Commit these generated files from `dist/`:

```text
module.json
rotd-codex-bridge-0.1.0-forge-upload.zip
```

Use this Forge manifest URL:

```text
https://raw.githubusercontent.com/kfinke70/rotd-codex-bridge/main/dist/module.json
```

## Local Helper

The helper server lives in the private campaign workspace for now:

```text
Foundry Macros\bridge\foundry-bridge-server.py
```

Keep the helper bound to `127.0.0.1` and use a shared token.
