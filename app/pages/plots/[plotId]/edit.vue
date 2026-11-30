<script setup lang="ts">
import { useRoute } from 'vue-router';
import PlotEditForm from '~/modules/plots/plot-edit/components/PlotEditForm.vue';

const route = useRoute();
const plotId = computed(() => String(route.params.plotId));
</script>

<template>
  <div>
    <h1 class="text-h5 pb-5">
      {{ $t('pages.editPlot.title') }}
    </h1>
    <PlotEditForm :plot-id="plotId" />
  </div>
</template>
