/**
 * How long a scripted test waits for the board to come to rest (`data-motion="idle"`). A move plays a fixed span of
 * motion time, and motion time grows by at most MAX_FRAME_MS (100 ms) a frame, so below 10 fps its wall time grows
 * with the frame time: on a loaded CI runner a software-rendered board took over 5 s, Playwright's default (locally
 * at 20× CPU throttle a move took 4.5 s, 34 frames). A decision card shows as the move starts, so a wait after it
 * still covers the whole move.
 */
export const SETTLED = { timeout: 20_000 };
