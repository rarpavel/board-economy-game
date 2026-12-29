/**
 * The browser game in Safari on a virtual iPhone (issues 8 and 11, .github/workflows/phones-iphone.yml): a friend's
 * link and a whole match. Against stand.ts, never the live site.
 *
 *   node e2e-phone/iphone.ts <udid of a booted simulator>
 *
 * Safari is driven by Apple's own safaridriver over the plain WebDriver protocol, so nothing is installed for it. A
 * simulator never goes dark and web push does not work in it, so neither is shown here; nor is coming
 * back to the match, because Safari ends a driven session once another app is opened. The friend is a desktop browser
 * on this machine.
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { request } from 'node:http';
import { expect } from '@playwright/test';
import { SITE } from './addresses.ts';
import { membersOf, move, newFriend, openRoom } from './friend.ts';

const udid = process.argv[2] ?? '';
if (udid === '') throw new Error('which simulator?');
const DRIVER = 'http://localhost:4444';
const SHOTS = 'test-results/iphone';
mkdirSync(SHOTS, { recursive: true });

const simctl = (...args: string[]): string =>
  execFileSync('xcrun', ['simctl', ...args], { encoding: 'utf8' });
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const shot = (name: string): void => {
  simctl('io', udid, 'screenshot', `${SHOTS}/${name}.png`);
};

/**
 * One request to the driver. Each has its own connection: a screenshot can hold this program for minutes on a busy Mac,
 * and the driver meanwhile closes a connection kept open.
 */
async function wd(method: string, path: string, body?: unknown): Promise<unknown> {
  const { status, text } = await new Promise<{ status: number; text: string }>((done, fail) => {
    const req = request(
      `${DRIVER}${path}`,
      { method, agent: false, signal: AbortSignal.timeout(240_000) },
      (res) => {
        let got = '';
        res.setEncoding('utf8');
        res.on('data', (part: string) => (got += part));
        res.on('end', () => done({ status: res.statusCode ?? 0, text: got }));
        res.on('error', fail);
      },
    );
    req.on('error', fail);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const { value } = JSON.parse(text) as { value: unknown };
  if (status !== 200) throw new Error(`${method} ${path}: ${JSON.stringify(value).slice(0, 500)}`);
  return value;
}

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

/**
 * Presses what the script finds and waits for `then`. The click is made in the page: the touches of Safari's driver do
 * not reach a page in the simulator (tried 29.12.2026). So Safari sees no tap here, and gives no screen lock (З501).
 */
async function touch(script: string, then: string, what: string): Promise<void> {
  await until(`const el = ${script}; if (!el) return false; el.click(); return true`, what);
  await until(`return !!(${then})`, what);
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
  const next = first('.role-card') || first('[data-testid=auction] button', /^Пас$/) ||
    first('[data-testid=choice-card] button') || first('[data-testid=debt] button', /^Сплатити$/) ||
    first('button', /^Кинути на дубль$/) || first('button', /^Купити за /) || first('button', /^Кинути( ще)?$/) ||
    first('button', /^Завершити хід$/);
  if (next) next.click();`;

const moveOnPhone = (): Promise<unknown> => run(NEXT_MOVE);

const friend = await newFriend('friend');
const driver = spawn('safaridriver', ['-p', '4444'], { stdio: 'inherit' });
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

  await friend.page.getByRole('button', { name: 'Старт' }).click();
  for (let i = 0; i < 60 && !/^\d+$/.test(await seatNumber()); i++) {
    await moveOnPhone();
    await sleep(700);
  }
  await until(
    `return !!${byId('match')} && !!${byId('board-slot')}?.querySelector('canvas')`,
    'the match with its board',
  );
  shot('match');

  const started = Date.now();
  while (!(await run<boolean>(`return !!${byId('results')}`))) {
    if (Date.now() - started > 35 * 60_000) throw new Error('FAILED: the match does not end');
    await Promise.all([moveOnPhone(), move(friend.page)]);
    await sleep(300);
  }
  await until(
    `return document.querySelectorAll('[data-testid=result-row]').length === 2`,
    'results',
  );
  shot('results');
  console.log(
    `ok: the match was played to the end in ${Math.round((Date.now() - started) / 60_000)} min`,
  );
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
