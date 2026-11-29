import type { PlotLocation } from '~/domain/garden';

export interface GeocodingRepository {
  searchLocations(query: string): Promise<PlotLocation[]>;
}
