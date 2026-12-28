# ADR 0002: Desktop wrapper for Steam: Electron

- Status: Accepted 15.12.2026 (Pasha, audit round 2); confirmed in spec v9 §16 and §17.
- Spec: §16 (client row), D89, D217.

## Context
The Steam build is the same web build in a native shell. Candidates: Electron and Tauri.

## Decision
Electron.

## Why
- Bundles Chromium, so the PixiJS/WebGL board and the DOM "Plan" layer render the same as in the tested web build; Tauri uses the OS webview (WebKitGTK on Linux/Steam Deck, WebView2 on Windows), which adds a second rendering target to test.
- Steamworks integration from Node is mature and predictable for Electron.
- Bigger download and memory than Tauri; acceptable for a Steam game.

## Consequences
- Electron with `contextIsolation` and `sandbox`; tokens in `safeStorage` (D89).
- Electron work starts after the web release (D217); no `apps/desktop` package until then.
  Amended 28.12.2026 by [0010](0010-app-shells-open-the-live-site.md): `apps/desktop` holds a trial build before that.
