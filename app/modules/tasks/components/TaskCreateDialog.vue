<script setup lang="ts">
import { isCalendarDate, localCalendarDate } from '~/domain/calendar';
import type { Plot, Task } from '~/domain/garden';
import CalendarDateField from '~/shared/components/CalendarDateField.vue';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

const props = defineProps<{ plot: Plot }>();
const emit = defineEmits<{ opened: [now: Date]; created: [task: Task] }>();

const errorKey = 'notifications.errors.createTask';
const repository = useGardenRepository();
const notifications = useErrorNotificationsStore();
const dialogTitleId = useId();
const open = shallowRef(false);
const saving = shallowRef(false);
const submitted = shallowRef(false);
const context = shallowRef<{ plot: Plot; month: string }>();
const title = shallowRef('');
const date = shallowRef('');

const titleMissing = computed(() => title.value.trim() === '');
const dateError = computed(() => {
  if (!isCalendarDate(date.value)) {
    return 'pages.tasks.form.dateInvalid';
  }
  return date.value.slice(0, 7) === context.value?.month
    ? null
    : 'pages.tasks.form.dateOutsideMonth';
});

watch(open, (visible) => {
  if (!visible) {
    notifications.clearError(errorKey);
    return;
  }

  const now = new Date();
  date.value = localCalendarDate(now, props.plot.location.timezone);
  context.value = { plot: props.plot, month: date.value.slice(0, 7) };
  title.value = '';
  submitted.value = false;
  emit('opened', now);
});

async function save(): Promise<void> {
  if (saving.value || !context.value) {
    return;
  }
  submitted.value = true;
  if (titleMissing.value || dateError.value) {
    return;
  }

  saving.value = true;
  try {
    const created = await repository.createTask({
      plotId: context.value.plot.id,
      title: title.value.trim(),
      date: date.value,
    });
    emit('created', created);
    open.value = false;
  } catch {
    notifications.showError(errorKey);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <v-dialog
    v-model="open"
    :aria-labelledby="dialogTitleId"
    :persistent="saving"
    max-width="440"
  >
    <template #activator="{ props: activatorProps }">
      <v-btn
        v-bind="activatorProps"
        :aria-label="$t('pages.tasks.form.add')"
        color="primary"
        variant="elevated"
        icon="mdi-plus"
        :width="44"
        :height="44"
      />
    </template>
    <v-card>
      <v-card-title :id="dialogTitleId" tag="h2" class="text-wrap">{{
        $t('pages.tasks.form.add')
      }}</v-card-title>
      <form v-if="context" novalidate @submit.prevent="save">
        <v-card-text>
          <p class="mb-4 task-create__plot">
            {{ $t('pages.tasks.form.plot', { name: context.plot.name }) }}
          </p>
          <v-text-field
            v-model="title"
            :label="$t('pages.tasks.form.title')"
            :error-messages="
              submitted && titleMissing
                ? $t('pages.tasks.form.titleRequired')
                : []
            "
            :disabled="saving"
            variant="outlined"
            required
          />
          <CalendarDateField
            v-model="date"
            :allowed-month="context.month"
            :label="$t('pages.tasks.form.date')"
            :error-messages="submitted && dateError ? $t(dateError) : ''"
            :disabled="saving"
          />
        </v-card-text>
        <v-card-actions class="flex-wrap justify-end">
          <v-btn :disabled="saving" :height="44" @click="open = false">
            {{ $t('pages.tasks.form.cancel') }}
          </v-btn>
          <v-btn
            type="submit"
            :loading="saving"
            :disabled="saving"
            :height="44"
            color="primary"
            variant="elevated"
          >
            {{ $t('pages.tasks.form.save') }}
          </v-btn>
        </v-card-actions>
      </form>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.task-create__plot {
  overflow-wrap: anywhere;
}
</style>
