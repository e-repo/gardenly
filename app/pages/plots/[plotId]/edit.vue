<script setup lang="ts">
import { useRoute } from 'vue-router';
import PlotEditForm from '~/modules/plots/plot-edit/components/PlotEditForm.vue';

const route = useRoute();
const plotId = computed(() => String(route.params.plotId));
</script>

<template>
  <PlotEditForm :plot-id="plotId" />
</template>
