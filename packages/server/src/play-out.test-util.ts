/** Tests only: plays a whole match in memory with legal intents of a deterministic picker (as matches-repo.db.test.ts). */
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { SeatId } from '@rollisle/engine';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';

const uuid = (n: number): string => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/**
 * `limitAt`: step at which the match clock limit is reached (shortens the match). `timeoutSeat`: that seat never
 * acts on its turn decisions; the room's SYS_TIMEOUT plays the default instead (D263: such turns are not own).
 */
export function playOut(
  seed: number,
  seats = 4,
  limitAt = 400,
  timeoutSeat?: number,
  forfeit?: { readonly seat: SeatId; readonly step: number },
): Match {
  const rng = seededRng(seed);
  const refs = Array.from({ length: seats }, (_, i) => (i < 2 ? `human-${i}` : `bot-${i}`));
  const m = Match.start(dealStart(matchSetup(seats), refs, rng), rng);
  const pick = seededRng(seed + 1000);
  let id = 0;
  for (let step = 0; step < 20_000; step++) {
    m.advance();
    const s = m.state;
    if (s.status === 'finished') return m;
    if (step === limitAt && !s.lastRound && !s.roundStart && s.status === 'playing') {
      m.applySystem({ type: 'SYS_TIME_LIMIT_REACHED' });
      continue;
    }
    if (forfeit !== undefined && step === forfeit.step) {
      if (!m.submit(forfeit.seat, uuid(++id), { type: 'FORFEIT' }).ok)
        throw new Error('forfeit rejected');
      continue;
    }
    const p = pendingDecisions(s)[0];
    if (p === undefined) throw new Error(`stuck at seq ${s.seq}`);
    if (p.seat === timeoutSeat && p.decision.kind === 'turn' && s.turn !== null) {
      const jailed = s.seats[p.seat]?.jail != null && p.decision.phase === 'preRoll';
      const scope =
        p.decision.phase === 'awaitBuy' ? 'awaitBuy' : jailed ? 'jailDecision' : 'turnStep';
      if (m.applySystem({ type: 'SYS_TIMEOUT', scope, turnId: s.turn.turnId }).ok) continue;
    }
    const legal = legalOptions(s, p.seat, p.decision);
    const intent = pick.int(3) === 0 ? legal[pick.int(legal.length)] : legal[0];
    if (intent === undefined) throw new Error('no legal option');
    m.submit(p.seat, uuid(++id), intent);
  }
  throw new Error('match did not finish');
}
