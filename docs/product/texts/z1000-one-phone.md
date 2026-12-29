## Компанією за одним пристроєм (§4.470–§4.473)

Партія на 2–5 людей, які передають один телефон (spec §25 З1000), 29.12.

### §4.470 Передати телефон

`{name}`: хто бере пристрій. `{from}`: хто пропонує обмін або відмовляється від нього.

| Ключ                   | UK                                                    | EN                                      |
| ---------------------- | ----------------------------------------------------- | --------------------------------------- |
| `ui.pass.title`        | Передай телефон: {name}                               | Pass the phone: {name}                  |
| `ui.pass.screen`       | До екрана: {name}                                     | At the screen: {name}                   |
| `ui.pass.take`         | Це я                                                  | That's me                               |
| `ui.pass.why.role`     | Час вибрати роль                                      | Time to pick a role                     |
| `ui.pass.why.turn`     | Твій хід                                              | Your turn                               |
| `ui.pass.why.card`     | Картка чекає на твоє рішення                          | A card is waiting for your choice       |
| `ui.pass.why.debt`     | Треба закрити борг                                    | There is a debt to cover                |
| `ui.pass.why.trade`    | Для тебе є обмін. Пропонує {from}                     | There is a trade for you, from {from}   |
| `ui.pass.why.rejected` | Обмін не відбувся, відповідає {from}. Твій хід триває | No deal, says {from}. Your turn goes on |

### §4.471 Аукціон для всіх за столом

| Ключ                           | UK                                   | EN                                |
| ------------------------------ | ------------------------------------ | --------------------------------- |
| `ui.tableAuction.how`          | Ставка: вибери суму й торкнись імені | To bid, pick a sum and tap a name |
| `ui.tableAuction.sum`          | Сума ставки                          | The bid                           |
| `ui.tableAuction.who`          | Хто ставить                          | Who bids                          |
| `ui.tableAuction.noMore`       | Більше ніхто                         | Nobody else                       |
| `ui.tableAuction.bots`         | Далі торгуються лише боти            | Only the bots bid on              |
| `ui.tableAuction.passed`       | Хто спасував? Дивиться лише {name}   | Who passed? For {name} only       |
| `ui.tableAuction.nobodyPassed` | Пасів ще немає                       | No passes yet                     |

### §4.472 Зібрати гравців і продовжити

`{n}`: номер гравця. `{names}`: імена через кому. `{round}`: номер раунду.

| Ключ                    | UK                                                             | EN                                                        |
| ----------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| `ui.together.title`     | За одним пристроєм                                             | On one device                                             |
| `ui.together.desc`      | 2–5 людей передають телефон по черзі. Без інтернету й акаунтів | 2–5 people pass the phone round. No internet, no accounts |
| `ui.together.open`      | Зібрати гравців                                                | Gather players                                            |
| `ui.together.people`    | Людей за пристроєм                                             | People at the device                                      |
| `ui.together.name`      | Гравець {n}                                                    | Player {n}                                                |
| `ui.together.sameName`  | Імена мають бути різні                                         | The names must differ                                     |
| `ui.together.namesNote` | Імена лишаються на цьому пристрої.                             | The names stay on this device.                            |
| `ui.together.start`     | Почати партію                                                  | Start the match                                           |
| `ui.together.saved`     | Незакінчена партія: {names}. Раунд {round}                     | Unfinished match: {names}. Round {round}                  |

### §4.473 «Що нового»

Рядок замість «Немає інтернету? Грай з ботами просто на пристрої» (§4.421): у картці три рядки.

| Ключ               | UK                                                              | EN                                                          |
| ------------------ | --------------------------------------------------------------- | ----------------------------------------------------------- |
| `ui.news.together` | Немає інтернету? Грай з ботами або компанією за одним телефоном | No internet? Play against bots or with friends on one phone |
