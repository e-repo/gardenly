import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import {
  evaluateForecast,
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

    const dachaSummary = await repo.getMonthlyPlanSummary('dacha', month);
    expect(dachaSummary.recommendationStatus).toBe('available');
    expect(dachaSummary.groups).toEqual([
      { group: 'weather-open', count: 1 },
      { group: 'weather-waiting', count: 1 },
      { group: 'any-weather', count: 107 },
    ]);
    expect(
      (await repo.getTask('system-first-treatment'))?.weatherWindow,
    ).toEqual({
      start: '2026-04-30T22:00:00Z',
      end: '2026-05-01T01:00:00Z',
      reason: 'initialTreatment',
    });

    const homeSummary = await repo.getMonthlyPlanSummary('home', month);
    expect(homeSummary.recommendationStatus).toBe('none');
    expect(homeSummary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 0 },
      { group: 'any-weather', count: 1 },
    ]);
    expect(
      (await repo.getMonthlyPlanSummary('unknown', month)).recommendationStatus,
    ).toBe('unavailable');

    const broken = new MockGardenRepository(now, () => {
      throw new Error('Offline');
    });
    const brokenSummary = await broken.getMonthlyPlanSummary('dacha', month);
    expect(brokenSummary.recommendationStatus).toBe('unavailable');
    expect(brokenSummary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 2 },
      { group: 'any-weather', count: 107 },
    ]);
    const openPage = await broken.getMonthlyTasks('dacha', month, {
      group: 'weather-open',
    });
    expect(openPage.tasks).toEqual([]);
    const waitingPage = await broken.getMonthlyTasks('dacha', month, {
      group: 'weather-waiting',
    });
    expect(waitingPage.tasks).toHaveLength(2);

    vi.setSystemTime(new Date('2026-05-07T21:00:00Z'));
    expect(
      (await repo.getMonthlyPlanSummary('dacha', month)).recommendationStatus,
    ).toBe('unavailable');
  });

  it.each([
    ['before', '2026-05-01T09:59:59Z', false],
    ['start', start, true],
    ['exact drying time', '2026-05-01T12:00:00Z', true],
    ['short dry interval', '2026-05-01T12:00:01Z', false],
    ['end', end, false],
  ] as const)('evaluates the %s boundary', async (_label, time, treat) => {
    const now = new Date(time);
    vi.setSystemTime(now);
    const repo = new MockGardenRepository(now, () => [dry]);
    const openTasks = (
      await repo.getMonthlyTasks('dacha', month, { group: 'weather-open' })
    ).tasks;
    const waitingTasks = (
      await repo.getMonthlyTasks('dacha', month, { group: 'weather-waiting' })
    ).tasks;
    const anyTasks = (
      await repo.getMonthlyTasks('dacha', month, { group: 'any-weather' })
    ).tasks;
    const all = [...openTasks, ...waitingTasks];
    for (const [id, open] of [
      ['system-first-treatment', treat],
      ['system-treat-apples', false],
    ] as const) {
      expect(all.find((task) => task.id === id)?.weatherGroup).toBe(
        open ? 'weather-open' : 'weather-waiting',
      );
      expect(Boolean((await repo.getTask(id))?.weatherWindow)).toBe(open);
    }
    expect(
      anyTasks.find((task) => task.id === 'system-prune-apples')?.weatherGroup,
    ).toBe('any-weather');
    expect(
      (await repo.getTask('system-prune-apples'))?.weatherWindow,
    ).toBeUndefined();
    await repo.completeTask('system-first-treatment', {
      performedAt: time,
      productName: 'Демо-А',
      dosage: '2 мл',
    });
    expect(
      (await repo.getTask('system-first-treatment'))?.weatherWindow,
    ).toBeUndefined();
    const afterCompleteOpen = await repo.getMonthlyTasks('dacha', month, {
      group: 'weather-open',
    });
    const afterCompleteWaiting = await repo.getMonthlyTasks('dacha', month, {
      group: 'weather-waiting',
    });
    expect(
      [...afterCompleteOpen.tasks, ...afterCompleteWaiting.tasks].some(
        (task) => task.id === 'system-first-treatment',
      ),
    ).toBe(false);
  });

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
    const windowCrossingMonth = {
      ...dry,
      start: '2026-05-31T17:00:00Z',
      end: '2026-06-01T10:00:00Z',
    };
    const earlyNow = new Date('2026-05-31T17:00:00Z');
    vi.setSystemTime(earlyNow);
    const earlyRepo = new MockGardenRepository(earlyNow, () => [
      windowCrossingMonth,
    ]);
    expect(
      (await earlyRepo.getTask('system-first-treatment'))?.weatherWindow,
    ).toEqual({
      start: '2026-05-31T17:00:00Z',
      end: '2026-05-31T19:00:00Z',
      reason: 'initialTreatment',
    });

    const lateNow = new Date('2026-05-31T20:00:00Z');
    vi.setSystemTime(lateNow);
    const lateRepo = new MockGardenRepository(lateNow, () => [
      windowCrossingMonth,
    ]);
    expect(
      (await lateRepo.getTask('system-first-treatment'))?.weatherWindow,
    ).toBeUndefined();
  });

  it('paginates 130 tasks in weather-open and keeps a stable snapshot as the forecast changes', async () => {
    vi.setSystemTime(new Date(start));
    const rows = Array.from(
      { length: 130 },
      (_, i) =>
        ({
          id: String(i).padStart(3, '0'),
          title: 'Treat trees',
          date: '2026-05-27',
          source: 'system',
          type: 'treatment',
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
    const summary = await repo.getMonthlyPlanSummary('dacha', month);
    expect(summary.recommendationStatus).toBe('available');
    expect(summary.groups).toEqual([
      { group: 'weather-open', count: 130 },
      { group: 'weather-waiting', count: 0 },
      { group: 'any-weather', count: 1 },
    ]);

    const first = await repo.getMonthlyTasks('dacha', month, {
      group: 'weather-open',
    });
    forecast = [{ ...dry, precipitationMm: 3 }];
    const second = await repo.getMonthlyTasks('dacha', month, {
      group: 'weather-open',
      pageToken: first.nextPageToken,
    });
    const all = [...first.tasks, ...second.tasks];
    expect(first.tasks).toHaveLength(100);
    expect(second.tasks).toHaveLength(30);
    expect(second.nextPageToken).toBeUndefined();
    expect(all.every((row) => row.weatherGroup === 'weather-open')).toBe(true);
    expect(all.map((row) => row.id)).toEqual(rows.map((row) => row.id).sort());

    const refreshedSummary = await repo.getMonthlyPlanSummary('dacha', month);
    expect(refreshedSummary.recommendationStatus).toBe('none');
    expect(refreshedSummary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 130 },
      { group: 'any-weather', count: 1 },
    ]);
    const anyPage = await repo.getMonthlyTasks('dacha', month, {
      group: 'any-weather',
    });
    expect(anyPage.tasks.map((row) => row.id)).toEqual(['ordinary']);
  });

  it('reports forecast unavailable when the current interval lacks indicators or has a gap before a future interval', async () => {
    const currentNow = '2026-05-01T10:30:00Z';
    const monthEnd = '2026-05-31T21:00:00Z';
    const future: ForecastInterval = {
      start: '2026-05-01T11:00:00Z',
      end: '2026-05-01T14:00:00Z',
      precipitationMm: 0,
      temperatureC: 18,
      windMs: 2,
    };
    const missingCurrentIndicators: ForecastInterval[] = [
      { start: '2026-05-01T10:00:00Z', end: '2026-05-01T11:00:00Z' },
      future,
    ];
    const gapBeforeFuture: ForecastInterval[] = [future];

    expect(
      evaluateForecast(missingCurrentIndicators, currentNow, monthEnd),
    ).toEqual({
      available: false,
      initialTreatment: undefined,
    });
    expect(evaluateForecast(gapBeforeFuture, currentNow, monthEnd)).toEqual({
      available: false,
      initialTreatment: undefined,
    });

    vi.setSystemTime(new Date(currentNow));
    for (const intervals of [missingCurrentIndicators, gapBeforeFuture]) {
      const repo = new MockGardenRepository(
        new Date(currentNow),
        () => intervals,
      );
      const summary = await repo.getMonthlyPlanSummary('dacha', month);
      expect(summary.recommendationStatus).toBe('unavailable');
      expect(summary.groups).toEqual([
        { group: 'weather-open', count: 0 },
        { group: 'weather-waiting', count: 2 },
        { group: 'any-weather', count: 107 },
      ]);
    }
  });
});
