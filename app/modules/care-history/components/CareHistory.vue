<script setup lang="ts">
import type { CarePeriod, Plot } from '~/domain/garden';
import PlotSelector from '~/shared/components/PlotSelector.vue';
import CareHistoryCard from './CareHistoryCard.vue';

const props = defineProps<{ plotId: string }>();
const emit = defineEmits<{ selectPlot: [id: string] }>();
const repository = useGardenRepository();
const period = shallowRef<CarePeriod>();
const plots = shallowRef<Plot[]>();
const failed = shallowRef(false);
const selected = computed(() =>
  plots.value?.find((plot) => plot.id === props.plotId),
);

async function loadPlots() {
  failed.value = false;
  try {
    plots.value = await repository.getPlots();
  } catch {
    failed.value = true;
  }
}
onMounted(loadPlots);
</script>

<template>
  <div v-if="failed">
    <p role="alert">{{ $t('pages.tasks.plotLoadError') }}</p>
    <v-btn color="primary" variant="text" @click="loadPlots">{{
      $t('pages.tasks.retry')
    }}</v-btn>
  </div>
  <p v-else-if="!plots" role="status">{{ $t('pages.tasks.loadingPlots') }}</p>
  <template v-else-if="selected">
    <PlotSelector
      :plots="plots"
      :selected="selected"
      @select="emit('selectPlot', $event)"
    />
    <CareHistoryCard
      :key="selected.id"
      v-model:period="period"
      :plot="selected"
    />
  </template>
  <p v-else role="alert">{{ $t('pages.plotDetails.notFound') }}</p>
</template>
