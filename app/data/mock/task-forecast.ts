import { localCalendarDate, utcInstant } from '~/domain/calendar';
import type {
  MonthlyTaskGroup,
  Plot,
  Task,
  TaskWeatherWindow,
} from '~/domain/garden';
import { treatmentTimeToUtc } from '~/shared/local-treatment-time';

export interface ForecastInterval {
  start: string;
  end: string;
  precipitationMm?: number;
  temperatureC?: number;
  windMs?: number;
}

export type ReadForecast = (plot: Plot) => readonly ForecastInterval[];

export function prepareForecast(issued: Date): ReadForecast {
  return (plot) => {
    if (plot.id !== 'dacha' && plot.id !== 'home') return [];
    const zone = plot.location.timezone;
    const day = new Date(localCalendarDate(issued, zone) + 'T00:00:00Z');
    const intervals: ForecastInterval[] = [];
    const hour = new Date(issued);
    hour.setUTCMinutes(0, 0, 0);
    let start = utcInstant(hour);
    if (plot.id === 'dacha') {
      const end = utcInstant(new Date(hour.getTime() + 5 * 3600000));
      intervals.push({
        start,
        end,
        precipitationMm: 0,
        temperatureC: 18,
        windMs: 2,
      });
      start = end;
    }
    for (let index = 0; index < 7; index++) {
      day.setUTCDate(day.getUTCDate() + 1);
      const end = treatmentTimeToUtc(
        day.toISOString().slice(0, 10),
        '00:00',
        zone,
      );
      if (!end || end <= start) continue;
      intervals.push({
        start,
        end,
        temperatureC: 16,
        windMs: index === 3 ? undefined : 2,
        precipitationMm: index < 3 ? 3 : 0,
      });
      start = end;
    }
    return intervals;
  };
}

function isSuitable(
  interval: ForecastInterval,
  reason: TaskWeatherWindow['reason'],
): boolean {
  if (interval.precipitationMm !== 0) return false;
  if (reason === 'dryInspection') return true;
  const { temperatureC, windMs } = interval;
  return (
    temperatureC !== undefined &&
    temperatureC >= 10 &&
    temperatureC <= 25 &&
    windMs !== undefined &&
    windMs >= 1 &&
    windMs <= 3
  );
}

export function evaluateForecast(
  intervals: readonly ForecastInterval[],
  now: string,
  monthEnd: string,
) {
  const index = intervals.findIndex((row) => row.start <= now && now < row.end);
  const current = intervals[index];
  function windowFor(
    reason: TaskWeatherWindow['reason'],
  ): TaskWeatherWindow | undefined {
    if (!current || !isSuitable(current, reason)) return;
    let end = current.end;
    for (const next of intervals.slice(index + 1)) {
      if (next.start !== end || !isSuitable(next, reason)) break;
      end = next.end;
    }
    if (end > monthEnd) end = monthEnd;
    // The demo product needs two dry hours after starting the work.
    if (reason === 'initialTreatment') {
      const lastStart = utcInstant(new Date(Date.parse(end) - 2 * 3600000));
      if (lastStart < now) return;
      end = lastStart;
    }
    return { start: current.start, end, reason };
  }
  return {
    available: current?.precipitationMm !== undefined,
    inspection: windowFor('dryInspection'),
    initialTreatment: windowFor('initialTreatment'),
  };
}

export function taskWindow(
  task: Task,
  forecast: ReturnType<typeof evaluateForecast>,
  month: string,
): TaskWeatherWindow | undefined {
  if (task.status !== 'open' || task.date.slice(0, 7) !== month) return;
  if (task.type === 'inspection') return forecast.inspection;
  if (task.type === 'treatment' && task.id === 'system-first-treatment')
    return forecast.initialTreatment;
}

export function taskWeatherGroup(
  task: Task,
  forecast: ReturnType<typeof evaluateForecast>,
  month: string,
): MonthlyTaskGroup {
  if (task.type !== 'inspection' && task.type !== 'treatment') {
    return 'any-weather';
  }
  return taskWindow(task, forecast, month) ? 'weather-open' : 'weather-waiting';
}
