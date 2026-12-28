/**
 * Spec §25 З580: the soundtrack in a real browser. Its code loads only once the player's first gesture lets sound
 * start; it plays in the hub, the music volume at 0 ends it, and the page raises no error.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the soundtrack loads after the first gesture and stops with the music at 0', async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const loaded: string[] = [];
    page.on('request', (r) => {
      if (/\/audio\/(soundtrack|score\/)/.test(r.url())) loaded.push(new URL(r.url()).pathname);
    });
    const playing = () =>
      page.evaluate(async () => {
        const path = '/src/audio/engine.ts';
        const { audio } = (await import(/* @vite-ignore */ path)) as {
          audio: () => { soundtrackPlaying: string | null };
        };
        return audio().soundtrackPlaying;
      });
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await expect.poll(playing).toBe('skin.ua');
    expect(loaded.some((p) => p.endsWith('/score/ua.ts'))).toBe(true);
    expect(loaded.some((p) => p.endsWith('/score/island.ts'))).toBe(false);

    await page.evaluate(async () => {
      const path = '/src/audio/settings.ts';
      const { soundStore } = (await import(/* @vite-ignore */ path)) as {
        soundStore: () => { set: (s: { music: number }) => void };
      };
      soundStore().set({ music: 0 });
    });
    expect(await playing()).toBeNull();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
