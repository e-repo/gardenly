import {
  computed,
  onScopeDispose,
  readonly,
  shallowRef,
  watch,
  type Ref,
} from 'vue';
import type { PlotLocation } from '~/domain/garden';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const SEARCH_DEBOUNCE_MS = 400;
const SEARCH_ERROR_KEY = 'notifications.errors.searchPlotLocation';

export function usePlotLocationSearch(query: Ref<string>) {
  const repository = useGeocodingRepository();
  const errorNotifications = useErrorNotificationsStore();
  const normalizedQuery = computed(() => query.value.trim());
  const results = shallowRef<PlotLocation[]>([]);
  const isLoading = shallowRef(false);
  const completedQuery = shallowRef<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latestRequestId = 0;
  let skippedQuery: string | null = null;

  const isEmpty = computed(
    () =>
      !isLoading.value &&
      normalizedQuery.value.length >= 2 &&
      completedQuery.value === normalizedQuery.value &&
      results.value.length === 0,
  );

  async function search(searchQuery: string, requestId: number): Promise<void> {
    isLoading.value = true;

    try {
      const locations = await repository.searchLocations(searchQuery);
      if (
        requestId !== latestRequestId ||
        searchQuery !== normalizedQuery.value
      ) {
        return;
      }

      results.value = locations;
      completedQuery.value = searchQuery;
      errorNotifications.clearError(SEARCH_ERROR_KEY);
    } catch {
      if (
        requestId !== latestRequestId ||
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

  function clearTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function skipNextSearch(searchQuery: string): void {
    skippedQuery = searchQuery.trim();
  }

  watch(normalizedQuery, (searchQuery) => {
    const shouldSkipSearch = skippedQuery === searchQuery;
    skippedQuery = null;
    clearTimer();
    latestRequestId += 1;
    const requestId = latestRequestId;
    results.value = [];
    completedQuery.value = null;
    isLoading.value = false;

    if (shouldSkipSearch || searchQuery.length < 2) {
      return;
    }

    timer = setTimeout(() => {
      timer = undefined;
      void search(searchQuery, requestId);
    }, SEARCH_DEBOUNCE_MS);
  });

  onScopeDispose(() => {
    clearTimer();
    latestRequestId += 1;
    isLoading.value = false;
  });

  return {
    results: readonly(results),
    isLoading: readonly(isLoading),
    isEmpty,
    skipNextSearch,
  };
}
