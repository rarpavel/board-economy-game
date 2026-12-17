/** Wire contract version (ADR 0003 §6). Bump on any breaking change to a schema in this package. */
export const PROTOCOL_VERSION = 7;

/** Spec §16, D83: a room message frame is at most 16 KB. */
export const MAX_FRAME_BYTES = 16 * 1024;
