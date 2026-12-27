// @vitest-environment jsdom
/** Clarity audit r4 M16 (spec §25 З442): the transfer code large, with «Копіювати», and where to type it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { TransferSession } from './TransferSession.tsx';

const transferCode = vi.hoisted(() => vi.fn());
vi.mock('../app/endpoint.ts', () => ({
  ENDPOINT: 'http://test',
  TOKENS: { get: async () => 'tok', set: async () => undefined, clear: async () => undefined },
}));
vi.mock('../net/sessionTransfer.ts', async (real) => ({
  ...(await real<typeof import('../net/sessionTransfer.ts')>()),
  requestTransferCode: transferCode,
}));
vi.mock('../net/sessionMoved.ts', () => ({ watchTransfer: () => undefined }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const writeText = vi.fn(async () => undefined);
beforeEach(() => {
  localStorage.clear();
  transferCode.mockReset();
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid=${id}]`);
const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

describe('transfer code', () => {
  it('shows the code large, copies it and says where to enter it', async () => {
    transferCode.mockResolvedValue({ ok: true, code: 'B4JB3X', expiresAt: new Date() });
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TransferSession />
        </I18nProvider>,
      ),
    );
    await flush();
    await act(async () => q('transfer-settings')?.querySelector('button')?.click());
    await flush();
    expect(q('transfer-code-big')?.textContent).toBe('B4JB3X');
    expect(q('transfer-code')?.textContent).toContain('Код: B4JB3X.');
    expect(q('transfer-where')?.textContent).toContain('«Переношу гру зі старого пристрою»');
    const copy = q('transfer-copy');
    expect(copy?.textContent).toBe('Копіювати');
    await act(async () => copy?.click());
    await flush();
    expect(writeText).toHaveBeenCalledWith('B4JB3X');
    expect(q('transfer-copy')?.textContent).toBe('Скопійовано');
  });
});
