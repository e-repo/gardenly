import { expect, test, type Page } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

const now = new Date('2026-04-30T21:00:00Z');

async function openTasksWithMorePlots(page: Page) {
  await page.goto('/garden');
  await expect(page.getByText('Дача', { exact: true })).toBeVisible();

  const plots = await page.evaluate(async () => {
    const repository =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    const home = await repository?.getPlot('home');
    if (!repository || !home) throw new Error('Test plot unavailable');
    return Promise.all(
      Array.from({ length: 16 }, (_, index) =>
        repository.createPlot({
          name: 'Новый участок ' + String(index + 1),
          location: home.location,
        }),
      ),
    );
  });

  await page.getByRole('link', { name: 'Задачи', exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\?plotId=dacha$/);
  return plots;
}

test('opens tasks from the navigation and saves a task for the selected plot at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/garden');
  await page.getByRole('link', { name: 'Задачи', exact: true }).click();

  await expect(page).toHaveURL(/\/tasks\?plotId=dacha$/);
  const dacha = page.getByRole('button', { name: 'Дача', exact: true });
  const home = page.getByRole('button', { name: 'Дом', exact: true });
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  await expect(dacha).toHaveAttribute('aria-pressed', 'true');
  await plan.getByRole('button', { name: /Подходящее время/ }).click();
  await expect(
    page.getByText('Осмотреть яблони', { exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const repository =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repository) throw new Error('Garden repository unavailable');
    await Promise.all(
      Array.from({ length: 100 }, (_, index) =>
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
  await plan.getByRole('button', { name: /В любую погоду/ }).click();
  await expect(plan.getByRole('listitem')).toHaveCount(100);
  await plan.getByRole('button', { name: /Ожидают погоды/ }).click();
  await expect(
    plan.getByText('Осмотреть места для будущих посадок'),
  ).toBeVisible();
  const addTask = plan.getByRole('button', { name: 'Добавить задачу' });
  await expect(addTask).toBeInViewport();
  expect(await addTask.boundingBox()).toMatchObject({ width: 44, height: 44 });
  await addTask.click();

  const dialog = page.getByRole('dialog', { name: 'Добавить задачу' });
  await expect(dialog.getByText('Участок: Дом')).toBeVisible();
  const date = dialog.getByLabel('Дата', { exact: true });
  const calendar = page.getByRole('dialog', { name: 'Выбор даты' });
  await expect(date).toHaveValue('01.05.2026');
  await dialog
    .getByLabel('Название', { exact: true })
    .fill('Подготовить опоры');
  await date.press('Enter');
  await expect(
    calendar.getByRole('button', { name: / 1 мая 2026/, pressed: true }),
  ).toHaveCSS('background-color', 'rgb(0, 150, 136)');
  await expect(
    calendar.getByRole('button', { name: 'Следующий месяц' }),
  ).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(date).toBeFocused();
  await expect(date).toHaveValue('01.05.2026');

  await date.tap();
  const day = calendar.getByRole('button', { name: / 4 мая 2026/ });
  await expect(day).toBeInViewport({ ratio: 1 });
  await expect(
    calendar.getByRole('button', { name: / 31 мая 2026/ }),
  ).toBeInViewport({ ratio: 1 });
  await day.tap();
  await expect(calendar).toBeHidden();
  await expect(date).toBeFocused();
  await expect(date).toHaveValue('04.05.2026');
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

test.describe('Scrollable plot selector', () => {
  test.describe('Desktop', () => {
    test.use({
      viewport: { width: 1280, height: 900 },
      isMobile: false,
      hasTouch: false,
    });

    test('scrolls the plot buttons with the arrows and selects an offscreen plot', async ({
      page,
    }) => {
      const plots = await openTasksWithMorePlots(page);
      const plot = plots[3];
      if (!plot) throw new Error('Missing target plot');
      const selector = page.getByRole('group', { name: 'Участок' });
      const back = selector.getByRole('button', {
        name: 'Прокрутить участки назад',
      });
      const forward = selector.getByRole('button', {
        name: 'Прокрутить участки вперёд',
      });
      const dacha = selector.getByRole('button', { name: 'Дача', exact: true });
      const target = selector.getByRole('button', {
        name: plot.name,
        exact: true,
      });

      await expect(back).toBeDisabled();
      await expect(target).not.toBeInViewport();
      await forward.click();
      await expect(target).toBeInViewport({ ratio: 1 });
      await back.click();
      await expect(dacha).toBeInViewport({ ratio: 1 });
      await forward.click();
      await expect(target).toBeInViewport({ ratio: 1 });

      await target.click();
      await expect(page).toHaveURL(
        (url) => url.searchParams.get('plotId') === plot.id,
      );
      await expect(target).toHaveAttribute('aria-pressed', 'true');
      await expect(dacha).toHaveAttribute('aria-pressed', 'false');
    });
  });

  test('swipes the plot buttons at 390 px and keeps the selected plot highlighted', async ({
    page,
  }) => {
    const plots = await openTasksWithMorePlots(page);
    const plot = plots[2];
    if (!plot) throw new Error('Missing target plot');
    const selector = page.getByRole('group', { name: 'Участок' });
    const dacha = selector.getByRole('button', { name: 'Дача', exact: true });
    const home = selector.getByRole('button', { name: 'Дом', exact: true });
    const target = selector.getByRole('button', {
      name: plot.name,
      exact: true,
    });
    await expect(selector.getByRole('button')).toHaveCount(plots.length + 2);
    await expect(target).not.toBeInViewport();
    await expect(dacha).toHaveCSS('background-color', 'rgb(0, 150, 136)');
    await expect(home).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(dacha).toHaveCSS('border-radius', '4px');
    await expect(home).toHaveCSS('border-radius', '4px');
    const dachaBox = await dacha.boundingBox();
    const homeBox = await home.boundingBox();
    const stripBox = await selector.boundingBox();
    if (!dachaBox || !homeBox || !stripBox) {
      throw new Error('Plot buttons must be displayed');
    }
    expect(homeBox.x).toBeGreaterThan(dachaBox.x + dachaBox.width);
    expect(
      await dacha.evaluate((button) => {
        let ancestor = button.parentElement;
        while (ancestor && getComputedStyle(ancestor).overflowX !== 'auto') {
          ancestor = ancestor.parentElement;
        }
        return ancestor && getComputedStyle(ancestor).scrollbarWidth;
      }),
    ).toBe('none');

    const client = await page.context().newCDPSession(page);
    const startX = Math.floor(stripBox.x + stripBox.width - 24);
    const y = Math.floor(stripBox.y + stripBox.height / 2);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: startX, y }],
    });
    for (let step = 1; step <= 12; step += 1) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: startX - step * 23, y }],
      });
    }
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });

    await expect(target).toBeInViewport({ ratio: 0.5 });
    await target.tap();
    await expect(page).toHaveURL(
      (url) => url.searchParams.get('plotId') === plot.id,
    );
    await expect(target).toHaveAttribute('aria-pressed', 'true');
    await expect(target).toHaveCSS('background-color', 'rgb(0, 150, 136)');
    await expect(dacha).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  });
});

test('loads the remaining tasks in a group on scroll and retries a failed page at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=dacha');
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  await plan.getByRole('button', { name: /В любую погоду/ }).click();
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
      if (pagination.pageToken && !failed) {
        failed = true;
        return Promise.reject(
          new Error('Simulated failure reading the next page'),
        );
      }
      return readTasks(plotId, month, pagination);
    };
  });

  await expect(plan.locator('.v-expansion-panel-text').nth(2)).toHaveCSS(
    'overflow',
    'visible',
  );
  await tasks.nth(99).scrollIntoViewIfNeeded();
  await expect(plan.getByRole('alert')).toHaveText(
    'Не удалось загрузить следующие задачи.',
  );
  await expect(tasks).toHaveCount(100);
  await plan.getByRole('button', { name: 'Повторить', exact: true }).click();

  await expect(tasks).toHaveCount(106);
  await expect(plan.getByRole('alert')).toHaveCount(0);
  const rows = await tasks.allTextContents();
  expect(new Set(rows).size).toBe(106);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test.describe('Monthly plan viewed from another time zone', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('keeps the plot day selected and both edge columns accessible at 320 px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.clock.setFixedTime(now);
    await page.goto('/tasks?plotId=dacha');
    await page.getByRole('button', { name: 'Добавить задачу' }).tap();
    const date = page.getByLabel('Дата', { exact: true });
    await date.tap();
    const calendar = page.getByRole('dialog', { name: 'Выбор даты' });
    await expect(
      calendar.getByRole('button', { name: / 1 мая 2026/, pressed: true }),
    ).toBeVisible();
    await expect(
      calendar.getByRole('button', { name: / 4 мая 2026/ }),
    ).toBeInViewport({ ratio: 1 });
    const last = calendar.getByRole('button', { name: / 31 мая 2026/ });
    await expect(last).toBeInViewport({ ratio: 1 });
    await last.tap();
    await expect(date).toBeFocused();
    await expect(date).toHaveValue('31.05.2026');
  });

  test('shows the plot date only when the calendar days differ', async ({
    page,
  }) => {
    await page.clock.setFixedTime(now);
    await page.goto('/tasks?plotId=dacha');

    const plan = page.getByRole('region', { name: 'Задачи на май' });
    await expect(
      plan.getByText('Местная дата — 1 мая', { exact: true }),
    ).toBeVisible();
    await plan.getByRole('button', { name: /Подходящее время/ }).click();
    await expect(
      plan.getByText('Осмотреть яблони', { exact: true }),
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

test('starts with collapsed weather groups, remembers expanded state across navigation and opens the reason in plot time at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=dacha');
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  await expect(plan).toHaveCount(1);

  const openGroup = plan.getByRole('button', { name: /Подходящее время/ });
  const waitingGroup = plan.getByRole('button', { name: /Ожидают погоды/ });
  const anyGroup = plan.getByRole('button', { name: /В любую погоду/ });
  await expect(openGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(waitingGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(anyGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(openGroup).toContainText('3');
  await expect(waitingGroup).toContainText('1');
  await expect(anyGroup).toContainText('106');
  await expect(openGroup).toHaveCSS(
    'background-color',
    'rgba(255, 171, 145, 0.25)',
  );
  await expect(waitingGroup).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(anyGroup).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(plan.getByRole('link')).toHaveCount(0);

  await openGroup.tap();
  await expect(openGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(waitingGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(anyGroup).toHaveAttribute('aria-expanded', 'false');
  const links = plan.getByRole('link');
  await expect(links).toHaveCount(3);
  await expect(links.nth(2)).toContainText('Первичная обработка груш');
  await expect(links.nth(2)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  await waitingGroup.tap();
  await expect(waitingGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(openGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(anyGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(
    plan.getByText('Обработка яблони', { exact: true }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Мой сад', exact: true }).tap();
  await expect(page).toHaveURL(/\/garden$/);
  await page.getByRole('link', { name: 'Задачи', exact: true }).tap();
  await expect(page).toHaveURL(/\/tasks\?plotId=dacha$/);
  await expect(openGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(waitingGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(anyGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(
    plan.getByText('Обработка яблони', { exact: true }),
  ).toBeVisible();

  await page.reload();
  await expect(openGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(waitingGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(anyGroup).toHaveAttribute('aria-expanded', 'false');

  await links.nth(2).tap();
  await expect(page.getByText(/Для учебного препарата «Демо-А»/)).toBeVisible();
  await expect(
    page.getByText(/1 мая.*00:00.*03:00.*по времени участка/),
  ).toBeVisible();
  await page.getByRole('link', { name: 'К списку задач' }).tap();
  await expect(openGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(waitingGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(anyGroup).toHaveAttribute('aria-expanded', 'false');

  await plan.getByRole('button', { name: 'Добавить задачу' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Добавить задачу' });
  await dialog.getByLabel('Название', { exact: true }).fill('Починить калитку');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).tap();
  await expect(anyGroup).toHaveAttribute('aria-expanded', 'true');
  await expect(anyGroup).toContainText('107');
  await expect(
    plan.getByText('Починить калитку', { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test('keeps all three groups and retries an unavailable forecast at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=home');
  await expect(
    page.getByText('Сейчас нет подходящих работ по погоде.'),
  ).toBeVisible();
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  const openGroup = plan.getByRole('button', { name: /Подходящее время/ });
  await expect(openGroup).toContainText('0');
  await expect(openGroup).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

  await page.evaluate(() => {
    const repository =
      document.querySelector<NuxtRoot>('#__nuxt')?.__vue_app__.$nuxt
        .$gardenRepository;
    if (!repository) throw new Error('Missing repository');
    const readSummary = repository.getMonthlyPlanSummary.bind(repository);
    repository.getMonthlyPlanSummary = async (plot, month) => {
      repository.getMonthlyPlanSummary = readSummary;
      const result = await readSummary(plot, month);
      return {
        ...result,
        recommendationStatus: 'unavailable',
        groups: [
          { group: 'weather-open', count: 0 },
          { group: 'weather-waiting', count: 4 },
          { group: 'any-weather', count: 106 },
        ],
      };
    };
  });
  await page.getByRole('button', { name: 'Дача', exact: true }).tap();
  await expect(
    page.getByText('Прогноз для рекомендаций пока недоступен.'),
  ).toBeVisible();
  await expect(openGroup).toContainText('0');
  await expect(openGroup).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await plan.getByRole('button', { name: /В любую погоду/ }).tap();
  await expect(plan.getByRole('listitem')).toHaveCount(100);
  await page.getByRole('button', { name: 'Повторить', exact: true }).tap();
  await expect(openGroup).toContainText('3');
  await expect(openGroup).toHaveCSS(
    'background-color',
    'rgba(255, 171, 145, 0.25)',
  );
  await expect(
    page.getByText('Прогноз для рекомендаций пока недоступен.'),
  ).toHaveCount(0);
});
