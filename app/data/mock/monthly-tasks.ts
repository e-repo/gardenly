import { localCalendarDate } from '~/domain/calendar';
import type { Plot, Task } from '~/domain/garden';

type TaskTemplate = Pick<Task, 'id' | 'title' | 'type' | 'plantId'> & {
  day: string;
};

const demoRows = [
  { day: '21', title: 'Проверить опоры у яблонь' },
  { day: '23', title: 'Осмотреть кусты смородины' },
  { day: '25', title: 'Проверить влажность почвы у роз' },
  { day: '27', title: 'Осмотреть кроны груш' },
] as const;

const dachaDemoTasks = Array.from({ length: 106 }, (_, index): TaskTemplate => {
  const row = demoRows[index % demoRows.length] ?? demoRows[0];
  const number = index + 1;

  return {
    id: `system-dacha-demo-${String(number).padStart(3, '0')}`,
    title: `${row.title} — зона ${String(Math.floor(index / demoRows.length) + 1)}`,
    day: row.day,
    type: 'inspection',
  };
});

const templatesByPlot: Record<string, TaskTemplate[] | undefined> = {
  dacha: [
    {
      id: 'system-inspect-apples',
      day: '05',
      title: 'Осмотреть яблони',
      type: 'inspection',
      plantId: 'apple-antonovka',
    },
    {
      id: 'system-inspect-roses',
      day: '12',
      title: 'Проверить состояние роз',
      type: 'inspection',
    },
    {
      id: 'system-prune-currants',
      day: '19',
      title: 'Санитарная обрезка смородины',
      type: 'pruning',
    },
    {
      id: 'system-treat-apples',
      day: '20',
      title: 'Обработка яблони',
      type: 'treatment',
      plantId: 'apple-antonovka',
    },
    ...dachaDemoTasks,
  ],
  home: [
    {
      id: 'system-inspect-beds',
      day: '08',
      title: 'Осмотреть места для будущих посадок',
      type: 'inspection',
    },
  ],
};

export function createSystemTaskExamples(plots: Plot[], now: Date): Task[] {
  return plots.flatMap((plot): Task[] => {
    const month = localCalendarDate(now, plot.location.timezone).slice(0, 7);

    return (templatesByPlot[plot.id] ?? []).map(({ day, ...task }) => ({
      ...task,
      plotId: plot.id,
      date: `${month}-${day}`,
      source: 'system',
      status: 'open',
    }));
  });
}
