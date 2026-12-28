// @vitest-environment jsdom
/** Spec §25 З670 (D930): one tap writes to support with the version, the device and the match; the same text to copy. */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CrashBoundary } from '../app/CrashBoundary.tsx';
import { tabStorage } from '../app/storage.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { createTranslator } from '../i18n/i18n.ts';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { MatchMenu } from '../match/MatchMenu.tsx';
import { saveSeat } from '../net/connection.ts';
import { HelpSetting } from './HelpSetting.tsx';
import { reportMailto, reportText, type ReportFacts } from './problemReport.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MATCH = '3f2a91bc-0c1d-4e5f-8a9b-112233445566';
const TOKEN = 'seat-token-that-must-stay-secret-0123456789';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  document.documentElement.dataset['motion'] = 'none';
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  tabStorage().clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete document.documentElement.dataset['motion'];
});

const byId = <E extends HTMLElement>(id: string): E | null =>
  document.querySelector<E>(`[data-testid="${id}"]`);
const show = (node: ReactNode): void =>
  act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));
const bodyOf = (a: HTMLAnchorElement | null): string =>
  new URL(a?.href ?? '').searchParams.get('body') ?? '';
/** A tap without following the address: jsdom has no mail. */
async function tap(id: string): Promise<void> {
  const el = byId(id);
  el?.addEventListener('click', (e) => e.preventDefault(), { once: true });
  await act(async () => {
    el?.click();
    await Promise.resolve();
  });
}

const FACTS: ReportFacts = {
  build: 'a'.repeat(40),
  userAgent: 'U'.repeat(400),
  width: 1920,
  height: 1080,
  pixelRatio: 2.625,
  matchId: MATCH,
  at: new Date('2026-12-28T20:48:02Z'),
  error: new Error('м'.repeat(400)),
};

describe('the letter', () => {
  it('names the version, the device, the screen, the match, the time and the error', () => {
    const text = reportText(createTranslator('en'), {
      ...FACTS,
      userAgent: 'Firefox/140',
      error: new Error('x'),
    });
    expect(text.split('\n')).toEqual([
      'What happened:',
      '',
      '',
      'Details for support:',
      'Game version: aaaaaaaaaaaa',
      'Device: Firefox/140',
      'Screen: 1920×1080, ×2.63',
      `Match: ${MATCH}`,
      'Time: 2026-12-28 20:48 UTC',
      'Error: Error: x',
    ]);
  });

  it('cuts a room code, an email and a token out of the error', () => {
    const error = new Error(`room K7M2QX of a@b.co, Bearer abc, ${TOKEN}`);
    const text = reportText(createTranslator('uk'), { ...FACTS, error });
    for (const secret of ['K7M2QX', 'a@b.co', 'abc', TOKEN]) expect(text).not.toContain(secret);
  });

  it('never throws on the crash screen: an emoji at the cut, half an emoji, an object without text', () => {
    for (let n = 90; n < 512; n++) {
      const text = reportText(createTranslator('uk'), {
        ...FACTS,
        error: new Error(`${'! '.repeat(n)}😀`.replaceAll(' ', '')),
      });
      expect(() => reportMailto('x', text)).not.toThrow();
    }
    for (const error of ['\uD83D', Object.create(null) as unknown, undefined, null, 7]) {
      const text = reportText(createTranslator('uk'), { ...FACTS, error });
      expect(() => reportMailto('x', text)).not.toThrow();
    }
  });

  it('stays short enough for Windows even with the longest device and error', () => {
    for (const locale of ['uk', 'en'] as const) {
      const t = createTranslator(locale);
      for (const letter of ['м', '木', '😀']) {
        const text = reportText(t, { ...FACTS, error: new Error(letter.repeat(400)) });
        expect(reportMailto(t('ui.problem.subject'), text).length).toBeLessThan(2000);
      }
    }
  });
});

describe('«Повідомити про проблему»', () => {
  it('in Settings: a letter to support with the last match, also once its seat is gone, and no seat token', () => {
    saveSeat(tabStorage(), { matchId: MATCH, seatToken: TOKEN });
    saveSeat(tabStorage(), null);
    show(<HelpSetting />);
    const link = byId<HTMLAnchorElement>('report-problem');
    expect(link?.textContent).toBe('Повідомити про проблему');
    expect(link?.href.startsWith(`mailto:${OPERATOR_EMAIL}?subject=`)).toBe(true);
    expect(bodyOf(link)).toContain(`\r\nПартія: ${MATCH}\r\n`);
    expect(bodyOf(link)).toContain(navigator.userAgent);
    expect(link?.href).not.toContain(TOKEN);
  });

  it('without a match says nothing about one', () => {
    show(<HelpSetting />);
    expect(bodyOf(byId('report-problem'))).not.toContain('Партія');
  });

  it('after the tap shows the same text and the address, each copied with a button', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { userAgent: 'test', clipboard: { writeText } });
    show(<HelpSetting />);
    expect(byId('report-copy')).toBeNull();
    await tap('report-problem');
    const text = byId<HTMLTextAreaElement>('report-text')?.value ?? '';
    expect(text.replaceAll('\n', '\r\n')).toBe(bodyOf(byId('report-problem')));
    await tap('report-copy-text');
    expect(writeText).toHaveBeenLastCalledWith(text);
    expect(byId('report-copy-text')?.textContent).toBe('Скопійовано');
    await tap('report-copy-address');
    expect(writeText).toHaveBeenLastCalledWith(OPERATOR_EMAIL);
  });

  it('copies the selected text where the Clipboard API is refused (Android app), and says when that fails', async () => {
    const writeText = vi.fn(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    vi.stubGlobal('navigator', { userAgent: 'test', clipboard: { writeText } });
    let works = true;
    const selected: string[] = [];
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: () => {
        const f = document.activeElement as HTMLTextAreaElement;
        selected.push(f.value.slice(f.selectionStart, f.selectionEnd));
        return works;
      },
    });
    show(<HelpSetting />);
    await tap('report-problem');
    await tap('report-copy-text');
    expect(selected).toEqual([byId<HTMLTextAreaElement>('report-text')?.value]);
    expect(byId('report-copy-text')?.textContent).toBe('Скопійовано');
    expect(document.activeElement).toBe(byId('report-copy-text'));
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Скопійовано');
    works = false;
    await tap('report-copy-text');
    expect(byId('report-copy')?.textContent).toContain('Не вдалося скопіювати');
    Reflect.deleteProperty(document, 'execCommand');
  });

  it('is in the match menu', async () => {
    show(<MatchMenu config={null} playing onSurrender={vi.fn()} onLeave={vi.fn()} />);
    await tap('menu-open');
    expect(byId('match-menu')?.querySelector('[data-testid="report-problem"]')).not.toBeNull();
  });

  it('on the crash screen names the error, after «Перезавантажити»', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Boom(): never {
      throw new TypeError('boom');
    }
    show(
      <CrashBoundary>
        <Boom />
      </CrashBoundary>,
    );
    expect(bodyOf(byId('report-problem'))).toContain('Помилка: TypeError: boom');
  });
});
