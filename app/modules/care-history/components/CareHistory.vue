<script setup lang="ts">
import type { Plot } from '~/domain/garden';
import DetailDrawer from '~/shared/components/DetailDrawer.vue';
import CareHistoryCard from './CareHistoryCard.vue';

defineProps<{
  plot: Plot;
  open: boolean;
  initialPlantId?: string;
}>();

const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <DetailDrawer
    :open="open"
    :title="$t('pages.history.title')"
    :close-label="$t('pages.history.close')"
    @close="emit('close')"
  >
    <CareHistoryCard :plot="plot" :initial-plant-id="initialPlantId" />
  </DetailDrawer>
</template>
