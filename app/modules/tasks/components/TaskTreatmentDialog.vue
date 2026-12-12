<script setup lang="ts">
import UserTaskTag from '~/shared/components/UserTaskTag.vue';
import { isCalendarDate } from '~/domain/calendar';
import type { Task } from '~/domain/garden';
import CalendarDateField from '~/shared/components/CalendarDateField.vue';
import {
  isClockTime,
  localTreatmentFields,
  treatmentTimeToUtc,
} from '~/shared/local-treatment-time';
import { useTaskCompletionStore } from '../task-completion-store';

const props = defineProps<{ task: Task; timeZone: string }>();
const emit = defineEmits<{ close: [] }>();
const completion = useTaskCompletionStore();
const { t } = useI18n();
const headingId = useId();
const initial = localTreatmentFields(new Date(), props.timeZone);
const date = shallowRef(initial.date);
const time = shallowRef(initial.time);
const product = shallowRef('');
const dosage = shallowRef('');
const submitted = shallowRef(false);
const pending = computed(() => completion.pending.has(props.task.id));
const performedAt = computed(() =>
  treatmentTimeToUtc(date.value, time.value, props.timeZone),
);
const dateError = computed(() =>
  submitted.value && !isCalendarDate(date.value)
    ? t('pages.tasks.form.dateInvalid')
    : '',
);
const timeError = computed(() => {
  if (!submitted.value) return '';
  if (!isClockTime(time.value)) return t('pages.tasks.treatment.timeInvalid');
  if (isCalendarDate(date.value) && !performedAt.value) {
    return t('pages.tasks.treatment.timeUnavailable');
  }
  return '';
});
const productError = computed(() =>
  submitted.value && !product.value.trim()
    ? t('pages.tasks.treatment.productRequired')
    : '',
);
const dosageError = computed(() =>
  submitted.value && !dosage.value.trim()
    ? t('pages.tasks.treatment.dosageRequired')
    : '',
);

function close(): void {
  if (!pending.value) emit('close');
}

async function save(): Promise<void> {
  if (pending.value) return;
  submitted.value = true;
  if (!performedAt.value || productError.value || dosageError.value) return;

  const saved = await completion.complete(props.task, {
    performedAt: performedAt.value,
    productName: product.value.trim(),
    dosage: dosage.value.trim(),
  });
  if (saved) close();
}
</script>

<template>
  <v-dialog
    :model-value="true"
    :persistent="pending"
    :aria-labelledby="headingId"
    max-width="480"
    @update:model-value="!$event && close()"
  >
    <v-card>
      <v-card-title :id="headingId" tag="h2" class="text-wrap">
        {{ $t('pages.tasks.treatment.title') }}
      </v-card-title>
      <v-form novalidate @submit.prevent="save">
        <v-card-text>
          <UserTaskTag v-if="task.source === 'user'" class="mb-2" />
          <p class="mb-3">{{ task.title }}</p>
          <fieldset class="treatment-local-time">
            <legend class="mb-2">
              {{ $t('pages.tasks.treatment.localDateTime') }}
            </legend>
            <CalendarDateField
              v-model="date"
              :label="$t('pages.tasks.form.date')"
              :disabled="pending"
              :error-messages="dateError"
            />
            <v-text-field
              v-model="time"
              type="time"
              :label="$t('pages.tasks.treatment.time')"
              :disabled="pending"
              :error-messages="timeError"
            />
          </fieldset>
          <v-text-field
            v-model="product"
            :label="$t('pages.tasks.treatment.product')"
            :disabled="pending"
            :error-messages="productError"
          />
          <v-text-field
            v-model="dosage"
            :label="$t('pages.tasks.treatment.dosage')"
            :disabled="pending"
            :error-messages="dosageError"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :disabled="pending" min-height="44" @click="close">
            {{ $t('pages.tasks.form.cancel') }}
          </v-btn>
          <v-btn
            type="submit"
            color="primary"
            variant="elevated"
            :loading="pending"
            :disabled="pending"
            min-height="44"
          >
            {{ $t('pages.tasks.form.save') }}
          </v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.treatment-local-time {
  border: 0;
  min-inline-size: 0;
}
</style>
