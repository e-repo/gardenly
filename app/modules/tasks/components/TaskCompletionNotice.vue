<script setup lang="ts">
import UserTaskTag from '~/shared/components/UserTaskTag.vue';
import { useTaskCompletionStore } from '../task-completion-store';

const completion = useTaskCompletionStore();
</script>

<template>
  <v-snackbar
    v-if="completion.undoable"
    :key="completion.undoable.recordId"
    :model-value="true"
    :timeout="completion.pending.has(completion.undoable.taskId) ? -1 : 10000"
    color="teal-lighten-5"
    :content-props="{ class: 'text-blue-grey-darken-4' }"
    location="bottom"
    @update:model-value="
      !$event &&
      completion.undoable &&
      completion.dismissUndo(completion.undoable.recordId)
    "
  >
    <UserTaskTag v-if="completion.undoable.source === 'user'" class="me-2" />
    {{
      $t('pages.tasks.completion.notice', { title: completion.undoable.title })
    }}
    <template #actions>
      <v-btn
        color="teal-darken-4"
        :loading="completion.pending.has(completion.undoable.taskId)"
        :disabled="completion.pending.has(completion.undoable.taskId)"
        min-height="44"
        @click="completion.undo(completion.undoable.recordId)"
      >
        {{ $t('pages.tasks.completion.undo') }}
      </v-btn>
    </template>
  </v-snackbar>
</template>
