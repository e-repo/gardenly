<script setup lang="ts">
import type { CareRecord, CarePeriod, Plot } from '~/domain/garden';
import { loadPlantOptions } from '../plant-options';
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
const plants = shallowRef<Map<string, string>>();
const dialog = shallowRef<{ record?: CareRecord }>();
const plantError = shallowRef(false);
const { page, failed, reload, loadMore } = useCareRecords(
  repository,
  props.plot.id,
  plantId,
  period,
);
let plantsRequestId = 0;
let active = true;
onScopeDispose(() => {
  active = false;
});
watch(
  () => props.initialPlantId,
  (nextPlantId) => {
    const normalized = nextPlantId || null;
    plantId.value =
      normalized !== null && plants.value && !plants.value.has(normalized)
        ? null
        : normalized;
  },
);
async function loadPlants() {
  const requestId = ++plantsRequestId;
  plantError.value = false;
  try {
    const loaded = await loadPlantOptions(repository, props.plot.id, t);
    if (!active || requestId !== plantsRequestId) return;
    plants.value = loaded;
    if (plantId.value !== null && !loaded.has(plantId.value)) {
      plantId.value = null;
    }
  } catch {
    if (!active || requestId !== plantsRequestId) return;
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
          :plants="plants"
          :empty-label="$t('pages.history.allPlants')"
          variant="outlined"
          density="comfortable"
          hide-details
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
        :plants="plants"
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
