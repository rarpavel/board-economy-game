/**
 * Issue 108 (З770): axe-core over a screen as the player sees it, with the WCAG 2.1 A and AA rules. axe leaves its
 * experimental rules out by default, so those with a WCAG tag are switched on here, except `p-as-heading`: it takes a
 * value in bold type (the room code, the highest bid) for a heading. Nothing on the page is left out: a violation is
 * fixed, or it is named in docs/a11y/wcag-report.md.
 * axe reads the DOM, so it says nothing about the board's canvas (the «План» layer speaks for it) and cannot decide
 * the contrast of text over a picture or a gradient; the report says which test covers those.
 */
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const WCAG_21_AA = {
  runOnly: { type: 'tag' as const, values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
  rules: {
    'css-orientation-lock': { enabled: true },
    'table-fake-caption': { enabled: true },
    'td-has-header': { enabled: true },
  },
};
/** A browser that stops drawing frames never ends an animation: scan anyway, so the failure names the screen. */
const ANIMATIONS_MS = 5_000;

/** Soft, so one run names the violations of every screen on the way and not only the first one's. */
export async function expectNoAxeViolations(page: Page, where: string): Promise<void> {
  // Mid-animation colours are blends: wait for every animation that ends by itself.
  await page.evaluate((ms) => {
    const ended = Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    );
    return Promise.race([ended.then(() => undefined), new Promise((r) => setTimeout(r, ms))]);
  }, ANIMATIONS_MS);
  const { violations } = await new AxeBuilder({ page }).options(WCAG_21_AA).analyze();
  const found = violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}\n    ${n.failureSummary ?? ''}`),
  );
  expect.soft(found, `${where}: axe violations`).toEqual([]);
}
