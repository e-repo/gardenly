<script setup lang="ts">
import TaskDetails from '~/modules/tasks/components/TaskDetails.vue';

const route = useRoute();
const taskId = computed(() => String(route.params.taskId));
</script>

<template>
  <TaskDetails :task-id="taskId" />
</template>
