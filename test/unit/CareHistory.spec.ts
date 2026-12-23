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
import { VAutocomplete, VInfiniteScroll, VSelect } from 'vuetify/components';
import { ru as vuetifyRu } from 'vuetify/locale';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type {
  CareRecordsPage,
  GardenRepository,
  PlantsPage,
} from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
import CareRecordDialog from '~/modules/care-history/components/CareRecordDialog.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';
import CareHistoryCard from '~/modules/care-history/components/CareHistoryCard.vue';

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
async function mountHistory(
  repository: GardenRepository,
  plotId = 'dacha',
  initialPlantId?: string,
) {
  repositoryRef.current = repository;
  const plot = await repository.getPlot(plotId);
  if (!plot) throw new Error('Missing test plot');
  const wrapper = mount(CareHistoryCard, {
    props: { plot, initialPlantId },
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
  it('renders the plot timeline in local time and keeps records for deleted plants', async () => {
    const repo = new MockGardenRepository();
    await repo.deletePlant('cherry-molodezhnaya');
    const wrapper = await mountHistory(repo);
    const rows = wrapper.findAll('[role="listitem"]').map((row) => row.text());
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('11:30');
    expect(rows[0]).toContain('Обрезка');
    expect(rows[0]).toContain('Посадка недоступна');
    expect(rows[1]).toContain('Яблоня Антоновка');
    expect(rows[1]).toContain('Скор · 2 мл на 10 л воды');
    expect(rows[0]).not.toContain('Моя задача');
    expect(rows[1]).not.toContain('Моя задача');
    expect(rows[2]).toContain('Моя задача');
    expect(rows[2]).not.toMatch(/\d{2}:\d{2}/);
  });
  it('keeps the user task title and tag without enabling manual editing', async () => {
    const repo = new MockGardenRepository();
    const task = await repo.createTask({
      plotId: 'home',
      title: 'Подвязать малину',
      date: '2026-04-04',
    });
    await repo.completeTask(task.id, { performedAt: '2026-04-05T07:45:00Z' });
    const wrapper = await mountHistory(repo, 'home');
    const row = wrapper.get('[role="listitem"]');
    expect(row.text()).toContain(task.title);
    expect(row.text()).toContain('Моя задача');
    expect(row.text()).not.toContain('Редактировать');
  });
  it('shows empty history for a plot without records', async () => {
    const wrapper = await mountHistory(new MockGardenRepository(), 'home');
    expect(wrapper.text()).toContain('Здесь пока нет работ');
  });
  it('retries a failed first page in context', async () => {
    const repo = new MockGardenRepository();
    vi.spyOn(repo, 'getCareRecordsPage').mockRejectedValueOnce(new Error());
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
  it('distinguishes matching plant labels across pages in the filter, timeline and editor', async () => {
    const repo = new MockGardenRepository();
    await repo.createCareRecord('dacha', {
      type: 'feeding',
      plantId: 'apple-spartak-2',
      performedDate: '2025-03-01',
    });
    const wrapper = await mountHistory(repo);
    const filter = wrapper.getComponent(VAutocomplete);
    const options = [
      {
        value: 'apple-spartak',
        title: 'Яблоня Спартак · центр сада · 2020 г. · 2 шт.',
      },
      {
        value: 'apple-spartak-2',
        title: 'Яблоня Спартак · центр сада · 2017 г. · 1 шт.',
      },
    ];
    expect(filter.props('items')).toEqual(expect.arrayContaining(options));
    filter.vm.$emit('update:modelValue', 'apple-spartak-2');
    await flushPromises();
    expect(wrapper.get('[role="listitem"]').text()).toContain(
      options[1]?.title,
    );
    await openForm(wrapper, 'Редактировать');
    const editor = wrapper.getComponent(CareRecordDialog);
    const plant = editor.getComponent(VAutocomplete);
    expect(plant.props('modelValue')).toBe('apple-spartak-2');
    expect(plant.props('items')).toEqual(expect.arrayContaining(options));
  });

  it('distinguishes identical plants without a planting year', async () => {
    const repo = new MockGardenRepository();
    const plant = await repo.getPlant('apple-spartak');
    if (!plant) throw new Error('Missing plant');
    vi.spyOn(repo, 'getPlotPlants').mockResolvedValue({
      plants: ['first', 'second'].map((id) => ({
        ...plant,
        id,
        plantedYear: undefined,
      })),
    });
    const wrapper = await mountHistory(repo);
    expect(wrapper.getComponent(VAutocomplete).props('items')).toEqual(
      expect.arrayContaining([
        { value: 'first', title: 'Яблоня Спартак · центр сада · 2 шт. · №1' },
        { value: 'second', title: 'Яблоня Спартак · центр сада · 2 шт. · №2' },
      ]),
    );
  });

  it('combines a plant from a later page with a single day and clears the period independently', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const read = vi.spyOn(repo, 'getCareRecordsPage');
    const wrapper = await mountHistory(repo);
    const select = wrapper.getComponent(VAutocomplete);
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
    expect(wrapper.text()).toContain('Обрезка');
    expect(wrapper.text()).not.toContain('Скор');
    select.vm.$emit('update:modelValue', null);
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(3);
  });
  it('starts a new history without the previous filters', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const read = vi.spyOn(repo, 'getCareRecordsPage');
    const previous = await mountHistory(repo);
    previous
      .getComponent(VAutocomplete)
      .vm.$emit('update:modelValue', 'apple-antonovka');
    await applyDay(previous);
    previous.unmount();
    const wrapper = await mountHistory(repo, 'home');
    expect(read).toHaveBeenLastCalledWith(
      'home',
      expect.objectContaining({
        plantId: undefined,
        period: undefined,
      }),
    );
    expect(wrapper.getComponent(VAutocomplete).props('items')).toHaveLength(1);
  });

  it('opens with a preselected initialPlantId newest first and allows changing or clearing the filter', async () => {
    const repo = new MockGardenRepository();
    await repo.createCareRecord('dacha', {
      type: 'feeding',
      plantId: 'apple-antonovka',
      performedDate: '2025-03-01',
    });
    await repo.createCareRecord('dacha', {
      type: 'pruning',
      plantId: 'apple-antonovka',
      performedDate: '2026-05-10',
    });
    const read = vi.spyOn(repo, 'getCareRecordsPage');
    const wrapper = await mountHistory(repo, 'dacha', 'apple-antonovka');
    const select = wrapper.getComponent(VAutocomplete);
    expect(select.props('modelValue')).toBe('apple-antonovka');
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(
      'dacha',
      expect.objectContaining({
        plantId: 'apple-antonovka',
        period: undefined,
      }),
    );
    expect(
      wrapper
        .findAll('[role="listitem"] time')
        .map((el) => el.attributes('datetime')),
    ).toEqual(['2026-05-10', '2026-04-20T07:45:00Z', '2025-03-01']);

    select.vm.$emit('update:modelValue', 'cherry-molodezhnaya');
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(1);
    expect(wrapper.text()).toContain('Обрезка');

    select.vm.$emit('update:modelValue', null);
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(5);
  });

  it('falls back to all records when initialPlantId is unknown or belongs to another plot', async () => {
    const repo = new MockGardenRepository();
    const foreignPlant = await repo.createPlant({
      plotId: 'home',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
    });

    const unknownWrapper = await mountHistory(repo, 'dacha', 'unknown-plant');
    expect(
      unknownWrapper.getComponent(VAutocomplete).props('modelValue'),
    ).toBeNull();
    expect(unknownWrapper.findAll('[role="listitem"]')).toHaveLength(3);
    unknownWrapper.unmount();

    const foreignWrapper = await mountHistory(repo, 'dacha', foreignPlant.id);
    expect(
      foreignWrapper.getComponent(VAutocomplete).props('modelValue'),
    ).toBeNull();
    expect(foreignWrapper.findAll('[role="listitem"]')).toHaveLength(3);
  });

  it('syncs the filter when initialPlantId changes while open', async () => {
    const repo = new MockGardenRepository();
    const wrapper = await mountHistory(repo, 'dacha', 'apple-antonovka');
    expect(wrapper.getComponent(VAutocomplete).props('modelValue')).toBe(
      'apple-antonovka',
    );
    await wrapper.setProps({ initialPlantId: 'cherry-molodezhnaya' });
    await flushPromises();
    expect(wrapper.getComponent(VAutocomplete).props('modelValue')).toBe(
      'cherry-molodezhnaya',
    );
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(1);
    expect(wrapper.text()).toContain('Обрезка');

    await wrapper.setProps({ initialPlantId: 'missing-plant' });
    await flushPromises();
    expect(wrapper.getComponent(VAutocomplete).props('modelValue')).toBeNull();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(3);
  });
});

describe('History pagination', () => {
  async function pagedHistory() {
    const repo = new MockGardenRepository();
    for (let i = 0; i < 11; i++) {
      await repo.createCareRecord('dacha', {
        type: 'feeding',
        plantId: 'apple-antonovka',
        performedDate: '2025-03-01',
      });
    }
    const read = vi.spyOn(repo, 'getCareRecordsPage');
    const wrapper = await mountHistory(repo);
    wrapper
      .getComponent(VAutocomplete)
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
    const late = Promise.withResolvers<CareRecordsPage>();
    read.mockReturnValueOnce(late.promise);
    wrapper
      .getComponent(VInfiniteScroll)
      .vm.$emit('load', { side: 'end', done: vi.fn() });
    wrapper
      .getComponent(VAutocomplete)
      .vm.$emit('update:modelValue', 'cherry-molodezhnaya');
    await flushPromises();
    expect(read.mock.lastCall?.[1]?.pageToken).toBeUndefined();
    late.resolve({
      records: await new MockGardenRepository().getCareRecords('dacha'),
    });
    await flushPromises();
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(1);
    expect(wrapper.text()).toContain('Обрезка');
  });
  it('isolates pending plant and history requests across plots', async () => {
    const repo = new MockGardenRepository();
    const first = Promise.withResolvers<CareRecordsPage>();
    const plants = Promise.withResolvers<PlantsPage>();
    const read = vi
      .spyOn(repo, 'getCareRecordsPage')
      .mockReturnValueOnce(first.promise);
    vi.spyOn(repo, 'getPlotPlants').mockReturnValueOnce(plants.promise);
    const previous = await mountHistory(repo);
    previous.unmount();
    const wrapper = await mountHistory(repo, 'home');
    expect(read.mock.lastCall?.[0]).toBe('home');
    expect(read.mock.lastCall?.[1]?.pageToken).toBeUndefined();
    plants.resolve(await repo.getPlotPlants('dacha', { pageSize: 100 }));
    first.resolve({ records: await repo.getCareRecords('dacha') });
    await flushPromises();
    expect(wrapper.getComponent(VAutocomplete).props('items')).toHaveLength(1);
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
  it('requires a work type, rejects future or invalid dates and requires both treatment fields', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const create = vi.spyOn(repo, 'createCareRecord');
    const wrapper = await mountHistory(repo);
    const form = await openForm(wrapper);
    const editor = wrapper.getComponent(CareRecordDialog);
    expect(editor.getComponent(VSelect).props('items')).toEqual([
      { value: 'pruning', title: 'Обрезка' },
      { value: 'feeding', title: 'Подкормка' },
      { value: 'treatment', title: 'Обработка' },
      { value: 'transplanting', title: 'Пересадка' },
      { value: 'other', title: 'Другая работа' },
    ]);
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
    expect(form.find('input[type="time"],textarea').exists()).toBe(false);
    expect(create).not.toHaveBeenCalled();
    editor.getComponent(VSelect).vm.$emit('update:modelValue', 'pruning');
    await flushPromises();
    expect(form.text()).not.toContain('Дозировка');
  });

  it('keeps entered data on failure and removes only filters excluding the saved work', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const create = vi
      .spyOn(repo, 'createCareRecord')
      .mockRejectedValueOnce(new Error());
    const wrapper = await mountHistory(repo);
    wrapper
      .getComponent(VAutocomplete)
      .vm.$emit('update:modelValue', 'apple-antonovka');
    await applyDay(wrapper);
    const form = await openForm(wrapper);
    const dialog = wrapper.getComponent(CareRecordDialog);
    dialog.getComponent(VSelect).vm.$emit('update:modelValue', 'feeding');
    dialog.getComponent(VAutocomplete).vm.$emit('update:modelValue', null);
    await form.trigger('submit');
    await flushPromises();
    expect(useErrorNotificationsStore().currentNotification?.messageKey).toBe(
      'notifications.errors.saveCareRecord',
    );
    expect(form.text()).toContain('Подкормка');
    await form.trigger('submit');
    await flushPromises();
    expect(create).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain('Подкормка');
    expect(create).toHaveBeenLastCalledWith('dacha', {
      type: 'feeding',
      performedDate: '2026-04-25',
      plantId: undefined,
    });
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(4);
    expect(
      new DOMWrapper(document.body).find('[role="dialog"] form').exists(),
    ).toBe(false);
    expect(useErrorNotificationsStore().currentNotification).toBeNull();
  });

  it('only offers edits for confirmed manual records and preloads treatment values', async () => {
    vi.setSystemTime(new Date('2026-05-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const update = vi.spyOn(repo, 'updateCareRecord');
    const wrapper = await mountHistory(repo);
    expect(
      wrapper
        .findAll('[role="listitem"]')
        .map((row) => row.text().includes('Редактировать')),
    ).toEqual([false, false, true]);
    const form = await openForm(wrapper, 'Редактировать');
    expect(
      wrapper
        .getComponent(CareRecordDialog)
        .getComponent(VSelect)
        .props('items'),
    ).toEqual([
      { value: 'pruning', title: 'Обрезка' },
      { value: 'feeding', title: 'Подкормка' },
      { value: 'treatment', title: 'Обработка' },
      { value: 'transplanting', title: 'Пересадка' },
      { value: 'other', title: 'Другая работа' },
    ]);
    expect(form.text()).toContain('Обработка');
    expect(form.findAll('input').map((field) => field.element.value)).toEqual(
      expect.arrayContaining(['05.04.2026', 'Скор', '2 мл на 10 л воды']),
    );
    expect(form.find('input[type="time"],textarea').exists()).toBe(false);
    wrapper
      .getComponent<ComponentPublicInstance>({ name: 'CalendarDateField' })
      .vm.$emit('update:modelValue', '2026-05-20');
    await form.trigger('submit');
    await flushPromises();
    expect(update).toHaveBeenCalledWith(
      'dacha-manual-treatment-2026-04-05',
      expect.objectContaining({ performedDate: '2026-05-20' }),
    );
    expect(wrapper.get('[role="listitem"]').text()).toContain('Моя задача');
  });

  it('preserves a deleted plant link and date when retrying a type edit', async () => {
    vi.setSystemTime(new Date('2026-05-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const record = await repo.createCareRecord('dacha', {
      type: 'pruning',
      plantId: 'apple-antonovka',
      performedDate: '2026-05-21',
    });
    await repo.deletePlant('apple-antonovka');
    vi.spyOn(repo, 'updateCareRecord').mockRejectedValueOnce(new Error());
    const wrapper = await mountHistory(repo);
    const form = await openForm(wrapper, 'Редактировать');
    expect(form.text()).toContain('Посадка недоступна');
    wrapper
      .getComponent(CareRecordDialog)
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'feeding');
    await form.trigger('submit');
    await flushPromises();
    expect(form.text()).toContain('Подкормка');
    expect(wrapper.get('[role="listitem"]').text()).not.toContain('Подкормка');
    await form.trigger('submit');
    await flushPromises();
    expect((await repo.getCareRecords('dacha'))[0]).toEqual({
      ...record,
      type: 'feeding',
    });
    expect(wrapper.get('[role="listitem"]').text()).toContain('Подкормка');
  });

  it('retains the plant filter when only the new date is outside the period', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    await repo.createCareRecord('dacha', {
      type: 'pruning',
      plantId: 'apple-antonovka',
      performedDate: '2026-04-20',
    });
    const wrapper = await mountHistory(repo);
    wrapper
      .getComponent(VAutocomplete)
      .vm.$emit('update:modelValue', 'apple-antonovka');
    await applyDay(wrapper);
    const form = await openForm(wrapper, 'Редактировать');
    wrapper
      .getComponent<ComponentPublicInstance>({ name: 'CalendarDateField' })
      .vm.$emit('update:modelValue', '2026-04-19');
    await form.trigger('submit');
    await flushPromises();
    expect(wrapper.getComponent(VAutocomplete).props('modelValue')).toBe(
      'apple-antonovka',
    );
    expect(wrapper.find('button[aria-label="Очистить период"]').exists()).toBe(
      false,
    );
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(2);
  });

  it('prefills the selected plant filter in the creation form, allows changing it, and preserves edit mode', async () => {
    vi.setSystemTime(new Date('2026-04-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    const create = vi.spyOn(repo, 'createCareRecord');
    const wrapper = await mountHistory(repo, 'dacha', 'apple-antonovka');

    const form = await openForm(wrapper);
    const firstDialog = wrapper.getComponent(CareRecordDialog);
    expect(firstDialog.getComponent(VAutocomplete).props('modelValue')).toBe(
      'apple-antonovka',
    );
    firstDialog.getComponent(VSelect).vm.$emit('update:modelValue', 'feeding');
    await form.trigger('submit');
    await flushPromises();
    expect(create).toHaveBeenLastCalledWith('dacha', {
      type: 'feeding',
      performedDate: '2026-04-25',
      plantId: 'apple-antonovka',
    });
    expect(wrapper.getComponent(VAutocomplete).props('modelValue')).toBe(
      'apple-antonovka',
    );
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(2);

    const changedForm = await openForm(wrapper);
    const changedDialog = wrapper.getComponent(CareRecordDialog);
    expect(changedDialog.getComponent(VAutocomplete).props('modelValue')).toBe(
      'apple-antonovka',
    );
    changedDialog
      .getComponent(VSelect)
      .vm.$emit('update:modelValue', 'pruning');
    changedDialog
      .getComponent(VAutocomplete)
      .vm.$emit('update:modelValue', 'cherry-molodezhnaya');
    await changedForm.trigger('submit');
    await flushPromises();
    expect(create).toHaveBeenLastCalledWith('dacha', {
      type: 'pruning',
      performedDate: '2026-04-25',
      plantId: 'cherry-molodezhnaya',
    });
    expect(wrapper.getComponent(VAutocomplete).props('modelValue')).toBeNull();

    const emptyFilterForm = await openForm(wrapper);
    expect(
      wrapper
        .getComponent(CareRecordDialog)
        .getComponent(VAutocomplete)
        .props('modelValue'),
    ).toBeNull();
    await emptyFilterForm
      .findAll('button')
      .find((button) => button.text() === 'Отмена')
      ?.trigger('click');
    await flushPromises();

    const unlinkedRecord = await repo.createCareRecord('dacha', {
      type: 'feeding',
      performedDate: '2026-04-24',
    });
    const plot = await repo.getPlot('dacha');
    if (!plot) throw new Error('Missing test plot');
    const editorWrapper = mount(CareRecordDialog, {
      props: {
        plot,
        plants: new Map([['apple-antonovka', 'Яблоня Антоновка · у забора']]),
        record: unlinkedRecord,
        defaultPlantId: 'apple-antonovka',
      },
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
    expect(
      editorWrapper.getComponent(VAutocomplete).props('modelValue'),
    ).toBeNull();
  });
});

describe('Care plant search', () => {
  async function typeInAutocomplete(
    autocomplete: ReturnType<HistoryWrapper['getComponent']>,
    value: string,
    advanceMs = 0,
  ) {
    const input = autocomplete.get('input');
    await input.trigger('focus');
    await input.setValue(value);
    if (advanceMs > 0) {
      await vi.advanceTimersByTimeAsync(advanceMs);
    }
    await flushPromises();
  }

  it('loads only the first page of up to 100 plants once without scanning categories', async () => {
    const repo = new MockGardenRepository();
    const getPlotPlants = vi.spyOn(repo, 'getPlotPlants');
    const getSummaries = vi.spyOn(repo, 'getPlantCategorySummaries');
    const getByCategory = vi.spyOn(repo, 'getPlantsByPlotCategory');

    await mountHistory(repo);

    expect(getPlotPlants).toHaveBeenCalledTimes(1);
    expect(getPlotPlants).toHaveBeenCalledWith('dacha', { pageSize: 100 });
    expect(getSummaries).not.toHaveBeenCalled();
    expect(getByCategory).not.toHaveBeenCalled();
  });

  it('shows the min-characters hint only for 1-2 chars without searching, and hides it on empty or 3+ chars', async () => {
    vi.useFakeTimers();
    const repo = new MockGardenRepository();
    const getPlotPlants = vi.spyOn(repo, 'getPlotPlants');
    const wrapper = await mountHistory(repo);
    const autocomplete = wrapper.getComponent(VAutocomplete);
    const initialCount = (autocomplete.props('items') as unknown[]).length;

    await autocomplete.get('input').trigger('focus');
    await autocomplete.get('input').trigger('keydown', { key: 'ArrowDown' });
    await flushPromises();
    expect(document.body.textContent).not.toContain(
      'Продолжайте вводить — поиск начнётся от 3 символов',
    );

    await typeInAutocomplete(autocomplete, ' А ', 400);
    expect(getPlotPlants).toHaveBeenCalledTimes(1);
    expect((autocomplete.props('items') as unknown[]).length).toBe(
      initialCount,
    );
    expect(document.body.textContent).toContain(
      'Продолжайте вводить — поиск начнётся от 3 символов',
    );

    await typeInAutocomplete(autocomplete, 'Ан', 400);
    expect(getPlotPlants).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain(
      'Продолжайте вводить — поиск начнётся от 3 символов',
    );

    await typeInAutocomplete(autocomplete, 'Ант');
    expect(document.body.textContent).not.toContain(
      'Продолжайте вводить — поиск начнётся от 3 символов',
    );
    expect(getPlotPlants).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();
    expect(getPlotPlants).toHaveBeenCalledTimes(2);
    expect(getPlotPlants).toHaveBeenLastCalledWith('dacha', {
      query: 'Ант',
      pageSize: 100,
    });

    await typeInAutocomplete(autocomplete, '', 400);
    expect(getPlotPlants).toHaveBeenCalledTimes(2);
    expect((autocomplete.props('items') as unknown[]).length).toBe(
      initialCount,
    );
    expect(document.body.textContent).not.toContain(
      'Продолжайте вводить — поиск начнётся от 3 символов',
    );
  });

  it('debounces search across fields within the current plot and restores first page when shortened', async () => {
    vi.useFakeTimers();
    const repo = new MockGardenRepository();
    await repo.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      customName: 'Крыльцо у дома',
      plantedYear: 2026,
      locationNote: 'клумба у крыльца',
    });
    const getPlotPlants = vi.spyOn(repo, 'getPlotPlants');
    const wrapper = await mountHistory(repo);
    const autocomplete = wrapper.getComponent(VAutocomplete);
    const initialCount = (autocomplete.props('items') as unknown[]).length;

    await typeInAutocomplete(autocomplete, 'крыльц', 349);
    expect(getPlotPlants).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await flushPromises();
    expect(getPlotPlants).toHaveBeenCalledTimes(2);
    expect(getPlotPlants).toHaveBeenLastCalledWith('dacha', {
      query: 'крыльц',
      pageSize: 100,
    });
    expect(autocomplete.props('items')).toEqual([
      {
        value: 'rose-flamentants',
        title: 'Роза Фламентанц · клумба у крыльца',
      },
    ]);

    await typeInAutocomplete(autocomplete, '2026', 350);
    expect(autocomplete.props('items')).toEqual([
      {
        value: 'tomato-byche-serdtse',
        title: 'Томат Бычье сердце · грядка 1',
      },
    ]);

    await typeInAutocomplete(autocomplete, 'несуществующее', 350);
    expect(autocomplete.props('items')).toEqual([]);
    expect(autocomplete.props('noDataText')).toBe('Посадки не найдены');

    await typeInAutocomplete(autocomplete, '20', 350);
    expect((autocomplete.props('items') as unknown[]).length).toBe(
      initialCount,
    );
    expect(document.body.textContent).toContain(
      'Продолжайте вводить — поиск начнётся от 3 символов',
    );
  });

  it('finds and selects a plant beyond the first 100 in both filter and manual care form and resolves timeline labels', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-25T10:00:00Z'));
    const repo = new MockGardenRepository();
    for (let index = 0; index < 100; index += 1) {
      await repo.createPlant({
        plotId: 'dacha',
        cultureId: 'cherry',
        variety: 'Молодёжная',
        plantedYear: 2020,
      });
    }
    const distantPlant = await repo.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      customName: 'Дальняя яблоня',
      plantedYear: 2016,
      locationNote: 'дальний угол',
    });
    await repo.createCareRecord('dacha', {
      type: 'pruning',
      plantId: distantPlant.id,
      performedDate: '2026-05-24',
    });

    const getPlotPlants = vi.spyOn(repo, 'getPlotPlants');
    const createCareRecord = vi.spyOn(repo, 'createCareRecord');
    const wrapper = await mountHistory(repo);
    const filter = wrapper.getComponent(VAutocomplete);
    const initialItems = filter.props('items') as { value: string | null }[];
    expect(initialItems).toHaveLength(101);
    expect(initialItems.some((item) => item.value === distantPlant.id)).toBe(
      false,
    );
    expect(wrapper.get('[role="listitem"]').text()).toContain(
      'Дальняя яблоня · дальний угол',
    );

    await typeInAutocomplete(filter, 'Дальн', 350);
    expect(filter.props('items')).toEqual([
      { value: distantPlant.id, title: 'Дальняя яблоня · дальний угол' },
    ]);
    const callsAfterSearch = getPlotPlants.mock.calls.length;
    filter.vm.$emit('update:modelValue', distantPlant.id);
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();
    expect(getPlotPlants).toHaveBeenCalledTimes(callsAfterSearch);
    expect(filter.props('modelValue')).toBe(distantPlant.id);
    expect((filter.get('input').element as HTMLInputElement).value).toBe(
      'Дальняя яблоня · дальний угол',
    );
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(1);

    filter.vm.$emit('update:modelValue', null);
    await flushPromises();

    const form = await openForm(wrapper);
    const dialog = wrapper.getComponent(CareRecordDialog);
    const dialogPlant = dialog.getComponent(VAutocomplete);
    expect(
      (dialogPlant.props('items') as { value: string | null }[]).some(
        (item) => item.value === distantPlant.id,
      ),
    ).toBe(false);
    await typeInAutocomplete(dialogPlant, 'дальний угол', 350);
    expect(dialogPlant.props('items')).toEqual([
      { value: distantPlant.id, title: 'Дальняя яблоня · дальний угол' },
    ]);
    dialogPlant.vm.$emit('update:modelValue', distantPlant.id);
    dialog.getComponent(VSelect).vm.$emit('update:modelValue', 'feeding');
    await flushPromises();
    expect((dialogPlant.get('input').element as HTMLInputElement).value).toBe(
      'Дальняя яблоня · дальний угол',
    );
    await form.trigger('submit');
    await flushPromises();
    expect(createCareRecord).toHaveBeenLastCalledWith('dacha', {
      type: 'feeding',
      performedDate: '2026-05-25',
      plantId: distantPlant.id,
    });
    expect(wrapper.get('[role="listitem"]').text()).toContain(
      'Дальняя яблоня · дальний угол',
    );

    wrapper.unmount();
    const directWrapper = await mountHistory(repo, 'dacha', distantPlant.id);
    const directFilter = directWrapper.getComponent(VAutocomplete);
    expect(directFilter.props('modelValue')).toBe(distantPlant.id);
    expect((directFilter.get('input').element as HTMLInputElement).value).toBe(
      'Дальняя яблоня · дальний угол',
    );
    expect(directWrapper.findAll('[role="listitem"]')).toHaveLength(2);
  });

  it('ignores stale search responses when a newer query resolves first', async () => {
    vi.useFakeTimers();
    const repo = new MockGardenRepository();
    const wrapper = await mountHistory(repo);
    const first = Promise.withResolvers<PlantsPage>();
    const second = Promise.withResolvers<PlantsPage>();
    const apple = await repo.getPlant('apple-antonovka');
    const cherry = await repo.getPlant('cherry-molodezhnaya');
    if (!apple || !cherry) throw new Error('Missing mock plants');
    vi.spyOn(repo, 'getPlotPlants')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const autocomplete = wrapper.getComponent(VAutocomplete);
    await typeInAutocomplete(autocomplete, 'Ант', 350);
    await typeInAutocomplete(autocomplete, 'Мол', 350);

    second.resolve({ plants: [cherry] });
    await flushPromises();
    expect(autocomplete.props('items')).toEqual([
      { value: cherry.id, title: 'Вишня Молодёжная · у калитки' },
    ]);

    first.resolve({ plants: [apple] });
    await flushPromises();
    expect(autocomplete.props('items')).toEqual([
      { value: cherry.id, title: 'Вишня Молодёжная · у калитки' },
    ]);
  });

  it('shows a shared error notification on search failure without resetting the selected plant', async () => {
    vi.useFakeTimers();
    const repo = new MockGardenRepository();
    const wrapper = await mountHistory(repo, 'dacha', 'apple-antonovka');
    const autocomplete = wrapper.getComponent(VAutocomplete);
    vi.spyOn(repo, 'getPlotPlants').mockRejectedValueOnce(
      new Error('Backend failure'),
    );

    await typeInAutocomplete(autocomplete, 'Шок', 350);

    const notification = useErrorNotificationsStore().currentNotification;
    expect(notification?.messageKey).toBe('notifications.errors.searchPlants');
    expect(JSON.stringify(notification)).not.toContain('Backend failure');
    expect(autocomplete.props('modelValue')).toBe('apple-antonovka');

    await autocomplete.get('input').trigger('blur');
    await flushPromises();
    expect(autocomplete.props('modelValue')).toBe('apple-antonovka');
    expect((autocomplete.get('input').element as HTMLInputElement).value).toBe(
      'Яблоня Антоновка · у забора',
    );
  });

  it('clears the selected value and input text in one click via the clear action and restores the default label on blur', async () => {
    const repo = new MockGardenRepository();
    const wrapper = await mountHistory(repo, 'dacha', 'apple-antonovka');
    const autocomplete = wrapper.getComponent(VAutocomplete);
    const input = autocomplete.get('input');

    expect(autocomplete.props('clearable')).toBe(true);
    expect((input.element as HTMLInputElement).value).toBe(
      'Яблоня Антоновка · у забора',
    );

    const clear = autocomplete.get('[aria-label="Очистить Посадка"]');
    await clear.trigger('click');
    await flushPromises();

    expect(autocomplete.props('modelValue')).toBeNull();
    expect((input.element as HTMLInputElement).value).toBe('');
    expect(autocomplete.props('clearable')).toBe(false);
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(3);

    await input.trigger('blur');
    await flushPromises();
    expect((input.element as HTMLInputElement).value).toBe('Все посадки');
    expect(autocomplete.props('clearable')).toBe(true);
  });
});
