import {
  computed,
  onScopeDispose,
  readonly,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from 'vue';
import type { Plant } from '~/domain/garden';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

export const PLANT_SEARCH_MIN_LENGTH = 3;
export const PLANT_SEARCH_DEBOUNCE_MS = 350;
export const PLANT_SEARCH_PAGE_SIZE = 100;
const SEARCH_ERROR_KEY = 'notifications.errors.searchPlants';

export interface UsePlantSearchOptions {
  plotId: MaybeRefOrGetter<string>;
  query: Ref<string>;
  onResults?: (plants: readonly Plant[]) => void;
}

export function usePlantSearch(options: UsePlantSearchOptions) {
  const repository = useGardenRepository();
  const errorNotifications = useErrorNotificationsStore();
  const normalizedQuery = computed(() => options.query.value.trim());
  const results = shallowRef<Plant[]>([]);
  const isLoading = shallowRef(false);
  const isPending = shallowRef(false);
  const completedQuery = shallowRef<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latestRequestId = 0;

  const isEmpty = computed(
    () =>
      !isLoading.value &&
      !isPending.value &&
      normalizedQuery.value.length >= PLANT_SEARCH_MIN_LENGTH &&
      completedQuery.value === normalizedQuery.value &&
      results.value.length === 0,
  );

  function clearTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    isPending.value = false;
  }

  async function search(
    plotId: string,
    searchQuery: string,
    requestId: number,
  ): Promise<void> {
    isLoading.value = true;

    try {
      const page = await repository.getPlotPlants(plotId, {
        query: searchQuery,
        pageSize: PLANT_SEARCH_PAGE_SIZE,
      });
      if (
        requestId !== latestRequestId ||
        plotId !== toValue(options.plotId) ||
        searchQuery !== normalizedQuery.value
      ) {
        return;
      }

      options.onResults?.(page.plants);
      results.value = page.plants;
      completedQuery.value = searchQuery;
      errorNotifications.clearError(SEARCH_ERROR_KEY);
    } catch {
      if (
        requestId !== latestRequestId ||
        plotId !== toValue(options.plotId) ||
        searchQuery !== normalizedQuery.value
      ) {
        return;
      }

      results.value = [];
      completedQuery.value = null;
      errorNotifications.showError(SEARCH_ERROR_KEY);
    } finally {
      if (requestId === latestRequestId) {
        isLoading.value = false;
      }
    }
  }

  watch(
    [() => toValue(options.plotId), normalizedQuery],
    ([plotId, searchQuery]) => {
      clearTimer();
      latestRequestId += 1;
      const requestId = latestRequestId;
      results.value = [];
      completedQuery.value = null;
      isLoading.value = false;

      if (searchQuery.length < PLANT_SEARCH_MIN_LENGTH) {
        return;
      }

      isPending.value = true;
      timer = setTimeout(() => {
        timer = undefined;
        isPending.value = false;
        void search(plotId, searchQuery, requestId);
      }, PLANT_SEARCH_DEBOUNCE_MS);
    },
  );

  onScopeDispose(() => {
    clearTimer();
    latestRequestId += 1;
    isLoading.value = false;
  });

  return {
    results: readonly(results),
    isLoading: readonly(isLoading),
    isPending: readonly(isPending),
    isEmpty,
  };
}
