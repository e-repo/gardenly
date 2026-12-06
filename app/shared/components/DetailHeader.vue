<script setup lang="ts">
defineProps<{
  title: string;
  subtitle?: string;
  titleId?: string;
}>();

defineSlots<{
  leading?: () => unknown;
  trailing?: () => unknown;
}>();
</script>

<template>
  <header class="d-flex align-start ga-2 pb-5">
    <slot name="leading" />
    <div class="detail-header__text flex-grow-1 text-center pt-2">
      <h1 :id="titleId" class="text-h6">{{ title }}</h1>
      <p v-if="subtitle" class="text-body-2 text-blue-grey-darken-2 mt-1">
        {{ subtitle }}
      </p>
    </div>
    <slot name="trailing" />
  </header>
</template>

<style scoped>
.detail-header__text {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
