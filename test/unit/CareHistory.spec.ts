import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import {
  DOMWrapper,
  enableAutoUnmount,
  flushPromises,
  mount,
} from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentPublicInstance } from 'vue';
import { createI18n } from 'vue-i18n';
import { createVuetify } from 'vuetify';
import { VSelect, VInfiniteScroll } from 'vuetify/components';
import { ru as vuetifyRu } from 'vuetify/locale';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type {
  CareEventsPage,
  GardenRepository,
  PlantsPage,
} from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
import CareEventDialog from '~/modules/care-history/components/CareEventDialog.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';
import CareHistory from '~/modules/care-history/components/CareHistory.vue';

const repositoryRef = vi.hoisted(() => ({
  current: null as GardenRepository | null,
}));
mockNuxtImport('useGardenRepository', () => () => repositoryRef.current);
enableAutoUnmount(afterEach);
vi.stubGlobal('visualViewport', {
  scale: 1,
  offsetLeft: 0,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
afterEach(() => {
  vi.useRealTimers();
});
async function mountHistory(repository: GardenRepository, plotId = 'dacha') {
  repositoryRef.current = repository;
  const wrapper = mount(CareHistory, {
    props: { plotId },
    attachTo: document.body,
    global: {
      plugins: [
        createPinia(),
        createVuetify({
          locale: { locale: 'ru', messages: { ru: vuetifyRu } },
        }),
        createI18n({ legacy: false, locale: 'ru', messages: { ru } }),
      ],
    },
  });
  await flushPromises();
  return wrapper;
}

describe('Care history', () => {
  it('renders the plot timeline in local time and keeps events for deleted plants', async () => {
    const repo = new MockGardenRepository();
    await repo.deletePlant('cherry-molodezhnaya');
    const wrapper = await mountHistory(repo);
    const rows = wrapper.findAll('[role="listitem"]').map((row) => row.text());
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('11:30');
    expect(rows[0]).toContain('Осмотр');
    expect(rows[0]).toContain('Посадка недоступна');
    expect(rows[1]).toContain('Яблоня Антоновка');
    expect(rows[1]).toContain('Скор · 2 мл на 10 л воды');
    expect(rows[2]).toContain('Ручная запись');
  });
  it('distinguishes empty history from an unknown plot', async () => {
    const wrapper = await mountHistory(new MockGardenRepository(), 'home');
    expect(wrapper.text()).toContain('Здесь пока нет работ');
    await wrapper.setProps({ plotId: 'missing' });
    expect(wrapper.text()).toContain('Участок не найден');
    expect(wrapper.text()).not.toContain('Здесь пока нет работ');
  });
  it('retries a failed first page in context', async () => {
    const repo = new MockGardenRepository();
    vi.spyOn(repo, 'getCareEventsPage').mockRejectedValueOnce(new Error());
    const wrapper = await mountHistory(repo);
    expect(wrapper.get('[role="alert"]').text()).toBe(
      'Не удалось загрузить историю ухода.',
    );
    await wrapper
      .findAll('section button')
      .find((button) => button.text() === 'Повторить')
      ?.trigger('click');
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(3);
  });
});

async function applyDay(wrapper: Awaited<ReturnType<typeof mountHistory>>) {
  await wrapper.get('input[aria-haspopup="dialog"]').trigger('click');
  await flushPromises();
  const calendar = new DOMWrapper(document.body).get(
    '[role="dialog"][aria-label="Период"]',
  );
  await calendar.get('button[aria-label*=" 20 апреля 2026"]').trigger('click');
  await calendar
    .findAll('button')
    .find((button) => button.text() === 'Применить')
    ?.trigger('click');
  await flushPromises();
}

describe('History filters', () => {
  it('combines a plant from a later page with a single day and clears the period independently', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const read = vi.spyOn(repo, 'getCareEventsPage');
    const wrapper = await mountHistory(repo);
    const select = wrapper.getComponent(VSelect);
    expect(select.props('items')).toContainEqual({
      value: 'apple-antonovka',
      title: 'Яблоня Антоновка · у забора',
    });
    select.vm.$emit('update:modelValue', 'apple-antonovka');
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(1);
    await applyDay(wrapper);
    expect(read).toHaveBeenLastCalledWith(
      'dacha',
      expect.objectContaining({
        plantId: 'apple-antonovka',
        period: { start: '2026-04-20', end: '2026-04-20' },
      }),
    );
    expect(wrapper.text()).toContain('Скор');
    select.vm.$emit('update:modelValue', 'cherry-molodezhnaya');
    await flushPromises();
    expect(wrapper.text()).toContain('По выбранным фильтрам работ нет');
    await wrapper.get('button[aria-label="Очистить период"]').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Осмотр');
    expect(wrapper.text()).not.toContain('Скор');
    select.vm.$emit('update:modelValue', null);
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(3);
  });
  it('retains the period alone when the selected plot changes', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const read = vi.spyOn(repo, 'getCareEventsPage');
    const wrapper = await mountHistory(repo);
    wrapper
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'apple-antonovka');
    await applyDay(wrapper);
    await wrapper.setProps({ plotId: 'home' });
    await flushPromises();
    expect(read).toHaveBeenLastCalledWith(
      'home',
      expect.objectContaining({
        plantId: undefined,
        period: { start: '2026-04-20', end: '2026-04-20' },
      }),
    );
    expect(wrapper.getComponent(VSelect).props('items')).toHaveLength(1);
  });
});

describe('History pagination', () => {
  async function pagedHistory() {
    const repo = new MockGardenRepository();
    for (let i = 0; i < 11; i++) {
      await repo.createCareEvent('dacha', {
        type: 'watering',
        plantId: 'apple-antonovka',
        performedAt: '2025-03-01T10:00:00Z',
        note: String(i),
      });
    }
    const read = vi.spyOn(repo, 'getCareEventsPage');
    const wrapper = await mountHistory(repo);
    wrapper
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'apple-antonovka');
    await flushPromises();
    return { read, wrapper };
  }
  it('keeps visible rows on failure and retries the same filtered cursor', async () => {
    const { read, wrapper } = await pagedHistory();
    const done = vi.fn();
    const scroll = wrapper.getComponent(VInfiniteScroll);
    read.mockRejectedValueOnce(new Error());
    scroll.vm.$emit('load', { side: 'end', done });
    await flushPromises();
    expect(done).toHaveBeenCalledWith('error');
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(10);
    const failed = read.mock.lastCall;
    expect(failed?.[1]?.plantId).toBe('apple-antonovka');
    expect(failed?.[1]?.pageToken).toBeTruthy();
    scroll.vm.$emit('load', { side: 'end', done });
    await flushPromises();
    expect(read.mock.lastCall).toEqual(failed);
    expect(done).toHaveBeenLastCalledWith('empty');
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(12);
    expect(wrapper.findComponent(VInfiniteScroll).exists()).toBe(false);
  });
  it('discards a late continuation after a filter change', async () => {
    const { read, wrapper } = await pagedHistory();
    const late = Promise.withResolvers<CareEventsPage>();
    read.mockReturnValueOnce(late.promise);
    wrapper
      .getComponent(VInfiniteScroll)
      .vm.$emit('load', { side: 'end', done: vi.fn() });
    wrapper
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'cherry-molodezhnaya');
    await flushPromises();
    expect(read.mock.lastCall?.[1]?.pageToken).toBeUndefined();
    late.resolve({
      events: await new MockGardenRepository().getCareEvents('dacha'),
    });
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(1);
    expect(wrapper.text()).toContain('Осмотр');
  });
  it('isolates pending plant and history requests across plots', async () => {
    const repo = new MockGardenRepository();
    const first = Promise.withResolvers<CareEventsPage>();
    const plants = Promise.withResolvers<PlantsPage>();
    const read = vi
      .spyOn(repo, 'getCareEventsPage')
      .mockReturnValueOnce(first.promise);
    vi.spyOn(repo, 'getPlantsByPlotCategory').mockReturnValueOnce(
      plants.promise,
    );
    const wrapper = await mountHistory(repo);
    await wrapper.setProps({ plotId: 'home' });
    await flushPromises();
    expect(read.mock.lastCall?.[0]).toBe('home');
    expect(read.mock.lastCall?.[1]?.pageToken).toBeUndefined();
    plants.resolve(await repo.getPlantsByPlotCategory('dacha', 'fruit-berry'));
    first.resolve({ events: await repo.getCareEvents('dacha') });
    await flushPromises();
    expect(wrapper.getComponent(VSelect).props('items')).toHaveLength(1);
    expect(wrapper.text()).toContain('Здесь пока нет работ');
  });
});

type HistoryWrapper = Awaited<ReturnType<typeof mountHistory>>;
async function openForm(wrapper: HistoryWrapper, action = 'Записать работу') {
  const button = wrapper.findAll('button').find((btn) => btn.text() === action);
  if (!button) throw new Error('Action not found');
  await button.trigger('click');
  await flushPromises();
  return new DOMWrapper(document.body).get('[role="dialog"] form');
}

describe('Manual care form', () => {
  it('requires a work type, rejects future or invalid times and requires both treatment fields', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const create = vi.spyOn(repo, 'createCareEvent');
    const wrapper = await mountHistory(repo);
    const form = await openForm(wrapper);
    const editor = wrapper.getComponent(CareEventDialog);
    const date = editor.getComponent<ComponentPublicInstance>({
      name: 'CalendarDateField',
    });
    date.vm.$emit('update:modelValue', '2026-02-29');
    await form.trigger('submit');
    expect(form.text()).toContain('Выберите вид работы');
    expect(form.text()).toContain('Укажите корректную дату');
    date.vm.$emit('update:modelValue', '2026-04-26');
    editor.getComponent(VSelect).vm.$emit('update:modelValue', 'treatment');
    await form.trigger('submit');
    expect(form.text()).toContain('более раннюю дату');
    expect(form.text()).toContain('Укажите препарат');
    expect(form.text()).toContain('Укажите дозировку');
    date.vm.$emit('update:modelValue', '2026-04-25');
    await form.get('input[type="time"]').setValue('13:01');
    await form.trigger('submit');
    expect(form.text()).toContain('Время работы ещё не наступило');
    expect(create).not.toHaveBeenCalled();
    editor.getComponent(VSelect).vm.$emit('update:modelValue', 'pruning');
    await flushPromises();
    expect(form.text()).not.toContain('Дозировка');
  });

  it('keeps entered data on failure and removes only filters excluding the saved work', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const create = vi
      .spyOn(repo, 'createCareEvent')
      .mockRejectedValueOnce(new Error());
    const wrapper = await mountHistory(repo);
    wrapper
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'apple-antonovka');
    await applyDay(wrapper);
    const form = await openForm(wrapper);
    wrapper
      .getComponent(CareEventDialog)
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'watering');
    await form.get('textarea').setValue('После пересадки');
    await form.trigger('submit');
    await flushPromises();
    expect(useErrorNotificationsStore().currentNotification?.messageKey).toBe(
      'notifications.errors.saveCareEvent',
    );
    expect(form.get('textarea').element.value).toBe('После пересадки');
    expect(form.text()).toContain('Полив');
    await form.trigger('submit');
    await flushPromises();
    expect(create).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('После пересадки');
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(4);
    expect(
      new DOMWrapper(document.body).find('[role="dialog"] form').exists(),
    ).toBe(false);
    expect(useErrorNotificationsStore().currentNotification).toBeNull();
  });

  it('only offers edits for confirmed manual records and preloads treatment values', async () => {
    vi.setSystemTime(new Date('2026-05-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const update = vi.spyOn(repo, 'updateCareEvent');
    const wrapper = await mountHistory(repo);
    expect(
      wrapper
        .findAll('[role="listitem"]')
        .map((row) => row.text().includes('Редактировать')),
    ).toEqual([false, false, true]);
    const form = await openForm(wrapper, 'Редактировать');
    expect(form.text()).toContain('Обработка');
    expect(form.findAll('input').map((field) => field.element.value)).toEqual(
      expect.arrayContaining([
        '05.04.2026',
        '12:15',
        'Скор',
        '2 мл на 10 л воды',
      ]),
    );
    expect(form.get('textarea').element.value).toContain('Ручная запись');
    wrapper
      .getComponent<ComponentPublicInstance>({ name: 'CalendarDateField' })
      .vm.$emit('update:modelValue', '2026-05-20');
    await form.trigger('submit');
    await flushPromises();
    expect(update).toHaveBeenCalledWith(
      'dacha-manual-treatment-2026-04-05',
      expect.objectContaining({ performedAt: '2026-05-20T09:15:00Z' }),
    );
    expect(wrapper.get('[role="listitem"]').text()).toContain('Ручная запись');
  });

  it('preserves a deleted plant link and exact instant when retrying a note edit', async () => {
    vi.setSystemTime(new Date('2026-05-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const event = await repo.createCareEvent('dacha', {
      type: 'pruning',
      plantId: 'apple-antonovka',
      performedAt: '2026-05-21T08:13:52Z',
    });
    await repo.deletePlant('apple-antonovka');
    vi.spyOn(repo, 'updateCareEvent').mockRejectedValueOnce(new Error());
    const wrapper = await mountHistory(repo);
    const form = await openForm(wrapper, 'Редактировать');
    expect(form.text()).toContain('Посадка недоступна');
    await form.get('textarea').setValue('Заметка');
    await form.trigger('submit');
    await flushPromises();
    expect(form.get('textarea').element.value).toBe('Заметка');
    expect(wrapper.get('[role="listitem"]').text()).not.toContain('Заметка');
    await form.trigger('submit');
    await flushPromises();
    expect((await repo.getCareEvents('dacha'))[0]).toEqual({
      ...event,
      note: 'Заметка',
    });
    expect(wrapper.get('[role="listitem"]').text()).toContain('Заметка');
  });

  it('retains the plant filter when only the new date is outside the period', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    await repo.createCareEvent('dacha', {
      type: 'pruning',
      plantId: 'apple-antonovka',
      performedAt: '2026-04-20T09:00:00Z',
    });
    const wrapper = await mountHistory(repo);
    wrapper
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'apple-antonovka');
    await applyDay(wrapper);
    const form = await openForm(wrapper, 'Редактировать');
    wrapper
      .getComponent<ComponentPublicInstance>({ name: 'CalendarDateField' })
      .vm.$emit('update:modelValue', '2026-04-19');
    await form.trigger('submit');
    await flushPromises();
    expect(wrapper.getComponent(VSelect).props('modelValue')).toBe(
      'apple-antonovka',
    );
    expect(wrapper.find('button[aria-label="Очистить период"]').exists()).toBe(
      false,
    );
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(2);
  });
});
