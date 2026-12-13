import { describe, expect, it } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import { localCalendarDate } from '~/domain/calendar';

describe('Monthly task repository', () => {
  it('supplies different prepared care plans for the two plots', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-04-30T22:00:00Z'),
    );
    const dacha = await repository.getMonthlyTasks('dacha', '2026-05');
    const home = await repository.getMonthlyTasks('home', '2026-05');

    expect(dacha.tasks.slice(0, 3)).toEqual([
      expect.objectContaining({
        source: 'system',
        title: 'Осмотреть яблони',
        date: '2026-05-05',
      }),
      expect.objectContaining({
        source: 'system',
        title: 'Проверить состояние роз',
        date: '2026-05-12',
      }),
      expect.objectContaining({
        source: 'system',
        title: 'Санитарная обрезка смородины',
        date: '2026-05-19',
      }),
    ]);
    expect(home.tasks).toEqual([
      expect.objectContaining({
        source: 'system',
        title: 'Осмотреть места для будущих посадок',
        date: '2026-05-08',
      }),
    ]);
    await expect(
      repository.getMonthlyTasks('dacha', '2026-04'),
    ).resolves.toMatchObject({
      tasks: [],
      progress: { total: 0, completed: 0 },
    });
    const userTask = await repository.createTask({
      plotId: 'home',
      title: 'My work',
      date: '2026-05-09',
    });
    await expect(
      repository.getMonthlyTasks('home', '2026-05'),
    ).resolves.toMatchObject({
      tasks: [...home.tasks, userTask],
      progress: { total: 2, completed: 0 },
    });
  });

  it('returns the demonstration plan as 100 tasks and a final page of 10', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    const first = await repository.getMonthlyTasks('dacha', '2026-05', {
      pageSize: 0,
    });
    expect(first.tasks).toHaveLength(100);
    const pageToken = first.nextPageToken;
    if (!pageToken)
      throw new Error('Expected a continuation for the demonstration plan');

    const last = await repository.getMonthlyTasks('dacha', '2026-05', {
      pageToken,
    });
    expect(last.tasks).toHaveLength(10);
    expect(last.nextPageToken).toBeUndefined();
    const all = [...first.tasks, ...last.tasks];
    expect(new Set(all.map(({ id }) => id)).size).toBe(110);
    const dates = all.map(({ date }) => date);
    expect(dates).toEqual([...dates].sort());

    const oversized = await repository.getMonthlyTasks('dacha', '2026-05', {
      pageSize: 500,
    });
    expect(oversized.tasks).toEqual(first.tasks);
    expect(oversized.nextPageToken).toBeTruthy();
  });

  it('includes completions from outside the requested page in the monthly totals', async () => {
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
    await repository.completeTask('system-inspect-beds', {
      performedAt: '2026-05-08T08:00:00Z',
    });

    const first = await repository.getMonthlyTasks('dacha', '2026-05');
    expect(first.tasks).toHaveLength(100);
    expect(first.tasks.every(({ status }) => status === 'open')).toBe(true);
    expect(first.progress).toEqual({ total: 111, completed: 1 });
    const pageToken = first.nextPageToken;
    if (!pageToken) throw new Error('Expected another page');

    const last = await repository.getMonthlyTasks('dacha', '2026-05', {
      pageToken,
    });
    expect(last.tasks.at(-1)?.id).toBe(completed.id);
    expect(last.progress).toEqual(first.progress);
  });

  it('continues after the same task when an earlier task is inserted and the page size changes', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    const first = await repository.getMonthlyTasks('dacha', '2026-05', {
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
      pageToken,
      pageSize: 2,
    });
    expect(next.tasks.map(({ id }) => id)).toEqual([
      'system-inspect-roses',
      'system-prune-currants',
    ]);
  });

  it('rejects invalid page requests and tokens for another plot or month', async () => {
    const repository = new MockGardenRepository(
      new Date('2026-05-01T00:00:00Z'),
    );
    const { nextPageToken } = await repository.getMonthlyTasks(
      'dacha',
      '2026-05',
    );
    if (!nextPageToken) throw new Error('Expected a continuation');

    await expect(
      repository.getMonthlyTasks('home', '2026-05', {
        pageToken: nextPageToken,
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-06', {
        pageToken: nextPageToken,
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-05', {
        pageToken: 'unknown-token',
      }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-05', { pageSize: -1 }),
    ).rejects.toThrow();
    await expect(
      repository.getMonthlyTasks('dacha', '2026-05', { pageSize: 0.5 }),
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
      repository.getMonthlyTasks('dacha', '2040-05'),
    ).resolves.toMatchObject({
      tasks: [early, late],
      progress: { total: 2, completed: 0 },
    });
    await expect(
      repository.getMonthlyTasks('dacha', '2040-06'),
    ).resolves.toMatchObject({
      tasks: [otherMonth],
      progress: { total: 1, completed: 0 },
    });
    await expect(
      repository.getMonthlyTasks('home', '2040-05'),
    ).resolves.toMatchObject({
      tasks: [otherPlot],
      progress: { total: 1, completed: 0 },
    });
    await expect(
      repository.getMonthlyTasks('missing', '2040-05'),
    ).resolves.toMatchObject({
      tasks: [],
      progress: { total: 0, completed: 0 },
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
    const expected = { ...created, isWeatherWindowOpen: false };
    created.title = 'Changed creation result';
    const { tasks } = await repository.getMonthlyTasks('home', '2040-02');
    expect(tasks).toEqual([expected]);
    Object.assign(tasks[0] ?? {}, { title: 'Changed read result' });
    tasks.pop();
    await expect(
      repository.getMonthlyTasks('home', '2040-02'),
    ).resolves.toMatchObject({
      tasks: [expected],
      progress: { total: 1, completed: 0 },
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
        repository.getMonthlyTasks('dacha', '2040-05'),
      ).resolves.toMatchObject({
        tasks: [existing],
        progress: { total: 1, completed: 0 },
      });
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
      repository.getMonthlyTasks('home', '2040-05'),
    ).resolves.toMatchObject({
      tasks: [],
      progress: { total: 0, completed: 0 },
    });
    await expect(
      repository.getMonthlyTasks('missing', '2040-05'),
    ).resolves.toMatchObject({
      tasks: [],
      progress: { total: 0, completed: 0 },
    });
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
      repository.getMonthlyTasks('home', '2040-05'),
    ).resolves.toMatchObject({
      tasks: [],
      progress: { total: 0, completed: 0 },
    });
  });
});
