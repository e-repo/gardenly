<script setup lang="ts">
import CareHistory from '~/modules/care-history/components/CareHistory.vue';
import PlotDetails from '~/modules/plots/plot-details/components/PlotDetails.vue';

definePageMeta({
  path: '/plots/:plotId/:panel(history)?',
  key: (route) => String(route.params.plotId),
  scrollToTop: (to, from) =>
    to.name !== from.name || to.params.plotId !== from.params.plotId,
});

const route = useRoute();
const router = useRouter();
const historyOpen = computed(() => route.params.panel === 'history');
const initialPlantId = computed(() => {
  const value = Array.isArray(route.query.plantId)
    ? route.query.plantId[0]
    : route.query.plantId;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
});

function closeHistory() {
  const path = `/plots/${encodeURIComponent(String(route.params.plotId))}`;
  if (router.options.history.state.back === path) {
    router.back();
  } else {
    void router.replace(path);
  }
}
</script>

<template>
  <div>
    <PlotDetails v-slot="{ plot }">
      <CareHistory
        :key="plot.id"
        :plot="plot"
        :open="historyOpen"
        :initial-plant-id="initialPlantId"
        @close="closeHistory"
      />
    </PlotDetails>
  </div>
</template>
