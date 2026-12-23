/**
 * Support by email (safety audit r1 H5, D321); replies and checks in docs/ops/support.md.
 *
 *   DATABASE_URL=… pnpm --filter @rollisle/server support find <email | nick#1234 | friend code | id | nick>
 *   DATABASE_URL=… pnpm --filter @rollisle/server support export <userId>   (JSON on stdout)
 *   DATABASE_URL=… pnpm --filter @rollisle/server support delete <userId> --yes
 */
import { connect, databaseUrl } from '../src/db/client.ts';
import { deleteUserNow, exportUser, FIND_LIMIT, findUsers } from '../src/accounts/support.ts';

const [command, arg, flag] = process.argv.slice(2);
const usage = (): never => {
  console.error('usage: support find <who> | export <userId> | delete <userId> --yes');
  process.exit(2);
};

const h = connect(databaseUrl(), 1);
try {
  if (command === 'find' && arg !== undefined) {
    const list = await findUsers(h.db, arg);
    for (const u of list)
      console.log(
        `${u.id}  «${u.nick}»${u.tag === null ? '' : `#${String(u.tag).padStart(4, '0')}`}  ${
          u.guest ? 'guest' : 'account'
        }  since ${u.createdAt.toISOString().slice(0, 10)}  seen ${
          u.lastSeenAt?.toISOString().slice(0, 10) ?? '—'
        }`,
      );
    console.log(
      list.length === FIND_LIMIT ? `${FIND_LIMIT}+ found, be more exact` : `${list.length} found`,
    );
  } else if (command === 'export' && arg !== undefined) {
    const data = await exportUser(h.db, arg);
    if (data === null) {
      console.error('no such user');
      process.exitCode = 1;
    } else console.log(JSON.stringify(data, null, 2));
  } else if (command === 'delete' && arg !== undefined && flag === '--yes') {
    const done = await deleteUserNow(h.db, arg);
    if (done === 'deleted') console.log('deleted');
    else {
      console.error(
        done === 'inMatch' ? 'in a match now: try again after it ends' : 'no such user',
      );
      process.exitCode = 1;
    }
  } else usage();
} finally {
  await h.close();
}
