/** The first steps of a new player, the same in every shell: language, age, name, then the first match against bots. */
export async function startFirstMatch(page) {
  await page.getByRole('button', { name: 'Українська' }).click({ timeout: 60_000 });
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByTestId('nick').waitFor();
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
  await page.getByTestId('first-role').waitFor({ timeout: 60_000 });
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
