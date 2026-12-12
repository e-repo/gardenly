<script setup lang="ts">
import { useRoute } from 'vue-router';
import type { Plot } from '~/domain/garden';
import PlotDetailsContent from '~/modules/plots/plot-details/components/PlotDetailsContent.vue';
import PlotDetailsLoadError from '~/modules/plots/plot-details/components/PlotDetailsLoadError.vue';
import PlotDetailsLoading from '~/modules/plots/plot-details/components/PlotDetailsLoading.vue';
import PlotNotFound from '~/modules/plots/plot-details/components/PlotNotFound.vue';
import { usePlotDetailsStore } from '~/modules/plots/plot-details/store';

defineSlots<{ default?: (props: { plot: Plot }) => unknown }>();

const route = useRoute();
const store = usePlotDetailsStore();

onMounted(() => {
  void store.loadPlotDetails(String(route.params.plotId));
});
</script>

<template>
  <PlotDetailsLoading v-if="store.isLoading" />
  <PlotDetailsLoadError v-else-if="store.hasLoadError" />
  <PlotNotFound v-else-if="store.isNotFound" />
  <template v-else-if="store.plot && store.plot.id === route.params.plotId">
    <PlotDetailsContent />
    <slot :plot="store.plot" />
  </template>
</template>
