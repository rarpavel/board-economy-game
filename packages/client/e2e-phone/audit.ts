/**
 * On this branch only, not for main. A walk over the game on a virtual Android phone with pictures and the text of every
 * screen: in Chrome (`chrome`) and in the app shell built against this machine (`app`). A step that fails is written
 * down and the walk goes on. Touches are made on the glass (`adb shell input tap`) where the step is about the phone.
 *
 *   node e2e-phone/audit.ts chrome|app
 */
import { _android, type Locator, type Page } from '@playwright/test';
import { API, SITE } from './addresses.ts';
import {
  befriend,
  inviteFriend,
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
  CHROME,
  inFront,
  keep,
  keepEvidence,
  labels,
  notices,
  openLink,
  openShade,
  preparePhone,
  settle,
  sh,
  shot,
  touch,
  withPage,
} from './phone.ts';

const APP = 'com.ralevio.rollisle';
const APP_MAIN = `${APP}/.MainActivity`;
const mode = process.argv[2] ?? '';
const only = (process.argv[3] ?? '').split(',').filter((s) => s !== '');

type With = <T>(step: (page: Page) => Promise<T>) => Promise<T>;

/** The page of the app shell; attached to for one step, as in Chrome. */
async function withApp<T>(step: (page: Page) => Promise<T>): Promise<T> {
  const [device] = await _android.devices();
  if (device === undefined) throw new Error('no phone');
  try {
    device.setDefaultTimeout(60_000);
    const view = await device.webView({ pkg: APP });
    const page = await view.page();
    page.setDefaultTimeout(30_000);
    return await step(page);
  } finally {
    await device.close();
  }
}
const on: With = mode === 'app' ? withApp : (step) => withPage(step);

const log = (line: string): void => console.log(line);
let failed = 0;
async function step(name: string, run: () => Promise<void>): Promise<void> {
  if (only.length > 0 && !only.some((o) => name.startsWith(o))) return;
  log(`\n=== ${name}`);
  const from = Date.now();
  try {
    await run();
    log(`--- done: ${name} (${Math.round((Date.now() - from) / 1000)} s)`);
  } catch (e) {
    failed += 1;
    log(`--- STOPPED: ${name}: ${String(e).slice(0, 700)}`);
    try {
      shot(`stopped-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 30)}`);
      log(`on the screen: ${labels().join(' | ').slice(0, 900)}`);
    } catch {
      /* the phone itself does not answer */
    }
  }
}

interface Node {
  readonly label: string;
  readonly cls: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}
function tree(): Node[] {
  let xml: string;
  try {
    xml = adb('exec-out', 'uiautomator dump /dev/tty 2>/dev/null').toString();
  } catch {
    return [];
  }
  return [...xml.matchAll(/<node [^>]*>/g)].map(([tag]) => {
    const attr = (name: string): string => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(attr('bounds'))?.slice(1).map(Number) ?? [];
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = b;
    return { label: attr('text') || attr('content-desc'), cls: attr('class'), x1, y1, x2, y2 };
  });
}

/** Where the page lies on the glass. */
let cal: { x: number; y: number; scale: number } | null = null;
async function calibrate(page: Page): Promise<void> {
  const views = tree()
    .filter((n) => n.cls === 'android.webkit.WebView' && n.x2 > n.x1 && n.y2 > n.y1)
    .sort((a, b) => (b.x2 - b.x1) * (b.y2 - b.y1) - (a.x2 - a.x1) * (a.y2 - a.y1));
  const view = views[0];
  if (view === undefined) {
    log('note: the system tree shows no web view now; the last place of the page is kept');
    return;
  }
  const width = await page.evaluate(() => window.innerWidth);
  const next = { x: view.x1, y: view.y1, scale: (view.x2 - view.x1) / width };
  if (cal === null || cal.y !== next.y || cal.scale !== next.scale)
    log(
      `the page lies at ${next.x},${next.y} (${view.x2},${view.y2}), ${next.scale.toFixed(3)} px per css px`,
    );
  cal = next;
}

async function place(page: Page, target: Locator, fx = 0.5): Promise<{ x: number; y: number }> {
  const el = target.first();
  await el.scrollIntoViewIfNeeded({ timeout: 15_000 });
  await settle(350);
  const box = await el.boundingBox();
  if (box === null) throw new Error('nothing to touch');
  const vv = await page.evaluate(() => ({
    top: window.visualViewport?.offsetTop ?? 0,
    left: window.visualViewport?.offsetLeft ?? 0,
  }));
  await calibrate(page);
  if (cal === null) throw new Error('the place of the page on the glass is not known');
  return {
    x: Math.round(cal.x + (box.x + box.width * fx - vv.left) * cal.scale),
    y: Math.round(cal.y + (box.y + box.height / 2 - vv.top) * cal.scale),
  };
}

/** A touch on the glass. */
async function tap(page: Page, target: Locator, what: string, fx = 0.5): Promise<void> {
  const at = await place(page, target, fx);
  sh(`input tap ${at.x} ${at.y}`);
  log(`touched «${what}» at ${at.x},${at.y}`);
}

/** A touch on the glass that must change something; when it does not, that is written down and the page is pressed. */
async function tapThen(
  page: Page,
  target: Locator,
  what: string,
  then: () => Promise<boolean>,
  ms = 6_000,
): Promise<boolean> {
  await tap(page, target, what);
  const from = Date.now();
  while (Date.now() - from < ms) {
    if (await then().catch(() => false)) return true;
    await settle(300);
  }
  log(`MISSED: the touch on «${what}» changed nothing in ${ms / 1000} s; pressed in the page`);
  shot(`missed-${what.replace(/[^a-zа-яіїє0-9]+/gi, '-').slice(0, 24)}`);
  await target
    .first()
    .click({ timeout: 5_000 })
    .catch((e: unknown) => log(`the page press failed too: ${String(e).slice(0, 200)}`));
  await settle(1_000);
  return false;
}

const seen = (l: Locator): Promise<boolean> =>
  l
    .first()
    .isVisible()
    .catch(() => false);
const button = (page: Page, name: string | RegExp): Locator =>
  page.getByRole('button', { name, exact: typeof name === 'string' });

/** The screen as text and as a picture, with what the page knows about its edges. */
async function look(page: Page, tag: string): Promise<string> {
  const info = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
    const cs = getComputedStyle(probe);
    const insets = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' ');
    probe.remove();
    const vv = window.visualViewport;
    return {
      url: location.pathname + location.search,
      text: document.body.innerText.replace(/\s*\n+\s*/g, ' | ').slice(0, 1300),
      theme: document.documentElement.dataset['theme'] ?? '',
      bodyBg: getComputedStyle(document.body).backgroundColor,
      htmlBg: getComputedStyle(document.documentElement).backgroundColor,
      themeColor: [...document.querySelectorAll('meta[name=theme-color]')]
        .map((m) => `${m.getAttribute('content') ?? ''}${m.getAttribute('media') ?? ''}`)
        .join(','),
      insets,
      inner: `${window.innerWidth}x${window.innerHeight}`,
      vv:
        vv === null
          ? ''
          : `${Math.round(vv.width)}x${Math.round(vv.height)}+${Math.round(vv.offsetTop)}`,
      online: navigator.onLine,
      standalone: window.matchMedia('(display-mode: standalone)').matches,
      scroll: `${Math.round(window.scrollY)}/${document.documentElement.scrollHeight}`,
    };
  });
  shot(tag);
  log(`[${tag}] ${JSON.stringify(info)}`);
  return info.text;
}
const lookSystem = (tag: string): void => {
  shot(tag);
  log(`[${tag}] in front: ${inFront()}; system: ${labels().join(' | ').slice(0, 700)}`);
};

/** An option of the phone's own list (a `select` of the page). */
async function pick(page: Page, testId: string, option: RegExp): Promise<void> {
  await tap(page, page.getByTestId(testId), testId);
  await settle(1_500);
  shot(`list-${testId}`);
  for (let i = 0; i < 25; i++) {
    if (await touch(option, 1_200)) {
      await settle(800);
      log(`«${testId}» is now ${await page.getByTestId(testId).inputValue()}`);
      return;
    }
    sh('input swipe 540 1500 540 1000 300');
    await settle(500);
  }
  throw new Error(`no ${String(option)} in the list of ${testId}`);
}

const keyboardShown = (): boolean => /mInputShown=true/.test(sh('dumpsys input_method'));

/** A touch on a field; is the field, and the button that goes on, above the keyboard? */
async function keyboard(
  page: Page,
  field: Locator,
  next: Locator | null,
  tag: string,
): Promise<void> {
  await tap(page, field, tag);
  await settle(2_500);
  const shown = keyboardShown();
  const vv = await page.evaluate(() => ({
    top: window.visualViewport?.offsetTop ?? 0,
    height: window.visualViewport?.height ?? window.innerHeight,
    inner: window.innerHeight,
    focus: document.activeElement?.tagName ?? '',
  }));
  const within = async (l: Locator | null): Promise<string> => {
    if (l === null) return 'none';
    const box = await l
      .first()
      .boundingBox()
      .catch(() => null);
    if (box === null) return 'not on the page';
    const ok = box.y >= vv.top - 1 && box.y + box.height <= vv.top + vv.height + 1;
    const glass =
      cal === null ? '' : ` glass y ${Math.round(cal.y + (box.y + box.height - vv.top) * cal.scale)}`;
    return `${ok ? 'inside' : 'OUTSIDE'} the visible part (${Math.round(box.y)}–${Math.round(box.y + box.height)} of ${Math.round(vv.top)}–${Math.round(vv.top + vv.height)})${glass}`;
  };
  const ime = sh(
    "dumpsys window InputMethod | grep -iE 'mHasSurface|touchable region|mFrame=|[^a-zA-Z]frame=' | head -6",
  )
    .replace(/\s+/g, ' ')
    .slice(0, 400);
  log(
    `keyboard at «${tag}»: shown ${shown}, focus ${vv.focus}, page ${vv.inner}, field ${await within(field)}, next ${await within(next)}; ime ${ime}`,
  );
  shot(`keyboard-${tag}`);
}
const type = (text: string): void => {
  sh(`input text '${text}'`);
};
const back = async (): Promise<void> => {
  sh('input keyevent KEYCODE_BACK');
  await settle(1_800);
};
const hideKeyboard = async (): Promise<void> => {
  if (keyboardShown()) await back();
};

const offline = (): void => {
  sh('cmd connectivity airplane-mode enable');
  adb('reverse', '--remove-all');
  log('the phone has no network now (airplane mode, and the way to this machine is closed)');
};
const online = (): void => {
  for (const url of [SITE, API]) {
    const port = new URL(url).port;
    adb('reverse', `tcp:${port}`, `tcp:${port}`);
  }
  sh('cmd connectivity airplane-mode disable');
  log('the network is back');
};

/** The first steps as a person makes them: language, the two lists of the phone, the name. */
async function firstSteps(run: With, tag: string): Promise<void> {
  await run(async (page) => {
    await button(page, 'Українська').waitFor({ timeout: 90_000 });
    await settle(1_500);
    await look(page, `${tag}-language`);
    await tapThen(page, button(page, 'Українська'), 'Українська', () =>
      seen(page.getByTestId('birth-month')),
    );
    await look(page, `${tag}-age`);
    await pick(page, 'birth-month', /^березень$/);
    await pick(page, 'birth-year', /^2000$/);
    await look(page, `${tag}-age-filled`);
    await tapThen(page, button(page, 'Далі'), 'Далі', () => seen(page.getByTestId('nick-input')));
    await look(page, `${tag}-name`);
    await keyboard(page, page.getByTestId('nick-input'), button(page, 'Далі'), `${tag}-name`);
    await hideKeyboard();
    await look(page, `${tag}-name-after-back`);
    if (!(await seen(page.getByTestId('nick-input'))))
      log('NOTE: the Back that hides the keyboard left the name step');
    else
      await tapThen(page, button(page, 'Далі'), 'Далі', async () => !(await seen(page.getByTestId('nick-input'))), 12_000);
    await settle(3_000);
    await look(page, `${tag}-after-first-steps`);
  });
}

const HUB_SCREENS: readonly (readonly [string, (page: Page) => Locator])[] = [
  ['settings', (page) => page.getByTestId('open-settings')],
  ['profile', (page) => page.getByTestId('open-profile')],
  ['friends', (page) => page.getByTestId('open-friends')],
  ['league', (page) => page.getByTestId('open-league')],
  ['skins', (page) => page.getByTestId('open-skins')],
  ['play', (page) => page.getByTestId('hub-play')],
  ['code', (page) => page.getByTestId('hub-code')],
];
const onHub = (page: Page): Promise<boolean> => seen(page.getByTestId('hub-play'));

/** Every screen of the hub, with a picture, then the phone's own Back on it. */
async function backTour(run: With, tag: string, front: RegExp): Promise<void> {
  for (const [name, opener] of HUB_SCREENS) {
    await step(`${tag} back on ${name}`, async () => {
      await run(async (page) => {
        if (!(await onHub(page))) await toHub(page);
        const before = await page.evaluate(() => document.body.innerText.length);
        await tapThen(page, opener(page), name, async () =>
          (await page.evaluate(() => document.body.innerText.length)) !== before,
        );
        await settle(1_200);
        await look(page, `${tag}-${name}`);
        await page.mouse.wheel(0, 900).catch(() => undefined);
        await page.evaluate(() => {
          const scroller = [...document.querySelectorAll<HTMLElement>('*')].find(
            (e) => e.scrollHeight > e.clientHeight + 40 && getComputedStyle(e).overflowY !== 'visible' && e.clientHeight > 300,
          );
          scroller?.scrollTo(0, scroller.scrollHeight);
          window.scrollTo(0, document.documentElement.scrollHeight);
        });
        await settle(800);
        shot(`${tag}-${name}-end`);
      });
      await back();
      const where = inFront();
      log(`after Back on ${name}: in front ${where}`);
      if (!front.test(where)) {
        lookSystem(`${tag}-${name}-after-back`);
        log(`NOTE: Back on ${name} left the game`);
        return;
      }
      await run(async (page) => {
        const text = await look(page, `${tag}-${name}-after-back`);
        log(`after Back on ${name}: ${(await onHub(page)) ? 'the hub' : `not the hub: ${text.slice(0, 120)}`}`);
      });
    });
  }
}

/** Fields that bring the keyboard: the room code, the letter's address and code, the name in the profile. */
async function keyboardTour(run: With, tag: string, email: string): Promise<void> {
  await step(`${tag} keyboard: room code`, async () => {
    await run(async (page) => {
      if (!(await onHub(page))) await toHub(page);
      await tapThen(page, page.getByTestId('hub-code'), 'Ввести код', () =>
        seen(page.getByRole('textbox', { name: 'Код кімнати' })),
      );
      await keyboard(page, page.getByRole('textbox', { name: 'Код кімнати' }), button(page, 'Зайти'), `${tag}-code`);
      type('ZZZZZZ');
      await settle(1_000);
      await look(page, `${tag}-code-typed`);
      await tap(page, button(page, 'Зайти'), 'Зайти');
      await settle(4_000);
      await look(page, `${tag}-code-wrong`);
    });
    await hideKeyboard();
    await back();
  });
  await step(`${tag} keyboard: name in the profile`, async () => {
    await run(async (page) => {
      if (!(await onHub(page))) await toHub(page);
      await tapThen(page, page.getByTestId('open-profile'), 'Профіль', () => seen(page.getByTestId('nick-edit')));
      await tapThen(page, page.getByTestId('nick-edit'), 'Змінити нік', () => seen(page.getByRole('textbox').first()));
      await look(page, `${tag}-nick-edit`);
      await keyboard(page, page.getByRole('textbox').first(), null, `${tag}-nick-edit`);
    });
    await hideKeyboard();
  });
  await step(`${tag} keyboard: the letter`, async () => {
    await run(async (page) => {
      if (!(await seen(page.getByTestId('account-link')))) {
        await toHub(page);
        await tapThen(page, page.getByTestId('open-profile'), 'Профіль', () => seen(page.getByTestId('nick-edit')));
      }
      await tapThen(page, page.getByTestId('account-link'), 'Зберегти прогрес', () => seen(page.getByTestId('link-email')));
      await look(page, `${tag}-email`);
      await keyboard(page, page.getByTestId('link-email'), page.getByTestId('link-send'), `${tag}-email`);
      type(email);
      await settle(1_000);
      shot(`${tag}-email-typed`);
      log(`the address in the field: ${await page.getByTestId('link-email').inputValue()}`);
      await tapThen(page, page.getByTestId('link-send'), 'Надіслати код', () => seen(page.getByTestId('link-code')), 15_000);
      await look(page, `${tag}-code-of-letter`);
      await keyboard(page, page.getByTestId('link-code'), page.getByTestId('link-confirm'), `${tag}-letter-code`);
      const res = await fetch(`${API}/dev/last-email-code?email=${encodeURIComponent(email)}`);
      const { code } = (await res.json()) as { code?: string };
      log(`the code of the letter from the stand: ${code === undefined ? 'none' : 'six digits'} (${res.status})`);
      type(code ?? '000000');
      await settle(800);
      await tap(page, page.getByTestId('link-confirm'), 'Підтвердити');
      await settle(5_000);
      await look(page, `${tag}-letter-confirmed`);
      log(`signed in with the letter: ${(await page.evaluate(() => document.body.innerText)).includes(email)}`);
    });
    await hideKeyboard();
  });
}

/** The game's own lists, switches and sliders in Settings, by touch, with the value before and after. */
async function settingsTour(run: With, tag: string): Promise<void> {
  await step(`${tag} settings: every control`, async () => {
    await run(async (page) => {
      if (!(await onHub(page))) await toHub(page);
      await tapThen(page, page.getByTestId('open-settings'), 'Налаштування', () => seen(page.getByRole('combobox').first()));
      const lists: readonly (readonly [string, string, string])[] = [
        ['Анімації', 'Швидкі', 'Як у системі'],
        ['Рівень ботів', 'Середній', 'Авто: під твою гру'],
        ['Тема', 'Темна', 'Світла'],
        ['Мова', 'English', 'Українська'],
      ];
      for (const [name, to, backTo] of lists) {
        const list = page.getByRole('combobox', { name: new RegExp(name === 'Мова' ? '^(Мова|Language)' : `^${name}`) }).first();
        for (const want of [to, backTo]) {
          const before = (await list.textContent())?.trim() ?? '';
          await tap(page, list, name);
          await settle(900);
          shot(`${tag}-list-${name}-open`);
          const option = page.getByRole('option', { name: want, exact: true });
          if (!(await seen(option))) {
            log(`MISSED: the list «${name}» did not open by the touch, or has no «${want}»`);
            await page.keyboard.press('Escape').catch(() => undefined);
            continue;
          }
          await tap(page, option, want);
          await settle(1_500);
          const after = (await list.textContent().catch(() => null))?.trim() ?? '(gone)';
          log(`list «${name}»: «${before}» → touched «${want}» → «${after}»${after.includes(want) ? '' : '  DID NOT CHANGE'}`);
          if (name === 'Тема' || name === 'Мова') await look(page, `${tag}-list-${name}-${want}`);
        }
      }
      const switches = page.getByRole('checkbox').or(page.getByRole('switch'));
      const count = await switches.count();
      for (let i = 0; i < count; i++) {
        const one = switches.nth(i);
        const name = (await one.getAttribute('aria-label')) ?? (await one.evaluate((e) => e.closest('label')?.textContent?.trim() ?? e.parentElement?.textContent?.trim() ?? '')).slice(0, 40);
        // The input itself is hidden; a person touches the switch drawn at the right end of its row.
        const row = one.locator('xpath=ancestor::label[1]');
        const before = await one.isChecked().catch(() => null);
        await tap(page, row, `switch ${name}`, 0.92).catch((e: unknown) => log(`switch «${name}»: ${String(e).slice(0, 120)}`));
        await settle(900);
        const after = await one.isChecked().catch(() => null);
        log(`switch «${name}»: ${String(before)} → ${String(after)}${before === after ? '  DID NOT CHANGE' : ''}`);
        // Back as it was; a question of the browser about notices is another step's.
        if (before !== after) {
          await tap(page, row, `switch ${name}`, 0.92).catch(() => undefined);
          await settle(600);
          log(`switch «${name}» again: ${String(await one.isChecked().catch(() => null))}`);
        }
      }
      shot(`${tag}-switches`);
      const sliders = page.getByRole('slider');
      for (let i = 0; i < (await sliders.count()); i++) {
        const one = sliders.nth(i);
        const name = (await one.getAttribute('aria-label')) ?? `slider ${i}`;
        const before = await one.inputValue().catch(() => '');
        await one.scrollIntoViewIfNeeded();
        await calibrate(page);
        const box = await one.boundingBox();
        if (box === null || cal === null) continue;
        const y = Math.round(cal.y + (box.y + box.height / 2) * cal.scale);
        const x = (part: number): number => Math.round((cal?.x ?? 0) + (box.x + box.width * part) * (cal?.scale ?? 1));
        sh(`input tap ${x(0.25)} ${y}`);
        await settle(700);
        const tapped = await one.inputValue().catch(() => '');
        sh(`input swipe ${x(0.25)} ${y} ${x(0.9)} ${y} 500`);
        await settle(900);
        const dragged = await one.inputValue().catch(() => '');
        log(`slider «${name}»: ${before} → touch at a quarter ${tapped} → drag to nine tenths ${dragged}${dragged === before && tapped === before ? '  DID NOT CHANGE' : ''}`);
      }
      const radios = page.getByRole('radio');
      for (let i = 0; i < (await radios.count()); i++) {
        const one = radios.nth(i);
        const name = (await one.evaluate((e) => e.closest('label')?.textContent?.trim() ?? e.getAttribute('aria-label') ?? '')).slice(0, 30);
        await tap(page, one.locator('xpath=ancestor::label[1]'), `choice ${name}`).catch(() => undefined);
        await settle(700);
        log(`choice «${name}»: chosen ${String(await one.isChecked().catch(() => null))}`);
      }
      await look(page, `${tag}-settings-after`);
    });
  });
}

/** A few of the phone's own settings around the same screens: dark, the three buttons, a turned phone, large text. */
async function edges(run: With, tag: string, reopen: () => Promise<void>): Promise<void> {
  const screens = async (name: string): Promise<void> => {
    await run(async (page) => {
      if (!(await onHub(page))) await toHub(page);
      await settle(1_000);
      await look(page, `${tag}-${name}-hub`);
      for (const [screen, opener] of HUB_SCREENS.slice(0, 6)) {
        await opener(page).click();
        await settle(1_300);
        await look(page, `${tag}-${name}-${screen}`);
        const out = button(page, /^(Назад|Закрити)$/).first();
        if (await seen(out)) await out.click();
        else await page.keyboard.press('Escape');
        await settle(700);
        if (!(await onHub(page))) await toHub(page);
      }
    });
  };
  await step(`${tag} edges: light`, () => screens('light'));
  await step(`${tag} edges: three buttons`, async () => {
    log(sh('cmd overlay list | grep -i navbar || true').trim());
    sh('cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton || true');
    await settle(4_000);
    await run(async (page) => {
      await look(page, `${tag}-three-buttons-hub`);
      await page.getByTestId('hub-play').click();
      await settle(1_300);
      await look(page, `${tag}-three-buttons-play`);
      await page.keyboard.press('Escape');
    });
    sh('cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.gestural || true');
    await settle(4_000);
    await run((page) => look(page, `${tag}-gestures-hub`).then(() => undefined));
  });
  await step(`${tag} edges: dark phone`, async () => {
    sh('cmd uimode night yes');
    await settle(3_000);
    await screens('dark-phone');
    await reopen();
    await settle(6_000);
    await run((page) => look(page, `${tag}-dark-phone-reopened`).then(() => undefined));
    sh('cmd uimode night no');
    await settle(2_000);
  });
  await step(`${tag} edges: dark game`, async () => {
    const theme = async (name: string): Promise<void> =>
      run(async (page) => {
        if (!(await onHub(page))) await toHub(page);
        await page.getByTestId('open-settings').click();
        const list = page.getByRole('combobox', { name: /^Тема/ }).first();
        await list.click();
        await page.getByRole('option', { name, exact: true }).click();
        await settle(800);
        log(`the game's theme: ${(await list.textContent()) ?? ''}`);
        await button(page, 'Назад').click();
      });
    sh('cmd uimode night no');
    await theme('Темна');
    await screens('dark-game');
    await reopen();
    await settle(6_000);
    await run((page) => look(page, `${tag}-dark-game-reopened`).then(() => undefined));
    await theme('Як у системі');
    sh('cmd uimode night yes');
    await settle(3_000);
    await run((page) => look(page, `${tag}-system-theme-dark-phone-hub`).then(() => undefined));
    sh('cmd uimode night no');
    await settle(3_000);
    await run((page) => look(page, `${tag}-system-theme-light-phone-hub`).then(() => undefined));
    await theme('Світла');
  });
  await step(`${tag} edges: turned`, async () => {
    sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
    await settle(4_000);
    await run(async (page) => {
      await look(page, `${tag}-turned-hub`);
      await page.getByTestId('open-settings').click();
      await settle(1_200);
      await look(page, `${tag}-turned-settings`);
      await button(page, 'Назад').click();
    });
    sh('settings put system user_rotation 0');
    await settle(3_000);
  });
  await step(`${tag} edges: large text of the phone`, async () => {
    sh('settings put system font_scale 1.3');
    await settle(4_000);
    await run(async (page) => {
      await look(page, `${tag}-large-text-hub`);
      await page.getByTestId('hub-play').click();
      await settle(1_200);
      await look(page, `${tag}-large-text-play`);
      await page.keyboard.press('Escape');
    });
    sh('settings put system font_scale 1.0; cmd uimode night no');
    await settle(3_000);
  });
}

const seatOf = (page: Page): Promise<string | undefined> =>
  page.evaluate(
    () =>
      (JSON.parse(sessionStorage.getItem('rollisle.seat') ?? '{}') as { matchId?: string }).matchId,
  );

/** Moves for a while, as the simple player of friend.ts. */
async function play(run: With, ms: number, friend?: Friend): Promise<boolean> {
  const until = Date.now() + ms;
  return run(async (page) => {
    while (Date.now() < until) {
      if (await page.getByTestId('results').isVisible().catch(() => false)) return true;
      await Promise.all([move(page), friend === undefined ? Promise.resolve(false) : move(friend.page)]);
      await settle(400);
    }
    return false;
  });
}

async function giveUp(run: With, tag: string): Promise<void> {
  await run(async (page) => {
    await tapThen(page, page.getByTestId('menu-open'), 'Меню', () => seen(button(page, 'Здатися')));
    await settle(800);
    await look(page, `${tag}-menu`);
    await tapThen(page, button(page, 'Здатися'), 'Здатися', () => seen(page.getByTestId('match-confirm-confirm')));
    await look(page, `${tag}-give-up-asked`);
    await tapThen(page, page.getByTestId('match-confirm-confirm'), 'the yes of giving up', () => seen(page.getByTestId('results')), 30_000);
    await settle(6_000);
    await look(page, `${tag}-results`);
    await page.evaluate(() => {
      for (const e of document.querySelectorAll<HTMLElement>('*'))
        if (e.scrollHeight > e.clientHeight + 40 && e.clientHeight > 300) e.scrollTo(0, e.scrollHeight);
    });
    await settle(800);
    shot(`${tag}-results-end`);
  });
}

// ---------------------------------------------------------------------------------------------------------------------

async function app(): Promise<void> {
  const start = async (): Promise<void> => {
    sh(`am start -W -n ${APP_MAIN}`);
    await settle(1_000);
  };
  const stop = (): void => {
    sh(`am force-stop ${APP}`);
  };
  const pid = (): string => sh(`pidof ${APP} || true`).trim();
  for (const url of [SITE, API]) adb('reverse', `tcp:${new URL(url).port}`, `tcp:${new URL(url).port}`);
  sh('settings put system screen_off_timeout 1800000');
  awake();
  log(sh(`dumpsys package ${APP} | grep -E 'versionName|targetSdk' | head -3`).trim());

  await step('app without a network at the very first start', async () => {
    offline();
    await settle(3_000);
    await start();
    for (const s of [2, 6, 12]) {
      await settle(s === 2 ? 2_000 : 5_000);
      lookSystem(`app-first-start-offline-${s}s`);
    }
    await withApp((page) => look(page, 'app-first-start-offline-page').then(() => undefined)).catch((e: unknown) => log(`no page: ${String(e).slice(0, 200)}`));
    log('a touch on its button while there is still no network');
    await touch(/^(Try again|Спробувати ще)$/, 5_000);
    await settle(5_000);
    lookSystem('app-first-start-offline-again');
    online();
    await settle(12_000);
    lookSystem('app-first-start-network-back-untouched');
    await touch(/^(Try again|Спробувати ще)$/, 5_000);
    await settle(8_000);
    lookSystem('app-first-start-after-again');
  });

  await step('app first steps', async () => {
    if (!inFront().includes(APP)) await start();
    await firstSteps(withApp, 'app');
    log(await withApp((page) => page.evaluate(() => navigator.userAgent)));
  });

  await backTour(withApp, 'app', /ralevio/);

  await step('app back on the hub', async () => {
    await withApp(async (page) => {
      if (!(await onHub(page))) await toHub(page);
    });
    await back();
    lookSystem('app-back-on-hub');
    log(`Back on the hub: in front ${inFront()}, the app ${pid() === '' ? 'is closed' : 'lives'}`);
    await start();
    await settle(3_000);
    await withApp((page) => look(page, 'app-back-on-hub-reopened').then(() => undefined));
  });

  await settingsTour(withApp, 'app');
  await keyboardTour(withApp, 'app', 'a5app@example.com');

  let seat: string | undefined;
  await step('app first match', async () => {
    await withApp(async (page) => {
      if (!(await onHub(page))) await toHub(page);
      await look(page, 'app-hub-before-match');
      const learn = button(page, 'Так, почати навчальну партію');
      if (await seen(learn)) await tapThen(page, learn, 'Так, почати навчальну партію', () => seen(page.getByTestId('match')), 40_000);
      else {
        log('note: no card of the first match on the hub; the match is started from «Грати»');
        await tapThen(page, page.getByTestId('hub-play'), 'Грати', () => seen(button(page, 'Почати з ботами')));
        await look(page, 'app-play-sheet');
        await tapThen(page, button(page, 'Почати з ботами'), 'Почати з ботами', () => seen(page.getByTestId('match')), 40_000);
      }
      await settle(2_500);
      await look(page, 'app-match-start');
    });
    await play(withApp, 75_000);
    await withApp(async (page) => {
      seat = await seatOf(page);
      await look(page, 'app-match');
    });
  });

  await step('app back in the match', async () => {
    await back();
    log(`in front ${inFront()}`);
    await withApp((page) => look(page, 'app-match-back-1').then(() => undefined));
    await back();
    log(`in front ${inFront()}`);
    if (inFront().includes(APP)) await withApp((page) => look(page, 'app-match-back-2').then(() => undefined));
    else {
      lookSystem('app-match-back-2');
      await start();
    }
    await settle(2_000);
    await withApp(async (page) => {
      const text = await look(page, 'app-match-back-after');
      log(`still the same match: ${(await seatOf(page)) === seat}; ${text.slice(0, 100)}`);
      const stay = button(page, /^(Лишитися|Залишитись|Скасувати|Грати далі)$/).first();
      if (await seen(stay)) await stay.click();
    });
  });

  const away = async (ms: number, tag: string): Promise<void> => {
    const before = pid();
    sh('input keyevent KEYCODE_HOME');
    await settle(ms);
    shot(`${tag}-home`);
    await start();
    await settle(4_000);
    log(`away for ${ms / 1000} s: the app ${pid() === before ? 'lived' : 'was closed by the phone and started again'}`);
    await withApp(async (page) => {
      const text = await look(page, `${tag}-back`);
      log(`the same match on the screen: ${(await seatOf(page)) === seat && (await seen(page.getByTestId('match')))}; ${text.slice(0, 160)}`);
      await settle(8_000);
      await look(page, `${tag}-back-8s`);
    });
  };
  await step('app away for a minute', () => away(60_000, 'app-away-1min'));

  await step('app loses the network in the match', async () => {
    offline();
    for (const s of [5, 20, 45]) {
      await settle(s === 5 ? 5_000 : s === 20 ? 15_000 : 25_000);
      await withApp((page) => look(page, `app-match-offline-${s}s`).then(() => undefined)).catch((e: unknown) => {
        lookSystem(`app-match-offline-${s}s-system`);
        log(String(e).slice(0, 200));
      });
    }
    online();
    for (const s of [5, 20, 40]) {
      await settle(s === 5 ? 5_000 : s === 20 ? 15_000 : 20_000);
      await withApp(async (page) => {
        const text = await look(page, `app-match-online-again-${s}s`);
        log(`the same match: ${(await seatOf(page)) === seat}, the board ${await seen(page.getByTestId('board-slot').locator('canvas'))}; ${text.slice(0, 120)}`);
      }).catch((e: unknown) => log(String(e).slice(0, 200)));
    }
  });

  await step('app restarted in the match', async () => {
    stop();
    await settle(2_000);
    await start();
    await settle(8_000);
    await withApp(async (page) => {
      const text = await look(page, 'app-restart');
      const again = button(page, /Повернутися в партію/).first();
      if (await seen(again)) {
        log('the hub offers the match again');
        await tapThen(page, again, 'Повернутися в партію', () => seen(page.getByTestId('match')), 30_000);
      }
      await settle(4_000);
      await look(page, 'app-restart-in-match');
      log(`the same match after the restart: ${(await seatOf(page)) === seat}; ${text.slice(0, 100)}`);
    });
  });

  await step('app away for ten minutes', () => away(600_000, 'app-away-10min'));

  await step('app end of the match', async () => {
    await withApp(async (page) => {
      const again = button(page, /Повернутися в партію/).first();
      if (await seen(again)) await again.click();
      await settle(3_000);
    });
    if (!(await play(withApp, 20_000))) await giveUp(withApp, 'app');
    await back();
    log(`Back on the results: in front ${inFront()}`);
    if (!inFront().includes(APP)) await start();
    await withApp(async (page) => {
      await look(page, 'app-results-after-back');
      await toHub(page);
      await settle(2_000);
      await look(page, 'app-hub-after-match');
    });
  });

  await step('app started without a network, the game is on the phone', async () => {
    await withApp(async (page) => {
      log(`the copy of the game: ${await page.evaluate(async () => `${(await navigator.serviceWorker.getRegistrations()).length} worker(s), caches ${(await caches.keys()).join(',')}`)}`);
    });
    stop();
    offline();
    await settle(3_000);
    await start();
    await settle(10_000);
    lookSystem('app-offline-start-system');
    await withApp(async (page) => {
      const text = await look(page, 'app-offline-start');
      log(`the offer of a match on the phone: ${/на цьому пристрої/.test(text)}`);
      const startHere = button(page, 'Грати на цьому пристрої').first();
      if (!(await seen(startHere))) {
        await page.getByTestId('hub-play').click().catch(() => undefined);
        await settle(1_500);
        await look(page, 'app-offline-play-sheet');
      }
      if (await seen(startHere)) {
        await tapThen(page, startHere, 'Грати на цьому пристрої', async () => (await seen(page.getByTestId('match'))) || (await seen(button(page, /^(Почати|Почати з ботами|Грати)$/))), 20_000);
        await settle(2_000);
        await look(page, 'app-offline-before');
        const go = button(page, /^(Почати|Почати з ботами|Грати)$/).first();
        if (!(await seen(page.getByTestId('match'))) && (await seen(go))) await go.click();
        await settle(6_000);
        await look(page, 'app-offline-match');
      }
    });
    await play(withApp, 40_000);
    await withApp((page) => look(page, 'app-offline-match-40s').then(() => undefined));
    await back();
    await withApp((page) => look(page, 'app-offline-match-back').then(() => undefined)).catch(() => lookSystem('app-offline-match-back-system'));
    online();
    for (const s of [5, 20, 40]) {
      await settle(s === 5 ? 5_000 : s === 20 ? 15_000 : 20_000);
      await withApp((page) => look(page, `app-offline-match-network-back-${s}s`).then(() => undefined)).catch((e: unknown) => log(String(e).slice(0, 200)));
    }
    await withApp(async (page) => {
      await page.keyboard.press('Escape').catch(() => undefined);
      const out = button(page, /^(Вийти|На головну)$/).last();
      if (await seen(out)) await out.click();
      await settle(1_500);
      await look(page, 'app-offline-match-leave');
      await toHub(page).catch((e: unknown) => log(String(e).slice(0, 200)));
      await look(page, 'app-hub-after-offline');
    });
  });

  await edges(withApp, 'app', async () => {
    stop();
    await settle(1_500);
    sh(`am start -n ${APP_MAIN}`);
    for (const ms of [300, 900, 1_800, 3_500]) {
      await settle(ms === 300 ? 300 : ms === 900 ? 600 : ms === 1_800 ? 900 : 1_700);
      shot(`app-dark-start-${ms}ms`);
    }
  });
  log(`crashes: ${sh('logcat -b crash -d').includes(APP) ? 'YES' : 'none'}`);
}

// ---------------------------------------------------------------------------------------------------------------------

async function chrome(friend: Friend): Promise<void> {
  const openBrowser = (): void => {
    sh(`monkey -p ${CHROME} -c android.intent.category.LAUNCHER 1 2>&1`);
  };
  let me = '';
  await step('chrome first steps', async () => {
    openLink(SITE);
    await settle(6_000);
    if (await touch(/^No thanks$/, 4_000)) await settle(1_500);
    await firstSteps(on, 'chrome');
    await on(async (page) => {
      log(await page.evaluate(() => navigator.userAgent));
      me = await tokenOf(page);
    });
  });

  await backTour(on, 'chrome', /chrome/);

  await step('chrome back on the hub', async () => {
    await on(async (page) => {
      if (!(await onHub(page))) await toHub(page);
    });
    await back();
    lookSystem('chrome-back-on-hub');
    log(`Back on the hub: in front ${inFront()}`);
    openLink(SITE);
    await settle(5_000);
    await on(async (page) => {
      const text = await look(page, 'chrome-reopened');
      log(`the same player after the link is opened again: ${(await tokenOf(page)) === me}; ${text.slice(0, 100)}`);
    });
  });

  await settingsTour(on, 'chrome');
  await keyboardTour(on, 'chrome', 'a5chrome@example.com');

  await step('chrome report a problem', async () => {
    await on(async (page) => {
      if (!(await onHub(page))) await toHub(page);
      await tapThen(page, page.getByTestId('open-settings'), 'Налаштування', () => seen(page.getByTestId('report-problem')));
      await tap(page, page.getByTestId('report-problem'), 'Повідомити про проблему');
    });
    await settle(4_000);
    lookSystem('chrome-report-problem');
    if (!/chrome/.test(inFront())) await back();
    if (!/chrome/.test(inFront())) openBrowser();
    await settle(2_000);
    await on(async (page) => {
      await look(page, 'chrome-report-problem-page');
      await page.getByTestId('report-problem').scrollIntoViewIfNeeded().catch(() => undefined);
      shot('chrome-report-problem-text');
    });
  });

  await step('chrome notices on', async () => {
    await befriend(await tokenOf(friend.page), me);
    await on(async (page) => {
      if (!(await seen(page.getByTestId('push-enable')))) {
        await toHub(page);
        await tapThen(page, page.getByTestId('open-settings'), 'Налаштування', () => seen(page.getByTestId('push-enable')));
      }
      await look(page, 'chrome-notices-before');
      await tap(page, page.getByTestId('push-enable'), 'Увімкнути сповіщення');
    });
    await settle(3_000);
    lookSystem('chrome-notices-asked');
    for (let i = 0; i < 3; i++) {
      if (!(await touch(/^(Allow|Continue)$/i, i === 0 ? 15_000 : 6_000))) break;
      await settle(2_000);
      lookSystem('chrome-notices-answered');
    }
    await on(async (page) => {
      await settle(4_000);
      await look(page, 'chrome-notices-after');
      log(`the switch for friends is on: ${String(await page.getByTestId('push-friends').isChecked().catch(() => null))}`);
    });
  });

  let code = '';
  await step('chrome called by a friend while the game is open', async () => {
    await on(toHub);
    await toHub(friend.page);
    code = await openRoom(friend.page, 15);
    await inviteFriend(friend.page);
    for (const s of [3, 10, 25]) {
      await settle(s === 3 ? 3_000 : s === 10 ? 7_000 : 15_000);
      const system = notices().includes('кличе грати');
      await on(async (page) => {
        const text = await look(page, `chrome-called-open-${s}s`);
        log(`called with the game open, ${s} s: a notice of the phone ${system}, on the page ${/кличе|запрош/i.test(text)}`);
      });
    }
    if (notices().includes('кличе грати')) {
      await openShade();
      shot('chrome-called-open-shade');
      await touch(/кличе грати/);
      await settle(5_000);
    }
    await on(async (page) => {
      const join = button(page, /^(Приєднатись|Приєднатися|Зайти|Прийняти|Грати)$/).first();
      if (!(await seen(page.getByTestId('room-code'))) && (await seen(join))) {
        log(`the page's own way in: «${(await join.textContent())?.trim() ?? ''}»`);
        await join.click();
      }
      await settle(4_000);
      const text = await look(page, 'chrome-called-open-result');
      log(`in the friend's room ${code}: ${text.includes(code)}`);
      if (!text.includes(code)) {
        log('the way in by hand: the code');
        await toHub(page);
        await page.getByTestId('hub-code').click();
        await page.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
        await button(page, 'Зайти').click();
        await settle(5_000);
        await look(page, 'chrome-room-by-code');
      }
    });
  });

  let seat: string | undefined;
  await step('chrome match with the friend', async () => {
    await on(async (page) => {
      await look(page, 'chrome-room');
    });
    await back();
    log(`Back in the room: in front ${inFront()}`);
    await on(async (page) => {
      await look(page, 'chrome-room-back');
      const stay = button(page, /^(Лишитися|Залишитись|Скасувати)$/).first();
      if (await seen(stay)) await stay.click();
      await settle(1_000);
      log(`still in the room: ${await seen(page.getByTestId('room-code'))}`);
    });
    await friend.page.getByRole('button', { name: 'Старт' }).click();
    await settle(3_000);
    await on((page) => look(page, 'chrome-role').then(() => undefined));
    await play(on, 60_000, friend);
    await on(async (page) => {
      seat = await seatOf(page);
      await look(page, 'chrome-match');
    });
    await back();
    log(`Back in the match: in front ${inFront()}`);
    if (/chrome/.test(inFront())) await on((page) => look(page, 'chrome-match-back-1').then(() => undefined));
    else lookSystem('chrome-match-back-1');
    await back();
    log(`Back in the match again: in front ${inFront()}`);
    if (!/chrome/.test(inFront())) {
      lookSystem('chrome-match-back-2');
      openBrowser();
      await settle(3_000);
    }
    await on(async (page) => {
      const text = await look(page, 'chrome-match-back-2-page');
      const stay = button(page, /^(Лишитися|Залишитись|Скасувати|Грати далі)$/).first();
      if (await seen(stay)) await stay.click();
      const again = button(page, /Повернутися в партію/).first();
      if (await seen(again)) {
        log('NOTE: Back twice in the match led out of it; the hub offers it again');
        await again.click();
      }
      await settle(3_000);
      log(`the same match: ${(await seatOf(page)) === seat}; ${text.slice(0, 120)}`);
    });
  });

  await step('chrome turned in the match', async () => {
    sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
    await settle(4_000);
    await on((page) => look(page, 'chrome-match-turned').then(() => undefined));
    sh('settings put system user_rotation 0');
    await settle(3_000);
    sh('cmd uimode night yes');
    await settle(3_000);
    await on((page) => look(page, 'chrome-match-dark-phone').then(() => undefined));
    sh('cmd uimode night no');
    await settle(2_000);
  });

  await step('chrome loses the network in the match', async () => {
    offline();
    for (const s of [5, 20, 45]) {
      await settle(s === 5 ? 5_000 : s === 20 ? 15_000 : 25_000);
      shot(`chrome-match-offline-${s}s`);
      log(`${s} s without a network: ${labels().join(' | ').slice(0, 500)}`);
    }
    online();
    adb('forward', 'tcp:9333', 'localabstract:chrome_devtools_remote');
    for (const s of [5, 20, 40]) {
      await settle(s === 5 ? 5_000 : s === 20 ? 15_000 : 20_000);
      await on(async (page) => {
        const text = await look(page, `chrome-match-online-again-${s}s`);
        log(`the same match: ${(await seatOf(page)) === seat}; ${text.slice(0, 140)}`);
      }).catch((e: unknown) => log(String(e).slice(0, 200)));
    }
  });

  await step('chrome end of the match', async () => {
    await on(async (page) => {
      const again = button(page, /Повернутися в партію/).first();
      if (await seen(again)) await again.click();
      await settle(2_000);
    });
    await play(on, 15_000, friend);
    await giveUp(on, 'chrome');
    await friend.page.screenshot({ path: 'test-results/phone/friend-results.png' });
    await on(async (page) => {
      await toHub(page);
      await settle(2_500);
      await look(page, 'chrome-hub-after-match');
      for (const name of ['Не зараз', 'Закрити']) {
        const b = button(page, name).first();
        if (await seen(b)) {
          await b.click();
          await settle(1_000);
          await look(page, `chrome-hub-after-${name}`);
        }
      }
    });
  });

  await edges(on, 'chrome', async () => {
    sh(`am force-stop ${CHROME}`);
    await settle(1_500);
    openLink(SITE);
  });

  await step('chrome installed from the browser', async () => {
    await on(async (page) => {
      if (!(await onHub(page))) await toHub(page);
      await look(page, 'chrome-install-hub');
      const card = page.getByTestId('install-add');
      if (await seen(card)) await tap(page, card, 'Додати (the card of the hub)');
      else {
        await page.getByTestId('open-settings').click();
        await settle(1_000);
        await look(page, 'chrome-install-settings');
        await tap(page, page.getByTestId('install-setting'), 'the install row of Settings');
      }
    });
    await settle(3_000);
    lookSystem('chrome-install-dialog');
    if (await touch(/^No thanks$/, 3_000)) await settle(1_500);
    log(`the browser's own dialog: ${await touch(/^(Install|Add)$/, 15_000)}`);
    await settle(5_000);
    lookSystem('chrome-installing');
    if (await touch(/^(Add to home screen|Add automatically|Add)$/i, 12_000)) log('the phone asked to add a shortcut');
    await settle(8_000);
    sh('input keyevent KEYCODE_HOME');
    await settle(2_500);
    if (!labels().includes('Rollisle')) sh('input swipe 540 1900 540 500 300');
    await settle(2_500);
    lookSystem('chrome-icon');
    log(`the icon is touched: ${await touch(/^Rollisle$/, 8_000)}`);
    for (const ms of [400, 1_200, 2_500, 6_000]) {
      await settle(ms === 400 ? 400 : ms === 1_200 ? 800 : ms === 2_500 ? 1_300 : 3_500);
      shot(`chrome-icon-start-${ms}ms`);
    }
    await on(async (page) => {
      const text = await look(page, 'chrome-from-icon');
      log(`from the icon: no address bar ${await page.evaluate(() => window.matchMedia('(display-mode: standalone)').matches)}, the same player ${(await tokenOf(page)) === me}; ${text.slice(0, 80)}`);
    });
    log(`in front: ${inFront()}; ${sh('pm list packages | grep -i webapk || true').trim() || 'no app of its own (a shortcut)'}`);
  });

  await edges(on, 'icon', async () => {
    sh('input keyevent KEYCODE_HOME');
    await settle(1_500);
    await touch(/^Rollisle$/, 8_000);
  });

  await step('icon back on the hub', async () => {
    await back();
    lookSystem('icon-back-on-hub');
    log(`Back on the hub of the installed game: in front ${inFront()}`);
  });
  log(`crashes: ${sh('logcat -b crash -d').includes(CHROME) ? 'YES' : 'none'}`);
}

if (mode !== 'app' && mode !== 'chrome') throw new Error('which one: app, chrome?');
log(`Android ${sh('getprop ro.build.version.release').trim()}, ${sh('wm size').trim()}, ${sh('wm density').trim()}, locale ${sh('getprop persist.sys.locale').trim() || sh('getprop ro.product.locale').trim()}`);
adb('logcat', '-c');
let friend: Friend | null = null;
try {
  if (mode === 'chrome') {
    log(/versionName=(\S+)/.exec(sh(`dumpsys package ${CHROME}`))?.[0] ?? '');
    preparePhone();
    sh('settings put system screen_off_timeout 1800000');
    friend = await newFriend('friend');
    await chrome(friend);
  } else await app();
} finally {
  try {
    keepEvidence();
    keep('crash.txt', sh('logcat -b crash -d'));
  } catch {
    /* the phone is gone */
  }
  await friend?.close();
}
log(`\nWALK ENDED, ${failed} step(s) stopped early`);
process.exit(0);
