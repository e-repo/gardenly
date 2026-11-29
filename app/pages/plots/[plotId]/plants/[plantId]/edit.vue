<script setup lang="ts">
import { useRoute } from 'vue-router';
import PlantEditForm from '~/modules/plots/plant-edit/components/PlantEditForm.vue';

const route = useRoute();
const plotId = computed(() => String(route.params.plotId));
const plantId = computed(() => String(route.params.plantId));
</script>

<template>
  <div>
    <h1 class="text-h4 font-weight-medium text-blue-grey-darken-4 mb-5">
      {{ $t('pages.editPlant.title') }}
    </h1>
    <PlantEditForm :key="route.path" :plot-id="plotId" :plant-id="plantId" />
  </div>
</template>
