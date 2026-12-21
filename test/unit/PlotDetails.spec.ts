import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import { VApp, VBtn, VIcon } from 'vuetify/components';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type { GardenRepository, PlotLocation } from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
import PlotDetails from '~/modules/plots/plot-details/components/PlotDetails.vue';
import { usePlotCategoriesAccordionStore } from '~/modules/plots/plot-details/opened-category-store';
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
const scrollIntoViewMock = vi.fn();
window.HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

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

beforeEach(() => {
  localStorage.clear();
  scrollIntoViewMock.mockClear();
  repositoryRef.current = null;
  vi.setSystemTime(new Date('2026-11-22T12:00:00Z'));
});

afterEach(() => {
  localStorage.clear();
});

describe('PlotDetails', () => {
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

function expectPlantRowAction(
  wrapper: Awaited<ReturnType<typeof mountDetails>>,
  to: string,
  iconName: string,
): void {
  const action = wrapper
    .findAllComponents(VBtn)
    .find((button) => button.props('to') === to);
  if (!action) {
    throw new Error(`Missing plant row action for ${to}`);
  }
  expect(action.props('icon')).toBe(true);
  expect(action.props('variant')).toBe('text');
  expect(action.props('color')).toBe('blue-grey-lighten-1');
  expect(action.props('width')).toBe(44);
  expect(action.props('height')).toBe(44);
  expect(action.props('minWidth')).toBe(44);
  expect(action.props('minHeight')).toBe(44);
  const icon = action.getComponent(VIcon);
  expect(icon.props('icon')).toBe(iconName);
  expect(icon.props('size')).toBe(20);
}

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
    expect(editLink.attributes('aria-haspopup')).toBe('dialog');
    const actionsContainer = historyLink.element.parentElement;
    if (!actionsContainer) {
      throw new Error('Missing actions container');
    }
    expect(actionsContainer.classList.contains('d-flex')).toBe(true);
    expect(actionsContainer.classList.contains('align-center')).toBe(true);
    expect(
      [...actionsContainer.classList].some((cls) => /^g[acr]?-/.test(cls)),
    ).toBe(false);
    expect(
      section
        .findAll('a, [role="button"]')
        .filter((control) => control.element !== panel.element),
    ).toHaveLength(2);
    expect(section.findAll('.v-expansion-panel-text button')).toHaveLength(0);
    expect(section.text()).toContain('Тепличные томаты');
    expect(section.html()).not.toMatch(/\p{Extended_Pictographic}/u);

    expectPlantRowAction(wrapper, historyPath, 'mdi-history');
    expectPlantRowAction(wrapper, editPath, 'mdi-pencil-outline');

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

  it('reloads an expanded category without collapsing or scrolling after updating a plant', async () => {
    const wrapper = await mountDetails(new MockGardenRepository(), 'dacha');
    await flushPromises();
    const store = usePlotDetailsStore();
    const panel = wrapper
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Огород'));
    if (!panel) {
      throw new Error('Missing garden category');
    }
    await panel.trigger('click');
    await flushPromises();

    scrollIntoViewMock.mockClear();

    await store.updatePlant('tomato-byche-serdtse', {
      variety: 'Бычье сердце',
      quantity: 9,
      customName: 'Обновлённый томат',
    });
    await flushPromises();

    const active = wrapper.get('.v-expansion-panel--active');
    expect(active.text()).toContain('Огород');
    expect(active.text()).toContain('· 1');
    expect(active.text()).toContain('Обновлённый томат');
    expect(active.text()).toContain('9 шт.');
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
  });

  it('reloads an expanded category on delete and collapses when its last plant is removed', async () => {
    const repository = new MockGardenRepository();
    const wrapper = await mountDetails(repository, 'dacha');
    await flushPromises();
    const store = usePlotDetailsStore();

    const fruitPanel = wrapper
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Плодовые и ягодные культуры'));
    if (!fruitPanel) {
      throw new Error('Missing fruit category');
    }
    await fruitPanel.trigger('click');
    await flushPromises();

    scrollIntoViewMock.mockClear();

    const cherryLinkSelector =
      'a[href="/plots/dacha/plants/cherry-molodezhnaya/edit"]';
    expect(
      wrapper
        .get('.v-expansion-panel--active')
        .find(cherryLinkSelector)
        .exists(),
    ).toBe(true);

    const cherry = await repository.getPlant('cherry-molodezhnaya');
    if (!cherry) {
      throw new Error('Missing cherry plant');
    }
    await store.deletePlant(cherry);
    await flushPromises();

    const activeFruit = wrapper.get('.v-expansion-panel--active');
    expect(activeFruit.text()).toContain('Плодовые и ягодные культуры');
    expect(activeFruit.text()).toContain('· 31');
    expect(activeFruit.find(cherryLinkSelector).exists()).toBe(false);
    expect(scrollIntoViewMock).not.toHaveBeenCalled();

    const gardenPanel = wrapper
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Огород'));
    if (!gardenPanel) {
      throw new Error('Missing garden category');
    }
    await gardenPanel.trigger('click');
    await flushPromises();
    scrollIntoViewMock.mockClear();

    const tomato = await repository.getPlant('tomato-byche-serdtse');
    if (!tomato) {
      throw new Error('Missing tomato plant');
    }
    await store.deletePlant(tomato);
    await flushPromises();

    expect(wrapper.findAll('.v-expansion-panel--active')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('Огород');
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
  });
});

describe('PlotDetails accordion persistence', () => {
  it('restores the expanded category and loads its plants without scrolling on remount', async () => {
    const repository = new MockGardenRepository();
    const first = await mountDetails(repository, 'dacha');
    await flushPromises();

    const gardenPanel = first
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Огород'));
    if (!gardenPanel) {
      throw new Error('Missing garden category');
    }
    await gardenPanel.trigger('click');
    await flushPromises();
    first.unmount();

    scrollIntoViewMock.mockClear();

    const second = await mountDetails(repository, 'dacha');
    await flushPromises();

    const active = second.findAll('.v-expansion-panel--active');
    expect(active).toHaveLength(1);
    expect(active[0]?.text()).toContain('Огород');
    expect(active[0]?.text()).toContain('Томат Бычье сердце');
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
    second.unmount();
  });

  it('persists the collapsed state after collapsing an expanded category', async () => {
    const repository = new MockGardenRepository();
    const first = await mountDetails(repository, 'dacha');
    await flushPromises();

    const gardenPanel = first
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Огород'));
    if (!gardenPanel) {
      throw new Error('Missing garden category');
    }
    await gardenPanel.trigger('click');
    await flushPromises();
    await gardenPanel.trigger('click');
    await flushPromises();
    first.unmount();

    const second = await mountDetails(repository, 'dacha');
    await flushPromises();

    expect(second.findAll('.v-expansion-panel--active')).toHaveLength(0);
    expect(second.text()).not.toContain('Томат Бычье сердце');
    second.unmount();
  });

  it('stores expanded categories independently per plot', async () => {
    const repository = new MockGardenRepository();
    await repository.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      plantedYear: 2020,
    });

    const dachaFirst = await mountDetails(repository, 'dacha');
    await flushPromises();
    await dachaFirst
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Огород'))
      ?.trigger('click');
    await flushPromises();
    dachaFirst.unmount();

    const homeFirst = await mountDetails(repository, 'home');
    await flushPromises();
    expect(homeFirst.findAll('.v-expansion-panel--active')).toHaveLength(0);
    await homeFirst
      .findAll('.v-expansion-panel-title')
      .find((title) => title.text().includes('Цветы'))
      ?.trigger('click');
    await flushPromises();
    homeFirst.unmount();

    const dachaSecond = await mountDetails(repository, 'dacha');
    await flushPromises();
    expect(dachaSecond.get('.v-expansion-panel--active').text()).toContain(
      'Томат Бычье сердце',
    );
    dachaSecond.unmount();

    const homeSecond = await mountDetails(repository, 'home');
    await flushPromises();
    expect(homeSecond.get('.v-expansion-panel--active').text()).toContain(
      'Роза Фламентанц',
    );
    homeSecond.unmount();
  });

  it('falls back to collapsed and clears stale storage when the saved category is unavailable', async () => {
    const repository = new MockGardenRepository();
    await repository.deletePlant('tomato-byche-serdtse');
    localStorage.setItem(
      'gardenly.plotDetails.openedCategories',
      JSON.stringify({ dacha: 'vegetable-garden' }),
    );

    const wrapper = await mountDetails(repository, 'dacha');
    await flushPromises();

    expect(wrapper.findAll('.v-expansion-panel--active')).toHaveLength(0);
    expect(wrapper.text()).not.toContain('Не удалось загрузить');
    expect(
      usePlotCategoriesAccordionStore().getOpenedCategory('dacha'),
    ).toBeNull();
    expect(
      JSON.parse(
        localStorage.getItem('gardenly.plotDetails.openedCategories') ?? '{}',
      ),
    ).toEqual({});
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
