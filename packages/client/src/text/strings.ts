/**
 * Player-facing UK strings of the grey build. Every string is quoted from a normative document (AGENTS.md: copy comes
 * from texts-v1 and the UX spec, nothing is invented); the source is noted next to each. #47 moves these into i18n
 * keys with the EN catalogue.
 */
export const strings = {
  /** ux-spec-v2 §3 (шторка «Грати»). */
  withFriends: 'З друзями',
  /** ux-spec-v2 §3: «З друзями» (створити кімнату, ввести код). */
  createRoom: 'Створити кімнату',
  enterCode: 'Ввести код',
  /** ux-spec-v2 §6.2: «місця 2–5». */
  seats: 'Місця',
  /** ux-spec-v2 §6.2: код кімнати з «Поділитися»; §4.1 «Копіювати». */
  roomCode: 'Код кімнати',
  share: 'Поділитися',
  copy: 'Копіювати',
  /** ux-spec-v2 §6.2: «Старт» у хоста. */
  start: 'Старт',
  /** ux-spec-v2 §6.2: меню місця «Вигнати» з підтвердженням. */
  kick: 'Вигнати',
  /** spec §12 «Кількість гравців і боти»: вільні місця займають боти. */
  bot: 'Бот',
  /** ux-spec-v2 §6.2 (D86). */
  kicked: 'Тебе прибрали з кімнати',
  toHub: 'На хаб',
  createNew: 'Створити нову',
  /** ux-spec-v2 §6.2: «Код невірний / кімната закрилася (30 хв) / кімната повна / партія вже йде». */
  codeInvalid: 'Код невірний',
  roomClosed: 'Кімната закрилася',
  roomFull: 'Кімната повна',
  /** ux-spec-v2 §6.2: «Забагато спроб коду». */
  tooManyAttempts: 'Забагато спроб, спробуй за хвилину',
  /** ux-spec-v2 §3 (меню партії «Вийти»). */
  leave: 'Вийти',
  /** texts-v1 §4.3 (кнопки «Далі» / «Назад»). */
  back: 'Назад',
  /** texts-v1 §4.9 `ui.banner.reconnecting`. */
  reconnecting: "Відновлюємо зв'язок…",
  /** ux-spec-v2 §3 (банер хабу «Немає зв'язку»). */
  noConnection: "Немає зв'язку",
} as const;
