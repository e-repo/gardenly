import { expect, test, type Page } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

async function expectDetailHeader(page: Page, backName: string) {
  const actions = page.getByRole('group', { name: 'Действия экрана' });
  await expect(actions).toBeVisible();
  await expect(actions).toHaveCSS('position', 'fixed');
  await expect(actions).toHaveCSS('background-color', 'rgb(236, 239, 241)');
  await expect(page.getByRole('main')).toHaveCSS(
    'background-color',
    'rgb(236, 239, 241)',
  );
  await expect(actions).toHaveCSS('border-bottom-color', 'rgb(128, 203, 196)');
  await expect(actions).toHaveCSS('border-bottom-style', 'solid');
  await expect(actions.getByRole('heading')).toHaveCount(0);
  const actionsBox = await actions.boundingBox();
  expect(actionsBox?.x).toBe(0);
  expect(actionsBox?.y).toBe(0);
  expect(actionsBox?.width).toBe(390);
  await expect(
    page.getByRole('heading', {
      name: 'Редактирование участка',
      exact: true,
      level: 1,
    }),
  ).toBeVisible();
  const back = actions.getByRole('link', { name: backName, exact: true });
  await expect(back).toBeVisible();
  await expect(back).toHaveText('');
  const backBox = await back.boundingBox();
  expect(backBox?.width).toBeGreaterThanOrEqual(44);
  expect(backBox?.height).toBeGreaterThanOrEqual(44);
  return back;
}

async function expectMobileLayout(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expectDetailHeader(page, 'К участку');
  const actions = page.getByRole('button', {
    name: /Сохранить изменения|Отмена|Очистить локацию/,
  });
  for (const action of await actions.all()) {
    const box = await action.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
}

async function openEdit(page: Page) {
  await page.goto('/garden');
  await page.getByRole('link').filter({ hasText: 'Дача' }).click();
  await page.getByRole('link', { name: 'Редактирование участка' }).click();
  await expect(page.getByLabel('Название участка')).toHaveValue('Дача');
  await expect(page.getByRole('combobox', { name: 'Локация' })).toHaveValue(
    'Новая Усмань',
  );
}

test('changes the plot location at 390 px and updates its details and card', async ({
  page,
}) => {
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    if (
      !['127.0.0.1', 'localhost', '[::1]'].includes(
        new URL(request.url()).hostname,
      )
    ) {
      externalRequests.push(request.url());
    }
  });
  await openEdit(page);
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  await expect(
    page.getByText(
      'Новая Усмань, Новоусманский район, Воронежская область, Россия',
      { exact: true },
    ),
  ).toBeVisible();
  await expectMobileLayout(page);

  await page.getByLabel('Название участка').fill('   ');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(
    page.getByText('Введите название участка', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Название участка').fill('  Новый сад  ');
  const location = page.getByRole('combobox', { name: 'Локация' });
  await location.fill('Але');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(
    page.getByText('Выберите локацию участка', { exact: true }),
  ).toBeVisible();
  await location.fill('Алекс');
  const result = page
    .getByRole('option')
    .filter({ hasText: 'Рамонский район, Воронежская область, Россия' });
  await expect(result).toBeVisible();
  await result.click();
  await expectMobileLayout(page);
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(
    page.getByRole('heading', { name: 'Новый сад', exact: true }),
  ).toBeVisible();
  const label = 'Александровка, Рамонский район, Воронежская область, Россия';
  await expect(page.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByText('+18 °C', { exact: true })).toBeVisible();
  await page
    .getByRole('link', { name: 'К списку участков', exact: true })
    .click();
  const card = page.getByRole('link').filter({ hasText: 'Новый сад' });
  await expect(card).toContainText(label);
  await expect(card).toContainText('+18 °C');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
  expect(externalRequests).toEqual([]);
});

test('keeps the original plot on header back or cancel and returns to garden for an unknown plot', async ({
  page,
}) => {
  await openEdit(page);
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const backToPlot = await expectDetailHeader(page, 'К участку');
  await page.getByLabel('Название участка').fill('Черновик для стрелки');
  await page.getByRole('combobox', { name: 'Локация' }).fill('Алекс');
  await backToPlot.click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(
    page.getByRole('heading', { name: 'Дача', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Новая Усмань, Новоусманский район, Воронежская область, Россия',
      { exact: true },
    ),
  ).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);

  await page.getByRole('link', { name: 'Редактирование участка' }).click();
  await page.getByLabel('Название участка').fill('Не сохранять');
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(
    page.getByRole('heading', { name: 'Дача', exact: true }),
  ).toBeVisible();

  await page.goto('/plots/unknown/edit');
  await expect(page.getByText(/Участок не найден/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Сохранить изменения' }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await expect(
    page.getByRole('link', { name: 'К списку участков', exact: true }),
  ).toHaveCount(1);
  const backToGarden = await expectDetailHeader(page, 'К списку участков');
  await backToGarden.click();
  await expect(page).toHaveURL(/\/garden$/);
});

test('shows an app-wide save error and keeps the draft for retry', async ({
  page,
}) => {
  await openEdit(page);
  await page.evaluate(() => {
    const root = document.querySelector<NuxtRoot>('#__nuxt');
    if (!root) {
      throw new Error('Nuxt root not found');
    }
    const repository = root.__vue_app__.$nuxt.$gardenRepository;
    const original = repository.updatePlot.bind(repository);
    repository.updatePlot = () => {
      repository.updatePlot = original;
      return Promise.reject(new Error('injected save failure'));
    };
  });
  await page.getByLabel('Название участка').fill('Черновик');
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Не удалось обновить участок.' }),
  ).toContainText('Не удалось обновить участок. Попробуйте ещё раз.');
  await expect(page.getByLabel('Название участка')).toHaveValue('Черновик');
  await expect(page.getByRole('combobox', { name: 'Локация' })).toHaveValue(
    'Новая Усмань',
  );
  await expect(page).toHaveURL(/\/plots\/dacha\/edit$/);
  await expect(
    page
      .locator('form')
      .getByRole('alert')
      .filter({ hasText: 'Не удалось обновить участок.' }),
  ).toHaveCount(0);
  await expectMobileLayout(page);
  await page.getByRole('button', { name: 'Сохранить изменения' }).click();
  await expect(page).toHaveURL(/\/plots\/dacha$/);
  await expect(
    page.getByRole('heading', { name: 'Черновик', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Не удалось обновить участок.' }),
  ).toHaveCount(0);
});
