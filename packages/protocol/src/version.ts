/**
 * Wire contract version (ADR 0003 §6). Bump on any breaking change to a schema in this package.
 *
 * HOLD (network audit r3 H1, 26.12; reason updated 27.12): not bumped yet. What the hold waited for is in main: the
 * fix of r3 H1 (PR 799) and network audit r4 M3 (PR 842, call links), the last thing tech-lead audit r3 L3 asks for.
 * Still open, and seen only on a rollout with a new version: network audit r4 L2 (a full room's refusal, and the host
 * of a waiting room whose old slot was stopped, end on an empty hub without a word) and r4 L3 (the first «Почати з
 * ботами» from an old hub only reloads). Lifting the hold, with `version.hold.test.ts`, is the PR that bumps the version
 * on purpose and says how it weighs those two. Until then a change to an existing message cannot ship: add a new message
 * instead (test/wire/v8.json, tech-lead audit r3 M3). Rule work that changes state, events or intents changes existing
 * messages, so it needs that bump.
 */
export const PROTOCOL_VERSION = 8;

/** Spec §16, D83: a room message frame is at most 16 KB. */
export const MAX_FRAME_BYTES = 16 * 1024;
