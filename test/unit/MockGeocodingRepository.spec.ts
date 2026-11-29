import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockGeocodingRepository } from '~/data/mock-geocoding-repository';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MockGeocodingRepository', () => {
  it('maps Open-Meteo fields and every non-empty administrative level', async () => {
    const repository = new MockGeocodingRepository();

    await expect(repository.searchLocations('Полный Путь')).resolves.toEqual([
      {
        geonameId: 100004,
        name: 'Полный Путь',
        country: 'Россия',
        countryCode: 'RU',
        administrativePath: [
          { name: 'Московская область', level: 1, kind: 'region' },
          { name: 'Одинцовский район', level: 2, kind: 'district' },
          { name: 'Городское поселение', level: 3, kind: null },
          { name: 'Микрорайон', level: 4, kind: null },
        ],
        latitude: 55.75,
        longitude: 37.61,
        timezone: 'Europe/Moscow',
      },
    ]);
  });

  it('skips empty levels without reindexing the remaining areas', async () => {
    const repository = new MockGeocodingRepository();

    const [location] = await repository.searchLocations('Пропуск Уровня');

    expect(location?.administrativePath).toEqual([
      { name: 'Московская область', level: 1, kind: 'region' },
      { name: 'Городское поселение', level: 3, kind: null },
    ]);
  });

  it('returns an empty administrative path when source areas are absent', async () => {
    const repository = new MockGeocodingRepository();

    const [location] = await repository.searchLocations('Пустынь');

    expect(location).toMatchObject({
      geonameId: 100006,
      name: 'Пустынь',
      administrativePath: [],
    });
    expect(location).not.toHaveProperty('admin1');
    expect(location).not.toHaveProperty('country_code');
  });

  it('filters names case-insensitively after trimming the query', async () => {
    const repository = new MockGeocodingRepository();

    const locations = await repository.searchLocations('  аЛеКсАнДрОвКа  ');

    expect(locations).toHaveLength(3);
    expect(locations.map((location) => location.geonameId)).toEqual([
      100001, 100002, 100003,
    ]);
    await expect(repository.searchLocations('Несуществующее')).resolves.toEqual(
      [],
    );
  });

  it('limits a search to ten results', async () => {
    const repository = new MockGeocodingRepository();

    const locations = await repository.searchLocations('Лимит');

    expect(locations).toHaveLength(10);
    expect(locations.at(-1)?.geonameId).toBe(100110);
  });

  it('returns independent deep snapshots', async () => {
    const repository = new MockGeocodingRepository();

    const first = await repository.searchLocations('Александровка');
    first.forEach((location) => {
      location.name = 'изменено';
      location.administrativePath.forEach((area) => {
        area.name = 'изменено';
      });
    });

    const second = await repository.searchLocations('Александровка');
    expect(second[0]?.name).toBe('Александровка');
    expect(second[0]?.administrativePath[0]?.name).toBe('Воронежская область');
  });

  it('does not use the network', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const repository = new MockGeocodingRepository();

    await repository.searchLocations('Александровка');

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
