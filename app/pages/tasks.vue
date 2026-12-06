<script setup lang="ts">
import MonthlyTasks from '~/modules/tasks/components/MonthlyTasks.vue';

const route = useRoute();
const router = useRouter();
const requestedPlotId = computed(() =>
  typeof route.query.plotId === 'string' ? route.query.plotId : undefined,
);

function selectPlot(plotId: string): void {
  if (requestedPlotId.value !== plotId) {
    void router.replace({ query: { ...route.query, plotId } });
  }
}
</script>

<template>
  <div>
    <h1 class="text-h5 pb-5">
      {{ $t('pages.tasks.title') }}
    </h1>
    <MonthlyTasks
      :requested-plot-id="requestedPlotId"
      @select-plot="selectPlot"
    />
  </div>
</template>
