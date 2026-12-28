// @vitest-environment jsdom
/** З781: the page names the file of the English texts, and only an English player's splash asks for it early. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { englishFile } from './warmFiles.ts';

const html = readFileSync(join(import.meta.dirname, '../index.html'), 'utf8');
const inline = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
const listeners: [string, EventListenerOrEventListenerObject][] = [];

function boot(language: string): void {
  vi.useFakeTimers();
  document.head.innerHTML = '<meta name="en-texts" content="/assets/en-1.js">';
  document.body.innerHTML = /<body>([\s\S]*?)<script>/.exec(html)?.[1] ?? '';
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue([language]);
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation((type, fn, opts) => {
    listeners.push([type, fn]);
    add(type, fn, opts);
  });
  new Function(inline)();
}
afterEach(() => {
  for (const [type, fn] of listeners.splice(0)) {
    window.removeEventListener(type, fn);
    window.removeEventListener(type, fn, true);
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const preloads = (): (string | null)[] =>
  [...document.querySelectorAll('link[rel=modulepreload]')].map((l) => l.getAttribute('href'));

it('finds the lazy chunk of the English texts, and stops the build when it is gone', () => {
  const chunk = (facadeModuleId: string, isEntry = false) => ({
    type: 'chunk',
    fileName: 'assets/x.js',
    facadeModuleId,
    isEntry,
  });
  expect(englishFile({ a: { ...chunk('/c/src/i18n/en.ts'), fileName: 'assets/en-1.js' } })).toBe(
    'assets/en-1.js',
  );
  expect(() => englishFile({ a: chunk('/c/src/main.tsx', true) })).toThrow(/lazy chunk/);
});

it.each([
  ['uk-UA', []],
  ['en-GB', ['/assets/en-1.js']],
])('asks for the English texts early for an English player only (%s)', (language, asked) => {
  boot(language);
  expect(preloads()).toEqual(asked);
});

it('says in English that the game did not start when the texts did not come', () => {
  boot('en-GB');
  window.dispatchEvent(new Event('rl-boot-fail'));
  expect(document.querySelector('.boot-fail')?.textContent).toBe('Something brokeReload');
});

it('leaves a dropped early request to the main script, which asks again', () => {
  boot('en-GB');
  document.querySelector('link[rel=modulepreload]')?.dispatchEvent(new Event('error'));
  expect(document.querySelector('.boot-fail')).toBeNull();
});
