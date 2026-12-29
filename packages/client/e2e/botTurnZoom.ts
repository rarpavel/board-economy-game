import { expect, type Page } from '@playwright/test';

interface Watch {
  lowest: number;
  samples: number;
  /** «Центрувати» was on the page at the last sample. */
  centre: boolean;
  /** The bot's turn was seen and is over. */
  done: boolean;
}

/**
 * Watches the board's zoom through the next bot turn, from inside the page: every question from the test takes up to a
 * second on a slow runner, and a bot's turn of a few seconds went by between two of them (issue 341). Samples are taken
 * every 100 ms while the state gives the turn to somebody other than `seat`, from the first one over 1.1 on. With `press`, «+» is pressed
 * as that turn begins: a zoom by hand.
 */
export async function watchBotTurnZoom(
  page: Page,
  seat: string | null,
  press = false,
): Promise<() => Promise<Omit<Watch, 'done'>>> {
  await page.evaluate(
    ([me, zoomIn]) => {
      const w = window as unknown as {
        __rollisleBoard?: { zoom: () => number };
        __botTurnZoom?: Watch;
      };
      const watch: Watch = { lowest: Infinity, samples: 0, centre: false, done: false };
      w.__botTurnZoom = watch;
      let pressed = !zoomIn;
      const id = setInterval(() => {
        const row = document.querySelector('[data-testid="player"][aria-current="step"]');
        if (row !== null && row.getAttribute('data-seat') !== me) {
          const z = w.__rollisleBoard?.zoom() ?? 0;
          if (!pressed) {
            pressed = true;
            document.querySelector<HTMLElement>('[data-key=zoomIn]')?.click();
          }
          if (watch.samples === 0 && z <= 1.1) return;
          watch.lowest = Math.min(watch.lowest, z);
          watch.samples += 1;
          watch.centre = document.querySelector('[data-testid=zoom-centre]') !== null;
        } else if (watch.samples > 0) {
          watch.done = true;
          clearInterval(id);
        }
      }, 100);
    },
    [seat, press] as const,
  );
  const read = (): Promise<Watch | undefined> =>
    page.evaluate(() => (window as unknown as { __botTurnZoom?: Watch }).__botTurnZoom);
  return async () => {
    await expect.poll(async () => (await read())?.done, { timeout: 110_000 }).toBe(true);
    const { lowest = 0, samples = 0, centre = false } = (await read()) ?? {};
    return { lowest, samples, centre };
  };
}
