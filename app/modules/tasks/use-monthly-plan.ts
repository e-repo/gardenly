import type {
  MonthlyPlanProgress,
  MonthlyTask,
  MonthlyTaskGroup,
  MonthlyTaskGroupSummary,
  RecommendationStatus,
} from '~/domain/garden';
import { monthlyTaskGroups } from '~/domain/garden';
import { useMonthlyPlanGroupsStore } from './monthly-plan-groups-store';

export interface TaskGroupState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  tasks: MonthlyTask[];
  nextPageToken?: string;
}

export type PlanProgress =
  { status: 'loading' | 'error' } | ({ status: 'ready' } & MonthlyPlanProgress);

export type PlanState =
  | { status: 'loading' | 'error' }
  | {
      status: 'ready';
      recommendationStatus: RecommendationStatus;
      progress: PlanProgress;
      groups: MonthlyTaskGroupSummary[];
    };

function createInitialGroupStates(): Record<MonthlyTaskGroup, TaskGroupState> {
  return {
    'weather-open': { status: 'idle', tasks: [] },
    'weather-waiting': { status: 'idle', tasks: [] },
    'any-weather': { status: 'idle', tasks: [] },
  };
}

function needsMoreTasks(
  tasks: MonthlyTask[],
  minCount: number,
  revealTaskId?: string,
): boolean {
  if (tasks.length < minCount) return true;
  return (
    revealTaskId !== undefined &&
    !tasks.some((task) => task.id === revealTaskId)
  );
}

export function useMonthlyPlan(
  plotId: Readonly<Ref<string>>,
  month: Readonly<Ref<string>>,
) {
  const repository = useGardenRepository();
  const groupsStore = useMonthlyPlanGroupsStore();
  const plan = shallowRef<PlanState>({ status: 'loading' });
  const expandedGroups = computed<MonthlyTaskGroup[]>({
    get: () => groupsStore.expandedGroups,
    set: (groups) => {
      groupsStore.setExpandedGroups(groups);
    },
  });
  const groupStates = shallowRef<Record<MonthlyTaskGroup, TaskGroupState>>(
    createInitialGroupStates(),
  );
  const reload = shallowRef(0);
  let activeRead: { plotId: string; month: string } | undefined;
  const groupLoadSeq: Record<MonthlyTaskGroup, number> = {
    'weather-open': 0,
    'weather-waiting': 0,
    'any-weather': 0,
  };

  function setGroupState(group: MonthlyTaskGroup, state: TaskGroupState): void {
    groupStates.value = { ...groupStates.value, [group]: state };
  }

  function groupCount(group: MonthlyTaskGroup): number {
    if (plan.value.status !== 'ready') return 0;
    return plan.value.groups.find((item) => item.group === group)?.count ?? 0;
  }

  async function fetchGroupPages(
    read: { plotId: string; month: string },
    group: MonthlyTaskGroup,
    minCount: number,
    revealTaskId?: string,
  ): Promise<{ tasks: MonthlyTask[]; nextPageToken?: string }> {
    let page = await repository.getMonthlyTasks(read.plotId, read.month, {
      group,
    });
    const tasks = [...page.tasks];
    while (
      activeRead === read &&
      page.nextPageToken &&
      needsMoreTasks(tasks, minCount, revealTaskId)
    ) {
      page = await repository.getMonthlyTasks(read.plotId, read.month, {
        group,
        pageToken: page.nextPageToken,
      });
      tasks.push(...page.tasks);
    }
    return { tasks, nextPageToken: page.nextPageToken };
  }

  async function loadGroup(
    group: MonthlyTaskGroup,
    minCount = 0,
    revealTaskId?: string,
  ): Promise<void> {
    const read = activeRead;
    if (!read || plan.value.status !== 'ready') return;
    if (groupCount(group) === 0) {
      setGroupState(group, { status: 'ready', tasks: [] });
      return;
    }
    const seq = ++groupLoadSeq[group];
    const previous = groupStates.value[group];
    setGroupState(group, {
      status: 'loading',
      tasks: previous.tasks,
      nextPageToken: previous.nextPageToken,
    });
    try {
      const result = await fetchGroupPages(read, group, minCount, revealTaskId);
      if (activeRead === read && groupLoadSeq[group] === seq) {
        setGroupState(group, { status: 'ready', ...result });
      }
    } catch {
      if (activeRead === read && groupLoadSeq[group] === seq) {
        setGroupState(group, {
          status: 'error',
          tasks: previous.tasks,
          nextPageToken: previous.nextPageToken,
        });
      }
    }
  }

  function loadExpandedGroups(
    minCounts?: Record<MonthlyTaskGroup, number>,
    reveal?: { group: MonthlyTaskGroup; taskId: string },
  ): void {
    for (const group of expandedGroups.value) {
      const revealTaskId = reveal?.group === group ? reveal.taskId : undefined;
      void loadGroup(group, minCounts?.[group] ?? 0, revealTaskId);
    }
  }

  watch(
    [plotId, month, reload],
    async ([currentPlotId, requestedMonth], _previous, onCleanup) => {
      const read = { plotId: currentPlotId, month: requestedMonth };
      activeRead = read;
      groupStates.value = createInitialGroupStates();
      plan.value = { status: 'loading' };
      onCleanup(() => {
        activeRead = undefined;
      });

      try {
        const summary = await repository.getMonthlyPlanSummary(
          currentPlotId,
          requestedMonth,
        );
        if (activeRead !== read) return;
        plan.value = {
          status: 'ready',
          recommendationStatus: summary.recommendationStatus,
          progress: { status: 'ready', ...summary.progress },
          groups: summary.groups,
        };
        if (summary.progress.total > 0) {
          loadExpandedGroups();
        }
      } catch {
        if (activeRead === read) {
          plan.value = { status: 'error' };
        }
      }
    },
    { immediate: true },
  );

  watch(
    () => groupsStore.expandedGroups,
    (groups) => {
      if (plan.value.status !== 'ready') return;
      for (const group of groups) {
        if (groupStates.value[group].status === 'idle') {
          void loadGroup(group);
        }
      }
    },
  );

  function isCurrentGroupRead(
    read: { plotId: string; month: string },
    group: MonthlyTaskGroup,
    seq: number,
  ): boolean {
    return activeRead === read && groupLoadSeq[group] === seq;
  }

  async function loadMore(
    group: MonthlyTaskGroup,
    { done }: { done: (status: 'ok' | 'empty' | 'error') => void },
  ): Promise<void> {
    const read = activeRead;
    const state = groupStates.value[group];
    const pageToken = state.nextPageToken;
    if (!read || state.status !== 'ready' || !pageToken) {
      done('empty');
      return;
    }
    const seq = groupLoadSeq[group];
    try {
      const page = await repository.getMonthlyTasks(read.plotId, read.month, {
        group,
        pageToken,
      });
      const current = groupStates.value[group];
      if (
        !isCurrentGroupRead(read, group, seq) ||
        current.nextPageToken !== pageToken
      ) {
        done('empty');
        return;
      }
      setGroupState(group, {
        status: 'ready',
        tasks: [...current.tasks, ...page.tasks],
        nextPageToken: page.nextPageToken,
      });
      done(page.nextPageToken ? 'ok' : 'empty');
    } catch {
      done(isCurrentGroupRead(read, group, seq) ? 'error' : 'empty');
    }
  }

  function applyRefreshedSummary(
    summary: Awaited<ReturnType<typeof repository.getMonthlyPlanSummary>>,
    minCounts: Record<MonthlyTaskGroup, number>,
    reveal?: { group: MonthlyTaskGroup; taskId: string },
  ): void {
    if (reveal) {
      groupsStore.ensureExpanded(reveal.group);
    }
    plan.value = {
      status: 'ready',
      recommendationStatus: summary.recommendationStatus,
      progress: { status: 'ready', ...summary.progress },
      groups: summary.groups,
    };
    if (summary.progress.total === 0) {
      groupStates.value = createInitialGroupStates();
      return;
    }
    for (const group of monthlyTaskGroups) {
      if (!expandedGroups.value.includes(group)) {
        setGroupState(group, { status: 'idle', tasks: [] });
      }
    }
    loadExpandedGroups(minCounts, reveal);
  }

  async function refreshPlan(reveal?: {
    group: MonthlyTaskGroup;
    taskId: string;
  }): Promise<void> {
    if (!activeRead || plan.value.status !== 'ready') {
      reload.value += 1;
      return;
    }
    const read = { ...activeRead };
    activeRead = read;
    const minCounts: Record<MonthlyTaskGroup, number> = {
      'weather-open': groupStates.value['weather-open'].tasks.length,
      'weather-waiting': groupStates.value['weather-waiting'].tasks.length,
      'any-weather': groupStates.value['any-weather'].tasks.length,
    };
    plan.value = { ...plan.value, progress: { status: 'loading' } };
    try {
      const summary = await repository.getMonthlyPlanSummary(
        read.plotId,
        read.month,
      );
      if (activeRead === read) {
        applyRefreshedSummary(summary, minCounts, reveal);
      }
    } catch {
      if (activeRead === read) {
        plan.value = { ...plan.value, progress: { status: 'error' } };
      }
    }
  }

  return {
    plan,
    expandedGroups,
    groupStates,
    reloadPlan: () => {
      reload.value += 1;
    },
    loadGroup,
    loadMore,
    refreshPlan,
  };
}
