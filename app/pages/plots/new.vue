<script setup lang="ts">
import PlotCreateForm from '~/modules/plots/plot-create/components/PlotCreateForm.vue';
</script>

<template>
  <div>
    <h1 class="text-h5 pb-5">
      {{ $t('pages.newPlot.title') }}
    </h1>
    <PlotCreateForm />
  </div>
</template>
