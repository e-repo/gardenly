<script setup lang="ts">
defineProps<{
  title: string;
  subtitle?: string;
  subtitleIcon?: string;
  titleId?: string;
}>();

defineSlots<{
  leading?: () => unknown;
  trailing?: () => unknown;
}>();
</script>

<template>
  <header class="pb-5">
    <v-app-bar
      v-if="$slots.leading || $slots.trailing"
      tag="div"
      role="group"
      :aria-label="$t('navigation.detailActions')"
      flat
      color="background"
      border="b teal-lighten-3 opacity-100"
      density="prominent"
      :height="28"
    >
      <template v-if="$slots.leading" #prepend>
        <slot name="leading" />
      </template>
      <template v-if="$slots.trailing" #append>
        <slot name="trailing" />
      </template>
    </v-app-bar>
    <div class="detail-header__text text-left">
      <h1 :id="titleId" class="text-h6">{{ title }}</h1>
      <p
        v-if="subtitle"
        class="d-flex align-start ga-2 text-body-2 text-blue-grey-darken-2 mt-1"
      >
        <v-icon
          v-if="subtitleIcon"
          :icon="subtitleIcon"
          :size="20"
          color="primary"
          class="flex-shrink-0"
          aria-hidden="true"
        />
        <span>{{ subtitle }}</span>
      </p>
    </div>
  </header>
</template>

<style scoped>
.detail-header__text {
  overflow-wrap: anywhere;
}
</style>
