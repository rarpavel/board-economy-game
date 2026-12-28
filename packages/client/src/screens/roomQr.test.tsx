// @vitest-environment jsdom
/** Spec §25 З660: «QR-код» in the waiting room opens the invite link as a code, and closes once the room is full. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { qrModules } from '../ui/qr.ts';
import { RoomQr, type RoomQrProps } from './RoomQr.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LINK = 'https://play.rollisle.com/r/ABC234?i=k3Jd9Qm2Zx';
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(patch: Partial<RoomQrProps> = {}): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <RoomQr link={LINK} code="ABC234" people={1} seats={3} {...patch} />
      </I18nProvider>,
    ),
  );
}
const openButton = () => host.querySelector<HTMLButtonElement>('[data-testid=room-qr-open]');
const dialog = () => document.querySelector('[data-testid=room-qr]');

describe('«QR-код»', () => {
  it('draws exactly the modules of the link, with a quiet zone of four', () => {
    render();
    expect(dialog()).toBeNull();
    act(() => openButton()?.click());
    const svg = dialog()?.querySelector('svg.room-qr-code');
    expect(svg?.getAttribute('aria-label')).toBe('QR-код із посиланням у кімнату ABC234');
    const modules = qrModules(LINK) ?? [];
    expect(svg?.getAttribute('viewBox')).toBe(`0 0 ${modules.length + 8} ${modules.length + 8}`);
    const drawn = [
      ...(svg?.querySelector('path')?.getAttribute('d') ?? '').matchAll(/M(\d+) (\d+)/g),
    ];
    const dark = modules.flatMap((row, y) =>
      row.flatMap((d, x) => (d ? [`${x + 4},${y + 4}`] : [])),
    );
    expect(drawn.map((m) => `${m[1]},${m[2]}`)).toEqual(dark);
  });

  it('counts who came in, and closes for good once the last seat is taken', () => {
    render();
    act(() => openButton()?.click());
    render({ people: 2 });
    expect(dialog()?.textContent).toContain('У кімнаті 2 з 3');
    render({ people: 3 });
    expect(dialog()).toBeNull();
    expect(openButton()).toBeNull();
    render({ people: 2 });
    expect(openButton()).not.toBeNull();
    expect(dialog()).toBeNull();
  });

  it('is not offered for a link too long to draw', () => {
    render({ link: `https://x/${'a'.repeat(120)}` });
    expect(openButton()).toBeNull();
  });
});
