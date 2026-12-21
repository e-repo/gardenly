import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import { VApp, VAutocomplete, VBtn } from 'vuetify/components';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import { MockGeocodingRepository } from '~/data/mock-geocoding-repository';
import type {
  GardenRepository,
  UpdatePlotInput,
  PlotLocation,
} from '~/domain/garden';
import type { GeocodingRepository } from '~/domain/geocoding';
import ru from '~/i18n/locales/ru.json';
import GardenOverview from '~/modules/plots/garden/components/GardenOverview.vue';
import PlotDetails from '~/modules/plots/plot-details/components/PlotDetails.vue';
import PlotEditForm from '~/modules/plots/plot-edit/components/PlotEditForm.vue';
import { usePlotsStore } from '~/modules/plots/garden/store';
import AppErrorNotification from '~/shared/components/AppErrorNotification.vue';
import DetailHeader from '~/shared/components/DetailHeader.vue';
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
  components: { AppErrorNotification, VApp },
  template: '<v-app><router-view /><AppErrorNotification /></v-app>',
});

enableAutoUnmount(afterEach);
vi.stubGlobal('visualViewport', {
  scale: 1,
  offsetLeft: 0,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

async function mountForm(
  repository: GardenRepository,
  plotId = 'dacha',
  settle = true,
) {
  gardenRepositoryRef.current = repository;
  geocodingRepositoryRef.current = new MockGeocodingRepository();
  const pinia = createPinia();
  setActivePinia(pinia);

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/garden',
        component: defineComponent({
          components: { GardenOverview },
          template: '<GardenOverview />',
        }),
      },
      { path: '/settings', component: { template: '<div />' } },
      { path: '/plots/new', component: { template: '<div />' } },
      {
        path: '/plots/:plotId',
        component: defineComponent({
          components: { PlotDetails },
          template: '<PlotDetails />',
        }),
      },
      {
        path: '/plots/:plotId/edit',
        component: defineComponent({
          components: { PlotEditForm },
          template: '<PlotEditForm :plot-id="$route.params.plotId" />',
        }),
      },
    ],
  });
  await router.push(`/plots/${plotId}/edit`);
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

  if (settle) {
    await flushPromises();
  }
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

async function openDeleteDialog(
  wrapper: Awaited<ReturnType<typeof mountForm>>['wrapper'],
) {
  const action = wrapper
    .findAll('button')
    .find((button) => button.text() === 'Удалить участок');
  if (!action) {
    throw new Error('Missing delete action');
  }
  await action.trigger('click');
  await flushPromises();
  const dialog = document.querySelector('[role="dialog"]');
  if (!dialog) {
    throw new Error('Missing delete dialog');
  }
  return dialog;
}

function dialogButton(dialog: Element, name: string): HTMLButtonElement {
  const button = Array.from(dialog.querySelectorAll('button')).find(
    (candidate) => candidate.textContent.trim() === name,
  );
  if (!button) {
    throw new Error(`Missing dialog button: ${name}`);
  }
  return button;
}

function headerBackButton(
  wrapper: Awaited<ReturnType<typeof mountForm>>['wrapper'],
) {
  return wrapper.getComponent(DetailHeader).getComponent(VBtn);
}

describe('PlotEditForm', () => {
  beforeEach(() => {
    gardenRepositoryRef.current = null;
    geocodingRepositoryRef.current = null;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows loading instead of partial fields', async () => {
    const repository = new MockGardenRepository();
    repository.getPlot = () => new Promise<never>(() => {});
    const { wrapper } = await mountForm(repository, 'dacha', false);
    expect(wrapper.findAll('h1')).toHaveLength(1);
    expect(wrapper.get('header h1').text()).toBe('Редактирование участка');
    expect(
      wrapper.get('header a[href="/plots/dacha"]').attributes('aria-label'),
    ).toBe('К участку');
    expect(wrapper.text()).toContain('Загружаем участок');
    expect(wrapper.text()).not.toContain('Удалить участок');
    expect(wrapper.find('form').exists()).toBe(false);
    wrapper.unmount();
  });

  it('renders a DetailHeader back arrow that returns to details without saving changes', async () => {
    const repository = new MockGardenRepository();
    const before = await repository.getPlot('dacha');
    const updatePlot = vi.spyOn(repository, 'updatePlot');
    const { wrapper, router } = await mountForm(repository);

    const header = wrapper.getComponent(DetailHeader);
    const back = headerBackButton(wrapper);
    expect(wrapper.findAll('h1')).toHaveLength(1);
    expect(header.get('h1').text()).toBe('Редактирование участка');
    expect(back.props('icon')).toBe('mdi-arrow-left');
    expect(back.props('minWidth')).toBe(44);
    expect(back.props('minHeight')).toBe(44);
    expect(back.props('active')).toBe(false);
    expect(back.props('disabled')).toBe(false);
    expect(header.get('a[href="/plots/dacha"]').attributes('aria-label')).toBe(
      'К участку',
    );

    await fillRequiredFields(wrapper);
    await header.get('a[href="/plots/dacha"]').trigger('click');
    await flushPromises();
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/plots/dacha');
    });
    expect(updatePlot).not.toHaveBeenCalled();
    expect(await repository.getPlot('dacha')).toEqual(before);
    wrapper.unmount();
  });

  it('prefills a full independent location without resetting its initial selection', async () => {
    const repository = new MockGardenRepository();
    const plot = await repository.getPlot('dacha');
    const { wrapper } = await mountForm(repository);
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe(
      'Дача',
    );
    expect(wrapper.text()).toContain(
      'Новая Усмань, Новоусманский район, Воронежская область, Россия',
    );
    const autocomplete = wrapper.findComponent(VAutocomplete);
    expect(autocomplete.props('modelValue')).toEqual(plot?.location);
    expect(autocomplete.props('modelValue')).not.toBe(plot?.location);
    expect((autocomplete.find('input').element as HTMLInputElement).value).toBe(
      'Новая Усмань',
    );
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(await repository.getPlot('dacha')).toEqual(plot);
    wrapper.unmount();
  });

  it('shows a contextual load error and a return to details without a notification', async () => {
    const repository = new MockGardenRepository();
    repository.getPlot = () => Promise.reject(new Error('private details'));
    const { wrapper } = await mountForm(repository);
    expect(wrapper.text()).toContain(
      'Не удалось загрузить участок для редактирования',
    );
    expect(wrapper.findAll('a[href="/plots/dacha"]')).toHaveLength(1);
    expect(
      wrapper.get('header a[href="/plots/dacha"]').attributes('aria-label'),
    ).toBe('К участку');
    expect(wrapper.text()).not.toContain('Удалить участок');
    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('private details');
    expect(useErrorNotificationsStore().currentNotification).toBeNull();
    wrapper.unmount();
  });

  it('shows not found instead of editable fields for an unknown plot', async () => {
    const repository = new MockGardenRepository();
    const updatePlot = vi.spyOn(repository, 'updatePlot');
    const { wrapper, router } = await mountForm(repository, 'unknown');
    expect(wrapper.text()).toContain('Участок не найден');
    expect(wrapper.text()).not.toContain('Удалить участок');
    expect(wrapper.findAll('a[href="/garden"]')).toHaveLength(1);
    const back = wrapper.get('header a[href="/garden"]');
    expect(back.attributes('aria-label')).toBe('К списку участков');
    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.find('button[type="submit"]').exists()).toBe(false);
    expect(updatePlot).not.toHaveBeenCalled();

    await back.trigger('click');
    await flushPromises();
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/garden');
    });
    wrapper.unmount();
  });

  it.each(['', '   '])(
    'rejects the empty name %j without changing stored data',
    async (name) => {
      const repository = new MockGardenRepository();
      const before = await repository.getPlot('dacha');
      const updatePlot = vi.spyOn(repository, 'updatePlot');
      const { wrapper } = await mountForm(repository);
      await wrapper.find('input').setValue(name);
      await wrapper.find('form').trigger('submit');
      expect(wrapper.text()).toContain('Введите название участка');
      expect(updatePlot).not.toHaveBeenCalled();
      expect(await repository.getPlot('dacha')).toEqual(before);
      wrapper.unmount();
    },
  );

  it('requires a fresh selection after editing the prefilled query', async () => {
    const repository = new MockGardenRepository();
    const updatePlot = vi.spyOn(repository, 'updatePlot');
    const { wrapper } = await mountForm(repository);
    const autocomplete = wrapper.findComponent(VAutocomplete);
    const input = autocomplete.find('input');
    (input.element as HTMLInputElement).focus();
    await input.setValue('Але');
    expect(autocomplete.props('modelValue')).toBeNull();
    await wrapper.find('form').trigger('submit');
    expect(wrapper.text()).toContain('Выберите локацию участка');
    expect(updatePlot).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it('blocks repeated saves and changing location until the request finishes', async () => {
    const repository = new MockGardenRepository();
    const updatePlot = vi.fn(() => new Promise<never>(() => {}));
    repository.updatePlot = updatePlot;
    const { wrapper } = await mountForm(repository);
    await wrapper.find('form').trigger('submit');
    await wrapper.find('form').trigger('submit');
    expect(
      wrapper.find('button[type="submit"]').attributes('disabled'),
    ).toBeDefined();
    expect(headerBackButton(wrapper).props('disabled')).toBe(true);
    expect(headerBackButton(wrapper).classes()).toContain('v-btn--disabled');
    expect(wrapper.findComponent(VAutocomplete).props('disabled')).toBe(true);
    expect(
      wrapper
        .findAll('button')
        .find((button) => button.text() === 'Удалить участок')
        ?.attributes('disabled'),
    ).toBeDefined();
    expect(updatePlot).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('sends normalized values and every administrative area, updates the same card and returns to details', async () => {
    const repository = new MockGardenRepository();
    const updatePlot = vi.spyOn(repository, 'updatePlot');
    const { wrapper, router } = await mountForm(repository);
    const store = usePlotsStore();
    await store.loadGarden();
    await wrapper.find('input').setValue('  Теплица  ');
    await selectLocation(wrapper);
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(updatePlot).toHaveBeenCalledWith('dacha', {
      name: 'Теплица',
      location: selectedLocation,
    });
    const payload = updatePlot.mock.calls[0]?.[1] as UpdatePlotInput;
    expect(payload.location).not.toBe(selectedLocation);
    expect(payload.location.administrativePath[0]).not.toBe(
      selectedLocation.administrativePath[0],
    );
    expect(store.plots[0]).toEqual({
      id: 'dacha',
      name: 'Теплица',
      location: selectedLocation,
    });
    expect(store.plots.map((plot) => plot.id)).toEqual(['dacha', 'home']);
    expect(store.weatherByPlotId['dacha']?.temperature).toBe(18);
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/plots/dacha');
    });
    wrapper.unmount();
  });

  it('cancels without saving changes', async () => {
    const repository = new MockGardenRepository();
    const before = await repository.getPlot('dacha');
    const updatePlot = vi.spyOn(repository, 'updatePlot');
    const { wrapper, router } = await mountForm(repository);
    await fillRequiredFields(wrapper);
    const cancel = wrapper
      .findAll('button')
      .find((button) => button.text() === 'Отмена');
    await cancel?.trigger('click');
    await flushPromises();
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/plots/dacha');
    });
    expect(updatePlot).not.toHaveBeenCalled();
    expect(await repository.getPlot('dacha')).toEqual(before);
    wrapper.unmount();
  });

  it('keeps the draft and stored values and shows only the common notification after failure', async () => {
    const repository = new MockGardenRepository();
    const before = await repository.getPlot('dacha');
    repository.updatePlot = () => Promise.reject(new Error('private details'));
    const { wrapper, router } = await mountForm(repository);
    await fillRequiredFields(wrapper);
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'Не удалось обновить участок. Попробуйте ещё раз.',
      );
    });
    expect(wrapper.find('form').find('.v-alert').exists()).toBe(false);
    expect(wrapper.find('form').text()).not.toContain(
      'Не удалось обновить участок',
    );
    expect(document.body.textContent).not.toContain('private details');
    expect(router.currentRoute.value.path).toBe('/plots/dacha/edit');
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe(
      'Теплица',
    );
    expect(wrapper.findComponent(VAutocomplete).props('modelValue')).toEqual(
      selectedLocation,
    );
    expect(await repository.getPlot('dacha')).toEqual(before);
    wrapper.unmount();
  });

  it('shows a localized confirmation for the saved name and cancels without requesting deletion', async () => {
    const repository = new MockGardenRepository();
    const deletePlot = vi.spyOn(repository, 'deletePlot');
    const { wrapper, router } = await mountForm(repository);
    await wrapper.find('input').setValue('Черновик');

    const dialog = await openDeleteDialog(wrapper);
    expect(dialog.textContent).toContain('Удалить участок?');
    expect(dialog.textContent).toContain(
      'Участок «Дача» и все его посадки исчезнут из приложения.',
    );
    expect(dialog.textContent).not.toMatch(
      /Черновик|\p{Extended_Pictographic}/u,
    );
    expect(deletePlot).not.toHaveBeenCalled();

    dialogButton(dialog, 'Отмена').click();
    await flushPromises();
    expect(deletePlot).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe('/plots/dacha/edit');
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe(
      'Черновик',
    );
    expect(await repository.getPlot('dacha')).not.toBeNull();
  });

  it('sends one delete request, blocks competing actions, then displays the remaining garden', async () => {
    const repository = new MockGardenRepository();
    const originalDelete = repository.deletePlot.bind(repository);
    const pending = Promise.withResolvers<undefined>();
    const deletePlot = vi
      .spyOn(repository, 'deletePlot')
      .mockReturnValueOnce(pending.promise);
    const updatePlot = vi.spyOn(repository, 'updatePlot');
    const { wrapper, router } = await mountForm(repository);
    await usePlotsStore().loadGarden();

    const dialog = await openDeleteDialog(wrapper);
    dialogButton(dialog, 'Удалить').click();
    await flushPromises();
    expect(dialogButton(dialog, 'Удалить').disabled).toBe(true);
    expect(dialogButton(dialog, 'Отмена').disabled).toBe(true);
    expect(headerBackButton(wrapper).props('disabled')).toBe(true);
    expect(headerBackButton(wrapper).classes()).toContain('v-btn--disabled');
    expect(
      wrapper.find('button[type="submit"]').attributes('disabled'),
    ).toBeDefined();
    dialogButton(dialog, 'Удалить').click();
    await wrapper.find('form').trigger('submit');
    expect(deletePlot).toHaveBeenCalledExactlyOnceWith('dacha');
    expect(updatePlot).not.toHaveBeenCalled();

    await originalDelete('dacha');
    pending.resolve(undefined);
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/garden');
      expect(wrapper.find('a[href="/plots/dacha"]').exists()).toBe(false);
      expect(wrapper.find('a[href="/plots/home"]').text()).toContain('Дом');
    });

    for (const path of ['/plots/dacha', '/plots/dacha/edit']) {
      await router.push(path);
      await flushPromises();
      expect(wrapper.text()).toContain('Участок не найден');
      expect(wrapper.text()).not.toMatch(
        /Удалить участок|Редактировать посадку|°C/,
      );
    }
  });

  it('keeps the last plot and its plants after a failure, then shows the empty garden after retry', async () => {
    const repository = new MockGardenRepository();
    await repository.deletePlot('home');
    const deletePlot = vi
      .spyOn(repository, 'deletePlot')
      .mockRejectedValueOnce(new Error('private details'));
    const plot = await repository.getPlot('dacha');
    const plant = await repository.getPlant('pear-lada');
    const { wrapper, router } = await mountForm(repository);
    const dialog = await openDeleteDialog(wrapper);

    dialogButton(dialog, 'Удалить').click();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'Не удалось удалить участок. Попробуйте ещё раз.',
      );
    });
    expect(dialog.textContent).not.toContain('Не удалось удалить участок');
    expect(document.body.textContent).not.toContain('private details');
    expect(await repository.getPlot('dacha')).toEqual(plot);
    expect(await repository.getPlant('pear-lada')).toEqual(plant);
    expect(router.currentRoute.value.path).toBe('/plots/dacha/edit');
    expect(dialogButton(dialog, 'Отмена').disabled).toBe(false);
    expect(dialogButton(dialog, 'Удалить').disabled).toBe(false);

    dialogButton(dialog, 'Удалить').click();
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/garden');
      expect(wrapper.text()).toContain('У вас пока нет участков');
      expect(wrapper.find('a[href="/plots/new"]').text()).toContain(
        'Добавить участок',
      );
    });
    expect(deletePlot).toHaveBeenCalledTimes(2);
    expect(useErrorNotificationsStore().currentNotification).toBeNull();
  });
});
