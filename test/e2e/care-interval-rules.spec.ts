import { expect, test } from '@playwright/test';

test('shows interval waiting time and upcoming window from care history and keeps completion accessible at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-04-30T21:00:00Z'));
  await page.goto('/tasks?plotId=dacha');
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  const waitingGroup = plan.getByRole('button', { name: /Ожидают погоды/ });
  await expect(waitingGroup).toContainText('1');
  await waitingGroup.click();

  await plan.getByRole('link', { name: /Обработка яблони/ }).click();
  await expect(page).toHaveURL(/\/tasks\/system-treat-apples$/);
  await expect(
    page.getByRole('heading', { name: 'Проверка интервала' }),
  ).toBeVisible();
  await expect(
    page.getByText('Не раньше 4 мая, 10:45 (по времени участка)', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText('Ближайшее подходящее окно: 5–7 мая', { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  await page.getByRole('button', { name: 'Отметить выполненной' }).click();
  const completionDialog = page.getByRole('dialog', {
    name: 'Записать обработку',
  });
  await expect(completionDialog).toBeVisible();
  await completionDialog
    .getByRole('button', { name: 'Отмена', exact: true })
    .click();
  await expect(completionDialog).toBeHidden();
});

test('places repeat treatment in weather-open after interval elapses and records completion in history at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-05-05T06:00:00Z'));
  await page.goto('/tasks?plotId=dacha');
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  const openGroup = plan.getByRole('button', { name: /Подходящее время/ });
  const waitingGroup = plan.getByRole('button', { name: /Ожидают погоды/ });
  await expect(openGroup).toContainText('2');
  await expect(waitingGroup).toContainText('0');

  await openGroup.click();
  await plan.getByRole('link', { name: /Обработка яблони/ }).click();
  await expect(
    page.getByText(/Минимальный интервал после предыдущей обработки выдержан/),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Отметить выполненной' }).click();
  const completionDialog = page.getByRole('dialog', {
    name: 'Записать обработку',
  });
  await completionDialog.getByLabel('Препарат', { exact: true }).fill('Скор');
  await completionDialog
    .getByLabel('Дозировка', { exact: true })
    .fill('2 мл на 10 л воды');
  await completionDialog
    .getByRole('button', { name: 'Сохранить', exact: true })
    .click();
  await expect(completionDialog).toBeHidden();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'историю ухода', exact: true }).click();
  await expect(page).toHaveURL(/\/plots\/dacha\/history$/);
  const history = page.getByRole('dialog', {
    name: 'История ухода',
    exact: true,
  });
  const rows = history.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText('Скор · 2 мл на 10 л воды');
  await expect(rows.nth(1)).toContainText('Яблоня Антоновка · у забора');
  await expect(rows.nth(1)).toContainText('5 мая 2026');
  await expect(
    history.getByRole('button', { name: 'Записать работу' }),
  ).toHaveCount(0);
});
