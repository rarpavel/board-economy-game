// @vitest-environment jsdom
/** Spec §25 З463: a rematch join that lands after the player went elsewhere leaves the kept seats alone. */
import { expect, it, vi } from 'vitest';

const room = vi.hoisted(() => ({ leave: vi.fn(async () => 0), reconnection: { enabled: true } }));
vi.mock(import('@colyseus/sdk'), async (original) => ({
  ...(await original()),
  Client: class {
    readonly auth = { token: '' };
    readonly joinById = async () => room;
  } as never,
}));

it('closes the socket like a drop and does not touch the stored seat', async () => {
  const { RoomConnection } = await import('./connection.ts');
  const storage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() };
  await expect(
    RoomConnection.joinRematch(
      'http://localhost',
      'room-1',
      storage as unknown as Storage,
      {} as never,
      null,
      () => false,
    ),
  ).rejects.toThrow('join no longer wanted');
  // Not consented: the room keeps the seat.
  expect(room.leave).toHaveBeenCalledWith(false);
  expect(room.reconnection.enabled).toBe(false);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
});
