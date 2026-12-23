// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PING_EVERY_MS, SILENCE_MS, watchSilence, type SilenceLink } from './silence.ts';

afterEach(() => vi.useRealTimers());

function link(answers: boolean) {
  const state = { open: true, answers, pings: 0, drops: 0 };
  const l: SilenceLink = {
    isOpen: () => state.open,
    ping: (answered) => {
      state.pings++;
      if (state.answers) setTimeout(answered, 50);
    },
    drop: () => {
      state.drops++;
      state.open = false;
    },
  };
  return { state, l };
}

describe('watchSilence (network audit r1 M2)', () => {
  it('keeps a connection that answers its pings', async () => {
    vi.useFakeTimers();
    const { state, l } = link(true);
    const w = watchSilence(l);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.drops).toBe(0);
    expect(state.pings).toBe(60_000 / PING_EVERY_MS);
    w.stop();
  });

  it('drops a silent connection about SILENCE_MS after the first unanswered ping', async () => {
    vi.useFakeTimers();
    const { state, l } = link(false);
    const w = watchSilence(l);
    await vi.advanceTimersByTimeAsync(PING_EVERY_MS + SILENCE_MS - 1);
    expect(state.drops).toBe(0);
    await vi.advanceTimersByTimeAsync(PING_EVERY_MS);
    expect(state.drops).toBe(1);
    // Reconnecting (closed): nothing more is asked or dropped.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.drops).toBe(1);
    w.stop();
  });

  it('room messages count as heard', async () => {
    vi.useFakeTimers();
    const { state, l } = link(false);
    const w = watchSilence(l);
    const chatter = setInterval(w.heard, 1_000);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state.drops).toBe(0);
    clearInterval(chatter);
    w.stop();
  });

  it('a long gap between ticks (background tab) is not silence when the ping is answered', async () => {
    vi.useFakeTimers();
    const { state, l } = link(true);
    let t = 0;
    const w = watchSilence(l, () => t);
    t = 60_000;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(100);
    expect(state.drops).toBe(0);
    expect(state.pings).toBe(1);
    w.stop();
  });

  it('a ping left pending by a suspended page is not judged on resume', async () => {
    vi.useFakeTimers();
    const { state, l } = link(false);
    let t = 0;
    const w = watchSilence(l, () => t);
    t = PING_EVERY_MS;
    await vi.advanceTimersByTimeAsync(PING_EVERY_MS);
    expect(state.pings).toBe(1);
    // Suspended for a minute with that ping unanswered; the page shows again.
    t = 60_000;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(state.drops).toBe(0);
    expect(state.pings).toBe(2);
    w.stop();
  });

  it('asks at once when the device comes back online', async () => {
    vi.useFakeTimers();
    const { state, l } = link(true);
    const w = watchSilence(l);
    window.dispatchEvent(new Event('online'));
    expect(state.pings).toBe(1);
    w.stop();
    window.dispatchEvent(new Event('online'));
    expect(state.pings).toBe(1);
  });
});
