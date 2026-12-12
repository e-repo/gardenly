<script setup lang="ts">
import { isCalendarDate, localCalendarDate } from '~/domain/calendar';
import {
  careWorkTypes,
  type CareEvent,
  type CareWorkType,
  type Plot,
  type ManualCareInput,
} from '~/domain/garden';
import CalendarDateField from '~/shared/components/CalendarDateField.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';
import {
  localTreatmentFields,
  isClockTime,
  treatmentTimeToUtc,
} from '~/shared/local-treatment-time';

const props = defineProps<{
  plot: Plot;
  plants: Map<string, string>;
  event?: CareEvent;
}>();
const emit = defineEmits<{ saved: [event: CareEvent]; close: [] }>();
const { t } = useI18n();
const repository = useGardenRepository();
const notifications = useErrorNotificationsStore();
const errorKey = 'notifications.errors.saveCareEvent';
const titleId = useId();
const timeZone = props.plot.location.timezone;
const original = props.event;
const initial = localTreatmentFields(
  original ? new Date(original.performedAt) : new Date(),
  timeZone,
);
const date = shallowRef(initial.date);
const time = shallowRef(initial.time);
const type = shallowRef<CareWorkType | undefined>(original?.type);
const plantId = shallowRef(original?.plantId ?? null);
const note = shallowRef(original?.note ?? '');
const product = shallowRef(original?.productName ?? '');
const dosage = shallowRef(original?.dosage ?? '');
const pending = shallowRef(false);
const submittedAt = shallowRef<Date>();
const types = computed(() =>
  careWorkTypes.map((value) => ({
    value,
    title: t(`pages.history.types.${value}`),
  })),
);
const plants = computed(() => {
  const items = Array.from(props.plants, ([value, title]) => ({
    value,
    title,
  }));
  if (original?.plantId && !props.plants.has(original.plantId)) {
    items.push({
      value: original.plantId,
      title: t('pages.history.unavailable'),
    });
  }
  return [{ value: null, title: t('pages.history.noPlant') }, ...items];
});
const missingTreatment = computed(
  () => !product.value.trim() || !dosage.value.trim(),
);
const performedAt = computed(() => {
  if (original && date.value === initial.date && time.value === initial.time)
    return original.performedAt;
  return treatmentTimeToUtc(date.value, time.value, timeZone);
});
const dateError = computed(() => {
  if (!submittedAt.value) return '';
  if (!isCalendarDate(date.value)) return t('pages.tasks.form.dateInvalid');
  return date.value > localCalendarDate(submittedAt.value, timeZone)
    ? t('pages.history.futureDate')
    : '';
});
const timeError = computed(() => {
  if (!submittedAt.value || dateError.value) return '';
  if (!isClockTime(time.value)) return t('pages.tasks.treatment.timeInvalid');
  if (!performedAt.value) return t('pages.tasks.treatment.timeUnavailable');
  return Date.parse(performedAt.value) > submittedAt.value.getTime()
    ? t('pages.history.futureTime')
    : '';
});

onUnmounted(() => {
  notifications.clearError(errorKey);
});

function validatedInput(): ManualCareInput | undefined {
  const treatment = type.value === 'treatment';
  if (
    !type.value ||
    !performedAt.value ||
    dateError.value ||
    timeError.value ||
    (treatment && missingTreatment.value)
  )
    return;
  return {
    type: type.value,
    performedAt: performedAt.value,
    plantId: plantId.value === null ? undefined : plantId.value,
    note: note.value.trim(),
    ...(treatment && {
      productName: product.value.trim(),
      dosage: dosage.value.trim(),
    }),
  };
}

async function save() {
  if (pending.value) return;
  submittedAt.value = new Date();
  const input = validatedInput();
  if (!input) return;
  pending.value = true;
  try {
    const event = original
      ? await repository.updateCareEvent(original.id, input)
      : await repository.createCareEvent(props.plot.id, input);
    emit('saved', event);
  } catch {
    notifications.showError(errorKey);
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <v-dialog
    :model-value="true"
    :persistent="pending"
    :aria-labelledby="titleId"
    max-width="480"
    @update:model-value="!$event && !pending && emit('close')"
  >
    <v-card>
      <v-card-title :id="titleId" tag="h2" class="text-wrap">{{
        original ? $t('pages.history.editing') : $t('pages.history.add')
      }}</v-card-title>
      <v-form novalidate :disabled="pending" @submit.prevent="save">
        <v-card-text>
          <p class="mb-4 plot-name">
            {{ $t('pages.tasks.form.plot', { name: plot.name }) }}
          </p>
          <v-select
            v-model="type"
            :items="types"
            :label="$t('pages.history.type')"
            required
            :error-messages="
              submittedAt && !type ? $t('pages.history.typeRequired') : ''
            "
          />
          <v-select
            v-model="plantId"
            :items="plants"
            :label="$t('pages.history.plant')"
          />
          <p class="mb-2">{{ $t('pages.tasks.treatment.localDateTime') }}</p>
          <CalendarDateField
            v-model="date"
            :disabled="pending"
            :label="$t('pages.tasks.form.date')"
            :error-messages="dateError"
          />
          <v-text-field
            v-model="time"
            type="time"
            required
            :label="$t('pages.tasks.treatment.time')"
            :error-messages="timeError"
          />
          <template v-if="type === 'treatment'">
            <v-text-field
              v-model="product"
              required
              :label="$t('pages.tasks.treatment.product')"
              :error-messages="
                submittedAt && !product.trim()
                  ? $t('pages.tasks.treatment.productRequired')
                  : ''
              "
            />
            <v-text-field
              v-model="dosage"
              required
              :label="$t('pages.tasks.treatment.dosage')"
              :error-messages="
                submittedAt && !dosage.trim()
                  ? $t('pages.tasks.treatment.dosageRequired')
                  : ''
              "
            />
          </template>
          <v-textarea
            v-model="note"
            :label="$t('pages.history.note')"
            rows="2"
            auto-grow
            hide-details
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :disabled="pending" min-height="44" @click="emit('close')">{{
            $t('pages.tasks.form.cancel')
          }}</v-btn>
          <v-btn
            :disabled="pending"
            :loading="pending"
            type="submit"
            variant="elevated"
            color="primary"
            min-height="44"
            >{{ $t('pages.tasks.form.save') }}</v-btn
          >
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.plot-name {
  overflow-wrap: anywhere;
}
</style>
