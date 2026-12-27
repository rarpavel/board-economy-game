// @vitest-environment jsdom
/**
 * UI re-audit r7 H1 (spec §25 З335): on a phone own debt holds «Моє майно» open over the card slot; while a trade is
 * the way out (a draft or an incoming offer, edge-cases 12, 45) the sheet steps aside to the debt's bottom row with
 * «До боргу», and goes back to the debt card from there.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { MatchSheet } from './MatchSheet.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = { board: [{ kind: 'start' }], groups: {} } as unknown as Config;
const inDebt = {
  status: 'playing',
  seats: [0, 1].map((s) => ({ seat: s, cash: 59, role: null, status: 'active' })),
  cells: [{ index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null }],
  interrupts: [{ kind: 'debt', debtor: 0, creditor: { kind: 'player', seat: 1 }, amount: 144 }],
  turn: { seat: 0, phase: 'postRoll', rollsThisTurn: 1, lastRoll: null, turnId: 3 },
} as unknown as State;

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

const control = {
  open: false,
  tab: 'property' as const,
  onOpen: () => undefined,
  onClose: () => undefined,
};

function render(aside: { onBack: () => void } | undefined): HTMLElement {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <MatchSheet state={inDebt} config={config} me={0} control={control} debtAside={aside}>
          <section className="manage-panel">
            <div className="debt-dock">Бракує 85</div>
          </section>
        </MatchSheet>
      </I18nProvider>,
    ),
  );
  const sheet = host.querySelector<HTMLElement>('[data-testid="match-sheet"]');
  if (sheet === null) throw new Error('no sheet');
  return sheet;
}

describe('own debt and a trade', () => {
  it('without a trade the debt holds the sheet open, with no way to put it away', () => {
    const sheet = render(undefined);
    expect(sheet.hasAttribute('data-must-open')).toBe(true);
    expect(sheet.hidden).toBe(false);
    expect(host.querySelector('[data-testid="debt-back"]')).toBeNull();
  });

  it('with a trade the sheet steps aside to the debt row, and «До боргу» brings the debt card back', () => {
    let back = 0;
    const sheet = render({ onBack: () => (back += 1) });
    expect(sheet.hasAttribute('data-must-open')).toBe(false);
    expect(sheet.hasAttribute('data-debt-aside')).toBe(true);
    expect(sheet.hidden).toBe(false);
    expect(sheet.textContent).toContain('Бракує 85');
    const button = host.querySelector<HTMLButtonElement>('[data-testid="debt-back"]');
    expect(button?.textContent).toBe('До боргу');
    act(() => button?.click());
    expect(back).toBe(1);
  });
});
