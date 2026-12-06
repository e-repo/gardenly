import { describe, expect, it } from 'vitest';
import {
  localTreatmentFields,
  treatmentTimeToUtc,
} from '~/modules/tasks/local-treatment-time';

describe('Local treatment time', () => {
  it('uses the plot calendar date and time at midnight with a fractional offset', () => {
    const moment = new Date('2026-04-30T18:30:15Z');
    expect(localTreatmentFields(moment, 'Asia/Kolkata')).toEqual({
      date: '2026-05-01',
      time: '00:00',
    });
    expect(treatmentTimeToUtc('2026-05-01', '00:15', 'Asia/Kolkata')).toBe(
      '2026-04-30T18:45:00Z',
    );
  });

  it('rejects skipped and invalid times and uses the first occurrence of a repeated time', () => {
    const timeZone = 'America/New_York';
    expect(treatmentTimeToUtc('2026-03-08', '02:30', timeZone)).toBeNull();
    expect(treatmentTimeToUtc('2026-11-01', '01:30', timeZone)).toBe(
      '2026-11-01T05:30:00Z',
    );
    expect(treatmentTimeToUtc('2026-11-01', '24:00', timeZone)).toBeNull();
    expect(treatmentTimeToUtc('2026-11-31', '01:30', timeZone)).toBeNull();
  });
});
