/**
 * Network audit r1 M2: a connection that dies without a close (the phone changed networks, a NAT forgot the flow)
 * left the player 30–40 s on a frozen screen: the client only learnt of it when the OS closed the socket. This
 * watchdog asks the room for a ping every few seconds; when an asked ping and everything else stay unanswered for
 * `SILENCE_MS`, it drops the socket itself, so the usual reconnect («Відновлюємо зв'язок…») starts at once. It also
 * asks at once when the page shows again or the device comes back online.
 *
 * Silence is counted from an unanswered ping, not from the last message: a background tab runs its timers about
 * once a minute, and that alone must not read as a dead connection. "Heard" fires on whole messages, so one message
 * that takes over 10 s to arrive (a big state on 2G) would read as silence; today's messages are far smaller.
 */

export const PING_EVERY_MS = 3_000;
export const SILENCE_MS = 10_000;

export interface SilenceLink {
  readonly isOpen: () => boolean;
  readonly ping: (answered: () => void) => void;
  /** Closes the socket as a drop (the SDK then reconnects in place). */
  readonly drop: () => void;
}

export interface SilenceWatch {
  /** Anything arrived from the room. */
  readonly heard: () => void;
  readonly stop: () => void;
}

export function watchSilence(
  link: SilenceLink,
  now: () => number = () => performance.now(),
): SilenceWatch {
  let lastHeard = now();
  // The oldest ping asked since the room was last heard; null when none is waiting.
  let askedAt: number | null = null;
  const heard = (): void => {
    lastHeard = now();
    askedAt = null;
  };
  const ask = (): void => {
    if (!link.isOpen()) {
      // Closed or reconnecting: the SDK is on it, nothing to count.
      askedAt = null;
      return;
    }
    const t = now();
    if (askedAt !== null && t - askedAt >= SILENCE_MS && lastHeard < askedAt) {
      askedAt = null;
      link.drop();
      return;
    }
    askedAt ??= t;
    link.ping(heard);
  };
  // After a suspended page or a network change, a ping asked before it may have its answer still queued: start a
  // fresh window instead of judging the old one.
  const askAgain = (): void => {
    askedAt = null;
    ask();
  };
  const id = setInterval(ask, PING_EVERY_MS);
  const onShow = (): void => {
    if (document.visibilityState === 'visible') askAgain();
  };
  document.addEventListener('visibilitychange', onShow);
  addEventListener('online', askAgain);
  return {
    heard,
    stop: () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onShow);
      removeEventListener('online', askAgain);
    },
  };
}
