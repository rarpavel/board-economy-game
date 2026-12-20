// @vitest-environment jsdom
/** Redesign line E part 2: decision card v2 and property card. */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nProvider.tsx';
import { DecisionCard, PropertyCard, RentTiles, TimerBar } from './index.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

function render(node: ReactNode): void {
  act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));
}

const $ = (sel: string): HTMLElement => {
  const el = host.querySelector<HTMLElement>(sel);
  if (el === null) throw new Error(`no ${sel}`);
  return el;
};

describe('DecisionCard', () => {
  it('is a named region with the ribbon in the group colour', () => {
    render(<DecisionCard label="buy" group="d" kicker="K" title="T" queue="1/3" />);
    expect($('section.rl2-card').getAttribute('aria-label')).toBe('buy');
    const rib = $('.rl2-card > .rib');
    expect(rib.style.getPropertyValue('--tone')).toBe('var(--group-d)');
    expect(rib.style.getPropertyValue('--tone-hi')).toContain('var(--group-d)');
    expect($('.rib .kicker').textContent).toBe('K');
    expect($('.rib h3').textContent).toBe('T');
    expect($('.rib .queue').textContent).toBe('1/3');
  });

  it('colours infrastructure with its own token and a kind with its tone', () => {
    render(
      <>
        <DecisionCard label="a" group="infra" title="I" testId="i" />
        <DecisionCard label="b" tone="teal" title="Tr" testId="t" />
      </>,
    );
    expect($('[data-testid=i] > .rib').style.getPropertyValue('--tone')).toBe('var(--infra)');
    expect($('[data-testid=t] > .rib').classList).toContain('teal');
  });

  it('puts a large preview over the ribbon edge and a small one inside it', () => {
    render(
      <>
        <DecisionCard label="a" group="d" title="L" art="/l.png" testId="lg" />
        <DecisionCard label="b" group="a" title="S" art="/s.png" artSize="sm" testId="sm" />
      </>,
    );
    expect($('[data-testid=lg] > .rl2-thumb img').getAttribute('src')).toBe('/l.png');
    expect($('[data-testid=lg] > .rib').classList).toContain('with-art');
    expect($('[data-testid=lg]').classList).toContain('has-art');
    expect($('[data-testid=sm]').classList).not.toContain('has-art');
    expect($('[data-testid=sm] > .rib > .rl2-thumb.sm img').getAttribute('src')).toBe('/s.png');
    expect($('[data-testid=sm] > .rib').classList).not.toContain('with-art');
  });

  it('has a 44 pt close button, the timer and the foot row', () => {
    const onClose = vi.fn();
    render(
      <DecisionCard
        label="trade"
        tone="teal"
        title="T"
        close={{ label: 'close', icon: <svg />, onClick: onClose }}
        timer={<TimerBar left={0.5} light />}
        foot={<button type="button">pass</button>}
        footNote="note"
      >
        <p>body</p>
      </DecisionCard>,
    );
    const close = $('.rib button.close');
    expect(close.getAttribute('aria-label')).toBe('close');
    act(() => close.click());
    expect(onClose).toHaveBeenCalledOnce();
    expect($('.body > p').textContent).toBe('body');
    expect($('.body > .rl2-tbar.light')).toBeTruthy();
    expect($('.body > .foot > button').textContent).toBe('pass');
    expect($('.body > .foot > .note').textContent).toBe('note');
  });

  it('drops the foot row without a foot', () => {
    render(<DecisionCard label="a" title="T" />);
    expect(host.querySelector('.foot')).toBeNull();
    expect(host.querySelector('.queue')).toBeNull();
    expect(host.querySelector('.rl2-thumb')).toBeNull();
  });
});

describe('PropertyCard', () => {
  const rents = [
    { label: 'r0', amount: 14 },
    { label: 'r1', amount: 70 },
    { label: 'r2', amount: 170 },
    { label: 'r3', amount: 1340 },
  ];

  it('shows the price with a coin, the note and the rent tiles with the current level', () => {
    render(
      <PropertyCard
        label="p"
        group="d"
        title="T"
        price={180}
        priceNote="free"
        rents={rents}
        currentRent={1}
        rentsLabel="rent"
      />,
    );
    expect($('.rl2-prop-price .rl2-money.xl').textContent).toBe('180');
    expect($('.rl2-prop-price .note').textContent).toBe('free');
    const list = $('ul.rl2-tiles');
    expect(list.getAttribute('aria-label')).toBe('rent');
    expect(list.style.getPropertyValue('--cols')).toBe('4');
    const items = [...list.querySelectorAll('li')];
    expect(items.map((li) => li.textContent)).toEqual(['r014', 'r170', 'r2170', 'r31\u00a0340']);
    expect(items.map((li) => li.getAttribute('aria-current'))).toEqual([null, 'true', null, null]);
  });

  it('highlights nothing without a current level', () => {
    render(<RentTiles tiles={rents.slice(0, 2)} label="rent" />);
    expect(host.querySelector('[aria-current]')).toBeNull();
    expect($('ul.rl2-tiles').style.getPropertyValue('--cols')).toBe('2');
  });
});
