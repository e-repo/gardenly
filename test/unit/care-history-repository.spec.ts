import { describe, expect, it } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type { ManualCareInput } from '~/domain/garden';

const input: ManualCareInput = {
  type: 'treatment',
  performedDate: '2025-03-01',
  productName: ' Препарат ',
  dosage: ' 2 мл ',
};

describe('Manual care records', () => {
  it('creates independent manual records and moves an edited record without changing its identity', async () => {
    const repo = new MockGardenRepository();
    const first = await repo.createCareRecord('home', input);
    expect(first).toMatchObject({
      source: 'manual',
      productName: 'Препарат',
      dosage: '2 мл',
    });
    expect(first).not.toHaveProperty('taskId');
    expect(first).not.toHaveProperty('performedAt');
    expect(first).not.toHaveProperty('note');
    const second = await repo.createCareRecord('home', {
      ...input,
      performedDate: '2025-03-02',
    });
    expect(await repo.getCareRecords('home')).toEqual([second, first]);
    const updated = await repo.updateCareRecord(first.id, {
      type: 'pruning',
      performedDate: '2025-03-03',
    });
    expect(updated).toMatchObject({
      id: first.id,
      plotId: 'home',
      createdAt: first.createdAt,
      source: 'manual',
      performedDate: '2025-03-03',
    });
    expect(updated.productName).toBeUndefined();
    expect(updated.dosage).toBeUndefined();
    expect(await repo.getCareRecords('home')).toEqual([updated, second]);
  });

  it.each([
    { productName: ' ' },
    { dosage: undefined },
    { performedDate: '2025-02-29' },
    { performedDate: '2999-01-01' },
    { plantId: 'apple-antonovka' },
    { type: 'watering' as ManualCareInput['type'] },
    { type: 'inspection' as ManualCareInput['type'] },
    { type: 'unknown' as ManualCareInput['type'] },
  ])('rejects invalid changes atomically %o', async (invalid) => {
    const repo = new MockGardenRepository();
    const original = await repo.createCareRecord('home', input);
    const other = await repo.getCareRecords('dacha');
    await expect(
      repo.createCareRecord('home', { ...input, ...invalid }),
    ).rejects.toThrow();
    await expect(
      repo.updateCareRecord(original.id, { ...input, ...invalid }),
    ).rejects.toThrow();
    expect(await repo.getCareRecords('home')).toEqual([original]);
    expect(await repo.getCareRecords('dacha')).toEqual(other);
  });

  it('protects task records, legacy records and unknown plots', async () => {
    const repo = new MockGardenRepository();
    const { recordId } = await repo.completeTask('system-prune-apples', {
      performedAt: '2025-03-01T10:00:00Z',
    });
    const original = await repo.getCareRecords('dacha');
    await expect(repo.createCareRecord('missing', input)).rejects.toThrow();
    for (const id of [recordId, 'dacha-pruning-2026-05-10', 'missing']) {
      await expect(repo.updateCareRecord(id, input)).rejects.toThrow();
    }
    expect(await repo.getCareRecords('dacha')).toEqual(original);
  });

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

  it('can retain a deleted plant link but cannot create a new link to it', async () => {
    const repo = new MockGardenRepository();
    const linked = { ...input, plantId: 'apple-antonovka' };
    const record = await repo.createCareRecord('dacha', linked);
    await repo.deletePlant(linked.plantId);
    await expect(
      repo.updateCareRecord(record.id, { ...linked, dosage: '4 мл' }),
    ).resolves.toMatchObject({ plantId: linked.plantId, dosage: '4 мл' });
    await expect(repo.createCareRecord('dacha', linked)).rejects.toThrow();
  });
});

describe('Care history pages', () => {
  const period = { start: '2025-03-01', end: '2025-03-02' };
  const plantId = 'apple-antonovka';
  const filters = { plantId, period, pageSize: 1 };

  it('filters by plant and inclusive plot days before paging', async () => {
    const repo = new MockGardenRepository();
    for (const performedDate of [
      '2025-02-28',
      '2025-03-01',
      '2025-03-02',
      '2025-03-03',
    ]) {
      await repo.createCareRecord('dacha', {
        ...input,
        performedDate,
        plantId,
      });
    }
    await repo.createCareRecord('dacha', input);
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
    const repo = new MockGardenRepository();
    const task = await repo.createTask({
      plotId: 'home',
      title: 'Подвязать малину',
      date: period.start,
    });
    await repo.completeTask(task.id, { performedAt: '2025-02-28T21:00:00Z' });
    const manual = await repo.createCareRecord('home', input);
    const first = await repo.getCareRecordsPage('home', {
      period,
      pageSize: 1,
    });
    expect(first.records).toEqual([
      expect.objectContaining({
        taskTitle: task.title,
        taskSource: 'user',
        source: 'task',
        performedDate: period.start,
      }),
    ]);
    const next = await repo.getCareRecordsPage('home', {
      period,
      pageToken: first.nextPageToken,
    });
    expect(next.records).toEqual([manual]);
    expect(
      (await repo.getMonthlyPlanSummary('home', '2025-03')).progress,
    ).toEqual({
      total: 1,
      completed: 1,
    });
  });

  it('keeps manual days fixed when a plot time zone changes', async () => {
    const repo = new MockGardenRepository();
    const plot = await repo.getPlot('home');
    if (!plot) throw new Error('Missing plot');
    const manual = await repo.createCareRecord(plot.id, input);
    const task = await repo.createTask({
      plotId: plot.id,
      date: period.start,
      title: 'Полить малину',
    });
    await repo.completeTask(task.id, { performedAt: '2025-02-28T21:00:00Z' });
    await repo.updatePlot(plot.id, {
      name: plot.name,
      location: { ...plot.location, timezone: 'Europe/London' },
    });
    const page = await repo.getCareRecordsPage(plot.id, { period });
    expect(page.records).toEqual([manual]);
    expect(
      (await repo.getCareRecords(plot.id)).map((item) => item.performedDate),
    ).toEqual([period.start, '2025-02-28']);
  });

  it('uses a stable tie breaker for equal dates and binds cursors to the query', async () => {
    const repo = new MockGardenRepository();
    for (let i = 0; i < 3; i++)
      await repo.createCareRecord('dacha', { ...input, plantId });
    const first = await repo.getCareRecordsPage('dacha', filters);
    const pageToken = first.nextPageToken;
    const rest = await repo.getCareRecordsPage('dacha', {
      ...filters,
      pageToken,
      pageSize: 2,
    });
    const ids = [...first.records, ...rest.records].map((record) => record.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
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
