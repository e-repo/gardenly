import { localCalendarDate } from '~/domain/calendar';
import type { Plot, Task } from '~/domain/garden';

type TaskTemplate = Pick<Task, 'id' | 'title' | 'type' | 'plantId'> & {
  day: string;
};

const demoRows = [
  'Подготовить опоры для яблонь',
  'Подвязать молодые груши',
  'Обновить этикетки смородины',
  'Замульчировать приствольные круги',
  'Прополоть розарий',
  'Заменить повреждённые капельницы',
  'Обновить подвязки малины',
] as const;

const dachaDemoTasks = Array.from({ length: 105 }, (_, index): TaskTemplate => {
  const title = demoRows[index % demoRows.length] ?? demoRows[0];
  const number = index + 1;

  return {
    id: `system-dacha-demo-${String(number).padStart(3, '0')}`,
    title: `${title} — ряд ${String((index % 15) + 1)}`,
    day: String(21 + Math.floor(index / 15)),
    type: 'other',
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
    {
      id: 'system-first-treatment',
      day: '27',
      title: 'Первичная обработка груш',
      type: 'treatment',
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
