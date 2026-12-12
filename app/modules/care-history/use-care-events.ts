import type {
  CareEventsPage,
  CarePeriod,
  GardenRepository,
} from '~/domain/garden';

export function useCareEvents(
  repository: GardenRepository,
  plotId: string,
  plantId: Ref<string | null>,
  period: Ref<CarePeriod | undefined>,
) {
  const page = shallowRef<CareEventsPage>();
  const failed = shallowRef(false);
  const revision = shallowRef(0);
  const query = computed(() => ({
    plantId: plantId.value ?? undefined,
    period: period.value,
    pageSize: 10,
  }));
  watch(
    [query, revision],
    async ([filters], _, onCleanup) => {
      const request = new AbortController();
      onCleanup(() => {
        request.abort();
        page.value = undefined;
      });
      page.value = undefined;
      failed.value = false;
      try {
        const result = await repository.getCareEventsPage(plotId, filters);
        if (!request.signal.aborted) page.value = result;
      } catch {
        if (!request.signal.aborted) failed.value = true;
      }
    },
    { immediate: true },
  );
  function reload() {
    revision.value += 1;
  }
  async function loadMore({
    done,
  }: {
    done: (status: 'ok' | 'empty' | 'error') => void;
  }) {
    const current = page.value;
    if (!current?.nextPageToken) {
      done('empty');
      return;
    }
    try {
      const next = await repository.getCareEventsPage(plotId, {
        ...query.value,
        pageToken: current.nextPageToken,
      });
      if (current !== page.value) {
        done('empty');
        return;
      }
      const events = new Map(current.events.map((event) => [event.id, event]));
      for (const event of next.events) events.set(event.id, event);
      page.value = {
        events: [...events.values()],
        nextPageToken: next.nextPageToken,
      };
      done(next.nextPageToken ? 'ok' : 'empty');
    } catch {
      done(current === page.value ? 'error' : 'empty');
    }
  }
  return { page, failed, reload, loadMore };
}
