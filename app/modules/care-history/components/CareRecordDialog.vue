<script setup lang="ts">
import { isCalendarDate, localCalendarDate } from '~/domain/calendar';
import {
  careWorkTypes,
  type CareRecord,
  type CareWorkType,
  type Plant,
  type Plot,
  type ManualCareInput,
} from '~/domain/garden';
import CalendarDateField from '~/shared/components/CalendarDateField.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';
import CarePlantSelect from './CarePlantSelect.vue';

const props = defineProps<{
  plot: Plot;
  plants: ReadonlyMap<string, string>;
  initialPlantIds?: readonly string[];
  record?: CareRecord;
  defaultPlantId?: string | null;
}>();
const emit = defineEmits<{
  saved: [record: CareRecord];
  close: [];
  plantsLoaded: [plants: readonly Plant[]];
}>();
const { t } = useI18n();
const repository = useGardenRepository();
const notifications = useErrorNotificationsStore();
const errorKey = 'notifications.errors.saveCareRecord';
const titleId = useId();
const timeZone = props.plot.location.timezone;
const original = props.record;
const date = shallowRef(
  original?.performedDate ?? localCalendarDate(new Date(), timeZone),
);
const type = shallowRef<CareWorkType | undefined>(original?.type);
const plantId = shallowRef(
  original ? (original.plantId ?? null) : (props.defaultPlantId ?? null),
);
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
const missingTreatment = computed(
  () => !product.value.trim() || !dosage.value.trim(),
);
const dateError = computed(() => {
  if (!submittedAt.value) return '';
  if (!isCalendarDate(date.value)) return t('pages.tasks.form.dateInvalid');
  return date.value > localCalendarDate(submittedAt.value, timeZone)
    ? t('pages.history.futureDate')
    : '';
});
onUnmounted(() => {
  notifications.clearError(errorKey);
});

function validatedInput(): ManualCareInput | undefined {
  const treatment = type.value === 'treatment';
  if (!type.value || dateError.value || (treatment && missingTreatment.value))
    return;
  return {
    type: type.value,
    performedDate: date.value,
    plantId: plantId.value === null ? undefined : plantId.value,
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
    const record = original
      ? await repository.updateCareRecord(original.id, input)
      : await repository.createCareRecord(props.plot.id, input);
    emit('saved', record);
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
          <CarePlantSelect
            v-model="plantId"
            :plot-id="plot.id"
            :initial-plant-ids="props.initialPlantIds"
            :plants="props.plants"
            :empty-label="$t('pages.history.noPlant')"
            :original-plant-id="original?.plantId"
            @plants-loaded="emit('plantsLoaded', $event)"
          />
          <p class="mb-2">{{ $t('pages.tasks.treatment.localDateTime') }}</p>
          <CalendarDateField
            v-model="date"
            :disabled="pending"
            :label="$t('pages.tasks.form.date')"
            :error-messages="dateError"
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
