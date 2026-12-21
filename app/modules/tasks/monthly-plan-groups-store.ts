import { defineStore } from 'pinia';
import { monthlyTaskGroups, type MonthlyTaskGroup } from '~/domain/garden';

const expandedGroupsStorageKey = 'gardenly.tasks.expandedGroups';
const validGroups = new Set<string>(monthlyTaskGroups);

function isMonthlyTaskGroup(value: unknown): value is MonthlyTaskGroup {
  return typeof value === 'string' && validGroups.has(value);
}

function normalizeGroups(values: readonly unknown[]): MonthlyTaskGroup[] {
  const unique = new Set<MonthlyTaskGroup>();
  for (const value of values) {
    if (isMonthlyTaskGroup(value)) {
      unique.add(value);
    }
  }
  return [...unique];
}

function readStoredExpandedGroups(): MonthlyTaskGroup[] {
  try {
    const raw = localStorage.getItem(expandedGroupsStorageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeGroups(parsed) : [];
  } catch {
    return [];
  }
}

function writeStoredExpandedGroups(groups: readonly MonthlyTaskGroup[]): void {
  try {
    localStorage.setItem(expandedGroupsStorageKey, JSON.stringify(groups));
  } catch {
    // Browser storage may be unavailable in restricted environments.
  }
}

export const useMonthlyPlanGroupsStore = defineStore(
  'monthly-plan-groups',
  () => {
    const expandedGroups = ref<MonthlyTaskGroup[]>(readStoredExpandedGroups());

    function setExpandedGroups(groups: readonly MonthlyTaskGroup[]): void {
      const next = normalizeGroups(groups);
      expandedGroups.value = next;
      writeStoredExpandedGroups(next);
    }

    function ensureExpanded(group: MonthlyTaskGroup): void {
      if (!expandedGroups.value.includes(group)) {
        setExpandedGroups([...expandedGroups.value, group]);
      }
    }

    return {
      expandedGroups,
      setExpandedGroups,
      ensureExpanded,
    };
  },
);
