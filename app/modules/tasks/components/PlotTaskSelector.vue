<script setup lang="ts">
import type { Plot } from '~/domain/garden';

const props = defineProps<{ plots: Plot[]; selected: Plot }>();
const emit = defineEmits<{ select: [plotId: string] }>();

const availableWidth = useTemplateRef<HTMLElement>('availableWidth');
const buttonGroup = useTemplateRef<HTMLElement>('buttonGroup');
const buttonsFit = shallowRef(false);
const hasButtonGroup = computed(() => props.plots.length <= 3);
const showButtons = computed(() => hasButtonGroup.value && buttonsFit.value);

watch(
  [availableWidth, buttonGroup],
  ([container, group], _previous, onCleanup) => {
    if (!container || !group) {
      buttonsFit.value = false;
      return;
    }

    function measure(): void {
      if (container && group) {
        buttonsFit.value =
          group.getBoundingClientRect().width <= container.clientWidth;
      }
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(group);
    onCleanup(() => {
      observer.disconnect();
    });
  },
  { flush: 'post' },
);

function select(plotId: string | null | undefined): void {
  if (plotId && plotId !== props.selected.id) {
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
  <div v-else ref="availableWidth" class="plot-selector mb-3">
    <div
      v-if="hasButtonGroup"
      ref="buttonGroup"
      class="plot-selector__buttons"
      :class="{ 'plot-selector__buttons--measuring': !showButtons }"
      :inert="!showButtons"
    >
      <v-btn-toggle
        :model-value="selected.id"
        :aria-label="$t('pages.tasks.plotLabel')"
        color="primary"
        base-color="primary"
        variant="flat"
        mandatory
        divided
        role="group"
        class="plot-selector__toggle"
        @update:model-value="select"
      >
        <v-btn
          v-for="plot in plots"
          :key="plot.id"
          :value="plot.id"
          :aria-pressed="plot.id === selected.id"
          :height="44"
          class="text-none"
        >
          <template #prepend>
            <v-icon
              icon="mdi-check"
              size="small"
              :class="{
                'plot-selector__check--hidden': plot.id !== selected.id,
              }"
            />
          </template>
          {{ plot.name }}
        </v-btn>
      </v-btn-toggle>
    </div>
    <v-select
      v-if="!showButtons"
      :model-value="selected.id"
      :items="plots"
      :label="$t('pages.tasks.plotLabel')"
      class="plot-selector__select"
      item-value="id"
      item-title="name"
      variant="outlined"
      density="comfortable"
      hide-details
      @update:model-value="select"
    >
      <template #selection="{ item }">
        <span class="plot-selector__name">{{ item.title }}</span>
      </template>
      <template #item="{ item, props: itemProps }">
        <v-list-item v-bind="itemProps">
          <template #title>
            <span class="plot-selector__option">{{ item.title }}</span>
          </template>
        </v-list-item>
      </template>
    </v-select>
  </div>
</template>

<style scoped>
.plot-selector {
  position: relative;
}

.plot-selector__buttons {
  inline-size: max-content;
}

.plot-selector__buttons--measuring {
  position: absolute;
  inset-block-start: 0;
  inset-inline-end: 100%;
  visibility: hidden;
}

.plot-selector__toggle {
  min-block-size: 44px;
  border: thin solid rgb(var(--v-theme-teal-lighten-3));
}

.plot-selector__toggle :deep(.v-btn) {
  --v-activated-opacity: 0;
}

.plot-selector__check--hidden {
  visibility: hidden;
}

.plot-selector__name {
  overflow-wrap: anywhere;
}

.plot-selector__option {
  display: block;
  white-space: normal;
  overflow-wrap: anywhere;
}

.plot-selector__select :deep(.v-select__selection) {
  min-inline-size: 0;
  white-space: normal;
}
</style>
