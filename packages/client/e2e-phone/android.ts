/**
 * The browser game on a virtual Android phone (issues 8 and 11, .github/workflows/phones.yml): what the tests in a
 * desktop browser cannot show, because it happens in the phone itself. Against stand.ts, never the live site.
 *
 *   node e2e-phone/android.ts push      notices from the server: the page in the background, the browser closed, a
 *                                       rematch, «Твій хід»; a touch on each opens the right place
 *   node e2e-phone/android.ts install   «Додати Rollisle на екран», the icon, a notice in the installed game
 *   node e2e-phone/android.ts match     a friend's link, a whole match, the screen stays on, away and back
 *
 * The friend is a desktop browser on this machine.
 */
import { expect, type Page } from '@playwright/test';
import { API, SITE } from './addresses.ts';
import {
  befriend,
  firstSteps,
  inviteFriend,
  membersOf,
  move,
  newFriend,
  openRoom,
  toHub,
  tokenOf,
  type Friend,
} from './friend.ts';
import {
  adb,
  awake,
  check,
  CHROME,
  home,
  inFront,
  keepEvidence,
  labels,
  notices,
  openLink,
  openShade,
  preparePhone,
  screenOn,
  settle,
  sh,
  shot,
  touch,
  until,
  withPage,
} from './phone.ts';

const NOTICE_WAIT_MS = 60_000;

const hubOf = (page: Page) => page.getByTestId('hub-play');
/** Chrome from its icon, on the page where it was left. */
const openBrowser = (): void => {
  sh(`monkey -p ${CHROME} -c android.intent.category.LAUNCHER 1 2>&1`);
};
const seatOf = (page: Page): Promise<string | undefined> =>
  page.evaluate(
    () =>
      (JSON.parse(sessionStorage.getItem('rollisle.seat') ?? '{}') as { matchId?: string }).matchId,
  );

async function newPlayerOnPhone(): Promise<string> {
  openLink(SITE);
  return withPage(async (page) => {
    await firstSteps(page);
    await hubOf(page).or(page.getByTestId('onb-fork')).first().waitFor();
    if (!(await hubOf(page).isVisible())) await toHub(page);
    const agent = await page.evaluate(() => navigator.userAgent);
    console.log(agent);
    return tokenOf(page);
  });
}

/** Settings → «Увімкнути сповіщення», then the browser's question and the phone's own. */
async function turnNoticesOn(): Promise<void> {
  await withPage(async (page) => {
    await page.getByTestId('open-settings').click();
    await page.getByTestId('push-enable').scrollIntoViewIfNeeded();
    await page.getByTestId('push-enable').click();
  });
  await settle(3_000);
  shot('asked');
  // The browser asks for the site, and Android for the browser when it was never allowed to show notices.
  for (let i = 0; i < 3; i++) {
    if (!(await touch(/^(Allow|Continue)$/i, i === 0 ? 20_000 : 6_000))) break;
    await settle(2_000);
    shot('answered');
  }
  await withPage((page) =>
    expect(page.getByTestId('push-friends')).toBeChecked({ timeout: 45_000 }),
  );
  console.log('ok: the browser is subscribed and the server knows it');
  shot('notices-on');
}

async function noticeComes(text: string): Promise<void> {
  await until(() => notices().includes(text), `the phone shows «${text}»`, NOTICE_WAIT_MS);
  await openShade();
  shot('notice');
}

/** The friend opens a room and calls the player; the touch on the notice must seat them both. */
async function calledAndCame(friend: Friend, pkg: RegExp): Promise<void> {
  await toHub(friend.page);
  const code = await openRoom(friend.page);
  await inviteFriend(friend.page);
  await noticeComes('кличе грати');
  check(await touch(/кличе грати/), 'the notice can be touched');
  await until(() => pkg.test(inFront()), 'the touch opens the game');
  await withPage((page) =>
    expect(page.getByTestId('room-code')).toHaveText(code, { timeout: 45_000 }),
  );
  await expect(membersOf(friend.page)).toHaveCount(2);
  console.log(`ok: the friend's room ${code} is open, both are in it`);
  shot('in-the-room');
  await until(() => !notices().includes('кличе грати'), 'the notice is gone after the touch');
}

async function push(friend: Friend): Promise<void> {
  const me = await newPlayerOnPhone();
  await befriend(await tokenOf(friend.page), me);
  await turnNoticesOn();

  await withPage(toHub);
  await home();
  await settle(5_000);
  console.log('--- the browser is in the background');
  await calledAndCame(friend, /chrome/);

  console.log('--- «Твій хід» while the phone shows something else');
  await friend.page.getByRole('button', { name: 'Старт' }).click();
  await withPage(async (page) => {
    await move(page);
    await expect(page.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/, {
      timeout: 45_000,
    });
  });
  await home();
  const playing = Date.now();
  while (!notices().includes('Твій хід') && Date.now() - playing < 180_000) {
    await move(friend.page);
    await settle(700);
  }
  await noticeComes('Твій хід');
  check(await touch(/^Твій хід/), 'the notice can be touched');
  await until(() => /chrome/.test(inFront()), 'the touch opens the browser');
  await withPage((page) => expect(page.getByTestId('match')).toBeAttached());
  await until(() => !notices().includes('Твій хід'), 'the notice is gone once the match is seen');
  shot('back-in-the-match');
  await friend.page.getByTestId('menu-open').click();
  await friend.page.getByRole('button', { name: 'Здатися', exact: true }).click();
  await friend.page.getByTestId('match-confirm-confirm').click();
  await withPage(async (page) => {
    await expect(page.getByTestId('results')).toBeVisible({ timeout: 60_000 });
    await toHub(page);
  });

  console.log('--- the browser is closed');
  await home();
  await until(() => {
    sh(`am kill ${CHROME}`);
    return sh(`pidof ${CHROME} || true`).trim() === '';
  }, 'Android has closed the browser');
  await calledAndCame(friend, /chrome/);
  await withPage(toHub);

  console.log('--- a rematch');
  await toHub(friend.page);
  await openRoom(friend.page);
  await friend.page.getByRole('button', { name: 'Старт' }).click();
  await move(friend.page);
  await expect(friend.page.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/, {
    timeout: 30_000,
  });
  const matchId = await seatOf(friend.page);
  await settle(3_000);
  await friend.page.getByTestId('menu-open').click();
  await friend.page.getByRole('button', { name: 'Здатися', exact: true }).click();
  await friend.page.getByTestId('match-confirm-confirm').click();
  await expect(friend.page.getByTestId('results')).toBeVisible({ timeout: 30_000 });
  const res = await fetch(`${API}/api/invites`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await tokenOf(friend.page)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ kind: 'rematch', roomId: matchId }),
  });
  check(res.ok, `the friend has a link to the rematch (${res.status})`);
  openLink(`${SITE}${((await res.json()) as { path: string }).path}`);
  await withPage((page) => expect(page.getByTestId('rematch-wait')).toBeVisible());
  await home();
  await settle(5_000);
  await friend.page.getByTestId('rematch').click();
  await noticeComes('кличе в реванш');
  check(await touch(/кличе в реванш/), 'the notice can be touched');
  await until(() => /chrome/.test(inFront()), 'the touch opens the browser');
  await withPage((page) => expect(page.getByTestId('match')).toBeAttached({ timeout: 45_000 }));
  shot('in-the-rematch');
}

/** The browser's own dialog after the game asked for it; then the icon on the phone and the game behind it. */
async function installFrom(button: string): Promise<string> {
  await withPage(async (page) => {
    await page.getByTestId(button).scrollIntoViewIfNeeded();
    await page.getByTestId(button).click();
  });
  await settle(2_000);
  shot('install-dialog');
  // Once per phone the browser first asks about its own notices, in front of the install dialog.
  if (await touch(/^No thanks$/, 4_000)) {
    await settle(2_000);
    shot('install-dialog');
  }
  check(await touch(/^(Install|Add)$/), 'the browser asks to install the game');
  const webapk = (): string =>
    /package:(org\.chromium\.webapk\S+)/.exec(sh('pm list packages'))?.[1] ?? '';
  await settle(5_000);
  shot('installing');
  // Without Google's signing service the browser puts a plain shortcut there, and Android asks about it.
  if (webapk() === '' && (await touch(/^(Add to home screen|Add automatically|Add)$/i, 15_000)))
    console.log('note: the phone asks to add a shortcut');
  const from = Date.now();
  while (webapk() === '' && Date.now() - from < 90_000) await settle(2_000);
  console.log(
    webapk() === ''
      ? 'note: a shortcut of the browser, not an app of its own'
      : `ok: installed as an app, ${webapk()}`,
  );
  return webapk();
}

async function openFromIcon(webapk: string): Promise<void> {
  await home();
  if (!labels().includes('Rollisle')) sh('input swipe 540 1900 540 500 300');
  await settle(3_000);
  shot('icon');
  check(await touch(/^Rollisle$/), 'the icon of the game is on the phone');
  await settle(8_000);
  shot('from-the-icon');
  await withPage(async (page) => {
    await page.getByTestId('hub-play').waitFor();
    check(
      await page.evaluate(() => matchMedia('(display-mode: standalone)').matches),
      'the game opens without the address bar',
    );
    check((await page.getByTestId('onboarding').count()) === 0, 'the same player is in it');
  });
  console.log(`in front: ${inFront()} (installed: ${webapk || 'shortcut'})`);
}

async function install(friend: Friend): Promise<void> {
  const me = await newPlayerOnPhone();
  await befriend(await tokenOf(friend.page), me);
  await withPage((page) => page.getByTestId('open-settings').click());
  const webapk = await installFrom('install-setting');
  await openFromIcon(webapk);
  await turnNoticesOn();
  await home();
  await settle(5_000);
  await calledAndCame(friend, /webapk|chrome/);
  check(
    await withPage((page) => page.evaluate(() => matchMedia('(display-mode: standalone)').matches)),
    'the notice opens the installed game, not a browser tab',
  );
}

async function match(friend: Friend): Promise<void> {
  const code = await openRoom(friend.page, 15);
  openLink(`${SITE}/r/${code}`);
  await withPage(async (page) => {
    await firstSteps(page);
    await expect(page.getByTestId('room-code')).toHaveText(code, { timeout: 45_000 });
  });
  await expect(membersOf(friend.page)).toHaveCount(2);
  console.log("ok: the friend's link leads a new player into the room");
  // Chrome's own question about its notices, once per phone; it would cover every picture.
  await touch(/^No thanks$/, 5_000);
  shot('room-by-link');

  // First that this phone does go dark by itself, or the check in the match would prove nothing.
  sh('settings put system screen_off_timeout 15000');
  await home();
  await until(() => !screenOn(), 'on the home screen the phone goes dark by itself', 60_000);
  awake();
  sh('settings put system screen_off_timeout 600000');
  openBrowser();
  await settle(3_000);
  await withPage((page) => expect(page.getByTestId('room-code')).toHaveText(code));

  await friend.page.getByRole('button', { name: 'Старт' }).click();
  const seat = await withPage(async (page) => {
    await move(page);
    await expect(page.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/, {
      timeout: 45_000,
    });
    return seatOf(page);
  });
  awake();
  sh('settings put system screen_off_timeout 15000');
  let pid = sh(`pidof ${CHROME}`).trim();
  shot('match');

  const away = async (ms: number): Promise<void> => {
    // Its own timeout would darken the home screen; that is not what this step is about.
    sh('settings put system screen_off_timeout 600000');
    await home();
    await settle(ms);
    openBrowser();
    await until(() => /chrome/.test(inFront()), `the browser is back after ${ms / 1000} s`);
    await withPage(async (page) => {
      const back = page.getByRole('button', { name: 'Повернутися в партію' });
      await expect(page.getByTestId('match').or(back).first()).toBeAttached({ timeout: 45_000 });
      if (await back.isVisible()) {
        const now = sh(`pidof ${CHROME}`).trim();
        check(now !== pid, 'the hub only when Android had closed the browser meanwhile');
        pid = now;
        await back.click();
      }
      await expect(page.getByTestId('match')).toBeAttached({ timeout: 45_000 });
      await expect(page.getByTestId('board-slot').locator('canvas')).toBeVisible();
      check((await seatOf(page)) === seat, `the same match after ${ms / 1000} s away`);
    });
    shot(`back-after-${ms / 1000}s`);
    sh('settings put system screen_off_timeout 15000');
  };
  await away(30_000);
  await away(120_000);

  // The moves on the phone are made in the page, not on the glass, so nothing but the game keeps the screen on.
  const started = Date.now();
  let dark = 0;
  let last = 0;
  for (;;) {
    const over = await withPage(async (page) => {
      const until = Date.now() + 60_000;
      while (Date.now() < until) {
        if (await page.getByTestId('results').isVisible()) return true;
        await Promise.all([move(page), move(friend.page)]);
        if (Date.now() - last > 10_000) {
          last = Date.now();
          if (!screenOn()) dark += 1;
        }
        await settle(250);
      }
      return false;
    });
    if (over) break;
    if (Date.now() - started > 35 * 60_000) throw new Error('FAILED: the match does not end');
  }
  check(dark === 0, `the screen stayed on for ${Math.round((Date.now() - started) / 60_000)} min`);
  shot('results');
  check(sh(`pidof ${CHROME}`).trim() === pid, 'the browser lived through the whole match');
  check(!sh('logcat -b crash -d').includes(CHROME), 'nothing crashed');
  await withPage((page) => expect(page.getByTestId('result-row')).toHaveCount(2));
  await until(() => !screenOn(), 'on the results the phone may go dark again', 90_000);
  awake();
  sh('settings put system screen_off_timeout 600000');

  await withPage(async (page) => {
    await toHub(page);
    // One question at a time: the hub asks about statistics first.
    await page.getByRole('button', { name: 'Не зараз' }).click();
    await expect(page.getByTestId('install-card')).toBeVisible({ timeout: 30_000 });
  });
  console.log('ok: after the first match the hub offers to install the game');
  shot('install-card');
  await openFromIcon(await installFrom('install-add'));
}

const scenarios = { push, install, match };
const name = process.argv[2] ?? '';
if (!(name in scenarios)) throw new Error(`which one: ${Object.keys(scenarios).join(', ')}?`);

console.log(
  `Android ${sh('getprop ro.build.version.release').trim()}, ${/versionName=(\S+)/.exec(sh(`dumpsys package ${CHROME}`))?.[0] ?? ''}`,
);
adb('logcat', '-c');
preparePhone();
const friend = await newFriend('friend');
try {
  await scenarios[name as keyof typeof scenarios](friend);
  console.log(`PASSED: ${name}`);
} catch (e) {
  shot('failed');
  console.log(`on the screen: ${labels().join(' | ')}`);
  await friend.page.screenshot({ path: 'test-results/phone/friend-failed.png' });
  throw e;
} finally {
  keepEvidence();
  await friend.close();
}
process.exit(0);
