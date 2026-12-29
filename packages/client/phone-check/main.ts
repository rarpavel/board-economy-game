/**
 * The phone check: a page of the live site that a person opens on a real phone (docs/release/phone-check.md), in the
 * browser, in the installed game or inside a messenger. It answers what only a device can (#8, #11): is the board
 * smooth, does the screen stay on, does the socket open, do notices show. The person copies the text; the page itself
 * sends nothing. `?seconds=N` shortens the run for the tests.
 */
import { ENDPOINT } from '../src/app/endpoint.ts';
import { isInAppBrowser } from '../src/onboarding/webview.ts';
import { isStandalone } from '../src/push/ask.ts';
import { skinSource } from '../src/skin/source.ts';
import { DEV_SKIN_URL } from '../src/skin/defaultPack.ts';
import {
  canNotify,
  fetchedBytes,
  holdScreen,
  showNotice,
  socketOpens,
  toldModel,
} from './probes.ts';
import { reportText, type PhoneCheck } from './report.ts';

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`phone check: no #${id}`);
  return el as T;
};
const start = byId<HTMLButtonElement>('start');
const notify = byId<HTMLButtonElement>('notify');
const copy = byId<HTMLButtonElement>('copy');
const model = byId<HTMLInputElement>('model');
const place = byId<HTMLSelectElement>('place');
const status = byId('status');
const board = byId('board');
const report = byId('report');

const seconds = Number(new URLSearchParams(location.search).get('seconds') ?? '60');
const source = skinSource(
  DEV_SKIN_URL,
  __SKIN_DEV_KEY__,
  import.meta.env['VITE_SKINS_URL'] as string | undefined,
);

/** BoardCanvas's FILL_MIN_RESOLUTION; not imported, or React would load with the page. */
const FILL_FLOOR = 0.5;

let result: PhoneCheck | null = null;
function show(): void {
  if (result === null) return;
  result = { ...result, model: model.value, place: place.value };
  report.textContent = reportText(result);
}

async function run(): Promise<void> {
  start.hidden = true;
  const from = performance.now();
  let interrupted = false;
  const onHide = (): void => {
    if (document.visibilityState === 'hidden') interrupted = true;
  };
  document.addEventListener('visibilitychange', onHide);
  // First, while the tap still counts for the browser.
  const screenHeld = holdScreen();
  status.textContent = 'Завантажую поле…';
  const socket = socketOpens(ENDPOINT);
  let firstFrameMs: number | null = null;
  let bytes: number | null = null;
  let bench: PhoneCheck['bench'] = null;
  try {
    // After the tap, so its time and size count, as the match screen's do in the game.
    const [{ runDiorama, PHONE_CANVAS }, { loadSkin }, { fittedResolution, lowPowerHere }] =
      await Promise.all([
        import('../bench/runDiorama.ts'),
        import('../src/skin/loadSkin.ts'),
        import('../src/board/pixiApp.ts'),
      ]);
    bench = await runDiorama({
      board,
      seconds,
      longMs: 50,
      scene: 'phone',
      // As the match's full-screen board (BoardCanvas `fill`), so a weak phone is not asked for more pixels than there.
      resolution: fittedResolution(
        innerWidth / PHONE_CANVAS.width,
        devicePixelRatio,
        lowPowerHere(),
        PHONE_CANVAS.width,
        PHONE_CANVAS.height,
        FILL_FLOOR,
      ),
      loadSkin: () =>
        source === null
          ? Promise.resolve(null)
          : loadSkin({ ...source, allowDraft: __SKIN_DEV_KEY__ !== null }).catch(() => null),
      onFirstFrame: () => {
        firstFrameMs = Math.round(performance.now() - from);
        bytes = fetchedBytes();
        status.textContent = 'Перевіряю, не торкайся екрана…';
      },
    });
  } catch (e) {
    console.error('phone check: the board did not run', e);
  }
  document.removeEventListener('visibilitychange', onHide);
  board.replaceChildren();
  result = {
    model: model.value,
    place: place.value,
    toldModel: await toldModel(),
    userAgent: navigator.userAgent,
    screen: `${screen.width}×${screen.height}, щільність ${devicePixelRatio}`,
    inApp: isInAppBrowser(navigator.userAgent),
    installed: isStandalone(),
    socketMs: await socket,
    wakeLock: (await screenHeld)(),
    pushApi: 'PushManager' in window && canNotify(),
    notify: canNotify() ? 'notAsked' : 'none',
    bench,
    interrupted,
    firstFrameMs,
    bytes,
  };
  status.textContent = 'Готово.';
  notify.hidden = !canNotify();
  byId('after').hidden = false;
  show();
}

start.addEventListener('click', () => void run());
model.addEventListener('input', show);
place.addEventListener('change', show);
notify.addEventListener('click', () => {
  void showNotice().then((answer) => {
    if (result === null) return;
    result = { ...result, notify: answer };
    notify.hidden = true;
    show();
  });
});
copy.addEventListener('click', () => {
  // Some in-app browsers have no clipboard: the text is then selected for the person's own «Copy».
  const select = (): void => {
    getSelection()?.selectAllChildren(report);
    status.textContent = 'Текст виділено, скопіюй його.';
  };
  const clipboard = (navigator as { readonly clipboard?: Clipboard }).clipboard;
  if (clipboard === undefined) {
    select();
    return;
  }
  clipboard.writeText(report.textContent ?? '').then(() => {
    status.textContent = 'Скопійовано.';
  }, select);
});
