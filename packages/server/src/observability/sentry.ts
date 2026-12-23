/**
 * Error reporting to Sentry (spec #74 decisions 1, 2, 4): errors only, no tracing, no personal data. Off unless
 * SENTRY_DSN is set; every export is a no-op until `initSentry` runs. `scrubEvent` and `scrubBreadcrumb` drop what
 * could identify a player or leak hidden state (spec §16а, D90): request headers, cookies, query strings, IPs, the
 * user, tokens, room codes and any state, snapshot, action or journal payload.
 */
import * as Sentry from '@sentry/node';
import type { Breadcrumb, ErrorEvent, NodeOptions } from '@sentry/node';

/** The ops events alerts listen for (#74 decision 4). */
export type OpsEvent =
  | 'match.abandoned'
  | 'storage.paused'
  | 'journal.conflict'
  | 'retention.failed'
  | 'retention.blocked'
  | 'email.failed'
  /** Safety audit r1 C1 (D311): player reports wait for moderation (daily while any is open). */
  | 'reports.open';

/** Keys whose values never leave the server, wherever they sit in extra, contexts or breadcrumb data. */
const SECRET_KEYS =
  /^(state|snapshot|action|actions|journal|entries|events|deck|rng|token|seatToken|seat_token|code|roomCode|authorization|cookie|cookies|ip|ip_address|email|nick|userId|user_id|password|secret)$/i;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/g;
/** Long opaque strings: session and seat tokens, secrets. UUIDs (match ids) are kept: they identify no person. */
const OPAQUE = /[A-Za-z0-9_-]{24,}/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REDACTED = '[redacted]';

function scrubString(s: string): string {
  return s
    .replace(BEARER, `Bearer ${REDACTED}`)
    .replace(OPAQUE, (m) => (UUID.test(m) ? m : REDACTED));
}

function scrubValue(v: unknown, depth = 0): unknown {
  if (typeof v === 'string') return scrubString(v);
  if (depth > 6 || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => scrubValue(x, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) {
    if (!SECRET_KEYS.test(k)) out[k] = scrubValue(x, depth + 1);
  }
  return out;
}

function withoutQuery(url: string): string {
  const i = url.search(/[?#]/);
  return i === -1 ? url : url.slice(0, i);
}

/** Pure: returns the event with everything personal or hidden removed (decision 2). */
export function scrubEvent<E extends ErrorEvent>(event: E): E {
  const e: E = { ...event };
  delete e.user;
  if (e.request !== undefined) {
    const { method, url } = e.request;
    e.request = {
      ...(method === undefined ? {} : { method }),
      ...(url === undefined ? {} : { url: withoutQuery(url) }),
    };
  }
  if (e.message !== undefined) e.message = scrubString(e.message);
  if (e.exception?.values !== undefined) {
    e.exception = {
      ...e.exception,
      values: e.exception.values.map((x) => ({
        ...x,
        ...(x.value === undefined ? {} : { value: scrubString(x.value) }),
      })),
    };
  }
  if (e.extra !== undefined) e.extra = scrubValue(e.extra) as NonNullable<E['extra']>;
  if (e.contexts !== undefined) e.contexts = scrubValue(e.contexts) as NonNullable<E['contexts']>;
  if (e.tags !== undefined) e.tags = scrubValue(e.tags) as NonNullable<E['tags']>;
  if (e.breadcrumbs !== undefined) {
    e.breadcrumbs = e.breadcrumbs.flatMap((b) => {
      const s = scrubBreadcrumb(b);
      return s === null ? [] : [s];
    });
  }
  return e;
}

/** Pure: console breadcrumbs are dropped (logs name matches and seats); others lose query strings and payloads. */
export function scrubBreadcrumb(b: Breadcrumb): Breadcrumb | null {
  if (b.category === 'console') return null;
  const out: Breadcrumb = { ...b };
  if (out.message !== undefined) out.message = scrubString(out.message);
  if (out.data !== undefined) {
    const data = scrubValue(out.data) as Record<string, unknown>;
    if (typeof data['url'] === 'string') data['url'] = withoutQuery(data['url']);
    out.data = data;
  }
  return out;
}

let enabled = false;

export interface SentryConfig {
  readonly dsn: string;
  readonly release?: string;
  readonly environment?: string;
  /** Tests pass a fake transport; production uses the SDK's. */
  readonly transport?: NodeOptions['transport'];
}

export function initSentry(config: SentryConfig): void {
  Sentry.init({
    dsn: config.dsn,
    ...(config.release === undefined ? {} : { release: config.release }),
    ...(config.environment === undefined ? {} : { environment: config.environment }),
    ...(config.transport === undefined ? {} : { transport: config.transport }),
    // The SDK collects nothing personal by itself (v11 `dataCollection`); scrubEvent removes the rest.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      // Frame locals would carry match state and tokens; off even if local-variable capture is turned on later.
      stackFrameVariables: false,
    },
    tracesSampleRate: 0,
    // Node 22 crashes on an unhandled rejection (then Fly restarts and #64 restores); the SDK's default 'warn' would
    // keep a broken process alive whenever SENTRY_DSN is set, so keep the crash: report, then exit.
    defaultIntegrations: Sentry.getDefaultIntegrationsWithoutPerformance().map((i) =>
      i.name === 'OnUnhandledRejection'
        ? Sentry.onUnhandledRejectionIntegration({ mode: 'strict' })
        : i,
    ),
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (b) => scrubBreadcrumb(b),
  });
  enabled = true;
}

/** An error the server caught and logged (room handlers never throw out); `where` is a fixed name, not data. */
export function reportError(where: string, e: unknown): void {
  if (!enabled) return;
  Sentry.captureException(e, { tags: { where } });
}

/** One of the alert events of decision 4, at level error. */
export function reportOps(kind: OpsEvent): void {
  if (!enabled) return;
  Sentry.captureMessage(kind, { level: 'error', tags: { ops: kind } });
}

/** Lets queued events go before the process exits (SIGTERM path). */
export async function flushSentry(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs);
}

/** Tests only: back to the off state. */
export async function closeSentry(): Promise<void> {
  if (enabled) await Sentry.close(1000);
  enabled = false;
}
