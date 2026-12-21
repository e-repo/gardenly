import { defineStore } from 'pinia';
import type {
  NewPlotInput,
  Plot,
  UpdatePlotInput,
  UserProfile,
  WeatherForecast,
} from '~/domain/garden';
import { usePlotCategoriesAccordionStore } from '~/modules/plots/plot-details/opened-category-store';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const createPlotErrorKey = 'notifications.errors.createPlot';
const updatePlotErrorKey = 'notifications.errors.updatePlot';
const deletePlotErrorKey = 'notifications.errors.deletePlot';

export const usePlotsStore = defineStore('plots', () => {
  const profile = ref<UserProfile | null>(null);
  const plots = ref<Plot[]>([]);
  const weatherByPlotId = ref<Record<string, WeatherForecast | null>>({});
  const isLoading = ref(false);
  const hasLoadError = ref(false);
  const isCreating = ref(false);
  const isUpdating = shallowRef(false);
  const isDeleting = shallowRef(false);
  let activeLoadDeletions: Set<string> | undefined;

  async function loadGarden(): Promise<void> {
    const repository = useGardenRepository();
    const deletedDuringLoad = new Set<string>();
    activeLoadDeletions = deletedDuringLoad;
    isLoading.value = true;
    hasLoadError.value = false;

    try {
      const [loadedProfile, loadedPlots] = await Promise.all([
        repository.getProfile(),
        repository.getPlots(),
      ]);
      const weatherEntries = await Promise.all(
        loadedPlots.map(
          async (plot) =>
            [plot.id, await repository.getCurrentWeather(plot.id)] as const,
        ),
      );

      if (activeLoadDeletions === deletedDuringLoad) {
        profile.value = loadedProfile;
        plots.value = loadedPlots.filter(
          ({ id }) => !deletedDuringLoad.has(id),
        );
        weatherByPlotId.value = Object.fromEntries(
          weatherEntries.filter(([id]) => !deletedDuringLoad.has(id)),
        );
      }
    } catch (error) {
      if (activeLoadDeletions === deletedDuringLoad) {
        console.error('Не удалось загрузить сад', error);
        profile.value = null;
        plots.value = [];
        weatherByPlotId.value = {};
        hasLoadError.value = true;
      }
    } finally {
      if (activeLoadDeletions === deletedDuringLoad) {
        activeLoadDeletions = undefined;
        isLoading.value = false;
      }
    }
  }

  async function createPlot(input: NewPlotInput): Promise<boolean> {
    const repository = useGardenRepository();
    const errorNotifications = useErrorNotificationsStore();
    isCreating.value = true;

    try {
      const created = await repository.createPlot(input);
      plots.value = [...plots.value, created];
      weatherByPlotId.value = { ...weatherByPlotId.value, [created.id]: null };
      errorNotifications.clearError(createPlotErrorKey);
      return true;
    } catch (error) {
      console.error('Не удалось создать участок', error);
      errorNotifications.showError(createPlotErrorKey);
      return false;
    } finally {
      isCreating.value = false;
    }
  }

  async function updatePlot(
    id: string,
    input: UpdatePlotInput,
  ): Promise<boolean> {
    if (isUpdating.value || isDeleting.value) {
      return false;
    }
    const repository = useGardenRepository();
    const errorNotifications = useErrorNotificationsStore();
    isUpdating.value = true;

    try {
      const updated = await repository.updatePlot(id, input);
      plots.value = plots.value.map((plot) =>
        plot.id === id ? updated : plot,
      );
      errorNotifications.clearError(updatePlotErrorKey);
      return true;
    } catch (error) {
      console.error('Не удалось обновить участок', error);
      errorNotifications.showError(updatePlotErrorKey);
      return false;
    } finally {
      isUpdating.value = false;
    }
  }

  async function deletePlot(id: string): Promise<boolean> {
    if (isDeleting.value || isUpdating.value) {
      return false;
    }

    const repository = useGardenRepository();
    const errorNotifications = useErrorNotificationsStore();
    isDeleting.value = true;

    try {
      await repository.deletePlot(id);
      usePlotCategoriesAccordionStore().clearPlot(id);
      activeLoadDeletions?.add(id);
      plots.value = plots.value.filter((plot) => plot.id !== id);
      weatherByPlotId.value = Object.fromEntries(
        Object.entries(weatherByPlotId.value).filter(
          ([plotId]) => plotId !== id,
        ),
      );
      errorNotifications.clearError(deletePlotErrorKey);
      return true;
    } catch (error) {
      console.error('Не удалось удалить участок', error);
      errorNotifications.showError(deletePlotErrorKey);
      return false;
    } finally {
      isDeleting.value = false;
    }
  }

  return {
    profile,
    plots,
    weatherByPlotId,
    isLoading,
    hasLoadError,
    isCreating,
    isUpdating,
    isDeleting,
    loadGarden,
    createPlot,
    updatePlot,
    deletePlot,
  };
});
