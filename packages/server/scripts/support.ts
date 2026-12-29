/**
 * Support by email (safety audit r1 H5, D321); replies and checks in docs/ops/support.md.
 *
 *   DATABASE_URL=… pnpm --filter @rollisle/server support find <email | nick#1234 | friend code | id | nick | AGE-code>
 *   DATABASE_URL=… pnpm --filter @rollisle/server support export <userId>   (JSON on stdout)
 *   DATABASE_URL=… pnpm --filter @rollisle/server support delete <userId> --yes        (in 7 days, as the game)
 *   DATABASE_URL=… pnpm --filter @rollisle/server support delete <userId> --now --yes  (child under 13 only)
 *   DATABASE_URL=… pnpm --filter @rollisle/server support adult <userId | AGE-code> --yes            (a wrong year at the age step)
 *   DATABASE_URL=… pnpm --filter @rollisle/server support teen <userId | AGE-code> <YYYY-MM> --yes   (birth month of a 13–17 player)
 * `--replay` after `--yes` of `adult` and `teen`: only to repeat the ops log after a restore (disaster-recovery.md).
 */
import { connect, databaseUrl } from '../src/db/client.ts';
import { analyticsEvents } from '../src/db/schema.ts';
import { pidKeyFromEnv } from '../src/analytics/analytics.ts';
import {
  correctToAdult,
  correctToTeen,
  deleteUserNow,
  exportUser,
  FIND_LIMIT,
  findUsers,
  needsAgeCode,
  scheduleDeletion,
} from '../src/accounts/support.ts';

const [command, arg, ...flags] = process.argv.slice(2);
const usage = (): never => {
  console.error(
    'usage: support find <who> | export <userId> | delete <userId> [--now] --yes | adult <userId | AGE-code> --yes | teen <userId | AGE-code> <YYYY-MM> --yes',
  );
  process.exit(2);
};

const AGE_REFUSED = {
  missing: 'no such user',
  guest:
    'no email of its own (a guest, Google, …): only with a code from the game (support.md, template 7)',
  badCode:
    'the code is unknown, used or older than 7 days: ask for a new one (support.md, template 7)',
  email:
    'the account has its own email: confirm from that address, then use the user id (support.md, template 7)',
} as const;

const h = connect(databaseUrl(), 1);
/** The id for the ops log: a code is gone once it is used. */
const playerOf = async (who: string): Promise<string> => (await findUsers(h.db, who))[0]?.id ?? who;
/** D766: without the pid key the player's events can be neither copied nor deleted (`teen` and `adult` erase them, З825), and nobody would notice. */
const eventsOutOfReach = async (): Promise<boolean> =>
  pidKeyFromEnv() === null &&
  (await h.db.select({ id: analyticsEvents.id }).from(analyticsEvents).limit(1)).length > 0;
try {
  if (
    (command === 'export' ||
      command === 'teen' ||
      command === 'adult' ||
      (command === 'delete' && flags.includes('--now'))) &&
    (await eventsOutOfReach())
  ) {
    console.error('ANALYTICS_PID_KEY is not set: run it in the server container (support.md)');
    process.exit(1);
  }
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
  } else if (
    command === 'delete' &&
    arg !== undefined &&
    flags.includes('--yes') &&
    flags.every((f) => f === '--yes' || f === '--now')
  ) {
    const refused = (why: 'missing' | 'inMatch' | 'guest'): void => {
      console.error(
        why === 'inMatch'
          ? 'in a match now: try again after it ends'
          : why === 'guest'
            ? 'a guest: it deletes itself in the game (support.md), --now only for template 6'
            : 'no such user',
      );
      process.exitCode = 1;
    };
    if (flags.includes('--now')) {
      const done = await deleteUserNow(h.db, arg);
      if (done === 'deleted') console.log('deleted');
      else refused(done);
    } else {
      const done = await scheduleDeletion(h.db, arg, new Date());
      if ('scheduled' in done)
        console.log(
          `scheduled: deleted for good on ${done.scheduled.toISOString().slice(0, 10)}, signed out; signing in before then can cancel it`,
        );
      else refused(done.refused);
    }
  } else if (
    command === 'adult' &&
    arg !== undefined &&
    flags[0] === '--yes' &&
    (flags.length === 1 || (flags.length === 2 && flags[1] === '--replay'))
  ) {
    const replay = flags.includes('--replay');
    const id = await playerOf(arg);
    const done =
      !replay && (await needsAgeCode(h.db, arg))
        ? 'guest'
        : await correctToAdult(
            h.db,
            arg,
            process.env['MODERATOR'] ?? 'operator',
            new Date(),
            replay,
          );
    if (done === 'corrected') console.log(`the 13–17 mode is off for ${id}`);
    else {
      console.error(
        {
          ...AGE_REFUSED,
          notMinor: 'not in the 13–17 mode',
          already: 'corrected once already (support.md, template 7)',
        }[done],
      );
      process.exitCode = 1;
    }
  } else if (
    command === 'teen' &&
    arg !== undefined &&
    flags[0] !== undefined &&
    flags[1] === '--yes' &&
    (flags.length === 2 || (flags.length === 3 && flags[2] === '--replay'))
  ) {
    const replay = flags.includes('--replay');
    const id = await playerOf(arg);
    const done =
      !replay && (await needsAgeCode(h.db, arg))
        ? 'guest'
        : await correctToTeen(h.db, arg, flags[0], new Date(), replay);
    if (done === 'corrected') console.log(`the 13–17 mode is on for ${id}`);
    else {
      console.error(
        {
          ...AGE_REFUSED,
          badMonth: 'the birth month must be YYYY-MM',
          under13: 'under 13: template 6 (support.md)',
          adult: 'already 18 by this month: nothing to change',
          already: 'in the 13–17 mode already: nothing to change',
        }[done],
      );
      process.exitCode = 1;
    }
  } else usage();
} finally {
  await h.close();
}
