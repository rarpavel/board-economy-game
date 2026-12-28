import { expect, type CDPSession, type Page } from '@playwright/test';

/**
 * A finger's double tap, 100 ms apart by the events' own times. `touchscreen.tap` twice left the gap to the runner: a
 * busy one stretched it past the gesture's 300 ms (313 ms and more measured), which is two taps.
 *
 * The page handles the first tap's click before the second tap comes, as with a finger; sent at once, both clicks come
 * after the second release. The browser gives no click for a tap that stops a fling (right after a drag), so that wait
 * is bounded. `lateMs` holds the second tap back further, as a busy page does; its own time stays 100 ms.
 */
export async function doubleTap(
  page: Page,
  cdp: CDPSession,
  p: { readonly x: number; readonly y: number },
  lateMs = 0,
): Promise<void> {
  const selected = (): Promise<unknown> =>
    page.evaluate(() =>
      (
        window as unknown as { __rollisleBoard: { selectedCell: () => unknown } }
      ).__rollisleBoard.selectedCell(),
    );
  const tap = async (at: number): Promise<void> => {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: p.x, y: p.y, id: 0 }],
      timestamp: at,
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
      timestamp: at + 0.02,
    });
  };
  const before = await selected();
  const t = Date.now() / 1000;
  await tap(t);
  await expect
    .poll(selected, { intervals: [10], timeout: 1000 })
    .not.toBe(before)
    .catch(() => undefined);
  if (lateMs > 0) await page.waitForTimeout(lateMs);
  await tap(t + 0.1);
}
