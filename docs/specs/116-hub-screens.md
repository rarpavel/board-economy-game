# 116 · Hub screens: Друзі, Ліга, Скіни, Профіль, Налаштування

Issue #116 (stage D). Spec status: agent-ready, 17.12.2026. **(прийнято за дорученням Pasha)** = decision taken by Claude on Pasha's delegation. No rule changes.

## Goal
The hub gets its four corner screens with real data — Друзі (with the Ліга tab), Скіни, Профіль (with «Вигляд»), full Налаштування — in the final look on phone, tablet and desktop, with badges, empty states and screen-reader-friendly DOM.

## Context
- UX v2 §3 «Хаб» (four 48 pt icons with captions: Профіль top-left, Налаштування top-right, Друзі bottom-left, Скіни bottom-right; badge dot + number in the accessible name; banner over «Грати»), «Екрани хабу на різних розмірах» (phone full screen with back arrow; tablet/desktop 480 pt right panel), «Карта екранів», §4.1–4.4 (all four screens, states, texts), §5 (purchase entry points live in Скіни), UX v2.1 (D182 «Профіль → Вигляд»: tabs Рамка / Титул / Колір фішки / Кубики, preview, «Обрати»).
- Mockups H01–H05, DH1–DH3; missing-screens D1 («Вигляд»), D2 (Скіни → Фішки/Кубики), D3 (level-locked item), D6 (empty states), D9 (notifications settings).
- Spec §12 (guest history in profile, D31), §16а (history: full journal 30 days, then summary; «Видалити акаунт»).
- Data from: #110 (friends, requests, inbox, status), #115 (league), #111 (level, XP bar, match history from `match_results`), #112 (catalogue, entitlements, appearance), #113 (achievements), #114 (goals), #109 (account block, delete), #119 («Хочу цей скін», «Спробувати з ботами»), #120 (notification settings), #97 (bot level), #93 (stage C hub and minimal Settings).
- Code: `packages/client/src/screens/`, #92 UI kit (`src/ui/`), #103 right-panel container.

## Decisions
1. **Routing**: hub sub-screens are routes (`/friends`, `/friends/league`, `/skins/:tab`, `/profile`, `/profile/appearance`, `/settings`) so Back/Esc and deep links work (UX v2 §3 «Глибокі посилання»: friend link opens «Додати друга» with the code). Phone: full screen with back arrow and title; ≥768: 480 px right panel over the hub (#103 container). Not reachable from a match (UX v2 §3).
2. **Друзі**: segmented «Друзі | Ліга» (2 × 44 pt). Друзі tab = incoming requests block, friend rows 64 pt (status as text, «Запросити», «…» → «Видалити з друзів», «Заблокувати»), sort online then last shared match, empty state with «Поділитися кодом»; «Додати» sheet (my code, copy/share via Web Share API, code field with the 4 error texts, «Нещодавні гравці»). Ліга tab = #115 «Тиждень | Весь час», own row pinned, reset countdown, guest card.
3. **Скіни**: «Поле | Фішки | Кубики»; item states table of UX v2 §4.2 (open/selected/level-locked «Рівень 12» with lock + text/shop on/shop off «Хочу цей скін» → «Ти вже хочеш»/bought elsewhere/revoked); item card with large preview, text alternative (skin name + 2–3 sentences), «Спробувати з ботами» for fields (#119), «Перевірено на читабельність» line. Field choice = «Для твоїх кімнат» (room default skin as host).
4. **Профіль**: header (avatar 72 pt with frame ring, nick + «Змінити нік» (#94 endpoint), «Рівень 7 · 340 / 390 XP» bar with text, stars after 30), guest banner, weekly goals (3 rows with progress and the replace button), achievements «12 з 30» grid (open vs locked by icon and text, tap → description and date), level rewards strip (19, «Отримано» / «Рівень N»), match history (date, mode, place, capital, XP; tap → summary; older than 30 days marked «лише підсумок»), account block (#109). «Вигляд» (D182): tabs Рамка / Титул / Колір фішки / Кубики, live preview of avatar + pawn + dice, «Обрати» (#112 API).
5. **Налаштування**: full UX v2 §4.4 list — Мова, Звук, Анімації, Доступність (text size of #107, «План за замовчуванням», «Я користуюсь скрінрідером» of #106, «Кидок лише тапом», single-key shortcuts, «Для лівої руки»), Гра (bot level #97, hints, auto end of turn, «Без таймерів» default), Сповіщення (#120; hidden until it lands), Приватність (analytics consent #100, «Показувати, що я в мережі» #110), Довідка («Як грати», «3 відмінності», «Що нового»), Акаунт і право (restore purchases hidden while the shop flag is off, privacy, terms, support contact, version and support ID). Rows 56 pt; switches with state text for screen readers.
6. **Badges** (UX v2 §3): Друзі (requests, invites, rematch offers from the inbox), Профіль (new reward or achievement since last visit), Скіни (new item unlocked); accessible names «Друзі, 2 нові запити». One `GET /api/hub` returns all badge counts (cheap aggregate) on hub focus and every 30 s while visible (shares the #110 inbox poll).
7. **Missing mockups** (D1–D3, D6, D9) are composed from #92 components; the PR lists them; empty states use UX v2 texts. Copy only from texts-v1/UX v2; new keys go to texts-v1.md first.

## Acceptance criteria
- [ ] Every screen and state of UX v2 §4.1–4.4 renders with data from the APIs above (MSW/fixture tests for each state, including empty, error «Немає зв'язку», guest).
- [ ] Routes: Back/Esc returns one level; deep link `/f/{code}` opens «Додати друга» filled; a match cannot open hub screens.
- [ ] Phone 360×640: full-screen pages; 768×1024 and 1440×900: 480 px right panel; screenshots compared with baselines added here.
- [ ] «Вигляд»: choosing an owned item updates the preview and persists; locked items show «Рівень N» with text, not only opacity.
- [ ] axe (as in #108) has 0 violations on all hub screens in UK and EN; all controls ≥44×44; badges have numbers in accessible names.
- [ ] Stage C hub/Settings e2e still pass.

## Must not change
- Engine, protocol, server APIs defined by #109–#115/#119/#120 (this issue only consumes them).

## How to verify
```
pnpm lint && pnpm typecheck
pnpm --filter @rollisle/client test && pnpm --filter @rollisle/client e2e
```

## Risks
- Many data sources: build screen by screen in small PRs (Друзі+Ліга, Скіни, Профіль+Вигляд, Налаштування), each referencing #116.

## Depends on
#110, #115, #112, #113 (and #114, #109, #119, #120 for their rows; a row whose API is missing stays hidden).
