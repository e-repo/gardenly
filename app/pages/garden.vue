<script setup lang="ts">
import GardenOverview from '~/modules/plots/garden/components/GardenOverview.vue';
</script>

<template>
  <div>
    <h1 class="text-h5 pb-5">
      {{ $t('pages.garden.title') }}
    </h1>
    <GardenOverview />
  </div>
</template>
