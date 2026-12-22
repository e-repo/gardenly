import { localCalendarDate, utcInstant } from '~/domain/calendar';
import type {
  MonthlyTaskGroup,
  Plot,
  Task,
  TaskCareInterval,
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

const HOUR_MS = 3_600_000;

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
      const end = utcInstant(new Date(hour.getTime() + 5 * HOUR_MS));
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

interface TimeSpan {
  start: string;
  end: string;
}

function collectSuitableSpans(
  intervals: readonly ForecastInterval[],
  startIndex: number,
  monthEnd: string,
  reason: TaskWeatherWindow['reason'],
): TimeSpan[] {
  const spans: TimeSpan[] = [];
  let activeSpan: TimeSpan | undefined;
  for (const row of intervals.slice(startIndex)) {
    if (row.start >= monthEnd) break;
    if (!isSuitable(row, reason)) {
      activeSpan = undefined;
      continue;
    }
    const end = row.end > monthEnd ? monthEnd : row.end;
    if (end <= row.start) {
      activeSpan = undefined;
      continue;
    }
    if (activeSpan?.end === row.start) {
      activeSpan.end = end;
    } else {
      activeSpan = { start: row.start, end };
      spans.push(activeSpan);
    }
  }
  return spans;
}

function hasDuration(start: string, end: string, minMs: number): boolean {
  return Date.parse(end) - Date.parse(start) >= minMs;
}

interface RepeatTreatmentWindows {
  activeWindow?: TaskWeatherWindow;
  nextWindow?: TaskWeatherWindow;
}

function matchSpanWindow(
  span: TimeSpan,
  earliest: string,
  now: string,
  minMs: number,
  isAllowed: boolean,
): RepeatTreatmentWindows | undefined {
  const usableStart = span.start >= earliest ? span.start : earliest;
  if (usableStart >= span.end) return undefined;
  const window: TaskWeatherWindow = {
    start: usableStart,
    end: span.end,
    reason: 'repeatTreatment',
  };
  if (isAllowed && usableStart <= now && now < span.end) {
    return hasDuration(now, span.end, minMs)
      ? { activeWindow: window }
      : undefined;
  }
  return usableStart > now && hasDuration(usableStart, span.end, minMs)
    ? { nextWindow: window }
    : undefined;
}

export function evaluateRepeatTreatmentWindows(
  intervals: readonly ForecastInterval[],
  now: string,
  monthEnd: string,
  careInterval: TaskCareInterval,
  minimumDryHours: number,
): RepeatTreatmentWindows {
  const currentIndex = intervals.findIndex(
    (row) => row.start <= now && now < row.end,
  );
  if (
    intervals[currentIndex]?.precipitationMm === undefined ||
    careInterval.status === 'insufficient-data' ||
    !careInterval.earliestAllowedAt
  ) {
    return {};
  }

  const minMs = minimumDryHours * HOUR_MS;
  const isAllowed = careInterval.status === 'allowed';
  const spans = collectSuitableSpans(
    intervals,
    currentIndex,
    monthEnd,
    'repeatTreatment',
  );

  for (const span of spans) {
    const matched = matchSpanWindow(
      span,
      careInterval.earliestAllowedAt,
      now,
      minMs,
      isAllowed,
    );
    if (matched) return matched;
  }

  return {};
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
      const lastStart = utcInstant(new Date(Date.parse(end) - 2 * HOUR_MS));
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
