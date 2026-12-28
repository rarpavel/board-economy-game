# Паровий скін «Мідна гавань»: контент v1

28.12.2026. Повний скін гри: власне парове місто, а не чужа франшиза. Правила й баланс ті самі (spec §1, D26): скін дає лише назви, тексти й вигляд. Тексти за id з ядра: клітинки 0–31, групи A–F, картки 1–14 і G1–G6, ролі за `RoleId`. Розділи 3–7 побудовані як у [neutral-skin.md](neutral-skin.md) і [space-skin.md](space-skin.md) і є джерелом для `pnpm --filter @rollisle/skins import-texts steam <version>`; тест звіряє пак із цим файлом.

## 1. Ідея

**Лор.** Місто на скелі над туманною затокою працює на парі й добрих намірах. Тут заводять ключем годинники, самокати й навіть метеликів, пошта літає трубами, а чайник є в кожному домі, бо іноді чайник і є дім. Щоранку хтось крутить великий ключ на площі, і Мідна гавань починає новий день.

**Чого немає навмисно.**

- Жодних чужих франшиз: ні імен, ні персонажів, ні машин, ні впізнаваних образів.
- Жодної зброї, війни, диму над трущобами й воєнних дирижаблів.
- Жодної класичної дошки: немає залізниці, потягів, електромереж, водопостачання, циліндрів, моноклів і білих вусів.
- Реальних міст, фірм і винахідників теж немає.

**Короткі назви** ≤14 символів в обох мовах (D172).

## 2. Середовище

Скеля стоїть у зеленкуватій, як стара мідь, затоці; берег і бруківка світлі, щоб не вийшло «коричневе на коричневому». У центрі поля великий мідний казан з годинником, трубами й ключем, над водою висить маленький дирижабль. Латунь і мідь є лише в деталях: стіни в кожній групі світлі, а дахи й великі форми фарбовані в колір групи.

## 3. Групи

| Група | Клітинки | UK | EN | Бейдж UK / EN | Іконка | Акцент |
| --- | --- | --- | --- | --- | --- | --- |
| A | 1, 3, 4 | Чайний ряд | Teapot Row | Ряд / Row | чайник | червоний |
| B | 9–11 | Годинниковий берег | Clockside | Берег / Clockside | годинник | бурштиновий |
| C | 13–15 | Механічний сад | Mechanical Garden | Сад / Garden | метелик | зелений |
| D | 17, 19, 20 | Двір винахідників | Inventors' Yard | Двір / Yard | шестерня | фіалковий |
| E | 25–27 | Небесні причали | Sky Docks | Причали / Docks | дирижабль | синій |
| F | 29–31 | Верхній бульвар | Upper Crescent | Бульвар / Crescent | органні труби | малиновий |

Групи відрізняються ще й силуетом: чайник, вежа, скляний купол, цех із шестернею, дирижабль на щоглі, органні труби. Послідовність кольорів не повторює класичну; контраст 3:1 до ґрунту, дороги й картки перевіряє тест палітри (D172).

## 4. Усі 32 клітинки

| # | Тип | UK | UK коротко | EN | EN коротко | Силует для маркера (рівень 0) UK / EN |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Старт | Заводний ключ | Заводний ключ | Winding Key | Winding Key | Великий латунний ключ / Big brass winding key |
| 1 | A1 | Сонний чайник | Сонний чайник | Sleepy Teapot | Sleepy Teapot | Чайник з дверима й вікном / Teapot with a door and a window |
| 2 | Подія | Пневмокапсула | Капсула | Tube Capsule | Tube Capsule | Капсула, що вилітає з труби / Capsule flying out of a tube |
| 3 | A2 | Цукроварня | Цукроварня | Sugar Cube Mill | Sugar Mill | Гора кубиків цукру під дашком / Heap of sugar cubes under a roof |
| 4 | A3 | Самоварний ріг | Самоварний ріг | Samovar Corner | Samovar Corner | Самовар на круглому столі / Samovar on a round table |
| 5 | Інфра 1 | Підвісні кабінки | Кабінки | Cable Gondolas | Gondolas | Кабінка на тросі між щоглами / Gondola on a cable between masts |
| 6 | Податок | Вугільний збір | Вугільний збір | Coal Levy | Coal Levy | Мідна свинка-скарбничка / Copper piggy bank |
| 7 | Подія | Пневмокапсула | Капсула | Tube Capsule | Tube Capsule | Капсула, що вилітає з труби / Capsule flying out of a tube |
| 8 | Затримка | Перерва на мастило | Перерва | Oil Break | Oil Break | Маслянка над шестернею / Oil can over a cog |
| 9 | B1 | Майстерня зозуль | Дім зозуль | Cuckoo Workshop | Cuckoo Shop | Будиночок-ходики із зозулею / Cuckoo clock house |
| 10 | B2 | Площа маятника | Площа маятника | Pendulum Yard | Pendulum Yard | Великий маятник в арці / Big pendulum in an arch |
| 11 | B3 | Вежа-поспішайка | Поспішайка | Hasty Clock Tower | Hasty Tower | Вежа з годинником / Tower with a clock |
| 12 | Інфра 2 | Великий казан | Великий казан | Great Boiler | Great Boiler | Круглий казан з трубою / Round boiler with a chimney |
| 13 | C1 | Дротяна теплиця | Теплиця | Wirework Greenhouse | Greenhouse | Скляний купол з квітами / Glass dome with flowers |
| 14 | C2 | Заводні метелики | Метелики | Wind-up Butterflies | Butterflies | Метелик з ключиком / Butterfly with a winding key |
| 15 | C3 | Бляшане дерево | Бляшане дерево | Tinleaf Tree | Tinleaf Tree | Дерево з металевим листям / Tree with metal leaves |
| 16 | Ярмарок | Складальний цех | Цех | Assembly Shop | Assembly Shop | Гайковий ключ і гайка / Spanner and a nut |
| 17 | D1 | Завод пружин | Завод пружин | Spring Works | Spring Works | Велика пружина на даху / Big spring on a roof |
| 18 | Подія | Пневмокапсула | Капсула | Tube Capsule | Tube Capsule | Капсула, що вилітає з труби / Capsule flying out of a tube |
| 19 | D2 | Школа автоматів | Автомати | Automaton School | Automatons | Автомат з портфелем / Automaton with a satchel |
| 20 | D3 | Бюро диваків | Бюро диваків | Bureau of Odd Ideas | Odd Ideas | Цех з великою шестернею / Workshop with a big cog |
| 21 | Інфра 3 | Розвідний міст | Розвідний міст | Swing Bridge | Swing Bridge | Міст, що піднявся над водою / Bridge raised over the water |
| 22 | Податок | Плата за тиск | Плата за тиск | Pressure Fee | Pressure Fee | Мідна свинка-скарбничка / Copper piggy bank |
| 23 | Подія | Пневмокапсула | Капсула | Tube Capsule | Tube Capsule | Капсула, що вилітає з труби / Capsule flying out of a tube |
| 24 | Відправка | Заїли шестерні | Заїли шестерні | Jammed Gears | Jammed Gears | Дві шестерні зі схрещеними зубцями / Two cogs with crossed teeth |
| 25 | E1 | Швартова щогла | Швартова щогла | Mooring Mast | Mooring Mast | Щогла з вимпелом / Mast with a pennant |
| 26 | E2 | Вітрильна майстерня | Вітрильня | Sail Loft | Sail Loft | Майстерня з вітрилом / Workshop with a sail |
| 27 | E3 | Порт дирижаблів | Дирижаблі | Airship Dock | Airship Dock | Дирижабль над причалом / Airship over a dock |
| 28 | Інфра 4 | Пневмопошта | Пневмопошта | Tube Post | Tube Post | Будиночок з кільцями труб / Little house with loops of tubes |
| 29 | F1 | Паровий орган | Паровий орган | Steam Organ | Steam Organ | Ряд органних труб / Row of organ pipes |
| 30 | F2 | Латунна обсерваторія | Обсерваторія | Brass Observatory | Observatory | Купол з телескопом / Dome with a telescope |
| 31 | F3 | Опера-скринька | Опера-скринька | Music Box Opera | Box Opera | Театр-музична скринька / Theatre like a music box |

**Стадії покращень** (D204, третя названа за гаванню): 1 — Оновлення / Refresh, 2 — Розквіт / In Bloom, 3 — Перлина гавані / Haven Gem. Третю стадію, як у всіх скінах, позначає зірка над будівлею.

## 5. Колода «Капсули»

Плейсхолдери й правила ті самі, що в neutral-skin.md §5: числа й суми стоять лише в рядку ефекту і у варіантах. Ефекти за id не міняються.

### Особисті (14)

| id | UK: назва · текст · варіанти · бейдж | EN: title · text · options · badge |
| --- | --- | --- |
| 1 | **Рідкісний гвинтик.** Колекціонер шукав саме такий. | **Rare Screw.** A collector was looking for exactly this one. |
| 2 | **Застрягло в трубі.** Там подарунок, а за ним ще щось. · «Взяти {amount}» / «Тягнути далі» | **Stuck in the Tube.** There's a gift, and something else behind it. · "Take {amount}" / "Keep pulling" |
| 3 | **Іржаве диво.** Іржава коробка виявилась старою музичною скринькою. | **Rusty Wonder.** The rusty box turned out to be an old music box. |
| 4 | **Чайник-утікач.** Твій заводний чайник утік і розбив вітрину. | **Runaway Teapot.** Your wind-up teapot ran off and broke a shop window. |
| 5 | **Лопнула пружина.** Твій самокат став посеред мосту. · «Заплатити майстру {amount}» / «Лагодити самому (пропустиш хід)» | **Broken Spring.** Your scooter stopped in the middle of the bridge. · "Pay the mechanic {amount}" / "Fix it yourself (skip a turn)" |
| 6 | **Сажа в димарях.** Усі твої димарі чхають. Час їх чистити. | **Sooty Chimneys.** All your chimneys are sneezing. Time to sweep them. |
| 7 | **Торги на палубі.** Покупці зібралися на палубі дирижабля. Виставиш щось на торги? · «Виставити власність» / «Не зараз» | **Deck Auction.** Buyers gather on an airship's deck. Put something up for auction? · "Auction a property" / "Not now" |
| 8 | **Бригада автоматів.** Автомати прийшли з ключами й маслянками. · бейдж «Бригада» | **Automaton Crew.** The automatons turned up with spanners and oil cans. · badge "Crew" |
| 9 | **Повний пар.** Тиск чудовий, колеса крутяться самі. | **Full Steam.** Pressure is great and the wheels turn by themselves. |
| 10 | **Місце в першому ряду.** Паровий орган грає за п'ять хвилин! | **Front Row Seat.** The steam organ plays in five minutes! |
| 11 | **Заводна пташка.** Вона кличе тебе назад, на площу з ключем. · «Назад: {cell}» / «Лишитися: +{amount}» | **Wind-up Bird.** It calls you back to the square with the key. · "Back: {cell}" / "Stay: +{amount}" |
| 12 | **Закінчився завод.** Твоя пружина розкрутилась. Чекай, поки заведуть. | **Run Down.** Your spring has unwound. Wait until someone winds it. |
| 13 | **Гак дирижабля.** Дирижабль підхопив тебе гаком. | **Airship Hook.** An airship scoops you up on its hook. |
| 14 | **Повна маслянка.** Майстриня дала тобі свою маслянку. · «Зберегти: {term.pass}» / «Продати мастило: {amount}» | **Full Oil Can.** A mechanic hands you her oil can. · "Keep: {term.pass}" / "Sell the oil: {amount}" |

Для #10 `{cell}` = клітинка 29 (Паровий орган), для #11 = клітинка 0 (Заводний ключ).

### Глобальні (6)

| id | UK: назва · текст · бейдж | EN: title · text · badge |
| --- | --- | --- |
| G1 | **Парад дирижаблів.** Гості злітаються з усього неба. · бейдж «Парад» | **Airship Parade.** Guests are flying in from all over the sky. · badge "Parade" |
| G2 | **Караван з міддю.** Мідь і заклепки подешевшали. · бейдж «Мідь» | **Copper Caravan.** Copper and rivets are cheap. · badge "Copper" |
| G3 | **Нова труба для казана.** Усі скидаються на міський казан. | **New Boiler Pipe.** Everyone chips in for the city boiler. |
| G4 | **Ярмарок винаходів.** Усі гуляють і витрачають. · бейдж «Ярмарок» | **Invention Fair.** Everyone's out spending. · badge "Fair" |
| G5 | **Велика пара.** Нічого не видно. Усі сидять удома. · бейдж «Пара» | **The Big Steam.** Nobody can see a thing. Everyone stays home. · badge "Steam" |
| G6 | **День великого ключа.** Свято для всієї гавані. | **Big Key Day.** A holiday for the whole haven. |

## 6. Валюта і персонажі

**Валюта:** коліщатка / cogs. У грі суми показуються числом зі значком.

**Персонажі ролей** (ім'я працює в обох мовах; репліка для тосту):

| RoleId | UK | EN |
| --- | --- | --- |
| builder | Богдана, клепальниця · «Заклепка до заклепки!» | Bohdana the Riveter · "Rivet by rivet!" |
| negotiator | Стефан, чайний майстер · «За чаєм домовимось.» | Stefan the Tea Master · "Let's settle it over tea." |
| auctioneer | Дінь, автомат-аукціоніст · «Дінь! Продано!» | Ding the Auction Automaton · "Ding! Sold!" |
| logist | Марта, капітанка дирижабля · «Вантаж уже в хмарах.» | Marta the Airship Captain · "The cargo is in the clouds." |
| financier | Захар, годинникар · «Сходиться до секунди.» | Zakhar the Clockmaker · "It adds up to the second." |
| traveler | Ліна, самокатниця · «Куди стрілка, туди і я!» | Lina the Scooter Rider · "Wherever the needle points!" |

## 7. Терміни скіна

Ті самі 10 ключів, що в «Тексти і контент v1» §9.1.

| Ключ | Гавань UK / EN |
| --- | --- |
| `term.start` | Заводний ключ / Winding Key |
| `term.jail` | Перерва на мастило / Oil Break |
| `term.fair` | Складальний цех / Assembly Shop |
| `term.goToJail` | Заїли шестерні / Jammed Gears |
| `term.event` | Пневмокапсула / Tube Capsule |
| `term.deck` | Капсули / Capsules |
| `term.pass` | Повна маслянка / Full Oil Can |
| `term.tax` | Збір / Levy |
| `term.property` | Об'єкт / Property |
| `term.islandEvent` | Подія гавані / Haven event |

## 8. Перевірка назв

- Заборонені слова: `packages/skins/src/forbidden-words.test.ts` і `test/texts/forbidden-names.test.ts`.
- WIPO Global Brand Database, 28.12, точна фраза, усі відомства й класи: 0 записів для Copper Haven, Teapot Row, Clockside, Sky Docks, Upper Crescent, Inventors' Yard, Sleepy Teapot, Music Box Opera, Tube Post, Hasty Tower, Winding Key, Tinleaf, Sugar Cube Mill, Brass Observatory, Cuckoo Workshop, Pendulum Yard.
- «Copper Oak» (чинний знак у Німеччині, клас 35) і «Sugar Works» (Індія, клас 9; США, клас 28, припинений) мали збіги, тож їх замінено на Tinleaf Tree і Sugar Cube Mill.
- Решта назв описові й окремо не шукалися. Повну перевірку юристом, як і для інших скінів, лишено в #123.
