# Design

## Context

Мотивация и объём изменения описаны в [proposal.md](proposal.md), наблюдаемое поведение — в [specs/garden-data-access/spec.md](specs/garden-data-access/spec.md) и [specs/care-history/spec.md](specs/care-history/spec.md).

Сейчас [plant-options.ts](../../../app/modules/care-history/plant-options.ts) вызывает `getPlantCategorySummaries(plotId)`, а затем в цикле вычитывает все страницы всех категорий через `getPlantsByPlotCategory`. Полученная `Map<string, string>` передаётся в [CarePlantSelect.vue](../../../app/modules/care-history/components/CarePlantSelect.vue) (и в фильтре [CareHistoryCard.vue](../../../app/modules/care-history/components/CareHistoryCard.vue), и в диалоге [CareRecordDialog.vue](../../../app/modules/care-history/components/CareRecordDialog.vue)), а также в [CareTimeline.vue](../../../app/modules/care-history/components/CareTimeline.vue).

В проекте уже есть проверенный паттерн серверного автодополнения с debounce и защитой от гонок — [PlotLocationSearch.vue](../../../app/shared/components/PlotLocationSearch.vue) и [use-plot-location-search.ts](../../../app/shared/use-plot-location-search.ts). Согласно конституции (§11), API-контракт следует Google AIP и синхронно поддерживается в [docs/openapi.yaml](../../../docs/openapi.yaml).

## Goals / Non-Goals

**Goals:**

- Заменить полную выгрузку всех посадок участка в шторке истории на один запрос первой страницы (до 100 посадок) и серверный поиск при вводе от 3 символов.
- Расширить `GET /v1/plots/{plotId}/plants` в `docs/openapi.yaml` по Google AIP-160 без добавления нового эндпоинта или вымышленных полей схемы.
- Применить единый компонент поиска посадок в фильтре истории и в форме создания/редактирования ручной работы.
- Не менять `CareTimeline.vue` и схему `CareRecord`, сохранив корректные подписи для посадок вне первой страницы.

**Non-Goals:**

- Изменение `CareTimeline.vue`, `CareRecord` и формата ответов `/v1/plots/{plotId}/careRecords`.
- Изменение экрана деталей участка (`PlotDetailsContent.vue`) и его аккордеона по категориям (`getPlantsByPlotCategory`).
- Реализация бесконечной прокрутки внутри самого выпадающего списка `CarePlantSelect` (достаточно первой страницы до 100 записей + поиска при вводе от 3 символов).

## Decisions

### 1. Синтаксис поиска в `GET /v1/plots/{plotId}/plants` по Google AIP-160

**Решение:** Использовать стандартный **AIP-160 bare literal** в query-параметре `filter`:
`GET /v1/plots/{plotId}/plants?filter="Антоновка"&pageSize=100`
(при необходимости может комбинироваться с категорией через `AND`: `culture.category = "fruit-berry" AND "Антоновка"`).

В `docs/openapi.yaml` явно документируется, что bare literal выполняет регистронезависимый поиск вхождения подстроки с объединением через `OR` по пяти полям:

- `culture.name` (название культуры),
- `variety` (сорт),
- `customName` (пользовательское название),
- `plantedYear` (год посадки в строковом виде),
- `locationNote` (место внутри участка).

Вызов `GET /v1/plots/{plotId}/plants?pageSize=100` без `filter` возвращает первую страницу всех посадок участка по всем категориям в стабильном порядке (`culture.name` `ru`, затем `id`).

**Почему так:**

- AIP-160 (раздел _Validation_) запрещает ссылаться в `filter` на несуществующие в схеме поля вроде виртуального `name` или `displayName`.
- AIP-160 (раздел _Literals_) прямо предусматривает bare literal для свободного текстового поиска по документированному набору полей ресурса.
- Не требуется добавлять отдельный custom method `plants:search` — используется уже существующий стандартный `List`-эндпоинт.

**Альтернативы:**

- Виртуальное поле `filter=displayName = "..."` — отклонено как нарушение AIP-160.
- Функция `filter=search("...")` — соответствует AIP-160, но многословнее bare literal без дополнительных преимуществ.
- Custom method `GET /v1/plots/{plotId}/plants:search` — дублирует `listPlants` и требует отдельного эндпоинта.

### 2. Расширение `GardenRepository` и `MockGardenRepository`

**Решение:** Добавить в `app/domain/garden.ts` тип:

```ts
export interface PlotPlantsPageRequest extends PlantsPageRequest {
  query?: string;
}
```

и метод в `GardenRepository`:

```ts
getPlotPlants(
  plotId: string,
  page?: PlotPlantsPageRequest,
): Promise<PlantsPage>;
```

В `MockGardenRepository.getPlotPlants`:

- Валидировать `pageSize` аналогично AIP-158 (по умолчанию `10`, при `> 100` приводить к `100`, при отрицательном или нецелом значении — отклонять с ошибкой).
- Фильтровать по `plant.plotId === plotId`.
- Если `page?.query?.trim()` непустой, приводить его к нижнему регистру (`toLocaleLowerCase('ru')`) и проверять вхождение в любое из пяти полей (`cultureName`, `variety`, `customName`, `plantedYear !== undefined ? String(plantedYear) : ''`, `locationNote`), объединённых через `OR`.
- Сортировать тем же стабильным компаратором (`cultureName` `ru`, затем `id`) и возвращать независимый снимок (`structuredClone`) с `nextPageToken` при наличии продолжения.

**Почему так:** `getPlantsByPlotCategory` остаётся без breaking changes для `PlotDetails`, а `getPlotPlants` напрямую соответствует `GET /v1/plots/{plotId}/plants` без фильтра по категории и с текстовым поиском.

### 3. Архитектура поиска в `CarePlantSelect.vue` и composable `usePlantSearch`

**Решение:**

- Вынести логику поиска в `app/modules/care-history/use-plant-search.ts` по аналогии с `usePlotLocationSearch`:
  - `MIN_SEARCH_LENGTH = 3` («более двух символов»), `SEARCH_DEBOUNCE_MS = 350`–`400`.
  - При `normalizedQuery.length < 3` активен начальный список (первая страница до 100 посадок), поисковый запрос на сервер не отправляется, таймер отменяется.
  - При `normalizedQuery.length >= 3` после debounce вызывается `repository.getPlotPlants(plotId, { query, pageSize: 100 })`.
  - Защита от гонок через монотонный `requestId` (устаревший ответ игнорируется) и очистка таймера в `onScopeDispose`.
  - Ошибка поиска публикуется через `useErrorNotificationsStore().showError('notifications.errors.searchPlants')` (конституция §10), не сбрасывая текущее выбранное значение.
- Перевести `CarePlantSelect.vue` с `v-select` на `v-autocomplete` с `no-filter` (серверная фильтрация), `item-title`, `item-value`, переносом длинных строк (`white-space: normal; overflow-wrap: anywhere`) и touch-высотой пунктов ≥ 44 px.
- Поскольку на 1–2 символах список опций остаётся непустым (первая страница) и `no-data-text` не отображается, а в фильтре `CareHistoryCard.vue` используется `hide-details`, при вводе 1–2 символов (`1 <= normalizedQuery.length < 3` во время пользовательского ввода) показывать в верхней части выпадающего меню через слот `#prepend-item` неинтерактивную подсказку (`pages.history.plantMinCharacters`: «Продолжайте вводить — поиск начнётся от 3 символов») с разделителем. При пустом вводе и после достижения 3 символов подсказка не отображается.
- Чтобы выбранный вариант (в том числе найденный через поиск или переданный как `originalPlantId`) всегда отображался с корректной подписью, если его нет в текущем списке `items`, он добавляется в массив опций компонента из кэша известных посадок (`knownPlants`).
- Вариант по умолчанию (`emptyLabel`: «Все посадки» в фильтре или «Без привязки к посадке» в диалоге) доступен при пустом поиске, а также поддерживается быстрая очистка текущего значения и строки ввода кнопкой `clearable` (`open-on-clear`), чтобы пользователю не приходилось стирать подпись посимвольно перед новым вводом.

### 4. Согласованность подписей посадок без изменения `CareTimeline.vue` и `CareRecord`

**Решение:**

- В `CareHistoryCard.vue` хранить локальный кэш загруженных объектов `Plant` (`knownPlants: Map<string, Plant>`) и `cultures: Map<string, string>`, пополняя `knownPlants` из первой страницы, из результатов поиска и при необходимости из точечного дозапроса `repository.getPlant(id)`.
- Подписи `plants: Map<string, string>` вычислять через существующий `buildPlantLabels([...knownPlants.values()], cultureNames, t)` — это сохраняет единый формат подписей и различение дублей (`год · количество · №`).
- Если на загруженной странице таймлайна (`page.records`) или в выбранном `plantId` (включая `initialPlantId` из change `plant-care-history` или `original.plantId` в `CareRecordDialog`) встречается `plantId`, которого ещё нет в `knownPlants` и не было в списке уже проверенных отсутствующих id, догружать его через `repository.getPlant(id)` (с проверкой `plant.plotId === plot.id`).
- `CareTimeline.vue` и `CareRecord` при этом не меняются.

**Совместимость с `plant-care-history`:** Если оба change применяются последовательно, проверка существования `initialPlantId` (из `?plantId=...`) должна учитывать, что посадка может находиться за пределами первой сотни: сначала проверяется `knownPlants`, а при отсутствии — `repository.getPlant(initialPlantId)` с проверкой `plant.plotId === plot.id`, и только если посадка действительно не найдена на этом участке, фильтр сбрасывается в `null`.

## Risks / Trade-offs

- **[Различение одинаковых подписей при частичной выборке > 100 посадок]** → `buildPlantLabels` добавляет суффикс `год · количество` при совпадении базовой подписи внутри текущего набора `knownPlants`. Для участков до 100 посадок набор полный и идентичен прежнему; при > 100 посадках две полностью идентичные посадки, оказавшиеся в разных выборках, могут не иметь суффикса до попадания обеих в `knownPlants`. Это приемлемый компромисс без изменения серверного контракта `Plant`.
- **[Устаревшие или отклонённые ответы поиска при быстром наборе]** → Защищено debounce + `requestId` + очисткой таймера при размонтировании; при закрытии шторки состояние сбрасывается.
- **[Поведение `v-autocomplete` при выборе пункта и потере фокуса]** → При выборе значения `v-autocomplete` обновляет поисковую строку на текст выбранного элемента, что не должно вызывать лишний повторный запрос; используется флаг/пропуск следующего поиска аналогично `skipNextSearch` в `PlotLocationSearch.vue`.
- **[Обновление существующих unit/E2E-тестов `CareHistory`]** → Ранее тесты искали `VSelect` и открывали его через `press('Enter')` на `combobox`. При переходе на `VAutocomplete` необходимо сохранить доступную роль `combobox`, подпись «Посадка» и адаптировать тесты на новый сценарий ввода и поиска.
