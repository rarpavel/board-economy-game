import { describe, expect, it } from 'vitest';
import { BUILD_TARGET, isOutdated, parseBrowser } from './browser-support.ts';

const UA = {
  chrome: (n: number) =>
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${n}.0.0.0 Safari/537.36`,
  edge: (n: number) =>
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${n}.0.0.0 Safari/537.36 Edg/${n}.0.0.0`,
  firefox: (n: number) =>
    `Mozilla/5.0 (X11; Linux x86_64; rv:${n}.0) Gecko/20100101 Firefox/${n}.0`,
  safari: (v: string) =>
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Safari/605.1.15`,
  iphone: (v: string) =>
    `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.4 Mobile/15E148 Safari/604.1`,
  android: (os: number, chrome: number) =>
    `Mozilla/5.0 (Linux; Android ${os}; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome}.0.0.0 Mobile Safari/537.36`,
  samsung: (v: string) =>
    `Mozilla/5.0 (Linux; Android 13; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/${v} Chrome/115.0.0.0 Mobile Safari/537.36`,
};

describe('supported browsers (#128 decision 3)', () => {
  it('the build targets the same floors the banner uses', () => {
    expect(BUILD_TARGET).toEqual(['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4']);
  });

  it('reads family and version', () => {
    expect(parseBrowser(UA.edge(130))).toEqual({ family: 'edge', version: 13000, android: null });
    expect(parseBrowser(UA.samsung('23.0'))?.family).toBe('samsung');
    expect(parseBrowser(UA.iphone('16_4'))).toEqual({
      family: 'ios',
      version: 1604,
      android: null,
    });
    expect(parseBrowser(UA.android(13, 120))).toEqual({
      family: 'chrome',
      version: 12000,
      android: 13,
    });
  });

  it('at the floor is supported, just below is outdated', () => {
    expect(isOutdated(UA.chrome(111))).toBe(false);
    expect(isOutdated(UA.chrome(110))).toBe(true);
    expect(isOutdated(UA.edge(110))).toBe(true);
    expect(isOutdated(UA.firefox(114))).toBe(false);
    expect(isOutdated(UA.firefox(113))).toBe(true);
    expect(isOutdated(UA.safari('16.4'))).toBe(false);
    expect(isOutdated(UA.safari('16.3'))).toBe(true);
    expect(isOutdated(UA.iphone('16_4'))).toBe(false);
    expect(isOutdated(UA.iphone('16_3'))).toBe(true);
    expect(isOutdated(UA.samsung('21.0'))).toBe(true);
    expect(isOutdated(UA.samsung('22.0'))).toBe(false);
  });

  it('Android below 10 is outdated whatever the Chrome', () => {
    expect(isOutdated(UA.android(9, 130))).toBe(true);
    expect(isOutdated(UA.android(10, 130))).toBe(false);
  });

  it('unknown and in-app browsers get no verdict', () => {
    expect(isOutdated('curl/8.0')).toBe(false);
    expect(isOutdated(`${UA.android(13, 100)} Instagram 300.0`)).toBe(false);
    expect(isOutdated(UA.android(13, 100).replace('Pixel 7)', 'Pixel 7; wv)'))).toBe(false);
  });
});
