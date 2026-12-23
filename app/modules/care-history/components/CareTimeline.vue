<script setup lang="ts">
import type { CareRecord } from '~/domain/garden';
const props = defineProps<{
  records: CareRecord[];
  plants: Map<string, string>;
  timeZone: string;
}>();
const { locale } = useI18n();
const formatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      timeZone: props.timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
);
const dateFormatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      timeZone: 'UTC',
      dateStyle: 'medium',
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
    <v-timeline-item v-for="record in records" :key="record.id" role="listitem">
      <time
        class="text-body-2"
        :datetime="record.performedAt ?? record.performedDate"
        >{{
          record.performedAt
            ? formatter.format(new Date(record.performedAt))
            : dateFormatter.format(new Date(record.performedDate))
        }}</time
      >
      <h2 class="text-body-1 font-weight-medium">
        {{ $t(`pages.history.types.${record.type}`) }}
      </h2>
      <p v-if="record.plantId">
        {{ plants.get(record.plantId) || $t('pages.history.unavailable') }}
      </p>
      <p
        v-if="
          record.type === 'treatment' && (record.productName || record.dosage)
        "
      >
        {{ [record.productName, record.dosage].filter(Boolean).join(' · ') }}
      </p>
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
