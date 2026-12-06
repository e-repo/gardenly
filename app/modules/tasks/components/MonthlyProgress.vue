<script setup lang="ts">
import type { MonthlyPlanProgress } from '~/domain/garden';

const props = defineProps<MonthlyPlanProgress>();
const { locale } = useI18n();
const percentage = computed(() => {
  const fraction = Math.floor((props.completed * 1000) / props.total) / 1000;
  return new Intl.NumberFormat(locale.value, {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(fraction);
});
const chunkGap = computed(() => Math.min(4, 100 / props.total));
</script>

<template>
  <div class="d-flex align-center ga-2 mb-3 text-blue-grey-darken-4">
    <v-progress-linear
      class="flex-grow-1"
      color="blue-grey-darken-4"
      height="8"
      :model-value="completed"
      :max="total"
      :chunk-count="total"
      :chunk-gap="chunkGap"
      :aria-label="$t('pages.tasks.progress.label')"
      :aria-valuetext="
        $t('pages.tasks.progress.completed', { completed, total })
      "
    />
    <span class="text-body-2 text-no-wrap">{{ percentage }}</span>
  </div>
</template>
