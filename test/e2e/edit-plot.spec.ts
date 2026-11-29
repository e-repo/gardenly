import { expect, test, type Page } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

async function expectMobileLayout(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const actions = page.getByRole('button', {
    name: /Сохранить изменения|Отмена|Очистить локацию/,
  });
  for (const action of await actions.all()) {
    const box = await action.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
  await expect(page.getByRole('button', { name: /Удалить/ })).toHaveCount(0);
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

test('редактирует участок на 390 px с повторным выбором локации и обновлением деталей и карточки', async ({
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

test('отмена сохраняет исходный участок, неизвестный участок не открывает форму', async ({
  page,
}) => {
  await openEdit(page);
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
  await expect(
    page.getByRole('link', { name: 'К списку участков', exact: true }),
  ).toBeVisible();
});

test('ошибка сохранения показывает общее уведомление и сохраняет черновик для повтора', async ({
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
