import { expect, type Page } from '@playwright/test';

/** Where cell 0 stands on the page now. */
function cellZero(page: Page): Promise<string> {
  return page.evaluate(() =>
    JSON.stringify(
      (
        window as unknown as { __rollisleBoard: { cellOnPage: (i: number) => unknown } }
      ).__rollisleBoard.cellOnPage(0),
    ),
  );
}

/**
 * Waits until the camera rests. It also eases with the board's motion `idle`: when the bar with «Кинути» comes up, the
 * board's safe area changes and the island moves up to 165 px (boardEvents `easeCamera`, `data-camera`). A cell read
 * before that is not where the tap lands.
 */
export async function cameraAtRest(page: Page): Promise<void> {
  let last = '';
  let same = 0;
  await expect
    .poll(
      async () => {
        const still = await page.getByTestId('match').getAttribute('data-camera');
        const now = await cellZero(page);
        same = still === 'still' && now === last ? same + 1 : 0;
        last = now;
        return same;
      },
      { intervals: [250], timeout: 20_000 },
    )
    .toBeGreaterThanOrEqual(2);
}
