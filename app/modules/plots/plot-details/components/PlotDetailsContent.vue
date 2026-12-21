<script setup lang="ts">
import type { CultureCategory, Culture, Plant } from '~/domain/garden';
import PlantListItem from '~/modules/plots/plot-details/components/PlantListItem.vue';
import { usePlotCategoriesAccordionStore } from '~/modules/plots/plot-details/opened-category-store';
import { usePlotDetailsStore } from '~/modules/plots/plot-details/store';
import { categoryIcon, cultureCategoryOrder } from '~/modules/plots/plants';
import DetailHeader from '~/shared/components/DetailHeader.vue';
import { formatTemperature, weatherIcon } from '~/shared/weather';
import { formatPlotLocation } from '~/shared/plot-location';

const AUTO_PAGE_LIMIT = 3;

const store = usePlotDetailsStore();
const openedCategoryStore = usePlotCategoriesAccordionStore();

const orderedSummaries = computed(() =>
  cultureCategoryOrder.flatMap((category) => {
    const summary = store.categorySummaries.find(
      (candidate) => candidate.category === category,
    );
    return summary ? [summary] : [];
  }),
);

const storedCategory = computed<CultureCategory | null>(() => {
  const plotId = store.plot?.id;
  return plotId ? openedCategoryStore.getOpenedCategory(plotId) : null;
});

const openedCategory = computed<CultureCategory | null>(() => {
  const category = storedCategory.value;
  if (!category) {
    return null;
  }
  return orderedSummaries.value.some((summary) => summary.category === category)
    ? category
    : null;
});

const autoLoadedPages = ref<Partial<Record<CultureCategory, number>>>({});

function onPanelChange(value: unknown): void {
  const plotId = store.plot?.id;
  if (!plotId) {
    return;
  }
  const next =
    typeof value === 'string' &&
    (cultureCategoryOrder as readonly string[]).includes(value)
      ? (value as CultureCategory)
      : null;
  const target = next ?? openedCategory.value;
  openedCategoryStore.setOpenedCategory(plotId, next);

  if (target) {
    void nextTick(() => {
      document
        .getElementById(`section-${target}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  if (next) {
    autoLoadedPages.value = { ...autoLoadedPages.value, [next]: 0 };
    void store.loadCategory(next);
  }
}

watch(
  () => {
    const plotId = store.plot?.id ?? null;
    const category = storedCategory.value;
    if (!plotId || store.isLoading || !category) {
      return {
        plotId,
        category: null,
        hasSummary: false,
        hasState: false,
      };
    }
    const hasSummary = orderedSummaries.value.some(
      (summary) => summary.category === category,
    );
    const hasState = store.categoryPlants[category] !== undefined;
    return { plotId, category, hasSummary, hasState };
  },
  ({ plotId, category, hasSummary, hasState }) => {
    if (!plotId || !category) {
      return;
    }
    if (!hasSummary) {
      openedCategoryStore.setOpenedCategory(plotId, null);
      return;
    }
    if (!hasState) {
      autoLoadedPages.value = { ...autoLoadedPages.value, [category]: 0 };
      void store.loadCategory(category);
    }
  },
  { immediate: true },
);

function sectionState(category: CultureCategory) {
  return store.categoryPlants[category];
}

function plantsWithCulture(
  category: CultureCategory,
): { plant: Plant; culture: Culture }[] {
  return (store.categoryPlants[category]?.plants ?? []).flatMap((plant) => {
    const culture = store.cultureById[plant.cultureId];
    return culture ? [{ plant, culture }] : [];
  });
}

function isAutoMode(category: CultureCategory): boolean {
  return (autoLoadedPages.value[category] ?? 0) < AUTO_PAGE_LIMIT;
}

async function onLoadMore(
  category: CultureCategory,
  options: { done: (status: 'ok' | 'empty' | 'loading' | 'error') => void },
): Promise<void> {
  const state = store.categoryPlants[category];

  if (!state?.nextPageToken) {
    options.done('empty');
    return;
  }

  await store.loadMorePlants(category);

  autoLoadedPages.value = {
    ...autoLoadedPages.value,
    [category]: (autoLoadedPages.value[category] ?? 0) + 1,
  };

  const updated = store.categoryPlants[category];
  if (updated?.hasLoadError) {
    options.done('error');
    return;
  }
  options.done(updated?.nextPageToken ? 'ok' : 'empty');
}
</script>

<template>
  <div v-if="store.plot">
    <DetailHeader
      :title="store.plot.name"
      :subtitle="formatPlotLocation(store.plot.location)"
      subtitle-icon="mdi-map-marker-outline"
    >
      <template #leading>
        <v-btn
          icon="mdi-arrow-left"
          to="/garden"
          variant="text"
          color="blue-grey-darken-2"
          :min-width="44"
          :min-height="44"
          :aria-label="$t('pages.plotDetails.back')"
        />
      </template>
      <template #trailing>
        <v-btn
          icon="mdi-history"
          :to="`/plots/${encodeURIComponent(store.plot.id)}/history`"
          variant="text"
          color="blue-grey-darken-2"
          :min-width="44"
          :min-height="44"
          :aria-label="$t('pages.history.title')"
          aria-haspopup="dialog"
        />
        <v-btn
          icon="mdi-pencil-outline"
          :to="`/plots/${store.plot.id}/edit`"
          variant="text"
          color="blue-grey-darken-2"
          :min-width="44"
          :min-height="44"
          :aria-label="$t('pages.editPlot.title')"
        />
      </template>
    </DetailHeader>

    <div class="d-flex align-center ga-2 mb-4 text-blue-grey-darken-4">
      <template v-if="store.weather">
        <v-icon :icon="weatherIcon(store.weather.condition)" color="primary" />
        <span>{{ formatTemperature(store.weather.temperature) }}</span>
      </template>
      <template v-else>
        <v-icon icon="mdi-weather-cloudy-off-outline" color="blue-grey" />
        <span>{{ $t('pages.garden.weatherUnavailable') }}</span>
      </template>
    </div>

    <p v-if="orderedSummaries.length === 0" class="text-body-1 text-blue-grey">
      {{ $t('pages.plotDetails.emptyPlants') }}
    </p>
    <v-expansion-panels
      v-else
      class="plot-categories"
      variant="accordion"
      :model-value="openedCategory"
      @update:model-value="onPanelChange"
    >
      <v-expansion-panel
        v-for="summary in orderedSummaries"
        :key="summary.category"
        :value="summary.category"
      >
        <v-expansion-panel-title :id="`section-${summary.category}`">
          <div class="d-flex align-center ga-2">
            <v-icon :icon="categoryIcon(summary.category)" color="primary" />
            <span class="text-blue-grey-darken-4">
              {{ $t(`pages.plotDetails.categories.${summary.category}`) }}
            </span>
            <span class="text-blue-grey">· {{ summary.count }}</span>
          </div>
        </v-expansion-panel-title>

        <v-expansion-panel-text>
          <v-alert
            v-if="sectionState(summary.category)?.hasLoadError"
            type="error"
            variant="tonal"
            density="compact"
          >
            {{ $t('pages.plotDetails.sectionLoadError') }}
          </v-alert>

          <div
            v-else-if="!sectionState(summary.category)?.loaded"
            class="d-flex justify-center py-3"
          >
            <v-progress-circular color="primary" indeterminate size="24" />
          </div>

          <v-infinite-scroll
            v-else
            :mode="isAutoMode(summary.category) ? 'intersect' : 'manual'"
            :load-more-text="$t('pages.plotDetails.showMore')"
            color="primary"
            @load="(options) => onLoadMore(summary.category, options)"
          >
            <PlantListItem
              v-for="item in plantsWithCulture(summary.category)"
              :key="item.plant.id"
              :plant="item.plant"
              :culture="item.culture"
            />
            <template #empty />
          </v-infinite-scroll>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>

    <v-btn
      block
      color="primary"
      :to="`/plots/${store.plot.id}/plants/new`"
      prepend-icon="mdi-plus"
      class="mt-4"
    >
      {{ $t('pages.plotDetails.addPlant') }}
    </v-btn>
  </div>
</template>

<style scoped>
.plot-categories :deep(.v-expansion-panel) {
  border-color: rgb(var(--v-theme-teal-lighten-3));
}
</style>
