/**
 * З830: repeats the deletions that a restored backup does not know (docs/ops/disaster-recovery.md). The list comes on
 * stdin: `DATABASE_URL=<restored db> ANALYTICS_PID_KEY=… node packages/server/scripts/restore-deletions.ts < list`.
 * `--check` only reads the list. Exit 1 and no change on a broken list or without the analytics key, which is the
 * only way to find a player's events. Prints counts, never ids.
 */
import { text } from 'node:stream/consumers';
import { applyDeletions, parseDeletionList } from '../src/accounts/deletion-list.ts';
import { pidKeyFromEnv } from '../src/analytics/analytics.ts';
import { connect, databaseUrl } from '../src/db/client.ts';

const list = parseDeletionList(await text(process.stdin));
if (process.argv.includes('--check')) {
  console.log(`list of deletions: ok, ${list.length} players`);
} else {
  if (pidKeyFromEnv() === null)
    throw new Error('ANALYTICS_PID_KEY is not set: the events of deleted players would stay');
  const h = connect(databaseUrl(), 1);
  try {
    const { deleted, scheduled, kept } = await applyDeletions(h.db, list);
    console.log(
      `deletions repeated: ${deleted} players deleted again, ${scheduled} waiting for their deletion again, ` +
        `${kept} kept because they changed their mind (${list.length} in the list)`,
    );
  } finally {
    await h.close();
  }
}
