<script setup lang="ts">
import { localCalendarDate } from '~/domain/calendar';
import type { Plot, Task } from '~/domain/garden';
import TaskCreateDialog from './TaskCreateDialog.vue';

type Plan =
  { status: 'loading' | 'error' } | { status: 'ready'; tasks: Task[] };

const props = defineProps<{ plot: Plot }>();
const repository = useGardenRepository();
const plan = shallowRef<Plan>({ status: 'loading' });
const reload = shallowRef(0);
const headingId = useId();
const observedAt = shallowRef(new Date());
const month = computed(() =>
  localCalendarDate(observedAt.value, props.plot.location.timezone).slice(0, 7),
);
const monthNumber = computed(() => month.value.slice(5));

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
    const request = new AbortController();
    onCleanup(() => {
      request.abort();
    });
    plan.value = { status: 'loading' };

    try {
      const tasks = await repository.getMonthlyTasks(plotId, requestedMonth);
      if (!request.signal.aborted) {
        plan.value = { status: 'ready', tasks };
      }
    } catch {
      if (!request.signal.aborted) {
        plan.value = { status: 'error' };
      }
    }
  },
  { immediate: true },
);

function showCreatedTask(task: Task): void {
  if (task.plotId !== props.plot.id || task.date.slice(0, 7) !== month.value) {
    return;
  }

  if (plan.value.status !== 'ready') {
    reload.value += 1;
    return;
  }

  const tasks = [...plan.value.tasks.filter(({ id }) => id !== task.id), task];
  tasks.sort((first, second) => first.date.localeCompare(second.date));
  plan.value = { status: 'ready', tasks };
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
      <p v-if="plan.tasks.length === 0">{{ $t('pages.tasks.emptyPlan') }}</p>
      <ul v-else class="monthly-plan__list">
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
          <span>{{ task.title }}</span>
        </li>
      </ul>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.monthly-plan {
  border-color: rgb(var(--v-theme-teal-lighten-3));
}

.monthly-plan__list {
  list-style: none;
}

.monthly-plan__task {
  display: grid;
  grid-template-columns: 4ch minmax(0, 1fr);
  align-items: baseline;
  gap: 12px;
  overflow-wrap: anywhere;
}

.monthly-plan__task + .monthly-plan__task {
  border-block-start: thin solid rgb(var(--v-theme-teal-lighten-3));
}
</style>
