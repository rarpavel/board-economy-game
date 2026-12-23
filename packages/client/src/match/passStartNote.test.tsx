// @vitest-environment jsdom
/**
 * Scenario audit r2 group 5 M1: «Додому: {Старт}» says that the way home pays the «Старт» bonus, so it does not
 * read as worth less than «Лишитися: +228». The traveler's extra is in the sum.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { CardPanel } from './CardPanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = createRulesetConfig(40, 3) as unknown as Config;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function notes(role: string | null, position: number, locale: 'uk' | 'en' = 'uk'): string[] {
  const session = {
    ...emptySession('m'),
    welcome: { config, seat: 1 },
    timers: null,
    state: {
      cardChoice: { seat: 1, cardId: '11', disabled: [] },
      globalEvent: null,
      round: 2,
      seq: 7,
      seats: [{ seat: 1, cash: 900, position, role }],
      cells: [],
    } as unknown as State,
  } as unknown as RoomSession;
  act(() =>
    root.render(
      <I18nProvider locale={locale}>
        <CardPanel session={session} send={() => {}} drawn={null} />
      </I18nProvider>,
    ),
  );
  return [...host.querySelectorAll('[data-testid="choice-card"] .choice-option .hint')].map(
    (n) => n.textContent ?? '',
  );
}

describe('«Додому» names the «Старт» bonus', () => {
  it('with the base bonus', () => {
    const [home] = notes('builder', 22);
    expect(home).toMatch(/^Фішка стане на «.+» · .+ по дорозі: \+240$/);
  });

  it('the traveler gets the extra in the sum', () => {
    const extra = (config.roles.traveler as { passStartExtra: number }).passStartExtra;
    expect(notes('traveler', 22)[0]).toContain(`+${240 + extra}`);
  });

  it('in English', () => {
    expect(notes(null, 22, 'en')[0]).toMatch(/ on the way: \+240$/);
  });
});
