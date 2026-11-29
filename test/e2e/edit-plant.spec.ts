import { expect, test, type Page } from '@playwright/test';

const editPath = '/plots/dacha/plants/tomato-byche-serdtse/edit';
const save = 'Сохранить изменения';

async function expectTouchTarget(action: ReturnType<Page['getByRole']>) {
  const box = await action.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(box?.width).toBeGreaterThanOrEqual(44);
}

async function openTomatoFromGarden(page: Page) {
  await page.goto('/garden');
  await page.getByRole('link').filter({ hasText: 'Дача' }).click();
  await page.getByRole('button', { name: /Огород.*1/ }).click();
  const edit = page.getByRole('link', {
    name: 'Редактировать посадку: Томат Бычье сердце',
  });
  await expect(edit).toBeVisible();
  await expectTouchTarget(edit);
  await edit.click();
  await expect(page).toHaveURL(editPath);
  await expect(page.getByLabel('Количество')).toHaveValue('5');
}

test('на ширине 390 px редактирует посадку и возвращается к обновлённой строке', async ({
  page,
}) => {
  await openTomatoFromGarden(page);
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const saveButton = page.getByRole('button', { name: save });
  const cancel = page.getByRole('button', { name: 'Отмена' });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expectTouchTarget(saveButton);
  await expectTouchTarget(cancel);
  await expect(page.getByRole('button', { name: /Удалить/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Удалить/ })).toHaveCount(0);

  await page.getByLabel('Количество').fill('0');
  await saveButton.click();
  await expect(
    page.getByText('Количество должно быть целым числом не меньше 1'),
  ).toBeVisible();
  await expect(page).toHaveURL(editPath);
  await page.getByLabel('Количество').fill('7');
  await page.getByLabel('Год посадки').fill('');
  await page.getByLabel('Место внутри участка').fill('');
  await page
    .getByLabel('Пользовательское название')
    .fill('  Тепличные томаты  ');
  await page.getByText('Бычье сердце', { exact: true }).click();
  await page.getByRole('option', { name: 'Без сорта' }).click();

  await saveButton.click();
  await expect(page).toHaveURL('/plots/dacha');
  await page.getByRole('button', { name: /Огород.*1/ }).click();
  await expect(
    page.getByText('Тепличные томаты', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('7 шт.', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Томат Бычье сердце', { exact: true }),
  ).toHaveCount(0);
  const updated = page.getByRole('link', {
    name: 'Редактировать посадку: Тепличные томаты',
  });
  await expect(updated).toHaveCount(1);

  await updated.click();
  await expect(page.getByLabel('Год посадки')).toHaveValue('');
  await expect(page.getByLabel('Место внутри участка')).toHaveValue('');
  await expect(page.getByText('Без сорта', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
});

test('отмена сохраняет посадку, неизвестный или чужой адрес скрывает форму', async ({
  page,
}) => {
  await openTomatoFromGarden(page);
  await page.getByLabel('Количество').fill('7');
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(page).toHaveURL('/plots/dacha');
  await page.getByRole('button', { name: /Огород.*1/ }).click();
  await expect(page.getByText(/5 шт\./)).toBeVisible();
  await expect(page.getByText(/7 шт\./)).toHaveCount(0);

  for (const path of [
    '/plots/dacha/plants/unknown/edit',
    '/plots/home/plants/tomato-byche-serdtse/edit',
    '/plots/unknown/plants/tomato-byche-serdtse/edit',
  ]) {
    await page.goto(path);
    await expect(page.getByText(/Посадка не найдена/)).toBeVisible();
    await expect(page.getByLabel('Количество')).toHaveCount(0);
    await expect(page.getByRole('button', { name: save })).toHaveCount(0);
  }
});
