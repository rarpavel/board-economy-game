/**
 * Who the rematch vote counts, for «Чекаємо: …» (network audit r7 L4, spec §25 З427). The room counts every person
 * except those who left on purpose (server `rematchSets`), connected or not, and it is the ones not connected who are
 * waited for longest. The client knows «Вийти» (`leftSeats`) but not «На головну» from the results: when its own count
 * differs from the room's `of`, it names only those on the line, as before.
 */
export interface VoterSeat {
  readonly seat: number;
  readonly control: string;
  readonly connected: boolean;
}

export function rematchVoters(
  seats: readonly VoterSeat[],
  left: ReadonlySet<number>,
  of: number | null,
): number[] {
  const people = seats.filter((p) => p.control !== 'bot' && !left.has(p.seat));
  if (of !== null && people.length === of) return people.map((p) => p.seat);
  return people.filter((p) => p.connected).map((p) => p.seat);
}
