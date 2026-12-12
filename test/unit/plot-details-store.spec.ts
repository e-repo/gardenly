import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toRaw } from 'vue';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type {
  GardenRepository,
  Plant,
  PlantsPage,
  Plot,
} from '~/domain/garden';
import { usePlotDetailsStore } from '~/modules/plots/plot-details/store';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const { repositoryRef } = vi.hoisted(() => ({
  repositoryRef: { current: null as GardenRepository | null },
}));

mockNuxtImport('useGardenRepository', () => () => repositoryRef.current);

function useRepository(repository: GardenRepository) {
  repositoryRef.current = repository;
}

function repositoryWith(
  override: Partial<Record<keyof GardenRepository, unknown>>,
): GardenRepository {
  return Object.assign(new MockGardenRepository(), override);
}

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('plot details store', () => {
  it('ignores a late success after switching plots', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const plot = await repository.getPlot('dacha');
    const previous = Promise.withResolvers<Plot | null>();
    vi.spyOn(repository, 'getPlot').mockReturnValueOnce(previous.promise);
    const store = usePlotDetailsStore();
    const pending = store.loadPlotDetails('dacha');
    await store.loadPlotDetails('home');
    previous.resolve(plot);
    await pending;

    expect(store.plot?.id).toBe('home');
    expect(store.categorySummaries).toEqual([]);
    expect(store.isLoading).toBe(false);
    expect(store.hasLoadError).toBe(false);
  });

  it('ignores an obsolete failure while the latest request is pending', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const plot = await repository.getPlot('home');
    const previous = Promise.withResolvers<Plot | null>();
    const current = Promise.withResolvers<Plot | null>();
    vi.spyOn(repository, 'getPlot')
      .mockReturnValueOnce(previous.promise)
      .mockReturnValueOnce(current.promise);
    const store = usePlotDetailsStore();
    const first = store.loadPlotDetails('home');
    const second = store.loadPlotDetails('home');
    previous.reject(new Error('Late failure'));
    await first;
    expect(store.isLoading).toBe(true);
    expect(store.hasLoadError).toBe(false);
    current.resolve(plot);
    await second;
    expect(store.plot?.id).toBe('home');
    expect(store.isLoading).toBe(false);
    expect(store.hasLoadError).toBe(false);
  });

  it('loads plot, category summaries, cultures and weather', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotDetailsStore();

    await store.loadPlotDetails('dacha');

    expect(store.plot?.name).toBe('Дача');
    expect(store.categorySummaries).toHaveLength(4);
    expect(store.cultureById['apple']?.name).toBe('Яблоня');
    expect(store.weather).toEqual({
      temperature: 18,
      condition: 'partly-cloudy',
    });
    expect(store.isLoading).toBe(false);
    expect(store.hasLoadError).toBe(false);
    expect(store.isNotFound).toBe(false);
  });

  it('reports not found for an unknown plot without an error', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotDetailsStore();

    await store.loadPlotDetails('missing-plot');

    expect(store.isNotFound).toBe(true);
    expect(store.hasLoadError).toBe(false);
    expect(store.isLoading).toBe(false);
    expect(store.plot).toBeNull();
    expect(store.categorySummaries).toEqual([]);
    expect(useErrorNotificationsStore().currentNotification).toBeNull();
  });

  it('loads a plot without plants', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotDetailsStore();

    await store.loadPlotDetails('home');

    expect(store.plot?.name).toBe('Дом');
    expect(store.categorySummaries).toEqual([]);
    expect(store.isNotFound).toBe(false);
  });

  it.each([
    { getPlot: () => Promise.reject(new Error('fail')) },
    { getPlantCategorySummaries: () => Promise.reject(new Error('fail')) },
    { getCultures: () => Promise.reject(new Error('fail')) },
    { getCurrentWeather: () => Promise.reject(new Error('fail')) },
  ])(
    'reports an error and clears data when a request fails: %j',
    async (override) => {
      useRepository(repositoryWith(override));
      const store = usePlotDetailsStore();

      await store.loadPlotDetails('dacha');

      expect(store.hasLoadError).toBe(true);
      expect(store.isLoading).toBe(false);
      expect(store.isNotFound).toBe(false);
      expect(store.plot).toBeNull();
      expect(store.categorySummaries).toEqual([]);
      expect(store.cultureById).toEqual({});
      expect(store.weather).toBeNull();
      expect(useErrorNotificationsStore().currentNotification).toBeNull();
    },
  );

  it('loads category plants once on first expand', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const loadSpy = vi.spyOn(repository, 'getPlantsByPlotCategory');
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('dacha');

    await store.loadCategory('fruit-berry');
    await store.loadCategory('fruit-berry');

    expect(loadSpy).toHaveBeenCalledTimes(1);
    const state = store.categoryPlants['fruit-berry'];
    expect(state?.loaded).toBe(true);
    expect(state?.plants).toHaveLength(10);
    expect(state?.plants[0]?.cultureId).toBe('cherry');
    expect(state?.nextPageToken).toBeDefined();
  });

  it('appends the next page on loadMorePlants', async () => {
    let calls = 0;
    const repository = repositoryWith({
      getPlantsByPlotCategory: (): Promise<PlantsPage> => {
        calls += 1;
        return Promise.resolve(
          calls === 1
            ? {
                plants: [
                  {
                    id: 'plant-1',
                    plotId: 'dacha',
                    cultureId: 'apple',
                    quantity: 1,
                    createdAt: '2026-01-01T00:00:00Z',
                  },
                ],
                nextPageToken: 'next',
              }
            : {
                plants: [
                  {
                    id: 'plant-2',
                    plotId: 'dacha',
                    cultureId: 'apple',
                    quantity: 2,
                    createdAt: '2026-01-02T00:00:00Z',
                  },
                ],
              },
        );
      },
    });
    useRepository(repository);
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('dacha');

    await store.loadCategory('fruit-berry');
    await store.loadMorePlants('fruit-berry');
    await store.loadMorePlants('fruit-berry');

    const state = store.categoryPlants['fruit-berry'];
    expect(calls).toBe(2);
    expect(state?.plants.map((plant) => plant.id)).toEqual([
      'plant-1',
      'plant-2',
    ]);
    expect(state?.nextPageToken).toBeUndefined();
  });

  it('keeps a category error local to the section', async () => {
    useRepository(
      repositoryWith({
        getPlantsByPlotCategory: () => Promise.reject(new Error('fail')),
      }),
    );
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('dacha');

    await store.loadCategory('fruit-berry');

    const state = store.categoryPlants['fruit-berry'];
    expect(state?.hasLoadError).toBe(true);
    expect(state?.isLoading).toBe(false);
    expect(state?.plants).toEqual([]);
    expect(store.hasLoadError).toBe(false);
    expect(store.plot?.name).toBe('Дача');
    expect(useErrorNotificationsStore().currentNotification).toBeNull();
  });

  it('does not load categories before plot details are loaded', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const loadSpy = vi.spyOn(repository, 'getPlantsByPlotCategory');
    const store = usePlotDetailsStore();

    await store.loadCategory('fruit-berry');

    expect(loadSpy).not.toHaveBeenCalled();
    expect(store.categoryPlants['fruit-berry']).toBeUndefined();
  });
});

describe('plot details store createPlant', () => {
  it('updates the category count and invalidates its loaded pages', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotDetailsStore();
    const errorNotifications = useErrorNotificationsStore();
    await store.loadPlotDetails('dacha');
    await store.loadCategory('fruit-berry');
    expect(store.categoryPlants['fruit-berry']?.loaded).toBe(true);
    errorNotifications.showError('notifications.errors.createPlot');

    const created = await store.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
    });

    expect(created).toBe(true);
    expect(
      store.categorySummaries.find(
        (summary) => summary.category === 'fruit-berry',
      )?.count,
    ).toBe(33);
    expect(store.categoryPlants['fruit-berry']).toBeUndefined();
    expect(store.isCreating).toBe(false);
    expect(store).not.toHaveProperty('hasCreateError');
    expect(errorNotifications.currentNotification?.messageKey).toBe(
      'notifications.errors.createPlot',
    );
  });

  it('adds a summary when the first plant category appears', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('home');

    const created = await store.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      plantedYear: 2020,
    });

    expect(created).toBe(true);
    expect(store.categorySummaries).toEqual([{ category: 'flower', count: 1 }]);
  });

  it('keeps the screen state on failure and clears its error after a successful retry', async () => {
    const repository = new MockGardenRepository();
    const createPlant = repository.createPlant.bind(repository);
    repository.createPlant = () => Promise.reject(new Error('fail'));
    useRepository(repository);
    const store = usePlotDetailsStore();
    const errorNotifications = useErrorNotificationsStore();
    await store.loadPlotDetails('dacha');
    await store.loadCategory('fruit-berry');
    const summaries = structuredClone(toRaw(store.categorySummaries));
    const categoryPlants = structuredClone(toRaw(store.categoryPlants));
    const input = {
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
    };

    const created = await store.createPlant(input);

    expect(created).toBe(false);
    expect(store.isCreating).toBe(false);
    expect(store.plot?.name).toBe('Дача');
    expect(store.categorySummaries).toEqual(summaries);
    expect(store.categoryPlants).toEqual(categoryPlants);
    expect(errorNotifications.currentNotification?.messageKey).toBe(
      'notifications.errors.createPlant',
    );

    repository.createPlant = createPlant;
    const retried = await store.createPlant(input);

    expect(retried).toBe(true);
    expect(errorNotifications.currentNotification).toBeNull();
    expect(
      store.categorySummaries.find(
        (summary) => summary.category === 'fruit-berry',
      )?.count,
    ).toBe(33);
    expect(store.categoryPlants['fruit-berry']).toBeUndefined();
  });

  it('blocks a repeated submit while creation is pending', async () => {
    let finishCreate!: (plant: Plant) => void;
    const createSpy = vi.fn(
      () =>
        new Promise<Plant>((resolve) => {
          finishCreate = resolve;
        }),
    );
    useRepository(repositoryWith({ createPlant: createSpy }));
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('dacha');

    const first = store.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
    });
    expect(store.isCreating).toBe(true);
    const second = await store.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
    });

    expect(second).toBe(false);
    expect(createSpy).toHaveBeenCalledTimes(1);
    finishCreate({
      id: 'plant-1',
      plotId: 'dacha',
      cultureId: 'apple',
      quantity: 1,
      createdAt: '2026-01-01T00:00:00Z',
    });
    await expect(first).resolves.toBe(true);
    expect(store.isCreating).toBe(false);
  });
});

describe('plot details store updatePlant', () => {
  const id = 'cherry-molodezhnaya';

  it('invalidates the edited category and reloads it from the first page without changing counts', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const readPage = vi.spyOn(repository, 'getPlantsByPlotCategory');
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('dacha');
    await store.loadCategory('fruit-berry');
    await store.loadMorePlants('fruit-berry');
    await store.loadCategory('flower');
    const flowers = store.categoryPlants.flower;
    const summaries = structuredClone(toRaw(store.categorySummaries));

    await expect(store.updatePlant(id, { quantity: 4 })).resolves.toBe(true);

    expect(store.isUpdating).toBe(false);
    expect(store.hasUpdateError).toBe(false);
    expect(store.categorySummaries).toEqual(summaries);
    expect(store.categoryPlants.flower).toBe(flowers);
    expect(store.categoryPlants['fruit-berry']).toBeUndefined();
    await store.loadCategory('fruit-berry');
    expect(readPage).toHaveBeenLastCalledWith('dacha', 'fruit-berry', {
      pageToken: undefined,
    });
    expect(
      store.categoryPlants['fruit-berry']?.plants.filter(
        (plant) => plant.id === id,
      ),
    ).toEqual([expect.objectContaining({ quantity: 4 })]);
  });

  it('preserves cached plants and counts on failure and clears its notification on retry', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const update = vi
      .spyOn(repository, 'updatePlant')
      .mockRejectedValueOnce(new Error('fail'));
    const store = usePlotDetailsStore();
    const notifications = useErrorNotificationsStore();
    await store.loadPlotDetails('dacha');
    await store.loadCategory('fruit-berry');
    const category = store.categoryPlants['fruit-berry'];
    const summaries = structuredClone(toRaw(store.categorySummaries));

    await expect(store.updatePlant(id, { quantity: 4 })).resolves.toBe(false);

    expect(store.hasUpdateError).toBe(true);
    expect(store.isUpdating).toBe(false);
    expect(store.categoryPlants['fruit-berry']).toBe(category);
    expect(store.categorySummaries).toEqual(summaries);
    expect(notifications.currentNotification?.messageKey).toBe(
      'notifications.errors.updatePlant',
    );

    await expect(store.updatePlant(id, { quantity: 4 })).resolves.toBe(true);
    expect(update).toHaveBeenCalledTimes(2);
    expect(store.hasUpdateError).toBe(false);
    expect(notifications.currentNotification).toBeNull();
  });

  it('blocks repeat submissions while an update is pending', async () => {
    const repository = new MockGardenRepository();
    const update = repository.updatePlant.bind(repository);
    const pending = Promise.withResolvers<Plant>();
    const updateSpy = vi
      .spyOn(repository, 'updatePlant')
      .mockReturnValueOnce(pending.promise);
    useRepository(repository);
    const store = usePlotDetailsStore();

    const first = store.updatePlant(id, { quantity: 4 });

    expect(store.isUpdating).toBe(true);
    await expect(store.updatePlant(id, { quantity: 5 })).resolves.toBe(false);
    expect(updateSpy).toHaveBeenCalledTimes(1);
    pending.resolve(await update(id, { quantity: 4 }));
    await expect(first).resolves.toBe(true);
    expect(store.isUpdating).toBe(false);
  });

  it('ignores a stale page that returns after invalidation', async () => {
    const repository = new MockGardenRepository();
    const stale = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
    );
    const pending = Promise.withResolvers<PlantsPage>();
    vi.spyOn(repository, 'getPlantsByPlotCategory').mockReturnValueOnce(
      pending.promise,
    );
    useRepository(repository);
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('dacha');
    const firstRead = store.loadCategory('fruit-berry');

    await expect(store.updatePlant(id, { quantity: 4 })).resolves.toBe(true);
    pending.resolve(stale);
    await firstRead;

    expect(store.categoryPlants['fruit-berry']).toBeUndefined();
  });
});

describe('plot details store deletePlant', () => {
  const plant: Plant = {
    id: 'cherry-molodezhnaya',
    plotId: 'dacha',
    cultureId: 'cherry',
    quantity: 1,
    createdAt: '2026-01-01T00:00:00Z',
  };

  it('decrements the count and reloads the affected category from the first page', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const readPage = vi.spyOn(repository, 'getPlantsByPlotCategory');
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('dacha');
    await store.loadCategory('fruit-berry');
    await store.loadMorePlants('fruit-berry');
    await store.loadCategory('flower');
    const flowers = store.categoryPlants.flower;

    await expect(store.deletePlant(plant)).resolves.toBe(true);

    expect(store.categorySummaries).toContainEqual({
      category: 'fruit-berry',
      count: 31,
    });
    expect(store.categoryPlants.flower).toBe(flowers);
    expect(store.categoryPlants['fruit-berry']).toBeUndefined();
    await store.loadCategory('fruit-berry');
    expect(readPage).toHaveBeenLastCalledWith('dacha', 'fruit-berry', {
      pageToken: undefined,
    });
    expect(
      store.categoryPlants['fruit-berry']?.plants.some(
        ({ id }) => id === plant.id,
      ),
    ).toBe(false);
  });

  it('removes the category when the last plant on the plot is deleted', async () => {
    const repository = new MockGardenRepository();
    const rose = await repository.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      plantedYear: 2020,
    });
    useRepository(repository);
    const store = usePlotDetailsStore();
    await store.loadPlotDetails('home');
    await store.loadCategory('flower');

    await expect(store.deletePlant(rose)).resolves.toBe(true);

    expect(store.categorySummaries).toEqual([]);
    expect(store.categoryPlants.flower).toBeUndefined();
  });

  it('keeps cached plants and counts after failure and clears the error on retry', async () => {
    const repository = new MockGardenRepository();
    vi.spyOn(repository, 'deletePlant').mockRejectedValueOnce(
      new Error('fail'),
    );
    useRepository(repository);
    const store = usePlotDetailsStore();
    const notifications = useErrorNotificationsStore();
    await store.loadPlotDetails('dacha');
    await store.loadCategory('fruit-berry');
    const category = store.categoryPlants['fruit-berry'];
    const summaries = structuredClone(toRaw(store.categorySummaries));

    await expect(store.deletePlant(plant)).resolves.toBe(false);

    expect(store.isDeleting).toBe(false);
    expect(store.hasDeleteError).toBe(true);
    expect(store.categoryPlants['fruit-berry']).toBe(category);
    expect(store.categorySummaries).toEqual(summaries);
    expect(notifications.currentNotification?.messageKey).toBe(
      'notifications.errors.deletePlant',
    );

    await expect(store.deletePlant(plant)).resolves.toBe(true);
    expect(store.hasDeleteError).toBe(false);
    expect(notifications.currentNotification).toBeNull();
  });

  it('blocks repeat deletion and saves while deleting, and leaves another plot intact', async () => {
    const repository = new MockGardenRepository();
    const removePlant = repository.deletePlant.bind(repository);
    const pending = Promise.withResolvers<undefined>();
    const remove = vi
      .spyOn(repository, 'deletePlant')
      .mockReturnValueOnce(pending.promise);
    const update = vi.spyOn(repository, 'updatePlant');
    useRepository(repository);
    const store = usePlotDetailsStore();
    const rose = await repository.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      plantedYear: 2020,
    });
    await store.loadPlotDetails('dacha');

    const first = store.deletePlant(rose);

    expect(store.isDeleting).toBe(true);
    await expect(store.deletePlant(rose)).resolves.toBe(false);
    await expect(store.updatePlant(rose.id, { quantity: 2 })).resolves.toBe(
      false,
    );
    expect(remove).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
    await removePlant(rose.id);
    pending.resolve(undefined);
    await expect(first).resolves.toBe(true);
    expect(store.isDeleting).toBe(false);
    expect(store.categorySummaries).toContainEqual({
      category: 'flower',
      count: 1,
    });
  });
});
