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

test('wraps the plot location and keeps the detail actions usable at 390 px', async ({
  page,
}) => {
  await page.goto('/plots/dacha');
  const title = page.getByRole('heading', { level: 1, name: 'Дача' });
  const location = page.getByText(
    'Новая Усмань, Новоусманский район, Воронежская область, Россия',
    { exact: true },
  );
  await expect(title).toBeVisible();
  await expect(location).toHaveCount(1);
  await expect(location).toBeVisible();
  expect(
    await location.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects().length;
    }),
  ).toBeGreaterThan(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  const back = page.getByRole('link', { name: 'К списку участков' });
  const edit = page.getByRole('link', { name: 'Редактирование участка' });
  await expectTouchTarget(back);
  await expectTouchTarget(edit);
  await edit.click();
  await expect(page).toHaveURL('/plots/dacha/edit');
  await page.goBack();
  await back.click();
  await expect(page).toHaveURL('/garden');
  await expect(
    page.getByRole('group', { name: 'Действия экрана' }),
  ).toHaveCount(0);
});

test('edits a planting at 390 px and returns to the updated row', async ({
  page,
}) => {
  await openTomatoFromGarden(page);
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const saveButton = page.getByRole('button', { name: save });
  const cancel = page.getByRole('button', { name: 'Отмена' });
  const actions = page.getByRole('group', { name: 'Действия экрана' });
  const back = actions.getByRole('button', { name: 'К участку' });
  await expect(actions).toHaveCSS('position', 'fixed');
  await expect(actions).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(actions).toHaveCSS('border-bottom-width', '1px');
  await expect(actions).toHaveCSS('border-bottom-color', 'rgb(128, 203, 196)');
  await expect
    .poll(() => actions.boundingBox())
    .toMatchObject({
      x: 0,
      y: 0,
      width: 390,
    });
  await expect(
    page.getByRole('heading', { level: 1, name: 'Редактирование посадки' }),
  ).toBeVisible();
  await expect(page.getByText('Дача · Томат', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expectTouchTarget(saveButton);
  await expectTouchTarget(cancel);
  await expectTouchTarget(back);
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
  await back.click();
  await expect(page).toHaveURL('/plots/dacha');
});

test('keeps the planting on cancel and hides the form for an unknown or mismatched route', async ({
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
