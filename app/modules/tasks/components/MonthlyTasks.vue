<script setup lang="ts">
import type { Plot, WeatherForecast } from '~/domain/garden';
import { formatPlotLocation } from '~/shared/plot-location';
import { formatTemperature, weatherIcon } from '~/shared/weather';
import MonthlyPlan from './MonthlyPlan.vue';
import PlotSelector from '~/shared/components/PlotSelector.vue';

const props = defineProps<{ requestedPlotId?: string }>();
const emit = defineEmits<{ selectPlot: [plotId: string] }>();

const repository = useGardenRepository();
const plots = shallowRef<Plot[]>([]);
const loadingPlots = shallowRef(true);
const plotsLoadFailed = shallowRef(false);
const weather = shallowRef<WeatherForecast | null>();
const selectedPlot = computed(
  () =>
    plots.value.find(({ id }) => id === props.requestedPlotId) ??
    plots.value[0],
);

async function loadPlots(): Promise<void> {
  loadingPlots.value = true;
  plotsLoadFailed.value = false;

  try {
    plots.value = await repository.getPlots();
  } catch {
    plotsLoadFailed.value = true;
  } finally {
    loadingPlots.value = false;
  }
}

onMounted(loadPlots);

watch([selectedPlot, () => props.requestedPlotId], ([plot, requestedId]) => {
  if (plot && plot.id !== requestedId) {
    emit('selectPlot', plot.id);
  }
});

watch(
  () => selectedPlot.value?.id,
  async (plotId, _previous, onCleanup) => {
    weather.value = undefined;
    if (!plotId) {
      return;
    }

    const request = new AbortController();
    onCleanup(() => {
      request.abort();
    });
    const result = await repository.getCurrentWeather(plotId).catch(() => null);
    if (!request.signal.aborted) {
      weather.value = result;
    }
  },
);
</script>

<template>
  <div v-if="loadingPlots" class="d-flex align-center ga-3" role="status">
    <v-progress-circular indeterminate color="primary" :size="24" />
    {{ $t('pages.tasks.loadingPlots') }}
  </div>
  <div v-else-if="plotsLoadFailed">
    <p role="alert">{{ $t('pages.tasks.plotLoadError') }}</p>
    <v-btn variant="text" color="primary" :height="44" @click="loadPlots">
      {{ $t('pages.tasks.retry') }}
    </v-btn>
  </div>
  <div v-else-if="selectedPlot">
    <PlotSelector
      :plots="plots"
      :selected="selectedPlot"
      @select="emit('selectPlot', $event)"
    />

    <div class="d-flex flex-column ga-2 mb-3">
      <p class="d-flex align-start ga-2">
        <v-icon icon="mdi-map-marker-outline" color="primary" />
        <span class="tasks-location">{{
          formatPlotLocation(selectedPlot.location)
        }}</span>
      </p>
      <p class="d-flex align-center ga-2" role="status">
        <template v-if="weather">
          <v-icon :icon="weatherIcon(weather.condition)" color="primary" />
          <span>{{ formatTemperature(weather.temperature) }}</span>
        </template>
        <template v-else-if="weather === undefined">
          <v-icon icon="mdi-weather-cloudy" color="blue-grey" />
          <span>{{ $t('pages.tasks.loadingWeather') }}</span>
        </template>
        <template v-else>
          <v-icon icon="mdi-weather-cloudy-off-outline" color="blue-grey" />
          <span>{{ $t('pages.garden.weatherUnavailable') }}</span>
        </template>
      </p>
    </div>

    <MonthlyPlan :plot="selectedPlot" />
  </div>
  <div v-else>
    <p class="mb-3">{{ $t('pages.tasks.noPlots') }}</p>
    <v-btn to="/garden" variant="outlined" color="primary" :height="44">
      {{ $t('navigation.garden') }}
    </v-btn>
  </div>
</template>

<style scoped>
.tasks-location {
  overflow-wrap: anywhere;
}
</style>
