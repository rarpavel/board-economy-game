/**
 * UI re-audit r8 (spec §25 З396): the cards-matrix walk (З337) at larger text. At 130, 150 and 200 % every card that
 * asks a player to act keeps its title and its main buttons on the screen and reachable, with the round's event line
 * and without it. r8 found the low laptop window at 150 % (H1: the auction opened with no bids and no «Пас») and the
 * phone on its side at 130 % (M1) by hand; cards-matrix checks 100 % only.
 *
 * The same room of two and the same cards as cards-matrix. The PR gate (job e2e-scripted) runs 1366×650 at 200 %, the
 * case the audit found worst; the nightly e2e runs every size at every scale (tag `@matrix`).
 */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { blocked, eventLine, expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

/** The room's start on a loaded runner: the pick's 20 s and the match's first frames. */
const SLOW = { timeout: 45_000 };

interface Size {
  readonly width: number;
  readonly height: number;
  /** A phone or a tablet held in the hand: touch, and the mobile viewport. */
  readonly touch: boolean;
}

const SIZES: readonly Size[] = [
  { width: 360, height: 640, touch: true },
  { width: 390, height: 844, touch: true },
  { width: 640, height: 360, touch: true },
  { width: 844, height: 390, touch: true },
  { width: 1024, height: 640, touch: false },
  { width: 1366, height: 650, touch: false },
  { width: 1536, height: 730, touch: false },
  { width: 1920, height: 1080, touch: false },
];

/** Text sizes of «Розмір тексту» (Settings) past 100 %. */
const SCALES = [130, 150, 200] as const;

/** The PR gate's one case; the rest run nightly. */
const GATE = { width: 1366, height: 650, scale: 200 };

const TITLE = (card: string): string => `${card} .rib h3`;

async function player(
  browser: Browser,
  size: Size,
  scale: number,
  contexts: BrowserContext[],
): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    isMobile: size.touch,
    hasTouch: size.touch,
  });
  await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
  contexts.push(context);
  return context.newPage();
}

/** Names the first shown match of `l` for `expectInView`, which reads selectors in the page. */
async function mark(l: Locator, key: string): Promise<void> {
  await l
    .filter({ visible: true })
    .first()
    .evaluate((e, k) => e.setAttribute('data-e2e', k), key);
}

/**
 * Opens the host's trade draft to the friend: the dock's «Обмін» on a phone or tablet; on a desktop the «Обмін» tab,
 * whose list offers a draft to each opponent (seat 1, the friend, comes first).
 */
async function openDraft(page: Page): Promise<boolean> {
  const dock = page.getByRole('button', { name: 'Обмін', exact: true });
  if (await dock.isVisible()) {
    await dock.click();
    return true;
  }
  const tab = page.getByRole('tab', { name: 'Обмін' });
  if (!(await tab.isVisible())) return false;
  await tab.click();
  const partners = page.getByRole('group', { name: 'З ким' }).getByRole('button');
  if ((await partners.count()) > 0) await partners.first().click();
  return true;
}

const tap = (l: Locator): Promise<void> =>
  l
    .first()
    .click({ timeout: 1000 })
    .catch(() => undefined);

for (const size of SIZES)
  for (const scale of SCALES) {
    const label = `${size.width}×${size.height} at ${scale} %`;
    const gate = size.width === GATE.width && size.height === GATE.height && scale === GATE.scale;
    test(
      `${label}: every action card keeps its title and buttons in view, with and without the event line`,
      { tag: gate ? [] : ['@matrix'] },
      async ({ browser }) => {
        test.setTimeout(360_000);
        const contexts: BrowserContext[] = [];
        try {
          const host = await player(browser, size, scale, contexts);
          await host.goto('/');
          await openPlay(host);
          await host.getByRole('button', { name: 'Створити кімнату' }).click();
          const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
          const friend = await player(browser, size, scale, contexts);
          await friend.goto('/');
          await openPlay(friend);
          await friend.getByRole('textbox', { name: 'Код кімнати' }).fill(code);
          await friend.getByRole('button', { name: 'Зайти' }).click();
          await expect(friend.getByTestId('room-code')).toHaveText(code);
          await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
          await host.getByRole('button', { name: 'Старт' }).click();
          // On a loaded runner the pick's own timer can run out first: the room then gives a role, and the match starts.
          for (const p of [host, friend])
            await p
              .locator('.role-card')
              .first()
              .click({ timeout: 20_000 })
              .catch(() => undefined);
          await expect(host.getByTestId('match')).toHaveAttribute('data-seat', '0', SLOW);
          await expect(friend.getByTestId('match')).toHaveAttribute('data-seat', '1', SLOW);

          // Round 1, the host's turn: the buy card, then the auction in the host's and in the friend's eyes.
          await host.getByRole('button', { name: 'Кинути', exact: true }).click(SLOW);
          await expect(host.locator('.buy-card')).toBeVisible(SETTLED);
          await expect(host.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
          await expectInView(host, `${label} buy`, [
            TITLE('.buy-card'),
            '.buy-card .card-actions button',
          ]);
          await host.getByRole('button', { name: 'Не купувати' }).click(SETTLED);
          for (const [p, who] of [
            [host, 'own turn'],
            [friend, 'host’s turn'],
          ] as const) {
            await expect(p.getByTestId('auction')).toBeVisible(SETTLED);
            await expectInView(p, `${label} auction (${who})`, [
              TITLE('[data-testid=auction]'),
              // The high bid and its bidder, or the nominal before the first bid (UI re-audit r7 M1).
              '[data-testid=auction] .auction-top',
              ':is([data-testid=auction] .auction-bids, .dock-bids) button',
            ]);
          }
          for (const p of [host, friend])
            await tap(p.getByTestId('auction').getByRole('button', { name: 'Пас', exact: true }));

          // The rest plays itself until the friend's event card, with «Завершити хід», the draft and the offer on the way.
          const choice = friend.getByTestId('choice-card');
          const seen = { end: false, draft: false, offer: false };
          let bought = false;
          const deadline = Date.now() + 300_000;
          while (Date.now() < deadline && !(await choice.isVisible())) {
            for (const p of [host, friend]) {
              const buyNow = p.getByRole('button', { name: /^Купити за / });
              if (
                (await buyNow.isVisible()) &&
                (await buyNow.getAttribute('aria-disabled').catch(() => 'true')) !== 'true'
              ) {
                await tap(buyNow);
                if (p !== host) continue;
                bought = true;
                // The end of the turn: «Завершити хід», or the line that the room ends it by itself (D114, 2 s).
                const end = host
                  .getByRole('button', { name: 'Завершити хід', exact: true })
                  .or(host.getByTestId('auto-end'));
                if (!seen.end) {
                  // On a loaded runner the room's own end line (D114, about 2 s) can come and go between two reads,
                  // or before the first (CI, PR 894). The turn is checked when one of the two is met; a later buy
                  // in the walk gives another chance, and the walk's end asks that it was met at least once.
                  // The event line goes in before the wait, so the read of the 2 s line follows the wait at once.
                  await eventLine(host, true);
                  const met = await expect(end.filter({ visible: true }).first())
                    .toBeVisible(SETTLED)
                    .then(() => true)
                    .catch(() => false);
                  const button = host.getByRole('button', { name: 'Завершити хід', exact: true });
                  if (met && (await button.isVisible())) {
                    await eventLine(host, false);
                    await mark(button, 'end');
                    await expectInView(host, `${label} end of the turn`, ['[data-e2e=end]']);
                    seen.end = true;
                  } else if (met) {
                    const hidden = await blocked(host, ['[data-testid=auto-end]']);
                    await eventLine(host, false);
                    const gone =
                      hidden.length === 1 && hidden[0] === '[data-testid=auto-end]: not shown';
                    if (!gone) {
                      expect(hidden, `${label} end of the turn`).toEqual([]);
                      seen.end = true;
                    }
                  } else await eventLine(host, false);
                }
                continue;
              }
              const pass = p
                .getByTestId('auction')
                .getByRole('button', { name: 'Пас', exact: true });
              if (await pass.isVisible()) {
                await tap(pass);
                continue;
              }
              // The host's first holding goes to the friend before the host's next roll.
              if (
                p === host &&
                bought &&
                !seen.offer &&
                (await host.getByRole('button', { name: 'Кинути', exact: true }).isVisible()) &&
                (await openDraft(host))
              ) {
                const draft = host.getByTestId('trade-draft');
                await expect(draft).toBeVisible(SETTLED);
                const holdings = draft.getByRole('group', { name: 'Даєш' }).locator('[data-cell]');
                if ((await holdings.count()) > 0) {
                  await holdings.first().click();
                  const price = (await holdings.first().textContent()) ?? '';
                  await draft
                    .getByTestId('trade-get-cash')
                    .fill(String(Number(price.split('·')[1]?.replace(/\D/g, ''))));
                  await mark(draft.getByRole('button', { name: 'Надіслати' }), 'send');
                  // The draft's gist is the line that names what goes each way (З290): its title may scroll away in
                  // the desktop tab, under «З ким».
                  await expectInView(host, `${label} trade draft`, [
                    '[data-testid=trade-picked]',
                    '[data-e2e=send]',
                  ]);
                  seen.draft = true;
                  await draft.getByRole('button', { name: 'Надіслати' }).click();
                  const incoming = friend.getByTestId('trade-incoming');
                  await expect(incoming).toBeVisible(SETTLED);
                  await expectInView(friend, `${label} incoming offer`, [
                    TITLE('[data-testid=trade-incoming]'),
                    '[data-testid=trade-incoming] .trade-actions button',
                  ]);
                  seen.offer = true;
                  await incoming.getByRole('button', { name: 'Відхилити' }).click();
                  await expect(incoming).toHaveCount(0, SETTLED);
                } else {
                  await draft.getByRole('button', { name: 'Скасувати' }).click();
                }
              }
              await tap(
                p.getByRole('button', { name: /^(Кинути|Кинути ще|Завершити хід|Сплатити.*)$/ }),
              );
            }
            await host.waitForTimeout(200);
          }
          expect(seen, `${label}: cards met on the way`).toEqual({
            end: true,
            draft: true,
            offer: true,
          });
          await expect(choice).toBeVisible();
          await expectInView(friend, `${label} event card with a choice (own turn)`, [
            TITLE('[data-testid=choice-card]'),
            '[data-testid=choice-card] .choice-options button',
          ]);
          // On a desktop the host may still be in the «Обмін» tab since the offer; the friend's card is in «Хід».
          const turnTab = host.getByRole('tab', { name: 'Хід' });
          if (await turnTab.isVisible()) await turnTab.click();
          await expect(host.getByTestId('choice-card')).toBeVisible();
          await expectInView(host, `${label} event card with a choice (friend’s turn)`, [
            TITLE('[data-testid=choice-card]'),
          ]);
        } finally {
          for (const c of contexts) await c.close();
        }
      },
    );
  }
