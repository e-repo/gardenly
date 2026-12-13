import { describe, expect, it } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';

const performedAt = '2026-05-10T08:30:00Z';
const normalTaskId = 'system-inspect-apples';
const treatmentId = 'system-treat-apples';

function createRepository() {
  return new MockGardenRepository(new Date(performedAt));
}

describe('Task details and completion repository', () => {
  it('looks up a task and its instruction and returns an independent snapshot', async () => {
    const repository = createRepository();
    await expect(repository.getTask('missing')).resolves.toBeNull();

    const { tasks } = await repository.getMonthlyTasks('dacha', '2026-05');
    const details = await repository.getTask(normalTaskId);
    expect(tasks[0]).toEqual({
      ...details?.task,
      isWeatherWindowOpen: Boolean(details?.weatherWindow),
      target: details?.target,
    });
    expect(details?.instruction).toContain('Осмотрите ствол');
    expect(details?.target).toContain('Антоновка');
    expect(details?.task.status).toBe('open');
    if (details) details.task.status = 'completed';
    expect((await repository.getTask(normalTaskId))?.task.status).toBe('open');

    const userTask = await repository.createTask({
      title: 'Inspect manually',
      plotId: 'dacha',
      date: '2026-05-01',
    });
    await expect(repository.getTask(userTask.id)).resolves.toEqual({
      task: userTask,
    });
  });

  it('includes the current plant name on a later page and keeps the task after plant deletion', async () => {
    const repository = createRepository();
    const plantId = 'apple-antonovka';
    const { nextPageToken: pageToken } = await repository.getMonthlyTasks(
      'dacha',
      '2026-05',
      { pageSize: 3 },
    );
    if (!pageToken) throw new Error('Expected a continuation');

    const getPage = () =>
      repository.getMonthlyTasks('dacha', '2026-05', {
        pageSize: 1,
        pageToken,
      });
    const { tasks } = await getPage();
    expect(tasks[0]).toMatchObject({
      id: treatmentId,
      target: 'Яблоня Антоновка · у забора',
    });

    await repository.updatePlant(plantId, {
      variety: 'Антоновка',
      quantity: 1,
      customName: 'Яблоня у дома',
    });
    expect((await getPage()).tasks[0]?.target).toBe('Яблоня у дома');
    expect((await repository.getTask(treatmentId))?.target).toBe(
      'Яблоня у дома',
    );

    await repository.deletePlant(plantId);
    const taskWithoutTarget = (await getPage()).tasks[0];
    expect(taskWithoutTarget?.id).toBe(treatmentId);
    expect(taskWithoutTarget).not.toHaveProperty('target');
    expect((await repository.getTask(treatmentId))?.target).toBeUndefined();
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
    const { tasks } = await repository.getMonthlyTasks('dacha', '2026-05');
    expect(tasks.find(({ id }) => id === normalTaskId)).toEqual({
      ...first.task,
      isWeatherWindowOpen: false,
      target: 'Яблоня Антоновка · у забора',
    });
    expect((await repository.getTask(normalTaskId))?.task).toEqual(first.task);
    expect(await repository.getCareRecords('dacha')).toEqual(
      expect.arrayContaining([
        ...original,
        expect.objectContaining({
          id: first.recordId,
          plotId: 'dacha',
          plantId: 'apple-antonovka',
          taskId: normalTaskId,
          taskSource: 'system',
          type: 'inspection',
          performedAt,
        }),
      ]),
    );
    expect(await repository.getCareRecords('dacha')).toHaveLength(
      original.length + 1,
    );
    expect(await createRepository().getCareRecords('dacha')).toEqual(original);
  });

  it('undoes only the matching completion and ignores a late undo after a new completion', async () => {
    const repository = createRepository();
    const original = await repository.getCareRecords('dacha');
    const first = await repository.completeTask(normalTaskId, { performedAt });
    await expect(
      repository.undoTaskCompletion(normalTaskId, first.recordId),
    ).resolves.toMatchObject({ status: 'open' });
    await expect(repository.getCareRecords('dacha')).resolves.toEqual(original);

    const next = await repository.completeTask(normalTaskId, { performedAt });
    expect(next.recordId).not.toBe(first.recordId);
    await expect(
      repository.undoTaskCompletion(normalTaskId, first.recordId),
    ).resolves.toEqual(next.task);
    const history = await repository.getCareRecords('dacha');
    expect(history).toHaveLength(original.length + 1);
    expect(history).toEqual(
      expect.arrayContaining([
        ...original,
        expect.objectContaining({ id: next.recordId }),
      ]),
    );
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
    await expect(
      repository.undoTaskCompletion(treatmentId, recordId),
    ).rejects.toThrow();
    expect(await repository.getCareRecords('dacha')).toContainEqual(saved);
  });
});
