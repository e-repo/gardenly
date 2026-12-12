import { isCalendarDate, utcInstant } from '~/domain/calendar';

function plotDateTimeFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

function wallTime(formatter: Intl.DateTimeFormat, date: Date): string {
  const {
    year = '',
    month = '',
    day = '',
    hour = '',
    minute = '',
    second = '',
  } = Object.fromEntries(
    formatter.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${year.padStart(4, '0')}-${month}-${day}T${hour}:${minute}:${second}`;
}

export function localTreatmentFields(
  instant: Date,
  timeZone: string,
): { date: string; time: string } {
  const local = wallTime(plotDateTimeFormatter(timeZone), instant);
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

export function isClockTime(time: string): boolean {
  return time.length === 5 && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function treatmentTimeToUtc(
  date: string,
  time: string,
  timeZone: string,
): string | null {
  if (!isCalendarDate(date) || !isClockTime(time)) return null;

  const local = `${date}T${time}:00`;
  const wallMilliseconds = Date.parse(`${local}Z`);
  const formatter = plotDateTimeFormatter(timeZone);
  const day = 24 * 60 * 60 * 1000;
  const matches = [];
  // Try the offsets on both sides of a clock change and verify each by round trip.
  for (const sample of [
    wallMilliseconds - day,
    wallMilliseconds,
    wallMilliseconds + day,
  ]) {
    const offset =
      Date.parse(`${wallTime(formatter, new Date(sample))}Z`) - sample;
    const candidate = new Date(wallMilliseconds - offset);
    if (
      Number.isFinite(candidate.getTime()) &&
      wallTime(formatter, candidate) === local
    ) {
      matches.push(candidate.getTime());
    }
  }

  // A repeated wall time resolves to its first occurrence. Skipped times have no match.
  return matches.length ? utcInstant(new Date(Math.min(...matches))) : null;
}
