export interface AdministrativeArea {
  name: string;
  level: number;
  kind: 'region' | 'district' | 'other' | null;
}

export interface PlotLocation {
  geonameId: number;
  name: string;
  country: string;
  countryCode: string;
  administrativePath: AdministrativeArea[];
  latitude: number;
  longitude: number;
  timezone: string;
}

export interface Plot {
  id: string;
  name: string;
  location: PlotLocation;
}

export interface NewPlotInput {
  name: string;
  location: PlotLocation;
}

export interface UpdatePlotInput {
  name: string;
  location: PlotLocation;
}

export interface UserProfile {
  id: string;
  displayName: string;
}

export interface Plant {
  id: string;
  plotId: string;
  cultureId: string;
  variety?: string;
  customName?: string;
  plantedYear?: number;
  locationNote?: string;
  quantity: number;
  photoUrl?: string;
  createdAt: string;
}

export interface NewPlantInput {
  plotId: string;
  cultureId: string;
  variety: string;
  customName?: string;
  plantedYear: number;
  locationNote?: string;
  quantity?: number;
}

export interface UpdatePlantInput {
  variety?: string;
  customName?: string;
  plantedYear?: number;
  locationNote?: string;
  quantity: number;
}

export type CultureCategory =
  'fruit-berry' | 'vegetable-garden' | 'woody-ornamental' | 'flower';

export interface Culture {
  id: string;
  name: string;
  category: CultureCategory;
  commonVarieties: string[];
}

export const careWorkTypes = [
  'pruning',
  'feeding',
  'treatment',
  'watering',
  'inspection',
  'transplanting',
  'other',
] as const;

export type CareWorkType = (typeof careWorkTypes)[number];

export interface Task {
  id: string;
  plotId: string;
  title: string;
  date: string;
  source: 'system' | 'user';
  type: CareWorkType;
  status: 'open' | 'completed';
  plantId?: string;
}

export interface TaskWeatherWindow {
  start: string;
  end: string;
  reason: 'dryInspection' | 'initialTreatment' | 'repeatTreatment';
}

export type TaskCareIntervalStatus =
  'allowed' | 'waiting' | 'insufficient-data';

export type TaskCareIntervalReason =
  | 'intervalSatisfied'
  | 'intervalActive'
  | 'noMatchingRecord'
  | 'ambiguousRecord'
  | 'historyUnavailable';

export interface TaskCareInterval {
  status: TaskCareIntervalStatus;
  reason: TaskCareIntervalReason;
  earliestAllowedAt?: string;
  nextWeatherWindow?: TaskWeatherWindow;
}

export type RecommendationStatus = 'available' | 'none' | 'unavailable';

export interface TaskDetails {
  weatherWindow?: TaskWeatherWindow;
  careInterval?: TaskCareInterval;
  task: Task;
  instruction?: string;
  target?: string;
}

export interface CompleteTaskInput {
  performedAt: string;
  productName?: string;
  dosage?: string;
}

export interface TaskCompletion {
  task: Task;
  recordId: string;
}

export interface NewTaskInput {
  plotId: string;
  title: string;
  date: string;
}

export const monthlyTaskGroups = [
  'weather-open',
  'weather-waiting',
  'any-weather',
] as const;

export type MonthlyTaskGroup = (typeof monthlyTaskGroups)[number];

export interface MonthlyTaskGroupSummary {
  group: MonthlyTaskGroup;
  count: number;
}

export interface MonthlyTask extends Task {
  weatherGroup: MonthlyTaskGroup;
  target?: string;
}

export interface MonthlyPlanProgress {
  total: number;
  completed: number;
}

export interface MonthlyPlanSummary {
  recommendationStatus: RecommendationStatus;
  progress: MonthlyPlanProgress;
  groups: MonthlyTaskGroupSummary[];
}

export interface MonthlyTasksPage {
  tasks: MonthlyTask[];
  nextPageToken?: string;
}

export interface MonthlyTasksPageRequest {
  group: MonthlyTaskGroup;
  pageSize?: number;
  pageToken?: string;
}

export interface ManualCareInput {
  performedDate: string;
  productName?: string;
  dosage?: string;
  type: CareWorkType;
  plantId?: string;
}

export interface CareRecord {
  source?: 'manual' | 'task';
  id: string;
  plotId: string;
  plantId?: string;
  taskId?: string;
  taskSource?: Task['source'];
  taskTitle?: string;
  type: CareWorkType;
  performedDate: string;
  performedAt?: string;
  productName?: string;
  dosage?: string;
  photoUrl?: string;
  createdAt: string;
}

export interface CarePeriod {
  start: string;
  end: string;
}

export interface CareRecordsPageRequest {
  plantId?: string;
  period?: CarePeriod;
  pageSize?: number;
  pageToken?: string;
}

export interface CareRecordsPage {
  records: CareRecord[];
  nextPageToken?: string;
}

export interface WeatherForecast {
  temperature: number;
  condition: 'sunny' | 'partly-cloudy' | 'cloudy' | 'rain';
}

export interface PlantCategorySummary {
  category: CultureCategory;
  count: number;
}

export interface PlantsPage {
  plants: Plant[];
  nextPageToken?: string;
}

export interface PlantsPageRequest {
  pageSize?: number;
  pageToken?: string;
}

export interface PlotPlantsPageRequest extends PlantsPageRequest {
  query?: string;
}

export interface GardenRepository {
  getProfile(): Promise<UserProfile>;
  getPlots(): Promise<Plot[]>;
  getPlot(id: string): Promise<Plot | null>;
  createPlot(input: NewPlotInput): Promise<Plot>;
  updatePlot(id: string, input: UpdatePlotInput): Promise<Plot>;
  deletePlot(id: string): Promise<void>;
  getPlant(id: string): Promise<Plant | null>;
  createPlant(input: NewPlantInput): Promise<Plant>;
  updatePlant(id: string, input: UpdatePlantInput): Promise<Plant>;
  deletePlant(id: string): Promise<void>;
  getPlantCategorySummaries(plotId: string): Promise<PlantCategorySummary[]>;
  getPlantsByPlotCategory(
    plotId: string,
    category: CultureCategory,
    page?: PlantsPageRequest,
  ): Promise<PlantsPage>;
  getPlotPlants(
    plotId: string,
    page?: PlotPlantsPageRequest,
  ): Promise<PlantsPage>;
  getCultures(): Promise<Culture[]>;
  getCurrentWeather(plotId: string): Promise<WeatherForecast | null>;
  getMonthlyPlanSummary(
    plotId: string,
    month: string,
  ): Promise<MonthlyPlanSummary>;
  getMonthlyTasks(
    plotId: string,
    month: string,
    page: MonthlyTasksPageRequest,
  ): Promise<MonthlyTasksPage>;
  createTask(input: NewTaskInput): Promise<Task>;
  getTask(id: string): Promise<TaskDetails | null>;
  completeTask(id: string, input: CompleteTaskInput): Promise<TaskCompletion>;
  createCareRecord(plotId: string, input: ManualCareInput): Promise<CareRecord>;
  updateCareRecord(id: string, input: ManualCareInput): Promise<CareRecord>;
  getCareRecordsPage(
    plotId: string,
    page?: CareRecordsPageRequest,
  ): Promise<CareRecordsPage>;
  getCareRecords(plotId: string): Promise<CareRecord[]>;
}
