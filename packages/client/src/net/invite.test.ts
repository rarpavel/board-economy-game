import { describe, expect, it, vi } from 'vitest';
import { createInviteLink, inviteFromUrl, reportBlocked } from './invite.ts';

describe('invite links (#99 decisions 1–3)', () => {
  it('reads /r/CODE?i=ID and the old ?room=CODE', () => {
    expect(inviteFromUrl('/r/abcd34', '?i=AbCd123456')).toEqual({
      code: 'ABCD34',
      inviteId: 'AbCd123456',
    });
    expect(inviteFromUrl('/r/ABCD34/', '')).toEqual({ code: 'ABCD34', inviteId: null });
    expect(inviteFromUrl('/', '?room=abcd34')).toEqual({ code: 'ABCD34', inviteId: null });
  });

  it('ignores anything that is not a room code or an invite id', () => {
    expect(inviteFromUrl('/', '')).toBeNull();
    expect(inviteFromUrl('/r/%E0%A4%A', '')).toBeNull();
    expect(inviteFromUrl('/r/no', '')).toBeNull();
    expect(inviteFromUrl('/x/ABCD34', '')).toBeNull();
    expect(inviteFromUrl('/r/ABCD34', '?i=../../x')).toEqual({ code: 'ABCD34', inviteId: null });
  });

  it('the host link comes from the API path, else null', async () => {
    const ok = vi.fn(async () =>
      Response.json({ id: 'AbCd123456', code: 'ABCD', path: '/r/ABCD?i=AbCd123456' }),
    );
    expect(await createInviteLink('http://s', 'tok', 'room1', 'https://app', ok)).toBe(
      'https://app/r/ABCD?i=AbCd123456',
    );
    expect(ok).toHaveBeenCalledWith('http://s/api/invites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: JSON.stringify({ kind: 'link', roomId: 'room1' }),
    });
    const missing = vi.fn(async () => new Response(null, { status: 404 }));
    expect(await createInviteLink('http://s', 'tok', 'room1', 'https://app', missing)).toBeNull();
    const down = vi.fn(async () => Promise.reject(new Error('offline')));
    expect(await createInviteLink('http://s', 'tok', 'room1', 'https://app', down)).toBeNull();
    expect(await createInviteLink('http://s', null, 'room1', 'https://app', ok)).toBeNull();
  });

  it('an age-gate refusal posts no body', () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    reportBlocked('http://s', 'AbCd123456', f);
    expect(f).toHaveBeenCalledWith('http://s/api/invites/AbCd123456/blocked', { method: 'POST' });
  });
});
