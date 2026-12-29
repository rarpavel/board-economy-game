/**
 * The browser game in Safari on a virtual iPhone (issues 8 and 11, .github/workflows/phones-iphone.yml): a friend's
 * link, a whole match, the screen lock the game holds, away and back. Against stand.ts, never the live site.
 *
 *   node e2e-phone/iphone.ts <udid of a booted simulator>
 *
 * Safari is driven by Apple's own safaridriver over the plain WebDriver protocol, so nothing is installed for it. A
 * simulator never goes dark and web push does not work in it, so neither is shown here: only that Safari gave the game
 * the lock that keeps a screen on. The friend is a desktop browser on this machine.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { expect } from '@playwright/test';
import { SITE } from './addresses.ts';
import { membersOf, move, newFriend, openRoom } from './friend.ts';

const udid = process.argv[2] ?? '';
if (udid === '') throw new Error('which simulator?');
const DRIVER = 'http://localhost:4444';
const SHOTS = 'test-results/iphone';
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';
mkdirSync(SHOTS, { recursive: true });

const simctl = (...args: string[]): string =>
  execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8' });
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const shot = (name: string): void => {
  simctl('io', udid, 'screenshot', `${SHOTS}/${name}.png`);
};
function check(ok: boolean, what: string): void {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`ok: ${what}`);
}

async function wd(method: string, path: string, body?: unknown): Promise<unknown> {
  const res = await fetch(`${DRIVER}${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(240_000),
  });
  const { value } = (await res.json()) as { value: unknown };
  if (!res.ok) throw new Error(`${method} ${path}: ${JSON.stringify(value).slice(0, 500)}`);
  return value;
}

const driver = spawn('safaridriver', ['-p', '4444'], { stdio: 'inherit' });
let session = '';
async function startSafari(): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      const made = (await wd('POST', '/session', {
        capabilities: {
          alwaysMatch: {
            browserName: 'safari',
            platformName: 'iOS',
            'safari:useSimulator': true,
            'safari:deviceUDID': udid,
          },
        },
      })) as { sessionId: string };
      session = `/session/${made.sessionId}`;
      return;
    } catch (e) {
      if (i === 4) throw e;
      console.log(`safaridriver: ${String(e)}`);
      await sleep(5_000);
    }
  }
}

/** A script in the page of the phone. */
const run = <T>(script: string, ...args: unknown[]): Promise<T> =>
  wd('POST', `${session}/execute/sync`, { script, args }) as Promise<T>;

async function until<T>(script: string, what: string, ms = 45_000): Promise<T> {
  const from = Date.now();
  for (;;) {
    const value = await run<T>(script).catch(() => null);
    if (value) return value;
    if (Date.now() - from > ms) throw new Error(`FAILED: ${what} (${ms / 1000} s)`);
    await sleep(500);
  }
}

const byId = (id: string): string => `document.querySelector('[data-testid="${id}"]')`;
const button = (name: string): string =>
  `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '${name}' && b.offsetParent)`;

type Element = Readonly<Record<string, string>>;
/** The ways to press, the closest to a finger first; Safari's driver does not make every one work in a simulator. */
const WAYS: Readonly<Record<string, (el: Element) => Promise<unknown>>> = {
  'a touch of the driver': (el) =>
    wd('POST', `${session}/actions`, {
      actions: [
        {
          type: 'pointer',
          id: 'finger',
          parameters: { pointerType: 'touch' },
          actions: [
            { type: 'pointerMove', duration: 0, origin: el, x: 0, y: 0 },
            { type: 'pointerDown', button: 0 },
            { type: 'pause', duration: 80 },
            { type: 'pointerUp', button: 0 },
          ],
        },
      ],
    }),
  'a click of the driver': (el) => wd('POST', `${session}/element/${el[ELEMENT] ?? ''}/click`, {}),
  'a click made in the page': (el) => run('arguments[0].click()', el),
};
let way = '';
const press = (el: Element): Promise<unknown> | undefined => WAYS[way]?.(el);

/** Presses what the script finds until `then` holds; the first press of the run also finds out which way works. */
async function touch(script: string, then: string, what: string): Promise<void> {
  for (const name of way === '' ? Object.keys(WAYS) : [way, way]) {
    const el = await until<Element>(`return ${script}`, what);
    await WAYS[name]?.(el).catch((e: unknown) => console.log(`${name}: ${String(e)}`));
    if (await until<boolean>(`return !!(${then})`, what, 8_000).catch(() => false)) {
      if (way === '') console.log(`the buttons are pressed by ${name}`);
      way = name;
      return;
    }
    shot(`no-answer-to-${name.replaceAll(' ', '-')}`);
  }
  throw new Error(`FAILED: ${what}`);
}

const choose = (id: string, value: string): Promise<unknown> =>
  run(
    `const s = ${byId(id)};
     Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, arguments[0]);
     s.dispatchEvent(new Event('change', { bubbles: true }));`,
    value,
  );

/** The same order of moves as friend.ts `move`. */
const NEXT_MOVE = `
  const seen = (e) => e && e.getClientRects().length > 0 && !e.disabled && e.getAttribute('aria-disabled') !== 'true';
  const first = (sel, name) => [...document.querySelectorAll(sel)]
    .find((e) => seen(e) && (!name || name.test((e.getAttribute('aria-label') || e.textContent).trim())));
  return first('.role-card') || first('[data-testid=auction] button', /^Пас$/) ||
    first('[data-testid=choice-card] button') || first('[data-testid=debt] button', /^Сплатити$/) ||
    first('button', /^Кинути на дубль$/) || first('button', /^Купити за /) || first('button', /^Кинути( ще)?$/) ||
    first('button', /^Завершити хід$/) || null;`;

async function moveOnPhone(): Promise<void> {
  const el = await run<Element | null>(NEXT_MOVE);
  // The board may have moved on between the look and the touch.
  if (el) await press(el)?.catch(() => undefined);
}

const SEAT = `return JSON.parse(sessionStorage.getItem('rollisle.seat') || '{}').matchId || null`;

/** Counts the screen locks the page holds; put in before the match asks for the first one. */
const WATCH_LOCK = `
  window.__locks = { held: 0, asked: 0, refused: [] };
  if (!navigator.wakeLock) return false;
  const ask = navigator.wakeLock.request.bind(navigator.wakeLock);
  navigator.wakeLock.request = async (type) => {
    __locks.asked += 1;
    try {
      const lock = await ask(type);
      __locks.held += 1;
      lock.addEventListener('release', () => { __locks.held -= 1; });
      return lock;
    } catch (e) { __locks.refused.push(String(e)); throw e; }
  };
  return true;`;
const locks = (): Promise<{ held: number; asked: number; refused: string[] }> =>
  run('return window.__locks');

const friend = await newFriend('friend');
try {
  const code = await openRoom(friend.page, 15);
  await startSafari();
  await wd('POST', `${session}/url`, { url: `${SITE}/r/${code}` });
  await touch(button('Українська'), byId('birth-month'), 'the age step');
  await choose('birth-month', '3');
  await choose('birth-year', '2000');
  await touch(button('Далі'), byId('nick'), 'the name step');
  await touch(button('Далі'), `!${byId('nick')}`, 'the way out of the first steps');
  await until(`return ${byId('room-code')}?.textContent.trim() === '${code}'`, 'the room');
  await expect(membersOf(friend.page)).toHaveCount(2);
  console.log("ok: the friend's link leads a new player into the room");
  console.log(await run('return navigator.userAgent'));
  shot('room-by-link');
  check(await run<boolean>(WATCH_LOCK), 'Safari has the screen lock');

  await friend.page.getByRole('button', { name: 'Старт' }).click();
  for (let i = 0; i < 60 && !/^\d+$/.test(await seatNumber()); i++) {
    await moveOnPhone();
    await sleep(700);
  }
  const seat = await until<string>(SEAT, 'a seat in the match');
  await sleep(2_000);
  check((await locks()).held === 1, 'the match holds the screen lock');
  shot('match');

  for (const s of [30, 120]) {
    simctl('launch', udid, 'com.apple.Preferences');
    await sleep(3_000);
    shot(`away-${s}s`);
    await sleep(s * 1000);
    simctl('launch', udid, 'com.apple.mobilesafari');
    await sleep(2_000);
    await until(
      `return !!${byId('match')} && !!${byId('board-slot')}?.querySelector('canvas')`,
      'the match',
    );
    check((await run(SEAT)) === seat, `the same match after ${s} s away`);
    await until('return !!window.__locks && __locks.held === 1', 'the screen lock is taken again');
    check(true, 'the screen lock is held again');
    shot(`back-after-${s}s`);
  }

  const started = Date.now();
  let without = 0;
  while (!(await run<boolean>(`return !!${byId('results')}`))) {
    if (Date.now() - started > 35 * 60_000) throw new Error('FAILED: the match does not end');
    await Promise.all([moveOnPhone(), move(friend.page)]);
    if ((await locks()).held !== 1 && !(await run<boolean>(`return !!${byId('results')}`)))
      without += 1;
    await sleep(300);
  }
  check(
    without === 0,
    `the lock was held for the ${Math.round((Date.now() - started) / 60_000)} min`,
  );
  await until(
    `return document.querySelectorAll('[data-testid=result-row]').length === 2`,
    'results',
  );
  shot('results');
  await until('return __locks.held === 0', 'the results let the screen go dark');
  console.log(`locks: ${JSON.stringify(await locks())}`);
  console.log('PASSED');
} catch (e) {
  shot('failed');
  await friend.page.screenshot({ path: `${SHOTS}/friend-failed.png` });
  if (session !== '') console.log(await run('return document.body.innerText').catch(String));
  throw e;
} finally {
  if (session !== '') await wd('DELETE', session).catch(() => undefined);
  driver.kill();
  await friend.close();
}
process.exit(0);

async function seatNumber(): Promise<string> {
  return (await run<string | null>(`return ${byId('match')}?.dataset.seat ?? null`)) ?? '';
}
