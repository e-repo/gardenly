<script setup lang="ts">
import { useDate, useLocale } from 'vuetify';
import { isCalendarDate } from '~/domain/calendar';

const { allowedMonth = '', errorMessages = '' } = defineProps<{
  label: string;
  disabled?: boolean;
  errorMessages?: string;
  allowedMonth?: string;
}>();
const model = defineModel<string>({ required: true });
const field = useTemplateRef('field');
const open = shallowRef(false);
const adapter = useDate();
const { t } = useLocale();

const selected = computed(() =>
  isCalendarDate(model.value) ? adapter.parseISO(model.value) : null,
);
const displayDate = computed(() =>
  selected.value ? adapter.format(selected.value, 'keyboardDate') : '',
);
const limits = computed(() => {
  if (!allowedMonth) return {};
  const min = adapter.parseISO(`${allowedMonth}-01`);
  return { min, max: adapter.endOfMonth(min) };
});

function selectDay(day: unknown): void {
  model.value = adapter.toISO(day);
  open.value = false;
}
</script>

<template>
  <v-text-field
    ref="field"
    :model-value="displayDate"
    :label="label"
    :disabled="disabled"
    :error-messages="errorMessages"
    variant="outlined"
    append-inner-icon="mdi-calendar"
    readonly
    required
    aria-haspopup="dialog"
    :aria-expanded="open"
    @click:control="open = true"
    @keydown.enter.prevent="open = true"
    @keydown.space.prevent="open = true"
  />
  <v-dialog
    v-model="open"
    :aria-label="t('$vuetify.datePicker.title')"
    width="328"
    max-width="100%"
    @after-leave="field?.focus()"
  >
    <v-date-picker
      :model-value="selected"
      v-bind="limits"
      width="100%"
      control-variant="modal"
      color="primary"
      hide-header
      @update:model-value="selectDay"
    >
      <template #day="{ props, item }">
        <v-btn v-bind="props" :aria-pressed="item.isSelected">
          {{ item.localized }}
        </v-btn>
      </template>
      <template #actions>
        <v-btn color="primary" min-height="44" @click="open = false">
          {{ t('$vuetify.close') }}
        </v-btn>
      </template>
    </v-date-picker>
  </v-dialog>
</template>

<style scoped>
@media (max-width: 327px) {
  .v-date-picker :deep(.v-date-picker-month) {
    padding-inline: 0;
  }
}
</style>
