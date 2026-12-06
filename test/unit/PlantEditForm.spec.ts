import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import { VApp, VSelect, VTextField } from 'vuetify/components';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type { GardenRepository } from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
import { usePlotDetailsStore } from '~/modules/plots/plot-details/store';
import PlantEditForm from '~/modules/plots/plant-edit/components/PlantEditForm.vue';
import AppErrorNotification from '~/shared/components/AppErrorNotification.vue';

const { repositoryRef } = vi.hoisted(() => ({
  repositoryRef: { current: null as GardenRepository | null },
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

const defaultPlantId = 'cherry-molodezhnaya';
const editPath = `/plots/dacha/plants/${defaultPlantId}/edit`;

const FormTestHost = defineComponent({
  components: { AppErrorNotification, PlantEditForm, VApp },
  props: {
    plotId: { type: String, required: true },
    plantId: { type: String, required: true },
  },
  template: `
    <v-app>
      <PlantEditForm :plot-id="plotId" :plant-id="plantId" />
      <AppErrorNotification />
    </v-app>
  `,
});

async function mountForm(
  repository: GardenRepository,
  { plotId = 'dacha', plantId = defaultPlantId } = {},
) {
  repositoryRef.current = repository;
  setActivePinia(createPinia());
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/plots/:plotId', component: { template: '<div />' } },
      {
        path: '/plots/:plotId/plants/:plantId/edit',
        component: { template: '<div />' },
      },
    ],
  });
  await router.push(`/plots/${plotId}/plants/${plantId}/edit`);
  const wrapper = mount(FormTestHost, {
    attachTo: document.body,
    props: { plotId, plantId },
    global: {
      plugins: [
        router,
        createVuetify(),
        createI18n({ legacy: false, locale: 'ru', messages: { ru } }),
      ],
    },
  });
  await flushPromises();
  return { wrapper, router, store: usePlotDetailsStore() };
}

function field(
  wrapper: Awaited<ReturnType<typeof mountForm>>['wrapper'],
  label: string,
) {
  const component = wrapper
    .findAllComponents(VTextField)
    .find((candidate) => candidate.props('label') === label);
  if (!component) {
    throw new Error(`Missing field: ${label}`);
  }
  return component.get('input');
}

function deleteAction(
  wrapper: Awaited<ReturnType<typeof mountForm>>['wrapper'],
) {
  const button = wrapper
    .findAll('form button')
    .find((candidate) => candidate.text() === 'Удалить растение');
  if (!button) {
    throw new Error('Missing delete action');
  }
  return button;
}

function dialogButton(name: string): HTMLButtonElement {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
  ].find((candidate) => candidate.textContent.trim() === name);
  if (!button) {
    throw new Error(`Missing dialog button: ${name}`);
  }
  return button;
}

describe('PlantEditForm', () => {
  it('shows the plant, its current values and its read-only context', async () => {
    const repository = new MockGardenRepository();
    await repository.updatePlant(defaultPlantId, {
      variety: 'Молодёжная',
      plantedYear: 2020,
      locationNote: 'у калитки',
      quantity: 2,
      customName: 'Моя вишня',
    });
    const { wrapper } = await mountForm(repository);

    const header = wrapper.get('header');
    expect(wrapper.findAll('h1')).toHaveLength(1);
    expect(header.get('h1').text()).toBe('Редактирование посадки');
    expect(header.get('p').text()).toBe('Дача · Вишня');
    expect(wrapper.get('form').text()).not.toContain('Дача · Вишня');
    const selects = wrapper.findAllComponents(VSelect);
    expect(selects.map((select) => select.props('label'))).toEqual(['Сорт']);
    expect(selects[0]?.props('modelValue')).toBe('Молодёжная');
    expect(field(wrapper, 'Год посадки').element.value).toBe('2020');
    expect(field(wrapper, 'Место внутри участка').element.value).toBe(
      'у калитки',
    );
    expect(field(wrapper, 'Количество').element.value).toBe('2');
    expect(field(wrapper, 'Пользовательское название').element.value).toBe(
      'Моя вишня',
    );
    expect(wrapper.findAll('form input')).toHaveLength(5);
  });

  it.each([{ plantId: 'missing' }, { plotId: 'missing' }, { plotId: 'home' }])(
    'hides plant details and actions for an invalid route: %j',
    async (route) => {
      const { wrapper } = await mountForm(new MockGardenRepository(), route);

      expect(wrapper.text()).toContain('Посадка не найдена');
      expect(wrapper.text()).not.toContain('Молодёжная');
      expect(wrapper.find('header p').exists()).toBe(false);
      expect(wrapper.find('form').exists()).toBe(false);
    },
  );

  it('shows loading and a local error when a required request fails', async () => {
    const repository = new MockGardenRepository();
    const request =
      Promise.withResolvers<
        Awaited<ReturnType<GardenRepository['getPlant']>>
      >();
    vi.spyOn(repository, 'getPlant').mockReturnValueOnce(request.promise);
    const { wrapper } = await mountForm(repository);

    expect(wrapper.get('[role="status"]').text()).toContain(
      'Загружаем посадку',
    );
    expect(wrapper.get('header h1').text()).toBe('Редактирование посадки');
    expect(wrapper.find('header p').exists()).toBe(false);
    expect(wrapper.find('form').exists()).toBe(false);
    request.reject(new Error('load failed'));
    await flushPromises();
    expect(wrapper.text()).toContain('Не удалось загрузить посадку');
    expect(wrapper.text()).not.toContain('Посадка не найдена');
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('saves all normalized fields and returns to the plot with the same category count', async () => {
    const repository = new MockGardenRepository();
    const { wrapper, router, store } = await mountForm(repository);
    await store.loadPlotDetails('dacha');
    const summaries = await repository.getPlantCategorySummaries('dacha');
    wrapper.getComponent(VSelect).vm.$emit('update:modelValue', 'Шоколадница');
    await field(wrapper, 'Год посадки').setValue('2019');
    await field(wrapper, 'Место внутри участка').setValue('  у дома  ');
    await field(wrapper, 'Количество').setValue('4');
    await field(wrapper, 'Пользовательское название').setValue(
      '  Садовая вишня  ',
    );

    await wrapper.get('form').trigger('submit');
    await flushPromises();

    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/plots/dacha');
    });
    expect(store.categorySummaries).toEqual(summaries);
    await expect(repository.getPlant(defaultPlantId)).resolves.toMatchObject({
      variety: 'Шоколадница',
      plantedYear: 2019,
      locationNote: 'у дома',
      quantity: 4,
      customName: 'Садовая вишня',
    });
  });

  it('clears every optional field and preserves the quantity', async () => {
    const repository = new MockGardenRepository();
    await repository.updatePlant(defaultPlantId, {
      variety: 'Молодёжная',
      plantedYear: 2020,
      locationNote: 'у калитки',
      customName: 'Моя вишня',
      quantity: 2,
    });
    const update = vi.spyOn(repository, 'updatePlant');
    const { wrapper } = await mountForm(repository);
    wrapper.getComponent(VSelect).vm.$emit('update:modelValue', '');
    await field(wrapper, 'Год посадки').setValue('');
    await field(wrapper, 'Место внутри участка').setValue(' ');
    await field(wrapper, 'Пользовательское название').setValue('');

    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(update).toHaveBeenCalledWith(defaultPlantId, {
      quantity: 2,
      variety: undefined,
      plantedYear: undefined,
      locationNote: undefined,
      customName: undefined,
    });
  });

  it.each([
    ['Количество', '0', 'Количество должно быть целым числом не меньше 1'],
    ['Количество', '1.5', 'Количество должно быть целым числом не меньше 1'],
    ['Количество', '', 'Количество должно быть целым числом не меньше 1'],
    [
      'Год посадки',
      String(new Date().getFullYear() + 1),
      'Введите корректный год посадки',
    ],
    ['Год посадки', '2020.5', 'Введите корректный год посадки'],
    [
      'Пользовательское название',
      'я',
      'Название должно содержать от 3 до 200 символов',
    ],
  ])('rejects invalid fields on save: %$', async (label, value, error) => {
    const repository = new MockGardenRepository();
    const update = vi.spyOn(repository, 'updatePlant');
    const { wrapper } = await mountForm(repository);

    await field(wrapper, label).setValue(value);
    await wrapper.get('form').trigger('submit');

    expect(wrapper.text()).toContain(error);
    expect(update).not.toHaveBeenCalled();
  });

  it('offers only catalog varieties and rejects a value from another culture', async () => {
    const repository = new MockGardenRepository();
    const update = vi.spyOn(repository, 'updatePlant');
    const { wrapper } = await mountForm(repository);
    const select = wrapper.getComponent(VSelect);
    expect(
      select.props('items')?.map((item: { title: string }) => item.title),
    ).toEqual(['Без сорта', 'Молодёжная', 'Шоколадница', 'Тургеневка']);

    select.vm.$emit('update:modelValue', 'Лада');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.text()).toContain('Выберите сорт из списка');
    expect(update).not.toHaveBeenCalled();
  });

  it.each([
    'form button[type="button"]',
    'header button[aria-label="К участку"]',
  ])(
    'returns to the plot without saving the draft using %s',
    async (action) => {
      const repository = new MockGardenRepository();
      const update = vi.spyOn(repository, 'updatePlant');
      const { wrapper, router } = await mountForm(repository);
      await field(wrapper, 'Количество').setValue('4');

      await wrapper.get(action).trigger('click');
      await flushPromises();

      await vi.waitFor(() => {
        expect(router.currentRoute.value.path).toBe('/plots/dacha');
      });
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('blocks a repeat submit and preserves the draft on save failure', async () => {
    const repository = new MockGardenRepository();
    const request =
      Promise.withResolvers<
        Awaited<ReturnType<GardenRepository['updatePlant']>>
      >();
    const update = vi
      .spyOn(repository, 'updatePlant')
      .mockReturnValueOnce(request.promise);
    const { wrapper, router, store } = await mountForm(repository);
    await field(wrapper, 'Пользовательское название').setValue('Моя вишня');

    await wrapper.get('form').trigger('submit');
    expect(
      wrapper.get('button[type="submit"]').attributes('disabled'),
    ).toBeDefined();
    expect(deleteAction(wrapper).attributes('disabled')).toBeDefined();
    expect(
      wrapper
        .get('header button[aria-label="К участку"]')
        .attributes('disabled'),
    ).toBeDefined();
    await wrapper.get('form').trigger('submit');
    expect(update).toHaveBeenCalledTimes(1);

    request.reject(new Error('save failed'));
    await flushPromises();

    expect(store.hasUpdateError).toBe(true);
    expect(router.currentRoute.value.path).toBe(editPath);
    expect(field(wrapper, 'Пользовательское название').element.value).toBe(
      'Моя вишня',
    );
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'Не удалось обновить посадку',
      );
    });
    expect(wrapper.get('form').text()).not.toContain(
      'Не удалось обновить посадку',
    );
  });

  it('provides localized form actions and avoids emoji', async () => {
    const { wrapper } = await mountForm(new MockGardenRepository());

    expect(
      wrapper.findAll('form button').map((button) => button.text()),
    ).toEqual(['Сохранить изменения', 'Отмена', 'Удалить растение']);
    expect(wrapper.text()).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('opens confirmation with the saved plant name and cancels without deleting', async () => {
    const repository = new MockGardenRepository();
    await repository.updatePlant(defaultPlantId, {
      quantity: 1,
      customName: 'Садовая вишня',
    });
    const remove = vi.spyOn(repository, 'deletePlant');
    const { wrapper, router } = await mountForm(repository);
    await field(wrapper, 'Пользовательское название').setValue('Черновик');

    await deleteAction(wrapper).trigger('click');

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Удалить растение?');
    expect(dialog?.textContent).toContain(
      'Посадка «Садовая вишня» будет удалена с участка.',
    );
    expect(dialog?.textContent).not.toContain('Черновик');
    expect(dialog?.textContent).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(remove).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe(editPath);

    dialogButton('Отмена').click();
    await flushPromises();

    expect(remove).not.toHaveBeenCalled();
    expect(router.currentRoute.value.path).toBe(editPath);
    expect(field(wrapper, 'Пользовательское название').element.value).toBe(
      'Черновик',
    );
    await expect(repository.getPlant(defaultPlantId)).resolves.not.toBeNull();
  });

  it('confirms once, blocks saving during deletion, and returns to the updated plot', async () => {
    const repository = new MockGardenRepository();
    const removePlant = repository.deletePlant.bind(repository);
    const request = Promise.withResolvers<undefined>();
    const remove = vi
      .spyOn(repository, 'deletePlant')
      .mockReturnValueOnce(request.promise);
    const update = vi.spyOn(repository, 'updatePlant');
    const { wrapper, router, store } = await mountForm(repository);
    await store.loadPlotDetails('dacha');
    await store.loadCategory('fruit-berry');
    await deleteAction(wrapper).trigger('click');

    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      'Вишня Молодёжная',
    );
    dialogButton('Удалить').click();
    await flushPromises();
    expect(dialogButton('Удалить').disabled).toBe(true);
    expect(dialogButton('Отмена').disabled).toBe(true);
    expect(
      wrapper
        .get('header button[aria-label="К участку"]')
        .attributes('disabled'),
    ).toBeDefined();
    expect(
      wrapper.get('button[type="submit"]').attributes('disabled'),
    ).toBeDefined();
    dialogButton('Удалить').click();
    await wrapper.get('form').trigger('submit');
    expect(remove).toHaveBeenCalledExactlyOnceWith(defaultPlantId);
    expect(update).not.toHaveBeenCalled();

    await removePlant(defaultPlantId);
    request.resolve(undefined);
    await flushPromises();

    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/plots/dacha');
    });
    expect(store.categorySummaries).toContainEqual({
      category: 'fruit-berry',
      count: 31,
    });
    await store.loadCategory('fruit-berry');
    expect(
      store.categoryPlants['fruit-berry']?.plants.some(
        ({ id }) => id === defaultPlantId,
      ),
    ).toBe(false);

    const reopened = await mountForm(repository);
    expect(reopened.wrapper.text()).toContain('Посадка не найдена');
    expect(reopened.wrapper.text()).not.toContain('Удалить растение');
  });

  it('keeps confirmation and the plot intact on error, and allows a retry', async () => {
    const repository = new MockGardenRepository();
    const lastPlant = await repository.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      plantedYear: 2020,
    });
    const remove = vi
      .spyOn(repository, 'deletePlant')
      .mockRejectedValueOnce(new Error('delete failed'));
    const { wrapper, router, store } = await mountForm(repository, {
      plotId: 'home',
      plantId: lastPlant.id,
    });
    await store.loadPlotDetails('home');
    await deleteAction(wrapper).trigger('click');
    dialogButton('Удалить').click();
    await flushPromises();

    const notification = 'Не удалось удалить посадку. Попробуйте ещё раз.';
    expect(document.body.textContent).toContain(notification);
    expect(
      document.querySelector('[role="dialog"]')?.textContent,
    ).not.toContain(notification);
    expect(dialogButton('Удалить').disabled).toBe(false);
    expect(dialogButton('Отмена').disabled).toBe(false);
    expect(router.currentRoute.value.path).toBe(
      `/plots/home/plants/${lastPlant.id}/edit`,
    );
    expect(store.categorySummaries).toEqual([{ category: 'flower', count: 1 }]);
    await expect(repository.getPlant(lastPlant.id)).resolves.toEqual(lastPlant);

    dialogButton('Удалить').click();
    await flushPromises();

    expect(remove).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe('/plots/home');
    });
    expect(store.categorySummaries).toEqual([]);
  });
});
