import { MockGeocodingRepository } from '~/data/mock-geocoding-repository';
import type { GeocodingRepository } from '~/domain/geocoding';

export default defineNuxtPlugin(() => {
  const geocodingRepository: GeocodingRepository =
    new MockGeocodingRepository();

  return {
    provide: {
      geocodingRepository,
    },
  };
});
