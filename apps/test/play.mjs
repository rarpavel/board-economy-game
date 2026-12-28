/** The first steps of a new player, the same in every shell: language, age, name, then the first match against bots. */
export async function startFirstMatch(page) {
  const language = page.getByRole('button', { name: 'Українська' });
  // A site older than the shell takes it for a messenger's browser and asks to leave it first (packages/client, webview.ts).
  const stay = page.getByRole('button', { name: /^(Continue here|Продовжити тут)$/ });
  await language.or(stay).first().waitFor({ timeout: 60_000 });
  if (await stay.isVisible()) {
    console.log('note: the site does not know the app yet');
    await stay.click();
  }
  await language.click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByTestId('nick').waitFor();
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
  // The bots pick their roles in about 3 s, so on a slow device the role card may be gone before the page draws it: the
  // goal card, which waits for the player, says as well that the match is on.
  await page
    .getByTestId('first-role')
    .or(page.getByTestId('goal-card'))
    .first()
    .waitFor({ timeout: 60_000 });
}

/** After a restart: the hub or the match again, not the first steps. */
export async function keptGuest(page) {
  await page
    .getByTestId('hub-play')
    .or(page.locator('.hub-side'))
    .or(page.getByTestId('board-slot'))
    .first()
    .waitFor({ timeout: 60_000 });
  check((await page.getByTestId('onboarding').count()) === 0, 'the guest is kept after a restart');
}

/** @param {boolean} ok @param {string} what */
export function check(ok, what) {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`ok: ${what}`);
}

/** Polls, because the shell changes state outside the page. */
export async function until(probe, what, ms = 30_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await probe()) return console.log(`ok: ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`FAILED: ${what}`);
}
