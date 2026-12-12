<script setup lang="ts">
import { useDate } from 'vuetify';
import type { CarePeriod } from '~/domain/garden';

const period = defineModel<CarePeriod>();
const field = useTemplateRef('field');
const adapter = useDate();
const open = shallowRef(false);
const draft = shallowRef<unknown[]>([]);
const { t } = useI18n();
const display = computed(() => {
  if (!period.value) return t('pages.history.allDates');
  const { start, end } = period.value;
  const format = (day: string) =>
    adapter.format(adapter.parseISO(day), 'keyboardDate');
  return start === end
    ? format(start)
    : [format(start), format(end)].join(' – ');
});

function show() {
  restoreSelection();
  open.value = true;
}
function apply() {
  if (!draft.value.length) return;
  period.value = {
    start: adapter.toISO(draft.value[0]),
    end: adapter.toISO(draft.value.at(-1)),
  };
  open.value = false;
}
function restoreSelection() {
  if (!period.value) {
    draft.value = [];
    return;
  }
  const { start, end } = period.value;
  const days = [adapter.parseISO(start)];
  const last = adapter.parseISO(end);
  while (adapter.isBefore(days.at(-1), last)) {
    days.push(adapter.addDays(days.at(-1), 1));
  }
  draft.value = days;
}
</script>

<template>
  <v-text-field
    ref="field"
    class="period-field"
    :model-value="display"
    :label="$t('pages.history.period')"
    variant="outlined"
    density="comfortable"
    hide-details
    readonly
    aria-haspopup="dialog"
    :aria-expanded="open"
    @click:control="show"
    @keydown.enter.prevent="show"
    @keydown.space.prevent="show"
  >
    <template #append-inner>
      <v-btn
        v-if="period"
        icon="mdi-close"
        size="small"
        variant="text"
        :aria-label="$t('pages.history.clearPeriod')"
        @keydown.enter.stop
        @keydown.space.stop
        @mousedown.stop
        @click.stop="period = undefined"
      />
      <v-icon v-else icon="mdi-calendar" />
    </template>
  </v-text-field>
  <v-dialog
    v-model="open"
    :aria-label="$t('pages.history.period')"
    width="328"
    max-width="100%"
    @after-leave="field?.focus()"
  >
    <v-date-picker
      v-model="draft"
      multiple="range"
      width="100%"
      control-variant="modal"
      color="primary"
      hide-header
    >
      <template #day="{ props, item }">
        <v-btn v-bind="props" :aria-pressed="item.isSelected">{{
          item.localized
        }}</v-btn>
      </template>
      <template #actions>
        <v-btn color="primary" min-height="44" @click="open = false">{{
          $t('pages.tasks.form.cancel')
        }}</v-btn>
        <v-btn
          color="primary"
          min-height="44"
          :disabled="!draft.length"
          @click="apply"
          >{{ $t('pages.history.apply') }}</v-btn
        >
      </template>
    </v-date-picker>
  </v-dialog>
</template>

<style scoped>
@media (max-width: 359px) {
  .period-field :deep(input) {
    font-size: 0.875rem;
  }
}
@media (max-width: 327px) {
  .v-date-picker :deep(.v-date-picker-month) {
    padding-inline: 0;
  }
}
</style>
