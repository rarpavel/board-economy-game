/** ADR 0011: the client inside the iPhone app names the site, not its own page, and leaves for the site's client. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followWithResume } from '../net/bundle.ts';
import { bundledSite, siteOrigin } from './siteOrigin.ts';

const SITE = 'https://play.example.test';
const refusal = { code: 426, message: 'protocol version; build=abc1234' };
const seat = { matchId: 'm1', seatToken: 't1' };

function here(): { location: Location; assign: ReturnType<typeof vi.fn> } {
  const assign = vi.fn();
  const location = { origin: 'capacitor://localhost', pathname: '/', search: '', assign };
  return { location: location as unknown as Location, assign };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('siteOrigin', () => {
  it('is the page on the site and the named site in the app', () => {
    vi.stubGlobal('location', { origin: 'https://here.example.test' });
    expect(bundledSite()).toBeNull();
    expect(siteOrigin()).toBe('https://here.example.test');
    vi.stubEnv('VITE_SITE_ORIGIN', SITE);
    expect(bundledSite()).toBe(SITE);
    expect(siteOrigin()).toBe(SITE);
  });
});

describe('a 426 in the app', () => {
  const storage = { setItem: vi.fn(), removeItem: vi.fn() } as unknown as Storage;
  const noFetch = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('VITE_SITE_ORIGIN', SITE);
  });

  it('opens the same room on the site, with the seat kept, and asks nothing first', async () => {
    const { location, assign } = here();
    const left = followWithResume(refusal, { seat, code: 'ABCDEF' }, storage, noFetch, location);
    expect(assign).toHaveBeenCalledWith(`${SITE}/?room=ABCDEF`);
    expect(storage.setItem).toHaveBeenCalled();
    expect(noFetch).not.toHaveBeenCalled();
    // The site did not open: the hub says why instead of staying busy.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await left).toBe(false);
  });

  it('leaves also when there is nothing to reopen', () => {
    const { location, assign } = here();
    void followWithResume(refusal, { stay: true }, storage, noFetch, location);
    expect(assign).toHaveBeenCalledWith(`${SITE}/`);
  });
});
