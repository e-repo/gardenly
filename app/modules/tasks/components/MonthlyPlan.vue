<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { localCalendarDate } from '~/domain/calendar';
import type { MonthlyTaskGroup, Plot, Task } from '~/domain/garden';
import UserTaskTag from '~/shared/components/UserTaskTag.vue';
import { useTaskCompletionStore } from '../task-completion-store';
import { useMonthlyPlan } from '../use-monthly-plan';
import MonthlyProgress from './MonthlyProgress.vue';
import TaskCreateDialog from './TaskCreateDialog.vue';

const groupStyles: Record<
  MonthlyTaskGroup,
  { color: string; icon: string; accentHeader?: boolean }
> = {
  'weather-open': {
    color: 'deep-orange-lighten-3',
    icon: 'mdi-weather-partly-cloudy',
    accentHeader: true,
  },
  'weather-waiting': {
    color: 'blue-grey-lighten-3',
    icon: 'mdi-clock-outline',
  },
  'any-weather': {
    color: 'teal-lighten-3',
    icon: 'mdi-calendar-blank-outline',
  },
};

const props = defineProps<{ plot: Plot }>();
const completion = useTaskCompletionStore();
const { locale } = useI18n();
const headingId = useId();
const observedAt = shallowRef(new Date());
const plotId = computed(() => props.plot.id);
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

watch(
  plotId,
  () => {
    observedAt.value = new Date();
  },
  { flush: 'sync' },
);

const {
  plan,
  expandedGroups,
  groupStates,
  reloadPlan,
  loadGroup,
  loadMore,
  refreshPlan,
} = useMonthlyPlan(plotId, month);

const hasTasks = computed(
  () =>
    plan.value.status === 'ready' &&
    (plan.value.progress.status !== 'ready' || plan.value.progress.total > 0),
);

function belongsToPlan(task: Task): boolean {
  return task.plotId === props.plot.id && task.date.slice(0, 7) === month.value;
}

function showCreatedTask(task: Task): void {
  if (!belongsToPlan(task)) return;
  void refreshPlan({ group: 'any-weather', taskId: task.id });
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
      @click="refreshPlan()"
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
        <v-btn color="primary" :height="44" @click="reloadPlan">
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
        <v-btn
          variant="text"
          color="primary"
          :height="44"
          @click="refreshPlan()"
        >
          {{ $t('pages.tasks.retry') }}
        </v-btn>
      </div>
      <p v-if="!hasTasks">
        {{ $t('pages.tasks.emptyPlan') }}
      </p>
      <v-expansion-panels
        v-else
        v-model="expandedGroups"
        variant="accordion"
        multiple
        flat
        static
        class="monthly-plan__groups"
      >
        <template
          v-for="(groupSummary, index) in plan.groups"
          :key="groupSummary.group"
        >
          <v-divider
            v-if="index > 0"
            color="blue-grey-lighten-4"
            class="monthly-plan__divider"
          />
          <v-expansion-panel
            :value="groupSummary.group"
            elevation="0"
            bg-color="transparent"
            class="monthly-plan__group"
          >
            <v-expansion-panel-title
              :class="[
                'monthly-plan__group-title',
                {
                  'monthly-plan__group-title--accent':
                    groupStyles[groupSummary.group].accentHeader &&
                    groupSummary.count > 0,
                },
              ]"
            >
              <span class="monthly-plan__group-heading">
                <v-icon
                  :icon="groupStyles[groupSummary.group].icon"
                  :color="groupStyles[groupSummary.group].color"
                  size="small"
                />
                <span class="text-subtitle-2 font-weight-medium">
                  {{ $t(`pages.tasks.groups.${groupSummary.group}`) }}
                </span>
                <v-chip
                  :color="groupStyles[groupSummary.group].color"
                  variant="flat"
                  size="x-small"
                  density="comfortable"
                  class="monthly-plan__count font-weight-medium"
                >
                  {{ groupSummary.count }}
                </v-chip>
              </span>
            </v-expansion-panel-title>
            <v-expansion-panel-text class="monthly-plan__group-body">
              <div
                v-if="
                  groupSummary.count > 0 &&
                  groupStates[groupSummary.group].status === 'loading' &&
                  groupStates[groupSummary.group].tasks.length === 0
                "
                class="d-flex align-center ga-2 py-2"
                role="status"
              >
                <v-progress-circular indeterminate color="primary" :size="20" />
                {{ $t('pages.tasks.loadingPlan') }}
              </div>
              <div
                v-else-if="
                  groupSummary.count > 0 &&
                  groupStates[groupSummary.group].status === 'error' &&
                  groupStates[groupSummary.group].tasks.length === 0
                "
                class="py-2"
              >
                <p role="alert">{{ $t('pages.tasks.groups.loadError') }}</p>
                <v-btn
                  variant="text"
                  color="primary"
                  :height="44"
                  @click="loadGroup(groupSummary.group)"
                >
                  {{ $t('pages.tasks.retry') }}
                </v-btn>
              </div>
              <template
                v-else-if="groupStates[groupSummary.group].tasks.length > 0"
              >
                <v-timeline
                  role="list"
                  direction="vertical"
                  side="end"
                  density="compact"
                  :line-color="groupStyles[groupSummary.group].color"
                  :line-thickness="1"
                  truncate-line="both"
                  :dot-color="groupStyles[groupSummary.group].color"
                  fill-dot
                  :size="8"
                  class="monthly-plan__timeline"
                >
                  <v-timeline-item
                    v-for="task in groupStates[groupSummary.group].tasks"
                    :key="task.id"
                    role="listitem"
                  >
                    <RouterLink
                      :to="`/tasks/${encodeURIComponent(task.id)}`"
                      class="monthly-plan__task"
                    >
                      <time
                        :datetime="task.date"
                        class="text-body-2 text-no-wrap"
                      >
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
                        <UserTaskTag
                          v-if="task.source === 'user'"
                          class="mt-1"
                        />
                        <span v-if="task.target" class="d-block text-body-2">{{
                          task.target
                        }}</span>
                      </span>
                      <v-icon
                        icon="mdi-chevron-right"
                        size="small"
                        color="blue-grey-darken-2"
                      />
                    </RouterLink>
                  </v-timeline-item>
                </v-timeline>
                <v-infinite-scroll
                  v-if="
                    groupStates[groupSummary.group].nextPageToken &&
                    plan.progress.status === 'ready'
                  "
                  :key="`${plot.id}:${month}:${groupSummary.group}`"
                  :margin="120"
                  class="monthly-plan__pagination"
                  @load="loadMore(groupSummary.group, $event)"
                >
                  <template #loading>
                    <div class="d-flex align-center ga-2" role="status">
                      <v-progress-circular
                        indeterminate
                        color="primary"
                        :size="20"
                      />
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
              </template>
            </v-expansion-panel-text>
          </v-expansion-panel>
        </template>
      </v-expansion-panels>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.monthly-plan {
  border-color: rgb(var(--v-theme-teal-lighten-3));
}

.monthly-plan__groups {
  display: block;
}

.monthly-plan__group {
  background: transparent;
  box-shadow: none;
}

.monthly-plan__group::after {
  display: none;
}

.monthly-plan__group :deep(.v-expansion-panel__shadow) {
  display: none;
}

.monthly-plan__divider {
  opacity: 1;
}

.monthly-plan__group-title {
  min-block-size: 48px;
  padding-block: 8px;
  padding-inline: 8px;
  background: transparent;
  color: rgb(var(--v-theme-blue-grey-darken-4));
}

.monthly-plan__group-title--accent {
  background-color: rgba(var(--v-theme-deep-orange-lighten-3), 0.25);
  border-radius: 4px;
}

.monthly-plan__group-heading {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-inline-size: 0;
}

.monthly-plan__count {
  color: rgb(var(--v-theme-blue-grey-darken-4));
  pointer-events: none;
}

.monthly-plan__group-body :deep(.v-expansion-panel-text__wrapper) {
  padding: 0 8px 4px;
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
