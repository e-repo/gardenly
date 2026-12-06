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

    expect(dacha).toEqual([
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
    expect(home).toEqual([
      expect.objectContaining({
        source: 'system',
        title: 'Осмотреть места для будущих посадок',
        date: '2026-05-08',
      }),
    ]);
    await expect(
      repository.getMonthlyTasks('dacha', '2026-04'),
    ).resolves.toEqual([]);
    const userTask = await repository.createTask({
      plotId: 'home',
      title: 'My work',
      date: '2026-05-09',
    });
    await expect(
      repository.getMonthlyTasks('home', '2026-05'),
    ).resolves.toEqual([...home, userTask]);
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
    ).resolves.toEqual([early, late]);
    await expect(
      repository.getMonthlyTasks('dacha', '2040-06'),
    ).resolves.toEqual([otherMonth]);
    await expect(
      repository.getMonthlyTasks('home', '2040-05'),
    ).resolves.toEqual([otherPlot]);
    await expect(
      repository.getMonthlyTasks('missing', '2040-05'),
    ).resolves.toEqual([]);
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
    const expected = { ...created };
    created.title = 'Changed creation result';
    const snapshot = await repository.getMonthlyTasks('home', '2040-02');
    expect(snapshot).toEqual([expected]);
    Object.assign(snapshot[0] ?? {}, { title: 'Changed read result' });
    snapshot.pop();
    await expect(
      repository.getMonthlyTasks('home', '2040-02'),
    ).resolves.toEqual([expected]);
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
      ).resolves.toEqual([existing]);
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
    ).resolves.toEqual([]);
    await expect(
      repository.getMonthlyTasks('missing', '2040-05'),
    ).resolves.toEqual([]);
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
    ).resolves.toEqual([]);
  });
});
