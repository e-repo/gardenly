import { expect, test } from '@playwright/test';

const now = new Date('2026-04-30T21:00:00Z');

test('confirms ordinary task completion, shows timer snackbar and opens history at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=home');
  const title = 'Подкормить грядки для будущих посадок';
  const home = page.getByRole('button', { name: 'Дом', exact: true });
  const dacha = page.getByRole('button', { name: 'Дача', exact: true });
  await expect(home).toHaveCSS('background-color', 'rgb(0, 150, 136)');
  await expect(dacha).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await dacha.click();
  await expect(dacha).toHaveCSS('background-color', 'rgb(0, 150, 136)');
  await expect(home).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await home.click();

  const plan = page.getByRole('region', { name: 'Задачи на май' });
  await plan.getByRole('button', { name: /В любую погоду/ }).click();
  const row = plan.getByRole('listitem').filter({ hasText: title });
  await expect(row.getByRole('checkbox')).toHaveCount(0);
  await row.getByRole('link').getByText('08.05', { exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\/system-feed-beds$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(
    page.getByText('Равномерно внесите органическую', { exact: false }),
  ).toBeVisible();
  const actions = page.getByRole('group', { name: 'Действия экрана' });
  const background = await page
    .getByRole('main')
    .evaluate((main) => getComputedStyle(main).backgroundColor);
  await expect(actions).toHaveCSS('background-color', background);
  await expect(actions.getByRole('heading')).toHaveCount(0);
  await expect(actions.getByRole('button')).toHaveCount(0);
  const back = actions.getByRole('link', { name: 'К списку задач' });
  await expect(back).toHaveText('');
  const completion = page.getByRole('button', { name: 'Отметить выполненной' });
  const card = page.getByRole('region', { name: title });
  const cardBounds = await card.boundingBox();
  const actionBounds = await completion.boundingBox();
  if (!cardBounds || !actionBounds)
    throw new Error('Missing card or completion bounds');
  expect(actionBounds.x).toBe(cardBounds.x);
  expect(actionBounds.width).toBe(cardBounds.width);
  expect(actionBounds.y).toBeGreaterThan(cardBounds.y + cardBounds.height);

  await completion.click();
  const confirmDialog = page.getByRole('dialog', {
    name: 'Отметить задачу выполненной?',
  });
  await expect(confirmDialog).toBeVisible();
  await confirmDialog
    .getByRole('button', { name: 'Отмена', exact: true })
    .click();
  await expect(confirmDialog).toBeHidden();
  await expect(page.getByText('Открыта', { exact: true })).toBeVisible();

  await completion.click();
  await expect(confirmDialog).toBeVisible();
  await confirmDialog
    .getByRole('button', { name: 'Подтвердить', exact: true })
    .click();
  await expect(confirmDialog).toBeHidden();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();

  const notice = page.getByText('Задача перемещена в историю ухода', {
    exact: true,
  });
  await expect(notice).toHaveCSS('color', 'rgb(38, 50, 56)');
  await expect(page.locator('.v-snackbar__timer')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Отменить', exact: true }),
  ).toHaveCount(0);
  const closeNotice = page.getByRole('button', {
    name: 'Закрыть уведомление',
    exact: true,
  });
  await expect(closeNotice).toBeInViewport();
  const closeBounds = await closeNotice.boundingBox();
  const navBounds = await page
    .getByRole('link', { name: 'Задачи', exact: true })
    .boundingBox();
  if (!closeBounds || !navBounds)
    throw new Error('Missing close or navigation bounds');
  expect(closeBounds.y + closeBounds.height).toBeLessThanOrEqual(navBounds.y);

  const historyLink = page.getByRole('link', {
    name: 'историю ухода',
    exact: true,
  });
  await expect(historyLink).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/tasks\?plotId=home$/);
  await expect(home).toHaveAttribute('aria-pressed', 'true');
  await expect(plan.getByRole('listitem')).toHaveCount(0);
  await expect(plan.getByText(/100\s*%/)).toBeVisible();

  await historyLink.click();
  await expect(page).toHaveURL(/\/plots\/home\/history$/);
  await expect(
    page.getByRole('heading', { name: 'История ухода' }),
  ).toBeVisible();
});

test('cancels and records a treatment and closes or follows snackbar at 390 px', async ({
  page,
}) => {
  await page.clock.setFixedTime(now);
  await page.goto('/tasks?plotId=dacha');
  const plan = page.getByRole('region', { name: 'Задачи на май' });
  await plan.getByRole('button', { name: /Ожидают погоды/ }).click();
  const title = 'Обработка яблони';
  const row = plan.getByRole('listitem').filter({ hasText: title });
  const work = row.getByText(title, { exact: true });
  const plant = row.getByText('Яблоня Антоновка · у забора', { exact: true });
  await expect(plant).toBeVisible();
  const workBounds = await work.boundingBox();
  const plantBounds = await plant.boundingBox();
  if (!workBounds || !plantBounds)
    throw new Error('Missing work or plant bounds');
  expect(plantBounds.y).toBeGreaterThanOrEqual(
    workBounds.y + workBounds.height,
  );
  const fontSize = (element: Element) =>
    Number.parseFloat(getComputedStyle(element).fontSize);
  const [workSize, plantSize] = await Promise.all([
    work.evaluate(fontSize),
    plant.evaluate(fontSize),
  ]);
  expect(plantSize).toBeLessThan(workSize);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const dialog = page.getByRole('dialog', { name: 'Записать обработку' });
  await plant.click();
  await expect(
    page.getByRole('heading', { name: title, exact: true, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText('Дача · Яблоня Антоновка · у забора', { exact: true }),
  ).toBeVisible();
  const back = page.getByRole('link', { name: 'К списку задач' });
  const backBounds = await back.boundingBox();
  expect(backBounds?.width).toBeGreaterThanOrEqual(44);
  expect(backBounds?.height).toBeGreaterThanOrEqual(44);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  const completion = page.getByRole('button', { name: 'Отметить выполненной' });
  await completion.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Открыта', { exact: true })).toBeVisible();

  await completion.click();
  await expect(dialog.getByText('Дата и время на участке')).toBeVisible();
  const date = dialog.getByLabel('Дата', { exact: true });
  const calendar = page.getByRole('dialog', { name: 'Выбор даты' });
  await expect(date).toHaveValue('01.05.2026');
  await expect(dialog.getByLabel('Время', { exact: true })).toHaveValue(
    '00:00',
  );
  await dialog.getByLabel('Время', { exact: true }).fill('00:45');
  await date.tap();
  const previous = calendar.getByRole('button', { name: 'Предыдущий месяц' });
  await expect(previous).toBeInViewport({ ratio: 1 });
  await previous.tap();
  await calendar.getByRole('button', { name: / 30 апреля 2026/ }).tap();
  await expect(calendar).toBeHidden();
  await expect(date).toBeFocused();
  await expect(date).toHaveValue('30.04.2026');

  await date.press('Space');
  await expect(
    calendar.getByRole('button', { name: / 30 апреля 2026/, pressed: true }),
  ).toBeVisible();
  const close = calendar.getByRole('button', { name: 'Закрыть' });
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.tap();
  await expect(calendar).toBeHidden();
  await expect(date).toBeFocused();
  await expect(date).toHaveValue('30.04.2026');
  await expect(dialog.getByLabel('Время', { exact: true })).toHaveValue(
    '00:45',
  );
  await dialog.getByLabel('Препарат', { exact: true }).fill('Препарат');
  await dialog
    .getByLabel('Дозировка', { exact: true })
    .fill('Записанная дозировка');
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Задача перемещена в историю ухода', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('.v-snackbar__timer')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Отменить', exact: true }),
  ).toHaveCount(0);

  await back.click();
  await expect(page).toHaveURL(/\/tasks\?plotId=dacha$/);
  await expect(
    plan.getByRole('button', { name: /Ожидают погоды/ }),
  ).toContainText('0');
  await page.getByRole('link', { name: 'историю ухода', exact: true }).click();
  await expect(page).toHaveURL(/\/plots\/dacha\/history$/);
  await expect(page.getByText('Препарат', { exact: false })).toBeVisible();
});
