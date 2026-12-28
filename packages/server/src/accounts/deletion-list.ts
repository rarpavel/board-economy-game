/**
 * З830: the list of deleted players that the VPS keeps outside the database (view `deletion_list`, written by
 * deploy/playtest/rollisle-backup), and its use on a restored backup, which knows nothing of the deletions after it.
 * Format: `# rollisle deletions <count>`, then `<user id>,<UTC time>` per line. A time still ahead is an account in
 * its undo window (#109): it gets the same end of the window again.
 */
import { inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { deletedUsers, users } from '../db/schema.ts';
import { deleteUsersIn } from './delete.ts';

export interface Deletion {
  readonly id: string;
  readonly at: Date;
}

const HEADER = /^# rollisle deletions (\d+)$/;
const LINE = /^([A-Za-z0-9_-]{1,64}),(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)$/;

/**
 * Reads one or more lists written after each other; the earliest time of an id wins. Throws on anything but whole
 * lists: a cut file must stop the restore, not bring back the players of its lost half. The message names no id.
 */
export function parseDeletionList(text: string): Deletion[] {
  const byId = new Map<string, Date>();
  let left: number | null = null;
  const lines = text.split('\n');
  if (lines.at(-1) !== '') throw new Error('the list of deletions is cut: no newline at its end');
  for (const [i, line] of lines.slice(0, -1).entries()) {
    const header = HEADER.exec(line);
    if (header !== null) {
      if (left !== null && left !== 0) throw new Error('the list of deletions is cut');
      left = Number(header[1]);
      continue;
    }
    const m = LINE.exec(line);
    const at = new Date(m?.[2] ?? Number.NaN);
    if (m === null || Number.isNaN(at.getTime()) || left === null || left === 0)
      throw new Error(`the list of deletions is broken at line ${i + 1}`);
    left -= 1;
    const id = m[1] ?? '';
    const known = byId.get(id);
    if (known === undefined || at < known) byId.set(id, at);
  }
  if (left !== 0) throw new Error('the list of deletions is cut or empty');
  return [...byId].map(([id, at]) => ({ id, at }));
}

const BATCH = 1000;

export interface AppliedDeletions {
  /** Players of the backup deleted again. */
  readonly deleted: number;
  /** Accounts of the backup put back into their undo window. */
  readonly scheduled: number;
}

/** Repeats the deletions on a restored database, all or nothing, and keeps them for the next list. */
export async function applyDeletions(
  db: Db,
  list: readonly Deletion[],
  now: Date = new Date(),
): Promise<AppliedDeletions> {
  return db.transaction(async (tx) => {
    let deleted = 0;
    let scheduled = 0;
    const due = list.filter((d) => d.at <= now);
    for (let i = 0; i < due.length; i += BATCH) {
      const rows = due.slice(i, i + BATCH);
      // First, so that `deleteUsersIn` keeps the time of the real deletion. A guest merged in the backup's own time
      // is on the list by itself now.
      await tx
        .insert(deletedUsers)
        .values(rows.map(({ id, at }) => ({ id, at })))
        .onConflictDoUpdate({ target: deletedUsers.id, set: { mergedInto: null } });
      const there = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          inArray(
            users.id,
            rows.map((d) => d.id),
          ),
        );
      deleted += await deleteUsersIn(
        tx,
        there.map((u) => u.id),
      );
    }
    for (const { id, at } of list.filter((d) => d.at > now)) {
      const r = await tx
        .update(users)
        .set({ deletionAt: at })
        .where(
          sql`${users.id} = ${id} and (${users.deletionAt} is null or ${users.deletionAt} > ${at})`,
        )
        .returning({ id: users.id });
      scheduled += r.length;
      // As in the game: every session ends; a new sign-in can undo the deletion.
      if (r.length > 0) await tx.execute(sql`delete from sessions where user_id = ${id}`);
    }
    return { deleted, scheduled };
  });
}
