import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import { VApp, VAutocomplete } from 'vuetify/components';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import { MockGeocodingRepository } from '~/data/mock-geocoding-repository';
import type {
  GardenRepository,
  NewPlotInput,
  PlotLocation,
} from '~/domain/garden';
import type { GeocodingRepository } from '~/domain/geocoding';
import ru from '~/i18n/locales/ru.json';
import PlotCreateForm from '~/modules/plots/plot-create/components/PlotCreateForm.vue';
import { usePlotsStore } from '~/modules/plots/garden/store';
import AppErrorNotification from '~/shared/components/AppErrorNotification.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const { gardenRepositoryRef, geocodingRepositoryRef } = vi.hoisted(() => ({
  gardenRepositoryRef: { current: null as GardenRepository | null },
  geocodingRepositoryRef: { current: null as GeocodingRepository | null },
}));

mockNuxtImport('useGardenRepository', () => () => gardenRepositoryRef.current);
mockNuxtImport(
  'useGeocodingRepository',
  () => () => geocodingRepositoryRef.current,
);

const selectedLocation: PlotLocation = {
  geonameId: 100002,
  name: 'Александровка',
  country: 'Россия',
  countryCode: 'RU',
  administrativePath: [
    { name: 'Воронежская область', level: 1, kind: 'region' },
    { name: 'Рамонский район', level: 2, kind: 'district' },
  ],
  latitude: 51.85,
  longitude: 39.42,
  timezone: 'Europe/Moscow',
};

const FormTestHost = defineComponent({
  components: { AppErrorNotification, PlotCreateForm, VApp },
  template: '<v-app><PlotCreateForm /><AppErrorNotification /></v-app>',
});

vi.stubGlobal('visualViewport', {
  scale: 1,
  offsetLeft: 0,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

async function mountForm(repository: GardenRepository) {
  gardenRepositoryRef.current = repository;
  geocodingRepositoryRef.current = new MockGeocodingRepository();
  const pinia = createPinia();
  setActivePinia(pinia);

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/garden', component: { template: '<div />' } },
      { path: '/plots/new', component: { template: '<div />' } },
    ],
  });
  await router.push('/plots/new');
  await router.isReady();

  const wrapper = mount(FormTestHost, {
    attachTo: document.body,
    global: {
      plugins: [
        pinia,
        router,
        createVuetify(),
        createI18n({ legacy: false, locale: 'ru', messages: { ru } }),
      ],
    },
  });

  return { wrapper, router };
}

async function selectLocation(wrapper: ReturnType<typeof mount>) {
  wrapper
    .findComponent(VAutocomplete)
    .vm.$emit('update:modelValue', selectedLocation);
  await flushPromises();
}

async function fillRequiredFields(wrapper: ReturnType<typeof mount>) {
  await wrapper.find('input').setValue('Теплица');
  await selectLocation(wrapper);
}

describe('PlotCreateForm', () => {
  beforeEach(() => {
    gardenRepositoryRef.current = null;
    geocodingRepositoryRef.current = null;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('requires name and a selected location without calling the repository', async () => {
    const repository = new MockGardenRepository();
    const createPlot = vi.spyOn(repository, 'createPlot');
    const { wrapper } = await mountForm(repository);
    const errorNotifications = useErrorNotificationsStore();

    await wrapper.find('form').trigger('submit');

    expect(wrapper.text()).toContain('Введите название участка');
    expect(wrapper.text()).toContain('Выберите локацию участка');
    expect(createPlot).not.toHaveBeenCalled();
    expect(errorNotifications.currentNotification).toBeNull();
  });

  it('rejects a name consisting only of whitespace', async () => {
    const repository = new MockGardenRepository();
    const createPlot = vi.spyOn(repository, 'createPlot');
    const { wrapper } = await mountForm(repository);

    await wrapper.find('input').setValue('   ');
    await selectLocation(wrapper);
    await wrapper.find('form').trigger('submit');

    expect(wrapper.text()).toContain('Введите название участка');
    expect(createPlot).not.toHaveBeenCalled();
  });

  it('rejects a location reset after selection instead of sending the query', async () => {
    const repository = new MockGardenRepository();
    const createPlot = vi.spyOn(repository, 'createPlot');
    const { wrapper } = await mountForm(repository);
    await fillRequiredFields(wrapper);

    const input = wrapper.findComponent(VAutocomplete).find('input');
    (input.element as HTMLInputElement).focus();
    await input.setValue('Але');
    await wrapper.find('form').trigger('submit');

    expect(wrapper.text()).toContain('Выберите локацию участка');
    expect(createPlot).not.toHaveBeenCalled();
  });

  it('blocks repeated submission and location changes while saving', async () => {
    const repository = new MockGardenRepository();
    const createPlot = vi.fn(() => new Promise<never>(() => {}));
    repository.createPlot = createPlot;
    const { wrapper } = await mountForm(repository);
    await fillRequiredFields(wrapper);

    await wrapper.find('form').trigger('submit');
    await wrapper.find('form').trigger('submit');

    const submit = wrapper.find('button[type="submit"]');
    expect(submit.attributes('disabled')).toBeDefined();
    expect(wrapper.findComponent(VAutocomplete).props('disabled')).toBe(true);
    expect(createPlot).toHaveBeenCalledTimes(1);
  });

  it('creates a plot with the full independent location and returns to /garden', async () => {
    const repository = new MockGardenRepository();
    const createPlot = vi.spyOn(repository, 'createPlot');
    const { wrapper, router } = await mountForm(repository);
    const store = usePlotsStore();

    await wrapper.find('input').setValue('  Теплица  ');
    await selectLocation(wrapper);
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(createPlot).toHaveBeenCalledWith({
      name: '  Теплица  ',
      location: selectedLocation,
    });
    const input = createPlot.mock.calls[0]?.[0] as NewPlotInput;
    expect(input.location).not.toBe(selectedLocation);
    expect(input.location).toEqual(selectedLocation);

    const created = store.plots.at(-1);
    expect(created?.name).toBe('Теплица');
    expect(created?.location).toEqual(selectedLocation);
    expect(store.weatherByPlotId[created?.id ?? '']).toBeNull();
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/garden');
    });
  });

  it('returns to /garden on cancel without creating a plot', async () => {
    const repository = new MockGardenRepository();
    const createPlot = vi.spyOn(repository, 'createPlot');
    const { wrapper, router } = await mountForm(repository);

    const cancel = wrapper
      .findAll('button')
      .find((button) => button.text() === 'Отмена');
    await cancel?.trigger('click');
    await flushPromises();

    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/garden');
    });
    expect(createPlot).not.toHaveBeenCalled();
  });

  it('shows an error and keeps entered values when saving fails', async () => {
    const repository = new MockGardenRepository();
    repository.createPlot = () => Promise.reject(new Error('fail'));
    const { wrapper, router } = await mountForm(repository);
    await fillRequiredFields(wrapper);

    await wrapper.find('form').trigger('submit');
    await flushPromises();

    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'Не удалось сохранить участок. Попробуйте ещё раз.',
      );
    });
    expect(wrapper.find('form').text()).not.toContain(
      'Не удалось сохранить участок',
    );
    expect(wrapper.find('form').find('.v-alert').exists()).toBe(false);
    expect(router.currentRoute.value.path).toBe('/plots/new');
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe(
      'Теплица',
    );
    expect(wrapper.findComponent(VAutocomplete).props('modelValue')).toEqual(
      selectedLocation,
    );
  });
});
