import { captureException, init } from '@sentry/browser';
import { describe, expect, it, vi } from 'vitest';
import { capture, start } from './sentry-sdk.ts';

vi.mock('@sentry/browser', () => ({
  init: vi.fn(),
  captureException: vi.fn(),
  getDefaultIntegrations: () => [{ name: 'BrowserSession' }, { name: 'GlobalHandlers' }],
}));

describe('Sentry SDK setup (#74)', () => {
  it('errors only, nothing personal, no session envelopes', () => {
    start({ dsn: 'https://k@o0.ingest.sentry.io/1', release: 'abc', environment: 'production' });
    const o = vi.mocked(init).mock.calls[0]?.[0];
    expect(o?.tracesSampleRate).toBe(0);
    expect(o?.dataCollection?.userInfo).toBe(false);
    expect(o?.dataCollection?.cookies).toBe(false);
    expect(o?.dataCollection?.stackFrameVariables).toBe(false);
    expect(o?.defaultIntegrations).toEqual([{ name: 'GlobalHandlers' }]);
    expect(o?.beforeBreadcrumb?.({ message: 'x' }, undefined)).toBeNull();
  });

  it('a crash is tagged boundary:react (the weekly report counts that tag)', () => {
    const e = new Error('boom');
    capture(e);
    expect(captureException).toHaveBeenCalledWith(e, { tags: { boundary: 'react' } });
  });
});
