## Випробування проти ботів (§4.425–§4.428)

Spec §25 З950 (D1210–D1215, 29.12).

### §4.425 Хаб і список

Розділ у «Як граємо?» і шторка зі списком. Пройдене пам'ятає лише пристрій.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.challenge.title` | Випробування | Challenges |
| `ui.challenge.desc` | Короткі партії проти ботів: готова ситуація і одна мета. Без нагород, статистики й ліги | Short games against bots: a set situation and one goal. No rewards, stats or league |
| `ui.challenge.progress` | Пройдено: {n} з {total} | Passed: {n} of {total} |
| `ui.challenge.open` | Обрати випробування | Choose a challenge |
| `ui.challenge.easy` | Легке | Easy |
| `ui.challenge.medium` | Середнє | Medium |
| `ui.challenge.hard` | Складне | Hard |
| `ui.challenge.passed` | Пройдено | Passed |
| `ui.challenge.start` | Почати | Start |
| `ui.challenge.again` | Ще раз | Try again |

### §4.426 Назви й цілі

Числа ті самі, що в `packages/protocol/src/challenges.ts`.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.challenge.group.name` | Остання клітинка | The last piece |
| `ui.challenge.group.goal` | У тебе по одному об'єкту з трьох груп і мало грошей. Збери повну групу за 8 раундів: купуй або міняйся | You have one property in each of three groups and little cash. Complete a group within 8 rounds: buy or trade |
| `ui.challenge.build.name` | Будівельний сезон | Building season |
| `ui.challenge.build.goal` | Повна група вже твоя. Збудуй 7 рівнів разом на всіх об'єктах за 8 раундів | A full group is already yours. Have 7 levels across your properties within 8 rounds |
| `ui.challenge.debt.name` | Без застав | Out of mortgage |
| `ui.challenge.debt.goal` | Чотири об'єкти в заставі, а готівки 100. За 9 раундів викупи всі застави й май щонайменше 200 готівки | Four of your properties are mortgaged and you have 100 in cash. Within 9 rounds, redeem them all and hold at least 200 in cash |
| `ui.challenge.behind.name` | Наздогнати двох | Catch up with two |
| `ui.challenge.behind.goal` | Суперники мають більше майна. Коли закінчиться раунд 12, твій капітал має бути найбільшим | Your rivals own more. When round 12 ends, your capital must be the largest |
| `ui.challenge.duel.name` | Дуель | Duel |
| `ui.challenge.duel.goal` | Один суперник і твоя забудова проти його готівки. Доведи його до банкрутства за 15 раундів | One rival: your buildings against their cash. Bankrupt them within 15 rounds |
| `ui.challenge.underdog.name` | Проти забудови | Against the built city |
| `ui.challenge.underdog.goal` | Суперник уже будується на повній групі. Коли закінчиться раунд 15, твій капітал має бути найбільшим | A rival is already building on a full group. When round 15 ends, your capital must be the largest |

### §4.427 Під час партії й кінець

Рядок мети стоїть замість місця за капіталом; дотик показує мету повністю. `ui.challenge.leaveInfo` стоїть у питанні «Вийти».

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.challenge.goal` | Мета | Goal |
| `ui.challenge.round` | Раунд {n} з {total} | Round {n} of {total} |
| `ui.challenge.at.group` | Група: {n} з {total} | Group: {n} of {total} |
| `ui.challenge.at.levels` | Рівні: {n} з {total} | Levels: {n} of {total} |
| `ui.challenge.at.debtFree` | Застави: {n}, готівка: {cash} з {total} | Mortgages: {n}, cash: {cash} of {total} |
| `ui.challenge.at.lead` | Місце {n} з {total} | Place {n} of {total} |
| `ui.challenge.at.lastStanding` | Суперників у грі: {n} | Rivals left: {n} |
| `ui.challenge.won` | Випробування пройдено! | Challenge passed! |
| `ui.challenge.wonText` | «{name}»: мети досягнуто, раунд {n} з {total} | “{name}”: goal reached, round {n} of {total} |
| `ui.challenge.lost` | Цього разу не вийшло | Not this time |
| `ui.challenge.lostText` | «{name}»: раунди закінчилися раніше, ніж вдалося досягти мети | “{name}”: the rounds ran out before the goal was reached |
| `ui.challenge.lostOut` | «{name}»: банкрутство, партію закінчено | “{name}”: you went bankrupt, the game is over |
| `ui.challenge.next` | Наступне | Next one |
| `ui.challenge.list` | До списку | To the list |
| `ui.challenge.leaveInfo` | Це випробування закінчиться. Почати його знову можна будь-коли | This challenge will end. You can start it again any time |

### §4.428 Новина

Рядок картки «Що нового» (§4.320).

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.news.challenges` | Випробування: короткі партії проти ботів з однією метою | Challenges: short games against bots with one goal |
