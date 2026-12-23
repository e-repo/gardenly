import { describe, expect, it } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import { localCalendarDate } from '~/domain/calendar';

describe('Monthly task repository', () => {
  it('supplies prepared summaries and group pages for the two plots', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-04-30T22:00:00Z'),
    );
    const dachaSummary = await repository.getMonthlyPlanSummary(
      'dacha',
      '2026-05',
    );
    const homeSummary = await repository.getMonthlyPlanSummary(
      'home',
      '2026-05',
    );
    expect(dachaSummary.progress).toEqual({ total: 109, completed: 0 });
    expect(dachaSummary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 2 },
      { group: 'any-weather', count: 107 },
    ]);
    expect(homeSummary.progress).toEqual({ total: 1, completed: 0 });
    expect(homeSummary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 0 },
      { group: 'any-weather', count: 1 },
    ]);

    const dachaWaiting = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'weather-waiting',
    });
    const dachaAny = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
    });
    const homeAny = await repository.getMonthlyTasks('home', '2026-05', {
      group: 'any-weather',
    });

    expect(dachaWaiting.tasks.map(({ title, date }) => [title, date])).toEqual([
      ['Обработка яблони', '2026-05-20'],
      ['Первичная обработка груш', '2026-05-27'],
    ]);
    expect(dachaAny.tasks.slice(0, 2)).toEqual([
      expect.objectContaining({
        title: 'Обрезать сухие ветви яблони',
        date: '2026-05-05',
        weatherGroup: 'any-weather',
      }),
      expect.objectContaining({
        title: 'Санитарная обрезка смородины',
        date: '2026-05-19',
        weatherGroup: 'any-weather',
      }),
    ]);
    expect(homeAny.tasks).toEqual([
      expect.objectContaining({
        title: 'Подкормить грядки для будущих посадок',
        date: '2026-05-08',
        weatherGroup: 'any-weather',
      }),
    ]);

    await expect(
      repository.getMonthlyPlanSummary('dacha', '2026-04'),
    ).resolves.toMatchObject({
      progress: { total: 0, completed: 0 },
      groups: [
        { group: 'weather-open', count: 0 },
        { group: 'weather-waiting', count: 0 },
        { group: 'any-weather', count: 0 },
      ],
    });
    await expect(
      repository.getMonthlyTasks('dacha', '2026-04', { group: 'any-weather' }),
    ).resolves.toEqual({ tasks: [] });
  });

  it('paginates a group over 100 tasks as 100 and the remaining items', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    const first = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
      pageSize: 0,
    });
    expect(first.tasks).toHaveLength(100);
    const pageToken = first.nextPageToken;
    if (!pageToken)
      throw new Error('Expected a continuation for the demonstration plan');

    const last = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
      pageToken,
    });
    expect(last.tasks).toHaveLength(7);
    expect(last.nextPageToken).toBeUndefined();
    const all = [...first.tasks, ...last.tasks];
    expect(new Set(all.map(({ id }) => id)).size).toBe(107);
    const dates = all.map(({ date }) => date);
    expect(dates).toEqual([...dates].sort());

    const oversized = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
      pageSize: 500,
    });
    expect(oversized.tasks).toEqual(first.tasks);
    expect(oversized.nextPageToken).toBeTruthy();
  });

  it('excludes completed tasks from group pages while counting them in monthly progress', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    await repository.completeTask('system-prune-apples', {
      performedAt: '2026-05-05T08:00:00Z',
    });
    await repository.completeTask('system-feed-beds', {
      performedAt: '2026-05-08T08:00:00Z',
    });

    const summary = await repository.getMonthlyPlanSummary('dacha', '2026-05');
    expect(summary.progress).toEqual({ total: 109, completed: 1 });
    expect(summary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 2 },
      { group: 'any-weather', count: 106 },
    ]);

    const first = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
    });
    expect(first.tasks).toHaveLength(100);
    expect(first.tasks.every(({ status }) => status === 'open')).toBe(true);
    const pageToken = first.nextPageToken;
    if (!pageToken) throw new Error('Expected another page');

    const last = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
      pageToken,
    });
    expect(last.tasks).toHaveLength(6);
    expect(
      [...first.tasks, ...last.tasks].some(
        ({ id }) => id === 'system-prune-apples',
      ),
    ).toBe(false);

    const homeSummary = await repository.getMonthlyPlanSummary(
      'home',
      '2026-05',
    );
    expect(homeSummary.progress).toEqual({ total: 1, completed: 1 });
    expect(homeSummary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 0 },
      { group: 'any-weather', count: 0 },
    ]);
  });

  it('continues from the cursor when the page size changes', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    const first = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
      pageSize: 1,
    });
    const pageToken = first.nextPageToken;
    if (!pageToken) throw new Error('Expected a continuation');

    const next = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
      pageToken,
      pageSize: 2,
    });
    expect(next.tasks.map(({ id }) => id)).toEqual([
      'system-prune-currants',
      'system-dacha-demo-001',
    ]);
  });

  it('rejects invalid page requests and tokens for another plot, month or group', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    const { nextPageToken } = await repository.getMonthlyTasks(
      'dacha',
      '2026-05',
      { group: 'any-weather' },
    );
    if (!nextPageToken) throw new Error('Expected a continuation');

    await expect(
      repository.getMonthlyTasks('home', '2026-05', {
        group: 'any-weather',
        pageToken: nextPageToken,
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-06', {
        group: 'any-weather',
        pageToken: nextPageToken,
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-05', {
        group: 'weather-waiting',
        pageToken: nextPageToken,
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-05', {
        group: 'any-weather',
        pageToken: 'unknown-token',
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-05', {
        group: 'any-weather',
        pageSize: -1,
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-05', {
        group: 'any-weather',
        pageSize: 0.5,
      }),
    ).rejects.toThrow();
  });

  it('uses the selected time zone at the month boundary', () => {
    const instant = new Date('2026-04-30T21:00:00Z');
    expect(localCalendarDate(instant, 'Europe/Moscow')).toBe('2026-05-01');
    expect(localCalendarDate(instant, 'America/Los_Angeles')).toBe(
      '2026-04-30',
    );
    expect(localCalendarDate(instant, 'Asia/Kolkata')).toBe('2026-05-01');
  });

  it('returns only the requested plot and month in date order as independent snapshots', async () => {
    const late = {
      id: 'late-task',
      plotId: 'dacha',
      title: 'Late task',
      date: '2040-05-20',
      type: 'pruning' as const,
      status: 'open' as const,
    };
    const early = {
      id: 'early-task',
      plotId: 'dacha',
      title: 'Early task',
      date: '2040-05-03',
      type: 'feeding' as const,
      status: 'open' as const,
    };
    const otherMonth = {
      id: 'june-task',
      plotId: 'dacha',
      title: 'June task',
      date: '2040-06-03',
      type: 'pruning' as const,
      status: 'open' as const,
    };
    const otherPlot = {
      id: 'home-task',
      plotId: 'home',
      title: 'Home task',
      date: '2040-05-03',
      type: 'feeding' as const,
      status: 'open' as const,
    };
    const repository = new MockGardenRepository(
      new Date('2040-05-01T00:00:00Z'),
      undefined,
      undefined,
      { tasks: [late, early, otherMonth, otherPlot] },
    );

    const mayDacha = await repository.getMonthlyTasks('dacha', '2040-05', {
      group: 'any-weather',
    });
    expect(mayDacha).toEqual({
      tasks: [
        { ...early, weatherGroup: 'any-weather' },
        { ...late, weatherGroup: 'any-weather' },
      ],
    });
    Object.assign(mayDacha.tasks[0] ?? {}, { title: 'Changed read result' });
    mayDacha.tasks.pop();
    const summary = await repository.getMonthlyPlanSummary('dacha', '2040-05');
    if (summary.groups[2]) summary.groups[2].count = 999;

    await expect(
      repository.getMonthlyTasks('dacha', '2040-05', { group: 'any-weather' }),
    ).resolves.toEqual({
      tasks: [
        { ...early, weatherGroup: 'any-weather' },
        { ...late, weatherGroup: 'any-weather' },
      ],
    });
    await expect(
      repository.getMonthlyPlanSummary('dacha', '2040-05'),
    ).resolves.toMatchObject({
      progress: { total: 2, completed: 0 },
      groups: [
        { group: 'weather-open', count: 0 },
        { group: 'weather-waiting', count: 0 },
        { group: 'any-weather', count: 2 },
      ],
    });
    await expect(
      repository.getMonthlyTasks('dacha', '2040-06', { group: 'any-weather' }),
    ).resolves.toEqual({
      tasks: [{ ...otherMonth, weatherGroup: 'any-weather' }],
    });
    await expect(
      repository.getMonthlyTasks('home', '2040-05', { group: 'any-weather' }),
    ).resolves.toEqual({
      tasks: [{ ...otherPlot, weatherGroup: 'any-weather' }],
    });
    await expect(
      repository.getMonthlyTasks('missing', '2040-05', {
        group: 'any-weather',
      }),
    ).resolves.toEqual({ tasks: [] });
    await expect(
      repository.getMonthlyPlanSummary('missing', '2040-05'),
    ).resolves.toEqual({
      recommendationStatus: 'unavailable',
      progress: { total: 0, completed: 0 },
      groups: [
        { group: 'weather-open', count: 0 },
        { group: 'weather-waiting', count: 0 },
        { group: 'any-weather', count: 0 },
      ],
    });
  });

  it('removes tasks when their plot is deleted', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    await repository.deletePlot('home');
    await expect(
      repository.getMonthlyTasks('home', '2026-05', { group: 'any-weather' }),
    ).resolves.toEqual({ tasks: [] });
    await expect(
      repository.getMonthlyPlanSummary('home', '2026-05'),
    ).resolves.toMatchObject({ progress: { total: 0, completed: 0 } });
  });
});
