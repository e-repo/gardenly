import type {
  CareRecordsPage,
  CarePeriod,
  GardenRepository,
} from '~/domain/garden';

export function useCareRecords(
  repository: GardenRepository,
  plotId: string,
  plantId: Ref<string | null>,
  period: Ref<CarePeriod | undefined>,
) {
  const page = shallowRef<CareRecordsPage>();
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
        const result = await repository.getCareRecordsPage(plotId, filters);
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
      const next = await repository.getCareRecordsPage(plotId, {
        ...query.value,
        pageToken: current.nextPageToken,
      });
      if (current !== page.value) {
        done('empty');
        return;
      }
      const records = new Map(
        current.records.map((record) => [record.id, record]),
      );
      for (const record of next.records) records.set(record.id, record);
      page.value = {
        records: [...records.values()],
        nextPageToken: next.nextPageToken,
      };
      done(next.nextPageToken ? 'ok' : 'empty');
    } catch {
      done(current === page.value ? 'error' : 'empty');
    }
  }
  return { page, failed, reload, loadMore };
}
