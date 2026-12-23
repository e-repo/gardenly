import { describe, expect, it } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type { CareRecord, Task } from '~/domain/garden';

function makeRecord(overrides: Partial<CareRecord> = {}): CareRecord {
  return {
    id: 'record-1',
    plotId: 'dacha',
    type: 'treatment',
    performedDate: '2025-03-01',
    productName: 'Препарат',
    dosage: '2 мл',
    createdAt: '2025-03-01T08:00:00Z',
    ...overrides,
  };
}

describe('Care history pages', () => {
  const period = { start: '2025-03-01', end: '2025-03-02' };
  const plantId = 'apple-antonovka';
  const filters = { plantId, period, pageSize: 1 };

  it('excludes removed work types from initial mock care records and tasks', async () => {
    const now = new Date('2026-05-05T06:00:00Z');
    const repo = new MockGardenRepository(now);
    const plots = await repo.getPlots();
    const removedTypes = new Set<string>(['watering', 'inspection']);
    for (const plot of plots) {
      const records = await repo.getCareRecords(plot.id);
      expect(records.some((record) => removedTypes.has(record.type))).toBe(
        false,
      );
      for (const group of [
        'weather-open',
        'weather-waiting',
        'any-weather',
      ] as const) {
        let pageToken: string | undefined;
        do {
          const page = await repo.getMonthlyTasks(plot.id, '2026-05', {
            group,
            pageToken,
          });
          expect(page.tasks.some((task) => removedTypes.has(task.type))).toBe(
            false,
          );
          pageToken = page.nextPageToken;
        } while (pageToken);
      }
    }
  });

  it('filters by plant and inclusive plot days before paging', async () => {
    const seeded: CareRecord[] = [
      ...['2025-02-28', '2025-03-01', '2025-03-02', '2025-03-03'].map(
        (performedDate, index) =>
          makeRecord({
            id: `plant-record-${String(index)}`,
            performedDate,
            plantId,
          }),
      ),
      makeRecord({ id: 'unlinked-record', performedDate: '2025-03-01' }),
    ];
    const repo = new MockGardenRepository(undefined, undefined, undefined, {
      careRecords: seeded,
    });
    const first = await repo.getCareRecordsPage('dacha', filters);
    expect(first.records.map((e) => e.performedDate)).toEqual(['2025-03-02']);
    expect(first.nextPageToken).toBeTruthy();
    const last = await repo.getCareRecordsPage('dacha', {
      ...filters,
      pageToken: first.nextPageToken,
    });
    expect(last.records.map((e) => e.performedDate)).toEqual(['2025-03-01']);
    expect(last.nextPageToken).toBeUndefined();
  });

  it('mixes local days and exact task times across a page boundary', async () => {
    const task: Task = {
      id: 'home-pruning-task',
      plotId: 'home',
      title: 'Обрезать малину',
      date: period.start,
      type: 'pruning',
      status: 'open',
    };
    const dateOnly = makeRecord({
      id: 'home-date-only',
      plotId: 'home',
      performedDate: period.start,
    });
    const repo = new MockGardenRepository(
      new Date('2025-03-01T00:00:00Z'),
      undefined,
      undefined,
      { tasks: [task], careRecords: [dateOnly] },
    );
    await repo.completeTask(task.id, { performedAt: '2025-02-28T21:00:00Z' });
    const first = await repo.getCareRecordsPage('home', {
      period,
      pageSize: 1,
    });
    expect(first.records).toEqual([
      expect.objectContaining({
        taskId: task.id,
        taskTitle: task.title,
        performedDate: period.start,
      }),
    ]);
    const next = await repo.getCareRecordsPage('home', {
      period,
      pageToken: first.nextPageToken,
    });
    expect(next.records).toEqual([dateOnly]);
    expect(
      (await repo.getMonthlyPlanSummary('home', '2025-03')).progress,
    ).toEqual({
      total: 1,
      completed: 1,
    });
  });

  it('keeps date-only records fixed and shifts timed task records when a plot time zone changes', async () => {
    const task: Task = {
      id: 'home-feeding-task',
      plotId: 'home',
      date: period.start,
      title: 'Подкормить малину',
      type: 'feeding',
      status: 'open',
    };
    const dateOnly = makeRecord({
      id: 'home-date-only',
      plotId: 'home',
      performedDate: period.start,
    });
    const repo = new MockGardenRepository(
      new Date('2025-03-01T00:00:00Z'),
      undefined,
      undefined,
      { tasks: [task], careRecords: [dateOnly] },
    );
    const plot = await repo.getPlot('home');
    if (!plot) throw new Error('Missing plot');
    await repo.completeTask(task.id, { performedAt: '2025-02-28T21:00:00Z' });
    await repo.updatePlot(plot.id, {
      name: plot.name,
      location: { ...plot.location, timezone: 'Europe/London' },
    });
    const page = await repo.getCareRecordsPage(plot.id, { period });
    expect(page.records).toEqual([dateOnly]);
    expect(
      (await repo.getCareRecords(plot.id)).map((item) => item.performedDate),
    ).toEqual([period.start, '2025-02-28']);
  });

  it('uses a stable tie breaker for equal dates and binds cursors to the query', async () => {
    const seeded = ['record-c', 'record-a', 'record-b'].map((id) =>
      makeRecord({ id, plantId, performedDate: period.start }),
    );
    const repo = new MockGardenRepository(undefined, undefined, undefined, {
      careRecords: seeded,
    });
    const first = await repo.getCareRecordsPage('dacha', filters);
    const pageToken = first.nextPageToken;
    const rest = await repo.getCareRecordsPage('dacha', {
      ...filters,
      pageToken,
      pageSize: 2,
    });
    const ids = [...first.records, ...rest.records].map((record) => record.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual(['record-a', 'record-b', 'record-c']);
    expect(rest.nextPageToken).toBeUndefined();
    await expect(
      repo.getCareRecordsPage('home', { ...filters, pageToken }),
    ).rejects.toThrow();
    await expect(
      repo.getCareRecordsPage('dacha', { plantId, pageToken }),
    ).rejects.toThrow();
    await expect(
      repo.getCareRecordsPage('dacha', { period, pageToken }),
    ).rejects.toThrow();
    await expect(
      repo.getCareRecordsPage('dacha', { pageToken: 'unknown' }),
    ).rejects.toThrow();
  });

  it('rejects invalid date ranges and negative page sizes', async () => {
    const repo = new MockGardenRepository();
    for (const start of ['2025-02-30', '2025-03-03']) {
      await expect(
        repo.getCareRecordsPage('dacha', { period: { ...period, start } }),
      ).rejects.toThrow();
    }
    await expect(
      repo.getCareRecordsPage('dacha', { pageSize: -1 }),
    ).rejects.toThrow();
  });
});
