## Поради після партії (§4.445)

Поради на власних рішеннях гравця (spec §25 З970, D1230–D1235), 29.12.

### §4.445 Поради після партії

Картка під «Як складалася партія» на підсумках і в минулій партії (spec §25 З970). Поради рахує пристрій гравця, коли той натискає «Показати поради».

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.advice.title` | Поради після партії | Advice after the match |
| `ui.advice.open` | Показати поради | Show advice |
| `ui.advice.busy` | Переглядаємо партію… | Going through the match… |
| `ui.advice.note` | Порівнюємо твою гру зі «Складним» ботом. Він бачить лише те, що було видно тобі | Your game next to the Hard bot's. It sees only what you could see |
| `ui.advice.none` | Для цієї партії немає порад, у яких ми впевнені | There is no advice we are sure of for this match |
| `ui.advice.failed` | Поради не відкрилися. Перевір зв'язок і спробуй ще раз | The advice did not open. Check your connection and try again |

### §4.446 Самі поради

Що відбувається, що робить «Складний» бот і чому. Без оцінки гравця; теперішній час, щоб не вгадувати рід (як у §4.290). Перед порадою стоїть `ui.plan.round`.

| Ключ | UK | EN |
| --- | --- | --- |
| `ui.advice.build` | Уся група «{group}» вже твоя, готівки {cash}, а нових рівнів немає {turns, plural, one {# хід} few {# ходи} many {# ходів} other {# ходу}} поспіль. «Складний» бот будує одразу, спершу на «{cell}»: звичайна рента там зростає з {rent} до {rentNext} | The whole set “{group}” is yours, you have {cash} in cash, and there is no new level for {turns, plural, one {# turn} other {# turns}} in a row. The Hard bot builds right away, first on “{cell}”: the usual rent there grows from {rent} to {rentNext} |
| `ui.advice.offer` | До повної групи «{group}» бракує лише «{cell}», її має {nick}, а пропозиції обміну від тебе немає {turns, plural, one {# хід} few {# ходи} many {# ходів} other {# ходу}} поспіль. «Складний» бот пропонує {price} готівкою: повна група подвоює ренту й відкриває будівництво | You need only “{cell}” for the full set “{group}”, {nick} has it, and there is no trade offer from you for {turns, plural, one {# turn} other {# turns}} in a row. The Hard bot offers {price} in cash: a full set doubles the rent and opens building |
| `ui.advice.lots` | Нижче за ціну до суперників переходять вільні клітинки: {n}. Найбільша різниця: {lots}. «Складний» бот купує їх або торгується на аукціоні: кожна приносить ренту й наближає до повної групи | Free spaces that go to rivals below their price: {n}. The biggest difference: {lots}. The Hard bot buys them or bids for them: each one brings rent and a step towards a full set |
| `ui.advice.lot` | «{cell}» за {price} замість {full} | “{cell}” for {price} instead of {full} |
