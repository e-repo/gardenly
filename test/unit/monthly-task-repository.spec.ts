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
        source: 'system',
        title: 'Обрезать сухие ветви яблони',
        date: '2026-05-05',
        weatherGroup: 'any-weather',
      }),
      expect.objectContaining({
        source: 'system',
        title: 'Санитарная обрезка смородины',
        date: '2026-05-19',
        weatherGroup: 'any-weather',
      }),
    ]);
    expect(homeAny.tasks).toEqual([
      expect.objectContaining({
        source: 'system',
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

    const userTask = await repository.createTask({
      plotId: 'home',
      title: 'My work',
      date: '2026-05-09',
    });
    await expect(
      repository.getMonthlyPlanSummary('home', '2026-05'),
    ).resolves.toMatchObject({
      progress: { total: 2, completed: 0 },
      groups: [
        { group: 'weather-open', count: 0 },
        { group: 'weather-waiting', count: 0 },
        { group: 'any-weather', count: 2 },
      ],
    });
    await expect(
      repository.getMonthlyTasks('home', '2026-05', { group: 'any-weather' }),
    ).resolves.toEqual({
      tasks: [
        expect.objectContaining({
          id: 'system-feed-beds',
          weatherGroup: 'any-weather',
        }),
        { ...userTask, weatherGroup: 'any-weather' },
      ],
    });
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
    const completed = await repository.createTask({
      plotId: 'dacha',
      title: 'Inspect the garden fence',
      date: '2026-05-31',
    });
    await repository.completeTask(completed.id, {
      performedAt: '2026-05-31T08:00:00Z',
    });
    await repository.completeTask('system-feed-beds', {
      performedAt: '2026-05-08T08:00:00Z',
    });

    const summary = await repository.getMonthlyPlanSummary('dacha', '2026-05');
    expect(summary.progress).toEqual({ total: 110, completed: 1 });
    expect(summary.groups).toEqual([
      { group: 'weather-open', count: 0 },
      { group: 'weather-waiting', count: 2 },
      { group: 'any-weather', count: 107 },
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
    expect(last.tasks).toHaveLength(7);
    expect(
      [...first.tasks, ...last.tasks].some(({ id }) => id === completed.id),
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

  it('continues after the same task when an earlier task is inserted and the page size changes', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    const first = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
      pageSize: 1,
    });
    const pageToken = first.nextPageToken;
    if (!pageToken) throw new Error('Expected a continuation');
    await repository.createTask({
      plotId: 'dacha',
      title: 'Earlier task',
      date: '2026-05-01',
    });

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

  it('returns only the requested plot and month in date order', async () => {
    const repository = new MockGardenRepository();
    const late = await repository.createTask({
      plotId: 'dacha',
      title: 'Late task',
      date: '2040-05-20',
    });
    const early = await repository.createTask({
      plotId: 'dacha',
      title: 'Early task',
      date: '2040-05-03',
    });
    const otherMonth = await repository.createTask({
      plotId: 'dacha',
      title: 'June task',
      date: '2040-06-03',
    });
    const otherPlot = await repository.createTask({
      plotId: 'home',
      title: 'Home task',
      date: '2040-05-03',
    });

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

  it('creates a trimmed user task and returns independent snapshots', async () => {
    const repository = new MockGardenRepository();
    const created = await repository.createTask({
      plotId: 'home',
      title: '  Inspect the garden  ',
      date: '2040-02-29',
    });
    expect(created.id).not.toBe('');
    expect(created).toMatchObject({
      plotId: 'home',
      title: 'Inspect the garden',
      date: '2040-02-29',
      source: 'user',
      type: 'other',
    });
    const expected = { ...created, weatherGroup: 'any-weather' };
    created.title = 'Changed creation result';
    const { tasks } = await repository.getMonthlyTasks('home', '2040-02', {
      group: 'any-weather',
    });
    expect(tasks).toEqual([expected]);
    Object.assign(tasks[0] ?? {}, { title: 'Changed read result' });
    tasks.pop();
    const summary = await repository.getMonthlyPlanSummary('home', '2040-02');
    if (summary.groups[2]) summary.groups[2].count = 999;
    await expect(
      repository.getMonthlyTasks('home', '2040-02', { group: 'any-weather' }),
    ).resolves.toEqual({ tasks: [expected] });
    await expect(
      repository.getMonthlyPlanSummary('home', '2040-02'),
    ).resolves.toMatchObject({
      progress: { total: 1, completed: 0 },
      groups: [
        { group: 'weather-open', count: 0 },
        { group: 'weather-waiting', count: 0 },
        { group: 'any-weather', count: 1 },
      ],
    });
  });

  it.each([
    '2041-02-29',
    '2040-04-31',
    '2040-00-12',
    '2040-05-00',
    '2040-05-31\n',
    '2040-5-01',
  ])(
    'rejects invalid calendar date case %# without changing the plan',
    async (date) => {
      const repository = new MockGardenRepository();
      const existing = await repository.createTask({
        plotId: 'dacha',
        title: 'Existing task',
        date: '2040-05-03',
      });
      await expect(
        repository.createTask({ plotId: 'dacha', title: 'Invalid task', date }),
      ).rejects.toThrow();
      await expect(
        repository.getMonthlyTasks('dacha', '2040-05', {
          group: 'any-weather',
        }),
      ).resolves.toEqual({
        tasks: [{ ...existing, weatherGroup: 'any-weather' }],
      });
      await expect(
        repository.getMonthlyPlanSummary('dacha', '2040-05'),
      ).resolves.toMatchObject({ progress: { total: 1, completed: 0 } });
    },
  );

  it('rejects a blank title and an unknown plot without adding a task', async () => {
    const repository = new MockGardenRepository();
    const input = { plotId: 'home', title: 'New task', date: '2040-05-01' };
    await expect(
      repository.createTask({ ...input, title: '  ' }),
    ).rejects.toThrow();
    await expect(
      repository.createTask({ ...input, plotId: 'missing' }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('home', '2040-05', { group: 'any-weather' }),
    ).resolves.toEqual({ tasks: [] });
    await expect(
      repository.getMonthlyTasks('missing', '2040-05', {
        group: 'any-weather',
      }),
    ).resolves.toEqual({ tasks: [] });
  });

  it('removes tasks when their plot is deleted', async () => {
    const repository = new MockGardenRepository();
    await repository.createTask({
      plotId: 'home',
      title: 'Home task',
      date: '2040-05-01',
    });
    await repository.deletePlot('home');
    await expect(
      repository.getMonthlyTasks('home', '2040-05', { group: 'any-weather' }),
    ).resolves.toEqual({ tasks: [] });
    await expect(
      repository.getMonthlyPlanSummary('home', '2040-05'),
    ).resolves.toMatchObject({ progress: { total: 0, completed: 0 } });
  });
});
