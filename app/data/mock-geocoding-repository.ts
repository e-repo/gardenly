import type { AdministrativeArea, PlotLocation } from '~/domain/garden';
import type { GeocodingRepository } from '~/domain/geocoding';
import geocodingData from './mock/geocoding.json';

const SEARCH_RESULT_LIMIT = 10;
const ADMINISTRATIVE_LEVELS = [1, 2, 3, 4] as const;

type AdministrativeLevel = (typeof ADMINISTRATIVE_LEVELS)[number];

interface OpenMeteoGeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country: string;
  country_code: string;
  timezone: string;
  admin1?: string;
  admin2?: string;
  admin3?: string;
  admin4?: string;
}

function classifyAdministrativeArea(
  countryCode: string,
  level: AdministrativeLevel,
): AdministrativeArea['kind'] {
  if (countryCode !== 'RU') {
    return null;
  }
  if (level === 1) {
    return 'region';
  }
  if (level === 2) {
    return 'district';
  }
  return null;
}

function mapLocation(result: OpenMeteoGeocodingResult): PlotLocation {
  const areaByLevel: Record<AdministrativeLevel, string | undefined> = {
    1: result.admin1,
    2: result.admin2,
    3: result.admin3,
    4: result.admin4,
  };
  const administrativePath = ADMINISTRATIVE_LEVELS.flatMap((level) => {
    const name = areaByLevel[level]?.trim();

    if (!name) {
      return [];
    }

    return [
      {
        name,
        level,
        kind: classifyAdministrativeArea(result.country_code, level),
      },
    ];
  });

  return {
    geonameId: result.id,
    name: result.name,
    country: result.country,
    countryCode: result.country_code,
    administrativePath,
    latitude: result.latitude,
    longitude: result.longitude,
    timezone: result.timezone,
  };
}

export class MockGeocodingRepository implements GeocodingRepository {
  searchLocations(query: string): Promise<PlotLocation[]> {
    const normalizedQuery = query.trim().toLocaleLowerCase('ru');
    const locations = geocodingData.results
      .filter((result) =>
        result.name.toLocaleLowerCase('ru').includes(normalizedQuery),
      )
      .slice(0, SEARCH_RESULT_LIMIT)
      .map(mapLocation);

    return Promise.resolve(structuredClone(locations));
  }
}
