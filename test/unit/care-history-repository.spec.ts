import { describe, expect, it } from 'vitest';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type { ManualCareInput } from '~/domain/garden';

const input: ManualCareInput = {
  type: 'treatment',
  performedAt: '2025-03-01T10:00:00Z',
  productName: ' Препарат ',
  dosage: ' 2 мл ',
};

describe('Manual care events', () => {
  it('creates independent manual records and moves an edited record without changing its identity', async () => {
    const repo = new MockGardenRepository();
    const first = await repo.createCareEvent('home', input);
    expect(first).toMatchObject({
      source: 'manual',
      productName: 'Препарат',
      dosage: '2 мл',
    });
    expect(first).not.toHaveProperty('taskId');
    const second = await repo.createCareEvent('home', {
      ...input,
      performedAt: '2025-03-02T10:00:00Z',
    });
    expect(await repo.getCareEvents('home')).toEqual([second, first]);
    const updated = await repo.updateCareEvent(first.id, {
      type: 'watering',
      performedAt: '2025-03-03T10:00:00Z',
      note: ' Полив ',
    });
    expect(updated).toMatchObject({
      id: first.id,
      plotId: 'home',
      createdAt: first.createdAt,
      source: 'manual',
      note: 'Полив',
    });
    expect(updated.productName).toBeUndefined();
    expect(updated.dosage).toBeUndefined();
    expect(await repo.getCareEvents('home')).toEqual([updated, second]);
  });

  it.each([
    { productName: ' ' },
    { dosage: undefined },
    { performedAt: '2025-02-29T00:00:00Z' },
    { performedAt: '2999-01-01T00:00:00Z' },
    { plantId: 'apple-antonovka' },
    { type: 'unknown' as ManualCareInput['type'] },
  ])('rejects invalid changes atomically %o', async (invalid) => {
    const repo = new MockGardenRepository();
    const original = await repo.createCareEvent('home', input);
    const other = await repo.getCareEvents('dacha');
    await expect(
      repo.createCareEvent('home', { ...input, ...invalid }),
    ).rejects.toThrow();
    await expect(
      repo.updateCareEvent(original.id, { ...input, ...invalid }),
    ).rejects.toThrow();
    expect(await repo.getCareEvents('home')).toEqual([original]);
    expect(await repo.getCareEvents('dacha')).toEqual(other);
  });

  it('protects task events, legacy events and unknown plots', async () => {
    const repo = new MockGardenRepository();
    const { eventId } = await repo.completeTask('system-inspect-apples', input);
    const original = await repo.getCareEvents('dacha');
    await expect(repo.createCareEvent('missing', input)).rejects.toThrow();
    for (const id of [eventId, 'dacha-inspection-2026-05-10', 'missing']) {
      await expect(repo.updateCareEvent(id, input)).rejects.toThrow();
    }
    expect(await repo.getCareEvents('dacha')).toEqual(original);
  });

  it('can retain a deleted plant link but cannot create a new link to it', async () => {
    const repo = new MockGardenRepository();
    const linked = { ...input, plantId: 'apple-antonovka' };
    const event = await repo.createCareEvent('dacha', linked);
    await repo.deletePlant(linked.plantId);
    await expect(
      repo.updateCareEvent(event.id, { ...linked, note: 'Правка' }),
    ).resolves.toMatchObject({ plantId: linked.plantId, note: 'Правка' });
    await expect(repo.createCareEvent('dacha', linked)).rejects.toThrow();
  });
});

describe('Care history pages', () => {
  const period = { start: '2025-03-01', end: '2025-03-02' };
  const plantId = 'apple-antonovka';
  const filters = { plantId, period, pageSize: 1 };

  it('filters by plant and inclusive plot days before paging', async () => {
    const repo = new MockGardenRepository();
    for (const performedAt of [
      '2025-02-28T20:59:59Z',
      '2025-02-28T21:00:00Z',
      '2025-03-02T20:59:59Z',
      '2025-03-02T21:00:00Z',
    ]) {
      await repo.createCareEvent('dacha', { ...input, performedAt, plantId });
    }
    await repo.createCareEvent('dacha', input);
    const first = await repo.getCareEventsPage('dacha', filters);
    expect(first.events.map((e) => e.performedAt)).toEqual([
      '2025-03-02T20:59:59Z',
    ]);
    expect(first.nextPageToken).toBeTruthy();
    const last = await repo.getCareEventsPage('dacha', {
      ...filters,
      pageToken: first.nextPageToken,
    });
    expect(last.events.map((e) => e.performedAt)).toEqual([
      '2025-02-28T21:00:00Z',
    ]);
    expect(last.nextPageToken).toBeUndefined();
  });

  it('uses a stable tie breaker for equal instants and binds cursors to the query', async () => {
    const repo = new MockGardenRepository();
    for (let i = 0; i < 3; i++)
      await repo.createCareEvent('dacha', { ...input, plantId });
    const first = await repo.getCareEventsPage('dacha', filters);
    const pageToken = first.nextPageToken;
    const rest = await repo.getCareEventsPage('dacha', {
      ...filters,
      pageToken,
      pageSize: 2,
    });
    const ids = [...first.events, ...rest.events].map((event) => event.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
    expect(rest.nextPageToken).toBeUndefined();
    await expect(
      repo.getCareEventsPage('home', { ...filters, pageToken }),
    ).rejects.toThrow();
    await expect(
      repo.getCareEventsPage('dacha', { plantId, pageToken }),
    ).rejects.toThrow();
    await expect(
      repo.getCareEventsPage('dacha', { period, pageToken }),
    ).rejects.toThrow();
    await expect(
      repo.getCareEventsPage('dacha', { pageToken: 'unknown' }),
    ).rejects.toThrow();
  });

  it('rejects invalid date ranges and negative page sizes', async () => {
    const repo = new MockGardenRepository();
    for (const start of ['2025-02-30', '2025-03-03']) {
      await expect(
        repo.getCareEventsPage('dacha', { period: { ...period, start } }),
      ).rejects.toThrow();
    }
    await expect(
      repo.getCareEventsPage('dacha', { pageSize: -1 }),
    ).rejects.toThrow();
  });
});
