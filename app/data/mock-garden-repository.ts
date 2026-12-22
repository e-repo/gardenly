import { createI18n } from 'vue-i18n';
import ru from '~/i18n/locales/ru.json';
import { buildPlantLabels } from '~/domain/plant-labels';
import type {
  AdministrativeArea,
  CareRecord,
  CareRecordsPage,
  CareRecordsPageRequest,
  CarePeriod,
  CompleteTaskInput,
  Culture,
  CultureCategory,
  GardenRepository,
  ManualCareInput,
  MonthlyPlanSummary,
  MonthlyTask,
  MonthlyTaskGroup,
  MonthlyTasksPage,
  MonthlyTasksPageRequest,
  NewPlantInput,
  NewPlotInput,
  NewTaskInput,
  PlotLocation,
  Plant,
  PlantCategorySummary,
  PlantsPage,
  PlantsPageRequest,
  PlotPlantsPageRequest,
  Plot,
  Task,
  TaskCareInterval,
  TaskCompletion,
  TaskDetails,
  TaskWeatherWindow,
  UpdatePlantInput,
  UpdatePlotInput,
  UserProfile,
  WeatherForecast,
} from '~/domain/garden';
import { careWorkTypes, monthlyTaskGroups } from '~/domain/garden';
import {
  localCalendarDate,
  isCalendarDate,
  isUtcInstant,
  utcInstant,
} from '~/domain/calendar';
import { treatmentTimeToUtc } from '~/shared/local-treatment-time';
import {
  careIntervalRuleFor,
  evaluateCareInterval,
} from './mock/care-intervals';
import {
  prepareForecast,
  evaluateForecast,
  evaluateRepeatTreatmentWindows,
  taskWeatherGroup,
  taskWindow,
  type ForecastInterval,
  type ReadForecast,
} from './mock/task-forecast';
import { compareTaskOrder } from '~/domain/task-order';
import careRecordsData from './mock/care-records.json';
import culturesData from './mock/cultures.json';
import { createSystemTaskExamples } from './mock/monthly-tasks';
import plantsData from './mock/plants.json';
import plotsData from './mock/plots.json';
import profileData from './mock/profile.json';
import { taskInstructions } from './mock/task-instructions';
import weatherData from './mock/weather.json';

const { t } = createI18n({
  legacy: false,
  locale: 'ru',
  messages: { ru },
}).global;
const cultures = culturesData as Culture[];
const profile: UserProfile = profileData;
const weatherByPlot = weatherData as {
  dacha: WeatherForecast;
  home: WeatherForecast;
  [plotId: string]: WeatherForecast | undefined;
};

const cultureNameById = new Map(
  cultures.map((culture) => [culture.id, culture.name]),
);

const DEFAULT_PLANTS_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;

function normalizePageSize(
  requestedSize = 0,
  defaultSize = MAX_PAGE_SIZE,
): number | undefined {
  if (!Number.isInteger(requestedSize) || requestedSize < 0) {
    return undefined;
  }

  return Math.min(requestedSize || defaultSize, MAX_PAGE_SIZE);
}

function comparePlants(first: Plant, second: Plant): number {
  const byCulture = (cultureNameById.get(first.cultureId) ?? '').localeCompare(
    cultureNameById.get(second.cultureId) ?? '',
    'ru',
  );

  return byCulture !== 0 ? byCulture : first.id.localeCompare(second.id);
}

function matchesPlantQuery(plant: Plant, normalizedQuery: string): boolean {
  const fields = [
    cultureNameById.get(plant.cultureId),
    plant.variety,
    plant.customName,
    plant.plantedYear !== undefined ? String(plant.plantedYear) : undefined,
    plant.locationNote,
  ];
  return fields.some((field) =>
    field?.toLocaleLowerCase('ru').includes(normalizedQuery),
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && Boolean(value.trim());
}

function isValidGeonameId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isValidCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function hasValidLocationIdentity(candidate: Partial<PlotLocation>): boolean {
  return (
    isValidGeonameId(candidate.geonameId) &&
    isNonEmptyString(candidate.name) &&
    isNonEmptyString(candidate.country) &&
    isNonEmptyString(candidate.countryCode)
  );
}

function hasValidLocationPosition(candidate: Partial<PlotLocation>): boolean {
  return (
    isValidCoordinate(candidate.latitude) &&
    isValidCoordinate(candidate.longitude) &&
    isNonEmptyString(candidate.timezone)
  );
}

function isValidAdministrativeArea(
  area: AdministrativeArea,
  index: number,
  administrativePath: AdministrativeArea[],
): boolean {
  const previousArea = administrativePath[index - 1];

  return (
    isNonEmptyString(area.name) &&
    Number.isInteger(area.level) &&
    area.level > 0 &&
    ['region', 'district', 'other', null].includes(area.kind) &&
    (index === 0 ||
      (previousArea !== undefined && area.level > previousArea.level))
  );
}

function isValidPlotLocation(location: unknown): location is PlotLocation {
  if (!location || typeof location !== 'object') {
    return false;
  }

  const candidate = location as Partial<PlotLocation>;
  return (
    hasValidLocationIdentity(candidate) &&
    hasValidLocationPosition(candidate) &&
    Array.isArray(candidate.administrativePath) &&
    candidate.administrativePath.every(isValidAdministrativeArea)
  );
}

function normalizePlantInput(input: UpdatePlantInput) {
  return {
    variety: input.variety?.trim() || undefined,
    customName: input.customName?.trim() || undefined,
    plantedYear: input.plantedYear,
    locationNote: input.locationNote?.trim() || undefined,
    quantity: input.quantity,
  };
}

function getPlantVarietyError(
  variety: string | undefined,
  culture: Culture,
): Error | null {
  if (variety !== undefined && !culture.commonVarieties.includes(variety)) {
    return new Error('Сорт не входит в каталог культуры');
  }

  return null;
}

function getPlantQuantityError(quantity: number): Error | null {
  if (!Number.isInteger(quantity) || quantity < 1) {
    return new Error('Количество должно быть целым числом не меньше 1');
  }

  return null;
}

function getPlantedYearError(plantedYear: number | undefined): Error | null {
  if (
    plantedYear !== undefined &&
    (!Number.isInteger(plantedYear) || plantedYear > new Date().getFullYear())
  ) {
    return new Error('Год посадки некорректен');
  }

  return null;
}

function getCustomNameError(customName: string | undefined): Error | null {
  if (customName && (customName.length < 3 || customName.length > 200)) {
    return new Error(
      'Пользовательское название должно содержать от 3 до 200 символов',
    );
  }

  return null;
}

function getPlantInputError(
  input: UpdatePlantInput,
  culture: Culture,
  isCreation: boolean,
): Error | null {
  return (
    (isCreation && input.variety === undefined
      ? new Error('Сорт обязателен')
      : getPlantVarietyError(input.variety, culture)) ??
    getPlantQuantityError(input.quantity) ??
    (isCreation && input.plantedYear === undefined
      ? new Error('Год посадки некорректен')
      : getPlantedYearError(input.plantedYear)) ??
    getCustomNameError(input.customName)
  );
}

type CareCursor = Pick<CareRecord, 'id' | 'performedDate' | 'performedAt'>;

function compareCareRecords(a: CareCursor, b: CareCursor): number {
  return (
    b.performedDate.localeCompare(a.performedDate) ||
    (b.performedAt ?? '').localeCompare(a.performedAt ?? '') ||
    a.id.localeCompare(b.id)
  );
}

function isValidCarePeriod(period?: CarePeriod): boolean {
  return (
    !period ||
    (isCalendarDate(period.start) &&
      isCalendarDate(period.end) &&
      period.start <= period.end)
  );
}

function careQueryKey(
  plotId: string,
  { plantId, period }: CareRecordsPageRequest,
) {
  return JSON.stringify([plotId, plantId, period?.start, period?.end]);
}

function hasTreatmentDetails(input: CompleteTaskInput | ManualCareInput) {
  return isNonEmptyString(input.productName) && isNonEmptyString(input.dosage);
}

function isValidWorkDate(date: string, timeZone: string) {
  return (
    isCalendarDate(date) && date <= localCalendarDate(new Date(), timeZone)
  );
}

function manualFields(input: ManualCareInput): ManualCareInput {
  return {
    type: input.type,
    performedDate: input.performedDate,
    plantId: input.plantId,
    productName:
      input.type === 'treatment' ? input.productName?.trim() : undefined,
    dosage: input.type === 'treatment' ? input.dosage?.trim() : undefined,
  };
}

export class MockGardenRepository implements GardenRepository {
  private readonly plots: Plot[] = structuredClone(plotsData as Plot[]);
  private plants: Plant[] = structuredClone(plantsData);
  private tasks: Task[];
  private readonly careRecords = structuredClone(
    careRecordsData as CareRecord[],
  );
  private readonly careCursors = new Map<
    string,
    { query: string; cursor: CareCursor }
  >();
  private readonly completionRecordByTaskId = new Map<string, string>();
  private readonly planCursors = new Map<
    string,
    {
      plotId: string;
      month: string;
      group: MonthlyTaskGroup;
      tasks: MonthlyTask[];
      offset: number;
    }
  >();
  private plotCounter = 0;
  private plantCounter = 0;
  private taskCounter = 0;

  constructor(
    now = new Date(),
    private readonly readForecast: ReadForecast = prepareForecast(now),
    private readonly readHistory?: (plotId: string) => readonly CareRecord[],
  ) {
    this.tasks = createSystemTaskExamples(this.plots, now);
  }

  getProfile(): Promise<UserProfile> {
    return Promise.resolve(structuredClone(profile));
  }

  getPlots(): Promise<Plot[]> {
    return Promise.resolve(structuredClone(this.plots));
  }

  getPlot(id: string): Promise<Plot | null> {
    const plot = this.plots.find((candidate) => candidate.id === id);

    return Promise.resolve(plot ? structuredClone(plot) : null);
  }

  createPlot(input: NewPlotInput): Promise<Plot> {
    const validationError = this.getPlotInputError(input);
    if (validationError) {
      return Promise.reject(validationError);
    }

    this.plotCounter += 1;
    const plot: Plot = {
      id: `plot-${String(this.plotCounter)}`,
      name: input.name.trim(),
      location: structuredClone(input.location),
    };
    this.plots.push(plot);

    return Promise.resolve(structuredClone(plot));
  }

  updatePlot(id: string, input: UpdatePlotInput): Promise<Plot> {
    const index = this.plots.findIndex((plot) => plot.id === id);
    if (index === -1) {
      return Promise.reject(new Error('Участок не найден'));
    }
    const validationError = this.getPlotInputError(input);
    if (validationError) {
      return Promise.reject(validationError);
    }

    const plot: Plot = {
      id,
      name: input.name.trim(),
      location: structuredClone(input.location),
    };
    this.plots[index] = plot;
    return Promise.resolve(structuredClone(plot));
  }

  deletePlot(id: string): Promise<void> {
    const index = this.plots.findIndex((plot) => plot.id === id);
    if (index === -1) {
      return Promise.reject(new Error('Участок не найден'));
    }

    this.plots.splice(index, 1);
    this.plants = this.plants.filter((plant) => plant.plotId !== id);
    this.tasks = this.tasks.filter((task) => task.plotId !== id);
    for (const [token, cursor] of this.planCursors) {
      if (cursor.plotId === id) this.planCursors.delete(token);
    }
    return Promise.resolve();
  }

  private getPlotInputError(
    input: NewPlotInput | UpdatePlotInput,
  ): Error | null {
    if (!isNonEmptyString(input.name) || !isValidPlotLocation(input.location)) {
      return new Error('Название и локация участка обязательны');
    }
    return null;
  }

  getPlant(id: string): Promise<Plant | null> {
    const plant = this.plants.find((candidate) => candidate.id === id);

    return Promise.resolve(plant ? structuredClone(plant) : null);
  }

  createPlant(input: NewPlantInput): Promise<Plant> {
    const plotId = input.plotId.trim();
    const cultureId = input.cultureId.trim();
    const plot = this.plots.find((candidate) => candidate.id === plotId);
    const culture = cultures.find((candidate) => candidate.id === cultureId);

    if (!plot || !culture) {
      return Promise.reject(new Error('Участок или культура не найдены'));
    }

    const normalized = normalizePlantInput({
      ...input,
      quantity: input.quantity ?? 1,
    });
    const validationError = getPlantInputError(normalized, culture, true);
    if (validationError) {
      return Promise.reject(validationError);
    }

    this.plantCounter += 1;
    const plant: Plant = {
      id: `plant-${String(this.plantCounter)}`,
      plotId,
      cultureId,
      ...normalized,
      createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    this.plants.push(plant);

    return Promise.resolve(structuredClone(plant));
  }

  updatePlant(id: string, input: UpdatePlantInput): Promise<Plant> {
    const index = this.plants.findIndex((plant) => plant.id === id);
    const current = this.plants[index];
    if (!current) {
      return Promise.reject(new Error('Посадка не найдена'));
    }
    const culture = cultures.find(
      (candidate) => candidate.id === current.cultureId,
    );
    if (!culture) {
      return Promise.reject(new Error('Культура не найдена'));
    }

    const normalized = normalizePlantInput(input);
    const validationError = getPlantInputError(normalized, culture, false);
    if (validationError) {
      return Promise.reject(validationError);
    }

    const plant = { ...current, ...normalized };
    this.plants[index] = plant;
    return Promise.resolve(structuredClone(plant));
  }

  deletePlant(id: string): Promise<void> {
    const index = this.plants.findIndex((plant) => plant.id === id);
    if (index === -1) {
      return Promise.reject(new Error('Посадка не найдена'));
    }

    this.plants.splice(index, 1);
    return Promise.resolve();
  }

  getPlantCategorySummaries(plotId: string): Promise<PlantCategorySummary[]> {
    const countByCategory = new Map<CultureCategory, number>();

    for (const plant of this.plants) {
      if (plant.plotId !== plotId) {
        continue;
      }
      const category = cultures.find(
        (culture) => culture.id === plant.cultureId,
      )?.category;
      if (!category) {
        continue;
      }
      countByCategory.set(category, (countByCategory.get(category) ?? 0) + 1);
    }

    const summaries: PlantCategorySummary[] = [
      ...countByCategory.entries(),
    ].map(([category, count]) => ({ category, count }));

    return Promise.resolve(structuredClone(summaries));
  }

  getPlantsByPlotCategory(
    plotId: string,
    category: CultureCategory,
    page: PlantsPageRequest = {},
  ): Promise<PlantsPage> {
    const pageSize = page.pageSize ?? DEFAULT_PLANTS_PAGE_SIZE;
    const offset = page.pageToken ? Number.parseInt(page.pageToken, 10) : 0;

    const sorted = this.plants
      .filter((plant) => plant.plotId === plotId)
      .filter(
        (plant) =>
          cultures.find((culture) => culture.id === plant.cultureId)
            ?.category === category,
      )
      .sort(comparePlants);

    const pagePlants = sorted.slice(offset, offset + pageSize);
    const nextOffset = offset + pageSize;
    const result: PlantsPage = { plants: structuredClone(pagePlants) };
    if (nextOffset < sorted.length) {
      result.nextPageToken = String(nextOffset);
    }

    return Promise.resolve(result);
  }

  getPlotPlants(
    plotId: string,
    page: PlotPlantsPageRequest = {},
  ): Promise<PlantsPage> {
    const pageSize = normalizePageSize(page.pageSize, DEFAULT_PLANTS_PAGE_SIZE);
    if (!pageSize) {
      return Promise.reject(new Error('Некорректный размер страницы посадок'));
    }
    const offset = page.pageToken ? Number.parseInt(page.pageToken, 10) : 0;
    if (
      page.pageToken !== undefined &&
      (!/^\d+$/.test(page.pageToken) || Number.isNaN(offset))
    ) {
      return Promise.reject(new Error('Некорректный токен страницы посадок'));
    }

    const normalizedQuery = page.query?.trim().toLocaleLowerCase('ru');
    const sorted = this.plants
      .filter((plant) => plant.plotId === plotId)
      .filter(
        (plant) =>
          !normalizedQuery || matchesPlantQuery(plant, normalizedQuery),
      )
      .sort(comparePlants);

    const pagePlants = sorted.slice(offset, offset + pageSize);
    const nextOffset = offset + pageSize;
    const result: PlantsPage = { plants: structuredClone(pagePlants) };
    if (nextOffset < sorted.length) {
      result.nextPageToken = String(nextOffset);
    }

    return Promise.resolve(result);
  }

  getCultures(): Promise<Culture[]> {
    return Promise.resolve(structuredClone(cultures));
  }

  getCurrentWeather(plotId: string): Promise<WeatherForecast | null> {
    if (!this.plots.some((plot) => plot.id === plotId)) {
      return Promise.resolve(null);
    }

    const weather = weatherByPlot[plotId];

    return Promise.resolve(weather ? structuredClone(weather) : null);
  }

  private manualInputError(
    plotId: string,
    input: ManualCareInput,
    original?: CareRecord,
  ): Error | null {
    const plot = this.plots.find((item) => item.id === plotId);
    if (!plot) return new Error('Участок не найден');
    if (
      input.plantId !== undefined &&
      input.plantId !== original?.plantId &&
      !this.plants.some(
        (plant) => plant.plotId === plotId && plant.id === input.plantId,
      )
    ) {
      return new Error('Посадка не найдена на участке');
    }
    if (
      !careWorkTypes.includes(input.type) ||
      (input.type === 'treatment' && !hasTreatmentDetails(input)) ||
      !isValidWorkDate(input.performedDate, plot.location.timezone)
    ) {
      return new Error('Некорректные данные работы');
    }
    return null;
  }

  createCareRecord(
    plotId: string,
    input: ManualCareInput,
  ): Promise<CareRecord> {
    const error = this.manualInputError(plotId, input);
    if (error) return Promise.reject(error);
    const record: CareRecord = {
      id: crypto.randomUUID(),
      plotId,
      source: 'manual',
      createdAt: utcInstant(new Date()),
      ...manualFields(input),
    };
    this.careRecords.push(record);
    return Promise.resolve(structuredClone(record));
  }

  updateCareRecord(id: string, input: ManualCareInput): Promise<CareRecord> {
    const index = this.careRecords.findIndex((record) => record.id === id);
    const current = this.careRecords[index];
    if (current?.source !== 'manual' || current.taskId !== undefined) {
      return Promise.reject(new Error('Ручная запись не найдена'));
    }
    const error = this.manualInputError(current.plotId, input, current);
    if (error) return Promise.reject(error);
    const updated = { ...current, ...manualFields(input) };
    this.careRecords[index] = updated;
    return Promise.resolve(structuredClone(updated));
  }

  private plotCareRecords(plotId: string): CareRecord[] {
    const plot = this.plots.find((item) => item.id === plotId);
    if (!plot) return [];
    return this.careRecords
      .filter((record) => record.plotId === plotId)
      .map((record) => {
        // Only timed work can move to another day when the plot time zone changes.
        if (!record.performedAt) return record;
        const performedDate = localCalendarDate(
          new Date(record.performedAt),
          plot.location.timezone,
        );
        return { ...record, performedDate };
      });
  }

  getCareRecords(plotId: string): Promise<CareRecord[]> {
    const records = this.plotCareRecords(plotId).sort(compareCareRecords);
    return Promise.resolve(structuredClone(records));
  }

  getCareRecordsPage(
    plotId: string,
    page: CareRecordsPageRequest = {},
  ): Promise<CareRecordsPage> {
    const { plantId, period, pageToken } = page;
    const size = normalizePageSize(page.pageSize);
    if (!size || !isValidCarePeriod(period)) {
      return Promise.reject(new Error('Некорректные параметры истории'));
    }
    const query = careQueryKey(plotId, page);
    const previous = pageToken ? this.careCursors.get(pageToken) : undefined;
    if (pageToken && previous?.query !== query) {
      return Promise.reject(new Error('Некорректный токен страницы истории'));
    }

    const matches = this.plotCareRecords(plotId)
      .filter((record) => {
        if (plantId !== undefined && record.plantId !== plantId) return false;
        if (previous && compareCareRecords(record, previous.cursor) <= 0)
          return false;
        if (!period) return true;
        const day = record.performedDate;
        return period.start <= day && day <= period.end;
      })
      .sort(compareCareRecords);

    return Promise.resolve(this.carePage(matches, size, query));
  }

  private carePage(
    matches: CareRecord[],
    size: number,
    query: string,
  ): CareRecordsPage {
    const result: CareRecordsPage = {
      records: structuredClone(matches.slice(0, size)),
    };
    const last = matches[size - 1];
    if (last && matches.length > size) {
      result.nextPageToken = crypto.randomUUID();
      this.careCursors.set(result.nextPageToken, {
        query,
        cursor: {
          id: last.id,
          performedDate: last.performedDate,
          performedAt: last.performedAt,
        },
      });
    }
    return result;
  }

  private historyFor(plotId: string): readonly CareRecord[] | null {
    try {
      return this.readHistory
        ? this.readHistory(plotId)
        : this.plotCareRecords(plotId);
    } catch {
      return null;
    }
  }

  private forecastFor(plotId: string) {
    const plot = this.plots.find((candidate) => candidate.id === plotId);
    const now = new Date();
    const nowInstant = utcInstant(now);
    const zone = plot?.location.timezone ?? 'UTC';
    const month = localCalendarDate(now, zone).slice(0, 7);
    const nextMonth = new Date(month + '-01T00:00:00Z');
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    const monthEnd =
      treatmentTimeToUtc(nextMonth.toISOString().slice(0, 10), '00:00', zone) ??
      nowInstant;
    let intervals: readonly ForecastInterval[];
    try {
      intervals = plot ? this.readForecast(plot) : [];
    } catch {
      intervals = [];
    }
    return {
      month,
      now: nowInstant,
      monthEnd,
      timeZone: zone,
      intervals,
      records: this.historyFor(plotId),
      ...evaluateForecast(intervals, nowInstant, monthEnd),
    };
  }

  private assessTask(
    task: Task,
    forecast: ReturnType<MockGardenRepository['forecastFor']>,
  ): {
    weatherGroup: MonthlyTaskGroup;
    weatherWindow?: TaskWeatherWindow;
    careInterval?: TaskCareInterval;
  } {
    const rule = task.status === 'open' ? careIntervalRuleFor(task) : undefined;
    if (!rule) {
      return {
        weatherGroup: taskWeatherGroup(task, forecast, forecast.month),
        weatherWindow: taskWindow(task, forecast, forecast.month),
      };
    }

    const baseInterval = evaluateCareInterval(
      task,
      rule,
      forecast.records,
      forecast.timeZone,
      forecast.now,
    );
    if (task.date.slice(0, 7) !== forecast.month) {
      return { weatherGroup: 'weather-waiting', careInterval: baseInterval };
    }
    const { activeWindow, nextWindow } = evaluateRepeatTreatmentWindows(
      forecast.intervals,
      forecast.now,
      forecast.monthEnd,
      baseInterval,
      rule.minimumDryHours,
    );
    return {
      weatherGroup: activeWindow ? 'weather-open' : 'weather-waiting',
      weatherWindow: activeWindow,
      careInterval: nextWindow
        ? { ...baseInterval, nextWeatherWindow: nextWindow }
        : baseInterval,
    };
  }

  private openMonthlyTasks(plotId: string, month: string): MonthlyTask[] {
    const forecast = this.forecastFor(plotId);
    return this.tasks
      .filter(
        (task) =>
          task.plotId === plotId &&
          task.date.slice(0, 7) === month &&
          task.status === 'open',
      )
      .map((task): MonthlyTask => ({
        ...task,
        weatherGroup: this.assessTask(task, forecast).weatherGroup,
      }));
  }

  getMonthlyPlanSummary(
    plotId: string,
    month: string,
  ): Promise<MonthlyPlanSummary> {
    const forecast = this.forecastFor(plotId);
    const monthTasks = this.tasks.filter(
      (task) => task.plotId === plotId && task.date.slice(0, 7) === month,
    );
    const counts: Record<MonthlyTaskGroup, number> = {
      'weather-open': 0,
      'weather-waiting': 0,
      'any-weather': 0,
    };
    let completed = 0;
    for (const task of monthTasks) {
      if (task.status === 'completed') {
        completed += 1;
        continue;
      }
      counts[this.assessTask(task, forecast).weatherGroup] += 1;
    }
    const groups = monthlyTaskGroups.map((group) => ({
      group,
      count: counts[group],
    }));
    const recommendationStatus = !forecast.available
      ? 'unavailable'
      : counts['weather-open'] > 0
        ? 'available'
        : 'none';
    return Promise.resolve(
      structuredClone({
        recommendationStatus,
        progress: { total: monthTasks.length, completed },
        groups,
      }),
    );
  }

  private monthlyPage(
    plotId: string,
    month: string,
    group: MonthlyTaskGroup,
    allTasks: MonthlyTask[],
    offset: number,
    pageSize: number,
  ): MonthlyTasksPage {
    const end = offset + pageSize;
    const labels = this.plantLabels(plotId);
    const tasks = allTasks.slice(offset, end).map((task) => {
      const target = task.plantId && labels.get(task.plantId);
      return target ? { ...task, target } : task;
    });
    const result: MonthlyTasksPage = { tasks };
    if (end < allTasks.length) {
      // Limit retained snapshots in a long-lived mock session.
      if (this.planCursors.size >= 100) {
        const oldest = this.planCursors.keys().next().value;
        if (oldest) this.planCursors.delete(oldest);
      }
      result.nextPageToken = crypto.randomUUID();
      this.planCursors.set(result.nextPageToken, {
        plotId,
        month,
        group,
        tasks: allTasks,
        offset: end,
      });
    }
    return structuredClone(result);
  }

  getMonthlyTasks(
    plotId: string,
    month: string,
    page: MonthlyTasksPageRequest,
  ): Promise<MonthlyTasksPage> {
    if (!monthlyTaskGroups.includes(page.group)) {
      return Promise.reject(new Error('Некорректная группа задач'));
    }
    const pageSize = normalizePageSize(page.pageSize);
    if (!pageSize)
      return Promise.reject(new Error('Некорректный размер страницы задач'));
    if (!page.pageToken) {
      const tasks = this.openMonthlyTasks(plotId, month)
        .filter((task) => task.weatherGroup === page.group)
        .sort(compareTaskOrder);
      return Promise.resolve(
        this.monthlyPage(plotId, month, page.group, tasks, 0, pageSize),
      );
    }
    const cursor = this.planCursors.get(page.pageToken);
    if (
      cursor?.plotId !== plotId ||
      cursor.month !== month ||
      cursor.group !== page.group
    ) {
      return Promise.reject(new Error('Некорректный токен страницы задач'));
    }
    return Promise.resolve(
      this.monthlyPage(
        plotId,
        month,
        page.group,
        cursor.tasks,
        cursor.offset,
        pageSize,
      ),
    );
  }

  createTask(input: NewTaskInput): Promise<Task> {
    if (!this.plots.some((plot) => plot.id === input.plotId)) {
      return Promise.reject(new Error('Участок не найден'));
    }
    if (!isNonEmptyString(input.title) || !isCalendarDate(input.date)) {
      return Promise.reject(
        new Error('Название и корректная дата задачи обязательны'),
      );
    }

    this.taskCounter += 1;
    const task: Task = {
      id: `user-task-${String(this.taskCounter)}`,
      plotId: input.plotId,
      title: input.title.trim(),
      date: input.date,
      source: 'user',
      type: 'other',
      status: 'open',
    };
    this.tasks.push(task);

    return Promise.resolve(structuredClone(task));
  }

  getTask(id: string): Promise<TaskDetails | null> {
    const task = this.tasks.find((candidate) => candidate.id === id);
    if (!task) {
      return Promise.resolve(null);
    }

    const forecast = this.forecastFor(task.plotId);
    const assessment = this.assessTask(task, forecast);
    return Promise.resolve({
      task: structuredClone(task),
      weatherWindow: structuredClone(assessment.weatherWindow),
      careInterval: structuredClone(assessment.careInterval),
      instruction: taskInstructions.get(id),
      target: task.plantId
        ? this.plantLabels(task.plotId).get(task.plantId)
        : undefined,
    });
  }

  private plantLabels(plotId: string): Map<string, string> {
    return buildPlantLabels(
      this.plants.filter((plant) => plant.plotId === plotId),
      cultureNameById,
      t,
    );
  }

  completeTask(id: string, input: CompleteTaskInput): Promise<TaskCompletion> {
    const task = this.tasks.find((candidate) => candidate.id === id);
    if (!task) {
      return Promise.reject(new Error('Задача не найдена'));
    }
    const existingRecordId = this.completionRecordByTaskId.get(id);
    if (existingRecordId) {
      return Promise.resolve({
        task: structuredClone(task),
        recordId: existingRecordId,
      });
    }

    const isTreatment = task.type === 'treatment';
    const plot = this.plots.find((item) => item.id === task.plotId);
    if (
      !plot ||
      !isUtcInstant(input.performedAt) ||
      (isTreatment && !hasTreatmentDetails(input))
    ) {
      return Promise.reject(new Error('Некорректные данные выполнения'));
    }
    const record: CareRecord = {
      id: crypto.randomUUID(),
      plotId: task.plotId,
      plantId: task.plantId,
      source: 'task',
      taskId: task.id,
      taskSource: task.source,
      taskTitle: task.title,
      performedDate: localCalendarDate(
        new Date(input.performedAt),
        plot.location.timezone,
      ),
      type: task.type,
      performedAt: input.performedAt,
      createdAt: utcInstant(new Date()),
      ...(isTreatment && {
        productName: input.productName?.trim(),
        dosage: input.dosage?.trim(),
      }),
    };
    this.careRecords.push(record);
    this.completionRecordByTaskId.set(id, record.id);
    task.status = 'completed';

    return Promise.resolve({
      task: structuredClone(task),
      recordId: record.id,
    });
  }
}
