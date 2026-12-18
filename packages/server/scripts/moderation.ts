/**
 * Moderation of player reports (#110 decision 5). DSA notice-and-action wording waits for the lawyer (#123).
 *
 *   DATABASE_URL=… pnpm --filter @rollisle/server moderation reports
 *   DATABASE_URL=… pnpm --filter @rollisle/server moderation reset-nick <userId> [uk|en]
 *   DATABASE_URL=… pnpm --filter @rollisle/server moderation close <reportId> actioned|dismissed
 */
import { connect, databaseUrl } from '../src/db/client.ts';
import { closeReport, openReports, resetNick } from '../src/friends/moderation.ts';

const [command, arg, extra] = process.argv.slice(2);
const usage = (): never => {
  console.error(
    'usage: moderation reports | reset-nick <userId> [uk|en] | close <reportId> actioned|dismissed',
  );
  process.exit(2);
};

const h = connect(databaseUrl(), 1);
try {
  if (command === 'reports') {
    const list = await openReports(h.db);
    for (const r of list)
      console.log(
        `${r.createdAt}  ${r.id}  ${r.kind.padEnd(7)}  «${r.targetNick}»${
          r.currentNick !== null && r.currentNick !== r.targetNick
            ? ` (now «${r.currentNick}»)`
            : ''
        }  user ${r.targetUser ?? '(deleted)'}${r.matchId === null ? '' : `  match ${r.matchId}`}`,
      );
    console.log(`${list.length} open reports`);
  } else if (command === 'reset-nick' && arg !== undefined) {
    const nick = await resetNick(h.db, arg, extra === 'en' ? 'en' : 'uk');
    if (nick === null) {
      console.error('no such user');
      process.exitCode = 1;
    } else console.log(`nick is now «${nick}»`);
  } else if (
    command === 'close' &&
    arg !== undefined &&
    (extra === 'actioned' || extra === 'dismissed')
  ) {
    if (!(await closeReport(h.db, arg, extra, new Date()))) {
      console.error('no such open report');
      process.exitCode = 1;
    } else console.log('closed');
  } else usage();
} finally {
  await h.close();
}
