# 109 · Accounts: link Google, Apple, email, Discord; guest merge; delete account

Issue #109 (stage D). Spec status: agent-ready for the code; live provider keys need Pasha (see «Needs Pasha»), 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes. Auth change: run `/security-review` before the PR.

## Goal
A guest keeps playing as before and can link a login (Google, Apple, email, Discord) at any time without losing anything; a login that already has an account absorbs the guest by the D165 rules; nothing is ever linked implicitly by email; any player, guest included, can delete their account with a 7-day undo; the account's time zone is recorded for the weekly meta.

## Context
- Spec §12 «Акаунт» (guest at once, linking later, D31), «Способи прив'язки» (Google, Apple, email, Discord; Steam before the Steam release), «Гість з існуючим акаунтом» (D165: the account stays; guest XP added once per account; ledger and friends merged; achievement counters take the max, D176, D216; guests have no purchases), «Локальний час» (D184), §16 «Акаунти й клієнти» (D88: Better Auth with only needed plugins, no implicit linking by email, lockfile versions, security updates within 48 h), §16а (delete button also for guests; seat → userId nulled on deletion, D90; public name after social login stays the guest nick).
- UX v2 §4.3 «Профіль» (account block, «Прив'язка входу» dialog, «Видалення акаунта» 3 steps, 7-day cancel), §4.4 «Акаунт і право», §3 hub banner «Ти гість · Прив'язати вхід» (once per 3 days).
- meta-game.md §8 (merge: XP added, achievements and rewards merged, weekly goals stay from the account, M16), texts-v1 §10 `account_linked` event.
- ADR 0001 (Better Auth in the Node process), ADR 0005 (purchases need a linked account).
- Specs: #69 (guest = Better Auth `anonymous` + `bearer`, `TokenStore`, nick, cleanup job), #94 (`minor_until`, nick endpoint, session transfer code), #96 (`user_ledger`), #97 (ladder columns), #95 (`first_game_at`), #100 (`analytics_consent_at`, `user_pid` HMAC), #70 (rate limits).
- Better Auth docs (checked via Context7, 17.12.2026): anonymous plugin `onLinkAccount({ anonymousUser, newUser })` runs when a guest signs in with another method and then deletes the anonymous user (unless `disableDeleteAnonymousUser`); `linkSocial()` links a provider to the signed-in user; `account.accountLinking.disableImplicitLinking: true` rejects same-email OAuth sign-ins with `account_not_linked`; `account_already_linked_to_different_user` is raised when the provider account belongs to another user; `allowDifferentEmails` is needed to link a provider whose email differs from the local user's.

## Decisions
1. **Plugins and config** (D88) (прийнято за дорученням Pasha): add `socialProviders.google`, `.apple`, `.discord` and the `emailOTP` plugin (6-digit code by email, 10 min, 5 attempts; no passwords, no magic links — links break in messenger webviews, D131). Keep `anonymous` and `bearer`. `account.accountLinking = { enabled: true, disableImplicitLinking: true, allowDifferentEmails: true, trustedProviders: [] }` — explicit linking from a signed-in session only; same-email sign-in never links. Re-check option names against the pinned Better Auth version with Context7.
2. **Two link paths** (прийнято за дорученням Pasha):
   - **New login → the guest becomes the account** (same user id, so seats, ledger, ladder, history stay): the client calls `linkSocial({ provider })` or the email-OTP link flow from the guest session; on success the server sets `is_anonymous = false`, keeps the guest nick (D90), records `linked_at`. No data moves.
   - **Login that already has an account → merge into it** (D165): `linkSocial` fails with `account_already_linked_to_different_user` (OAuth) or the OTP email belongs to another user; the client shows the UX v2 §4.3 dialog «Цей вхід уже має акаунт. Твій прогрес гостя додамо в нього» → «Продовжити» runs a normal sign-in with that login while the guest bearer token is still sent, so the anonymous plugin's `onLinkAccount` fires; our handler runs `mergeUsers(guestId, accountId)` in one DB transaction, then Better Auth deletes the guest. «Скасувати» keeps the guest as is.
3. **`mergeUsers(from, to, tx)`** is a registry in `packages/server/src/accounts/merge.ts`: every module that stores per-user data registers a merge step with a test. This issue ships the registry and the steps for data that exists by then: `match_seats.user_id` repointed (history; D90 still holds — journal untouched), `user_ledger` union (#96), bot ladder keeps the account's values (#97), `first_game_at = least(...)` (one first game per account, D176), `minor_until = greatest(...)` (the stricter), `analytics_consent_at` = the account's, time zone = the account's (D184), nick = the account's. XP, levels, rewards, achievements, goals (#111–#114), friends and blocks (#110), entitlements (#119) add their steps in their own issues with the D165/D176/D216/M16 rules. A user who is already an account (not anonymous) is never merged into anything.
4. **«Guest XP added once per account»** (D165): column `users.guest_merges smallint default 0`; the #111 step adds guest XP only when it is 0 before the merge; the counter increments on every merge.
5. **Delete account** (§16а, UX v2 §4.3) (прийнято за дорученням Pasha): own endpoint `POST /api/account/delete` (not Better Auth's `deleteUser`, which has no grace period). Guest (anonymous): hard delete at once. Account: requires a session younger than 10 min or a fresh OTP/provider re-auth (`ui` asks for it), sets `users.deletion_at = now() + 7 days`, revokes all other sessions, signs out. Sign-in during the 7 days shows «Скасувати видалення» (clears `deletion_at`) or «Вийти»; the room and all APIs refuse a user with `deletion_at` set (403). A daily job hard-deletes users whose `deletion_at` passed: Better Auth tables, every per-user table through a `deleteUser` registry mirroring the merge registry; `match_seats.user_id` becomes null by the FK (`on delete set null`, D90). Matches and their summaries stay without a name.
6. **Time zone** (D184) (DB, extra care): `users.time_zone text not null` set by the server at user creation from the client's `Intl.DateTimeFormat().resolvedOptions().timeZone` (validated against `Intl.supportedValuesOf('timeZone')`, fallback `Europe/Kyiv`); `PUT /api/profile/time-zone` allowed once per 30 days (`time_zone_changed_at`), stored in `time_zone_next` and applied by the weekly job at the next local Monday 00:00 — the meta jobs (#111, #114, #115) read the effective value.
7. **Client**: Profile → «Акаунт» block (UX v2 §4.3 item 7), hub guest banner (once per 3 days, device flag), sign-in screen for a fresh device («Вже маєш акаунт? Увійти» in onboarding, hidden by #94 until now), «Вийти» for accounts only (a guest cannot sign out — it would lose the guest). Provider flows: web popup/redirect for Google, Apple, Discord with `callbackURL` back to the profile; OTP entry field lifts above the keyboard (D172). Copy only from texts-v1/UX v2; missing keys are added to texts-v1.md first.
8. **Analytics**: `account_linked { method, merged_guest }` through the #100 pipeline.

## Acceptance criteria
- [ ] Config test: plugins = anonymous, bearer, emailOTP; providers = google, apple, discord; `disableImplicitLinking === true`.
- [ ] Integration tests with mocked OAuth (Better Auth test utilities or a local OAuth stub) and a captured OTP sender:
  - guest links a new Google login → same user id, `is_anonymous = false`, nick unchanged, seats and ledger intact;
  - guest links a login that has an account → dialog path → merge: seats repointed, ledger union, `first_game_at` least, `minor_until` greatest, account nick and time zone kept, guest row deleted, `guest_merges` +1;
  - signing in with Google whose email equals an existing email user's (different provider, no session) → `account_not_linked`, no link, no new user;
  - an account session can never be merged into another account.
- [ ] Delete: guest → gone at once with its seats' `user_id` null; account → `deletion_at` set, other sessions revoked, APIs 403, cancel within 7 days restores; job after 7 days (fake clock) removes the user and every registered per-user row; journal and snapshots untouched.
- [ ] Time zone: invalid zone → fallback; change twice within 30 days → 429; change applies from the next local Monday.
- [ ] Rate limits (#70 store): OTP send 5 per hour per email and 20 per hour per IP; link/sign-in Better Auth defaults.
- [ ] Client e2e with the mocked provider: link from Profile, merge dialog, delete with checkbox and the 7-day message, cancel deletion.
- [ ] Secrets only from env (`GOOGLE_CLIENT_ID/SECRET`, `APPLE_*`, `DISCORD_CLIENT_ID/SECRET`, `EMAIL_*`); `.env.example` lists names only.

## Must not change
- Engine, journal, snapshots (no user ids there, D90); guest flow of #69 for players who never link.

## How to verify
```
pnpm lint && pnpm typecheck
DATABASE_URL=postgres://postgres:postgres@localhost:5432/rollisle_test pnpm --filter @rollisle/server test
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```
`/security-review` before the PR.

## Needs Pasha (type:human, new issue «Login provider accounts and email sender»)
Live linking needs accounts only Pasha can create: Google Cloud OAuth client (consent screen), Apple Developer Program (paid, $99/year) for Sign in with Apple, Discord application, and a transactional email sender with EU data residency (recommendation: Postmark or Amazon SES eu-central-1). Until then the code ships with mocks and the providers are hidden in production builds by a config flag per provider.

## Risks
- `allowDifferentEmails: true` is required because the guest has no real email; it is safe only because `disableImplicitLinking` stays on and linking needs an authenticated session. A test guards both flags together.
- Apple returns the email only on the first consent; store what arrives, never depend on it.

## Depends on
#69, #94 (sign-in screen hook), #100 (event pipeline).

## Implementation notes (part 2: decisions 1–4, server)
- Part 1 (decisions 5–6) is PR 265. Part 2 is the server side of decisions 1–4; the client (decision 7) and the `account_linked` event (decision 8, needs #100) come in a later PR.
- Sign-up through every login is off (`disableSignUp` on each provider and on email OTP). A login is created only by linking it to a signed-in guest, so «new login → the guest becomes the account» always keeps the user id. Signing in with a login reaches an existing account only, and with a guest token that is the merge path.
- Email: a guest links an address through `POST /api/account/link-email` and `/verify` (accounts/link-email.ts), which call Better Auth's change-email routes from the server; an address that has an account gets a sign-in code instead, and `verify` answers `accountExists` only for a valid code. The email plugin exists only when a sender is configured: `auth/email-sender.ts` (Postmark over `fetch`, `EMAIL_PROVIDER=postmark`, `EMAIL_POSTMARK_TOKEN`, `EMAIL_FROM`; a partial set fails the boot; the letter is texts-v1 §4.60 `email.code.*`, both languages, plain text). Without it production has no email login; local play and e2e log the code.
- Linking a provider sets `is_anonymous = false` and `linked_at` in the `account.create` hook; the nick stays.
- Merge (accounts/merge.ts `MERGE_STEPS`, run by the anonymous plugin's `onLinkAccount` in one transaction with the guest's deletion): seats and results repointed, ledger merged, guest XP added only while `guest_merges = 0` (level and stars recomputed), finished matches summed, `minor_until` = the later date, `guest_merges` +1; the account keeps nick, time zone, bot ladder. `first_game_at` and `analytics_consent_at` do not exist yet; their owners (#95, #100) add steps. `user_ledger` (#96): union of done, larger shown.
- No merge while the guest holds a seat in a room on this process (409 `inMatch`, the same rule as deleting); an account waiting for its deletion takes no guest (the guest stays, its token still works). `/link-social` also lets an account add another provider; linking an email address is for guests only.
- OTP: 6 digits, 10 min, 5 attempts, stored hashed; 5 sends per hour per address and 20 per IP (#70 store).
- Sign-in on a new device to an account waiting for its deletion (from the nick step onboarding already made a guest there; from the earlier steps there is none, З1030): the merge is refused (`deleting`), the guest stays apart, and the response and `get-session` give the account's session with `user.deletionAt` (ISO); `POST /api/account/delete/cancel` works from it (`accounts/deleting-sign-in.db.test.ts`).

## Implementation notes (decision 8, `account_linked`, spec §25 З491)
- `createAuth({ onLinked })` reports a new provider login from the `account.create` hook and a merge from `onLinkAccount`; `accounts/social.ts` reports the merge it does itself in `done`; `accounts/link-email.ts` reports a linked address. `server.ts` and `main.ts` pass it to `PgAnalytics.track`, which writes only for a player who agreed. The event carries the method and `merged_guest`, never the address or the provider's id.

## Implementation notes (part 3: Google, Apple, Discord in the browser)
- The web client is on another site and keeps a bearer token, so Better Auth's OAuth cookies (the state cookie, the new session) can only live on the server's own site. `accounts/social.ts` carries the flow across in four steps: `POST /api/account/social/start` (bearer, or no session at all for `signIn` (З1030); `{ provider, intent: 'link' | 'signIn', popup }` → one-use ticket, 2 min) → `POST /api/account/social/go` (a form the client submits as a top-level navigation; refused unless `Origin` is a trusted origin, so another site cannot start a link to its own guest in the player's browser) → the provider → Better Auth's callback → `GET /api/account/social/done?h=` → `{origin}/auth-return.html#social=<result>[&code=][&popup=1]` → `POST /api/account/social/claim { code }` → `{ token }` (one use).
- `link` runs Better Auth's `link-social` on the player's session (a guest becomes the account, same id; an account adds a provider). `signIn` runs `sign-in/social` with no session; `done` reads the new session from its cookie, merges the guest (`mergeGuestInto`, the same D165 steps; a start without a session has no guest unless this address's cookie holds one, З1030) unless it sat down in a room meanwhile (`inMatch`, the new session is dropped), expires the cookie and hands the token over by a code in the fragment (no server log, no Referer). An account may sign in too (a fresh session for «Видалити акаунт»), never merged.
- Results: `linked`, `signedIn`, `exists` (the login has another account: the client shows «Цей вхід уже має акаунт…» and «Продовжити» starts `signIn`), `otherAccount` (the same for an account), `noAccount` (sign-up is off), `inMatch`, `cancelled`, `failed`.
- Provider redirect URIs to register: `{server}/api/auth/callback/google|apple|discord`; set `BETTER_AUTH_URL` to the server's public address so the URI never depends on proxy headers. Apple's `form_post` callback is turned into a GET by Better Auth, so the state cookie (SameSite=Lax) arrives.
- Tests: `accounts/social.test.ts` (memory) and `accounts/social.db.test.ts` (merge) walk the browser flow with a mocked Google token endpoint.
