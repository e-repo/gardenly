<script setup lang="ts">
import DetailDrawer from '~/shared/components/DetailDrawer.vue';
import PlantEditForm from './PlantEditForm.vue';

const props = defineProps<{
  plotId: string;
  plantId?: string;
  open: boolean;
}>();

const emit = defineEmits<{ close: [] }>();
const isBlocked = shallowRef(false);

watch(
  () => [props.open, props.plantId] as const,
  ([isOpen]) => {
    if (!isOpen) {
      isBlocked.value = false;
    }
  },
);
</script>

<template>
  <DetailDrawer
    :open="open"
    :title="$t('pages.editPlant.title')"
    :close-label="$t('pages.editPlant.close')"
    :persistent="isBlocked"
    @close="emit('close')"
  >
    <PlantEditForm
      v-if="plantId"
      :key="plantId"
      :plot-id="plotId"
      :plant-id="plantId"
      @close="emit('close')"
      @update:blocked="isBlocked = $event"
    />
  </DetailDrawer>
</template>
