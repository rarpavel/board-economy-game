// @vitest-environment jsdom
// Compat audit r2 N4: the splash in index.html says when the app did not start, instead of spinning for ever.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const html = readFileSync(resolve(import.meta.dirname, '../../index.html'), 'utf8');
const inline = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
const listeners: [
  string,
  EventListenerOrEventListenerObject,
  boolean | AddEventListenerOptions | undefined,
][] = [];

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = /<body>([\s\S]*?)<script>/.exec(html)?.[1] ?? '';
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
    listeners.push([type, fn, opts]);
    add(type, fn, opts);
  });
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['uk-UA']);
  new Function(inline)();
});

afterEach(() => {
  for (const [type, fn, opts] of listeners.splice(0)) window.removeEventListener(type, fn, opts);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const failText = (): string | null => document.querySelector('.boot-fail')?.textContent ?? null;

describe('boot splash', () => {
  it('has the inline script', () => {
    expect(inline).toContain('BOOT_GIVE_UP_MS');
  });

  it('stays in old syntax, so the oldest browsers run it', () => {
    // No arrows, let/const, template strings or trailing commas in calls (Prettier adds those to long calls).
    expect(inline).not.toMatch(/=>|\blet\s|\bconst\s|`|,\s*\)/);
  });

  it('offers a reload when the main script fails to load', () => {
    const s = document.createElement('script');
    document.body.append(s);
    s.dispatchEvent(new Event('error'));
    expect(failText()).toBe('Щось зламалосьПерезавантажити');
    expect(document.querySelector('.boot')?.classList.contains('failed')).toBe(true);
  });

  it('advises another browser when the code cannot even be parsed', () => {
    window.dispatchEvent(new ErrorEvent('error', { error: new SyntaxError('x') }));
    expect(failText()).toContain('Цей браузер застарий');
  });

  it('says so after 20 s without the app, once', () => {
    vi.advanceTimersByTime(19_999);
    expect(failText()).toBeNull();
    vi.advanceTimersByTime(1);
    vi.advanceTimersByTime(20_000);
    expect(document.querySelectorAll('.boot-fail')).toHaveLength(1);
  });

  it('stays quiet once the app replaced the splash', () => {
    const root = document.querySelector('#root');
    if (root !== null) root.innerHTML = '<main>app</main>';
    vi.advanceTimersByTime(20_000);
    window.dispatchEvent(new ErrorEvent('error', { error: new SyntaxError('x') }));
    expect(failText()).toBeNull();
  });
});
