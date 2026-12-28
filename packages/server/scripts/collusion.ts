/**
 * Pairs that may play together against the rest (issue #830, spec §25 З690). Prints and changes nothing; a listed
 * pair is a reason to look at its matches, never a decision: docs/specs/830-collusion-detector.md.
 *
 *   DATABASE_URL=… pnpm --filter @rollisle/server collusion [--days 30] [--min-matches 5]
 */
import { parseArgs } from 'node:util';
import { connect, databaseUrl } from '../src/db/client.ts';
import { judgePairs } from '../src/meta/collusion-store.ts';

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '30' },
    'min-matches': { type: 'string', default: '5' },
  },
});
const days = Number(values.days);
const minMatches = Number(values['min-matches']);
if (!(days > 0) || !Number.isInteger(minMatches) || minMatches < 1) {
  console.error('usage: collusion [--days 30] [--min-matches 5]');
  process.exit(2);
}

const h = connect(databaseUrl(), 1);
try {
  const since = new Date(Date.now() - days * 86_400_000);
  const { pairs, unreadable } = await judgePairs(h.db, since, minMatches);
  const listed = pairs.filter((p) => p.verdict.suspicious);
  for (const { users, matchIds, verdict: v } of listed) {
    console.log(
      `${users[0]} + ${users[1]}  score ${(v.scoreCenti / 100).toFixed(2)}  ${v.matches} matches\n` +
        `  pieces given to each other: ${v.given} in ${v.givenMatches} matches\n` +
        `  yes to the partner for ${v.partnerGot} of ${v.partnerAsked} pieces, to others for ${v.othersGot} of ${v.othersAsked} at that price or more\n` +
        `  matches: ${matchIds.join(' ')}`,
    );
  }
  for (const { matchId, why } of unreadable) console.log(`not read: ${matchId} (${why})`);
  console.log(
    `${listed.length} of ${pairs.length} pairs to look at; ${unreadable.length} matches not read`,
  );
} finally {
  await h.close();
}
