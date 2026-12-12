import type { GardenRepository, Plant } from '~/domain/garden';

export async function loadPlantOptions(
  repository: GardenRepository,
  plotId: string,
): Promise<Map<string, string>> {
  const [cultures, summaries] = await Promise.all([
    repository.getCultures(),
    repository.getPlantCategorySummaries(plotId),
  ]);
  const names = new Map(cultures.map(({ id, name }) => [id, name]));
  const groups = await Promise.all(
    summaries.map(async ({ category }) => {
      const plants: Plant[] = [];
      let pageToken: string | undefined;
      do {
        const page = await repository.getPlantsByPlotCategory(
          plotId,
          category,
          { pageToken },
        );
        plants.push(...page.plants);
        pageToken = page.nextPageToken;
      } while (pageToken);
      return plants;
    }),
  );
  return new Map(
    groups.flat().map((plant) => {
      const name =
        plant.customName ||
        [names.get(plant.cultureId), plant.variety].filter(Boolean).join(' ');
      return [plant.id, [name, plant.locationNote].filter(Boolean).join(' · ')];
    }),
  );
}
