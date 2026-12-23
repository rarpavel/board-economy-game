# Engine draft: формалізація правил Rollisle як state machine

Версія 0.1, 15.12.2026. Аудит 3 (лінза: implementability). Джерела: `spec.md` v2.1, `design/event-deck.md`, `design/edge-cases.md`, GDD v1, ADR, UX spec v1, project memory.

Це **чернетка специфікації**, не код. Типи TypeScript тут описують форму стану й дій; таблиці переходів описують поведінку. Місця, де довелося вгадувати, позначені `⚠ F-xx` і відповідають рядкам таблиці знахідок у Claude Doc «Аудит 3: формалізація правил». Де стоїть `⚠`, у тексті вжито **запропоноване** рішення, яке ще не затверджене.

> **Стан на 16.12.2026 (spec v3).** Pasha прийняв зведений аудит: усі `⚠ F-xx` нижче тепер **прийняті** правила (картки К1–К9 і пакет D1–D41), крім місць, де рішення інше. Ці місця виправлено в тексті й позначено `✎ v3`:
> - F-05: готівка всіх публічна; Переговник не «бачить готівку», а має 3 обміни на пару замість 2 (К5).
> - F-07: ліміт +1 рівень на об'єкт **за раунд**, а не за хід; будувати, заставляти й викуповувати може будь-хто будь-коли, крім AUCTION і чужого DEBT (К7; ✎ v7 D198: виняток «розрахунку ренти» прибрано, D55).
> - F-08: тривала глобальна подія діє до кінця наступного раунду (D8).
> - F-03: 6-та роль до релізу (К4); на 5 гравцях кожен стартує з 1 випадковим об'єктом (🔵 5 різних груп, номінал з капіталу).
> - Нове: антизмова 67%, ≤2 обміни на пару (Переговник 3), блок зворотного обміну 3 раунди, обміни закриті з `lastRound` (К2); годинник партії бере з ходу максимум 12 с часу рішення (К8); рента інфри 30/60/100/160 (D4).
> - Попередня версія файлу: `engine-draft-v2.1.md`.
>
> **Стан на 16.12.2026 (spec v4).** Раунд 4 аудитів (картки Р4-К1–Р4-К9, дефолти D42–D95; spec v4 розділ 19). Виправлені місця позначено `✎ v4`. Головне: Мандрівник = +40 за «Старт» (Р4-К2); кут `fair` замість `freeZone` (Р4-К8); колода v3 і міні-колода глобальних кожні 6 раундів (Р4-К8); вибір ролей одночасний (D44); фаза вибору картки (D52); ліміт рівня в ходах (D56); усі дії з майном будь-коли за К7 (C-09); виправлено інваріанти 3 і 5 (C-13, C-15); картка-пропуск у капіталі (C-16); типи (C-17). Попередня версія: `engine-draft-v3.md`.

---

> **Стан на 16.12.2026 (spec v5).** Раунд 5 аудитів (картки Р5-К1–Р5-К5, дефолти D96–D135; spec v5 розділ 20). Виправлені місця позначено `✎ v5`. Головне: «Торги на площі» зі стелею ставки 1,49× і бонусом від min(ставка, номінал) (Р5-К1, D101); не більше 1 власності з кожного боку обміну (Р5-К2); жорстка межа реального часу (Р5-К3); Мандрівник +30 (D98); стартовий капітал +150 за місце (D99); підлога ціни рівня 50% (D100); знижка «Ярмарку» на 1 рівень (D102); ознака «10% сплачено» (D103); порядок розв'язання ролей (D104); запасна випадковість у дії кидка (D108); переходи вибору картки і FORFEIT, drawnBy = null (D109); G6 без ×R і без повтору глобальної в раунді (D110); таймери D111, D113, D114; ліміт рівня рахує всі ходи (D112). Бот-підміна (D97) і стани гравця (D118) живуть у кімнаті, а не в `engine`.

> **Стан на 16.12.2026 (spec v6).** Раунд 6 аудитів (картки Р6-К1–Р6-К8, дефолти D136–D174; spec v6 розділ 21). Виправлені місця позначено `✎ v6`. Головне: банк часу замість жорсткої межі (Р6-К1); компенсація за місце і бонус Мандрівника від ліміту (Р6-К2, Р6-К8); «Торги» закриті в `lastRound`, лише незаставлені (D138); запасна випадковість і в `CARD_CHOOSE`, `SYS_DIE` прибрано (D141); redeemCost з feePaid, предикат ставки 10%, value() від поточного власника (D142); globalsThisRound (D145); прості ролі (Р6-К7); «Останній раунд» ≥1 повного раунду, якщо лишився 1 хід (D162). Пауза, «Спокійний темп», «Без таймерів», обрив 90 с — кімната (Р6-К4, К5).

> **Стан на 16.12.2026 (spec v7).** Раунд 7 аудитів (картки Р7-П1–П5, рішення D175–D218 за дорученням Pasha; spec v7 розділ 22). Виправлені місця позначено `✎ v7`. Головне: K = 140 на 40 хв, у дуелі ≤60 (D192, D200); прочитання A для D162 і поле lastRoundEnds (D193); skipTurns лічильник (D197); порожня міні-колода (D195); Аукціоніст без знижки на лотах банкрута (D201); виняток «розрахунку ренти» прибрано (D167, D198); TRADE_COUNTER за D161; maxBid у перериванні аукціону; SkinManifest з полями D95/D198. Банк часу ×2 і крок 24 с у темпах (D178), бюджет обриву 90 с на партію (D177), аварійна межа 2,5 × ліміт (D194) — кімната; XP, ліга й анти-фарм (D175, D176) рахуються з журналу після партії, `engine` не чіпають.

> **Стан на 16.12.2026 (spec v8).** Раунд 8 аудитів (рішення D219–D248 за дорученням Pasha; spec v8 розділ 23). Виправлені місця позначено `✎ v8`. Головне: черга відкладених здач `pendingSurrenders` і здача під час чужого переривання (D225); одна знижка на рівень, «Ярмарок» першим (D226); кредитор ставить на аукціонах банкрута (D227); D193 «…який не пропускає хід» (D228); `openedBeforeLimit` і виняток в інваріанті 5 (D229); `spare.dice` = 3, `deckOrder` = усі 20 id (D230); кулдауни обміну перевіряє кімната (D231); збір 10% за заставлений під час передачі (D232); стан `roundStart` і один варіант SYS_ROLE_RESOLVE (D233); недосяжні гілки «для майбутніх карток» (D234); ставка рівно на стелі закриває «Торги» (D235); §5 таймери переписано: «Запас» D221, крок на весь хід після «Запасу» D219, SYS_EMERGENCY_TIME D220, борг D222, обрив D223, особисті ×2 D224 (D241); SkinManifest D247.

> **Стан на 16.12.2026 (spec v9, фінальна).** Раунд 9 аудитів: 0 Critical / 0 High у правилах і engine, стоп-умову виконано; рішення D249–D264 за дорученням Pasha (spec v9 розділ 24). Виправлені місця позначено `✎ v9`. Головне: статус `surrendered` (D255); одна формула знижки і порядок «Ярмарок» першим також у кошику (D256); збір 10% після руху грошей обміну і на аукціоні заставленого лота (D257, D261); cardChoice.disabled з моменту тягнення, #5/#12 в «Останньому раунді» (D258); випадковість у SYS_TIMEOUT, SYS_ROLE_RESOLVE, SYS_GLOBAL_DRAW (D259); дефолт «купити за номінал» (D249); `emergency` у стані, `zapasLeftMs` (D261); тайм-аут після «Запасу» і D220 у темпах 12 с (D250–D253); нові коди відмови. Ця версія — вхід для ядра й conformance-тестів (R9-2 engine.py як еталон).

## 0. Межі engine

| Належить `engine` (чиста функція) | Належить кімнаті Colyseus |
| --- | --- |
| Стан партії, валідація дій, переходи фаз, розрахунок грошей | Таймери, дедлайни, годинник партії і банки часу (✎ v6 Р6-К1) |
| Застосування результатів випадковості, переданих у дії | Генерація випадковості (кубики, тасування, порядок ходу, пропозиції ролей) |
| Дефолтна дія на `SYS_TIMEOUT` (детермінована) | Рішення, коли надіслати `SYS_TIMEOUT` |
| Публічна проєкція стану (`project(state, viewer)`) | Синхронізація проєкції клієнтам, reconnect, заміна ботом, хост |

```ts
type Reducer = (state: MatchState, action: Action) => Result;
type Result =
  | { ok: true; state: MatchState; events: DomainEvent[] }   // events -> журнал, анімації, лог
  | { ok: false; error: RejectCode };                        // стан не змінюється
```

**Принцип детермінізму (⚠ F-30).** `engine` не містить RNG. Кожен випадковий результат приходить у payload системної дії і пишеться в журнал. Replay = прогін журналу через reducer, seed не потрібен. Так той самий `engine` безпечно працює на клієнті (без жодної прихованої інформації), а колода й порядок майбутніх карток живуть лише в серверній частині стану.

Усі дії мають монотонний `seq` (edge #25). Кімната серіалізує дії: reducer ніколи не бачить двох дій одночасно.

---

## 1. Конфіг (ядро, версіонований)

`RulesetConfig` фіксується на старті партії і копіюється в стан. Скін на правила не впливає (⚠ F-31).

```ts
type Money = number;          // integer, invariant: Number.isSafeInteger && >= 0 для балансів
type CellIndex = number;      // 0..31
type GroupId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
type RoleId = 'builder' | 'negotiator' | 'auctioneer' | 'logist' | 'financier' | 'traveler';   // ✎ v4 C-17
type SeatId = 0 | 1 | 2 | 3 | 4;

interface RulesetConfig {
  version: string;                         // напр. 'core-1.0.0'
  board: CellDef[];                        // рівно 32
  groups: Record<GroupId, GroupDef>;
  infra: { price: Money; rentByCount: [Money, Money, Money, Money] }; // 180; ✎ v3: 30/60/100/160 (D4)
  startCash: Money;                        // 1800
  startCashStepPerSeat: Money;             // ✎ v7 D192, D200: min(150, 4 × (limitMin − 5)), у дуелі min(60, …); 40 хв → 140 (1800, 1940, …, 2360), 20 хв → 60, дуель 40 хв → 60
  limitMin: number;                        // ✎ v6: з RoomSettings на старті; від нього залежать startCashStepPerSeat і passStartExtra
  passStartBonus: Money;                   // 240
  fairUpgradeDiscountPct: 0.25;            // ✎ v4 Р4-К8: кут «Ярмарок»
  globalMiniDeckEveryRounds: 6;            // ✎ v4 Р4-К8: 6, 12, 18…
  levelCooldownTurns: 'activeSeats';       // ✎ v4 D56: наступний рівень на об'єкті через N ходів, N = активні гравці
  minCashAfterMortgagedTakePct: 0.1;       // ✎ v4 D50
  jailFine: Money;                         // 40
  jailMaxTurns: 3;
  tax: { flat: Money; pctOfCash: number }; // 100 або 10% готівки, менше з двох
  groupRentMultiplier: 2;                  // повна група без покращень
  levelRentMultipliers: [5, 12, 24];       // від базової
  mortgagePct: 0.5;
  redeemFeePctOfNominal: 0.1;
  upgradeSalePct: 0.5;
  auction: {
    minBidPctOfNominal: 0.5;
    stepsPctOfNominal: [0.05, 0.10, 0.25];
  };
  trade: {
    minReceivePctOfGiven: 0.67;            // ✎ v3 К2 (було 0.25)
    maxTradesPerPair: 2;                   // ✎ v3 К2; ✎ v4 D58: 3, якщо хоч одна сторона Переговник
    reverseTradeLockRounds: 3;             // ✎ v3 К2
    tradesClosedInLastRound: true;         // ✎ v3 К2
    maxOutgoingPerPlayer: 1;               // edge #13; ✎ v4 D48: боржник у своєму DEBT до 2, ttl 15 с, без кулдауну
    debtorOfferTtlSec: 15;                 // ✎ v4 D48
  };
  roles: Record<RoleId, RoleDef>;
  deck: CardDef[];                         // 20 карток; ефекти в ядрі, тексти в скіні (✎ v6: колода v5)
  globalMiniDeck: string[];                // ✎ v4 Р4-К8: id G1–G6
}

type CellDef =
  | { kind: 'start' }
  | { kind: 'property'; group: GroupId; indexInGroup: 0 | 1 | 2 }
  | { kind: 'infra'; infraIndex: 0 | 1 | 2 | 3 }
  | { kind: 'event' }
  | { kind: 'tax' }
  | { kind: 'jail' }        // «Затримка»: візит або утримання
  | { kind: 'goToJail' }
  | { kind: 'fair' };       // ✎ v4 Р4-К8: «Ярмарок», був freeZone

interface GroupDef {
  price: Money;            // номінал кожного об'єкта групи
  baseRent: Money;
  levelPrice: Money;       // ціна одного рівня покращення
}
```

**Розкладка (spec §2):**

```
 0 start | 1 A0 | 2 event | 3 A1 | 4 A2 | 5 infra0 | 6 tax | 7 event | 8 jail
 9 B0 | 10 B1 | 11 B2 | 12 infra1 | 13 C0 | 14 C1 | 15 C2 | 16 fair
17 D0 | 18 event | 19 D1 | 20 D2 | 21 infra2 | 22 tax | 23 event | 24 goToJail
25 E0 | 26 E1 | 27 E2 | 28 infra3 | 29 F0 | 30 F1 | 31 F2
```

### 1.1 Ролі як модифікатори

```ts
type RoleDef =
  | { id: 'builder';    upgradeDiscountPct: 0.15 }
  | { id: 'negotiator'; tradeCooldown: false; offerTtlSec: 60; maxTradesPerPair: 3 }   // ✎ v3: К5, готівка всіх публічна
  | { id: 'auctioneer'; auctionPayDiscountPct: 0.10; seesPassed: true }
  | { id: 'logist';     infraRentBonusPct: 0.25 }
  | { id: 'financier';  mortgagePct: 0.6; redeemFeePctOfNominal: 0 }
  | { id: 'traveler';   passStartExtra: number };   // ✎ v6 Р6-К8: min(30, limitMin) (було 30 за D98, 40 за Р4-К2): за кожне проходження/зупинку на «Старті» вперед
```

### 1.2 Картки (ефекти ядра)

```ts
type CardDef = { id: string; scope: 'personal' | 'global'; effect: CardEffect };

type CardEffect =                                             // ✎ v4: колода v3 (Р4-К8, D95)
  | { type: 'bankPays'; amount: Money; scaleByRound: boolean }  // #1 +100×R, #3 +80×R
  | { type: 'payBank'; amount: Money; scaleByRound: boolean }   // #4 30×R, #6 100×R
  | { type: 'nextUpgradeDiscount'; pct: 0.25 }                // #8 Сусідська толока (токен, макс. 1)
  | { type: 'shift'; steps: number }                          // #9 Пором +8
  | { type: 'moveTo'; cell: CellIndex; passStartBonus: boolean } // #10 -> 29 (D95), #11 -> 0
  | { type: 'skipNextTurn' }                                  // #12 (✎ v7: skipTurns += 1)
  | { type: 'extraDie' }                                      // #13 Попутка: ✎ v6 D141: spare.dice з поточної дії (✎ v8 D230), рух без дубля
  | { type: 'jailPass' }
  | { type: 'auctionOwnWithBonus'; bonusPct: 0.10; maxBidMult: 1.49 } // ✎ v5 Р5-К1, D101: #7 «Торги на площі»; бонус = floor(0.1 × min(bid, nominal))
  | { type: 'choice'; options: [CardEffect, CardEffect]; timeoutPick: 0 | 1 }  // ✎ v4 D52: #2, #5, #7 (з «нічого»), #11, #14; ✎ v5 D113: timeoutPick #2→гроші, #5→пропуск, #7→нічого, #11→гроші, #14→гроші
  | { type: 'nothing' }
  // глобальні: дві різні природи (⚠ F-09)
  | { type: 'globalInstant'; op: 'eachPaysPctCash'; pct: 0.03; cap: 100 }   // G3 «Нові тарифи»
  | { type: 'globalInstant'; op: 'eachReceives'; amount: 50 }                // G6, ✎ v6 D145: без ×R (D110)
  | { type: 'globalLasting'; mod: GlobalModifier };                          // G1, G2, G4, G5

type GlobalModifier =
  | { kind: 'infraRentMult'; mult: 2 }          // G1
  | { kind: 'upgradePriceMult'; mult: 0.75 }    // G2
  | { kind: 'propertyRentMult'; mult: 1.25 }    // G4
  | { kind: 'propertyRentMult'; mult: 0.75 };   // G5
```

---

## 2. Стан партії

Стан ділиться на **публічний** (синхронізується, можна показувати всім) і **серверний** (не синхронізується, ADR-2 і рішення R6).

```ts
interface MatchState {
  seq: number;                         // seq останньої застосованої дії
  config: RulesetConfig;
  settings: RoomSettings;
  status: 'rolePick' | 'playing' | 'finished';
  seats: SeatState[];                  // у порядку ходу; index = turn order
  cells: CellState[];                  // 32
  turn: TurnState | null;
  interrupts: Interrupt[];             // стек: верхній активний (AUCTION, DEBT, LIQUIDATION)
  trades: Record<OfferId, TradeOffer>; // серверне: кожен бачить лише свої (R6)
  tradeCooldowns: Cooldown[];          // серверне
  globalEvent: ActiveGlobal | null;
  round: number;                       // з 1; ++ коли хід переходить з останнього місця на перше
  lastRound: boolean;                  // встановлює SYS_TIME_LIMIT_REACHED
  lastRoundEnds: number | null;        // ✎ v7 D193: номер раунду, після якого кінець; null до ліміту
  roundStart: boolean;                 // ✎ v8 D233: проміжний стан відкриття міні-колоди перед першим ходом раунду; ліміт, що настав під час нього, перевіряється після
  emergency: boolean;                  // ✎ v9 D261: ставить SYS_EMERGENCY_TIME, переживає відновлення сервера
  pendingSurrenders: SeatId[];         // ✎ v8 D225: відкладені здачі; майно йде на аукціони, щойно стек переривань спорожніє, після лотів попереднього банкрута
  deck: DeckState;                     // серверне
  globalMiniDeck: DeckState;           // ✎ v4 Р4-К8: серверне, окрема міні-колода G1–G6; ✎ v6 D160: тасується раз, без повернення, повтор під низ; ✎ v7 D195: порожня → скид тасується в нову; скид порожній → загальна колода
  globalsThisRound: string[];          // ✎ v6 D145: id глобальних, що спрацювали в поточному раунді (D110)
  cardChoice: { seat: SeatId; cardId: string; disabled: (0 | 1)[] } | null;   // ✎ v4 D52: фаза вибору; ✎ v9 D258: disabled рахується в момент тягнення і зберігається
  rolePick: RolePickState | null;
  result: MatchResult | null;
}

interface RoomSettings {
  turnTimerSec: number;     // 30
  reserveSec: number;       // 60
  matchLimitMin: number;    // 40; ✎ v4 D51: межі 15–90, короткий режим 20; «Навчальний темп» 20 (Р4-К3)
  auctionSec: number;       // 10
  rolePickSec: number;     // 10
  tradeTtlSec: number;      // 30
  tradeCooldownSec: number; // ⚠ F-22: не визначено, пропозиція 20
  debtTimerSec: number;     // ✎ v3 К3: 45, без резерву; ✎ v4 D61: у «Першій грі» без таймера
  matchClockStepCapSec: 12; // ✎ v4 К8, D45 (рахує кімната)
  firstAuctionSec: number;  // ✎ v4 D61: 20 у перших 3 партіях гравця, інакше = auctionSec
}

interface SeatState {
  seat: SeatId;
  playerRef: string;          // id акаунта/бота; кімната змінює controller, engine не знає
  role: RoleId | null;
  cash: Money;
  position: CellIndex;
  status: 'active' | 'surrendered' | 'bankrupt';   // ✎ v9 D255: surrendered — місце зафіксовано в момент здачі; не active для ставок, обмінів, D56, D228, G3/G6
  jail: { turnsServed: 0 | 1 | 2 } | null;   // null = не утримується
  jailPasses: 0 | 1;                         // edge #23
  upgradeDiscountToken: 0 | 1;               // ✎ v4: картка #8 «Сусідська толока»
  fairDiscountThisTurn: boolean;             // ✎ v4 Р4-К8: стоїть на «Ярмарку», знижка до END_TURN
  turnsTaken: number;                        // ✎ v4 D56: лічильник ходів для кулдауну рівня
  skipTurns: number;                         // ✎ v7 D197: картка #12 і #5; лічильник, два пропуски складаються
  doublesInTurn: 0 | 1 | 2;
  zapasLeftMs: number;                       // ✎ v9 D261 (було reserveLeftMs): «Запас» = резерв + банк одним пулом; кімната списує, engine лише зберігає для snapshot
}

interface CellState {
  index: CellIndex;
  owner: SeatId | null;
  level: 0 | 1 | 2 | 3;                      // лише property
  mortgage: { principal: Money; feePaid: boolean } | null;     // ⚠ F-19: сума, фактично отримана під заставу; ✎ v5 D103: feePaid = отримувач уже сплатив 10% (також Фінансист)
  builtAtGlobalTurn: number | null;          // ✎ v4 D56 (було builtRound): наступний рівень, коли globalTurn − builtAtGlobalTurn ≥ кількість active; ✎ v5 D112: globalTurn росте і на пропущених ходах
}

interface ActiveGlobal {
  cardId: string;
  mod: GlobalModifier;
  drawnBy: SeatId | null;          // ✎ v5 D109: null для міні-колоди кожні 6 раундів
  expiresAtEndOfRound: number;     // ✎ v3: до кінця наступного раунду після витягування (D8)
}

interface DeckState {
  drawPile: string[];    // порядок задає SYS_SHUFFLE
  discard: string[];
  // картки-пропуски на руках не в жодному з масивів (edge #24)
}
```

### 2.1 Хід

```ts
type TurnPhase =
  | 'preRoll'        // будівництво, застава, викуп, продаж, обміни; або рішення «Затримки»
  | 'awaitBuy'       // вільний об'єкт: BUY | DECLINE_BUY (+ керування майном, ⚠ F-14)
  | 'postRoll'       // дія клітинки виконана: керування майном, обміни, END_TURN або ще кидок при дублі
  | 'ended';

interface TurnState {
  seat: SeatId;
  phase: TurnPhase;
  rollsThisTurn: number;        // 0..3
  lastRoll: [number, number] | null;
  pendingExtraRoll: boolean;    // викинуто дубль і хід не перервано
  turnId: number;               // монотонний; дедлайни кімнати прив'язані до нього; ✎ v4: = globalTurn для D56
}
```

**Визначення (⚠ F-07).** «Хід» = усі кидки одного гравця від передачі ходу до `END_TURN`, разом з додатковими кидками за дубль. «Крок» = проміжок між двома рішеннями (`preRoll` → кидок, `awaitBuy` → рішення, `postRoll` → кінець або наступний кидок). Таймер 30 с скидається на кожному кроці. ✎ v3: ліміт «+1 рівень на об'єкт» діє на весь **раунд** (К7).

### 2.2 Переривання (стек)

```ts
type Interrupt =
  | AuctionInterrupt
  | DebtInterrupt
  | LiquidationInterrupt;

interface AuctionInterrupt {
  kind: 'auction';
  cell: CellIndex;
  reason: 'declined' | 'timeout' | 'liquidation' | 'cardTrade';   // ✎ v4: картка #7
  seller?: SeatId;                  // ✎ v4: для cardTrade, не ставить
  nominal: Money;
  minBid: Money;                    // ceil(0.5 * nominal)
  maxBid: Money | null;             // ✎ v7 D198: cardTrade = floor(1.49 × nominal), інакше null
  high: { seat: SeatId; bid: Money } | null;
  passed: SeatId[];                 // серверне; Аукціоніст бачить
  eligible: SeatId[];               // active, не банкрут-боржник
  mortgaged: boolean;               // ⚠ F-18
  proceedsTo: { kind: 'bank' } | { kind: 'liquidation'; debtor: SeatId } | { kind: 'seller'; seat: SeatId };   // ✎ v8 D239: seller для «Торгів»
}

interface DebtInterrupt {
  kind: 'debt';
  debtor: SeatId;
  creditor: { kind: 'bank' } | { kind: 'player'; seat: SeatId };
  amount: Money;
  cause: 'rent' | 'tax' | 'card' | 'jailFine' | 'redeemFee' | 'globalPay';   // ✎ v6 D146: eachPays → globalPay (G3)
  resume: ResumeToken;              // що робити після сплати (напр. рух після штрафу «Затримки»)
}

interface LiquidationInterrupt {
  kind: 'liquidation';
  debtor: SeatId;
  creditor: DebtInterrupt['creditor'];
  owedRemaining: Money;
  queue: CellIndex[];               // об'єкти на аукціон, порядок за індексом клітинки (⚠ F-38)
}
```

Кілька боргів від однієї дії (картка #7, G3) кладуться в стек у порядку ходу від поточного гравця, верхнім стає найближчий (edge #10). ✎ v8 D234: з колодою v4 кілька боргів одночасно, борг через G3 і податок, борг поза своїм ходом недосяжні; гілки лишаються «для майбутніх карток», екранів і таймерів під них не будуємо.

### 2.3 Обміни

```ts
interface TradeOffer {
  id: OfferId;
  version: number;              // ++ при «Змінити» (⚠ F-22); ✎ v9 D261: ++ також дія, що змінила предмет (D43); відхилений TRADE_ACCEPT стану не змінює
  openedBeforeLimit: boolean;   // ✎ v9 D261, D229
  from: SeatId;
  to: SeatId;
  give: TradeBundle;
  get: TradeBundle;
  createdSeq: number;
  ttlMs: number;                // 30 000 або 60 000 для Переговника
  pausedWhileBlocked: boolean;  // ⚠ F-23
}

interface TradeBundle {
  cash: Money;
  cells: CellIndex[];           // лише без покращень у всій групі (spec §6 🔵)
  jailPass: 0 | 1;              // ⚠ F-21
}
```

### 2.4 Вибір ролі

```ts
interface RolePickState {        // ✎ v4 D44: одночасний вибір, 10 с
  offers: Record<SeatId, [RoleId, RoleId]>;   // SYS_ROLE_OFFERS для всіх одразу; серверне, кожен бачить свої
  picks: Record<SeatId, RoleId | null>;       // серверне до SYS_ROLE_RESOLVE
}
// ✎ v5 D104: SYS_ROLE_RESOLVE рахує engine: місця від останнього до першого; кожен бере свій pick, якщо роль вільна,
// інакше свою другу картку, інакше випадкову вільну (кімната передає порядок випадкових у дії). Тайм-аут = випадкова з двох своїх.
// ✎ v5 Р5-К4: авто-Будівельник лише в соло «Першій грі» (кімната шле SYS_ROLE_RESOLVE без OFFERS); новому гравцю в кімнаті
// кімната дає 20 с, а одну з двох карток UX позначає «Проста» (engine цього не знає).
// ✎ v6 Р6-К7: прості = builder, logist, traveler; SYS_ROLE_OFFERS від кімнати гарантує новому гравцю одну просту, поки вони є;
// якщо в кімнаті є новий гравець, rolePick 20 с для всіх.
```

---

## 3. Дії

```ts
type Action = PlayerAction | SystemAction;

type PlayerAction = { seq: number; by: SeatId } & (
  | { type: 'PICK_ROLE'; role: RoleId }
  | { type: 'ROLL' }                                   // кубики приходять окремо, див. SYS_DICE
  | { type: 'JAIL_PAY' }
  | { type: 'JAIL_USE_PASS' }
  | { type: 'BUY' }
  | { type: 'DECLINE_BUY' }
  | { type: 'BID'; amount: Money; expectedHigh: Money | null }  // абсолютна сума (⚠ F-15)
  | { type: 'AUCTION_PASS' }
  | { type: 'BUILD'; cell: CellIndex }
  | { type: 'BUILD_BASKET'; cells: CellIndex[]; clientActionId: string }   // ✎ v4 D57
  | { type: 'SELL_UPGRADE'; cell: CellIndex }
  | { type: 'MORTGAGE'; cell: CellIndex }
  | { type: 'REDEEM'; cell: CellIndex }
  | { type: 'END_TURN' }
  | { type: 'TRADE_OFFER'; to: SeatId; give: TradeBundle; get: TradeBundle }
  | { type: 'TRADE_COUNTER'; offerId: OfferId; expectedVersion: number; give: TradeBundle; get: TradeBundle }
  | { type: 'TRADE_CANCEL'; offerId: OfferId }
  | { type: 'TRADE_ACCEPT'; offerId: OfferId; expectedVersion: number }
  | { type: 'TRADE_REJECT'; offerId: OfferId }
  | { type: 'DEBT_PAY' }
  | { type: 'DECLARE_BANKRUPTCY' }
  | { type: 'FORFEIT' }                                // ✎ v4 D42, D59: «Здатися»
  | { type: 'CARD_CHOOSE'; option: 0 | 1; cell?: CellIndex }   // ✎ v4 D52; cell для #7
);

type SystemAction = { seq: number; by: 'system' } & (
  | { type: 'SYS_START'; config: RulesetConfig; settings: RoomSettings; seatOrder: string[]; startObjects?: Record<SeatId, CellIndex> } // ✎ v4 К4, D53: на 5 гравцях, до вибору ролей
  | { type: 'SYS_ROLE_OFFERS'; offers: Record<SeatId, [RoleId, RoleId]> }                    // ✎ v4 D44
  | { type: 'SYS_ROLE_RESOLVE'; randomPicks: Record<SeatId, RoleId> }   // ✎ v9 D259: ролі тайм-ауту і випадкові від кімнати                                                               // ✎ v4 D44; ✎ v8 D233: один варіант, ролі рахує engine (D104)
  | { type: 'SYS_GLOBAL_DRAW'; order?: string[] }   // ✎ v9 D259: картку бере engine зі стану міні-колоди; order — перестановка скиду, якщо потрібна                                                // ✎ v4 Р4-К8: на початку раунду 6k
  | { type: 'SYS_SHUFFLE'; pile: 'deck' | 'globalMini'; order: string[] }                     // перестановка скиду
  | { type: 'SYS_DICE'; d1: 1|2|3|4|5|6; d2: 1|2|3|4|5|6 }                                     // відповідь на ROLL
  | { type: 'SYS_TIMEOUT'; scope: TimeoutScope; turnId: number; dice?: [Die, Die]; spare?: Spare }   // ✎ v9 D259: dice і spare, коли дефолт = ROLL (turnStep, jailDecision)
  | { type: 'SYS_AUCTION_CLOSE' }
  | { type: 'SYS_TRADE_EXPIRE'; offerId: OfferId }
  | { type: 'SYS_TIME_LIMIT_REACHED' }   // ✎ v6 Р6-К1: лише годинник; жорстку межу прибрано
  | { type: 'SYS_NO_HUMANS' }            // ✎ v6 D157: не лишилось активних людей → кінець з підсумком
  | { type: 'SYS_EMERGENCY_TIME' }       // ✎ v8 D220: реальний час 2,5 × ліміт; ✎ v9 D261: emergency = true, zapasLeftMs усіх = 0; далі 12 с на хід і в темпах (D250)
);

type TimeoutScope = 'rolePick' | 'turnStep' | 'jailDecision' | 'awaitBuy' | 'debt' | 'cardChoice';   // ✎ v4 D52
```

`ROLL` і `SYS_DICE` ідуть парою: кімната отримує `ROLL`, валідує через `engine.canApply`, генерує кубики й застосовує одну склеєну дію `ROLL{dice}`. ✎ v5 D108: склеєна дія також несе `spare: { dice: [1..6, 1..6, 1..6]; deckOrder: string[] }` (✎ v8 D230: 3 кубики; deckOrder = порядок усіх 20 id, engine бере з нього ті, що в скиді): запасний кубик для «Попутки» і перестановку скиду на випадок, якщо колода закінчиться посеред дії; `engine` бере їх лише за потреби, тож одна дія кидка ніколи не чекає на кімнату. У журналі зберігається склеєна дія. Те саме з тасуванням: коли `drawPile` порожній, кімната перед `DRAW` додає `SYS_SHUFFLE`.

### 3.1 Коди відмови

```ts
type RejectCode =
  | 'NOT_YOUR_TURN' | 'WRONG_PHASE' | 'BLOCKED_BY_INTERRUPT'
  | 'INSUFFICIENT_CASH' | 'NOT_OWNER' | 'GROUP_INCOMPLETE' | 'GROUP_HAS_MORTGAGE'
  | 'MAX_LEVEL' | 'LEVEL_COOLDOWN' |   // ✎ v4 D56 (було ALREADY_BUILT_THIS_TURN)
  'HAS_UPGRADES' | 'NOT_MORTGAGED' | 'ALREADY_MORTGAGED'
  | 'BID_TOO_LOW' | 'STALE_HIGH' | 'ALREADY_HIGH_BIDDER' | 'PASSED' | 'NOT_ELIGIBLE'
  | 'BID_ABOVE_CAP' | 'TRADE_LAST_ROUND' | 'TRADE_REVERSE_BLOCKED'   // ✎ v9 D261
  | 'TRADE_LIMIT' | 'TRADE_COOLDOWN' | 'TRADE_STALE' | 'TRADE_UNFAIR' | 'TRADE_ITEM_UNAVAILABLE'
  | 'TRADE_GROUP_UPGRADED' | 'JAIL_PASS_LIMIT'
  | 'DEBT_NOT_COVERED' | 'BANKRUPTCY_NOT_ALLOWED' | 'DEBT_ACTION_NOT_ALLOWED' | 'DEBTOR_CASH_DECREASE'   // ✎ v4 D49
  | 'CASH_RESERVE_10PCT' | 'OFFER_CHANGED' | 'CHOICE_DISABLED'                                           // ✎ v4 D50, D43, D52
  | 'ROLE_TAKEN' | 'ROLE_NOT_OFFERED' | 'MATCH_FINISHED';
```

---

## 4. Таблиці переходів

### 4.1 Верхній рівень

| Статус | Дія | Умова | Ефект | Новий статус |
| --- | --- | --- | --- | --- |
| — | `SYS_START` | 2–5 місць | seats за `seatOrder`; cash = 1800 + K×index, K = startCashStepPerSeat (✎ v7 D192, D198); позиція 0 | `rolePick` |
| `rolePick` | `SYS_ROLE_OFFERS` | усі місця одразу | зберегти по 2 ролі (✎ v4 D44) | `rolePick` |
| `rolePick` | `PICK_ROLE` | role ∈ offers[seat]; ще не обрав | picks[seat] = role | `rolePick` |
| `rolePick` | `SYS_ROLE_RESOLVE` | усі обрали або тайм-аут 10 с (✎ v6: 20 с, якщо є новий гравець; ×2 у «Спокійному темпі») | seat.role за правилом D44 (рахує engine, ✎ v8 D233) | `playing` |
| `playing` | початок раунду (✎ v8 D233) | — | roundStart = true; відкриття міні-колоди (6k); roundStart = false; потім перевірка ліміту, що настав під час відкриття; перший хід раунду | `playing` |
| `playing` | будь-яка | `interrupts` не порожній | лише дії, дозволені верхнім перериванням, і `TRADE_*` за §4.6 | — |
| `playing` | `SYS_TIME_LIMIT_REACHED` | — | lastRound = true; lastRoundEnds = (ліміт настав у ході останнього active місця раунду, яке не пропускає хід) ? round + 1 : round (✎ v7 D193, прочитання A; ✎ v8 D228); відкриті до цього пропозиції обміну мають openedBeforeLimit = true (✎ v8 D229); хід з дублем дограється | `playing` |
| `playing` | `SYS_NO_HUMANS` (✎ v6 D157) | — | кінець, ranking за §4.9 | `finished` |
| `playing` | перехід ходу з останнього місця на перше | lastRound і round == lastRoundEnds (✎ v7 D193: єдиний рядок, що закінчує партію за часом) | підрахувати capital | `finished` |
| `playing` | банкрутство або здача | лишився 1 active (✎ v9 D255: surrendered не active) | переможець = він; ✎ v8 D237: без аукціонів лотів вибулого | `finished` |

✎ v4 D44: вибір одночасний; перевагу отримує той, хто ходить пізніше (компенсує перевагу першого ходу). `SYS_START` на 5 гравцях роздає `startObjects` до вибору ролей (D53): 5 різних груп, cash −= nominal.

✎ v4 Р4-К8: на початку раунду r, де r mod 6 = 0, кімната вставляє `SYS_GLOBAL_DRAW` з міні-колоди (за потреби перед цим `SYS_SHUFFLE{pile: 'globalMini'}`); ефект як `globalInstant`/`globalLasting` у §4.7. Раунд починається з першого за порядком active (D59).

### 4.2 Хід

| Фаза | Дія | Предикат | Ефект | Далі |
| --- | --- | --- | --- | --- |
| старт ходу | — | seat.skipTurns > 0 | skipTurns −= 1 (✎ v7 D197); подія `TURN_SKIPPED`; перевірка закінчення глобальної події | наступне місце |
| старт ходу | — | seat.jail ≠ null | — | `preRoll` (рішення «Затримки», §4.3) |
| `preRoll` | `BUILD/SELL_UPGRADE/MORTGAGE/REDEEM` | §4.5 | §4.5 | `preRoll` |
| `preRoll` | `ROLL{d1,d2}` | jail = null | rolls++; дубль → doublesInTurn++; якщо doublesInTurn = 3 → `sendToJail`, кінець ходу без руху (⚠ F-12); інакше рух на d1+d2 | `resolveLanding` |
| `resolveLanding` | — | прохід або стоп на 0 при русі вперед (⚠ F-13) | cash += 240 (+min(30, limitMin) Мандрівнику, ✎ v7 Р6-К8, D198) | — |
| `resolveLanding` | — | клітинка `property/infra`, owner = null | — | `awaitBuy` |
| `resolveLanding` | — | owner ≠ null, ≠ seat, без застави | `charge(seat → owner, rent)` | `postRoll` або `DEBT` |
| `resolveLanding` | — | `tax` | `charge(seat → bank, min(100, ceil(0.1×cash)))` | `postRoll` / `DEBT` |
| `resolveLanding` | — | `event` | `drawCard` (§4.7) | залежить від картки |
| `resolveLanding` | — | `goToJail` | `sendToJail` | кінець ходу |
| `resolveLanding` | — | `fair` | fairDiscountThisTurn = true (✎ v4 Р4-К8) | `postRoll` |
| `resolveLanding` | — | `start/jail`, власна клітинка, заставлена чужа | — | `postRoll` |
| `awaitBuy` | `BUY` | cash ≥ nominal | owner = seat; cash −= nominal | `postRoll` |
| `awaitBuy` | `DECLINE_BUY` | — | push AUCTION(reason) | `postRoll` після аукціону |
| `awaitBuy` | `SYS_TIMEOUT(awaitBuy)` (✎ v9 D249) | cash ≥ nominal | як `BUY` (так само бот-підміна, D97) | `postRoll` |
| `awaitBuy` | `SYS_TIMEOUT(awaitBuy)` | cash < nominal | push AUCTION(timeout) | `postRoll` після аукціону |
| `awaitBuy` | `MORTGAGE/SELL_UPGRADE` | ⚠ F-14 | щоб назбирати на купівлю | `awaitBuy` |
| `postRoll` | `ROLL` | pendingExtraRoll | як у `preRoll` | `resolveLanding` |
| `postRoll` | `END_TURN` | !pendingExtraRoll | doublesInTurn = 0; fairDiscountThisTurn = false; turnsTaken++ (✎ v4 C-17, D56) | наступне місце |
| будь-яка | `SYS_TIMEOUT(turnStep)` | turnId збігається | `preRoll` → ROLL; `postRoll` → ROLL якщо pendingExtraRoll, інакше END_TURN | — |

✎ v4 D55: `ROLL{dice}` + рух + рента + картка (без вибору) застосовуються однією дією `engine`; анімація вікна не відкриває.

**Передача ходу.** `nextSeat` = наступне місце зі `status = active`. Якщо воно має менший index, ніж поточне, `round++`; якщо `lastRound` і закінчився раунд `lastRoundEnds`, гра закінчується до початку ходу (✎ v7 D193). ✎ v3: тривала глобальна подія знімається, коли закінчується раунд `expiresAtEndOfRound` (D8).

### 4.3 «Затримка»

| Стан | Дія | Ефект |
| --- | --- | --- |
| jail, `preRoll` | `JAIL_PAY` | ✎ v8 D238: cash < 40 → відмова `INSUFFICIENT_CASH`; `charge(bank, 40)`; jail = null; далі звичайний `ROLL` з дублями (⚠ F-11) |
| jail, `preRoll` | `JAIL_USE_PASS` | jailPasses = 0; картка в скид; jail = null; звичайний `ROLL` |
| jail, `preRoll` | `ROLL{d1,d2}` дубль | jail = null; рух на суму; **без** додаткового кидка (edge #5) |
| jail, `preRoll` | `ROLL` не дубль, turnsServed < 2 | turnsServed++; кінець ходу |
| jail, `preRoll` | `ROLL` не дубль, turnsServed = 2 | `charge(bank, 40)` (може відкрити DEBT; resume = рух на суму); jail = null; рух на суму |
| jail | `SYS_TIMEOUT(jailDecision)` | = `ROLL` |
| — | `sendToJail` | position = 8; jail = {turnsServed: 0}; pendingExtraRoll = false; doublesInTurn = 0; без бонусу «Старту» |

`turnsServed` рахує лише ходи, які гравець справді грав; хід, пропущений карткою #12, не рахується (⚠ F-07).

### 4.4 Аукціон

| Дія | Предикат | Ефект |
| --- | --- | --- |
| push | — | minBid = ceil(0.5 × nominal) (✎ v5 D103: заставлений лот банкрута — ceil(0.5 × (nominal − redeemCost))); eligible = усі active (у ліквідації без боржника; кредитор ставить, ✎ v8 D227) |
| `BID{amount, expectedHigh}` | seat ∈ eligible, ∉ passed, ≠ high.seat; expectedHigh = high?.bid; amount ≥ (high ? high.bid + ceil(0.05×nominal) : minBid); amount ≤ cash; ✎ v8 D235: maxBid ≠ null ⇒ amount ≤ maxBid, і якщо крок не вміщається під стелею, дозволено amount = maxBid; ✎ v6 D142 (було 20%): лот заставлений ⇒ cash − pay ≥ ceil(0.1×nominal) | high = {seat, amount}; подія для кімнати «продовжити таймер» |
| `AUCTION_PASS` | seat ∈ eligible, ∉ passed | passed.push(seat); пас остаточний (⚠ F-15) |
| — | усі eligible, крім high.seat, спасували | закрити негайно (⚠ F-15) |
| — | ✎ v8 D235: high.bid = maxBid | закрити негайно |
| — | усі eligible спасували, high = null | закрити без продажу |
| `SYS_AUCTION_CLOSE` | — | high ≠ null → owner = high.seat; ✎ v9 D261: лот заставлений → переможець одразу платить ceil(0.1 × nominal), feePaid = true (BID уже вимагає цей запас готівки); pay = high.seat Аукціоніст і reason ≠ 'liquidation' ? ceil(0.9×bid) : bid (✎ v7 D201); гроші банку або в ліквідацію; mortgaged → mortgage.principal зберігається, edge #11 (⚠ F-18); high = null → клітинка вільна |

Кнопки +5/+10/+25% — це UX: клієнт рахує `amount = high.bid + ceil(p × nominal)` і шле **абсолютну** суму з `expectedHigh`. Якщо хтось перебив раніше, сервер відповідає `STALE_HIGH` і клієнт показує нову ціну (⚠ F-15). Подовження таймера (⚠ F-16): `deadline = max(deadline, now + 3 s)`, загалом не більше 20 с від старту. ✎ v4 D61: перший аукціон у перших 3 партіях гравця триває не коротше 20 с (`firstAuctionSec`), у «Спокійному темпі» 40 с (✎ v8 D239). ✎ v8 D225: `FORFEIT` учасника аукціону діє одразу = пас, також для колишнього лідера, якого перебили; поточний high здається після `SYS_AUCTION_CLOSE` (D109), лот лишається за ним і йде в його майно на аукціони черги `pendingSurrenders`. ✎ v8 D237: аукціони лотів здачі й банкрутства не йдуть у годинник партії.

### 4.5 Керування майном

| Дія | Хто і коли | Предикат | Ефект |
| --- | --- | --- | --- |
| `BUILD` | ✎ v3: будь-який active гравець у будь-якій фазі, крім AUCTION і чужого DEBT (К7; ✎ v7 D198: виняток «розрахунку ренти» прибрано, D55) | уся група в seat; **жоден об'єкт групи не заставлений** (⚠ F-26); level < 3; ✎ v4 D56: builtAtGlobalTurn = null або globalTurn − builtAtGlobalTurn ≥ active; cash ≥ price | level++; builtAtGlobalTurn = globalTurn; cash −= `upgradePrice`; знижка-токен #8 використано |
| `BUILD_BASKET{cells[]}` | як `BUILD` | ✎ v4 D57: усі пункти валідні разом | «все або нічого» |
| `SELL_UPGRADE` | ✎ v4 C-09: як `BUILD` (К7: будь-коли, крім AUCTION і чужого DEBT; ✎ v7 D198); боржник у своєму DEBT | level > 0 | level−−; cash += floor(0.5 × levelPrice) |
| `MORTGAGE` | те саме | owner = seat; level цієї клітинки = 0; без застави | principal = floor(pct × nominal), pct = 0.6 Фінансист / 0.5; cash += principal |
| `REDEEM` | ✎ v4 C-09: як `BUILD`; у власному DEBT заборонено (D49) | заставлений | cash −= redeemCost(cell, seat) |

```
upgradePrice(seat, group) = max(ceil(0.5 × levelPrice),                       // ✎ v5 D100: підлога 50%
                            ceil(levelPrice × (1 − builderDisc) × globalUpgradeMult
                                × ((fairDiscountThisTurn || upgradeDiscountToken) ? 0.75 : 1)))   // ✎ v9 D226, D256: одна знижка на рівень; одне округлення (⚠ F-28)
// ✎ v9 D256: на рівень іде спершу fairDiscountThisTurn (згорає на END_TURN), upgradeDiscountToken лишається на наступний рівень;
// у кошику «Ярмарок» на перший рівень за номером клітинки, «Толока» на наступний (замінює D113 щодо порядку)
redeemCost(cell, seat)    = principal + (role(seat) = financier || mortgage.feePaid ? 0 : ceil(0.1 × nominal))  // ⚠ F-19; ✎ v6 D142: feePaid
```

### 4.6 Обміни (паралельні дії)

| Дія | Предикат | Ефект |
| --- | --- | --- |
| `TRADE_OFFER` | обидва active; from ≠ to; outgoing(from) = 0; ✎ v5 Р5-К2: у кожному bundle ≤ 1 клітинка (об'єкт або інфраструктура); кулдаун (from→to), час життя і блок «та сама ±10%» перевіряє кімната, код `TRADE_COOLDOWN` від кімнати (✎ v8 D231), крім Переговника; bundles валідні; `fair(give,get)` | створити offer, ttl = 30/60 с |
| `TRADE_COUNTER` | by = offer.to; version збігається | стара пропозиція закривається (✎ v9 D261: до перевірки outgoing автора; ліміт 1 вихідної діє); нова from=to, to=from; кулдаун ставиться на автора нової пропозиції (✎ v7 D161, L-25) |
| `TRADE_ACCEPT` | by = offer.to; version збігається; **немає AUCTION на стеку**; DEBT лише якщо боржник — сторона обміну (⚠ F-02, F-23); усі предмети ще доступні; ✎ v4 D43: стан предметів не змінився з моменту version (інакше `OFFER_CHANGED` і нова версія); D49: обмін не зменшує cash боржника; ✎ v8 D232: у отримувача заставленого вистачає cash на 10% номіналу кожного заставленого (D49 рахується з урахуванням збору); D47: не в DEBT «Останнього раунду»; ✎ v8 D229: lastRound ⇒ offer.openedBeforeLimit | атомарно перенести; ✎ v9 D257: готівка на збір перевіряється після руху грошей самого обміну; ✎ v8 D232: за кожен заставлений об'єкт отримувач одразу платить банку ceil(0.1 × nominal), feePaid = true (кожен новий власник платить знову); борг не відкривається; закрити інші пропозиції з цими предметами |
| `TRADE_REJECT` / `SYS_TRADE_EXPIRE` | — | закрити; кулдаун from→to (⚠ F-22) |
| `TRADE_CANCEL` | by = offer.from | закрити; кулдаун у `engine` немає, кімната тримає 5 с тому самому гравцю (✎ D362, З102) |

```
value(bundle) = bundle.cash
              + Σ cells: mortgaged ? nominal − redeemCost(cell, owner) : nominal   // ✎ v6 D142: поточний власник, як у EC #46
              + bundle.jailPass × jailFine                     // ⚠ F-20
fair(give, get) = (give.cash = 0 || get.cash = 0)   // ✎ після v9 D269 (spec §25 З8): гроші лише з одного боку, перевірка перед усіма іншими
             && value(get) ≥ ceil(0.67 × value(give)) && value(give) ≥ ceil(0.67 × value(get))   // ✎ v3 К2
// + pairTrades(from,to) < (from або to — Переговник ? 3 : 2)  (✎ v4 D58); жоден предмет не повертається тій самій стороні раніше ніж за 3 раунди; !lastRound
// ✎ v4 Р4-К1: купівля за гроші — це той самий обмін, тож ціна ≤ ~1,49× номіналу; середній бот просить ≤ 1,45×
// ✎ v4 D50: redeemCost рахується для поточного власника; отримувач одразу платить 10%, і далі викуп без +10%
```

Пропозиції, створені під час AUCTION чи DEBT, приймаються (створюються), але `TRADE_ACCEPT` відхиляється з `BLOCKED_BY_INTERRUPT`, а їхній TTL кімната ставить на паузу. Окремої «черги» в engine немає (⚠ F-23). ✎ v4 D48: пропозиції боржника в його DEBT живуть 15 с, без кулдауну, до 2 одночасно; таймери інших пропозицій і таймер кроку активного гравця стоять.

### 4.7 Картки

`drawCard`: якщо `drawPile` порожній, кімната вставляє `SYS_SHUFFLE` (перестановку `discard`). Картка йде в `discard` одразу після виконання, крім `jailPass`.

| Ефект | Виконання | Після |
| --- | --- | --- |
| `bankPays` | cash += floor(amount × R) | `postRoll` |
| `payBank` | `charge(bank, ceil(amount × R))` (D59: платежі банку вгору) | `postRoll` / DEBT |
| `nextUpgradeDiscount` | upgradeDiscountToken = 1 (макс. 1, не обмінюється) | `postRoll` |
| `shift` | позиція +8 mod 32; бонус «Старту», якщо перетнули 0; `resolveLanding` | |
| `moveTo` | вперед до клітинки; бонус, якщо перетнули 0 (⚠ F-13); `resolveLanding` | |
| `skipNextTurn` | skipTurns += 1 (✎ v7 D197); поточний ланцюг дублів **триває** (⚠ F-12); не тайм-аут (D54) | `postRoll` |
| `extraDie` | ✎ v6 D141: d = spare.dice[0] поточної дії (✎ v8 D230) (ROLL або CARD_CHOOSE); рух на d вперед, без дубля; `resolveLanding` | |
| `jailPass` | jailPasses = 1 (у колоді одна така картка) | `postRoll` |
| `auctionOwnWithBonus` | ✎ v5 Р5-К1, D101: `CARD_CHOOSE{cell}`: власний об'єкт без покращень у групі або інфраструктура, незаставлений; push AUCTION(reason='cardTrade', seller=seat, seller не ставить, maxBid = floor(1.49 × nominal)); виручка продавцю = сплачене переможцем (Аукціоніст ceil(0.9 × bid)) + floor(0.1 × min(bid, nominal)) від банку; без ставок — лишається продавцю ✎ v6 D138: у `lastRound` варіант вимкнено; minBid = ceil(0.5 × nominal); за рівних ставок на maxBid виграє раніша; у pairTrades не рахується | `postRoll` після аукціону |
| `choice` | ✎ v4 D52: cardChoice = {…}; ✎ v5 D109: поки cardChoice ≠ null, інші дії активного гравця, крім FORFEIT, відхиляються; таймер кроку; `CARD_CHOOSE` або `SYS_TIMEOUT(cardChoice)` → timeoutPick (D113; платіж #5 понад готівку → DEBT); неможливий варіант вимкнено в момент тягнення (✎ v9 D258); якщо timeoutPick вимкнено — єдиний доступний варіант; картка з одним доступним варіантом застосовується сама (D238); lastRound: #5 лише платіж, #12 без ефекту (D238); #2 іде в скид після повторного тягнення | залежить від варіанта |
| `globalInstant` | для кожного active у порядку ходу; **не** займає слот активної глобальної; ✎ v5 D110: G6 = +50 без ×R | `postRoll` (⚠ F-09) |
| будь-яка глобальна | ✎ v5 D110: якщо ця картка вже спрацювала в поточному раунді, вона йде в скид і тягнеться наступна (кімната вставляє SYS_SHUFFLE за потреби) | |
| `globalLasting` | globalEvent = {…, expiresAtEndOfRound: round + 1}; замінює попередню | `postRoll` |

R = min(2, 1 + 0,1 × (round − 1)) для карток з `scaleByRound` (✎ v5 D110: G6 без масштабу). Картки «на Затримку» в колоді немає. ✎ v6 D141: `CARD_CHOOSE` теж несе `spare: { dice; deckOrder }` (✎ v8 D230) (картка #2 «ще одна картка»).

### 4.8 Борг і банкрутство

```
charge(payer, creditor, amount):
  if payer.cash >= amount: перевести amount цілим числом (⚠ F-06), подія
  else: push DEBT{payer, creditor, amount}     // нічого не списується частково (⚠ F-25)
```

| Дія | Предикат | Ефект |
| --- | --- | --- |
| `SELL_UPGRADE` / `MORTGAGE` | by = debtor | як §4.5 |
| `TRADE_*` | debtor — сторона обміну | ⚠ F-02 |
| `DEBT_PAY` | cash ≥ amount | перевести; pop; виконати `resume` |
| `DECLARE_BANKRUPTCY` | liquidationValue(debtor) < amount (⚠ F-24) | pop DEBT; push LIQUIDATION |
| `FORFEIT` | by = debtor у своєму DEBT | ✎ v4 D42: = банкрутство перед цим кредитором |
| `FORFEIT` у `rolePick` / `roundStart` (✎ v9 D261) | — | rolePick: місце вибуває до старту, роль не видається; roundStart: кімната відкладає дію до кінця відкриття міні-колоди |
| `FORFEIT` поза DEBT | ✎ v5 D109: будь-коли; ✎ v9 D255: status = 'surrendered' одразу, місце фіксується в момент здачі (пізніше = вище); якщо лишився 1 гравець зі status = active — `finished` одразу, черга його лотів не розігрується (D237); ✎ v8 D225: якщо стек переривань не порожній — гравець одразу перестає діяти (на аукціоні = пас, також колишній лідер, якого перебили; поточний лідер — після `SYS_AUCTION_CLOSE`, D109), борг перед ним стає боргом перед банком, seat → `pendingSurrenders`; майно на аукціони, коли стек спорожніє, після лотів попереднього банкрута; потім хід вибулого переходить наступному; у `awaitBuy` спершу DECLINE_BUY (аукціон іде без цього гравця), потім здача; у `cardChoice` картка йде в скид | останнє місце серед active; майно як при банкрутстві перед банком |
| інші дії боржника | — | ✎ v4 D49: лише SELL_UPGRADE, MORTGAGE, TRADE_*, DEBT_PAY, DECLARE_BANKRUPTCY, FORFEIT; у DEBT «Останнього раунду» без TRADE_* (D47) |
| `DEBT_PAY` авто (✎ v8 D238) | після кожної дії боржника cash ≥ amount | кімната шле `DEBT_PAY` сама |
| `SYS_TIMEOUT(debt)` | — | автоліквідація (⚠ F-01): продавати покращення від найдорожчого за ціною рівня (✎ v8 D238, тай-брейк менший номер клітинки), далі заставляти від найдешевшого об'єкта, тай-брейк за індексом клітинки (✎ v4 D58), доки cash ≥ amount → `DEBT_PAY`; не вистачило → банкрутство |

**Ліквідація.** Покращення продаються банку (+50% у cash боржника). Далі cash → кредитору в межах боргу. Об'єкти з `queue` по черзі йдуть на AUCTION(reason = liquidation); виручка → кредитору, доки `owedRemaining > 0`, решта банку. Карта-пропуск повертається в скид. ✎ v4 D59: заставлений лот без ставок повертається банку незаставленим; виручка за покращення банкрута йде кредитору. ✎ v4 D42: якщо здається кредитор, його вимога стає вимогою банку. `FORFEIT` поза боргом = останнє місце серед active на цей момент, майно як при банкрутстві перед банком. ✎ v8 D238: status = bankrupt одразу при DECLARE_BANKRUPTCY (неактивний: не ставить, не обмінюється); усі його пропозиції закриваються; якщо active ≤ 1 → `finished` без аукціонів (D237). Місця вибулих: за порядком вибування, пізніше = вище. Після черги `pendingSurrenders` обробляються по одному (D225).

### 4.9 Кінець і капітал

```
capital(seat) = cash
              + Σ owned unmortgaged: nominal
              + Σ levels: floor(0.5 × levelPrice)
              + Σ owned mortgaged: nominal − redeemCost(cell, seat)
              + jailPasses × jailFine                              // ✎ v4 C-16 (edge #23)
ranking: capital desc, cash desc, seat index desc            // edge #20
```

---

## 5. Таймери (власник: кімната)

| Таймер | Тривалість | Скидається | `SYS_TIMEOUT` → дефолт engine |
| --- | --- | --- | --- |
| Вибір ролі | ✎ v4 D44: 10 с для всіх одночасно; ✎ v6 Р6-К7: 20 с для всіх, якщо є новий гравець | — | випадкова з двох своїх (D104) |
| Вибір на картці | ✎ v4 D52: крок ходу | — | варіант без платежу |
| Крок ходу | 30 с; ✎ v8 D221: коли крок скінчився, він триває за рахунок «Запасу»; ✎ v6: після дії лише крок, резерв не горить (D155); старт після серверної тривалості анімацій (D154; ✎ v8 D236: кидок і рух 4 с, картка 3 с, кінець ходу 1 с, камера 1 с) | кожен крок (⚠ F-07) | ROLL / аукціон / END_TURN |
| «Запас» (✎ v8 D221, D179) | резерв 60 с + банк, один пул; за хід перші 12 с рішення безкоштовні (їх бере годинник), кожна секунда понад 12 с за хід знімається один раз | — | «Запас» = 0 → таймер ходу |
| Таймер ходу після «Запасу» (✎ v8 D219) | 12 с на весь хід (24 с у «Навчальному» і «Спокійному темпі»; ✎ v9 D250: 12 с і в темпах після D220); ✎ v9 D253: якщо «Запас» скінчився посеред ходу — від цього моменту; кільце показує цей залишок (D251) | — | дії за замовчуванням до кінця ходу; вільний об'єкт — купити за номінал, якщо вистачає (D249) |
| Рішення «Затримки» | той самий крок | — | ROLL |
| Аукціон | 10 с, +до 3 с за ставку, ✎ v5 D111: стеля = база + 10 с (⚠ F-16); перший у перших 3 партіях не коротше 20 с, у «Спокійному» 40 с (D61, ✎ v8 D239); «Навчальний темп»: база 15 с, стеля 25 с (Р4-К3, D111) | — | `SYS_AUCTION_CLOSE` |
| Борг | ✎ v3 К3: 45 с без резерву; «Навчальний темп» 60 с (✎ v5 D111); ×2 у «Спокійному»; ✎ v8 D222: «Запас» не витрачає, годинник бере не більше 12 с; пропозиція боржника 15 с; у «Першій грі» без таймера (D61) | — | автоліквідація |
| Після дії | ✎ v9 D252: час після кидка = час рішення за D221 (перші 12 с ходу, далі «Запас»); ✎ v5 D114: кидок зроблено, «Завершити хід» не натиснуто — END_TURN не рахується як тайм-аут ходу; автозавершення 2 с за замовчуванням, крім ходу з доступною знижкою «Ярмарку» | — | END_TURN |
| Пропозиція обміну | 30 с / 60 с Переговник; «Навчальний темп» 45 с (✎ v5 D111); пауза під час переривань | — | `SYS_TRADE_EXPIRE` |
| Кулдаун обміну | ⚠ F-22: 20 с; ✎ v8 D231: перевіряє кімната, engine часу не знає | — | — |
| Ліміт партії | 40 хв; ✎ v4 D45: з кожного ходу (реальний − очікування рішення) + min(очікування, 12 с); аукціон повністю; обміни інтервалів не створюють; борг = час рішення боржника з межею 12 с; стоїть у паузі й під час відновлення; у «Першій грі» реальний час | — | `SYS_TIME_LIMIT_REACHED` |
| Банк часу | ✎ v6 Р6-К1: limitMin × 60 ÷ (2 × гравців) с на гравця, ×2 у «Навчальному» і «Спокійному» (D178); частина «Запасу» (✎ v8 D221) | — | — |
| Аварійна межа (✎ v8 D220, замінює кінець D194) | реальний час без пауз = 2,5 × ліміт | — | `SYS_EMERGENCY_TIME`: «Запас» усіх = 0, далі D219 для всіх; кінець за годинником; у «Без таймерів» не діє (D224) |
| Особисті ×2 (✎ v8 D224, D209) | скрінрідер або «План»: таймер кроку і резерв ×2, банк ні; з темпами не множиться, більше значення | — | — |
| «Спокійний темп» | ✎ v6 Р6-К5: усі таймери ×2, годинник і банк без змін; «Без таймерів» у соло вимикає таймери гравця | — | — |
| Обрив у кімнаті | ✎ v6 Р6-К4: перші 90 с на партію (D177) таймер боргу стоїть, «Запас» не горить, бот лише кидає і платить; ✎ v8 D223: після бюджету обрив на своєму ході = час рішення з першої секунди (із «Запасу» за D221) | — | — |
| Пауза в соло | ✎ v6 Р6-К4: будь-яка партія без інших людей; ✎ v5 D107: до 30 хв у фоні, далі кімната закриває партію з підсумком; D144: «Перша гра» без дій 3 хв → «Продовжити?», 10 хв → пауза; ✎ v8 D223: соло з обривом (без сигналу «фон») — ці правила, а не D157 | — | `SYS_NO_HUMANS` |
| Відновлення | ✎ v4 D81: після рестарту таймер кроку стартує з повною тривалістю | — | — |
| Прийняття дії | ✎ v4 D85: дія дійсна, лише якщо прийшла до тайм-ауту; клієнт закінчує на ~300 мс раніше | — | — |

Поки на стеку є переривання, таймер кроку поточного гравця на паузі.

## 6. Інваріанти для property-тестів

1. Σ cash усіх + bank_delta = const, де `bank_delta` рахує лише платежі банку й виплати банку. P2P-перекази зберігають суму точно (⚠ F-06).
2. Усі гроші цілі й ≥ 0 поза DEBT.
3. Кожна клітинка має не більше одного власника; level > 0 ⇒ уся група в одного власника і сама клітинка не заставлена (✎ v4 C-13: інший об'єкт групи без рівня заставити можна, але тоді `BUILD` у групі заборонено).
4. Банкрут не володіє нічим і має cash = 0 — перевіряється після черги його лотів (✎ v9 D261).
5. Жодна легальна дія в останньому раунді, **крім виграшу аукціону нижче номіналу, ренти/подій і прийняття обміну з openedBeforeLimit (✎ v8 D229)**, не збільшує `capital` (рішення Q2; ✎ v4 C-15: попереднє формулювання було хибним для аукціону).
8. ✎ v4: у журналі лише seatId, без userId (D90); `SYS_*` з випадковістю лише від кімнати через crypto.randomInt (D85).
6. Replay журналу дає побітово той самий стан і ту саму проєкцію для кожного глядача.
9. ✎ v5 D100: `upgradePrice ≥ ceil(0.5 × levelPrice)` за будь-яких знижок.
10. ✎ v5 Р5-К2: жоден виконаний обмін не переносить більше 1 клітинки в кожен бік; «Торги на площі» не приймають ставку > floor(1.49 × nominal).
7. `project(state, viewer)` ніколи не містить `deck.drawPile`, чужих `trades`, `auction.passed` (крім Аукціоніста), майбутніх `rolePick.offers`.

## 7. Проєкція для клієнта

| Поле | Хто бачить |
| --- | --- |
| seats (`zapasLeftMs` видно всім, D172), cells, turn, round, lastRound, globalEvent, top interrupt (без `passed`) | усі |
| cash суперників | ✎ v3 К5: усі |
| role суперників | усі після `SYS_ROLE_RESOLVE` (D9, D44) |
| `auction.passed` | Аукціоніст |
| trades | лише from і to |
| deck, globalMiniDeck, майбутні offers, чужі picks | ніхто; ✎ v4 D84: події `engine` теж проходять проєкцію глядача |

## 8. Схема скіна (мінімум для MVP)

```ts
interface SkinManifest {
  id: string; version: string;
  coreRuleset: string;                  // напр. 'core-1.0.0'; CI перевіряє сумісність
  cells: Record<CellIndex, { name: string; shortName: string /* ≤14 */; a11y: string; asset: string; upgradeAssets?: [string, string, string]; silhouette: string; nameCheck: { source: string; date: string; result: string } }>;   // ✎ v7 D95, D198
  stageNames: [string, string, string];  // ✎ v7 D204: «Оновлення / Розквіт / Перлина острова»
  locales: Record<string, Record<string, string>>;   // ✎ v7: переклади, ключі {term.*} (D203)
  terms: Record<string /* term.* */, string>;   // ✎ v8 D247: map ключів term.*; titles прибрано (титули дає мета, T9)
  groups: Record<GroupId, { name: string; color: string; icon: string }>;
  corners: { start: string; jail: string; fair: string; goToJail: string };   // ✎ v6 D146: freeZone → fair
  cards: Record<string /* CardDef.id */, { title: string; text: string; art: string; opt1?: string; opt2?: string; badge?: string }>;   // ✎ v8 D247: варіанти вибору і бейдж
  roles: Record<RoleId, { characterName: string; portrait: string; toastLine: string }>;
  currency?: { name: string; symbol: string };   // ✎ v7: необов'язкове; нейтральний «мушлі», укр без назви, значок монети (texts-v1 T1)
  integrity: { sha256: string; signature: string };   // D92
  legal: { sources: string[]; permissions: string[] };
  // балансу немає: «шаблон балансу» відкладено (⚠ F-31)
}
```

CI має перевіряти: усі 32 клітинки й 20 карток мають тексти; ключі `cards` збігаються з `deck` ядра; немає зайвих ключів.
