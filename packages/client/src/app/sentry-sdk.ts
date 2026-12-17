/**
 * The only module that imports the Sentry SDK (issue 74). It is loaded with a dynamic import and only when the build
 * has VITE_SENTRY_DSN, so a build without a DSN does not even emit its chunk. Named imports keep the chunk small.
 */
import {
  captureException,
  getDefaultIntegrations,
  init,
  type ExhaustiveDataCollection,
} from '@sentry/browser';
import { scrubClientEvent } from './sentry.ts';

export interface SdkOptions {
  readonly dsn: string;
  readonly release: string | undefined;
  readonly environment: string;
}

export function start(o: SdkOptions): void {
  init({
    dsn: o.dsn,
    ...(o.release === undefined || o.release === '' ? {} : { release: o.release }),
    environment: o.environment,
    // Every category decided here: a new SDK category fails the build until it is decided too.
    dataCollection: {
      userInfo: false,
      cookies: false,
      // Only the User-Agent, so Sentry can name the browser and OS (per-browser triage, issue 128).
      httpHeaders: { request: { allow: ['User-Agent'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    } satisfies ExhaustiveDataCollection,
    tracesSampleRate: 0,
    sendClientReports: false,
    // Errors only: no session envelope on every page load.
    defaultIntegrations: getDefaultIntegrations({}).filter((i) => i.name !== 'BrowserSession'),
    beforeSend: (e) => scrubClientEvent(e),
    beforeBreadcrumb: () => null,
  });
}

export function capture(error: unknown): void {
  captureException(error, { tags: { boundary: 'react' } });
}
