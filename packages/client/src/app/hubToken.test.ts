// @vitest-environment jsdom
/** Round 2 re-audit u2 M6: a hub screen makes the guest when the profile has none, instead of «Немає зв'язку». */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hubToken, TOKENS } from './endpoint.ts';

afterEach(async () => {
  await TOKENS.clear();
  localStorage.clear();
});

describe('hubToken', () => {
  it('keeps the saved token without asking the server', async () => {
    localStorage.setItem('rollisle.session', 'saved');
    const f = vi.fn<typeof fetch>();
    expect(await hubToken(f)).toBe('saved');
    expect(f).not.toHaveBeenCalled();
  });

  it('signs in a guest when there is none, and keeps it', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ token: 'guest-1' }));
    expect(await hubToken(f)).toBe('guest-1');
    expect(String(f.mock.calls[0]?.[0])).toMatch(/\/api\/auth\/sign-in\/anonymous$/);
    expect(localStorage.getItem('rollisle.session')).toBe('guest-1');
  });

  it('no server: null, so the screen says «Немає зв’язку»', async () => {
    expect(
      await hubToken(vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }))),
    ).toBeNull();
    expect(
      await hubToken(vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('offline')))),
    ).toBeNull();
  });
});
