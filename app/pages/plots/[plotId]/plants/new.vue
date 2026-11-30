<script setup lang="ts">
import { useRoute } from 'vue-router';
import PlantCreateForm from '~/modules/plots/plant-create/components/PlantCreateForm.vue';

const route = useRoute();
const plotId = computed(() => String(route.params.plotId));
</script>

<template>
  <div>
    <h1 class="text-h5 pb-5">
      {{ $t('pages.newPlant.title') }}
    </h1>
    <PlantCreateForm :plot-id="plotId" />
  </div>
</template>
