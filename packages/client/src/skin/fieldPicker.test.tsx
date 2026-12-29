// @vitest-environment jsdom
/** Spec §25 З740: the field is picked by its picture on the hub and in the room; «Випадкове» draws another field. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { FieldPicker, fieldThumb, type FieldPickerProps } from './FieldPicker.tsx';
import {
  DEFAULT_ROOM_SKIN,
  drawRandomField,
  freeFields,
  pickField,
  randomFieldOn,
  roomSkinPref,
  setRoomSkinPref,
} from './roomSkin.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function render(patch: Partial<FieldPickerProps> = {}): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <FieldPicker skin="skin.ua" random={false} testId="f" {...patch} />
      </I18nProvider>,
    ),
  );
}
const change = () => host.querySelector<HTMLButtonElement>('[data-testid=f-change]');
const tile = (id: string) =>
  document.querySelector<HTMLButtonElement>(`[data-testid=field-picker] [data-field="${id}"]`);

describe('«Випадкове»', () => {
  it('draws every other field and never the current one', () => {
    const fields = freeFields();
    expect(fields.length).toBeGreaterThan(1);
    const drawn = new Set<string>();
    for (let i = 0; i < fields.length - 1; i += 1) {
      setRoomSkinPref('skin.island');
      drawn.add(drawRandomField(undefined, () => i / (fields.length - 1)));
    }
    expect([...drawn].sort()).toEqual(fields.filter((f) => f !== 'skin.island').sort());
  });

  it('keeps the drawn field as the player’s, until a field is picked by name', () => {
    const skin = pickField('random');
    expect(roomSkinPref()).toBe(skin);
    expect(randomFieldOn()).toBe(true);
    pickField({ skin });
    expect(roomSkinPref()).toBe(skin);
    expect(randomFieldOn()).toBe(false);
  });

  it('with nothing else to draw the field stays', () => {
    expect(drawRandomField(undefined, () => 0, [DEFAULT_ROOM_SKIN])).toBe(DEFAULT_ROOM_SKIN);
  });
});

describe('the field’s line and its picker', () => {
  it('every free field has its own picture', () => {
    const thumbs = freeFields().map(fieldThumb);
    expect(thumbs).not.toContain(null);
    expect(new Set(thumbs).size).toBe(thumbs.length);
  });

  it('a guest sees the field and cannot change it', () => {
    render({ skin: 'skin.space', random: true });
    expect(host.querySelector('[data-testid=f]')?.textContent).toBe('Поле: Далека колонія');
    expect(host.querySelector('img.field-art')?.getAttribute('src')).toBe(fieldThumb('skin.space'));
    expect(change()).toBeNull();
    expect(host.querySelector('[data-testid=f-random]')).toBeNull();
  });

  it('shows all fields and «Випадкове», the one in use marked; a tap picks and closes', () => {
    const onPick = vi.fn();
    render({ onPick });
    act(() => change()?.click());
    for (const f of freeFields()) expect(tile(f), f).not.toBeNull();
    expect(tile('skin.ua')?.getAttribute('aria-pressed')).toBe('true');
    expect(tile('random')?.getAttribute('aria-pressed')).toBe('false');
    act(() => tile('skin.space')?.click());
    expect(onPick).toHaveBeenLastCalledWith({ skin: 'skin.space' });
    expect(document.querySelector('.rl-ov[data-state=open] [data-testid=field-picker]')).toBeNull();
  });

  it('with «Випадкове» on it is the marked one, and the line says so', () => {
    render({ skin: 'skin.fantasy', random: true, onPick: () => undefined });
    expect(host.querySelector('[data-testid=f-random]')?.textContent).toBe('Обрано випадково');
    act(() => change()?.click());
    expect(tile('random')?.getAttribute('aria-pressed')).toBe('true');
    expect(tile('skin.fantasy')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('a host who loses the role loses the open picker for good', () => {
    const onPick = vi.fn();
    render({ onPick });
    act(() => change()?.click());
    render();
    render({ onPick });
    expect(document.querySelector('.rl-ov[data-state=open] [data-testid=field-picker]')).toBeNull();
  });
});
