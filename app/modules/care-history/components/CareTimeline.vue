<script setup lang="ts">
import type { CareEvent } from '~/domain/garden';
const props = defineProps<{
  events: CareEvent[];
  plants: Map<string, string>;
  timeZone: string;
}>();
const emit = defineEmits<{ edit: [event: CareEvent] }>();
const { locale } = useI18n();
const formatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      timeZone: props.timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
);
</script>

<template>
  <v-timeline
    role="list"
    direction="vertical"
    side="end"
    density="compact"
    line-color="teal-lighten-3"
    :line-thickness="1"
    truncate-line="both"
    dot-color="primary"
    fill-dot
    :size="8"
    align="start"
    class="history-timeline"
  >
    <v-timeline-item v-for="event in events" :key="event.id" role="listitem">
      <time class="text-body-2" :datetime="event.performedAt">{{
        formatter.format(new Date(event.performedAt))
      }}</time>
      <h2 class="text-body-1 font-weight-medium">
        {{ $t(`pages.history.types.${event.type}`) }}
      </h2>
      <p v-if="event.plantId">
        {{ plants.get(event.plantId) || $t('pages.history.unavailable') }}
      </p>
      <p
        v-if="event.type === 'treatment' && (event.productName || event.dosage)"
      >
        {{ [event.productName, event.dosage].filter(Boolean).join(' · ') }}
      </p>
      <p v-if="event.note" class="mt-1">{{ event.note }}</p>
      <v-btn
        v-if="event.source === 'manual' && event.taskId === undefined"
        class="text-none px-0"
        prepend-icon="mdi-pencil-outline"
        variant="text"
        color="primary"
        min-height="44"
        @click="emit('edit', event)"
      >
        {{ $t('pages.history.edit') }}
      </v-btn>
    </v-timeline-item>
  </v-timeline>
</template>

<style scoped>
.history-timeline.v-timeline {
  row-gap: 0;
  overflow-wrap: anywhere;
}
.history-timeline :deep(.v-timeline-item__body) {
  min-inline-size: 0;
  inline-size: 100%;
  padding-block: 0 16px;
}
.history-timeline :deep(.v-timeline-divider) {
  padding-block: 6px 0;
}
</style>
