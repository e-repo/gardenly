import { expect, test, type Page } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

async function openConfirmation(page: Page) {
  await page
    .getByRole('button', { name: 'Удалить растение', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Удалить растение?' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('отмена сохраняет посадку, подтверждение обновляет состав и старый маршрут', async ({
  page,
}) => {
  await page.goto('/plots/dacha');
  const category = page.getByRole('button', {
    name: /Плодовые и ягодные культуры/,
  });
  const plant = page
    .getByRole('link', { name: 'Редактировать посадку: Вишня Молодёжная' })
    .and(
      page.locator('a[href="/plots/dacha/plants/cherry-molodezhnaya/edit"]'),
    );
  await expect(category).toContainText('32');
  await category.click();
  await plant.click();
  await expect(page).toHaveURL(
    /\/plots\/dacha\/plants\/cherry-molodezhnaya\/edit$/,
  );
  const editUrl = page.url();
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);

  const dialog = await openConfirmation(page);
  await expect(dialog).toContainText(
    'Посадка «Вишня Молодёжная» будет удалена с участка.',
  );
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(editUrl);
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(category).toContainText('32');
  await category.click();
  await expect(plant).toBeVisible();
  await plant.click();

  await (
    await openConfirmation(page)
  )
    .getByRole('button', { name: 'Удалить', exact: true })
    .click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(category).toContainText('31');
  await category.click();
  await expect(
    page
      .getByRole('link', { name: 'Редактировать посадку: Вишня Шоколадница' })
      .first(),
  ).toBeVisible();
  await expect(plant).toHaveCount(0);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);

  await page.goBack();
  await expect(page).toHaveURL(editUrl);
  await expect(page.getByText(/Посадка не найдена/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Удалить растение' }),
  ).toHaveCount(0);
});

test('после ошибки показывает общее уведомление и удаляет последнюю посадку при повторе', async ({
  page,
}, testInfo) => {
  await page.goto('/plots/home');
  await expect(
    page.getByText('На этом участке пока нет посадок'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Добавить растение' }).click();
  await page.getByRole('combobox', { name: 'Культура' }).click();
  await page.getByRole('option', { name: 'Роза', exact: true }).click();
  await page.getByRole('combobox', { name: 'Сорт' }).press('Enter');
  await page.getByRole('option', { name: 'Фламентанц', exact: true }).click();
  await page.getByLabel('Год посадки').fill('2020');
  await page
    .getByRole('button', { name: 'Добавить растение', exact: true })
    .click();
  const category = page.getByRole('button', { name: /Цветы/ });
  await expect(category).toContainText('1');
  await category.click();
  await page
    .getByRole('link', { name: 'Редактировать посадку: Роза Фламентанц' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Удалить растение' }),
  ).toBeVisible();
  await page.evaluate(() => {
    const root = document.querySelector<NuxtRoot>('#__nuxt');
    if (!root) {
      throw new Error('Nuxt root not found');
    }
    const repository = root.__vue_app__.$nuxt.$gardenRepository;
    const original = repository.deletePlant.bind(repository);
    repository.deletePlant = () => {
      repository.deletePlant = original;
      return Promise.reject(new Error('injected deletion failure'));
    };
  });

  const dialog = await openConfirmation(page);
  const confirm = dialog.getByRole('button', { name: 'Удалить', exact: true });
  const cancel = dialog.getByRole('button', { name: 'Отмена', exact: true });
  const trigger = page.getByRole('button', {
    name: 'Удалить растение',
    exact: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  for (const button of [trigger, cancel, confirm]) {
    await expect
      .poll(async () => {
        const box = await button.boundingBox();
        return box ? Math.min(box.width, box.height) : 0;
      })
      .toBeGreaterThanOrEqual(44);
  }
  await expect(dialog).not.toHaveText(/\p{Extended_Pictographic}/u);
  await expect(dialog).toContainText(
    'Посадка «Роза Фламентанц» будет удалена с участка.',
  );
  await confirm.click();

  const notification = page
    .getByRole('alert')
    .filter({ hasText: 'Не удалось удалить посадку.' });
  await expect(notification).toBeVisible();
  await expect(dialog).toBeVisible();
  await expect(confirm).toBeEnabled();
  await expect(cancel).toBeEnabled();
  await expect(page).toHaveURL(/\/plots\/home\/plants\/[^/]+\/edit$/);
  await notification
    .getByRole('button', { name: 'Закрыть уведомление' })
    .click({ trial: true });
  await page.screenshot({
    animations: 'disabled',
    path: testInfo.outputPath('delete-plant-error.png'),
  });
  await confirm.click();

  await expect(page).toHaveURL(/\/plots\/home$/);
  await expect(notification).toBeHidden();
  await expect(category).toHaveCount(0);
  await expect(
    page.getByText('На этом участке пока нет посадок'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Добавить растение' }),
  ).toBeVisible();
});
