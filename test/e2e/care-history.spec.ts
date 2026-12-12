import { expect, test, type Page } from '@playwright/test';
import type { GardenRepository } from '../../app/domain/garden';

interface NuxtRoot extends Element {
  __vue_app__: { $nuxt: { $gardenRepository: GardenRepository } };
}

async function openHistory(page: Page) {
  await page.getByRole('link', { name: /Дача/ }).click();
  await page.getByRole('link', { name: 'История ухода' }).click();
  await expect(page).toHaveURL(/\/plots\/dacha\/history$/);
  await expect(
    page.getByRole('heading', { name: 'История ухода' }),
  ).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-25T10:00:00Z'));
});

test('shows a completed task, switches plots and reorders an edited manual treatment at 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/tasks/system-inspect-apples');
  await page.getByRole('button', { name: 'Отметить выполненной' }).click();
  await expect(page.getByText('Выполнена', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Мой сад' }).click();
  await openHistory(page);
  const rows = page.getByRole('listitem');
  await expect(rows.first()).toContainText('Яблоня Антоновка');
  await expect(rows.first()).toContainText('13:00');
  await expect(rows.first().getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Дом', exact: true }).click();
  await expect(page).toHaveURL(/\/plots\/home\/history$/);
  await expect(page.getByText(/Здесь пока нет работ/)).toBeVisible();
  await page.getByRole('button', { name: 'Дача', exact: true }).click();
  await expect(page).toHaveURL(/\/plots\/dacha\/history$/);
  await page.getByRole('button', { name: 'Записать работу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Записать работу' });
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
  await editor.getByLabel('Дата', { exact: true }).click();
  await calendar.getByRole('button', { name: / 14 мая 2026/ }).click();
  await editor.getByRole('button', { name: 'Сохранить' }).click();
  await expect(rows.nth(1)).toContainText('Препарат для сада · 2 мл');
  await expect(rows).toHaveCount(5);
  const timeline = await page.getByRole('list').boundingBox();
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

test('paginates a calendar range and preserves the period when switching plots', async ({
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
      await repo.createCareEvent('dacha', {
        type: 'watering',
        performedAt: `2026-05-${String(i).padStart(2, '0')}T08:00:00Z`,
        note: `Полив №${String(i)}`,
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
  const rows = page.getByRole('listitem');
  await expect(rows.first()).toContainText('Полив №13');
  await expect(rows).toHaveCount(10);
  await rows.last().scrollIntoViewIfNeeded();
  await expect(rows).toHaveCount(13);
  await expect(rows.last()).toContainText('Полив №2');
  await page.getByRole('button', { name: 'Дом', exact: true }).click();
  await expect(page).toHaveURL(/\/plots\/home\/history$/);
  await expect(period).toHaveValue('02.05.2026 – 13.05.2026');
  await page.getByRole('button', { name: 'Очистить период' }).click();
  await expect(period).toHaveValue('За всё время');
});
