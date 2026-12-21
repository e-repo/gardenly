<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router';
import UserTaskTag from '~/shared/components/UserTaskTag.vue';
import { useTaskCompletionStore } from '../task-completion-store';

const completion = useTaskCompletionStore();
const route = useRoute();

watch(
  () => route.fullPath,
  (path) => {
    if (completion.notice && path.startsWith('/plots/')) {
      completion.dismissNotice(completion.notice.recordId);
    }
  },
);
</script>

<template>
  <v-snackbar
    v-if="completion.notice"
    :key="completion.notice.recordId"
    :model-value="true"
    :timeout="10000"
    timer="teal-lighten-3"
    color="teal-lighten-5"
    :content-props="{ class: 'text-blue-grey-darken-4' }"
    location="bottom"
    @update:model-value="
      !$event &&
      completion.notice &&
      completion.dismissNotice(completion.notice.recordId)
    "
  >
    <div>
      <UserTaskTag v-if="completion.notice.source === 'user'" class="me-2" />
      <span>
        {{ $t('pages.tasks.completion.notice') }}
        <RouterLink
          :to="`/plots/${encodeURIComponent(completion.notice.plotId)}/history`"
          class="text-teal-darken-4 font-weight-medium completion-notice__history"
        >
          {{ $t('pages.tasks.completion.historyLink') }}
        </RouterLink>
      </span>
    </div>
    <template #actions>
      <v-btn
        icon="mdi-close"
        color="teal-darken-4"
        :min-width="44"
        :min-height="44"
        :aria-label="$t('notifications.close')"
        @click="completion.dismissNotice(completion.notice.recordId)"
      />
    </template>
  </v-snackbar>
</template>

<style scoped>
.completion-notice__history {
  text-decoration: underline;
  text-underline-offset: 2px;
  padding-block: 10px;
}
</style>
