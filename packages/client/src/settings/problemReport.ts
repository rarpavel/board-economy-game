/**
 * The letter of «Повідомити про проблему» (spec §25 З670, D930, texts-v1 §4.305). The player sees it and sends it from
 * their own mail, so it holds only what helps to find the fault: no token, no room code, no nick, nothing sent by itself.
 */
import { scrubText } from '../app/sentry.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { OPERATOR_EMAIL } from '../legal/links.ts';

export interface ReportFacts {
  /** The client's build (`CLIENT_BUILD`). */
  readonly build: string;
  readonly userAgent: string;
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  /** The tab's last match; null = none yet. */
  readonly matchId: string | null;
  readonly at: Date;
  /** What the crash screen caught. */
  readonly error?: unknown;
}

type T = (key: MessageKey, params?: Readonly<Record<string, string>>) => string;

const cut = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max)}…` : s);

/** One line without personal data, short: Windows opens no `mailto:` address above about 2,000 characters. */
function errorLine(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return cut(scrubText(text).replace(/\s+/g, ' '), 100);
}

export function reportText(t: T, facts: ReportFacts): string {
  const { build, userAgent, width, height, pixelRatio, matchId, at, error } = facts;
  const lines = [
    t('ui.problem.what'),
    '',
    '',
    t('ui.problem.details'),
    t('ui.problem.version', { value: build.slice(0, 12) }),
    t('ui.problem.device', { value: cut(userAgent, 220) }),
    t('ui.problem.screen', { value: `${width}×${height}, ×${Number(pixelRatio.toFixed(2))}` }),
    ...(matchId === null ? [] : [t('ui.problem.match', { value: matchId })]),
    t('ui.problem.time', { value: `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC` }),
    ...(error === undefined ? [] : [t('ui.problem.error', { value: errorLine(error) })]),
  ];
  return lines.join('\n');
}

export function reportMailto(subject: string, text: string): string {
  // RFC 6068: a line break in a letter's body is CRLF.
  const body = encodeURIComponent(text.replaceAll('\n', '\r\n'));
  return `mailto:${OPERATOR_EMAIL}?subject=${encodeURIComponent(subject)}&body=${body}`;
}
