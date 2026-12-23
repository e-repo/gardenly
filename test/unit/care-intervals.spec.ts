import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import {
  careIntervalRuleFor,
  evaluateCareInterval,
  normalizeProductName,
  type CareIntervalRule,
} from '~/data/mock/care-intervals';
import {
  evaluateRepeatTreatmentWindows,
  type ForecastInterval,
} from '~/data/mock/task-forecast';
import type { CareRecord, Task, TaskCareInterval } from '~/domain/garden';

afterEach(() => {
  vi.useRealTimers();
});

const timeZone = 'Europe/Moscow';

const appleTask: Task = {
  id: 'system-treat-apples',
  plotId: 'dacha',
  plantId: 'apple-antonovka',
  title: 'Обработка яблони',
  date: '2026-05-20',
  type: 'treatment',
  status: 'open',
};

const fiveDayRule: CareIntervalRule = {
  taskId: 'system-treat-apples',
  minimumIntervalHours: 5 * 24,
  allowedProducts: ['Скор'],
  targetScope: 'plant',
  minimumDryHours: 2,
};

function makeRecord(overrides: Partial<CareRecord> = {}): CareRecord {
  return {
    id: 'record-1',
    plotId: 'dacha',
    plantId: 'apple-antonovka',
    taskId: 'previous-task',
    type: 'treatment',
    performedDate: '2026-06-01',
    performedAt: '2026-06-01T06:00:00Z',
    productName: 'Скор',
    dosage: '2 мл на 10 л воды',
    createdAt: '2026-06-01T06:05:00Z',
    ...overrides,
  };
}

describe('Care interval evaluation', () => {
  it('resolves the synthetic rule for repeat apple treatment and normalizes product names', () => {
    expect(careIntervalRuleFor(appleTask)).toMatchObject({
      taskId: 'system-treat-apples',
      minimumIntervalHours: 14 * 24,
      minimumDryHours: 2,
    });
    expect(
      careIntervalRuleFor({ ...appleTask, id: 'system-first-treatment' }),
    ).toBeUndefined();
    expect(
      careIntervalRuleFor({ ...appleTask, type: 'pruning' }),
    ).toBeUndefined();
    expect(normalizeProductName('  Скор   Плюс ')).toBe('скор плюс');
  });

  it('uses exact performedAt for task records and respects the exact allowed boundary', () => {
    const records = [makeRecord({ performedAt: '2026-06-01T06:00:00Z' })];

    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        records,
        timeZone,
        '2026-06-06T05:59:59Z',
      ),
    ).toEqual({
      status: 'waiting',
      reason: 'intervalActive',
      earliestAllowedAt: '2026-06-06T06:00:00Z',
    });

    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        records,
        timeZone,
        '2026-06-06T06:00:00Z',
      ),
    ).toEqual({
      status: 'allowed',
      reason: 'intervalSatisfied',
      earliestAllowedAt: '2026-06-06T06:00:00Z',
    });
  });

  it('counts records without performedAt conservatively from the end of the local day regardless of entry order', () => {
    const dateOnlyNewer = makeRecord({
      id: 'date-only-newer',
      taskId: undefined,
      performedAt: undefined,
      performedDate: '2026-06-03',
      productName: '  сКоР  ',
      createdAt: '2026-06-02T10:00:00Z',
    });
    const taskOlder = makeRecord({
      id: 'task-older',
      performedAt: '2026-06-01T06:00:00Z',
      performedDate: '2026-06-01',
      createdAt: '2026-06-04T12:00:00Z',
    });

    // End of 2026-06-03 in Europe/Moscow (+03:00) is 2026-06-03T21:00:00Z.
    // + 5 days = 2026-06-08T21:00:00Z (2026-06-09 00:00 MSK).
    const result = evaluateCareInterval(
      appleTask,
      fiveDayRule,
      [taskOlder, dateOnlyNewer],
      timeZone,
      '2026-06-08T20:59:59Z',
    );
    expect(result).toEqual({
      status: 'waiting',
      reason: 'intervalActive',
      earliestAllowedAt: '2026-06-08T21:00:00Z',
    });

    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        [dateOnlyNewer, taskOlder],
        timeZone,
        '2026-06-08T21:00:00Z',
      ),
    ).toEqual({
      status: 'allowed',
      reason: 'intervalSatisfied',
      earliestAllowedAt: '2026-06-08T21:00:00Z',
    });
  });

  it('ignores records from other plots, other plants, non-treatment work and other products', () => {
    const base = makeRecord({
      id: 'matching',
      performedAt: '2026-06-01T06:00:00Z',
    });
    const otherPlot = makeRecord({
      id: 'other-plot',
      plotId: 'home',
      performedAt: '2026-06-05T10:00:00Z',
    });
    const otherPlant = makeRecord({
      id: 'other-plant',
      plantId: 'cherry-molodezhnaya',
      performedAt: '2026-06-05T10:00:00Z',
    });
    const pruning = makeRecord({
      id: 'pruning',
      type: 'pruning',
      performedAt: '2026-06-05T10:00:00Z',
    });
    const otherProduct = makeRecord({
      id: 'other-product',
      productName: 'Топаз',
      performedAt: '2026-06-05T10:00:00Z',
    });

    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        [base, otherPlot, otherPlant, pruning, otherProduct],
        timeZone,
        '2026-06-06T06:00:00Z',
      ),
    ).toEqual({
      status: 'allowed',
      reason: 'intervalSatisfied',
      earliestAllowedAt: '2026-06-06T06:00:00Z',
    });
  });

  it('reports insufficient data when a newer or sole record has ambiguous target or missing product, but ignores older ambiguous records', () => {
    const confirmed = makeRecord({
      id: 'confirmed',
      performedAt: '2026-06-02T08:00:00Z',
      performedDate: '2026-06-02',
    });
    const olderAmbiguousTarget = makeRecord({
      id: 'older-ambiguous',
      plantId: undefined,
      taskId: undefined,
      performedAt: undefined,
      performedDate: '2026-06-01',
    });
    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        [confirmed, olderAmbiguousTarget],
        timeZone,
        '2026-06-07T08:00:00Z',
      ),
    ).toEqual({
      status: 'allowed',
      reason: 'intervalSatisfied',
      earliestAllowedAt: '2026-06-07T08:00:00Z',
    });

    const newerAmbiguousTarget = makeRecord({
      id: 'newer-ambiguous-target',
      plantId: undefined,
      taskId: undefined,
      performedAt: undefined,
      performedDate: '2026-06-03',
    });
    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        [confirmed, newerAmbiguousTarget],
        timeZone,
        '2026-06-07T08:00:00Z',
      ),
    ).toEqual({
      status: 'insufficient-data',
      reason: 'ambiguousRecord',
    });

    const newerMissingProduct = makeRecord({
      id: 'newer-missing-product',
      productName: '   ',
      performedAt: '2026-06-04T08:00:00Z',
    });
    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        [confirmed, newerMissingProduct],
        timeZone,
        '2026-06-07T08:00:00Z',
      ),
    ).toEqual({
      status: 'insufficient-data',
      reason: 'ambiguousRecord',
    });

    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        [olderAmbiguousTarget],
        timeZone,
        '2026-06-07T08:00:00Z',
      ),
    ).toEqual({
      status: 'insufficient-data',
      reason: 'ambiguousRecord',
    });
  });

  it('handles plot-scoped rules, missing initial treatments and history read failures', () => {
    const plotTask: Task = { ...appleTask, plantId: undefined };
    const plotRule: CareIntervalRule = { ...fiveDayRule, targetScope: 'plot' };

    expect(
      evaluateCareInterval(
        plotTask,
        plotRule,
        [
          makeRecord({
            plantId: undefined,
            performedAt: '2026-06-01T06:00:00Z',
          }),
        ],
        timeZone,
        '2026-06-06T06:00:00Z',
      ),
    ).toEqual({
      status: 'allowed',
      reason: 'intervalSatisfied',
      earliestAllowedAt: '2026-06-06T06:00:00Z',
    });

    expect(
      evaluateCareInterval(
        plotTask,
        plotRule,
        [makeRecord({ plantId: 'apple-antonovka' })],
        timeZone,
        '2026-06-06T06:00:00Z',
      ),
    ).toEqual({
      status: 'insufficient-data',
      reason: 'ambiguousRecord',
    });

    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        [],
        timeZone,
        '2026-06-06T06:00:00Z',
      ),
    ).toEqual({
      status: 'insufficient-data',
      reason: 'noMatchingRecord',
    });

    expect(
      evaluateCareInterval(
        appleTask,
        fiveDayRule,
        null,
        timeZone,
        '2026-06-06T06:00:00Z',
      ),
    ).toEqual({
      status: 'insufficient-data',
      reason: 'historyUnavailable',
    });
  });
});

function suitable(start: string, end: string): ForecastInterval {
  return { start, end, precipitationMm: 0, temperatureC: 18, windMs: 2 };
}

function rainy(start: string, end: string): ForecastInterval {
  return { start, end, precipitationMm: 4, temperatureC: 15, windMs: 2 };
}

describe('Care interval weather window composition', () => {
  const monthEnd = '2026-06-30T21:00:00Z';

  it('skips an early window, truncates a window where the interval ends, and validates remaining duration', () => {
    const waiting: TaskCareInterval = {
      status: 'waiting',
      reason: 'intervalActive',
      earliestAllowedAt: '2026-06-08T15:00:00Z',
    };

    const intervals: ForecastInterval[] = [
      suitable('2026-06-06T10:00:00Z', '2026-06-06T13:00:00Z'),
      rainy('2026-06-06T13:00:00Z', '2026-06-08T14:00:00Z'),
      suitable('2026-06-08T14:00:00Z', '2026-06-08T17:00:00Z'),
    ];
    expect(
      evaluateRepeatTreatmentWindows(
        intervals,
        '2026-06-06T10:00:00Z',
        monthEnd,
        waiting,
        2,
      ),
    ).toEqual({
      nextWindow: {
        start: '2026-06-08T15:00:00Z',
        end: '2026-06-08T17:00:00Z',
        reason: 'repeatTreatment',
      },
    });

    const tooShortTruncated: ForecastInterval[] = [
      suitable('2026-06-06T10:00:00Z', '2026-06-06T13:00:00Z'),
      rainy('2026-06-06T13:00:00Z', '2026-06-08T14:00:00Z'),
      suitable('2026-06-08T14:00:00Z', '2026-06-08T16:59:59Z'),
      rainy('2026-06-08T16:59:59Z', '2026-06-09T07:00:00Z'),
      suitable('2026-06-09T07:00:00Z', '2026-06-09T10:00:00Z'),
    ];
    expect(
      evaluateRepeatTreatmentWindows(
        tooShortTruncated,
        '2026-06-06T10:00:00Z',
        monthEnd,
        waiting,
        2,
      ),
    ).toEqual({
      nextWindow: {
        start: '2026-06-09T07:00:00Z',
        end: '2026-06-09T10:00:00Z',
        reason: 'repeatTreatment',
      },
    });

    const noWindowAfterInterval: ForecastInterval[] = [
      suitable('2026-06-06T10:00:00Z', '2026-06-06T13:00:00Z'),
      rainy('2026-06-06T13:00:00Z', '2026-06-08T14:00:00Z'),
      suitable('2026-06-08T14:00:00Z', '2026-06-08T16:30:00Z'),
    ];
    expect(
      evaluateRepeatTreatmentWindows(
        noWindowAfterInterval,
        '2026-06-06T10:00:00Z',
        monthEnd,
        waiting,
        2,
      ),
    ).toEqual({});
  });

  it('activates a window only when the interval is satisfied now with enough remaining dry hours', () => {
    const allowed: TaskCareInterval = {
      status: 'allowed',
      reason: 'intervalSatisfied',
      earliestAllowedAt: '2026-06-08T15:00:00Z',
    };
    const intervals = [
      suitable('2026-06-08T14:00:00Z', '2026-06-08T18:00:00Z'),
    ];

    expect(
      evaluateRepeatTreatmentWindows(
        intervals,
        '2026-06-08T15:00:00Z',
        monthEnd,
        allowed,
        2,
      ),
    ).toEqual({
      activeWindow: {
        start: '2026-06-08T15:00:00Z',
        end: '2026-06-08T18:00:00Z',
        reason: 'repeatTreatment',
      },
    });

    expect(
      evaluateRepeatTreatmentWindows(
        intervals,
        '2026-06-08T16:00:00Z',
        monthEnd,
        allowed,
        2,
      ),
    ).toEqual({
      activeWindow: {
        start: '2026-06-08T15:00:00Z',
        end: '2026-06-08T18:00:00Z',
        reason: 'repeatTreatment',
      },
    });

    expect(
      evaluateRepeatTreatmentWindows(
        intervals,
        '2026-06-08T16:00:01Z',
        monthEnd,
        allowed,
        2,
      ),
    ).toEqual({});

    expect(
      evaluateRepeatTreatmentWindows(
        [{ start: '2026-06-08T14:00:00Z', end: '2026-06-08T18:00:00Z' }],
        '2026-06-08T15:00:00Z',
        monthEnd,
        allowed,
        2,
      ),
    ).toEqual({});

    expect(
      evaluateRepeatTreatmentWindows(
        intervals,
        '2026-06-08T15:00:00Z',
        monthEnd,
        { status: 'insufficient-data', reason: 'noMatchingRecord' },
        2,
      ),
    ).toEqual({});
  });

  it('integrates interval checks into MockGardenRepository summaries, groups and task details', async () => {
    const waitingNow = new Date('2026-04-30T21:00:00Z');
    vi.setSystemTime(waitingNow);
    const repo = new MockGardenRepository(waitingNow);

    const initialDetails = await repo.getTask('system-treat-apples');
    expect(initialDetails?.weatherWindow).toBeUndefined();
    expect(initialDetails?.careInterval).toEqual({
      status: 'waiting',
      reason: 'intervalActive',
      earliestAllowedAt: '2026-05-04T07:45:00Z',
      nextWeatherWindow: {
        start: '2026-05-04T21:00:00Z',
        end: '2026-05-07T21:00:00Z',
        reason: 'repeatTreatment',
      },
    });

    // Completing a newer treatment on the same plant shifts earliestAllowedAt and truncates the upcoming window.
    const priorTasks: Task[] = [
      appleTask,
      {
        id: 'prior-apple-treatment-1',
        plotId: 'dacha',
        plantId: 'apple-antonovka',
        title: 'Обработка яблони 1',
        date: '2026-04-22',
        type: 'treatment',
        status: 'open',
      },
      {
        id: 'prior-apple-treatment-2',
        plotId: 'dacha',
        plantId: 'apple-antonovka',
        title: 'Обработка яблони 2',
        date: '2026-04-30',
        type: 'treatment',
        status: 'open',
      },
    ];
    const shiftedRepo = new MockGardenRepository(
      waitingNow,
      undefined,
      undefined,
      { tasks: priorTasks },
    );
    await shiftedRepo.completeTask('prior-apple-treatment-1', {
      performedAt: '2026-04-22T21:00:00Z',
      productName: 'Скор',
      dosage: '2 мл на 10 л воды',
    });
    const shiftedDetails = await shiftedRepo.getTask('system-treat-apples');
    expect(shiftedDetails?.careInterval).toEqual({
      status: 'waiting',
      reason: 'intervalActive',
      earliestAllowedAt: '2026-05-06T21:00:00Z',
      nextWeatherWindow: {
        start: '2026-05-06T21:00:00Z',
        end: '2026-05-07T21:00:00Z',
        reason: 'repeatTreatment',
      },
    });

    // Completing an even newer treatment moves earliestAllowedAt beyond the 7-day forecast.
    await shiftedRepo.completeTask('prior-apple-treatment-2', {
      performedAt: '2026-04-30T21:00:00Z',
      productName: 'Скор',
      dosage: '2 мл на 10 л воды',
    });
    const beyondForecast = await shiftedRepo.getTask('system-treat-apples');
    expect(beyondForecast?.careInterval).toEqual({
      status: 'waiting',
      reason: 'intervalActive',
      earliestAllowedAt: '2026-05-14T21:00:00Z',
    });

    // When the interval has elapsed and a current window is suitable, the task enters weather-open.
    const allowedNow = new Date('2026-05-05T06:00:00Z');
    vi.setSystemTime(allowedNow);
    const readyRepo = new MockGardenRepository(allowedNow);
    const readySummary = await readyRepo.getMonthlyPlanSummary(
      'dacha',
      '2026-05',
    );
    expect(readySummary.groups).toEqual([
      { group: 'weather-open', count: 2 },
      { group: 'weather-waiting', count: 0 },
      { group: 'any-weather', count: 107 },
    ]);
    const readyDetails = await readyRepo.getTask('system-treat-apples');
    expect(readyDetails?.weatherWindow).toEqual({
      start: '2026-05-05T06:00:00Z',
      end: '2026-05-05T11:00:00Z',
      reason: 'repeatTreatment',
    });
    expect(readyDetails?.careInterval).toEqual({
      status: 'allowed',
      reason: 'intervalSatisfied',
      earliestAllowedAt: '2026-05-04T07:45:00Z',
    });

    // A history read failure yields insufficient-data and keeps the task in weather-waiting.
    const brokenHistoryRepo = new MockGardenRepository(
      allowedNow,
      undefined,
      () => {
        throw new Error('History offline');
      },
    );
    const brokenSummary = await brokenHistoryRepo.getMonthlyPlanSummary(
      'dacha',
      '2026-05',
    );
    expect(brokenSummary.groups).toEqual([
      { group: 'weather-open', count: 1 },
      { group: 'weather-waiting', count: 1 },
      { group: 'any-weather', count: 107 },
    ]);
    const brokenDetails = await brokenHistoryRepo.getTask(
      'system-treat-apples',
    );
    expect(brokenDetails?.weatherWindow).toBeUndefined();
    expect(brokenDetails?.careInterval).toEqual({
      status: 'insufficient-data',
      reason: 'historyUnavailable',
    });
  });
});
