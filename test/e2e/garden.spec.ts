import { expect, test } from '@playwright/test';

test('открывает сад и основную навигацию', async ({ page }) => {
  await page.goto('/garden');

  await expect(
    page.getByRole('heading', { name: 'Мой сад', exact: true }),
  ).toBeVisible();

  for (const name of ['Мой сад', 'Задачи', 'Помощь']) {
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
  }
});
