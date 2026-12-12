import { defineStore } from 'pinia';
import type {
  Culture,
  CultureCategory,
  NewPlantInput,
  Plant,
  PlantCategorySummary,
  PlantsPage,
  Plot,
  UpdatePlantInput,
  WeatherForecast,
} from '~/domain/garden';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const createPlantErrorKey = 'notifications.errors.createPlant';
const updatePlantErrorKey = 'notifications.errors.updatePlant';
const deletePlantErrorKey = 'notifications.errors.deletePlant';

export interface CategoryPlantsState {
  plants: Plant[];
  nextPageToken: string | undefined;
  isLoading: boolean;
  hasLoadError: boolean;
  loaded: boolean;
}

function createLoadingCategoryState(
  current: CategoryPlantsState | undefined,
): CategoryPlantsState {
  return {
    plants: current?.plants ?? [],
    nextPageToken: current?.nextPageToken,
    isLoading: true,
    hasLoadError: false,
    loaded: current?.loaded ?? false,
  };
}

function createLoadedCategoryState(
  current: CategoryPlantsState | undefined,
  page: PlantsPage,
): CategoryPlantsState {
  return {
    plants:
      current?.loaded === true
        ? [...current.plants, ...page.plants]
        : page.plants,
    nextPageToken: page.nextPageToken,
    isLoading: false,
    hasLoadError: false,
    loaded: true,
  };
}

function createFailedCategoryState(
  current: CategoryPlantsState | undefined,
): CategoryPlantsState {
  return {
    plants: current?.plants ?? [],
    nextPageToken: current?.nextPageToken,
    isLoading: false,
    hasLoadError: true,
    loaded: current?.loaded ?? false,
  };
}

export const usePlotDetailsStore = defineStore('plot-details', () => {
  const plot = ref<Plot | null>(null);
  const categorySummaries = ref<PlantCategorySummary[]>([]);
  const cultureById = ref<Record<string, Culture>>({});
  const weather = ref<WeatherForecast | null>(null);
  const isLoading = ref(true);
  const hasLoadError = ref(false);
  const categoryPlants = ref<
    Partial<Record<CultureCategory, CategoryPlantsState>>
  >({});
  const loadedPlotId = ref<string | null>(null);
  let latestDetailsRequest = 0;
  const isCreating = ref(false);
  const isUpdating = shallowRef(false);
  const hasUpdateError = shallowRef(false);
  const isDeleting = shallowRef(false);
  const hasDeleteError = shallowRef(false);

  const isNotFound = computed(
    () =>
      loadedPlotId.value !== null &&
      !isLoading.value &&
      !hasLoadError.value &&
      plot.value === null,
  );

  async function loadPlotDetails(plotId: string): Promise<void> {
    const repository = useGardenRepository();
    const requestId = ++latestDetailsRequest;
    isLoading.value = true;
    hasLoadError.value = false;

    try {
      const [loadedPlot, summaries, cultures, plotWeather] = await Promise.all([
        repository.getPlot(plotId),
        repository.getPlantCategorySummaries(plotId),
        repository.getCultures(),
        repository.getCurrentWeather(plotId),
      ]);
      if (requestId !== latestDetailsRequest) return;

      plot.value = loadedPlot;
      categorySummaries.value = summaries;
      cultureById.value = Object.fromEntries(
        cultures.map((culture) => [culture.id, culture]),
      );
      weather.value = plotWeather;
      categoryPlants.value = {};
      loadedPlotId.value = plotId;
    } catch (error) {
      if (requestId !== latestDetailsRequest) return;
      console.error('Не удалось загрузить детали участка', error);
      plot.value = null;
      categorySummaries.value = [];
      cultureById.value = {};
      weather.value = null;
      categoryPlants.value = {};
      loadedPlotId.value = null;
      hasLoadError.value = true;
    } finally {
      if (requestId === latestDetailsRequest) isLoading.value = false;
    }
  }

  function setCategoryPlants(
    category: CultureCategory,
    state: CategoryPlantsState,
  ): void {
    categoryPlants.value = { ...categoryPlants.value, [category]: state };
  }

  async function loadPlantsPage(category: CultureCategory): Promise<void> {
    if (loadedPlotId.value === null) {
      return;
    }

    const repository = useGardenRepository();
    const current = categoryPlants.value[category];

    setCategoryPlants(category, createLoadingCategoryState(current));
    const loading = categoryPlants.value[category];

    try {
      const page = await repository.getPlantsByPlotCategory(
        loadedPlotId.value,
        category,
        { pageToken: current?.loaded ? current.nextPageToken : undefined },
      );

      if (categoryPlants.value[category] === loading) {
        setCategoryPlants(category, createLoadedCategoryState(current, page));
      }
    } catch (error) {
      if (categoryPlants.value[category] === loading) {
        console.error('Не удалось загрузить посадки категории', error);
        setCategoryPlants(category, createFailedCategoryState(current));
      }
    }
  }

  async function loadCategory(category: CultureCategory): Promise<void> {
    const current = categoryPlants.value[category];

    if (current?.loaded || current?.isLoading) {
      return;
    }

    await loadPlantsPage(category);
  }

  async function loadMorePlants(category: CultureCategory): Promise<void> {
    const current = categoryPlants.value[category];

    if (!current?.loaded || current.isLoading || !current.nextPageToken) {
      return;
    }

    await loadPlantsPage(category);
  }

  async function createPlant(input: NewPlantInput): Promise<boolean> {
    if (isCreating.value) {
      return false;
    }

    const repository = useGardenRepository();
    const errorNotifications = useErrorNotificationsStore();
    isCreating.value = true;

    try {
      const culture =
        cultureById.value[input.cultureId] ??
        (await repository.getCultures()).find(
          (candidate) => candidate.id === input.cultureId,
        );
      if (!culture) {
        throw new Error('Культура не найдена');
      }

      await repository.createPlant(input);
      const summary = categorySummaries.value.find(
        (candidate) => candidate.category === culture.category,
      );
      if (summary) {
        summary.count += 1;
      } else {
        categorySummaries.value = [
          ...categorySummaries.value,
          { category: culture.category, count: 1 },
        ];
      }

      invalidateCategory(culture.category);
      errorNotifications.clearError(createPlantErrorKey);
      return true;
    } catch (error) {
      console.error('Не удалось создать посадку', error);
      errorNotifications.showError(createPlantErrorKey);
      return false;
    } finally {
      isCreating.value = false;
    }
  }

  function invalidateCategory(category: CultureCategory): void {
    categoryPlants.value = Object.fromEntries(
      Object.entries(categoryPlants.value).filter(([key]) => key !== category),
    );
  }

  async function updatePlant(
    id: string,
    input: UpdatePlantInput,
  ): Promise<boolean> {
    if (isUpdating.value || isDeleting.value) {
      return false;
    }

    const repository = useGardenRepository();
    const errorNotifications = useErrorNotificationsStore();
    isUpdating.value = true;
    hasUpdateError.value = false;

    try {
      const updated = await repository.updatePlant(id, input);
      const category = cultureById.value[updated.cultureId]?.category;
      if (loadedPlotId.value === updated.plotId && category) {
        invalidateCategory(category);
      }
      errorNotifications.clearError(updatePlantErrorKey);
      return true;
    } catch (error) {
      console.error('Не удалось обновить посадку', error);
      hasUpdateError.value = true;
      errorNotifications.showError(updatePlantErrorKey);
      return false;
    } finally {
      isUpdating.value = false;
    }
  }

  function removeFromCachedCategory(plant: Plant): void {
    const category = cultureById.value[plant.cultureId]?.category;
    if (loadedPlotId.value !== plant.plotId || !category) {
      return;
    }

    const summary = categorySummaries.value.find(
      (candidate) => candidate.category === category,
    );
    if (summary?.count === 1) {
      categorySummaries.value = categorySummaries.value.filter(
        (candidate) => candidate.category !== category,
      );
    } else if (summary) {
      summary.count -= 1;
    }
    invalidateCategory(category);
  }

  async function deletePlant(plant: Plant): Promise<boolean> {
    if (isDeleting.value || isUpdating.value) {
      return false;
    }

    const repository = useGardenRepository();
    const errorNotifications = useErrorNotificationsStore();
    isDeleting.value = true;
    hasDeleteError.value = false;

    try {
      await repository.deletePlant(plant.id);
      removeFromCachedCategory(plant);
      errorNotifications.clearError(deletePlantErrorKey);
      return true;
    } catch (error) {
      console.error('Не удалось удалить посадку', error);
      hasDeleteError.value = true;
      errorNotifications.showError(deletePlantErrorKey);
      return false;
    } finally {
      isDeleting.value = false;
    }
  }

  return {
    plot,
    categorySummaries,
    cultureById,
    weather,
    isLoading,
    hasLoadError,
    isNotFound,
    categoryPlants,
    isCreating,
    isUpdating,
    hasUpdateError,
    isDeleting,
    hasDeleteError,
    loadPlotDetails,
    loadCategory,
    loadMorePlants,
    createPlant,
    updatePlant,
    deletePlant,
  };
});
