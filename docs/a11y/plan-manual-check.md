# Manual check of the «План» layer with real screen readers (#106)

Evidence for #108; needs the devices of #139 (Pasha). What a machine can check is already in tests: landmarks, cell names and live regions (`packages/client/src/plan/*.test.*`), and a match with the keyboard alone (`packages/client/e2e-scripted/keyboard-match.e2e.ts`, `auction-keys.e2e.ts`). This list is only what needs a person to listen.

## Before the check
- Open https://play.rollisle.com, Налаштування → Доступність → turn on «Я користуюсь скрінрідером».
- Start a solo match with «Без таймерів».
- Fill one column per device: «ok», or what was heard instead. A failed row becomes an issue that names #108.

## Steps

| # | Step | Expected (UX spec v2 §7, texts-v1 §7) | VoiceOver, macOS Safari | VoiceOver, iOS Safari | TalkBack, Android Chrome |
| --- | --- | --- | --- | --- | --- |
| 1 | Move by headings or landmarks | Дії, Стан партії, Гравці, Поле, Моє майно, Журнал; the board picture is never read | | | |
| 2 | Wait for the own turn | «Твій хід» is spoken by itself and interrupts other speech | | | |
| 3 | Press «Кинути» | The roll, the cell and its name are spoken; focus does not jump away | | | |
| 4 | Land on a free holding | Focus goes to the card; name, price and both buttons are read; after buying, the purchase is spoken | | | |
| 5 | Decline a purchase | The auction start is spoken; bids come at most once in 2 s; «Пас» is reachable | | | |
| 6 | Read a cell of «Поле» | Index, name, group, owner, level, rent, who stands there; no «1 of 32» before it | | | |
| 7 | Mortgage and redeem a holding in «Моє майно» | Each button names its holding and amount | | | |
| 8 | Offer a trade | The draft reads both sides, the balance and why «Надіслати» is off, if it is | | | |
| 9 | Pay a debt, when one comes | The debt is spoken at once; the step «Заставити …» and «Сплатити» are reachable | | | |
| 10 | Listen to three bot turns | Speech keeps up and does not repeat old moves; focus stays in place | | | |
| 11 | Finish or surrender | The results are read from the heading: place, capital, XP | | | |
| 12 | Repeat steps 1–4 in English | Ukrainian text is not read with English rules, and the other way round | | | |

| | VoiceOver, macOS Safari | VoiceOver, iOS Safari | TalkBack, Android Chrome |
| --- | --- | --- | --- |
| Device and OS version | | | |
| Date | | | |
