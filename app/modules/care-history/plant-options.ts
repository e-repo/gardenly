import type { GardenRepository, Plant } from '~/domain/garden';

export const INITIAL_PLANTS_PAGE_SIZE = 100;

export interface InitialPlantCatalog {
  cultureNames: Map<string, string>;
  initialPlants: Plant[];
}

export async function loadInitialPlantCatalog(
  repository: GardenRepository,
  plotId: string,
): Promise<InitialPlantCatalog> {
  const [cultures, page] = await Promise.all([
    repository.getCultures(),
    repository.getPlotPlants(plotId, { pageSize: INITIAL_PLANTS_PAGE_SIZE }),
  ]);
  return {
    cultureNames: new Map(cultures.map(({ id, name }) => [id, name])),
    initialPlants: page.plants,
  };
}
