import type { Plant } from './garden';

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
    group.sort((a, b) => a.plant.id.localeCompare(b.plant.id));
    group.forEach((option, index) => {
      option.title += ` · ${suffix(option.plant, index)}`;
    });
  }
}

export function buildPlantLabels(
  plants: readonly Plant[],
  names: ReadonlyMap<string, string>,
  t: (key: string, values: { n: number }) => string,
): Map<string, string> {
  const options = plants.map((plant) => {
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
    return [t('plantLabel.year', { n: plantedYear }), count].join(' · ');
  });
  distinguishDuplicates(options, (_, index) =>
    t('plantLabel.number', { n: index + 1 }),
  );
  return new Map(options.map(({ plant, title }) => [plant.id, title]));
}
