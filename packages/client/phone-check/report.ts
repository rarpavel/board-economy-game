/**
 * The text a person copies from the phone check (#8, #11, rows 4 and 5 of docs/release/checklist.md). Pure, so the
 * verdicts are tested without a phone. The limits are those of the motion requirements («Перевірка»).
 */
import type { BenchResult } from '../bench/runDiorama.ts';

export const MIN_FPS = 55;
export const MAX_P95_MS = 20;

export type WakeLockAnswer = 'held' | 'lost' | 'refused' | 'none';
export type NotifyAnswer = 'shown' | 'denied' | 'failed' | 'none' | 'notAsked';

export interface PhoneCheck {
  /** As typed by the person: iPhones do not tell their model. */
  readonly model: string;
  /** What the browser says about the device (Android only), or ''. */
  readonly toldModel: string;
  readonly userAgent: string;
  readonly screen: string;
  /** Where the person says the link was opened: not every messenger names itself. */
  readonly place: string;
  readonly inApp: boolean;
  readonly installed: boolean;
  readonly socketMs: number | null;
  readonly wakeLock: WakeLockAnswer;
  readonly pushApi: boolean;
  readonly notify: NotifyAnswer;
  readonly bench: BenchResult | null;
  /** The page was hidden during the run (a call, the screen went dark), so the frame times say nothing. */
  readonly interrupted: boolean;
  /** From the tap to the first frame of the board, ms. */
  readonly firstFrameMs: number | null;
  /** Bytes the browser fetched for the page up to that frame; 0 = all from its cache, null = it does not tell. */
  readonly bytes: number | null;
}

const WAKE: Readonly<Record<WakeLockAnswer, string>> = {
  held: 'так, трималось до кінця',
  lost: 'ні, браузер зняв під час перевірки',
  refused: 'ні, браузер відмовив',
  none: 'ні, браузер не вміє',
};
const NOTIFY: Readonly<Record<NotifyAnswer, string>> = {
  shown: 'так, показано',
  denied: 'ні, не дозволено',
  failed: 'ні, помилка',
  none: 'ні, браузер не вміє',
  notAsked: 'не перевірено',
};
const yes = (v: boolean): string => (v ? 'так' : 'ні');

/** null = no verdict: no numbers, an interrupted run or the grey board, which is cheaper to draw. */
export function smooth(c: Pick<PhoneCheck, 'bench' | 'interrupted'>): boolean | null {
  const b = c.bench;
  if (b === null || c.interrupted || !b.skin) return null;
  return b.fps >= MIN_FPS && b.p95 <= MAX_P95_MS && b.over50 === 0;
}

function whyNoVerdict(c: PhoneCheck): string {
  if (c.bench === null) return 'поле не запустилось';
  if (c.interrupted) return 'сторінку закрило під час перевірки, повтори';
  return 'поле без малюнків, не рахується';
}

export function reportText(c: PhoneCheck): string {
  const ok = smooth(c);
  const b = c.bench;
  const lines = [
    `Телефон: ${c.model.trim() || 'не вказано'}${c.toldModel === '' ? '' : ` (браузер каже: ${c.toldModel})`}`,
    `Браузер: ${c.userAgent}`,
    `Екран: ${c.screen}`,
    `Відкрито: ${c.place} (за ознаками браузера всередині іншої програми: ${yes(c.inApp)}); встановлена гра: ${yes(c.installed)}`,
    `Зв'язок із сервером гри (WebSocket): ${c.socketMs === null ? 'ні' : `так, ${c.socketMs} мс`}`,
    `Екран не гасне: ${WAKE[c.wakeLock]}`,
    `Сповіщення від сервера (push): ${c.pushApi ? 'браузер уміє' : 'браузер не вміє'}`,
    `Сповіщення на екрані: ${NOTIFY[c.notify]}`,
    `Плавність: ${ok === null ? `не визначено (${whyNoVerdict(c)})` : yes(ok)}`,
  ];
  if (b !== null)
    lines.push(
      `Кадри: ${b.fps} за секунду, p95 ${b.p95} мс, найдовший ${b.max} мс, довших за 50 мс: ${b.over50} (з них у перші 2 с: ${b.over50AtStart}), усього ${b.frames} за ${b.seconds} с`,
      `Поле: роздільність ${b.resolution}, текстури ${b.textureMB} МБ, слабкий режим: ${yes(b.lowPower)}`,
    );
  if (c.firstFrameMs !== null)
    lines.push(
      `Перший кадр поля: ${(c.firstFrameMs / 1000).toFixed(1)} с від натискання, завантажено ${
        c.bytes === null ? 'невідомо скільки' : `${(c.bytes / 1_000_000).toFixed(2)} МБ`
      }`,
    );
  return lines.join('\n');
}
