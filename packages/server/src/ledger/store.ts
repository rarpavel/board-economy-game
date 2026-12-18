/**
 * `user_ledger` (#96 decision 1): one row per user and concept. Loaded once per match, written in batches off the
 * action path (decision 3). A write never lowers what another match of the same user wrote: `shown` takes the
 * larger value, `done` stays true once true.
 */
import { LedgerConcept, type Ledger, type LedgerEntry } from '@rollisle/protocol';
import { inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { userLedger } from '../db/schema.ts';

export interface LedgerRow {
  readonly userId: string;
  readonly concept: LedgerConcept;
  readonly shown: number;
  readonly done: boolean;
}

export interface LedgerStore {
  /** Ledgers of these users; a user without rows (or unknown) gets an empty ledger. */
  load(userIds: readonly string[]): Promise<Map<string, Ledger>>;
  save(rows: readonly LedgerRow[]): Promise<void>;
}

const FK_VIOLATION = '23503';

export class PgLedgerStore implements LedgerStore {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async load(userIds: readonly string[]): Promise<Map<string, Ledger>> {
    const out = new Map<string, Ledger>(userIds.map((id) => [id, {}]));
    if (userIds.length === 0) return out;
    const rows = await this.db
      .select()
      .from(userLedger)
      .where(inArray(userLedger.userId, [...userIds]));
    for (const r of rows) {
      const concept = LedgerConcept.safeParse(r.concept);
      if (!concept.success) continue;
      const entry: LedgerEntry = { shown: r.shown, done: r.done };
      out.set(r.userId, { ...out.get(r.userId), [concept.data]: entry });
    }
    return out;
  }

  async save(rows: readonly LedgerRow[]): Promise<void> {
    if (rows.length === 0) return;
    try {
      await this.upsert(rows);
    } catch (e) {
      // A user deleted during the match (#109): keep the others' rows.
      if (pgCode(e) !== FK_VIOLATION) throw e;
      for (const r of rows) {
        try {
          await this.upsert([r]);
        } catch (one) {
          if (pgCode(one) !== FK_VIOLATION) throw one;
        }
      }
    }
  }

  private async upsert(rows: readonly LedgerRow[]): Promise<void> {
    await this.db
      .insert(userLedger)
      .values(rows.map((r) => ({ ...r })))
      .onConflictDoUpdate({
        target: [userLedger.userId, userLedger.concept],
        set: {
          shown: sql`greatest(${userLedger.shown}, excluded.shown)`,
          done: sql`${userLedger.done} or excluded.done`,
        },
      });
  }
}

function pgCode(e: unknown): string | undefined {
  const err = e as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = err?.code ?? err?.cause?.code;
  return typeof code === 'string' ? code : undefined;
}
