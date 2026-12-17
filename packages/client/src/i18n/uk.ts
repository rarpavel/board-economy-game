/**
 * UK catalogue (spec §12 «Мови»: українська за замовчуванням). Keys and strings with a texts-v1 key are copied from
 * docs/product/texts-v1.md verbatim (a test compares them). `ui.room.*` and `ui.hub.*` have no texts-v1 key yet: their
 * strings are the labels ux-spec-v2 §3 and §6.2 name for these screens, and texts-v1 §9 owners give them keys later.
 * ICU MessageFormat; placeholders follow texts-v1 §6 (`{rules.*}`, `{room.*}`, `{limit}`, `{sec}`, `{n}`).
 */
export const uk = {
  // texts-v1 §4.9 Банери і плашки
  'ui.banner.lastRound': 'Останній раунд · обміни закриті',
  'ui.banner.lastRoundMore': 'Ще один останній раунд',
  'ui.banner.reconnecting': "Відновлюємо зв'язок…",
  'ui.banner.serverRestore': 'Сервер оновлюється, годинник стоїть',
  'ui.banner.botPlays': 'Бот грає за тебе · Я тут',
  'ui.banner.calmTempo': 'Спокійний темп: усі таймери ×2',
  'ui.banner.learnTempo': 'Увімкнено Навчальний темп',
  'ui.banner.bankLow': '«Запас» спливає: далі {sec} с на хід',
  'ui.banner.spareOut': '«Запас» скінчився: {sec} с на хід',
  'ui.banner.emergency': 'Партія затяглася · {sec} с на хід',
  'ui.chip.doubles': 'Дублів поспіль: {n}',

  // texts-v1 §4.12 Тости тайм-ауту і системних дій (`.others` = що бачать інші)
  'ui.toast.timeout.roll': 'Час вийшов: кубики кинуто',
  'ui.toast.timeout.buy': 'Час вийшов: {cell} на аукціоні',
  'ui.toast.timeout.buy.others': 'Аукціон: {cell}',
  'ui.toast.timeout.card': 'Час вийшов: обрано «{option}»',
  'ui.toast.timeout.jail': 'Час вийшов: кидок на дубль',
  'ui.toast.timeout.end': 'Хід завершено',
  'ui.toast.timeout.debt': 'Борг закрито автоматично',
  'ui.toast.timeout.debt.others': 'Борг закрито: {nick}',
  'ui.toast.timeout.auction': 'Аукціон закрито',
  'ui.toast.timeout.auction.others': 'Аукціон закрито',
  'ui.toast.timeout.offer': 'Пропозиція сплила: {nick}',
  'ui.toast.botTakeover': 'Бот грає за тебе · Я тут',
  'ui.toast.botTakeover.others': 'Бот-підміна: {nick}',
  'ui.toast.emergency': 'Партія затяглася: {sec} с на хід',
  'ui.toast.emergency.others': 'Партія затяглася: {sec} с на хід',
  'ui.toast.threeDoubles': 'Три дублі: {term.jail}',
  'ui.toast.threeDoubles.others': 'Три дублі: {nick} · {term.jail}',

  // texts-v1 §4.13 Темпи
  'ui.tempo.normal.name': 'Звичайний темп',
  'ui.tempo.normal.desc': '{limit} хв за годинником · близько {room.realMin} хв гри',
  'ui.tempo.learn.name': 'Навчальний темп',
  'ui.tempo.learn.desc': 'Більше часу на хід · близько {room.realMin} хв гри',
  'ui.tempo.calm.name': 'Спокійний темп',
  'ui.tempo.calm.desc': 'Усі таймери ×2 · близько {room.realMin} хв гри',
  'ui.tempo.notimers.desc': 'Без таймерів · гра триває, скільки треба',
  'ui.tempo.realNote': 'Годинник не рахує довгих роздумів, тому гра довша за ліміт',

  // ux-spec-v2 §3: шторка «Грати» → «З друзями» (створити кімнату, ввести код); банер «Немає зв'язку»
  'ui.hub.withFriends': 'З друзями',
  'ui.hub.createRoom': 'Створити кімнату',
  'ui.hub.enterCode': 'Ввести код',
  'ui.hub.noConnection': "Немає зв'язку",

  // ux-spec-v2 §6.2 Кімната очікування (D86); «Вийти» з меню партії (§3), «Назад» як у картках texts-v1 §4.3
  'ui.room.code': 'Код кімнати',
  'ui.room.seats': 'Місця',
  'ui.room.bot': 'Бот',
  'ui.room.share': 'Поділитися',
  'ui.room.copy': 'Копіювати',
  'ui.room.start': 'Старт',
  'ui.room.kick': 'Вигнати',
  'ui.room.leave': 'Вийти',
  'ui.room.back': 'Назад',
  'ui.room.kicked': 'Тебе прибрали з кімнати',
  'ui.room.toHub': 'На хаб',
  'ui.room.createNew': 'Створити нову',
  'ui.room.codeInvalid': 'Код невірний',
  'ui.room.closed': 'Кімната закрилася',
  'ui.room.full': 'Кімната повна',
  'ui.room.tooManyAttempts': 'Забагато спроб, спробуй за хвилину',

  // texts-v1 §4.10 Ролі: опис (числа з ядра, texts-v1 §6.1)
  'role.builder.desc': 'Рівні тобі дешевші на {rules.builderDiscount}.',
  'role.negotiator.desc':
    'До {rules.negotiatorTradesPerPair} обмінів з кожним, без паузи між пропозиціями, пропозиція живе {rules.negotiatorOfferSec} с.',
  'role.auctioneer.desc':
    'Виграні аукціони дешевші на {rules.auctioneerDiscount}; бачиш, хто ще не спасував.',
  'role.logist.desc': 'Рента твоєї інфраструктури +{rules.logistInfraBonus}.',
  'role.financier.desc': 'Застава дає {rules.financierMortgagePct} номіналу, викуп без доплати.',
  'role.traveler.desc': 'Кожен прохід чи зупинка на {cell.0} дає ще +{amount}.',

  // texts-v1 §9.2 скін «Україна»: term.start (до пакета скінів)
  'term.start': 'Роздоріжжя',

  // ux-spec-v2 §6.3–6.4: вибір ролі і контекстна кнопка ходу; «Кинути» = texts-v1 §4.2
  'ui.role.waiting': 'Чекаємо інших',
  'ui.turn.roll': 'Кинути',
  'ui.turn.rollAgain': 'Кинути ще',
  'ui.turn.buy': 'Купити за {amount}',
  'ui.turn.toAuction': 'На аукціон',
  'ui.turn.buyShort': 'Бракує {amount} · Заставити або продати',
  'ui.turn.end': 'Завершити хід',
  'ui.turn.other': 'Хід: {nick}',

  // ux-spec-v2 §6.5 і §9 (оголошення ставки): аукціон; стеля і «Власник не ставить» = texts-v1 §9.2 картка #7
  'ui.auction.title': 'Аукціон',
  'ui.auction.start': 'Почати з {amount}',
  'ui.auction.step': '+{amount}',
  'ui.auction.pass': 'Пас',
  'ui.auction.leader': 'Ти лідер',
  'ui.auction.high': 'Ставка {amount}, {nick}',
  'ui.auction.noCash': 'Бракує готівки',
  'ui.auction.cap': 'Стеля {amount}',
  'ui.auction.ownerOut': 'Власник не ставить',
  'ui.auction.stillIn': 'ще в грі',
  'ui.auction.sold': 'Продано: {nick} · {amount}',
  'ui.auction.unsold': "Ставок немає, об'єкт вільний",
  'ui.auction.soldBonus': 'Продано за {amount} + бонус {bonus}',
  'ui.auction.late': 'Ставка не встигла',

  // ux-spec-v2 §6.7 обмін; «Відхилено: {nick}» = texts-v1 §6.7; рядок вартості = #53
  'ui.trade.open': 'Обмін',
  'ui.trade.give': 'Даєш',
  'ui.trade.get': 'Отримуєш',
  'ui.trade.values': 'Віддаєш {give} · отримуєш {get} ({pct})',
  'ui.trade.oneHolding': 'Лише 1 власність з кожного боку',
  'ui.trade.unfair': 'Обмін нерівний: кожен має отримати ≥ {pct} вартості',
  'ui.trade.cap': 'Не дорожче {mult}× номіналу: {amount}',
  'ui.trade.pairLimit': 'Ліміт обмінів · {nick}: {used} з {limit}',
  'ui.trade.send': 'Надіслати',
  'ui.trade.waiting': 'Чекаю відповіді',
  'ui.trade.cancel': 'Скасувати',
  'ui.trade.rejected': 'Відхилено: {nick}',
  'ui.trade.changed': 'Пропозицію змінено',
  'ui.trade.accept': 'Прийняти',
  'ui.trade.reject': 'Відхилити',
  'ui.trade.counter': 'Змінити',
  'ui.trade.groupWarn': 'Обмін дасть: {nick} · повна група',
  'ui.trade.confirm': 'Так, прийняти',
  'ui.trade.afterAuction': 'Прийняти можна після аукціону',
  'ui.trade.debtWait': 'Чекає: {nick} збирає борг',
  'ui.trade.closed': 'Обміни закриті',

  // ux-spec-v2 §6.8 будівництво, §3 «Моє майно», §6.9 борг/банкрутство/здача/вихід; роль = texts-v1 §6.6; L09 = texts-v1 §4.4
  'ui.build.open': 'Будувати',
  'ui.build.add': 'Додати рівень',
  'ui.build.basket':
    '{n, plural, one {# рівень} few {# рівні} many {# рівнів} other {# рівня}} · {amount}',
  'ui.build.left': 'Залишок: {amount}',
  'ui.build.role': '{role.name}: −{amount}',
  'ui.build.confirm': 'Збудувати',
  'ui.build.changed': 'Кошик змінився, перевір',
  'ui.build.cooldown':
    'Наступний рівень через {n, plural, one {# хід} few {# ходи} many {# ходів} other {# ходу}}',
  'ui.build.mortgage': 'У групі є застава',
  'ui.build.noCash': 'Не вистачає готівки',
  'ui.property.open': 'Моє майно',
  'ui.property.mortgage': 'Заставити · +{amount}',
  'ui.property.redeem': 'Викупити · −{amount}',
  'ui.property.sell': 'Продати рівень · +{amount}',
  'ui.debt.collect': 'Збери {amount}',
  'ui.debt.progress': 'Зібрано {cash} з {amount}',
  'ui.debt.pay': 'Сплатити',
  'ui.debt.hint': 'Збери суму: застав, продай рівні або міняйся',
  'ui.debt.other': '{nick} збирає {amount}',
  'ui.debt.bankrupt': 'Оголосити банкрутство',
  'ui.debt.bankruptConfirm': 'Так, банкрутство',
  'ui.match.surrender': 'Здатися',
  'ui.match.surrenderInfo': 'Останнє місце, майно піде на аукціон; XP 0 до 5-го раунду',
  'ui.match.leave': 'Вийти',
  'ui.match.leaveInfo': 'Повернутися не можна, за тебе гратиме бот, місце останнє',
  'ui.match.cancel': 'Скасувати',

  // texts-v1 §4.10 Ролі: назва
  'role.builder.name': 'Будівельник',
  'role.negotiator.name': 'Переговник',
  'role.auctioneer.name': 'Аукціоніст',
  'role.logist.name': 'Логіст',
  'role.financier.name': 'Фінансист',
  'role.traveler.name': 'Мандрівник',
} as const;

export type MessageKey = keyof typeof uk;
