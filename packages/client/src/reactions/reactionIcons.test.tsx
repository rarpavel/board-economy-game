// @vitest-environment jsdom
/** Round-2 audit u1 M7, u5 L1: the 8 emoji are icons of the game's set, each with a name in both locales. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EMOJI_IDS } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { uk } from '../i18n/uk.ts';
import { en } from '../i18n/en.ts';
import { ICON_NAMES } from '../ui/icon/index.ts';
import { EMOJI_ICONS, isEmoji } from './reactions.ts';
import { ReactionPicker } from './ReactionPicker.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('reaction icons', () => {
  it('every emoji id has an icon of the set and a name in UK and EN', () => {
    for (const id of EMOJI_IDS) {
      expect(isEmoji(id)).toBe(true);
      expect(ICON_NAMES).toContain(EMOJI_ICONS[id]);
      expect(uk[id], id).toBeTruthy();
      expect(en[id], id).toBeTruthy();
    }
    expect(isEmoji('qp.gg')).toBe(false);
  });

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

  it('the picker draws icons named for screen readers, no emoji characters', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ReactionPicker onReact={() => undefined} open />
        </I18nProvider>,
      ),
    );
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('.reaction-row.emoji button')];
    expect(buttons).toHaveLength(EMOJI_IDS.length);
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toContain('Свято');
    for (const b of buttons) {
      expect(b.querySelector('svg.rl-icon')).not.toBeNull();
      expect(b.textContent).toBe('');
    }
  });
});
