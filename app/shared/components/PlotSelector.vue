<script setup lang="ts">
import type { VSlideGroup } from 'vuetify/components';
import type { Plot } from '~/domain/garden';

const props = defineProps<{ plots: Plot[]; selected: Plot }>();
const emit = defineEmits<{ select: [plotId: string] }>();
const group = useTemplateRef<InstanceType<typeof VSlideGroup>>('group');

function select(plotId: string): void {
  if (plotId !== props.selected.id) {
    emit('select', plotId);
  }
}
</script>

<template>
  <h2
    v-if="plots.length === 1"
    class="text-h6 text-wrap mb-3 plot-selector__name"
  >
    {{ selected.name }}
  </h2>
  <v-slide-group
    v-else
    ref="group"
    :model-value="selected.id"
    :aria-label="$t('pages.tasks.plotLabel')"
    show-arrows="desktop"
    mandatory
    role="group"
    class="plot-selector mb-3"
    @update:model-value="select"
  >
    <template #prev>
      <v-btn
        icon="$prev"
        variant="text"
        :aria-label="$t('pages.tasks.scrollPlotsBack')"
        :disabled="!group?.hasPrev"
      />
    </template>
    <template #next>
      <v-btn
        icon="$next"
        variant="text"
        :aria-label="$t('pages.tasks.scrollPlotsForward')"
        :disabled="!group?.hasNext"
      />
    </template>
    <v-slide-group-item
      v-for="plot in plots"
      :key="plot.id"
      v-slot="{ isSelected, select: selectItem }"
      :value="plot.id"
    >
      <v-btn
        :aria-pressed="isSelected"
        :variant="isSelected ? 'flat' : 'text'"
        :color="isSelected ? 'primary' : undefined"
        :min-height="44"
        height="auto"
        class="plot-selector__button text-none py-2"
        @click="selectItem(true)"
      >
        {{ plot.name }}
      </v-btn>
    </v-slide-group-item>
  </v-slide-group>
</template>

<style scoped>
.plot-selector {
  min-inline-size: 0;
}

.plot-selector :deep(.v-slide-group__content) {
  align-items: center;
  gap: 8px;
}

.plot-selector__button {
  max-inline-size: min(18rem, 75vw);
  border: thin solid rgb(var(--v-theme-teal-lighten-3));
  --v-activated-opacity: 0;
}

.plot-selector__button :deep(.v-btn__content) {
  min-inline-size: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}

.plot-selector__name {
  overflow-wrap: anywhere;
}
</style>
