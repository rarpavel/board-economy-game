# ADR 0010: Trial app shells open the live site

- Status: Accepted 28.12.2026 for trial builds. A store release needs its own decision (see «Before a store»).
- Spec: §16 (client row), D89, D217; ADR 0001 (Capacitor for mobile), ADR 0002 (Electron for desktop).

## Context
The game is a web game at play.rollisle.com. We want builds that can be installed on an Android phone and a Mac to try
the game as an app, before the web release and without store accounts. D217 puts TestFlight and Steam after the web
release; that stays.

## Decision
- `apps/mobile` (Capacitor) and `apps/desktop` (Electron) load `https://play.rollisle.com` itself; no copy of the client
  is inside the app.
- The shells mark themselves with `RollisleApp/<version>` in the user agent (`packages/client/src/app/nativeApp.ts`).
- `apps/` is a pnpm workspace of its own, so the game's install, lockfile and CI do not change.

## Why
- The page keeps its origin: the guest's session, the return by cookie (З330), CORS and invite links work as in a
  browser, with no change on the server.
- The app always has the client that fits the server. A copy inside the app would fall behind at the first
  `PROTOCOL_VERSION` change, and a trial build has no store to update it.

## Consequences
- The app needs a network. The game needs one anyway; without it the shell shows its own page with «Retry».
- Google refuses OAuth in embedded views, so the shells offer the email code and the session code. Doing it through the
  system browser needs a server change (a page that starts a flow by link would let one player link their guest to
  another person's Google account), so it is not part of the trial. An account linked by Google alone has no email code: it comes in with the session
  code from a browser, and is deleted in a browser; the sign-in form says so (texts §4.220, З515).
- No payment in the shells: the purchase card sends the player to a browser, as in a messenger's browser.
- No push in the shells.
- Android opens invite links in the app because `/.well-known/assetlinks.json` names the trial certificate.

## Before a store
Bundled client or not (App Store guideline 4.2), tokens in Keychain/Keystore/safeStorage (D89), system-browser sign-in,
native push, Play App Signing (its certificate goes into `assetlinks.json`).
