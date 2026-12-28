# Скін «Мерехтливий острів»: контент v1

28.12.2026. Третій скін гри (`skin.fantasy`, базовий, безкоштовний). Тексти за id з ядра, як у [neutral-skin.md](neutral-skin.md): клітинки 0–31, групи A–F, картки 1–14 і G1–G6, ролі за `RoleId`. Числа й ефекти живуть у ядрі; тут лише назви й тексти (D26). Розділи 3–7 є джерелом рядків маніфесту `packages/skins/packs/fantasy/`: `fantasy-pack.test.ts` звіряє пак із цим файлом.

## 1. Ідея

**Світ.** Острів лежить у бузковому морі, під самими хмарами. У його серці ростуть кристали, а навколо них спить дракон; коли він хропе, кристали мерехтять, і на острові оживають речі: листя шепоче, гриби стають хатами, равлики возять пасажирів. Гравці приходять крізь Арку мандрів і розбудовують острів від Грибної галявини до Зоряних шпилів.

**Свій світ, нічий інший.** Усі назви, місця, персонажі й картинки придумані для цього скіна. Беремо лише загальне з казок: дракон, троль на мосту, велетка, віщунка. Немає ельфів, орків, перснів, школи чарів, паличок, сов-листонош, чорних лордів і жодного імені чи місця з книжок, фільмів та інших ігор. Дракон добрий і сонний, троль чемно бере мито.

**Тон.** Затишна казка з легким гумором. Ніхто нікого не перемагає й не проклинає.

## 2. Кути, податки, події

| Клітинка | Тип ядра | UK | EN |
| --- | --- | --- | --- |
| 0 | Старт | Арка мандрів | Wayfarer Arch |
| 8 | Затримка | Сонний туман | Sleepy Mist |
| 16 | Ярмарок (`FAIR`) | Теслярня чарів | Charm Workshop |
| 24 | Відправка | Сонна гірка | Lullaby Slide |
| 6, 22 | Податок | Тролячий міст, Мито велетня | Troll Bridge, Giant's Toll |
| 2, 7, 18, 23 | Подія | Листок-шептун | Whispering Leaf |

## 3. Групи

| Група | Клітинки | UK | EN | Бейдж UK / EN | Силует | Акцент |
| --- | --- | --- | --- | --- | --- | --- |
| A | 1, 3, 4 | Грибна галявина | Mushroom Glade | Галявина / Glade | хати-гриби | цегляний |
| B | 9–11 | Дуплистий гай | Hollow Grove | Гай / Grove | дуби з дуплами | бурштиновий |
| C | 13–15 | Кришталеві печери | Crystal Caverns | Печери / Caverns | кристали | аметистовий |
| D | 17, 19, 20 | Драконяче урвище | Dragon Ledge | Урвище / Ledge | кругла піч і вежа | смарагдовий |
| E | 25–27 | Хмарна гавань | Cloud Harbour | Гавань / Harbour | хати на хмарах | небесний |
| F | 29–31 | Зоряні шпилі | Star Spires | Шпилі / Spires | гострі вежі | малиновий |

## 4. Усі 32 клітинки

| # | Тип | UK | UK коротко | EN | EN коротко | Силует UK / EN |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Старт | Арка мандрів | Арка мандрів | Wayfarer Arch | Wayfarer Arch | Кам'яна арка з ліхтарем / Stone arch with a lantern |
| 1 | A1 | Шапкарня | Шапкарня | Cap Maker | Cap Maker | Хата в грибі з круглим вікном / Mushroom house with a round window |
| 2 | Подія | Листок-шептун | Листок-шептун | Whispering Leaf | Whisper Leaf | Зелений листок з обличчям / Green leaf with a face |
| 3 | A2 | Юшкарня | Юшкарня | Broth House | Broth House | Хата в грибі з круглим вікном / Mushroom house with a round window |
| 4 | A3 | Моховий двір | Моховий двір | Moss Yard | Moss Yard | Хата в грибі з круглим вікном / Mushroom house with a round window |
| 5 | Інфра 1 | Равликобус | Равликобус | Snail Coach | Snail Coach | Равлик з кабіною на мушлі / Snail with a coach on its shell |
| 6 | Податок | Тролячий міст | Тролячий міст | Troll Bridge | Troll Bridge | Кам'яна постать з мискою монет / Stone figure with a bowl of coins |
| 7 | Подія | Листок-шептун | Листок-шептун | Whispering Leaf | Whisper Leaf | Зелений листок з обличчям / Green leaf with a face |
| 8 | Затримка | Сонний туман | Сонний туман | Sleepy Mist | Sleepy Mist | Місяць у нічному ковпаку / Moon in a nightcap |
| 9 | B1 | Білчина комора | Білчина комора | Squirrel Store | Squirrel Store | Дуб з дверима в стовбурі / Oak with a door in its trunk |
| 10 | B2 | Медова діжка | Медова діжка | Honey Cask | Honey Cask | Дуб з дверима в стовбурі / Oak with a door in its trunk |
| 11 | B3 | Гамачня | Гамачня | Hammock Loft | Hammock Loft | Дуб з дверима в стовбурі / Oak with a door in its trunk |
| 12 | Інфра 2 | Сяйне джерело | Сяйне джерело | Glow Spring | Glow Spring | Кам'яні чаші зі світною водою / Stone bowls of glowing water |
| 13 | C1 | Шліфувальня | Шліфувальня | Gem Cutter | Gem Cutter | Скеля з дверима й кристалами / Rock with a door and crystals |
| 14 | C2 | Дзвонова зала | Дзвонова зала | Chime Hall | Chime Hall | Скеля з дверима й кристалами / Rock with a door and crystals |
| 15 | C3 | Світлярня | Світлярня | Lamp Grotto | Lamp Grotto | Скеля з дверима й кристалами / Rock with a door and crystals |
| 16 | Ярмарок | Теслярня чарів | Теслярня чарів | Charm Workshop | Charm Workshop | Молоток, що працює сам / Mallet that works by itself |
| 17 | D1 | Жар-пекарня | Жар-пекарня | Ember Bakery | Ember Bakery | Кругла піч з димарем / Round oven with a chimney |
| 18 | Подія | Листок-шептун | Листок-шептун | Whispering Leaf | Whisper Leaf | Зелений листок з обличчям / Green leaf with a face |
| 19 | D2 | Лускова кузня | Лускова кузня | Scale Forge | Scale Forge | Кругла піч з димарем / Round oven with a chimney |
| 20 | D3 | Школа польоту | Школа польоту | Wing Lessons | Wing Lessons | Кругла піч з димарем / Round oven with a chimney |
| 21 | Інфра 3 | Вітрова арфа | Вітрова арфа | Wind Harp | Wind Harp | Велетенська арфа / Giant harp |
| 22 | Податок | Мито велетня | Мито велетня | Giant's Toll | Giant's Toll | Кам'яна постать з мискою монет / Stone figure with a bowl of coins |
| 23 | Подія | Листок-шептун | Листок-шептун | Whispering Leaf | Whisper Leaf | Зелений листок з обличчям / Green leaf with a face |
| 24 | Відправка | Сонна гірка | Сонна гірка | Lullaby Slide | Lullaby Slide | Гірка з подушкою внизу / Slide with a pillow at its foot |
| 25 | E1 | Дощова лавка | Дощова лавка | Rain Shop | Rain Shop | Хата на хмарі / Hut on a cloud |
| 26 | E2 | Хмарна пральня | Хмарна пральня | Cloud Laundry | Cloud Laundry | Хата на хмарі / Hut on a cloud |
| 27 | E3 | Небесна верф | Небесна верф | Skyship Yard | Skyship Yard | Хата на хмарі / Hut on a cloud |
| 28 | Інфра 4 | Світляча пошта | Світляча пошта | Firefly Post | Firefly Post | Ліхтар-вежа зі світлячками / Lantern tower with fireflies |
| 29 | F1 | Чайна комет | Чайна комет | Comet Tearoom | Comet Tearoom | Вежа з гострим дахом і зіркою / Tower with a pointed roof and a star |
| 30 | F2 | Місячна опера | Місячна опера | Moon Opera | Moon Opera | Вежа з гострим дахом і зіркою / Tower with a pointed roof and a star |
| 31 | F3 | Палац світанку | Палац світанку | Dawn Palace | Dawn Palace | Вежа з гострим дахом і зіркою / Tower with a pointed roof and a star |

**Стадії покращень** (D204): 1 — Оновлення / Refresh, 2 — Розквіт / In Bloom, 3 — Легенда острова / Island Legend.

## 5. Колода «Шепоти»

Правила ті самі, що в [neutral-skin.md](neutral-skin.md) §5: `{amount}` і `{cell}` підставляє гра, чисел ефекту в тексті немає.

### Особисті (14)

| id | UK: назва · текст · варіанти · бейдж | EN: title · text · options · badge |
| --- | --- | --- |
| 1 | **Урожай світлоягід.** Ліхтарники розібрали всі твої світлоягоди. | **Glowberry Harvest.** The lamplighters bought every glowberry you had. |
| 2 | **Дарунок листка.** Листок упустив торбинку й шепоче: «Там є ще один». · «Взяти {amount}» / «Слухати наступний» | **The Leaf's Gift.** A leaf drops a pouch and whispers: "There's another one." · "Take {amount}" / "Hear the next leaf" |
| 3 | **Скинута луска.** Луска, яку скинув дракон, знайшла покупця. | **Shed Scale.** A scale the dragon shed found a buyer. |
| 4 | **Дракончик чхнув.** Твоя парасолька трохи підгоріла. | **Dragon Sneeze.** Your umbrella got a little singed. |
| 5 | **Равлик заснув.** Равлик задрімав посеред дороги. · «Заплатити погоничу {amount}» / «Чекати, поки прокинеться (пропустиш хід)» | **Napping Snail.** The coach snail dozed off on the road. · "Pay the driver {amount}" / "Wait until it wakes (skip a turn)" |
| 6 | **Дах розцвів.** Твій дах заквітчався, і його треба підстригти. | **Blooming Roof.** Your roof is in full bloom and needs a trim. |
| 7 | **Торги під місяцем.** Покупці зібралися на галявині. Виставиш щось на торги? · «Виставити власність» / «Не зараз» | **Moonlit Auction.** Buyers gather in the glade. Put something up for auction? · "Auction a property" / "Not now" |
| 8 | **Їжача бригада.** Їжаки прийшли з інструментами. · бейдж «Їжаки» | **Hedgehog Crew.** Hedgehogs turn up with tools. · badge "Hedgehogs" |
| 9 | **Попутний дракон.** Дракон підставляє тобі спину. | **Dragon Lift.** A dragon offers you its back. |
| 10 | **Запрошення на чай.** Тебе кличуть на чай просто зараз. | **Tea Invitation.** You're invited for tea right now. |
| 11 | **Світло у вікні.** Удома вже горить ліхтар. · «Додому: {cell}» / «Лишитися: +{amount}» | **Light in the Window.** The lantern at home is already lit. · "Home: {cell}" / "Stay: +{amount}" |
| 12 | **Колискова.** Дерева заспівали тобі колискову. | **Lullaby.** The trees sing you a lullaby. |
| 13 | **Стрибучий гриб.** Гриб підкинув тебе вгору. | **Bouncy Mushroom.** A mushroom bounces you into the air. |
| 14 | **Срібний дзвоник.** Цей дзвоник розбудить будь-де. · «Зберегти: {term.pass}» / «Продати дзвоник: {amount}» | **Silver Bell.** This bell can wake you anywhere. · "Keep: {term.pass}" / "Sell the bell: {amount}" |

### Глобальні (6)

| id | UK: назва · текст · бейдж | EN: title · text · badge |
| --- | --- | --- |
| G1 | **Сезон мандрів.** На дорогах повно мандрівників. · бейдж «Мандри» | **Wander Season.** The roads are full of travellers. · badge "Season" |
| G2 | **Чарівний дощ.** Під теплим дощем стіни ростуть самі. · бейдж «Дощ» | **Growing Rain.** Walls grow by themselves in the warm rain. · badge "Rain" |
| G3 | **Латка на небі.** Усі скидаються на латку для неба. | **Patch the Sky.** Everyone chips in to patch the sky. |
| G4 | **Ніч ліхтарів.** Усі гуляють і витрачають до світанку. · бейдж «Ліхтарі» | **Lantern Night.** Everyone's out spending till dawn. · badge "Lanterns" |
| G5 | **Великий сон.** Острів проспав увесь день. · бейдж «Сон» | **The Big Nap.** The island slept all day. · badge "Nap" |
| G6 | **День зорепаду.** У кожну кишеню впала зірка. | **Starfall Day.** A star drops into every pocket. |

## 6. Валюта і персонажі

**Валюта:** іскри / sparks.

| RoleId | UK | EN |
| --- | --- | --- |
| builder | Ґрета, кам'яна велетка · «Ще один камінець!» | Greta the Stone Giant · "One more pebble!" |
| negotiator | Фенн, лісовик · «По руках?» | Fenn the Woodling · "Shake on it?" |
| auctioneer | Орфа, віщунка · «Бачу ще одну ставку!» | Orfa the Seer · "I foresee one more bid!" |
| logist | Бруно, погонич равликів · «Повільно, але вчасно.» | Bruno the Snail Driver · "Slow, but on time." |
| financier | Іскра, драконка-рахівниця · «Лічу кожну іскру.» | Iskra the Dragon Clerk · "I count every spark." |
| traveler | Яра, хмарна мандрівниця · «Вище хмар!» | Yara the Cloud Rover · "Above the clouds!" |

## 7. Терміни скіна

| Ключ | UK / EN |
| --- | --- |
| `term.start` | Арка мандрів / Wayfarer Arch |
| `term.jail` | Сонний туман / Sleepy Mist |
| `term.fair` | Теслярня чарів / Charm Workshop |
| `term.goToJail` | Сонна гірка / Lullaby Slide |
| `term.event` | Листок-шептун / Whispering Leaf |
| `term.deck` | Шепоти / Whispers |
| `term.pass` | Срібний дзвоник / Silver Bell |
| `term.tax` | Мито / Toll |
| `term.property` | Об'єкт / Property |
| `term.islandEvent` | Подія острова / Island event |

## 8. Перевірка назв

28.12.2026: назву скіна й англійські назви клітинок перевірено точною фразою у WIPO Global Brand Database (чинні й подані знаки), а назву скіна, персонажів і частину місць також пошуком у вебі.

- «Glimmer Isle»: знаків і ігор з такою назвою не знайдено.
- «Flight School» замінено на «Wing Lessons»: є чинний знак для класів 9, 28, 41 (Канада).
- «Charmworks» замінено на «Charm Workshop»: є міжнародний знак для класів 35 і 41, що діє й в Україні.
- «Glow Spring»: є індонезійський знак для напоїв (клас 32), не для ігор; лишено.

Українські назви клітинок у реєстрах не шукали: це описові слова, придумані для скіна. Це не юридичний висновок. Перевірку юриста (#123) скін проходить разом з іншими.
