/** Spec §25 З466: the friend's status carries who is at the table and how long the vote still runs. */
import { expect, it } from 'vitest';
import { rematchStatus } from './invite.ts';

const ask = (body: unknown) =>
  rematchStatus('https://x', 'token', 'AbCd123456', false, async () => Response.json(body));

it('reads names and the time left', async () => {
  expect(await ask({ status: 'waiting', names: ['Марко', 'Леся'], endsInMs: 31_000 })).toEqual({
    status: 'waiting',
    names: ['Марко', 'Леся'],
    endsInMs: 31_000,
  });
});

it('drops what it cannot read and keeps waiting', async () => {
  expect(await ask({ status: 'waiting', names: [1, ''], endsInMs: 'soon' })).toEqual({
    status: 'waiting',
  });
});
