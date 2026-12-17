# Онлайн-гра в стилі Monopoly: аналіз ринку і юридичних ризиків

Dec 13, 2026 · @Pasha

## Executive summary

Онлайн-гру з механікою, схожою на Monopoly, можна легально зробити і продавати глобально, якщо не копіювати бренд, назви, тексти і візуальний стиль Hasbro, а скіни будувати на власних світах. Механіка «кубики → купівля → оренда → банкрутство» не захищена авторським правом; це підтверджують Business Tour і Rento, які роками працюють у всіх великих сторах. Офіційні LOTR і Harry Potter для інді на старті недосяжні, а використання без ліцензії означає видалення гри.

- **Ринок.** Онлайн board games \~$2,3 млрд (2025), mobile 71%, multiplayer 64%. Monopoly GO заробив понад $8 млрд, але це інший жанр (coin looter). Наша реальна конкуренція: Business Tour (55% позитивних відгуків у Steam), Rento (3,4/5 в App Store), Richup.io (\~1,5 млн візитів на місяць). Ніша сучасної онлайн-партії з друзями, з якісним UX і тематичними світами, слабко зайнята.
- **Бренд.** MONOPOLY, «Go to Jail», «Boardwalk» та інші є чинними торговельними марками Hasbro. Назва і метадані без «monopoly/opoly» обов’язкові: так закінчилася справа Scrabulous.
- **Авторське право.** Захищено вигляд, а не правила (Tetris v. Xio). Власна дошка, тексти, фішки і хоча б кілька механічних відмінностей суттєво знижують ризик.
- **Франшизи.** LOTR ліцензує Middle-earth Enterprises (Embracer → Fellowship Entertainment), HP ліцензує Warner Bros. Ліцензії дістаються великим студіям з портфоліо; роялті 5–15% плюс великі гарантії. Рішення: оригінальні фентезі- і магічні світи, а ліцензії шукати після метрик.
- **Монетизація.** Найбезпечніше: free-to-play + косметика за фіксованою ціною. Loot boxes і платні кидки ведуть до PEGI 16+, заборон для неповнолітніх у Бразилії та Бельгії і ризиків від EU Digital Fairness Act.
- **Приватність.** GDPR, оновлений COPPA (з квітня 2026), UK Children’s Code і закон Бразилії вимагають age gate, мінімум даних і модерацію чату.

*Документ не є юридичною консультацією. Перед комерційним запуском варто отримати висновок IP-юриста і юриста з privacy.*

## Ринок: розмір і тренди

Сегмент онлайн-настільних ігор невеликий, але стабільний: близько $2,3 млрд у 2025 і прогноз $3,5 млрд у 2031 (CAGR \~5,3%) за [Mordor Intelligence](https://www.mordorintelligence.com/industry-reports/global-online-board-games-market). Над ним стоїть один гігант, Monopoly GO, який сам заробив більше, ніж увесь цей сегмент за оцінкою Mordor, бо Mordor рахує класичні board-ігри, а Monopoly GO фактично гібрид board + social casino.

| Показник | Значення | Джерело |
| --- | --- | --- |
| Мобільний IAP-ринок ігор, 2025 | $81,75 млрд, +1,3% YoY (з урахуванням інфляції фактично стагнація) | [Sensor Tower via GameDev Reports](https://gamedevreports.substack.com/p/sensor-tower-state-of-gaming-2026) |
| Завантаження мобільних ігор, 2025 | 50,4 млрд, −7,2% YoY | там само |
| Онлайн board games, 2025 | \~$2,28 млрд; mobile 70,6%, IAP 45,7%, multiplayer 63,8% | [Mordor Intelligence](https://www.mordorintelligence.com/industry-reports/global-online-board-games-market) |
| Регіони board games | APAC 34,5%, Північна Америка \~28%, Європа \~22%, Близький Схід росте найшвидше | там само |
| Monopoly GO, lifetime | понад $8 млрд (літо 2026), $6 млрд у 2025 | [PocketGamer.biz](https://www.pocketgamer.biz/monopoly-go-surpasses-8-billion-in-lifetime-player-spending/) |

Висновки для нас:

- Загальний мобільний ринок майже не росте, а нових гравців купувати дорожче (завантаження падають). Виграють ігри з сильним утриманням і соціальною механікою (грати з друзями).
- Multiplayer і family/classic домінують у board-сегменті, тобто онлайн-гра з друзями це правильний фокус.
- Mobile дає \~70% виручки, але desktop/web (Steam, браузер) дешевий канал для старту і community.
- Monopoly як IP займає №1 серед мобільних IP за виручкою: попит на цю механіку доведений, але конкурувати «в лоб» з Monopoly GO неможливо.

## Конкуренти

Конкуренція ділиться на три групи: ліцензовані Monopoly-ігри (величезні бюджети), «coin looter»-ігри з кубиком (social casino-механіка) і нішеві інді-клони з класичною механікою. Наша гра конкурує саме з третьою групою, де лідери мають слабкі місця: застарілий вигляд, змішані відгуки, мало тематичного контенту.

| Гра | Тип / платформи | Модель монетизації | Масштаб і відгуки |
| --- | --- | --- | --- |
| [Monopoly GO](https://www.pocketgamer.biz/monopoly-go-surpasses-8-billion-in-lifetime-player-spending/) (Scopely, ліцензія Hasbro) | Coin looter, iOS/Android, не класична партія | F2P: кидки кубика як енергія, події, стікери, web-магазин Tycoon Club | понад $8 млрд lifetime; Hasbro отримувала \~$14 млн роялті на місяць ([WN Hub](https://wnhub.io/news/investment/item-48355)) |
| [Dice Dreams](https://sensortower.com/blog/dice-dreams-boosted-by-launch-of-fellow-coin-looter-monopoly-go) (SuperPlay) | Coin looter, mobile | F2P, IAP за кидки | понад $400 млн gross (липень 2024); США головний ринок |
| [Business Tour](https://store.steampowered.com/app/397900) (8Floor) | Класична механіка, PC (Steam, Epic), iOS/Android | F2P + 10 DLC ($2,99–9,99: персонажі, стартові паки) | з 2017; 18 тис. відгуків у Steam, лише 55% позитивних (Mixed) |
| [Rento Fortune](https://apps.apple.com/app/id1231737310) (LAN-Games) | Класична механіка, mobile, PC, Switch | F2P: монети $0,99–8,99, «без реклами» $1,99, платні дошки/режими | до 8 гравців онлайн, кастомні правила; App Store 3,4/5 |
| [Richup.io](https://www.producthunt.com/products/richup-io) | Класична механіка, браузер | Безкоштовно, магазин косметики за Coins | \~1,4–1,8 млн візитів на місяць, 38% трафіку зі США, спад у вересні–листопаді 2026 ([Semrush](https://semrush.com/website/richup.io/overview)) |
| [Monopoly Plus](https://delistedgames.com/?p=26789) (Ubisoft, ліцензія) | Класична механіка, PC/консолі | Premium | знято з продажу у вересні–жовтні 2024 на користь Monopoly (2024) |

Що це означає:

- Класичну механіку в онлайні тримають інді-студії з посереднім UX і змішаними відгуками. Це головне вікно можливостей.
- Richup.io доводить, що браузерна гра без встановлення збирає мільйони візитів. Вхід через web із запрошенням друзів за посиланням дуже дешевий.
- Coin looter (Monopoly GO, Dice Dreams) заробляє найбільше, але це інший жанр: це solo-прогресія з кидками як енергією, а не партія з друзями. Копіювати його без бюджету на UA (user acquisition) нереально.

## Монетизація і аудиторія

Для класичної онлайн-партії найбезпечніша модель: безкоштовний вхід і продаж косметики (скіни дошок, фішки, анімації кубиків, емоції), без впливу на результат гри. У board-сегменті IAP дає \~46% виручки, а підписки та season pass ростуть найшвидше ([Mordor Intelligence](https://www.mordorintelligence.com/industry-reports/global-online-board-games-market)).

| Модель | Хто так робить | Плюси | Ризики |
| --- | --- | --- | --- |
| Free + косметика (скіни, фішки) | Richup.io, Business Tour | Низький поріг входу, скіни прямо лягають на нашу ідею тем | Потрібна велика аудиторія, конверсія зазвичай 1–5% |
| Платні тематичні дошки / DLC | Business Tour, Rento | Прозоро, легко пояснити, добре на Steam | Ділить гравців між дошками, якщо не можна грати разом |
| Premium (одноразова покупка) | Monopoly Plus | Немає претензій до монетизації | Мало гравців онлайн, важко зібрати лобі |
| Battle pass / підписка (без реклами, ексклюзивні скіни) | ринок загалом, Rento «NO ADS» | Передбачуваний дохід | Потрібен регулярний контент |
| Енергія за кидки (coin looter) | Monopoly GO, Dice Dreams | Найвища виручка в жанрі | Агресивна монетизація, ризик gambling-регуляцій, величезний UA-бюджет |
| Реклама (rewarded video) | Rento | Дохід з тих, хто не платить | Псує враження в живій партії з друзями |

Аудиторія: класичні board-ігри онлайн грають компанії друзів і сім’ї (family/classic \~28% сегмента), а coin looter-ігри більше орієнтовані на дорослих, зокрема жінок 35+, як у social casino. Основні ринки за виручкою: США, далі Велика Британія, Німеччина, Франція, Канада ([Sensor Tower](https://sensortower.com/blog/dice-dreams-boosted-by-launch-of-fellow-coin-looter-monopoly-go)); за кількістю гравців: APAC.

## Ніша і диференціація

Наша ніша: сучасна онлайн-партія з друзями на класичній механіці «купи нерухомість → бери оренду → збанкрутуй суперників», де кожна тематична карта змінює і вигляд, і правила. У лідерів цієї ніші (Business Tour, Rento, Richup.io) скіни це переважно нові назви клітинок, а не новий геймплей.

Рекомендовані точки відмінності:

1. Тематичні світи з власними правилами. Наприклад, у фентезі-світі замок замість готелю і клітинки «дракон спалює квартал», у чарівній академії заклинання замість карток «Шанс». Це їхній основний сенс і водночас юридичний захист (див. розділ про прецеденти).
2. Короткі партії 15–25 хвилин. Класична гра триває години, це головна скарга гравців. Таймер раундів, швидкі аукціони, перемога за очками.
3. Крос-платформа з першого дня: web + iOS + Android + Steam в одному лобі, запрошення за посиланням, як у Richup.io.
4. Якісні анімації як продукт: кидок кубиків, будівництво, банкрутство. Саме це і продається як косметика.
5. Соціальне: голосовий чат або емоції, режим для стрімерів (глядачі впливають на події), кастомні правила лобі.
6. Чесна монетизація: скіни та карти за фіксованою ціною, без pay-to-win і без випадкових покупок. Це і маркетинговий аргумент проти Monopoly GO, і захист від gambling-регулювання.

Реалістична ціль для інді: не конкурувати з Monopoly GO, а забрати частку в Business Tour і Richup.io: це сотні тисяч активних гравців, які вже шукають саме такий продукт.

## Торговельна марка Monopoly і trade dress

*Цей і наступні юридичні розділи є аналітичним оглядом, а не юридичною консультацією. Перед запуском потрібна перевірка IP-юристом.*

Слово MONOPOLY і фірмові фрази гри зареєстровані і активно захищаються Hasbro, тому їх заборонено використовувати ні в назві, ні в грі, ні в рекламі. За даними UK IPO, Hasbro має 319 діючих торгових марок MONOPOLY у США і 62 у Великій Британії ([UK IPO blog](https://ipo.blog.gov.uk/2023/12/22/monopoly-and-the-inventor-who-was-streets-ahead/)).

| Елемент | Статус | Що робити |
| --- | --- | --- |
| Слово MONOPOLY, логотип | Зареєстрована марка, сотні реєстрацій у світі | Не використовувати в назві, описі в сторі, ключових словах ASO і рекламі |
| «GO TO JAIL» | Зареєстрована марка Hasbro, поновлена у 2013, клас 28 ([Justia](https://trademarks.justia.com/743/74/go-to-74374546.html)) | Власні назви кутових клітинок |
| «BOARDWALK» | Зареєстрована марка для настільних ігор, клас 28 ([Justia](https://trademarks.justia.com/746/03/boardwalk-74603629.html)) | Не використовувати класичні назви вулиць Атлантік-Сіті / Лондона в тому ж порядку |
| Фрази на кшталт «Collect $200 salary as you pass GO» | Також подавались як марки Hasbro | Власні формулювання, інша сума і валюта |
| Mr. Monopoly, фішки (машинка, циліндр, собака), фірмова кольорова схема дошки | Авторське право і trade dress | Власний маскот, власні фішки, інша палітра кольорових груп |

Що таке trade dress для нас: загальне враження від продукту. Якщо скріншот нашої дошки можна плутати з Monopoly (квадрат з 40 клітинок, та сама послідовність кольорів, червоний логотип у центрі, світло-зелений фон), це ризик. Стори також відхиляють додатки, що виглядають як копія чужого бренду (див. розділ про App Store / Google Play).

Історичний нюанс: у 1982 році Ninth Circuit у справі [Anti-Monopoly v. General Mills Fun Group](https://law.resource.org/pub/us/case/reporter/F2/684/684.F2d.1316.81-4281.html) визнав слово Monopoly загальним (generic). Конгрес у відповідь у 1984 ухвалив Trademark Clarification Act, і права Hasbro на марку відновлені і діють. Рахувати на «generic» сьогодні не можна. Приклад Anti-Monopoly водночас показує, що тип гри сам по собі нікому не належить: подібна гра продається досі. Оригінальний патент на The Landlord’s Game припинив дію ще у 1923 році.

## Авторське право: механіка проти оформлення

Механіку гри (кубики, купівля ділянок, оренда, будинки, банкрутство) авторське право не захищає: це ідея. Захищений конкретний вираз: тексти правил і карток, арт, дизайн дошки, персонажі, а також сукупність візуальних рішень (look and feel).

| Прецедент | Що сталося | Урок для нас |
| --- | --- | --- |
| [Tetris Holding v. Xio Interactive](https://en.wikipedia.org/wiki/Tetris_Holding,_LLC_v._Xio_Interactive,_Inc.) (США, 2012) | Механіка падаючих блоків не захищена, але клон Mino скопіював поле 20×10, тінь фігури, кольори. Суд: порушення авторського права і trade dress | Копіювати механіку можна, вигляд ні. Тест: якщо треба «прижмуритись», щоб побачити різницю, це порушення |
| [Scrabulous / Lexulous](https://en.wikipedia.org/wiki/Lexulous) (Індія/США, 2008) | Hasbro подала позов, гру видалили з Facebook. Високий суд Делі: саму гру не можна захистити, але назву, схожу на Scrabble, використовувати не можна. Після ребренду в Lexulous і зміни правил (8 фішок, інші бонуси і очки) Hasbro відкликала позов | Назва повинна бути не схожою на Monopoly (не «Monopolis», «PolyBusiness» чи «Monopoly-like»). Змінені правила додатково захищають |
| [Anti-Monopoly](https://law.justia.com/cases/federal/district-courts/FSupp/515/448/1963162/) (США, 1974–1985) | Багаторічний спір про назву. Гра з схожою механікою існує досі | Механіка не проблема, проблема в назві і бренді |

Ринкове підтвердження: Business Tour і Rento роками продаються в Steam, App Store і Nintendo eShop з тією самою механікою під власними назвами. Примітка: Rento на Microsoft Store додає до назви «Realize your Monopoly» ([Microsoft Store](https://www.microsoft.com/store/productId/9NBLGGH4X4GN)). Це приклад того, чого робити не варто: навіть ключове слово в описі створює ризик скарги від Hasbro до стору.

Юрисдикції: принцип «ідея не захищається, вираз захищається» закріплений у ст. 9(2) TRIPS і діє у США, ЄС, Великій Британії та Україні. Виняток: Китай. Там механіку теж не захищає копірайт, але суди карають «reskinning» через закон про недобросовісну конкуренцію: у справі Rise of Kingdoms vs Commander (2024) клон заплатив понад 10 млн юанів ([Dreyfus](https://www.dreyfus.fr/en/2025/07/16/video-games-china-strictly-sanctions-reskinning-on-the-grounds-of-unfair-competition/)). Перед виходом у Китай потрібна окрема перевірка (там і так потрібна держліцензія ISBN для ігор).

## Ліцензування франшиз LOTR і Harry Potter

Для інді-студії без історії релізів офіційна ліцензія на Володаря перснів чи Гаррі Поттера на старті практично недосяжна, а використання без ліцензії гарантує видалення зі сторів і претензії. Власники цих IP активно захищають навіть назви кафе і пабів.

|  | Володар перснів / Хоббіт | Гаррі Поттер |
| --- | --- | --- |
| Хто видає ліцензію на ігри | [Middle-earth Enterprises](https://en.wikipedia.org/wiki/Middle-earth_Enterprises) (Embracer з 2022; переходить у Fellowship Entertainment, лістинг планується у 2027, [Gematsu](https://gematsu.com/2026/05/embracer-group-to-split-into-two-companies-fellowship-entertainment-and-embracer)) | Warner Bros. Games / лейбл Portkey Games ([GamesBeat](https://gamesbeat.com/warner-bros-interactive-conjures-up-portkey-games-to-oversee-harry-potter-license/)) |
| Що належить | Імена персонажів, назви місць, предметів, подій, частина фраз. Авторське право на тексти книг належить Tolkien Estate | Бренд Wizarding World, образи з фільмів; авторське право на книги у Дж. К. Роулінг |
| Хто вже має ліцензії | Warner Bros. Games, EA (mobile), Daedalic, North Beach Games, Games Workshop, Free League | Jam City (Hogwarts Mystery), Avalanche (Hogwarts Legacy), Hasbro (настільні ігри) |
| Як отримували | Великі студії з портфоліо | Jam City: «сотні мільйонів завантажень» і досвід з Marvel, Fox ([PocketGamer.biz](https://www.pocketgamer.biz/how-jam-city-earned-a-deal-with-harry-potter)) |
| Приклади захисту | Погрози кафе Hungry Hobbit (2011), пабу The Hobbit (2012) | Warner Bros. знімала з краудфандингу неліцензовану HP-гру і змусила змінити назву ([World IP Review](https://www.worldipreview.com/news/warner-bros-sees-no-magic-in-unauthorised-harry-potter-game-8016)) |
| Коли книги стануть public domain | ЄС, Велика Британія, Україна: 1 січня 2044 (70 років після смерті Толкіна, 1973). Нова Зеландія: уже з 2024, але лише тексти книг. Торговельні марки і образи з фільмів не спливають | Через десятиліття: авторка жива |

Орієнтири вартості: роялті за IP у іграх зазвичай 5–15% від чистої виручки, плюс аванс і minimum guarantee, які для топ-франшиз обговорюються індивідуально і можуть сягати сотень тисяч доларів ([Legal Moves](https://legalmoveslawfirm.com/licensing-deal-financial-terms/)). Для масштабу: Hasbro отримує від Monopoly GO близько $14 млн роялті на місяць ([WN Hub](https://wnhub.io/news/investment/item-48355)).

Практичний висновок: запускати власні теми, а ліцензію шукати після того, як гра покаже метрики (DAU, retention, виручку). Тоді є з чим іти до ліцензіара, а реалістичнішими першими партнерами будуть менші IP: інді-фентезі книги, аніме, настільні RPG, футбольні клуби, міста і туристичні бренди.

## Оригінальні теми без порушень

Жанри не належать нікому: «епічне фентезі з ельфами і гномами» чи «школа магії» можна робити вільно, якщо не брати конкретні імена, місця, сюжети, символи і впізнаваний візуал франшизи. Ельфи, гноми, дракони, орки, чарівники походять з міфології і давно стали загальними.

| Можна (жанрові елементи) | Не можна (конкретне IP) |
| --- | --- |
| Ельфи, гноми, дракони, орки, чарівні кільця як загальний мотив | Фродо, Гендальф, Мордор, Ширь, Єдиний перстень, слово «hobbit» |
| Школа магії, факультети з власними назвами, чарівні палички | Гоґвортс, Ґрифіндор, квідич, магли, Дамблдор, шрам-блискавка |
| Мапа вигаданого континенту з горами, лісами, вулканом | Мапа Середзем’я або схожі обриси материка й назви |
| Власний шрифт і стиль, натхненний середньовіччям | Шрифти й логотипи фільмів (Ringbearer, HP-шрифт), саундтреки |
| Публічний домен: міфи (скандинавські, слов’янські, грецькі), Артуріана, казки братів Грімм, Шерлок Голмс (книги), Аліса в Країні чудес | Дизайни з екранізацій, навіть якщо першоджерело у public domain (наприклад, Аліса від Disney) |

Правила для команди:

1. Не писати в назві, описі, тегах і рекламі «як Гаррі Поттер», «у стилі LOTR». Це і порушення торгової марки, і причина відмови в App Store за 5.2.1.
2. Перевіряти кожну назву клітинки, персонажа і світу через пошук і бази TMview / USPTO.
3. Тримати moodboard, ескізи і дати створення артів. Це доказ незалежної творчості у разі спору.
4. Брати референси з кількох джерел, щоб жоден скін не виглядав як копія одного твору.
5. Для AI-генерованого арту: не використовувати промпти з назвами франшиз; у США чисто AI-генерований арт не захищається авторським правом, тож ключові ассети варто доопрацьовувати вручну.

Темам, які приносять гроші і при цьому безпечні: слов’янське фентезі (сильна сторона для української команди), кіберпанк-мегаполіс, піратський архіпелаг, космічна колонія, стімпанк, реальні міста світу (назви вулиць і міст не захищені, але логотипи брендів на будівлях захищені).

## Вимоги App Store і Google Play

Головний ризик у сторах для нас не суд, а відмова на рев’ю або видалення після скарги правовласника. Це стається швидше і дешевше для Hasbro чи Warner Bros., ніж позов.

| Правило | Що каже | Що робити |
| --- | --- | --- |
| [Apple 4.1 Copycats](https://developer.apple.com/app-store/review/guidelines/) | Не копіювати популярні додатки з дрібними змінами назви чи UI; не використовувати чужі іконки, бренди, назви | Власний візуальний стиль, іконка без дошки «як у Monopoly» |
| [Apple 5.2.1 IP](https://developer.apple.com/app-store/review/guidelines/) | Заборонено чужі марки і твори без дозволу, а також оманливі чи copycat-метадані | Жодного «Monopoly», «Harry Potter», «LOTR» у назві, описі, keywords |
| [Apple 3.1.1](https://developer.apple.com/app-store/review/guidelines/) і [Google Play](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en) | Випадкові платні предмети (loot boxes): шанси треба показати до покупки | Краще взагалі без loot boxes |
| Apple 5.3.3–5.3.4 | IAP не можна використовувати для real-money gaming; така гра потребує ліцензій і гео-обмежень | Ігрова валюта ніколи не виводиться в реальні гроші і не передається між гравцями |
| Simulated Gambling (Apple) | «Frequent/Intense Simulated Gambling» означає рейтинг 17+ у всіх країнах з 2019 ([MacRumors](https://www.macrumors.com/2019/08/20/apple-simulated-gambling-apps-17-plus-rating/)) | Кубики у настільній грі це не gambling; не додавати слоти, рулетку, «казино»-клітинки. Monopoly GO має 9+ ([App Store](https://apps.apple.com/us/app/1621328561)) |
| [Apple 1.3 Kids Category](https://developer.apple.com/app-store/review/guidelines/) | Без сторонньої аналітики і реклами, покупки лише за parental gate | Не подаватись у Kids Category; цільовий рейтинг 9+ / 12+ |
| [Apple 4.8 Login](https://developer.apple.com/app-store/review/guidelines/) | Якщо є Google/Facebook login, потрібна альтернатива з прихованим email (на практиці Sign in with Apple) | Закласти в архітектуру акаунтів |
| Платежі | У мобільних додатках цифровий контент продається через IAP (комісія 15–30%); окремий web-магазин як Tycoon Club у Monopoly GO тепер можливий у США і ЄС з обмеженнями | Спільний акаунт і інвентар між web, Steam і mobile; увага до правил сторів щодо cross-platform покупок |

Відкрите питання: точні умови для зовнішніх платежів залежать від країни і часто змінюються; перевірити свіжі правила перед дизайном магазину.

## Лутбокси і gambling-регулювання

Кубики в настільній грі самі по собі не є азартною грою: gambling виникає, коли сходяться три елементи: ставка за реальні гроші, випадковість і виграш з цінністю. Ризик для нас з’явиться лише якщо додати платні випадкові скриньки, платні кидки кубика або торгівлю предметами за гроші.

| Регіон | Статус (грудень 2026) | Вплив на нас |
| --- | --- | --- |
| Бельгія | Платні loot boxes вважаються нелегальним gambling з 2018 ([Programming Insider](https://programminginsider.com/loot-boxes-regulation-and-where-the-line-sits-in-2026/)) | Без loot boxes проблеми немає |
| Нідерланди | Рада стану у 2022 вирішила, що FIFA-паки не є азартною грою, і скасувала штраф EA ([CMS](https://cms.law/en/nld/legal-updates/dutch-court-rules-fifa-loot-boxes-not-a-game-of-chance-revokes-ea-penalty)); політична дискусія про заборону триває | Стежити |
| ЄС (споживче право) | 7 принципів CPC щодо віртуальних валют (березень 2025): ціни в реальних грошах, без кількох валют, без примусового перекуповування, 14 днів на повернення, захист дітей ([Reed Smith](https://www.reedsmith.com/articles/qas-on-the-eu-consumer-protection-authorities-joint-guidance-paper/)). Digital Fairness Act очікується наприкінці 2026 | Одна м’яка валюта або прямі ціни в євро/доларах; пакети без «залишків» |
| Європа (PEGI) | З червня 2026: loot boxes = PEGI 16, social casino = PEGI 18, обмежені за часом пропозиції і battle pass = PEGI 12, щоденні нагороди = мінімум PEGI 7, необмежений чат без модерації = PEGI 18 ([Osborne Clarke](https://www.osborneclarke.com/insights/games-loot-boxes-get-16-plus-age-rating-europe-under-pegi-overhaul)) | Дизайнерські рішення прямо визначать віковий рейтинг і аудиторію |
| Велика Британія | Не gambling, саморегулювання індустрії; Online Safety Act і ICO Children’s Code для приватності | Див. розділ про приватність |
| Бразилія | Lei 15.211/2025: заборона loot boxes для до 18 з березня 2026, додаткові вимоги до чатів з неповнолітніми, штраф до 10% обороту в Бразилії ([PocketGamer.biz](https://www.pocketgamer.biz/brazil-bans-loot-boxes-for-under-18s-in-online-child-safety-measure)) | Чат з модерацією і батьківський контроль |
| Китай | Обов’язкове розкриття ймовірностей з 2017, ліміти для неповнолітніх, держліцензія на гру | Вихід тільки через місцевого видавця, не на старті |
| США | Федеральної заборони немає; штатові законопроекти не ухвалені; FTC карає за dark patterns і покупки дітей | Чесний checkout, без тиску таймерами |

Рекомендації: продавати косметику за фіксованою ціною (бачиш, що купуєш); не продавати кидки, перекидання чи переваги в партії; внутрішня «грошева» валюта гри не пов’язана з реальними грошима і обнуляється після партії; така схема тримає рейтинг на рівні PEGI 7–12 / 9+.

## Приватність і діти

Онлайн-гра з акаунтами і чатом обробляє персональні дані, а настільні ігри приваблюють дітей, тому приватність треба закласти в архітектуру з першого дня. Найпростіша стратегія: аудиторія 13+ (16+ в частині ЄС), але дизайн передбачає, що діти все одно прийдуть.

| Закон | Ключові вимоги | Що робити |
| --- | --- | --- |
| GDPR (ЄС) і UK GDPR | Правова підстава, мінімізація даних, право на видалення; згода батьків для дітей до 13–16 років залежно від країни (ст. 8) | Privacy policy, cookie-банер у web, кнопка «видалити акаунт», DPA з провайдерами |
| COPPA (США), оновлений | Діє з 22 квітня 2026: окрема згода батьків на передачу даних третім особам і таргетовану рекламу, письмова політика зберігання, штраф до $53 088 за порушення ([Hunton](https://www.hunton.com/privacy-and-cybersecurity-law-blog/coppa-rule-amendment-compliance-deadline-approaches), [Game Growth Advisor](https://gamegrowthadvisor.com/blog/2026-04-30-gaming-regulation-compliance-guide-2026/)) | Age gate при реєстрації; для дітей до 13 режим без вільного чату і таргетованої реклами |
| UK Children’s Code (AADC), Online Safety Act | Приватні налаштування за замовчуванням, без профілювання дітей, age assurance замість самодекларації; модерація чату | Чат зі скаргами, блокуванням, фільтром; або лише готові фрази/емоції |
| Бразилія (Lei 15.211/2025) | Захист неповнолітніх, батьківський контроль, обмеження чатів | Те саме що вище |
| Україна | Закон «Про захист персональних даних»; гармонізація з GDPR у процесі | Якщо відповідати GDPR, українські вимоги покриті |

Практичний мінімум для MVP: мінімум даних (нікнейм + email або Sign in with Apple/Google), аналітика без рекламних ID, готові фрази чи емоції замість вільного чату з незнайомцями, вільний чат лише в приватних лобі з друзями і з кнопкою скарги.

## Практичний план дій

Порядок кроків побудований так, щоб юридичні рішення, які дорого міняти потім (назва, візуальний стиль, монетизація), були ухвалені до розробки.

1. Назва і бренд (до будь-якого публічного кроку).
   - Придумати 3–5 назв без кореня «monopol», «poly», «opoly» і без відсилань до Hasbro.
   - Перевірити кожну у [TMview](https://www.tmdn.org/tmview/), USPTO і в App Store / Google Play; зайняти домен і хендли соцмереж.
   - Подати заявку на власну торговельну марку в класах 9, 28, 41 (ЄС або Мадридська система), коли назва остаточна.
2. Ігровий дизайн з власними відмінностями.
   - Інша форма поля (не обов’язково квадрат з 40 клітинок), власні назви клітинок і подій, своя валюта і суми.
   - Хоча б 2–3 механіки, яких немає в класиці: тематичні правила світу, коротший режим, своя система торгівлі.
   - Не використовувати фрази «Go to Jail», «Free Parking», «Chance», «Community Chest», «Boardwalk» та їх буквальні переклади.
3. Візуал і теми.
   - Власний арт-стиль, маскот і фішки; не повторювати кольорові групи і червоний логотип.
   - Перші 3–4 теми оригінальні (фентезі, магічна академія, кіберпанк, піратська). Жодних імен і символів з LOTR/HP.
   - Зберігати ескізи і дати створення як доказ незалежної творчості.
4. Монетизація без gambling-ризиків.
   - Free-to-play + косметика за фіксованою ціною; можливо battle pass і підписка без реклами.
   - Без loot boxes, без платних кидків, без виводу валюти в гроші. Ціни показувати в реальних грошах (принципи CPC).
5. Приватність і безпека.
   - Privacy policy, Terms of Service, видалення акаунта, age gate, модерований чат або готові фрази.
   - Цільовий рейтинг: 9+ (Apple), PEGI 7–12, Everyone 10+ або Teen (ESRB/IARC).
6. Запуск поетапно.
   - Web-версія і закрита бета (дешево, швидкі ітерації, як Richup.io), далі Steam, далі iOS/Android.
   - Перші ринки: США, Велика Британія, ЄС, Канада, Австралія (найвища виручка); Китай не на старті.
7. Перед комерційним запуском.
   - Консультація IP-юриста (назва, дизайн дошки, тексти) і юриста з privacy (політики, COPPA/GDPR). Це дешевше за перезапуск після скарги.
8. Ліцензії франшиз пізніше.
   - Після стабільних метрик звертатися до менших IP-власників, а великі франшизи розглядати лише з партнером-видавцем.

## Джерела

Ринок і конкуренти:

- [PocketGamer.biz: Monopoly GO surpasses $8 billion](https://www.pocketgamer.biz/monopoly-go-surpasses-8-billion-in-lifetime-player-spending/)
- [WN Hub: Hasbro royalties from Monopoly GO, H1 2025](https://wnhub.io/news/investment/item-48355)
- [Mordor Intelligence: Online Board Games Market](https://www.mordorintelligence.com/industry-reports/global-online-board-games-market)
- [GameDev Reports: Sensor Tower State of Gaming 2026](https://gamedevreports.substack.com/p/sensor-tower-state-of-gaming-2026)
- [Sensor Tower: Dice Dreams and coin looters](https://sensortower.com/blog/dice-dreams-boosted-by-launch-of-fellow-coin-looter-monopoly-go)
- [Steam: Business Tour](https://store.steampowered.com/app/397900)
- [App Store: Rento](https://apps.apple.com/app/id1231737310)
- [Semrush: richup.io](https://semrush.com/website/richup.io/overview), [Product Hunt: Richup.io](https://www.producthunt.com/products/richup-io)
- [Delisted Games: Monopoly Plus](https://delistedgames.com/?p=26789)

Торговельні марки, авторське право, прецеденти:

- [UK IPO blog: Monopoly and the inventor](https://ipo.blog.gov.uk/2023/12/22/monopoly-and-the-inventor-who-was-streets-ahead/)
- [Justia: GO TO JAIL](https://trademarks.justia.com/743/74/go-to-74374546.html), [Justia: BOARDWALK](https://trademarks.justia.com/746/03/boardwalk-74603629.html)
- [Anti-Monopoly v. General Mills, 684 F.2d 1316](https://law.resource.org/pub/us/case/reporter/F2/684/684.F2d.1316.81-4281.html)
- [Tetris Holding v. Xio Interactive](https://en.wikipedia.org/wiki/Tetris_Holding,_LLC_v._Xio_Interactive,_Inc.)
- [Lexulous / Scrabulous](https://en.wikipedia.org/wiki/Lexulous)
- [Dreyfus: China sanctions reskinning](https://www.dreyfus.fr/en/2025/07/16/video-games-china-strictly-sanctions-reskinning-on-the-grounds-of-unfair-competition/)

Франшизи:

- [Middle-earth Enterprises](https://en.wikipedia.org/wiki/Middle-earth_Enterprises)
- [Gematsu: Embracer split, Fellowship Entertainment](https://gematsu.com/2026/05/embracer-group-to-split-into-two-companies-fellowship-entertainment-and-embracer)
- [GamesBeat: Portkey Games](https://gamesbeat.com/warner-bros-interactive-conjures-up-portkey-games-to-oversee-harry-potter-license/)
- [PocketGamer.biz: Jam City and Harry Potter](https://www.pocketgamer.biz/how-jam-city-earned-a-deal-with-harry-potter)
- [World IP Review: unauthorised Harry Potter game](https://www.worldipreview.com/news/warner-bros-sees-no-magic-in-unauthorised-harry-potter-game-8016)
- [Legal Moves: licensing deal financial terms](https://legalmoveslawfirm.com/licensing-deal-financial-terms/)

Стори, gambling, приватність:

- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Google Play: monetization and ads policy](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en)
- [MacRumors: simulated gambling 17+](https://www.macrumors.com/2019/08/20/apple-simulated-gambling-apps-17-plus-rating/)
- [Osborne Clarke: PEGI overhaul](https://www.osborneclarke.com/insights/games-loot-boxes-get-16-plus-age-rating-europe-under-pegi-overhaul)
- [Programming Insider: loot box regulation 2026](https://programminginsider.com/loot-boxes-regulation-and-where-the-line-sits-in-2026/)
- [CMS: Dutch court on FIFA loot boxes](https://cms.law/en/nld/legal-updates/dutch-court-rules-fifa-loot-boxes-not-a-game-of-chance-revokes-ea-penalty)
- [PocketGamer.biz: Brazil loot box ban](https://www.pocketgamer.biz/brazil-bans-loot-boxes-for-under-18s-in-online-child-safety-measure)
- [Reed Smith: CPC principles on virtual currencies](https://www.reedsmith.com/articles/qas-on-the-eu-consumer-protection-authorities-joint-guidance-paper/)
- [Hunton: COPPA amendment compliance](https://www.hunton.com/privacy-and-cybersecurity-law-blog/coppa-rule-amendment-compliance-deadline-approaches)
- [Game Growth Advisor: gaming regulation 2026](https://gamegrowthadvisor.com/blog/2026-04-30-gaming-regulation-compliance-guide-2026/)
