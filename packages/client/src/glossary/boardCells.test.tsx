// @vitest-environment jsdom
/**
 * Clarity check r1 (after the fixes): in a match «Податок» said «На цьому полі: Платіж», a word the board never shows;
 * the cells are «Комуналка» and «Плата за вивіску». With the match's pack the row names those cells.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import type { SkinManifest } from '@rollisle/skins';
import type { Config } from '../board/model.ts';
import { HowToPlay } from './HowToPlay.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const ua = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../../skins/packs/ua/1.1.0/manifest.json'), 'utf8'),
) as SkinManifest;
const config = createRulesetConfig(40, 3) as unknown as Config;

function row(n: number): string {
  act(() => root.render(<HowToPlay config={config} skin={ua} />));
  act(() => document.querySelector<HTMLButtonElement>('.how-to-play button')?.click());
  return document.querySelector(`[data-testid="gloss-board-${n}"]`)?.textContent ?? '';
}

describe('glossary names the cells of this board', () => {
  it('«Податок» lists the payment cells, not «Платіж»', () => {
    const text = row(15);
    expect(text).toContain('Комуналка');
    expect(text).toContain('Плата за вивіску');
    expect(text).not.toContain('Платіж');
  });

  it('«Затримка» names the corner, and «Довідка» as the pass card, not as a second name', () => {
    expect(row(11)).toBe(
      ' На цьому полі: Карантин документів. Картка-пропуск тут зветься «Довідка».',
    );
  });

  it('«Подія» names the event cell once', () => {
    expect(row(13)).toBe(' На цьому полі: Чутки з базару.');
  });
});
