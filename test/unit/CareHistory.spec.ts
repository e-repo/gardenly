import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import {
  DOMWrapper,
  enableAutoUnmount,
  flushPromises,
  mount,
} from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import { createVuetify } from 'vuetify';
import { VAutocomplete, VInfiniteScroll } from 'vuetify/components';
import { ru as vuetifyRu } from 'vuetify/locale';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type {
  CareRecord,
  CareRecordsPage,
  GardenRepository,
  PlantsPage,
} from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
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
  it('renders the plot timeline in local time in read-only mode and keeps records for deleted plants', async () => {
    const repo = new MockGardenRepository();
    await repo.deletePlant('cherry-molodezhnaya');
    const wrapper = await mountHistory(repo);
    const rows = wrapper.findAll('[role="listitem"]').map((row) => row.text());
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('11:30');
    expect(rows[0]).toContain('Обрезка');
    expect(rows[0]).toContain('Посадка недоступна');
    expect(rows[1]).toContain('Яблоня Антоновка');
    expect(rows[1]).toContain('Скор · 2 мл на 10 л воды');
    expect(wrapper.text()).not.toContain('Моя задача');
    expect(wrapper.text()).not.toContain('Записать работу');
    expect(wrapper.text()).not.toContain('Редактировать');
  });
  it('shows a completed system task without user tag or edit action', async () => {
    const repo = new MockGardenRepository();
    await repo.completeTask('system-feed-beds', {
      performedAt: '2026-04-05T07:45:00Z',
    });
    const wrapper = await mountHistory(repo, 'home');
    const row = wrapper.get('[role="listitem"]');
    expect(row.text()).toContain('Подкормка');
    expect(row.text()).not.toContain('Моя задача');
    expect(row.text()).not.toContain('Редактировать');
    expect(wrapper.text()).not.toContain('Записать работу');
  });
  it('shows empty read-only history for a plot without records', async () => {
    const wrapper = await mountHistory(new MockGardenRepository(), 'home');
    expect(wrapper.text()).toContain(
      'Выполненных работ на этом участке пока нет.',
    );
    expect(wrapper.text()).not.toContain('Записать работу');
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
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(2);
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
  it('distinguishes matching plant labels across pages in the filter and timeline', async () => {
    const initial = await new MockGardenRepository().getCareRecords('dacha');
    const repo = new MockGardenRepository(undefined, undefined, undefined, {
      careRecords: [
        ...initial,
        {
          id: 'spartak-feeding',
          plotId: 'dacha',
          type: 'feeding',
          plantId: 'apple-spartak-2',
          performedDate: '2025-03-01',
          createdAt: '2025-03-01T08:00:00Z',
        },
      ],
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
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(2);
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
    const initial = await new MockGardenRepository().getCareRecords('dacha');
    const repo = new MockGardenRepository(undefined, undefined, undefined, {
      careRecords: [
        ...initial,
        {
          id: 'apple-feeding-old',
          plotId: 'dacha',
          type: 'feeding',
          plantId: 'apple-antonovka',
          performedDate: '2025-03-01',
          createdAt: '2025-03-01T08:00:00Z',
        },
        {
          id: 'apple-pruning-new',
          plotId: 'dacha',
          type: 'pruning',
          plantId: 'apple-antonovka',
          performedDate: '2026-05-10',
          createdAt: '2026-05-10T08:00:00Z',
        },
      ],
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
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(4);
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
    expect(unknownWrapper.findAll('[role="listitem"]')).toHaveLength(2);
    unknownWrapper.unmount();

    const foreignWrapper = await mountHistory(repo, 'dacha', foreignPlant.id);
    expect(
      foreignWrapper.getComponent(VAutocomplete).props('modelValue'),
    ).toBeNull();
    expect(foreignWrapper.findAll('[role="listitem"]')).toHaveLength(2);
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
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(2);
  });
});

describe('History pagination', () => {
  async function pagedHistory() {
    const initial = await new MockGardenRepository().getCareRecords('dacha');
    const extra: CareRecord[] = Array.from({ length: 11 }, (_, i) => ({
      id: `apple-paged-${String(i).padStart(2, '0')}`,
      plotId: 'dacha',
      type: 'feeding',
      plantId: 'apple-antonovka',
      performedDate: '2025-03-01',
      createdAt: '2025-03-01T08:00:00Z',
    }));
    const repo = new MockGardenRepository(undefined, undefined, undefined, {
      careRecords: [...initial, ...extra],
    });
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
    expect(wrapper.text()).toContain(
      'Выполненных работ на этом участке пока нет.',
    );
  });
});

type HistoryWrapper = Awaited<ReturnType<typeof mountHistory>>;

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

  it('finds and selects a plant beyond the first 100 in the filter and resolves timeline labels', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-25T10:00:00Z'));
    const initial = await new MockGardenRepository().getCareRecords('dacha');
    const repo = new MockGardenRepository(undefined, undefined, undefined, {
      careRecords: [
        ...initial,
        {
          id: 'distant-pruning',
          plotId: 'dacha',
          type: 'pruning',
          plantId: 'plant-101',
          performedDate: '2026-05-24',
          createdAt: '2026-05-24T08:00:00Z',
        },
      ],
    });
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
    expect(distantPlant.id).toBe('plant-101');

    const getPlotPlants = vi.spyOn(repo, 'getPlotPlants');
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

    wrapper.unmount();
    const directWrapper = await mountHistory(repo, 'dacha', distantPlant.id);
    const directFilter = directWrapper.getComponent(VAutocomplete);
    expect(directFilter.props('modelValue')).toBe(distantPlant.id);
    expect((directFilter.get('input').element as HTMLInputElement).value).toBe(
      'Дальняя яблоня · дальний угол',
    );
    expect(directWrapper.findAll('[role="listitem"]')).toHaveLength(1);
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
    expect(wrapper.findAll('[role="listitem"]')).toHaveLength(2);

    await input.trigger('blur');
    await flushPromises();
    expect((input.element as HTMLInputElement).value).toBe('Все посадки');
    expect(autocomplete.props('clearable')).toBe(true);
  });
});
