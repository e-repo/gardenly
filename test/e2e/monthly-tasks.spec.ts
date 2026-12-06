import { expect, test } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

const now = new Date('2026-04-30T21:00:00Z');

test('opens tasks from the navigation and saves a task for the selected plot at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/garden');
  await page.getByRole('link', { name: 'Задачи', exact: true }).click();

  await expect(page).toHaveURL(/\/tasks\?plotId=dacha$/);
  const dacha = page.getByRole('button', { name: 'Дача', exact: true });
  const home = page.getByRole('button', { name: 'Дом', exact: true });
  await expect(dacha).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByText('Осмотреть яблони', { exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const repository =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repository) throw new Error('Garden repository unavailable');
    await Promise.all(
      Array.from({ length: 99 }, (_, index) =>
        repository.createTask({
          plotId: 'home',
          title: 'Запланированная работа ' + String(index + 1),
          date: '2026-05-15',
        }),
      ),
    );
  });

  await home.click();
  await expect(page).toHaveURL(/\/tasks\?plotId=home$/);
  await expect(home).toHaveAttribute('aria-pressed', 'true');
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  await expect(
    plan.getByText('Осмотреть места для будущих посадок'),
  ).toBeVisible();
  await expect(plan.getByRole('listitem')).toHaveCount(100);
  const addTask = plan.getByRole('button', { name: 'Добавить задачу' });
  await expect(addTask).toBeInViewport();
  expect(await addTask.boundingBox()).toMatchObject({ width: 44, height: 44 });
  await addTask.click();

  const dialog = page.getByRole('dialog', { name: 'Добавить задачу' });
  await expect(dialog.getByText('Участок: Дом')).toBeVisible();
  await expect(dialog.getByLabel('Дата', { exact: true })).toHaveValue(
    '2026-05-01',
  );
  await dialog
    .getByLabel('Название', { exact: true })
    .fill('Подготовить опоры');
  await dialog.getByLabel('Дата', { exact: true }).fill('2026-05-04');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(
    plan.getByText('Подготовить опоры', { exact: true }),
  ).toBeVisible();
  await expect(plan.getByText('04.05', { exact: true })).toBeVisible();
  await dacha.click();
  await expect(
    plan.getByText('Осмотреть яблони', { exact: true }),
  ).toBeVisible();
  await expect(
    plan.getByText('Подготовить опоры', { exact: true }),
  ).toHaveCount(0);
  await home.click();
  await expect(
    plan.getByText('Подготовить опоры', { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('uses a compact plot selector for long names at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/garden');
  await expect(page.getByText('Дача', { exact: true })).toBeVisible();

  const names = {
    dacha: 'Дача с очень длинным названием для большого семейного сада',
    home: 'Домашний участок с длинным названием для городского огорода',
  };
  await page.evaluate(async (plotNames) => {
    const repository =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repository) throw new Error('Garden repository unavailable');
    for (const [id, name] of Object.entries(plotNames)) {
      const plot = await repository.getPlot(id);
      if (!plot) throw new Error('Test plot unavailable');
      await repository.updatePlot(id, { name, location: plot.location });
    }
  }, names);

  await page.getByRole('link', { name: 'Задачи', exact: true }).click();
  const select = page.getByRole('combobox', { name: 'Участок' });
  await expect(select).toBeVisible();
  await expect(
    page.getByRole('button', { name: names.dacha, exact: true }),
  ).toHaveCount(0);
  await page
    .getByText(names.dacha, { exact: true })
    .filter({ visible: true })
    .click();
  await expect(select).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('option', { name: names.home, exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\?plotId=home$/);
  await expect(select).toHaveValue(names.home);
  await expect(page.getByRole('listbox', { name: 'Участок' })).toBeHidden();
  await expect(
    page.getByText(names.home, { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Осмотреть места для будущих посадок'),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('loads the remaining tasks on scroll and retries a failed page at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=dacha');
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  const tasks = plan.getByRole('listitem');
  await expect(tasks).toHaveCount(100);

  await page.evaluate(() => {
    const repository =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repository) throw new Error('Garden repository unavailable');
    const readTasks = repository.getMonthlyTasks.bind(repository);
    let failed = false;
    repository.getMonthlyTasks = (plotId, month, pagination) => {
      if (pagination?.pageToken && !failed) {
        failed = true;
        return Promise.reject(
          new Error('Simulated failure reading the next page'),
        );
      }
      return readTasks(plotId, month, pagination);
    };
  });

  await tasks.nth(99).scrollIntoViewIfNeeded();
  await expect(plan.getByRole('alert')).toHaveText(
    'Не удалось загрузить следующие задачи.',
  );
  await expect(tasks).toHaveCount(100);
  await plan.getByRole('button', { name: 'Повторить', exact: true }).click();

  await expect(tasks).toHaveCount(110);
  await expect(plan.getByRole('alert')).toHaveCount(0);
  const rows = await tasks.allTextContents();
  expect(new Set(rows).size).toBe(110);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test.describe('Monthly plan viewed from another time zone', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('shows the plot date only when the calendar days differ', async ({
    page,
  }) => {
    await page.clock.setFixedTime(now);
    await page.goto('/tasks?plotId=dacha');

    const plan = page.getByRole('region', { name: 'Задачи на май' });
    await expect(
      plan.getByText('Местная дата — 1 мая', { exact: true }),
    ).toBeVisible();

    await page.clock.setFixedTime(new Date('2026-05-01T12:00:00Z'));
    await page.reload();
    await expect(
      plan.getByText('Осмотреть яблони', { exact: true }),
    ).toBeVisible();
    await expect(
      plan.getByText('Местная дата — 1 мая', { exact: true }),
    ).toHaveCount(0);
  });
});
