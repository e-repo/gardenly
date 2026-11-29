import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, shallowRef, type PropType } from 'vue';
import { createI18n } from 'vue-i18n';
import { createVuetify } from 'vuetify';
import { VApp, VAutocomplete, VBtn, VListItem } from 'vuetify/components';
import { MockGeocodingRepository } from '~/data/mock-geocoding-repository';
import type { GeocodingRepository } from '~/domain/geocoding';
import type { PlotLocation } from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
import PlotLocationSearch from '~/shared/components/PlotLocationSearch.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const { repositoryRef } = vi.hoisted(() => ({
  repositoryRef: { current: null as GeocodingRepository | null },
}));

mockNuxtImport('useGeocodingRepository', () => () => repositoryRef.current);

const initialLocation: PlotLocation = {
  geonameId: 100001,
  name: 'Александровка',
  country: 'Россия',
  countryCode: 'RU',
  administrativePath: [
    { name: 'Воронежская область', level: 1, kind: 'region' },
    { name: 'Новоусманский район', level: 2, kind: 'district' },
  ],
  latitude: 51.62,
  longitude: 39.55,
  timezone: 'Europe/Moscow',
};

const LocationSearchTestHost = defineComponent({
  components: { PlotLocationSearch, VApp },
  props: {
    initialLocation: {
      type: Object as PropType<PlotLocation | null>,
      default: null,
    },
    errorMessage: { type: String, default: '' },
    disabled: { type: Boolean, default: false },
  },
  setup(props) {
    const location = shallowRef(props.initialLocation);
    return { location };
  },
  template: `
    <v-app>
      <PlotLocationSearch
        v-model="location"
        label="Локация"
        :error-message="errorMessage"
        :disabled="disabled"
      />
    </v-app>
  `,
});

vi.stubGlobal('visualViewport', {
  scale: 1,
  offsetLeft: 0,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

interface MountOptions {
  initialLocation?: PlotLocation | null;
  errorMessage?: string;
  disabled?: boolean;
  searchLocations?: GeocodingRepository['searchLocations'];
}

async function mountSearch(options: MountOptions = {}) {
  const repository = new MockGeocodingRepository();
  repositoryRef.current = {
    searchLocations:
      options.searchLocations ?? repository.searchLocations.bind(repository),
  };
  const pinia = createPinia();
  setActivePinia(pinia);

  const wrapper = mount(LocationSearchTestHost, {
    attachTo: document.body,
    props: {
      initialLocation: options.initialLocation ?? null,
      errorMessage: options.errorMessage ?? '',
      disabled: options.disabled ?? false,
    },
    global: {
      plugins: [
        pinia,
        createVuetify(),
        createI18n({ legacy: false, locale: 'ru', messages: { ru } }),
      ],
    },
  });
  await flushPromises();

  return wrapper;
}

function currentLocation(
  wrapper: ReturnType<typeof mount>,
): PlotLocation | null {
  return (wrapper.vm as unknown as { location: PlotLocation | null }).location;
}

async function search(
  wrapper: ReturnType<typeof mount>,
  value: string,
): Promise<void> {
  vi.useFakeTimers();
  const input = wrapper.findComponent(VAutocomplete).find('input');
  await input.trigger('focus');
  await input.setValue(value);
  await vi.advanceTimersByTimeAsync(400);
  await flushPromises();
}

async function selectResult(text: string): Promise<void> {
  const item = Array.from(
    document.querySelectorAll<HTMLElement>('.v-list-item'),
  ).find((candidate) => candidate.textContent.includes(text));
  expect(item, `Result containing ${text}`).toBeDefined();
  item?.click();
  await flushPromises();
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

describe('PlotLocationSearch', () => {
  it('distinguishes matching names by district, region and country', async () => {
    const wrapper = await mountSearch();

    await search(wrapper, 'Александровка');

    expect(document.body.textContent).toContain(
      'Новоусманский район, Воронежская область, Россия',
    );
    expect(document.body.textContent).toContain(
      'Рамонский район, Воронежская область, Россия',
    );
    expect(document.body.textContent).toContain(
      'Добринский район, Липецкая область, Россия',
    );

    await selectResult('Рамонский район');
    expect(currentLocation(wrapper)?.geonameId).toBe(100002);
    expect(currentLocation(wrapper)?.administrativePath).toHaveLength(2);
    expect(() => structuredClone(currentLocation(wrapper))).not.toThrow();
  });

  it('does not search again or reopen results after selecting from a partial query', async () => {
    const repository = new MockGeocodingRepository();
    const searchLocations = vi.spyOn(repository, 'searchLocations');
    const wrapper = await mountSearch({ searchLocations });

    await search(wrapper, 'Алекс');
    await selectResult('Рамонский район');
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();

    expect(searchLocations).toHaveBeenCalledTimes(1);
    expect(currentLocation(wrapper)?.geonameId).toBe(100002);
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(
      (
        wrapper.findComponent(VAutocomplete).find('input')
          .element as HTMLInputElement
      ).value,
    ).toBe('Александровка');
  });

  it('keeps a result with an empty path selectable without empty separators', async () => {
    const wrapper = await mountSearch();

    await search(wrapper, 'Пустынь');
    const item = Array.from(
      document.querySelectorAll<HTMLElement>('.v-list-item'),
    ).find((candidate) => candidate.textContent.includes('Пустынь'));

    expect(item?.textContent).toContain('Россия');
    expect(item?.textContent).not.toContain(', ,');
    expect(item?.textContent).not.toContain('нет данных');

    await selectResult('Пустынь');
    expect(currentLocation(wrapper)?.administrativePath).toEqual([]);
  });

  it('keeps an initial model value without searching or resetting it', async () => {
    const searchLocations = vi.fn().mockResolvedValue([]);
    const wrapper = await mountSearch({
      initialLocation,
      searchLocations,
    });
    vi.useFakeTimers();

    await vi.advanceTimersByTimeAsync(400);

    expect(searchLocations).not.toHaveBeenCalled();
    expect(currentLocation(wrapper)).toEqual(initialLocation);
    expect(
      (
        wrapper.findComponent(VAutocomplete).find('input')
          .element as HTMLInputElement
      ).value,
    ).toBe('Александровка');
  });

  it('resets v-model immediately when the user edits a selected query', async () => {
    const wrapper = await mountSearch();
    await search(wrapper, 'Александровка');
    await selectResult('Новоусманский район');
    expect(currentLocation(wrapper)?.geonameId).toBe(100001);

    const input = wrapper.findComponent(VAutocomplete).find('input');
    (input.element as HTMLInputElement).focus();
    await input.setValue('Але');

    expect(currentLocation(wrapper)).toBeNull();
    expect(
      (
        wrapper.findComponent(VAutocomplete).find('input')
          .element as HTMLInputElement
      ).value,
    ).toBe('Але');
  });

  it('keeps the selected location when the autocomplete loses focus', async () => {
    const wrapper = await mountSearch();
    await search(wrapper, 'Александровка');
    await selectResult('Новоусманский район');
    const input = wrapper.findComponent(VAutocomplete).find('input');

    await input.trigger('blur');
    await flushPromises();

    expect(currentLocation(wrapper)?.geonameId).toBe(100001);
    expect((input.element as HTMLInputElement).value).toBe('Александровка');
  });

  it('clears a selection through a localized 44px action', async () => {
    const wrapper = await mountSearch({ initialLocation });
    const clear = wrapper
      .findAllComponents(VBtn)
      .find((button) => button.attributes('aria-label') === 'Очистить локацию');

    expect(clear?.props('minWidth')).toBe(44);
    expect(clear?.props('minHeight')).toBe(44);
    expect(wrapper.text()).not.toContain('Изменить локацию');
    await clear?.trigger('click');

    expect(currentLocation(wrapper)).toBeNull();
    expect(
      (
        wrapper.findComponent(VAutocomplete).find('input')
          .element as HTMLInputElement
      ).value,
    ).toBe('');
  });

  it('shows loading without prematurely showing an empty result', async () => {
    let resolveSearch!: (locations: PlotLocation[]) => void;
    const searchLocations = vi.fn().mockImplementation(
      () =>
        new Promise<PlotLocation[]>((resolve) => {
          resolveSearch = resolve;
        }),
    );
    const wrapper = await mountSearch({ searchLocations });
    vi.useFakeTimers();
    const input = wrapper.findComponent(VAutocomplete).find('input');
    await input.trigger('focus');
    await input.setValue('Ал');
    await vi.advanceTimersByTimeAsync(400);

    expect(wrapper.findComponent(VAutocomplete).props('loading')).toBe(true);
    expect(wrapper.findComponent(VAutocomplete).props('noDataText')).toBe(
      'Ищем населённые пункты…',
    );
    expect(wrapper.text()).not.toContain('Населённые пункты не найдены');

    resolveSearch([]);
    await vi.advanceTimersByTimeAsync(0);
    await flushPromises();
    expect(wrapper.findComponent(VAutocomplete).props('loading')).toBe(false);
    expect(wrapper.findComponent(VAutocomplete).props('noDataText')).toBe(
      'Населённые пункты не найдены',
    );
  });

  it('reports a shared search error without technical details and keeps the query', async () => {
    const searchLocations = vi
      .fn()
      .mockRejectedValue(new Error('Technical provider failure'));
    const wrapper = await mountSearch({ searchLocations });

    await search(wrapper, 'Александровка');

    const notification = useErrorNotificationsStore().currentNotification;
    expect(notification?.messageKey).toBe(
      'notifications.errors.searchPlotLocation',
    );
    expect(JSON.stringify(notification)).not.toContain(
      'Technical provider failure',
    );
    expect(wrapper.text()).not.toContain('Technical provider failure');
    expect(
      (
        wrapper.findComponent(VAutocomplete).find('input')
          .element as HTMLInputElement
      ).value,
    ).toBe('Александровка');
  });

  it('passes validation errors and disables all changes while saving', async () => {
    const wrapper = await mountSearch({
      initialLocation,
      errorMessage: 'Выберите локацию участка',
      disabled: true,
    });

    expect(wrapper.text()).toContain('Выберите локацию участка');
    expect(wrapper.findComponent(VAutocomplete).props('disabled')).toBe(true);
    const clear = wrapper
      .findAllComponents(VBtn)
      .find((button) => button.attributes('aria-label') === 'Очистить локацию');
    expect(clear?.props('disabled')).toBe(true);
  });

  it('gives search results an accessible minimum touch height', async () => {
    const wrapper = await mountSearch();

    await search(wrapper, 'Пустынь');
    const item = wrapper
      .findAllComponents(VListItem)
      .find((candidate) => candidate.text().includes('Пустынь'));

    expect(item?.props('minHeight')).toBe(44);
  });
});
