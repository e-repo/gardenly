import { describe, expect, it } from 'vitest';
import type {
  CultureCategory,
  NewPlantInput,
  NewPlotInput,
  PlotLocation,
  UpdatePlotInput,
} from '~/domain/garden';
import { MockGardenRepository } from '~/data/mock-garden-repository';

function createRepository() {
  return new MockGardenRepository();
}

const dachaLocation: PlotLocation = {
  geonameId: 862001,
  name: 'Новая Усмань',
  country: 'Россия',
  countryCode: 'RU',
  administrativePath: [
    { name: 'Воронежская область', level: 1, kind: 'region' },
    { name: 'Новоусманский район', level: 2, kind: 'district' },
  ],
  latitude: 51.6418,
  longitude: 39.4086,
  timezone: 'Europe/Moscow',
};

const homeLocation: PlotLocation = {
  geonameId: 472045,
  name: 'Воронеж',
  country: 'Россия',
  countryCode: 'RU',
  administrativePath: [
    { name: 'Воронежская область', level: 1, kind: 'region' },
    { name: 'Железнодорожный район', level: 2, kind: 'district' },
  ],
  latitude: 51.672,
  longitude: 39.1843,
  timezone: 'Europe/Moscow',
};

describe('MockGardenRepository', () => {
  it('returns the initial garden across all categories', async () => {
    const repository = createRepository();

    async function readAllPages(category: CultureCategory) {
      const plants = [];
      let pageToken: string | undefined;
      do {
        const page = await repository.getPlantsByPlotCategory(
          'dacha',
          category,
          { pageToken },
        );
        plants.push(...page.plants);
        pageToken = page.nextPageToken;
      } while (pageToken !== undefined);
      return plants;
    }

    const fruitBerry = await readAllPages('fruit-berry');
    const vegetableGarden = await readAllPages('vegetable-garden');
    const woodyOrnamental = await readAllPages('woody-ornamental');
    const flower = await readAllPages('flower');

    expect(fruitBerry).toHaveLength(32);
    expect(vegetableGarden).toHaveLength(1);
    expect(woodyOrnamental).toHaveLength(1);
    expect(flower).toHaveLength(1);

    const all = [
      ...fruitBerry,
      ...vegetableGarden,
      ...woodyOrnamental,
      ...flower,
    ];
    expect(all.every((plant) => plant.plotId === 'dacha')).toBe(true);
    expect(new Set(all.map((plant) => plant.id)).size).toBe(all.length);

    const apple = fruitBerry.find((plant) => plant.id === 'apple-antonovka');
    expect(apple).toMatchObject({
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2018,
      locationNote: 'у забора',
      quantity: 1,
    });
  });

  it('returns a known plant and null for an unknown id', async () => {
    const repository = createRepository();

    const plant = await repository.getPlant('pear-lada');

    expect(plant?.id).toBe('pear-lada');
    expect(plant?.variety).toBe('Лада');
    await expect(repository.getPlant('missing-plant')).resolves.toBeNull();
  });

  it('returns the culture catalog covering all categories', async () => {
    const repository = createRepository();

    const cultures = await repository.getCultures();

    expect(cultures.map((culture) => culture.id)).toEqual([
      'apple',
      'pear',
      'cherry',
      'black-currant',
      'tomato',
      'maple',
      'rose',
    ]);

    const allowed: CultureCategory[] = [
      'fruit-berry',
      'vegetable-garden',
      'woody-ornamental',
      'flower',
    ];
    expect(
      cultures.every((culture) => allowed.includes(culture.category)),
    ).toBe(true);
    expect(new Set(cultures.map((culture) => culture.category))).toEqual(
      new Set(allowed),
    );
    expect(cultures.every((culture) => !('emoji' in culture))).toBe(true);
  });

  it('returns independent snapshots for every read method', async () => {
    const repository = createRepository();

    const plots = await repository.getPlots();
    const plot = await repository.getPlot('dacha');
    const plant = await repository.getPlant('apple-antonovka');
    const page = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
    );
    const summaries = await repository.getPlantCategorySummaries('dacha');
    const cultures = await repository.getCultures();
    const weather = await repository.getCurrentWeather('dacha');
    const careRecords = await repository.getCareRecords('dacha');

    plots.forEach((item) => {
      item.location.name = 'изменено';
      item.location.administrativePath.forEach((area) => {
        area.name = 'изменено';
      });
    });
    if (plot) {
      plot.name = 'изменено';
    }
    if (plant) {
      plant.locationNote = 'изменено';
    }
    page.plants.forEach((item) => {
      item.quantity = 99;
    });
    summaries.forEach((item) => {
      item.count = 99;
    });
    cultures.forEach((culture) => {
      culture.commonVarieties = [];
    });
    if (weather) {
      weather.temperature = -50;
    }
    careRecords.forEach((record) => {
      record.productName = 'изменено';
    });

    expect(
      (await repository.getPlots()).map((item) => item.location.name),
    ).toEqual(['Новая Усмань', 'Воронеж']);
    expect(
      (await repository.getPlot('dacha'))?.location.administrativePath[0]?.name,
    ).toBe('Воронежская область');
    expect((await repository.getPlot('dacha'))?.name).toBe('Дача');
    expect((await repository.getPlant('apple-antonovka'))?.locationNote).toBe(
      'у забора',
    );
    expect(
      (
        await repository.getPlantsByPlotCategory('dacha', 'fruit-berry')
      ).plants.every((item) => item.quantity !== 99),
    ).toBe(true);
    expect(
      (await repository.getPlantCategorySummaries('dacha')).find(
        (summary) => summary.category === 'fruit-berry',
      )?.count,
    ).toBe(32);
    expect(
      (await repository.getCultures()).every(
        (culture) => culture.commonVarieties.length > 0,
      ),
    ).toBe(true);
    expect((await repository.getCurrentWeather('dacha'))?.temperature).toBe(18);
    expect(
      (await repository.getCareRecords('dacha')).some(
        (record) => record.productName === 'изменено',
      ),
    ).toBe(false);
  });

  it('returns plots with distinct structured locations', async () => {
    const repository = createRepository();

    await expect(repository.getPlots()).resolves.toEqual([
      {
        id: 'dacha',
        name: 'Дача',
        location: dachaLocation,
      },
      {
        id: 'home',
        name: 'Дом',
        location: homeLocation,
      },
    ]);
  });

  it('returns a known plot and null for an unknown id', async () => {
    const repository = createRepository();

    await expect(repository.getPlot('dacha')).resolves.toEqual({
      id: 'dacha',
      name: 'Дача',
      location: dachaLocation,
    });
    await expect(repository.getPlot('missing-plot')).resolves.toBeNull();
  });

  it('returns a created plot by id', async () => {
    const repository = createRepository();

    const created = await repository.createPlot({
      name: 'Теплица',
      location: dachaLocation,
    });

    await expect(repository.getPlot(created.id)).resolves.toEqual({
      id: created.id,
      name: 'Теплица',
      location: dachaLocation,
    });
  });

  it('returns category summaries with exact plant counts', async () => {
    const repository = createRepository();

    const summaries = await repository.getPlantCategorySummaries('dacha');

    expect(summaries).toEqual(
      expect.arrayContaining([
        { category: 'fruit-berry', count: 32 },
        { category: 'vegetable-garden', count: 1 },
        { category: 'woody-ornamental', count: 1 },
        { category: 'flower', count: 1 },
      ]),
    );
    expect(summaries).toHaveLength(4);

    await expect(repository.getPlantCategorySummaries('home')).resolves.toEqual(
      [],
    );
    await expect(
      repository.getPlantCategorySummaries('missing-plot'),
    ).resolves.toEqual([]);
  });

  it('returns category plants in stable order for the requested plot only', async () => {
    const repository = createRepository();

    const page = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
    );

    expect(page.plants).toHaveLength(10);
    expect(page.plants.every((plant) => plant.plotId === 'dacha')).toBe(true);
    expect(page.plants.slice(0, 7).map((plant) => plant.cultureId)).toEqual(
      Array(7).fill('cherry'),
    );
    expect(page.plants.slice(7).map((plant) => plant.cultureId)).toEqual(
      Array(3).fill('pear'),
    );
    expect(page.nextPageToken).toBeDefined();

    await expect(
      repository.getPlantsByPlotCategory('home', 'fruit-berry'),
    ).resolves.toEqual({ plants: [] });
    await expect(
      repository.getPlantsByPlotCategory('missing-plot', 'fruit-berry'),
    ).resolves.toEqual({ plants: [] });
  });

  it('paginates category plants without repeats or gaps', async () => {
    const repository = createRepository();

    const first = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
      { pageSize: 2 },
    );
    expect(first.plants.map((plant) => plant.id)).toEqual([
      'cherry-molodezhnaya',
      'cherry-molodezhnaya-2',
    ]);
    expect(first.nextPageToken).toBeDefined();

    const second = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
      { pageSize: 2, pageToken: first.nextPageToken },
    );
    expect(second.plants.map((plant) => plant.id)).toEqual([
      'cherry-molodezhnaya-3',
      'cherry-shokoladnitsa',
    ]);
    expect(second.nextPageToken).toBeDefined();

    const ids = [];
    let pageToken: string | undefined;
    do {
      const page = await repository.getPlantsByPlotCategory(
        'dacha',
        'fruit-berry',
        { pageSize: 5, pageToken },
      );
      ids.push(...page.plants.map((plant) => plant.id));
      pageToken = page.nextPageToken;
    } while (pageToken !== undefined);

    expect(ids).toHaveLength(32);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('returns weather for each plot and null for an unknown id', async () => {
    const repository = createRepository();

    await expect(repository.getCurrentWeather('dacha')).resolves.toEqual({
      temperature: 18,
      condition: 'partly-cloudy',
    });
    await expect(repository.getCurrentWeather('home')).resolves.toEqual({
      temperature: 16,
      condition: 'cloudy',
    });
    await expect(
      repository.getCurrentWeather('missing-plot'),
    ).resolves.toBeNull();
  });

  it('returns plot care records newest first with treatment details', async () => {
    const repository = createRepository();

    const careRecords = await repository.getCareRecords('dacha');

    expect(careRecords.map((record) => record.id)).toEqual([
      'dacha-inspection-2026-05-10',
      'dacha-treatment-2026-04-20',
      'dacha-manual-treatment-2026-04-05',
    ]);
    expect(careRecords.every((record) => record.plotId === 'dacha')).toBe(true);

    const treatment = careRecords.find(
      (record) => record.id === 'dacha-treatment-2026-04-20',
    );
    expect(treatment).toMatchObject({
      plantId: 'apple-antonovka',
      taskId: 'apple-spring-treatment',
      type: 'treatment',
      performedAt: '2026-04-20T07:45:00Z',
      productName: 'Скор',
      dosage: '2 мл на 10 л воды',
      createdAt: '2026-04-20T08:00:00Z',
    });
    await expect(repository.getCareRecords('missing-plot')).resolves.toEqual(
      [],
    );
  });

  it('returns a manual treatment without a task id', async () => {
    const repository = createRepository();

    const careRecords = await repository.getCareRecords('dacha');
    const manualRecord = careRecords.find(
      (record) => record.id === 'dacha-manual-treatment-2026-04-05',
    );

    expect(manualRecord).toMatchObject({
      type: 'treatment',
      performedDate: '2026-04-05',
      productName: 'Скор',
      dosage: '2 мл на 10 л воды',
    });
    expect(manualRecord?.taskId).toBeUndefined();
  });

  it('returns a stable mock user profile', async () => {
    const repository = createRepository();

    await expect(repository.getProfile()).resolves.toEqual({
      id: 'user-evgeny',
      displayName: 'Евгений',
    });
  });

  it('creates a plot with a normalized name and appends it last', async () => {
    const repository = createRepository();

    const created = await repository.createPlot({
      name: '  Теплица  ',
      location: dachaLocation,
    });

    expect(created).toEqual({
      id: 'plot-1',
      name: 'Теплица',
      location: dachaLocation,
    });
    expect((await repository.getPlots()).map((plot) => plot.id)).toEqual([
      'dacha',
      'home',
      'plot-1',
    ]);
  });

  it('accepts an empty administrative path', async () => {
    const repository = createRepository();
    const location = { ...dachaLocation, administrativePath: [] };

    const created = await repository.createPlot({
      name: 'Теплица',
      location,
    });

    expect(created.location.administrativePath).toEqual([]);
  });

  it('assigns unique ids to repeatedly created plots', async () => {
    const repository = createRepository();

    const first = await repository.createPlot({
      name: 'Теплица',
      location: dachaLocation,
    });
    const second = await repository.createPlot({
      name: 'Балкон',
      location: homeLocation,
    });

    expect(first.id).not.toBe(second.id);
    expect((await repository.getPlots()).map((plot) => plot.id)).toEqual([
      'dacha',
      'home',
      first.id,
      second.id,
    ]);
  });

  it.each([
    { name: '', location: dachaLocation },
    { name: '   ', location: dachaLocation },
    { name: 'Теплица', location: undefined },
    { name: 'Теплица', location: null },
    {
      name: 'Теплица',
      location: { ...dachaLocation, geonameId: undefined },
    },
    { name: 'Теплица', location: { ...dachaLocation, name: ' ' } },
    { name: 'Теплица', location: { ...dachaLocation, country: '' } },
    {
      name: 'Теплица',
      location: { ...dachaLocation, countryCode: undefined },
    },
    {
      name: 'Теплица',
      location: { ...dachaLocation, administrativePath: undefined },
    },
    {
      name: 'Теплица',
      location: { ...dachaLocation, latitude: Number.NaN },
    },
    {
      name: 'Теплица',
      location: { ...dachaLocation, longitude: undefined },
    },
    { name: 'Теплица', location: { ...dachaLocation, timezone: '' } },
  ])(
    'rejects missing or incomplete values without changing the plot list (case %$)',
    async (input) => {
      const repository = createRepository();

      const before = await repository.getPlots();
      await expect(
        repository.createPlot(input as NewPlotInput),
      ).rejects.toThrow();
      await expect(
        repository.updatePlot('dacha', input as UpdatePlotInput),
      ).rejects.toThrow();
      expect(await repository.getPlots()).toEqual(before);
      expect((await repository.getPlots()).map((plot) => plot.id)).toEqual([
        'dacha',
        'home',
      ]);
    },
  );

  it.each([
    { administrativePath: [{ name: ' ', level: 1, kind: 'region' }] },
    { administrativePath: [{ name: 'Регион', level: 0, kind: 'region' }] },
    { administrativePath: [{ name: 'Регион', level: 1.5, kind: 'region' }] },
    { administrativePath: [{ name: 'Регион', level: 1, kind: 'unknown' }] },
    {
      administrativePath: [
        { name: 'Район', level: 2, kind: 'district' },
        { name: 'Регион', level: 1, kind: 'region' },
      ],
    },
  ])(
    'rejects an invalid administrative path without changing plots (case %$)',
    async ({ administrativePath }) => {
      const repository = createRepository();
      const input = {
        name: 'Теплица',
        location: { ...dachaLocation, administrativePath },
      } as unknown as NewPlotInput;

      const before = await repository.getPlots();
      await expect(repository.createPlot(input)).rejects.toThrow();
      await expect(repository.updatePlot('dacha', input)).rejects.toThrow();
      expect(await repository.getPlots()).toEqual(before);
      expect((await repository.getPlots()).map((plot) => plot.id)).toEqual([
        'dacha',
        'home',
      ]);
    },
  );

  it('returns null weather for a newly created plot', async () => {
    const repository = createRepository();

    const created = await repository.createPlot({
      name: 'Теплица',
      location: dachaLocation,
    });

    await expect(repository.getCurrentWeather(created.id)).resolves.toBeNull();
  });

  it('returns an independent deep snapshot of a created plot', async () => {
    const repository = createRepository();
    const location = structuredClone(dachaLocation);

    const created = await repository.createPlot({
      name: 'Теплица',
      location,
    });
    location.administrativePath.forEach((area) => {
      area.name = 'изменено в источнике';
    });
    created.name = 'изменено';
    created.location.administrativePath.forEach((area) => {
      area.name = 'изменено в результате';
    });

    const stored = (await repository.getPlots()).find(
      (plot) => plot.id === created.id,
    );
    expect(stored?.name).toBe('Теплица');
    expect(stored?.location).toEqual(dachaLocation);
  });
});

describe('MockGardenRepository createPlant', () => {
  it('creates a plant with defaults and monotonous mock ids', async () => {
    const repository = createRepository();

    const first = await repository.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
    });
    const second = await repository.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Мельба',
      plantedYear: 2021,
    });

    expect(first.id).toBe('plant-1');
    expect(second.id).toBe('plant-2');
    expect(first).toMatchObject({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
      quantity: 1,
    });
    expect(first.customName).toBeUndefined();
    expect(first.locationNote).toBeUndefined();
    expect(first.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    await expect(repository.getPlant(first.id)).resolves.toEqual(first);
  });

  it('normalizes all string values and keeps optional fields', async () => {
    const repository = createRepository();

    const created = await repository.createPlant({
      plotId: '  dacha  ',
      cultureId: ' apple ',
      variety: '  Антоновка  ',
      customName: '  Любимая яблоня  ',
      plantedYear: 2020,
      locationNote: '  у забора  ',
      quantity: 3,
    });

    expect(created).toMatchObject({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      customName: 'Любимая яблоня',
      plantedYear: 2020,
      locationNote: 'у забора',
      quantity: 3,
    });
  });

  it('shows a created plant in summaries and paginated reads', async () => {
    const repository = createRepository();

    const created = await repository.createPlant({
      plotId: 'dacha',
      cultureId: 'tomato',
      variety: 'Сливка',
      plantedYear: 2020,
    });

    const summaries = await repository.getPlantCategorySummaries('dacha');
    expect(
      summaries.find((summary) => summary.category === 'vegetable-garden'),
    ).toEqual({ category: 'vegetable-garden', count: 2 });
    const page = await repository.getPlantsByPlotCategory(
      'dacha',
      'vegetable-garden',
    );
    expect(page.plants.map((plant) => plant.id)).toContain(created.id);
    const otherRepository = createRepository();
    const otherPage = await otherRepository.getPlantsByPlotCategory(
      'dacha',
      'vegetable-garden',
    );
    expect(otherPage.plants.map((plant) => plant.id)).not.toContain(created.id);
  });

  it.each([
    {
      plotId: 'missing-plot',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
    },
    {
      plotId: 'dacha',
      cultureId: 'missing-culture',
      variety: 'Антоновка',
      plantedYear: 2020,
    },
    { plotId: 'dacha', cultureId: 'apple', plantedYear: 2020 },
    { plotId: 'dacha', cultureId: 'apple', variety: 'Антоновка' },
    {
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Неизвестный',
      plantedYear: 2020,
    },
    {
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
      quantity: 0,
    },
    {
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
      quantity: 1.5,
    },
    {
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: new Date().getFullYear() + 1,
    },
    {
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
      customName: '  А  ',
    },
    {
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
      customName: 'А'.repeat(201),
    },
  ])('rejects invalid input without changing plants: %$', async (input) => {
    const repository = createRepository();
    const before = await repository.getPlantCategorySummaries('dacha');

    await expect(
      repository.createPlant(input as NewPlantInput),
    ).rejects.toThrow();
    await expect(
      repository.getPlantCategorySummaries('dacha'),
    ).resolves.toEqual(before);
  });

  it.each([
    { customName: '  Абв  ', expected: 'Абв' },
    { customName: 'А'.repeat(200), expected: 'А'.repeat(200) },
    { customName: '   ', expected: undefined },
  ])('accepts valid custom name boundaries (case %$)', async (testCase) => {
    const repository = createRepository();

    const created = await repository.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
      customName: testCase.customName,
    });

    expect(created.customName).toBe(testCase.expected);
  });

  it('returns an independent snapshot of a created plant', async () => {
    const repository = createRepository();
    const created = await repository.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Антоновка',
      plantedYear: 2020,
      customName: 'Исходное название',
      quantity: 2,
    });

    created.customName = 'изменено';
    created.quantity = 99;

    const stored = await repository.getPlant(created.id);
    expect(stored?.customName).toBe('Исходное название');
    expect(stored?.quantity).toBe(2);
  });
});

describe('MockGardenRepository updatePlot', () => {
  it('updates every location attribute, trims the name and preserves id, order and weather', async () => {
    const repository = createRepository();
    const weather = await repository.getCurrentWeather('dacha');
    const location = structuredClone(homeLocation);
    location.administrativePath.push({ name: 'Квартал', level: 4, kind: null });
    const updated = await repository.updatePlot('dacha', {
      name: '  Сад  ',
      location,
    });

    expect(updated).toEqual({ id: 'dacha', name: 'Сад', location });
    expect(await repository.getPlot('dacha')).toEqual(updated);
    expect(await repository.getPlots()).toEqual([
      updated,
      { id: 'home', name: 'Дом', location: homeLocation },
    ]);
    expect(await repository.getCurrentWeather('dacha')).toEqual(weather);

    location.name = 'изменено в источнике';
    location.administrativePath.forEach((area) => {
      area.name = 'изменено в источнике';
    });
    updated.name = 'изменено';
    updated.location.latitude = 0;
    updated.location.administrativePath.forEach((area) => {
      area.name = 'изменено в результате';
    });
    expect(await repository.getPlot('dacha')).toEqual({
      id: 'dacha',
      name: 'Сад',
      location: {
        ...homeLocation,
        administrativePath: [
          ...homeLocation.administrativePath,
          { name: 'Квартал', level: 4, kind: null },
        ],
      },
    });
  });

  it('accepts an empty administrative path when updating', async () => {
    const repository = createRepository();
    const location = { ...homeLocation, administrativePath: [] };
    await expect(
      repository.updatePlot('dacha', { name: 'Сад', location }),
    ).resolves.toEqual({ id: 'dacha', name: 'Сад', location });
  });

  it('rejects an unknown plot without changing existing plots', async () => {
    const repository = createRepository();
    const before = await repository.getPlots();
    await expect(
      repository.updatePlot('unknown', { name: 'Сад', location: homeLocation }),
    ).rejects.toThrow();
    expect(await repository.getPlots()).toEqual(before);
  });
});

describe('MockGardenRepository deletePlot', () => {
  it('removes the plot and its plant categories while preserving the other plots in order', async () => {
    const repository = createRepository();
    await repository.createPlot({ name: 'Новый сад', location: homeLocation });
    const homePlant = await repository.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      plantedYear: 2020,
    });
    const plots = await repository.getPlots();
    const homeSummaries = await repository.getPlantCategorySummaries('home');
    const categories = await repository.getPlantCategorySummaries('dacha');
    const previousPages = await Promise.all(
      categories.map(({ category }) =>
        repository.getPlantsByPlotCategory('dacha', category, {
          pageSize: 100,
        }),
      ),
    );
    const previousPlants = previousPages.flatMap(({ plants }) => plants);
    expect(categories).toHaveLength(4);
    expect(previousPlants).not.toHaveLength(0);

    await repository.deletePlot('dacha');

    await expect(repository.getPlots()).resolves.toEqual(
      plots.filter(({ id }) => id !== 'dacha'),
    );
    await expect(repository.getPlot('dacha')).resolves.toBeNull();
    await expect(
      repository.getPlantCategorySummaries('dacha'),
    ).resolves.toEqual([]);
    for (const { id } of previousPlants) {
      await expect(repository.getPlant(id)).resolves.toBeNull();
    }
    for (const { category } of categories) {
      await expect(
        repository.getPlantsByPlotCategory('dacha', category, { pageSize: 1 }),
      ).resolves.toEqual({ plants: [] });
    }
    await expect(repository.getPlant(homePlant.id)).resolves.toEqual(homePlant);
    await expect(repository.getPlantCategorySummaries('home')).resolves.toEqual(
      homeSummaries,
    );
    await expect(
      repository.getPlantsByPlotCategory('home', 'flower'),
    ).resolves.toEqual({ plants: [homePlant] });
  });

  it('hides weather and care records for the removed plot without erasing the source history', async () => {
    const repository = createRepository();
    const history = await repository.getCareRecords('dacha');
    const homeWeather = await repository.getCurrentWeather('home');
    const homeHistory = await repository.getCareRecords('home');
    expect(history).not.toHaveLength(0);
    await expect(repository.getCurrentWeather('dacha')).resolves.not.toBeNull();

    await repository.deletePlot('dacha');

    await expect(repository.getCurrentWeather('dacha')).resolves.toBeNull();
    await expect(repository.getCareRecords('dacha')).resolves.toEqual([]);
    await expect(repository.getCurrentWeather('home')).resolves.toEqual(
      homeWeather,
    );
    await expect(repository.getCareRecords('home')).resolves.toEqual(
      homeHistory,
    );
    await expect(createRepository().getCareRecords('dacha')).resolves.toEqual(
      history,
    );
  });

  it('rejects unknown and already removed plot ids without changing the remaining garden', async () => {
    const repository = createRepository();
    await repository.deletePlot('home');
    const plots = await repository.getPlots();
    const summaries = await repository.getPlantCategorySummaries('dacha');
    const page = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
    );
    const weather = await repository.getCurrentWeather('dacha');
    const history = await repository.getCareRecords('dacha');

    await expect(repository.deletePlot('missing-plot')).rejects.toThrow();
    await expect(repository.deletePlot('home')).rejects.toThrow();

    await expect(repository.getPlots()).resolves.toEqual(plots);
    await expect(repository.getPlot('home')).resolves.toBeNull();
    await expect(
      repository.getPlantCategorySummaries('dacha'),
    ).resolves.toEqual(summaries);
    await expect(
      repository.getPlantsByPlotCategory('dacha', 'fruit-berry'),
    ).resolves.toEqual(page);
    await expect(repository.getCurrentWeather('dacha')).resolves.toEqual(
      weather,
    );
    await expect(repository.getCareRecords('dacha')).resolves.toEqual(history);
  });
});

describe('MockGardenRepository updatePlant', () => {
  it('updates editable fields and returns an independent snapshot', async () => {
    const repository = createRepository();
    const id = 'cherry-molodezhnaya';
    const before = await repository.getPlant(id);
    const summaries = await repository.getPlantCategorySummaries('dacha');
    const updated = await repository.updatePlant(id, {
      variety: ' Шоколадница ',
      customName: ' Вишня у дома ',
      plantedYear: 2019,
      locationNote: ' у крыльца ',
      quantity: 4,
    });

    const expected = {
      ...before,
      variety: 'Шоколадница',
      customName: 'Вишня у дома',
      plantedYear: 2019,
      locationNote: 'у крыльца',
      quantity: 4,
    };
    expect(updated).toEqual(expected);
    updated.variety = 'изменено';
    await expect(repository.getPlant(id)).resolves.toEqual(expected);
    const page = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
    );
    expect(page.plants.filter((plant) => plant.id === id)).toEqual([expected]);
    await expect(
      repository.getPlantCategorySummaries('dacha'),
    ).resolves.toEqual(summaries);
  });

  it('clears previously populated optional fields', async () => {
    const repository = createRepository();
    const id = 'cherry-molodezhnaya';
    await repository.updatePlant(id, {
      variety: 'Молодёжная',
      plantedYear: 2020,
      locationNote: 'у калитки',
      quantity: 2,
      customName: 'У дома',
    });

    const updated = await repository.updatePlant(id, {
      variety: ' ',
      customName: '',
      locationNote: '   ',
      quantity: 3,
    });

    expect(updated.variety).toBeUndefined();
    expect(updated.customName).toBeUndefined();
    expect(updated.plantedYear).toBeUndefined();
    expect(updated.locationNote).toBeUndefined();
    expect(updated.quantity).toBe(3);
    await expect(repository.getPlant(id)).resolves.toEqual(updated);
  });

  it.each([
    ['unknown', { quantity: 2 }],
    ['cherry-molodezhnaya', { quantity: 2, variety: 'Лада' }],
    ['cherry-molodezhnaya', { quantity: 0 }],
    ['cherry-molodezhnaya', { quantity: 1.5 }],
    ['cherry-molodezhnaya', { quantity: 2, plantedYear: 2020.5 }],
    [
      'cherry-molodezhnaya',
      { quantity: 2, plantedYear: new Date().getFullYear() + 1 },
    ],
    ['cherry-molodezhnaya', { quantity: 2, customName: ' я ' }],
  ] as const)(
    'rejects invalid updates for %s without changing reads (case %$)',
    async (id, input) => {
      const repository = createRepository();
      const before = await repository.getPlantsByPlotCategory(
        'dacha',
        'fruit-berry',
      );

      await expect(repository.updatePlant(id, input)).rejects.toThrow();

      await expect(
        repository.getPlantsByPlotCategory('dacha', 'fruit-berry'),
      ).resolves.toEqual(before);
    },
  );
});

describe('MockGardenRepository deletePlant', () => {
  it('removes the plant from reads and preserves the history that refers to it', async () => {
    const repository = createRepository();
    const id = 'cherry-molodezhnaya';
    const firstPage = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
      { pageSize: 100 },
    );
    const history = await repository.getCareRecords('dacha');
    expect(firstPage.plants.some((plant) => plant.id === id)).toBe(true);
    expect(history.some((record) => record.plantId === id)).toBe(true);

    await repository.deletePlant(id);

    await expect(repository.getPlant(id)).resolves.toBeNull();
    await expect(
      repository.getPlantsByPlotCategory('dacha', 'fruit-berry', {
        pageSize: 100,
      }),
    ).resolves.toEqual({
      plants: firstPage.plants.filter((plant) => plant.id !== id),
    });
    await expect(
      repository.getPlantCategorySummaries('dacha'),
    ).resolves.toContainEqual({ category: 'fruit-berry', count: 31 });
    await expect(repository.getCareRecords('dacha')).resolves.toEqual(history);
  });

  it('drops an empty category and leaves other categories and plots intact', async () => {
    const repository = createRepository();
    const homePlant = await repository.createPlant({
      plotId: 'home',
      cultureId: 'rose',
      variety: 'Фламентанц',
      plantedYear: 2020,
    });
    const summaries = await repository.getPlantCategorySummaries('dacha');

    await repository.deletePlant('rose-flamentants');

    await expect(
      repository.getPlantCategorySummaries('dacha'),
    ).resolves.toEqual(
      summaries.filter(({ category }) => category !== 'flower'),
    );
    await expect(
      repository.getPlantsByPlotCategory('dacha', 'flower'),
    ).resolves.toEqual({ plants: [] });
    await expect(
      repository.getPlantsByPlotCategory('home', 'flower'),
    ).resolves.toEqual({ plants: [homePlant] });
    await expect(repository.getPlantCategorySummaries('home')).resolves.toEqual(
      [{ category: 'flower', count: 1 }],
    );
  });

  it('rejects unknown and already removed identifiers without changing reads', async () => {
    const repository = createRepository();
    const id = 'apple-antonovka';
    await repository.deletePlant(id);
    const summaries = await repository.getPlantCategorySummaries('dacha');
    const page = await repository.getPlantsByPlotCategory(
      'dacha',
      'fruit-berry',
    );
    const history = await repository.getCareRecords('dacha');

    await expect(repository.deletePlant('missing-plant')).rejects.toThrow();
    await expect(repository.deletePlant(id)).rejects.toThrow();
    await expect(
      repository.getPlantCategorySummaries('dacha'),
    ).resolves.toEqual(summaries);
    await expect(
      repository.getPlantsByPlotCategory('dacha', 'fruit-berry'),
    ).resolves.toEqual(page);
    await expect(repository.getCareRecords('dacha')).resolves.toEqual(history);
  });
});

describe('MockGardenRepository getPlotPlants', () => {
  it('reads all plot categories in stable order and paginates beyond 100 plants', async () => {
    const repository = createRepository();

    const firstDefault = await repository.getPlotPlants('dacha');
    expect(firstDefault.plants).toHaveLength(10);
    expect(firstDefault.nextPageToken).toBeDefined();

    const allDacha = await repository.getPlotPlants('dacha', { pageSize: 100 });
    expect(allDacha.plants).toHaveLength(35);
    expect(allDacha.nextPageToken).toBeUndefined();
    expect(allDacha.plants.every((plant) => plant.plotId === 'dacha')).toBe(
      true,
    );

    const cultures = await repository.getCultures();
    const cultureNames = new Map(cultures.map(({ id, name }) => [id, name]));
    const categories = new Set(
      allDacha.plants.map(
        (plant) =>
          cultures.find((culture) => culture.id === plant.cultureId)?.category,
      ),
    );
    expect(categories).toEqual(
      new Set([
        'fruit-berry',
        'vegetable-garden',
        'woody-ornamental',
        'flower',
      ]),
    );
    const expectedOrder = [...allDacha.plants].sort((first, second) => {
      const byCulture = (cultureNames.get(first.cultureId) ?? '').localeCompare(
        cultureNames.get(second.cultureId) ?? '',
        'ru',
      );
      return byCulture !== 0 ? byCulture : first.id.localeCompare(second.id);
    });
    expect(allDacha.plants.map((plant) => plant.id)).toEqual(
      expectedOrder.map((plant) => plant.id),
    );

    for (let index = 0; index < 70; index += 1) {
      await repository.createPlant({
        plotId: 'dacha',
        cultureId: 'apple',
        variety: 'Антоновка',
        plantedYear: 2020,
      });
    }

    const clamped = await repository.getPlotPlants('dacha', { pageSize: 150 });
    expect(clamped.plants).toHaveLength(100);
    expect(clamped.nextPageToken).toBeDefined();

    const secondPage = await repository.getPlotPlants('dacha', {
      pageSize: 100,
      pageToken: clamped.nextPageToken,
    });
    expect(secondPage.plants).toHaveLength(5);
    expect(secondPage.nextPageToken).toBeUndefined();
    expect(
      new Set([
        ...clamped.plants.map((plant) => plant.id),
        ...secondPage.plants.map((plant) => plant.id),
      ]).size,
    ).toBe(105);
  });

  it('searches case-insensitively with OR across culture, variety, customName, plantedYear and locationNote within the plot', async () => {
    const repository = createRepository();
    const namedPlant = await repository.createPlant({
      plotId: 'dacha',
      cultureId: 'apple',
      variety: 'Мельба',
      customName: 'Любимая яблоня у веранды',
      plantedYear: 2014,
      locationNote: 'солнечный склон',
    });
    const otherPlotPlant = await repository.createPlant({
      plotId: 'home',
      cultureId: 'maple',
      variety: 'Гиннала',
      customName: 'Веранда у дома',
      plantedYear: 2026,
      locationNote: 'клумба у крыльца',
    });

    const byCulture = await repository.getPlotPlants('dacha', {
      query: '  кЛёН  ',
      pageSize: 100,
    });
    expect(byCulture.plants.map((plant) => plant.id)).toEqual([
      'maple-ginnala',
    ]);

    const byVariety = await repository.getPlotPlants('dacha', {
      query: 'анТОн',
      pageSize: 100,
    });
    expect(byVariety.plants.map((plant) => plant.id)).toEqual([
      'apple-antonovka',
      'apple-antonovka-2',
      'apple-antonovka-3',
      'apple-antonovka-4',
    ]);

    const byCustomName = await repository.getPlotPlants('dacha', {
      query: 'ВЕРАНД',
      pageSize: 100,
    });
    expect(byCustomName.plants.map((plant) => plant.id)).toEqual([
      namedPlant.id,
    ]);

    const byYear = await repository.getPlotPlants('dacha', {
      query: '2026',
      pageSize: 100,
    });
    expect(byYear.plants.map((plant) => plant.id)).toEqual([
      'tomato-byche-serdtse',
    ]);

    const byLocation = await repository.getPlotPlants('dacha', {
      query: 'КРЫЛЬЦ',
      pageSize: 100,
    });
    expect(byLocation.plants.map((plant) => plant.id)).toEqual([
      'rose-flamentants',
    ]);

    const homeResults = await repository.getPlotPlants('home', {
      query: 'веранд',
      pageSize: 100,
    });
    expect(homeResults.plants.map((plant) => plant.id)).toEqual([
      otherPlotPlant.id,
    ]);

    const orTarget = await repository.createPlant({
      plotId: 'dacha',
      cultureId: 'rose',
      variety: 'Фламентанц',
      customName: 'Куст 2026 года',
      plantedYear: 2022,
    });
    const combinedOr = await repository.getPlotPlants('dacha', {
      query: '2026',
      pageSize: 100,
    });
    expect(combinedOr.plants.map((plant) => plant.id)).toEqual([
      orTarget.id,
      'tomato-byche-serdtse',
    ]);
  });

  it('validates pageSize, returns empty pages on misses and isolates returned snapshots', async () => {
    const repository = createRepository();

    await expect(
      repository.getPlotPlants('dacha', { pageSize: -1 }),
    ).rejects.toThrow();
    await expect(
      repository.getPlotPlants('dacha', { pageSize: 1.5 }),
    ).rejects.toThrow();
    await expect(
      repository.getPlotPlants('dacha', { pageSize: Number.NaN }),
    ).rejects.toThrow();

    const zeroPageSize = await repository.getPlotPlants('dacha', {
      pageSize: 0,
    });
    expect(zeroPageSize.plants).toHaveLength(10);

    await expect(
      repository.getPlotPlants('dacha', { query: 'несуществующее' }),
    ).resolves.toEqual({ plants: [] });
    await expect(
      repository.getPlotPlants('missing-plot', { pageSize: 100 }),
    ).resolves.toEqual({ plants: [] });

    const page = await repository.getPlotPlants('dacha', {
      query: 'Антоновка',
      pageSize: 100,
    });
    page.plants.forEach((plant) => {
      plant.locationNote = 'изменено';
    });

    const fresh = await repository.getPlotPlants('dacha', {
      query: 'Антоновка',
      pageSize: 100,
    });
    expect(
      fresh.plants.every((plant) => plant.locationNote !== 'изменено'),
    ).toBe(true);
  });
});
