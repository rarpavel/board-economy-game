/**
 * texts-v1 §6.2 room defaults that «Як грати» names: the debt timer and the turn after «Запас». The server owns them
 * (bots `defaultSettings`, server `POST_ZAPAS_MS`); test/parity/room-defaults.test.ts keeps these copies equal.
 */
export const ROOM_DEBT_SEC = 45;
export const ROOM_POST_SPARE_TURN_SEC = 12;
