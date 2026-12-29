# 120 · Web push

Issue #120 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
Players who agree get web push about friends (room invite, rematch) and the weekly league summary — asked only after their first match with friends, never more than once a day, never in quiet hours — plus a local «Твій хід» notice while the match tab is hidden. iOS web gets push only as an installed PWA.

## Context
- Spec §12 «Друзі» (permission after the first match with friends), §16 «Експлуатація» (web push in MVP; FCM and APNs with mobile), D77 (push only about friends and the weekly summary, at most once a day), D168 (web push only for an installed PWA on iOS), D191 (13–17: push only by consent — #121).
- meta-game.md §7 (friends: invites, rematch; weekly league summary; ≤1 a day; quiet hours 22:00–09:00 local), UX v2 §4.1 «Дозвіл на push» (own card «Сказати, коли друг кличе грати?» with «Так» / «Не зараз», system prompt only after «Так»; iOS web without PWA → «Додати на початковий екран» with 2 steps), §4.4 «Сповіщення» («Твій хід», друзі, тижневий підсумок), UX v2.1 (iOS web «Твій хід» only with PWA; say it in the iPhone onboarding), missing-screens D9, D10; texts-v1 §10 `push_permission { result }`, `app_open.entry = push`.
- iOS spike #11 (Wake Lock, PWA push, in-app browsers) waits for devices (#7); its ADR result is an input, not a blocker.
- Specs: #110 (invites, inbox), #93 (rematch), #115 (weekly summary), #109 (time zone, locale), #118 (texts by `users.locale`), #121 (minor policy).

## Decisions
1. **Stack** (прийнято за дорученням Pasha): standard Web Push with VAPID. Server sends with the `web-push` npm package (new dependency in `@rollisle/server`, extra care: MIT, widely used; check its current API with Context7 and pin it); VAPID keys generated once with its CLI and kept as secrets `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (no account or money needed). The client registers a service worker (`sw.js`, also the PWA worker) and a web app manifest so iOS can install the PWA.
2. **Storage** (DB, extra care): `push_subscriptions(id, user_id fk cascade, endpoint text unique, p256dh, auth, user_agent, created_at, last_ok_at, failures smallint)`; `push_prefs(user_id pk, friends bool, weekly bool, your_turn bool)` (defaults true after permission); `push_log(user_id, kind, sent_at)`. A 404/410 from the push service deletes the subscription; 5 consecutive failures too.
3. **Asking** (UX v2 §4.1): after the results screen of the user's first finished match with a mutual friend (and only if `Notification.permission === 'default'` and push is supported), show the own card; «Так» → system prompt → subscribe; «Не зараз» → ask again only from Settings. On iOS Safari without standalone mode, the card shows «Додати на початковий екран» (2 steps) instead. Analytics `push_permission { granted | denied | dismissed }`.
4. **What is sent** (D77, meta-game §7): (a) friend room invite (#110) — urgent, (b) rematch offer from a friend after a match they left (#93) — urgent, (c) weekly league summary (#115) — Monday after 09:00 local. Nothing else; no re-engagement pushes.
5. **Limits**: at most 1 push per user per local day across kinds (D77); quiet hours 22:00–09:00 local (#109 zone): urgent kinds inside quiet hours are dropped (the inbox still shows them), the weekly summary waits until 09:00. When the day's push was used, urgent items go to the inbox only. Payload text from texts-v1 in `users.locale` (#118), with the friend's nick and no other personal data; click opens the right route (`/r/{code}`, inbox, league).
6. **«Твій хід»** (UX v2 §4.4): not a server push — the match page shows a local notification through the service worker when `document.visibilityState === 'hidden'` and it becomes the player's turn, if permission is granted and the setting is on; not counted in the daily limit. On iOS only in the installed PWA (D168, UX v2.1).
7. **Minors**: the asking card is not shown automatically when `minor_until` is in the future; minors can enable push in Settings (#121 policy helper).
8. **Settings → Сповіщення**: three switches (Твій хід, Друзі, Тижневий підсумок) + «Вимкнути все» (unsubscribe); visible when push is supported.

## Acceptance criteria
- [ ] Subscription API with Zod validation; endpoint unique; 410 from a mocked push service deletes it.
- [ ] Ask card appears only after the first finished match with a mutual friend, only once, not for minors; «Не зараз» never re-asks automatically.
- [ ] Sending: one push per local day; quiet hours drop urgent and delay the weekly summary to 09:00 (fake clock, two time zones); payload in the user's locale; no push of other kinds exists (test enumerates kinds).
- [ ] «Твій хід» local notice only when hidden and permitted (Playwright with a granted permission context).
- [ ] Service worker and manifest: Lighthouse-style check that the app is installable (manifest fields, icons, `start_url`, `display: standalone`).
- [ ] Secrets only from env; `.env.example` lists names.

## Must not change
- Engine, room rules; inbox behaviour of #110 (push only mirrors it).

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- iOS PWA push behaviour can only be confirmed on a device (#11/#7); the web code follows the standard and the spike result may add a constraint.

## Depends on
#110.

## Implementation notes (server part 1)
- Dependency: `web-push` 3.6.7 (pinned; the 4.0 major came out in November 2026 and has no matching `@types` yet) and `@types/web-push` 3.6.4. Its licence is MPL-2.0, not MIT as decision 1 said. The library is used unmodified on the server only, so the MPL's file-level copyleft asks nothing of our code; noted for the lawyer's licence list (#123).
- Payload carries no text: `{ kind, nick, url }` (changes decision 5, прийнято за дорученням Pasha: `users.locale` of #118 does not exist yet, and texts stay in one place, the client's texts-v1). The service worker words it in the app's language on that device. Urgent pushes live 1 h at the push service, the weekly summary 24 h. texts-v1 has `invite.og.title` for a friend's invite only; the rematch and weekly-summary notification texts are not written yet (client part).
- Only endpoints of the browsers' push services are accepted (FCM, Mozilla, Windows, Apple; https, no port), so the server never posts to an arbitrary URL.
- The day's push is claimed in a transaction that locks the user's `push_prefs` row before sending; a send that no browser accepts gives the day back.
- Without `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (secrets on the server, generated once with `npx web-push generate-vapid-keys`) the push routes answer 404.
- Part 2: the friend room invite push is sent from #110 decision 7 (its PR). The Monday summary is `push/weekly.ts` (#115 notes).
- `rematch` push (decision taken on Pasha's behalf, replacing decision 4b, which had no event to send it): when a «Реванш разом» rematch room is ready, each guest not on the page gets `{kind:'rematch', nick: inviter (null for 13–17), url:'/c/{inviteId}'}`. «Not on the page» means no status poll in the last 10 s. Opening the link polls again and joins. A guest who is polling joins without a push.
- `GET|PUT /api/push/prefs` add `minor: true` for 13–17 (`isMinor`, D191) so the client hides the push offer card after a session moves to another device; for adults the field is absent, so the committed shape stays (прийнято за дорученням Pasha).

> 28.12.2026 (spec §25 З560–З562): «at most 1 push a day across kinds» (Goal, decision 5, acceptance) now holds for the weekly summary only; friend invites and rematches go up to 5 a local day. Starting over on a device (sign-out, deletion, moving the game) drops the browser's subscription. Settings (decision 8) shows the install steps on iPhone outside the installed app, and a line in the app shells, which have no push (Android needs a Firebase project, ADR 0010).

> 29.12.2026 (spec §25 З1061): «not on the page» for the `rematch` push also means a page that asks from the background (`GET|POST /api/invites/{id}/rematch?hidden=1`): its guest gets the push at once.

> 28.12.2026 (spec §25 З680): «Твій хід» (decision 6) also shows in the desktop shell from 0.3.0, as a plain `Notification` of the page (`push/appNotice.ts`): Electron does not show a service worker's.

> 22.12.2026: on the VPS (ADR 0009) the VAPID pair is derived from `BETTER_AUTH_SECRET` with `WEB_ORIGIN` as subject when no `VAPID_*` is set (`packages/server/src/derived-keys.ts`); explicit values still win. Rotating the auth secret changes the pair, and existing subscriptions stop working (it also signs every player out).
