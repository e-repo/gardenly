import {
  DOMWrapper,
  enableAutoUnmount,
  flushPromises,
  mount,
} from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVuetify } from 'vuetify';
import { ru } from 'vuetify/locale';
import CalendarDateField from '~/shared/components/CalendarDateField.vue';

enableAutoUnmount(afterEach);

vi.stubGlobal('visualViewport', {
  scale: 1,
  offsetLeft: 0,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

function mountField() {
  return mount(CalendarDateField, {
    attachTo: document.body,
    props: { label: 'Дата', modelValue: '2024-02-29' },
    global: {
      stubs: { transition: false },
      plugins: [createVuetify({ locale: { locale: 'ru', messages: { ru } } })],
    },
  });
}

const calendar = '[role="dialog"][aria-label="Выбор даты"]';

describe('Calendar date field', () => {
  it('opens on the supplied day and closes without changing it after browsing', async () => {
    const wrapper = mountField();
    const input = wrapper.get('input');
    const body = new DOMWrapper(document.body);
    expect(input.element.value).toBe('29.02.2024');
    await input.trigger('keydown', { key: 'Enter' });
    await flushPromises();

    const dialog = body.get(calendar);
    expect(dialog.get('button[aria-pressed="true"]').text()).toBe('29');
    await dialog.get('button[aria-label="Следующий месяц"]').trigger('click');
    expect(dialog.text()).toContain('март');
    await dialog
      .findAll('button')
      .find((button) => button.text() === 'Закрыть')
      ?.trigger('click');
    await flushPromises();
    expect(wrapper.get('input').attributes('aria-expanded')).toBe('false');
    await vi.waitFor(() => {
      expect(body.find(calendar).exists()).toBe(false);
    });
    expect(document.activeElement).toBe(wrapper.get('input').element);
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    expect(input.element.value).toBe('29.02.2024');
  });

  it('returns the local calendar day as an ISO date and closes on selection', async () => {
    const wrapper = mountField();
    const body = new DOMWrapper(document.body);
    await wrapper.get('input').trigger('click');
    await flushPromises();
    await body
      .get(calendar)
      .get('button[aria-label*=" 1 февраля 2024"]')
      .trigger('click');
    await flushPromises();

    expect(wrapper.emitted('update:modelValue')).toEqual([['2024-02-01']]);
    expect(wrapper.get('input').attributes('aria-expanded')).toBe('false');
    await vi.waitFor(() => {
      expect(body.find(calendar).exists()).toBe(false);
    });
    expect(document.activeElement).toBe(wrapper.get('input').element);
  });
});
