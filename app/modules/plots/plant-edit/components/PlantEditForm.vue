<script setup lang="ts">
import { useRouter } from 'vue-router';
import type { Culture, Plant, UpdatePlantInput } from '~/domain/garden';
import { usePlotDetailsStore } from '~/modules/plots/plot-details/store';

const { plotId, plantId } = defineProps<{ plotId: string; plantId: string }>();
const { t } = useI18n();
const router = useRouter();
const repository = useGardenRepository();
const store = usePlotDetailsStore();

type LoadState =
  | { status: 'loading' | 'error' | 'not-found' }
  | { status: 'ready'; plotName: string; culture: Culture };

const state = shallowRef<LoadState>({ status: 'loading' });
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
    state.value = { status: 'ready', plotName: plot.name, culture };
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
  if (store.isUpdating || state.value.status !== 'ready') {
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

async function cancel(): Promise<void> {
  await router.push(detailsRoute.value);
}
</script>

<template>
  <div>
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
      <div class="plant-context text-blue-grey-darken-4 mb-4">
        <p>{{ $t('pages.editPlant.plotContext', { name: state.plotName }) }}</p>
        <p>
          {{
            $t('pages.editPlant.cultureContext', { name: state.culture.name })
          }}
        </p>
      </div>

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
        :disabled="store.isUpdating"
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
        :disabled="store.isUpdating"
        @click="cancel"
      >
        {{ $t('pages.editPlant.cancel') }}
      </v-btn>
    </form>
  </div>
</template>

<style scoped>
.plant-context {
  overflow-wrap: anywhere;
}
</style>
