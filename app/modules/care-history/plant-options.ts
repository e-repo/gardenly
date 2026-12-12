import type { GardenRepository, Plant } from '~/domain/garden';
import { buildPlantLabels } from '~/domain/plant-labels';

export async function loadPlantOptions(
  repository: GardenRepository,
  plotId: string,
  t: (key: string, values: { n: number }) => string,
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
  return buildPlantLabels(groups.flat(), names, t);
}
