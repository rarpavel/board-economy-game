# ADR 0010: Trial app shells open the live site

- Status: Accepted 28.12.2026 for trial builds; Windows added the same day. A store release needs its own decision (see «Before a store»).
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
- Google refuses OAuth in embedded views, so a shell from 1.1 on runs it in the system browser
  (docs/specs/109-app-google-sign-in.md, З531). A page that starts a flow by link would let one player link their guest
  to another person's Google account, so the way back from Google changes nothing by itself: it opens the app
  (`com.ralevio.rollisle://signin`) with a one-use code, and the server links or signs in only for the session that
  began. Another app that takes the address gets a code it cannot use.
- Shell 1.0 has no way back, so it shows no Google button and keeps the line about the session code (texts §4.220, З515).
- No payment in the shells: the purchase card sends the player to a browser, as in a messenger's browser.
- No push in the shells: Electron has no web push and shows no notice of a service worker, Android needs a Firebase
  project. The desktop shell shows the page's own «Твій хід» while its window is minimized (З680): it grants
  `notifications`, and a window opened under the name `rollisle-front` brings the game back.
- Android opens invite links in the app because `/.well-known/assetlinks.json` names the trial certificate.

- Windows uses the same `apps/desktop` shell. electron-builder makes its installer (NSIS): one file to send, where a zip
  would be started from inside the archive and fail, and it registers and removes the sign-in address. It installs for one
  user, without administrator rights. The Mac build stays with `package.mjs`. Neither is signed with a paid certificate.

## Google Play (28.12.2026, З850)
The Google Play build is the same shell on the live site: the build type `store`, delivered as an AAB. It adds
`RollisleStore/1` to the user agent, and the game lists nothing for sale there, because Google allows digital goods only
through its own billing. The choice is made by the page, not by a second client, so the APK sent as a file and the browser
stay as they are.

## Before a store
Bundled client or not (App Store guideline 4.2), tokens in Keychain/Keystore/safeStorage (D89), native push, Play App Signing (its certificate goes into `assetlinks.json`).
