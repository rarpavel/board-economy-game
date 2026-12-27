/**
 * Wire contract version (ADR 0003 §6). Bump on any breaking change to a schema in this package.
 *
 * HOLD (network audit r3 H1, 26.12): do not bump yet. A deploy with a new version cuts off everyone without a live
 * match tab: the return card, invite links and rematches from the old server answer «Немає зв'язку» (426 is followed
 * to the match's build on two paths only). `version.hold.test.ts` fails on a bump until the fix is in main and
 * deployed; the PR of the fix lifts it.
 */
export const PROTOCOL_VERSION = 8;

/** Spec §16, D83: a room message frame is at most 16 KB. */
export const MAX_FRAME_BYTES = 16 * 1024;
