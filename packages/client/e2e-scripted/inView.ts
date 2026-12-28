/**
 * What a player must be able to see and press on an action card, read in the page. Spec §25 З337 (UI re-audit r7):
 * the cards-matrix test asks it of every action card at six screen sizes, with and without the round's event line.
 */
import { expect, test, type Page } from '@playwright/test';

/** `blocked`, as it runs in the page: it may use nothing from this file. */
function readBlocked(sels: readonly string[]): string[] {
  const out: string[] = [];
  for (const sel of sels) {
    const els = Array.from(document.querySelectorAll<HTMLElement>(sel)).filter(
      (e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed',
    );
    if (els.length === 0) out.push(`${sel}: not shown`);
    for (const e of els) {
      const r = e.getBoundingClientRect();
      let [l, t, rt, b] = [
        Math.max(r.left, 0),
        Math.max(r.top, 0),
        Math.min(r.right, innerWidth),
        Math.min(r.bottom, innerHeight),
      ];
      for (let a = e.parentElement; a !== null; a = a.parentElement) {
        const cs = getComputedStyle(a);
        // A box with `display: contents` has no box of its own, so it clips nothing.
        if (cs.display === 'contents') continue;
        if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue;
        const c = a.getBoundingClientRect();
        [l, t, rt, b] = [
          Math.max(l, c.left),
          Math.max(t, c.top),
          Math.min(rt, c.right),
          Math.min(b, c.bottom),
        ];
      }
      const name = `«${(e.textContent ?? '').trim().slice(0, 24)}»`;
      const area = r.width * r.height;
      const seen = Math.max(0, rt - l) * Math.max(0, b - t);
      if (area === 0 || seen < area - 1) {
        out.push(`${name} ${Math.round((100 * seen) / Math.max(area, 1))} % in view`);
        continue;
      }
      const d = Math.min(12, r.width / 4, r.height / 4);
      const points: [number, number][] = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + d, r.top + d],
        [r.right - d, r.top + d],
        [r.left + d, r.bottom - d],
        [r.right - d, r.bottom - d],
      ];
      const over = points
        .map(([x, y]) => document.elementFromPoint(x, y))
        .filter((at) => at === null || !(e.contains(at) || at.contains(e)))
        .map((at) => (at === null ? 'nothing' : `${at.tagName.toLowerCase()}.${at.className}`));
      if (over.length > 0)
        out.push(`${name} covered at ${over.length} of 5 points by ${over.join(', ')}`);
    }
  }
  return out;
}

/**
 * Which elements matching `selectors` are not wholly on the screen or lie under something else: each box clipped by
 * the viewport and every scrolling ancestor must keep all of its area, and its centre and four points near its corners
 * must reach it (inside the rounded corners: hit testing follows the border radius). Every selector must match at
 * least one shown element. Read in one go, since the bids change while an auction runs.
 */
export async function blocked(page: Page, selectors: readonly string[]): Promise<string[]> {
  return page.evaluate(readBlocked, selectors);
}

/**
 * `blocked` for an element that lives only a moment (the room's own end line, D114, about 2 s). On a loaded runner it
 * can come and go between two calls from the test, so the page itself reads it on every frame. Call it before the
 * action that brings the element. Gives the read 300 ms after it shows, or the last one if it goes earlier; null when
 * it did not show in time.
 */
export async function blockedWhileShown(
  page: Page,
  selector: string,
  { timeout }: { readonly timeout: number },
): Promise<string[] | null> {
  const state = `__shown${Date.now()}`;
  const poll = `(() => {
    const read = ${readBlocked.toString()};
    const now = read([${JSON.stringify(selector)}]);
    const was = window.${state};
    if (now.length === 1 && now[0] === ${JSON.stringify(`${selector}: not shown`)})
      return was === undefined ? null : { hidden: was.hidden };
    window.${state} = { since: was?.since ?? performance.now(), hidden: now };
    return performance.now() - window.${state}.since >= 300 ? { hidden: now } : null;
  })()`;
  try {
    const met = await page.waitForFunction(poll, undefined, { polling: 'raf', timeout });
    return ((await met.jsonValue()) as { hidden: string[] }).hidden;
  } catch {
    return null;
  }
}

/**
 * Puts the round's event line where the match renders it (in the HUD band on a phone or tablet, at the top of the
 * turn's tab on a desktop), or takes it away: the scripted dice draw no event before the cards come. A real event
 * line already in place is kept.
 */
export async function eventLine(page: Page, on: boolean): Promise<void> {
  await page.evaluate((show) => {
    for (const e of document.querySelectorAll('[data-e2e-event]')) e.remove();
    if (!show || document.querySelector('[data-testid=global-event]') !== null) return;
    const p = document.createElement('p');
    p.dataset['e2eEvent'] = '';
    p.setAttribute('role', 'status');
    const title = document.createElement('strong');
    title.textContent = 'Ярмарок';
    p.append(title, ' · оренда +20 % на всі об’єкти · до кінця наступного раунду');
    const hud = document.querySelector('.match-hud');
    if (hud !== null) {
      p.className = 'global-banner hud-global';
      hud.append(p);
    } else {
      const turn = document.querySelector('[data-testid=panel-turn]');
      if (turn === null) throw new Error('no HUD band and no turn tab');
      p.className = 'global-banner';
      turn.prepend(p);
    }
  }, on);
}

/** The card's gist and main buttons are in view and reachable, without the event line and with it. */
export async function expectInView(
  page: Page,
  name: string,
  selectors: readonly string[],
): Promise<void> {
  for (const on of [false, true]) {
    await eventLine(page, on);
    const what = `${name}${on ? ', event line' : ''}`;
    try {
      await expect.poll(() => blocked(page, selectors), { message: what }).toEqual([]);
    } catch (e) {
      // The picture of the screen goes with the failure: the list says what is hidden, the picture says by what.
      const path = test.info().outputPath(`${what.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`);
      await page.screenshot({ path });
      await test.info().attach(what, { path, contentType: 'image/png' });
      throw e;
    }
  }
  await eventLine(page, false);
}
