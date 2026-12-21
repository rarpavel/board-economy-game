/**
 * UI redesign M2/M4b: in every layout «Здатися» and «Вийти» are in the match menu «☰» and ask in a modal first.
 * `ask` opens the menu and presses the item; `confirmExit` also confirms the modal.
 */
import { expect, type Page } from '@playwright/test';

export async function ask(page: Page, item: 'Здатися' | 'Вийти'): Promise<void> {
  const menu = page.getByTestId('match-menu');
  if (!(await menu.isVisible())) await page.getByTestId('menu-open').click();
  await menu.getByRole('button', { name: item, exact: true }).click();
  await expect(page.getByTestId('match-confirm')).toBeVisible();
}

export async function confirmExit(page: Page, item: 'Здатися' | 'Вийти'): Promise<void> {
  await ask(page, item);
  await page.getByTestId('match-confirm-confirm').click();
}

/** Opens the match menu (its settings rows: «Анімації», sound, labels). */
export async function openMenu(page: Page): Promise<void> {
  await page.getByTestId('menu-open').click();
  await expect(page.getByTestId('match-menu')).toBeVisible();
}
