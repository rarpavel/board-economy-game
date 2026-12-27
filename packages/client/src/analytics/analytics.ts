/**
 * Product analytics with consent (issue 100, texts-v1 §10, D244). Events wait in a device buffer (≤200, ≤24 h) while the
 * player onboards and until they answer the consent card; «Погодитися» sends the buffer, «Не зараз» wipes it. A device
 * that never went through this onboarding (`unasked`) keeps nothing: the player can turn it on in Settings.
 * 13–17 (D765): never asked, nothing kept or sent; the state is `declined` until they turn it on in Settings as adults.
 * Under 13 every key of this module is wiped (#94: the device keeps only the retry mark).
 * Never sent: age, nick, email, IP, free text, device ids (the session id is new on every launch).
 */
import {
  ClientEvent,
  MAX_EVENTS_PER_BATCH,
  SERVER_EVENTS,
  type CounterName,
  type EventName,
  type EventProps,
  type Platform,
} from '@rollisle/protocol';
import type { TokenStore } from '../net/token-store.ts';

export type ClientEventName = Exclude<
  EventName,
  | 'game_start'
  | 'game_end'
  | 'rematch'
  | 'trade_result'
  | 'invite_created'
  | 'invite_first_roll'
  | 'friend_request'
  | 'friend_added'
  | 'block'
  | 'report'
  | 'account_linked'
  | 'level_up'
  | 'achievement'
  | 'weekly_goal_done'
  | 'cosmetic_equip'
  | 'showcase_want'
  | 'purchase'
  | 'refund'
>;

/** `pending`: onboarding or the consent card is not answered yet, events wait on the device. */
export type Consent = 'unasked' | 'pending' | 'granted' | 'declined';

export const CONSENT_KEY = 'rl.analytics.consent';
export const BUFFER_KEY = 'rl.analytics.buffer';
export const OPEN_KEY = 'rl.analytics.open';
export const BUFFER_MAX = 200;
export const BUFFER_MAX_AGE_MS = 24 * 60 * 60_000;
/** texts-v1 §10: `app_open` on launch or on a return after ≥30 min. */
export const RETURN_AFTER_MS = 30 * 60_000;
/** One batch a minute at most keeps under the server's 60 per hour. */
export const FLUSH_DELAY_MS = 60_000;
const DAY_MS = 24 * 60 * 60_000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface Buffered {
  readonly name: ClientEventName;
  readonly ts: number;
  readonly session_id: string;
  readonly locale: string;
  readonly props: unknown;
}

export interface AnalyticsDeps {
  readonly endpoint: string;
  readonly tokens: Pick<TokenStore, 'get'>;
  readonly storage: Store;
  readonly platform: Platform;
  readonly appVersion: string;
  readonly sessionId: string;
  readonly locale: () => string;
  readonly now?: () => number;
  readonly fetchFn?: typeof fetch;
  /** Tests run flushes by hand. */
  readonly schedule?: (fn: () => void, ms: number) => void;
}

function read(storage: Store, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage: Store, key: string, value: string | null): void {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    // Storage blocked: the page keeps nothing, which is the safe side.
  }
}

/** Build id for `app_version`: the release (commit) cut to the schema, or `dev`. */
export function appVersionOf(release: string | undefined): string {
  const v = (release ?? '').replace(/[^0-9A-Za-z.+_-]/g, '').slice(0, 32);
  return v === '' ? 'dev' : v;
}

const keyOf = (e: Buffered): string =>
  `${e.ts}|${e.name}|${e.session_id}|${JSON.stringify(e.props)}`;

export class Analytics {
  private readonly now: () => number;
  private readonly fetchFn: typeof fetch;
  private readonly schedule: (fn: () => void, ms: number) => void;
  private timer = false;
  private flushing: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  /** Moves on every answer, so a slow server read cannot undo a newer one. */
  private version = 0;

  private readonly deps: AnalyticsDeps;

  constructor(deps: AnalyticsDeps) {
    this.deps = deps;
    this.now = deps.now ?? Date.now;
    this.fetchFn = deps.fetchFn ?? ((...a) => fetch(...a));
    this.schedule = deps.schedule ?? ((fn, ms) => void setTimeout(fn, ms));
  }

  consent(): Consent {
    const v = read(this.deps.storage, CONSENT_KEY);
    return v === 'pending' || v === 'granted' || v === 'declined' ? v : 'unasked';
  }

  /** Re-renders of the consent card and the Settings row. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private setConsent(c: Consent): void {
    this.version += 1;
    write(this.deps.storage, CONSENT_KEY, c === 'unasked' ? null : c);
    if (c !== 'pending' && c !== 'granted') write(this.deps.storage, BUFFER_KEY, null);
    for (const fn of this.listeners) fn();
  }

  /**
   * A device starting the first-launch steps may be a new person: earlier answers and events do not carry over. A
   * device already waiting (steps left half-way, or StrictMode's second call) keeps its buffer.
   */
  beginOnboarding(): void {
    if (this.consent() === 'pending') return;
    write(this.deps.storage, BUFFER_KEY, null);
    this.setConsent('pending');
  }

  /**
   * Under 13 (D244): nothing of this module stays on the device; the server gets one anonymous day counter with the
   * platform only (no session, no id).
   */
  ageBlocked(): void {
    this.wipe();
    this.count('age_gate_blocked');
  }

  /** D765: the age step answered 13–17, or the server says so: what waited goes and the consent card never comes. */
  minor(): void {
    write(this.deps.storage, OPEN_KEY, null);
    this.setConsent('declined');
  }

  private wipe(): void {
    write(this.deps.storage, BUFFER_KEY, null);
    write(this.deps.storage, OPEN_KEY, null);
    write(this.deps.storage, CONSENT_KEY, null);
    for (const fn of this.listeners) fn();
  }

  track<N extends ClientEventName>(name: N, props: EventProps<N>): void {
    if (SERVER_EVENTS.has(name)) return;
    const c = this.consent();
    if (c !== 'pending' && c !== 'granted') return;
    const buffer = this.buffer();
    buffer.push({
      name,
      ts: this.now(),
      session_id: this.deps.sessionId,
      locale: this.deps.locale(),
      props,
    });
    this.save(buffer);
    if (c === 'granted') {
      if (buffer.length >= MAX_EVENTS_PER_BATCH) void this.flush();
      else this.scheduleFlush();
    }
  }

  /**
   * `app_open` on launch and on a return after ≥30 min away (texts-v1 §10). `seen` moves on every launch and when the
   * page hides, so reloads and StrictMode's double effects count once.
   */
  appOpen(entry: EventProps<'app_open'>['entry']): void {
    const c = this.consent();
    // Without a pending or given consent not even the visit times are kept.
    if (c !== 'pending' && c !== 'granted') return;
    const now = this.now();
    let open: number | null = null;
    let seen: number | null = null;
    try {
      const v = JSON.parse(read(this.deps.storage, OPEN_KEY) ?? 'null') as unknown;
      if (Array.isArray(v) && Number.isSafeInteger(v[0]) && Number.isSafeInteger(v[1])) {
        open = v[0] as number;
        seen = v[1] as number;
      }
    } catch {
      // A broken mark counts as none.
    }
    if (seen !== null && now - seen >= 0 && now - seen < RETURN_AFTER_MS) {
      write(this.deps.storage, OPEN_KEY, JSON.stringify([open, now]));
      return;
    }
    write(this.deps.storage, OPEN_KEY, JSON.stringify([now, now]));
    this.track('app_open', {
      is_new: open === null,
      days_since_last: open === null ? null : Math.max(0, Math.floor((now - open) / DAY_MS)),
      entry,
    });
  }

  /** The page hides: the return clock starts from here; queued events leave now. */
  hidden(): void {
    try {
      const v = JSON.parse(read(this.deps.storage, OPEN_KEY) ?? 'null') as unknown;
      if (Array.isArray(v) && Number.isSafeInteger(v[0]))
        write(this.deps.storage, OPEN_KEY, JSON.stringify([v[0], this.now()]));
    } catch {
      // Nothing to move.
    }
    void this.flush(true);
  }

  /** «Погодитися» (card or Settings): the server keeps the answer first; the buffer leaves after it. */
  async agree(fromCard: boolean): Promise<boolean> {
    if (!(await this.putConsent(true))) return false;
    this.setConsent('granted');
    if (fromCard) this.count('consent_granted');
    await this.flush();
    return true;
  }

  /** «Не зараз» on the card: the buffer is wiped and nothing is sent until Settings turns it on. */
  later(): void {
    this.setConsent('declined');
    this.count('consent_later');
  }

  /** Withdrawal in Settings (decision 4): events stop at once, even if the server does not answer. */
  async withdraw(): Promise<boolean> {
    this.setConsent('declined');
    return this.putConsent(false);
  }

  /**
   * On app start: consent given on another device (or kept by the account signed in here) starts sending; a
   * withdrawal there stops it. A device still waiting for its card keeps waiting.
   */
  async sync(): Promise<void> {
    const asked = this.version;
    const server = await this.serverConsent();
    // The player answered while the read was out: that answer is newer.
    if (asked !== this.version) return;
    const local = this.consent();
    // A «Не зараз» or a withdrawal on this device stays, whatever another device said.
    if (server === true && (local === 'pending' || local === 'unasked' || local === 'granted')) {
      this.setConsent('granted');
      await this.flush();
    } else if (server === false && local === 'granted') this.setConsent('declined');
  }

  /** `GET /api/profile/analytics-consent`; null = no session, no answer, or a 13–17 player (Settings has no row then). */
  async serverConsent(): Promise<boolean | null> {
    try {
      const token = await this.deps.tokens.get();
      if (token === null) return null;
      const res = await this.fetchFn(`${this.deps.endpoint}/api/profile/analytics-consent`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const body = (await res.json().catch(() => null)) as {
        consent?: unknown;
        allowed?: unknown;
      } | null;
      if (body?.allowed === false) {
        if (this.consent() !== 'declined') this.minor();
        return null;
      }
      const v = body?.consent;
      return typeof v === 'boolean' ? v : null;
    } catch {
      return null;
    }
  }

  private async putConsent(consent: boolean): Promise<boolean> {
    try {
      const token = await this.deps.tokens.get();
      if (token === null) return false;
      const res = await this.fetchFn(`${this.deps.endpoint}/api/profile/analytics-consent`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ consent }),
      });
      if (res.status === 403) {
        // D765: the account signed in here is 13–17 though this device answered otherwise: the card goes for good.
        const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
        if (body?.error === 'minor') this.minor();
      }
      return res.ok;
    } catch {
      return false;
    }
  }

  /** The anonymous answer counter (texts-v1 §10): only `platform`, no session. */
  private count(name: CounterName): void {
    void this.fetchFn(`${this.deps.endpoint}/api/counters/${name.replaceAll('_', '-')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform: this.deps.platform }),
      keepalive: true,
    }).catch(() => undefined);
  }

  private scheduleFlush(): void {
    if (this.timer) return;
    this.timer = true;
    this.schedule(() => {
      this.timer = false;
      void this.flush();
    }, FLUSH_DELAY_MS);
  }

  /** Sends the buffer in order, ≤50 a batch; events stay on a failed send (bounded by the buffer limits). */
  flush(keepalive = false): Promise<void> {
    if (this.flushing !== null) return this.flushing;
    this.flushing = this.send(keepalive).finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async send(keepalive: boolean): Promise<void> {
    while (this.consent() === 'granted') {
      const buffer = this.buffer();
      if (buffer.length === 0) return;
      const token = await this.deps.tokens.get().catch(() => null);
      if (token === null) return;
      const batch = buffer.slice(0, MAX_EVENTS_PER_BATCH);
      const events = batch.flatMap((e) => {
        const parsed = ClientEvent.safeParse({
          name: e.name,
          ts: e.ts,
          session_id: e.session_id,
          platform: this.deps.platform,
          app_version: this.deps.appVersion,
          locale: e.locale,
          props: e.props,
        });
        return parsed.success ? [parsed.data] : [];
      });
      let status: number;
      if (events.length === 0) status = 400;
      else {
        try {
          const res = await this.fetchFn(`${this.deps.endpoint}/api/events`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ events }),
            keepalive,
          });
          status = res.status;
        } catch {
          return;
        }
      }
      if (status === 403) {
        // The server has no consent for this player (withdrawn elsewhere): stop here.
        this.setConsent('declined');
        return;
      }
      if (status !== 204 && status !== 400) return;
      // Sent, or refused for good (a bad event would refuse every retry): either way these leave the buffer.
      // Removed by content, not by count: pruning or another tab may have moved the head meanwhile.
      const sent = batch.map(keyOf);
      this.save(
        this.buffer().filter((e) => {
          const i = sent.indexOf(keyOf(e));
          if (i < 0) return true;
          sent.splice(i, 1);
          return false;
        }),
      );
    }
  }

  private buffer(): Buffered[] {
    try {
      const v = JSON.parse(read(this.deps.storage, BUFFER_KEY) ?? '[]') as unknown;
      if (!Array.isArray(v)) return [];
      const oldest = this.now() - BUFFER_MAX_AGE_MS;
      return (v as Buffered[]).filter(
        (e) => typeof e === 'object' && e !== null && Number.isSafeInteger(e.ts) && e.ts >= oldest,
      );
    } catch {
      return [];
    }
  }

  private save(buffer: readonly Buffered[]): void {
    const kept = buffer.slice(-BUFFER_MAX);
    write(this.deps.storage, BUFFER_KEY, kept.length === 0 ? null : JSON.stringify(kept));
  }
}
