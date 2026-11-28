import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('error notifications store', () => {
  it('shows an error and closes it', () => {
    const store = useErrorNotificationsStore();

    store.showError('notifications.errors.createPlot');

    expect(store.currentNotification).toEqual({
      id: 1,
      messageKey: 'notifications.errors.createPlot',
    });

    store.close();

    expect(store.currentNotification).toBeNull();
  });

  it('closes by id only when it matches the current notification', () => {
    const store = useErrorNotificationsStore();
    store.showError('notifications.errors.createPlot');
    const currentId = store.currentNotification?.id ?? 0;

    store.close(currentId + 1);

    expect(store.currentNotification?.id).toBe(currentId);

    store.close(currentId);

    expect(store.currentNotification).toBeNull();
  });

  it('replaces the current error with a new event', () => {
    const store = useErrorNotificationsStore();
    store.showError('notifications.errors.createPlot');
    const previousId = store.currentNotification?.id ?? 0;

    store.showError('notifications.errors.createPlant');

    expect(store.currentNotification).toEqual({
      id: previousId + 1,
      messageKey: 'notifications.errors.createPlant',
    });
  });

  it('creates a new event when the same error repeats', () => {
    const store = useErrorNotificationsStore();
    store.showError('notifications.errors.createPlot');
    const previousId = store.currentNotification?.id ?? 0;

    store.showError('notifications.errors.createPlot');

    expect(store.currentNotification?.id).toBe(previousId + 1);
  });

  it('clears only the error with the matching message key', () => {
    const store = useErrorNotificationsStore();
    store.showError('notifications.errors.createPlant');

    store.clearError('notifications.errors.createPlot');

    expect(store.currentNotification?.messageKey).toBe(
      'notifications.errors.createPlant',
    );

    store.clearError('notifications.errors.createPlant');

    expect(store.currentNotification).toBeNull();
  });
});
