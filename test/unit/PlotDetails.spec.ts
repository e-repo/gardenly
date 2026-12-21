import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import { VApp, VBtn } from 'vuetify/components';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type { GardenRepository, PlotLocation } from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
import PlotDetails from '~/modules/plots/plot-details/components/PlotDetails.vue';
import { usePlotDetailsStore } from '~/modules/plots/plot-details/store';

const { repositoryRef } = vi.hoisted(() => ({
  repositoryRef: { current: null as GardenRepository | null },
}));

mockNuxtImport('useGardenRepository', () => () => repositoryRef.current);

class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal('IntersectionObserver', IntersectionObserverStub);
window.HTMLElement.prototype.scrollIntoView = vi.fn();

const DetailsTestHost = defineComponent({
  components: { PlotDetails, VApp },
  template: '<v-app><PlotDetails /></v-app>',
});

const emptyPathLocation: PlotLocation = {
  geonameId: 100006,
  name: 'Пустынь',
  country: 'Россия',
  countryCode: 'RU',
  administrativePath: [],
  latitude: 60.01,
  longitude: 30.01,
  timezone: 'Europe/Moscow',
};

async function mountDetails(repository: GardenRepository, plotId: string) {
  repositoryRef.current = repository;
  setActivePinia(createPinia());

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/plots/:plotId/history', component: { template: '<div />' } },
      { path: '/garden', component: { template: '<div />' } },
      { path: '/plots/:plotId', component: { template: '<div />' } },
      { path: '/plots/:plotId/edit', component: { template: '<div />' } },
      { path: '/plots/:plotId/plants/new', component: { template: '<div />' } },
      {
        path: '/plots/:plotId/plants/:plantId/edit',
        component: { template: '<div />' },
      },
    ],
  });
  await router.push(`/plots/${plotId}`);
  await router.isReady();

  return mount(DetailsTestHost, {
    global: {
      plugins: [
        router,
        createVuetify(),
        createI18n({ legacy: false, locale: 'ru', messages: { ru } }),
      ],
    },
  });
}

describe('PlotDetails', () => {
  beforeEach(() => {
    repositoryRef.current = null;
    vi.setSystemTime(new Date('2026-11-22T12:00:00Z'));
  });

  it('shows a loading indicator while data is loading', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');

    expect(wrapper.text()).toContain('Загружаем участок');
    expect(wrapper.find('.v-progress-circular').exists()).toBe(true);
  });

  it('renders header and collapsed category sections in fixed order', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');
    await flushPromises();

    const text = wrapper.text();
    const header = wrapper.get('header');
    const location =
      'Новая Усмань, Новоусманский район, Воронежская область, Россия';
    expect(wrapper.findAll('h1')).toHaveLength(1);
    expect(header.get('h1').text()).toBe('Дача');
    expect(header.get('p').text()).toBe(location);
    expect(text.split(location)).toHaveLength(2);
    expect(header.element.nextElementSibling?.textContent).toContain('+18 °C');
    expect(header.get('a[href="/garden"]').attributes('aria-label')).toBe(
      'К списку участков',
    );
    expect(
      header.get('a[href="/plots/dacha/edit"]').attributes('aria-label'),
    ).toBe('Редактирование участка');

    const sections = [
      'Плодовые и ягодные культуры',
      'Огород',
      'Лиственные и хвойные',
      'Цветы',
    ];
    const positions = sections.map((name) => text.indexOf(name));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions]).toEqual([...positions].sort((a, b) => a - b));

    expect(text).toContain('· 32');
    expect(wrapper.findAll('.v-expansion-panel--active')).toHaveLength(0);
    expect(text).not.toContain('Антоновка');
  });

  it('shows an empty administrative path without empty separators', async () => {
    const repository = new MockGardenRepository();
    const created = await repository.createPlot({
      name: 'Теплица',
      location: emptyPathLocation,
    });
    const wrapper = await mountDetails(repository, created.id);
    await flushPromises();

    expect(wrapper.text()).toContain('Пустынь, Россия');
    expect(wrapper.text()).not.toContain(', ,');
    expect(wrapper.text()).toContain('Погода пока недоступна');
  });

  it('loads category plants on first expand', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');
    await flushPromises();

    const titles = wrapper.findAll('.v-expansion-panel-title');
    await titles[0]?.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Вишня Молодёжная');
    expect(wrapper.text()).toContain('Груша Чижовская');
    expect(wrapper.text()).toContain('6 лет');
    expect(wrapper.text()).toContain('1 шт.');
    expect(wrapper.text()).toContain('у калитки');
  });

  it('collapses the previous section when another one expands', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');
    await flushPromises();

    const titles = wrapper.findAll('.v-expansion-panel-title');
    await titles[0]?.trigger('click');
    await flushPromises();
    await titles[1]?.trigger('click');
    await flushPromises();

    const active = wrapper.findAll('.v-expansion-panel--active');
    expect(active).toHaveLength(1);
    expect(active[0]?.text()).toContain('Огород');
    expect(wrapper.text()).toContain('Томат Бычье сердце');
  });

  it('shows an empty composition message for a plot without plants', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'home');
    await flushPromises();

    expect(wrapper.text()).toContain('Дом');
    expect(wrapper.text()).toContain('На этом участке пока нет посадок');
    expect(wrapper.findAll('.v-expansion-panel')).toHaveLength(0);
  });

  it('shows not found for an unknown plot', async () => {
    const wrapper = await mountDetails(
      new MockGardenRepository(),
      'missing-plot',
    );
    await flushPromises();

    expect(wrapper.text()).toContain('Участок не найден');
    expect(wrapper.find('a[href="/garden"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('Дача');
  });

  it('shows an error message instead of partial content', async () => {
    const repository = new MockGardenRepository();
    repository.getCultures = () => Promise.reject(new Error('fail'));
    const wrapper = await mountDetails(repository, 'dacha');
    await flushPromises();

    expect(wrapper.text()).toContain('Не удалось загрузить данные участка');
    expect(wrapper.findAll('.v-expansion-panel')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('Новая Усмань');
  });

  it('does not use emoji or unsupported controls', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');
    await flushPromises();

    await wrapper.findAll('.v-expansion-panel-title')[0]?.trigger('click');
    await flushPromises();

    expect(wrapper.html()).not.toMatch(
      /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u,
    );
    expect(wrapper.find('a[href="/plots/dacha/edit"]').exists()).toBe(true);
    expect(wrapper.text()).not.toContain('Удалить');
  });
});

describe('PlotDetails add plant', () => {
  it.each(['dacha', 'home'])(
    'opens history from the header and keeps plant creation below the content on %s',
    async (plotId) => {
      const wrapper = await mountDetails(new MockGardenRepository(), plotId);
      await flushPromises();

      const history = wrapper.get('header a[aria-label="История ухода"]');
      const add = wrapper.get(`a[href="/plots/${plotId}/plants/new"]`);
      expect(history.text()).toBe('');
      expect(history.attributes('aria-haspopup')).toBe('dialog');
      expect(history.attributes('href')).toBe(`/plots/${plotId}/history`);
      expect(wrapper.findAll('a[aria-label="История ухода"]')).toHaveLength(1);
      expect(
        history.element.nextElementSibling?.getAttribute('aria-label'),
      ).toBe('Редактирование участка');
      expect(add.text()).toContain('Добавить растение');
      await history.trigger('click');
      await flushPromises();
      expect(wrapper.vm.$router.currentRoute.value.path).toBe(
        `/plots/${plotId}/history`,
      );
    },
  );

  it('shows a created plant in its section with an updated count', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');
    await flushPromises();
    const store = usePlotDetailsStore();

    await store.createPlant({
      plotId: 'dacha',
      cultureId: 'tomato',
      variety: 'Сливка',
      plantedYear: 2020,
    });
    await flushPromises();
    await wrapper.findAll('.v-expansion-panel-title')[1]?.trigger('click');
    await flushPromises();

    const active = wrapper.find('.v-expansion-panel--active');
    expect(active.text()).toContain('Огород');
    expect(active.text()).toContain('· 2');
    expect(active.text()).toContain('Томат Сливка');
  });
});

describe('PlotDetails edit plot', () => {
  it('opens editing for the current plot with an accessible MDI action and a touch target', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'home');
    await flushPromises();
    const link = wrapper.find('a[href="/plots/home/edit"]');
    expect(link.attributes('aria-label')).toBe('Редактирование участка');
    const action = wrapper
      .findAllComponents(VBtn)
      .find((button) => button.props('to') === '/plots/home/edit');
    expect(action?.props('icon')).toBe('mdi-pencil-outline');
    expect(action?.props('minWidth')).toBe(44);
    expect(action?.props('minHeight')).toBe(44);
    await link.trigger('click');
    await flushPromises();
    expect(wrapper.vm.$router.currentRoute.value.path).toBe('/plots/home/edit');
  });
});

describe('PlotDetails edit plant', () => {
  it('exposes accessible history and edit actions for the plant and opens the edit route', async () => {
    const repository = new MockGardenRepository();
    const plantId = 'tomato-byche-serdtse';
    await repository.updatePlant(plantId, {
      variety: 'Бычье сердце',
      quantity: 5,
      customName: 'Тепличные томаты',
    });
    const wrapper = await mountDetails(repository, 'dacha');
    await flushPromises();
    const panel = wrapper
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Огород'));
    if (!panel) {
      throw new Error('Missing garden category');
    }
    await panel.trigger('click');
    await flushPromises();

    const historyPath = `/plots/dacha/history?plantId=${plantId}`;
    const editPath = `/plots/dacha/plants/${plantId}/edit`;
    const section = wrapper.get('.v-expansion-panel--active');
    const historyLink = section.get(`a[href="${historyPath}"]`);
    const editLink = section.get(`a[href="${editPath}"]`);
    expect(historyLink.attributes('aria-label')).toBe(
      'История ухода: Тепличные томаты',
    );
    expect(historyLink.attributes('aria-haspopup')).toBe('dialog');
    expect(historyLink.element.nextElementSibling).toBe(editLink.element);
    expect(editLink.attributes('aria-label')).toBe(
      'Редактировать посадку: Тепличные томаты',
    );
    expect(
      section
        .findAll('a, [role="button"]')
        .filter((control) => control.element !== panel.element),
    ).toHaveLength(2);
    expect(section.findAll('.v-expansion-panel-text button')).toHaveLength(0);
    expect(section.text()).toContain('Тепличные томаты');
    expect(section.html()).not.toMatch(/\p{Extended_Pictographic}/u);

    const historyAction = wrapper
      .findAllComponents(VBtn)
      .find((button) => button.props('to') === historyPath);
    expect(historyAction?.props('icon')).toBe('mdi-history');
    expect(historyAction?.props('minWidth')).toBe(44);
    expect(historyAction?.props('minHeight')).toBe(44);

    const editAction = wrapper
      .findAllComponents(VBtn)
      .find((button) => button.props('to') === editPath);
    expect(editAction?.props('icon')).toBe('mdi-pencil-outline');
    expect(editAction?.props('minWidth')).toBe(44);
    expect(editAction?.props('minHeight')).toBe(44);

    await editLink.trigger('click');
    await flushPromises();

    expect(wrapper.vm.$router.currentRoute.value.path).toBe(editPath);
  });

  it('opens plant history from the plant row using the plant title when custom name is absent', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');
    await flushPromises();
    const panel = wrapper
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Огород'));
    if (!panel) {
      throw new Error('Missing garden category');
    }
    await panel.trigger('click');
    await flushPromises();

    const plantId = 'tomato-byche-serdtse';
    const historyPath = `/plots/dacha/history?plantId=${plantId}`;
    const section = wrapper.get('.v-expansion-panel--active');
    const historyLink = section.get(`a[href="${historyPath}"]`);
    expect(historyLink.attributes('aria-label')).toBe(
      'История ухода: Томат Бычье сердце',
    );
    expect(historyLink.attributes('aria-haspopup')).toBe('dialog');

    await historyLink.trigger('click');
    await flushPromises();

    expect(wrapper.vm.$router.currentRoute.value.path).toBe(
      '/plots/dacha/history',
    );
    expect(wrapper.vm.$router.currentRoute.value.query).toEqual({ plantId });
  });
});
