import { localCalendarDate } from '~/domain/calendar';
import type { Plot, Task } from '~/domain/garden';

type TaskTemplate = Pick<Task, 'id' | 'title' | 'type'> & { day: string };

const templatesByPlot: Record<string, TaskTemplate[] | undefined> = {
  dacha: [
    {
      id: 'system-inspect-apples',
      day: '05',
      title: 'Осмотреть яблони',
      type: 'inspection',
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
    }));
  });
}
