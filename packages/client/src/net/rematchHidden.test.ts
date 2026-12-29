import { describe, expect, it, vi } from 'vitest';
import { rematchStatus } from './invite.ts';

describe('the wait for a rematch in the background (З1061)', () => {
  it('tells the server that nobody looks at the page', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ status: 'waiting' }));
    await rematchStatus('http://s', 'tok', 'AbCd123456', false, f, true);
    await rematchStatus('http://s', 'tok', 'AbCd123456', false, f);
    expect(f.mock.calls.map((c) => c[0])).toEqual([
      'http://s/api/invites/AbCd123456/rematch?hidden=1',
      'http://s/api/invites/AbCd123456/rematch',
    ]);
  });
});
