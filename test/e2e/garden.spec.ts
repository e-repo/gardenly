import { expect, test } from '@playwright/test';

test('opens the garden and shows the main navigation', async ({ page }) => {
  await page.goto('/garden');

  await expect(
    page.getByRole('heading', { name: 'Мой сад', exact: true }),
  ).toBeVisible();

  for (const name of ['Мой сад', 'Задачи', 'Помощь']) {
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
  }
});

test('persists plot category accordion state across navigation, reloads, collapse and separate plots', async ({
  page,
}) => {
  await page.goto('/plots/dacha');
  const gardenCategory = page.getByRole('button', { name: /Огород/ });
  const flowersCategory = page.getByRole('button', { name: /Цветы/ });
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'false');

  await gardenCategory.click();
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Томат Бычье сердце')).toBeVisible();

  await page
    .getByRole('link', { name: 'К списку участков', exact: true })
    .click();
  await expect(page).toHaveURL(/\/garden$/);
  await page.getByRole('link').filter({ hasText: 'Дача' }).click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Томат Бычье сердце')).toBeVisible();

  await page.reload();
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Томат Бычье сердце')).toBeVisible();

  await page
    .getByRole('link', { name: 'К списку участков', exact: true })
    .click();
  await page.getByRole('link').filter({ hasText: 'Дом' }).click();
  await expect(page).toHaveURL(/\/plots\/home$/);
  await page.getByRole('link', { name: 'Добавить растение' }).click();
  await page.getByRole('combobox', { name: 'Культура' }).click();
  await page.getByRole('option', { name: 'Роза', exact: true }).click();
  await page.getByRole('combobox', { name: 'Сорт' }).press('Enter');
  await page.getByRole('option', { name: 'Фламентанц', exact: true }).click();
  await page.getByLabel('Год посадки').fill('2020');
  await page
    .getByRole('button', { name: 'Добавить растение', exact: true })
    .click();
  await expect(page).toHaveURL(/\/plots\/home$/);
  await expect(flowersCategory).toHaveAttribute('aria-expanded', 'false');
  await flowersCategory.click();
  await expect(flowersCategory).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Роза Фламентанц')).toBeVisible();

  await page
    .getByRole('link', { name: 'К списку участков', exact: true })
    .click();
  await page.getByRole('link').filter({ hasText: 'Дача' }).click();
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'true');
  await expect(flowersCategory).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Томат Бычье сердце')).toBeVisible();

  await page
    .getByRole('link', { name: 'К списку участков', exact: true })
    .click();
  await page.getByRole('link').filter({ hasText: 'Дом' }).click();
  await expect(flowersCategory).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText('Роза Фламентанц')).toBeVisible();

  await page
    .getByRole('link', { name: 'К списку участков', exact: true })
    .click();
  await page.getByRole('link').filter({ hasText: 'Дача' }).click();
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'true');
  await gardenCategory.click();
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'false');

  await page
    .getByRole('link', { name: 'К списку участков', exact: true })
    .click();
  await page.getByRole('link').filter({ hasText: 'Дача' }).click();
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(gardenCategory).toHaveAttribute('aria-expanded', 'false');
});
