import { expect, test, type Page } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

function drawer(page: Page) {
  return page.getByRole('dialog', { name: 'История ухода', exact: true });
}

async function openHistory(page: Page) {
  await page.getByRole('link', { name: /Дача/ }).click();
  await page
    .getByRole('group', { name: 'Действия экрана' })
    .getByRole('link', { name: 'История ухода' })
    .click();
  await expect(page).toHaveURL(/\/plots\/dacha\/history$/);
  await expect(
    drawer(page).getByRole('heading', { name: 'История ухода' }),
  ).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-25T10:00:00Z'));
});

test('shows a completed task and reorders an edited manual treatment at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/tasks/system-prune-apples');
  await page.getByRole('button', { name: 'Отметить выполненной' }).click();
  await page
    .getByRole('dialog', { name: 'Отметить задачу выполненной?' })
    .getByRole('button', { name: 'Подтвердить', exact: true })
    .click();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Мой сад' }).click();
  await openHistory(page);
  const rows = drawer(page).getByRole('listitem');
  await expect(rows.first()).toContainText('Яблоня Антоновка · у забора');
  await expect(rows.first()).toContainText('13:00');
  await expect(rows.first()).not.toContainText('Моя задача');
  await expect(rows.first().getByRole('button')).toHaveCount(0);
  await expect(drawer(page)).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() => drawer(page).boundingBox())
    .toEqual({ x: 16, y: 0, width: 304, height: 568 });
  await expect(
    drawer(page).getByRole('group', { name: 'Участок' }),
  ).toHaveCount(0);
  await expect(drawer(page).getByRole('navigation')).toHaveCount(0);
  await page.getByRole('button', { name: 'Записать работу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Записать работу' });
  await expect(dialog.getByLabel(/Время|Заметка/)).toHaveCount(0);
  await dialog.getByRole('combobox', { name: /Вид работы/ }).press('Enter');
  await page.getByRole('option', { name: 'Обработка' }).click();
  await dialog.getByLabel('Дата', { exact: true }).click();
  const calendar = page.getByRole('dialog', { name: 'Выбор даты' });
  await calendar.getByRole('button', { name: / 5 мая 2026/ }).click();
  await dialog
    .getByLabel('Препарат', { exact: true })
    .fill('Препарат для сада');
  await dialog.getByLabel('Дозировка', { exact: true }).fill('2 мл');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(rows.nth(2)).toContainText('Препарат для сада');
  await rows.nth(2).getByRole('button', { name: 'Редактировать' }).click();
  const editor = page.getByRole('dialog', { name: 'Редактирование работы' });
  await expect(editor.getByLabel(/Время|Заметка/)).toHaveCount(0);
  await editor.getByLabel('Дата', { exact: true }).click();
  await calendar.getByRole('button', { name: / 14 мая 2026/ }).click();
  await editor.getByRole('button', { name: 'Сохранить' }).click();
  await expect(rows.nth(1)).toContainText('Препарат для сада · 2 мл');
  await expect(rows.nth(1)).toContainText('Моя задача');
  await expect(rows.nth(1).getByRole('time')).not.toContainText(':');
  await expect(rows).toHaveCount(5);
  const timeline = await drawer(page).getByRole('list').boundingBox();
  if (!timeline) throw new Error('Missing timeline');
  for (const row of await rows.all()) {
    for (const element of await row
      .getByRole('time')
      .or(row.getByRole('heading'))
      .or(row.getByRole('paragraph'))
      .or(row.getByRole('button'))
      .all()) {
      const bounds = await element.boundingBox();
      if (!bounds) throw new Error('Missing timeline content');
      expect(bounds.x).toBeGreaterThan(timeline.x + 8);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
    }
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('distinguishes two similar plants when recording and filtering work at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/plots/dacha/history');
  const history = drawer(page);
  const older = 'Вишня Шоколадница · у калитки · 2019 г. · 1 шт.';
  const newer = 'Вишня Шоколадница · у калитки · 2020 г. · 1 шт.';
  await history.getByRole('button', { name: 'Записать работу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Записать работу' });
  await dialog.getByRole('combobox', { name: /Вид работы/ }).press('Enter');
  await expect(page.getByRole('option', { name: 'Полив' })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'Осмотр' })).toHaveCount(0);
  await page.getByRole('option', { name: 'Подкормка' }).click();
  await dialog.getByRole('combobox', { name: /Посадка/ }).press('Enter');
  for (const name of [older, newer]) {
    const option = page.getByRole('option', { name });
    await option.scrollIntoViewIfNeeded();
    const text = option.getByText(name, { exact: true });
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  }
  await page.getByRole('option', { name: newer }).click();
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(history.getByRole('listitem').first()).toContainText(newer);
  const filter = history.getByRole('combobox', { name: /Посадка/ });
  await filter.press('Enter');
  await page.getByRole('option', { name: older }).click();
  await expect(
    history.getByText('По выбранным фильтрам работ нет.'),
  ).toBeVisible();
  await filter.press('Enter');
  await page.getByRole('option', { name: newer }).click();
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history.getByRole('listitem')).toContainText(newer);
});

test('paginates a calendar range inside the drawer and keeps the heading fixed', async ({
  page,
}) => {
  await page.goto('/garden');
  await expect(page.getByText('Дача', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const repo =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repo) throw new Error('Missing repository');
    for (let i = 1; i <= 15; i++) {
      await repo.createCareRecord('dacha', {
        type: 'feeding',
        performedDate: `2026-05-${String(i).padStart(2, '0')}`,
      });
    }
  });
  await openHistory(page);
  const period = page.getByRole('textbox', { name: 'Период', exact: true });
  await period.click();
  const calendar = page.getByRole('dialog', { name: 'Период' });
  await calendar.getByRole('button', { name: / 2 мая 2026/ }).click();
  await calendar.getByRole('button', { name: / 13 мая 2026/ }).click();
  await calendar.getByRole('button', { name: 'Применить' }).click();
  await expect(period).toHaveValue('02.05.2026 – 13.05.2026');
  const rows = drawer(page).getByRole('listitem');
  await expect(rows.first().getByRole('time')).toHaveAttribute(
    'datetime',
    '2026-05-13',
  );
  await expect(rows).toHaveCount(10);
  await rows.last().scrollIntoViewIfNeeded();
  await expect(rows).toHaveCount(13);
  await expect(rows.last().getByRole('time')).toHaveAttribute(
    'datetime',
    '2026-05-02',
  );
  await expect(
    drawer(page).getByRole('button', { name: 'Закрыть историю ухода' }),
  ).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole('button', { name: 'Очистить период' }).click();
  await expect(period).toHaveValue('За всё время');
});

test('returns from a deep link to its plot and dismisses by tapping the scrim', async ({
  page,
}) => {
  await page.goto('/plots/home/history');
  await expect(drawer(page).getByText(/Здесь пока нет работ/)).toBeVisible();
  await drawer(page)
    .getByRole('button', { name: 'Закрыть историю ухода' })
    .tap();
  await expect(page).toHaveURL(/\/plots\/home$/);
  await expect(
    page.getByRole('heading', { name: 'Дом', exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'История ухода', exact: true }).tap();
  await expect(drawer(page)).toBeInViewport({ ratio: 1 });
  await page.touchscreen.tap(8, 380);
  await expect(page).toHaveURL(/\/plots\/home$/);
  await expect(drawer(page)).toHaveCount(0);
  await page.goto('/plots/missing/history');
  await expect(page.getByText(/Участок не найден/)).toBeVisible();
  await expect(drawer(page)).toHaveCount(0);
});

test('swipes right to restore the expanded category and scroll position', async ({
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
  await page.getByRole('link', { name: 'История ухода', exact: true }).tap();
  await expect(drawer(page)).toBeInViewport({ ratio: 1 });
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
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(240);
});

test('returns focus to the history action on Escape and supports browser back', async ({
  page,
}) => {
  await page.goto('/plots/dacha');
  const action = page.getByRole('link', { name: 'История ухода', exact: true });
  await action.press('Enter');
  await expect(
    drawer(page).getByRole('heading', { name: 'История ухода' }),
  ).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(action).toBeFocused();
  await action.press('Enter');
  await expect(drawer(page)).toBeInViewport({ ratio: 1 });
  await page.goBack();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(drawer(page)).toHaveCount(0);
});

test('keeps a personal task title and tag from the monthly plan to the history', async ({
  page,
}) => {
  await page.goto('/tasks?plotId=dacha');
  await page.getByRole('button', { name: 'Добавить задачу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Добавить задачу' });
  const title = 'Подвязать малину';
  await dialog.getByLabel('Название', { exact: true }).fill(title);
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  const link = page.getByRole('link', { name: new RegExp(title) });
  await expect(link).toContainText('Моя задача');
  await link.click();
  await expect(page.getByText('Моя задача', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Отметить выполненной' }).click();
  await page
    .getByRole('dialog', { name: 'Отметить задачу выполненной?' })
    .getByRole('button', { name: 'Подтвердить', exact: true })
    .click();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Мой сад' }).click();
  await openHistory(page);
  const first = drawer(page).getByRole('listitem').first();
  await expect(first.getByRole('heading')).toHaveText(title);
  await expect(first).toContainText('Моя задача');
  await expect(first.getByRole('button')).toHaveCount(0);
});

test('opens plant history from a plant row at 390 px, prefills the plant when adding work, and restores state on close', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/plots/dacha');
  await expect(
    page.getByRole('heading', { name: 'Дача', exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const repo =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repo) throw new Error('Missing repository');
    await repo.createCareRecord('dacha', {
      type: 'feeding',
      plantId: 'cherry-molodezhnaya',
      performedDate: '2026-04-01',
    });
  });

  const category = page.getByRole('button', {
    name: /Плодовые и ягодные культуры/,
  });
  await category.tap();
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect(
    page.getByText('Вишня Молодёжная', { exact: true }).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  const historyLink = page
    .getByRole('link', { name: 'История ухода: Вишня Молодёжная', exact: true })
    .first();
  const editLink = page
    .getByRole('link', {
      name: 'Редактировать посадку: Вишня Молодёжная',
      exact: true,
    })
    .first();
  for (const control of [historyLink, editLink]) {
    const bounds = await control.boundingBox();
    if (!bounds) throw new Error('Missing plant row action');
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  }

  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBeGreaterThan(1000);
  await page.evaluate(() => {
    window.scrollTo(0, 120);
  });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(120);

  await historyLink.click();
  await expect(page).toHaveURL(
    /\/plots\/dacha\/history\?plantId=cherry-molodezhnaya$/,
  );
  const history = drawer(page);
  await expect(history).toBeInViewport({ ratio: 1 });
  await expect(history.getByRole('combobox', { name: /Посадка/ })).toHaveValue(
    /Вишня Молодёжная/,
  );

  const rows = history.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole('time')).toHaveAttribute(
    'datetime',
    '2026-05-10T08:30:00Z',
  );
  await expect(rows.nth(1).getByRole('time')).toHaveAttribute(
    'datetime',
    '2026-04-01',
  );

  await history.getByRole('button', { name: 'Записать работу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Записать работу' });
  await expect(dialog.getByRole('combobox', { name: /Посадка/ })).toHaveValue(
    /Вишня Молодёжная/,
  );
  await dialog.getByRole('combobox', { name: /Вид работы/ }).press('Enter');
  await page.getByRole('option', { name: 'Подкормка' }).click();
  await dialog.getByRole('button', { name: 'Сохранить' }).click();

  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).getByRole('time')).toHaveAttribute(
    'datetime',
    '2026-05-25',
  );
  await expect(rows.nth(1).getByRole('time')).toHaveAttribute(
    'datetime',
    '2026-05-10T08:30:00Z',
  );
  await expect(rows.nth(2).getByRole('time')).toHaveAttribute(
    'datetime',
    '2026-04-01',
  );

  await history.getByRole('button', { name: 'Закрыть историю ухода' }).click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(history).toHaveCount(0);
  await expect(category).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(120);
  await expect(historyLink).toBeFocused();
});

test('supports direct links to plant history and falls back to all works for an unknown plant', async ({
  page,
}) => {
  await page.goto('/plots/dacha/history?plantId=apple-antonovka');
  const history = drawer(page);
  await expect(history).toBeInViewport({ ratio: 1 });
  await expect(history.getByRole('combobox', { name: /Посадка/ })).toHaveValue(
    'Яблоня Антоновка · у забора',
  );
  const rows = history.getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Скор');
  await history.getByRole('button', { name: 'Закрыть историю ухода' }).tap();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(history).toHaveCount(0);

  await page.goto('/plots/dacha/history?plantId=unknown-plant');
  await expect(history).toBeInViewport({ ratio: 1 });
  await expect(history.getByRole('combobox', { name: /Посадка/ })).toHaveValue(
    'Все посадки',
  );
  await expect(rows).toHaveCount(3);
  await history.getByRole('button', { name: 'Закрыть историю ухода' }).tap();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(history).toHaveCount(0);
});

test('searches plants from 3 characters in history filter and manual care form at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/garden');
  await expect(page.getByText('Дача', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const repo =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repo) throw new Error('Missing repository');
    await repo.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      customName: 'Яблоня у беседки',
      plantedYear: 2014,
      locationNote: 'возле беседки',
    });
  });

  await openHistory(page);
  const history = drawer(page);
  const filter = history.getByRole('combobox', { name: /Посадка/ });

  await expect(filter).toHaveValue('Все посадки');
  await history.getByRole('button', { name: 'Очистить Посадка' }).click();
  await expect(filter).toHaveValue('');
  await expect(page.getByRole('option', { name: 'Все посадки' })).toBeVisible();

  await filter.fill('Ан');
  await expect(
    page.getByText('Продолжайте вводить — поиск начнётся от 3 символов'),
  ).toBeVisible();
  await expect(page.getByRole('option', { name: 'Все посадки' })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  await filter.fill('крыльц');
  await expect(
    page.getByText('Продолжайте вводить — поиск начнётся от 3 символов'),
  ).toHaveCount(0);
  await expect(
    page.getByRole('option', { name: 'Роза Фламентанц · клумба у крыльца' }),
  ).toBeVisible();

  await filter.fill('2026');
  await expect(
    page.getByRole('option', { name: 'Томат Бычье сердце · грядка 1' }),
  ).toBeVisible();

  await filter.fill('беседк');
  const customOption = page.getByRole('option', {
    name: 'Яблоня у беседки · возле беседки',
  });
  await expect(customOption).toBeVisible();
  await customOption.click();
  await expect(filter).toHaveValue('Яблоня у беседки · возле беседки');
  await expect(
    history.getByText('По выбранным фильтрам работ нет.'),
  ).toBeVisible();

  await history.getByRole('button', { name: 'Записать работу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Записать работу' });
  await dialog.getByRole('combobox', { name: /Вид работы/ }).press('Enter');
  await page.getByRole('option', { name: 'Подкормка' }).click();

  const dialogPlant = dialog.getByRole('combobox', { name: /Посадка/ });
  await dialogPlant.click();
  await dialogPlant.fill('Флам');
  const roseOption = page.getByRole('option', {
    name: 'Роза Фламентанц · клумба у крыльца',
  });
  await expect(roseOption).toBeVisible();
  const optionBounds = await roseOption.boundingBox();
  if (!optionBounds) throw new Error('Missing rose option');
  expect(optionBounds.height).toBeGreaterThanOrEqual(44);
  await roseOption.click();
  await expect(dialogPlant).toHaveValue('Роза Фламентанц · клумба у крыльца');
  await dialog.getByRole('button', { name: 'Сохранить' }).click();

  await expect(history.getByRole('listitem').first()).toContainText(
    'Роза Фламентанц · клумба у крыльца',
  );

  await filter.click();
  await filter.fill('Флам');
  await page
    .getByRole('option', { name: 'Роза Фламентанц · клумба у крыльца' })
    .click();
  await expect(filter).toHaveValue('Роза Фламентанц · клумба у крыльца');
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history.getByRole('listitem')).toContainText(
    'Роза Фламентанц · клумба у крыльца',
  );
  await history.getByRole('button', { name: 'Очистить Посадка' }).click();
  await expect(filter).toHaveValue('');
  await expect(history.getByRole('listitem')).toHaveCount(4);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
