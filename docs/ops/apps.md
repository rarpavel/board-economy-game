# Пробні застосунки: Android і Mac

Оболонки в `apps/` відкривають живу гру `https://play.rollisle.com` (ADR 0010). Зміни гри доходять до них самі, з
викладанням сайту. Новий файл потрібен лише тоді, коли змінюється сама папка `apps/`.

## Збірка

`.github/workflows/apps.yml` збирає і запускає застосунки, коли змінюється `apps/`: Android на кожному PR, обидва
після злиття в main або вручну (Actions → Apps → Run workflow). Mac не тримає PR, бо вільних Mac у GitHub бракує. Якщо за 15 хвилин Mac
не знайшлось, прогін сам пробує ще тричі, вже без Android (параметр `attempt`). Перевірка грає проти живого сайту, тож кожен запуск лишає на сервері двох гостей і дві
партії з ботами. Під час тесту навантаження її не запускати.

Готові файли лежать у чернетці релізу `apps-trial` (чернетку бачать лише ті, хто має право запису):

| Файл | Що це |
| --- | --- |
| `app-release-unsigned.apk` | APK без підпису, на телефон не стане |
| `Rollisle-mac.zip` | Mac з чипом Apple, підпис ad hoc |
| `android-shots.zip`, `mac-shots.zip` | знімки з перевірки |

`apps/` має власний pnpm workspace і потребує Node 24 (вимога Capacitor CLI). `pnpm install` у корені його не чіпає.

## Підпис APK

Ключ не в репозиторії: він у файлах проєкту, `app-signing/rollisle-trial.p12`, поруч пароль. З іншим ключем телефон не
оновить уже встановлений застосунок, а посилання `/r/…` перестануть відкриватись у ньому: відбиток ключа записано в
`packages/client/public/.well-known/assetlinks.json`.

```sh
apksigner sign --ks rollisle-trial.p12 --ks-type PKCS12 --ks-key-alias trial \
  --ks-pass file:rollisle-trial.password --out rollisle.apk app-release-unsigned.apk
apksigner verify --print-certs rollisle.apk
```

Перед кожним новим APK підняти `versionCode` в `apps/mobile/android/app/build.gradle`. Для Google Play потрібен окремий
ключ; цей лише для проби.

## Встановлення

- **Android 8 і новіший:** відкрити APK на телефоні й дозволити встановлення з цього джерела.
- **Mac з чипом Apple:** розпакувати, перетягнути Rollisle у «Програми», відкрити. Без платного акаунта Apple система
  спершу відмовить: Системні параметри → Приватність і безпека → «Усе одно відкрити».

## Чого немає в пробній версії

Сповіщень і оплати.

## Вхід через Google

Кнопка є від версії 0.2.0 (позначка `RollisleApp/1.1`). Google відкривається у браузері пристрою, бо вбудованим вікнам
він відмовляє, а потім сторінка `/app-return.html` відкриває застосунок за адресою `com.ralevio.rollisle://signin`. У
Google Cloud нічого додавати не треба: адреса повернення та сама, що й для сайту. Як це захищено:
[docs/specs/109-app-google-sign-in.md](../specs/109-app-google-sign-in.md). У старішому застосунку кнопки немає: його треба
оновити новим файлом.
