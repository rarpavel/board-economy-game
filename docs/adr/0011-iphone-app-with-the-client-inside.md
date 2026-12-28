# ADR 0011: The iPhone app carries the client inside it

- Status: Accepted 28.12.2026. Built and played in the simulator only: there is no Apple Developer account yet, and nothing was submitted.
- Spec: §16 (client row), D89, D217, §25 З860; ADR 0001 (Capacitor for mobile). Differs from ADR 0010, which stays for Android, Mac and Windows trial builds.

## Context
The other shells open the live site. On the App Store such an app is likely to be refused: guideline 2.5.2 wants an app
to be self-contained in its bundle, and 4.2 wants it to «elevate it beyond a repackaged website». A review takes days,
while the server is deployed several times a day, so an app in the store is always older than the server.

## Decision
1. **The client lies inside the app.** `apps/ios` (Capacitor 9) carries `packages/client/dist-app`, built by
   `pnpm --filter @rollisle/client build:app` with the skin packs beside it. The page lives at `capacitor://localhost`
   and talks to `https://play.rollisle.com/game` with the guest's bearer token. The packs are signed with a key made at
   build time and forgotten; the app's own signature covers them.
2. **An old app and a new server.** Ordinary deploys do not concern the app: the server refuses a client (426) only
   when `PROTOCOL_VERSION` differs, and the HTTP API only grows. When the app is refused, it opens the site's current
   client in the same window, and the shell carries both storages over, so it is the same player and seat. The next
   start uses the client inside again. The new version of the app then goes through review without locking anybody out.
3. **What the phone adds** (`Shell.swift`, `shell.js`):
   - haptics for `navigator.vibrate`, which WebKit does not have, on an iPhone only; the «Вібрація» switch in Settings
     then shows by itself;
   - the screen stays on during a match on every supported iOS;
   - the guest is kept outside the web view as well, because iOS may clear its data and a guest has no other way back;
   - links: `com.ralevio.rollisle://open/r/CODE` now, and the site's own links once the site can name the app.
4. **First version: guest and our own email code, no sales.** The user agent says `RollisleApp/1.0`, which hides Google
   and Discord (З515), and `RollisleStore/1`, which hides what is sold.

## Why
- 4.8 asks for an equivalent login (one that limits data to name and email, can hide the email, and does not track for
  ads) only when an app uses a third-party login. An app that uses only its own sign-in is exempt, so the first version
  needs no Sign in with Apple. It becomes necessary the day Google is shown in the app.
- Opening the site's client is within the Developer Program License 3.3.1 B: interpreted code may be downloaded if it
  does not change the primary purpose of the app, bypass its security or make a store. It happens only after a protocol
  change, and it is the same game.
- Rejected: refusing old apps with «update», since the update may still be in review; keeping servers of old protocols
  running, since a server serves one protocol and its matches end within hours; hot updates of the bundle on every
  deploy, since that is the website again, with one more thing to break.
- Rejected: the token in the Keychain (D89). The page needs it in localStorage anyway, on the same device and in the
  same sandbox, so a second copy in the Keychain would protect nothing. Worth doing together with a native client.

## Consequences
- The server names `capacitor://localhost` as an allowed origin (CORS, Better Auth). Any app can claim that origin in
  its own web view, but it gets no cookies there, so it can do only what a person holding a token can.
- A bug fixed on the site reaches the app only with its next version.
- A breaking change of the HTTP API needs a `PROTOCOL_VERSION` bump, or old apps stay on a broken client.
- The app needs a network to play. A match with bots without a network would be the strongest answer to 4.2; the rules
  and the bots are already pure TypeScript, but the room is not. It is a separate piece of work.

## With an account
See docs/ops/ios.md: signing, links of the site, notifications, and Sign in with Apple if Google comes.
