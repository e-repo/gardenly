import { expect, test } from '@playwright/test';

const now = new Date('2026-04-30T21:00:00Z');

test('opens a task instruction, restores its plot and undoes completion above the navigation at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=home');
  const title = 'Осмотреть места для будущих посадок';
  await page.getByRole('link', { name: title, exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\/system-inspect-beds$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(
    page.getByText('Проверьте освещённость', { exact: false }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'К списку задач' }).click();
  await expect(page).toHaveURL(/\/tasks\?plotId=home$/);
  await expect(
    page.getByRole('button', { name: 'Дом', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  const row = page.getByRole('listitem').filter({ hasText: title });
  await row
    .getByRole('checkbox', { name: `Отметить выполненной: ${title}` })
    .click();
  await expect(row.getByRole('checkbox')).toBeChecked();
  await expect(page).toHaveURL(/\/tasks\?plotId=home$/);
  const undo = page.getByRole('button', { name: 'Отменить', exact: true });
  await expect(undo).toBeInViewport();
  const undoBounds = await undo.boundingBox();
  const navBounds = await page
    .getByRole('link', { name: 'Задачи', exact: true })
    .boundingBox();
  if (!undoBounds || !navBounds)
    throw new Error('Missing undo or navigation bounds');
  expect(undoBounds.y + undoBounds.height).toBeLessThanOrEqual(navBounds.y);
  await undo.click();
  await expect(row.getByRole('checkbox')).not.toBeChecked();

  await row.getByRole('link', { name: title, exact: true }).click();
  await page.getByRole('button', { name: 'Отметить выполненной' }).click();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'К списку задач' }).click();
  await expect(row.getByRole('checkbox')).toBeChecked();
});

test('cancels a treatment from the list and saves it from the task details at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=dacha');
  const title = 'Обработка яблони';
  const row = page.getByRole('listitem').filter({ hasText: title });
  const dialog = page.getByRole('dialog', { name: 'Записать обработку' });
  await row.getByRole('checkbox').click();
  await expect(dialog).toBeVisible();
  await expect(row.getByRole('checkbox')).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByRole('checkbox')).not.toBeChecked();

  await row.getByRole('link', { name: title, exact: true }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Отметить выполненной' }).click();
  await expect(dialog.getByText('Дата и время на участке')).toBeVisible();
  await expect(dialog.getByLabel('Дата', { exact: true })).toHaveValue(
    '2026-05-01',
  );
  await expect(dialog.getByLabel('Время', { exact: true })).toHaveValue(
    '00:00',
  );
  await dialog.getByLabel('Время', { exact: true }).fill('00:45');
  await dialog.getByLabel('Препарат', { exact: true }).fill('Препарат');
  await dialog
    .getByLabel('Дозировка', { exact: true })
    .fill('Записанная дозировка');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'К списку задач' }).click();
  await expect(row.getByRole('checkbox')).toBeChecked();
});
