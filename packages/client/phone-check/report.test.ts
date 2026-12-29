import { describe, expect, test } from 'vitest';
import type { BenchResult } from '../bench/runDiorama.ts';
import { reportText, smooth, type PhoneCheck } from './report.ts';

const bench: BenchResult = {
  seconds: 60,
  frames: 3590,
  fps: 59.8,
  p95: 17.1,
  max: 33.4,
  over50: 0,
  over50AtStart: 0,
  skin: true,
  lowPower: false,
  resolution: 1.3,
  drawsPerFrame: 9,
  textureMB: 35.6,
  systemTicks: 3590,
};
const check: PhoneCheck = {
  model: ' Pixel 4a ',
  toldModel: '',
  userAgent: 'UA',
  screen: '393×851, щільність 2.75',
  place: 'Telegram',
  inApp: false,
  installed: false,
  socketMs: 120,
  wakeLock: 'held',
  pushApi: true,
  notify: 'notAsked',
  bench,
  interrupted: false,
  firstFrameMs: 2345,
  bytes: 1_234_567,
};

describe('smooth', () => {
  test('passes at the limits of the motion requirements and fails past each of them', () => {
    expect(smooth({ ...check, bench: { ...bench, fps: 55, p95: 20 } })).toBe(true);
    expect(smooth({ ...check, bench: { ...bench, fps: 54.9 } })).toBe(false);
    expect(smooth({ ...check, bench: { ...bench, p95: 20.1 } })).toBe(false);
    expect(smooth({ ...check, bench: { ...bench, over50: 1 } })).toBe(false);
  });

  test('gives no verdict without a whole run of the real board', () => {
    expect(smooth({ ...check, bench: null })).toBeNull();
    expect(smooth({ ...check, interrupted: true })).toBeNull();
    expect(smooth({ ...check, bench: { ...bench, skin: false } })).toBeNull();
  });
});

describe('reportText', () => {
  test('names the phone, the answers and the numbers', () => {
    const text = reportText(check);
    expect(text).toContain('Телефон: Pixel 4a\n');
    expect(text).toContain('(WebSocket): так, 120 мс');
    expect(text).toContain('Екран не гасне: так');
    expect(text).toContain('Відкрито: Telegram');
    expect(text).toContain('Плавність: так');
    expect(text).toContain('59.8 за секунду, p95 17.1 мс');
    expect(text).toContain('2.3 с від натискання, завантажено 1.23 МБ');
  });

  test('says why there is no verdict instead of a yes', () => {
    expect(reportText({ ...check, interrupted: true })).toContain('Плавність: не визначено');
    expect(reportText({ ...check, bench: null, firstFrameMs: null })).toContain(
      'поле не запустилось',
    );
    expect(reportText({ ...check, socketMs: null })).toContain('(WebSocket): ні');
  });
});
