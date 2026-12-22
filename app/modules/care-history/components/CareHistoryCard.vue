<script setup lang="ts">
import type { CareRecord, CarePeriod, Plant, Plot } from '~/domain/garden';
import { buildPlantLabels } from '~/domain/plant-labels';
import { loadInitialPlantCatalog } from '../plant-options';
import { useCareRecords } from '../use-care-records';
import CarePlantSelect from './CarePlantSelect.vue';
import CareRecordDialog from './CareRecordDialog.vue';
import CarePeriodField from './CarePeriodField.vue';
import CareTimeline from './CareTimeline.vue';

const props = defineProps<{ plot: Plot; initialPlantId?: string }>();
const repository = useGardenRepository();
const { t } = useI18n();
const period = shallowRef<CarePeriod>();
const plantId = shallowRef<string | null>(props.initialPlantId || null);
const cultureNames = shallowRef<Map<string, string>>();
const initialPlantIds = shallowRef<string[]>([]);
const knownPlants = shallowRef<Map<string, Plant>>(new Map());
const plantsLoaded = shallowRef(false);
const dialog = shallowRef<{ record?: CareRecord }>();
const plantError = shallowRef(false);
const { page, failed, reload, loadMore } = useCareRecords(
  repository,
  props.plot.id,
  plantId,
  period,
);

const plants = computed<Map<string, string> | undefined>(() => {
  if (!plantsLoaded.value || !cultureNames.value) return undefined;
  return buildPlantLabels(
    [...knownPlants.value.values()],
    cultureNames.value,
    t,
  );
});

const missingPlantIds = new Set<string>();
const inFlightPlantIds = new Set<string>();
let plantsRequestId = 0;
let initialSelectionRequestId = 0;
let active = true;

onScopeDispose(() => {
  active = false;
});

function mergeKnownPlants(loadedPlants: readonly Plant[]): void {
  if (!loadedPlants.length) return;
  const next = new Map(knownPlants.value);
  let changed = false;
  for (const plant of loadedPlants) {
    if (plant.plotId !== props.plot.id) continue;
    missingPlantIds.delete(plant.id);
    next.set(plant.id, plant);
    changed = true;
  }
  if (changed) {
    knownPlants.value = next;
  }
}

async function fetchPlotPlant(id: string): Promise<Plant | null> {
  if (knownPlants.value.has(id)) {
    return knownPlants.value.get(id) ?? null;
  }
  if (missingPlantIds.has(id)) {
    return null;
  }
  inFlightPlantIds.add(id);
  try {
    const plant = await repository.getPlant(id);
    if (!active) return null;
    if (plant && plant.plotId === props.plot.id) {
      mergeKnownPlants([plant]);
      return plant;
    }
    missingPlantIds.add(id);
    return null;
  } catch {
    return null;
  } finally {
    inFlightPlantIds.delete(id);
  }
}

async function resolveMissingPlantIds(ids: Iterable<string>): Promise<void> {
  const pending = [...new Set(ids)].filter(
    (id) =>
      !knownPlants.value.has(id) &&
      !missingPlantIds.has(id) &&
      !inFlightPlantIds.has(id),
  );
  if (!pending.length) return;
  await Promise.all(pending.map((id) => fetchPlotPlant(id)));
}

watch(
  () => props.initialPlantId,
  async (nextPlantId) => {
    const requestId = ++initialSelectionRequestId;
    const normalized = nextPlantId || null;
    if (normalized === null) {
      plantId.value = null;
      return;
    }
    if (!plantsLoaded.value || knownPlants.value.has(normalized)) {
      plantId.value = normalized;
      return;
    }
    if (missingPlantIds.has(normalized)) {
      plantId.value = null;
      return;
    }
    const resolved = await fetchPlotPlant(normalized);
    if (!active || requestId !== initialSelectionRequestId) return;
    plantId.value = resolved ? resolved.id : null;
  },
);

watch(
  [plantsLoaded, () => page.value?.records],
  ([loaded, records]) => {
    if (!loaded || !records?.length) return;
    const ids = records
      .map((record) => record.plantId)
      .filter((id): id is string => Boolean(id));
    void resolveMissingPlantIds(ids);
  },
  { immediate: true },
);

function isCurrentPlantsRequest(requestId: number): boolean {
  return active && requestId === plantsRequestId;
}

async function validateSelectedPlant(requestId: number): Promise<void> {
  const targetId = plantId.value;
  if (targetId === null || knownPlants.value.has(targetId)) return;
  const resolved = await fetchPlotPlant(targetId);
  if (!isCurrentPlantsRequest(requestId)) return;
  if (!resolved && plantId.value === targetId) {
    plantId.value = null;
  }
}

async function loadPlants(): Promise<void> {
  const requestId = ++plantsRequestId;
  plantError.value = false;
  try {
    const catalog = await loadInitialPlantCatalog(repository, props.plot.id);
    if (!isCurrentPlantsRequest(requestId)) return;
    cultureNames.value = catalog.cultureNames;
    initialPlantIds.value = catalog.initialPlants.map((plant) => plant.id);
    knownPlants.value = new Map(
      catalog.initialPlants.map((plant) => [plant.id, plant]),
    );
    missingPlantIds.clear();
    inFlightPlantIds.clear();

    await validateSelectedPlant(requestId);
    if (!isCurrentPlantsRequest(requestId)) return;
    plantsLoaded.value = true;
  } catch {
    if (!isCurrentPlantsRequest(requestId)) return;
    plantError.value = true;
  }
}

function retry() {
  if (plantError.value) void loadPlants();
  if (failed.value) reload();
}

function saved(record: CareRecord) {
  dialog.value = undefined;
  if (plantId.value && plantId.value !== record.plantId) plantId.value = null;
  if (period.value) {
    const day = record.performedDate;
    if (day < period.value.start || day > period.value.end)
      period.value = undefined;
  }
  reload();
}

onMounted(loadPlants);
</script>

<template>
  <v-card
    variant="outlined"
    class="history"
    tag="section"
    :aria-label="$t('pages.history.title')"
  >
    <v-card-text>
      <div v-if="plants" class="history-filters mb-5">
        <CarePlantSelect
          v-model="plantId"
          :plot-id="plot.id"
          :initial-plant-ids="initialPlantIds"
          :plants="plants"
          :empty-label="$t('pages.history.allPlants')"
          variant="outlined"
          density="comfortable"
          hide-details
          @plants-loaded="mergeKnownPlants"
        />
        <CarePeriodField v-model="period" />
      </div>
      <v-btn
        v-if="plants && page"
        block
        class="text-none mb-5"
        prepend-icon="mdi-plus"
        color="primary"
        min-height="44"
        @click="dialog = {}"
      >
        {{ $t('pages.history.add') }}
      </v-btn>
      <CareRecordDialog
        v-if="dialog && plants"
        :record="dialog.record"
        :default-plant-id="dialog.record ? undefined : plantId"
        :plot="plot"
        :initial-plant-ids="initialPlantIds"
        :plants="plants"
        @plants-loaded="mergeKnownPlants"
        @saved="saved"
        @close="dialog = undefined"
      />
      <template v-if="failed || plantError">
        <p role="alert">{{ $t('pages.history.loadError') }}</p>
        <v-btn variant="text" color="primary" @click="retry">{{
          $t('pages.tasks.retry')
        }}</v-btn>
      </template>
      <p v-else-if="!page || !plants" role="status">
        {{ $t('pages.history.loading') }}
      </p>
      <p v-else-if="!page.records.length">
        {{
          plantId || period
            ? $t('pages.history.noMatches')
            : $t('pages.history.empty')
        }}
      </p>
      <CareTimeline
        v-else
        :records="page.records"
        :plants="plants"
        :time-zone="plot.location.timezone"
        @edit="dialog = { record: $event }"
      />
      <v-infinite-scroll
        v-if="plants && page?.nextPageToken"
        :margin="120"
        class="history-pages"
        @load="loadMore"
      >
        <template #loading>
          <v-progress-circular
            indeterminate
            color="primary"
            :size="20"
            :aria-label="$t('pages.history.loading')"
          />
        </template>
        <template #error="{ props: retryProps }">
          <div>
            <p role="alert">{{ $t('pages.history.loadMoreError') }}</p>
            <v-btn
              v-bind="retryProps"
              color="primary"
              variant="text"
              min-height="44"
              >{{ $t('pages.tasks.retry') }}</v-btn
            >
          </div>
        </template>
      </v-infinite-scroll>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.history {
  border-color: rgb(var(--v-theme-teal-lighten-3));
}
.history-filters {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
}
.history-filters > * {
  min-inline-size: 0;
}
.history-pages {
  overflow: visible;
  overflow-anchor: none;
}
</style>
