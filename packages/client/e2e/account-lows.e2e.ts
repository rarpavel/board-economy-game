/**
 * Scenario audit r2 group 6 L2, L3, L4 on a 360×640 phone (Ukrainian) and desktop (English): the transfer code says
 * «10 хвилин», the email form says why and that a 6-digit code comes, the nick field is «Новий нік».
 */
import { expect, test, type Page } from '@playwright/test';

const CASES = [
  {
    name: 'phone uk',
    viewport: { width: 360, height: 640 },
    lang: 'Українська',
    next: 'Далі',
    transfer: 'Перейти на інший пристрій',
    valid: 'Діє 10 хвилин',
    save: 'Зберегти прогрес',
    why: 'код із 6 цифр',
    nickEdit: 'Змінити нік',
    nickNew: 'Новий нік',
  },
  {
    name: 'desktop en',
    viewport: { width: 1440, height: 900 },
    lang: 'English',
    next: 'Next',
    transfer: 'Move to another device',
    valid: 'Valid for 10 minutes',
    save: 'Save progress',
    why: '6-digit code',
    nickEdit: 'Change nickname',
    nickNew: 'New nickname',
  },
] as const;

async function onboard(page: Page, c: (typeof CASES)[number]): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: c.lang }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: c.next }).click();
  await expect(page.getByTestId('nick')).toBeVisible();
  await page.getByRole('button', { name: c.next }).click();
  await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
}

for (const c of CASES) {
  test(`account and transfer say what they mean (${c.name})`, async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: c.viewport,
    });
    try {
      const page = await context.newPage();
      await onboard(page, c);
      await page.getByTestId('open-settings').click();
      await page.getByRole('button', { name: c.transfer }).click();
      await expect(page.getByTestId('transfer-code')).toContainText(c.valid);
      await page.screenshot({ path: test.info().outputPath(`transfer-${c.viewport.width}.png`) });

      await page.goBack();
      await page.getByTestId('open-profile').click();
      await page.getByRole('button', { name: c.nickEdit }).click();
      await expect(page.getByTestId('nick-form')).toContainText(c.nickNew);
      await page.getByRole('button', { name: c.save }).click();
      await expect(page.getByTestId('link-email-why')).toContainText(c.why);
      await page.getByTestId('link-email-why').scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`account-${c.viewport.width}.png`) });
    } finally {
      await context.close();
    }
  });
}
