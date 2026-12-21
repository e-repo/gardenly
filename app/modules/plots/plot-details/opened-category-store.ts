import { defineStore } from 'pinia';
import type { CultureCategory } from '~/domain/garden';
import { cultureCategoryOrder } from '~/modules/plots/plants';

const openedCategoriesStorageKey = 'gardenly.plotDetails.openedCategories';
const maxStoredPlots = 200;
const validCategories = new Set<string>(cultureCategoryOrder);

function isCultureCategory(value: unknown): value is CultureCategory {
  return typeof value === 'string' && validCategories.has(value);
}

function readStoredOpenedCategories(): Record<string, CultureCategory> {
  try {
    const raw = localStorage.getItem(openedCategoriesStorageKey);
    if (!raw) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }
    const validEntries: [string, CultureCategory][] = [];
    for (const [plotId, category] of Object.entries(parsed)) {
      if (plotId.trim().length > 0 && isCultureCategory(category)) {
        validEntries.push([plotId, category]);
      }
    }
    return Object.fromEntries(validEntries.slice(-maxStoredPlots));
  } catch {
    return {};
  }
}

function writeStoredOpenedCategories(
  entries: Record<string, CultureCategory>,
): void {
  try {
    localStorage.setItem(openedCategoriesStorageKey, JSON.stringify(entries));
  } catch {
    // Browser storage may be unavailable in restricted environments.
  }
}

export const usePlotCategoriesAccordionStore = defineStore(
  'plot-categories-accordion',
  () => {
    const openedByPlotId = ref<Record<string, CultureCategory>>(
      readStoredOpenedCategories(),
    );

    function getOpenedCategory(plotId: string): CultureCategory | null {
      if (!plotId || !Object.hasOwn(openedByPlotId.value, plotId)) {
        return null;
      }
      return openedByPlotId.value[plotId] ?? null;
    }

    function setOpenedCategory(
      plotId: string,
      category: CultureCategory | null,
    ): void {
      if (plotId.trim().length === 0) {
        return;
      }

      const currentEntries = Object.entries(openedByPlotId.value);
      const remainingEntries = currentEntries.filter(([key]) => key !== plotId);

      if (category === null) {
        if (remainingEntries.length === currentEntries.length) {
          return;
        }
        const next = Object.fromEntries(remainingEntries);
        openedByPlotId.value = next;
        writeStoredOpenedCategories(next);
        return;
      }

      if (!isCultureCategory(category)) {
        return;
      }

      remainingEntries.push([plotId, category]);
      const next = Object.fromEntries(remainingEntries.slice(-maxStoredPlots));
      openedByPlotId.value = next;
      writeStoredOpenedCategories(next);
    }

    function clearPlot(plotId: string): void {
      setOpenedCategory(plotId, null);
    }

    return {
      openedByPlotId,
      getOpenedCategory,
      setOpenedCategory,
      clearPlot,
    };
  },
);
