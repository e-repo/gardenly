import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toRaw } from 'vue';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type { GardenRepository, PlotLocation } from '~/domain/garden';
import { usePlotsStore } from '~/modules/plots/garden/store';
import { usePlotCategoriesAccordionStore } from '~/modules/plots/plot-details/opened-category-store';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const { repositoryRef } = vi.hoisted(() => ({
  repositoryRef: { current: null as GardenRepository | null },
}));

mockNuxtImport('useGardenRepository', () => () => repositoryRef.current);

const plotLocation: PlotLocation = {
  geonameId: 100001,
  name: 'Александровка',
  country: 'Россия',
  countryCode: 'RU',
  administrativePath: [
    { name: 'Воронежская область', level: 1, kind: 'region' },
    { name: 'Новоусманский район', level: 2, kind: 'district' },
  ],
  latitude: 51.62,
  longitude: 39.55,
  timezone: 'Europe/Moscow',
};

function useRepository(repository: GardenRepository) {
  repositoryRef.current = repository;
}

function repositoryWith(
  override: Partial<Record<keyof GardenRepository, unknown>>,
): GardenRepository {
  return Object.assign(new MockGardenRepository(), override);
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe('plots store', () => {
  it('loads profile, plots and weather per plot', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotsStore();

    await store.loadGarden();

    expect(store.profile?.displayName).toBe('Евгений');
    expect(store.plots.map((plot) => plot.id)).toEqual(['dacha', 'home']);
    expect(store.weatherByPlotId).toEqual({
      dacha: { temperature: 18, condition: 'partly-cloudy' },
      home: { temperature: 16, condition: 'cloudy' },
    });
    expect(store.isLoading).toBe(false);
    expect(store.hasLoadError).toBe(false);
  });

  it('loads an empty plot list without weather requests', async () => {
    useRepository(
      repositoryWith({
        getPlots: () => Promise.resolve([]),
        getCurrentWeather: () => {
          throw new Error('must not be called');
        },
      }),
    );
    const store = usePlotsStore();

    await store.loadGarden();

    expect(store.plots).toEqual([]);
    expect(store.weatherByPlotId).toEqual({});
    expect(store.hasLoadError).toBe(false);
  });

  it.each([
    { getProfile: () => Promise.reject(new Error('fail')) },
    { getPlots: () => Promise.reject(new Error('fail')) },
    { getCurrentWeather: () => Promise.reject(new Error('fail')) },
  ])(
    'reports an error and clears data when a request fails: %j',
    async (override) => {
      useRepository(repositoryWith(override));
      const store = usePlotsStore();

      await store.loadGarden();

      expect(store.hasLoadError).toBe(true);
      expect(store.isLoading).toBe(false);
      expect(store.profile).toBeNull();
      expect(store.plots).toEqual([]);
      expect(store.weatherByPlotId).toEqual({});
      expect(useErrorNotificationsStore().currentNotification).toBeNull();
    },
  );

  it('replaces previous data after a failed reload', async () => {
    const repository = new MockGardenRepository();
    useRepository(repository);
    const store = usePlotsStore();
    await store.loadGarden();

    repository.getPlots = () => Promise.reject(new Error('fail'));
    await store.loadGarden();

    expect(store.hasLoadError).toBe(true);
    expect(store.plots).toEqual([]);
    expect(store.profile).toBeNull();
  });

  it('appends a created plot with unavailable weather', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotsStore();
    const errorNotifications = useErrorNotificationsStore();
    await store.loadGarden();
    errorNotifications.showError('notifications.errors.createPlant');

    const created = await store.createPlot({
      name: 'Теплица',
      location: plotLocation,
    });

    expect(created).toBe(true);
    expect(store.plots.map((plot) => plot.name)).toEqual([
      'Дача',
      'Дом',
      'Теплица',
    ]);
    expect(store.weatherByPlotId[store.plots[2]?.id ?? '']).toBeNull();
    expect(store.isCreating).toBe(false);
    expect(store).not.toHaveProperty('hasCreateError');
    expect(errorNotifications.currentNotification?.messageKey).toBe(
      'notifications.errors.createPlant',
    );
  });

  it('keeps the current state on failure and clears its error after a successful retry', async () => {
    const repository = new MockGardenRepository();
    const createPlot = repository.createPlot.bind(repository);
    repository.createPlot = () => Promise.reject(new Error('fail'));
    useRepository(repository);
    const store = usePlotsStore();
    const errorNotifications = useErrorNotificationsStore();
    await store.loadGarden();

    const created = await store.createPlot({
      name: ' ',
      location: plotLocation,
    });

    expect(created).toBe(false);
    expect(store.isCreating).toBe(false);
    expect(store.plots.map((plot) => plot.id)).toEqual(['dacha', 'home']);
    expect(store.weatherByPlotId['dacha']).toEqual({
      temperature: 18,
      condition: 'partly-cloudy',
    });
    expect(errorNotifications.currentNotification?.messageKey).toBe(
      'notifications.errors.createPlot',
    );

    repository.createPlot = createPlot;
    const retried = await store.createPlot({
      name: 'Теплица',
      location: plotLocation,
    });

    expect(retried).toBe(true);
    expect(errorNotifications.currentNotification).toBeNull();
    expect(store.plots.map((plot) => plot.name)).toContain('Теплица');
  });
});

describe('plots store updatePlot', () => {
  it('replaces the same card in place and keeps weather and unrelated notifications', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotsStore();
    await store.loadGarden();
    const weather = structuredClone(toRaw(store.weatherByPlotId));
    const notifications = useErrorNotificationsStore();
    notifications.showError('notifications.errors.createPlant');

    expect(
      await store.updatePlot('dacha', {
        name: '  Сад  ',
        location: plotLocation,
      }),
    ).toBe(true);
    expect(store.plots.map((plot) => plot.id)).toEqual(['dacha', 'home']);
    expect(store.plots[0]).toEqual({
      id: 'dacha',
      name: 'Сад',
      location: plotLocation,
    });
    expect(store.weatherByPlotId).toEqual(weather);
    expect(store.isUpdating).toBe(false);
    expect(notifications.currentNotification?.messageKey).toBe(
      'notifications.errors.createPlant',
    );
  });

  it('supports direct entry without inventing a partial overview', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotsStore();
    expect(
      await store.updatePlot('home', {
        name: 'Балкон',
        location: plotLocation,
      }),
    ).toBe(true);
    expect(store.plots).toEqual([]);
    expect(store.weatherByPlotId).toEqual({});
    await store.loadGarden();
    expect(store.plots[1]?.name).toBe('Балкон');
  });

  it('keeps data on failure, reports a common error and clears it after retry', async () => {
    const repository = new MockGardenRepository();
    const updatePlot = repository.updatePlot.bind(repository);
    repository.updatePlot = () => Promise.reject(new Error('failure'));
    useRepository(repository);
    const store = usePlotsStore();
    const notifications = useErrorNotificationsStore();
    await store.loadGarden();
    const before = JSON.stringify({
      plots: store.plots,
      weather: store.weatherByPlotId,
    });
    const input = { name: 'Сад', location: plotLocation };

    expect(await store.updatePlot('dacha', input)).toBe(false);
    expect(store.isUpdating).toBe(false);
    expect(
      JSON.stringify({ plots: store.plots, weather: store.weatherByPlotId }),
    ).toBe(before);
    expect(notifications.currentNotification?.messageKey).toBe(
      'notifications.errors.updatePlot',
    );
    expect(store).not.toHaveProperty('hasUpdateError');

    repository.updatePlot = updatePlot;
    expect(await store.updatePlot('dacha', input)).toBe(true);
    expect(notifications.currentNotification).toBeNull();
  });

  it('blocks a repeated update until the pending one finishes', async () => {
    const repository = new MockGardenRepository();
    const updatePlot = repository.updatePlot.bind(repository);
    let finish = () => {};
    const pending = vi.fn(
      (id: string, input: Parameters<typeof updatePlot>[1]) =>
        new Promise<Awaited<ReturnType<typeof updatePlot>>>((resolve) => {
          finish = () => {
            resolve(updatePlot(id, input));
          };
        }),
    );
    repository.updatePlot = pending;
    const deletePlot = vi.spyOn(repository, 'deletePlot');
    useRepository(repository);
    const store = usePlotsStore();
    const input = { name: 'Сад', location: plotLocation };
    const first = store.updatePlot('dacha', input);
    expect(store.isUpdating).toBe(true);
    expect(await store.updatePlot('dacha', input)).toBe(false);
    expect(await store.deletePlot('dacha')).toBe(false);
    expect(pending).toHaveBeenCalledTimes(1);
    expect(deletePlot).not.toHaveBeenCalled();
    finish();
    expect(await first).toBe(true);
    expect(store.isUpdating).toBe(false);
  });
});

describe('plots store deletePlot', () => {
  it('removes only the requested card and weather and supports an empty garden', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotsStore();
    const notifications = useErrorNotificationsStore();
    await store.loadGarden();
    const home = store.plots[1];
    const homeWeather = store.weatherByPlotId['home'];
    notifications.showError('notifications.errors.updatePlot');

    expect(await store.deletePlot('dacha')).toBe(true);
    expect(store.plots).toEqual([home]);
    expect(store.weatherByPlotId).toEqual({ home: homeWeather });
    expect(notifications.currentNotification?.messageKey).toBe(
      'notifications.errors.updatePlot',
    );

    expect(await store.deletePlot('home')).toBe(true);
    expect(store.plots).toEqual([]);
    expect(store.weatherByPlotId).toEqual({});
  });

  it('deletes from a direct visit and loads the remaining plots afterwards', async () => {
    useRepository(new MockGardenRepository());
    const store = usePlotsStore();

    expect(await store.deletePlot('dacha')).toBe(true);
    expect(store.plots).toEqual([]);
    expect(store.weatherByPlotId).toEqual({});

    await store.loadGarden();
    expect(store.plots.map(({ id }) => id)).toEqual(['home']);
    expect(Object.keys(store.weatherByPlotId)).toEqual(['home']);
  });

  it('keeps the overview intact on failure and clears its notification after retry', async () => {
    const repository = new MockGardenRepository();
    vi.spyOn(repository, 'deletePlot').mockRejectedValueOnce(
      new Error('failure'),
    );
    useRepository(repository);
    const store = usePlotsStore();
    const notifications = useErrorNotificationsStore();
    await store.loadGarden();
    const plots = structuredClone(toRaw(store.plots));
    const weather = structuredClone(toRaw(store.weatherByPlotId));

    expect(await store.deletePlot('dacha')).toBe(false);
    expect(store.isDeleting).toBe(false);
    expect(store.plots).toEqual(plots);
    expect(store.weatherByPlotId).toEqual(weather);
    expect(notifications.currentNotification?.messageKey).toBe(
      'notifications.errors.deletePlot',
    );

    expect(await store.deletePlot('dacha')).toBe(true);
    expect(notifications.currentNotification).toBeNull();
  });

  it('blocks a duplicate request and competing save until deletion finishes', async () => {
    const repository = new MockGardenRepository();
    const updatePlot = vi.spyOn(repository, 'updatePlot');
    const deletion = Promise.withResolvers<undefined>();
    const deletePlot = vi
      .spyOn(repository, 'deletePlot')
      .mockReturnValueOnce(deletion.promise);
    useRepository(repository);
    const store = usePlotsStore();

    const first = store.deletePlot('dacha');
    expect(store.isDeleting).toBe(true);
    expect(await store.deletePlot('dacha')).toBe(false);
    expect(
      await store.updatePlot('dacha', { name: 'Сад', location: plotLocation }),
    ).toBe(false);
    expect(deletePlot).toHaveBeenCalledTimes(1);
    expect(updatePlot).not.toHaveBeenCalled();

    deletion.resolve(undefined);
    expect(await first).toBe(true);
    expect(store.isDeleting).toBe(false);
  });

  it('does not restore a deleted card when an earlier overview request finishes', async () => {
    const repository = new MockGardenRepository();
    const snapshot = await repository.getPlots();
    const pending = Promise.withResolvers<typeof snapshot>();
    vi.spyOn(repository, 'getPlots').mockReturnValueOnce(pending.promise);
    useRepository(repository);
    const store = usePlotsStore();

    const overview = store.loadGarden();
    expect(await store.deletePlot('dacha')).toBe(true);
    pending.resolve(snapshot);
    await overview;

    expect(store.plots.map(({ id }) => id)).toEqual(['home']);
    expect(Object.keys(store.weatherByPlotId)).toEqual(['home']);
  });

  it('clears persisted accordion state only after successful deletion', async () => {
    const repository = new MockGardenRepository();
    vi.spyOn(repository, 'deletePlot').mockRejectedValueOnce(
      new Error('failure'),
    );
    useRepository(repository);
    const store = usePlotsStore();
    const accordion = usePlotCategoriesAccordionStore();
    accordion.setOpenedCategory('dacha', 'fruit-berry');
    accordion.setOpenedCategory('home', 'flower');

    expect(await store.deletePlot('dacha')).toBe(false);
    expect(accordion.getOpenedCategory('dacha')).toBe('fruit-berry');
    expect(accordion.getOpenedCategory('home')).toBe('flower');

    expect(await store.deletePlot('dacha')).toBe(true);
    expect(accordion.getOpenedCategory('dacha')).toBeNull();
    expect(accordion.getOpenedCategory('home')).toBe('flower');
  });
});
