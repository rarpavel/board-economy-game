// @vitest-environment jsdom
/** Spec §25 З942–З943: a match on the device beside the rest of the game: the hub's cards, the field, its own words. */
import { act, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENGINE_VERSION } from '@rollisle/engine';
import { TOKENS } from '../app/endpoint.ts';
import { deviceStorage, resetStoragesForTest, tabStorage } from '../app/storage.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { MatchMenu } from '../match/MatchMenu.tsx';
import { lastMatchId, noteLastMatch } from '../net/connection.ts';
import { HubStage, hubStill } from '../screens/HubStage.tsx';
import { FieldPicker } from '../skin/FieldPicker.tsx';
import { DEVICE_MATCH_KEY } from './deviceMatch.ts';

const fieldOnDevice = vi.hoisted(() => vi.fn<(own: string) => Promise<string>>());
const matchOn = vi.hoisted(() => ({ value: false }));
vi.mock('../screens/ReturnBanner.tsx', () => ({
  ReturnBanner: ({ onShown }: { onShown?: (shown: boolean) => void }) => {
    useEffect(() => onShown?.(matchOn.value), [onShown]);
    return null;
  },
}));
vi.mock('../offline/field.ts', () => ({ fieldOnDevice }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  resetStoragesForTest(null, null);
  matchOn.value = false;
  document.documentElement.dataset['motion'] = 'none';
  vi.stubGlobal('innerWidth', 1366);
  vi.stubGlobal('innerHeight', 768);
  vi.spyOn(TOKENS, 'get').mockResolvedValue(null);
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new Error('offline')));
  fieldOnDevice.mockImplementation((own) => Promise.resolve(own));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset['motion'];
});

const at = (id: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const show = (node: ReactNode): Promise<void> =>
  act(async () => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));
const hub = async (notice: 'network' | null = 'network', onLine = false): Promise<void> => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine);
  const { Home } = await import('../screens/Home.tsx');
  await show(
    <Home
      notice={notice}
      busy={false}
      onCreate={() => undefined}
      onJoin={() => undefined}
      onSolo={() => undefined}
      onChallenge={() => undefined}
      onDevice={() => undefined}
      onReturn={() => undefined}
    />,
  );
};
const keepMatch = (): void =>
  deviceStorage().setItem(
    DEVICE_MATCH_KEY,
    JSON.stringify({
      v: 1,
      engine: ENGINE_VERSION,
      matchId: 'device-x',
      state: { round: 7, status: 'playing' },
    }),
  );

describe('the hub without a network (З942)', () => {
  it('says it once: the offer takes the place of «Немає зв’язку» and is heard', async () => {
    await hub();
    expect(at('notice')).toBeNull();
    expect(at('device-offer')?.getAttribute('role')).toBe('alert');
  });

  it('without a failure the offer is only a hint', async () => {
    await hub(null);
    expect(at('device-offer')?.getAttribute('role')).toBe('status');
  });

  it('beside an unfinished match nothing else says it, so the notice stays', async () => {
    keepMatch();
    await hub();
    expect(at('device-offer')).toBeNull();
    expect(at('notice')).not.toBeNull();
  });

  it('names the field the match will be on when the own one is not on the device', async () => {
    fieldOnDevice.mockResolvedValue('skin.reef');
    await hub(null);
    expect(at('device-note')?.textContent).toContain('партія піде на полі «Ліхтарний риф»');
  });

  it('says nothing about the field when the own one is there', async () => {
    await hub(null);
    expect(at('device-note')?.textContent).not.toContain('партія піде на полі');
  });
});

describe('the unfinished match beside one on the server (З942)', () => {
  it.each([
    ['after «Грати», so the button stays on a phone', true, true, true],
    ['first without a network: the other one cannot be reached', true, false, false],
    ['first when nothing waits on the server', false, true, false],
  ])('%s', async (_, waits, onLine, after) => {
    vi.stubGlobal('innerWidth', 360);
    vi.stubGlobal('innerHeight', 640);
    matchOn.value = waits;
    keepMatch();
    await hub(null, onLine);
    const place = at('hub-play')?.compareDocumentPosition(at('device-saved') as HTMLElement) ?? 0;
    expect((place & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(after);
  });
});

describe('pictures that did not come (З942)', () => {
  const fail = (img: Element | null | undefined): void =>
    act(() => void img?.dispatchEvent(new Event('error')));

  it('the hub shows the small picture of the same field, then plain water', async () => {
    await show(<HubStage still={hubStill('skin.reef')} />);
    const island = (): HTMLImageElement | null => host.querySelector('img.hub-island');
    expect(island()?.src).toContain('hub/still.webp');
    fail(island());
    expect(island()?.src).toContain('hub/thumb.webp');
    fail(island());
    expect(island()).toBeNull();
    // What drifts around it goes in a pair: both boats are one file.
    const drift = host.querySelectorAll('.hub-drift');
    expect(drift).toHaveLength(4);
    fail(drift[0]?.querySelector('img'));
    expect(host.querySelectorAll('.hub-drift')).toHaveLength(2);
  });

  it('the picker keeps a plain tile', async () => {
    await show(<FieldPicker skin="skin.reef" random={false} testId="field" />);
    fail(host.querySelector('img.field-art'));
    expect(host.querySelector('img.field-art')).toBeNull();
    expect(host.querySelector('span.field-art')).not.toBeNull();
  });
});

describe('the match speaks of itself (З943)', () => {
  it.each([
    [true, false],
    [false, true],
  ])('«Здатися» on the device (%s) speaks of XP: %s', async (device, xp) => {
    await show(
      <MatchMenu
        config={null}
        playing
        running
        device={device}
        onSurrender={() => undefined}
        onLeave={() => undefined}
      />,
    );
    act(() => at('menu-open')?.click());
    const give = [...(at('match-menu')?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent.trim() === 'Здатися',
    );
    act(() => give?.click());
    const words = at('match-confirm')?.textContent ?? '';
    expect(words).toContain('Останнє місце, майно піде на аукціон');
    expect(words.includes('XP')).toBe(xp);
  });

  it('a report names the match on the device, not the room before it', () => {
    noteLastMatch(tabStorage(), 'room-match');
    noteLastMatch(tabStorage(), 'device-match');
    expect(lastMatchId(tabStorage())).toBe('device-match');
  });
});
