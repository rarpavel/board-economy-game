/* Playwright check for spike #10 (docs/adr/0007). Needs a global playwright install:
 * pnpm --filter @rollisle/client spike:plan:build
 * NODE_PATH=$(npm root -g) node packages/client/spikes/plan-dom/check.cjs packages/client/dist/spike-plan
 */
/* global require, process, console, document */
/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script run outside the workspace build */
const { chromium, devices } = require('playwright');
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const root = process.argv[2];
const server = http
  .createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const f = path.join(root, p);
    if (!fs.existsSync(f)) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' });
    fs.createReadStream(f).pipe(res);
  })
  .listen(4173);
const out = {};
const focused = (page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    return e ? `${e.tagName.toLowerCase()}:${(e.textContent || '').trim().slice(0, 60)}` : null;
  });
(async () => {
  const browser = await chromium.launch();
  // Desktop
  let page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('http://localhost:4173/');
  await page.waitForSelector('canvas');
  await page.waitForTimeout(300);
  const tabs = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    tabs.push(await focused(page));
  }
  out.tabOrder = tabs;
  out.pixiOverlayAfterTab = await page.evaluate(() =>
    [...document.body.children].map(
      (e) => e.tagName + (e.id ? '#' + e.id : '') + (e.title ? '[' + e.title + ']' : ''),
    ),
  );
  // Enter on body -> primary action (roll)
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Enter');
  out.afterEnterOnBody = {
    polite: await page.locator('[aria-live=polite]').innerText(),
    focused: await focused(page),
  };
  // Focus end turn via Tab and press Space
  await page.locator('button[data-action=end]').focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(1800);
  out.afterBotTurn = {
    polite: await page.locator('[aria-live=polite]').innerText(),
    assertive: await page.locator('[aria-live=assertive]').innerText(),
    focused: await focused(page),
  };
  // Field: arrows + Enter opens card, Esc returns focus
  await page.locator('#plan section:nth-of-type(2) button[tabindex="0"]').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const cellFocused = await focused(page);
  await page.screenshot({ path: path.join(root, 'desktop-focus.png') });
  await page.keyboard.press('Enter');
  out.cardOpen = {
    open: await page.locator('dialog').evaluate((d) => d.open),
    focused: await focused(page),
    title: await page.locator('#cell-card-title').innerText(),
  };
  await page.keyboard.press('Escape');
  out.cardClosed = {
    open: await page.locator('dialog').evaluate((d) => d.open),
    focusedBefore: cellFocused,
    focusedAfter: await focused(page),
  };
  await page.locator('#plan section:nth-of-type(2) button').nth(12).focus();
  await page.keyboard.press('Space');
  out.spaceOpensCard = await page.locator('dialog').evaluate((d) => d.open);
  await page.keyboard.press('Escape');
  out.ariaSnapshot = await page.locator('body').ariaSnapshot();
  out.canvasInTree = /canvas|img/.test(out.ariaSnapshot);
  out.errors = errors;
  await page.close();
  // Mobile emulation: Pixi default a11y vs removed
  for (const dev of ['iPhone 13', 'Pixel 7']) {
    for (const q of ['', '?pixiA11y=1']) {
      const ctx = await browser.newContext({ ...devices[dev] });
      const p = await ctx.newPage();
      await p.goto('http://localhost:4173/' + q);
      await p.waitForSelector('canvas');
      await p.waitForTimeout(200);
      out[`${dev}${q}`] = await p.evaluate(() =>
        [...document.querySelectorAll('body > button')].map((b) => ({
          title: b.title,
          tabbable: b.tabIndex >= 0,
        })),
      );
      if (dev === 'iPhone 13' && q === '')
        await p.screenshot({ path: path.join(root, 'iphone.png') });
      await ctx.close();
    }
  }
  // Desktop with Pixi a11y kept: Tab activates overlay
  page = await browser.newPage();
  await page.goto('http://localhost:4173/?pixiA11y=1');
  await page.waitForSelector('canvas');
  await page.keyboard.press('Tab');
  out.desktopPixiA11yTab = await page.evaluate(() =>
    [...document.body.children].map((e) => e.tagName + (e.id ? '#' + e.id : '')),
  );
  await browser.close();
  server.close();
  console.log(JSON.stringify(out, null, 1));
})();
