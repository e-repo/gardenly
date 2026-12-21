<script setup lang="ts">
import { useDisplay } from 'vuetify';
import { Touch as vTouch } from 'vuetify/directives';

const props = defineProps<{
  open: boolean;
  title: string;
  closeLabel: string;
  persistent?: boolean;
}>();

const emit = defineEmits<{ close: [] }>();
defineSlots<{ default?: () => unknown }>();

const { width } = useDisplay();
const drawerWidth = computed(() =>
  Math.min(720, Math.round(width.value * 0.95)),
);
const headingId = useId();
const titleRef = useTemplateRef<HTMLHeadingElement>('title');

let previousFocus: HTMLElement | null = null;

function requestClose(): void {
  if (!props.persistent) {
    emit('close');
  }
}

const swipe = {
  right({ offsetX }: { offsetX: number }) {
    if (offsetX >= 60) {
      requestClose();
    }
  },
};

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      previousFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      await nextTick();
      titleRef.value?.focus({ preventScroll: true });
    } else {
      if (previousFocus?.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
      previousFocus = null;
    }
  },
  { immediate: true },
);

function onEscape(event: KeyboardEvent): void {
  if (!event.defaultPrevented) {
    requestClose();
  }
}

function onModelValueUpdate(value: boolean): void {
  if (!value) {
    requestClose();
  }
}
</script>

<template>
  <div class="detail-drawer-overlay">
    <v-navigation-drawer
      :model-value="open"
      :width="drawerWidth"
      :order="-1"
      :persistent="persistent"
      location="right"
      temporary
      touchless
      disable-route-watcher
      retain-focus
      tag="aside"
      role="dialog"
      :aria-modal="open"
      :aria-hidden="!open"
      :aria-labelledby="headingId"
      color="background"
      class="detail-drawer"
      @keydown.esc="onEscape"
      @update:model-value="onModelValueUpdate"
    >
      <template #prepend>
        <div
          v-touch="swipe"
          class="detail-drawer-heading d-flex align-center justify-space-between ps-4 pe-2 py-1"
        >
          <h2
            :id="headingId"
            ref="title"
            tabindex="-1"
            class="detail-drawer-heading-title text-h6"
          >
            {{ title }}
          </h2>
          <v-btn
            icon="mdi-close"
            variant="text"
            color="blue-grey-darken-2"
            :disabled="persistent"
            :aria-label="closeLabel"
            @click="requestClose"
          />
        </div>
      </template>
      <v-fade-transition>
        <div v-if="open" v-touch="swipe" class="detail-drawer-body pa-3">
          <slot />
        </div>
      </v-fade-transition>
    </v-navigation-drawer>
  </div>
</template>

<style scoped>
:global(html:has(.detail-drawer[aria-modal='true'])) {
  overflow-y: hidden;
}

.detail-drawer-overlay :deep(.v-navigation-drawer__scrim) {
  position: fixed;
}

.detail-drawer-overlay
  :deep(.v-navigation-drawer__scrim.fade-transition-leave-active) {
  pointer-events: none;
}

.detail-drawer {
  border-color: rgb(var(--v-theme-teal-lighten-3));
  touch-action: pan-y pinch-zoom;
}

.detail-drawer-heading {
  border-bottom: thin solid rgb(var(--v-theme-teal-lighten-3));
}

.detail-drawer-heading-title {
  overflow-wrap: anywhere;
}

.detail-drawer-body {
  min-block-size: 100%;
}
</style>
