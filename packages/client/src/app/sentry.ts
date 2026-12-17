/**
 * Client error reporting (issue 74, client part): only when VITE_SENTRY_DSN is set at build time, and then the SDK is
 * loaded lazily, so a build without a DSN ships none of it. Errors only, no tracing, no replay, no breadcrumbs.
 * Nothing personal or hidden leaves: no user, no request headers or query, no extra data, and tokens, room codes,
 * emails and long opaque strings are cut from messages (scrubClientEvent, tested).
 */
import type { ErrorEvent } from '@sentry/browser';

const OPAQUE = /[A-Za-z0-9_-]{20,}/g;
const BEARER = /bearer\s+\S+/gi;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
/** Room codes and transfer codes are 6 upper-case letters or digits. */
const CODE = /\b[A-Z0-9]{6}\b/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function scrubText(s: string): string {
  return s
    .replace(BEARER, 'Bearer [redacted]')
    .replace(EMAIL, '[email]')
    .replace(OPAQUE, (m) => (UUID.test(m) ? m : '[redacted]'))
    .replace(CODE, '[code]');
}

function originOnly(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  try {
    return new URL(url).origin;
  } catch {
    return undefined;
  }
}

/** Keeps the error, its stack and the browser/OS context; drops everything that could name a person or a game. */
export function scrubClientEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;
  const url = originOnly(event.request?.url);
  event.request = url === undefined ? {} : { url };
  if (event.contexts !== undefined) {
    const keep = ['browser', 'os', 'device', 'runtime'];
    event.contexts = Object.fromEntries(
      Object.entries(event.contexts).filter(([k]) => keep.includes(k)),
    );
  }
  if (event.tags !== undefined) {
    event.tags = Object.fromEntries(Object.entries(event.tags).filter(([k]) => k === 'boundary'));
  }
  if (typeof event.message === 'string') event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (typeof ex.value === 'string') ex.value = scrubText(ex.value);
    for (const f of ex.stacktrace?.frames ?? []) {
      delete f.vars;
      if (typeof f.abs_path === 'string') f.abs_path = f.abs_path.replace(/[?#].*$/, '');
    }
  }
  return event;
}

type Sdk = typeof import('@sentry/browser');
let sdk: Promise<Sdk | null> | null = null;

/** Starts reporting when the build has a DSN; safe to call once at boot. */
export function startClientSentry(dsn: string | undefined, release: string | undefined): void {
  if (dsn === undefined || dsn === '' || sdk !== null) return;
  sdk = import('@sentry/browser').then(
    (s) => {
      s.init({
        dsn,
        ...(release === undefined || release === '' ? {} : { release }),
        environment: import.meta.env.MODE,
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
          stackFrameVariables: false,
        },
        tracesSampleRate: 0,
        sendClientReports: false,
        beforeSend: (e) => scrubClientEvent(e),
        beforeBreadcrumb: () => null,
      });
      return s;
    },
    () => null,
  );
}

/** A crash the error boundary caught: tagged so the weekly report counts it (issue 128, SENTRY_CRASH_QUERY). */
export function reportCrash(error: unknown): void {
  void sdk?.then((s) => s?.captureException(error, { tags: { boundary: 'react' } }));
}

/** Tests only. */
export function resetClientSentryForTests(): void {
  sdk = null;
}
