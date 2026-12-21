<script setup lang="ts">
import { useDisplay } from 'vuetify';
import { Touch as vTouch } from 'vuetify/directives';
import type { Plot } from '~/domain/garden';
import CareHistoryCard from './CareHistoryCard.vue';

const props = defineProps<{
  plot: Plot;
  open: boolean;
  initialPlantId?: string;
}>();
const emit = defineEmits<{ close: [] }>();
const { width } = useDisplay();
const drawerWidth = computed(() =>
  Math.min(720, Math.round(width.value * 0.95)),
);
const heading = useId();
const title = useTemplateRef<HTMLHeadingElement>('title');
const swipe = {
  right({ offsetX }: { offsetX: number }) {
    if (offsetX >= 60) emit('close');
  },
};
let previousFocus: HTMLElement | null = null;

watch(
  () => props.open,
  async (open) => {
    if (open) {
      previousFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      await nextTick();
      title.value?.focus({ preventScroll: true });
    } else {
      previousFocus?.focus({ preventScroll: true });
    }
  },
  { immediate: true },
);

function onEscape(event: KeyboardEvent) {
  if (!event.defaultPrevented) emit('close');
}
</script>

<template>
  <div class="history-overlay">
    <v-navigation-drawer
      :model-value="open"
      :width="drawerWidth"
      :order="-1"
      location="right"
      temporary
      touchless
      disable-route-watcher
      retain-focus
      tag="aside"
      role="dialog"
      :aria-modal="open"
      :aria-hidden="!open"
      :aria-labelledby="heading"
      color="background"
      class="history-drawer"
      @keydown.esc="onEscape"
      @update:model-value="!$event && emit('close')"
    >
      <template #prepend>
        <div
          v-touch="swipe"
          class="history-heading d-flex align-center justify-space-between ps-4 pe-2 py-1"
        >
          <h2 :id="heading" ref="title" tabindex="-1" class="text-h6">
            {{ $t('pages.history.title') }}
          </h2>
          <v-btn
            icon="mdi-close"
            variant="text"
            color="blue-grey-darken-2"
            :aria-label="$t('pages.history.close')"
            @click="emit('close')"
          />
        </div>
      </template>
      <v-fade-transition>
        <div v-if="open" v-touch="swipe" class="history-body pa-3">
          <CareHistoryCard :plot="plot" :initial-plant-id="initialPlantId" />
        </div>
      </v-fade-transition>
    </v-navigation-drawer>
  </div>
</template>

<style scoped>
:global(html:has(.history-drawer[aria-modal='true'])) {
  overflow-y: hidden;
}
.history-overlay :deep(.v-navigation-drawer__scrim) {
  position: fixed;
}
.history-drawer {
  border-color: rgb(var(--v-theme-teal-lighten-3));
  touch-action: pan-y pinch-zoom;
}
.history-heading {
  border-bottom: thin solid rgb(var(--v-theme-teal-lighten-3));
}
.history-heading h2 {
  overflow-wrap: anywhere;
}
.history-body {
  min-block-size: 100%;
}
</style>
