import type { GardenRepository, Plant } from '~/domain/garden';

interface PlantOption {
  plant: Plant;
  title: string;
}

function distinguishDuplicates(
  options: PlantOption[],
  suffix: (plant: Plant, index: number) => string,
): void {
  const groups = Map.groupBy(options, (option) => option.title);
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    group.forEach((option, index) => {
      option.title += ` · ${suffix(option.plant, index)}`;
    });
  }
}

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
  const options = groups.flat().map((plant) => {
    const name =
      plant.customName ||
      [names.get(plant.cultureId), plant.variety].filter(Boolean).join(' ');
    return {
      plant,
      title: [name, plant.locationNote].filter(Boolean).join(' · '),
    };
  });
  distinguishDuplicates(options, ({ plantedYear, quantity }) => {
    const count = t('pages.plotDetails.quantity', { n: quantity });
    if (plantedYear === undefined) return count;
    return [t('pages.history.plantYear', { n: plantedYear }), count].join(
      ' · ',
    );
  });
  distinguishDuplicates(options, (_, index) =>
    t('pages.history.plantNumber', { n: index + 1 }),
  );
  return new Map(options.map(({ plant, title }) => [plant.id, title]));
}
