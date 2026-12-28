# Космічний скін «Далека колонія»: контент v1

28.12.2026. Третій повний скін гри: власний світ, а не чужа франшиза. Правила й баланс ті самі (spec §1, D26): скін дає лише назви, тексти й вигляд. Тексти за id з ядра: клітинки 0–31, групи A–F, картки 1–14 і G1–G6, ролі за `RoleId`. Розділи 3–6 побудовані як у [neutral-skin.md](neutral-skin.md) і є джерелом для `pnpm --filter @rollisle/skins import-texts space <version>`; тест звіряє пак із цим файлом.

## 1. Ідея

**Лор.** Перші поселенці сіли на тиху планету з двома місяцями й кільцем на пів неба. Їхнє плато дрейфує серед зір, і кожен партнер розбудовує його по-своєму: від куполів на рівнині до терас із видом на кільце. Ніхто ні з ким не воює: тут лагодять роботів, печуть хліб у невагомості й дивляться вистави двох місяців.

**Чого немає навмисно.**

- Жодних чужих франшиз: ні імен, ні персонажів, ні кораблів, ні впізнаваних образів. Немає світлових мечів, зоряного флоту з літерами, чорних шоломів, вухатих мудреців, сірих прибульців.
- Жодної зброї, війни й воєнних звань.
- Жодної класичної дошки: кути й події мають космічну логіку (космодром, магнітна буря, вир гравітації, сигнал).
- Реальних планет, агентств, місій і брендів теж немає.

**Короткі назви** ≤14 символів в обох мовах (D172).

## 2. Середовище

Плато лежить не в морі, а в зоряному небі: темна далечінь, зорі замість хвиль, без піни й чайок, зрідка пролітає комета (`environment.surround: "sky"`). У центрі стоїть великий купол колонії під кільцевою планетою, довкола поля висять уламки скель із кристалами. Ґрунт світлий, бузковий, з персиковим краєм: на ньому читаються всі шість кольорів груп.

## 3. Групи

| Група | Клітинки | UK | EN | Бейдж UK / EN | Іконка | Акцент |
| --- | --- | --- | --- | --- | --- | --- |
| A | 1, 3, 4 | Пилова рівнина | Dusty Flats | Рівнина / Flats | ровер | смарагдовий |
| B | 9–11 | Сади під склом | Gardens under Glass | Сади / Gardens | гриб | бурштиновий |
| C | 13–15 | Кристальний каньйон | Crystal Canyon | Каньйон / Canyon | кристал | маджента |
| D | 17, 19, 20 | Невагоме містечко | Featherweight Town | Містечко / Town | повітряна куля | вохристо-червоний |
| E | 25–27 | Плато сигналів | Signal Plateau | Плато / Plateau | антена | синій |
| F | 29–31 | Тераси кільця | Ringview Terraces | Тераси / Terraces | кільце | фіалковий |

Послідовність кольорів не повторює класичну; контраст 3:1 до ґрунту, дороги й картки перевіряє тест палітри (D172).

## 4. Усі 32 клітинки

| # | Тип | UK | UK коротко | EN | EN коротко | Силует для маркера (рівень 0) UK / EN |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Старт | Космодром | Космодром | Spaceport | Spaceport | Ракета на посадковому крузі / Rocket on a landing pad |
| 1 | A1 | Гараж роверів | Гараж роверів | Rover Garage | Rover Garage | Гараж з ровером біля воріт / Garage with a rover at the gate |
| 2 | Подія | Сигнал здалеку | Сигнал | Signal from Afar | Signal | Супутник з антеною / Satellite with a dish |
| 3 | A2 | Льодокопня | Льодокопня | Ice Quarry | Ice Quarry | Бур над крижаними брилами / Drill over blocks of ice |
| 4 | A3 | Кисневий сад | Кисневий сад | Oxygen Garden | Oxygen Garden | Скляні циліндри з рослинами / Glass cylinders with plants |
| 5 | Інфра 1 | Сонячне поле | Сонячне поле | Solar Field | Solar Field | Ряди сонячних панелей / Rows of solar panels |
| 6 | Податок | Збір за стикування | Стикування | Docking Fee | Docking Fee | Капсула з кристалами / Capsule full of crystals |
| 7 | Подія | Сигнал здалеку | Сигнал | Signal from Afar | Signal | Супутник з антеною / Satellite with a dish |
| 8 | Затримка | Магнітна буря | Магнітна буря | Magnetic Storm | Magnetic Storm | Корабель під дугами сяйва / Ship under arcs of light |
| 9 | B1 | Грибна ферма | Грибна ферма | Mushroom Farm | Mushroom Farm | Великі гриби, що світяться / Big glowing mushrooms |
| 10 | B2 | Ставок-світляк | Ставок-світляк | Glow Pond | Glow Pond | Круглий ставок, що світиться / Round glowing pond |
| 11 | B3 | Зоряна пекарня | Пекарня | Starlight Bakery | Star Bakery | Купольна піч з трубою / Domed oven with a chimney |
| 12 | Інфра 2 | Ліфт до зірок | Ліфт до зірок | Star Lift | Star Lift | Кабіна на тросі в небо / Cabin on a cable to the sky |
| 13 | C1 | Кристальня | Кристальня | Crystal Works | Crystal Works | Кристали під навісом / Crystals under a canopy |
| 14 | C2 | Лікарня роботів | Роболікарня | Robot Clinic | Robot Clinic | Робот на підставці / Robot on a stand |
| 15 | C3 | Метеоритна кузня | Кузня | Meteor Smithy | Meteor Smithy | Метеорит у жаркому горнилі / Meteorite in a hot forge |
| 16 | Ярмарок | Фабрикатор | Фабрикатор | Fabricator | Fabricator | Машина, що друкує деталі / Machine printing parts |
| 17 | D1 | Кафе «Пір'їнка» | Пір'їнка | Feather Café | Feather Café | Кіоск з чашкою, що літає / Kiosk with a floating cup |
| 18 | Подія | Сигнал здалеку | Сигнал | Signal from Afar | Signal | Супутник з антеною / Satellite with a dish |
| 19 | D2 | Стрибкопарк | Стрибкопарк | Bounce Park | Bounce Park | Батути під сіткою / Trampolines under a net |
| 20 | D3 | Сонні капсули | Сонні капсули | Sleep Pods | Sleep Pods | Круглі капсули на ніжках / Round pods on legs |
| 21 | Інфра 3 | Небесний маяк | Небесний маяк | Sky Beacon | Sky Beacon | Щогла з ліхтарем і кільцями / Mast with a lamp and rings |
| 22 | Податок | Фонд щитів | Фонд щитів | Shield Fund | Shield Fund | Капсула з кристалами / Capsule full of crystals |
| 23 | Подія | Сигнал здалеку | Сигнал | Signal from Afar | Signal | Супутник з антеною / Satellite with a dish |
| 24 | Відправка | Вир гравітації | Вир гравітації | Gravity Well | Gravity Well | Спіраль, що затягує / Spiral that pulls you in |
| 25 | E1 | Планетарій | Планетарій | Planetarium | Planetarium | Купол з зоряною мапою / Dome with a star map |
| 26 | E2 | Радіотарілка | Радіотарілка | Radio Dish | Radio Dish | Велика тарілка на опорі / Big dish on a stand |
| 27 | E3 | Музей комет | Музей комет | Comet Museum | Comet Museum | Зала з кометою на даху / Hall with a comet on its roof |
| 28 | Інфра 4 | Дронова пошта | Дронова пошта | Drone Post | Drone Post | Дрон з пакунком / Drone with a parcel |
| 29 | F1 | Театр двох місяців | Театр місяців | Two Moons Theatre | Moons Theatre | Мушля сцени під двома кулями / Stage shell under two globes |
| 30 | F2 | Летючі сади | Летючі сади | Floating Gardens | Sky Gardens | Зелені острівці в повітрі / Green islets in the air |
| 31 | F3 | Вежа світанку | Вежа світанку | Dawn Tower | Dawn Tower | Висока вежа з кільцем / Tall tower with a ring |

**Стадії покращень** (D204, третя названа за колонією): 1 — Оновлення / Refresh, 2 — Розквіт / In Bloom, 3 — Перлина колонії / Colony Gem. Третю стадію, як у всіх скінах, позначає зірка над будівлею.

## 5. Колода «Сигнали»

Плейсхолдери й правила ті самі, що в neutral-skin.md §5: числа й суми стоять лише в рядку ефекту і у варіантах. Ефекти за id не міняються.

### Особисті (14)

| id | UK: назва · текст · варіанти · бейдж | EN: title · text · options · badge |
| --- | --- | --- |
| 1 | **Камінець у черевику.** Геолог не повірив своїм очам і купив його. | **Pebble in Your Boot.** A geologist couldn't believe it and bought it. |
| 2 | **Капсула в піску.** У капсулі подарунок і записка: «Десь поруч ще одна». · «Взяти {amount}» / «Шукати наступну» | **Capsule in the Sand.** Inside: a gift and a note, "There's another one nearby." · "Take {amount}" / "Find the next one" |
| 3 | **Зоряний пил.** Художниця купила цілу банку твого пилу. | **Stardust.** A painter bought your whole jar of it. |
| 4 | **Голодний робот.** Робот-прибиральник з'їв твій гайковий ключ. | **Hungry Robot.** The cleaning robot ate your spanner. |
| 5 | **Батарея на нулі.** Ровер заснув посеред кратера. · «Викликати підмогу {amount}» / «Чекати сонця (пропустиш хід)» | **Flat Battery.** Your rover fell asleep in a crater. · "Call for help {amount}" / "Wait for the sun (skip a turn)" |
| 6 | **Тріщина в куполі.** Купол свистить. Час його латати. | **Cracked Dome.** The dome is whistling. Time to patch it. |
| 7 | **Торги в ангарі.** Покупці зібралися в ангарі. Виставиш щось на торги? · «Виставити власність» / «Не зараз» | **Hangar Auction.** Buyers gather in the hangar. Put something up for auction? · "Auction a property" / "Not now" |
| 8 | **Роботи-помічники.** Роботи прийшли з інструментами. · бейдж «Помічники» | **Helper Bots.** The robots turned up with their tools. · badge "Helper Bots" |
| 9 | **Сонячний вітер.** Він надув твоє сонячне вітрило. | **Solar Wind.** It fills your solar sail. |
| 10 | **Квиток на виставу.** Сьогодні сяють обидва місяці. Тебе чекають! | **Ticket for Tonight.** Both moons are shining. They're waiting for you! |
| 11 | **Дзвінок з дому.** «Прилітай, пиріг холоне!» · «Додому: {cell}» / «Лишитися: +{amount}» | **Call from Home.** "Fly over, the pie is getting cold!" · "Home: {cell}" / "Stay: +{amount}" |
| 12 | **Затемнення.** Сонце сховалось, і всі панелі заснули. | **Eclipse.** The sun hid and every panel dozed off. |
| 13 | **Реактивний ранець.** Ранець підхопив тебе. | **Jetpack.** The jetpack picks you up. |
| 14 | **Щит від бурі.** Інженерка дала тобі свій щит. · «Зберегти: {term.pass}» / «Продати креслення: {amount}» | **Storm Shield.** An engineer hands you her shield. · "Keep: {term.pass}" / "Sell the blueprint: {amount}" |

Для #10 `{cell}` = клітинка 29 (Театр двох місяців), для #11 = клітинка 0 (Космодром).

### Глобальні (6)

| id | UK: назва · текст · бейдж | EN: title · text · badge |
| --- | --- | --- |
| G1 | **Година пік на орбіті.** Кораблі летять один за одним. · бейдж «Година пік» | **Orbital Rush Hour.** Ships are flying nose to tail. · badge "Rush Hour" |
| G2 | **Метеоритний дощ.** З неба сиплеться дармовий метал. · бейдж «Метеорити» | **Meteor Shower.** Free metal is raining from the sky. · badge "Meteors" |
| G3 | **Нові фільтри повітря.** Усі скидаються на свіже повітря. | **New Air Filters.** Everyone chips in for fresh air. |
| G4 | **Фестиваль комети.** Усі гуляють і витрачають. · бейдж «Фестиваль» | **Comet Festival.** Everyone's out spending. · badge "Festival" |
| G5 | **Пилова буря.** Усі сидять під куполами. · бейдж «Пилова буря» | **Dust Storm.** Everyone stays under the domes. · badge "Dust Storm" |
| G6 | **День висадки.** Свято для всієї колонії. | **Landing Day.** A holiday for the whole colony. |

## 6. Валюта і персонажі

**Валюта:** іскри / sparks. У грі суми показуються числом зі значком.

**Персонажі ролей** (ім'я працює в обох мовах; репліка для тосту):

| RoleId | UK | EN |
| --- | --- | --- |
| builder | Віта, монтажниця · «Ще болт, і тримається!» | Vita the Rigger · "One more bolt!" |
| negotiator | Орест, радист · «Є контакт!» | Orest the Radio Operator · "We have contact!" |
| auctioneer | Ада, ведуча торгів · «Три, два, один, продано!» | Ada the Auctioneer · "Three, two, one, sold!" |
| logist | Бруно, пілот вантажівки · «Вантаж на орбіті.» | Bruno the Cargo Pilot · "Cargo in orbit." |
| financier | Мія, зоряна лічильниця · «Зійшлось до зірочки.» | Mia the Star Counter · "It adds up to the last star." |
| traveler | Лео, мандрівник · «Гайда за обрій!» | Leo the Explorer · "Over the horizon!" |

## 7. Терміни скіна

Ті самі 10 ключів, що в «Тексти і контент v1» §9.1.

| Ключ | Космос UK / EN |
| --- | --- |
| `term.start` | Космодром / Spaceport |
| `term.jail` | Магнітна буря / Magnetic Storm |
| `term.fair` | Фабрикатор / Fabricator |
| `term.goToJail` | Вир гравітації / Gravity Well |
| `term.event` | Сигнал здалеку / Signal from Afar |
| `term.deck` | Сигнали / Signals |
| `term.pass` | Щит від бурі / Storm Shield |
| `term.tax` | Збір / Levy |
| `term.property` | Об'єкт / Property |
| `term.islandEvent` | Подія колонії / Colony event |

## 8. Перевірка

- Заборонені слова: `packages/skins/src/forbidden-words.test.ts` і `test/texts/forbidden-names.test.ts`.
- Назви описові. 28.12 пошуком у вебі перевірено назву скіна (UK і EN) і п'ять незвичних: Featherweight Town, Ringview Terraces, Two Moons Theatre, Robot Clinic, Meteor Smithy. Гри чи бренду з такою назвою не знайдено. Решту назв окремо не шукали. Повну перевірку назв юристом, як і для інших скінів, лишено в #123.
