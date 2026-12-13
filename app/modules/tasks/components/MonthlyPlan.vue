<script setup lang="ts">
import UserTaskTag from '~/shared/components/UserTaskTag.vue';
import { RouterLink } from 'vue-router';
import { localCalendarDate } from '~/domain/calendar';
import type {
  MonthlyPlanProgress,
  MonthlyTasksPage,
  Plot,
  Task,
} from '~/domain/garden';
import { useTaskCompletionStore } from '../task-completion-store';
import MonthlyProgress from './MonthlyProgress.vue';
import TaskCreateDialog from './TaskCreateDialog.vue';

type Progress =
  { status: 'loading' | 'error' } | ({ status: 'ready' } & MonthlyPlanProgress);

type Plan =
  | { status: 'loading' | 'error' }
  | ({ status: 'ready'; progress: Progress } & Omit<
      MonthlyTasksPage,
      'progress'
    >);

const props = defineProps<{ plot: Plot }>();
const repository = useGardenRepository();
const completion = useTaskCompletionStore();
const { locale } = useI18n();
const plan = shallowRef<Plan>({ status: 'loading' });
const reload = shallowRef(0);
const headingId = useId();
const observedAt = shallowRef(new Date());
const plotDate = computed(() =>
  localCalendarDate(observedAt.value, props.plot.location.timezone),
);
const month = computed(() => plotDate.value.slice(0, 7));
const monthNumber = computed(() => month.value.slice(5));
const plotDateHint = computed(() => {
  const deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (plotDate.value === localCalendarDate(observedAt.value, deviceTimeZone)) {
    return null;
  }

  return new Intl.DateTimeFormat(locale.value, {
    timeZone: props.plot.location.timezone,
    calendar: 'gregory',
    day: 'numeric',
    month: 'long',
  }).format(observedAt.value);
});
let activeRead: { plotId: string; month: string } | undefined;
let createdTaskId: string | undefined;
const firstOrdinary = computed(() => {
  const current = plan.value;
  if (current.status !== 'ready' || !current.tasks[0]?.isWeatherWindowOpen)
    return -1;
  return current.tasks.findIndex((task) => !task.isWeatherWindowOpen);
});

watch(
  () => props.plot.id,
  () => {
    observedAt.value = new Date();
  },
  { flush: 'sync' },
);

watch(
  [() => props.plot.id, month, reload],
  async ([plotId, requestedMonth], _previous, onCleanup) => {
    const read = { plotId, month: requestedMonth };
    activeRead = read;
    createdTaskId = undefined;
    onCleanup(() => {
      activeRead = undefined;
    });
    plan.value = { status: 'loading' };

    try {
      const page = await repository.getMonthlyTasks(plotId, requestedMonth);
      if (activeRead === read) {
        plan.value = {
          ...page,
          status: 'ready',
          progress: { status: 'ready', ...page.progress },
        };
      }
    } catch {
      if (activeRead === read) {
        plan.value = { status: 'error' };
      }
    }
  },
  { immediate: true },
);

async function loadMore({
  done,
}: {
  done: (status: 'ok' | 'empty' | 'error') => void;
}): Promise<void> {
  const read = activeRead;
  const pageToken =
    plan.value.status === 'ready' ? plan.value.nextPageToken : undefined;
  if (!read || !pageToken) {
    done('empty');
    return;
  }

  try {
    const page = await repository.getMonthlyTasks(read.plotId, read.month, {
      pageToken,
    });
    const current = plan.value;
    if (
      activeRead !== read ||
      current.status !== 'ready' ||
      current.nextPageToken !== pageToken
    ) {
      done('empty');
      return;
    }

    plan.value = {
      ...current,
      tasks: [...current.tasks, ...page.tasks],
      nextPageToken: page.nextPageToken,
    };
    done(page.nextPageToken ? 'ok' : 'empty');
  } catch {
    done(activeRead === read ? 'error' : 'empty');
  }
}

function needsMoreTasks(tasks: Task[], loaded: number): boolean {
  if (tasks.length < loaded) return true;
  return (
    createdTaskId !== undefined &&
    !tasks.some((task) => task.id === createdTaskId)
  );
}

async function refreshPlan(): Promise<void> {
  if (!activeRead || plan.value.status !== 'ready') {
    reload.value += 1;
    return;
  }
  const read = { ...activeRead };
  activeRead = read;
  const loaded = plan.value.tasks.length;
  plan.value = { ...plan.value, progress: { status: 'loading' } };
  try {
    let page = await repository.getMonthlyTasks(read.plotId, read.month);
    const tasks = [...page.tasks];
    // Restore the visible pages and include a newly created task at its server position.
    while (
      activeRead === read &&
      page.nextPageToken &&
      needsMoreTasks(tasks, loaded)
    ) {
      page = await repository.getMonthlyTasks(read.plotId, read.month, {
        pageToken: page.nextPageToken,
      });
      tasks.push(...page.tasks);
    }
    if (activeRead !== read) return;
    createdTaskId = undefined;
    plan.value = {
      ...page,
      tasks,
      status: 'ready',
      progress: { status: 'ready', ...page.progress },
    };
  } catch {
    if (activeRead === read)
      plan.value = { ...plan.value, progress: { status: 'error' } };
  }
}

function belongsToPlan(task: Task): boolean {
  return task.plotId === props.plot.id && task.date.slice(0, 7) === month.value;
}

function showCreatedTask(task: Task): void {
  if (!belongsToPlan(task)) return;
  createdTaskId = task.id;
  void refreshPlan();
}

watch(
  () => completion.lastChangedTask,
  (task) => {
    if (task && belongsToPlan(task)) void refreshPlan();
  },
  { flush: 'sync' },
);
</script>

<template>
  <div
    v-if="plan.status === 'ready' && plan.recommendationStatus !== 'available'"
    class="mb-3 d-flex align-center flex-wrap ga-2 text-body-2"
  >
    <span role="status">{{
      $t(`pages.tasks.recommendations.${plan.recommendationStatus}`)
    }}</span>
    <v-btn
      v-if="plan.recommendationStatus === 'unavailable'"
      color="primary"
      variant="text"
      :height="44"
      :loading="plan.progress.status === 'loading'"
      @click="refreshPlan"
    >
      {{ $t('pages.tasks.retry') }}
    </v-btn>
  </div>
  <v-card
    tag="section"
    :aria-labelledby="headingId"
    variant="outlined"
    class="monthly-plan"
  >
    <div class="d-flex align-center justify-space-between pe-3 py-1">
      <v-card-title :id="headingId" tag="h2" class="text-wrap flex-shrink-1">
        {{
          $t('pages.tasks.planTitle', {
            month: $t(`pages.tasks.months.${monthNumber}`),
          })
        }}
      </v-card-title>
      <div v-show="plan.status === 'ready'" class="flex-shrink-0">
        <TaskCreateDialog
          :plot="plot"
          @opened="observedAt = $event"
          @created="showCreatedTask"
        />
      </div>
    </div>
    <p v-if="plotDateHint" class="px-4 pb-2 text-body-2">
      {{ $t('pages.tasks.plotDateHint', { date: plotDateHint }) }}
    </p>
    <v-card-text
      v-if="plan.status === 'loading'"
      class="d-flex align-center ga-3"
      role="status"
    >
      <v-progress-circular indeterminate color="primary" :size="24" />
      {{ $t('pages.tasks.loadingPlan') }}
    </v-card-text>
    <template v-else-if="plan.status === 'error'">
      <v-card-text role="alert">{{
        $t('pages.tasks.planLoadError')
      }}</v-card-text>
      <v-card-actions>
        <v-btn color="primary" :height="44" @click="reload += 1">
          {{ $t('pages.tasks.retry') }}
        </v-btn>
      </v-card-actions>
    </template>
    <v-card-text v-else-if="plan.status === 'ready'">
      <MonthlyProgress
        v-if="plan.progress.status === 'ready' && plan.progress.total > 0"
        :completed="plan.progress.completed"
        :total="plan.progress.total"
      />
      <div v-else-if="plan.progress.status === 'error'" class="mb-3">
        <p role="alert">{{ $t('pages.tasks.progress.loadError') }}</p>
        <v-btn variant="text" color="primary" :height="44" @click="refreshPlan">
          {{ $t('pages.tasks.retry') }}
        </v-btn>
      </div>
      <p v-if="plan.tasks.length === 0 && !plan.nextPageToken">
        {{ $t('pages.tasks.emptyPlan') }}
      </p>
      <h3
        v-if="plan.tasks[0]?.isWeatherWindowOpen"
        class="text-subtitle-2 mb-2"
      >
        {{ $t('pages.tasks.recommendations.title') }}
      </h3>
      <v-timeline
        v-if="plan.tasks.length > 0"
        role="list"
        direction="vertical"
        side="end"
        density="compact"
        line-color="teal-lighten-3"
        :line-thickness="1"
        truncate-line="both"
        dot-color="primary"
        fill-dot
        :size="8"
        class="monthly-plan__timeline"
      >
        <v-timeline-item
          v-for="(task, index) in plan.tasks"
          :key="task.id"
          :class="{
            'monthly-plan__end': index + 1 === firstOrdinary,
            'monthly-plan__start': index === firstOrdinary,
          }"
          role="listitem"
        >
          <RouterLink
            :to="`/tasks/${encodeURIComponent(task.id)}`"
            class="monthly-plan__task"
            :class="{ 'bg-deep-orange-lighten-3': task.isWeatherWindowOpen }"
          >
            <time :datetime="task.date" class="text-body-2 text-no-wrap">
              {{
                $t('pages.tasks.date', {
                  day: task.date.slice(8),
                  month: task.date.slice(5, 7),
                })
              }}
            </time>
            <span class="monthly-plan__task-title">
              <span class="d-block text-body-1 font-weight-medium">{{
                task.title
              }}</span>
              <UserTaskTag v-if="task.source === 'user'" class="mt-1" />
              <span v-if="task.target" class="d-block text-body-2">{{
                task.target
              }}</span>
            </span>
            <template v-if="completion.status(task) === 'completed'">
              <v-icon icon="mdi-check" size="small" color="primary" />
              <span class="d-sr-only">{{
                $t('pages.tasks.details.statuses.completed')
              }}</span>
            </template>
            <v-icon
              v-else
              icon="mdi-chevron-right"
              size="small"
              color="blue-grey-darken-2"
            />
          </RouterLink>
        </v-timeline-item>
      </v-timeline>
      <v-infinite-scroll
        v-if="plan.nextPageToken && plan.progress.status === 'ready'"
        :key="`${plot.id}:${month}`"
        :margin="120"
        class="monthly-plan__pagination"
        @load="loadMore"
      >
        <template #loading>
          <div class="d-flex align-center ga-2" role="status">
            <v-progress-circular indeterminate color="primary" :size="20" />
            {{ $t('pages.tasks.loadingMore') }}
          </div>
        </template>
        <template #error="{ props: retryProps }">
          <div>
            <p role="alert">{{ $t('pages.tasks.loadMoreError') }}</p>
            <v-btn
              v-bind="retryProps"
              variant="text"
              color="primary"
              :height="44"
            >
              {{ $t('pages.tasks.retry') }}
            </v-btn>
          </div>
        </template>
      </v-infinite-scroll>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.monthly-plan {
  border-color: rgb(var(--v-theme-teal-lighten-3));
}

.monthly-plan__timeline.v-timeline {
  row-gap: 0;
}

.monthly-plan__timeline.v-timeline--vertical.v-timeline--side-end
  :deep(.v-timeline-item .v-timeline-item__body) {
  inline-size: 100%;
  min-inline-size: 0;
  padding-block: 0;
  /* Vuetify also sets inline padding through its alternating-item selectors. */
  padding-inline-start: 8px !important;
}

.monthly-plan__timeline.v-timeline--vertical.v-timeline--side-end
  :deep(.v-timeline-item .v-timeline-divider) {
  padding-block: 0;
  pointer-events: none;
}

.monthly-plan__end :deep(.v-timeline-divider__after),
.monthly-plan__start :deep(.v-timeline-divider__before) {
  visibility: hidden;
}

.monthly-plan__pagination {
  overflow: visible;
  overflow-anchor: none;
}

.monthly-plan__task {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  min-block-size: 44px;
  margin-inline-start: -16px;
  padding-block: 6px;
  padding-inline: 24px 4px;
  color: rgb(var(--v-theme-blue-grey-darken-4));
  text-decoration: none;
}

.monthly-plan__task:hover {
  background: rgb(var(--v-theme-teal-lighten-5));
}

.monthly-plan__task:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -2px;
}

.monthly-plan__task-title {
  overflow-wrap: anywhere;
}
</style>
