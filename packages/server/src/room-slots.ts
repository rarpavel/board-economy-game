import type { SeatId } from '@rollisle/engine';

/**
 * З751, З752: the waiting-room slot of each seat, as the room gave it: the people of SYS_START keep theirs, and a
 * friend who took a bot's seat got the lowest free one (`Lobby.takeBotSeat`), in the order they came. Two friends who
 * came with no action between them have the same `seq` and go by seat: which of them was first is not stored.
 */
export function roomSlots(
  seatOrder: readonly string[],
  joined: readonly { readonly seat: SeatId; readonly seq: number }[],
): (number | null)[] {
  const slots = seatOrder.map((ref) => {
    const human = /^human-(\d+)$/.exec(ref);
    return human === null ? null : Number(human[1]);
  });
  for (const { seat } of [...joined].sort((a, b) => a.seq - b.seq || a.seat - b.seat)) {
    if (slots[seat] !== null) continue;
    let slot = 0;
    while (slots.includes(slot)) slot++;
    slots[seat] = slot;
  }
  return slots;
}
