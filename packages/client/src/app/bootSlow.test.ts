// @vitest-environment jsdom
// Compat audit r3 M2 (spec §25 З332): a slow network is not «Щось зламалось»; only a failed script or 90 s are.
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

const box = (): Element | null => document.querySelector('.boot-fail');

describe('boot splash on a slow network', () => {
  it('after 20 s says the game is still loading, with no reload button and the bar still moving', () => {
    vi.advanceTimersByTime(20_000);
    expect(box()?.textContent).toBe('Повільна мережа: гра ще завантажується');
    expect(box()?.querySelector('button')).toBeNull();
    expect(document.querySelector('.boot')?.classList.contains('failed')).toBe(false);
  });

  it('offers the reload only after 90 s, in the same box', () => {
    vi.advanceTimersByTime(89_999);
    expect(box()?.querySelector('button')).toBeNull();
    vi.advanceTimersByTime(1);
    expect(box()?.textContent).toBe('Щось зламалосьПерезавантажити');
    expect(document.querySelectorAll('.boot-fail')).toHaveLength(1);
  });

  it('a script that fails meanwhile turns the note into the failure at once', () => {
    vi.advanceTimersByTime(20_000);
    const s = document.createElement('script');
    s.src = 'https://game.example/assets/a.js';
    document.body.append(s);
    s.dispatchEvent(new Event('error'));
    expect(box()?.textContent).toBe('Щось зламалосьПерезавантажити');
    expect(document.querySelectorAll('.boot-fail')).toHaveLength(1);
  });

  it('the reload asks again only for the scripts that failed', () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response('')));
    vi.stubGlobal('fetch', fetchSpy);
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ reload } as unknown as Location);
    const ok = document.createElement('script');
    ok.src = 'https://game.example/assets/ok.js';
    const bad = document.createElement('script');
    bad.src = 'https://game.example/assets/bad.js';
    document.body.append(ok, bad);
    bad.dispatchEvent(new Event('error'));
    box()?.querySelector('button')?.dispatchEvent(new MouseEvent('click'));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('https://game.example/assets/bad.js', {
      cache: 'reload',
    });
    vi.unstubAllGlobals();
  });

  it('a SyntaxError in a file asks for that file again on reload', () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response('')));
    vi.stubGlobal('fetch', fetchSpy);
    vi.spyOn(window, 'location', 'get').mockReturnValue({ reload: vi.fn() } as unknown as Location);
    window.dispatchEvent(
      new ErrorEvent('error', {
        error: new SyntaxError('Unexpected end of input'),
        filename: 'https://game.example/assets/cut.js',
      }),
    );
    box()?.querySelector('button')?.dispatchEvent(new MouseEvent('click'));
    expect(fetchSpy).toHaveBeenCalledWith('https://game.example/assets/cut.js', {
      cache: 'reload',
    });
    vi.unstubAllGlobals();
  });

  it('a failed stylesheet is not a failure of the game', () => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = 'https://game.example/fonts.css';
    document.head.append(l);
    l.dispatchEvent(new Event('error'));
    expect(box()).toBeNull();
  });
});
