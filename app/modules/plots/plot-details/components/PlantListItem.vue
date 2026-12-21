<script setup lang="ts">
import type { Culture, Plant } from '~/domain/garden';
import { ageForm, plantAgeYears } from '~/modules/plots/plants';

const props = defineProps<{
  plant: Plant;
  culture: Culture;
}>();

const { t } = useI18n();

const title = computed(() =>
  [props.culture.name, props.plant.variety].filter(Boolean).join(' '),
);
const plantName = computed(() => props.plant.customName || title.value);
const historyRoute = computed(
  () =>
    `/plots/${encodeURIComponent(props.plant.plotId)}/history?plantId=${encodeURIComponent(props.plant.id)}`,
);
const editRoute = computed(
  () =>
    `/plots/${encodeURIComponent(props.plant.plotId)}/plants/${encodeURIComponent(props.plant.id)}/edit`,
);

const meta = computed(() => {
  const parts = [t('pages.plotDetails.quantity', { n: props.plant.quantity })];

  if (props.plant.plantedYear !== undefined) {
    const age = plantAgeYears(props.plant.plantedYear);
    parts.push(t(`pages.plotDetails.age.${ageForm(age)}`, { n: age }));
  }
  if (props.plant.locationNote) {
    parts.push(props.plant.locationNote);
  }

  return parts.join(' · ');
});
</script>

<template>
  <v-list-item class="px-0">
    <v-list-item-title class="plant-list-text text-blue-grey-darken-4">
      {{ title }}
    </v-list-item-title>
    <div v-if="props.plant.customName" class="plant-list-text text-body-2">
      {{ props.plant.customName }}
    </div>
    <v-list-item-subtitle class="plant-list-meta plant-list-text">
      {{ meta }}
    </v-list-item-subtitle>
    <template #append>
      <div class="d-flex align-center">
        <v-btn
          icon
          :to="historyRoute"
          :aria-label="
            $t('pages.plotDetails.plantHistory', { name: plantName })
          "
          aria-haspopup="dialog"
          variant="text"
          color="blue-grey-lighten-1"
          :width="44"
          :height="44"
          :min-width="44"
          :min-height="44"
        >
          <v-icon icon="mdi-history" :size="20" />
        </v-btn>
        <v-btn
          icon
          :to="editRoute"
          :aria-label="$t('pages.plotDetails.editPlant', { name: plantName })"
          aria-haspopup="dialog"
          variant="text"
          color="blue-grey-lighten-1"
          :width="44"
          :height="44"
          :min-width="44"
          :min-height="44"
        >
          <v-icon icon="mdi-pencil-outline" :size="20" />
        </v-btn>
      </div>
    </template>
  </v-list-item>
</template>

<style scoped>
.plant-list-text {
  white-space: normal;
  overflow-wrap: anywhere;
}

.plant-list-meta {
  display: block;
}
</style>
