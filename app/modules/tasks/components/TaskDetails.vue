<script setup lang="ts">
import UserTaskTag from '~/shared/components/UserTaskTag.vue';
import type { Plot, TaskDetails } from '~/domain/garden';
import DetailHeader from '~/shared/components/DetailHeader.vue';
import { useTaskCompletionStore } from '../task-completion-store';
import TaskTreatmentDialog from './TaskTreatmentDialog.vue';

type DetailsState =
  | { status: 'loading' | 'missing' | 'error' }
  | { status: 'ready'; details: TaskDetails; plot: Plot };

const props = defineProps<{ taskId: string }>();
const repository = useGardenRepository();
const completion = useTaskCompletionStore();
const { locale, t } = useI18n();
const state = shallowRef<DetailsState>({ status: 'loading' });
const reload = shallowRef(0);
const confirmOpen = shallowRef(false);
const treatmentOpen = shallowRef(false);
const titleId = useId();
const confirmTitleId = useId();
const confirmDescriptionId = useId();

const taskContext = computed(() => {
  if (state.value.status !== 'ready') return '';
  const { details, plot } = state.value;
  return details.target
    ? t('pages.tasks.details.plotAndPlant', {
        plot: plot.name,
        plant: details.target,
      })
    : plot.name;
});

const recommendation = computed(() => {
  if (state.value.status !== 'ready') return;
  const { details, plot } = state.value;
  const window = details.weatherWindow;
  if (!window || completion.status(details.task) !== 'open') return;
  const formatter = new Intl.DateTimeFormat(locale.value, {
    timeZone: plot.location.timezone,
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
  return {
    range: formatter.formatRange(new Date(window.start), new Date(window.end)),
    reason: window.reason,
  };
});

const backLink = computed(() => ({
  path: '/tasks',
  query: state.value.status === 'ready' ? { plotId: state.value.plot.id } : {},
}));
const plannedDate = computed(() =>
  state.value.status === 'ready'
    ? new Intl.DateTimeFormat(locale.value, {
        dateStyle: 'long',
        timeZone: 'UTC',
      }).format(new Date(`${state.value.details.task.date}T00:00:00Z`))
    : '',
);

watch(
  [() => props.taskId, reload],
  async ([taskId], _previous, onCleanup) => {
    state.value = { status: 'loading' };
    confirmOpen.value = false;
    treatmentOpen.value = false;
    const request = new AbortController();
    const isCurrent = () => !request.signal.aborted;
    onCleanup(() => {
      request.abort();
    });

    try {
      const details = await repository.getTask(taskId);
      if (!isCurrent()) return;
      const plot = details
        ? await repository.getPlot(details.task.plotId)
        : null;
      if (isCurrent()) {
        state.value =
          details && plot
            ? { status: 'ready', details, plot }
            : { status: 'missing' };
      }
    } catch {
      if (isCurrent()) state.value = { status: 'error' };
    }
  },
  { immediate: true },
);

function markTask(): void {
  if (state.value.status !== 'ready') return;
  const { task } = state.value.details;
  if (task.type === 'treatment') {
    treatmentOpen.value = true;
    return;
  }

  confirmOpen.value = true;
}

async function confirmComplete(): Promise<void> {
  if (state.value.status !== 'ready') return;
  const { task } = state.value.details;
  if (await completion.complete(task)) {
    confirmOpen.value = false;
  }
}
</script>

<template>
  <div>
    <DetailHeader
      :title="
        state.status === 'ready'
          ? state.details.task.title
          : $t('pages.tasks.details.title')
      "
      :subtitle="taskContext"
      :title-id="titleId"
    >
      <template #leading>
        <v-btn
          icon="mdi-arrow-left"
          :to="backLink"
          :active="false"
          variant="text"
          color="blue-grey-darken-2"
          :min-width="44"
          :min-height="44"
          :aria-label="$t('pages.tasks.details.back')"
        />
      </template>
    </DetailHeader>
    <div
      v-if="state.status === 'loading'"
      class="d-flex align-center ga-3"
      role="status"
    >
      <v-progress-circular indeterminate color="primary" :size="24" />
      {{ $t('pages.tasks.details.loading') }}
    </div>
    <p v-else-if="state.status === 'missing'" role="status">
      {{ $t('pages.tasks.details.notFound') }}
    </p>
    <div v-else-if="state.status === 'error'">
      <p role="alert">{{ $t('pages.tasks.details.loadError') }}</p>
      <v-btn
        variant="text"
        color="primary"
        min-height="44"
        @click="reload += 1"
      >
        {{ $t('pages.tasks.retry') }}
      </v-btn>
    </div>
    <template v-else-if="state.status === 'ready'">
      <v-card
        tag="section"
        :aria-labelledby="titleId"
        variant="outlined"
        class="task-details"
      >
        <v-card-text>
          <UserTaskTag
            v-if="state.details.task.source === 'user'"
            class="mb-3"
          />
          <dl class="task-details__summary">
            <dt>{{ $t('pages.tasks.details.plannedDate') }}</dt>
            <dd>
              <time :datetime="state.details.task.date">{{ plannedDate }}</time>
            </dd>
            <dt>{{ $t('pages.tasks.details.status') }}</dt>
            <dd>
              {{
                $t(
                  `pages.tasks.details.statuses.${completion.status(state.details.task)}`,
                )
              }}
            </dd>
          </dl>
          <div v-if="recommendation" class="mt-4 pa-3 bg-deep-orange-lighten-3">
            <h2 class="text-subtitle-1">
              {{ $t('pages.tasks.recommendations.title') }}
            </h2>
            <p class="font-weight-medium mb-1">
              {{
                $t('pages.tasks.recommendations.period', {
                  range: recommendation.range,
                })
              }}
            </p>
            <p>
              {{ $t(`pages.tasks.recommendations.${recommendation.reason}`) }}
            </p>
          </div>
          <template v-if="state.details.instruction">
            <h2 class="text-subtitle-1 mt-5 mb-1">
              {{ $t('pages.tasks.details.instruction') }}
            </h2>
            <p>{{ state.details.instruction }}</p>
          </template>
        </v-card-text>
      </v-card>
      <v-btn
        v-if="completion.status(state.details.task) === 'open'"
        block
        class="mt-4"
        color="primary"
        variant="elevated"
        min-height="44"
        :loading="completion.pending.has(state.details.task.id)"
        :disabled="completion.pending.has(state.details.task.id)"
        @click="markTask"
      >
        {{ $t('pages.tasks.completion.mark') }}
      </v-btn>
      <v-dialog
        v-if="confirmOpen"
        :model-value="true"
        max-width="400"
        :persistent="completion.pending.has(state.details.task.id)"
        :aria-labelledby="confirmTitleId"
        :aria-describedby="confirmDescriptionId"
        @update:model-value="!$event && (confirmOpen = false)"
      >
        <v-card>
          <v-card-title :id="confirmTitleId" class="text-wrap">
            {{ $t('pages.tasks.completion.confirmTitle') }}
          </v-card-title>
          <v-card-text :id="confirmDescriptionId">
            {{
              $t('pages.tasks.completion.confirmDescription', {
                title: state.details.task.title,
              })
            }}
          </v-card-text>
          <v-card-actions class="flex-wrap">
            <v-btn
              :min-height="44"
              :disabled="completion.pending.has(state.details.task.id)"
              @click="confirmOpen = false"
            >
              {{ $t('pages.tasks.completion.cancel') }}
            </v-btn>
            <v-btn
              color="primary"
              :min-height="44"
              :loading="completion.pending.has(state.details.task.id)"
              :disabled="completion.pending.has(state.details.task.id)"
              @click="confirmComplete"
            >
              {{ $t('pages.tasks.completion.confirm') }}
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
      <TaskTreatmentDialog
        v-if="treatmentOpen"
        :task="state.details.task"
        :time-zone="state.plot.location.timezone"
        @close="treatmentOpen = false"
      />
    </template>
  </div>
</template>

<style scoped>
.task-details {
  border-color: rgb(var(--v-theme-teal-lighten-3));
  overflow-wrap: anywhere;
}

.task-details__summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: 8px 16px;
}
</style>
