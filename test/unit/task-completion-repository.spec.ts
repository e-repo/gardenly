import { describe, expect, it } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';

const performedAt = '2026-05-10T08:30:00Z';
const normalTaskId = 'system-prune-apples';
const treatmentId = 'system-treat-apples';

function createRepository() {
  return new MockGardenRepository(new Date(performedAt));
}

describe('Task details and completion repository', () => {
  it('looks up a task and its instruction and returns an independent snapshot', async () => {
    const repository = createRepository();
    await expect(repository.getTask('missing')).resolves.toBeNull();

    const { tasks } = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
    });
    const details = await repository.getTask(normalTaskId);
    expect(tasks[0]).toEqual({
      ...details?.task,
      weatherGroup: 'any-weather',
      target: details?.target,
    });
    expect(details?.instruction).toContain('Удалите сухие');
    expect(details?.target).toContain('Антоновка');
    expect(details?.task.status).toBe('open');
    if (details) details.task.status = 'completed';
    expect((await repository.getTask(normalTaskId))?.task.status).toBe('open');

    const withoutInstruction = await repository.getTask(
      'system-prune-currants',
    );
    expect(withoutInstruction).toMatchObject({
      task: { id: 'system-prune-currants', status: 'open' },
      instruction: undefined,
    });
  });

  it('includes the current plant name on a later page and keeps the task after plant deletion', async () => {
    const plantId = 'apple-antonovka';
    const repository = new MockGardenRepository(
      new Date(performedAt),
      undefined,
      undefined,
      {
        tasks: [
          {
            id: 'earlier-system-task',
            plotId: 'dacha',
            title: 'Earlier task',
            date: '2026-05-01',
            type: 'pruning',
            status: 'open',
          },
          {
            id: normalTaskId,
            plotId: 'dacha',
            title: 'Обрезать сухие ветви яблони',
            date: '2026-05-05',
            type: 'pruning',
            status: 'open',
            plantId,
          },
        ],
      },
    );
    const { nextPageToken: pageToken } = await repository.getMonthlyTasks(
      'dacha',
      '2026-05',
      { group: 'any-weather', pageSize: 1 },
    );
    if (!pageToken) throw new Error('Expected a continuation');

    const getPage = () =>
      repository.getMonthlyTasks('dacha', '2026-05', {
        group: 'any-weather',
        pageSize: 1,
        pageToken,
      });
    const { tasks } = await getPage();
    expect(tasks[0]).toMatchObject({
      id: normalTaskId,
      target: 'Яблоня Антоновка · у забора',
    });

    await repository.updatePlant(plantId, {
      variety: 'Антоновка',
      quantity: 1,
      customName: 'Яблоня у дома',
    });
    expect((await getPage()).tasks[0]?.target).toBe('Яблоня у дома');
    expect((await repository.getTask(normalTaskId))?.target).toBe(
      'Яблоня у дома',
    );

    await repository.deletePlant(plantId);
    const taskWithoutTarget = (await getPage()).tasks[0];
    expect(taskWithoutTarget?.id).toBe(normalTaskId);
    expect(taskWithoutTarget).not.toHaveProperty('target');
    expect((await repository.getTask(normalTaskId))?.target).toBeUndefined();
  });

  it('distinguishes a task plant from plants without tasks in the same spot', async () => {
    const repository = createRepository();
    const sameSpot = {
      variety: 'Антоновка',
      locationNote: 'у забора',
      quantity: 1,
    };
    const readLabels = async () => {
      const { tasks } = await repository.getMonthlyTasks('dacha', '2026-05', {
        group: 'any-weather',
        pageSize: 1,
      });
      const details = await repository.getTask(normalTaskId);
      return [tasks[0]?.target, details?.target];
    };
    await repository.updatePlant('apple-antonovka-2', {
      ...sameSpot,
      plantedYear: 2016,
    });
    const label = 'Яблоня Антоновка · у забора · 2018 г. · 1 шт.';
    expect(await readLabels()).toEqual([label, label]);

    await repository.updatePlant('apple-antonovka-2', {
      ...sameSpot,
      plantedYear: 2018,
    });
    const numbered = label + ' · №1';
    expect(await readLabels()).toEqual([numbered, numbered]);
  });

  it('saves one record and returns the same completed status from both reads', async () => {
    const repository = createRepository();
    const original = await repository.getCareRecords('dacha');

    const [first, simultaneous] = await Promise.all([
      repository.completeTask(normalTaskId, { performedAt }),
      repository.completeTask(normalTaskId, {
        performedAt: '2026-05-11T08:30:00Z',
      }),
    ]);
    const retry = await repository.completeTask(normalTaskId, { performedAt });
    expect(first).toEqual(simultaneous);
    expect(first).toEqual(retry);
    expect(first.task.status).toBe('completed');
    const { tasks } = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'any-weather',
    });
    expect(tasks.some(({ id }) => id === normalTaskId)).toBe(false);
    expect(
      (await repository.getMonthlyPlanSummary('dacha', '2026-05')).progress,
    ).toEqual({ total: 109, completed: 1 });
    expect((await repository.getTask(normalTaskId))?.task).toEqual(first.task);
    expect(await repository.getCareRecords('dacha')).toEqual(
      expect.arrayContaining([
        ...original,
        expect.objectContaining({
          id: first.recordId,
          plotId: 'dacha',
          plantId: 'apple-antonovka',
          taskId: normalTaskId,
          type: 'pruning',
          performedAt,
        }),
      ]),
    );
    expect(await repository.getCareRecords('dacha')).toHaveLength(
      original.length + 1,
    );
    expect(await createRepository().getCareRecords('dacha')).toEqual(original);
  });

  it('rejects missing, invalid and noncanonical treatment data without changing history', async () => {
    const repository = createRepository();
    const original = await repository.getCareRecords('dacha');
    const details = { productName: 'Product', dosage: 'Measured dose' };

    for (const input of [
      { performedAt },
      { ...details, performedAt, productName: ' ' },
      { ...details, performedAt, dosage: '' },
      { ...details, performedAt: '2026-05-10T11:30:00+03:00' },
      { ...details, performedAt: '2026-02-30T08:30:00Z' },
      { ...details, performedAt: '2026-05-10T08:30:00.123Z' },
    ]) {
      await expect(
        repository.completeTask(treatmentId, input),
      ).rejects.toThrow();
    }
    await expect(
      repository.completeTask('missing', { performedAt }),
    ).rejects.toThrow();
    expect((await repository.getTask(treatmentId))?.task.status).toBe('open');
    expect(await repository.getCareRecords('dacha')).toEqual(original);
  });

  it('retains the actual time, product and dosage of a saved treatment', async () => {
    const repository = createRepository();
    const { recordId } = await repository.completeTask(treatmentId, {
      performedAt,
      productName: ' Product ',
      dosage: ' Measured dose ',
    });
    expect((await repository.getTask(treatmentId))?.task.status).toBe(
      'completed',
    );
    const saved = (await repository.getCareRecords('dacha')).find(
      ({ id }) => id === recordId,
    );
    expect(saved).toMatchObject({
      performedAt,
      productName: 'Product',
      dosage: 'Measured dose',
      taskId: treatmentId,
      type: 'treatment',
    });
    expect(await repository.getCareRecords('dacha')).toContainEqual(saved);
  });
});
