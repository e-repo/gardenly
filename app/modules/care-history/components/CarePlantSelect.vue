<script setup lang="ts">
const props = defineProps<{
  plants: Map<string, string>;
  emptyLabel: string;
  originalPlantId?: string;
}>();
const plantId = defineModel<string | null>({ required: true });
const { t } = useI18n();
const items = computed(() => {
  const options = Array.from(props.plants, ([value, title]) => ({
    value,
    title,
  }));
  if (props.originalPlantId && !props.plants.has(props.originalPlantId)) {
    options.push({
      value: props.originalPlantId,
      title: t('pages.history.unavailable'),
    });
  }
  return [{ value: null, title: props.emptyLabel }, ...options];
});
</script>

<template>
  <v-select
    v-model="plantId"
    :items="items"
    :label="$t('pages.history.plant')"
    class="care-plant-select"
    :menu-props="{ contentClass: 'care-plant-menu' }"
  />
</template>

<style scoped>
.care-plant-select :deep(.v-select__selection-text),
:global(.care-plant-menu .v-list-item-title) {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
