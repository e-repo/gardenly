<script setup lang="ts">
import CareHistory from '~/modules/care-history/components/CareHistory.vue';

definePageMeta({ key: 'care-history' });
const route = useRoute();
const router = useRouter();
function selectPlot(id: string): void {
  void router.push(`/plots/${encodeURIComponent(id)}/history`);
}
</script>

<template>
  <div>
    <h1 class="text-h5 pb-5">{{ $t('pages.history.title') }}</h1>
    <CareHistory
      :plot-id="String(route.params.plotId)"
      @select-plot="selectPlot"
    />
  </div>
</template>
