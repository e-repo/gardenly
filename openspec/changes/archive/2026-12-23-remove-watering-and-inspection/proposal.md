# Proposal

## Why

Фокус модели ухода и планирования работ сужается до четырёх базовых агрономических видов работ — обработки, подкормки, обрезки и пересадки (плюс «Другое» для пользовательских задач и прочих записей). «Полив» и «Осмотр» пока не участвуют в целевой классификации и правилах, поэтому их следует убрать из доменной модели, API-контракта, моков и UI, чтобы не поддерживать лишние типы работ и связанные с ними ветки рекомендаций.

## What Changes

- **BREAKING** Удалить значения `watering` и `inspection` из `careWorkTypes` / `CareWorkType` в доменном контракте и в OpenAPI-схеме (`docs/openapi.yaml`).
- **BREAKING** Удалить причину погодного окна `dryInspection` из `TaskWeatherWindow['reason']`, прогноза задач (`task-forecast.ts`), локализации и `docs/openapi.yaml`.
- Удалить строки локализации «Полив», «Осмотр» и описание окна осмотра `dryInspection` из `app/i18n/locales/ru.json`.
- Обновить мок-данные (`app/data/mock/care-records.json`, `app/data/mock/monthly-tasks.ts`, `app/data/mock/task-instructions.ts`), заменив записи и системные задачи типа `inspection` на оставшиеся допустимые виды работ, чтобы сохранить покрытие сценариев плана, инструкций, истории и погодных групп.
- Актуализировать unit- и E2E-тесты, использовавшие `watering` или `inspection` в фикстурах и проверках.

## Capabilities

### New Capabilities

_(нет новых capabilities)_

### Modified Capabilities

- `garden-data-access`: сужение допустимого набора `CareWorkType` (исключение `watering` и `inspection`), удаление причины `dryInspection` из оценки погодных окон и обновление мок-данных.
- `care-history`: исключение «Полива» и «Осмотра» из списка доступных видов работ в формах ручной записи и редактирования истории ухода.
- `task-management`: исключение задач типа «Осмотр» и «Полив» и погодной рекомендации `dryInspection` из месячного плана и карточки задачи.

## Impact

- Доменная модель и моки: `app/domain/garden.ts`, `app/data/mock/task-forecast.ts`, `app/data/mock/monthly-tasks.ts`, `app/data/mock/task-instructions.ts`, `app/data/mock/care-records.json`, `app/data/mock-garden-repository.ts`.
- UI и локализация: `app/i18n/locales/ru.json` (`CareRecordDialog.vue` и `TaskDetails.vue` используют `careWorkTypes` и ключи локализации автоматически).
- API-контракт: `docs/openapi.yaml` (`CareWorkType`, `TaskWeatherWindowReason`).
- Тесты: unit-тесты (`care-history-repository`, `CareHistory`, `MonthlyTasks`, `weather-recommendations`, `task-completion-repository`, `MockGardenRepository`, `care-intervals`, `monthly-task-repository`) и E2E-тесты (`care-history`, `monthly-tasks`, `task-details-completion`).
