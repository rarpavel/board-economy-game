// @vitest-environment jsdom
/** Scenario audit r1 group 7 H3: the timed role pick takes a free keyboard focus on its first role. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { RolePick } from './RolePick.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  roles: {
    builder: { id: 'builder', upgradeDiscountBp: 1500 },
    traveler: { id: 'traveler', passStartExtra: 30 },
  },
} as unknown as Config;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

const render = (): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <RolePick
          roles={['builder', 'traveler']}
          config={config}
          busy={false}
          newcomerRoom={false}
          skin={null}
          deadline={null}
          onPick={() => undefined}
        />
      </I18nProvider>,
    ),
  );

describe('role pick focus', () => {
  it('moves a free focus (the page body) to the first role', () => {
    (document.activeElement as HTMLElement | null)?.blur();
    render();
    const first = document.querySelector('.role-card');
    expect(first).not.toBeNull();
    expect(document.activeElement).toBe(first);
  });

  it('leaves focus where the player put it', () => {
    const other = document.createElement('button');
    document.body.append(other);
    other.focus();
    render();
    expect(document.activeElement).toBe(other);
  });
});
