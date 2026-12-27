/**
 * Wire contract version (ADR 0003 §6). Bump on any breaking change to a schema in this package.
 *
 * HOLD (network audit r3 H1, 26.12; reason updated 27.12): do not bump yet. The fixes of r3 H1 (PR 799) and network
 * audit r4 M3 (PR 842, call links) are in main, but a rollout with a new version still loses words on two paths
 * (network audit r4 L2: a full room's refusal ends on an empty hub; r4 L3: the first «Почати з ботами» from an old hub
 * only reloads) and no network audit has yet passed such a rollout with those fixes. Lift the hold, with
 * `version.hold.test.ts`, in the PR that the next network audit clears, not before. Until then a change to an existing
 * message cannot ship: add a new message instead (test/wire/v8.json, tech-lead audit r3 M3).
 */
export const PROTOCOL_VERSION = 8;

/** Spec §16, D83: a room message frame is at most 16 KB. */
export const MAX_FRAME_BYTES = 16 * 1024;
