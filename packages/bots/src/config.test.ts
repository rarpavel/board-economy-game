import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, BOTS_CONFIG, BOTS_CONFIG_VERSION } from './config.ts';
import { createBot } from './create.ts';
import { EASY_DEFAULTS } from './easy.ts';
import { INTERMEDIATE_DEFAULTS } from './intermediate.ts';
import { MEDIUM_DEFAULTS } from './medium.ts';
import { REPORT_PATH } from './sim/gate.ts';

describe('#98 frozen bot config', () => {
  it('is versioned and every level reads its defaults from it', () => {
    expect(BOTS_CONFIG_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(BOTS_CONFIG.version).toBe(BOTS_CONFIG_VERSION);
    expect(EASY_DEFAULTS).toBe(BOTS_CONFIG.easy);
    expect(INTERMEDIATE_DEFAULTS).toBe(BOTS_CONFIG.intermediate);
    expect(MEDIUM_DEFAULTS).toBe(BOTS_CONFIG.medium);
    expect(Object.isFrozen(BOTS_CONFIG.intermediate)).toBe(true);
    expect(BOT_LEVELS.map((l) => createBot(l).level)).toEqual([
      'easy',
      'intermediate',
      'medium',
      'expert',
    ]);
  });

  it('equals the parameters named in the committed calibration report', () => {
    const report = readFileSync(new URL(REPORT_PATH, new URL('./sim/', import.meta.url)), 'utf8');
    const json = /```json\n([\s\S]*?)\n```/.exec(report)?.[1];
    expect(json).toBeDefined();
    expect(JSON.parse(json ?? '{}')).toEqual(BOTS_CONFIG);
    expect(report).toContain(`Bots config **${BOTS_CONFIG_VERSION}**`);
  });
});
