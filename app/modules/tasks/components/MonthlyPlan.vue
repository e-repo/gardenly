<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { localCalendarDate } from '~/domain/calendar';
import type { MonthlyTasksPage, Plot, Task } from '~/domain/garden';
import { compareTaskOrder } from '~/domain/task-order';
import { useTaskCompletionStore } from '../task-completion-store';
import TaskCreateDialog from './TaskCreateDialog.vue';
import TaskTreatmentDialog from './TaskTreatmentDialog.vue';

type Plan =
  { status: 'loading' | 'error' } | ({ status: 'ready' } & MonthlyTasksPage);

const props = defineProps<{ plot: Plot }>();
const repository = useGardenRepository();
const completion = useTaskCompletionStore();
const treatment = shallowRef<{ task: Task; timeZone: string } | null>(null);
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

watch(
  () => props.plot.id,
  () => {
    observedAt.value = new Date();
    treatment.value = null;
  },
  { flush: 'sync' },
);

watch(
  [() => props.plot.id, month, reload],
  async ([plotId, requestedMonth], _previous, onCleanup) => {
    const read = { plotId, month: requestedMonth };
    activeRead = read;
    onCleanup(() => {
      activeRead = undefined;
    });
    plan.value = { status: 'loading' };

    try {
      const page = await repository.getMonthlyTasks(plotId, requestedMonth);
      if (activeRead === read) {
        plan.value = { status: 'ready', ...page };
      }
    } catch {
      if (activeRead === read) {
        plan.value = { status: 'error' };
      }
    }
  },
  { immediate: true },
);

function mergeTasks(current: Task[], incoming: Task[]): Task[] {
  const tasksById = new Map(current.map((task) => [task.id, task]));
  for (const task of incoming) {
    tasksById.set(task.id, task);
  }
  return [...tasksById.values()].sort(compareTaskOrder);
}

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
      status: 'ready',
      ...page,
      tasks: mergeTasks(current.tasks, page.tasks),
    };
    done(page.nextPageToken ? 'ok' : 'empty');
  } catch {
    done(activeRead === read ? 'error' : 'empty');
  }
}

function showCreatedTask(task: Task): void {
  if (task.plotId !== props.plot.id || task.date.slice(0, 7) !== month.value) {
    return;
  }

  if (plan.value.status !== 'ready') {
    reload.value += 1;
    return;
  }

  plan.value = { ...plan.value, tasks: mergeTasks(plan.value.tasks, [task]) };
}

function markTask(task: Task): void {
  if (
    completion.status(task) === 'completed' ||
    completion.pending.has(task.id)
  ) {
    return;
  }
  if (task.type === 'treatment') {
    treatment.value = { task, timeZone: props.plot.location.timezone };
  } else {
    void completion.complete(task);
  }
}
</script>

<template>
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
      <p v-if="plan.tasks.length === 0 && !plan.nextPageToken">
        {{ $t('pages.tasks.emptyPlan') }}
      </p>
      <ul v-if="plan.tasks.length > 0" class="monthly-plan__list">
        <li
          v-for="task in plan.tasks"
          :key="task.id"
          class="monthly-plan__task py-2"
        >
          <time :datetime="task.date" class="text-body-2 text-no-wrap">
            {{
              $t('pages.tasks.date', {
                day: task.date.slice(8),
                month: task.date.slice(5, 7),
              })
            }}
          </time>
          <RouterLink
            :to="`/tasks/${encodeURIComponent(task.id)}`"
            class="text-primary"
          >
            {{ task.title }}
          </RouterLink>
          <!-- A canceled native click can only reset the old input. -->
          <v-checkbox-btn
            :key="completion.status(task)"
            :aria-label="
              $t(
                completion.status(task) === 'completed'
                  ? 'pages.tasks.completion.completedTask'
                  : 'pages.tasks.completion.markTask',
                { title: task.title },
              )
            "
            :model-value="completion.status(task) === 'completed'"
            :disabled="
              completion.pending.has(task.id) ||
              completion.status(task) === 'completed'
            "
            color="primary"
            class="monthly-plan__check"
            @click.prevent="markTask(task)"
          />
        </li>
      </ul>
      <v-infinite-scroll
        v-if="plan.nextPageToken"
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
    <TaskTreatmentDialog
      v-if="treatment"
      :task="treatment.task"
      :time-zone="treatment.timeZone"
      @close="treatment = null"
    />
  </v-card>
</template>

<style scoped>
.monthly-plan {
  border-color: rgb(var(--v-theme-teal-lighten-3));
}

.monthly-plan__list {
  list-style: none;
}

.monthly-plan__pagination {
  overflow: visible;
  overflow-anchor: none;
}

.monthly-plan__task {
  display: grid;
  grid-template-columns: 4ch minmax(0, 1fr) 44px;
  align-items: center;
  gap: 12px;
  overflow-wrap: anywhere;
}

.monthly-plan__check {
  --v-selection-control-size: 44px;
  min-height: 44px;
}

.monthly-plan__task + .monthly-plan__task {
  border-block-start: thin solid rgb(var(--v-theme-teal-lighten-3));
}
</style>
