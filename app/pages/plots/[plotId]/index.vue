<script setup lang="ts">
import CareHistory from '~/modules/care-history/components/CareHistory.vue';
import PlantEditDrawer from '~/modules/plots/plant-edit/components/PlantEditDrawer.vue';
import PlotDetails from '~/modules/plots/plot-details/components/PlotDetails.vue';

definePageMeta({
  path: '/plots/:plotId/:panel(history|plants/[^/]+/edit)?',
  key: (route) => String(route.params.plotId),
  scrollToTop: (to, from) =>
    to.name !== from.name || to.params.plotId !== from.params.plotId,
});

const route = useRoute();
const router = useRouter();
const panel = computed(() =>
  typeof route.params.panel === 'string' ? route.params.panel : '',
);
const historyOpen = computed(() => panel.value === 'history');
const editPlantId = computed(() => {
  const prefix = 'plants/';
  const suffix = '/edit';
  if (panel.value.startsWith(prefix) && panel.value.endsWith(suffix)) {
    const id = panel.value.slice(prefix.length, -suffix.length);
    return id.length > 0 ? id : undefined;
  }
  return undefined;
});
const editOpen = computed(() => editPlantId.value !== undefined);
const initialPlantId = computed(() => {
  const value = Array.isArray(route.query.plantId)
    ? route.query.plantId[0]
    : route.query.plantId;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
});

function closePanel(): void {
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
        @close="closePanel"
      />
      <PlantEditDrawer
        :key="`edit-${plot.id}`"
        :plot-id="plot.id"
        :plant-id="editPlantId"
        :open="editOpen"
        @close="closePanel"
      />
    </PlotDetails>
  </div>
</template>
