<script setup lang="ts">
import { useDisplay } from 'vuetify';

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
let swipeStart: { x: number; y: number } | null = null;
let swipeDirection: 'horizontal' | 'vertical' | null = null;

function requestClose(): void {
  if (!props.persistent) {
    emit('close');
  }
}

function resetSwipe(): void {
  swipeStart = null;
  swipeDirection = null;
}

function onTouchStart(event: TouchEvent): void {
  const touch = event.changedTouches[0];
  if (!touch || event.touches.length > 1 || props.persistent || !props.open) {
    resetSwipe();
    return;
  }
  swipeStart = { x: touch.clientX, y: touch.clientY };
  swipeDirection = null;
}

function onTouchMove(event: TouchEvent): void {
  if (!swipeStart) return;
  const touch = event.changedTouches[0];
  if (!touch) return;
  const dx = touch.clientX - swipeStart.x;
  const dy = touch.clientY - swipeStart.y;
  if (swipeDirection === null) {
    // Decide before Android Chrome's ~8 px touch slop starts a native scroll.
    if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
    swipeDirection = dx > 0 && Math.abs(dy) < dx ? 'horizontal' : 'vertical';
  }
  if (swipeDirection === 'horizontal' && event.cancelable) {
    event.preventDefault();
  }
}

function onTouchEnd(event: TouchEvent): void {
  if (!swipeStart) return;
  const touch = event.changedTouches[0];
  const dx = touch ? touch.clientX - swipeStart.x : 0;
  const dy = touch ? touch.clientY - swipeStart.y : 0;
  const isHorizontal =
    swipeDirection === 'horizontal' ||
    (swipeDirection === null && dx >= 60 && Math.abs(dy) < dx);
  resetSwipe();
  if (isHorizontal && dx >= 60) {
    if (event.cancelable) {
      event.preventDefault();
    }
    requestClose();
  }
}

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
          class="detail-drawer-heading d-flex align-center justify-space-between ps-4 pe-2 py-1"
          @touchstart.passive="onTouchStart"
          @touchmove="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="resetSwipe"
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
        <div
          v-if="open"
          class="detail-drawer-body pa-3"
          @touchstart.passive="onTouchStart"
          @touchmove="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="resetSwipe"
        >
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
