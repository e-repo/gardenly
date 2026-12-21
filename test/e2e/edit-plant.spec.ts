import { expect, test, type Locator, type Page } from '@playwright/test';

const editPath = '/plots/dacha/plants/tomato-byche-serdtse/edit';
const save = 'Сохранить изменения';

function editDrawer(page: Page) {
  return page.getByRole('dialog', {
    name: 'Редактирование посадки',
    exact: true,
  });
}

async function expectTouchTarget(action: Locator) {
  const box = await action.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(box?.width).toBeGreaterThanOrEqual(44);
}

async function expectRowActionStyling(history: Locator, edit: Locator) {
  const historyBox = await history.boundingBox();
  const editBox = await edit.boundingBox();
  if (!historyBox || !editBox) {
    throw new Error('Missing plant row action bounds');
  }

  expect(Math.round(historyBox.width)).toBe(44);
  expect(Math.round(historyBox.height)).toBe(44);
  expect(Math.round(editBox.width)).toBe(44);
  expect(Math.round(editBox.height)).toBe(44);
  expect(Math.abs(editBox.x - (historyBox.x + historyBox.width))).toBeLessThan(
    1,
  );
  expect(
    Math.abs(
      historyBox.y + historyBox.height / 2 - (editBox.y + editBox.height / 2),
    ),
  ).toBeLessThan(1);
  expect(editBox.x + editBox.width).toBeLessThanOrEqual(390);

  for (const action of [history, edit]) {
    await expect(action).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(action).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(action).toHaveCSS('border-top-width', '0px');
    await expect(action).toHaveCSS('box-shadow', 'none');
    await expect(action).toHaveCSS('color', 'rgb(120, 144, 156)');

    const icon = action.locator('.v-icon');
    await expect(icon).toHaveCSS('font-size', '20px');
    const iconBox = await icon.boundingBox();
    expect(Math.round(iconBox?.width ?? 0)).toBe(20);
    expect(Math.round(iconBox?.height ?? 0)).toBe(20);
  }
}

async function openTomatoFromGarden(page: Page) {
  await page.goto('/garden');
  await page.getByRole('link').filter({ hasText: 'Дача' }).click();
  const category = page.getByRole('button', { name: /Огород.*1/ });
  await category.click();
  const history = page.getByRole('link', {
    name: 'История ухода: Томат Бычье сердце',
  });
  const edit = page.getByRole('link', {
    name: 'Редактировать посадку: Томат Бычье сердце',
  });
  await expect(history).toBeVisible();
  await expect(edit).toBeVisible();
  await expectRowActionStyling(history, edit);
  await edit.click();
  await expect(page).toHaveURL(editPath);
  const drawer = editDrawer(page);
  await expect(drawer).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByLabel('Количество')).toHaveValue('5');
  return { category, drawer };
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

test('edits a planting in a right drawer at 390 px and updates the expanded row immediately', async ({
  page,
}) => {
  const { category, drawer } = await openTomatoFromGarden(page);
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const saveButton = drawer.getByRole('button', { name: save });
  const close = drawer.getByRole('button', {
    name: 'Закрыть редактирование посадки',
  });

  await expect
    .poll(() => drawer.boundingBox())
    .toEqual({ x: 19, y: 0, width: 371, height: 844 });
  await expect(drawer.getByRole('navigation')).toHaveCount(0);
  await expect(
    drawer.getByRole('heading', { level: 2, name: 'Редактирование посадки' }),
  ).toBeVisible();
  await expect(drawer.getByText('Дача · Томат', { exact: true })).toBeVisible();
  await expect(
    drawer.getByRole('button', { name: 'Отмена', exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expectTouchTarget(saveButton);
  await expectTouchTarget(close);
  await expect(drawer.getByRole('link', { name: /Удалить/ })).toHaveCount(0);

  await drawer.getByLabel('Количество').fill('0');
  await saveButton.click();
  await expect(
    drawer.getByText('Количество должно быть целым числом не меньше 1'),
  ).toBeVisible();
  await expect(page).toHaveURL(editPath);

  await drawer.getByLabel('Количество').fill('7');
  await drawer.getByLabel('Год посадки').fill('');
  await drawer.getByLabel('Место внутри участка').fill('');
  await drawer
    .getByLabel('Пользовательское название')
    .fill('  Тепличные томаты  ');
  await drawer.getByText('Бычье сердце', { exact: true }).click();
  await page.getByRole('option', { name: 'Без сорта' }).click();

  await saveButton.click();
  await expect(page).toHaveURL('/plots/dacha');
  await expect(drawer).toHaveCount(0);
  await expect(category).toHaveAttribute('aria-expanded', 'true');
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
  await expect(drawer).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByLabel('Год посадки')).toHaveValue('');
  await expect(drawer.getByLabel('Место внутри участка')).toHaveValue('');
  await expect(drawer.getByText('Без сорта', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
  await close.click();
  await expect(page).toHaveURL('/plots/dacha');
  await expect(drawer).toHaveCount(0);
  await expect(category).toHaveAttribute('aria-expanded', 'true');
});

test('restores expanded category, scroll position and focus across drawer dismissal gestures', async ({
  page,
}) => {
  await page.goto('/plots/dacha');
  const category = page.getByRole('button', {
    name: /Плодовые и ягодные культуры/,
  });
  await category.tap();
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByText('Вишня Молодёжная', { exact: true }).first(),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBeGreaterThan(1100);
  await page.evaluate(() => {
    window.scrollTo(0, 240);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(240);

  const editLink = page
    .getByRole('link', { name: 'Редактировать посадку: Вишня Шоколадница' })
    .first();
  await expect(editLink).toBeInViewport();

  const drawer = editDrawer(page);

  await editLink.click();
  await expect(drawer).toBeInViewport({ ratio: 1 });
  await drawer.getByLabel('Количество').fill('9');
  await drawer
    .getByRole('button', { name: 'Закрыть редактирование посадки' })
    .click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(drawer).toHaveCount(0);
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(240);
  await expect(editLink).toBeFocused();

  await editLink.press('Enter');
  await expect(
    drawer.getByRole('heading', { name: 'Редактирование посадки' }),
  ).toBeFocused();
  await expect(drawer.getByLabel('Количество')).toHaveValue('1');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(drawer).toHaveCount(0);
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(240);
  await expect(editLink).toBeFocused();

  await editLink.click();
  await expect(drawer).toBeInViewport({ ratio: 1 });
  await page.touchscreen.tap(8, 380);
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(drawer).toHaveCount(0);
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(240);
  await expect(editLink).toBeFocused();

  await editLink.click();
  await expect(drawer).toBeInViewport({ ratio: 1 });
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 80, y: 410 }],
  });
  for (let i = 1; i <= 10; i++) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 80 + i * 24, y: 410 }],
    });
  }
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(drawer).toHaveCount(0);
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(240);
  await expect(editLink).toBeFocused();

  await editLink.click();
  await expect(drawer).toBeInViewport({ ratio: 1 });
  await page.goBack();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(drawer).toHaveCount(0);
});

test('supports direct links and handles missing plants or unknown plots', async ({
  page,
}) => {
  await page.goto(editPath);
  const drawer = editDrawer(page);
  await expect(drawer).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByLabel('Количество')).toHaveValue('5');
  await drawer
    .getByRole('button', { name: 'Закрыть редактирование посадки' })
    .tap();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Дача' }),
  ).toBeVisible();

  for (const [path, plotPath] of [
    ['/plots/dacha/plants/unknown/edit', /\/plots\/dacha$/],
    ['/plots/home/plants/tomato-byche-serdtse/edit', /\/plots\/home$/],
  ] as const) {
    await page.goto(path);
    await expect(drawer).toBeInViewport({ ratio: 1 });
    await expect(drawer.getByText(/Посадка не найдена/)).toBeVisible();
    await expect(drawer.getByLabel('Количество')).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: save })).toHaveCount(0);
    await drawer
      .getByRole('button', { name: 'Закрыть редактирование посадки' })
      .tap();
    await expect(page).toHaveURL(plotPath);
    await expect(drawer).toHaveCount(0);
  }

  await page.goto('/plots/unknown/plants/tomato-byche-serdtse/edit');
  await expect(page.getByText(/Участок не найден/)).toBeVisible();
  await expect(drawer).toHaveCount(0);
});
