import { defineStore } from 'pinia';
import { utcInstant } from '~/domain/calendar';
import type { CompleteTaskInput, Task } from '~/domain/garden';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

export interface CompletionNotice {
  plotId: string;
  taskId: string;
  source: Task['source'];
  recordId: string;
}

export const useTaskCompletionStore = defineStore('task-completion', () => {
  const repository = useGardenRepository();
  const notifications = useErrorNotificationsStore();
  const statuses = shallowReactive(new Map<string, Task['status']>());
  const pending = shallowReactive(new Set<string>());
  const notice = shallowRef<CompletionNotice | null>(null);
  const lastChangedTask = shallowRef<Task>();
  const completeError = 'notifications.errors.completeTask';

  function status(task: Task): Task['status'] {
    return statuses.get(task.id) ?? task.status;
  }

  async function complete(
    task: Task,
    input: CompleteTaskInput = { performedAt: utcInstant(new Date()) },
  ): Promise<boolean> {
    if (pending.has(task.id) || status(task) === 'completed') {
      return false;
    }
    pending.add(task.id);
    notifications.clearError(completeError);
    try {
      const result = await repository.completeTask(task.id, input);
      statuses.set(task.id, result.task.status);
      lastChangedTask.value = result.task;
      notice.value = {
        plotId: task.plotId,
        taskId: task.id,
        source: task.source,
        recordId: result.recordId,
      };
      return true;
    } catch {
      notifications.showError(completeError);
      return false;
    } finally {
      pending.delete(task.id);
    }
  }

  function dismissNotice(recordId: string): void {
    if (notice.value?.recordId === recordId) notice.value = null;
  }

  return {
    statuses,
    pending,
    notice,
    lastChangedTask,
    status,
    complete,
    dismissNotice,
  };
});
