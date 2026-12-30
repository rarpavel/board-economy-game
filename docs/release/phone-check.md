# Phone check: one link for a real phone (#8, #11, #7)

https://play.rollisle.com/phone-check/ answers on a real phone what no emulator can. It needs no account and opens no room; it sends nothing about the device. The person copies the text at the end and sends it to us.

## For the person (about 2 minutes per place)
1. Open the link, type the phone's model, choose where the link was opened, press «Почати перевірку» and leave the phone alone for a minute.
2. Press «Перевірити сповіщення», allow them; a notice «Сповіщення працюють» should show.
3. Press «Скопіювати результат» and send the text.
4. Do the same where the link opens differently: Safari and the installed game on an iPhone, Chrome on Android, the link opened inside Telegram and inside Instagram.

The installed game on an iPhone opens at the home screen and has no address bar: there, check the game itself (a match keeps the screen on, «Твій хід» comes as a notice).

Good to know:
- Allowing notices here does not switch on the game's own: do that in the game, Налаштування. Refusing them here blocks them for the game too, in that browser.
- A page left open while the game is updated may say «поле не запустилось». Open it again.

## What each line answers

| Line | Question | Where it goes |
| --- | --- | --- |
| Плавність, Кадри | 60 s of the match's board (as many pixels as the game draws on that phone, the Ukrainian pack, 5 pawns hopping, buildings, coins): ≥ 55 fps, p95 ≤ 20 ms, no frame over 50 ms. Frames over 50 ms in the first 2 s, while the pictures go to the GPU, are also counted apart | #8, an ADR; row 5 of [checklist.md](checklist.md) |
| Перший кадр поля | Time from the tap and bytes over the network. Open the page anew for a cold number: a second run comes from the cache | #8 (≤ 5 MB); row 5 |
| Екран не гасне | Screen Wake Lock held through the run without a touch | #11 |
| Зв'язок із сервером гри | A WebSocket to the live server opens here. Joining a room in the same browser is still to be tried by hand | #11 |
| Сповіщення | Whether the browser has web push, and whether a notice shows. A push sent by the server is still to be tried in the game | #11, row 4 |

«Не визначено» is not a pass: the page was hidden during the run, or the board came up without its pictures. Then run it again.

Not covered: a 40-minute match without a crash and its memory (row 5), and the screen readers ([plan-manual-check.md](../a11y/plan-manual-check.md)).

## What a virtual phone checks instead
`.github/workflows/phones.yml` («Virtual phones», Tuesdays and on demand) plays the browser game in Chrome on an Android 16 emulator with Google Play, against a server on the same machine: `packages/client/e2e-phone/android.ts`. Its pictures are `phones.zip` in the draft release «Trial apps».
- `push`: a friend's call to a room (browser in the background, then closed), a rematch and «Твій хід» come as notices of the system through Google's push service; a touch opens the right place.
- `install`: «Додати Rollisle на екран», the icon, the game without the address bar, a notice that opens it. On a page at `localhost` Chrome makes a shortcut and not an app of its own, so that difference stays for a real phone.
- `match`: a friend's link, a whole match, the screen stays on, 30 s and 2 min away and back.

`.github/workflows/phones-iphone.yml` («Virtual iPhone», Tuesdays and on demand) plays the same game in Safari of the iPhone simulator: `packages/client/e2e-phone/iphone.ts`, pictures in `phones-iphone.zip` of the same release. It shows a friend's link for a new player and a whole match to its results. The buttons are pressed by a script in the page, not by a touch, because the touches of Safari's driver do not reach a page there. It does not show notices, the screen lock, coming back to the match or the game on the home screen.

Neither is a real phone: smoothness, memory, a maker's battery saver and notices on an iPhone are not covered. Row 4 of the checklist still needs the phones.

## In the code
`packages/client/phone-check/`, built after the client into `dist/phone-check/` by `pnpm --filter @rollisle/client build` (`vite.phone-check.config.ts`). The board's sequence is the one of the bench (`bench/runDiorama.ts`). On the dev server: `/phone-check/index.html`, `?seconds=N` for a short run.
