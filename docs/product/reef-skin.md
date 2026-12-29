# Підводний скін «Ліхтарний риф»: контент v1

29.12.2026. Повний скін гри: власне місто під водою, а не чужа франшиза. Правила й баланс ті самі (spec §1, D26): скін дає лише назви, тексти й вигляд. Тексти за id з ядра: клітинки 0–31, групи A–F, картки 1–14 і G1–G6, ролі за `RoleId`. Розділи 3–7 побудовані як у [neutral-skin.md](neutral-skin.md) і [steam-skin.md](steam-skin.md) і є джерелом для `pnpm --filter @rollisle/skins import-texts reef <version>`; тест звіряє пак із цим файлом.

## 1. Ідея

**Лор.** На дні теплої затоки стоїть місто, якого не видно з берега. Удень його освітлює сонце крізь товщу води, а ввечері рибки-ліхтарики розносять світло по вікнах. Тут пірнають на роботу, катаються на субмаринах, слухають оперу китів і завжди знають, коли приплив.

**Чого немає навмисно.**

- Жодних чужих франшиз: ні імен, ні персонажів, ні кораблів, ні затонулих міст із книжок, фільмів та ігор.
- Жодної зброї, війни, піратів, акул-лиходіїв і страшної глибини: тут світло й затишно.
- Жодної класичної дошки: немає залізниці, потягів, електромереж, водопостачання, циліндрів, моноклів і білих вусів.
- Реальних морів, кораблів, фірм і дослідників теж немає.

**Короткі назви** ≤14 символів в обох мовах (D172).

## 2. Середовище

Риф лежить у глибокій синій воді (`environment.surround: "deep"`): без хвиль, піни й чайок, згори падають косі промені світла, угору піднімаються бульбашки. Пісок світлий, край острова кораловий, тож і на телефоні видно, де закінчується поле. У центрі велика відкрита мушля з перлиною-ліхтарем, довкола поля ростуть коралові кущі, повз них пропливає субмарина. Кольори груп густі, стіни світлі, а скла багато лише на куполах.

Від «Мерехтливого острова» (бузок, гриби, дракон) і «Далекої колонії» (темно-синє небо, зорі, ракети) поле відрізняють бірюзова глибина, кораловий берег і силуети: мушлі, корабельні корпуси, восьминіг, черепаха, кит.

## 3. Групи

| Група | Клітинки | UK | EN | Бейдж UK / EN | Іконка | Акцент |
| --- | --- | --- | --- | --- | --- | --- |
| A | 1, 3, 4 | Сонячна мілина | Sunlit Shallows | Мілина / Shallows | мушля | синій |
| B | 9–11 | Кораловий сад | Coral Garden | Корали / Corals | корал | червоний |
| C | 13–15 | Затонулий квартал | Sunken Quarter | Квартал / Quarter | якір | фіалковий |
| D | 17, 19, 20 | Ламінарієвий гай | Kelp Grove | Гай / Grove | водорість | зелений |
| E | 25–27 | Тепла западина | Warm Hollow | Западина / Hollow | гейзер | бурштиновий |
| F | 29–31 | Перлинні тераси | Pearl Terraces | Перлини / Pearls | перлина | малиновий |

Групи відрізняються ще й силуетом: спіральна мушля, гілки корала, ніс корабля, черепашачий панцир, кам'яний гейзер, кит. Послідовність кольорів не повторює класичну; контраст 3:1 до ґрунту, дороги й картки перевіряє тест палітри (D172).

## 4. Усі 32 клітинки

| # | Тип | UK | UK коротко | EN | EN коротко | Силует для маркера (рівень 0) UK / EN |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Старт | Головний шлюз | Головний шлюз | Main Airlock | Main Airlock | Круглі двері шлюзу / Round airlock door |
| 1 | A1 | Крамниця мушель | Мушлі | Seashell Shop | Seashell Shop | Спіральна мушля з дверима / Spiral shell with a door |
| 2 | Подія | Рибка-ліхтарик | Ліхтарик | Lantern Fish | Lantern Fish | Рибка з ліхтариком / Fish with a little lantern |
| 3 | A2 | Школа пірнання | Школа пірнання | Diving School | Diving School | Водолазний шолом / Diving helmet |
| 4 | A3 | Пляж під куполом | Пляж-купол | Dome Beach | Dome Beach | Скляний купол з пальмою / Glass dome with a palm |
| 5 | Інфра 1 | Припливна турбіна | Турбіна | Tidal Turbine | Tidal Turbine | Гвинт на підводній щоглі / Propeller on an underwater mast |
| 6 | Податок | Плата за занурення | Занурення | Diving Fee | Diving Fee | Мушля з перлинами / Shell full of pearls |
| 7 | Подія | Рибка-ліхтарик | Ліхтарик | Lantern Fish | Lantern Fish | Рибка з ліхтариком / Fish with a little lantern |
| 8 | Затримка | Декомпресія | Декомпресія | Decompression | Decompression | Кругла камера з ілюмінатором / Round chamber with a porthole |
| 9 | B1 | Стайня коників | Стайня коників | Seahorse Stable | Seahorses | Морський коник над дверима / Seahorse above a door |
| 10 | B2 | Коралова оранжерея | Оранжерея | Coral Nursery | Coral Nursery | Корали в горщиках під склом / Potted corals under glass |
| 11 | B3 | Кафе «Восьминіг» | Восьминіг | Octopus Café | Octopus Café | Восьминіг на даху / Octopus on a roof |
| 12 | Інфра 2 | Ліфт на поверхню | Ліфт нагору | Surface Lift | Surface Lift | Водолазний дзвін на тросі / Diving bell on a cable |
| 13 | C1 | Книгарня в трюмі | Книгарня | Bookshop in the Hold | Hold Bookshop | Ніс корабля з дверима / Ship's bow with a door |
| 14 | C2 | Музей скарбів | Музей скарбів | Treasure Museum | Treasures | Відкрита скриня / Open treasure chest |
| 15 | C3 | Готель «Щогла» | Щогла | Mast Hotel | Mast Hotel | Щогла з вітрилами / Mast with sails |
| 16 | Ярмарок | Затонулий ярмарок | Ярмарок | Sunken Fair | Sunken Fair | Намет на дні з кораловим молотком / Tent on the seabed with a coral hammer |
| 17 | D1 | Ферма водоростей | Ферма | Seaweed Farm | Seaweed Farm | Рядки водоростей / Rows of seaweed |
| 18 | Подія | Рибка-ліхтарик | Ліхтарик | Lantern Fish | Lantern Fish | Рибка з ліхтариком / Fish with a little lantern |
| 19 | D2 | Притулок черепах | Черепахи | Turtle Rest | Turtle Rest | Дім-черепаха / House like a turtle |
| 20 | D3 | Школа рибок | Школа рибок | School of Fish | School of Fish | Вежа з рибкою на шпилі / Tower with a fish on its spire |
| 21 | Інфра 3 | Млин бульбашок | Млин бульбашок | Bubble Mill | Bubble Mill | Колесо, що пускає бульбашки / Wheel that blows bubbles |
| 22 | Податок | Фонд рифу | Фонд рифу | Reef Fund | Reef Fund | Мушля з перлинами / Shell full of pearls |
| 23 | Подія | Рибка-ліхтарик | Ліхтарик | Lantern Fish | Lantern Fish | Рибка з ліхтариком / Fish with a little lantern |
| 24 | Відправка | Стрімка течія | Стрімка течія | Swift Current | Swift Current | Вир зі стрілкою / Swirl with an arrow |
| 25 | E1 | Гейзерні купальні | Купальні | Geyser Baths | Geyser Baths | Кам'яні чаші з бульбашками / Stone basins with bubbles |
| 26 | E2 | Лавове скло | Лавове скло | Lava Glass | Lava Glass | Піч-вулкан і скляні кулі / Volcano kiln and glass globes |
| 27 | E3 | Обсерваторія глибин | Обсерваторія | Deep Observatory | Observatory | Куля з великим склом на скелі / Globe with a big lens on a rock |
| 28 | Інфра 4 | Причал субмарин | Субмарини | Submarine Dock | Submarine Dock | Субмарина біля причалу / Submarine at a dock |
| 29 | F1 | Опера китів | Опера китів | Whale Opera | Whale Opera | Театр-кит / Theatre like a whale |
| 30 | F2 | Сад медуз | Сад медуз | Jellyfish Garden | Jelly Garden | Медузи-ліхтарі / Jellyfish lamps |
| 31 | F3 | Перламутровий палац | Палац | Nacre Palace | Nacre Palace | Палац із мушель / Palace of shells |

**Стадії покращень** (D204, третя названа за рифом): 1 — Оновлення / Refresh, 2 — Розквіт / In Bloom, 3 — Перлина рифу / Reef Gem. Третю стадію, як у всіх скінах, позначає зірка над будівлею.

## 5. Колода «Ліхтарики»

Плейсхолдери й правила ті самі, що в neutral-skin.md §5: числа й суми стоять лише в рядку ефекту і у варіантах. Ефекти за id не міняються.

### Особисті (14)

| id | UK: назва · текст · варіанти · бейдж | EN: title · text · options · badge |
| --- | --- | --- |
| 1 | **Перлина в супі.** Ювелірка викупила її разом з ложкою. | **Pearl in the Soup.** A jeweller bought it, spoon included. |
| 2 | **Подарунок у мушлі.** Усередині ще одна мушля, зачинена. · «Взяти {amount}» / «Відчинити другу» | **Gift in a Shell.** There's another shell inside, still shut. · "Take {amount}" / "Open the second one" |
| 3 | **Старий компас.** Музей давно шукав саме такий. | **Old Compass.** The museum has been looking for one like this. |
| 4 | **Рибка-сорока.** Вона потягла твій блискучий ґудзик і гаманець. | **Magpie Fish.** It swam off with your shiny button and your purse. |
| 5 | **Гвинт у водоростях.** Твоя субмарина далі не пливе. · «Заплатити водолазам {amount}» / «Розплутувати без них (пропустиш хід)» | **Kelp in the Propeller.** Your submarine won't go any further. · "Pay the divers {amount}" / "Untangle it yourself (skip a turn)" |
| 6 | **Купол протікає.** Кап, кап. Час міняти прокладки. | **Leaky Dome.** Drip, drip. Time for new seals. |
| 7 | **Торги в гроті.** Покупці припливли до грота. Виставиш щось на торги? · «Виставити власність» / «Не зараз» | **Grotto Auction.** Buyers have swum up to the grotto. Put something up for auction? · "Auction a property" / "Not now" |
| 8 | **Краби-будівельники.** Краби прийшли з кельмами в клешнях. · бейдж «Краби» | **Crab Crew.** Crabs turn up with trowels in their claws. · badge "Crabs" |
| 9 | **Попутна течія.** Лягай на спину, вона тебе донесе. | **Helpful Current.** Lie on your back and it will carry you. |
| 10 | **Кит співає.** Прем'єра за п'ять хвилин, тобі лишили місце! | **The Whale Is Singing.** The premiere is in five minutes and there's a seat for you! |
| 11 | **Сигнал зі шлюзу.** Удома світять ліхтарем і чекають на тебе. · «Додому: {cell}» / «Лишитися: +{amount}» | **Signal from the Airlock.** They're waving a lantern for you at home. · "Home: {cell}" / "Stay: +{amount}" |
| 12 | **Чорнильна хмара.** Восьминіг злякався й напустив чорнила. | **Ink Cloud.** An octopus got a fright and inked the street. |
| 13 | **Скат-таксі.** Скат підхопив тебе на спину. | **Ray Ride.** A ray picks you up on its back. |
| 14 | **Повний балон.** Водолазка дала тобі запасний балон повітря. · «Зберегти: {term.pass}» / «Продати повітря: {amount}» | **Full Air Tank.** A diver hands you her spare tank. · "Keep: {term.pass}" / "Sell the air: {amount}" |

Для #10 `{cell}` = клітинка 29 (Опера китів), для #11 = клітинка 0 (Головний шлюз).

### Глобальні (6)

| id | UK: назва · текст · бейдж | EN: title · text · badge |
| --- | --- | --- |
| G1 | **Ніч сяйва.** Уся вода світиться, гості пливуть звідусіль. · бейдж «Сяйво» | **Glowing Night.** The whole sea is glowing and guests swim in from everywhere. · badge "Glow" |
| G2 | **Баржа з піском.** Пісок і скло подешевшали. · бейдж «Баржа» | **Sand Barge.** Sand and glass are cheap. · badge "Barge" |
| G3 | **Нові коралові саджанці.** Усі скидаються на молодий риф. | **New Coral Cuttings.** Everyone chips in for the young reef. |
| G4 | **Фестиваль медуз.** Усі гуляють і витрачають. · бейдж «Фестиваль» | **Jellyfish Festival.** Everyone's out spending. · badge "Festival" |
| G5 | **Каламутна вода.** Далі носа не видно. Усі сидять удома. · бейдж «Каламуть» | **Murky Water.** You can't see past your nose. Everyone stays home. · badge "Murk" |
| G6 | **День першого купола.** Свято для всього рифу. | **First Dome Day.** A holiday for the whole reef. |

## 6. Валюта і персонажі

**Валюта:** перлини / pearls. У грі суми показуються числом зі значком.

**Персонажі ролей** (ім'я працює в обох мовах; репліка для тосту):

| RoleId | UK | EN |
| --- | --- | --- |
| builder | Гліб, склодув куполів · «Один подих, один купол!» | Hlib the Dome Blower · "One breath, one dome!" |
| negotiator | Марина, русалка-крамарка · «Домовимось до припливу?» | Maryna the Mermaid Trader · "Shall we deal before the tide?" |
| auctioneer | Октавія, восьминіжка-ведуча · «Вісім рук, одна ціна!» | Octavia the Octopus · "Eight arms, one price!" |
| logist | Северин, капітан субмарини · «Вантаж на глибині.» | Severyn the Submarine Captain · "Cargo at depth." |
| financier | Лукія, хранителька перлин · «Кожна перлина на місці.» | Lukiia the Pearl Keeper · "Every pearl accounted for." |
| traveler | Дара, водолазка · «Глибше, там цікавіше!» | Dara the Diver · "Deeper is where the fun is!" |

## 7. Терміни скіна

Ті самі 10 ключів, що в «Тексти і контент v1» §9.1.

| Ключ | Риф UK / EN |
| --- | --- |
| `term.start` | Головний шлюз / Main Airlock |
| `term.jail` | Декомпресія / Decompression |
| `term.fair` | Затонулий ярмарок / Sunken Fair |
| `term.goToJail` | Стрімка течія / Swift Current |
| `term.event` | Рибка-ліхтарик / Lantern Fish |
| `term.deck` | Ліхтарики / Lanterns |
| `term.pass` | Повний балон / Full Air Tank |
| `term.tax` | Збір / Levy |
| `term.property` | Об'єкт / Property |
| `term.islandEvent` | Подія рифу / Reef event |

## 8. Перевірка назв

- Заборонені слова: `packages/skins/src/forbidden-words.test.ts` і `test/texts/forbidden-names.test.ts`.
- WIPO Global Brand Database, 29.12, точна фраза, усі відомства й класи: 0 записів для Lamplight Reef, Sunlit Shallows, Pearl Terraces, Whale Opera, Jellyfish Garden, Octopus Cafe, Geyser Baths, Turtle Rest, Mast Hotel, Seahorse Stable, Sunken Fair, Dome Beach.
- «Bubble Mill»: чинний знак є лише в Японії для прикрас (клас 14), знак у США припинено. «Lava Glass»: заявку в Новій Зеландії (клас 21) припинено. Обидві назви лишено: вони не для ігор.
- «Pearl Palace» має чинні знаки для ігор і розваг (класи 9 і 41, США, ЄС, Велика Британія), тож палац названо Nacre Palace.
- Назву поля спершу планували «Перлинна глибінь» / Pearl Deep, але вона надто близька до Pearl Abyss, видавця ігор. «Lantern Reef» відкинуто: так названо чужу аркадну гру. Пошук у вебі 29.12 гри чи бренду Lamplight Reef або «Ліхтарний риф» не знайшов.
- Решту назв (зокрема Nacre Palace, Warm Hollow, Kelp Grove) і українські назви в реєстрах окремо не шукали: це описові слова. Повну перевірку юристом, як і для інших скінів, лишено в #123.
