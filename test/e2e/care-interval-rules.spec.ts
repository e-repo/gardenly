import { expect, test, type Page } from '@playwright/test';

async function recordManualAppleTreatment(
  page: Page,
  dayLabel: RegExp,
  previousMonth = false,
): Promise<void> {
  await page.getByRole('link', { name: 'Мой сад', exact: true }).click();
  await page.getByRole('link', { name: /Дача/ }).click();
  await page
    .getByRole('group', { name: 'Действия экрана' })
    .getByRole('link', { name: 'История ухода' })
    .click();
  const history = page.getByRole('dialog', {
    name: 'История ухода',
    exact: true,
  });
  await expect(
    history.getByRole('heading', { name: 'История ухода' }),
  ).toBeVisible();

  await history.getByRole('button', { name: 'Записать работу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Записать работу' });
  await dialog.getByRole('combobox', { name: /Вид работы/ }).press('Enter');
  await page.getByRole('option', { name: 'Обработка' }).click();
  await dialog.getByRole('combobox', { name: /Посадка/ }).press('Enter');
  await page
    .getByRole('option', { name: 'Яблоня Антоновка · у забора' })
    .click();

  await dialog.getByLabel('Дата', { exact: true }).click();
  const calendar = page.getByRole('dialog', { name: 'Выбор даты' });
  if (previousMonth) {
    await calendar.getByRole('button', { name: 'Предыдущий месяц' }).click();
  }
  await calendar.getByRole('button', { name: dayLabel }).click();

  await dialog.getByLabel('Препарат', { exact: true }).fill('Скор');
  await dialog
    .getByLabel('Дозировка', { exact: true })
    .fill('2 мл на 10 л воды');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(history.getByRole('listitem')).toHaveCount(4);
  await expect(history.getByRole('listitem').nth(1)).toContainText('Скор');
  await expect(history.getByRole('listitem').nth(1)).toContainText(
    'Яблоня Антоновка · у забора',
  );
  await history.getByRole('button', { name: 'Закрыть историю ухода' }).click();
  await expect(history).toBeHidden();
}

test('updates interval waiting time and truncated window after a newer manual treatment at 390 px', async ({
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

  await recordManualAppleTreatment(page, / 22 апреля 2026/, true);

  await page.getByRole('link', { name: 'Задачи', exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\?plotId=dacha$/);
  await expect(waitingGroup).toContainText('1');
  await plan.getByRole('link', { name: /Обработка яблони/ }).click();
  await expect(
    page.getByText('Не раньше 7 мая', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Ближайшее подходящее окно: 7 мая', { exact: true }),
  ).toBeVisible();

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

test('moves an allowed repeat treatment out of weather-open when a newer manual treatment is added at 390 px', async ({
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

  await recordManualAppleTreatment(page, / 3 мая 2026/, false);

  await page.getByRole('link', { name: 'Задачи', exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\?plotId=dacha$/);
  await expect(openGroup).toContainText('1');
  await expect(waitingGroup).toContainText('1');

  await waitingGroup.click();
  await plan.getByRole('link', { name: /Обработка яблони/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Проверка интервала' }),
  ).toBeVisible();
  await expect(
    page.getByText('Не раньше 18 мая', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'В ближайшем прогнозе подходящего окна после окончания интервала пока нет.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Отметить выполненной' }),
  ).toBeVisible();
});
