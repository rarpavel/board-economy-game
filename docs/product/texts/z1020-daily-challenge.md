## Випробування дня (§4.490–§4.492)

Spec §25 З1020 (D1280–D1285, 29.12).

### §4.490 Картка у списку випробувань

Стоїть першою у шторці «Випробування». Дата в `{date}` без року, як у мові гравця: «29 грудня», «29 December».

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.daily.title` | Випробування дня | Challenge of the day |
| `ui.daily.name` | Випробування дня, {date} | Challenge of the day, {date} |
| `ui.daily.note` | Стіл, кубики й картки сьогодні однакові для всіх. Нове випробування щодня опівночі, спроб скільки завгодно | Today everyone gets the same table, dice and cards. A new challenge every midnight, as many tries as you like |
| `ui.daily.passed` | Пройдено, раунд {n} з {total} | Passed, round {n} of {total} |
| `ui.daily.goal.group` | Збери повну групу за {rounds} раундів: купуй або міняйся | Complete a set within {rounds} rounds: buy or trade |
| `ui.daily.goal.levels` | Повна група вже твоя. Збудуй {n} рівнів разом на всіх об'єктах за {rounds} раундів | A full set is already yours. Have {n} levels across your properties within {rounds} rounds |
| `ui.daily.goal.debtFree` | Чотири об'єкти в заставі. За {rounds} раундів викупи всі застави й май щонайменше {cash} готівки | Four of your properties are mortgaged. Within {rounds} rounds, redeem them all and hold at least {cash} in cash |
| `ui.daily.goal.lead` | Суперники мають більше майна. Коли закінчиться раунд {rounds}, твій капітал має бути найбільшим | Your rivals own more. When round {rounds} ends, your net worth must be the highest |
| `ui.daily.goal.lastStanding` | Один суперник і твоя забудова проти його готівки. Доведи його до банкрутства за {rounds} раундів | One rival: your buildings against their cash. Bankrupt them within {rounds} rounds |

### §4.491 Кінець і «Поділитися»

Текст не каже, яка була мета і як її досягнуто. `ui.daily.tomorrow` стоїть лише поки той самий день.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.daily.tomorrow` | Завтра буде нове випробування | There will be a new challenge tomorrow |
| `ui.daily.shareText` | Rollisle, випробування дня, {date}: пройдено, раунд {n} з {total}. Спробуй і ти: {link} | Rollisle, challenge of the day, {date}: passed, round {n} of {total}. Try it too: {link} |

### §4.492 Рядок у «Грати» й новина

`waits` або `done` стоїть у картці «Випробування» серед способів грати. Новина заступає рядок про самі випробування: веде туди ж.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.daily.waits` | Випробування дня чекає на тебе | Today's challenge is waiting for you |
| `ui.daily.done` | Випробування дня пройдено, завтра буде нове | Today's challenge is passed, a new one comes tomorrow |
| `ui.news.daily` | Випробування дня: щодня нове, однакове для всіх | Challenge of the day: a new one daily, the same for everyone |
