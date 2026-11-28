import { defineStore } from 'pinia';

interface ErrorNotification {
  id: number;
  messageKey: string;
}

export const useErrorNotificationsStore = defineStore(
  'error-notifications',
  () => {
    const currentNotification = shallowRef<ErrorNotification | null>(null);
    let nextNotificationId = 0;

    function showError(messageKey: string): void {
      nextNotificationId += 1;
      currentNotification.value = {
        id: nextNotificationId,
        messageKey,
      };
    }

    function clearError(messageKey: string): void {
      if (currentNotification.value?.messageKey === messageKey) {
        currentNotification.value = null;
      }
    }

    function close(id?: number): void {
      if (id === undefined || currentNotification.value?.id === id) {
        currentNotification.value = null;
      }
    }

    return {
      currentNotification: readonly(currentNotification),
      showError,
      clearError,
      close,
    };
  },
);
