/**
 * З830: the list of deleted players that the VPS keeps outside the database (view `deletion_list`, written by
 * deploy/playtest/rollisle-backup), and its use on a restored backup, which knows nothing of the deletions after it.
 * Format: `# rollisle deletions <count>`, then `<user id>,<UTC time>,<deleted|waiting|undone>` per line (migration
 * 0039 says what they mean).
 */
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { deletedUsers, sessions, users } from '../db/schema.ts';
import { DELETION_GRACE_MS } from './account-http.ts';
import { deleteUsersIn } from './delete.ts';

export interface Deletion {
  readonly id: string;
  /** The deletion, the end of the undo window, or the undo. */
  readonly at: Date;
  readonly what: 'deleted' | 'waiting' | 'undone';
}

const HEADER = /^# rollisle deletions (\d+)$/;
const LINE =
  /^([A-Za-z0-9_-]{1,64}),(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z),(deleted|waiting|undone)$/;

/**
 * Reads one or more lists written after each other. Throws on anything but whole lists: a cut file must stop the
 * restore, not bring back the players of its lost half. The message names no id.
 */
export function parseDeletionList(text: string): Deletion[] {
  const out: Deletion[] = [];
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
    const [, id, time, what] = LINE.exec(line) ?? [];
    const at = new Date(time ?? Number.NaN);
    if (id === undefined || Number.isNaN(at.getTime()) || left === null || left === 0)
      throw new Error(`the list of deletions is broken at line ${i + 1}`);
    left -= 1;
    out.push({ id, at, what: what as Deletion['what'] });
  }
  if (left !== 0) throw new Error('the list of deletions is cut or empty');
  return out;
}

const BATCH = 1000;

export interface AppliedDeletions {
  /** Players of the backup deleted again. */
  readonly deleted: number;
  /** Accounts of the backup waiting for their deletion as on the list. */
  readonly scheduled: number;
  /** Accounts of the backup that waited for a deletion their player had undone since. */
  readonly kept: number;
}

/**
 * Repeats the deletions on a restored database, all or nothing, and keeps them for the next list. For an account
 * that asked and undid, the later of the two counts, whether the backup or the list knows it.
 */
export async function applyDeletions(
  db: Db,
  list: readonly Deletion[],
  now: Date = new Date(),
): Promise<AppliedDeletions> {
  return db.transaction(async (tx) => {
    let deleted = 0;
    let scheduled = 0;
    let kept = 0;
    const gone = list.filter((d) => d.what === 'deleted');
    for (let i = 0; i < gone.length; i += BATCH) {
      const rows = [...new Map(gone.slice(i, i + BATCH).map((d) => [d.id, d])).values()];
      // First, so that `deleteUsersIn` keeps the time of the real deletion. A guest merged into an account that is
      // gone is on the list by itself now.
      await tx
        .insert(deletedUsers)
        .values(rows.map(({ id, at }) => ({ id, at })))
        .onConflictDoUpdate({ target: deletedUsers.id, set: { mergedInto: null } });
      deleted += await deleteUsersIn(
        tx,
        rows.map((d) => d.id),
      );
    }
    for (const { id, at, what } of list) {
      if (what === 'deleted') continue;
      const [user] = await tx
        .select({ deletionAt: users.deletionAt, undoneAt: users.deletionUndoneAt })
        .from(users)
        .where(eq(users.id, id));
      if (user === undefined) continue;
      const asked = (end: Date): number => end.getTime() - DELETION_GRACE_MS;
      if (what === 'undone') {
        if (user.undoneAt !== null && user.undoneAt >= at) continue;
        const waits = user.deletionAt !== null && asked(user.deletionAt) > at.getTime();
        await tx
          .update(users)
          .set({ deletionUndoneAt: at, ...(waits ? {} : { deletionAt: null }) })
          .where(eq(users.id, id));
        if (user.deletionAt !== null && !waits) kept += 1;
        continue;
      }
      if (user.undoneAt !== null && user.undoneAt.getTime() > asked(at)) continue;
      if (user.deletionAt === null || user.deletionAt < at)
        await tx.update(users).set({ deletionAt: at }).where(eq(users.id, id));
      // As in the game: every session ends; a new sign-in can undo the deletion.
      await tx.delete(sessions).where(eq(sessions.userId, id));
      scheduled += 1;
    }
    // A window that ended meanwhile: before the game starts, not at the next daily run.
    const waiting = list.filter((d) => d.what === 'waiting').map((d) => d.id);
    for (let i = 0; i < waiting.length; i += BATCH) {
      const rows = await tx
        .select({ id: users.id, deletionAt: users.deletionAt })
        .from(users)
        .where(inArray(users.id, waiting.slice(i, i + BATCH)));
      const over = rows.filter((u) => u.deletionAt !== null && u.deletionAt <= now);
      const n = await deleteUsersIn(
        tx,
        over.map((u) => u.id),
      );
      deleted += n;
      scheduled -= n;
    }
    return { deleted, scheduled, kept };
  });
}
