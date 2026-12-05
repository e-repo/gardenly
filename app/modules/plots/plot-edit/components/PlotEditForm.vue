<script setup lang="ts">
import { useRouter } from 'vue-router';
import type { Plot, PlotLocation } from '~/domain/garden';
import { usePlotsStore } from '~/modules/plots/garden/store';
import PlotLocationSearch from '~/shared/components/PlotLocationSearch.vue';
import { formatPlotLocation } from '~/shared/plot-location';

const { plotId } = defineProps<{ plotId: string }>();
const { t } = useI18n();
const router = useRouter();
const store = usePlotsStore();
const plot = shallowRef<Plot | null>(null);
const isLoading = shallowRef(true);
const hasLoadError = shallowRef(false);
const name = shallowRef('');
const selectedLocation = shallowRef<PlotLocation | null>(null);
const nameError = shallowRef('');
const locationError = shallowRef('');
const showDeleteDialog = shallowRef(false);
const deleteTitleId = useId();
const deleteDescriptionId = useId();
const isMutating = computed(() => store.isUpdating || store.isDeleting);
const detailsRoute = computed(() => `/plots/${plotId}`);
let isActive = true;

onScopeDispose(() => {
  isActive = false;
});

watch(
  () => plotId,
  async (id, _previous, onCleanup) => {
    const request = { active: true };
    onCleanup(() => {
      request.active = false;
    });
    isLoading.value = true;
    hasLoadError.value = false;
    plot.value = null;
    showDeleteDialog.value = false;
    name.value = '';
    selectedLocation.value = null;
    nameError.value = '';
    locationError.value = '';
    try {
      const loaded = await useGardenRepository().getPlot(id);
      if (request.active) {
        plot.value = loaded;
        name.value = loaded?.name ?? '';
        selectedLocation.value = loaded
          ? structuredClone(loaded.location)
          : null;
      }
    } catch (error) {
      if (request.active) {
        console.error('Не удалось загрузить участок для редактирования', error);
        hasLoadError.value = true;
      }
    } finally {
      if (request.active) {
        isLoading.value = false;
      }
    }
  },
  { immediate: true },
);

async function submit(): Promise<void> {
  if (!plot.value || isMutating.value || showDeleteDialog.value) {
    return;
  }
  const normalizedName = name.value.trim();
  const location = selectedLocation.value;
  nameError.value = normalizedName ? '' : t('pages.editPlot.nameRequired');
  locationError.value = location ? '' : t('pages.editPlot.locationRequired');
  if (!normalizedName || !location) {
    return;
  }
  const updated = await store.updatePlot(plotId, {
    name: normalizedName,
    location: structuredClone(location),
  });
  if (updated) {
    await router.push(detailsRoute.value);
  }
}

async function confirmDelete(): Promise<void> {
  if (!plot.value || !showDeleteDialog.value || isMutating.value) {
    return;
  }

  const id = plot.value.id;
  const deleted = await store.deletePlot(id);
  if (deleted && isActive && id === plotId) {
    showDeleteDialog.value = false;
    await router.push('/garden');
  }
}

async function cancel(): Promise<void> {
  await router.push(detailsRoute.value);
}
</script>

<template>
  <div>
    <div v-if="isLoading" class="d-flex align-center ga-3 py-4">
      <v-progress-circular color="primary" indeterminate size="28" />
      <span>{{ $t('pages.editPlot.loading') }}</span>
    </div>
    <div v-else-if="hasLoadError">
      <v-alert type="error" variant="tonal" class="mb-4">
        {{ $t('pages.editPlot.loadError') }}
      </v-alert>
      <v-btn
        :to="detailsRoute"
        color="primary"
        prepend-icon="mdi-arrow-left"
        :min-height="44"
      >
        {{ $t('pages.editPlot.backToPlot') }}
      </v-btn>
    </div>
    <div v-else-if="!plot">
      <p class="mb-4">{{ $t('pages.editPlot.notFound') }}</p>
      <v-btn
        to="/garden"
        color="primary"
        prepend-icon="mdi-arrow-left"
        :min-height="44"
      >
        {{ $t('pages.editPlot.backToGarden') }}
      </v-btn>
    </div>
    <form v-else novalidate @submit.prevent="submit">
      <v-text-field
        v-model="name"
        :label="$t('pages.editPlot.nameLabel')"
        :error-messages="nameError"
        :disabled="isMutating"
        class="mb-2"
      />
      <PlotLocationSearch
        v-model="selectedLocation"
        :label="$t('pages.editPlot.locationLabel')"
        :error-message="locationError"
        :disabled="isMutating"
        @update:model-value="locationError = ''"
      />
      <p v-if="selectedLocation" class="plot-edit-wrap text-body-2 mb-4">
        {{ formatPlotLocation(selectedLocation) }}
      </p>
      <v-btn
        type="submit"
        block
        color="primary"
        size="large"
        :min-height="44"
        :loading="store.isUpdating"
        :disabled="isMutating || showDeleteDialog"
        class="mb-2"
      >
        {{ $t('pages.editPlot.submit') }}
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
        {{ $t('pages.editPlot.cancel') }}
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
            {{ $t('pages.editPlot.delete.action') }}
          </v-btn>
        </template>

        <v-card>
          <v-card-title :id="deleteTitleId" class="text-wrap">
            {{ $t('pages.editPlot.delete.title') }}
          </v-card-title>
          <v-card-text :id="deleteDescriptionId" class="plot-edit-wrap">
            {{ $t('pages.editPlot.delete.description', { name: plot.name }) }}
          </v-card-text>
          <v-card-actions class="flex-wrap">
            <v-btn
              :min-height="44"
              :disabled="store.isDeleting"
              @click="showDeleteDialog = false"
            >
              {{ $t('pages.editPlot.cancel') }}
            </v-btn>
            <v-btn
              color="error"
              :min-height="44"
              :loading="store.isDeleting"
              :disabled="isMutating"
              @click="confirmDelete"
            >
              {{ $t('pages.editPlot.delete.confirm') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </form>
  </div>
</template>

<style scoped>
.plot-edit-wrap {
  overflow-wrap: anywhere;
}
</style>
