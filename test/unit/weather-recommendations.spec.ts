import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import {
  prepareForecast,
  type ForecastInterval,
} from '~/data/mock/task-forecast';
import * as examples from '~/data/mock/monthly-tasks';

const start = '2026-05-01T10:00:00Z';
const end = '2026-05-01T14:00:00Z';
const month = '2026-05';
const dry = { start, end, precipitationMm: 0, temperatureC: 18, windMs: 2 };
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Weather recommendations', () => {
  it('prepares seven local calendar days per plot and distinguishes rain, missing data and a forecast failure', async () => {
    const now = new Date('2026-04-30T22:00:00Z');
    vi.setSystemTime(now);
    const repo = new MockGardenRepository(now);
    const dacha = await repo.getPlot('dacha');
    if (!dacha) throw new Error('Missing plot');
    const rows = prepareForecast(now)(dacha);
    expect(rows[0]?.start).toBe('2026-04-30T22:00:00Z');
    expect(rows[0]?.end).toBe('2026-05-01T03:00:00Z');
    expect(rows.at(-1)?.end).toBe('2026-05-07T21:00:00Z');
    expect(rows.some((row) => row.windMs === undefined)).toBe(true);
    expect(
      (await repo.getMonthlyTasks('dacha', month)).recommendationStatus,
    ).toBe('available');
    expect(
      (await repo.getTask('system-first-treatment'))?.weatherWindow,
    ).toEqual({
      start: '2026-04-30T22:00:00Z',
      end: '2026-05-01T01:00:00Z',
      reason: 'initialTreatment',
    });
    expect(
      (await repo.getMonthlyTasks('home', month)).recommendationStatus,
    ).toBe('none');
    expect(
      (await repo.getMonthlyTasks('unknown', month)).recommendationStatus,
    ).toBe('unavailable');
    const broken = new MockGardenRepository(now, () => {
      throw new Error('Offline');
    });
    const page = await broken.getMonthlyTasks('dacha', month);
    expect(page.recommendationStatus).toBe('unavailable');
    expect(page.tasks).toHaveLength(100);
    expect(page.tasks.every((task) => !task.isWeatherWindowOpen)).toBe(true);
    vi.setSystemTime(new Date('2026-05-07T21:00:00Z'));
    expect(
      (await repo.getMonthlyTasks('dacha', month)).recommendationStatus,
    ).toBe('unavailable');
  });

  it.each([
    ['before', '2026-05-01T09:59:59Z', false, false],
    ['start', start, true, true],
    ['exact drying time', '2026-05-01T12:00:00Z', true, true],
    ['short dry interval', '2026-05-01T12:00:01Z', true, false],
    ['end', end, false, false],
  ] as const)(
    'evaluates the %s boundary',
    async (_label, time, inspect, treat) => {
      const now = new Date(time);
      vi.setSystemTime(now);
      const repo = new MockGardenRepository(now, () => [dry]);
      const page = await repo.getMonthlyTasks('dacha', month);
      const rest = page.nextPageToken
        ? await repo.getMonthlyTasks('dacha', month, {
            pageToken: page.nextPageToken,
          })
        : undefined;
      const all = [...page.tasks, ...(rest?.tasks ?? [])];
      for (const [id, open] of [
        ['system-inspect-apples', inspect],
        ['system-first-treatment', treat],
        ['system-treat-apples', false],
      ] as const) {
        expect(all.find((task) => task.id === id)?.isWeatherWindowOpen).toBe(
          open,
        );
        expect(Boolean((await repo.getTask(id))?.weatherWindow)).toBe(open);
      }
      await repo.completeTask('system-inspect-apples', { performedAt: time });
      expect(
        (await repo.getTask('system-inspect-apples'))?.weatherWindow,
      ).toBeUndefined();
    },
  );

  it.each([
    { precipitationMm: undefined },
    { windMs: undefined },
    { temperatureC: undefined },
    { temperatureC: 29 },
    { windMs: 5 },
    { precipitationMm: 1 },
  ])('requires all demo product conditions %j', async (override) => {
    vi.setSystemTime(new Date(start));
    const repo = new MockGardenRepository(new Date(start), () => [
      { ...dry, ...override },
    ]);
    expect(
      (await repo.getTask('system-first-treatment'))?.weatherWindow,
    ).toBeUndefined();
  });

  it('clips the usable time at the local month boundary', async () => {
    const now = new Date('2026-05-31T20:00:00Z');
    vi.setSystemTime(now);
    const repo = new MockGardenRepository(now, () => [
      { ...dry, start: '2026-05-31T18:00:00Z', end: '2026-06-01T10:00:00Z' },
    ]);
    expect(
      (await repo.getTask('system-first-treatment'))?.weatherWindow,
    ).toBeUndefined();
    expect(
      (await repo.getTask('system-inspect-apples'))?.weatherWindow?.end,
    ).toBe('2026-05-31T21:00:00Z');
  });

  it('paginates 130 priority tasks before ordinary tasks and keeps a stable snapshot as the forecast changes', async () => {
    vi.setSystemTime(new Date(start));
    const rows = Array.from(
      { length: 130 },
      (_, i) =>
        ({
          id: String(i).padStart(3, '0'),
          title: 'Inspect trees',
          date: '2026-05-27',
          source: 'system',
          type: 'inspection',
          status: 'open',
          plotId: 'dacha',
        }) as const,
    ).reverse();
    const [sample] = rows;
    if (!sample) throw new Error('Expected demo tasks');
    vi.spyOn(examples, 'createSystemTaskExamples').mockReturnValue([
      ...rows,
      { ...sample, id: 'ordinary', date: '2026-05-05', type: 'other' },
    ]);
    let forecast: ForecastInterval[] = [dry];
    const repo = new MockGardenRepository(new Date(start), () => forecast);
    const first = await repo.getMonthlyTasks('dacha', month);
    forecast = [{ ...dry, precipitationMm: 3 }];
    const second = await repo.getMonthlyTasks('dacha', month, {
      pageToken: first.nextPageToken,
    });
    const all = [...first.tasks, ...second.tasks];
    expect(first.tasks).toHaveLength(100);
    expect(all.filter((row) => row.isWeatherWindowOpen)).toHaveLength(130);
    expect(all.map((row) => row.id)).toEqual([
      ...rows.map((row) => row.id).sort(),
      'ordinary',
    ]);
    expect(second.recommendationStatus).toBe('available');
    const refreshed = await repo.getMonthlyTasks('dacha', month);
    expect(refreshed.recommendationStatus).toBe('none');
    expect(refreshed.tasks[0]?.id).toBe('ordinary');
  });
});
