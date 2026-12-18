# Rollisle: playtest for G3 (stage 3 Prototype)

Status: **plan written 18.12.2026; the playtest has not been run.** Part 2 (report) is an empty structure. Nothing in it may be filled from memory or estimated: every number comes from a session log row, a form answer or a query result.

**(прийнято за дорученням Pasha)** marks a decision taken by the playtest-qa agent on Pasha's delegation; Pasha can change any of them before the first session.

Sources: [pipeline G3](#g3-criteria-and-how-each-is-measured) (playbook `pipeline.md`, plugin 0.1.1), [state.md](state.md), [ops/playtest.md](../ops/playtest.md), [specs/59](../specs/59-stage-a-calibration.md), [specs/98 report](../specs/98-bot-calibration-report.md), [specs/95](../specs/95-first-game-preset.md), [specs/99](../specs/99-invites.md), [specs/100](../specs/100-analytics.md), spec v9 §12 (D74), §16в step 2.

# Part 1. Plan

## 1. Goal

Answer the G3 question with people who are not the studio: do they finish a session of Rollisle and want another one, on the build that is on the playtest server, without anyone explaining the game to them.

Gate thresholds (playbook `pipeline.md`, no override in [state.md](state.md)):

- Pass when all: ≥ 5 outside playtesters; ≥ 60% finish a session; ≥ 40% say they would play again unprompted; no fair-play violation.
- Kill when any: most playtesters stop before the core loop repeats once; the fun depends on a feature outside scope.

Secondary goal: collect what the bot simulator could not measure ([section 9](#9-secondary-observations-calibration-items-deferred-to-people)). Secondary items never change the G3 numbers.

Out of scope: balance conclusions (5–10 people give no statistical power), device performance budgets ([release checklist](../release/checklist.md) rows 4–5), the G2 validation test.

## 2. Who

Recruiting is Pasha's job. This section says only who qualifies and how many.

- **Outside the studio** = not Pasha, and nobody who wrote, reviewed or read the spec, the code or the prototypes. A person Pasha has already explained the rules to does not count.
- **Adults only (18+)** (прийнято за дорученням Pasha). The game's own age step stays as it is; this is a rule of the playtest, so no minor's data is handled before the lawyer's answers (#123).
- Language: reads Ukrainian or English (the UI has both, #118).
- Mix to aim for, in a group of 8: at least 3 who do not play board games regularly; at least 3 on a phone and at least 2 on a desktop browser; at least 3 who are not Pasha's close friends (friends of friends, colleagues' acquaintances), because close friends tend to answer politely.
- **How many: invite 10–12, aim for 8 sessions, minimum 5.** With 5 people each person is 20 percentage points: 3 of 5 finishing is exactly 60%, 2 of 5 is exactly 40%, so one no-show or one broken session decides the gate. 8 sessions leave room for that. The 10–12 figure assumes that up to a third of invited people do not show up; this is a planning assumption, not a measured rate.
- No payment and no gifts for taking part ([section 12](#12-cost)).

## 3. Session formats

A **session** is one participant's first contact with the game: from opening the link to the end of the unprompted window after their first match ([section 6](#6-g3-criteria-and-how-each-is-measured)).

| | A. Room with a host | B. Alone with bots |
| --- | --- | --- |
| Setup | Pasha creates a room on the playtest server with default settings and invites 2–3 participants; bots fill the rest. Voice call for the whole session. | The participant gets the site link and a time slot of their choice; no call. The new-player path leads to the «Перша гра» preset (20 min, 3 easy bots, no turn timer, [specs/95](../specs/95-first-game-preset.md)). |
| What it tests | The product promise «fun with people you know»; joining a room; trade and auction between people; the 40-min default for rooms with newcomers | Onboarding without help; the solo first game; whether the game holds a stranger with nobody watching |
| Observation | Live: Pasha hears and sees table behaviour | None live: server data plus the form |
| Weak side | Pasha at the table is a social pressure to stay and to be polite | Nobody sees why a person left |
| Length | ≈ 75 min: 10 intro, 40-min limit (≈ 53 min real time on 4 players by the simulator, [specs/59](../specs/59-stage-a-calibration.md)), 10 after | ≈ 35 min: 20-min limit plus onboarding and the form |

**Recommended: both** (прийнято за дорученням Pasha). Two A sessions with 3 participants each (6 people), then 3–5 B sessions. A is the main format because the game is built around rooms with friends; B checks that the result does not depend on Pasha being present. The report gives every G3 number in total and per format; the gate uses the total.

Rules for format A so that Pasha's seat does not bend the result:

- Pasha's seat is never counted as a playtester.
- Pasha plays at an ordinary pace, does not offer trades first, does not explain rules, and never presses the rematch button or proposes another match.
- Pasha stays in the room and on the call, silent, for the whole unprompted window.
- Default room settings; no edits by the host.

Pilot: one A session's technical dry run by Pasha alone on two devices (phone + desktop) the day before. If the script or the form changes after the first real session, that session still counts and the change is written under «Deviations» in the report.

## 4. Facilitator script

Lines shown or said to participants are in Ukrainian with an English version. Everything else here is an instruction to the facilitator. The facilitator never uses the words «подобається», «цікаво», «весело», «класно» (like, interesting, fun, great) before the form is submitted, and never names a feature the participant has not found.

### 4.1 Before the session (both formats, in the invitation thread or at the start of the call)

Consent text: [section 11](#11-privacy-and-consent). No session starts without a recorded «так».

Then:

> UK: «Це рання версія гри. Мені треба побачити, як вона працює для людини, яка бачить її вперше. Я не перевіряю тебе: якщо щось незрозуміло, це проблема гри. Під час гри я не підказуватиму. Можна зупинитися будь-коли, пояснювати причину не треба.»
>
> EN: “This is an early version of a game. I need to see how it works for someone who sees it for the first time. I am not testing you: if something is unclear, that is the game's problem. I will not give hints while you play. You can stop at any moment, no explanation needed.”

### 4.2 Start

Format A:

> UK: «Ось посилання на кімнату. Відкрий його на тому пристрої, на якому тобі зручно, і роби те, що вважаєш за потрібне.»
>
> EN: “Here is the link to the room. Open it on whichever device suits you and do whatever you think you should.”

Format B:

> UK: «Ось посилання. Відкрий його, коли матимеш близько пів години, і роби те, що вважаєш за потрібне. Коли вирішиш, що закінчив(ла), заповни форму за другим посиланням. Форму не відкривай до того.»
>
> EN: “Here is the link. Open it when you have about half an hour and do whatever you think you should. When you decide you are done, fill in the form at the second link. Please do not open the form before that.”

### 4.3 During the match (format A)

- Say nothing about rules, strategy or the interface.
- If a participant asks how something works, answer once:

  > UK: «Зроби так, як зробив(ла) би без мене.» / EN: “Do what you would do if I were not here.”

- If a participant is stuck for more than 2 minutes and cannot continue at all, note the time and the screen, then give the smallest possible help. That session is marked «assisted» in the log.
- If a participant wants to leave, do not ask them to stay. Say only:

  > UK: «Добре, дякую.» / EN: “All right, thank you.”

- A technical failure (disconnect, frozen screen, server restart): write down the time and what the participant saw. Do not restart the match for them unless they ask.

### 4.4 After the match: the unprompted window

When the results screen appears, the facilitator stays silent for **90 seconds** and writes down, per participant, what they do and say. No question, no comment, no rematch press by the facilitator.

Then one open question, the same for everyone:

> UK: «Що скажеш?» / EN: “What do you say?”

Write the answers down as said. Follow up only with:

> UK: «Розкажи більше.» / EN: “Tell me more.”

Then send the form link. The direct question about playing again exists only in the form, after the open questions.

### 4.5 Never

- «Тобі сподобалося?», «Зіграєш ще?», «Правда, зручно?» or any question that contains its own answer.
- Explaining what a participant «should have done».
- Defending the game or promising fixes.
- Reminding a format B participant to come back to the game after their session (it would void the return signal in [section 6](#6-g3-criteria-and-how-each-is-measured)).

## 5. What to observe

Session log, one row per participant, filled during format A and reconstructed from server data and the form for format B. Participants appear only as P1…Pn.

| What | How it is noted |
| --- | --- |
| Time from opening the link to the first roll | minutes; where the participant paused longest (language, age, nick, waiting room, role, goal card) |
| First point of confusion | screen and the participant's words |
| Questions asked aloud | verbatim, with the round |
| Moments of visible emotion (laugh, swearing, silence, phone put down) | what happened in the game at that moment |
| Trades and auctions between people | who started, whether it completed, anything said |
| Hints with a button | shown / used / ignored / closed, per hint ([section 9](#9-secondary-observations-calibration-items-deferred-to-people)) |
| Attempts to do something the UI does not do (swipe to roll, drag a token, tap a cell for info) | what was tried |
| Waiting | what the participant does on other players' turns (watches, opens another app, talks) |
| Leaving | round, screen, last action, words if any |
| Technical problems | time, device, what was seen |
| After results | exactly what the participant did and said in the 90 seconds |

## 6. G3 criteria and how each is measured

### 6.1 Outside playtesters (≥ 5)

Counted: a person who fits [section 2](#2-who), gave consent, and opened the link during their session. People who accepted the invitation and never opened the link are no-shows: listed, not counted. This number is the denominator N for the two percentages below.

### 6.2 «Finished a session» (≥ 60%)

**Definition** (прийнято за дорученням Pasha): the participant reached the results screen of their first match, also as a bankrupt or after surrendering in the game; leaving the match (closing the tab, going back to the hub, a bot playing the rest of their seat) does not count. This is the spec's own «завершена партія» (D156) and the D74 target «дограна перша партія ≥ 60%», so G3 and the later beta number mean the same thing.

Edge cases, decided in advance:

| Case | Counts as finished? |
| --- | --- |
| Bankrupt, stays to the results screen (watching or not) | yes |
| Bankrupt, closes the game before the match ends | no |
| Disconnects, comes back, reaches results | yes |
| A bot substitute played part of the seat and the participant came back and reached results | yes, marked «substituted» |
| Match could not be finished because of a bug or a server failure | **no**, and marked «technical»; the report shows the percentage both with and without these sessions, the gate uses the one with them |
| Session marked «assisted» ([4.3](#43-during-the-match-format-a)) | yes, marked «assisted»; reported separately |
| Opened the link, never started a match | no |

**Sources, in order of authority:** (1) format A: the facilitator saw the results screen on the call or the participant confirmed it; (2) server data: [query Q1](#63-what-is-measured-automatically-and-what-is-not); (3) form question 3. If the sources disagree, the session is «not finished» until Pasha resolves it with the participant.

### 6.3 What is measured automatically and what is not

- **Product analytics do not run on the playtest server today.** The server collects events only with a database and `ANALYTICS_PID_KEY` (`packages/server/src/main.ts`, lines 130–134); `deploy/playtest/compose.yml` does not pass that variable. So `game_start`, `game_end`, `rematch` and the invite funnel of [specs/100](../specs/100-analytics.md) are not written there.
- Even with analytics on, `pnpm --filter @rollisle/server metrics` would not show this playtest: it reads the 8 complete ISO weeks **before** the current one (`packages/server/src/analytics/metrics.ts`, `metricsWindow`), counts only players who pressed «Погодитися» on the consent screen, and needs data in all 8 weeks for a verdict.
- No call site for the client events `hint_shown`, `hint_action`, `app_open`, `onboarding_step`, `game_leave` was found in `packages/client/src` (grep over non-test files, 18.12.2026). Their Zod schemas exist on the server; treat them as not collected until engineering confirms.
- **What does exist on the playtest server:** the match tables of the game itself (`matches`, `match_seats`, `match_results`, `journal`; `packages/server/src/db/schema.ts`), reachable read-only through the SQL console in [ops/playtest.md](../ops/playtest.md). They hold no names or e-mails (guest accounts).

So for this playtest: **facts about play come from the match tables, facts about people come from observation and the form.**

Draft queries (read-only; an agent must run them against a local database with a played match before the first session, see [section 10](#10-readiness-checklist); they have not been executed yet):

```sql
-- Q1. Matches of the playtest window: status, real duration, limit, preset.
select m.id, m.code, m.status, m.settings->>'preset' as preset,
       m.settings->>'limitMin' as limit_min, m.started_at, m.finished_at,
       round(extract(epoch from (m.finished_at - m.started_at)) / 60) as real_min,
       m.server_build
from matches m
where m.created_at >= :from and m.created_at < :to
order by m.created_at;

-- Q2. Human seats: own rolls (core loop repeats), substituted turns, result row.
select s.match_id, s.seat, s.turns_total, s.turns_substituted,
       (select count(*) from journal j
         where j.match_id = s.match_id and j.actor = s.seat and j.action->>'type' = 'ROLL') as rolls,
       r.place
from match_seats s
left join match_results r on r.match_id = s.match_id and r.seat = s.seat
where s.bot_level is null
  and s.match_id in (select id from matches where created_at >= :from and created_at < :to);

-- Q3. People who played more than one match in the window (behavioural «again»), by seat order in time.
select s.user_id, count(*) as matches, min(m.created_at) as first_match, max(m.created_at) as last_match
from match_seats s join matches m on m.id = s.match_id
where s.user_id is not null and s.bot_level is null
  and m.created_at >= :from and m.created_at < :to
group by s.user_id having count(*) > 1;

-- Q4. Timeouts by scope (D251), per match.
select j.match_id, j.action->>'scope' as scope, count(*)
from journal j
where j.action->>'type' = 'SYS_TIMEOUT'
  and j.match_id in (select id from matches where created_at >= :from and created_at < :to)
group by 1, 2;
```

`user_id` values stay on the VPS and in Pasha's private notes; the report uses P1…Pn only ([section 11](#11-privacy-and-consent)). Linking a participant to a seat: format A by the room code and seat order Pasha sees; format B by the time slot (one participant per slot).

### 6.4 «Would play again, unprompted» (≥ 40%)

**Definition** (прийнято за дорученням Pasha): the participant shows or says that they want another match **before anyone from the studio has mentioned playing again**. One of the following is enough, and the report names which one for each participant:

| Code | Signal | Source |
| --- | --- | --- |
| U1 | Starts or asks for another match on their own in the 90-second window or later in the session: is the **first** to press the rematch button; starts a new match from the results screen or the hub; creates a room or an invite | format A: observation; format B: [query Q3](#63-what-is-measured-automatically-and-what-is-not) and form question 5 |
| U2 | Says it on their own before the form: wants another match, asks when they can play again, asks for the link to play with their own people | facilitator's verbatim note with the time |
| U3 | Writes it on their own in form question 2 or 5, which do not mention playing again | form |
| U4 | Comes back and starts a match on a later calendar day without any reminder, before the report cut-off (7 days after the last session) | [query Q3](#63-what-is-measured-automatically-and-what-is-not) |

Not counted for G3, reported separately:

- answers to the direct form question 8 («prompted»);
- pressing rematch **after** another participant started the rematch counter («followed a peer»): shown in its own column, because the prompt came from the table, not from the participant;
- anything said after the facilitator or the form mentioned playing again;
- polite general praise without a wish to play («нормально», «цікава гра»).

Percentage = participants with at least one of U1–U4 ÷ N.

### 6.5 «No fair-play violation»

The studio principle: nothing a player can buy changes rules, odds or outcomes; sessions end on time; no dark patterns (playbook `principles.md`, «Product»). For this playtest a **violation** is any confirmed case of:

| Code | Violation | How it is checked | Who |
| --- | --- | --- | --- |
| F1 | Anything for money is reachable: a price, a store screen, a paid offer, or a paid item that changes rules, odds or outcomes | `SHOP_ENABLED` is not set on the playtest server ([section 10](#10-readiness-checklist)); facilitator and form note any price seen | agent (config), Pasha (observation) |
| F2 | A seat has an advantage that does not come from the rules: the host or any player sees hidden state (deck order, others' trade offers, auction passes), or host settings favour a seat | default settings in format A; any participant report is reproduced by an agent on the same build | agent |
| F3 | The match did not follow the rules: money appears or disappears outside bank payments (D1), or replaying the match journal through the engine does not give the stored result | an agent replays the journal of every playtest match and checks the money invariant; if no command exists for a stored match, that is an engineering task to do before the report | agent |
| F4 | The session does not end on time: real duration above the emergency limit of 2.5 × the time limit (D220, [specs/59](../specs/59-stage-a-calibration.md)) | [query Q1](#63-what-is-measured-automatically-and-what-is-not) | agent |
| F5 | A dark pattern on any screen a participant saw: pre-ticked consent, a «no» option styled to shame or hide, fake scarcity, a hidden cost | facilitator notes; agent reviews the screens named | agent + Pasha |

**Perceived unfairness** («кубики підкручені», «бот бачить мої карти», «мене обдурили») is recorded for every participant who says or writes it (form question 6). It becomes a violation only if an agent confirms it under F2 or F3 from the journal. Unconfirmed, it goes to «Top issues» with its count, because a game that feels unfair fails with players even when it is fair.

Any confirmed F1–F5 fails the criterion, whatever the other numbers are.

### 6.6 Kill criteria

- **«Most playtesters stop before the core loop repeats once.»** Core loop here: roll → move → resolve the cell (buy, auction, pay, card) → end turn. «Repeats once» = the participant made **at least 2 rolls of their own** (прийнято за дорученням Pasha). Measured by `rolls` in [query Q2](#63-what-is-measured-automatically-and-what-is-not), cross-checked with the session log. The criterion fires when more than half of N have fewer than 2 own rolls. Sessions that ended on a technical failure are shown separately.
- **«The fun depends on a feature outside scope.»** Not a number. The report lists every wish or complaint that points to something outside the MVP scope of spec v9 (for example real-money stakes, a rule the spec excludes), with the count of participants, and states whether the participants who wanted to play again named such a feature as the reason. The analyst or Pasha judges it at the gate.

## 7. Post-session form

One form, Ukrainian with an English version of every question. Technical requirements: no sign-in, no e-mail collection, no name field; questions 2–7 on the first page and questions 8–12 on the second, so the direct question is not visible while the open ones are answered; the consent box is not pre-ticked. The tool is Pasha's choice ([section 12](#12-cost)).

**Page 1**

0. ☐ UK: «Я погоджуюся, що мої відповіді буде використано для покращення гри. Їх зберігатимуть без мого імені.» / EN: “I agree that my answers will be used to improve the game. They will be stored without my name.” (required)
1. UK: «Код учасника (його дав організатор)» / EN: “Participant code (given by the organiser)” (short text)
2. UK: «Розкажи своїми словами, як це було.» / EN: “Tell us in your own words how it went.” (long text)
3. UK: «Чим закінчилася твоя перша партія?» / EN: “How did your first match end?”
   - UK: «Дійшов(ла) до екрана з підсумками» / EN: “I reached the results screen”
   - UK: «Вийшов(ла) раніше» / EN: “I left earlier”
   - UK: «Щось зламалося» / EN: “Something broke”
   - UK: «Не впевнений(а)» / EN: “Not sure”
4. UK: «Якщо вийшов(ла) раніше або щось зламалося: що саме сталося?» / EN: “If you left earlier or something broke: what happened?” (long text, optional)
5. UK: «Що ти зробив(ла) одразу після того, як партія закінчилася?» / EN: “What did you do right after the match ended?” (long text)
6. UK: «Чи було під час гри щось, що ти вважаєш нечесним?» / EN: “Was there anything during the game that you consider unfair?” — UK: «Ні» / «Так: що саме?» · EN: “No” / “Yes: what exactly?”
7. UK: «Що було незрозумілим або заважало?» / EN: “What was unclear or got in your way?” (long text)

**Page 2**

8. UK: «Чи зіграв(ла) би ти ще раз?» / EN: “Would you play again?”
   - UK: «Точно ні» · «Скоріше ні» · «Не знаю» · «Скоріше так» · «Точно так»
   - EN: “Definitely not” · “Probably not” · “Don't know” · “Probably yes” · “Definitely yes”
9. UK: «Якщо так, то з ким?» / EN: “If yes, with whom?” — UK: «Сам(а) з ботами» · «З друзями чи родиною» · «З незнайомими людьми» · «Не грав(ла) би» / EN: “Alone with bots” · “With friends or family” · “With strangers” · “I would not play” (several answers allowed)
10. UK: «На чому ти грав(ла)?» / EN: “What did you play on?” — UK: «Телефон» · «Планшет» · «Комп'ютер»; «Браузер (якщо знаєш)» / EN: “Phone” · “Tablet” · “Computer”; “Browser (if you know)”
11. UK: «Як часто ти граєш у настільні ігри?» / EN: “How often do you play board games?” — UK: «Майже ніколи» · «Кілька разів на рік» · «Щомісяця або частіше» / EN: “Almost never” · “A few times a year” · “Monthly or more often”
12. UK: «Чи можна навести твої слова у звіті без імені?» / EN: “May we quote your words in the report without your name?” — UK: «Так» · «Ні» / EN: “Yes” · “No”
13. UK: «Щось іще?» / EN: “Anything else?” (long text, optional)

Mapping to G3: question 3 → «finished» (cross-check); questions 2 and 5 → U3; question 6 → perceived unfairness; question 8 → «prompted», reported but not counted.

## 8. Bugs

Every bug met in a session is written in the report as reproducible steps with expected and actual result, build (`server_build` from [query Q1](#63-what-is-measured-automatically-and-what-is-not)), device and browser. GitHub issues are filed only when the Producer's task says so.

## 9. Secondary observations: calibration items deferred to people

From [specs/59](../specs/59-stage-a-calibration.md) («Not covered by the simulator») and spec v9 §16в step 2. With 5–10 people these are directional; a default changes only through a change list approved by Pasha (D188).

| Item | Rule in the spec | What this playtest can give | Source |
| --- | --- | --- | --- |
| D15 roll by swipe or tap | check on the prototype; «tap only» setting | No swipe handling was found in `packages/client/src` (grep 18.12.2026), so the roll is a tap today. Observable: how many participants try to swipe, and whether anyone fails to find the roll | session log |
| D63 hints with an action button | if < 50% of hints lead to the action, tune the bot | Count per participant in format A: hints shown, hints whose button was used. Format B has no source until the client events exist ([6.3](#63-what-is-measured-automatically-and-what-is-not)) | session log |
| 40-min default for rooms with newcomers | if < 70% finish, default 20 min | Share of format A participants who finish at the default; real duration | [Q1](#63-what-is-measured-automatically-and-what-is-not), session log |
| «5 matches with friends» (step 2) | 5 matches | Number of matches with ≥ 2 people played in the window | [Q1](#63-what-is-measured-automatically-and-what-is-not), [Q2](#63-what-is-measured-automatically-and-what-is-not) |
| Traveler in duels | index 1.16 at 30 min, «watch in playtests» | Only if a duel happens by itself: role and place. No duels are scheduled for this; the sample cannot confirm or reject an index | [Q2](#63-what-is-measured-automatically-and-what-is-not) |
| D251 slow tables | trigger: > 10% of turns finished by defaults at 30 s | Share of `SYS_TIMEOUT` by scope per match with people | [Q4](#63-what-is-measured-automatically-and-what-is-not) |
| Match length (D74, D236) | median match 35–60 min; simulator: ≈ 53 min real at a 40-min limit on 4 players | Real duration ÷ limit per match | [Q1](#63-what-is-measured-automatically-and-what-is-not) |
| Easy bot in «Перша гра» (D133) | newcomer wins 35–45% | Place of each format B participant; a count, not a rate | [Q2](#63-what-is-measured-automatically-and-what-is-not) |

## 10. Readiness checklist

Nothing below is waived by an agent. «Status» is what was checked on 18.12.2026 while writing this plan.

### Build and server: an agent can verify

| # | Check | Pass when | Status 18.12.2026 |
| --- | --- | --- | --- |
| R1 | Site answers | `GET /` on the playtest host returns 200 | pass (200) |
| R2 | **Invite links open** | `GET /r/{code}` and `GET /c/{id}` return the client page | **fail**: both return 404; `/?room=CODE` returns 200. `deploy/playtest/Caddyfile` serves files only, with no fallback to `index.html`; the host's link from the invites API is `/r/{code}?i={id}` (`packages/client/src/net/invite.ts`). Blocks «join by link» in format A, «Покликати друга» and the rematch link until fixed. Workaround: send `https://<host>/?room=CODE` by hand or dictate the 6-character code |
| R3 | Build under test is known and frozen | the commit on the server (`/var/lib/rollisle/current`, `server_build` in Q1) is recorded in the report; no PR gets the `auto-merge` label during a session window | not checked (GitHub API unreachable from the agent's sandbox) |
| R4 | CI and nightly e2e green on that commit | `ci.yml` green, including the two-tab restart job | not checked (same reason) |
| R5 | A whole match can be played on the live server | one «Перша гра» and one 2-device room match reach the results screen on the frozen build | not checked; needs a browser session against the live server, and R2 first |
| R6 | Queries Q1–Q4 work | each runs on a local database with one finished and one abandoned match and returns the expected rows | not done |
| R7 | Journal replay and money-invariant check for a stored match (F3) | a command exists and passes on a local finished match | not checked |
| R8 | No store | `SHOP_ENABLED` is absent from `deploy/playtest/compose.yml` and from `/opt/rollisle/env` | compose file: absent; the server file is Pasha's to confirm |
| R9 | Guest sign-in limit fits the format | anonymous sign-in is limited to 5 per hour and 20 per day per IP ([specs/70](../specs/70-rate-limits.md)); participants join from their own networks | open: a session with 6 or more new devices behind one Wi-Fi would hit it. Format A as planned (remote, 3 participants + Pasha) does not |
| R10 | Restart behaviour is understood | per the current [ops/playtest.md](../ops/playtest.md): every match is saved and comes back after a restart, players rejoin by themselves; a restart still drops everyone for a few seconds; an update waits while a game is open (retry every 2 min, up to 6 h). Rematch votes and rematch guests live in memory and are lost by a restart ([specs/99](../specs/99-invites.md)) | read; R3 keeps restarts out of session windows |

### Only Pasha can do

| # | What | Why only Pasha |
| --- | --- | --- |
| P1 | Recruit and schedule participants ([section 2](#2-who)) | people |
| P2 | Collect consent and keep the P-code list outside the repo | personal data |
| P3 | Create the form in his own account and check it on a phone | account |
| P4 | Decide whether to fix R2 before the first session or use the `?room=` workaround | scope and timing |
| P5 | Run Q1–Q4 on the VPS after the sessions (SQL console in [ops/playtest.md](../ops/playtest.md)) and hand the output to the agent with `user_id` replaced by P-codes | SSH access |
| P6 | Confirm the running commit and that cloudalert on the same VPS is unaffected before and after | SSH access |
| P7 | Play the dry run on a real phone and a desktop (R5) | devices |
| P8 | Host the format A sessions and keep the session log | presence |
| P9 | Decide whether to switch analytics on for the playtest server (a new secret `ANALYTICS_PID_KEY` on the VPS and a compose change) | secrets |

## 11. Privacy and consent

Principle: collect only after consent, no personal data in analytics or in the report (playbook `principles.md`, «IP and compliance»).

- **Consent first.** Before the link is sent, each participant reads and answers «так» to:

  > UK: «Це закритий тест ранньої версії гри. Під час тесту ми записуємо: твої дії в грі (на сервері, під гостьовим акаунтом без імені та пошти), мої нотатки про те, що відбувалося, і твої відповіді у формі. Дзвінок не записується. У звіті не буде твого імені, ніка чи контактів. Можна відмовитися або зупинитися будь-коли, і на твоє прохання я видалю твої відповіді. Брати участь можуть лише люди від 18 років. Згода?»
  >
  > EN: “This is a closed test of an early version of a game. During the test we record: your actions in the game (on the server, under a guest account with no name or e-mail), my notes about what happened, and your answers in the form. The call is not recorded. The report will not contain your name, nickname or contacts. You can refuse or stop at any time, and on your request I will delete your answers. Only people aged 18 or older can take part. Do you agree?”

- **No recording** of calls or screens (прийнято за дорученням Pasha). Notes only. If Pasha wants recordings, that needs a new consent line and a place to store them; it is his decision.
- **In the repo:** P1…Pn, format, device type, answers, anonymised quotes. Never: names, nicknames, contacts, `user_id`, IP addresses, room codes, screenshots with a nickname.
- **Outside the repo, with Pasha:** the list «P-code ↔ person», deleted after Pasha's G3 decision.
- **Quotes** only from participants who answered «Так» to form question 12, edited only to remove names and identifying details.
- **Deletion on request:** form answers and notes by Pasha; the guest account's match data stays on the playtest VPS under the game's own rules ([privacy/retention.md](../privacy/retention.md)). The game server uses the IP address for rate limits ([specs/70](../specs/70-rate-limits.md)); the consent text above covers «actions in the game on the server».
- The game's own consent screen for analytics may appear to a participant; they answer as they wish. The playtest does not depend on that answer.
- The public privacy policy and ToS do not exist yet (release checklist row 11, #123). Whether a closed test with adults needs more than the consent text above is a legal question, so it is Pasha's to decide ([open questions](#open-questions-for-pasha)).

## 12. Cost

**$0 planned.**

| Item | Cost | Basis |
| --- | --- | --- |
| Playtest server | $0 additional | the VPS is already paid for and shared with cloudalert ([ops/playtest.md](../ops/playtest.md)) |
| Form | $0 | any free form tool in Pasha's existing account; this plan needs no paid feature |
| Call | $0 | any free voice call |
| Participants | $0 | no payment, no gifts, no paid panel |
| Agent work (queries, journal replay, report) | inside the existing agent subscription | no separate purchase |

If fewer than 5 people can be reached without payment, a paid recruiting panel is a new expense against the $100 per month budget in [state.md](state.md) and needs Pasha's decision first; no price is assumed here.

## Open questions for Pasha

1. Format mix. (a) Two rooms with Pasha as host plus 3–5 solo sessions **(Recommended)**; (b) rooms only; (c) solo only; (d) a participant hosts a room for their own friends without Pasha (closest to real use, needs R2 fixed).
2. Invite links return 404 on the playtest server (R2). (a) Fix the Caddy fallback through the normal workflow before the first session **(Recommended)**; (b) run with the `?room=CODE` workaround and note it as a deviation.
3. Analytics on the playtest server. (a) Leave off; use the match tables, observation and the form **(Recommended** for G3: enough for every criterion, no new secret**)**; (b) switch on before the sessions to also get the invite funnel and `game_end`.
4. Report cut-off for the return signal U4. (a) 7 days after the last session **(Recommended)**; (b) report right after the last session, without U4; (c) 14 days.
5. Legal basis of a closed test before the privacy policy exists. (a) Adults only with the consent text of section 11 **(Recommended)**; (b) wait for the lawyer's answer in #123.

# Part 2. Report

**Not filled: the playtest has not been run.** Fill only from the session log, the form export and query output. An empty cell stays empty; «n/a» is written only with a reason.

## Run summary

| | |
| --- | --- |
| Dates of sessions | |
| Build (`server_build`, commit) | |
| Invited / showed up / counted (N) | |
| Format A sessions and participants | |
| Format B sessions | |
| Report cut-off date | |
| Facilitator | |

## Session log

| P | Format | Device, browser | Board games (form q11) | Min to first roll | Own rolls | Finished (yes / no) | Marks (assisted, substituted, technical) | Unprompted signal (U1–U4 or none) | Followed a peer's rematch | Form q8 (prompted) | Perceived unfairness |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | | | | | | | | | | | |
| P2 | | | | | | | | | | | |
| P3 | | | | | | | | | | | |
| P4 | | | | | | | | | | | |
| P5 | | | | | | | | | | | |

## G3 criteria

| Criterion | Threshold | Total | Format A | Format B | Source | Met? |
| --- | --- | --- | --- | --- | --- | --- |
| Outside playtesters (N) | ≥ 5 | | | | session log | |
| Finished a session | ≥ 60% | / N = % | | | log, Q1, Q2, form q3 | |
| — same, without «technical» sessions | (shown, not the gate number) | | | | | |
| Would play again, unprompted (U1–U4) | ≥ 40% | / N = % | | | log, Q3, form q2 and q5 | |
| — by signal: U1 / U2 / U3 / U4 | | | | | | |
| — followed a peer's rematch (not counted) | | | | | | |
| — form q8 «Скоріше так» + «Точно так» (prompted, not counted) | | | | | | |
| Fair-play violations F1–F5 confirmed | 0 | | | | section 6.5 checks | |
| — perceived unfairness (participants) | (shown) | | | | form q6, log | |

## Kill criteria

| Criterion | Result | Evidence |
| --- | --- | --- |
| Participants with fewer than 2 own rolls | / N | Q2 |
| — of them, sessions ended by a technical failure | | |
| Features outside scope named as the reason to play (participants) | | list below |

Features outside scope that participants asked for (feature · participants · were they among those who want to play again):

-

## Fair-play checks

| Code | Check | Result | Evidence |
| --- | --- | --- | --- |
| F1 | No price or store reachable | | |
| F2 | No hidden state seen, no seat favoured by settings | | |
| F3 | Journal replay and money invariant, every match | | |
| F4 | Real duration ≤ 2.5 × limit, every match | | |
| F5 | No dark pattern on screens seen | | |

## Top issues

Ranked by the number of participants who hit the issue (not by how loud it was).

| Rank | Issue | Participants (of N) | Where (screen, round) | Evidence (P-codes, log or form) | Kind (confusion, bug, pacing, fairness feeling, missing feature) |
| --- | --- | --- | --- | --- | --- |
| 1 | | | | | |
| 2 | | | | | |
| 3 | | | | | |

## Quotes

Only with form question 12 = «Так». Original language, without names.

| P | When (during play, 90-second window, «Що скажеш?», form) | Quote |
| --- | --- | --- |
| | | |

## Secondary observations

| Item | Result | Sample | Note |
| --- | --- | --- | --- |
| D15: participants who tried to swipe to roll | | | |
| D63: hints shown / button used (format A) | | | |
| 40-min default: format A participants who finished | | | |
| Matches with ≥ 2 people played | | | |
| Traveler in duels (if any happened) | | | |
| D251: share of `SYS_TIMEOUT` per match with people | | | |
| Real duration ÷ limit per match | | | |
| «Перша гра»: places of format B participants | | | |

## Bugs

Steps to reproduce · expected · actual · build · device and browser · participants affected.

-

## Deviations from the plan

-

## Recommendation of the playtest-qa agent

Not written before the data exists. The gate decision is Pasha's ([pipeline](state.md)).
