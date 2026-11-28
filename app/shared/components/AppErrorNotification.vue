<script setup lang="ts">
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const errorNotifications = useErrorNotificationsStore();
const notifications = computed(() =>
  errorNotifications.currentNotification
    ? [errorNotifications.currentNotification]
    : [],
);

function onVisibilityChange(visible: boolean, id: number): void {
  if (!visible) {
    errorNotifications.close(id);
  }
}
</script>

<template>
  <v-snackbar
    v-for="notification in notifications"
    :key="notification.id"
    :model-value="true"
    :timeout="10000"
    color="red-lighten-3"
    variant="flat"
    location="top"
    class="error-notification text-red-darken-4"
    @update:model-value="onVisibilityChange($event, notification.id)"
  >
    <v-alert
      type="error"
      color="red-lighten-3"
      variant="flat"
      class="error-notification__alert text-red-darken-4"
    >
      {{ $t(notification.messageKey) }}
      <template #append>
        <v-btn
          :aria-label="$t('notifications.close')"
          icon="mdi-close"
          variant="text"
          class="error-notification__close"
          @click="errorNotifications.close()"
        />
      </template>
    </v-alert>
  </v-snackbar>
</template>

<style scoped>
.error-notification {
  top: env(safe-area-inset-top);
  max-width: calc(100vw - 32px);
  margin-inline: 16px;
}

.error-notification :deep(.v-snackbar__content) {
  padding: 0;
}

.error-notification__alert {
  width: 100%;
}

.error-notification__close {
  width: 44px;
  min-width: 44px;
  height: 44px;
}
</style>
