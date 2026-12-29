# Rollisle — тексти і контент v1.2

16.12.2026 · v1.2 за D250 і D254 (раунд 9, R9-10); бекап v1.1: [texts-v1.1.md](texts-v1.1.md). v1.1 за D244–D247 (раунд 8 аудитів) і знахідками R8-4 (H1, H2, M1–M15, L1–L13); v1 — чернетка за D181. Бекап v1: [texts-v1.0.md](texts-v1.0.md). Spec не змінювалась; колоду (design/event-deck.md) змінено в одному рядку (#3 без роду, v7.1).

**Що нового у v1.2.**

- Тост аварійної межі `ui.toast.emergency` (D220, D250): після 2,5 × ліміт усім 12 с на хід, також у темпах — розділи 4.9, 4.12; глосарій 20 доповнено.
- Чесна обіцянка тривалості для кожного темпу `ui.tempo.*` (D254): «Навчальна» партія на 20 хв ліміту — близько 50 хв (стіл 47–51 хв) — новий розділ 4.13, плейсхолдер `{room.realMin}` у 6.2.
- Метрика медіани в `game_end`: 54–66 хв на 40 хв ліміту замість 35–60 (D254) — розділ 10.

**Що нового у v1.1.**

- До згоди аналітика не записується нічого, навіть на пристрій (D767), `age_gate_blocked` — знеособлений лічильник, згода всюди до юриста (D244, H1, M13) — розділ 10.
- Кнопка L04: адресат-бот отримує мінімальну суму, яку прийме його політика; у дуелі — чернетка «об'єкт на об'єкт»; метрика ініціації = `hint_action` + `trade_result` (D245, H2) — розділи 3, 10.
- Колода: одне джерело UK-текстів = event-deck v7.1; #13 без «кинь»; `{cell}` лише в називному; нейтральні #3, #14 без роду (D246, M4–M6, M15) — розділи 5.6, 6.
- L14 за роллю, «не більше 1 власності з кожного боку», ключі `term.*` і таблиця власників, a11y-шаблон з типом для всіх клітинок, описи 6 ролей, «Проста», швидкі фрази, тости тайм-ауту, `is_first_match` і `is_newbie`, `{limit}` з налаштувань кімнати, `rules.*` з таблицею полів engine (M3, M7–M12, M14).
- SkinManifest за D247: `terms`, `cards` з `opt1`/`opt2`/`badge`, без `titles` — розділ 9.1. Engine-draft ✎ v8 це вже має (M2); таблицю таймерів §5 переписано в D241 (M1).
- Числа на spec v8: «Запас», крок після «Запасу» 12/24 с на весь хід, борг 45/60 с, капітал з карткою-пропуском (L2); EN «Spare time» замість «Time bank» (L3); en-GB правки (L4); дрібні L1, L5–L13.

## 1. Про документ

**Нові тексти** (з 29.12) пишемо не сюди, а окремим файлом у `texts/` (див. `texts/README.md`): паралельні PR, що дописували цей файл, конфліктували. Текст, який уже є тут, правимо тут. Перевірки читають цей файл і всі файли `texts/` разом.

Тут лежать усі тексти гравця, яких бракувало spec: глосарій, ledger понять, онбординг, дані укр-скіна, титули, таблиця власника рядків і події аналітики. Числа й правила живуть у spec і ядрі; документ дає лише слова й ключі (D26).

**Джерела.** spec v8 (/mnt/project-files/spec.md), рішення раунду 8 D219–D248 (audit-round8/consolidated.md) і раунду 7 D175–D218; engine-draft ✎ v8 (audit3-engine/engine-draft.md); мета-гра, нейтральний скін і UX spec v2 (/mnt/project-files/content/); колода «Україна» v7.1 (design/event-deck.md); звіти R7-2, R7-3, R8-4. Якщо текст тут розходиться з числом у spec, чинна spec, а текст правимо.

**Правила тексту** (D68, D172, D216).

- Мови MVP: українська (uk) і англійська en-GB (Р4-К5, D216): colour, neighbour, harbour, «−25%», числа за локаллю.
- Нік не відмінюємо: «Хід: Гліб», «Рента → Гліб: 64». Назва клітинки `{cell}` і будь-яка назва зі скіна (`{term.*}`, `{card.*}`, `{group.name}`) стоять лише в називному відмінку, після двокрапки або як підмет: «Клітинка: {cell}», «Заставлено: {cell}», «Рух: {cell}» (D216). Ніколи після прийменника чи дієслова: не «на {cell}», не «Взяти {term.pass}» (R8-4 M6).
- Множина лише через ICU MessageFormat: `{n, plural, one {# хід} few {# ходи} many {# ходів} other {# ходу}}` / `{n, plural, one {# turn} other {# turns}}`.
- Банер ≤40 символів, підказка ledger ≤60 символів і дієслово першим, коротка назва клітинки ≤14 символів у кожній локалі.
- Без роду в звертаннях до гравця: «Є досвід…», «Твій хід», а не «Ти грав…». Ролі й персонажі скіна мають свій рід, це нормально.
- Будь-яке число правил у тексті = плейсхолдер з ядра (розділ 6), ніколи не цифра в рядку скіна (M16).

**Ключі.** Рядок має ключ `область.назва`. Ключі `term.*`, `cell.*`, `group.*`, `card.*`, `role.*`, `stage.*` дає маніфест скіна; `ui.*`, `hint.*`, `onb.*` дає UX; `meta.*` дає мета-гра. У рядку UX назва зі скіна стоїть як `{term.fair}`, а не словом (D203).

**Позначки.** 🔵 = рекомендований варіант, прийнятий Claude за дорученням Pasha (16.12, 14:44); наступний раунд може оскаржити. ✎ v1.1 = змінено у v1.1. Нових механік і чисел документ не вводить; де правила бракує, стоїть 🔵 «питання» без числа.

## 2. Глосарій: 20 термінів (D64, D161)

Глосарій відкривається з «?» у меню партії і в Налаштуваннях → «Як грати»; довге натискання на елемент дає той самий рядок тултіпом. Терміни з ключем скіна гравець бачить назвою свого поля. Числа в прикладах підставляються з ядра і кімнати (розділ 6), тут показано значення spec v8 для партії на 40 хв.

| № | Термін (ключ) | Визначення UK | EN: term — definition | Де вперше |
| --- | --- | --- | --- | --- |
| 1 | Об'єкт (`term.property`) | Клітинка групи, яку купуєш і з якої береш ренту: найдешевший коштує 70. | Property — a space in a set that you buy and collect rent on: the cheapest costs 70. | Картка купівлі на першій вільній клітинці |
| 2 | Група (`group.*`) · Україна: регіони (Поділля…) · Острів: Рибальська бухта… | Три об'єкти одного кольору: хто має всі три, бере подвійну ренту і може будувати. | Set — three properties of one colour: own all three to double the rent and start building. | Картка об'єкта, рядок «1 з 3» |
| 3 | Інфраструктура (`cell.5, 12, 21, 28`) · Україна: Трамвайне депо, Морський порт, Лінія передач, Зв'язок · Острів: Вітряки, Канатна дорога, Маяк, Голубина пошта | Чотири клітинки, рента яких росте з їхньою кількістю у власника: 30, 60, 100, 160. | Infrastructure — four spaces whose rent grows with how many the owner has: 30, 60, 100, 160. | Картка купівлі інфраструктури |
| 4 | Рента | Плата власнику, коли стаєш на його незаставлений об'єкт: 16 без групи, 32 з групою. | Rent — what you pay the owner when you land on their unmortgaged property: 16 alone, 32 with the full set. | Перший платіж або отримання ренти |
| 5 | Рівень (`stage.1–3`) · обидва скіни: Оновлення, Розквіт, Перлина острова | Будівля на об'єкті повної групи, до 3 рівнів; на 3-му рента у 24 рази більша: 16 → 384. | Level — a building on a full-set property, up to 3 levels; level 3 rent is 24× the base: 16 → 384. | Перша повна група, кнопка «Будувати» |
| 6 | Застава | Банк дає 50% номіналу, і об'єкт не бере ренту; викуп = застава + 10% номіналу: за 190 отримаєш 95, викупиш за 114. | Mortgage — the bank pays 50% of the price and the property stops earning; to redeem, repay it plus 10%: 95 now, 114 to redeem. | «Моє майно» або екран боргу |
| 7 | Аукціон | Якщо об'єкт не купили за номінал, торгуються всі, від 50%: для 190 старт 95. | Auction — if nobody buys at full price, everyone bids, starting at 50%: 95 for a 190 property. | Перша відмова від купівлі |
| 8 | Обмін, власність | Угода з будь-ким у будь-який момент: не більше 1 власності з кожного боку плюс гроші. Власність = об'єкт або інфраструктура. ✎ v1.1 | Trade, property — a deal with anyone at any time: at most one property each way, plus cash. A property is a set space or an infrastructure space. | Кнопка «Обмін» або підказка ledger |
| 9 | Стеля ціни | Кожен в обміні отримує ≥67% вартості того, що віддає, тож об'єкт за 190 не продати дорожче 283. | Price cap — each side must get ≥67% of what it gives, so a 190 property sells for 283 at most. | Картка обміну |
| 10 | Старт (`term.start`) · Україна: Роздоріжжя · Острів: Причал | Кут, з якого всі рушають; кожен прохід дає +240. | Start — the corner everyone sets off from; each pass pays +240. | Перший прохід |
| 11 | Затримка (`term.jail`), пропуск (`term.pass`) · Україна: Карантин документів, Довідка · Острів: Штиль, Попутний вітер | Кут, де чекаєш до 3 ходів; виходиш дублем, штрафом 40 або карткою-пропуском. | Hold — the corner where you wait up to 3 turns; leave with a double, a 40 fine or a pass card. | Перша зупинка в утриманні |
| 12 | Ярмарок (`term.fair`) · Україна: Ярмарок · Острів: Лісопилка | Кут, де одразу купуєш 1 рівень на своїй повній групі на 25% дешевше: 120 → 90; знижка згорає наприкінці ходу. | Fair — the corner where you can buy one level on your full set at 25% off: 120 → 90; it expires at the end of the turn. | Перша зупинка на куті |
| 13 | Подія (`term.event`) · Україна: Чутки · Острів: Пляшка | Клітинка, де тягнеш картку: гроші, рух або вибір з двох варіантів. | Event — a space where you draw a card: money, a move or a choice of two. | Перша картка |
| 14 | Подія острова (`term.islandEvent`) | Картка для всіх: разова діє одразу, тривала до кінця наступного раунду, наприклад рента об'єктів ×1,25. | Island event — a card for everyone: one-off ones apply at once, lasting ones until the end of next round, e.g. property rent ×1.25. | Бейдж у центрі поля |
| 15 | Податок (`term.tax`) · Україна: Комуналка, Плата за вивіску · Острів: Портовий збір, Штормовий фонд | Платиш банку 100 або 10% готівки, менше з двох: з 600 готівки це 60. | Tax — pay the bank 100 or 10% of your cash, whichever is less: 60 if you hold 600. | Перша зупинка на податку |
| 16 | Роль (`role.*`) | Здібність на всю партію: Будівельник платить за рівень на 15% менше, 120 → 102. | Role — a perk for the whole game: the Builder pays 15% less per level, 120 → 102. | Вибір ролі |
| 17 | Борг і банкрутство | Не вистачає готівки на платіж: {room.debtSec} с, щоб заставити, продати або обмінятися (у «Навчальному темпі» 60 с); не вистачає всього майна — банкрутство, і ти глядач. ✎ v1.11 | Debt and bankruptcy — short of cash: {room.debtSec} s to mortgage, sell or trade (60 s at Learning pace); if everything isn't enough, you're bankrupt and watch. | Перший платіж понад готівку |
| 18 | Капітал | Готівка + номінал незаставленої власності + 50% вартості рівнів + заставлені за мінусом викупу + {rules.jailPassValue} за картку-пропуск; коли час вийшов, місця йдуть за ним. ✎ v1.1 | Net worth — cash + unmortgaged prices + 50% of levels + mortgaged minus redemption + {rules.jailPassValue} for a pass card; when time runs out, it decides places. | Смуга капіталу, «Місце 2 · −180» |
| 19 | Годинник партії, Останній раунд | Партія йде {limit} хв за годинником; потім догравається «Останній раунд», обміни закриті. ✎ v1.1 | Game clock, Final round — the game runs {limit} min on the clock; then one final round is played, trades closed. | Годинник біля аватарів |
| 20 | Запас | Твій час на роздуми: резерв + банк часу. Перші 12 с рішень за хід безкоштовні, далі час іде із «Запасу»; коли він скінчиться, на весь хід лишається {room.postSpareTurnSec} с (12 с, у «Навчальному» і «Спокійному темпі» 24 с). Якщо партія затяглася до 2,5 × ліміт, «Запас» вимикається в усіх і кожному лишається 12 с на хід, також у темпах. ✎ v1.2 | Spare time — your thinking time: reserve plus time bank. The first 12 s of decisions each turn are free, then it draws on Spare time; once it's gone, you get {room.postSpareTurnSec} s for the whole turn (12 s, 24 s at Learning or Relaxed pace). If a game runs to 2.5 × the limit, Spare time switches off for everyone and each turn gets 12 s, at any pace. | Кільце біля аватара, перше спрацювання |

Вільні 12 с за хід — `{room.freeDecisionSec}` у тексті «Як грати». EN-назва «Запасу» — **Spare time**, не "Time bank": банк часу — лише частина «Запасу» (R8-4 L3). ✎ v1.1

**Терміни в інтерфейсі (одна річ = одна назва)** ✎ v1.10. Аудит зрозумілості партії r1 (22.12) знайшов кілька назв для однієї речі. Відтепер у всіх екранах гри, у партії й поза нею, чернетка, прийнято за дорученням Pasha (23.12):

| Що | UK | EN | Не вживаємо |
| --- | --- | --- | --- |
| Усе, чим гравець володіє (вкладка, док, підсумки) | майно («Моє майно», «Майно») | properties («My properties», «Properties») | UK «власність» як назва списку; EN holdings |
| Одна річ, яку можна купити, заставити, обміняти (об'єкт або інфраструктура) | власність | property | EN holding |
| Клітинка групи | об'єкт | property | — |
| Три клітинки одного кольору | група | set | EN group |
| Будівля на об'єкті, 1–3 | рівень | level (✎ v1.12, З424: плитка капіталу й стовпчик таблиці підсумків — «Будівлі» / Buildings, бо «Рівні 0» читали як рівень гравця) | UK покращення (виняток до зміни закоміченого тесту: `ui.card.globalUpgrade` «Покращення −{pct}»); EN upgrade |
| Сума на картці купівлі, в обміні | ціна | price | номінал в обміні |
| База ставок аукціону, застави, капіталу | номінал | face value | — |
| Головний екран поза партією | головна | home | хаб |

Повні назви UA для глосарію й a11y: Чутки → «Чутки з базару» / Market Rumours; Пляшка → «Пляшка з запискою» / Message in a Bottle (нейтральний скін §2).

## 3. Ledger: 16 понять (D62, D63, D117)

Підказка з'являється при першій появі поняття в будь-якій партії, лише після дії, не більше однієї за хід, бюджет 5 с (D16, D154). Поняття засвоєне, коли дію виконано раз або підказку показано двічі (D62); колонка «Засвоєно» каже, що саме рахується. Ledger один на акаунт і зливається з гостьовим (D165). Підказки з кнопкою дії діють у будь-якій партії до засвоєння, у «Першій грі» обов'язкові (D117). Для рішень з таймером (L01, L02, L09) текст стоїть на самій картці при першій появі, а не рядком після дії (D61; L01 додано у v1.1, R8-4 L8).

| id | Поняття | Тригер (перша поява) | Підказка UK (≤60) | Hint EN | Кнопка дії | Засвоєно |
| --- | --- | --- | --- | --- | --- | --- |
| L01 | Купівля | Перша картка купівлі (текст на картці) ✎ v1.1 | Купи, і рента з інших піде тобі | Buy it and others pay you rent | — | 1 купівля |
| L02 | Аукціон | Перший аукціон (текст на картці) | Став більше або пасуй: пас остаточний | Bid higher or pass: passing is final | — | 1 ставка |
| L03 | Рента | Перша рента, сплачена або отримана | Платнику: Плати ренту, коли стаєш на чужий об'єкт · Отримувачу: Отримуй ренту, коли стають на твій об'єкт ✎ v1.1 | Payer: Pay rent when you land on another's property · Receiver: Collect rent when others land on your property | — | 2 покази |
| L04 | Група | Маєш 2 з 3, третій у когось іншого | Збери групу: рента ×{rules.groupRentMult} і можна будувати | Complete the set: rent ×{rules.groupRentMult}, then build | «Запропонувати: {nick} · {amount}» або «Запропонувати: {nick} · обмін» → готова чернетка (D245) ✎ v1.1 | 1 повна група |
| L05 | Обмін | Перша вхідна пропозиція або перший тап «Обмін» | Міняйся: до 1 власності з кожного боку плюс гроші ✎ v1.1 | Trade: up to one property each way, plus cash | — | 1 обмін |
| L06 | Будівництво | Перша повна група | Будуй рівні: рента зросте до ×{rules.levelRentMult3} | Build levels: rent grows up to ×{rules.levelRentMult3} | «Будувати» → заповнений кошик | 1 рівень |
| L07 | Рівень за коло | «+» недоступний через межу D56 | На тому ж об'єкті новий рівень через {n, plural, one {# хід} few {# ходи} many {# ходів} other {# ходу}} | Same property: next level in {n, plural, one {# turn} other {# turns}} | — | 2 покази |
| L08 | Застава | Бракує готівки на купівлю чи рівень (поза боргом) | Застав об'єкт, щоб отримати {amount} | Mortgage a property to raise {amount} | «Моє майно» | 1 застава |
| L09 | Борг | Перша фаза боргу (текст на картці) | Збери суму: застав, продай рівні або міняйся | Raise it: mortgage, sell levels or trade | — | 1 закритий борг |
| L10 | Затримка | Перше утримання на `term.jail` | Вийди дублем, штрафом {rules.jailFine} або карткою-пропуском | Leave with a double, a {rules.jailFine} fine or a pass | — | 1 вихід |
| L11 | Ярмарок | Перша зупинка на `term.fair` з повною групою | Купи рівень −{rules.fairDiscount} до кінця ходу | Buy a level at −{rules.fairDiscount} this turn | «Будувати» → кошик зі знижкою | 1 купівля або 2 покази |
| L12 | Інфраструктура | Перша купівля інфраструктури | Збирай інфраструктуру: що більше, то вища рента | Collect infrastructure: more means higher rent | — | 2 покази |
| L13 | Подія острова | Перша подія острова | Подія діє на всіх гравців, не лише на того, хто її витяг (✎ v1.12) | This event affects every player, not just whoever drew it | — | 2 покази |
| L14 | Роль | Перше спрацювання своєї ролі | Шаблон за роллю, таблиця нижче ✎ v1.1 | Per-role template, table below | — | 2 покази |
| L15 | Останній раунд | Перший «Останній раунд» | Рахуй капітал: обміни закриті, місця за ним | Count your net worth: trades closed, places follow it ✎ v1.1 | — | 1 показ |
| L16 | Запас | «Запас» уперше почав витрачатися | Вирішуй швидше: зараз іде твій «Запас» | Decide faster: your spare time is running ✎ v1.1 | — | 2 покази |

**L14 за роллю** (R8-4 M7) ✎ v1.1. Без дієслова з родом: назва ролі стоїть як підмет перед двокрапкою; «+» лише для отриманих грошей, для знижок «−». Персонаж скіна в підказці не з'являється (D216).

| RoleId | Тригер | Підказка UK (≤60) | Hint EN |
| --- | --- | --- | --- |
| builder | Перший рівень зі знижкою ролі | Глянь: {role.name} · рівень дешевший на {amount} | Look: {role.name} · level {amount} cheaper |
| negotiator | Перша пропозиція одразу після відхилення | Глянь: {role.name} · пропонуй без паузи | Look: {role.name} · offer again without waiting |
| auctioneer | Перший виграний аукціон зі знижкою ролі | Глянь: {role.name} · аукціон дешевший на {amount} | Look: {role.name} · auction {amount} cheaper |
| logist | Перша рента інфраструктури з бонусом | Глянь: {role.name} · рента інфраструктури +{amount} | Look: {role.name} · infrastructure rent +{amount} |
| financier | Перша застава або викуп з бонусом ролі | Глянь: {role.name} · застава дала ще +{amount} | Look: {role.name} · mortgage paid +{amount} extra |
| traveler | Перший бонус «Старту» з бонусом ролі | Глянь: {role.name} · {cell.0} дав ще +{amount} | Look: {role.name} · {cell.0} paid +{amount} extra |

Для фінансиста, якщо першою сталася викупна дія: «Глянь: {role.name} · викуп без +{amount}» / "Look: {role.name} · redeemed with no {amount} fee". «{cell.0} дав» — рід дієслова за назвою «Старту» в скіні: укр «Роздоріжжя дало», нейтр. «Причал дав»; тому скін дає готовий рядок `role.traveler.hint` (UK), а EN шаблон спільний. 🔵

- `{nick}` не відмінюється (D172), тому формат кнопки «Запропонувати: Борис · 120», а не «Борису 120» з прикладу D63. 🔵
- **Сума кнопки L04** (D245, R8-4 H2) ✎ v1.1. Адресат-людина: `{amount}` = номінал потрібного об'єкта. Адресат-бот: `{amount}` = мінімальна сума, яку прийме політика саме цього бота (легкий від новачка 1,2× номіналу, середній 1,45×), завжди не більше стелі ціни. Бот, що за політикою не продає за гроші (дуель D96), отримує кнопку «Запропонувати: {nick} · обмін» / "Offer: {nick} · swap": чернетка «об'єкт на об'єкт» з найдешевшим об'єктом гравця без рівнів, який бот прийме. Якщо бот не прийме жодного варіанта, кнопки немає, лишається лише підказка. Суму і чернетку рахує кімната (модуль бота), не текст. Гравець може змінити чернетку, перевірка 67% діє як завжди.
- `{amount}` у L08 = 50% номіналу найдешевшого незаставленого об'єкта без рівнів (той, що підсвічено в «Моєму майні»). 🔵
- **Метрика ініціації** (spec §13, «менше 50% — налаштовуємо бота») ✎ v1.1: частка показаних кнопок L04 і L06, які гравець натиснув (`hint_shown` / `hint_action`), і для L04 — частка прийнятих обмінів серед надісланих з кнопки (`trade_result` з `source = hint_L04`, розділ 10).

## 4. Онбординг

Порядок і умови показу — UX spec v2 §6.1 і §6.2; тут лише тексти. `{seat}` = назва місця бота, `{place}` / `{players}` = місце за капіталом і кількість гравців.

**Звідки `{limit}`** (R8-4 M14) ✎ v1.1. У партії і в кімнаті очікування — `RoomSettings.matchLimitMin` цієї кімнати (з «Навчальним темпом» 20 або 25). Поза партією («Мета» перед «Першою грою», «3 відмінності», «Нагадаємо», глосарій) — значення, яке гравець отримає далі: у «Першій грі» 20, інакше ліміт за замовчуванням нової кімнати (`room.defaultLimitMin`, зараз 40). Цифрою хвилини в рядку не пишемо.

### 4.1 Перший запуск

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.lang.title` | Мова гри | Game language |
| `onb.age.title` | Місяць і рік народження | Month and year of birth |
| `onb.age.blocked` | Зараз ця гра тобі не підходить | This game isn't for you right now |
| `onb.nick.title` | Як тебе звати в грі? | What should we call you? |
| `onb.nick.reroll` | Інший | Another |
| `onb.nick.login` | Вже маєш акаунт? Увійти | Already have an account? Sign in |
| `onb.fork.q` | Вперше в такій грі? | New to games like this? |
| `onb.fork.yes` | Ні, лише коротко: чим ця гра інша | No, just what's different here |
| `onb.fork.no` | Так, почати навчальну партію | Yes, start a practice game |
| `onb.first.cta` | Зіграти першу гру | Play your first game |
| `onb.first.skip` | Пропустити | Skip |
| `onb.first.role` | Твоя роль: Будівельник. Рівні для тебе на {rules.builderDiscount} дешевші | Your role: Builder. Levels cost you {rules.builderDiscount} less |

Заголовок віку без питання з родом («Коли ти народився?» не вживаємо). 🔵

### 4.2 Картка «Мета» (перед першим кидком першої гри)

**Мета** / **Your goal**

UK: Купуй об'єкти, збирай групи й будуй рівні. Коли годинник дійде до {limit} хв, переможе найбільший капітал. Хто лишиться єдиним гравцем, перемагає раніше.

EN: Buy properties, complete sets and build levels. When the clock reaches {limit} min, the highest net worth wins. Be the last player standing to win early.

Кнопка: «Кинути» / "Roll".

### 4.3 Чотири картки правил у кімнаті очікування

Кнопки на кожній: «Назад» / «Далі», на останній «Готово» (Back / Next / Done).

| № | UK | EN |
| --- | --- | --- |
| 1. Мета | **Мета.** Партія йде {limit} хв за годинником. Перемагає найбільший капітал: готівка плюс майно. | **Goal.** The game runs {limit} min on the clock. Highest net worth wins: cash plus property. |
| 2. Група | **Група.** Збери всі 3 об'єкти одного кольору: рента подвоїться, і можна будувати до 3 рівнів. | **Sets.** Own all 3 properties of a colour: rent doubles and you can build up to 3 levels. |
| 3. Аукціон | **Аукціон.** Не купуєш за номінал — торгуються всі, від половини ціни. Пас остаточний. | **Auction.** Don't buy at full price and everyone bids, from half the price. Passing is final. |
| 4. Обмін | **Обмін.** Пропонуй будь-кому і будь-коли: не більше 1 власності з кожного боку плюс гроші. Угода має бути чесною для обох. ✎ v1.1 | **Trade.** Offer anyone, any time: at most one property each way, plus cash. The deal must be fair to both. |

### 4.4 Екран «3 відмінності» (для тих, хто знає подібні ігри)

**Що тут інакше** / **What's different here**

1. **Гра на час.** {limit} хв за годинником, потім «Останній раунд»; перемагає капітал, а не лише банкрутство суперників. / **Timed games.** {limit} min on the clock, then a final round; net worth wins, not only bankrupting everyone.
2. **Будуєш вільно, але по рівню.** До 3 рівнів на об'єкт без рівномірності по групі, проте не більше 1 рівня на об'єкт за коло. / **Build freely, one level at a time.** Up to 3 levels per property with no even-building rule, but one level per property per round.
3. **Чесні обміни.** Кожна сторона отримує ≥{rules.tradeMinShare} вартості, не більше 1 власності з кожного боку. / **Fair trades.** Each side gets ≥{rules.tradeMinShare} of the value, at most one property each way. ✎ v1.1

Підпис: «А ще ролі й події острова — побачиш у грі.» / "Plus roles and island events: you'll see them in play." Кнопка «Грати» / "Play".

### 4.5 «Нагадаємо» (після ≥14 днів без гри, D67)

| № | UK | EN |
| --- | --- | --- |
| 1 | **Час і мета.** Партія триває {limit} хв за годинником, далі «Останній раунд». Перемагає капітал. | **Time and goal.** A game runs {limit} min on the clock, then a final round. Net worth wins. |
| 2 | **Групи й рівні.** Повна група подвоює ренту. Рівень на об'єкт — раз за коло. | **Sets and levels.** A full set doubles rent. One level per property per round. |
| 3 | **Обміни й аукціони.** Не купуєш — аукціон для всіх. Обмін: не більше 1 власності з кожного боку. ✎ v1.1 | **Trades and auctions.** Don't buy and it goes to auction. Trades: at most one property each way. |

Кнопки: «Далі» / «Пропустити» (Next / Skip).

### 4.6 «Твоя ситуація» (друг заходить посеред партії, D19, D65)

| № | UK | EN |
| --- | --- | --- |
| 1 | **Ти граєш за {seat}.** Роль: {role.name}. Готівка {cash}, {n, plural, one {# об'єкт} few {# об'єкти} many {# об'єктів} other {# об'єкта}}. | **You're playing as {seat}.** Role: {role.name}. Cash {cash}, {n, plural, one {# property} other {# properties}}. |
| 2 | **Твоє майно.** Найближча група: {group.name}, {k} з 3. Наступні 2 ходи таймер у тебе подвійний. | **Your property.** Closest set: {group.name}, {k} of 3. Your timer is doubled for the next 2 turns. |
| 3 | **Де партія.** Раунд {round}, годинник {clock} з {limit}:00. Місце {place} з {players}. | **Where things stand.** Round {round}, clock {clock} of {limit}:00. Place {place} of {players}. |

Якщо повної групи немає й жодної «2 з 3», рядок 2: «Повних груп поки немає» / "No full sets yet".

### 4.7 «Чому так сталося» (банкрутство в першій грі, D68)

Текст збирається з журналу партії, три рядки.

1. «Найбільший платіж: {amount}, рента · {cell} (власник: {nick}).» / "Biggest payment: {amount}, rent on {cell} (owner: {nick})." ✎ v1.1: без «на {cell}» (M6)
2. «Готівки було {cash}, а під заставу лишалося {assets}.» / "You had {cash} in cash and {assets} left to mortgage."
3. Порада за причиною (одна):
    - без повної групи: «Наступного разу збери групу: рента ×{rules.groupRentMult}.» / "Next time, complete a set: rent ×{rules.groupRentMult}."
    - готівки менше за найбільшу ренту на полі: «Тримай готівку на одну велику ренту.» / "Keep enough cash for one big rent."
    - інакше: «Обмін рятує: пропонуй, поки є що міняти.» / "Trading saves games: offer while you still can."

Кнопки: «Грати ще» (головна), «Зіграти з друзями» (Play again / Play with friends).

### 4.8 «Що нового» (D67)

Картка в хабі після зміни правил з останнього входу: заголовок «Що нового» / "What's new", до 3 пунктів по одному реченню, кнопка «Зрозуміло» / "Got it". Приклад формату: «Ярмарок: знижка тепер діє на 1 рівень.» Тексти пишемо до кожного релізу. ✎ v1.12: крім змін правил, картка каже й про нове в грі, рядки в §4.320 (З720).

### 4.9 Банери і плашки (≤40 символів)

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.banner.lastRound` | Останній раунд · обміни закриті | Final round · trades closed |
| `ui.banner.lastRoundMore` (✎ v1.12, З422) | Додатковий раунд, він останній | Extra round, and it is the final one |
| `ui.banner.reconnecting` | Відновлюємо зв'язок… | Reconnecting… |
| `ui.banner.serverRestore` | Сервер оновлюється, годинник стоїть | Server updating, clock paused |
| `ui.banner.botPlays` | Бот грає за тебе · Я тут | A bot is playing for you · I'm back |
| `ui.banner.out` ✎ 23.12 | Ти поза грою: дивись до кінця чи виходь | You're out: watch to the end or leave |
| `ui.banner.calmTempo` | Спокійний темп: усі таймери ×2 | Relaxed pace: all timers ×2 |
| `ui.banner.bankLow` | «Запас» спливає: далі {sec} с на хід ✎ v1.1 | Spare time low: {sec} s per turn next |
| `ui.banner.spareOut` | «Запас» скінчився: {sec} с на хід | Spare time gone: {sec} s this turn |
| `ui.banner.emergency` | Партія затяглася · {sec} с на хід ✎ v1.2 | Running long · {sec} s a turn |
| `ui.chip.doubles` | Дублів поспіль: {n} | Doubles in a row: {n} |
| `ui.solo.stillThere` | Продовжити? | Still there? |
| `ui.solo.stillThereWhy` ✎ v1.12 | Ходу давно немає. Без відповіді партія скоро стане на паузу | No move for a while. Without an answer the game pauses soon |
| `ui.solo.pausedWhy` ✎ v1.12 | Партія на паузі, поки тебе немає. Натисни, щоб грати далі | The game is paused while you are away. Tap to play on |
| `ui.solo.pausedWaits` ✎ v1.12 | Чекаємо: {names}. Партія на паузі до 30 хв | Waiting for {names}. The game is paused for up to 30 min |

Повний текст плашки «Останній раунд: обміни закриті, будувати вже невигідно» (D68) відкривається тапом. У «Плані» і скрінрідері читається повний текст.

`{sec}` у `bankLow` і `spareOut` = 12 або 24 з кімнати (D219: на весь хід, не на крок). `ui.banner.emergency` — системна дія SYS_EMERGENCY_TIME (D220), показується всім до кінця партії; у мить спрацювання — тост `ui.toast.emergency` (розділ 4.12). Після межі `{sec}` у `spareOut` = 12 і в темпах (D250). ✎ v1.2 `ui.chip.doubles` — чіп біля кубиків з n = 1 або 2; на третьому дублі замість нього тост `ui.toast.threeDoubles` (розділ 4.12). ✎ v1.1 `ui.solo.stillThere` (#68, формулювання D144) — картка з кнопкою в соло-партії «Без таймерів» після 3 хв без дії і поки триває «Пауза в соло»; кнопка продовжує партію.

### 4.10 Ролі: опис простими словами з прикладом у грошах (spec §9, D9) ✎ v1.1

Картка вибору ролі показує назву, персонажа скіна (розділ 5.5), рядок опису і приклад. Читається за 10–20 с вибору, тож опис ≤90 символів, приклад ≤60. Числа з ядра й кімнати (розділ 6); у прикладі — значення spec v8. Ключі `role.*.desc`, `role.*.example`, власник UX (розділ 9.1).

| RoleId | Назва UK / EN | Опис UK | Приклад UK | Description EN | Example EN |
| --- | --- | --- | --- | --- | --- |
| builder | Будівельник / Builder | Рівні тобі дешевші на {rules.builderDiscount}. | Рівень за 120 коштує тобі 102. | Levels cost you {rules.builderDiscount} less. | A 120 level costs you 102. |
| negotiator | Переговник / Negotiator | До {rules.negotiatorTradesPerPair} обмінів з кожним, без паузи між пропозиціями, пропозиція живе {rules.negotiatorOfferSec} с. | Відмовили — одразу пропонуй інше. | Up to {rules.negotiatorTradesPerPair} trades with each player, no wait between offers, offers last {rules.negotiatorOfferSec} s. | Turned down? Offer again straight away. |
| auctioneer | Аукціоніст / Auctioneer | Виграні аукціони дешевші на {rules.auctioneerDiscount}; бачиш, хто ще не спасував. | Ставка 200 — платиш 180. | Auctions you win cost {rules.auctioneerDiscount} less; you see who hasn't passed. | Bid 200, pay 180. |
| logist | Логіст / Logistician | Рента твоєї інфраструктури +{rules.logistInfraBonus}. | Рента 60 стає 75. | Your infrastructure rent +{rules.logistInfraBonus}. | Rent 60 becomes 75. |
| financier | Фінансист / Financier | Застава дає {rules.financierMortgagePct} номіналу, викуп без доплати. | Об'єкт за 190: застава 114, викуп 114. | Mortgages pay {rules.financierMortgagePct} of the price; redeem with no fee. | A 190 property: mortgage 114, redeem 114. |
| traveler | Мандрівник / Traveller | Кожен прохід чи зупинка на {cell.0} дає ще +{amount}. | На 40 хв: +240 стає +270. | Each pass or stop on {cell.0} pays +{amount} more. | In a 40-min game: +240 becomes +270. |

Приклади рахує ядро з поточних чисел (`role.*.example` має плейсхолдери, як опис); тут показано готовий вигляд. Мандрівник: `{amount}` = min(30, ліміт), тож приклад залежить від `{limit}`. «на {cell.0}»: виняток з правила називного неможливий, тому в укр-скіні скін дає готовий рядок `role.traveler.desc` («Кожен прохід чи зупинка на Роздоріжжі…»), у нейтральному «…на Причалі…». 🔵

**Позначка «Проста»** (Р6-К7): бейдж на картці ролі Будівельника, Логіста, Мандрівника, коли в кімнаті є новачок: «Проста» / "Simple", підказка під бейджем «Працює сама, без рішень» / "Works on its own, no decisions". Заголовок вибору: «Обери роль · {sec} с» / "Pick a role · {sec} s". Тост після тайм-ауту вибору: «Роль обрано випадково: {role.name}» / "Role picked at random: {role.name}". 🔵

### 4.11 Швидкі фрази (spec §12: лише фрази й емодзі, 13+) ✎ v1.1

Набір однаковий для всіх скінів, перекладається за локаллю одержувача: сервер надсилає id фрази, не текст. Жодна фраза не має роду, ніку, числа чи вільного тексту. Не більше 1 реакції на 2 с (D39).

| id | UK | EN |
| --- | --- | --- |
| qp.hi | Привіт! | Hi! |
| qp.gg | Гарна гра! | Good game! |
| qp.nice | Гарний хід! | Nice move! |
| qp.wow | Оце так! | Wow! |
| qp.thanks | Дякую! | Thanks! |
| qp.sorry | Вибач! | Sorry! |
| qp.think | Хвилинку, думаю | One moment, thinking |
| qp.deal | Давай домовимося? | Shall we make a deal? |
| qp.no | Ні, дякую | No, thanks |
| qp.luck | Удачі! | Good luck! |
| qp.rematch | Ще партію? | Another game? |
| qp.brb | Зараз повернуся | Back in a moment |

Глядач після банкрутства має той самий набір (spec §10). 🔵

### 4.12 Тости тайм-ауту і системних дій ✎ v1.1

Тост ≤40 символів, 3 с, без звинувачення («ти не встиг» не пишемо). Гравцю, за якого спрацювало, і всім іншим — різні рядки; іншим лише там, де дія змінює їхню гру.

| Ключ | Коли | Тобі UK | Тобі EN | Іншим UK | Others EN |
| --- | --- | --- | --- | --- | --- |
| `ui.toast.timeout.roll` | Тайм-аут до кидка (іншим з 23.12: сценарний аудит r2 гр. 2 L-6, за дорученням Pasha, щоб хід за тайм-аутом не виглядав звичайним) 🔵 | Час вийшов: кубики кинуто | Time's up: dice rolled | {nick}: час вийшов, кубики кинуто | {nick}: time's up, dice rolled |
| `ui.toast.timeout.buy` | Тайм-аут на картці купівлі | Час вийшов: {cell} на аукціоні | Time's up: {cell} to auction | Аукціон: {cell} | Auction: {cell} |
| `ui.toast.timeout.bought` ✎ 23.12 | Тайм-аут на картці купівлі, готівки вистачило: гра купила за номінал (D249, spec §25 З12) | Час вийшов: куплено {cell}, {amount} | Time's up: bought {cell}, {amount} | `ui.toast.timeout.bought.others`: {nick}: час вийшов, куплено {cell} | {nick}: time's up, bought {cell} |
| `ui.toast.timeout.card` ✎ v1.12 | Тайм-аут на картці з вибором (іншим з 27.12: сценарний аудит р3 гр. 2 L-8, §4.156, за дорученням Pasha) | Час вийшов: обрано «{option}» | Time's up: "{option}" chosen | {nick}: час вийшов, обрано «{option}» | {nick}: time's up, "{option}" chosen |
| `ui.toast.timeout.jail` | Тайм-аут на «Затримці» | Час вийшов: кидок на дубль | Time's up: rolling for a double | — | — |
| `ui.toast.timeout.end` | Тайм-аут після дії (не рахується) | Хід завершено | Turn ended | — | — |
| `ui.toast.timeout.debt` | Тайм-аут боргу | Борг закрито автоматично | Debt settled automatically | Борг закрито: {nick} | Debt settled: {nick} |
| `ui.toast.timeout.auction` | Аукціон закрито за часом | Аукціон закрито | Auction closed | Аукціон закрито | Auction closed |
| `ui.toast.timeout.offer` | Пропозиція обміну сплила | Пропозиція сплила: {nick} | Offer expired: {nick} | — | — |
| `ui.toast.botTakeover` | Бот-підміна після 2 тайм-аутів ходу | Бот грає за тебе · Я тут | A bot is playing for you · I'm back | Бот-підміна: {nick} | Bot stand-in: {nick} |
| `ui.toast.zapasStarts` ✎ 23.12 | Свій «Запас» уперше почав іти в цій партії (аудит сценаріїв р1 група 2 M6) | Іде «Запас»: він не поповнюється | Spare time running: it doesn't refill | — | — |
| `ui.toast.emergency` ✎ v1.2 | Аварійна межа 2,5 × ліміт (SYS_EMERGENCY_TIME, D220, D250) | Партія затяглася: {sec} с на хід | Game running long: {sec} s a turn | Партія затяглася: {sec} с на хід | Game running long: {sec} s a turn |
| `ui.toast.threeDoubles` | Третій дубль поспіль | Три дублі: {term.jail} | Three doubles: {term.jail} | Три дублі: {nick} · {term.jail} | Three doubles: {nick} · {term.jail} |
| `ui.toast.doublesTwo` ✎ v9 | Другий дубль поспіль у свій хід (аудит зрозумілості р1 M4) | Два дублі: третій веде в «{term.jail}» | Two doubles: a third sends you to «{term.jail}» | — | — |
| `ui.toast.timeout.rolePick` ✎ v1.3 | Тайм-аут вибору ролі | Роль обрано випадково: {role.name} | Role picked at random: {role.name} | — | — |

✎ v1.3 (#57, прийнято за дорученням Pasha): клієнт не показує `ui.toast.timeout.auction`, бо аукціон за часом завжди закінчується тостом результату («Продано: …» або «Ставок немає, об'єкт вільний»), який каже більше; два тости в ту саму мить перекривали результат.

`{option}` = підпис варіанта тайм-ауту з картки (`card.N.opt1` або `opt2`, spec §8). «Хід завершено» після дії не є тайм-аутом ходу (D114), тому без «Час вийшов». Іншим «Бот-підміна: {nick}», а не «Бот грає за {nick}», бо нік не відмінюється. Тост аварійної межі однаковий для всіх, бо стосується всіх; «12» тут = `{sec}` з ядра, після межі завжди 12 (D250), тож у рядку стоїть плейсхолдер `{sec}`, а не цифра. Слово «вимкнено» не пишемо, бо «Запас» не вимикається гравцем, і не пишемо «кінець», бо межа партію не закінчує. 🔵

### 4.13 Темпи і чесна обіцянка тривалості (D254) ✎ v1.2

Годинник партії рахує не весь реальний час (spec §3), тож «{limit} хв» на екрані — це не тривалість вечора. Обіцянку в реальних хвилинах показуємо там, де обирають темп і ліміт: налаштування кімнати (хост), кімната очікування, пропозиція «Навчального темпу» новачку. Цифр у рядку немає: `{room.realMin}` рахує клієнт (розділ 6.2). Обіцянка spec §1: близько години на 40 хв ліміту; у темпах до 2,5 ×.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.tempo.normal.name` | Звичайний темп | Normal pace |
| `ui.tempo.normal.desc` | Гра триватиме близько {room.realMin} хв | The game takes about {room.realMin} min |
| `ui.tempo.learn.name` | Навчальний темп | Learning pace |
| `ui.tempo.learn.desc` | Більше часу на кожне рішення | More time for every decision |
| `ui.tempo.calm.name` | Спокійний темп | Relaxed pace |
| `ui.tempo.calm.desc` | Удвічі більше часу на кожне рішення | Twice the time for every decision |
| `ui.tempo.notimers.desc` | Без таймерів | No timers |
| `ui.tempo.realNote` | Годинник партії стоїть, поки хтось довго думає, тому гра довша за годинник | The game clock pauses while someone thinks long, so play runs longer than the clock |

Приклади для стандартних налаштувань (D254, сим R9-1): звичайний темп, 40 хв — «Гра триватиме близько 60 хв» (стіл 20–30 с: 54–66 хв); «Навчальний», 20 хв — «близько 50 хв» (стіл 45 с: 47–51 хв, макс 53); «Спокійний», 40 хв — «близько 90 хв» (89–96 хв, макс 99). Слово «близько» обов'язкове: межу не обіцяємо, бо аварійна межа 2,5 × партію не закінчує (D220), а найдовші партії в симі 2,7–2,9 ×. Для «Навчального темпу» обіцяємо саме реальні хвилини, бо новачок інакше прочитає «20 хв» як тривалість і піде на 20-й хвилині. 🔵

### 4.14 Відхилені дії ✎ v1.3

Чернетка, прийнято за дорученням Pasha (17.12, issue #174): у v1.2 не було копі для відмов кімнати. Тост ≤40 символів, 3 с, без звинувачення. Показується лише тому, чию дію відхилено; ключ обирає клієнт за кодом відмови (engine REJECT_CODES і PROTOCOL_REJECT_CODES). Ставки, що не встигли (STALE_HIGH, BID_TOO_LOW), мають свій рядок на картці аукціону, тож тосту для них немає. INVALID_MESSAGE, FRAME_TOO_LARGE і NOT_YOUR_SEAT показують `ui.reject.generic`. `ui.toast.timeout.rolePick` у 4.12 дає ключ рядку з 4.10. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.reject.notYourTurn` | Зараз не твій хід | It's not your turn |
| `ui.reject.wrongPhase` | Зараз цього зробити не можна | You can't do that right now |
| `ui.reject.interrupt` | Спершу аукціон або борг | Auction or debt comes first |
| `ui.reject.noCash` | Не вистачає готівки | Not enough cash |
| `ui.reject.notOwner` | Це не твоя власність | That property isn't yours |
| `ui.reject.groupIncomplete` | Потрібна вся група | You need the whole set |
| `ui.reject.groupMortgage` | У групі є застава | The set has a mortgage |
| `ui.reject.maxLevel` | Це вже найвищий рівень | Already at the top level |
| `ui.reject.levelCooldown` | Наступний рівень пізніше | Next level comes later |
| `ui.reject.hasLevels` | Спершу продай рівні | Sell the levels first |
| `ui.reject.notMortgaged` | Ця власність не в заставі | That property isn't mortgaged |
| `ui.reject.mortgaged` | Ця власність уже в заставі | That property is already mortgaged |
| `ui.reject.topBid` | Твоя ставка вже найвища | Yours is already the top bid |
| `ui.reject.passed` | Пас уже сказано | You've already passed |
| `ui.reject.notEligible` | Цей аукціон без твоєї участі | You're not in this auction |
| `ui.reject.aboveCap` | Ставка вища за стелю | The bid is above the cap |
| `ui.reject.tradeLastRound` | Останній раунд · обміни закриті | Final round · trades closed |
| `ui.reject.tradeReverse` | Цю власність щойно обміняли | That property was just traded |
| `ui.reject.tradeLimit` | Ліміт обмінів з цим гравцем | Trade limit with this player |
| `ui.reject.tradeCooldown` | Нова пропозиція трохи згодом | New offer in a moment |
| `ui.reject.tradeStale` | Пропозиція вже не діє | The offer is no longer valid |
| `ui.reject.tradeUnfair` | Обмін нерівний | The trade isn't fair |
| `ui.reject.tradeItem` | Цього вже немає для обміну | That is no longer available |
| `ui.reject.tradeLevels` | У групі є рівні | The set has levels |
| `ui.reject.passLimit` | {term.pass}: лише одна в гравця | {term.pass}: one per player |
| `ui.reject.debtOpen` | Борг ще не покрито | The debt isn't covered yet |
| `ui.reject.noBankruptcy` | Банкрутство поки недоступне | Bankruptcy isn't available yet |
| `ui.reject.debtAction` | Під час боргу так не можна | Not allowed while in debt |
| `ui.reject.debtCash` | Під час боргу готівка не зменшується | Cash can't go down while in debt |
| `ui.reject.reserve` | Лиши готівку на внесок за заставу | Keep cash for the mortgage fee |
| `ui.reject.offerChanged` | Пропозицію змінено, перевір | The offer changed, check it |
| `ui.reject.choiceOff` | Цей варіант недоступний | That option isn't available |
| `ui.reject.roleTaken` | Цю роль уже взято | That role is taken |
| `ui.reject.roleNotOffered` | Цієї ролі немає серед твоїх | That role wasn't offered to you |
| `ui.reject.finished` | Партію завершено | The game is over |
| `ui.reject.rateLimited` | Забагато дій, зачекай мить | Too many actions, wait a moment |
| `ui.reject.serverError` | Помилка сервера, спробуй ще | Server error, try again |
| `ui.reject.notHost` | Це може лише хост | Only the host can do that |
| `ui.reject.generic` | Дію не прийнято | Action not accepted |

### 4.15 Ніки гостей (D31, D173) ✎ v1.4

Прийнято за дорученням Pasha (17.12, issue #69). Гість отримує нік «іменник + пробіл + 4 цифри»: «Маяк 0427» / "Lighthouse 0427". Іменник — річ з острова, без роду людини і без оцінки; одне слово, лише літери, ≤11 символів, тож нік ≤16 (D173). Мову ніку обирає сервер за мовою клієнта; нік не перекладається потім. Цифри, що читаються як образа (1488, 8814 тощо), сервер перетягує (`packages/server/src/auth/nick-denylist.txt`). Змінити нік можна на кроці онбордингу (4.1, `onb.nick.*`). Код читає список звідси: тест звіряє `packages/server/src/auth/nick-nouns.ts` з цією таблицею. 🔵

| № | UK | EN |
| --- | --- | --- |
| 1 | Каштан | Chestnut |
| 2 | Маяк | Lighthouse |
| 3 | Якір | Anchor |
| 4 | Чайка | Seagull |
| 5 | Мушля | Seashell |
| 6 | Хвиля | Wave |
| 7 | Вітрило | Sail |
| 8 | Компас | Compass |
| 9 | Причал | Pier |
| 10 | Дельфін | Dolphin |
| 11 | Краб | Crab |
| 12 | Пелікан | Pelican |
| 13 | Корал | Coral |
| 14 | Дюна | Dune |
| 15 | Бриз | Breeze |
| 16 | Лагуна | Lagoon |
| 17 | Кокос | Coconut |
| 18 | Ананас | Pineapple |
| 19 | Манго | Mango |
| 20 | Пальма | Palm |
| 21 | Черепаха | Turtle |
| 22 | Альбатрос | Albatross |
| 23 | Бакен | Buoy |
| 24 | Штурвал | Helm |
| 25 | Весло | Oar |
| 26 | Пліт | Raft |
| 27 | Човен | Boat |
| 28 | Шхуна | Schooner |
| 29 | Мапа | Map |
| 30 | Телескоп | Telescope |
| 31 | Ліхтар | Lantern |
| 32 | Скеля | Cliff |
| 33 | Бухта | Cove |
| 34 | Риф | Reef |
| 35 | Прибій | Surf |
| 36 | Зоря | Star |
| 37 | Сокіл | Falcon |
| 38 | Сонях | Sunflower |
| 39 | Мандарин | Tangerine |
| 40 | Лимон | Lemon |
| 41 | Ківі | Kiwi |
| 42 | Фламінго | Flamingo |
| 43 | Папуга | Parrot |
| 44 | Пінгвін | Penguin |
| 45 | Тюлень | Seal |
| 46 | Восьминіг | Octopus |
| 47 | Медуза | Jellyfish |
| 48 | Морж | Walrus |
| 49 | Кит | Whale |
| 50 | Скат | Stingray |
| 51 | Перлина | Pearl |
| 52 | Бурштин | Amber |
| 53 | Мідія | Mussel |
| 54 | Креветка | Shrimp |
| 55 | Вулкан | Volcano |
| 56 | Водоспад | Waterfall |
| 57 | Гейзер | Geyser |
| 58 | Кактус | Cactus |
| 59 | Гамак | Hammock |
| 60 | Вітряк | Windmill |

### 4.16 Сума кубиків ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #88): сума кубиків в екранному шарі над полем, як у моушен-прототипі v3.1 («3 + 4 = 7 · Дубль!»). Видима ≥600 мс (motion-engine-requirements п. 5). 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.dice.sum` | {a} + {b} = {sum} | {a} + {b} = {sum} |
| `ui.dice.double` | {a} + {b} = {sum} · Дубль! | {a} + {b} = {sum} · Double! |

### 4.17 Налаштування анімацій ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #89): UX v2 §4.4 мав окремо «Reduced motion», моушен-прототип v3.1 після аудиту дизайну злив його в один список із чотирьох режимів (UX v2 §2). Назви режимів з таблиці UX v2 §2 і прототипу. Той самий список у Налаштуваннях і в меню партії. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.motion` | Анімації | Animations |
| `ui.settings.motion.system` | Як у системі | Same as system |
| `ui.settings.motion.normal` | Звичайні | Normal |
| `ui.settings.motion.fast` | Швидкі | Fast |
| `ui.settings.motion.reduced` | Менше руху | Reduced motion |
| `ui.settings.motion.none` | Без анімацій | No animations |
| `ui.settings.economy` | Режим економії | Battery saver |
| `ui.settings.economy.auto` | Авто | Auto |
| `ui.settings.economy.on` | Увімк | On |
| `ui.settings.economy.off` | Вимк | Off |

### 4.18 Звук ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #91): UX v2 §4.4 «Звук: музика, ефекти (повзунки з кнопками «−» і «+»), вібрація; увімкнено». Гучність кроками по 10. На iOS web вібрації немає, той самий перемикач зветься «Візуальний сигнал» (D168). Кнопки «−»/«+» читаються скрінрідером з назвою шини. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.sound` | Звук | Sound |
| `ui.settings.hints` | Підказки | Hints |
| `ui.settings.music` | Музика і море | Music and sea |
| `ui.settings.effects` | Ефекти | Effects |
| `ui.settings.volumeDown` | {name}: тихіше | {name}: quieter |
| `ui.settings.volumeUp` | {name}: гучніше | {name}: louder |
| `ui.settings.volumeValue` | {value}% | {value}% |
| `ui.settings.vibration` | Вібрація | Vibration |
| `ui.settings.visualSignal` | Візуальний сигнал | Visual signal |

### 4.19 Шторка партії ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #92): згорнута шторка показує місце за капіталом у формі T12 («Місце 2 · −180», §9.2, D5); ручка-кнопка розгортає майно і налаштування. Вкладки «Гравці» і «Журнал» прийдуть разом із журналом. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.sheet.place` | Місце {place} · −{amount} | Place {place} · −{amount} |
| `ui.sheet.leader` | Місце 1 | Place 1 |
| `ui.sheet.toggle` | Майно і налаштування | Property and settings |

### 4.20 Картки рішень: купівля, аукціон, подія, обмін ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #92): макет M04s «Купівля». Картка над низом поля показує групу, номер і назву клітинки (зі скіна), ціну й ціну рівня, ренту без рівнів і на рівнях 1–3 (назви рівнів зі скіна, `stage.1–3`). Для інфраструктури рента за кількістю інфраструктури в одного власника. Картка аукціону (M05s) додає номінал клітинки і готівку гравця. Бейдж картки події (E01, E02) — назва колоди зі скіна (`term.deck`, для глобальних `term.islandEvent`) і раунд або «вибери». Картки обміну (M06s, T02) мають заголовок з ніком. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.buy.number` | № {n} | No. {n} |
| `ui.buy.free` (✎ v9) | Вільний · ціна {price} · рівень {level} | Unowned · price {price} · level {level} |
| `ui.buy.freeInfra` (✎ v9) | Вільний · ціна {price} | Unowned · price {price} |
| `ui.buy.rents` | Рента | Rent |
| `ui.buy.base` | база | base |
| `ui.buy.infraCount` | {n} з {total} | {n} of {total} |
| `ui.auction.nominal` | Номінал {amount} | Face value {amount} |
| `ui.auction.cash` | Готівка {amount} | Cash {amount} |
| `ui.card.round` | раунд {n} | round {n} |
| `ui.card.choose` | вибери | choose |
| `ui.trade.incoming` | {nick} пропонує обмін | {nick} offers a trade |
| `ui.trade.sent` | Надіслано: {nick} | Sent to {nick} |

### 4.20а Аукціон: чому він іде і хто платить ✎ v1.10

Аудит зрозумілості партії r1 H3 (22.12): у чужий хід картка аукціону з кнопками ставок не казала, чи це до мене і коли спишуть гроші; після власного паса кнопки зникали без пояснення; кроки «+10 · +19 · +48» здавались випадковими. Тепер на картці причина й правило оплати, кроки у відсотках від номіналу і рядок після паса. «Пас» лишається окремо від ставок (D172, захист від випадкового дотику). Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.auction.why.free` | Не купили з ходу: ставить кожен, платить лише переможець | Not bought on the turn: anyone bids, only the winner pays |
| `ui.auction.why.liquidation` | Майно банкрута: ставить кожен, платить лише переможець | A bankrupt's property: anyone bids, only the winner pays |
| `ui.auction.why.cardTrade` | Продає {nick}: ставить кожен, платить лише переможець | {nick} is selling: anyone bids, only the winner pays |
| `ui.auction.passedWait` | Ти спасував: пас остаточний, чекаємо решту | You passed: passing is final, waiting for the others |
| `ui.auction.steps` | Кроки ставки: {steps} від номіналу {amount} | Raise steps: {steps} of the face value {amount} |

### 4.21 Екран завантаження ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #92, C23, D205): поки поле не намалювало перший кадр, на його місці знак гри і рядок завантаження. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.loading.board` | Готуємо поле… | Setting up the board… |

### 4.22 Хаб і шторка «Грати» ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #93, макети M01, M02): «Як граємо?» — спершу «Проти ботів» (соло, старт одразу, кількість ботів, «Без таймерів», «Спокійний темп»), потім «З друзями». Останній вибір позначено. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hub.howPlay` | Як граємо? | Choose a game |
| `ui.hub.vsBots` | Проти ботів | Against bots |
| `ui.hub.vsBotsDesc` | Соло, з ботами · можна без таймерів | Solo, with bots · timers optional |
| `ui.hub.bots` | Ботів | Bots |
| `ui.hub.startBots` | Почати з ботами | Start with bots |
| `ui.hub.botLevel.easy` | Боти: легкі | Bots: easy |
| `ui.hub.botLevel.intermediate` | Боти: проміжні | Bots: intermediate |
| `ui.hub.botLevel.medium` | Боти: середні | Bots: medium |
| `ui.hub.withFriendsDesc` | Створи кімнату або введи код | Create a room or enter a code |
| `ui.hub.lastChoice` | Останній вибір | Last choice |
| `ui.hub.quickLater` | Швидка гра з'явиться разом з публічним підбором гравців. | Quick play is coming soon. |

### 4.23 Налаштування ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #93, UX v2 §4.4): екран з хабу. Мова за замовчуванням — як у системі (D129); назви мов — кожна своєю мовою. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.title` | Налаштування | Settings |
| `ui.settings.language` | Мова | Language |
| `ui.settings.language.system` | Як у системі | Same as system |
| `ui.settings.language.uk` | Українська | Українська |
| `ui.settings.language.en` | English | English |
| `ui.settings.botLevel` | Рівень ботів | Bot level |
| `ui.settings.botLevel.auto` | Авто: під твою гру | Auto (adapts to you) |
| `ui.settings.botLevel.easy` | Легкий | Easy |
| `ui.settings.botLevel.intermediate` | Проміжний | Intermediate |
| `ui.settings.botLevel.medium` | Середній | Medium |
| `ui.settings.showOnline` | Показувати, що я в мережі | Show that I'm online |

Рівень ботів (issue #97, spec 97 рішення 4–5, UX v2 §4.4, прийнято за дорученням Pasha 20.12): у Налаштуваннях вибір «Авто за результатом» або фіксований рівень; у шторці «Грати» під «Проти ботів» рядок `ui.hub.botLevel.*` з рівнем, який отримають боти соло-партії. Рядок у Налаштуваннях лише для гравця з сесією, яку відповів сервер. «Показувати, що я в мережі» (issue #110 рішення 6, D183): перемикач у Налаштуваннях; для 13–17 рядка немає (spec 121 рішення 5). 🔵

### 4.24 EN для рядків сірих екранів ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #93): рядки етапів A і B (UX v2 §3, §6) жили лише в каталозі UK; з перемикачем мови в Налаштуваннях їм потрібна EN. UK — як у каталозі, EN — en-GB у словнику глосарію (Net worth, holding, face value). EN для `ui.room.start` додано 18.12 з дозволу Pasha; запасний UK тест перевіряє на штучному каталозі. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hub.withFriends` | З друзями | With friends |
| `ui.hub.createRoom` | Створити кімнату | Create a room |
| `ui.hub.enterCode` | Ввести код | Enter a code |
| `ui.hub.noConnection` | Немає зв'язку | No connection |
| `ui.hub.updated` (аудит мережі r3 H1, 26.12, за дорученням Pasha: сервер іншої версії, а збірки для неї немає) 🔵 | Гру оновлено. Онови сторінку, щоб грати далі | The game was updated. Reload the page to keep playing |
| `ui.hub.serverBusy` 🔵 | Сервер зараз не приймає нових ігор. Спробуй ще раз за хвилину | The server isn't taking new games right now. Try again in a minute |
| `ui.room.code` | Код кімнати | Room code |
| `ui.room.seats` | Місця | Seats |
| `ui.room.limit` | Годинник партії | Game clock |
| `ui.room.limitValue` | {limit} хв | {limit} min |
| `ui.room.settings` | Налаштування кімнати | Room settings |
| `ui.room.step` | Час на хід | Time per turn |
| `ui.room.reserve` (✎ v9) | «Запас»: базова частина | Spare time: base part |
| `ui.room.minSecValue` (✎ v9) | {min} хв {sec} с | {min} min {sec} s |
| `ui.room.zapasPick` (✎ v9) | «Запас» на старті | Spare time at the start |
| `ui.room.zapasHow` (✎ v9) | З «Запасу» йде час, коли думаєш над ходом довше 12 с | Spare time runs when you think over a turn for more than 12 s |
| `ui.room.zapasStart` (✎ v9) | «Запас» на старті: {total}. З нього йде час, коли думаєш над ходом довше 12 с | Spare time at the start: {total}. It runs when you think over a turn for more than 12 s |
| `ui.room.zapasTotal` (✎ v9) | «Запас» на старті: {total} (резерв {reserve} + банк часу {bank}) | Spare time at the start: {total} (reserve {reserve} + time bank {bank}) |
| `ui.room.secValue` | {sec} с | {sec} s |
| `ui.room.newcomer` | Новачок | Newcomer |
| `ui.room.bot` | Бот | Bot |
| `ui.room.freeSeat` | Вільне місце | Open seat |
| `ui.room.freeSeatBot` | На старті займе бот, якщо ніхто не прийде | A bot takes it at the start if no one joins |
| `ui.room.invite` | Надішли друзям код або посилання: вони сядуть на вільні місця | Send your friends the code or the link: they take the open seats |
| `ui.room.waitHost` | Чекаємо друзів: хост натисне «Старт», коли всі зберуться | Waiting for friends: the host presses Start once everyone is here |
| `ui.room.peopleCount` | У кімнаті {people} з {seats} | {people} of {seats} in the room |
| `ui.room.field` | Поле: {skin} | Board: {skin} |
| `ui.room.nowHost` | Тепер ти хост: натисни «Старт», коли всі зберуться | You are the host now: press Start once everyone is here |
| `ui.room.leaveAsk` | Вийти з кімнати? | Leave the room? |
| `ui.room.leaveNextHost` | Хостом стане {nick} | {nick} becomes the host |
| `ui.room.leaveCloses` | Кімната закриється, код перестане діяти | The room closes and its code stops working |
| `ui.room.waitFriends` | Чекаємо друзів. Коли хтось зайде, він з'явиться тут | Waiting for friends. Anyone who joins shows up here |
| `ui.room.waitHostNick` | Чекаємо, поки {nick} почне гру | Waiting for {nick} to start the game |
| `ui.room.copied` | Скопійовано | Copied |
| `ui.rules.counter` | Правила · {card} з {total} | Rules · {card} of {total} |
| `ui.room.share` | Поділитися | Share |
| `ui.room.copy` | Копіювати посилання | Copy link |
| `ui.room.kick` | Вигнати | Remove |
| `ui.room.leave` | Вийти | Leave |
| `ui.room.start` | Старт | Start |
| `ui.room.back` | Назад | Back |
| `ui.room.kicked` | Тебе прибрали з кімнати | You were removed from the room |
| `ui.room.toHub` | На головну | Back to home |
| `ui.room.createNew` | Створити нову | Create a new one |
| `ui.room.codeInvalid` | Код невірний | Wrong code |
| `ui.room.closed` | Кімната закрилася: за 30 хв партію так і не почали ✎ v1.12 | The room has closed: nobody started the game within 30 minutes |
| `ui.room.replaced` | Гру відкрито в іншій вкладці чи на іншому пристрої. Гра триває там. ✎ v1.12 | The game was opened in another tab or on another device. The game goes on there. |
| `ui.room.serverRestarted` | Сервер оновився, тож кімнату закрито. Створи нову або попроси в друга новий код. | The server was updated, so the room was closed. Create a new one or ask your friend for a new code. |
| `ui.room.full` | Кімната повна | The room is full |
| `ui.room.started` | Партія вже йде. Попроси друга покликати тебе на місце бота: «Меню» → «Покликати друга» ✎ v1.12 | The game has already started. Ask your friend to call you in to a bot's seat: «Menu» → «Call a friend» |
| `ui.room.linkKeptRoom` | Твоя кімната лишилась ✎ v1.12 | Your room stays |
| `ui.room.startedLeft` | Ти вже не в цій партії: твоє місце грає бот ✎ v1.12 | You're no longer in this game: a bot plays your seat |
| `ui.room.codeBadChar` | У кодах кімнат немає символів: {chars}. Перевір код у друга ✎ v1.12 | Room codes never contain: {chars}. Check the code with your friend |
| `ui.room.tooManyAttempts` | Забагато спроб. Спробуй ще раз за 10 хвилин ✎ v1.12 | Too many tries. Try again in 10 minutes |
| `ui.room.tooManyGuests` | Забагато нових гравців з цієї мережі. Спробуй пізніше або увійди в акаунт ✎ v1.12 | Too many new players on this network. Try later or sign in |
| `ui.room.noSuchCode` | Кімнати з таким кодом немає. Перевір літери або попроси новий | No room with this code. Check the letters or ask for a new one |
| `ui.room.gone` | Цієї кімнати вже немає. Попроси в друга новий код | This room is gone. Ask your friend for a new code |
| `ui.role.waiting` | Чекаємо інших | Waiting for the others |
| `ui.turn.rollAgain` | Кинути ще | Roll again |
| `ui.turn.buy` | Купити за {amount} | Buy for {amount} |
| `ui.turn.toAuction` | Не купувати | Don't buy |
| `ui.turn.buyShort` | Бракує {amount} · Заставити або продати | {amount} short · Mortgage or sell |
| `ui.turn.end` | Завершити хід | End turn |
| `ui.turn.autoEnd` | Хід завершується | Your turn is ending |
| `ui.turn.other` | Хід: {nick} | Turn: {nick} |
| `ui.auction.start` | Почати з {amount} | Open at {amount} |
| `ui.auction.step` | +{amount} | +{amount} |
| `ui.auction.pass` | Пас | Pass |
| `ui.auction.leader` | Ти лідер | You're leading |
| `ui.auction.high` | Ставка {amount}, {nick} | Bid {amount}, {nick} |
| `ui.auction.noCash` | Бракує готівки | Not enough cash |
| `ui.auction.stillIn` | ще в грі | still in |
| `ui.auction.sold` | Продано: {nick} · {amount} | Sold: {nick} · {amount} |
| `ui.auction.soldYou` | Ти купуєш за {amount} | You buy it for {amount} |
| `ui.auction.unsold` | Ставок немає, об'єкт вільний | No bids, the property stays free |
| `ui.auction.soldBonus` | Продано за {amount} + бонус {bonus} | Sold for {amount} + bonus {bonus} |
| `ui.auction.late` | Ставка не встигла | Bid too late |
| `ui.trade.open` | Обмін | Trade |
| `ui.trade.give` | Даєш | You give |
| `ui.trade.get` | Отримуєш | You get |
| `ui.trade.values` (✎ v1.12, З422: без відсотка) | Віддаєш {give} · отримуєш {get} | You give {give} · you get {get} |
| `ui.trade.oneHolding` | Лише 1 власність з кожного боку | Only 1 property each way |
| `ui.trade.cashOneSide` | Гроші лише з одного боку | Cash goes one way only |
| `ui.trade.repeat` | Цю пропозицію вже відхилили. Зміни майно або суму більш ніж на 10 % | This offer was turned down. Change a property or an amount by more than 10% |
| `ui.trade.cap` (✎ v9) | Не більше {amount} за цю власність ({mult} × ціни) | No more than {amount} for this holding ({mult} × the price) |
| `ui.trade.empty` (✎ v9) | Обери, що віддаєш і що хочеш отримати | Pick what you give and what you want |
| `ui.trade.unfairAsk` (✎ v9) | Нерівно: додай ще {amount} або попроси менше | Uneven: add {amount} more or ask for less |
| `ui.trade.unfairGive` (✎ v9) | Нерівно: попроси ще {amount} або віддай менше | Uneven: ask for {amount} more or give less |
| `ui.trade.noCash` (✎ v9) | Комусь бракує грошей на цю суму | Someone lacks the cash for this amount |
| `ui.trade.even` (✎ v9) | Порівну | Even |
| `ui.trade.giveMore` (✎ v9) | Ти віддаєш на {amount} більше, ніж отримуєш | You give {amount} more than you get |
| `ui.trade.getMore` (✎ v9) | Ти отримуєш на {amount} більше, ніж віддаєш | You get {amount} more than you give |
| `ui.trade.pairLimit` | Ліміт обмінів · {nick}: {used} з {limit} | Trade limit · {nick}: {used} of {limit} |
| `ui.trade.send` | Надіслати | Send |
| `ui.trade.sendIn` (✎ З191) | Надіслати через {n} с | Send in {n} s |
| `ui.trade.waiting` | Чекаю відповіді | Waiting for an answer |
| `ui.trade.cancel` | Скасувати | Cancel |
| `ui.trade.changed` | Пропозицію змінено | The offer has changed |
| `ui.trade.accept` | Прийняти | Accept |
| `ui.trade.reject` | Відхилити | Decline |
| `ui.trade.counter` | Змінити | Change |
| `ui.trade.groupWarn` | Обмін дасть: {nick} · повна група | This trade gives {nick} · a full set |
| `ui.trade.confirm` | Так, прийняти | Yes, accept |
| `ui.trade.afterAuction` | Прийняти можна після аукціону | You can accept after the auction |
| `ui.trade.debtWait` | Чекає: {nick} збирає борг | On hold: {nick} is raising a debt |
| `ui.trade.closed` | Обміни закриті | Trades are closed |
| `ui.build.open` | Будувати | Build |
| `ui.build.add` | Додати рівень | Add a level |
| `ui.build.basket` | {n, plural, one {# рівень} few {# рівні} many {# рівнів} other {# рівня}} · {amount} | {n, plural, one {# level} other {# levels}} · {amount} |
| `ui.build.left` | Залишок: {amount} | Left: {amount} |
| `ui.build.role` | {role.name}: −{amount} | {role.name}: −{amount} |
| `ui.build.confirm` | Збудувати | Build |
| `ui.build.changed` | Кошик змінився, перевір | The basket changed, check it |
| `ui.build.cooldown` | Наступний рівень через {n, plural, one {# хід} few {# ходи} many {# ходів} other {# ходу}} | Next level in {n, plural, one {# turn} other {# turns}} |
| `ui.build.mortgage` | У групі є застава | A property in the set is mortgaged |
| `ui.build.noCash` | Не вистачає готівки | Not enough cash |
| `ui.build.remove` ✎ v1.10 | Прибрати рівень | Remove a level |
| `ui.build.usual` ✎ v1.10 | (звичайна ціна {amount}) | (usual price {amount}) |
| `ui.build.empty` ✎ v1.10 | Натисни + біля об'єкта: за раз один рівень на кожен | Tap + next to a property: one level on each at a time |
| `ui.build.fairIn` ✎ v1.10 | {term.fair}: −{pct} на один рівень, уже в сумі | {term.fair}: −{pct} on one level, already in the total |
| `ui.build.roleIn` ✎ v1.10 | {role.name}: −{amount}, уже в сумі | {role.name}: −{amount}, already in the total |
| `ui.property.open` | Моє майно | My properties |
| `ui.property.mortgage` | Заставити · +{amount} | Mortgage · +{amount} |
| `ui.property.mortgageNote` (✎ v9) | рента 0, викуп {amount} | rent 0, redeem {amount} |
| `ui.property.redeem` | Викупити · −{amount} | Redeem · −{amount} |
| `ui.property.sell` | Продати рівень · +{amount} | Sell a level · +{amount} |
| `ui.debt.collect` | Збери {amount} | Raise {amount} |
| `ui.debt.progress` | Зібрано {cash} з {amount} | Raised {cash} of {amount} |
| `ui.debt.pay` | Сплатити | Pay |
| `ui.debt.hint` | Збери суму: застав, продай рівні або міняйся | Raise the sum: mortgage, sell levels or trade |
| `ui.debt.other` | {nick} збирає {amount} | {nick} is raising {amount} |
| `ui.debt.bankrupt` | Оголосити банкрутство | Declare bankruptcy |
| `ui.debt.bankruptConfirm` | Так, банкрутство | Yes, go bankrupt |
| `ui.match.surrender` | Здатися | Surrender |
| `ui.match.surrenderInfo` | Останнє місце, майно піде на аукціон; XP 0 до 5-го раунду | Last place, your properties go to auction; 0 XP before round 5 |
| `ui.match.leave` | Вийти | Leave |
| `ui.match.leaveInfo` | Повернутися не можна, за тебе гратиме бот, місце останнє | You can't come back, a bot plays for you, last place |
| `ui.match.leaveOut` ✎ 23.12 | Ти вже поза грою: місце не зміниться, партія йде далі без тебе | You're already out: your place stays, the game goes on without you |
| `ui.match.cancel` | Скасувати | Cancel |
| `ui.card.skip` | Пропускаєш наступний хід | You skip your next turn |
| `ui.card.discount` | Наступний рівень −{pct} | Next level −{pct} |
| `ui.card.squareAuction` | Стеля {amount} · бонус банку {rules.squareBonusPct} | Cap {amount} · bank bonus {rules.squareBonusPct} |
| `ui.card.globalInfraMult` | Рента інфраструктури ×{mult} | Infrastructure rent ×{mult} |
| `ui.card.globalPropMult` | Рента об'єктів ×{mult} | Property rent ×{mult} |
| `ui.card.globalUpgrade` | Покращення −{pct} | Levels cost {pct} less |
| `ui.card.globalPay` | Кожен платить {pct} готівки, не більше {amount} | Everyone pays {pct} of cash, at most {amount} |
| `ui.card.globalGet` | Кожен отримує {amount} | Everyone gets {amount} |
| `ui.card.hasPass` | Пропуск уже є | You already have a pass |
| `ui.card.lastRoundClosed` | Закрито в Останньому раунді | Closed in the Final round |
| `ui.card.intoDebt` | Веде в борг | Leads into debt |
| `ui.card.defaultOpt` ✎ v1.10 | Час мине: обереться «{label}» | If time runs out: {label} |
| `ui.card.what.pass` ✎ v1.10 | {term.pass} виводить із «{term.jail}» без штрафу | {term.pass} gets you out of {term.jail} with no fine |
| `ui.card.what.moveTo` ✎ v1.10 | Фішка стане на «{cell}» | Your token goes to {cell} |
| `ui.card.what.passStart` ✎ v1.12 | {cell.0} дасть +{amount} | {cell.0} pays +{amount} |
| `ui.card.what.gain` ✎ v1.10 | Банк дасть {amount} | The bank pays you {amount} |
| `ui.card.what.pay` ✎ v1.10 | Заплатиш банку {amount} | You pay the bank {amount} |
| `ui.card.what.square` ✎ v1.10 | Обереш свою власність: інші торгуються, тобі виручка і бонус банку {pct} | Pick one of your properties: others bid, you get the price and a bank bonus of {pct} |
| `ui.jail.roll` | Кинути на дубль | Roll for a double |
| `ui.jail.attempt` | Спроба {n} з {max} | Try {n} of {max} |
| `ui.fair.expires` | Знижка згорить наприкінці ходу | The discount expires at the end of the turn |
| `ui.match.clock` | Годинник {clock} з {limit}:00 | Clock {clock} of {limit}:00 |
| `ui.results.place` | Місце {place} · −{amount} | Place {place} · −{amount} |
| `ui.results.leader` | Місце {place} | Place {place} |
| `ui.results.capital` | Капітал | Net worth |
| `ui.results.cash` | Готівка | Cash |
| `ui.results.holdings` | Майно | Properties |
| `ui.results.levels` (✎ v1.12, З424: «Рівні 0» плутали з рівнем гравця) | Будівлі | Buildings |
| `ui.results.rematch` | Реванш | Rematch |

### 4.25 Реванш і «Грати далі» ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #93, C14, C19, D243): лічильник реваншу з'являється після першого «Реванш»; картка «Грати далі» — коли друга людина здалася чи вийшла до порогу XP, її місце вже грає бот. 🔵 `ui.results.rematchFailed` — усім за столом, коли сервер не зміг створити нову партію реваншу (немає бази, викат); кнопка «Реванш» знову активна, крім останньої (третьої) спроби (мережевий аудит р2 N5, 23.12, за дорученням Pasha).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.results.rematchCount` | {ready} з {of} готові · 0:{sec} | {ready} of {of} ready · 0:{sec} |
| `ui.results.rematchWaiting` | Чекаємо: {names} | Waiting for: {names} |
| `ui.results.rematchMissed` | Реванш почався без тебе: час на «Реванш» вийшов | The rematch started without you: time for "Rematch" ran out |
| `ui.results.rematchCallIn` (сценарний аудит r2 гр. 2 M-4, 23.12, за дорученням Pasha: під `rematchMissed`, бо твоє місце в реванші грає бот) 🔵 | Попроси друзів покликати тебе на місце бота: «Меню» → «Покликати друга» | Ask your friends to call you in to a bot's seat: «Menu» → «Call a friend» |
| `ui.results.rematchFailed` | Реванш не вийшов: не вдалося створити нову партію | The rematch didn't start: the new game couldn't be created |
| `ui.playOn.text` | Суперник вийшов: дограй проти бота, щоб партія зарахувалась | Your opponent left: play on against a bot so the game counts |
| `ui.playOn.continue` | Грати далі | Play on |

### 4.26 Вибір ролі ✎ v1.4

Рядки з розділу 4.10 у таблиці для каталогу (issue #93, макет M10). Заголовок — як на M10, без секунд: їх показує кільце таймера; повний рядок «Обери роль · {sec} с» лишається для читачів екрана в наступних правках 🔵.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.role.pick` | Обери роль | Pick a role |
| `ui.role.simple` | Проста | Simple |
| `ui.role.simpleTip` | Працює сама, без рішень | Works on its own, no decisions |
| `ui.role.lost` ✎ v1.10 | «{picked}» у {nick}: ви обрали одне й те саме. Твоя роль: {got} | {nick} picked {picked} too and got it. Your role: {got} |
| `ui.role.order` (сценарний аудит r1 гр. 1 L-1, 23.12, за дорученням Pasha) | Твоя черга: {n} з {players} · старт {cash}. Хто ходить пізніше, починає з більшими грошима | Your turn: {n} of {players} · start {cash}. Later in the order starts with more cash |

### 4.27 Перший запуск: кнопки й вбудований браузер ✎ v1.4

Чернетка, прийнято за дорученням Pasha (17.12, issue #94, D131, C3): кнопка кроків онбордингу, підписи двох списків віку (UX v2 §6.1) і екран для вбудованого браузера месенджера. На Android «Відкрити в браузері» відкриває ту саму сторінку, на iOS копіює посилання. Перенос сесії кодом — з серверною частиною #94. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.next` | Далі | Next |
| `onb.age.month` | Місяць | Month |
| `onb.age.year` | Рік | Year |
| `onb.webview.title` | Краще грати в браузері | Better to play in your browser |
| `onb.webview.why` | Вбудований браузер месенджера може закритися разом з партією. | A messenger’s built-in browser can close and take your game with it. |
| `onb.webview.open` | Відкрити в браузері | Open in browser |
| `onb.webview.copied` | Посилання скопійовано: встав його в браузер | Link copied: paste it into your browser |
| `onb.webview.stay` | Продовжити тут | Continue here |

### 4.28 «Нагадаємо»: ключі ✎ v1.4

Ключі каталогу для карток розділу 4.5 (issue #94, C20): той самий текст, заголовок і рядок окремо. Кнопки «Далі» (`onb.next`) і «Пропустити».

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.remind.1.title` | Час і мета | Time and goal |
| `onb.remind.1.text` | Партія триває {limit} хв за годинником, далі «Останній раунд». Перемагає капітал. | A game runs {limit} min on the clock, then a final round. Net worth wins. |
| `onb.remind.2.title` | Групи й рівні | Sets and levels |
| `onb.remind.2.text` | Повна група подвоює ренту. Рівень на об'єкт — раз за коло. | A full set doubles rent. One level per property per round. |
| `onb.remind.3.title` | Обміни й аукціони | Trades and auctions |
| `onb.remind.3.text` | Не купуєш — аукціон для всіх. Обмін: не більше 1 власності з кожного боку. | Don't buy and it goes to auction. Trades: at most one property each way. |
| `onb.remind.skip` | Пропустити | Skip |

### 4.29 Нік: свій і «Інший» ✎ v1.4

Чернетка за дорученням Pasha (17.12, issue #94). На кроці ніку (4.1) гравець бере інший згенерований нік (`onb.nick.reroll`, вже в 4.1) або вписує свій. Правило ніку — D173: 1–16 символів; що не пройшло фільтр, сервер відхиляє.

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.nick.custom` | Або впиши свій | Or type your own |
| `onb.nick.save` | Зберегти | Save |
| `onb.nick.invalid` | 1–16 символів: літери, цифри, пробіл, дефіс, апостроф | 1–16 characters: letters, digits, space, hyphen, apostrophe |
| `onb.nick.denied` | Цей нік не можна, спробуй інший | That nick isn't allowed, try another |
| `onb.nick.rate` | Забагато змін ніку, спробуй пізніше | Too many nick changes, try again later |

### 4.30 Перенесення сесії кодом ✎ v1.4

Чернетка за дорученням Pasha (17.12, issue #94, D131). Код (6 символів, 10 хв, один раз) бере гравець у Налаштуваннях на старому пристрої; на новому вводить його на кроці віку замість відповіді (сесія вже пройшла вік). Стара сесія після переносу завершується.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.transfer` | Перейти на інший пристрій | Move to another device |
| `ui.settings.transfer.why` | Покажемо код переносу. Введи його на новому пристрої чи в іншому браузері: тоді тут ти вийдеш, а прогрес переїде. | We'll show a transfer code. Enter it on the new device or browser: you'll be signed out here and your progress moves over. |
| `ui.settings.transfer.code` ✎ v1.12 | Код: {code}. Діє 10 хвилин, до {time}, один раз. | Code: {code}. Valid for 10 minutes, until {time}, once. |
| `ui.settings.transfer.where` ✎ v1.12 (§4.148) | На новому пристрої відкрий гру, натисни «Переношу гру зі старого пристрою» і введи код | On the new device, open the game, tap «Moving from another device» and enter the code |
| `ui.settings.transfer.rate` | Забагато кодів, спробуй за 10 хв | Too many codes, try again in 10 min |
| `onb.claim.open` | Переношу гру зі старого пристрою | Moving from another device |
| `onb.claim.title` | Код переносу зі старого пристрою | Transfer code from your old device |
| `onb.claim.code` | Код переносу | Transfer code |
| `onb.claim.submit` | Перенести сюди | Move here |
| `onb.claim.notFound` | Код не підходить або вже не діє. Код кімнати від друга вводять на головній: «Ввести код» | That code is wrong or has expired. A friend's room code goes on the home screen: «Enter a code» |
| `onb.claim.rate` | Забагато спроб, спробуй за 10 хв | Too many tries, wait 10 min |

### 4.31 «Як грати» і глосарій ✎ v1.4

Чернетка за дорученням Pasha (17.12, issue #96, D64). Кнопка в меню партії і в Налаштуваннях розгортає 20 термінів розділу 2 (ключі каталогу `gloss.N.term`, `gloss.N.text`; EN-визначення з великої літери).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.howToPlay` | Як грати | How to play |
| `ui.glossary.title` | Глосарій | Glossary |
| `ui.glossary.onBoard` (✎ v9) | На цьому полі: {names}. | On this board: {names}. |
| `ui.glossary.passName` (✎ v9) | Картка-пропуск тут зветься «{name}». | The pass card here is called «{name}». |

### 4.32 Картки правил у кімнаті очікування: ключі ✎ v1.4

Ключі каталогу для карток розділу 4.3 (issue #95, рішення 6): той самий текст, заголовок без крапки окремо. Кнопки «Назад» (`ui.room.back`), «Далі» (`onb.next`), на останній «Готово».

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.rules.1.title` | Мета | Goal |
| `onb.rules.1.text` | Партія йде {limit} хв за годинником. Перемагає найбільший капітал: готівка плюс майно. | The game runs {limit} min on the clock. Highest net worth wins: cash plus property. |
| `onb.rules.2.title` | Група | Sets |
| `onb.rules.2.text` | Збери всі 3 об'єкти одного кольору: рента подвоїться, і можна будувати до 3 рівнів. | Own all 3 properties of a colour: rent doubles and you can build up to 3 levels. |
| `onb.rules.3.title` | Аукціон | Auction |
| `onb.rules.3.text` | Не купуєш за номінал — торгуються всі, від половини ціни. Пас остаточний. | Don't buy at full price and everyone bids, from half the price. Passing is final. |
| `onb.rules.4.title` | Обмін | Trade |
| `onb.rules.4.text` | Пропонуй будь-кому і будь-коли: не більше 1 власності з кожного боку плюс гроші. Угода має бути чесною для обох. | Offer anyone, any time: at most one property each way, plus cash. The deal must be fair to both. |
| `onb.rules.done` | Готово | Done |

### 4.33 Підказки ledger: ключі ✎ v1.4

Ключі каталогу для підказок розділу 3 (issue #96): той самий текст, L03 розділено на платника й отримувача, кнопки окремими ключами. «Будувати» (L06, L11) і «Моє майно» (L08) — кнопки дії; EN «Моє майно» = "My properties". Для мандрівника `{cell.0}` — назва «Старту» скіна (рід дієслова в UK за назвою скіна дає `role.traveler.hint`, коли скін його має). L01, L02, L09 стоять рядком на самій картці (купівлі, аукціону, власного боргу) при її першій появі, тим самим текстом розділу 3.

| Ключ | UK | EN |
| --- | --- | --- |
| `hint.L01` | Купи, і рента з інших піде тобі | Buy it and others pay you rent |
| `hint.L02` | Став більше або пасуй: пас остаточний | Bid higher or pass: passing is final |
| `hint.L09` | Збери суму: застав, продай рівні або міняйся | Raise it: mortgage, sell levels or trade |
| `hint.L03.payer` | Плати ренту, коли стаєш на чужий об'єкт | Pay rent when you land on another's property |
| `hint.L03.receiver` | Отримуй ренту, коли стають на твій об'єкт | Collect rent when others land on your property |
| `hint.L04` | Збери групу: рента ×{rules.groupRentMult} і можна будувати | Complete the set: rent ×{rules.groupRentMult}, then build |
| `hint.L04.offer` (✎ v9, ✎ v1.12) | {nick}: запропонувати {amount} за «{cell}» | Offer {nick}: {amount} for «{cell}» |
| `hint.L04.swap` (✎ v9, ✎ v1.12) | {nick}: запропонувати обмін на «{cell}» | Offer {nick}: a swap for «{cell}» |
| `hint.L05` | Міняйся: до 1 власності з кожного боку плюс гроші | Trade: up to one property each way, plus cash |
| `hint.L06` | Будуй рівні: рента зросте до ×{rules.levelRentMult3} | Build levels: rent grows up to ×{rules.levelRentMult3} |
| `hint.build` | Будувати | Build |
| `hint.L07` (✎ v9) | На тому ж об'єкті новий рівень через {n, plural, one {# хід} few {# ходи} many {# ходів} other {# ходу}} | Same property: next level in {n, plural, one {# turn} other {# turns}} |
| `hint.L08` | Застав об'єкт, щоб отримати {amount} | Mortgage a property to raise {amount} |
| `hint.L08.manage` | Моє майно | My properties |
| `hint.L10` | Вийди дублем, штрафом {rules.jailFine} або карткою-пропуском | Leave with a double, a {rules.jailFine} fine or a pass |
| `hint.L11` | Купи рівень −{rules.fairDiscount} до кінця ходу | Buy a level at −{rules.fairDiscount} this turn |
| `hint.L12` | Збирай інфраструктуру: що більше, то вища рента | Collect infrastructure: more means higher rent |
| `hint.L13` (✎ v1.12, З422) | Подія діє на всіх гравців, не лише на того, хто її витяг | This event affects every player, not just whoever drew it |
| `hint.L14.builder` | Глянь: {role.name} · рівень дешевший на {amount} | Look: {role.name} · level {amount} cheaper |
| `hint.L14.negotiator` | Глянь: {role.name} · пропонуй без паузи | Look: {role.name} · offer again without waiting |
| `hint.L14.auctioneer` | Глянь: {role.name} · аукціон дешевший на {amount} | Look: {role.name} · auction {amount} cheaper |
| `hint.L14.logist` | Глянь: {role.name} · рента інфраструктури +{amount} | Look: {role.name} · infrastructure rent +{amount} |
| `hint.L14.financier` | Глянь: {role.name} · застава дала ще +{amount} | Look: {role.name} · mortgage paid +{amount} extra |
| `hint.L14.financier.redeem` | Глянь: {role.name} · викуп без +{amount} | Look: {role.name} · redeemed with no {amount} fee |
| `hint.L14.traveler` | Глянь: {role.name} · {cell.0} дав ще +{amount} | Look: {role.name} · {cell.0} paid +{amount} extra |
| `hint.L15` (✎ v9) | Обміни закрито. Виграє той, хто має більше грошей і майна | Trades closed. Most cash and property together wins |
| `hint.L16` | Вирішуй швидше: зараз іде твій «Запас» | Decide faster: your spare time is running |

### 4.35 Розвилка після онбордингу і «3 відмінності»: ключі ✎ v1.4

Ключі каталогу для розділів 4.1 (розвилка, пропозиція першої гри) і 4.4 (issue #95, рішення 4): той самий текст, заголовок пункту без крапки окремо. `{limit}` поза партією = 20 (правило розділу 4).

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.fork.q` | Вперше в такій грі? | New to games like this? |
| `onb.fork.yes` | Ні, лише коротко: чим ця гра інша | No, just what's different here |
| `onb.fork.no` | Так, почати навчальну партію | Yes, start a practice game |
| `onb.first.cta` | Зіграти першу гру | Play your first game |
| `onb.first.skip` | Пропустити | Skip |
| `onb.diff.title` | Що тут інакше | What's different here |
| `onb.diff.1.title` | Гра на час | Timed games |
| `onb.diff.1.text` | {limit} хв за годинником, потім «Останній раунд»; перемагає капітал, а не лише банкрутство суперників. | {limit} min on the clock, then a final round; net worth wins, not only bankrupting everyone. |
| `onb.diff.2.title` | Будуєш вільно, але по рівню | Build freely, one level at a time |
| `onb.diff.2.text` | До 3 рівнів на об'єкт без рівномірності по групі, проте не більше 1 рівня на об'єкт за коло. | Up to 3 levels per property with no even-building rule, but one level per property per round. |
| `onb.diff.3.title` | Чесні обміни | Fair trades |
| `onb.diff.3.text` | Кожна сторона отримує ≥{rules.tradeMinShare} вартості, не більше 1 власності з кожного боку. | Each side gets ≥{rules.tradeMinShare} of the value, at most one property each way. |
| `onb.diff.more` | А ще ролі й події острова — побачиш у грі. | Plus roles and island events: you'll see them in play. |
| `onb.diff.play` | Грати | Play |

### 4.36 Борг і банкрутство в «Першій грі»: ключі ✎ v1.4

Рекомендований крок на картці «Збери X» у «Першій грі» (issue #95, рішення 3, D61): рамка й текстовий чип, не лише колір. Рядки «Чому так сталося» — розділ 4.7 (рішення 7, D68).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.recommended` | Радимо | Recommended |
| `ui.why.title` | Чому так сталося | Why it happened |
| `ui.why.payment` | Найбільший платіж: {amount}, рента · {cell} (власник: {nick}). | Biggest payment: {amount}, rent on {cell} (owner: {nick}). |
| `ui.why.cash` | Готівки було {cash}, а під заставу лишалося {assets}. | You had {cash} in cash and {assets} left to mortgage. |
| `ui.why.tip.group` | Наступного разу збери групу: рента ×{rules.groupRentMult}. | Next time, complete a set: rent ×{rules.groupRentMult}. |
| `ui.why.tip.cash` | Тримай готівку на одну велику ренту. | Keep enough cash for one big rent. |
| `ui.why.tip.trade` ✎ v1.12 | Наступного разу спробуй обмін: він рятує, поки є що міняти. | Next time, try a trade: it saves games while you still have something to swap. |
| `ui.why.tip.buy` ✎ v1.11 | Купуй вільні клітинки в перших колах: без майна нема ренти. | Buy free cells in the first laps: no property, no rent. |
| `ui.why.tip.build` ✎ v1.12 (§4.148) | Група вже твоя: будуй на ній, і рента виросте. | The set is yours: build on it and the rent goes up. |

### 4.36а Борг: кому, за що і що далі ✎ v1.10

Аудит зрозумілості партії r1 H2 (22.12): картка «Збери 29» не казала, кому й за що борг, а рядок «Збери суму…» стояв двічі. Тепер під заголовком рядок «за що → кому», далі «Маєш X, бракує Y», що робити і що буде, коли вийде час (spec §10: автоліквідація, потім банкрутство). Підказка L09 на картці боргу більше не показується: її заміняє постійний рядок `ui.debt.how` (D61 виконано сильніше). Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.why` | {why} → {to} | {why} → {to} |
| `ui.debt.bank` | банку | bank |
| `ui.debt.cause.rent` | Рента за «{cell}» | Rent for {cell} |
| `ui.debt.cause.tax` | Платіж на «{cell}» | Payment on {cell} |
| `ui.debt.cause.card` | Картка події | Event card |
| `ui.debt.cause.jailFine` | Штраф: «{cell}» | Fine: {cell} |
| `ui.debt.cause.redeemFee` | 10 % за заставлений об'єкт | 10% on a mortgaged property |
| `ui.debt.cause.globalPay` | Подія раунду | Round event |
| `ui.debt.short` | Маєш {cash}, бракує {short} | You have {cash}, {short} short |
| `ui.debt.how` | Застав, продай рівні в списку нижче або міняйся, потім натисни «Сплатити» | Mortgage or sell levels in the list below, or trade, then tap Pay |
| `ui.debt.ready` | Суми досить: натисни «Сплатити» | You have enough: tap Pay |
| `ui.debt.timeout` | Час вийде: гра сама продасть рівні й заставить майно. Не вистачить і так: банкрутство | If time runs out, the game sells levels and mortgages for you. Still short: bankruptcy |

### 4.37 Реакції: ключі ✎ v1.4

Кнопка і вибір реакцій, меню аватара (issue #101, рішення 3 і 5). Фрази — ключі `qp.*` розділу 4.11; емодзі показуються іконками з назвою з розділу 4.77 ✎ v1.7. `ui.react.said` — оголошення для скрінрідера, `{text}` = фраза або назва емодзі.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.react.open` | Реакції | Reactions |
| `ui.react.phrases` | Фрази | Phrases |
| `ui.react.emoji` | Емодзі | Emoji |
| `ui.react.player` | Гравець {nick} | Player {nick} |
| `ui.react.mute` | Вимкнути реакції | Mute reactions |
| `ui.react.unmute` | Увімкнути реакції | Unmute reactions |
| `ui.react.muted` | Реакції вимкнено | Reactions muted |
| `ui.react.said` | {nick}: {text} | {nick}: {text} |

### 4.38 «Перша гра»: картка «Мета» і результати, ключі ✎ v1.4

Ключі тексту розділу 4.2 (картка «Мета» перед першим кидком, `{limit}` = ліміт цієї партії, 20) і кнопок результатів першої гри (розділ 4.7, D67, D68; issue #95, рішення 5 і 7). Без банкрутства головна кнопка «Зіграти з друзями», друга «На головну» (`ui.room.toHub`); банкрут бачить «Грати ще» і «Зіграти з друзями».

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.goal.title` | Мета | Your goal |
| `ui.goal.text` | Купуй об'єкти, збирай групи й будуй рівні. Коли годинник дійде до {limit} хв, переможе найбільший капітал. Хто лишиться єдиним гравцем, перемагає раніше. | Buy properties, complete sets and build levels. When the clock reaches {limit} min, the highest net worth wins. Be the last player standing to win early. |
| `ui.goal.roll` | Кинути | Roll |
| `ui.results.newGame` | Грати ще | Play again |
| `ui.results.friends` | Зіграти з друзями | Play with friends |

### 4.39 Запрошення: ключі ✎ v1.4

Тост хоста, коли запрошений не пройшов перевірку віку (issue #99, рішення 3, D148): без причини і без імені.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.cannotJoin` | Гравець не може приєднатися | A player can't join |

### 4.40 Превʼю посилання-запрошення (OG): ключі ✎ v1.4

Заголовок і опис картки посилання в месенджерах (issue #99, рішення 2, D186). Мова — з мови браузера того, хто відкриває (краулер: заголовок Accept-Language). Хост 13–17 років — без ніка (`invite.og.titleNoNick`, D191). Прострочене чи невідоме запрошення — загальне превʼю (`invite.og.expired`), не сторінка 404. `{skin}` — назва скіна (`invite.og.skin.*`), `{free}` і `{seats}` — вільні й усі місця кімнати.

| Ключ | UK | EN |
| --- | --- | --- |
| `invite.og.title` | {nick} кличе грати в Rollisle | {nick} invites you to play Rollisle |
| `invite.og.titleNoNick` | Тебе кличуть грати в Rollisle | You're invited to play Rollisle |
| `invite.og.desc` | Скін «{skin}» · вільних місць: {free} з {seats} | Skin "{skin}" · free seats: {free} of {seats} |
| `invite.og.expired` | Запрошення вже не діє. Створи свою кімнату | This invite has expired. Start your own room |
| `invite.og.skin.ua` | Україна | Ukraine |
| `invite.og.skin.island` | Острів Rollisle | Rollisle Island |
| `invite.og.skin.fantasy` | Мерехтливий острів | Glimmer Isle |

### 4.41 Профіль і «Вигляд»: ключі ✎ v1.4

Екран «Профіль → Вигляд» (UX v2.1, D182; issue #116, рішення 4; issue #112, рішення 4): вкладки Рамка / Титул / Колір фішки / Кубики, прев'ю, «Обрати». Стани предмета — таблиця UX v2 §4.2. Назви предметів — розділ 8 (каталог `cosmetic.*`). Перший рядок вкладки — стандартний вигляд без нагороди. Нагорода за досягнення, якого ще нема, позначена `ui.appearance.achievement`.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.profile.title` | Профіль | Profile |
| `ui.appearance.title` | Вигляд | Appearance |
| `ui.appearance.tab.frame` | Рамка | Frame |
| `ui.appearance.tab.title` | Титул | Title |
| `ui.appearance.tab.pawnColor` | Колір фішки | Pawn colour |
| `ui.appearance.tab.diceMaterial` | Кубики | Dice |
| `ui.appearance.default` | Стандартний | Standard |
| `ui.appearance.choose` | Обрати | Choose |
| `ui.appearance.chosen` | Обрано | Chosen |
| `ui.appearance.level` | На рівні {n} | Level {n} |
| `ui.appearance.levelA11y` | Відкриється на рівні {n} | Unlocks at level {n} |
| `ui.appearance.achievement` | За досягнення | Achievement reward |

### 4.42 Досягнення в профілі: ключі ✎ v1.4

Блок «Досягнення» профілю (UX v2 §4.3 п. 4; issue #116, рішення 4; issue #113). Назви UK/EN і умови UK — meta-game.md §4 (без позначок «люди» і посилань на рішення); EN умов — чернетка цього розділу. Групи A–F в умовах нейтральні (meta-game §4: назви скіна гравець бачить у грі). Відкрите й закрите різняться текстом, не лише прозорістю. `{date}` — дата відкриття в мові інтерфейсу. Нагорода — назва з розділу 8.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.ach.title` | Досягнення | Achievements |
| `ui.ach.count` | {n} з {total} | {n} of {total} |
| `ui.ach.unlocked` | Відкрито {date} | Unlocked {date} |
| `ui.ach.locked` | Ще закрито · {count} / {target} | Locked · {count} / {target} |
| `ui.ach.reward` | Нагорода: {name} | Reward: {name} |
| `ui.ach.group.game` | Гра | Game |
| `ui.ach.group.social` | Разом | Together |
| `ui.ach.group.collection` | Колекції | Collections |
| `meta.ach.G01.name` | Перший крок | First Step |
| `meta.ach.G01.desc` | Заверши першу партію | Finish your first game |
| `meta.ach.G02.name` | Перша група | First Set |
| `meta.ach.G02.desc` | Збери повну групу | Complete a set |
| `meta.ach.G03.name` | Повна забудова | Fully Built |
| `meta.ach.G03.desc` | Доведи всі 3 об'єкти однієї групи до рівня 3 в одній партії | Bring all 3 properties of one set to level 3 in one game |
| `meta.ach.G04.name` | Молоток | Gavel |
| `meta.ach.G04.desc` | Виграй аукціон, який почав не ти відмовою від купівлі | Win an auction that someone else started by declining to buy |
| `meta.ach.G05.name` | Аукціонний зал | Auction Hall |
| `meta.ach.G05.desc` | Виграй 25 таких аукціонів (за весь час) | Win 25 such auctions (all time) |
| `meta.ach.G06.name` | По руках | Handshake |
| `meta.ach.G06.desc` | Заверши обмін | Complete a trade |
| `meta.ach.G07.name` | Ділова людина | Business Person |
| `meta.ach.G07.desc` | Заверши 25 обмінів (за весь час) | Complete 25 trades (all time) |
| `meta.ach.G08.name` | Перша перемога | First Win |
| `meta.ach.G08.desc` | Посядь 1-ше місце | Finish in 1st place |
| `meta.ach.G09.name` | Десять перемог | Ten Wins |
| `meta.ach.G09.desc` | 10 перемог (за весь час) | 10 wins (all time) |
| `meta.ach.G10.name` | Чиста гра | Clean Books |
| `meta.ach.G10.desc` | Виграй партію, не заставивши жодного об'єкта | Win a game without mortgaging any property |
| `meta.ach.G11.name` | Дві групи | Double Set |
| `meta.ach.G11.desc` | Мати 2 повні групи одночасно в одній партії | Own 2 complete sets at once in one game |
| `meta.ach.G12.name` | Уся інфраструктура | Full Grid |
| `meta.ach.G12.desc` | Мати всі 4 інфраструктури одночасно в одній партії | Own all 4 infrastructure spaces at once in one game |
| `meta.ach.G13.name` | Вдалий обмін | Perfect Fit |
| `meta.ach.G13.desc` | Збери повну групу обміном: обмін дав тобі останню клітинку групи | Complete a set by trading: the trade gave you its last space |
| `meta.ach.G14.name` | Усі ролі | Every Role |
| `meta.ach.G14.desc` | Заверши партію кожною з 6 ролей (за весь час) | Finish a game with each of the 6 roles (all time) |
| `meta.ach.G15.name` | Старожил | Old-Timer |
| `meta.ach.G15.desc` | Заверши 50 партій (за весь час) | Finish 50 games (all time) |
| `meta.ach.S01.name` | Разом веселіше | Better Together |
| `meta.ach.S01.desc` | Заверши партію з другом | Finish a game with a friend |
| `meta.ach.S02.name` | Ще раз! | One More! |
| `meta.ach.S02.desc` | Заверши 10 партій, розпочатих кнопкою «Реванш» | Finish 10 games started with "Rematch" |
| `meta.ach.S03.name` | Поклич друга | Call a Friend |
| `meta.ach.S03.desc` | Друг зайшов за твоїм посиланням або кодом кімнати і догрався до підсумків | A friend joined by your link or room code and played to the results |
| `meta.ach.S04.name` | Повний стіл | Full Table |
| `meta.ach.S04.desc` | Заверши партію, де щонайменше 4 людини | Finish a game with at least 4 people |
| `meta.ach.S05.name` | Коло друзів | Circle |
| `meta.ach.S05.desc` | Мати 5 друзів у списку | Have 5 friends on your list |
| `meta.ach.S06.name` | Господар | Host |
| `meta.ach.S06.desc` | Будь хостом 10 завершених партій з 2 і більше людьми | Host 10 finished games with 2 or more people |
| `meta.ach.S07.name` | Наставник | Mentor |
| `meta.ach.S07.desc` | Заверши партію, де є гравець з бейджем «Новачок», крім тебе | Finish a game with another player who has the "New" badge |
| `meta.ach.S08.name` | Стара компанія | Old Crew |
| `meta.ach.S08.desc` | Заверши 10 партій з тим самим другом | Finish 10 games with the same friend |
| `meta.ach.C01.name` | Колекція A | Set A |
| `meta.ach.C01.desc` | Збери повну групу A | Complete set A |
| `meta.ach.C02.name` | Колекція B | Set B |
| `meta.ach.C02.desc` | Збери повну групу B | Complete set B |
| `meta.ach.C03.name` | Колекція C | Set C |
| `meta.ach.C03.desc` | Збери повну групу C | Complete set C |
| `meta.ach.C04.name` | Колекція D | Set D |
| `meta.ach.C04.desc` | Збери повну групу D | Complete set D |
| `meta.ach.C05.name` | Колекція E | Set E |
| `meta.ach.C05.desc` | Збери повну групу E | Complete set E |
| `meta.ach.C06.name` | Колекція F | Set F |
| `meta.ach.C06.desc` | Збери повну групу F | Complete set F |
| `meta.ach.C07.name` | Увесь острів | Whole Island |
| `meta.ach.C07.desc` | Збери всі 6 груп (за весь час) | Complete all 6 sets (all time) |

### 4.43 Тижневі цілі в профілі: ключі ✎ v1.4

Блок «Тижневі цілі» профілю (UX v2 §4.3 п. 3; issue #116, рішення 4; issue #114). Тексти цілей — meta-game.md §5 (UK без посилань на рішення). «Замінити» — одна ще не виконана ціль раз на тиждень (M11; з 23.12 і «Разом», її замінює ціль «Гра», З148). `{date}` — наступний понеділок 00:00 за часом гравця.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.goals.title` | Цілі тижня | Weekly goals |
| `ui.goals.progress` | {progress} / {target} | {progress} / {target} |
| `ui.goals.done` | Виконано | Done |
| `ui.goals.reward` ✎ v1.12 (§4.155) | +{n} XP | +{n} XP |
| `ui.goals.replaceFree` ✎ v1.12 (§4.155) | Одну ціль на тиждень можна замінити безплатно | You can replace one goal a week, for free |
| `ui.goals.replace` | Замінити | Replace |
| `ui.goals.resets` | Нові цілі {date} | New goals {date} |
| `meta.goal.W01` | Заверши 3 партії | Finish 3 games |
| `meta.goal.W02` | Збери повну групу | Complete a set |
| `meta.goal.W03` | Виграй аукціон | Win an auction |
| `meta.goal.W04` | Заверши 2 обміни | Make 2 trades |
| `meta.goal.W05` | Збудуй 3 рівні | Build 3 levels |
| `meta.goal.W06` | Посядь 1-ше або 2-ге місце в партії з 3 і більше гравцями | Finish 1st or 2nd (games of 3+ players) |
| `meta.goal.W07` | Зіграй двома різними ролями | Play 2 different roles |
| `meta.goal.W08` | Отримай ренту 10 разів | Collect rent 10 times |
| `meta.goal.W09` | Збери групу обміном | Complete a set by trade |
| `meta.goal.W10` | Мати 2 інфраструктури в одній партії | Own 2 utilities in one game |
| `meta.goal.W11` | Заверши партію з другом | Finish a game with a friend |
| `meta.goal.W12` | Заверши 2 партії, де щонайменше 2 людини | Finish 2 games with 2+ people |
| `meta.goal.W13` | Зіграй «Реванш» | Play a rematch |
| `meta.goal.W14` | Друг зайшов за твоїм кодом або посиланням | A friend joins via your code or link |

### 4.44 Друзі: ключі ✎ v1.4

Екран «Друзі» і «Додати» (UX v2 §4.1; issue #110, рішення 3–6, 11; issue #116, рішення 2). Рядки UX v2 §4.1 (порожній стан, помилки коду, «Мій код», «Код друга»); EN — чернетка цього розділу. Статус без роду (D172): «востаннє 3 дні тому» замість «був 3 дні тому». Нік показуємо з тегом `#1234` (D183). `ui.friends.err.requestOpen` і `ui.friends.err.limit` — відмови сервера, яких UX v2 не назвав.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.title` | Друзі | Friends |
| `ui.friends.incoming` | Запити в друзі | Friend requests |
| `ui.friends.accept` | Прийняти | Accept |
| `ui.friends.decline` | Відхилити | Decline |
| `ui.friends.remove` | Видалити з друзів | Remove friend |
| `ui.friends.empty` | Тут будуть друзі. Додай за кодом друга нижче або після спільної партії | Your friends will appear here. Add one by friend code below or after a game together |
| `ui.friends.add` | Додати | Add |
| `ui.friends.myCode` | Мій код для друзів | My code for friends |
| `ui.friends.copy` | Копіювати | Copy |
| `ui.friends.copied` | Скопійовано | Copied |
| `ui.friends.share` | Поділитися | Share |
| `ui.friends.copyLink` | Копіювати посилання | Copy link |
| `ui.friends.friendCode` | Код друга | Friend's code |
| `ui.friends.sent` | Запит надіслано | Request sent |
| `ui.friends.added` | Тепер ви друзі | You're friends now |
| `ui.friends.err.notFound` | Такого коду немає | No such code |
| `ui.friends.err.ownCode` | Це твій код | That's your code |
| `ui.friends.err.alreadyFriends` | Ви вже друзі | You're already friends |
| `ui.friends.err.requestOpen` | Запит уже надіслано | Request already sent |
| `ui.friends.err.limit` | Забагато запитів за добу | Too many requests today |
| `ui.friends.err.rate` | Забагато спроб, спробуй за хвилину | Too many tries, try again in a minute |
| `ui.friends.status.online` | у мережі | online |
| `ui.friends.status.inMatch` | у партії · {n} хв | in a game · {n} min |
| `ui.friends.status.today` | востаннє сьогодні | last seen today |
| `ui.friends.status.lastSeen` | востаннє {n, plural, one {# день тому} few {# дні тому} many {# днів тому} other {# дня тому}} | last seen {n, plural, one {# day ago} other {# days ago}} |

### 4.45 «Покликати друга»: ключі ✎ v1.4

Кнопка в меню аватара бота (spec §12, D19; issue #99, рішення 4): лише для місця бота, не бот-підміни, доки годинник партії не пройшов половину ліміту (✎ З35, 23.12; раніше до кінця 3-го раунду), не в «Першій грі». Посилання одноразове; копіюється або йде в «Поділитися». `ui.call.gone` — головний екран, коли посилання вже використане або місце зайняте; новій людині — у знайомстві з кроку ніка, одразу після віку (М2). Меню партії «☰» має розділ «Покликати друга» (аудит сценаріїв р1, група 4, H1, 23.12): `ui.call.window` і кнопка `ui.call.seat` на кожне місце бота; після вікна там і в меню аватара бота `ui.call.closed` над «Реванш разом». `ui.call.joined` — тост іншим гравцям, коли друг сів на місце бота (М1); ніка в ньому немає, бо він може прийти пізніше за зміну місця, а для 13–17 його не показують. EN — чернетка цього розділу. ✎ v1.12: `ui.call.button` — ще й заголовок списку друзів у кімнаті очікування (сценарії р2, група 4 M-1): до 6 друзів не в партії, кожен з `ui.friends.invite`, після надсилання `ui.friends.invited`; кличе в цю кімнату, нової не створює. Прийнято за дорученням.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.call.button` | Покликати друга | Call a friend |
| `ui.call.copied` | Посилання скопійовано: друг займе місце бота {n} | Link copied: your friend takes bot {n}'s seat |
| `ui.call.notCallable` | Це місце вже не можна віддати другу | This seat can no longer go to a friend |
| `ui.call.gone` | Запрошення вже недійсне: місце зайняте або партія пішла далі | This invite no longer works: the seat is taken or the game has moved on |
| `ui.call.window` | Друг може сісти на місце бота, доки не минула половина часу партії | A friend can take a bot's seat until half of the match time has run |
| `ui.call.seat` | Замість: {name} | Instead of {name} |
| `ui.call.joined` | На місце бота {n} прийшов друг | A friend took bot {n}'s seat |
| `ui.call.closed` | Половина часу партії минула: місце бота вже не віддати. Друг може зіграти з тобою в реванші | Half the match time is over, a bot's seat can't go to a friend now. They can join you in the rematch |

### 4.46 «Твоя ситуація»: ключі ✎ v1.4

Три картки з §4.6 для друга, що зайшов посеред партії (notice `calledIn`, issue #99 рішення 4): жирне речення — заголовок картки, решта — текст. `{seat}` = `ui.situation.seat`. Кнопки — `onb.next`, `ui.room.back`, `onb.rules.done`. «Найближча група» — група, де в тебе найбільше об'єктів, лише коли їх щонайменше 2; інакше `ui.situation.2.none` (речення про подвійний таймер лишається). Місце — за капіталом серед гравців, що ще в грі.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.situation.seat` | Бота {n} | Bot {n} |
| `ui.situation.1.title` | Ти граєш за {seat}. | You're playing as {seat}. |
| `ui.situation.1.text` | Роль: {role.name}. Готівка {cash}, {n, plural, one {# об'єкт} few {# об'єкти} many {# об'єктів} other {# об'єкта}}. | Role: {role.name}. Cash {cash}, {n, plural, one {# property} other {# properties}}. |
| `ui.situation.2.title` | Твоє майно. | Your property. |
| `ui.situation.2.text` | Найближча група: {group.name}, {k} з 3. Наступні 2 ходи таймер у тебе подвійний. | Closest set: {group.name}, {k} of 3. Your timer is doubled for the next 2 turns. |
| `ui.situation.2.none` | Повних груп поки немає. Наступні 2 ходи таймер у тебе подвійний. | No full sets yet. Your timer is doubled for the next 2 turns. |
| `ui.situation.3.title` | Де партія. | Where things stand. |
| `ui.situation.3.text` | Раунд {round}, годинник {clock} з {limit}:00. Місце {place} з {players}. | Round {round}, clock {clock} of {limit}:00. Place {place} of {players}. |

### 4.47 Ліга друзів: ключі ✎ v1.4

Вкладка «Ліга» на екрані «Друзі» і картка підсумку тижня в хабі (UX v2 §4.1; meta-game §6; issue #115, рішення 2, 3, 5, 6). Назви вкладок і «Весь час» — з meta-game §6 (M13), рядок гостя — UX v2 §4.1, «Ти {place}-й серед друзів…» — meta-game §6 і D202. Рядок для решти (D202 «Ти грав N партій») переписано без роду (D172): `ui.league.summary.played`. ✎ v1.5: заголовок `ui.league.title` і рядок правила `ui.league.rule` — з макета H02, «останнє місце завжди 1» — з UX v2 §4.1. Місце не показуємо, поки в таблиці менше 2 людей. EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.league.tab.friends` | Друзі | Friends |
| `ui.league.tab.league` | Ліга | League |
| `ui.league.week` | Тиждень | Week |
| `ui.league.all` | Весь час | All time |
| `ui.league.points` | {n, plural, one {# очко} few {# очки} many {# очок} other {# очка}} | {n, plural, one {# point} other {# points}} |
| `ui.league.wins` | {wins, plural, one {# перемога} few {# перемоги} many {# перемог} other {# перемоги}} · {matches, plural, one {# партія} few {# партії} many {# партій} other {# партії}} | {wins, plural, one {# win} other {# wins}} · {matches, plural, one {# game} other {# games}} |
| `ui.league.resets` | До скидання {d} д {h} год | Resets in {d} d {h} h |
| `ui.league.guest` | Прив'яжи вхід, щоб змагатися з друзями | Link a sign-in to compete with friends |
| `ui.league.title` | Ліга тижня | Weekly league |
| `ui.league.rule` | За партію з друзями: 1-е місце 3 очки, 2-е 2, решта 1. Останнє місце завжди 1. | Per game with friends: 1st place 3 points, 2nd 2, the rest 1. Last place always 1. |
| `ui.league.summary.title` | Підсумок тижня | Week summary |
| `ui.league.summary.top` | Ти {place}-й серед друзів, {points, plural, one {# очко} few {# очки} many {# очок} other {# очка}} | You're #{place} among friends, {points, plural, one {# point} other {# points}} |
| `ui.league.summary.played` | Партій у лізі за тиждень: {n} | League games this week: {n} |
| `ui.league.summary.ok` | Зрозуміло | Got it |
| `ui.results.league` | Ліга: +{points} | League: +{points} |
| `ui.results.role` | Роль дала +{amount} за партію, вони вже в капіталі | Your role gave +{amount} this match, already in your capital |

### 4.48 Нещодавні гравці, блок і скарга: ключі ✎ v1.4

«Нещодавні гравці» в «Додати» і меню «…» у рядках друзів і нещодавніх (UX v2 §4.1; issue #110, рішення 5, 8; D183). «Додати» біля нещодавнього гравця — запит після партії одним тапом; через 7 днів після спільної партії кнопки немає (лише код). Блок — з підтвердженням; наслідки в `ui.friends.blockConfirm` — за рішенням 5 (нікому не кажемо, хто заблокував). Скарга з цього екрана — на нік; у картці гравця в партії — після підтвердження `ui.friends.reportConfirm` (аудит сценаріїв р1, група 4, М5, 23.12: один тап надсилав її випадково); скарги на запит і запрошення прийдуть з їхніми картками. У картці гравця в партії заблокований там гравець має «Розблокувати» (`ui.friends.unblock`, `ui.friends.unblocked`; аудит сценаріїв р1, група 4, М6, 23.12). EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.recent` | Нещодавні гравці | Recent players |
| `ui.friends.block` | Заблокувати | Block |
| `ui.friends.blockConfirm` | Заблокувати {nick}? Дружба й запити зникнуть, у кімнати за посиланням ви одне до одного не потрапите | Block {nick}? Friendship and requests go away, and neither of you can join the other's room by link |
| `ui.friends.unblock` | Розблокувати | Unblock |
| `ui.friends.unblocked` | Розблоковано. Дружба сама не повернеться | Unblocked. The friendship doesn't come back by itself |
| `ui.friends.blocked` | Заблоковано | Blocked |
| `ui.friends.report` | Поскаржитися на нік | Report nickname |
| `ui.friends.reportConfirm` | Поскаржитися на нік {nick}? Ми його перевіримо | Report the nickname {nick}? We will check it |
| `ui.friends.reported` | Скаргу надіслано | Report sent |
| `ui.friends.cancel` | Скасувати | Cancel |

### 4.49 Live-оголошення «Плану»: ключі ✎ v1.4

Фрази live-регіонів UX v2 §7.2 (issue #106, рішення 4). Приклади UX v2 стали ключами; «на клітинку 12, …» переписано як «клітинка: {cell}» (D216: назва зі скіна лише після двокрапки). Ставка на аукціоні — наявний `ui.auction.high`. Нік не відмінюємо (D172). EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.a11y.say.yourTurn` | Твій хід. {sec, plural, one {# секунда} few {# секунди} many {# секунд} other {# секунди}} | Your turn. {sec, plural, one {# second} other {# seconds}} |
| `ui.a11y.say.yourTurnFree` | Твій хід | Your turn |
| `ui.a11y.say.left` | Залишилось {sec, plural, one {# секунда} few {# секунди} many {# секунд} other {# секунди}} | {sec, plural, one {# second} other {# seconds}} left |
| `ui.a11y.say.move` | {nick}: {a} і {b}, клітинка: {cell} | {nick}: {a} and {b}, square: {cell} |
| `ui.a11y.say.rent` | Рента → {nick}: {amount} | Rent → {nick}: {amount} |
| `ui.a11y.say.debt` | Твій борг: {amount} | You owe: {amount} |
| `ui.a11y.say.auction` | Аукціон: {cell} | Auction: {cell} |
| `ui.a11y.say.trade` | Пропозиція обміну: {nick} | Trade offer: {nick} |
| `ui.a11y.say.online` | Зв'язок відновлено | Connection restored |

### 4.50 Картка гравця і підсумки: «Додати в друзі» ✎ v1.4

Меню аватара в партії і список під таблицею підсумків (UX v2 §6.10; issue #110, рішення 5, 9; D31). «Додати в друзі» — запит після партії одним тапом; немає для друга, заблокованого і вже надісланого запиту. «Заблокувати», «Поскаржитися на нік», підтвердження і відповіді — ключі §4.44 і §4.48. EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.people.addFriend` | Додати в друзі | Add friend |
| `ui.people.wantsFriend` ✎ v1.12 | {nick} просить дружби. Відповісти можна в картці гравця | {nick} sent you a friend request. Answer it on their player card |

### 4.51 «Реванш разом»: ключі ✎ v1.4

Коли годинник партії пройшов половину ліміту (spec §25 З35, 23.12; раніше після 3-го раунду), кнопка в меню аватара бота «Покликати друга» стає «Реванш разом» (spec §12, D19; з 23.12 підпис кнопки «Покликати друга в реванш», spec §25 З11); вона ж є на підсумках, поки за столом є бот. Посилання багаторазове: друг потрапляє в реванш цієї партії після її кінця, на місце бота (issue #99, прочитання прийнято за дорученням Pasha). Друг, що відкрив посилання, чекає кінця партії на окремому екрані; коли реваншу немає або місць не лишилось — `ui.call.gone` на головному. EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.rematchTogether.button` | Покликати друга в реванш | Invite a friend to the rematch |
| `ui.rematchTogether.copied` | Посилання скопійовано: друг зіграє з тобою в реванші | Link copied: your friend joins you in the rematch |
| `ui.rematchTogether.notInvitable` | Для друга в реванші вже немає місця | There's no seat left for a friend in the rematch |
| `ui.rematchTogether.waiting` | Партія друга ще йде. Ти зіграєш у реванші, щойно вона закінчиться | Your friend's game is still on. You'll join the rematch as soon as it ends |
| `ui.rematchTogether.clock` ✎ 23.12 | Годинник їхньої партії: {clock} з {limit} | Their game clock: {clock} of {limit} |

### 4.52 Шар «План»: орієнтири і рядки ✎ v1.4

Назви орієнтирів і рядки шару «План» (UX v2 §7.1; issue #106, рішення 1, 2). Рядок гравця складається з частин через кому, як у прикладі UX v2: «Гліб, Логіст, готівка 1 450, капітал 2 310, запас 4:10, ходить» («банк часу» прикладу = «Запас», D179). «ти» стоїть першим у «тут:» клітинки (§7). Журнал поки містить фрази live-оголошень (§4.49), нові зверху. «Моє майно» — наявний `ui.property.open`. EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.plan.actions` | Дії | Actions |
| `ui.plan.state` | Стан партії | Game status |
| `ui.plan.players` | Гравці | Players |
| `ui.plan.field` | Поле | Board |
| `ui.plan.journal` | Журнал | Log |
| `ui.plan.journalEmpty` | Подій ще не було | Nothing has happened yet |
| `ui.plan.round` | Раунд {round} | Round {round} |
| `ui.plan.global` | Подія: {title} | Event: {title} |
| `ui.plan.cash` | готівка {amount} | cash {amount} |
| `ui.plan.capital` | капітал {amount} | net worth {amount} |
| `ui.plan.zapas` | запас {time} | spare time {time} |
| `ui.plan.turn` | ходить | their turn |
| `ui.plan.out` | вибув | out |
| `ui.plan.you` | ти | you |

### 4.53 Клавіатура: ключі ✎ v1.4

Перемикач односимвольних клавіш у Налаштуваннях (UX v2 §7.3; issue #106, рішення 5; WCAG 2.1.4). B і T — назви клавіш, а не літери розкладки. EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.shortcuts` | Клавіші B («Будувати») і T («Обмін») | Keys B (Build) and T (Trade) |
| `ui.settings.screenReader` | Я користуюсь скрінрідером | I use a screen reader |
| `ui.a11y.slow` | Таймери ×2 | Timers ×2 |

`ui.settings.screenReader` — перемикач у Налаштуваннях (issue #106, рішення 6 і 7): гравець отримує особисті таймери ×2 (D209, D224). `ui.a11y.slow` — значок біля такого гравця, видно всім. Чернетка, прийнято за дорученням Pasha (18.12).

### 4.54 Запросити друга і вхідні: ключі ✎ v1.4

«Запросити» в рядку друга і банер вхідних запрошень у хабі (issue #110, рішення 7; UX v2 §4.1). «Запросити» створює кімнату очікування з налаштуваннями за замовчуванням, якщо гравець ще не в ній. Друг у партії не має кнопки. `ui.friends.err.notFriends` не каже причини (блок читається так само, рішення 5). Інвайтер 13–17 років — без ніка (D191). EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.invite` | Запросити | Invite |
| `ui.friends.invited` | Запрошення надіслано | Invite sent |
| `ui.friends.invitedTo` | Запрошення надіслано: {nick} | Invite sent: {nick} |
| `ui.friends.err.inMatch` | Друг зараз у партії | Your friend is in a game right now |
| `ui.friends.err.notFriends` | Запросити не вийшло | Couldn't send the invite |
| `ui.inbox.invite` | {nick} кличе в кімнату | {nick} invites you to a room |
| `ui.inbox.inviteNoNick` | Тебе кличуть у кімнату | You're invited to a room |
| `ui.inbox.join` | Приєднатися | Join |
| `ui.inbox.later` | Не зараз | Not now |
| `ui.inbox.gone` | Запрошення вже не діє | This invite has expired |

### 4.55 Сповіщення: налаштування і push ✎ v1.4

Група «Сповіщення» в Налаштуваннях (UX v2 §4.4; issue #120, рішення 8) і тексти push, які service worker показує під заголовком «Rollisle» мовою застосунку на цьому пристрої (issue #120, примітка «Payload carries no text»). Push буває лише трьох видів: запрошення друга в кімнату, реванш від друга, тижневий підсумок ліги (D77). На iPhone поза встановленим застосунком на місці кнопки стоять кроки `ui.push.ask.install*` з §4.56, у застосунку для Android рядок §4.250, для Mac і Windows §4.310. Нік 13–17 років не приходить, тоді рядок «…NoNick» (D191). EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.push` | Сповіщення | Notifications |
| `ui.settings.push.enable` | Увімкнути сповіщення | Turn on notifications |
| `ui.settings.push.yourTurn` | Твій хід | Your turn |
| `ui.settings.push.friends` | Друг кличе грати | A friend invites you to play |
| `ui.settings.push.weekly` | Тижневий підсумок ліги | Weekly league summary |
| `ui.settings.push.off` | Вимкнути все | Turn all off |
| `ui.settings.push.blocked` | Сповіщення заборонені в браузері. Дозволь їх у налаштуваннях сайту | Notifications are blocked in the browser. Allow them in the site settings |
| `ui.settings.push.failed` | Не вдалося увімкнути. Спробуй ще раз | Couldn't turn them on. Try again |
| `ui.push.friendInvite` | {nick} кличе грати | {nick} invites you to play |
| `ui.push.friendInviteNoNick` | Друг кличе грати | A friend invites you to play |
| `ui.push.rematch` | {nick} кличе в реванш | {nick} invites you to a rematch |
| `ui.push.rematchNoNick` | Друг кличе в реванш | A friend invites you to a rematch |
| `ui.push.weekly` | Тижневий підсумок ліги готовий | Your weekly league summary is ready |

### 4.56 Дозвіл на push після гри з другом ✎ v1.4

Власна картка на підсумках першої завершеної партії з другом (UX v2 §4.1; issue #120, рішення 3): системний запит браузера — лише після «Так». Картка буває один раз; після «Не зараз» увімкнути можна лише в Налаштуваннях. Гравцям 13–17 картка сама не показується (рішення 7). На iPhone у Safari без встановленого застосунку замість «Так» — інструкція в 2 кроки (D168); назви кнопок — як у Safari. EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.push.ask.title` | Сказати, коли друг кличе грати? | Tell you when a friend invites you to play? |
| `ui.push.ask.yes` | Так | Yes |
| `ui.push.ask.later` | Не зараз | Not now |
| `ui.push.ask.done` | Сповіщення увімкнено. Змінити можна в Налаштуваннях | Notifications are on. You can change them in Settings |
| `ui.push.ask.install` | Щоб сповіщення приходили на iPhone, додай Rollisle на початковий екран | To get notifications on iPhone, add Rollisle to your Home Screen |
| `ui.push.ask.installGuest` | Щоб сповіщення приходили на iPhone, додай Rollisle на початковий екран. Але спершу прив'яжи вхід у Профілі: застосунок з початкового екрана може почати з нового гравця, а вхід поверне твій рівень і друзів | To get notifications on iPhone, add Rollisle to your Home Screen. But first link a sign-in in Profile: the Home Screen app may start as a new player, and signing in brings back your level and friends |
| `ui.push.ask.step1` | 1. Натисни «Поширити» в Safari. Якщо кнопки не видно, спершу натисни «•••» біля адреси | 1. Tap Share in Safari. If you can’t see it, first tap ••• next to the address |
| `ui.push.ask.step2` | 2. Обери «На початковий екран» | 2. Choose Add to Home Screen |
| `ui.push.ask.ok` | Зрозуміло | Got it |

### 4.350 Гра на екрані телефона чи комп'ютера ✎ v1.12

Картка на хабі після першої дограної партії й рядок у Налаштуваннях (spec §25 З800, D1040, 28.12). `text` і `add` там, де браузер сам уміє встановлювати (Android, комп'ютер); `textSteps`, `how`, `stepsTitle` і `guest` у Safari на iPhone та iPad, самі кроки спільні з §4.56 (`ui.push.ask.step1`, `step2`). `guest` бачить лише гість. «Не зараз» і «Зрозуміло» ті самі, що в картці сповіщень. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.install.title` | Додати Rollisle на екран? | Add Rollisle to your screen? |
| `ui.install.text` | Гра відкриватиметься з іконки, як застосунок. Магазин не потрібен | The game will open from its icon, like an app. No app store needed |
| `ui.install.textSteps` | Відкривай гру з іконки, як застосунок, і отримуй сповіщення | Open the game from its icon, like an app, and get notifications |
| `ui.install.add` | Додати | Add |
| `ui.install.how` | Як додати | See how |
| `ui.install.stepsTitle` | Як додати гру на екран | How to add the game to your screen |
| `ui.install.guest` | Спершу прив'яжи вхід у Профілі: гра з екрана може почати з нового гравця, а вхід поверне твій рівень і друзів | Link a sign-in in Profile first: the game on your screen may start as a new player, and the sign-in brings back your level and friends |
| `ui.install.settings` | Додати Rollisle на екран | Add Rollisle to your screen |

### 4.57 Кімната очікування: «в оплаті» ✎ v1.4

Учасник кімнати, що платить на web, позначений «в оплаті»; старт хоста чекає до 2 хвилин, потім партія починається без того, хто ще платить (D208; issue #237, spec 129 рішення 7). Без таймерів і зворотного відліку (UX v2 §5, правила). EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.paying` | в оплаті | paying |
| `ui.room.payingHold` | Старт чекає, поки триває оплата. Не довше 2 хвилин | The start waits while someone pays. No longer than 2 minutes |
| `ui.room.payingReleased` | Партія почалася без тебе: оплата тривала довше 2 хвилин | The game started without you: the payment took longer than 2 minutes |

### 4.58 «Скіни»: вкладки і стани предмета ✎ v1.4

Екран «Скіни» з хабу (UX v2 §4.2): вкладки «Поле | Фішки | Кубики» і кнопка стану внизу рядка предмета; рядки «Обрати», «Обрано», «Рівень N», «За досягнення» — наявні `ui.appearance.*`. «Купити · ціна» лише з увімкненим магазином (D71); ціна з податками від merchant of record, для скрінрідера повністю (`ui.skins.buyA11y`). Без магазину — «Хочу цей скін», після тапу «Ти вже хочеш» і тост (UX v2 §5). Поле для своїх кімнат обирають тут (UX v2 §4.2): «Обрати», обране позначене «Для твоїх кімнат» з галочкою, і його бачать усі в кімнатах, де гравець хост. «Обрати» є лише в поля, яке клієнт уміє намалювати; решта відкритих полів має «Відкрито». Поле, якого в гравця нема і яке клієнт уміє намалювати, має ще «Спробувати з ботами» (D76, D208): одна соло-партія з ботами на цьому полі, 3 рази на скін на добу; після третьої — тост `ui.skins.tryLimit`. EN — чернетка цього розділу. ✎ v1.12: гравцеві 13–17, якому покупку закрито (D191, spec 129 рішення 8), предмет на продаж показує `ui.skins.cantBuy` замість «Купити» і без ціни: без віку й без «пізніше», бо відповідь юриста (#123) ще може дозволити покупку зі згодою батьків, і число підказувало б, як відповісти на питання про вік (D320); сценарії р2, група 5 M4, прийнято за дорученням.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.skins.title` | Скіни | Skins |
| `ui.skins.tab.skin` | Поле | Board |
| `ui.skins.tab.pawnSet` | Фішки | Pawns |
| `ui.skins.tab.diceMaterial` | Кубики | Dice |
| `ui.skins.unlocked` | Відкрито | Unlocked |
| `ui.skins.owned` | Уже твоє | Already yours |
| `ui.skins.forRooms` | Для твоїх кімнат | For your rooms |
| `ui.skins.cantBuy` ✎ v1.12 | Цей предмет не можна купити в твоєму акаунті | This item can't be bought on your account |
| `ui.skins.buy` | Купити · {price} | Buy · {price} |
| `ui.skins.buyA11y` | Купити {name}, {price} | Buy {name}, {price} |
| `ui.skins.want` | Хочу цей скін | I want this skin |
| `ui.skins.wanted` | Ти вже хочеш | You've asked for it |
| `ui.skins.wantToast` | Дякуємо! Скажемо, коли з'явиться | Thanks! We'll tell you when it's out |
| `ui.skins.try` | Спробувати з ботами | Try with bots |
| `ui.skins.tryLimit` | Спроби цього поля на сьогодні скінчились | No more tries of this board today |

### 4.59 Покупка на web: підтвердження, очікування, результат ✎ v1.4 🔵

Флоу UX v2 §5, кроки 3, 5, 6 і таблиця станів (issue #237, spec 129 рішення 6). Картка підтвердження — наша, до сторінки оплати: назва, ціна з податками, `ui.shop.everywhere`; прапорець відмови від 14 днів — покупцям з ЄС і UK, а також коли країна невідома (D77, D208); «Оплатити» активна лише після прапорця; «Оплатити» і «Скасувати» однакового розміру. Після повернення зі сторінки оплати — очікування (спінер після 300 мс), понад 30 с — `ui.shop.slow`. Скасування оплати повертає на картку предмета без повідомлення. Жодних таймерів і лічильників. Тексти прапорця і відмови — до читання юристом (#123). EN — чернетка цього розділу.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.shop.everywhere` | Предмет працює всюди, де ти входиш в акаунт | The item works wherever you sign in to your account |
| `ui.shop.waiver` | Хочу отримати предмет одразу і розумію, що втрачаю право відмови 14 днів | I want the item right away and understand that I lose my 14-day right to cancel |
| `ui.shop.pay` | Оплатити | Pay |
| `ui.shop.cancel` | Скасувати | Cancel |
| `ui.shop.needsAccount` | Покупки зберігаються в акаунті | Purchases are kept in your account |
| `ui.shop.waiting` | Чекаємо підтвердження оплати | Waiting for the payment to be confirmed |
| `ui.shop.failed` | Оплата не пройшла. Гроші не списано | The payment didn't go through. You weren't charged |
| `ui.shop.retry` | Спробувати ще | Try again |
| `ui.shop.slow` | Оплата ще обробляється. Предмет з'явиться сам, можна грати далі | The payment is still processing. The item will appear by itself, you can keep playing |
| `ui.shop.slowOk` | Зрозуміло | Got it |
| `ui.shop.success` | Скін твій | The skin is yours |
| `ui.shop.chooseNow` | Обрати зараз | Choose now |

### 4.60 Прив'язка входу поштою ✎ v1.4 🔵

UX v2 §4.3 «Прив'язка входу» і §5 крок 2 (issue #109 рішення 2, D131: код, не посилання). Гість вводить пошту, отримує 6-значний код і вводить його; після цього той самий гравець має акаунт (`ui.account.linked`). Якщо за адресою вже є акаунт — `ui.account.exists` з «Продовжити» і «Скасувати» (D165). У покупці шторка стоїть на місці картки підтвердження і після входу повертає на неї. Кнопки Google, Apple, Discord (`withProvider`, назва провайдера не перекладається) з'являються, коли сервер їх увімкне (#209): провайдер відкривається у вікні, після повернення той самий результат, що й з поштою; `noAccount`, `otherAccount`, `providerFailed`, `methods`, `methodLinked`, `orEmail` — чернетка 🔵 за дорученням Pasha (18.12). `exists`, `linked`, `guest`, `guestBanner` і `link` — з UX v2 (§3, §4.3), банер гостя — не частіше разу на 3 дні. «Видалити акаунт» (UX v2 §4.3, spec §16а): наслідки, прапорець, «Видалити назавжди» (`deleteAgree`, `deleteForever`, `deleteScheduled` — з UX v2); гість — одразу (`deleteAgreeGuest`), акаунт — через 7 днів, після цього пристрій починає з онбордингу. «Вийти» — лише для акаунта. Вхід протягом 7 днів показує на хабі дату видалення, «Скасувати видалення» (`cancelDeletion`, з UX v2) і «Вийти». На новому пристрої «Вже маєш акаунт? Увійти» (`onb.nick.login`, 4.1) веде на ті самі кроки пошти й коду, і вхід забирає щойно створеного гостя (D165); решта — чернетка цього розділу, EN теж. Лист з кодом (`email.code.*`, сервер, #209): обидві мови в одному листі, українська перша, лише текст без посилань і трекінгу (D131); чернетка 🔵 за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.account.email` | Пошта | Email |
| `ui.account.sendCode` | Надіслати код | Send code |
| `ui.account.codeSent` | Код надіслано на {email} | We sent a code to {email} |
| `ui.account.code` | Код з листа | Code from the email |
| `ui.account.confirm` | Підтвердити | Confirm |
| `ui.account.otherEmail` | Інша адреса | Use another address |
| `ui.account.badCode` | Код не підходить. Перевір лист і спробуй ще | That code doesn't match. Check the email and try again |
| `ui.account.tooMany` | Забагато спроб. Спробуй за годину | Too many tries. Try again in an hour |
| `ui.account.unavailable` | Вхід поштою поки недоступний | Email sign-in isn't available yet |
| `ui.account.exists` | Цей вхід уже має акаунт. Твій прогрес гостя додамо в нього | This login already has an account. We'll add your guest progress to it |
| `ui.account.continue` | Продовжити | Continue |
| `ui.account.inMatch` | Спершу заверши партію, потім входь | Finish your match first, then sign in |
| `ui.account.linked` | Вхід прив'язано | Login linked |
| `ui.account.linkedTo` ✎ v1.12 | Пошта: {email} | Email: {email} |
| `ui.account.linkWhy` ✎ v1.12 | Надішлемо на пошту код із 6 цифр. З цією поштою увійдеш на іншому пристрої з тим самим прогресом | We'll send a 6-digit code to your email. With this email you can sign in on another device and keep your progress |
| `ui.account.title` | Акаунт | Account |
| `ui.account.guest` | Ти граєш як гість. Прив'яжи вхід, щоб не втратити прогрес | You're playing as a guest. Save your progress so you don't lose it |
| `ui.account.link` | Зберегти прогрес ✎ v1.9 | Save progress |
| `ui.account.guestBanner` | Ти гість · Зберегти прогрес | You're a guest · Save progress |
| `ui.account.signInTitle` | Вхід в акаунт | Sign in to your account |
| `ui.account.signOut` | Вийти | Sign out |
| `ui.account.delete` | Видалити акаунт | Delete account |
| `ui.account.deleteLose` | Зникнуть прогрес, друзі, історія партій і куплені предмети | Your progress, friends, match history and purchased items will be gone |
| `ui.account.deleteKeep` | Підсумки партій лишаться, але без імені | Match results stay, without your name |
| `ui.account.deleteAgree` | Я розумію, що через 7 днів це не скасувати | I understand this can't be undone after 7 days |
| `ui.account.deleteAgreeGuest` | Я розумію, що це не скасувати | I understand this can't be undone |
| `ui.account.deleteForever` | Видалити назавжди | Delete forever |
| `ui.account.deleteScheduled` | Акаунт буде видалено {date} | Your account will be deleted on {date} |
| `ui.account.deleteReauth` | Щоб видалити акаунт, підтверди вхід кодом з пошти | To delete your account, confirm with a code from your email |
| `ui.account.deleteInMatch` | Спершу вийди з кімнати чи партії | Leave your room or match first |
| `ui.account.ok` | Зрозуміло | Got it |
| `ui.account.cancelDeletion` | Скасувати видалення | Cancel deletion |
| `ui.account.withProvider` | Увійти через {provider} | Continue with {provider} |
| `ui.account.orEmail` | Або поштою | Or with email |
| `ui.account.methods` | Способи входу | Sign-in methods |
| `ui.account.methodLinked` | Прив'язано | Linked |
| `ui.account.noAccount` | З цим входом ще немає акаунта. Прив'яжи його до гостя в профілі | There's no account with this login yet. Link it to your guest in your profile |
| `ui.account.otherAccount` | Цей вхід уже належить іншому акаунту | This login already belongs to another account |
| `ui.account.providerFailed` | Не вдалося увійти. Спробуй ще раз | Couldn't sign in. Try again |
| `email.code.subject` | Rollisle: {code} | Rollisle: {code} |
| `email.code.body` | Твій код для входу в Rollisle: {code}. Він діє {minutes} хв. Якщо це не ти, просто проігноруй цей лист. | Your Rollisle sign-in code: {code}. It works for {minutes} min. If this wasn’t you, just ignore this email. |

### 4.61 Журнал партії: ключі ✎ v1.5

Рядки вкладки «Журнал» у шторці (spec §14 «Кожна подія дублюється текстом у журналі»; UX v2 §7.1 п. 6, §8 рядок 11) для подій, які не озвучує «План» і не показує тост; озвучені рядки й тости теж ідуть у журнал. Нік не відмінюємо, двокрапка як у UX v2 §7.2. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.log.bought` | Купівля → {nick}: {cell}, {amount} | Purchase → {nick}: {cell}, {amount} |
| `ui.log.boughtBySubstitute` ✎ 23.12 | Купівля → {nick} (бот-підміна): {cell}, {amount} | Purchase → {nick} (bot stand-in): {cell}, {amount} |
| `ui.log.built` | {nick}: {cell}, рівень {level} | {nick}: {cell}, level {level} |
| `ui.log.sold` | {nick}: {cell}, продано рівень, лишилось {level} | {nick}: {cell}, level {level} sold |
| `ui.log.mortgaged` | Застава → {nick}: {cell} | Mortgage → {nick}: {cell} |
| `ui.log.redeemed` | Викуп → {nick}: {cell} | Redeem → {nick}: {cell} |
| `ui.log.trade` | Обмін: {a} і {b} | Trade: {a} and {b} |
| `ui.log.tradeGot` (✎ v9) | {nick} отримує {what} | {nick} gets {what} |
| `ui.log.tradeCash` (✎ v9) | Доплата в обміні: {from} → {to}, {amount} | Trade payment: {from} → {to}, {amount} |
| `ui.log.skipped` | Пропуск ходу: {nick} | Turn skipped: {nick} |
| `ui.log.bankrupt` | Банкрутство: {nick} | Bankrupt: {nick} |
| `ui.log.surrendered` | Здача: {nick} | Surrendered: {nick} |

### 4.62 Зум поля на desktop: ключі ✎ v1.5

Три кнопки в правому нижньому куті поля на desktop (#103 рішення 4; UX v2 §2 «Фокус і введення»: альтернатива щипку, підписи видно). На кнопках видно «+», «−» і «Центрувати»; перші два ключі — їхні доступні імена. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.zoom.in` | Наблизити | Zoom in |
| `ui.zoom.out` | Віддалити | Zoom out |
| `ui.zoom.centre` | Центрувати | Centre |

### 4.62а Підписи на полі ✎ v1.6

Перемикач щільності підписів острова біля кнопок камери (план фіксів острова I-L2, аудит острова №1 C1). «Ціни»: назва клітинки з числом (ціна вільної, рента чужої; на своїй числа нема), а на телефоні в огляді, де назви не вміщаються, лише число. «Назви»: лише назви. «Чисто»: без підписів. Перший ключ — доступне ім'я групи. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.board.labels` | Підписи на полі | Board labels |
| `ui.board.labels.prices` | Ціни | Prices |
| `ui.board.labels.names` | Назви | Names |
| `ui.board.labels.clean` | Чисто | Clean |

### 4.63 Нагадування про перерву (13–17) ✎ v1.5

Spec 121 рішення 7 (D191): лише для гравця 13–17. Після 90 хв безперервної гри (екрани партії; перерва від 15 хв обнуляє лік; час у хабі не рахується) тост у партії, а на найближчих підсумках картка з кнопкою. Раз на кожні 90 хв. Текст картки — з spec 121; EN і тост тим самим рядком, чернетка, прийнято за дорученням Pasha (20.12); юрист переглядає в #123. 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.break.text` | Ти граєш уже 1,5 години. Час на перерву? | You've been playing for 1.5 hours. Time for a break? |
| `ui.break.ok` | Зрозуміло | Got it |

### 4.64 «Для лівої руки»: ключ ✎ v1.5

Перемикач у Налаштуваннях (#104 рішення 2, D30): у горизонтальному положенні телефона панель і головна кнопка переходять ліворуч; #107 вмикає тим самим перемикачем дзеркальну розкладку і для вертикального. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.leftHand` | Для лівої руки | Left-handed layout |

### 4.65 Згода на аналітику (C24) ✎ v1.5

Spec 100 рішення 4–5 (D244, розділ 10): після онбордингу на хабі картка згоди з двома рівними кнопками, без темних патернів; поки гравець не відповів, події чекають лише на пристрої (≤200, ≤24 год). «Погодитися» надсилає їх, «Не зараз» стирає. Картки немає, поки на хабі розвилка «Як граємо?» (#95), тож перша гра її не перебиває. Змінити рішення — у Налаштуваннях, група «Приватність». Чернетка, прийнято за дорученням Pasha (20.12); тексти екрана згоди переглядає юрист (крок 8, #123). 🔵 ✎ 27.12 (З260): картка чесно каже, що загальні числа (партії, тривалість, перша партія, повернення) рахуються завжди з власних таблиць гри (З72, З149), а згода впливає на події аналітики; «Не зараз» більше не питають.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.consent.title` | Допоможеш зробити гру кращою? | Help us make the game better? |
| `ui.consent.text` | Загальні числа гри ми рахуємо завжди: скільки партій зіграно й дограно, скільки вони тривають, чи повертаються гравці. Це лише числа за днями, без ніків та ідентифікаторів. Зі згодою рахуємо ще, як минають партії: які кнопки й екрани відкривають, які підказки допомагають. Без ніку, пошти, віку й IP. Удруге не спитаємо, а змінити рішення можна будь-коли в Налаштуваннях. | We always count overall game numbers: how many matches are played and finished, how long they take, whether players come back. These are only daily totals, with no nicks or IDs. With your consent we also count how matches go: which buttons and screens are opened, which hints help. No nick, email, age or IP. We won't ask again, and you can change your mind any time in Settings. |
| `ui.consent.agree` | Погодитися | Agree |
| `ui.consent.later` | Не зараз | Not now |
| `ui.settings.privacy` | Приватність | Privacy |
| `ui.settings.analytics` | Надсилати статистику гри | Send game statistics |

### 4.66 «Розмір тексту» ✎ v1.5

Повзунок у Налаштуваннях (#107 рішення 1, UX v2 §4.4): 100–200 % з кроком 10 %, кнопки «−» і «+» по боках; скрінрідер читає «Розмір тексту, 150%». Кнопки звуться як у кроковому полі кімнати («Місця −»): «Розмір тексту −», «Розмір тексту +». Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.textScale` | Розмір тексту | Text size |

### 4.67 Меню партії ☰ ✎ v1.6

Кнопка ☰ у HUD партії відкриває меню з налаштуваннями, правилами, «Здатися» і «Вийти» (план редизайну, рішення 6). Пункти меню беруть наявні ключі `ui.settings.*`, `ui.settings.howToPlay`, `ui.match.surrender`, `ui.match.leave`; тут лише назва, закриття і заголовки груп, спільні з екраном Налаштувань. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.menu.open` | Меню | Menu |
| `ui.menu.close` | Закрити меню | Close menu |
| `ui.common.close` | Закрити | Close |
| `ui.settings.section.game` | Гра | Game |
| `ui.settings.section.a11y` | Доступність | Accessibility |

### 4.68 HUD і капсули гравців ✎ v1.6

HUD зверху (рішення 4–5): місце в заліку, раунд (`ui.plan.round`), годинник (`ui.match.clock`), мітка «Ти», стани гравця. Місце пишемо порядковим числівником середнього роду («2-ге місце»), щоб не було роду гравця і щоб «−180» читалося як відставання від лідера; лідер бачить «1-ше місце» без суми. Нові компоненти беруть `ui.hud.place` і `ui.hud.first` замість `ui.sheet.place` і `ui.sheet.leader`; старі ключі прибирає етап 6. Нік і `{role.name}` у називному. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hud.you` | Ти | You |
| `ui.hud.place` (✎ v9) | {place, plural, =1 {#-ше} =2 {#-ге} =3 {#-тє} =7 {#-ме} =8 {#-ме} other {#-те}} · лідер +{amount} | {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} · leader +{amount} |
| `ui.hud.first` | 1-ше місце | 1st place |
| `ui.hud.placeA11y` | Місце {place} з {players}, до лідера {amount} | Place {place} of {players}, {amount} behind the leader |
| `ui.hud.yourTurn` | Твій хід | Your turn |
| `ui.hud.thinking` | думає… | thinking… |
| `ui.hud.thinkingZapas` (сценарний аудит r2 гр. 2 H-1, 23.12, за дорученням Pasha: людина думає довше за хід і йде її «Запас»; видно на чипі й на телефоні) | думає · {time} | thinking · {time} |
| `ui.hud.offline` | без зв'язку | offline |
| `ui.hud.left` (сценарний аудит r2 гр. 2 H-2, 23.12, за дорученням Pasha: на чипі того, хто натиснув «Вийти», замість «без зв'язку»; для того, хто здався чи збанкрутував, позначки нема) 🔵 | вихід з гри | left |
| `ui.hud.leftToast` (сценарний аудит r2 гр. 2 H-2, 23.12, за дорученням Pasha: тост і рядок журналу іншим, коли гравець натиснув «Вийти» (D243): його місце одразу грає бот, на нього не чекають, spec §25 З150) 🔵 | {nick}: вихід з гри, грає бот | {nick} left: a bot plays on |
| `ui.hud.botPlays` (сценарний аудит r1 гр. 3 M2, 23.12, за дорученням Pasha) | грає бот | bot plays |
| `ui.hud.chipA11y` | {nick}: {role.name}, готівка {amount} | {nick}: {role.name}, cash {amount} |
| `ui.hud.chipYouA11y` | Ти: {role.name}, готівка {amount} | You: {role.name}, cash {amount} |

### 4.69 Док і слот картки ✎ v1.6

Док унизу (рішення 2–3): головна кнопка бере наявні `ui.turn.*`, слоти — `ui.build.open`, `ui.trade.open`, `ui.plan.journal`, `ui.react.open` і нове «Майно» (коротше за «Моє майно», підпис під іконкою ≤ 11 символів). Слот картки показує чергу «1 з 3»; кнопка називає картку, що чекає: «Далі: {card}», де `{card}` — заголовок картки (раунд 3 u2 L12, 21.12, рішення ліда за дорученням Pasha). На desktop біля дій видно клавішу. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.dock.label` | Дії ходу | Turn actions |
| `ui.dock.property` | Майно | Properties |
| `ui.dock.badgeA11y` | {label}: {n, plural, one {# нове} few {# нові} many {# нових} other {# нового}} | {label}: {n} new |
| `ui.dock.keyHint` | Клавіша {key} | Key {key} |
| `ui.key.space` | Пробіл | Space |
| `ui.cardQueue.pos` (✎ v1.12, З422: «Картка» лишилась лише в `ui.cardQueue.a11y`) | {n} / {total} | {n} / {total} |
| `ui.cardQueue.a11y` | Картка {n} з {total} | Card {n} of {total} |
| `ui.cardQueue.next` | Далі в черзі | Next in queue |
| `ui.cardQueue.nextNamed` (✎ v9) | Наступна картка: {card} | Next card: {card} |
| `ui.toasts.label` | Події партії | Match news |

### 4.70 Картки рішень v2: купівля, аукціон, обмін ✎ v1.6

Нові рядки карток (план, екрани «Купівля», «Аукціон», «Обмін»): залишок після купівлі, прогрес групи, стани учасників аукціону, швидкі кроки ставки, заголовок обміну з ніком після двокрапки, без відмінювання. Чернетка, прийнято за дорученням Pasha (20.12). `ui.buy.status` / `ui.buy.statusInfra` (21.12, S3): рядок біля великої ціни, без повтору ціни, яку вже видно монетою. `ui.auction.stamp` (21.12, G7): штамп на закритому аукціоні перед тим, як картка зникне. Раунд 2 u4 M2 (21.12): «рівень {level}» читали як рівень, а не ціну рівня, тепер «рівень за {level}»; над плитками ренти видимий підпис `ui.buy.rents`.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.buy.after` | Лишиться {amount} | {amount} left after buying |
| `ui.buy.groupAfter` | {group.name}: після купівлі {n} з {total} | {group.name}: {n} of {total} after buying |
| `ui.buy.status` (✎ v9) | Вільний · рівень коштує {level} | Unowned · {level} per level |
| `ui.buy.statusInfra` (✎ v9) | Вільний | Unowned |
| `ui.auction.bidBy` | Ставка: {nick} | Bid: {nick} |
| `ui.auction.state.in` | у грі | still in |
| `ui.auction.state.leader` | лідер | leading |
| `ui.auction.state.passed` | пас | passed |
| `ui.auction.stepTotal` | = {amount} | = {amount} |
| `ui.auction.stepA11y` | Підняти ставку до {amount} | Raise the bid to {amount} |
| `ui.auction.stamp` | Продано | Sold |
| `ui.trade.title` | Обмін: {nick} | Trade: {nick} |
| `ui.trade.with` | З ким | With |
| `ui.trade.fair` | Чесно | Fair |
| `ui.trade.cash` | Гроші | Cash |
| `ui.trade.cashLess` | Менше грошей | Less cash |
| `ui.trade.cashMore` | Більше грошей | More cash |
| `ui.build.needGroup` | Збери повну групу, щоб будувати | Complete a set to build |

### 4.71 Шторка «Моє майно» ✎ v1.6

Шторка поверх сцени з об'єктами групами (план, артборд «Шторка „Моє майно“»): підсумок у шапці, рядок об'єкта з групою і рентою. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.sheet.summary` | {n, plural, one {# об'єкт} few {# об'єкти} many {# об'єктів} other {# об'єкта}} · {amount} | {n, plural, one {# property} other {# properties}} · {amount} |
| `ui.sheet.groupLine` | {group.name}: {n} з {total} · рента {amount} | {group.name}: {n} of {total} · rent {amount} |
| `ui.sheet.mine` | Моє | Mine |

### 4.72 Підсумки з переможцем ✎ v1.6

Екран підсумків (C6, артборд «Підсумки»): п'єдестал, місце великим, відставання від лідера, розклад капіталу (`ui.results.cash`, `ui.results.holdings`, `ui.results.levels`), досвід і ціль тижня, «Реванш» (`ui.results.rematch`). Місце без роду гравця, як у HUD; `ui.results.placeTitle` і `ui.results.other` заміняють у новому екрані `ui.results.place` і `ui.results.leader`, старі прибирає етап 6. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.results.title` | Підсумки | Results |
| `ui.results.finished` | Партію завершено · {clock} | Match over · {clock} |
| `ui.results.placeTitle` | {place, plural, =1 {#-ше} =2 {#-ге} =3 {#-тє} =7 {#-ме} =8 {#-ме} other {#-те}} місце | {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place |
| `ui.results.won` | Перемога | Victory |
| `ui.results.gap` | До лідера бракувало {amount} | {amount} short of the leader |
| `ui.results.yourCapital` | Твій капітал | Your net worth ✎ v1.11 |
| `ui.results.other` | {place, plural, =1 {#-ше} =2 {#-ге} =3 {#-тє} =7 {#-ме} =8 {#-ме} other {#-те}} місце: {nick} · {amount} | {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place: {nick} · {amount} |
| `ui.results.xp` | +{n} XP | +{n} XP |
| `ui.results.xpBotsDay` ✎ v1.12 (§4.149) | Партія з ботами з 4-ї за день дає XP ×0,6 | From the 4th bots-only game of the day, XP is ×0.6 |
| `ui.results.xpShort` | Повний XP дає партія від 40 хвилин | Full XP comes from matches of 40 minutes or more |
| `ui.results.xpZero.byBot` | XP не нараховано: понад половину твоїх ходів зіграв бот | No XP: a bot played over half of your turns |
| `ui.results.goal` | Ціль тижня: {goal} | Weekly goal: {goal} |

### 4.73 Хаб, панель вкладок і профіль ✎ v1.6

Хаб-сцена з «Грати» і нижньою панеллю вкладок (рішення 7; на desktop ліва рейка, рішення 9). Відхилення від UX v2 §3 фіксує перший PR лінії S1. Статуси друзів беруть наявні `ui.friends.status.*`, рівень ботів `ui.settings.botLevel.*`, обіцянку тривалості `ui.tempo.*`. Вкладки панелі беруть назви екранів: `ui.hub.play`, `ui.friends.title`, `ui.league.tab.league`, `ui.skins.title`, `ui.profile.title`, на desktop ще `ui.settings.title`. Місце в лізі друзів пишемо «місце {place}», бо гравців може бути понад 20. Чернетка, прийнято за дорученням Pasha (20.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.nav.label` | Розділи | Sections |
| `ui.hub.play` | Грати | Play |
| `ui.hub.enterCodeDesc` | Кімната друга | A friend's room |
| `ui.hub.friendsOnline` | Друзі в мережі | Friends online |
| `ui.common.all` | Усі | All |
| `ui.hub.clock` | Годинник партії | Match clock |
| `ui.hub.notimersDesc` | Твої рішення без відліку | No countdown on your decisions |
| `ui.hub.league` | Ліга друзів: місце {place} | Friends' league: place {place} |
| `ui.hub.leagueGap` | До {place}-го місця: {n, plural, one {# очко} few {# очки} many {# очок} other {# очка}} | {n, plural, one {# point} other {# points}} to {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place |
| `ui.goals.left` | ще {d} д {h} год | {d} d {h} h left |
| `ui.profile.level` | Рів. {n} | Lv {n} |
| `ui.profile.xp` | {xp} / {next} XP до рівня {level} | {xp} / {next} XP to level {level} |
| `ui.profile.history.title` | Останні партії | Recent matches |
| `ui.profile.history.bots` | з ботами | with bots |
| `ui.profile.history.people` | людей: {n} | players: {n} |
| `ui.profile.history.xpZeroBot` (✎ v1.12, З423: «+0 XP» з причиною, коли понад половину ходів зіграв бот) | +0 XP: здебільшого грав бот | +0 XP: a bot played most turns |
| `ui.profile.titleLine` | Титул: {title} | Title: {title} |
| `ui.skins.new` | Нове | New |

### 4.34 Старий браузер і збій екрана ✎ v1.4

Чернетка 🔵 за дорученням Pasha (17.12): банер — #128 рішення 3; екран збою — #128 рішення 1 (рядок «Збої клієнта» рахує перехоплені збої, тож гравцеві потрібен вихід замість порожньої сторінки), тексти чекають підтвердження Pasha разом з іншими 🔵. Банер показується лише нижче мінімальної версії збірки (Chrome/Edge 111, Firefox 114, Safari і iOS 16.4, Samsung Internet 22, Android 10), закривається і ніколи не заважає грі. Екран збою з'являється, коли інтерфейс впав; партія живе на сервері, тож перезавантаження повертає в неї.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.oldBrowser.text` | Цей браузер застарий: щось може не працювати. Онови його або відкрий гру в іншому. | This browser is out of date, so some things may not work. Update it or open the game in another one. |
| `ui.oldBrowser.dismiss` | Зрозуміло | Got it |
| `ui.crash.title` | Щось зламалось | Something broke |
| `ui.crash.text` | Партія на сервері ціла. Перезавантаж сторінку, щоб повернутися в неї. | Your match is safe on the server. Reload the page to get back to it. |
| `ui.crash.reload` | Перезавантажити | Reload |
| `ui.boot.slow` | Повільна мережа: гра ще завантажується | Slow network: the game is still loading |

Заставка до старту гри (аудит сумісності р3 M2, З332, 27.12): після 20 с показує `ui.boot.slow` без кнопки, а `ui.crash.title` і `ui.crash.reload` лише після 90 с або коли файл гри не завантажився. Чернетка, прийнято за дорученням Pasha.

### 4.74 Дії на полі і майно ✎ v1.7

Майно у шторці «Моє майно» й чуже майно (план редизайну S5, план острова I-A1): рядок інфраструктури бере назву замість групи, перемикач «Моє / гравці» має доступну назву, а на чужій клітинці картка пропонує обмін. Чернетка, прийнято за дорученням Pasha (21.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.sheet.infra` | Інфраструктура | Infrastructure |
| `ui.sheet.whose` | Чиє майно | Whose property |
| `ui.sheet.none` | Поки нічого | Nothing yet |
| `ui.cell.want` | Хочу це | I want this |

### 4.75 Права панель desktop ✎ v1.7

Desktop і планшет горизонтально (каркас партії M4c, макет «Desktop»): права панель має вкладки «Хід / Моє майно / Обмін», ліва колонка під гравцями — журнал з наявними `ui.plan.journal` і `ui.card.round`. «Моє майно» і «Обмін» — наявні `ui.property.open`, `ui.trade.open`. Чернетка, прийнято за дорученням Pasha (21.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.panel.tabs` | Панель ходу | Turn panel |
| `ui.panel.turn` | Хід | Turn |

### 4.76 Імена гравців у партії ✎ v1.7

Повторний аудит UI (21.12, H7): у партії гравця називаємо ніком, а не номером місця, скрізь, де стоїть `{nick}` (капсула, журнал, тости, картки, подіум). Нік без тегу `#0099` (тег лишається в картці гравця). Бот з кімнати — «Бот {n}», де `{n}` — номер місця, той самий, що на прапорці фішки. Гравець 13–17 (ніка немає, D191) і місце, яке кімната ще не назвала, — наявний `ui.react.player`. Бот-підміна лишає нік людини: місце досі її. Картка гравця (меню капсули іншого гравця, u2 L6 / u4 M5) показує, скільки в нього майна (`ui.player.holdings`), і кнопку наявного `ui.trade.open`, що відкриває порожню чернетку обміну з ним. Чернетка, прийнято за дорученням Pasha (21.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.player.bot` | Бот {n} | Bot {n} |
| `ui.player.holdings` | {n, plural, one {# об'єкт} few {# об'єкти} many {# об'єктів} other {# об'єкта}} | {n, plural, one {# property} other {# properties}} |

### 4.77 Емодзі реакцій іконками ✎ v1.7

Повторний аудит UI (21.12, u1 M7, u5 L1): системні емодзі виглядали по-різному на iOS, Android і Windows і були єдиним чужим стилем у партії. Вісім емодзі тепер малюються іконками набору гри; сервер так само шле id `em.*`. Назва — підпис кнопки для скрінрідера, підказка при наведенні і `{text}` в оголошенні `ui.react.said`. Позначка вимкнених реакцій на аватарі — іконка з наявним `ui.react.muted`. Чернетка, прийнято за дорученням Pasha (21.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `em.thumbsUp` | Клас | Thumbs up |
| `em.clap` | Оплески | Applause |
| `em.smile` | Усмішка | Smile |
| `em.wow` | Здивування | Surprised |
| `em.sweat` | Фух | Phew |
| `em.think` | Хм | Hmm |
| `em.party` | Свято | Party |
| `em.pray` | Будь ласка | Please |

### 4.78 Продаж рівня, кошик і картка клітинки ✎ v1.7

Повторний аудит UI раунд 3 (21.12, u4 M4, M8, M9, u2 M3): «Продати рівень» поза власним боргом питає ще раз на місці: перший тап перетворює кнопку на «Так, продати», поруч рядок, якою стане рента; другий тап за кілька секунд продає, інакше кнопка повертається. У боргу один тап, як і раніше (тиск часу). Рядок кошика будівництва показує, скільки коштує цей рівень у кошику і якою стане рента; обраний рівень знімається тією ж кнопкою «−». Картка вільної клітинки там, де не влазить таблиця рент (телефон, телефон боком), показує один рядок: ціна і базова рента (у зайнятої клітинки рядок «власник …, рента N» уже є). Чернетка, прийнято за дорученням Pasha (21.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.property.sellConfirm` | Так, продати · +{amount} | Yes, sell · +{amount} |
| `ui.property.sellRent` | Рента {from} → {to} | Rent {from} → {to} |
| `ui.build.row` | Рівень коштує {amount} · рента {from} → {to} | Level for {amount} · rent {from} → {to} |
| `ui.cell.priceRent` | Ціна {price} · рента {rent} | Price {price} · rent {rent} |
| `ui.cell.rentWhy` (✎ v9) | Рента зараз: {why} | Rent now: {why} |

### 4.79 Документи: умови, приватність, оператор ✎ v1.8

Юридичний аудит (22.12, приватність R2/G14, споживче право A6): гравець бачить Умови і Політику приватності в момент, коли дані вперше залишають пристрій, тобто на кроці віку першого запуску (рядок під кнопкою «Далі»), і може знайти їх будь-коли в Налаштуваннях, група «Документи», разом з ліцензіями відкритого ПЗ у збірці (`third-party-notices.txt`), тим, хто робить гру, і поштою для звернень. Картка згоди на аналітику (4.65) посилається на Політику. Самі тексти живуть на ralevio.com (EN `/terms/`, UK `/uk/terms/`), гра лише посилається на них і відкриває в новій вкладці. `{terms}` і `{privacy}` у `ui.legal.accept` замінюються посиланнями з текстами `ui.legal.acceptTerms` і `ui.legal.acceptPrivacy`. Чернетка, прийнято за дорученням Pasha (22.12); формулювання переглядає юрист (#123). 🔵

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.legal` | Документи | Legal |
| `ui.legal.terms` | Умови користування | Terms of Service |
| `ui.legal.privacy` | Політика приватності | Privacy Policy |
| `ui.legal.refund` | Повернення коштів | Refund Policy |
| `ui.legal.licenses` | Ліцензії відкритого ПЗ | Open source licences |
| `ui.legal.newTab` | (відкриється в новій вкладці) | (opens in a new tab) |
| `ui.legal.operator` | Rollisle робить Ralevio (ФОП Раранецький Павло Іванович). Пиши нам: | Rollisle is made by Ralevio, a trading name of Pavlo Raranetskyi, individual entrepreneur (FOP). Contact us: |
| `ui.legal.accept` | Продовжуючи, ти приймаєш {terms} і {privacy}. | By continuing, you accept the {terms} and the {privacy}. |
| `ui.legal.acceptTerms` | Умови користування | Terms of Service |
| `ui.legal.acceptPrivacy` | Політику приватності | Privacy Policy |
| `ui.legal.consentMore` | Детальніше в Політиці приватності | More in the Privacy Policy |

### 4.80 Чому хід чекає, підпис кільця біля чернетки ✎ v1.9

Повторний аудит UI раунд 5 (22.12, u2 L3, L7): коли кімната не завершує хід сама (D114, D266), поруч із «Завершити хід» один тихий рядок каже чому: можна будувати або викупити заставу (ті самі дві дії, на які чекає кімната). Кільце таймера біля відкритої чернетки обміну (телефон боком, телефон вертикально до 700 px) підписане одним словом: що саме воно рахує, хід чи купівлю в черзі. В інших місцях кільце стоїть на своїй картці, і підпис лише для читачів екрана. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.turn.endWhyBuild` | Можна ще будувати | You can still build |
| `ui.turn.endWhyRedeem` | Можна викупити заставу | You can redeem a mortgage |
| `ui.timer.turn` | Хід | Turn |
| `ui.timer.buy` | Купівля | Buy |

### 4.81 Повернення в партію з хабу ✎ v1.10

Аудит мережі r1 H3 (22.12): гравець закрив вкладку посеред партії (або система вивантажила її, або він відкрив гру в іншому браузері чи на іншому пристрої з тією ж сесією). На хабі зверху картка з однією кнопкою, поки місце в партії ще його: партія йде, місце не здане і не покинуте кнопкою «Вийти». Кнопка повертає на те саме місце. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hub.returnText` | Твоя партія ще триває | Your match is still on |
| `ui.hub.returnGo` | Повернутися в партію | Back to the match |

🔵 Мережевий аудит р2 N10 (23.12): так само для кімнати очікування до старту, поки кімната тримає місце того, хто закрив вкладку (10 хв), і місце не зайняте іншою вкладкою. Кнопка повертає в ту саму кімнату, господар лишається господарем. Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hub.returnWaitingText` | Твоя кімната ще чекає | Your room is still waiting |
| `ui.hub.returnWaitingGo` | Повернутися в кімнату | Back to the room |

### 4.81.1 Партія завершилась без тебе ✎ v1.11

Аудит утримання r1 H3 (23.12): гравець закрив вкладку, партія чекала 30 хв і завершилась без нього (UX v2 §4.3 «підсумок, партія завершена»). Наступного разу на хабі один раз картка: заголовок, місце (`ui.results.won` або `ui.results.placeTitle`) і XP (`ui.results.xp`), за новим рівнем ще `ui.results.levelUp`. Лише для партії, у яку грали з цього пристрою і чиїх підсумків тут не бачили, не старшої за 3 дні; партія, з якої вийшли кнопкою, XP не дає і картки не має. Чернетка, прийнято за дорученням Pasha (23.12). ✎ 27.12 (З261, аудит утримання r2 M4): картка живе до 30 днів, а коли годинник партії не дійшов порогу D243, під XP рядок `ui.hub.away.short`. ✎ v1.13 27.12 (З456, відкладений Low C09): партія, яку зупинило оновлення гри (відкат на іншу версію правил), на тому ж місці каже `ui.hub.away.cancelled` замість місця й XP, один раз і лише для партії цього пристрою. Рекомендоване, прийнято за дорученням Pasha. ✎ v1.13 27.12 (З458, відкладений Low C18): партія, яку кімната закрила, бо в ній не ходила жодна людина (не рахується, D118), так само каже `ui.hub.away.idle`; місце, з якого вийшли кнопкою, нічого не каже.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hub.away.title` | Поки тебе не було, партію завершено | Your match ended while you were away |
| `ui.hub.away.ok` | Зрозуміло | Got it |
| `ui.hub.away.short` | Партія закінчилась зарано, тому цілі й досягнення не зараховано | The match ended too early, so goals and achievements didn't count |
| `ui.hub.away.cancelled` | Гру оновили, і цю партію не вдалося продовжити. Вона не рахується | The game was updated and this match couldn't continue. It doesn't count |
| `ui.hub.away.idle` | У цій партії ніхто не ходив, тому її закрито. Вона не рахується | Nobody made a move in this match, so it was closed. It doesn't count |

### 4.81.2 Партію з ботами можна відкласти ✎ v1.11

Аудит утримання r1 M6 (23.12): у меню партії лише «Здатися» і «Вийти», і «Вийти» попереджає, що повернутись не можна. Коли в партії одна людина проти ботів, над цими кнопками рядок про паузу: закрита гра чекає 30 хв (соло-пауза), потім партія завершується за капіталом. Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.match.pauseNote` | Можна просто закрити гру: партія з ботами почекає тебе до 30 хв. | You can just close the game: a match with bots waits for you up to 30 min. |

### 4.82 Бот грав за тебе, поки тебе не було ✎ v1.10

Сценарний аудит групи 3, H1 (22.12): гравець повернувся після обриву, а бот-підміна тим часом зіграв його ходи. Одразу після повернення тост (і рядок журналу) каже, скільки ходів зіграв бот. Якщо бот не зіграв жодного ходу, нічого не показуємо. `{n}` = кількість ходів (1 і більше). Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.match.botPlayed` ✎ v1.12 (§4.147) | Поки тебе не було, бот зіграв за тебе ходів: {n}. Що він зробив, видно в журналі | While you were away, the bot played turns for you: {n}. The journal shows what it did |

### 4.83 Сесію перенесено на інший пристрій ✎ v1.10

Аудит сценаріїв r1, група 3 H4 (22.12): після «Перенести сесію» старий пристрій не знав, що сесію забрали, і показував робочий на вигляд хаб з «Немає зв'язку». Тепер, поки код діє, старий пристрій перевіряє сесію; коли код використали деінде, він починає з перших кроків і зверху пише причину. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.moved` | Сесію перенесено на інший пристрій. Тут можна почати знову. | Your session moved to another device. You can start over here. |

### 4.86 Скільки триває партія, підпис «Грати» ✎ v1.10

Аудит зрозумілості меню r1 H1, M1 (22.12): у шторці «Грати» було 40 хв, у кімнаті 20 хв і «близько 50 хв гри»; ніхто з читачів не міг сказати, скільки йде партія. Тепер один рядок `ui.tempo.normal.desc` «Гра триватиме близько N хв» скрізь, де обирають гру: у шторці (обидва блоки) і першим, великим рядком у налаштуваннях кімнати. Шторка показує той самий годинник, що поставить кімната (новачку 20 хв, D143). Темпи в описах перемикачів більше не обіцяють своїх хвилин: обіцянка одна, для того, що ввімкнено зараз (D254). «Навчальний темп», увімкнений сам, показано одним перемикачем з причиною, без другої смужки з «Вимкнути». «Ліміт партії» → «Годинник партії», «Крок ходу» → «Час на хід» (підпис резерву лишається «Запас»: резерв, бо «Запас» = резерв + банк часу). Підпис великої «Грати» сталий, бо кнопка завжди відкриває обидва способи; `ui.hub.lastSummary` прибрано. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.tempo.learn.auto` | Увімкнено, бо в кімнаті новачок: більше часу на кожне рішення | On because a newcomer is here: more time for every decision |
| `ui.hub.playSub` | З ботами або з друзями | With bots or with friends |

### 4.90 Зрозумілість партії: чому змінились гроші ✎ v1.10

Аудит зрозумілості партії r1 H1 (22.12): готівка падала на податковій клітинці, а на екрані був лише «−100» біля фішки. Тепер тост каже, куди пішли гроші, коли гравець платить банку або ренту і коли отримує ренту. Тост іде й у журнал. Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.money.tax` | {cell} → банку: {amount}. Тут нема власника, платиш банку | {cell} → bank: {amount}. No owner here: you pay the bank |
| `ui.money.eventPay` | Подія раунду → банку: {amount} | Round event → bank: {amount} |
| `ui.money.rentPaid` | Рента → {nick}: {amount} за «{cell}» | Rent → {nick}: {amount} for {cell} |
| `ui.money.rentGot` | Рента від {nick}: +{amount} за «{cell}» | Rent from {nick}: +{amount} for {cell} |
| `ui.money.withWhy` (✎ v9) | {text} ({why}) | {text} ({why}) |
| `ui.money.why.level` (✎ v9) | рівень {level}: рента ×{mult} від бази | level {level}: rent ×{mult} of base |
| `ui.money.why.levelBase` (✎ v9) | рівень {level}: база {base} ×{mult} | level {level}: base {base} ×{mult} |
| `ui.money.why.group` (✎ v9) | уся група ×{mult} | full set ×{mult} |
| `ui.money.why.infra` (✎ v9) | {n} інфраструктури | {n} infrastructure |
| `ui.money.why.event` (✎ v9) | подія ×{mult} | event ×{mult} |
| `ui.money.why.logist` (✎ v9) | {role.name} | {role.name} |

### 4.96 Чому партія не пішла в лігу ✎ v1.10

Аудит сценаріїв р1 група 6 (22.12, G2-H1): після партії двох друзів ліга показувала 0 очок без пояснення. Тепер підсумки замість «Ліга: +N» кажуть одним рядком, чому партія не пішла в лігу (лише коли в партії була ще людина), а вкладка «Ліга» під правилом пише, коли партія рахується (spec §25 З7). Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.league.more` ✎ v1.12 (§4.148) | Коли партія йде в лігу | When a game counts for the league |
| `ui.league.counts` | Партія йде в лігу, коли двоє з акаунтами самі грають свої ходи і годинник дійшов хоча б до чверті ліміту. На одному Wi‑Fi з різних пристроїв рахується, якщо ви друзі ще до старту: до 3 таких партій із 5 за тиждень. | A game counts for the league when two players with accounts play their own turns and the clock reaches at least a quarter of the limit. From different devices on one Wi‑Fi it counts if you were friends before the start: up to 3 such games of 5 a week. |
| `ui.results.leagueSkip.guest` | У лігу не пішло: прив'яжи вхід у Профілі ✎ v1.12 | Not counted for the league: link a sign-in in Profile |
| `ui.results.leagueSkip.short` | У лігу не пішло: партія закінчилась зарано | Not counted for the league: the game ended too early |
| `ui.results.leagueSkip.ownTurns` | У лігу не пішло: менше половини ходів зіграно самому | Not counted for the league: under half of your turns played by you |
| `ui.results.leagueSkip.callFriend` | У лігу не пішло: партія з «Покликати друга» | Not counted for the league: a «Call a friend» game |
| `ui.results.leagueSkip.people` | У лігу не пішло: треба двоє з акаунтами, що грають свої ходи | Not counted for the league: it needs two players with accounts playing their turns |
| `ui.results.leagueSkip.device` | У лігу не пішло: один пристрій або одна мережа, а ви ще не друзі | Not counted for the league: one device, or one network and you are not friends yet |

### 4.97 Акаунт: нік, повторний код, як передумати ✎ v1.9

Аудит сценаріїв р1 група 6 (22.12, F1, F5, F6): нік змінюється в героїні «Профілю» тими самими полем і «Інший», що й на кроці ніку онбордингу (`onb.nick.custom`, `onb.nick.reroll`, помилки `onb.nick.*`). На кроці коду є «Надіслати ще раз». Після «Видалити назавжди» екран каже, як передумати; скасування видалення підтверджує, що акаунт лишається. «Вже маєш акаунт? Увійти» (`onb.nick.login`) є й на першому кроці; вік однаково йде перед входом (D165), тож крок віку каже про це одним рядком. Аудит ясності меню (H5): кнопка гостя в «Акаунті» тепер «Зберегти прогрес» (`ui.account.link`, було «Прив'язати»), бо гість не знає, що таке «вхід»; заклик ліги для гостя відкриває «Профіль → Акаунт». Блок видалення (H4) починається з «Акаунт ще не видалено» і прокручується над нижнім меню. Чернетка, прийнято за дорученням Pasha (22.12). ✎ v1.12 (аудит сценаріїв р2, група 6 L1–L4, 23.12): поле зміни ніку в «Профілі» підписане `ui.profile.nickNew` («Або впиши свій» лишився онбордингу, де перед ним є варіант); після прив'язки «Акаунт» показує пошту (`ui.account.linkedTo`); форма пошти пояснює, навіщо вона і що прийде код із 6 цифр (`ui.account.linkWhy`); код переносу каже строк «10 хвилин». Прийнято за дорученням.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.profile.nickEdit` | Змінити нік | Change nickname |
| `ui.profile.nickNew` ✎ v1.12 | Новий нік | New nickname |
| `ui.profile.nickSave` | Зберегти | Save |
| `ui.account.resend` | Надіслати ще раз | Send again |
| `ui.account.codeResent` | Код надіслано ще раз | Code sent again |
| `ui.account.deleteUndo` | Передумаєш — увійди тим самим входом до цієї дати й натисни «Скасувати видалення» | Changed your mind? Sign in the same way before this date and tap «Cancel deletion» |
| `ui.account.deletionCancelled` | Видалення скасовано. Акаунт лишається | Deletion cancelled. Your account stays |
| `ui.account.deleteNotYet` | Акаунт ще не видалено | Your account is not deleted yet |
| `onb.signIn.ageFirst` | Спершу місяць і рік народження, далі одразу вхід в акаунт | First your birth month and year, then straight to signing in |

### 4.87 Код друга і перша картка хабу ✎ v1.10

Аудит зрозумілості меню r1 H2, H3, M9 (22.12). Код кімнати і «Мій код» у Друзях виглядали однаково, троє з тринадцяти читачів надіслали б другові не той. Назви кодів однакові в усіх тредах: «код кімнати» / room code кличе в гру, «код друга» / friend code додає в друзі, «код переносу» / transfer code веде на інший пристрій. Під своїм кодом рядок, для чого він. Перша картка хабу питає «Вперше в такій грі?» і закривається «✕»; на телефоні до 700 px заввишки «Як граємо?» чекає, поки картка на екрані, тож «З друзями» і «Ввести код» лишаються над нижнім меню. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.myCodeHint` ✎ v1.12 (§4.148) | Щоб додати тебе в друзі. Це не код кімнати для гри | For adding you as a friend. This is not a room code for a game |

### 4.88 Підсумки, роль, перші кроки, заміна цілі ✎ v1.10

Аудит зрозумілості меню r1 M3, M7, M8, M10, M12 (22.12). «На хаб» → «На головну» (слово «хаб» не зрозуміли 5 з 7; «головна» / home за таблицею термінів §2); «Нова гра» → «Грати ще». У списку гравців на підсумках «Заблокувати» і «Поскаржитися на нік» сховано за «…», як у Друзях. Вибір ролі каже, що дотик обирає і що буде без вибору; «Проста» роль «діє сама, без твоїх рішень» (двоє читали «грає за мене»). Крок мови каже, що дотик іде далі; крок віку каже, навіщо питаємо. Нік гостя «Місяць» → «Сокіл» (ніки «Місяць 1864» одразу після питання про місяць народження читали як помилку з датою; §4.15 рядок 37). «Замінити» ціль тижня питає підтвердження. Картка згоди не стоїть поруч із помилкою кімнати і за відкритою панеллю хабу. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.role.timeoutNote` | Торкнися картки, щоб обрати. Не встигнеш: роль дістанеться випадково | Tap a card to choose. If time runs out, you get a random role |
| `onb.lang.hint` ✎ v1.12 | Обери мову, щоб продовжити | Choose a language to continue |
| `onb.age.why` | Щоб налаштувати гру під твій вік | So the game can set itself up for your age |
| `ui.goals.replaceTitle` | Замінити ціль? | Replace this goal? |
| `ui.goals.replaceText` | Нову ціль дамо одразу. Замінити можна одну ціль на тиждень, цю вже не повернути. | You get a new goal at once. One replacement a week, and this goal won't come back. |

### 4.89 Перенос на інший пристрій, «Зайти», англійська ✎ v1.10

Аудит зрозумілості меню r1 M2, M6, M13 (22.12). «Перенести сесію» → «Перейти на інший пристрій»; пояснення каже, що код треба ввести на новому пристрої і що лише тоді тут ти вийдеш (дев'ятеро читали «тут сесія завершиться» як «викине одразу»); екран введення каже, де взяти код. «Як грати» стоїть окремою карткою вгорі Налаштувань. Кнопка поля коду кімнати «Зайти», а не вдруге «Ввести код». EN за таблицею замін звіту: Choose a game, Quick play is coming soon, Auto (adapts to you). Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hub.join` | Зайти | Join |
| `onb.claim.where` | Код показує старий пристрій: «Перейти на інший пристрій» у Меню партії або внизу Налаштувань | Your old device shows it: «Move to another device» in the match Menu or at the bottom of Settings |

### 4.89.1 Годинник і час гри поруч, різниця темпів ✎ v1.10

Сліпа перевірка фіксів меню r1 (23.12): четверо з чотирьох читачів бачили «Годинник партії 20 хв» поруч із «Гра триватиме близько 50 хв» і не могли сказати, скільки йде гра; троє не розрізняли «Без таймерів» і «Спокійний темп»; двоє читали «Ні, покажи, чим ця гра інша» як ще одне навчання. Тепер `ui.tempo.realNote` стоїть одразу під рядком довжини в шторці (блок «З друзями», де видно годинник) і в кімнаті; перемикачі шторки мають підписи; друга відповідь розвилки каже, що це коротко. Аудит сценаріїв р1 група 1 M-4: посилання на кроці віку «Маю код переносу» кликало ввести туди код кімнати від друга; тепер воно каже, що це перенос зі старого пристрою, а помилка коду показує, куди вводять код кімнати. Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.tempo.calm.desc` (було «Усі таймери ×2») | Удвічі більше часу на кожне рішення | Twice the time for every decision |
| `onb.fork.yes` (було «Ні, покажи, чим ця гра інша») | Ні, лише коротко: чим ця гра інша | No, just what's different here |
| `onb.claim.open` (було «Маю код переносу») | Переношу гру зі старого пристрою | Moving from another device |
| `onb.claim.notFound` | Код не підходить або вже не діє. Код кімнати від друга вводять на головній: «Ввести код» | That code is wrong or has expired. A friend's room code goes on the home screen: «Enter a code» |
| `ui.tempo.notimers.hint` | Ніхто не підганяє: на кожен хід скільки треба | Nobody hurries you: each turn takes as long as you need |

### 4.98 Що дала партія на підсумках ✎ v1.10

Аудит сценаріїв р1 група 6 (22.12, G3-H1): підсумки показували лише «Рів. N», хоча партія дала XP, новий рівень, досягнення й рамку. Тепер кімната каже, що дала саме ця партія (повідомлення `matchRewards`): «+N XP» із цього числа, рядок нового рівня, рядок нових досягнень їхніми назвами (`meta.ach.*.name`) і підказка, де нагороди. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.results.levelUp` | Новий рівень {n}! | New level {n}! |
| `ui.results.achievements` | Досягнення за партію: {names} | Achievements this game: {names} |
| `ui.results.rewardsWhere` | Нагороди й досягнення — у «Профілі» | Rewards and achievements are in «Profile» |

### 4.98.1 Що відкрив новий рівень ✎ v1.11

Аудит утримання r1 H4 (23.12): «Новий рівень 2!» не казав, що відкрито, і рамку треба було шукати самому. Під рядком нового рівня тепер кожна нагорода рівня (meta-game §3, texts-v1 §8.3) з назвою вкладки «Вигляду» (`ui.appearance.tab.*`) і кнопкою «Вдягнути»; після неї `ui.appearance.chosen`. Набір фішок (вкладки нема) має лише назву; предмет із чернетковим артом кнопки не має. Блок нагород стоїть над розкладом капіталу, щоб на телефоні його було видно без прокрутки. Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.results.unlocked` | Нове: {kind} «{name}» | New: {kind} «{name}» |
| `ui.results.unlockedName` | Нове: «{name}» | New: «{name}» |
| `ui.results.wear` | Вдягнути | Wear it |

### 4.95 Покупка: поле ще не в грі, повернення коштів, оплата обробляється ✎ v1.10

Аудит сценаріїв р1 група 6 (22.12, H1-H1, H2-H1, H2-M1, H2-M2). Куплене поле, пак якого клієнт ще не має, не можна обрати: замість «Обрати зараз» сторінка оплати каже це і веде до «Скінів». Покупку, за яку гроші повернуто (повернення чи chargeback за останні 30 днів), «Скіни» називають рядком з «Зрозуміло» (`ui.shop.slowOk`), раз на пристрій. Поки оплата «ще обробляється», «Купити» того самого предмета чекає, а «Скіни» самі показують предмет, щойно оплату підтверджено. Чернетка, прийнято за дорученням Pasha (22.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.shop.fieldNotYet` | Поле вже твоє. Обрати його для кімнат можна буде, щойно воно з'явиться в грі | The board is yours. You can choose it for your rooms as soon as it arrives in the game |
| `ui.shop.toSkins` | До «Скінів» | To Skins |
| `ui.skins.paying` | Оплата обробляється | Payment in progress |
| `ui.skins.refunded` | Гроші за «{name}» повернуто, тож цього предмета більше немає серед твоїх | The payment for «{name}» was refunded, so it is no longer among your items |

### 4.99 Дрібні правки після аудиту сценаріїв ✎ v1.11

Аудит сценаріїв р1, група 7 (22.12, L1, L2), рекомендоване, прийнято за дорученням Pasha: EN `ui.results.yourCapital` «Your net worth» замість «Your capital», бо той самий показник у таблиці підсумків і в партії зветься «Net worth». Глосарій 17 «Борг і банкрутство»: у дужках лише «Навчальний темп» (60 с), бо {room.debtSec} уже каже 45 с, і число стояло двічі поспіль.

### 4.100 Клавіатура в партії ✎ v1.11

Аудит сценаріїв р1 група 7 (23.12, M6): у грі ніде не сказано, що Enter — головна дія, що є B і T і що стрілками ходять по клітинках поля. Рядок клавіш стоїть під перемикачем «Клавіші B і T» (налаштування і меню партії) і в описі кнопки «До дій», першого Tab у партії (spec §25 З41). Чернетка, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.keys.hint` | Enter — головна дія ходу · B — «Будувати» · T — «Обмін» · стрілки — по клітинках поля · Esc — закрити панель | Enter: the turn's main action · B: Build · T: Trade · arrows: move across the board's cells · Esc: close a panel |
| `ui.keys.hintOff` | Enter — головна дія ходу · стрілки — по клітинках поля · Esc — закрити панель | Enter: the turn's main action · arrows: move across the board's cells · Esc: close a panel |
| `ui.keys.skip` | До дій | To actions |

### 4.89.2 Англійські рядки після сліпої перевірки ✎ v1.11

Сліпа перевірка фіксів меню r1 (23.12), читач англійською. Рядки змінено на місці, UK без змін: `ui.account.guest`, `ui.account.guestBanner` (було «Link a login», тепер «Save progress», як кнопка `ui.account.link`), `ui.room.freeSeatBot` (було «if nobody comes»), `ui.legal.operator` (було «Write to us:»; юридичне формулювання не чіпали). Прийнято за дорученням Pasha (23.12).

### 4.101 Хто може надіслати запит у друзі, новий код ✎ v1.12

Аудит безпеки гравців р1 (23.12, C2): той, хто знає код друга, міг слати запити з нових гостей і після блоку, а код не змінити. «Хто може надіслати запит» стоїть у «Друзях» під кодом; для 13–17 за замовчуванням «Лише гравці зі спільних партій» (spec §25 З50, D310). Рекомендоване, прийнято за дорученням Pasha (23.12). Без роду (D172): «гравці зі спільних партій», не «з ким я грав».

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.requestsFrom` | Хто може надіслати запит у друзі | Who can send you a friend request |
| `ui.friends.requestsFrom.all` | Усі, хто знає мій код | Anyone with my code |
| `ui.friends.requestsFrom.played` | Лише гравці зі спільних партій | Only people I've played with |
| `ui.friends.requestsFrom.off` | Ніхто | Nobody |
| `ui.friends.changeCode` | Змінити код | Change code |
| `ui.friends.changeCodeConfirm` | Старий код перестане діяти. Друзі лишаться друзями | The old code stops working. Your friends stay friends |
| `ui.friends.codeChanged` | Код змінено: старий більше не діє | Code changed: the old one no longer works |
| `ui.friends.err.closed` | Цей гравець зараз не приймає запитів | This player isn't taking requests right now |
| `ui.friends.err.codeLimit` | Код можна змінити 5 разів на добу, спробуй завтра | The code can be changed 5 times a day, try tomorrow |

### 4.102 Рішення модерації: призупинення і нік ✎ v1.12

Аудит безпеки гравців р1 (23.12, H2): модерація призупиняє акаунт на строк і може не дати повернути замінений нік (spec §25 З53, D313). Рядок призупинення показують вхід у кімнату і запит у друзі; `{email}` — адреса оператора з Документів. Порушнику гра показує строк і причину (§4.210, D769). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.account.suspended` | Акаунт призупинено модерацією. Якщо це помилка, напиши на {email} і вкажи нік з тегом | Your account is suspended by moderation. If this is a mistake, write to {email} with your nickname and tag |
| `onb.nick.locked` | Нік замінила модерація, свій поки не можна. Можна взяти інший згенерований | Moderation replaced your nickname, so you can't type your own for now. You can roll another one |

### 4.103 Скарга з причиною ✎ v1.12

Аудит безпеки гравців р1 (23.12, H3): поскаржитися можна було лише на нік. «Поскаржитися на нік» лишається одним дотиком; поруч «Інша скарга» з вибором причини, а на рядку вхідного запиту в «Друзях» — «…» з «Заблокувати» і «Поскаржитися на запит» (spec §25 З54, D314). Вільного тексту нема. Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.report.more` | Інша скарга | Other report |
| `ui.report.title` | На що скарга? | What is it about? |
| `ui.report.request` | Запити й запрошення | Requests and invites |
| `ui.report.behavior` | Поведінка в партії | Behaviour in the game |
| `ui.report.other` | Щось інше | Something else |
| `ui.friends.reportRequest` | Поскаржитися на запит | Report request |

### 4.104 Екран віку без порогу ✎ v1.12

Аудит безпеки гравців р1 (23.12, H4): питання віку називало поріг, а відмова показувала дату повтору. Тепер питання нейтральне, відмова без порогу і без дати, з рядком для батьків і адресою (spec §25 З60, D320). Змінено також `onb.age.why` (§4.88) і `onb.age.blocked` (§4.1). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.age.parents` | Для батьків: питання і прохання видалити дані надсилайте на {email} | For parents: send questions and data deletion requests to {email} |

### 4.109 Екран віку: причина і вихід ✎ v1.12

Аудит зрозумілості меню р2 (23.12, H1): екран «Зараз ця гра тобі не підходить» не казав причини і не мав жодної кнопки, читачі вважали його поломкою. Поріг і дату повтору так само не називаємо (§4.104, D320). Додано причину, рядок про помилковий рік і кнопку листа в підтримку (`ui.help.write`, §4.105) з темою; відповідь оператора: docs/ops/support.md, шаблон 7 (spec §25 З131, D391). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.age.reason` | Причина в указаному році народження | The reason is the birth year you entered |
| `onb.age.wrongYear` | Якщо рік указано помилково, напиши нам | If the year is wrong, write to us |
| `onb.age.subject` | Rollisle: рік народження | Rollisle: birth year |

### 4.124 Черга карток: коротка кнопка ✎ v1.12

UI-аудит р6 (M1, 27.12). Кнопка черги вміщала 45–52 % рядка «Це остання. Назад до першої: …» і відрізала саме назву картки. Тепер вона каже `ui.cardQueue.nextShort` або `ui.cardQueue.backShort`; `ui.cardQueue.nextNamed` і `ui.cardQueue.backNamed` лишаються в словнику. Правил не змінено (spec §25 З240, D500). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.cardQueue.nextShort` | Далі: {card} | Next: {card} |
| `ui.cardQueue.backShort` | Назад: {card} | Back: {card} |

### 4.134 Свій борг і обмін на телефоні ✎ v1.12

UI-аудит р7 (H1, 27.12). На телефоні й планшеті шторка свого боргу лежала над слотом картки, тож чернетка обміну й вхідна пропозиція були під нею, хоч картка боргу сама радить обмін. Поки відкрита чернетка або є вхідна пропозиція, шторка згортається до рядка «Бракує …» з таймером і кнопкою `ui.debt.back`, яка повертає картку боргу. «Обмін» у доку чи нова пропозиція знову відкривають обмін, «Майно» відкриває борг. Правил не змінено (spec §25 З335, D595). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.back` | До боргу | Back to the debt |

### 4.133 Здача: XP після 5-го раунду, журнал ✎ v1.12

Аудит сценаріїв р4, група 2 (L-1, L-2, 27.12). Від 5-го раунду здача дає XP за зіграні раунди (D150), тож підтвердження каже `ui.match.surrenderInfoLate`, а не «XP 0 до 5-го раунду». У журналі після «Здача: …» більше не стоїть «Банкрутство: …» про ту саму людину. Правил не змінено (spec §25 З244, D504). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.match.surrenderInfoLate` | Останнє місце, майно піде на аукціон; XP лише за зіграні раунди | Last place, your properties go to auction; XP only for rounds played |

### 4.117 Кімната й друзі: хто вже тут, поле коду, «Старт», вихід, блок ✎ v1.12

Аудит зрозумілості р3 (M13–M16, M22, 26.12). «Покликати друга» в кімнаті більше не пропонує тих, хто вже сидить у ній: сервер на `GET /api/friends?room=` називає друзів із місцем у цій кімнаті, а клієнт перечитує список, коли хтось сів чи вийшов. У «Друзях» поле «Код друга» і відповідь на нього («Запит надіслано») стоять першими, над власним кодом, бо на телефоні обидва ховались під нижнім меню. `ui.friends.myCode` тепер «Мій код для друзів», бо «Твій код друга» читали як «код твого друга». Над «Старт» хост читає `ui.room.callLater`: друзів не обов'язково чекати, бо друга можна покликати на місце бота з меню партії (вікно `ui.call.window`). У вікні «Вийти» під наслідками стоїть, як відійти ненадовго: з людьми `ui.match.leaveAway` (бот ходить після обриву, місце лишається, D125, D161), наодинці з ботами `ui.match.pauseNote`. Підтвердження блоку каже, що людині про це не повідомляють і як блок зняти (`ui.friends.blockNote`; дружба сама не повертається, як і раніше в `ui.friends.unblocked`). Текст «Запит надіслано» закріплено закоміченими тестами, тож ім'я в ньому не з'явилось. Правил не змінено (spec §25 З183, D443–D447). Рекомендоване, прийнято за дорученням Pasha (26.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.callLater` | Друга можна покликати й після «Старт»: у меню партії, на місце бота | You can call a friend after Start too: from the match menu, into a bot seat |
| `ui.match.leaveAway` | Треба відійти ненадовго? Просто закрий гру: поки тебе нема, ходить бот, а місце лишається твоїм | Need a short break? Just close the game: a bot moves while you're away and the seat stays yours |
| `ui.friends.blockNote` | Ми не повідомляємо людині про блок. Розблокувати можна внизу «Друзів», а в друзі доведеться додати знову | We don't tell them about the block. You can unblock at the bottom of Friends, then add them as a friend again |

### 4.113 Тексти, які плутали читачі р2 ✎ v1.12

Аудит зрозумілості р2 (23.12): меню M1, M2, L7; партія M2, M8, L1, L2, L5. Ці рядки були закріплені закоміченими тестами; заміну і зміну тестів та знімків e2e-scripted схвалив Pasha (23.12, картка в треді «Fix confusing debt and trade screens»). Змінено `ui.account.guestBanner` (як кнопка в Профілі), `ui.room.noSuchCode` (код кімнати теж дає друг, тож не відсилати в «Друзі»), `ui.results.role` (гроші ролі вже в капіталі: server role-gains.ts рахує їх як різницю готівки), `ui.turn.toAuction` («На аукціон» читали як «продати моє»), `ui.buy.status` і `ui.build.row` («рівень за 50» читали як вимогу рівня). Нові: `ui.auction.soldYou` (переможець бачить «Ти», а не свій нік), `ui.friends.invitedTo` (з хабу — кого запрошено; у кімнаті очікування лишається `ui.friends.invited` біля імені), `ui.auction.timeEnd` (на картці аукціону, коли вже є ставка). Правил не змінено (spec §25 З135, D395).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.auction.soldYou` | Ти купуєш за {amount} | You buy it for {amount} |
| `ui.friends.invitedTo` | Запрошення надіслано: {nick} | Invite sent: {nick} |
| `ui.auction.timeEnd` | Час вийде: перемагає найвища ставка | When time runs out, the top bid wins |

### 4.105 Допомога в Налаштуваннях ✎ v1.12

Аудит безпеки гравців р1 (23.12, H5): адреса підтримки була лише внизу «Документів», без слова «Допомога» і без того, що написати. Рядок «Допомога» стоїть над «Документами»; лист іде на адресу оператора з темою (spec §25 З61, D321; відповіді: docs/ops/support.md). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.help.title` | Допомога | Help |
| `ui.help.write` | Написати в підтримку | Contact support |
| `ui.help.note` | У листі вкажи нік із тегом і що сталося | In the email, give your nick with its tag and what happened |
| `ui.help.subject` | Rollisle: допомога | Rollisle: help |

### 4.110 Блок у кімнаті очікування ✎ v1.12

Аудит безпеки гравців р2 (23.12, L4): після «Заблокувати» в кімнаті обидва лишалися за одним столом без пояснення. Блок діє з наступної кімнати; рядок це каже і нагадує, що з цієї можна вийти (D342). Адреса на екрані відмови за віком (`onb.age.parents`) тепер посилання на пошту (L6).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.blockedHere` | Заблоковано. У нових кімнатах ви не зустрінетесь, а з цієї можна вийти | Blocked. You won't meet in new rooms, and you can leave this one |

### 4.106 Нещодавній гравець 13–17 без ніку ✎ v1.12

Аудит безпеки гравців р2 (23.12, H3): нік гравця 13–17, прихований у кімнаті (D191), не з'являється і в «Нещодавніх гравцях» після партії (D336). Рядок замість ніку (він же підпис кнопки меню); «Додати» і меню працюють як для всіх, підтвердження блоку без ніку.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.recentNoNick` | Гравець зі спільної партії | Player from a shared match |
| `ui.friends.blockConfirmNoNick` | Заблокувати цього гравця? Дружба й запити зникнуть, у кімнати за посиланням ви одне до одного не потрапите | Block this player? Friendship and requests go away, and neither of you can join the other's room by link |

### 4.109 Нік замінила модерація ✎ v1.12

Аудит безпеки гравців р1 (23.12, M4): після заміни ніку модерацією гравцю нічого не пояснювали. Рядок під ніком у «Профілі» показується 30 днів після заміни (spec §25 З75, D335). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.profile.nickReplaced` | замінено в §4.219 | replaced in §4.219 |

### 4.107 Картка посилання «додай у друзі» ✎ v1.12

Аудит сценаріїв р2, група 4, H-1 (spec §25 З108, D368): посилання `/f/{код}` відкриває «Друзі» з карткою вгорі, хто кличе, і кнопкою `ui.people.addFriend`. Ніку немає для 13–17 і для того, хто обмежив запити. Відповідь після натискання ті самі рядки, що в полі коду (`ui.friends.sent`, `ui.friends.err.*`). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.linkFrom` | {nick} кличе тебе в друзі | {nick} wants to be your friend |
| `ui.friends.linkFromNoNick` | Тебе кличуть у друзі за кодом {code} | A friend invite with the code {code} |
| `ui.friends.linkOwn` | Це твоє власне посилання. Надішли його другу: за ним тебе додадуть у друзі | This is your own link: send it to a friend so they can add you |

### 4.108 Як тебе бачать інші (13–17) ✎ v1.12

Аудит сценаріїв р2, група 5, H-1 (spec §25 З109, D369): гравець 13–17, чий нік інші не бачать (D191), читає в кімнаті під своїм ніком, яким його бачать. `{name}` це `ui.react.player` з номером місця в кімнаті; той самий номер лишається в партії. Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.seenAs` | Інші бачать тебе як «{name}» | Others see you as {name} |

### 4.109 Пристрій вийшов з акаунта ✎ v1.12

Аудит сценаріїв р2, група 6, H-1 (23.12, spec З110): коли акаунт видалили, перенесли на інший пристрій або вхід застарів, цей пристрій більше не показує звичну головну з «Немає зв'язку» і не створює мовчки нового гостя на «Грати». Він повертається до перших кроків, і банер над ними каже чому.

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.signedOut` | Цей пристрій вийшов з акаунта: акаунт видалили, перенесли на інший пристрій або вхід застарів. Увійди знову або почни з початку. | This device is signed out: the account was deleted, moved to another device, or the sign-in expired. Sign in again or start over. |

### 4.107 Копія своїх даних у грі ✎ v1.12

Аудит безпеки гравців р2 (23.12, H1): копію даних поштою не отримати ні гостю, ні тому, хто входить через Google, бо підтримка не може їх упізнати в листі. Тепер «Профіль → Акаунт» має кнопку, що завантажує ту саму копію файлом (D338).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.account.export` | Завантажити мої дані | Download my data |
| `ui.account.exportFailed` | Не вдалося завантажити. Спробуй пізніше | Couldn't download. Try again later |

### 4.108 Список заблокованих ✎ v1.12

Аудит безпеки гравців р1 (23.12, M2): зняти блок можна було лише в картці гравця одразу після блоку. Тепер у «Друзях» є список заблокованих, і в кожному рядку кнопка «Розблокувати» (spec §25 З63, D323). Нік гравця 13–17 тут не показано, як і в «Нещодавніх гравцях» (D336): рядок каже «Заблокований гравець». Кнопка і підтвердження використовують наявні ключі `ui.friends.unblock` і `ui.friends.unblocked`. Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.friends.blockedList` | Заблоковані | Blocked players |
| `ui.friends.blockedNoNick` | Заблокований гравець | Blocked player |

### 4.114 Борг на телефоні: готовий крок у картці ✎ v1.12

Аудит зрозумілості р3 (H1, 26.12): на телефоні картка боргу займала всю шторку, а відсилала до «списку нижче», якого не було видно; 3 з 3 читачів не знали, що натиснути першим. Картка тепер тримає суму, «Маєш X, бракує Y» з таймером, готовий наступний крок і «Сплатити». Крок той самий, що радить «Перша гра» (`recommendDebtStep`: спершу найдешевша застава поза повною групою, далі в групі, далі продаж рівня). Пояснення `ui.debt.how`, `ui.debt.timeout` і закрите банкрутство з причиною лежать під «Докладніше»; відкрите банкрутство лишається на виду, окремим рядком. Правил не змінено (spec §25 З180, D440). З419 (27.12, беклог B08): `ui.debt.timeout` стоїть одразу під кільцем, поки грошей бракує, а не під «Докладніше». Рекомендоване, прийнято за дорученням Pasha (26.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.stepMortgage` | Заставити «{name}» · +{amount} | Mortgage {name} · +{amount} |
| `ui.debt.stepSell` | Продати рівень «{name}» · +{amount} | Sell a level of {name} · +{amount} |
| `ui.debt.more` | Докладніше | More |

### 4.118 Борг очима інших гравців ✎ v1.12

Аудит сценаріїв р3, група 2 (H-1, M-2, 27.12). Поки хтось збирає гроші на борг, решта до хвилини бачила лише «Хід: Соня», навіть той, кому винні: рядок `ui.debt.other` жив у закритому «Моєму майні». Тепер у смузі ходу в усіх, крім боржника, стоїть `ui.debt.watch` («Соня збирає 870 → Юра», кредиторові «→ тобі», банкові «→ банку»), під ним `ui.debt.watchHint` і кільце з часом боргу (`ui.timer.debt`). Сума, кредитор і час боргу і так є в публічному стані й таймерах, нічого прихованого не відкривається. В останньому раунді обміни закриті, тож картка боргу під «Докладніше» каже `ui.debt.howLast` без «або міняйся». Правил не змінено (spec §25 З184, D448; З185, D449). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.watch` | {nick} збирає {amount} → {to} | {nick} is raising {amount} → {to} |
| `ui.debt.watchYou` | тобі | you |
| `ui.debt.watchHint` | Гра чекає, доки борг сплатять або оголосять банкрутство | The game waits until the debt is paid or bankruptcy is declared |
| `ui.timer.debt` | Борг | Debt |
| `ui.debt.howLast` | Застав або продай рівні в списку нижче, потім натисни «Сплатити» | Mortgage or sell levels in the list below, then tap Pay |

### 4.110 Обмін: межі суми замість нездійсненної поради ✎ v1.12

Аудит зрозумілості партії р2 (23.12, H2): «Нерівно: попроси ще N» радило поле, яке вимкнено (гроші лише з одного боку, D269), а правила 67 % ніде не було. Тепер під «Нерівно» межі суми для того боку, де гроші, і кнопка, що ставить найближчу дозволену суму. Якщо стара порада нездійсненна, замість неї правило (`{pct}` = мінімальна частка з ядра, 67 %). Межа зверху та сама, що в `ui.trade.cap` (стеля 1,49×). Згода бота не обіцяється: дозволена сума ще не означає «так» (spec §25 З129, D389). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.trade.unfairRule` | Нерівно: кожен має отримати не менше {pct} від того, що віддає | Uneven: each side must get at least {pct} of what it gives |
| `ui.trade.rangeGive` (✎ v1.12, З422) | Щоб обмін був чесним, можна дати від {min} до {max}. | For a fair trade, you can give {min} to {max}. |
| `ui.trade.rangeGet` (✎ v1.12, З422) | Щоб обмін був чесним, можна попросити від {min} до {max}. | For a fair trade, you can ask {min} to {max}. |
| `ui.trade.setCash` | Поставити {amount} | Set {amount} |

### 4.107 Борг: чому банкрутство сіре ✎ v1.12

Аудит зрозумілості партії р2 (23.12, H1): у боргу список майна відкривався на вкладці, яку гравець дивився раніше (часто бота), а сіре «Оголосити банкрутство» нічого не пояснювало. Тепер власний борг завжди відкриває «Моє» і підкручує до першої кнопки, що дає гроші; під кнопкою банкрутства рядок, коли воно можливе і що зробить (spec §25 З128, D388). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.bankruptLocked` | Можна, лише коли застава й продаж усього не покриють борг | Only if mortgaging and selling everything can't cover the debt |
| `ui.debt.bankruptWhat` | Майно піде на аукціони, а ти дивитимешся партію до кінця | Your property goes to auction and you watch the rest of the match |

### 4.130 Посилання в кімнату під час онбордингу ✎ v1.12

Аудит сценаріїв р2, група 1 L-4 (23.12): новий гравець, що відкрив посилання друга в кімнату, проходив мову, вік і нік без жодного слова, що його чекають. На кожному кроці онбордингу (і на екрані «відкрий у браузері» для посилань із месенджерів) над заголовком один рядок каже, що друг чекає в кімнаті; після ніка гравець одразу в кімнаті, як і раніше. Ніку друга тут немає: до кроку віку нічого не йде на сервер (issue 100). Рекомендоване, прийнято за дорученням Pasha (23.12). Аудит сценаріїв р4, група 4 L-5 (27.12): посилання «Покликати друга» чи реваншу (`/c/`) каже на тих самих кроках «Друг кличе тебе в гру» (`onb.callWaits`).

| Ключ | UK | EN |
| --- | --- | --- |
| `onb.roomWaits` | Друг чекає тебе в кімнаті. Ще кілька кроків | A friend is waiting for you in a room. Just a few steps |
| `onb.callWaits` | Друг кличе тебе в гру. Ще кілька кроків | A friend is calling you into the game. Just a few steps |

### 4.131 Кімната: повна, вже йде, недозволений символ ✎ v1.12

Аудит сценаріїв р3, група 1 (27.12): M-3 «Кімната повна» не казала, що хост може додати місце (З111), тож п'ятий просто йшов; тепер, коли місць менше п'яти, під «Кімната повна» (текст той самий, його закріплено закоміченим тестом) окремий рядок просить хоста додати місце. M-4 порада «Меню» → «Покликати друга» буває нездійсненна: у партії без ботів або після половини часу такого пункту немає, тоді рядок радить реванш. M-1 рядок про недозволений символ коду на комп'ютері ховався під краєм панелі: панель прокручується до нього, як до інших відмов. L-2 «Вони сядуть на вільні місця» зникає, коли вільних місць немає. M-7 п'яте місце мовчки міняло годинник партії з 20 на 25 хв: під місцями рядок каже новий годинник, коли зміна місць його змінила. Правил не змінено (spec §25 З211, D471). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.fullAsk` | Попроси хоста додати місце: їх може бути до п'яти | Ask the host to add a seat: a room takes up to five |
| `ui.room.startedRematch` | Партія вже йде. Попроси друга покликати тебе в реванш | The game has already started. Ask your friend to invite you to the rematch |
| `ui.room.clockMoved` | Годинник партії тепер {limit} хв | The game clock is now {limit} min |

### 4.120 Борг: вікно банкрутства, безнадійна сума, рядок унизу ✎ v1.12

Аудит зрозумілості р4 (M1–M3, 27.12). «Оголосити банкрутство» на тому самому місці ставало «Так, банкрутство», тож два швидкі дотики закінчували партію: тепер дотик відкриває вікно `ui.debt.bankruptAsk` з наслідками (`ui.debt.bankruptWhat`), «Скасувати» і «Так, банкрутство», а дотик по «Так» у перші пів секунди після відкриття не рахується. Коли навіть усе майно не покриє борг, картка каже `ui.debt.hopeless` (в останньому раунді `ui.debt.hopelessLast`, бо обміни закриті), а застава перестає бути головною кнопкою. Нижче 760 px і з великим текстом картка прокручується разом зі списком (р3 H1), тож унизу списку липне рядок висотою в одну кнопку: `ui.debt.dockShort` або `ui.debt.dockReady`, таймер і «Сплатити»; поки видно кнопки самої картки, рядок ховається. Правил не змінено (spec §25 З230–З232, D490–D492). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.bankruptAsk` | Оголосити банкрутство? | Declare bankruptcy? |
| `ui.debt.hopeless` | Навіть з усім майном вийде {total} з {amount}. Лишається обмін або банкрутство | Even with all your property you get {total} of {amount}. A trade or bankruptcy is left |
| `ui.debt.hopelessLast` | Навіть з усім майном вийде {total} з {amount}. Лишається банкрутство | Even with all your property you get {total} of {amount}. Bankruptcy is left |
| `ui.debt.dockShort` | Бракує {short} | {short} short |
| `ui.debt.dockReady` | Суми досить | Enough to pay |

### 4.116 Партія: максимум рівнів, журнал, смужка рівня ✎ v1.12

Аудит зрозумілості р3 (M6, M8, M10, M12, 26.12). Коли все вже збудовано, «Будувати» більше не відкриває кошик без «+»: кнопка сіра й каже `ui.build.maxed`. Журнал у шторці на телефоні пише «Нове зверху», бо його читали згори вниз (колонка журналу на комп'ютері має свій заголовок і закомічені знімки). `ui.log.sold` у UK каже, скільки рівнів лишилось: подія UPGRADE_SOLD несе новий рівень, а «продано рівень 2» читали як номер проданого. EN-рядок закріплено закоміченим тестом, тож він лишився. EN `ui.card.globalUpgrade` тепер «Levels cost {pct} less», бо «Levels −25%» читали як втрату рівнів. UK «Покращення −{pct}» закріплено тестом. Під смужкою XP у підсумках стоїть видимий підпис `ui.profile.xp` («… XP до рівня N»), бо смужку над ціллю тижня читали як прогрес цілі. EN кнопка підказки L04 має двокрапку після ніку («Offer Bot 3: 132 for …»), бо «Bot 3 132» читали як одне ім'я. «Ще один останній раунд» і «лідер +N» закріплені закоміченими тестами й не мінялись. Правил не змінено (spec §25 З182, D442). Рекомендоване, прийнято за дорученням Pasha (26.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.build.maxed` | Тут уже максимум рівнів | Every level here is built |
| `ui.log.newestFirst` | Нове зверху | Newest first |

### 4.119 Хто збанкрутував ✎ v1.12

Аудит сценаріїв р3, група 2 (M-1, 27.12). Решта гравців не знала, хто збанкрутував: одразу починався аукціон «Майно банкрута» без імені, рядок був лише в закритому журналі. Тепер усі, крім самого банкрута, бачать тост `ui.log.bankrupt` («Банкрутство: Мар'яна»), як після здачі, а картка аукціону його майна каже `ui.auction.why.liquidationOf`. Після здачі тост лише «Здача: …» (здача закінчується тим самим BANKRUPT), а аукціон майна того, хто здався, лишає звичайний рядок `ui.auction.why.liquidation`. Хто банкрут, і так є в публічному стані (переривання ліквідації під аукціоном). Правил не змінено (spec §25 З186, D480). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.auction.why.liquidationOf` | Банкрутство: {nick}. Ставить кожен, платить лише переможець | Bankrupt: {nick}. Anyone bids, only the winner pays |

### 4.121 Після банкрутства: банкрут і кредитор ✎ v1.12

Аудит зрозумілості р4 (M4, M5, 27.12). Після власного банкрутства «Майно» було порожнім без слова, а «Обмін» виглядав активним. Тепер банкрут бачить банер `ui.banner.outBankrupt`, той самий рядок у порожньому «Майні» й на тап по «Будувати», а «Будувати» й «Обмін» сірі. Кредитор, якому банкрутство дало менше за борг, бачить два короткі тости (≤40 символів, §4.12): скільки отримав (`ui.debt.bankruptToYou`), а потім чи решту ще можуть дати аукціони (`ui.debt.restAuctions`), чи вона пропала (`ui.debt.restLost`). Правил не змінено (spec §25 З233, З234; D493, D494). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.banner.outBankrupt` | Ти поза грою, майно пішло на аукціони | You're out; property went to auction |
| `ui.debt.bankruptToYou` | Банкрутство: {nick}. Тобі {got} з {owed} | Bankrupt: {nick}. You got {got} of {owed} |
| `ui.debt.restAuctions` | Решту боргу можуть дати аукціони | Auctions may bring the rest |
| `ui.debt.restLost` | Решта боргу пропала | The rest of the debt is lost |

### 4.112 Реванш на хвилину, вихід із видалення акаунта ✎ v1.12

Аудит зрозумілості меню р2 (23.12, M9, L2): кнопка «Реванш» зникала разом із кімнатою приблизно за хвилину після фіналу без жодного слова (вікно підсумків 60 с, перший голос відкриває 45 с, spec #93). Тепер до першого голосу під нею рядок про хвилину; коли йде відлік, його замінює лічильник. У підтвердженні видалення бліде «Скасувати» стояло поруч із «це не скасувати»: тепер це повна кнопка «Залишити акаунт». Також на картці сповіщень iPhone список більше не додає власних номерів до «1.» і «2.» у текстах (L8, лише стиль). Рекомендоване, прийнято за дорученням Pasha (spec §25 З134, D394, 23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.results.rematchHow` | Реванш можна обрати протягом хвилини після фіналу | Rematch is open for a minute after the end |
| `ui.account.deleteKeepIt` | Залишити акаунт | Keep my account |

### 4.122 Обмін: чим погана чужа повна група ✎ v1.12

Аудит зрозумілості р4 (M8, 27.12). «Обмін дасть: Марко · повна група» не казав, чим це погано. Тепер після нього, коли групу збирає інший гравець, іде `ui.trade.groupWhy`. Там же (M6, M7) рядок «Бракує … · Заставити або продати» став кнопкою, а «Кинути» під час обміну вторинний; нових текстів вони не мають. Правил не змінено (spec §25 З235–З237; D495–D497). Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.trade.groupWhy` | Обережно: зможе будувати, і рента там зросте | Careful: they can build, and the rent there grows |

### 4.115 Обмін: що сталося з пропозицією і що просиш ✎ v1.12

Аудит зрозумілості р3 (M1–M4, M7, 26.12). Коли пропозицію прийнято, вікно просто зникало, і про це здогадувались лише за грошима чи журналом (4 з 4). Тепер автор пропозиції бачить повідомлення `ui.trade.agreed` / `ui.trade.agreedGot`, а сторонні гравці, як і раніше, рядок журналу. Хто давав найбільше, що дозволяють правила або гаманець, отримував пораду «Можна запропонувати більше», якої не виконати. Тепер `ui.trade.rejectedMax`. У чернетці вибране майно ховалося під нижньою панеллю, тож угорі є рядок «Просиш: …» / «Даєш: …». Після «Змінити» в зустрічній чернетці є кнопка «Назад до пропозиції». «думає · 5:55» на телефоні тепер стоїть на верху аватара й не закриває гроші. Тексти черги карток і правило «67 %» закріплені закоміченими тестами, тому не мінялись. Правил не змінено (spec §25 З181, D441). Рекомендоване, прийнято за дорученням Pasha (26.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.trade.agreed` | {nick}: обмін прийнято | {nick} accepted your trade |
| `ui.trade.agreedGot` | {nick}: обмін прийнято, тепер твоє {what} | {nick} accepted: {what} is yours now |
| `ui.trade.rejectedMax` | {nick} не міняє це майно. Спробуй інше або пізніше | {nick} won't trade this. Try another property or later |
| `ui.trade.pickedGive` | Даєш: «{name}» · {amount} | You give: {name} · {amount} |
| `ui.trade.pickedGet` | Просиш: «{name}» · {amount} | You ask for: {name} · {amount} |
| `ui.trade.backToOffer` | Назад до пропозиції | Back to the offer |

### 4.123 «Не купувати» веде на аукціон ✎ v1.12

Аудит зрозумілості р4 (M11, 27.12). Читачі думали, що «Не купувати» просто пропускає клітинку; на аукціон натякав лише значок молотка. Тепер під кнопками картки купівлі стоїть `ui.turn.toAuctionWhy`, і він же описує кнопку для екранного читача. Правил не змінено (spec §25 З238, D498).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.turn.toAuctionWhy` | Тоді клітинка піде на аукціон | Then the cell goes to auction |

### 4.111 Карантин і остання картка черги ✎ v1.12

Аудит зрозумілості партії р2 (23.12, M6, M9): у «{term.jail}» не було сказано, що після оплати кидаєш одразу і що буде після останньої спроби; на останній картці черги «Наступна картка» вела до першої без пояснення. Тексти не міняють правил (spec §25 З133, D393). Рекомендоване, прийнято за дорученням Pasha (23.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.jail.how` (✎ v1.12, З422) | Сплатиш: кидаєш одразу. Після {max}-ї спроби: штраф {rules.jailFine} і рух | Pay and you roll at once. After try {max}: {rules.jailFine} fine and move |
| `ui.cardQueue.backNamed` | Це остання. Назад до першої: {card} | This is the last. Back to the first: {card} |

### 4.132 Ліга і цілі без «0 д», «Прийняти» в картці гравця ✎ v1.12

Аудит сценаріїв р3 (27.12): група 5 L-7 «До скидання 0 д 22 год» писало зайвий нуль днів, тепер менше доби пише лише години (так само «ще … год» у цілях тижня). Група 4 L-2: підказка `ui.people.wantsFriend` каже «Відповісти можна в картці гравця», а кнопка там казала «Додати в друзі»; для того, хто вже просить дружби, вона тепер `ui.friends.accept` «Прийняти» (дія та сама). Група 4 L-6: картка посилання друга після прийнятої заявки каже `ui.friends.added` «Тепер ви друзі» і не пропонує «Додати в друзі». Група 6 L-1: на кроці віку теж є «Вже маєш акаунт? Увійти» (`onb.nick.login`); після віку гравець іде до входу, як із кроку мови. Правил не змінено. Рекомендоване, прийнято за дорученням Pasha (27.12).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.league.resetsHours` | До скидання {h} год | Resets in {h} h |
| `ui.goals.leftHours` | ще {h} год | {h} h left |

### 4.133 Посилання друга у вкладці власної кімнати ✎ v1.12

Аудит сценаріїв р4, група 1 (H-1, 27.12): посилання друга, відкрите у вкладці, де людина чекає у власній кімнаті, мовчки повертало її у власну. Тепер кімната без інших людей одразу переходить до друга, кімната з людьми спершу питає, а жива партія лишається і каже чому (З320).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.linkAsk` | Перейти до кімнати друга? | Go to your friend's room? |
| `ui.room.linkAskWhy` | У твоїй кімнаті вже хтось чекає. Якщо перейдеш, ти з неї вийдеш | Someone is already waiting in your room. If you go, you leave it |
| `ui.room.linkGo` | Перейти | Go |
| `ui.room.linkStay` | Лишитися | Stay |
| `ui.room.linkSameMatch` ✎ v1.12 (§4.157) | Це посилання в партію, де ти вже граєш: «Повернутися в партію» | This link is to the game you are already in: «Back to the match» |
| `ui.room.linkAfterMatch` | Твоя партія ще йде. Посилання друга відкрий, коли вона скінчиться | Your game is still on. Open your friend's link once it ends |

### 4.135 Старт, коли когось немає на зв'язку ✎ v1.12

Аудит сценаріїв р5, група 1 (C-1, 27.12): хост тиснув «Старт», поки гість відновлював зв'язок, і на місце гостя без попередження сідав бот. Тепер «Старт» спершу питає (З365), а місце того, кого немає, чекає на нього: поки його немає, грає бот-підміна (З366). ✎ v1.12 (сценарний аудит р6, група 1, L-3; З404): коли немає однієї людини, пояснення в однині (`ui.room.startAwayWhyOne`).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.startAwayAsk` | Не на зв'язку: {nicks} | Not connected: {nicks} |
| `ui.room.startAwayWhy` | Якщо почати зараз, поки їх немає, за них гратиме бот. Повернувшись, вони сядуть на своє місце | If you start now, a bot plays for them while they are away. Back, they take their own seat |
| `ui.room.startAwayWhyOne` ✎ v1.12 | Якщо почати зараз, поки людини немає, за неї гратиме бот. Повернувшись, вона сяде на своє місце | If you start now, a bot plays for this player while they are away. Back, they take their own seat |
| `ui.room.startWait` | Зачекати | Wait |

### 4.136 Повернення з незавершеної оплати ✎ v1.12

Аудит сценаріїв р5, група 6 (L-3, 27.12): після «Скасувати» на сторінці оплати людина мовчки поверталась у «Скіни». Тепер «Скіни» один раз кажуть, що гроші не списано (кнопка `ui.shop.slowOk` «Зрозуміло»).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.shop.cancelledBack` | Оплату не завершено. Гроші не списано | The payment wasn't completed. You weren't charged |

### 4.148 Код переносу, код друга, ліга і порада в підсумках ✎ v1.12

Аудит зрозумілості р4 M16 (р3 M19), 27.12. Код переносу стояв дрібно в рядку, без «Копіювати», і не казав, де його вводити (3 з 3). Тепер код великим поруч із «Копіювати» (`ui.friends.copy` / `ui.friends.copied`), під ним рядок `ui.settings.transfer.code` як був і новий `ui.settings.transfer.where` у таблиці налаштувань вище. Там же код друга (р4 M17, 2 з 2): біля «Запросити» підказка казала «У гру кличуть кодом кімнати», і її читали як «цим кодом кличуть у гру». Тепер `ui.friends.myCodeHint` каже прямо, що це не код кімнати. І підсумки (утримання р3 L1): гравець без жодного рівня бачив «Наступного разу збери групу», навіть коли група вже його і поруч щойно було досягнення «Перша група». Тепер у такому разі порада `ui.why.tip.build`. Ліга (р4 M14, 3 з 3): правила стояли стіною. Тепер видно одне речення `ui.league.rule`, а `ui.league.counts` згорнуто під `ui.league.more`. Рекомендоване, прийнято за дорученням Pasha (spec §25 З442).

### 4.149 Чому XP ×0,6 після партії з ботами ✎ v1.12

Утримання р3 L7, 27.12. Четверта за день партія лише з ботами давала 60 % XP, а підсумки не казали чому (meta-game §2.2, ×0,6). Тепер, коли саме цей множник зменшив XP, під XP стоїть `ui.results.xpBotsDay` замість `ui.results.xpShort`. Рекомендоване, прийнято за дорученням Pasha (spec §25 З443).

### 4.145 Відкладені дрібниці партії: хто вийшов, своє майно, порада ✎ v1.12

Аудит зрозумілості р4 (L6, L8), сценарний аудит р5 групи 2 (L-8), повторний аудит UI р7 (L9), 27.12. Картка «Грати далі» казала «Суперник вийшов», хоча пішли двоє; аукціон власного майна банкрута підписувався «Банкрутство: Ти»; порада після поразки «Обмін рятує: …» звучала як докір (новий текст `ui.why.tip.trade` у §4 вище). Рекомендоване, прийнято за дорученням Pasha (spec §25 З421).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.playOn.textMany` | Суперники вийшли: дограй проти ботів, щоб партія зарахувалась | Your opponents left: play on against bots so the game counts |
| `ui.auction.why.liquidationOwn` | Твоє майно після банкрутства. Ставить кожен, платить лише переможець | Your property after bankruptcy. Anyone bids, only the winner pays |

### 4.200 «Трамвайне депо» і «Лінія передач» замість «Залізниці» і «Енергомережі» ✎ v1.12

Рішення Pasha (картка, 27.12): дві клітинки інфраструктури укр-скіна нагадували залізницю й електрокомпанію класичної гри. Нові назви (повна й коротка збігаються) стоять у таблиці §5.2 і в пакеті ua 1.1.1: клітинка 5 «Трамвайне депо» / "Tram Depot", клітинка 21 «Лінія передач» / "Pylon Line". Ключі, ціни, правила й малюнки без змін (spec §25 З502).

### 4.180 Підказка обміну без відмінка імені ✎ v1.12

Повторний аудит UI р9 L3, відкладений Low I04, 27.12. У підказці «Запропонувати Оля: 70 за …» ім'я стояло в називному відмінку після дієслова, а відмінювати довільні ніки гра не може. Тепер ім'я стоїть першим: `hint.L04.offer` «{nick}: запропонувати {amount} за «{cell}»» і `hint.L04.swap` «{nick}: запропонувати обмін на «{cell}»» (у таблиці §4 вище). EN без змін. Рекомендоване, прийнято за дорученням Pasha (spec §25 З474).

### 4.157 Причини, чому не пускає в кімнату ✎ v1.12

Сценарні аудити р7 гр. 3, р5 гр. 1–2, р6 гр. 3, аудит мережі р7, 27.12. Посилання друга в ту саму партію, де ти вже граєш, казало «Твоя партія ще йде. Посилання друга відкрий, коли вона скінчиться». Тепер сервер на `GET /api/me/match?code=` каже, що код веде в цю саму партію, і головна показує `ui.room.linkSameMatch`. Рекомендоване, прийнято за дорученням Pasha (spec §25 З446).

### 4.156 Вибір на картці за часом видно всім ✎ v1.12

Сценарний аудит р3 групи 2 L-8, 27.12. Коли час на картці з вибором виходив, тост «Час вийшов: обрано …» бачив лише той, за кого вибрали, а решта не знала, що вибір зробила гра. Тепер решта бачить `ui.toast.timeout.card.others` (у таблиці §4.12). Рекомендоване, прийнято за дорученням Pasha (spec §25 З445).

### 4.159 Посилання партії, з якої ти вийшов ✎ v1.12

Сценарний аудит р5 групи 2 L-5, 27.12. Хто сам вийшов з партії («Вийти») і знову відкрив її посилання, читав «Партія вже йде. Попроси друга покликати тебе на місце бота», пораду для того, хто в партії не грав. Тепер цей пристрій пам'ятає код покинутої партії (до 2 год), і головна пише `ui.room.startedLeft`. Рекомендоване, прийнято за дорученням Pasha (spec §25 З449).

### 4.158 Що відхилено, де прив'язати вхід, нагорода рівня на хабі ✎ v1.12

Відкладені Low, 27.12. Після відмови в обміні тост казав лише «Відхилено: {nick}», тож не було ясно, що саме відхилено (аудит зрозумілості р4 L2): тепер `ui.trade.rejected` «{nick} відхиляє твій обмін…» (§6.7). Гість у підсумках читав «прив'яжи вхід» і не знав де (UI р6 персони L4): тепер `ui.results.leagueSkip.guest` закінчується «…у Профілі». Картка «Поки тебе не було» з новим рівнем тепер показує й нагороду рівня з кнопкою «Вдягнути», як у підсумках (утримання р3 L3); нових ключів немає. Рекомендоване, прийнято за дорученням Pasha; закомічені тести змінено за карткою Pasha (spec §25 З447).

### 4.160 Посилання друга не відкрилось, своя кімната лишилась ✎ v1.12

Сценарний аудит р5 групи 1 L-4, 27.12. Своя порожня кімната очікування закривалась, коли посилання друга вело в повну чи вже почату кімнату, і гравець опинявся на головній без своєї кімнати. Тепер кімната друга спершу приймає, і лише потім гра виходить зі своєї; при відмові в своїй кімнаті рядок причини (як на головній, §6.2) і `ui.room.linkKeptRoom`. Рекомендоване, прийнято за дорученням Pasha (spec §25 З481).

### 4.155 Нагорода біля цілі і безплатна заміна ✎ v1.12

Аудит зрозумілості р4 M18 (р3 M21), 27.12. Біля цілі не було видно нагороди, а «Замінити» не казало, чи це безплатно. Тепер біля лічильника відкритої цілі стоїть `ui.goals.reward` (XP за ціль віддає сервер у `GET /api/goals`, поле `goalXp`), а під списком, поки заміна ще можлива, рядок `ui.goals.replaceFree`. Рекомендоване, прийнято за дорученням Pasha (spec §25 З444).

### 4.146 Хто поза грою і чиє майно на аукціоні ✎ v1.12

Відкладені Medium/Low, група «б» (27.12): на чипі того, хто здався чи збанкрутував, був лише нуль; аукціон майна того, хто здався, підписувався «Майно банкрута». Інші правки цього кроку (черга карток, додатковий раунд, обмін, карантин, подія острова) позначено ✎ v1.12 у їхніх рядках вище. Рекомендоване, прийнято за дорученням Pasha; закомічені тести змінено за його рішенням 27.12 (spec §25 З422).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hud.out` (без роду гравця; `ui.hud.left` лишається для «Вийти») | поза грою | out |
| `ui.auction.why.surrenderOf` | Здача: {nick}. Ставить кожен, платить лише переможець | Gave up: {nick}. Anyone bids, only the winner pays |
| `ui.auction.why.surrenderOwn` | Твоє майно після здачі. Ставить кожен, платить лише переможець | Your property after giving up. Anyone bids, only the winner pays |

### 4.170 Реванш: ти вже в ньому, скільки лишилось, обрив на старті ✎ v1.12

Відкладені Medium і Low, B04 і C07 (27.12). Після натискання «Реванш» кнопка сіріла й читалась як вимкнена; тепер вона каже `ui.results.rematchJoined`. До першого голосу під кнопкою йде відлік `ui.results.rematchOpen` (без відомого часу кінця лишається `ui.results.rematchHow`). На підсумках кнопка запрошення називається `ui.rematchTogether.add`, щоб не плутати її з «Реванш» (у меню партії й на картці бота лишається `ui.rematchTogether.button`). Якщо зв'язок зник, коли реванш почався, екран `ui.results.rematchHold` сам повертає в нього. Рекомендоване, прийнято за дорученням Pasha (spec §25 З461, З463).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.results.rematchJoined` | Ти в реванші | You're in the rematch |
| `ui.results.rematchOpen` | Реванш можна обрати ще {time} | Rematch is open for {time} more |
| `ui.rematchTogether.add` | Додати ще друга | Add another friend |
| `ui.results.rematchHold` | Реванш уже почався, твоє місце збережено. Повернемо тебе, щойно з'явиться зв'язок | The rematch has started and your seat is kept. You'll be back in as soon as there's a connection |

### 4.171 Борг за часом: що продано й заставлено ✎ v1.12

Відкладені Medium і Low, B05 (27.12). «Борг закрито автоматично» не казало, що саме пішло. Тепер тост називає до двох полів кожного виду. Без продажу чи застави лишаються рядки `ui.toast.timeout.debt` з §4.12. Рекомендоване, прийнято за дорученням Pasha (spec §25 З462).

| Ключ | Коли | Тобі UK | Тобі EN | Іншим UK | Others EN |
| --- | --- | --- | --- | --- | --- |
| `ui.toast.timeout.debtRaised` | Тайм-аут боргу, гра продала рівні чи заставила майно | Борг закрито: {what} | Debt settled: {what} | Борг закрито за {nick}: {what} | Debt settled for {nick}: {what} |

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.debt.raised.sold` | продано рівні: {cells} | levels sold: {cells} |
| `ui.debt.raised.pledged` | заставлено: {cells} | mortgaged: {cells} |
| `ui.debt.raised.more` | {cells} і ще {count} | {cells} and {count} more |

### 4.172 Кімната: менше часів на виду ✎ v1.12

Відкладені Medium і Low, C25 (27.12). У налаштуваннях кімнати на виду лишаються тривалість гри, «Годинник партії» і «Без таймерів»; «Час на хід», «Запас» і темпи згорнуто під `ui.room.more`, поруч названо увімкнений темп. Рекомендоване, погоджено Pasha (spec §25 З465).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.more` | Додатково | More settings |

### 4.173 Реванш разом: друг і стіл бачать одне одного ✎ v1.12

Відкладені Medium і Low, C03 (27.12). Друг, якого покликали в реванш, бачив «Партія друга ще йде», хоча вона вже скінчилась, і жодного імені; решта столу не знала, що він прийде. Тепер він бачить, хто за столом, а після кінця партії `ui.rematchTogether.ended` і скільки лишилось; стіл бачить на підсумках `ui.results.rematchGuests` (`ui.rematchTogether.friend`, коли імені не знаємо). Рекомендоване, прийнято за дорученням Pasha (spec §25 З466).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.rematchTogether.ended` | Партія скінчилась. Чекаємо, хто обере реванш | The game is over. Waiting for players to pick the rematch |
| `ui.rematchTogether.table` | За столом: {names} | At the table: {names} |
| `ui.rematchTogether.left` | Лишилось {time} | {time} left |
| `ui.rematchTogether.friend` | друг за посиланням | a friend with the link |
| `ui.results.rematchGuests` | До реваншу долучиться: {names} | Joining the rematch: {names} |

### 4.174 Картка купівлі під «Моїм майном» ✎ v1.12

Відкладені Medium і Low, A15 (27.12). На телефоні «Бракує … · Заставити або продати» відкриває «Моє майно» поверх картки купівлі, і скільки бракує, вже не видно. Тепер над списком стоїть `ui.buy.gap`, а коли суми досить, `ui.buy.gapDone`. Рекомендоване, прийнято за дорученням Pasha (spec §25 З467).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.buy.gap` | До покупки бракує {amount} · {cell} | {amount} short to buy · {cell} |
| `ui.buy.gapDone` | Суми досить, можна купити · {cell} | Enough to buy now · {cell} |

### 4.147 Що бот зробив за тебе ✎ v1.12

Сценарний аудит р5 групи 3 (L-5), 27.12. Після обриву тост казав лише «бот зіграв за тебе ходів: 1», не кажучи, що саме. Рядок `ui.match.botPlayed` вище тепер показує, де це видно: у журналі, який після повернення дописано з історії кімнати. Рекомендоване, прийнято за дорученням Pasha (spec §25 З441).

### 4.210 Чому акаунт призупинено ✎ v1.12

Замінює «порушнику гра нічого не пише» з §4.102 (spec §25 З509, D769, 27.12). Картка на головному екрані весь час призупинення. Причина береться з виду скарги; хто скаржився і що записав оператор, гравець не бачить. `ui.account.suspended` лишається як відповідь на вхід у кімнату і запит у друзі.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.suspended.until` | Акаунт призупинено до {date}. Причина: {reason}. До цього часу не можна заходити в нові партії, надсилати запити в друзі й запрошення | Your account is suspended until {date}. Reason: {reason}. Until then you can't join new matches or send friend requests and invites |
| `ui.suspended.reason.nick` | нік, що порушує правила гри | a nickname that breaks the game rules |
| `ui.suspended.reason.contact` | небажані запити чи запрошення | unwanted friend requests or invites |
| `ui.suspended.reason.behavior` | поведінка в партії | behaviour in a match |
| `ui.suspended.reason.other` | порушення правил гри | breaking the game rules |
| `ui.suspended.appeal` | Якщо це помилка, напиши на {email} і вкажи нік з тегом. Рішення перегляне людина | If this is a mistake, write to {email} with your nickname and tag. A person will review the decision |

### 4.211 Рішення за твоєю скаргою ✎ v1.12

Картка на головному екрані того, хто скаржився, до «Зрозуміло» (`ui.account.ok`) або 30 днів (spec §25 З510, D770, 27.12). Ніка і заходу не називає: це дані іншого гравця.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.report.actioned` | Ми розглянули твою скаргу: порушення є, заходів ужито. Дякуємо! Питання: {email} | We reviewed your report: the rules were broken and we took action. Thank you! Questions: {email} |
| `ui.report.dismissed` | Ми розглянули твою скаргу: порушення правил не знайшли. Якщо це не так, напиши на {email} | We reviewed your report and found no broken rules. If you disagree, write to {email} |

### 4.218 Нова редакція Умов і Політики ✎ v1.12

Картка на головному екрані до «Зрозуміло» (`ui.account.ok`), раз на редакцію (spec §25 З513, D773, 28.12). `{terms}` і `{privacy}` — посилання з назвами `ui.legal.terms` і `ui.legal.privacy`, `{date}` — дата редакції. Рядок однаковий до й після цієї дати, тож про суттєві зміни можна сказати за 30 днів.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.legal.updated` | З {date} діє нова редакція документів: {terms} і {privacy}. Погоджуватися ще раз не потрібно | A new version applies from {date}: {terms} and {privacy}. You don't need to accept again |

### 4.219 Чому замінено нік ✎ v1.12

Замінює рядок §4.106 (spec §25 З514, D774, 28.12). Стоїть у «Профілі» до нового ніка і карткою на головному екрані до «Зрозуміло». Причина — правило про ніки з Умов, яке назвав модератор; хто скаржився і що записав модератор, гравець не бачить.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.profile.nickReplaced` | Нік замінила модерація. Причина: {reason}. Якщо це помилка, напиши на {email} і вкажи нік з тегом. Рішення перегляне людина | Moderation replaced your nickname. Reason: {reason}. If this is a mistake, write to {email} with your nickname and tag. A person will review the decision |
| `ui.profile.nickReplaced.insult` | образа чи погроза в ніку | an insult or a threat in the nickname |
| `ui.profile.nickReplaced.name` | чуже ім’я або бренд у ніку | someone else’s name or a brand in the nickname |
| `ui.profile.nickReplaced.ad` | реклама в ніку | advertising in the nickname |
| `ui.profile.nickReplaced.staff` | нік видавав себе за нашу команду | the nickname pretended to be our team |
| `ui.profile.nickReplaced.other` | нік порушував правила гри | the nickname broke the game rules |

### 4.220 Пробний застосунок: вхід через Google ✎ v1.12

Рядок у формі входу поштою, лише в пробному застосунку для Android і Mac (spec §25 З515, D775, 28.12): Google не дає входити у вбудованому вікні, тож кнопки Google там немає. Від версії застосунку 1.1 кнопка є (§4.221), і цього рядка там не видно.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.account.appGoogle` | У застосунку немає входу через Google: зроби це в браузері на play.rollisle.com. Щоб перенести гру сюди, натисни там у Налаштуваннях «Перейти на інший пристрій» і введи код тут | There is no Google sign-in in the app: do it in a browser at play.rollisle.com. To move your game here, tap “Move to another device” in Settings there and enter the code here |

### 4.221 Пробний застосунок: повернення з Google ✎ v1.12

Сторінка в браузері після вибору акаунта Google, коли вхід почато в застосунку (spec §25 З531, D791, 28.12). Вона сама відкриває застосунок; кнопка потрібна, якщо браузер не дозволив. Чи вдався вхід, каже застосунок. Мова за браузером: українська або англійська. Тексти стоять у `packages/client/public/app-return.js`, бо сторінка відкривається без гри.

| Де | UK | EN |
| --- | --- | --- |
| Заголовок | Повернись у застосунок Rollisle | Go back to the Rollisle app |
| Рядок | Вхід завершиться там. Цю вкладку можна закрити | You'll finish signing in there. You can close this tab |
| Кнопка | Відкрити Rollisle | Open Rollisle |

### 4.340 Новіша версія застосунку ✎ v1.12

Spec §25 З760, З761 (28.12). `ui.appUpdate.*`: картка в Налаштуваннях, лише в застосунку, встановленому файлом, і лише коли є новіший файл і публічне місце, де його взяти (зараз місця немає, тож ніхто її не бачить). `ui.appOld.text`: замість `ui.oldBrowser.text` у застосунку, чий вбудований браузер старіший за мінімум гри (§4.34); той самий текст у заставці `index.html`. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.appUpdate.title` | Є новіша версія застосунку | A newer app version is out |
| `ui.appUpdate.note` | Застосунок сам не оновлюється. Встанови новий поверх старого: прогрес залишиться | The app doesn't update itself. Install the new one over the old one: your progress stays |
| `ui.appOld.text` | Цей застосунок застарів, і гра в ньому може не працювати. Відкрий play.rollisle.com у браузері й увійди тим самим входом. | This app is out of date, so the game may not work in it. Open play.rollisle.com in a browser and sign in the same way. |

### 4.245 Поле «Далека колонія» ✎ v1.12

Назва поля в «Скіни», кімнаті й картці запрошення (spec §25 З550, D810, 28.12). Тексти самого скіна (клітинки, картки, персонажі, терміни) стоять у [space-skin.md](space-skin.md).

| Ключ | UK | EN |
| --- | --- | --- |
| `invite.og.skin.space` | Далека колонія | Far Colony |

### 4.250 Сповіщення: пробний застосунок ✎ v1.12

Рядок у групі «Сповіщення» в Налаштуваннях, лише в застосунку для Android і Mac (spec §25 З562, D822, 28.12): push туди ще не доходить (ADR 0010), тож кнопки там немає.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.push.app` | У застосунку сповіщень поки немає. Щоб знати, що друг кличе грати, увійди тим самим входом у браузері на play.rollisle.com і ввімкни їх там у Налаштуваннях | The app has no notifications yet. To know when a friend invites you, sign in the same way in a browser at play.rollisle.com and turn them on in Settings there |

### 4.310 Сповіщення: застосунки Mac і Windows ✎ v1.12

Рядок під перемикачем `ui.settings.push.yourTurn` у групі «Сповіщення», лише в застосунку для Mac і Windows від версії 0.3.0 (spec §25 З680, D940, 28.12): «Твій хід» він показує сам, а push туди не доходить. Android і старіші версії мають рядок §4.250. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.settings.push.appTurn` | Застосунок сповіщає лише про твій хід, коли вікно згорнуте. Щоб знати, що друг кличе грати, увійди тим самим входом у браузері на play.rollisle.com і ввімкни сповіщення там у Налаштуваннях | The app only tells you about your turn while its window is minimized. To know when a friend invites you, sign in the same way in a browser at play.rollisle.com and turn on notifications in Settings there |

### 4.265 Картинка з результатом партії ✎ v1.12

Кнопка «Поділитися» на підсумках і слова на картинці (spec §25 З590, D850, 28.12). На картинці немає жодного ніка, і свого теж. `{result}` = `ui.results.won` або `ui.results.placeTitle`, `{link}` = адреса гри. `ui.results.shareShow` бачить лише той, у кого не працює ні меню «Поділитися» з файлом, ні завантаження (застосунок Android до версії 0.3.0, вбудовані браузери месенджерів). Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.results.share` | Поділитися | Share |
| `ui.results.shareA11y` | Поділитися картинкою з результатом | Share a picture of your result |
| `ui.results.shareText` | Моя партія в Rollisle: {result}. Спробуй і ти: {link} | My Rollisle match: {result}. Try it too: {link} |
| `ui.results.shareField` | Поле «{skin}» | Board: {skin} |
| `ui.results.sharePlayers` | Гравців | Players |
| `ui.results.shareClock` | Час партії | Match time |
| `ui.results.shareSaved` | Картинка готова: надішли її друзям | Your picture is ready: send it to your friends |
| `ui.results.shareFailed` | Картинка не вийшла. Спробуй ще раз | The picture did not work. Try again |
| `ui.results.shareShowTitle` | Твій результат | Your result |
| `ui.results.shareShow` | Звідси картинку не надіслати: зроби знімок екрана й додай до нього посилання на гру | The picture can’t be sent from here: take a screenshot and add the game link to it |
| `ui.results.shareLink` | Надіслати посилання | Send the link |

### 4.280 Поле «Мідна гавань» ✎ v1.12

Назва поля в «Скіни», кімнаті й картці запрошення (spec §25 З620, D880, 28.12). Тексти самого скіна (клітинки, картки, персонажі, терміни) стоять у [steam-skin.md](steam-skin.md).

| Ключ | UK | EN |
| --- | --- | --- |
| `invite.og.skin.steam` | Мідна гавань | Copper Haven |

### 4.290 Як складалася партія ✎ v1.12

Картка на підсумках (spec §25 З640, D900, 28.12): капітал кожного по раундах і до трьох моментів, що пояснюють результат. Перед моментом стоїть `ui.plan.round`. `{group}` і `{cell}` = назви з поля, `{when}` = `ui.plan.round` або `ui.story.start`. Дієслова в теперішньому часі, щоб не вгадувати рід гравця. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.story.title` | Як складалася партія | How the match went |
| `ui.story.start` | Початок партії | Start of the match |
| `ui.story.capitalAt` | Капітал: {when} | Net worth: {when} |
| `ui.story.slider` | Раунд на графіку | Round on the chart |
| `ui.story.lead.you` | Ти попереду, і вже до кінця | You take the lead and keep it to the end |
| `ui.story.lead.other` | Попереду {nick}, і вже до кінця | {nick} takes the lead and keeps it to the end |
| `ui.story.group.you` | Уся група «{group}» твоя: {amount} ренти за партію | You own all of {group}: {amount} in rent over the match |
| `ui.story.group.other` | {nick} має всю групу «{group}»: {amount} ренти за партію | {nick} owns all of {group}: {amount} in rent over the match |
| `ui.story.paid` | Твоя найдорожча рента: {cell}, {amount}. Отримує {nick} | Your most expensive rent: {cell}, {amount}. Paid to {nick} |
| `ui.story.got` | Найбільша рента для тебе: {cell}, {amount}. Платить {nick} | Your biggest rent received: {cell}, {amount}. Paid by {nick} |
| `ui.story.bankrupt` | Твоє банкрутство | You go bankrupt |
| `ui.story.surrender` | Ти здаєшся | You surrender |

### 4.295 Твоя статистика в профілі ✎ v1.12

Блок у «Профілі» над «Останніми партіями» (spec §25 З650, D910, 28.12). Числа бачить лише сам гравець. Назва ролі = `role.*.name`. `ui.profile.stats.empty` стоїть замість чисел, доки немає жодної дограної партії. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.profile.stats.title` | Твоя статистика | Your stats |
| `ui.profile.stats.empty` | Дограй першу партію, і тут з’являться твої перемоги, улюблена роль і рента | Finish your first match to see your wins, favourite role and rent here |
| `ui.profile.stats.matches` | Дограні партії | Matches finished |
| `ui.profile.stats.wins` | Перемоги | Wins |
| `ui.profile.stats.role` | Улюблена роль | Favourite role |
| `ui.profile.stats.rents` | Скільки разів тобі платили ренту | Times you were paid rent |

### 4.296 Найбільша рента у статистиці ✎ v1.12

Ще одне число в блоці §4.295 (spec §25 З651, D911, 29.12): найбільша рента, яку гравцеві заплатили одним платежем. Без такого платежу рядка немає. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.profile.stats.topRent` | Найбільша рента за раз | Biggest rent at once |

### 4.300 QR-код кімнати ✎ v1.12

Кнопка в кімнаті очікування поруч із «Поділитися» і вікно з кодом для друзів, що сидять поруч (spec §25 З660, D920, 28.12). Під кодом стоїть `ui.room.peopleCount`. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.room.qr` | QR-код | QR code |
| `ui.room.qrTitle` | QR-код кімнати | Room QR code |
| `ui.room.qrHow` | Хто наведе на нього камеру телефона, сяде на вільне місце | Whoever points a phone's camera at it takes an open seat |
| `ui.room.qrA11y` | QR-код із посиланням у кімнату {code} | QR code with the link to room {code} |

### 4.305 Повідомити про проблему ✎ v1.12

Рядок у «Допомозі» Налаштувань, у меню партії й на екрані збою (spec §25 З670, D930, 28.12). Дотик відкриває лист у пошті гравця з темою `ui.problem.subject`; тіло листа складають рядки від `ui.problem.what` до `ui.problem.error` (`ui.problem.match` лише коли в цій вкладці була партія, `ui.problem.error` лише на екрані збою). Після дотику під рядком видно `ui.problem.fallback`, адресу й той самий текст із кнопками копіювання; після копіювання кнопка каже `ui.friends.copied`. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.problem.title` | Повідомити про проблему | Report a problem |
| `ui.problem.subject` | Rollisle: проблема | Rollisle: problem |
| `ui.problem.what` | Що сталося: | What happened: |
| `ui.problem.details` | Дані для підтримки: | Details for support: |
| `ui.problem.version` | Версія гри: {value} | Game version: {value} |
| `ui.problem.device` | Пристрій: {value} | Device: {value} |
| `ui.problem.screen` | Екран: {value} | Screen: {value} |
| `ui.problem.match` | Партія: {value} | Match: {value} |
| `ui.problem.time` | Час: {value} | Time: {value} |
| `ui.problem.error` | Помилка: {value} | Error: {value} |
| `ui.problem.fallback` | Лист не відкрився? Скопіюй адресу й текст і надішли зі своєї пошти | No email opened? Copy the address and the text and send them from your own email |
| `ui.problem.address` | Адреса підтримки | Support address |
| `ui.problem.text` | Текст листа | Email text |
| `ui.problem.copyAddress` | Скопіювати адресу | Copy the address |
| `ui.problem.copyText` | Скопіювати текст | Copy the text |
| `ui.problem.copyFailed` | Не вдалося скопіювати. Виділи й скопіюй вручну | Couldn’t copy. Select and copy it yourself |
### 4.365 Вказано не той вік ✎ v1.12

Рядок у «Допомозі» в Налаштуваннях для гравця, який помилився роком на екрані віку (spec §25 З840, D1080, 28.12). Гостя й гравця з Google у листі не впізнати, тож гра дає код для листа. Рядок і відповідь однакові для всіх і не кажуть, яким гра вважає вік. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.age.wrong` | Вказано не той вік | Wrong age given |
| `ui.age.wrong.code` | Код: {code}. Діє до {date}, один раз | Code: {code}. Valid until {date}, once |
| `ui.age.wrong.how` | Напиши на {email}, що саме не так, і додай цей код: за ним ми знайдемо твій профіль. Якщо в акаунті є пошта, пиши з неї. Вік виправляє людина після листа | Email {email} to say what is wrong and include this code, so we can find your profile. If your account has an email address, write from it. A person corrects the age after your email |
| `ui.age.wrong.mail` | Відкрити лист | Open email |
| `ui.age.wrong.subject` | Rollisle: вік | Rollisle: age |
| `ui.age.wrong.letterCode` | Код: {code} | Code: {code} |
| `ui.age.wrong.letterWhat` | Що не так: | What is wrong: |
| `ui.age.wrong.rate` | Забагато кодів, спробуй за годину | Too many codes, try again in an hour |

### 4.315 Чужий хід у бічній панелі ✎ v1.12

Вкладка «Хід» на комп'ютері й планшеті боком, коли ходить хтось інший (spec §25 З702, D962, 28.12). `{names}` = імена через кому за порядком ходу; того, хто ходить зараз, називає `ui.turn.other`. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.panel.next` | Далі: {names} | Next: {names} |
| `ui.panel.nextThenYou` | Далі: {names}, потім ти | Next: {names}, then you |
| `ui.panel.nextIsYou` | Далі твій хід | You are next |

### 4.375 Застосунок для iPhone: дозвіл на збереження фото ✎ v1.12

Системне вікно iOS, коли гравець уперше зберігає картинку з результатом у «Фото» (spec §25 З860, D1100, 28.12). Текст лежить у застосунку (`apps/ios`, InfoPlist.strings), не в словниках клієнта.

| Де | UK | EN |
| --- | --- | --- |
| Дозвіл додавати до «Фото» | Щоб зберегти картинку з результатом партії. | To save the picture of your match result. |

### 4.320 Картка «Що нового» ✎ v1.12

Картка на хабі під «Грати» (D67, §4.8, spec §25 З720, D980, 28.12): до трьох рядків про те, що вже є в грі, кожен одним дотиком відкриває свій екран (`fields` «Скіни», `music` Налаштування, `story` Профіль). Нова новина дістає свій рядок тут; рядок, що вже не новина, прибираємо. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.news.title` | Що нового | What's new |
| `ui.news.ok` | Зрозуміло | Got it |
| `ui.news.fields` | Нові поля: чарівний острів, космос і парове місто | New boards: a magic isle, space and a steam town |
| `ui.news.music` | У грі є музика, своя для кожного поля | The game has music now, its own for each board |
| `ui.news.story` | Твоя статистика в Профілі, історія партії на підсумках | Your stats in Profile, the story of a match on its results |
### 4.330 Вибір поля ✎ v1.12

Рядок із малюнком поля в шторці «Грати» й у кімнаті очікування та вікно «Обери поле» (spec §25 З740, D1000, 28.12). Назва поля в рядку це `ui.room.field`, назви полів `invite.og.skin.*`. «Випадкове» є і в «Скіни → Поле». Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.field.title` | Обери поле | Choose a board |
| `ui.field.change` | Змінити | Change |
| `ui.field.changeA11y` | Змінити поле | Change the board |
| `ui.field.random` | Випадкове | Random |
| `ui.field.randomDesc` | Щоразу інше | A new one every time |
| `ui.field.randomOn` | Обрано випадково | Picked at random |

### 4.325 «Зіграти ще раз разом» ✎ v1.12

Плитка на хабі, що одним дотиком відкриває кімнату й кличе друзів з останньої спільної партії (spec §25 З730, D990, 28.12). `{nicks}` = ніки друзів через кому, лише тих, кого зараз можна запросити. У кімнаті далі каже `ui.friends.invitedTo` з усіма, кому запрошення пішло. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.hub.company` | Зіграти ще раз разом | Play together again |
| `ui.hub.companyWho` | Покликати: {nicks} | Invite: {nicks} |

### 4.335 Минула партія в профілі ✎ v1.12

Аркуш, що відкривається з рядка «Останніх партій» (spec §25 З750, D1010, 28.12). Заголовок, XP, дата й компанія ті самі, що в рядку; місце = `ui.results.leader`, графік і моменти = §4.290. Бот = `ui.player.bot`; хто видалив акаунт або з ким є блокування = `ui.react.player`. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.profile.match.seats` | Місця | Standings |
| `ui.profile.match.failed` | Партія не відкрилася. Перевір зв'язок і спробуй ще раз | The match did not open. Check your connection and try again |

### 4.345 Перегляд партії хід за ходом ✎ v1.12

Кнопка `ui.replay.open` в аркуші минулої партії й екран, що з неї відкривається (spec §25 З790, D1030, 28.12). Де перегляду немає, замість кнопки стоїть `ui.replay.gone` або `ui.replay.rules`. Перший крок = `ui.story.start`, раунд = `ui.plan.round`, моменти = §4.290, події ходу ті самі, що в журналі партії. Рекомендоване, прийнято за дорученням Pasha.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.replay.open` | Переглянути партію | Watch the match |
| `ui.replay.title` | Перегляд партії | Match replay |
| `ui.replay.turn` | Хід {n} з {total} | Turn {n} of {total} |
| `ui.replay.end` | Кінець партії | End of the match |
| `ui.replay.next` | Наступний хід | Next turn |
| `ui.replay.prev` | Попередній хід | Previous turn |
| `ui.replay.play` | Програвати | Play |
| `ui.replay.pause` | Пауза | Pause |
| `ui.replay.slider` | Хід партії | Turn of the match |
| `ui.replay.moments` | Переломні моменти | Turning points |
| `ui.replay.gone` | Переглянути партію хід за ходом можна протягом 30 днів. Далі лишається тільки підсумок | A match can be watched turn by turn for 30 days. After that only its summary stays |
| `ui.replay.rules` | Відтоді правила гри оновилися, тож точно показати цю партію хід за ходом уже не можна | The rules of the game have been updated since, so this match can no longer be shown exactly turn by turn |
| `ui.replay.failed` | Перегляд не відкрився. Перевір зв'язок і спробуй ще раз | The replay did not open. Check your connection and try again |

## 5. Дані укр-скіна «Україна»

Чинні назви — spec v8 §15 (робочі, рішення Pasha 15.12); перевірка 18 назв у базах УКРНОІВІ і ЄДР ще попереду (D95), тож при перейменуванні міняємо лише рядки цієї таблиці. Тон: гумор, побут, традиції, без воєнної тематики.

### 5.1 Гроші

Назви валюти немає (`currency: none` у маніфесті, D198; рішення Р4). Сума показується числом за локаллю з нейтральним значком монети: без ₴, без літер і без слова «гривня». ICU-рядки сум не мають одиниць: «+{amount}», «Рента: {amount}». 🔵

### 5.2 Усі 32 клітинки

Коротка назва ≤14 символів стоїть на клітинці, у банерах і тостах; повна — у картці клітинки, глосарії й «Плані» (D172). Позиції інфраструктури взято в порядку списку spec §15. 🔵

| # | Тип | UK повна | UK коротка | EN full | EN short |
| --- | --- | --- | --- | --- | --- |
| 0 | Старт | Роздоріжжя | Роздоріжжя | Crossroads | Crossroads |
| 1 | A1 | Яблуневий хутір | Хутір ✎ v1.1 | Apple Homestead | Apple Farm |
| 2 | Подія | Чутки з базару | Чутки | Market Rumours | Rumours |
| 3 | A2 | Цукрова лавка | Цукрова лавка | Sugar Shop | Sugar Shop |
| 4 | A3 | Фонтанна набережна | Набережна | Fountain Embankment | Fountain Quay |
| 5 | Інфра 1 | Трамвайне депо | Трамвайне депо | Tram Depot | Tram Depot |
| 6 | Податок | Комуналка | Комуналка | Household Bills | Bills |
| 7 | Подія | Чутки з базару | Чутки | Market Rumours | Rumours |
| 8 | Затримка | Карантин документів | Карантин | Red Tape Hold | Red Tape |
| 9 | B1 | Кав'ярня «Під брамою» | Під брамою | Gateway Café | Gateway Café |
| 10 | B2 | Шоколадна кам'яниця | Шоколадня | Chocolate House | Chocolatier |
| 11 | B3 | Карпатська сироварня | Сироварня | Carpathian Creamery | Creamery |
| 12 | Інфра 2 | Морський порт | Морський порт | Seaport | Seaport |
| 13 | C1 | Медоварня «Бортник» | Медоварня | Wild Hive Meadery | Meadery |
| 14 | C2 | Поліський льон | Поліський льон | Polissia Linen | Polissia Linen |
| 15 | C3 | Дубова артіль | Дубова артіль | Oak Guild | Oak Guild |
| 16 | Ярмарок | Ярмарок | Ярмарок | Fair | Fair |
| 17 | D1 | Слобідська друкарня | Друкарня | Sloboda Press | Sloboda Press |
| 18 | Подія | Чутки з базару | Чутки | Market Rumours | Rumours |
| 19 | D2 | Сталевий плуг | Сталевий плуг | Steel Plough | Steel Plough |
| 20 | D3 | Код-слобода | Код-слобода | Code Sloboda | Code Sloboda |
| 21 | Інфра 3 | Лінія передач | Лінія передач | Pylon Line | Pylon Line |
| 22 | Податок | Плата за вивіску | За вивіску | Signboard Fee | Signboard Fee |
| 23 | Подія | Чутки з базару | Чутки | Market Rumours | Rumours |
| 24 | Відправка | Виклик до податкової | До податкової | Tax Office Summons | Tax Summons |
| 25 | E1 | Рибальня «Шаланда» | Шаланда | Fishing Boat Diner ✎ v1.1 | Fish Diner |
| 26 | E2 | Винарня «Лиман» | Винарня Лиман | Estuary Winery | Estuary Winery |
| 27 | E3 | Яхт-клуб «Маяк» | Яхт-клуб | Beacon Yacht Club | Yacht Club |
| 28 | Інфра 4 | Зв'язок | Зв'язок | Telecom | Telecom |
| 29 | F1 | Біолаб на Подолі | Біолаб | Podil Biolab | Podil Biolab |
| 30 | F2 | Фінтех «Каштан» | Фінтех Каштан | Chestnut Fintech | Chestnut Pay |
| 31 | F3 | Вежа над Дніпром | Дніпрова вежа | Dnipro Tower | Dnipro Tower |

Назви компаній перекладено за змістом, топоніми транслітеровано (Р4-К5). У v1.1: коротка назва клітинки 1 «Хутір» замість «Яблуневий двір», щоб не розходитися з повною (R8-4 L5); EN клітинки 25 за змістом (шаланда — рибальський човен), а не транслітерацією (L4). 🔵 Колода подій: «Чутки» / "Rumours". Картка-пропуск «Затримки» (#14): «Довідка» / "Clearance Slip". На «Карантині» не вживаємо «просто на екскурсії» і подібного (spec §15).

### 5.3 Групи

| Група | UK | EN | Місто (бейдж ≤14) |
| --- | --- | --- | --- |
| A | Поділля | Podillia | Вінниця / Vinnytsia |
| B | Галичина | Halychyna | Львів / Lviv |
| C | Полісся | Polissia | Чернігів / Chernihiv |
| D | Слобожанщина | Slobozhanshchyna | Харків / Kharkiv |
| E | Причорномор'я | Black Sea Coast | Одеса / Odesa |
| F | Наддніпрянщина | Dnipro Uplands | Київ / Kyiv |

Назви груп не стоять на клітинці, тож межа 14 символів для них не діє (як у нейтральному скіні). Для E і F EN дає зміст замість довгої транслітерації. 🔵

### 5.4 Стадії об'єкта (D204)

Обидва скіни: 1 — Оновлення / Refresh, 2 — Розквіт / In Bloom, 3 — Перлина острова / Island Gem. Позначка третьої стадії — зірка над будівлею, не прапорець (D170). Рядок «Флагман з прапорцем» у нейтральному скіні §4 замінюється цим.

### 5.5 Персонажі ролей

Персонаж з'являється на картці вибору ролі й у першому тості; тост при кожному спрацюванні називає роль, а не персонажа: «Логіст: +12» (D216).

| RoleId | UK: персонаж · репліка | EN: character · line |
| --- | --- | --- |
| builder | Степан, муляр · «Ще цеглинка — і стоїть!» | Stepan the Mason · "One more brick and it stands!" |
| negotiator | Оксана, крамарка · «Ну що, по руках?» | Oksana the Shopkeeper · "Shall we shake on it?" |
| auctioneer | Мирон, ведучий торгів · «Хто дасть більше?» | Myron the Auctioneer · "Any advance on that?" |
| logist | Василь, далекобійник · «Доставлено вчасно!» | Vasyl the Lorry Driver · "Delivered on time!" ✎ v1.1 |
| financier | Ірина, бухгалтерка · «Дебет з кредитом зійшлися.» | Iryna the Bookkeeper · "The books balance." |
| traveler | Марко, провідник · «Наступна зупинка — {cell.0}!» | Marko the Conductor · "Next stop: {cell.0}!" |

### 5.6 Колода «Чутки»: тексти UK і EN ✎ v1.1

**Одне джерело** (D246, R8-4 M4). UK-текст картки = рядок «Текст» таблиці design/event-deck.md (v7.1) дослівно; тут його не переписуємо. Цей розділ дає те, чого в колоді немає: назву, EN, варіанти, бейдж. Якщо текст треба змінити, змінюємо event-deck і переносимо сюди; CI порівнює `card.N.text` маніфесту з event-deck. Тексти v1 (#1 «Борщ», #14 «помилка в протоколі») прибрано: #14 саме той, що D216 велів переписати.

**Будова картки.** Назва (`card.N.title`, скін) · текст (`card.N.text`, скін) · рядок ефекту (`ui.card.*`, UX, числа з ядра, розділ 6) · варіанти (`card.N.opt1`, `opt2`, скін) · бейдж тривалої дії (`card.N.badge`, скін). Числа й назви клітинок стоять лише в рядку ефекту й варіантах; текст картки чисел не має. Перший варіант лівіше; варіант тайм-ауту UX позначає підписом `ui.card.default` «Обереться, коли мине час» / "Picked when time runs out" (раунд 2 u4 M2, 21.12: «За замовчуванням» не казало, що станеться). ✎ v1.10 (аудит сценаріїв r1, група 5 H3): замість підпису під варіантом під обома варіантами один рядок `ui.card.defaultOpt` з назвою варіанта, лише коли йде таймер; під кожним варіантом коротко, що він робить (`ui.card.what.*`).

| id | UK: назва · текст · ефект · варіанти | EN: title · text · effect · options |
| --- | --- | --- |
| 1 | **Путівник.** Твій кіоск потрапив у міський путівник. · +{amount} | **Guidebook.** Your kiosk made it into the city guidebook. · +{amount} |
| 2 | **Вареники.** Бабуся передала вареники і трохи грошей. · «Взяти {amount}» / «Тягнути ще картку» | **Varenyky.** Gran sent dumplings and a little cash. · "Take {amount}" / "Draw another card" |
| 3 | **Велосипед.** Старий велосипед знайшов покупця на барахолці. · +{amount} | **Old Bike.** Your old bike found a buyer at the flea market. · +{amount} |
| 4 | **Драбина.** Сусід позичив драбину і не повернув. · −{amount} | **Ladder.** A neighbour borrowed your ladder and never brought it back. · −{amount} |
| 5 | **Паркування.** Штраф за паркування біля ринку. · «Сплатити {amount}» / «Пропустити хід» | **Parking.** A parking ticket by the market. · "Pay {amount}" / "Skip a turn" |
| 6 | **Ремонт.** Ремонт пішов не за планом. · −{amount} | **Renovation.** The renovation went off plan. · −{amount} |
| 7 | **Торги на площі.** Гукни покупців! · Стеля {amount} · бонус банку {rules.squareBonusPct} · «Виставити власність» / «Не зараз» | **Square Auction.** Call the buyers! · Cap {amount} · bank bonus {rules.squareBonusPct} · "Auction a holding" / "Not now" |
| 8 | **Сусідська толока.** Усі прийшли допомогти. · Наступний рівень −{rules.tolokaDiscount} · бейдж «Толока» | **Street Work Day.** Everyone came to help. · Next level −{rules.tolokaDiscount} · badge "Work Day" |
| 9 | **Пором.** Пором через затоку якраз відходить. · {n, plural, one {+# клітинка} few {+# клітинки} many {+# клітинок} other {+# клітинки}} | **Ferry.** The ferry across the bay is just leaving. · {n, plural, one {+# space} other {+# spaces}} |
| 10 | **Тітка з Подолу.** Тітка з Подолу кличе в гості. · Рух: {cell} | **Auntie from Podil.** Auntie from Podil invites you over. · Move to: {cell} |
| 11 | **Час додому.** Час додому. · «Додому: {cell}» / «Лишитися: +{amount}» | **Time to Go Home.** Time to head home. · "Home: {cell}" / "Stay: +{amount}" |
| 12 | **Канцелярія.** Черга в канцелярії довша за вічність. · Пропускаєш наступний хід | **Paperwork.** The queue at the office is endless. · You skip your next turn |
| 13 | **Попутка.** Попутка! Сусід підвезе. · Кубик сусіда: {n} · {n, plural, one {+# клітинка} few {+# клітинки} many {+# клітинок} other {+# клітинки}} | **A Lift.** A lift! A neighbour will drive you. · Neighbour's die: {n} · {n, plural, one {+# space} other {+# spaces}} |
| 14 | **Юристка.** Сусідка-юристка оформила тобі довідку наперед. · «Зберегти: {term.pass}» / «Взяти {amount}» | **The Lawyer.** Your lawyer neighbour sorted your paperwork in advance. · "Keep: {term.pass}" / "Take {amount}" |
| G1 | **Сезон відпусток.** Сезон відпусток: усі в дорозі. · Рента інфраструктури ×{rules.g1Mult} · бейдж «Відпустки» | **Holiday Season.** Holiday season: everyone's travelling. · Infrastructure rent ×{rules.g1Mult} · badge "Holidays" |
| G2 | **Будівельний бум.** Будівельний бум. · Покращення −{rules.g2Discount} · бейдж «Бум» | **Building Boom.** A building boom. · Levels −{rules.g2Discount} · badge "Boom" |
| G3 | **Нові тарифи.** Нові тарифи. · Кожен платить {rules.g3Pct} готівки, не більше {amount} | **New Tariffs.** New tariffs. · Everyone pays {rules.g3Pct} of cash, up to {amount} |
| G4 | **Базарний день.** Базарний день. · Рента об'єктів ×{rules.g4Mult} · бейдж «Базар» | **Market Day.** Market day. · Property rent ×{rules.g4Mult} · badge "Market" |
| G5 | **Санітарний день.** Санітарний день на ринку. · Рента об'єктів ×{rules.g5Mult} · бейдж «Прибирання» | **Cleaning Day.** Cleaning day at the market. · Property rent ×{rules.g5Mult} · badge "Cleaning" |
| G6 | **День міста.** День міста. · Кожен отримує {amount} | **Town Day.** Town day. · Everyone gets {amount} |

- Для #10 `{cell}` = клітинка 29, для #11 = клітинка 0, за id (D95). `{cell}` лише після двокрапки (M6): «Рух: {cell}», «Додому: {cell}».
- **#13 без «кинь»** (D141, D215, R8-4 M5): гравець не кидає; запасний кубик з дії показується анімацією, `{n}` = його значення, і рядок ефекту з'являється після неї. Ключ `ui.card.extraDie`.
- **#14** (M6): «Зберегти: {term.pass}» замість «Взяти {term.pass}», бо назва пропуску стоїть у називному. Номінал пропуску в підказці варіанта: «Можна продати в обміні за {rules.jailPassValue}» / "Worth {rules.jailPassValue} in a trade".
- **#7** (L11): бонус банку і стелю показує рядок ефекту з ядра (`ui.card.squareAuction`), текст картки їх не пояснює. `{amount}` = стеля з engine, а не множник (L1).
- Тривалі глобальні: під рядком ефекту `ui.card.lasting` «До кінця наступного раунду» / "Until the end of next round".
- Коли назва й текст збігаються (G2, G3, G4, G6, #11), UX показує лише назву; текст лишається в маніфесті для скрінрідера й журналу.

**Ключі рядка ефекту** (UX, `ui.card.*`): `gain` «+{amount}», `pay` «−{amount}», `shift` і `extraDie` (plural вище), `moveTo` «Рух: {cell}», `skip` «Пропускаєш наступний хід», `discount` «Наступний рівень −{pct}», `squareAuction`, `globalInfraMult`, `globalPropMult`, `globalUpgrade`, `globalPay`, `globalGet`, `lasting`. Однакові для обох скінів. 🔵

## 6. Числа в текстах: плейсхолдери з ядра і кімнати (M16) ✎ v1.1

Жоден рядок скіна чи UX не містить числа правила. Число правила приходить з `RulesetConfig` ядра як `{rules.*}`, число таймера чи ліміту — з налаштувань кімнати як `{room.*}` або `{limit}` (таймери не живуть у `RulesetConfig`, engine-draft §0, §5). Якщо правило зміниться, тексти не правимо. Значення нижче — spec v8 і engine-draft ✎ v8. 🔵

**Формат** (R8-4 M3 в). Значення плейсхолдера — голе число, без «×» і «%». Знак дає рядок: множник пишемо «×{rules.groupRentMult}» (число за локаллю: «×1,25» / "×1.25"); частку — `{rules.fairDiscount, number, percent}` з 0.25 → «25%»; знижку — «−{rules.fairDiscount}». Тому «××2» більше неможливе. У таблицях документа для читабельності плейсхолдер скорочено до `{rules.fairDiscount}`.

**Цифри «1» і «3» у правилах** («не більше 1 власності», «1 рівень за коло», «до 3 рівнів», «до 3 ходів») у маніфесті теж плейсхолдери: `{rules.maxHoldingsPerSide}`, `{rules.levelsPerRound}`, `{rules.maxLevels}`, `{rules.jailMaxTries}`; у документі показано значення.

### 6.1 `rules.*` → поле engine (R8-4 M3 а, б)

| Плейсхолдер | Значення v8 | Поле `RulesetConfig` (engine-draft §1) | Де вживається |
| --- | --- | --- | --- |
| `{rules.startCash}` | 1800 | `startCash` (+ `startCashStepPerSeat`) | «Як грати» |
| `{rules.startBonus}` | 240 | `passStartBonus` | Глосарій 10, приклад Мандрівника |
| `{rules.groupRentMult}` | 2 | `groupRentMultiplier` | Глосарій 2, L04, «Чому так сталося» |
| `{rules.maxLevels}` | 3 | `levelRentMultipliers.length` | Глосарій 5, картка правил 2, «3 відмінності» |
| `{rules.levelRentMult3}` | 24 | `levelRentMultipliers[2]` | Глосарій 5, L06 |
| `{rules.levelsPerRound}` | 1 | `levelCooldownTurns = 'activeSeats'` (1 рівень на об'єкт за коло) | L07, «3 відмінності», «Нагадаємо» |
| `{rules.mortgagePct}` | 0.5 | `mortgagePct` | Глосарій 6 |
| `{rules.redeemFeePct}` | 0.1 | `redeemFeePctOfNominal` | Глосарій 6, екран отримання заставленого (D50) |
| `{rules.upgradeSalePct}` | 0.5 | `upgradeSalePct` | Глосарій 18, екран боргу |
| `{rules.auctionStartPct}` | 0.5 | `auction.minBidPctOfNominal` | Глосарій 7, картка правил 3 |
| `{rules.taxFlat}`, `{rules.taxPct}` | 100, 0.1 | `tax.flat`, `tax.pctOfCash` | Глосарій 15 |
| `{rules.jailFine}` | 40 | `jailFine` | Глосарій 11, L10, UX §6.6 |
| `{rules.jailMaxTries}` | 3 | `jailMaxTurns` | Глосарій 11, UX «Спроба {n} з {rules.jailMaxTries}» |
| `{rules.jailPassValue}` | 40 | `jailFine` (номінал пропуску = штраф, D34, D126) | Глосарій 18, підказка #14 |
| `{rules.fairDiscount}` | 0.25 | `fairUpgradeDiscountPct` | Глосарій 12, L11, `{term.fair}` у UX |
| `{rules.tradeMinShare}` | 0.67 | `trade.minReceivePctOfGiven` | Глосарій 9, «3 відмінності», «Обмін нерівний» |
| `{rules.maxHoldingsPerSide}` | 1 | — константа (інваріант 10); 🔵 пропозиція поля `trade.maxHoldingsPerSide` | Глосарій 8, L05, картки 4.3–4.5 |
| `{rules.builderDiscount}` | 0.15 | `roles.builder.upgradeDiscountPct` | Глосарій 16, `onb.first.role`, роль |
| `{rules.negotiatorTradesPerPair}`, `{rules.negotiatorOfferSec}` | 3, 60 | `roles.negotiator.maxTradesPerPair`, `.offerTtlSec` | Роль |
| `{rules.auctioneerDiscount}` | 0.1 | `roles.auctioneer.auctionPayDiscountPct` | Роль |
| `{rules.logistInfraBonus}` | 0.25 | `roles.logist.infraRentBonusPct` | Роль |
| `{rules.financierMortgagePct}` | 0.6 | `roles.financier.mortgagePct` | Роль |
| `{rules.tolokaDiscount}` | 0.25 | `deck['8'].effect.pct` | Картка #8 (обидва скіни), бейдж у кошику |
| `{rules.squareBonusPct}` | 0.1 | `deck['7'].effect.bonusPct` | Картка #7 |
| `{rules.g1Mult}` | 2 | `G1 infraRentMult.mult` | G1 |
| `{rules.g2Discount}` | 0.25 | 1 − `G2 upgradePriceMult.mult` | G2 |
| `{rules.g3Pct}` | 0.03 | `G3 eachPaysPctCash.pct` (межа `cap` → `{amount}`) | G3 |
| `{rules.g4Mult}`, `{rules.g5Mult}` | 1.25, 0.75 | `propertyRentMult.mult` | G4, G5 |

`{n}` у #9 = `deck['9'].effect.steps` (8). Ключа `{rules.priceCapMult}` більше немає: стелю ціни показуємо сумою з engine `{amount}`, бо правило 67% і floor(1,49×) розходяться на 1 для номіналів 110 і 240 (R8-4 L1). CI: ключ `rules.*`, не вжитий у жодному рядку, або вжитий, але відсутній у цій таблиці, — помилка (M3 г).

### 6.2 `room.*` і `{limit}` (налаштування кімнати)

| Плейсхолдер | Значення v8 | Поле (`RoomSettings` або таблиця таймерів engine-draft §5) | Де вживається |
| --- | --- | --- | --- |
| `{limit}` | 40; «Перша гра» 20; «Навчальний темп» 20/25 | `matchLimitMin` | «Мета», картки правил, «Твоя ситуація», глосарій 19 |
| `{room.defaultLimitMin}` | 40 | дефолт нової кімнати | `{limit}` поза партією (розділ 4) |
| `{room.debtSec}` | 45; 60 у «Навчальному»; ×2 у «Спокійному» | `debtTimerSec` | Глосарій 17, екран боргу |
| `{room.postSpareTurnSec}` | 12; 24 у темпах | таймер ходу після «Запасу» (D219) | Глосарій 20, `bankLow`, `spareOut` |
| `{room.realMin}` ✎ v1.2 | 60 (40 хв, звичайний); 50 («Навчальний», 20 хв); 90 («Спокійний», 40 хв) | рахує клієнт: `matchLimitMin` × коефіцієнт темпу (звичайний 1,5; «Навчальний» 2,45; «Спокійний» 2,3; D254), округлення до 5 хв | Розділ 4.13 |
| `{room.freeDecisionSec}` | 12 | `matchClockStepCapSec` | «Як грати» |
| `{room.turnStepSec}`, `{room.reserveSec}` | 30, 60 | `turnTimerSec`, `reserveSec` | «Як грати», налаштування кімнати |
| `{room.tradeTtlSec}`, `{room.tradeCooldownSec}` | 30, 20 | `tradeTtlSec`, `tradeCooldownSec` | Картка обміну |

Суми, що залежать від стану (рента, ×R, податок, стеля 283, бонус Мандрівника), ядро рахує саме і дає як `{amount}`.

### 6.3 Нейтральний скін: рядки, які замінюються (neutral-skin.md §2, §5)

Правило те саме, що для укр-скіна: числа й назви клітинок лише в рядку ефекту й варіантах, текст картки без роду, `{cell}` і `{term.*}` лише в називному. Рядок ефекту й `ui.card.*` спільні (розділ 5.6). ✎ v1.1 — нові рядки R8-4 M5, M6, M15, L9, L13.

| Де | Було | Стає UK | Becomes EN |
| --- | --- | --- | --- |
| §2, клітинка 16 | один рівень на 25% дешевше | Свіжі дошки: один рівень −{rules.fairDiscount}. | Fresh timber: one level −{rules.fairDiscount}. |
| #1 | Твоя риба перемогла на конкурсі | Рибний ринок забрав увесь твій улов. · +{amount} | The fish market bought your whole catch. · +{amount} |
| #3 ✎ | Ти продав бурштин, знайдений на пляжі | Бурштин з пляжу знайшов покупця. · +{amount} | Amber from the beach found a buyer. · +{amount} |
| #8 | на 25% дешевше | Сусіди прийшли з молотками. · Наступний рівень −{rules.tolokaDiscount} · бейдж «Допомога» ✎ | Neighbours turn up with hammers. · Next level −{rules.tolokaDiscount} · badge "Helping Hands" |
| #9 | на 8 клітинок уперед | Дельфіни штовхають твій човен. · {n, plural, one {+# клітинка} few {+# клітинки} many {+# клітинок} other {+# клітинки}} | A pod of dolphins pushes your boat. · {n, plural, one {+# space} other {+# spaces}} |
| #10 ✎ | Тебе кличуть на {cell}. Рушай просто зараз. | Тебе запрошують у гості просто зараз. · Рух: {cell} | You're invited over right now. · Move to: {cell} |
| #11 ✎ | «Повертайся на {cell}!» · «Плисти на {cell}» / «Лишитися і взяти {amount}» | «Повертайся додому!» · «Додому: {cell}» / «Лишитися: +{amount}» | "Come back home!" · "Home: {cell}" / "Stay: +{amount}" |
| #13 ✎ | Куля підхопила тебе: кинь ще один кубик і рушай. | Повітряна куля підхопила тебе. · Кубик вітру: {n} · {n, plural, one {+# клітинка} few {+# клітинки} many {+# клітинок} other {+# клітинки}} | A balloon picks you up. · Wind die: {n} · {n, plural, one {+# space} other {+# spaces}} |
| #14 ✎ | Ти впіймав попутний вітер. · «Зберегти: вийти зі Штилю без плати» / «Продати мапу вітрів за {amount}» | Вітер дме тобі в спину. · «Зберегти: {term.pass}» / «Продати мапу вітрів: {amount}» | The wind is at your back. · "Keep: {term.pass}" / "Sell the wind map: {amount}" |
| G1 | ×2 | Острів повний гостей. · Рента інфраструктури ×{rules.g1Mult} | The island is packed. · Infrastructure rent ×{rules.g1Mult} |
| G2 | −25% | Будматеріали подешевшали. · Покращення −{rules.g2Discount} | Building supplies are cheap. · Levels −{rules.g2Discount} |
| G3 | 3% | Усі скидаються на дамбу. · Кожен платить {rules.g3Pct} готівки, не більше {amount} | Everyone chips in for the sea wall. · Everyone pays {rules.g3Pct} of cash, up to {amount} |
| G4 | ×1,25 | Усі гуляють і витрачають. · Рента об'єктів ×{rules.g4Mult} | Everyone's out spending. · Property rent ×{rules.g4Mult} |
| G5 | ×0,75 | Усі сидять удома. · Рента об'єктів ×{rules.g5Mult} | Everyone stays home. · Property rent ×{rules.g5Mult} |

Варіант #14 «Зберегти вітер на потім (Попутний вітер)» з v1 прибрано (L13): назва пропуску стоїть після двокрапки, як у укр-скіні. Бейдж #8 «Молотки» → «Допомога», бо «молоток» уже є в титулі G04 (L9).

Інші правки нейтрального скіна з D216: C2 EN Glassworks → **Glassblowers**; Переговник: Niko the Pilot → **Niko the Harbour Pilot**; значок мушлі не гребінець і не жовто-червоний. Сам файл neutral-skin.md цей документ не змінює: заміни переносить маніфест скіна на кроці 4 плану. Маніфест і neutral-skin.md v1.2 (#117) уже мають усі ці заміни.

## 7. Єдиний a11y-шаблон клітинки (M5) ✎ v1.1

Один шаблон для шару «План», скрінрідера і live-оголошень; його власник — UX (`ui.a11y.cell`). Маніфест скіна дає лише назву (`cell.N`) і, за бажанням, опис силуету (`cell.N.a11y`), який читається в картці клітинки по Enter. Попередні шаблони neutral-skin §4 і UX v2 §7.1 замінюються цим.

**Шаблон** (R8-4 M10): `{index}. ` + непорожні частини `{name}`, `{kind}`, `{owner}`, `{level}`, `{rent}`, з'єднані «, », + `{here}`. Порожня частина з комою не з'являється, тож хвоста «, » немає. Частини не мають власних ком.

| Частина | UK | EN | Коли |
| --- | --- | --- | --- |
| `{name}` | повна назва клітинки, називний відмінок | full space name | завжди |
| `{kind}` | тип з `ui.a11y.kind.*`, таблиця нижче | type from `ui.a11y.kind.*` | завжди |
| `{owner}` | «власник {nick}» · «вільно» · «застава, власник {nick}» | "owned by {nick}" · "unowned" · "mortgaged, owned by {nick}" | об'єкт, інфраструктура |
| `{level}` | «рівень {n}: {stage.n}» | "level {n}: {stage.n}" | рівень ≥1 |
| `{rent}` | «рента {amount}» з усіма множниками зараз | "rent {amount}" | власність без застави |
| `{here}` | «; тут: ти, Оля» | "; here: you, Olya" | хтось стоїть |

**Тип для кожної клітинки** (`ui.a11y.kind.*`, власник UX). Тип описує, що клітинка робить, а не повторює назву зі скіна, тому дублю «Чутки з базару, Чутки» немає. Назва групи — `{group.name}` після слова «група», у називному.

| Тип engine | Клітинки | UK | EN |
| --- | --- | --- | --- |
| `property` | 1, 3, 4, 9–11, 13–15, 17, 19, 20, 25–27, 29–31 | група {group.name} | {group.name} set |
| `infra` | 5, 12, 21, 28 | інфраструктура | infrastructure |
| `start` | 0 | старт, +{amount} за прохід | start, +{amount} each pass |
| `event` | 2, 7, 18, 23 | картка події | event card |
| `tax` | 6, 22 | платіж банку | pay the bank |
| `jail` | 8 | затримка | hold |
| `fair` | 16 | рівень зі знижкою | discounted level |
| `goToJail` | 24 | відправка: {term.jail} | sends you to: {term.jail} |

**Приклади на реальних клітинках.**

- Клітинка 12, укр-скін: «12. Морський порт, інфраструктура, власник Гліб, рента 60; тут: ти, Оля» (у Гліба 2 з 4). EN: "12. Seaport, infrastructure, owned by Hlib, rent 60; here: you, Olya".
- Клітинка 14, укр-скін: «14. Поліський льон, група Полісся, власник Оля, рівень 2: Розквіт, рента 144». EN: "14. Polissia Linen, Polissia set, owned by Olya, level 2: In Bloom, rent 144".
- Клітинка 14, нейтральний скін: «14. Склодувня, група Ремісничий квартал, вільно». EN: "14. Glassblowers, Craft Quarter set, unowned". Опис силуету по Enter: «Купол печі з трубою» / "Kiln dome with a chimney".
- Клітинка 2: «2. Чутки з базару, картка події» / «2. Пляшка з запискою, картка події». EN: "2. Market Rumours, event card".
- Клітинка 0: «0. Роздоріжжя, старт, +240 за прохід». Клітинка 8: «8. Карантин документів, затримка; тут: Оля». Клітинка 24: «24. Виклик до податкової, відправка: Карантин документів».
- Клітинка 16: «16. Ярмарок, рівень зі знижкою» / «16. Лісопилка, рівень зі знижкою». EN: "16. Fair, discounted level" / "16. Sawmill, discounted level".

Live-оголошення руху бере той самий `{name}`: «Гліб: 4 і 3, клітинка 12, Морський порт». Приклад UX v2 §7.1 і §7.2 «Затишна кав'ярня» замінюється, бо такої клітинки немає, а 12 — інфраструктура.

## 8. Титули і рамки без роду (D182, D172)

Титул — іменник речі чи події, однаково про будь-кого; він стоїть під ніком у кімнаті, підсумках і картці гравця, але не в партії (D182). Титули колекцій C01–C06 не залежать від скіна (D182, замінює M10 мета-гри). Титул «Логістик» прибрано (D216). Умови досягнень не змінюються, змінюються лише назви нагород у meta-game.md §3–§4. 🔵

### 8.1 23 титули досягнень

| Досягнення | Було | Титул UK | Title EN |
| --- | --- | --- | --- |
| G01 Перший крок | Гість острова | Перші кроки | First Steps |
| G02 Перша група | Збирач | Повний комплект | Full Set |
| G04 Молоток | Покупець | Удар молотка | Hammer Fall |
| G06 По руках | Партнер | По руках | Handshake |
| G07 Ділова людина | Ділова людина | Записник угод | Deal Book |
| G08 Перша перемога | Переможець | Перша перемога | First Victory |
| G10 Чиста гра | Без боргів | Без боргів | Clean Books |
| G11 Дві групи | Землевласник | Подвійний комплект | Double Set |
| G12 Уся інфраструктура | Логістик | Усі шляхи | All Routes |
| G13 Вдалий обмін | Ярмарковець | Вдалий збіг | Perfect Fit |
| G15 Старожил | Старожил | Стерті кубики | Worn Dice |
| S01 Разом веселіше | Компанійський | Разом веселіше | Better Together |
| S03 Поклич друга | Запрошувач | Відчинені двері | Open Door |
| S04 Повний стіл | Душа компанії | Повний стіл | Full Table |
| S05 Коло друзів | Свій | Коло друзів | Inner Circle |
| S07 Наставник | Наставник | Перший урок | First Lesson |
| S08 Стара компанія | Вірний друг | Стара компанія | Old Crew |
| C01 Колекція A | Подолянин | Перший ключ ✎ | First Key |
| C02 Колекція B | Галичанин | Другий ключ ✎ | Second Key |
| C03 Колекція C | Поліщук | Третій ключ ✎ | Third Key |
| C04 Колекція D | Слобожанин | Четвертий ключ ✎ | Fourth Key |
| C05 Колекція E | Причорноморець | П'ятий ключ ✎ | Fifth Key |
| C06 Колекція F | Наддніпрянець | Шостий ключ ✎ | Sixth Key |

Ключ показується з іконкою і кольором групи за скіном гравця; текст однаковий у всіх скінах. ✎ v1.1: «Ключ A–F» → «Перший…Шостий ключ» за порядком груп на полі, бо літер груп гравець більше ніде не бачить (R8-4 L6). 🔵

### 8.2 7 рамок досягнень

| Досягнення | Рамка UK | Frame EN |
| --- | --- | --- |
| G03 Повна забудова | Риштовання | Scaffolding |
| G05 Аукціонний зал | Зал торгів ✎ | Saleroom |
| G09 Десять перемог | Лавр | Laurel |
| G14 Усі ролі | Шість облич | Six Faces |
| S02 Ще раз! | Реванш | Rematch |
| S06 Господар | Гостинний дім (було «Господар острова») | Open House |
| C07 Увесь острів | Мапа острова | Island Map |

✎ v1.1: рамка G05 «Молоток» → «Зал торгів», щоб не було трьох «молотків» поруч з титулом G04 «Удар молотка» і бейджем #8 нейтрального скіна (R8-4 L9). 🔵

#113 (D206, за дорученням Pasha): G13 «День знижки» (удача кубиків) замінено на «Вдалий обмін» / Perfect Fit: збери групу обміном; титул «Вдалий збіг» / Perfect Fit.

### 8.3 Нагороди рівнів: титули і рамки

| Рівень | Було | UK | EN |
| --- | --- | --- | --- |
| 2, рамка | «Перший берег» | Перший берег | First Shore |
| 4, титул | Новосел | Новосілля | Housewarming |
| 7, рамка | «Мотузка» | Мотузка | Rope |
| 8, титул | Торговець | Вдала угода | Good Deal |
| 12, рамка | «Прибій» | Прибій | Surf |
| 14, титул | Майстер угод | Золота угода | Golden Deal |
| 22, рамка | «Орнамент» | Орнамент | Ornament |
| 24, титул | Острів'янин | Острівний час | Island Time |
| 30 ★, рамка | «Магнат» | Корона острова | Island Crown |
| 30 ★, титул | Магнат | Ключі від острова | Keys to the Island |

Разом у грі 28 титулів (23 + 5) і 12 рамок (7 + 5). Слово «Магнат» / "Tycoon" більше не вживається, тож з питань юристу його можна прибрати (D216). 🔵

**Кольори фішок** (D182: назви не збігаються з акцентами груп). Три назви перетиналися з акцентами нейтрального скіна (A «морська бірюза», C «теракота», E «сутінковий індиго»), тому: рівень 3 «Морська хвиля» → «М'ята» / Mint; рівень 6 «Теракота» → «Мох» / Moss; рівень 9 «Сутінки» → «Графіт» / Graphite. «Бурштин» / Amber і «Срібло» / Silver без змін. 🔵

## 9. Власник рядків (D203) і виправлення UX v2

Правило одне: назву місця, картки, ролі чи стадії дає скін; формат речення дає UX; нагороди, цілі й лігу дає мета-гра. UX-рядок ніколи не пише назву зі скіна словом, лише ключем.

### 9.1 Хто чим володіє ✎ v1.1

| Ключі | Власник | Поле `SkinManifest` (engine-draft §8, D247) | Що всередині | Приклад UK / EN |
| --- | --- | --- | --- | --- |
| `cell.0–31`, `cell.N.short`, `cell.N.a11y` | Скін | `cells[N].name`, `.shortName`, `.a11y` | Назви клітинок, короткі назви, опис силуету | Під брамою / Gateway Café |
| `group.A–F`, `group.*.badge` | Скін | `groups[G].name` (+ бейдж міста в `locales`) | Назви груп, бейдж міста | Галичина / Halychyna |
| `term.start`, `term.jail`, `term.fair`, `term.goToJail` | Скін | `corners.*` (CI: `terms` має ті самі значення) | Назви кутів у реченнях UX | Карантин документів / Red Tape Hold |
| `term.event`, `term.deck`, `term.pass`, `term.tax`, `term.property`, `term.islandEvent` | Скін | `terms` | Назви типів у реченнях UX і глосарії | Довідка / Clearance Slip |
| `card.1–14`, `card.G1–G6`: `.title`, `.text`, `.opt1`, `.opt2`, `.badge` | Скін | `cards[id].title`, `.text`, `.opt1`, `.opt2`, `.badge` | Тексти колоди, підписи варіантів, бейдж тривалої дії | Не зараз / Not now |
| `role.*.character`, `role.*.line`, `role.traveler.desc`, `role.traveler.hint` | Скін | `roles[R].characterName`, `.toastLine`; рядки мандрівника в `locales` | Персонаж, репліка, рядки з «на {cell.0}» (розділи 3, 4.10) | Василь, далекобійник |
| `stage.1–3` | Скін (спільні значення D204) | `stageNames` | Назви стадій | Розквіт / In Bloom |
| `currency` | Скін | `currency?` | Назва валюти: нейтральний «мушлі», укр без назви (T1) | — |
| `role.*.name`, `role.*.desc`, `role.*.example`, `ui.role.simple` | UX | — | Назва ролі, опис з прикладом у грошах, бейдж «Проста» (розділ 4.10) | Логіст / Logistician |
| `ui.*`, `ui.card.*`, `ui.toast.*`, `ui.a11y.*`, `hint.L01–L16`, `onb.*`, `gloss.1–20`, `qp.*` | UX | — | Кнопки, банери, тости, рядки ефекту карток, a11y, підказки, онбординг, глосарій, швидкі фрази | Останній раунд · обміни закриті |
| `meta.title.*`, `meta.frame.*`, `meta.ach.*`, `meta.goal.*`, `meta.color.*` | Мета | — (у маніфесті скіна титулів немає, D247, T9) | Титули, рамки, досягнення, цілі, кольори фішок | Ключі від острова |
| `rules.*` | Ядро | — (`RulesetConfig`) | Числа правил (розділ 6.1) | 25% |
| `room.*`, `{limit}` | Кімната | — (`RoomSettings`) | Таймери й ліміт (розділ 6.2) | 45 |

**Значення `terms` для обох скінів.**

| Ключ | Україна UK / EN | Острів UK / EN |
| --- | --- | --- |
| `term.start` | Роздоріжжя / Crossroads | Причал / The Pier |
| `term.jail` | Карантин документів / Red Tape Hold | Штиль / Becalmed |
| `term.fair` | Ярмарок / Fair | Лісопилка / Sawmill |
| `term.goToJail` | Виклик до податкової / Tax Office Summons | Зворотна течія / Riptide |
| `term.event` | Чутки з базару / Market Rumours | Пляшка з запискою / Message in a Bottle |
| `term.deck` | Чутки / Rumours | Записки / Notes |
| `term.pass` | Довідка / Clearance Slip | Попутний вітер / Tailwind |
| `term.tax` | Платіж / Charge | Збір / Levy |
| `term.property` | Об'єкт / Property | Об'єкт / Property |
| `term.islandEvent` | Подія острова / Island event | Подія острова / Island event |

`term.tax` укр-скіна раніше не мав значення (R8-4 M9): дві клітинки — «Комуналка» і «Плата за вивіску», тож тип — «Платіж». `term.property` і `term.islandEvent` однакові в обох скінах, але скін може їх змінити. 🔵

**Ключі `{term.toloka}` і `{term.market}`** з D203 і neutral-skin більше не вживаються: це назви карток, тож `{card.8.badge}` і `{card.7.title}` (R8-4 M9). Рядки зі старими ключами переносимо разом з маніфестом.

**CI маніфесту** (доповнює engine-draft §8): кожен ключ `cards` має `title` і `text`; картки з вибором (2, 5, 7, 11, 14) мають `opt1` і `opt2`; тривалі (8, G1, G2, G4, G5) мають `badge`; `terms` має рівно 10 ключів вище; `card.N.text` укр-скіна дорівнює event-deck; поля `titles` немає.

Назви ролей лишаються спільними для всіх скінів, бо це назви правил ядра; скін дає лише персонажа: Будівельник / Builder, Переговник / Negotiator, Аукціоніст / Auctioneer, Логіст / Logistician, Фінансист / Financier, Мандрівник / Traveller. 🔵

### 9.2 Рядки UX v2 з назвами скіна: як стає

| UX v2 | Було | Стає UK | Becomes EN |
| --- | --- | --- | --- |
| §6.4 | Три дублі: на Затримку | Три дублі: {term.jail} | Three doubles: {term.jail} |
| §6.5 | «Торги на площі» (заголовок) | {card.7.title} | {card.7.title} |
| §6.5 | Виставити власність / Нічого | {card.7.opt1} / {card.7.opt2} (обидва скіни: «Не зараз» / "Not now") | as UK |
| §6.5 | Закрито в Останньому раунді | Закрито: останній раунд | Closed: final round |
| §6.5 | Стеля 283 · Власник не ставить | Стеля {amount} · Власник не ставить | Cap {amount} · Owner can't bid |
| §6.6 | «Затримка» (заголовок) | {term.jail} | {term.jail} |
| §6.6 | Сплатити 40 · Пропуск | Сплатити {rules.jailFine} · {term.pass} | Pay {rules.jailFine} · {term.pass} |
| §6.6 | Якщо не дубль: штраф 40 і рух | Якщо не дубль: штраф {rules.jailFine} і рух | No double: {rules.jailFine} fine and move |
| §6.6 | Рівень зі знижкою 25% | {term.fair}: рівень −{rules.fairDiscount} | {term.fair}: level −{rules.fairDiscount} |
| §6.6 | Ярмарок: знижка лише для повної групи | {term.fair}: знижка лише для повної групи | {term.fair}: full sets only |
| §6.6 | Логіст: +12 | {role.name}: +{amount}; для знижок ролі «{role.name}: −{amount}» ✎ v1.1 | {role.name}: +{amount} / −{amount} |
| §6.8 | Толока −25% · Ярмарок −25% | {card.8.badge} −{rules.tolokaDiscount} · {term.fair} −{rules.fairDiscount} | as UK |
| §6.9 | Продано 2 рівні, заставлено Кав'ярню | Продано рівнів: {n} · Заставлено: {cell} | Levels sold: {n} · Mortgaged: {cell} |
| §6.10, D5 | Ти 2-й, −180 | Місце {place} · −{amount} | Place {place} · −{amount} |
| §6.10 | Роль дала +N | Роль: +{amount} | Role: +{amount} |
| §6.3 | Роль зайнята, твоя: Логіст | Роль зайнята. Твоя роль: {role.name} | Role taken. Yours: {role.name} |
| §6.7 | Гліб відхилив | {nick} відхиляє твій обмін. Можна запропонувати більше ✎ v1.12 | {nick} declined your trade. You can offer more |
| §7.1, §7.2 | Затишна кав'ярня | шаблон розділу 7 | template, section 7 |

Бейдж картки #8 для кошика: Толока / Work Day (укр-скін), Допомога / Helping Hands (нейтральний) ✎ v1.1. «Ти 2-й» і «Роль дала» мали рід, тому їх замінено. 🔵

### 9.3 Рядки нейтрального скіна в документах UX

У нейтральному скіні ті самі ключі дають: `term.fair` = Лісопилка / Sawmill, `card.8.title` = Сусіди з молотками / Helping Hands, `card.7.title` = Торги на молу / Jetty Auction, `term.jail` = Штиль / Becalmed, `term.pass` = Попутний вітер / Tailwind. Розбіжність #7 закрито: обидва скіни дають «Не зараз» / "Not now", UX-варіант «Нічого» прибрано.

## 10. Події аналітики (D74, D186, D187, D244) ✎ v1.1

**До згоди не записується нічого** ✎ D767, З508 (замінює буфер D244). `app_open`, кроки онбордингу й перша партія не потрапляють навіть у пам'ять пристрою: події починаються після «Погодитися». «Не зараз» нічого не змінює.

- Вік <13: сервер отримує лише знеособлений лічильник `age_gate_blocked` (+1) без `user_pid`, `session_id`, `locale` і будь-якого id пристрою. Більше від цього пристрою аналітика не йде.
- 13–17: не питаємо і нічого не збираємо (D765, З505).

**Згода всюди до юриста** (D244, замінює T13 «ЄС/UK», R8-4 M13). Аналітика вимкнена, доки гравець не погодиться на екрані згоди, в будь-якій країні й будь-якого віку 13+; для 13–17 — як у дефолтах D191. Відмовитися можна будь-коли в Налаштуваннях. Без згоди пишеться лише серверний журнал партії, потрібний для гри, XP і ліги. Після висновку юриста (крок 8) можемо ввімкнути дефолт «за замовчуванням» для 18+ там, де це дозволено. Чи можна рахувати знеособлені агрегати без згоди — теж питання юристу. Тексти екрана згоди пише юрист. 🔵

**Спільні поля кожної події (після згоди):** `ts` (UTC), `user_pid` (псевдонімний id, не нік і не email), `session_id`, `platform` (web, pwa, ios, android, discord), `app_version`, `locale`, `account_week` (ISO-тиждень з понеділка за поясом акаунта з D184, той самий, що в лізі й цілях; R8-4 L10). Вік, нік, email, IP і текст не надсилаються ніколи. Для подій з буфера `ts` = час події, а не надсилання.

| Подія | Коли | Поля | Метрика |
| --- | --- | --- | --- |
| `app_open` | Запуск або повернення після ≥30 хв | `is_new`, `days_since_last`, `entry` (direct, invite, push, discord) | D1 ≥25%, D7 ≥8%; D30 міряємо з першого дня, ціль ставимо за 8 тижнів даних (D74) ✎ |
| `onboarding_step` | Показ і завершення кроку онбордингу | `step` (lang, age, nick, fork, first_offer), `action` (shown, done, skip), `fork_answer` | Воронка FTUE |
| `age_gate_blocked` | Показ «Гра для 13+» | **без спільних полів**: лише серверний лічильник за день і `platform` ✎ | Втрати на віковому екрані |
| `game_start` | Старт партії | `match_id`, `mode` (first_game, solo, room), `humans`, `bots`, `newbies` (людей зі станом «Новий» за столом), `limit_min`, `tempo` (normal, learning, calm, no_timers), `skin_id`, `is_host`, `via_invite`, `is_first_match` (перша партія цього акаунта в будь-якому режимі), `is_newbie` (сам гравець у стані «Новий», D118) ✎ | Партій з ≥2 людьми ≥30% |
| `game_end` | Екран підсумків | `match_id`, `place`, `players`, `reason` (clock, last_standing, no_humans), `emergency_time` (чи спрацювала межа 2,5 × ліміт, D220; кінець і так за годинником), `real_min`, `clock_min`, `rounds`, `xp`, `league_counted` (D175, D243), `own_moves_share` (D176, D243), `is_first_match`, `is_newbie` ✎; з 22.12 ще `exit` (finished, bankrupt, bankrupt_left, surrender, leave), `rounds_played`, `properties_bought`, `levels_built`, `mortgages`, `auctions_won`, `trades_completed` із фактів партії (#111) | Дограна перша партія ≥60% (`is_first_match`, будь-який `mode`); новачки в кімнатах дограють ≥70% (`is_newbie` і `mode = room`), інакше дефолт ліміту 20 хв (крок 2); медіана реального часу на 40 хв ліміту 54–66 хв, у «Навчальному» на 20 хв 47–51 хв (D254) ✎ v1.2 |
| `game_leave` | «Здатися» або «Вийти» | `match_id`, `kind` (surrender, leave), `round` | Причини недограних партій |
| `hint_shown` / `hint_action` | Підказка ledger показана / кнопку натиснуто | `concept` (L01–L16), `has_button`, `mode`, для L04 `target` (bot, human) і `draft` (cash, swap) ✎ | Ініціація L04 і L06 ≥50% (spec §13) |
| `trade_result` ✎ | Обмін закрито | `match_id`, `source` (hint_L04, manual, debt), `counterparty` (bot, human), `result` (accepted, declined, expired, countered, cancelled) | Для L04: частка прийнятих серед надісланих з кнопки (D245) |
| `rules_card_view` | Картка онбордингу | `card` (room_1–4, goal, diff, remind_1–3, situation_1–3, why, whats_new), `action` (view, skip) | Що читають новачки |
| `glossary_open` | «?» або довге натискання | `source` (menu, settings, longpress), `term` (1–20, лише коли відкрито один термін; «Як грати» показує всі 20 і шле без нього, З491) ✎ | Чи шукають правила і звідки |
| `rematch` | Лічильник реваншу закрито | `match_id`, `ready`, `of`, `started` | Реванш після партії з людьми ≥35% |
| `invite_created` | Посилання, код кімнати, «Покликати друга» | `kind` (link, code, call_friend), `invite_id` | Воронка запрошення (D186) |
| `invite_opened` | Відкрито посилання | `invite_id`, `in_app_browser`, `new_user` | Воронка запрошення |
| `invite_first_roll` | Перший кидок запрошеного | `invite_id`, `inviter_pid` (лише якщо запрошувач погодився на статистику, З824) | ≥1,5 запрошених з першим кидком на хоста |
| `friend_request` / `friend_added` | Запит / взаємне підтвердження (D183) | `source` (after_game, code, link) | Соціальність |
| `block` / `report` | Блокування / скарга (D183) | `target` (nick, request, invite) | Безпека 13+ |
| `account_linked` | Прив'язка входу | `method` (google, apple, email, discord), `merged_guest` | Конверсія гостя |
| `push_permission` | Відповідь на запит | `result` (granted, denied, dismissed) | Охоплення push |
| `level_up`, `achievement`, `weekly_goal_done` | Після партії, з журналу | `level` / `ach_id` / `goal_id` | Темп прогресу (D206) |
| `cosmetic_equip` | «Обрати» в «Профіль → Вигляд» (D182) | `slot` (frame, title, color, dice), `item_id` | Чи користуються нагородами |
| `showcase_view` / `showcase_try` / `showcase_want` | Вітрина скіна хоста | `skin_id` | Попит на скіни (D71) |
| `store_view` / `purchase` / `refund` | Магазин за feature flag (D210) | `sku`, `store`, `price_tier` | Монетизація; для 13–17 пропозицій покупки в підсумках немає (D191) |
| `discord_activity_start` | Старт у Discord Activity | `guild_size_bucket` | Канал першої тисячі (D186) |
| `board_power` | Поле вирішило за вікном кадрів (до 3 на партію): знизити якість, лишити або визнати стелю браузера (re-audit r3 i4 M2) | `step` (0 повна, 1 економія, 2 без «життя»), `median_ms`, `p95_ms` (проміжки між кадрами), `capped` (браузер сам обмежив кадри, крок не знижено) | Частка гравців у зниженому режимі; чи не знижуємо дарма на iPhone з енергозбереженням |
| `ui_tap` | Тапи гравця за хвилину, лише зі згодою (план «Аналітика гравців», 22.12) | `screen` (onboarding, play, friends, league, skins, profile, settings, match, results), `target` (test id кнопки, не текст), `n` | Куди гравці клікають найбільше; кнопки, яких не знаходять |
| `cell_tap` | Клітинки острова, які гравець відкрив за хвилину, лише зі згодою | `cell` (0–63), `own_turn`, `n` | Які клітинки цікавлять; чи дивляться поле поза своїм ходом |
| `screen_view` | Перехід на інший екран, лише зі згодою | `screen` | Шлях гравця між екранами хабу й партії |

**Правило 8 тижнів (D187).** Якщо D7 <4% і партій з ≥2 людьми <15%, нові фічі стоп. Обидва числа рахуються з `app_open` і `game_end` (humans ≥2). Інструмент обираємо на кроці 5: хостинг у ЄС, згода до збору всюди і локальний буфер до кроку «вік» (D187, D244). Бо згода всюди, частка тих, хто погодився, сама стає метрикою: подія `consent` (`result`: granted, declined, later) — єдина, що йде одразу після екрана згоди, і лише з `platform`, без `user_pid`. На картці дві відповіді, тож ідуть `granted` і `later`; `declined` лишається для окремого «Ні», якого зараз немає, а вимкнення в Налаштуваннях нічого не надсилає (З491). ✎

## 11. Рішення, прийняті за дорученням Pasha, і відкрите

Кожне рішення нижче — рекомендований варіант, прийнятий Claude за дорученням Pasha (16.12, 14:44); у тексті документа воно позначене 🔵. Spec не змінювалась; що треба перенести, перенесе наступне зведення. Вердикти R8-4: T1–T5, T9, T10, T12 підтримано; T6, T7, T8 доробити; T11, T13 оскаржено — у v1.1 закрито так, як нижче.

| № | Рішення | Розділ |
| --- | --- | --- |
| T1 | Укр-скін без назви валюти: число і нейтральний значок монети, без ₴ | 5.1 |
| T2 | Клітинка «Подія» укр-скіна: Чутки з базару / Market Rumours; колода «Чутки»; пропуск «Довідка» / Clearance Slip | 5.2 |
| T3 | Короткі назви UK і EN ≤14 для всіх 32 клітинок укр-скіна; EN назви груп E і F за змістом | 5.2, 5.3 |
| T4 | 6 персонажів укр-скіна; тост називає роль, а не персонажа | 5.5 |
| T5 | Варіанти карток з вибором дає скін; #7 в обох скінах «Не зараз» / "Not now" | 5.6, 9.2 |
| T6 ✎ | Одне джерело UK-текстів колоди = event-deck v7.1 (#3 там тепер без роду); texts дає назву, EN, варіанти, бейдж; нейтральні #1, #3, #14 без роду (D246) | 5.6, 6.3 |
| T7 ✎ | Числа правил = `{rules.*}` з таблицею полів `RulesetConfig`, таймери = `{room.*}`; значення — голе число, знак дає рядок (без «××2») | 6 |
| T8 ✎ | Єдиний a11y-шаблон клітинки, власник UX; тип для кожної клітинки з `ui.a11y.kind.*`; частини з'єднуються без хвоста «, » | 7 |
| T9 | Усі титули без роду: 23 титули досягнень, 5 титулів рівнів; C01–C06 = «Ключ A–F»; «Магнат» → «Ключі від острова» і рамка «Корона острова» | 8 |
| T10 | Кольори фішок М'ята, Мох, Графіт замість назв, що збігалися з акцентами груп | 8 |
| T11 ✎ | Кнопка L04: людині номінал, боту мінімальна сума його політики, у дуелі «об'єкт на об'єкт», без варіанта — без кнопки (D245); L08 сума = застава найдешевшого об'єкта | 3 |
| T12 | «Ти 2-й, −180» і «Роль дала +N» → «Місце 2 · −180», «Роль: +N» (рід) | 9.2 |
| T13 ✎ | До згоди не записується нічого (D767); <13 — лише `age_gate_blocked` без id; згода всюди до юриста (D244) | 10 |
| T14 | L14 за роллю: назва ролі як підмет, «−» для знижок; рядки з «на {cell.0}» дає скін | 3 |
| T15 | Описи 6 ролей з прикладом, бейдж «Проста», 12 швидких фраз, 10 тостів тайм-ауту і системних дій | 4.10–4.12 |
| T16 | `{limit}` з `RoomSettings`; поза партією 20 для «Першої гри», інакше дефолт кімнати | 4 |
| T17 | Значення `terms` для обох скінів; `term.tax` укр = «Платіж»; `{term.toloka}`, `{term.market}` → `card.*` | 9.1 |
| T18 | Події `trade_result`, `consent`; `is_first_match`, `is_newbie`, `newbies` у `game_start`/`game_end`; D30 без порогу до 8 тижнів | 10 |
| T19 | EN «Spare time» замість «Time bank»; Lorry Driver; Street Work Day; Fishing Boat Diner; коротка «Хутір» | 2, 5 |
| T20 | «Ключ A–F» → «Перший…Шостий ключ»; рамка G05 «Зал торгів»; нейтральний бейдж #8 «Допомога» | 8, 6.3 |
| T21 ✎ v1.2 | Тост аварійної межі «Партія затяглася: {sec} с на хід» однаковий для всіх, без «вимкнено» і «кінець»; банер «Партія затяглася · {sec} с на хід» лишається до кінця партії (замість «“Запас” вимкнено») (D220, D250) | 4.9, 4.12 |
| T22 ✎ v1.2 | Тривалість обіцяємо в реальних хвилинах словом «близько» для кожного темпу, `{room.realMin}` = ліміт × коефіцієнт темпу, округлено до 5 хв; «Навчальна» на 20 хв — близько 50 хв (D254) | 4.13, 6.2 |

**Відкрите (не блокує код).**

- Остаточні назви 18 компаній після перевірки в УКРНОІВІ і ЄДР (D95): переклади EN і короткі назви з розділу 5.2 треба буде оновити разом з ними.
- «Залізницю» і «Енергомережу» укр-скіна перейменовано на «Трамвайне депо» і «Лінія передач» (Pasha, 27.12, §4.200, З502). ✎ IP-юристу показати нові назви разом зі списком (крок 8).
- Тексти «Що нового» пишуться до кожного релізу (§4.320).
- Знеособлені агрегати аналітики без згоди і дефолт «увімкнено» для 18+: питання юристу (крок 8); тексти екрана згоди пише юрист.
- Назви з алкоголем у грі 13+ (Винарня «Лиман», Медоварня «Бортник» / Meadery; нейтральна Сидроварня): у список юристу й анкети сторів (R8-4 L7). Перейменування не робимо до висновку.
- Поле `trade.maxHoldingsPerSide` і рядки `role.traveler.desc`/`hint` у маніфесті — пропозиція для engine-draft і схеми маніфесту на кроці 4.
