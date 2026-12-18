import { describe, expect, it, vi } from 'vitest';
import { buildFromRefusal, followMatchBuild, matchBundleUrl, onBuildCopy } from './bundle.ts';

const HERE = { pathname: '/', search: '?x=1', origin: 'https://rollisle.app' };

describe('buildFromRefusal', () => {
  it('reads the server build of a 426', () => {
    expect(buildFromRefusal({ code: 426, message: 'protocol version; build=abc1234' })).toBe(
      'abc1234',
    );
    expect(buildFromRefusal({ code: 426, message: 'protocol version' })).toBeNull();
    expect(buildFromRefusal({ message: 'protocol version; build=dev' })).toBeNull();
    expect(buildFromRefusal(null)).toBeNull();
  });
});

describe('matchBundleUrl', () => {
  it('points to the copy of an older build, keeping the query', () => {
    expect(matchBundleUrl('abc1234', 'def5678', HERE)).toBe('https://rollisle.app/b/abc1234/?x=1');
  });

  it('none without a build, for the same build, or when already on that copy', () => {
    expect(matchBundleUrl(null, 'def5678', HERE)).toBeNull();
    expect(matchBundleUrl('dev', 'def5678', HERE)).toBeNull();
    expect(matchBundleUrl('abc1234', 'abc1234', HERE)).toBeNull();
    expect(
      matchBundleUrl('abc1234', 'def5678', { ...HERE, pathname: '/b/abc1234/index.html' }),
    ).toBeNull();
  });
});

describe('onBuildCopy', () => {
  it('only a per-build base', () => {
    expect(onBuildCopy('/')).toBe(false);
    expect(onBuildCopy('/b/abc1234/')).toBe(true);
    expect(onBuildCopy('/b/dev/')).toBe(false);
  });
});

describe('followMatchBuild', () => {
  const refusal = { code: 426, message: 'protocol version; build=abc1234' };

  it('moves the tab when the copy is published', async () => {
    const assign = vi.fn();
    const fetchFn = vi.fn(async () => new Response(null, { status: 200 }));
    const here = { ...HERE, assign } as unknown as Location;
    expect(await followMatchBuild(refusal, fetchFn, here)).toBe(true);
    expect(fetchFn).toHaveBeenCalledWith('https://rollisle.app/b/abc1234/?x=1', {
      method: 'HEAD',
      cache: 'no-store',
    });
    expect(assign).toHaveBeenCalledWith('https://rollisle.app/b/abc1234/?x=1');
  });

  it('stays when the copy is gone, unreachable, or no build is named', async () => {
    const assign = vi.fn();
    const here = { ...HERE, assign } as unknown as Location;
    const gone = vi.fn(async () => new Response(null, { status: 404 }));
    expect(await followMatchBuild(refusal, gone, here)).toBe(false);
    const offline = vi.fn(async (): Promise<Response> => {
      throw new TypeError('offline');
    });
    expect(await followMatchBuild(refusal, offline, here)).toBe(false);
    const never = vi.fn();
    expect(await followMatchBuild({ code: 426, message: 'x' }, never, here)).toBe(false);
    expect(never).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});
