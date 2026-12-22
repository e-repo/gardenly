<script setup lang="ts">
import type { Plant } from '~/domain/garden';
import { PLANT_SEARCH_MIN_LENGTH, usePlantSearch } from '../use-plant-search';

interface PlantSelectItem {
  value: string | null;
  title: string;
}

const props = defineProps<{
  plotId: string;
  plants: ReadonlyMap<string, string>;
  initialPlantIds?: readonly string[];
  emptyLabel: string;
  originalPlantId?: string;
}>();
const emit = defineEmits<{ plantsLoaded: [plants: readonly Plant[]] }>();
const plantId = defineModel<string | null>({ required: true });
const { t } = useI18n();

const autocompleteRef = useTemplateRef<{ isFocused?: boolean }>('autocomplete');
const isTyping = shallowRef(false);
const searchQuery = shallowRef('');
let isSynchronizingSearch = false;
let ignoreNextEmptyClear = false;

function labelForPlant(id: string): string {
  const known = props.plants.get(id);
  if (known) return known;
  if (id === props.originalPlantId) {
    return t('pages.history.unavailable');
  }
  return id;
}

const selectedTitle = computed(() =>
  plantId.value === null ? props.emptyLabel : labelForPlant(plantId.value),
);

const searchText = shallowRef(selectedTitle.value);

const { results, isLoading, isPending } = usePlantSearch({
  plotId: () => props.plotId,
  query: searchQuery,
  onResults: (loaded) => {
    emit('plantsLoaded', loaded);
  },
});

const normalizedInput = computed(() => searchQuery.value.trim());
const isSearchMode = computed(
  () =>
    isTyping.value && normalizedInput.value.length >= PLANT_SEARCH_MIN_LENGTH,
);
const showMinCharactersHint = computed(
  () =>
    isTyping.value &&
    normalizedInput.value.length > 0 &&
    normalizedInput.value.length < PLANT_SEARCH_MIN_LENGTH,
);

const defaultItems = computed<PlantSelectItem[]>(() => {
  const baseIds = props.initialPlantIds ?? [...props.plants.keys()];
  const seen = new Set<string>();
  const options: PlantSelectItem[] = [];

  for (const id of baseIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    options.push({ value: id, title: labelForPlant(id) });
  }

  if (plantId.value !== null && !seen.has(plantId.value)) {
    seen.add(plantId.value);
    options.push({ value: plantId.value, title: labelForPlant(plantId.value) });
  }

  if (props.originalPlantId && !seen.has(props.originalPlantId)) {
    seen.add(props.originalPlantId);
    options.push({
      value: props.originalPlantId,
      title: labelForPlant(props.originalPlantId),
    });
  }

  return [{ value: null, title: props.emptyLabel }, ...options];
});

const items = computed<PlantSelectItem[]>(() => {
  if (!isSearchMode.value) {
    return defaultItems.value;
  }

  return results.value.map((plant) => ({
    value: plant.id,
    title:
      props.plants.get(plant.id) ??
      plant.customName ??
      plant.variety ??
      plant.id,
  }));
});

const noDataText = computed(() => {
  if (isLoading.value || isPending.value) {
    return t('pages.history.plantLoading');
  }
  return t('pages.history.plantNoResults');
});

function synchronizeSearch(value: string): void {
  isSynchronizingSearch = true;
  searchText.value = value;
  void nextTick(() => {
    isSynchronizingSearch = false;
  });
}

function resetTypingToSelected(): void {
  isTyping.value = false;
  searchQuery.value = '';
  synchronizeSearch(selectedTitle.value);
}

function handleSearchUpdate(value: string | null): void {
  if (isSynchronizingSearch) {
    return;
  }

  const nextValue = value ?? '';

  const focused = Boolean(autocompleteRef.value?.isFocused);
  if (!focused && nextValue === '') {
    resetTypingToSelected();
    return;
  }

  if (!isTyping.value && nextValue === selectedTitle.value) {
    searchText.value = nextValue;
    return;
  }

  if (nextValue === '') {
    ignoreNextEmptyClear = true;
    queueMicrotask(() => {
      ignoreNextEmptyClear = false;
    });
  }

  isTyping.value = true;
  searchText.value = nextValue;
  searchQuery.value = nextValue;
}

function handleClear(): void {
  ignoreNextEmptyClear = false;
  plantId.value = null;
  isTyping.value = true;
  searchText.value = '';
  searchQuery.value = '';
}

function handleModelUpdate(value: string | null): void {
  if (value === null && ignoreNextEmptyClear) {
    ignoreNextEmptyClear = false;
    return;
  }
  ignoreNextEmptyClear = false;
  plantId.value = value;
  resetTypingToSelected();
}

watch(
  () => autocompleteRef.value?.isFocused,
  (focused) => {
    if (focused === false) {
      resetTypingToSelected();
    }
  },
  { flush: 'post' },
);

watch(selectedTitle, (title) => {
  if (!isTyping.value && searchText.value !== title) {
    synchronizeSearch(title);
  }
});

watch(
  () => props.plotId,
  () => {
    resetTypingToSelected();
  },
);
</script>

<template>
  <v-autocomplete
    ref="autocomplete"
    :model-value="plantId"
    :items="items"
    :search="searchText"
    item-title="title"
    item-value="value"
    no-filter
    :clearable="Boolean(searchText)"
    open-on-clear
    :loading="isLoading"
    :no-data-text="noDataText"
    :label="$t('pages.history.plant')"
    class="care-plant-select"
    :menu-props="{
      contentClass: 'care-plant-menu',
      maxWidth: 'calc(100vw - 32px)',
    }"
    @click:clear="handleClear"
    @update:search="handleSearchUpdate"
    @update:model-value="handleModelUpdate"
  >
    <template #prepend-item>
      <template v-if="showMinCharactersHint">
        <div
          class="care-plant-select__hint text-body-2 text-medium-emphasis px-4 py-2"
        >
          {{ t('pages.history.plantMinCharacters') }}
        </div>
        <v-divider />
      </template>
    </template>

    <template #item="{ props: itemProps, item }">
      <v-list-item
        v-bind="itemProps"
        :key="item.value ?? '__empty__'"
        role="option"
        :min-height="44"
        class="care-plant-select__item"
      />
    </template>
  </v-autocomplete>
</template>

<style scoped>
.care-plant-select :deep(.v-autocomplete__selection) {
  height: auto;
}

.care-plant-select :deep(.v-autocomplete__selection-text),
:global(.care-plant-menu .v-list-item-title),
:global(.care-plant-select__hint) {
  white-space: normal;
  overflow-wrap: anywhere;
}

:global(.care-plant-menu .care-plant-select__item) {
  min-height: 44px;
}
</style>
