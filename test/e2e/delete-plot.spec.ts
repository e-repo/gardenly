import { expect, test, type Page } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

async function openEdit(page: Page, plotName: string) {
  await page.getByRole('link').filter({ hasText: plotName }).click();
  await page.getByRole('link', { name: 'Редактирование участка' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Название участка' }),
  ).toHaveValue(plotName);
}

async function openConfirmation(page: Page) {
  const action = page.getByRole('button', {
    name: 'Удалить участок',
    exact: true,
  });
  await action.click();
  const dialog = page.getByRole('dialog', { name: 'Удалить участок?' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('keeps the plot on cancel and makes its former routes unavailable after deletion', async ({
  page,
}) => {
  await page.goto('/garden');
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  await openEdit(page, 'Дача');

  const dialog = await openConfirmation(page);
  await expect(dialog).toContainText(
    'Участок «Дача» и все его посадки исчезнут из приложения.',
  );
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/plots\/dacha\/edit$/);
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Дача', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Плодовые и ягодные/ }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Редактирование участка' }).click();
  await openConfirmation(page);
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page).toHaveURL(/\/garden$/);
  await expect(page.getByRole('link').filter({ hasText: 'Дача' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('link').filter({ hasText: 'Дом' })).toContainText(
    '+16 °C',
  );

  await page.goBack();
  await expect(page).toHaveURL(/\/plots\/dacha\/edit$/);
  await expect(page.getByText(/Участок не найден/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Удалить участок' }),
  ).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(page.getByText(/Участок не найден/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Редактирование участка' }),
  ).toHaveCount(0);
  await expect(page.getByText('+18 °C', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
});

test('shows an app-wide error above the dialog at 390 px and deletes the last plot on retry', async ({
  page,
}, testInfo) => {
  await page.goto('/garden');
  await openEdit(page, 'Дача');
  const firstDialog = await openConfirmation(page);
  await firstDialog
    .getByRole('button', { name: 'Удалить', exact: true })
    .click();
  await expect(page).toHaveURL(/\/garden$/);
  await openEdit(page, 'Дом');

  await page.evaluate(() => {
    const root = document.querySelector<NuxtRoot>('#__nuxt');
    if (!root) {
      throw new Error('Nuxt root not found');
    }
    const repository = root.__vue_app__.$nuxt.$gardenRepository;
    const deletePlot = repository.deletePlot.bind(repository);
    repository.deletePlot = () => {
      repository.deletePlot = deletePlot;
      return Promise.reject(new Error('injected deletion failure'));
    };
  });

  const dialog = await openConfirmation(page);
  const confirm = dialog.getByRole('button', { name: 'Удалить', exact: true });
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true });
  const action = page.getByRole('button', {
    name: 'Удалить участок',
    exact: true,
  });
  await expect(dialog).toContainText(
    'Участок «Дом» и все его посадки исчезнут из приложения.',
  );
  await expect(dialog).not.toHaveText(/\p{Extended_Pictographic}/u);
  for (const button of [action, cancel, confirm]) {
    await expect
      .poll(async () => {
        const box = await button.boundingBox();
        return box ? Math.min(box.width, box.height) : 0;
      })
      .toBeGreaterThanOrEqual(44);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  await confirm.click();
  const notification = page
    .getByRole('alert')
    .filter({ hasText: 'Не удалось удалить участок.' });
  await expect(notification).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(confirm).toBeEnabled();
  await expect(cancel).toBeEnabled();
  await expect(page).toHaveURL(/\/plots\/home\/edit$/);
  const headerBar = page.getByRole('group', { name: 'Действия экрана' });
  const headerBarBox = await headerBar.boundingBox();
  if (!headerBarBox) {
    throw new Error('Missing detail header bar bounds');
  }
  await expect
    .poll(async () => (await notification.boundingBox())?.y)
    .toBeLessThanOrEqual(headerBarBox.y + headerBarBox.height + 16);
  const [notificationBox, dialogTitleBox] = await Promise.all([
    notification.boundingBox(),
    dialog.getByText('Удалить участок?', { exact: true }).boundingBox(),
  ]);
  if (!notificationBox || !dialogTitleBox) {
    throw new Error('Missing notification or dialog title bounds');
  }
  expect(notificationBox.y + notificationBox.height).toBeLessThanOrEqual(
    dialogTitleBox.y,
  );
  await notification
    .getByRole('button', { name: 'Закрыть уведомление' })
    .click({ trial: true });
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('delete-plot-error.png'),
  });

  await confirm.click();
  await expect(page).toHaveURL(/\/garden$/);
  await expect(notification).toBeHidden();
  await expect(
    page.getByText('У вас пока нет участков — добавьте первый'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Добавить участок' }).click();
  await expect(page).toHaveURL(/\/plots\/new$/);
});
