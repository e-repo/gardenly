<script setup lang="ts">
import { useRouter } from 'vue-router';
import type { Culture, Plant, UpdatePlantInput } from '~/domain/garden';
import { usePlotDetailsStore } from '~/modules/plots/plot-details/store';
import DetailHeader from '~/shared/components/DetailHeader.vue';

const { plotId, plantId } = defineProps<{ plotId: string; plantId: string }>();
const { t } = useI18n();
const router = useRouter();
const repository = useGardenRepository();
const store = usePlotDetailsStore();

type LoadState =
  | { status: 'loading' | 'error' | 'not-found' }
  | { status: 'ready'; plotName: string; culture: Culture; plant: Plant };

const state = shallowRef<LoadState>({ status: 'loading' });
const showDeleteDialog = shallowRef(false);
const deleteTitleId = useId();
const deleteDescriptionId = useId();
const draft = reactive({
  variety: '',
  plantedYear: '',
  locationNote: '',
  quantity: '',
  customName: '',
});
const errors = reactive({
  variety: '',
  plantedYear: '',
  quantity: '',
  customName: '',
});
const currentYear = new Date().getFullYear();
const detailsRoute = computed(() => `/plots/${encodeURIComponent(plotId)}`);
const isMutating = computed(() => store.isUpdating || store.isDeleting);
const isSaveBlocked = computed(
  () => isMutating.value || showDeleteDialog.value,
);
const plantContext = computed(() =>
  state.value.status === 'ready'
    ? t('pages.editPlant.plotAndCulture', {
        plot: state.value.plotName,
        culture: state.value.culture.name,
      })
    : '',
);
const plantName = computed(() => {
  if (state.value.status !== 'ready') {
    return '';
  }

  const { plant, culture } = state.value;
  return (
    plant.customName || [culture.name, plant.variety].filter(Boolean).join(' ')
  );
});
const varietyOptions = computed(() => [
  { title: t('pages.editPlant.noVariety'), value: '' },
  ...(state.value.status === 'ready'
    ? state.value.culture.commonVarieties
    : []
  ).map((name) => ({ title: name, value: name })),
]);

let isActive = true;
onScopeDispose(() => {
  isActive = false;
});

function fillDraft(plant: Plant): void {
  draft.variety = plant.variety ?? '';
  draft.plantedYear = plant.plantedYear?.toString() ?? '';
  draft.locationNote = plant.locationNote ?? '';
  draft.quantity = String(plant.quantity);
  draft.customName = plant.customName ?? '';
}

onMounted(async () => {
  try {
    const [plot, plant, cultures] = await Promise.all([
      repository.getPlot(plotId),
      repository.getPlant(plantId),
      repository.getCultures(),
    ]);
    if (!isActive) {
      return;
    }
    if (!plot || !plant || plant.plotId !== plot.id) {
      state.value = { status: 'not-found' };
      return;
    }
    const culture = cultures.find((item) => item.id === plant.cultureId);
    if (!culture) {
      throw new Error('Культура не найдена');
    }
    fillDraft(plant);
    state.value = { status: 'ready', plotName: plot.name, culture, plant };
  } catch (error) {
    if (isActive) {
      console.error('Не удалось загрузить данные посадки', error);
      state.value = { status: 'error' };
    }
  }
});

function isValidYear(year: number | undefined): boolean {
  return year === undefined || (Number.isInteger(year) && year <= currentYear);
}

function validate(input: UpdatePlantInput, culture: Culture): boolean {
  errors.variety =
    input.variety && !culture.commonVarieties.includes(input.variety)
      ? t('pages.editPlant.varietyError')
      : '';
  errors.plantedYear = isValidYear(input.plantedYear)
    ? ''
    : t('pages.editPlant.plantedYearError');
  errors.quantity =
    Number.isInteger(input.quantity) && input.quantity >= 1
      ? ''
      : t('pages.editPlant.quantityError');
  errors.customName =
    input.customName &&
    (input.customName.length < 3 || input.customName.length > 200)
      ? t('pages.editPlant.customNameError')
      : '';
  return !Object.values(errors).some(Boolean);
}

async function submit(): Promise<void> {
  if (isSaveBlocked.value || state.value.status !== 'ready') {
    return;
  }
  const year = draft.plantedYear.trim();
  const input: UpdatePlantInput = {
    variety: draft.variety.trim() || undefined,
    plantedYear: year ? Number(year) : undefined,
    locationNote: draft.locationNote.trim() || undefined,
    quantity: Number(draft.quantity),
    customName: draft.customName.trim() || undefined,
  };
  if (!validate(input, state.value.culture)) {
    return;
  }

  const updated = await store.updatePlant(plantId, input);
  if (updated && isActive) {
    await router.push(detailsRoute.value);
  }
}

async function confirmDelete(): Promise<void> {
  if (
    !showDeleteDialog.value ||
    isMutating.value ||
    state.value.status !== 'ready'
  ) {
    return;
  }

  const deleted = await store.deletePlant(state.value.plant);
  if (deleted && isActive) {
    showDeleteDialog.value = false;
    await router.push(detailsRoute.value);
  }
}

async function cancel(): Promise<void> {
  await router.push(detailsRoute.value);
}
</script>

<template>
  <div>
    <DetailHeader :title="$t('pages.editPlant.title')" :subtitle="plantContext">
      <template #leading>
        <v-btn
          icon="mdi-arrow-left"
          type="button"
          variant="text"
          color="blue-grey-darken-2"
          :min-width="44"
          :min-height="44"
          :disabled="isMutating"
          :aria-label="$t('pages.editPlant.backToPlot')"
          @click="cancel"
        />
      </template>
    </DetailHeader>

    <div
      v-if="state.status === 'loading'"
      class="d-flex align-center ga-3 py-4"
      role="status"
    >
      <v-progress-circular color="primary" indeterminate size="28" />
      <span>{{ $t('pages.editPlant.loading') }}</span>
    </div>

    <v-alert v-else-if="state.status === 'error'" type="error" variant="tonal">
      {{ $t('pages.editPlant.loadError') }}
    </v-alert>

    <v-alert
      v-else-if="state.status === 'not-found'"
      type="info"
      variant="tonal"
    >
      {{ $t('pages.editPlant.notFound') }}
    </v-alert>

    <form
      v-else-if="state.status === 'ready'"
      novalidate
      @submit.prevent="submit"
    >
      <v-select
        v-model="draft.variety"
        :items="varietyOptions"
        :label="$t('pages.editPlant.varietyLabel')"
        :error-messages="errors.variety"
        class="mb-2"
        @update:model-value="errors.variety = ''"
      />
      <v-text-field
        v-model="draft.plantedYear"
        :label="$t('pages.editPlant.plantedYearLabel')"
        :error-messages="errors.plantedYear"
        type="number"
        :max="currentYear"
        step="1"
        class="mb-2"
        @update:model-value="errors.plantedYear = ''"
      />
      <v-text-field
        v-model="draft.locationNote"
        :label="$t('pages.editPlant.locationLabel')"
        class="mb-2"
      />
      <v-text-field
        v-model="draft.quantity"
        :label="$t('pages.editPlant.quantityLabel')"
        :error-messages="errors.quantity"
        type="number"
        min="1"
        step="1"
        class="mb-2"
        @update:model-value="errors.quantity = ''"
      />
      <v-text-field
        v-model="draft.customName"
        :label="$t('pages.editPlant.customNameLabel')"
        :error-messages="errors.customName"
        class="mb-2"
        @update:model-value="errors.customName = ''"
      />

      <v-btn
        type="submit"
        block
        color="primary"
        :min-height="44"
        :loading="store.isUpdating"
        :disabled="isSaveBlocked"
        class="mb-2"
      >
        {{ $t('pages.editPlant.submit') }}
      </v-btn>
      <v-btn
        type="button"
        block
        variant="text"
        color="blue-grey-darken-2"
        :min-height="44"
        :disabled="isMutating"
        @click="cancel"
      >
        {{ $t('pages.editPlant.cancel') }}
      </v-btn>

      <v-dialog
        v-model="showDeleteDialog"
        :aria-labelledby="deleteTitleId"
        :aria-describedby="deleteDescriptionId"
        :persistent="store.isDeleting"
        max-width="440"
      >
        <template #activator="{ props }">
          <v-btn
            v-bind="props"
            type="button"
            block
            color="error"
            variant="outlined"
            :min-height="44"
            :disabled="isMutating"
            class="mt-4"
          >
            {{ $t('pages.editPlant.delete.action') }}
          </v-btn>
        </template>

        <v-card>
          <v-card-title :id="deleteTitleId" class="text-wrap">
            {{ $t('pages.editPlant.delete.title') }}
          </v-card-title>
          <v-card-text :id="deleteDescriptionId" class="plant-context">
            {{ $t('pages.editPlant.delete.description', { name: plantName }) }}
          </v-card-text>
          <v-card-actions class="flex-wrap">
            <v-btn
              :min-height="44"
              :disabled="store.isDeleting"
              @click="showDeleteDialog = false"
            >
              {{ $t('pages.editPlant.cancel') }}
            </v-btn>
            <v-btn
              color="error"
              :min-height="44"
              :loading="store.isDeleting"
              :disabled="isMutating"
              @click="confirmDelete"
            >
              {{ $t('pages.editPlant.delete.confirm') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </form>
  </div>
</template>

<style scoped>
.plant-context {
  overflow-wrap: anywhere;
}
</style>
