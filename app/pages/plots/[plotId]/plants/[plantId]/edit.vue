<script setup lang="ts">
import { useRoute } from 'vue-router';
import PlantEditForm from '~/modules/plots/plant-edit/components/PlantEditForm.vue';

const route = useRoute();
const plotId = computed(() => String(route.params.plotId));
const plantId = computed(() => String(route.params.plantId));
</script>

<template>
  <PlantEditForm :key="route.path" :plot-id="plotId" :plant-id="plantId" />
</template>
