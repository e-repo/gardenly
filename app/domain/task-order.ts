import type { Task } from './garden';

export function compareTaskOrder(
  first: Pick<Task, 'date' | 'id'>,
  second: Pick<Task, 'date' | 'id'>,
): number {
  const byDate = first.date.localeCompare(second.date);
  if (byDate !== 0 || first.id === second.id) {
    return byDate;
  }
  return first.id < second.id ? -1 : 1;
}
