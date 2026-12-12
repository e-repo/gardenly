<script setup lang="ts">
import { localCalendarDate } from '~/domain/calendar';
import type { CareEvent, CarePeriod, Plot } from '~/domain/garden';
import { loadPlantOptions } from '../plant-options';
import { useCareEvents } from '../use-care-events';
import CareEventDialog from './CareEventDialog.vue';
import CarePeriodField from './CarePeriodField.vue';
import CareTimeline from './CareTimeline.vue';

const props = defineProps<{ plot: Plot }>();
const repository = useGardenRepository();
const { t } = useI18n();
const period = defineModel<CarePeriod>('period');
const plantId = shallowRef<string | null>(null);
const plants = shallowRef<Map<string, string>>();
const dialog = shallowRef<{ event?: CareEvent }>();
const plantError = shallowRef(false);
const options = computed(() => [
  { title: t('pages.history.allPlants'), value: null },
  ...Array.from(plants.value ?? [], ([value, title]) => ({ value, title })),
]);
const { page, failed, reload, loadMore } = useCareEvents(
  repository,
  props.plot.id,
  plantId,
  period,
);
async function loadPlants() {
  plantError.value = false;
  try {
    plants.value = await loadPlantOptions(repository, props.plot.id);
  } catch {
    plantError.value = true;
  }
}
function retry() {
  if (plantError.value) void loadPlants();
  if (failed.value) reload();
}
function saved(event: CareEvent) {
  dialog.value = undefined;
  if (plantId.value && plantId.value !== event.plantId) plantId.value = null;
  if (period.value) {
    const day = localCalendarDate(
      new Date(event.performedAt),
      props.plot.location.timezone,
    );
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
        <v-select
          v-model="plantId"
          :items="options"
          :label="$t('pages.history.plant')"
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
      <CareEventDialog
        v-if="dialog && plants"
        :event="dialog.event"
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
      <p v-else-if="!page.events.length">
        {{
          plantId || period
            ? $t('pages.history.noMatches')
            : $t('pages.history.empty')
        }}
      </p>
      <CareTimeline
        v-else
        :events="page.events"
        :plants="plants"
        :time-zone="plot.location.timezone"
        @edit="dialog = { event: $event }"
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
