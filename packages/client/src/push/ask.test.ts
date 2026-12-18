/** Issue 120 decisions 3, 7 and D168: when the push card shows on the results. */
import { describe, expect, it } from 'vitest';
import {
  ASKED_KEY,
  askKind,
  localMinor,
  markAsked,
  needsInstall,
  rememberAge,
  type AskInput,
} from './ask.ts';

function memory(): Pick<Storage, 'getItem' | 'setItem'> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

const NOW = new Date(2026, 11, 18);

describe('push card', () => {
  const base = (over: Partial<AskInput> = {}): AskInput => ({
    storage: memory(),
    now: NOW,
    supported: true,
    install: false,
    permission: 'default',
    withFriend: true,
    serverMinor: false,
    ...over,
  });

  it('asks after a match with a friend while the browser was never asked', () => {
    expect(askKind(base())).toBe('ask');
    expect(askKind(base({ withFriend: false }))).toBeNull();
    expect(askKind(base({ permission: 'granted' }))).toBeNull();
    expect(askKind(base({ permission: 'denied' }))).toBeNull();
    expect(askKind(base({ supported: false }))).toBeNull();
  });

  it('only once: «Не зараз» never brings it back', () => {
    const storage = memory();
    expect(askKind(base({ storage }))).toBe('ask');
    markAsked(storage);
    expect(storage.getItem(ASKED_KEY)).toBe('1');
    expect(askKind(base({ storage }))).toBeNull();
  });

  it('never by itself for 13–17; the server decides, else this device, else no card', () => {
    expect(askKind(base({ serverMinor: true }))).toBeNull();
    const storage = memory();
    expect(askKind(base({ storage, serverMinor: null }))).toBeNull();
    rememberAge(storage, '2027-03-01');
    expect(localMinor(storage, NOW)).toBe(true);
    expect(askKind(base({ storage, serverMinor: null }))).toBeNull();
    expect(localMinor(storage, new Date(2027, 2, 1))).toBe(false);
    rememberAge(storage, null);
    expect(askKind(base({ storage, serverMinor: null }))).toBe('ask');
  });

  it('iPhone Safari outside the installed app gets the install steps', () => {
    expect(askKind(base({ install: true, supported: false, permission: null }))).toBe('install');
    const nav = (userAgent: string, maxTouchPoints = 0) =>
      ({ userAgent, maxTouchPoints }) as Navigator;
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
    expect(needsInstall(nav(iphone), false)).toBe(true);
    expect(needsInstall(nav(iphone), true)).toBe(false);
    expect(needsInstall(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5), false)).toBe(
      true,
    );
    expect(needsInstall(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), false)).toBe(false);
    expect(needsInstall(nav('Mozilla/5.0 (Linux; Android 15) Chrome/140'), false)).toBe(false);
  });
});
