import { isCalendarDate, isUtcInstant, utcInstant } from '~/domain/calendar';
import type { CareRecord, Task, TaskCareInterval } from '~/domain/garden';
import { treatmentTimeToUtc } from '~/shared/local-treatment-time';

export interface CareIntervalRule {
  taskId: string;
  minimumIntervalHours: number;
  allowedProducts: readonly string[];
  targetScope: 'plant' | 'plot';
  minimumDryHours: number;
}

const HOUR_MS = 3_600_000;

export const syntheticCareIntervalRules: ReadonlyMap<string, CareIntervalRule> =
  new Map([
    [
      'system-treat-apples',
      {
        taskId: 'system-treat-apples',
        minimumIntervalHours: 14 * 24,
        allowedProducts: ['Скор'],
        targetScope: 'plant',
        minimumDryHours: 2,
      },
    ],
  ]);

export function careIntervalRuleFor(task: Task): CareIntervalRule | undefined {
  if (task.type !== 'treatment') return undefined;
  return syntheticCareIntervalRules.get(task.id);
}

export function normalizeProductName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru');
}

function nextCalendarDate(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function recordEffectiveInstant(
  record: CareRecord,
  timeZone: string,
): string | null {
  if (record.performedAt !== undefined) {
    return isUtcInstant(record.performedAt) ? record.performedAt : null;
  }
  if (!isCalendarDate(record.performedDate)) return null;
  const nextDay = nextCalendarDate(record.performedDate);
  return (
    treatmentTimeToUtc(nextDay, '00:00', timeZone) ??
    treatmentTimeToUtc(nextDay, '01:00', timeZone)
  );
}

type MatchOutcome = 'match' | 'mismatch' | 'ambiguous';

function matchTarget(
  task: Task,
  record: CareRecord,
  rule: CareIntervalRule,
): MatchOutcome {
  if (rule.targetScope === 'plant' && task.plantId !== undefined) {
    if (record.plantId === task.plantId) return 'match';
    return record.plantId !== undefined ? 'mismatch' : 'ambiguous';
  }
  return record.plantId === undefined ? 'match' : 'ambiguous';
}

function matchProduct(
  record: CareRecord,
  allowed: ReadonlySet<string>,
): MatchOutcome {
  const normalized = record.productName
    ? normalizeProductName(record.productName)
    : '';
  if (!normalized) return 'ambiguous';
  return allowed.has(normalized) ? 'match' : 'mismatch';
}

type RecordClassification =
  | { kind: 'ignore' }
  | { kind: 'confirmed'; performedAt: string }
  | { kind: 'ambiguous'; performedAt: string | null };

function classifyRecord(
  task: Task,
  record: CareRecord,
  rule: CareIntervalRule,
  allowed: ReadonlySet<string>,
  timeZone: string,
): RecordClassification {
  if (record.plotId !== task.plotId || record.type !== 'treatment') {
    return { kind: 'ignore' };
  }
  const target = matchTarget(task, record, rule);
  const product = matchProduct(record, allowed);
  if (target === 'mismatch' || product === 'mismatch') {
    return { kind: 'ignore' };
  }
  const performedAt = recordEffectiveInstant(record, timeZone);
  if (target === 'match' && product === 'match' && performedAt !== null) {
    return { kind: 'confirmed', performedAt };
  }
  return { kind: 'ambiguous', performedAt };
}

function maxInstant(current: string | null, candidate: string): string {
  return current === null || candidate > current ? candidate : current;
}

interface RecordSummary {
  latestConfirmedAt: string | null;
  latestAmbiguousAt: string | null;
  hasUnknownTimeAmbiguity: boolean;
}

function summarizeRelevantRecords(
  task: Task,
  rule: CareIntervalRule,
  records: readonly CareRecord[],
  timeZone: string,
): RecordSummary {
  const allowed = new Set(rule.allowedProducts.map(normalizeProductName));
  const summary: RecordSummary = {
    latestConfirmedAt: null,
    latestAmbiguousAt: null,
    hasUnknownTimeAmbiguity: false,
  };

  for (const record of records) {
    const result = classifyRecord(task, record, rule, allowed, timeZone);
    if (result.kind === 'confirmed') {
      summary.latestConfirmedAt = maxInstant(
        summary.latestConfirmedAt,
        result.performedAt,
      );
    } else if (result.kind === 'ambiguous') {
      if (result.performedAt === null) {
        summary.hasUnknownTimeAmbiguity = true;
      } else {
        summary.latestAmbiguousAt = maxInstant(
          summary.latestAmbiguousAt,
          result.performedAt,
        );
      }
    }
  }

  return summary;
}

function hasBlockingAmbiguity(summary: RecordSummary): boolean {
  if (summary.hasUnknownTimeAmbiguity) return true;
  if (summary.latestAmbiguousAt === null) return false;
  return (
    summary.latestConfirmedAt === null ||
    summary.latestAmbiguousAt > summary.latestConfirmedAt
  );
}

export function evaluateCareInterval(
  task: Task,
  rule: CareIntervalRule,
  records: readonly CareRecord[] | null,
  timeZone: string,
  now: string,
): TaskCareInterval {
  if (records === null) {
    return { status: 'insufficient-data', reason: 'historyUnavailable' };
  }
  const summary = summarizeRelevantRecords(task, rule, records, timeZone);
  if (hasBlockingAmbiguity(summary)) {
    return { status: 'insufficient-data', reason: 'ambiguousRecord' };
  }
  if (summary.latestConfirmedAt === null) {
    return { status: 'insufficient-data', reason: 'noMatchingRecord' };
  }

  const earliestAllowedAt = utcInstant(
    new Date(
      Date.parse(summary.latestConfirmedAt) +
        rule.minimumIntervalHours * HOUR_MS,
    ),
  );
  return now >= earliestAllowedAt
    ? { status: 'allowed', reason: 'intervalSatisfied', earliestAllowedAt }
    : { status: 'waiting', reason: 'intervalActive', earliestAllowedAt };
}
