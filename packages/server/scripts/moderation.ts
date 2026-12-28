/**
 * Moderation of player reports (#110 decision 5; safety audit r1 H2, D313; runbook docs/ops/README.md «Скарги»).
 * Every decision is logged in `moderation_log` with who (`MODERATOR`, else `operator`), why and which report.
 * DSA notice-and-action wording waits for the lawyer (#123).
 *
 *   moderation reports
 *   moderation reset-nick <userId> "<reason>" [--rule insult|name|ad|staff|other] [--lock <days>] [--report <reportId>] [--en]
 *     (lock 7 days and rule `other` unless given; the player reads the rule in the game, never the reason text, D774)
 *   moderation lock-nick <userId> <days> "<reason>"        (0 days lifts the lock)
 *   moderation suspend <userId> <days> "<reason>" [--report <reportId>]   (0 days lifts it)
 *   moderation close <reportId> actioned|dismissed "<reason>"
 *   moderation log <userId>
 */
import { connect, databaseUrl } from '../src/db/client.ts';
import {
  closeReport,
  decisionsAbout,
  groupByTarget,
  lockNick,
  openReports,
  resetNick,
  suspend,
  NICK_RULES,
  RESET_NICK_LOCK_DAYS,
} from '../src/friends/moderation.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | null => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1] ?? null;
  args.splice(i, v === null ? 1 : 2);
  return v;
};
const en = args.includes('--en');
if (en) args.splice(args.indexOf('--en'), 1);
const lock = flag('--lock');
const ruleArg = flag('--rule');
const reportId = flag('--report');
const [command, arg, second, third] = args;
const actor = process.env['MODERATOR'] ?? 'operator';
const usage = (): never => {
  console.error(
    'usage: moderation reports | reset-nick <userId> "<reason>" [--rule insult|name|ad|staff|other] [--lock <days>] [--report <id>] [--en]' +
      ' | lock-nick <userId> <days> "<reason>" | suspend <userId> <days> "<reason>" [--report <id>]' +
      ' | close <reportId> actioned|dismissed "<reason>" | log <userId>',
  );
  process.exit(2);
};
const days = (v: string | undefined | null): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 3650 ? n : usage();
};
const reason = (v: string | undefined): string =>
  v === undefined || v.trim() === '' ? usage() : v;
const fail = (message: string): void => {
  console.error(message);
  process.exitCode = 1;
};

const h = connect(databaseUrl(), 1);
try {
  const now = new Date();
  if (command === 'reports') {
    // D322: grouped by target; «no link» = no shared match, friend request or friendship with the reporter.
    const list = await openReports(h.db);
    for (const g of groupByTarget(list)) {
      const last = g.reports[g.reports.length - 1];
      console.log(
        `user ${g.targetUser ?? '(deleted)'}  «${last?.currentNick ?? last?.targetNick ?? ''}»  ` +
          `${g.reports.length} open, ${g.reporters} reporters, ${g.linkedReporters} with a link`,
      );
      for (const r of g.reports)
        console.log(
          `  ${r.createdAt}  ${r.id}  ${r.kind.padEnd(8)}  «${r.targetNick}»  by ${r.reporter ?? '(deleted)'}${
            r.linked ? '' : '  (no link)'
          }${r.matchId === null ? '' : `  match ${r.matchId}`}`,
        );
    }
    console.log(`${list.length} open reports`);
  } else if (command === 'reset-nick' && arg !== undefined) {
    // No rule given: the player reads the general reason. A mistyped one is refused.
    const rule = ruleArg === null ? 'other' : (NICK_RULES.find((r) => r === ruleArg) ?? usage());
    if (ruleArg === null) console.log('no --rule: the player reads only the general reason');
    const lockDays = lock === null ? RESET_NICK_LOCK_DAYS : days(lock);
    const nick = await resetNick(
      h.db,
      arg,
      en ? 'en' : 'uk',
      { actor, reason: reason(second), reportId, rule, now },
      lockDays,
    );
    if (nick === null) fail('no such user');
    else
      console.log(
        `nick is now «${nick}»${lockDays === 0 ? '' : `, typed nicks locked ${lockDays} days`}`,
      );
  } else if (command === 'lock-nick' && arg !== undefined) {
    if (!(await lockNick(h.db, arg, days(second), { actor, reason: reason(third), now })))
      fail('no such user');
    else console.log(days(second) === 0 ? 'nick unlocked' : `typed nicks locked ${second} days`);
  } else if (command === 'suspend' && arg !== undefined) {
    if (!(await suspend(h.db, arg, days(second), { actor, reason: reason(third), reportId, now })))
      fail('no such user');
    else console.log(days(second) === 0 ? 'suspension lifted' : `suspended ${second} days`);
  } else if (
    command === 'close' &&
    arg !== undefined &&
    (second === 'actioned' || second === 'dismissed')
  ) {
    if (!(await closeReport(h.db, arg, second, now, { actor, reason: reason(third) })))
      fail('no such open report');
    else console.log('closed');
  } else if (command === 'log' && arg !== undefined) {
    const rows = await decisionsAbout(h.db, arg);
    for (const r of rows)
      console.log(
        `${r.at}  ${r.action.padEnd(12)}  by ${r.actor}${r.until === null ? '' : `  until ${r.until}`}${
          r.reportId === null ? '' : `  report ${r.reportId}`
        }${r.rule === null ? '' : `  rule ${r.rule}`}  ${r.reason}`,
      );
    console.log(`${rows.length} decisions`);
  } else usage();
} finally {
  await h.close();
}
