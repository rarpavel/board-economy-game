# Rollisle: G2 validation test plan

18.12.2026 · growth agent · status: **plan, test not run**. No landing, ad account or waitlist exists yet; the landing will live on ralevio.com (section 14). The results section at the end is an empty structure; nothing in it may be filled without an export or a screenshot from Pasha.

Playbook: `ralevio-studio` 0.1.1 (`principles.md`, `pipeline.md`). No template exists for this file; `lessons.md` is empty.

Marks: **(прийнято за дорученням Pasha)** = a choice taken by the agent on delegation, open to review. **DRAFT** = new audience-facing copy that Pasha has to review before anything is built or published. **ESTIMATE** = a number derived or taken from an unverified source, to be replaced by real data on day 1 of the run.

This document does not advance the stage and does not record a gate decision. The gate decision is Pasha's.

## 1. What the gate asks

From `pipeline.md`, G2 Validation, web-first:

- Pass: a landing or fake-door test with **≥ 300 paid visitors** gives waitlist or wishlist **conversion ≥ 10%** (plus «GDD core loop reviewed by Pasha», which is outside this file).
- Kill: **conversion < 5% after 2 creative iterations**.
- `state.md`: no threshold overrides. Budget: up to **$100 per month for all tests and running costs** (Pasha, 18.12.2026); only Pasha changes it. Pasha decided on 18.12.2026 to run this test in parallel with the stage 3 playtest.

Note on spec D186 («Бюджет реклами 0 до перших даних», spec §16 line 647): this test spends on ads before the first product data. Pasha's decision of 18.12.2026 in `state.md` covers it; the spec line is not changed by this plan.

## 2. Hypothesis

> People who play board games with friends, shown real Rollisle gameplay in an ad, want it enough to leave an email for a closed-beta invite: of ≥ 300 paid visitors of the landing, ≥ 10% join the list.

What a pass would show: cold paid traffic in the first channel of D186 (Ukrainian-speaking players) responds to the pitch «an online property-trading board game with friends, by link, with an end time».

What a pass would **not** show: that people finish a match, come back, or pay (G3, G5, G6 measure these); or demand in English-speaking tier-1 markets, if the test runs in Ukraine only (section 5).

Benchmark for context, not a threshold: vendor blogs put typical waitlist landing conversion at 2–5%, with top pages at 10–15%, and warn that cold paid traffic sits at the low end ([WebSearch summary of vendor sources, 18.12.2026](https://blog.mean.ceo/startup-waitlist-conversion-statistics/), [getlaunchlist benchmark](https://app.getlaunchlist.com/tools/waitlist-benchmark)). These are marketing sources without a game-specific sample. The G2 bar of 10% from cold paid traffic is high.

## 3. Test type

The game is already playable in a browser (playtest build, `docs/ops/playtest.md`), which makes three designs possible.

| | A. Landing with a closed-beta waitlist | B. Fake door | C. Playable build as the «landing», sign-up inside the game |
| --- | --- | --- | --- |
| What the visitor sees | One page: real gameplay video and screenshots, what is different, an email field «get an invite to the closed beta» | A «Play» button that leads to «not open yet, leave your email» | The game itself: language → age → nick → consent → first game; sign-up = linking a login |
| Matches G2 as written | Yes («landing … waitlist conversion») | Yes («fake-door») | No. The metric becomes «account linked after onboarding», a deeper step than a one-field form. A 10% threshold does not transfer; it would need a threshold override recorded by Pasha |
| Honesty | Honest: access really is by invite (closed beta of 30–50 people is planned, D213) | Weak: the button promises play that does not happen, while a playable game exists. Close to a dark pattern (principles: no fake scarcity, no hidden steps) | Honest |
| Strength of evidence | Intent (an email) | Intent (a click, then an email) | Behaviour (first roll, finished match): the strongest |
| What blocks it today | A page and a small waitlist store must be built; a privacy notice is needed | Same as A | (1) the playtest runs on a VPS shared with another service that must not be starved, at an IP-based `sslip.io` address that is a poor ad destination; (2) public traffic before ToS, privacy policy and the lawyer (Р7-П3; release checklist rows 11–12 «pending»); (3) analytics is consent-only (spec 100), so the measured share is «among consenting players»; (4) `app_open.entry` has no value for ad traffic (texts-v1 §10: direct, invite, push, discord); (5) a first game is «близько 50 хв гри» (texts-v1 §4.13), a lot to ask from a cold mobile click |
| Cost beyond ads | Build time; no new paid service required | Same as A | Production-grade hosting and legal texts first |

**Recommendation: A, a landing with a closed-beta waitlist** (прийнято за дорученням Pasha). It is the only design that matches the gate as written, is honest, and does not put public traffic on the playtest server before the legal texts exist.

Use of the playable build without changing the gate metric: people on the waitlist can be invited by Pasha in small batches to the playtest. That gives the stage 3 playtest its outside players (G3 needs ≥ 5) and a secondary number «invited → played a first roll». It is optional and it is Pasha's call, because it sends real people to the playtest server.

B is not recommended. C is the better test once the release checklist rows 11–12 are done; then it should be proposed as its own test with its own threshold.

## 4. Audience

| | Choice | Reason |
| --- | --- | --- |
| Who | Adults 18+ who play board games with friends or family, and people who already play this genre online | market research: classic online board games are played by groups of friends and families (`docs/market-legal-research.md`, «Монетизація і аудиторія»); Richup.io shows a browser game by link gathers ~1.4–1.8 M visits a month (same file, «Конкуренти») |
| Age in ads and in the form | 18+ only (прийнято за дорученням Pasha) | The game is 13+ (texts-v1 `onb.age.blocked`), but an email is personal data and the consent age in the EU is 13–16 by country (GDPR art. 8; `docs/market-legal-research.md`, «Приватність і діти»). Until the lawyer answers (Р7-П3), the test collects emails from adults only. Cost: the 13–17 part of the audience is not measured |
| Interests for targeting | Generic only: board games, tabletop games, online games with friends | No targeting by another game's name. It is not ad text, but it keeps the whole test clear of other games' trademarks |

## 5. Geography

| Option | For | Against |
| --- | --- | --- |
| **Ukraine, Ukrainian-language ads and landing** | D186 names Ukrainian board-game communities with the Ukrainian skin as the first channel; Ukrainian copy exists (texts-v1); the only geography where 300 paid visitors plausibly fit in $100 (section 7) | Says nothing about tier-1 markets, which bring the revenue (US, UK, DE, FR, CA per the market research); Ukraine-based ad accounts of individuals pay +20% VAT on Meta ([vatupdate, 14.08.2026](https://www.vatupdate.com/2026/08/14/ukraine-meta-ads-vat-rules-for-advertisers/)) |
| English, US / UK / CA / AU | The markets the README goal («глобально») and the market research point to | 300 paid visitors cost about 3–6 months of the whole budget (section 7) |
| English, low-CPM countries (for example India at $0.80–2.40 CPM, [Stackmatix, published 06.09.2026](https://stackmatix.com/blog/facebook-ads-cpm-by-country-2026)) | Cheapest clicks | Not the target market in any project document; a pass or a fail there would not be evidence for the game |

**Recommendation: Ukraine, Ukrainian-language** (прийнято за дорученням Pasha), with the limit stated in every report: «validated for Ukrainian-speaking players only». An English tier-1 test is a separate, later decision (the Steam stage offers a wishlist test of its own).

## 6. Channels and current price benchmarks

All numbers were collected on 18.12.2026 by web search. Most public benchmarks are vendor blogs that disagree with each other; none is specific to a browser board game. **No verified public CPC exists for Ukraine**: the Ukrainian figure below is derived. The first real number is the one Ads Manager shows after day 1.

| Channel | Public numbers | Source and date | Minimum spend | Fit |
| --- | --- | --- | --- | --- |
| Meta (Facebook + Instagram), Ukraine | CPM $1.50–3.00 for Ukraine. **Unverified**: seen only in a search-result snippet attributed to Adligator; the page returned 404 when opened. Superads has a Ukraine page for Dec 2025–Nov 2026 but shows no numbers in text | [Superads Ukraine CPM](https://www.superads.ai/facebook-ads-costs/cpm-cost-per-mille/ukraine), opened 18.12.2026 | Third-party guides disagree: $1 or $5 a day for click campaigns; Meta's own page was not found. Check in Ads Manager | **Best fit** |
| Meta, all countries, traffic campaigns | Average CPC $0.60, CTR 1.93% (2026 report, almost 1,800 campaigns; geography not stated in the snippet). Read from search snippets; the WordStream and Search Engine Land pages returned 403 | [WordStream 2026 benchmarks](https://www.wordstream.com/blog/facebook-ads-benchmarks-2026), [Search Engine Land summary](https://searchengineland.com/facebook-ad-costs-fall-as-traffic-and-lead-performance-improves-report-488433) | same | reference |
| Meta, United States, all industries | Average CPC $1.26 over Dec 2025–Dec 2026; lowest month Jan 2026 $1.04, highest Nov 2026 $1.54 | [Superads US CPC](https://www.superads.ai/facebook-ads-costs/cpc-cost-per-click/united-states), opened 18.12.2026 (dataset: «over $3B» of spend) | same | too expensive |
| Meta, gaming, all countries and all objectives | Average CPC $2.65 over Dec 2025–Oct 2026; Oct 2026 $5.04. Includes install and purchase campaigns, so it is an upper bound for a link-click campaign | [Superads gaming CPC](https://www.superads.ai/facebook-ads-costs/cpc-cost-per-click/gaming), opened 18.12.2026 | same | upper bound |
| Meta CPM, tier-1 | US $10.50–16.80, UK $8.40–13.60, Germany $7.60–12.40 (no data source named by the article) | [Stackmatix, published 06.09.2026](https://stackmatix.com/blog/facebook-ads-cpm-by-country-2026) | same | reference |
| Reddit, English | Gaming CPC between $0.20 and $1.50 depending on the source, CPM $3–7; platform average CPC $1.47 | [Stackmatix guide 2026](https://stackmatix.com/blog/reddit-ads-cost-guide-2026), [Benly](https://benly.ai/learn/reddit-ads/reddit-ads-cost-benchmarks), [Webtonic](https://www.webtonic.io/blog/fintech-reddit-ads-statistics) (search summary, 18.12.2026) | $5 a day, no lifetime minimum for standard campaigns ([Stackmatix, 09.03.2026](https://www.stackmatix.com/blog/reddit-ads-minimum-spend); not Reddit's own help page) | English only; fits a small sample |
| TikTok | In-feed CPC about $1.00 (range $0.30–2.00), CPM $4–10 by source | [Metricool](https://metricool.com/tiktok-ads-cost/), [Triple Whale](https://www.triplewhale.com/blog/tiktok-benchmarks) (search summary, 18.12.2026) | **Official**: $20 a day per ad group, $50 a day per campaign budget ([TikTok Ads help](https://ads.tiktok.com/help/article/budget?lang=en)) | 4 days already cost $80; video only. Does not fit |
| Telegram Ads | CPM €0.5–3 in the euro cabinet | [tgmetrics](https://tgmetrics.org/telegram-cpm), [tgads](https://tgads.net/hub/telegram-ads-cost) (search summary, 18.12.2026) | Resellers start at €250–500 | Does not fit |
| Paid posts in Ukrainian board-game Telegram channels or communities | No public price list; each channel quotes its own price | none; Pasha would have to ask | per post | Possible second channel if a quote fits; visitors count as paid only with a tagged link |
| Free posts in UA board-game communities (D186) | $0 | spec D186 | none | **Not counted** as paid visitors. Run after the paid round so the samples do not mix |

Search ads are left out: the search demand for this genre runs on a trademarked word that may not appear in keywords (principles, «IP and compliance»; `docs/market-legal-research.md`, «Торговельна марка»).

Seasonality: in the only monthly series available (Superads US CPC) January is the cheapest month and November the most expensive. A January start is cheaper than a December one.

## 7. Budget maths

### 7.1 What the $100 has to cover

| Item | Per month | Source |
| --- | --- | --- |
| Playtest server | $0 extra: it runs on a VPS Pasha already pays for | `docs/ops/playtest.md` |
| Production hosting (Fly.io, Neon, Cloudflare) | not running; budgets are `null` | `ops/budget.json`, `docs/ops/costs.md` |
| Domain for the first public mention (Р7-П4, issue #124) | about $1 a month, paid as ~$10–15 once a year. **ESTIMATE**, not looked up; the registrar's price decides | spec §16 |
| Landing hosting | $0 if it is served from infrastructure that already exists. Not verified; engineering confirms | none |
| Sending emails (confirmation, later the invite) | unknown; not benchmarked here | none |
| **Left for ads in a month with the domain purchase** | **about $80**, with ~$8 in reserve | |

If production hosting starts while the test runs (#72), its bill comes out of the same $100 and the ad budget shrinks by that amount.

### 7.2 Cost of 300 paid visitors per channel

Assumption (**ESTIMATE**, no source): 25% of ad clicks never become a loaded landing page, so 300 paid visitors need about 400 clicks. Day 1 replaces this with the real ratio.

Ukraine CPC is derived: CPC = CPM ÷ (1000 × CTR). With CPM $1.50–3.00 (unverified) and CTR between 1.0% and 1.93%, CPC is $0.08–0.30, and $0.09–0.36 with 20% VAT.

| Channel and geography | Cost per click | 400 clicks | Months of the full $100 |
| --- | --- | --- | --- |
| Meta, Ukraine, with VAT (**ESTIMATE**) | $0.09–0.36; planning value $0.20 | **$37–144; planning value $80** | 1, possibly 2 |
| Meta, any country at the all-industry traffic average | $0.60 | $240 | 3 |
| Meta, United States average | $1.26 | $504 | 5–6 |
| Meta, gaming average (upper bound) | $2.65 | $1,060 | 11 |
| Reddit, English, gaming range | $0.20–1.50 | $80–600 | 1–6 |
| TikTok, in-feed | $0.30–2.00 | $120–800 | 2–8 |

Ukraine-based accounts pay 20% VAT on top of the Meta rows that are not Ukraine-specific; VAT for Reddit was not checked.

### 7.3 The honest conclusion

- **300 paid visitors fit in one month of $100 only in Ukraine on Meta, and only if the real cost per click is at or below about $0.20 with VAT.** That number is an estimate built on an unverified CPM. At the top of the range ($0.36) one round costs $144 and takes two months.
- **300 paid visitors in English-speaking tier-1 markets do not fit**: $240–500 for one round is 3–6 months of the whole budget with nothing left for running costs.
- **The kill rule needs up to two rounds** (2 creative iterations), so even in Ukraine the full test can take 2–4 months of budget.
- The budget stays at $100. Raising it is only Pasha's decision.

### 7.4 Options inside $100 a month

| Option | What it means | Consequence |
| --- | --- | --- |
| **1. Ukraine, 300 visitors per round, one round per month** (recommended, прийнято за дорученням Pasha) | Month 1: domain + ads ≤ $80 with VAT. Month 2 (only if needed): second creative round ≤ $90 | Meets G2 as written; evidence limited to Ukraine. If the cost guard in 7.5 trips, the round stretches into the next month |
| 2. Stretch one tier-1 round over 3–6 months | ~$80 of English ads a month until 300 visitors | Meets G2 for tier-1, but takes half a year per round, mixes seasons and creatives, and leaves no room for running costs |
| 3. Smaller sample | Stop at 100–200 visitors | Does **not** meet G2 as written (needs a threshold override recorded by Pasha) and is much less certain: table below |
| 4. Low-CPM English geography | 300 visitors for a few dollars | Cheap, but not evidence about any target market. Not recommended |

What a smaller sample can and cannot tell (95% Wilson interval, own calculation; z = 1.96):

| Paid visitors | Interval if 10% sign up | Interval if 5% sign up | Reading |
| --- | --- | --- | --- |
| 300 | 7.1%–13.9% | 3.1%–8.1% | The two cases barely overlap. ≥ 23 sign-ups rule out «below 5%»; ≤ 19 rule out «10% or more»; 20–22 stay grey |
| 200 | 6.6%–14.9% | 2.7%–9.0% | Overlap between 6.6% and 9.0% |
| 150 | 6.2%–15.8% | 2.5%–9.8% | Wide overlap |
| 100 | 5.5%–17.4% | 2.2%–11.2% | ≥ 10 sign-ups rule out «below 5%»; ≤ 4 rule out «10% or more»; 5–9 sign-ups say nothing either way |
| 60 | 4.7%–20.2% | 1.7%–13.7% | Cannot separate pass from kill |

The same table applies per creative: with three creatives sharing 300 visitors, each gets about 100, so a comparison between creatives is only a hint. The gate number is the pooled one.

### 7.5 Spending guard

- A hard campaign spending limit in the ad account equal to the round's cap (≤ $80 with VAT in month 1). Pasha sets it; the card should have its own limit too.
- After the first $15 spent: cost per paid visitor = spend with VAT ÷ paid visitors (section 10). If it is above **$0.27** ($80 ÷ 300), the round cannot reach 300 inside the cap. Pause and report to Pasha with the options of 7.4 instead of spending on.
- No automatic top-ups, no «boost» suggestions accepted in the ad account.

## 8. Creative concepts

Rules for every creative:

- **Real gameplay only**: screen recordings and screenshots of the running build, in the state a new player would reach. No mock-ups, no rendered scenes that the game does not show, no sped-up footage that hides waiting, no UI that is not shipped. Captions and a logo on top are allowed.
- **No words of other games**: no «Monopoly», no «-opoly», no franchise names, no «як …» comparisons, no phrases of the classic game that the market research lists («Go to Jail», «Boardwalk», «Chance», «Free Parking»), and no «Tycoon» (it is on the lawyer's list, `neutral-skin.md` v1.1). Generic wording already used in the game: «настільні ігри про купівлю вулиць» / "property-trading board games" (texts-v1 `onb.fork.q`).
- Promises match the game: duration is stated the way texts-v1 §4.13 does («близько … хв гри»), never the clock limit alone.
- What exists to film: board and buildings of the `island` pack 0.2.0 and the `ua` pack 0.1.0 (`packages/skins/packs/`). **Both manifests are `draft: true`**, every `nameCheck` in `ua` is «pending», and several cells use `placeholder.svg`. A frame with a placeholder or an unchecked name does not go into an ad; the name checks and the lawyer's view on skin names (Р7-П3) are open.
- Formats: video 9:16 and 1:1, 10–20 s, readable without sound; static 1:1 and 4:5. Full briefs go to `docs/studio/growth/creatives/` in a later task.

| # | Concept | What is on screen (all captured from the build) | Line on the creative | Round |
| --- | --- | --- | --- | --- |
| 1 | «Гра на час» / "Timed games" | The match clock, the «Останній раунд» banner, the results screen with places by net worth | Existing: `onb.diff.1.title` «Гра на час» / "Timed games". DRAFT sub-line: «Партія закінчується за годинником. Близько години гри.» / "The game ends on the clock. About an hour of play." | 1 |
| 2 | By link, no install | Creating a room, the invite link, a second browser joining, the first roll | Existing: `invite.og.titleNoNick` «Тебе кличуть грати в Rollisle» / "You're invited to play Rollisle". DRAFT sub-line: «Грай у браузері з друзями. Без встановлення.» / "Play in your browser with friends. Nothing to install." | 1 |
| 3 | The board itself | Slow pass over the board diorama: buying a property, the building growing through stages «Оновлення → Розквіт → Перлина острова» (texts-v1 §5.4) | DRAFT: «Купуй, збирай групи, будуй» / "Buy, complete sets, build" (shortened from `ui.goal.text`) | 1 |
| 4 | Fair trades and auctions | The auction card with bids and a trade offer being accepted | Existing: `onb.diff.3.title` «Чесні обміни» / "Fair trades"; rules card 3 «Аукціон» / "Auction" | 2 |
| 5 | Ukrainian skin (UA only) | The `ua` board with its own place names (for example «Яблуневий хутір», «Цукрова лавка», «Чутки з базару») | DRAFT: «Настільна гра з українськими назвами» / not used in EN | 2, **only after** the `ua` name checks pass and no placeholder is visible |

Round 1 runs concepts 1–3 in one ad set (прийнято за дорученням Pasha): the daily budget is too small to split. Round 2, if needed, keeps the best of round 1 and adds 4 and 5 (or reworks the weakest). A change of the landing text between rounds is recorded in the results, because it changes what is being measured.

## 9. Landing content outline

One page, Ukrainian by default for the Ukrainian campaign, English (en-GB, texts-v1 §1) by a language switch. Building it is an engineering task through the repo workflow (spec in `docs/specs/`, `/security-review` because it stores emails); this file only fixes content and measurement. The full text goes to `docs/studio/growth/landing.md` in a later task.

Copy rule of the repo (AGENTS.md): player-facing text comes from `docs/product/texts-v1.md`. Rows marked **existing** quote it. Rows marked **DRAFT** are new; Pasha reviews them, then they are added to the texts file before the build. `{limit}` and `{rules.*}` are filled from the engine values at build time, not typed by hand (texts-v1 §6); outside a match `{limit}` is the default room limit (texts-v1 §4).

| Block | UK | EN | Status |
| --- | --- | --- | --- |
| Name | Rollisle | Rollisle | existing brand |
| Headline | Онлайн настільна гра про купівлю, ренту й торги. З друзями, за посиланням | An online board game of buying, rent and deals. With friends, by link | DRAFT |
| Gameplay video and 3–4 screenshots | real captures, section 8 | same | to be captured |
| Goal | Купуй об'єкти, збирай групи й будуй рівні. Коли годинник дійде до {limit} хв, переможе найбільший капітал. Хто лишиться єдиним гравцем, перемагає раніше. | Buy properties, complete sets and build levels. When the clock reaches {limit} min, the highest net worth wins. Be the last player standing to win early. | existing (`ui.goal.text`) |
| Duration promise | {limit} хв за годинником · близько {room.realMin} хв гри | {limit} min on the clock · about {room.realMin} min of play | existing (`ui.tempo.normal.desc`) |
| Section title | Що тут інакше | What's different here | existing (`onb.diff.title`) |
| Difference 1 | **Гра на час.** {limit} хв за годинником, потім «Останній раунд»; перемагає капітал, а не лише банкрутство суперників. | **Timed games.** {limit} min on the clock, then a final round; net worth wins, not only bankrupting everyone. | existing (`onb.diff.1.*`) |
| Difference 2 | **Будуєш вільно, але по рівню.** До 3 рівнів на об'єкт без рівномірності по групі, проте не більше 1 рівня на об'єкт за коло. | **Build freely, one level at a time.** Up to 3 levels per property with no even-building rule, but one level per property per round. | existing (`onb.diff.2.*`) |
| Difference 3 | **Чесні обміни.** Кожна сторона отримує ≥{rules.tradeMinShare} вартості, не більше 1 власності з кожного боку. | **Fair trades.** Each side gets ≥{rules.tradeMinShare} of the value, at most one holding each way. | existing (`onb.diff.3.*`) |
| How you play | Грай у браузері: комп'ютер або телефон, без встановлення. Клич друзів посиланням; вільні місця займуть боти. | Play in your browser, on a computer or a phone, with nothing to install. Invite friends with a link; bots take the empty seats. | DRAFT |
| Fair play | Купити можна лише вигляд. Скіни не змінюють правил, шансів і результату. | Only looks are for sale. Skins never change the rules, the odds or the result. | DRAFT (state.md: cosmetics only; principles: fair by design). No prices on the page |
| Waitlist title | Закрита бета — за запрошеннями | The closed beta is by invitation | DRAFT |
| Waitlist text | Залиш пошту, і ми надішлемо запрошення, коли з'явиться місце. | Leave your email and we'll send an invite when a seat opens. | DRAFT |
| Field label | Пошта | Email | existing (`ui.account.email`) |
| Consent checkbox, not pre-ticked | Мені є 18 років. Я погоджуюся отримати на цю адресу запрошення до закритої бети Rollisle і одне повідомлення про запуск. | I am 18 or older. I agree to receive an invitation to the Rollisle closed beta and one launch notice at this address. | DRAFT, legal text: Pasha, and the lawyer when available |
| Button | Хочу запрошення | Request an invite | DRAFT |
| After sign-up | Готово. Запрошення прийде на пошту. Відписатися можна одним листом. | Done. Your invite will come by email. One email is enough to unsubscribe. | DRAFT |
| Already on the list | Ця адреса вже у списку | This address is already on the list | DRAFT |
| Bad address | Перевір адресу | Check the address | DRAFT |
| Age line | Гра для 13+ | This game is for ages 13+ | DRAFT (shortened from `onb.age.blocked`) |
| Footer | Ralevio · Приватність · Контакт | Ralevio · Privacy · Contact | DRAFT; the privacy notice and the contact address are Pasha's |
| Link preview (OG) | Rollisle — онлайн настільна гра з друзями | Rollisle: an online board game with friends | DRAFT |

Not on the page: prices, a shop, the names of other games, a countdown or «only N seats left» (no fake scarcity), a «Play now» button that does not lead to play.

Search keywords are not part of this test (no search ads, the page is not submitted to search engines during the run). The keyword list belongs to `landing.md` and `store-listing.md`.

## 10. Measurement

Counting rules are fixed before the run and are not changed after seeing data (прийнято за дорученням Pasha).

**Paid visitor.** One load of the landing that (a) arrives with the campaign tag of a paid ad in the URL (`utm_source`, `utm_campaign`, `utm_content` = creative), and (b) runs the page script. The script adds 1 to an anonymous counter and then removes the tag from the address bar, so a reload or a shared link is not counted again. No cookie, no device storage, no identifier, no IP is kept. A visitor who clicks two different ads is counted twice; this cannot be removed without an identifier and it lowers the measured conversion slightly, never raises it.

**Conversion.** One accepted waitlist entry: a syntactically valid email not yet on the list, with the consent box ticked by the visitor, submitted in a page view that was counted as a paid visitor. The page keeps the campaign tag in memory until the form is sent, so the sign-up adds 1 to a second anonymous counter with the same campaign and creative.

**Conversion rate** = conversions ÷ paid visitors, pooled over the whole round. This is the gate number. Per creative it is reported as a hint only (section 7.4).

**Reported next to it, never instead of it:** link clicks and spend from the ad platform's own export (cross-check: paid visitors should be 60–100% of link clicks; a ratio outside that range means the counter or the ads are broken and the round is paused); confirmed addresses, if a confirmation email is available; organic visits and sign-ups (no tag), kept in separate counters and excluded from the gate number.

**Tool.** First-party counters only, in the pattern the project already uses for `age_gate_blocked` and `consent` (spec 100, decision 2: `analytics_counters(day, name, platform, n)`): rows of day, counter name (`landing_paid_visit`, `landing_paid_signup`, `landing_organic_visit`, `landing_organic_signup`), campaign, creative, language, count. No third-party analytics, no Meta Pixel or other ad-platform script on the page.

- Consequence of no pixel: the campaign is optimised for link clicks, not for sign-ups, so the platform will not look for people likely to convert. This makes 10% harder to reach and keeps personal data out of the ad platform.
- Paid EU-hosted analytics (for example Plausible, about $9 a month by third-party price lists, [Seline, August 2026](https://seline.com/blog/plausible-analytics-pricing)) is not needed and would take 9% of the budget.

**Privacy and consent.**

- Analytics: counters only, no personal data, stored in the EU on infrastructure the studio controls (principles; spec 100, decision 1). Whether anonymous aggregate counting without consent is allowed is already an open lawyer question (texts-v1 §10); the project counts `age_gate_blocked` and `consent` this way today. If Pasha or the lawyer says no, the fallback is the ad platform's link-click number as «paid visitors», which overstates visitors and so understates conversion.
- Email: collected only with the visitor's own tick, for the purpose written next to the box (one closed-beta invite, one launch notice). Stored in the EU, in a table with the email, language, consent time and the consent text version; no campaign tag next to the email. Not used for anything else, not shared, not uploaded to an ad platform. Unsubscribe and deletion by one email to the contact address; the list is deleted if the game is killed, and at the latest 12 months after the last invite (DRAFT retention, to be aligned with `docs/privacy/retention.md` and the lawyer).
- A short privacy notice has to be live on the page before the first ad: who collects (the legal person or Pasha as an individual: Pasha's decision), what, why, where, how long, how to delete. This is a legal text; an agent can draft it, Pasha approves and publishes it.
- Age: ads targeted 18+; the form asks for an 18+ confirmation. No birth date is collected. Children are not targeted; the page states the game's 13+ rating.
- Logs: the web server must not keep IP addresses of landing visitors beyond what is needed to stop abuse; the form has a rate limit (same approach as #70).

**Evidence.** After each round Pasha provides: the ad platform export (CSV) and a screenshot of the campaign summary with spend, impressions and link clicks; a dump of the four counters by day and creative; the number of rows in the waitlist table (a count, not the addresses). Suggested place: `docs/studio/growth/evidence/round-N/`. No email addresses in the repo.

## 11. Thresholds and how they are read

The thresholds are G2's; this plan adds none.

| Result of a round with ≥ 300 paid visitors | Reading | Next step |
| --- | --- | --- |
| Conversion ≥ 10% (≥ 30 of 300) | G2 validation condition met for the tested audience | The gate report recommends «go» on this condition; Pasha decides |
| 5% ≤ conversion < 10% | Neither pass nor kill | One creative iteration (round 2) inside the budget; if round 2 is also in this band, the report recommends «iterate» or «pivot» with the numbers, and Pasha decides |
| Conversion < 5% in round 1 | Kill rule not yet met: it needs 2 creative iterations | Round 2 with reworked creatives |
| Conversion < 5% after the second creative iteration | G2 kill condition met | The gate report says so; Pasha decides |

A round stopped below 300 paid visitors is reported with its interval from section 7.4 and the words «below the G2 sample»; it does not pass or kill by itself.

Open point for Pasha (section 14, Q4): whether «after 2 creative iterations» means two rounds in total or the first round plus two more. The plan and the budget above assume two rounds in total.

## 12. Preconditions

Only Pasha can do these; nothing is spent or published before they are done.

| # | What | Why | Reference |
| --- | --- | --- | --- |
| P1 | Decide the open questions of section 14 | They change the build and the budget | |
| P2 | Recorded 18.12.2026: the landing goes on ralevio.com first, no Rollisle domain for now (section 14, Q5). Was: buy the Rollisle domain and take the handles, or record that the landing goes on the studio domain first | Р7-П4: domain and handles before the first public mention; an ad is a public mention | spec §16, issue #124, release checklist row 12 |
| P3 | Approve and publish a privacy notice for the waitlist; decide who the data controller is | Emails are personal data; legal text | principles «Escalate to Pasha»; Р7-П3; issue #123 |
| P4 | Decide whether the lawyer sees the notice and the skin names before the ad, or after | Р7-П3 puts the lawyer at step 8; this test is earlier and public | spec §16 |
| P5 | Create the ad account (Meta Business), add a payment card with its own limit, set the account spending limit; add a VAT ID if one exists | Accounts and money; 20% VAT applies to accounts without a registered business | section 6 |
| P6 | Review every DRAFT line of sections 8 and 9 | Anything public in the studio's name | principles |
| P7 | Start the campaign, and stop it, by hand | Running ads and spending money are Pasha's | role definition |
| P8 | Provide the exports and screenshots after each round | The results section accepts nothing else | section 10 |

Work for other roles before the run (through the main session, not started by this plan): engineering — spec and build of the landing, the counters and the waitlist store, with `/security-review`; playtest-qa or art-director — capture of the gameplay footage from the build; growth — `creatives/` briefs and `landing.md` after Pasha's review of the drafts; skins — `ua` name checks if concept 5 is wanted.

## 13. Timeline

Day 0 is the day Pasha finishes P1–P4. Calendar note: ad prices are highest in November–December and lowest in January in the one monthly series found (section 6), so the first ad day should not be before January 2027.

| When | What | Who |
| --- | --- | --- |
| Before day 0 | Decisions P1–P4; review of the draft copy (P6) | Pasha |
| Days 1–7 | Landing, counters and waitlist store built and reviewed; footage captured; creative briefs and three round-1 creatives prepared; a dry run with test tags proves both counters count and the tag is removed | engineering, playtest-qa, growth |
| Day 8 | Ad account, card, limits (P5); campaign prepared as a draft in the ad account from the prepared texts | Pasha, with the growth hand-off sheet |
| Days 9–18 | Round 1: about 10 days at ≈ $8 a day with VAT, cap $80. Check after the first $15 (section 7.5) | Pasha starts and stops; growth and analyst read the numbers Pasha provides |
| Days 19–21 | Exports in; results section filled; reading per section 11 | Pasha (exports), growth, analyst |
| Next calendar month, only if needed | Round 2 with reworked creatives, cap ≤ $90, same counting rules | same |
| After the last round | Numbers go into the G2 gate report prepared by the producer; Pasha decides | producer, Pasha |

If the cost guard trips, round 1 continues in the next month's budget and every later row moves by a month.

## 14. Decisions on the open questions (18.12.2026)

No question is open. «Pasha» = his own answer on a decision card in the project thread; «on behalf» = recommended option taken on Pasha's behalf by the project assistant, open to his review.

- Q1 Geography: A. Ukraine only, Ukrainian-language, 300 visitors per round · on behalf.
- Q2 Test type: A. landing with a closed-beta waitlist · on behalf.
- Q3 Conversion: A. a submitted valid, new email with consent; confirmed addresses are reported next to it · on behalf.
- Q4 «After 2 creative iterations»: A. two rounds in total · on behalf.
- Q5 Where the landing lives: **C. on ralevio.com, without buying a Rollisle domain now** · Pasha.
- Q6 Lawyer before the first ad: A. run with conservative defaults; the lawyer stays before the public launch (step 8) · Pasha.
- Q7 Age of the test audience: A. 18+ in ads and in the form · on behalf.

**What Q5 = C changes in this plan** (it overrides the earlier sections where they differ):

- The Rollisle domain purchase (#124) is no longer a precondition of the first ad; P2 in section 12 is met by this decision. Handles and the domain stay on the release checklist (row 12) for the public launch.
- Accepted risk, recorded at Pasha's decision: ads show the name «Rollisle» while the domain is not held, so it may be taken by someone else (the risk Р7-П4 warns about).
- Budget maths (section 7): the month of the first round has no domain cost, so the whole month's allowance can go to ads and other running costs; the cap of $100 a month stays.
- The landing, its counters and the waitlist store are built in the studio site, repo `rarpavel/ralevio-site` on Vercel, not in this repo. That work is not started and is outside this plan's reach: it needs its own task in that repo, with a security review of the waitlist (email with consent, EU storage). Section 10's counting rules stay the same wherever the page lives.
- Footer and privacy notice of the landing follow ralevio.com; the notice for the waitlist is still Pasha's to approve and publish.

## 15. Results

**The test has not run. Everything below is empty on purpose.** Fill only from Pasha's exports and screenshots (section 10), with a link to each file. Do not estimate, round up, or carry numbers over from the plan.

### 15.1 Run log

| Round | Dates (start–end) | Geography and language | Channel | Landing version (commit) | Counting rules changed? | Started and stopped by |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
| 2 | | | | | | |

### 15.2 Spend

| Round | Spend without VAT | VAT | Spend total | Other costs this month (domain, hosting, email) | Total against $100 | Evidence (file) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
| 2 | | | | | | |

### 15.3 Funnel, pooled (the gate number)

| Round | Impressions (ad platform) | Link clicks (ad platform) | Paid visitors (counter) | Paid visitors ÷ link clicks | Conversions (counter) | **Conversion rate** | 95% interval | Confirmed addresses (if available) | Cost per paid visitor | Cost per conversion | Evidence (files) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | | | | | | |
| 2 | | | | | | | | | | | |

### 15.4 Per creative (hint only)

| Round | Creative (concept #, format, file) | Impressions | Link clicks | CTR | CPC with VAT | Paid visitors | Conversions | Conversion rate | 95% interval |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | | | | |
| 1 | | | | | | | | | |
| 1 | | | | | | | | | |
| 2 | | | | | | | | | |
| 2 | | | | | | | | | |
| 2 | | | | | | | | | |

### 15.5 Outside the gate number

| Round | Organic visits | Organic sign-ups | Waitlist rows in total (count only) | Invited to the playtest | Played a first roll | Unsubscribes or deletion requests |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
| 2 | | | | | | |

### 15.6 Estimates replaced by real numbers

| Estimate in the plan | Planned value | Real value | Source |
| --- | --- | --- | --- |
| Cost per click, Meta Ukraine, with VAT | $0.09–0.36, planning $0.20 | | |
| Share of clicks that load the landing | 75% | | |
| Domain price per year | $10–15 | | |
| Email sending cost | unknown | | |

### 15.7 Deviations and incidents

Anything that departed from this plan (paused days, rejected ads and the reason given, changed text, broken counter, cost guard tripped), with dates.

- 

### 15.8 Reading against G2

To be written by the growth agent and the analyst after the evidence is in; the recommendation is not a gate decision.

- Sample reached (≥ 300 paid visitors per round): 
- Conversion against 10% and 5%: 
- Creative iterations completed: 
- Limits of the evidence (geography, age, optimisation for clicks): 
- Recommendation for the gate report (go / iterate / pivot / kill) and why: 

## 16. Sources

Opened or searched on 18.12.2026. Pages marked «snippet» could not be opened (403 or 404) and were read only through search-result summaries.

- Meta CPC, United States and gaming: [Superads US](https://www.superads.ai/facebook-ads-costs/cpc-cost-per-click/united-states), [Superads gaming](https://www.superads.ai/facebook-ads-costs/cpc-cost-per-click/gaming); Ukraine page without numbers: [Superads Ukraine CPM](https://www.superads.ai/facebook-ads-costs/cpm-cost-per-mille/ukraine).
- Meta traffic averages (snippet): [WordStream 2026](https://www.wordstream.com/blog/facebook-ads-benchmarks-2026), [Search Engine Land](https://searchengineland.com/facebook-ad-costs-fall-as-traffic-and-lead-performance-improves-report-488433).
- Meta CPM by country: [Stackmatix, 06.09.2026](https://stackmatix.com/blog/facebook-ads-cpm-by-country-2026); Ukraine CPM $1.50–3.00 (snippet, 404 on opening): adligator.com/blog/meta-ads-cpm-by-country-benchmarks.
- Meta and VAT in Ukraine: [vatupdate, 14.08.2026](https://www.vatupdate.com/2026/08/14/ukraine-meta-ads-vat-rules-for-advertisers/), [Kyiv Independent](https://kyivindependent.com/ukraine-imposes-additional-taxes-on-foreign-tech-what-changes-for-google-facebook-users).
- Reddit: [Stackmatix cost guide 2026](https://stackmatix.com/blog/reddit-ads-cost-guide-2026), [Stackmatix minimum spend, 09.03.2026](https://www.stackmatix.com/blog/reddit-ads-minimum-spend), [Benly](https://benly.ai/learn/reddit-ads/reddit-ads-cost-benchmarks), [Webtonic](https://www.webtonic.io/blog/fintech-reddit-ads-statistics).
- TikTok: [TikTok Ads help, budgets](https://ads.tiktok.com/help/article/budget?lang=en), [Metricool](https://metricool.com/tiktok-ads-cost/), [Triple Whale](https://www.triplewhale.com/blog/tiktok-benchmarks).
- Telegram Ads: [tgmetrics](https://tgmetrics.org/telegram-cpm), [tgads](https://tgads.net/hub/telegram-ads-cost).
- Waitlist conversion context: [Mean CEO](https://blog.mean.ceo/startup-waitlist-conversion-statistics/), [getlaunchlist](https://app.getlaunchlist.com/tools/waitlist-benchmark).
- Analytics price reference: [Seline on Plausible pricing, August 2026](https://seline.com/blog/plausible-analytics-pricing).
- Project documents: `docs/studio/state.md`, `docs/market-legal-research.md`, `docs/product/spec.md` (D74, D186, D210, D213, Р7-П3, Р7-П4), `docs/product/texts-v1.md` (§4.1, 4.2, 4.4, 4.13, 4.35, 4.40, 4.60, §10), `docs/product/neutral-skin.md`, `packages/skins/packs/island/0.2.0/manifest.json`, `packages/skins/packs/ua/0.1.0/manifest.json`, `docs/specs/100-analytics.md`, `docs/ops/costs.md`, `ops/budget.json`, `docs/ops/playtest.md`, `docs/release/checklist.md`.
