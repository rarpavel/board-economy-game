/**
 * Network audit r2 L4: a new room or a code join refused with 503 (storage down, or a deploy draining the server)
 * says so on the hub instead of «Немає зв'язку»; rejoins still read it as the network and try again.
 */
import { describe, expect, it } from 'vitest';
import { hubFailure, joinFailure } from './connection.ts';
import { isRetryable } from './rejoin.ts';

describe('503 from the server', () => {
  const busy = { code: 503, message: 'storage unavailable' };

  it('is the server, not the network, on the hub', () => {
    expect(hubFailure(busy)).toBe('serverBusy');
  });

  it('is not said about a match in play that cannot be reached', () => {
    expect(hubFailure({ code: 503, message: 'auth unavailable' })).toBe('network');
    expect(hubFailure({ code: 503, message: 'match server unavailable' })).toBe('network');
  });

  it('stays a network failure for rejoins, which try again', () => {
    expect(joinFailure(busy)).toBe('network');
    expect(isRetryable(busy)).toBe(true);
  });

  it('leaves every other refusal as it was', () => {
    expect(hubFailure(new TypeError('Failed to fetch'))).toBe('network');
    expect(hubFailure({ code: 502 })).toBe('network');
    expect(hubFailure({ code: 429 })).toBe('rateLimited');
    expect(hubFailure({ code: 404 })).toBe('codeInvalid');
  });
});
