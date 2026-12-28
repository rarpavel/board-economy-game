// @vitest-environment jsdom
/** З590: the picture goes to the share menu where it takes files, else to a download, else to the screen. */
import { afterEach, expect, it, vi } from 'vitest';
import { canDownload, PICTURE_NAME, shareResult } from './shareResult.ts';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/146.0.0.0 Safari/537.36';
const ANDROID_APP = 'Mozilla/5.0 (Linux; Android 15; Pixel; wv) Chrome/146.0.0.0 RollisleApp/1.1';
const MAC_APP = 'Mozilla/5.0 (Macintosh) Chrome/146.0.0.0 Electron/40 RollisleApp/1.1';
const TELEGRAM = 'Mozilla/5.0 (Linux; Android 15; Pixel; wv) Chrome/146.0.0.0 Telegram-Android/11';

const png = new Blob(['x'], { type: 'image/png' });
const saved: string[] = [];
const set = (name: 'share' | 'canShare', value: unknown): void => {
  Object.defineProperty(navigator, name, { value, configurable: true });
};
vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
  this: HTMLAnchorElement,
) {
  saved.push(this.download);
});
URL.createObjectURL = () => 'blob:x';
URL.revokeObjectURL = () => undefined;

afterEach(() => {
  saved.length = 0;
  set('share', undefined);
  set('canShare', undefined);
});

it('the share menu gets the file and the text with the link', async () => {
  const share = vi.fn<(data: ShareData) => Promise<void>>(async () => undefined);
  set('share', share);
  set('canShare', () => true);
  expect(await shareResult(png, 'text https://x', CHROME)).toBe('shared');
  const data = share.mock.calls[0]?.[0];
  expect(data?.text).toBe('text https://x');
  expect(data?.files?.map((f) => [f.name, f.type])).toEqual([[PICTURE_NAME, 'image/png']]);
  expect(saved).toEqual([]);
});

it('a closed menu saves nothing', async () => {
  set('share', () => Promise.reject(new DOMException('closed', 'AbortError')));
  set('canShare', () => true);
  expect(await shareResult(png, 't', CHROME)).toBe('cancelled');
  expect(saved).toEqual([]);
});

it('a menu that did not open, or takes no files, falls back to the download', async () => {
  set('share', () => Promise.reject(new DOMException('late', 'NotAllowedError')));
  set('canShare', () => true);
  expect(await shareResult(png, 't', CHROME)).toBe('saved');
  set('canShare', () => false);
  expect(await shareResult(png, 't', CHROME)).toBe('saved');
  expect(saved).toEqual([PICTURE_NAME, PICTURE_NAME]);
});

it('the Android app shares text alone and drops downloads: the picture is shown, nothing is claimed', async () => {
  // apps/mobile shell.js defines share() without canShare().
  const share = vi.fn();
  set('share', share);
  expect(await shareResult(png, 't', ANDROID_APP)).toBe('show');
  expect(share).not.toHaveBeenCalled();
  expect(saved).toEqual([]);
});

it('knows where a download works', () => {
  expect([CHROME, MAC_APP, ANDROID_APP, TELEGRAM].map(canDownload)).toEqual([
    true,
    true,
    false,
    false,
  ]);
});
