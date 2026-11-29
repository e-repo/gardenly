import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { createPinia, setActivePinia } from 'pinia';
import {
  effectScope,
  nextTick,
  shallowRef,
  type EffectScope,
  type ShallowRef,
} from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeocodingRepository } from '~/domain/geocoding';
import type { PlotLocation } from '~/domain/garden';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';
import { usePlotLocationSearch } from '~/shared/use-plot-location-search';

const { repositoryRef } = vi.hoisted(() => ({
  repositoryRef: { current: null as GeocodingRepository | null },
}));

mockNuxtImport('useGeocodingRepository', () => () => repositoryRef.current);

const firstLocation: PlotLocation = {
  geonameId: 1,
  name: 'Александровка',
  country: 'Россия',
  countryCode: 'RU',
  administrativePath: [],
  latitude: 51.62,
  longitude: 39.55,
  timezone: 'Europe/Moscow',
};

const secondLocation: PlotLocation = {
  ...firstLocation,
  geonameId: 2,
  name: 'Воронеж',
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: Error) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

function createSearch(
  searchLocations: GeocodingRepository['searchLocations'],
): {
  scope: EffectScope;
  query: ShallowRef<string>;
  state: ReturnType<typeof usePlotLocationSearch>;
} {
  repositoryRef.current = { searchLocations };
  const query = shallowRef('');
  const scope = effectScope();
  const state = scope.run(() => usePlotLocationSearch(query));

  if (!state) {
    throw new Error('Search scope was not created');
  }

  return { scope, query, state };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('usePlotLocationSearch', () => {
  it('debounces changes for 400 ms and ignores queries shorter than two characters', async () => {
    const searchLocations = vi.fn().mockResolvedValue([firstLocation]);
    const { query } = createSearch(searchLocations);

    query.value = ' А ';
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);
    expect(searchLocations).not.toHaveBeenCalled();

    query.value = 'Ал';
    await nextTick();
    await vi.advanceTimersByTimeAsync(399);
    query.value = ' Але ';
    await nextTick();
    await vi.advanceTimersByTimeAsync(399);
    expect(searchLocations).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(searchLocations).toHaveBeenCalledTimes(1);
    expect(searchLocations).toHaveBeenCalledWith('Але');
  });

  it('clears previous results when a new query is too short', async () => {
    const searchLocations = vi.fn().mockResolvedValue([firstLocation]);
    const { query, state } = createSearch(searchLocations);

    query.value = 'Ал';
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);
    expect(state.results.value).toEqual([firstLocation]);

    query.value = 'А';
    await nextTick();
    expect(state.results.value).toEqual([]);
    expect(state.isEmpty.value).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(searchLocations).toHaveBeenCalledTimes(1);
  });

  it('tracks loading and shows empty only after an empty successful response', async () => {
    const response = deferred<PlotLocation[]>();
    const { query, state } = createSearch(() => response.promise);

    query.value = 'Ал';
    await nextTick();
    expect(state.isLoading.value).toBe(false);
    expect(state.isEmpty.value).toBe(false);

    await vi.advanceTimersByTimeAsync(400);
    expect(state.isLoading.value).toBe(true);
    expect(state.isEmpty.value).toBe(false);

    response.resolve([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.isLoading.value).toBe(false);
    expect(state.isEmpty.value).toBe(true);
    expect(state.results.value).toEqual([]);
  });

  it('ignores a stale response that finishes after the current search', async () => {
    const firstResponse = deferred<PlotLocation[]>();
    const secondResponse = deferred<PlotLocation[]>();
    const searchLocations = vi
      .fn()
      .mockImplementationOnce(() => firstResponse.promise)
      .mockImplementationOnce(() => secondResponse.promise);
    const { query, state } = createSearch(searchLocations);

    query.value = 'Ал';
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);
    query.value = 'Во';
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);

    secondResponse.resolve([secondLocation]);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.results.value).toEqual([secondLocation]);
    expect(state.isLoading.value).toBe(false);

    firstResponse.resolve([firstLocation]);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.results.value).toEqual([secondLocation]);
    expect(state.isLoading.value).toBe(false);
  });

  it('reports a shared localized error and clears it after a successful retry', async () => {
    const response = deferred<PlotLocation[]>();
    const searchLocations = vi.fn().mockImplementation(() => response.promise);
    const { query, state } = createSearch(searchLocations);
    const errorNotifications = useErrorNotificationsStore();

    query.value = 'Ал';
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);
    response.reject(new Error('Technical provider failure'));
    await vi.advanceTimersByTimeAsync(0);

    expect(query.value).toBe('Ал');
    expect(state.isLoading.value).toBe(false);
    expect(state.isEmpty.value).toBe(false);
    expect(errorNotifications.currentNotification?.messageKey).toBe(
      'notifications.errors.searchPlotLocation',
    );
    expect(
      JSON.stringify(errorNotifications.currentNotification),
    ).not.toContain('Technical provider failure');

    searchLocations.mockResolvedValue([firstLocation]);
    query.value = 'Але';
    await nextTick();
    await vi.advanceTimersByTimeAsync(400);
    expect(errorNotifications.currentNotification).toBeNull();
    expect(state.results.value).toEqual([firstLocation]);
  });

  it('cancels a pending timer when its scope is disposed', async () => {
    const searchLocations = vi.fn().mockResolvedValue([]);
    const { query, scope } = createSearch(searchLocations);

    query.value = 'Ал';
    await nextTick();
    scope.stop();
    await vi.advanceTimersByTimeAsync(400);

    expect(searchLocations).not.toHaveBeenCalled();
  });
});
