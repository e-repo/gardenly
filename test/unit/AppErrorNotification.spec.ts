import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';
import { createVuetify } from 'vuetify';
import { VAlert, VApp, VSnackbar } from 'vuetify/components';
import ru from '~/i18n/locales/ru.json';
import AppErrorNotification from '~/shared/components/AppErrorNotification.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const NotificationTestHost = defineComponent({
  components: { AppErrorNotification, VApp },
  template: '<v-app><AppErrorNotification /></v-app>',
});

vi.stubGlobal('visualViewport', {
  scale: 1,
  offsetLeft: 0,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

async function mountNotification(
  messageKey = 'notifications.errors.createPlot',
) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useErrorNotificationsStore();
  store.showError(messageKey);

  const wrapper = mount(NotificationTestHost, {
    attachTo: document.body,
    global: {
      plugins: [
        pinia,
        createVuetify(),
        createI18n({ legacy: false, locale: 'ru', messages: { ru } }),
      ],
    },
  });
  await flushPromises();

  return { wrapper, store };
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('AppErrorNotification', () => {
  it('shows the localized message without exposing its message key', async () => {
    await mountNotification();

    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'Не удалось сохранить участок. Попробуйте ещё раз.',
      );
    });
    expect(document.body.textContent).not.toContain(
      'notifications.errors.createPlot',
    );
  });

  it('replaces the current message without stacking notifications', async () => {
    const { store } = await mountNotification();

    store.showError('notifications.errors.createPlant');
    await flushPromises();

    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'Не удалось сохранить посадку. Попробуйте ещё раз.',
      );
      expect(document.body.textContent).not.toContain(
        'Не удалось сохранить участок',
      );
    });
    expect(document.body.querySelectorAll('.v-alert')).toHaveLength(1);
  });

  it('uses one flat pastel error surface without a tonal alert or frame', async () => {
    const { wrapper } = await mountNotification();
    const snackbar = wrapper.findComponent(VSnackbar);
    const alert = wrapper.findComponent(VAlert);

    expect(snackbar.props('color')).toBe('red-lighten-3');
    expect(snackbar.props('variant')).toBe('flat');
    expect(document.querySelector('.error-notification')?.classList).toContain(
      'text-red-darken-4',
    );
    expect(alert.props('color')).toBe('red-lighten-3');
    expect(alert.props('variant')).toBe('flat');
    expect(alert.classes()).toContain('bg-red-lighten-3');
    expect(alert.classes()).toContain('text-red-darken-4');
    expect(alert.classes()).not.toContain('v-alert--variant-tonal');
  });

  it('shows at the top and clears the notification after 10 seconds', async () => {
    vi.useFakeTimers();
    const mounting = mountNotification();
    await vi.advanceTimersByTimeAsync(0);
    const { wrapper, store } = await mounting;
    const snackbar = wrapper.findComponent(VSnackbar);

    expect(snackbar.props('location')).toBe('top');
    expect(snackbar.props('timeout')).toBe(10000);
    expect(document.querySelector('.error-notification')?.classList).toContain(
      'v-snackbar--top',
    );

    await vi.advanceTimersByTimeAsync(9999);

    expect(store.currentNotification).not.toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    await nextTick();

    expect(snackbar.emitted('update:modelValue')).toContainEqual([false]);
    expect(store.currentNotification).toBeNull();
    expect(wrapper.findComponent(VSnackbar).exists()).toBe(false);
  });

  it('restarts the timeout when a new error replaces the current one', async () => {
    vi.useFakeTimers();
    const mounting = mountNotification();
    await vi.advanceTimersByTimeAsync(0);
    const { store } = await mounting;

    await vi.advanceTimersByTimeAsync(6000);
    store.showError('notifications.errors.createPlant');
    await nextTick();
    await vi.advanceTimersByTimeAsync(5999);

    expect(store.currentNotification?.messageKey).toBe(
      'notifications.errors.createPlant',
    );
    expect(document.body.textContent).toContain(
      'Не удалось сохранить посадку. Попробуйте ещё раз.',
    );

    await vi.advanceTimersByTimeAsync(4001);
    await nextTick();

    expect(store.currentNotification).toBeNull();
  });

  it('closes through an accessibly named action', async () => {
    const { store } = await mountNotification();
    await vi.waitFor(() => {
      expect(
        document.querySelector('button[aria-label="Закрыть уведомление"]'),
      ).not.toBeNull();
    });

    document
      .querySelector<HTMLButtonElement>(
        'button[aria-label="Закрыть уведомление"]',
      )
      ?.click();
    await flushPromises();

    expect(store.currentNotification).toBeNull();
    expect(document.body.textContent).not.toContain(
      'Не удалось сохранить участок',
    );
  });
});
