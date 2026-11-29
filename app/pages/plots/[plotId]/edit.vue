<script setup lang="ts">
import { useRoute } from 'vue-router';
import PlotEditForm from '~/modules/plots/plot-edit/components/PlotEditForm.vue';

const route = useRoute();
const plotId = computed(() => String(route.params.plotId));
</script>

<template>
  <div>
    <h1 class="text-h4 font-weight-medium text-blue-grey-darken-4 mb-5">
      {{ $t('pages.editPlot.title') }}
    </h1>
    <PlotEditForm :plot-id="plotId" />
  </div>
</template>
