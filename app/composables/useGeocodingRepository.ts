import type { GeocodingRepository } from '~/domain/geocoding';

export function useGeocodingRepository(): GeocodingRepository {
  return useNuxtApp().$geocodingRepository;
}
