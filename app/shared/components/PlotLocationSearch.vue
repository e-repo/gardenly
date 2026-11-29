<script setup lang="ts">
import {
  computed,
  nextTick,
  shallowRef,
  toRaw,
  useTemplateRef,
  watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import type { PlotLocation } from '~/domain/garden';
import { usePlotLocationSearch } from '~/shared/use-plot-location-search';

const selectedLocation = defineModel<PlotLocation | null>({ default: null });
const { label, errorMessage = '' } = defineProps<{
  label: string;
  errorMessage?: string;
  disabled?: boolean;
}>();

const { t } = useI18n();
const query = shallowRef(selectedLocation.value?.name ?? '');
const autocompleteRef = useTemplateRef<{
  focus: () => void;
  $el: HTMLElement;
}>('autocomplete');
const { results, isLoading, isEmpty, skipNextSearch } =
  usePlotLocationSearch(query);
let isSynchronizingQuery = false;

const noDataText = computed(() => {
  if (isLoading.value) {
    return t('pages.newPlot.locationLoading');
  }
  if (isEmpty.value) {
    return t('pages.newPlot.locationNoResults');
  }
  return t('pages.newPlot.locationMinCharacters');
});

function formatLocationDetails(location: {
  country: string;
  administrativePath: readonly { name: string }[];
}): string {
  const administrativeNames = location.administrativePath
    .map((area) => area.name)
    .reverse();

  return [...administrativeNames, location.country].join(', ');
}

function synchronizeQuery(value: string): void {
  isSynchronizingQuery = true;
  skipNextSearch(value);
  query.value = value;
  void nextTick(() => {
    isSynchronizingQuery = false;
  });
}

function handleSearchUpdate(value: string): void {
  if (isSynchronizingQuery) {
    query.value = value;
    return;
  }

  const location = selectedLocation.value;
  const input = autocompleteRef.value?.$el.querySelector('input');
  if (location && document.activeElement !== input) {
    if (query.value !== location.name || value !== location.name) {
      synchronizeQuery(location.name);
    }
    return;
  }

  query.value = value;
  if (location) {
    selectedLocation.value = null;
  }
}

function selectLocation(location: PlotLocation | null): void {
  selectedLocation.value = location ? structuredClone(toRaw(location)) : null;
  if (location) {
    synchronizeQuery(location.name);
  }
}

async function changeLocation(): Promise<void> {
  selectedLocation.value = null;
  synchronizeQuery('');
  await nextTick();
  autocompleteRef.value?.focus();
}

watch(selectedLocation, (location) => {
  if (location && query.value !== location.name) {
    synchronizeQuery(location.name);
  }
});
</script>

<template>
  <div class="plot-location-search">
    <v-autocomplete
      ref="autocomplete"
      :model-value="selectedLocation"
      :items="results"
      :search="query"
      item-title="name"
      item-value="geonameId"
      return-object
      :label="label"
      :loading="isLoading"
      :no-data-text="noDataText"
      :error-messages="errorMessage"
      :disabled="disabled"
      class="mb-2"
      @update:search="handleSearchUpdate"
      @update:model-value="selectLocation"
    >
      <template #append-inner>
        <v-progress-circular
          v-if="isLoading"
          color="primary"
          indeterminate
          size="24"
        />
        <v-btn
          v-else-if="query"
          type="button"
          icon="mdi-close"
          variant="text"
          color="blue-grey-darken-2"
          :aria-label="t('pages.newPlot.locationClear')"
          :disabled="disabled"
          :min-width="44"
          :min-height="44"
          @click.stop="changeLocation"
        />
      </template>

      <template #item="{ props: itemProps, item }">
        <v-list-item
          v-bind="itemProps"
          :key="item.raw.geonameId"
          :title="item.raw.name"
          :min-height="44"
          class="plot-location-search__item"
        >
          <v-list-item-subtitle class="plot-location-search__details">
            {{ formatLocationDetails(item.raw) }}
          </v-list-item-subtitle>
        </v-list-item>
      </template>
    </v-autocomplete>
  </div>
</template>

<style scoped>
.plot-location-search__item {
  min-height: 44px;
}

.plot-location-search__details {
  display: block;
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: anywhere;
  -webkit-line-clamp: unset;
}
</style>
