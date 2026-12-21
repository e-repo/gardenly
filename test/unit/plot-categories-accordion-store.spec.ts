import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlotCategoriesAccordionStore } from '~/modules/plots/plot-details/opened-category-store';

const storageKey = 'gardenly.plotDetails.openedCategories';

function readRawStorage(): Record<string, string> {
  const raw = localStorage.getItem(storageKey);
  return raw ? (JSON.parse(raw) as Record<string, string>) : {};
}

describe('plot categories accordion store', () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('returns null by default and persists one opened category per plot', () => {
    const store = usePlotCategoriesAccordionStore();

    expect(store.getOpenedCategory('dacha')).toBeNull();
    expect(store.getOpenedCategory('toString')).toBeNull();

    store.setOpenedCategory('dacha', 'fruit-berry');
    store.setOpenedCategory('home', 'flower');
    store.setOpenedCategory('dacha', 'vegetable-garden');

    expect(store.getOpenedCategory('dacha')).toBe('vegetable-garden');
    expect(store.getOpenedCategory('home')).toBe('flower');
    expect(readRawStorage()).toEqual({
      home: 'flower',
      dacha: 'vegetable-garden',
    });

    setActivePinia(createPinia());
    const reloaded = usePlotCategoriesAccordionStore();
    expect(reloaded.getOpenedCategory('dacha')).toBe('vegetable-garden');
    expect(reloaded.getOpenedCategory('home')).toBe('flower');
  });

  it('removes keys when collapsed to null or cleared on plot deletion', () => {
    const store = usePlotCategoriesAccordionStore();
    store.setOpenedCategory('dacha', 'fruit-berry');
    store.setOpenedCategory('home', 'woody-ornamental');

    store.setOpenedCategory('dacha', null);
    expect(store.getOpenedCategory('dacha')).toBeNull();
    expect(store.getOpenedCategory('home')).toBe('woody-ornamental');
    expect(readRawStorage()).toEqual({ home: 'woody-ornamental' });

    store.clearPlot('home');
    expect(store.getOpenedCategory('home')).toBeNull();
    expect(readRawStorage()).toEqual({});
  });

  it.each(['not-json', '["fruit-berry"]', 'null', '42', '"flower"'])(
    'ignores malformed storage payload %s',
    (rawPayload) => {
      localStorage.setItem(storageKey, rawPayload);
      setActivePinia(createPinia());

      const store = usePlotCategoriesAccordionStore();
      expect(store.openedByPlotId).toEqual({});
      expect(store.getOpenedCategory('dacha')).toBeNull();
    },
  );

  it('filters out invalid categories and empty keys while preserving valid entries', () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        '': 'fruit-berry',
        '   ': 'flower',
        dacha: 'fruit-berry',
        home: 'unknown-category',
        orchard: 123,
      }),
    );
    setActivePinia(createPinia());

    const store = usePlotCategoriesAccordionStore();
    expect(store.openedByPlotId).toEqual({ dacha: 'fruit-berry' });
    expect(store.getOpenedCategory('dacha')).toBe('fruit-berry');
    expect(store.getOpenedCategory('home')).toBeNull();
  });

  it('evicts the least recently updated plot when exceeding 200 stored plots', () => {
    const store = usePlotCategoriesAccordionStore();

    for (let index = 1; index <= 200; index += 1) {
      store.setOpenedCategory(`plot-${String(index)}`, 'fruit-berry');
    }

    store.setOpenedCategory('plot-1', 'flower');
    store.setOpenedCategory('plot-201', 'vegetable-garden');

    expect(Object.keys(store.openedByPlotId)).toHaveLength(200);
    expect(Object.keys(readRawStorage())).toHaveLength(200);
    expect(store.getOpenedCategory('plot-2')).toBeNull();
    expect(store.getOpenedCategory('plot-1')).toBe('flower');
    expect(store.getOpenedCategory('plot-3')).toBe('fruit-berry');
    expect(store.getOpenedCategory('plot-201')).toBe('vegetable-garden');
  });

  it('continues working in memory when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    setActivePinia(createPinia());
    const store = usePlotCategoriesAccordionStore();

    expect(store.getOpenedCategory('dacha')).toBeNull();
    expect(() => {
      store.setOpenedCategory('dacha', 'flower');
    }).not.toThrow();
    expect(store.getOpenedCategory('dacha')).toBe('flower');
    expect(() => {
      store.clearPlot('dacha');
    }).not.toThrow();
    expect(store.getOpenedCategory('dacha')).toBeNull();
  });
});
