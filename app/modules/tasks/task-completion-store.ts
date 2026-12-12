import { defineStore } from 'pinia';
import { utcInstant } from '~/domain/calendar';
import type { CompleteTaskInput, Task } from '~/domain/garden';
import { useErrorNotificationsStore } from '~/shared/error-notifications-store';

interface UndoableCompletion {
  taskId: string;
  title: string;
  source: Task['source'];
  recordId: string;
}

export const useTaskCompletionStore = defineStore('task-completion', () => {
  const repository = useGardenRepository();
  const notifications = useErrorNotificationsStore();
  const statuses = shallowReactive(new Map<string, Task['status']>());
  const pending = shallowReactive(new Set<string>());
  const undoable = shallowRef<UndoableCompletion | null>(null);
  const lastChangedTask = shallowRef<Task>();
  const completeError = 'notifications.errors.completeTask';
  const undoError = 'notifications.errors.undoTaskCompletion';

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
      if (task.type !== 'treatment') {
        undoable.value = {
          taskId: task.id,
          title: task.title,
          source: task.source,
          recordId: result.recordId,
        };
      }
      return true;
    } catch {
      notifications.showError(completeError);
      return false;
    } finally {
      pending.delete(task.id);
    }
  }

  function dismissUndo(recordId: string): void {
    if (undoable.value?.recordId === recordId) undoable.value = null;
  }

  async function undo(recordId: string): Promise<void> {
    const completion = undoable.value;
    if (
      !completion ||
      completion.recordId !== recordId ||
      pending.has(completion.taskId)
    ) {
      return;
    }
    const { taskId } = completion;
    pending.add(taskId);
    notifications.clearError(undoError);
    try {
      const task = await repository.undoTaskCompletion(taskId, recordId);
      statuses.set(taskId, task.status);
      lastChangedTask.value = task;
      dismissUndo(recordId);
    } catch {
      notifications.showError(undoError);
    } finally {
      pending.delete(taskId);
    }
  }

  return {
    statuses,
    pending,
    undoable,
    lastChangedTask,
    status,
    complete,
    dismissUndo,
    undo,
  };
});
