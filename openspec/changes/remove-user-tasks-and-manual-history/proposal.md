# Proposal

## Why

План ухода и расчёт взаимного влияния работ (интервалы, совместимость действующих веществ, фенофазы и погодные окна) будут управляться единой матрицей правил на стороне backend. Пользовательские задачи и ручные записи в истории ухода с произвольным вводом создают неструктурированный шум и риск ошибок в расчётах, поэтому на текущем этапе их вместе с тегом «Моя задача» и редактированием записей необходимо полностью убрать.

## What Changes

- **BREAKING** Удалить создание пользовательских задач: убрать `TaskCreateDialog.vue`, кнопку добавления задачи в `MonthlyPlan.vue`, метод `createTask` и тип `NewTaskInput` из `GardenRepository`, `MockGardenRepository` и `docs/openapi.yaml`, а также убрать значение `'user'` из источника задач.
- **BREAKING** Удалить ручное создание и редактирование записей в «Истории ухода»: убрать `CareRecordDialog.vue`, кнопку «Записать работу» в `CareHistoryCard.vue`, кнопку редактирования в `CareTimeline.vue`, методы `createCareRecord` и `updateCareRecord` и тип `ManualCareInput` из `GardenRepository`, `MockGardenRepository` и `docs/openapi.yaml`, а также удалить ручную мок-запись из `app/data/mock/care-records.json`.
- **BREAKING** Удалить компонент `UserTaskTag.vue` и тег «Моя задача» полностью по всему приложению (из месячного плана, карточки задачи, диалога обработки, уведомления о завершении, истории ухода и словаря `app/i18n/locales/ru.json`).
- Обновить пустые состояния плана и истории ухода, ключи локализации и уведомления об ошибках (убрать неиспользуемые ключи `createTask`, `saveCareRecord` и формы).
- Актуализировать unit- и E2E-тесты, переведя сценарии проверки интервалов с ручного создания записей на завершение системных задач и фикстуры `CareRecord`.

## Capabilities

### New Capabilities

_(нет новых capabilities)_

### Modified Capabilities

- `task-management`: удаление создания пользовательских задач и тега «Моя задача», упрощение пустого состояния плана и форм выбора даты до формы завершения обработки.
- `care-history`: перевод истории ухода в режим только чтения (только завершённые плановые задачи), удаление ручного создания, редактирования и тега «Моя задача».
- `garden-data-access`: удаление методов `createTask`, `createCareRecord`, `updateCareRecord` и связанных схем из контракта репозитория и `docs/openapi.yaml`.
- `care-intervals`: уточнение сценариев расчёта интервала без опоры на ручное внесение записей пользователем.

## Impact

- Домен и данные: `app/domain/garden.ts`, `app/data/mock-garden-repository.ts`, `app/data/mock/care-records.json`, `docs/openapi.yaml`.
- Компоненты и stores: удаление `app/shared/components/UserTaskTag.vue`, `app/modules/tasks/components/TaskCreateDialog.vue`, `app/modules/care-history/components/CareRecordDialog.vue`; обновление `MonthlyPlan.vue`, `use-monthly-plan.ts`, `TaskDetails.vue`, `TaskTreatmentDialog.vue`, `TaskCompletionNotice.vue`, `task-completion-store.ts`, `CareHistoryCard.vue`, `CareTimeline.vue`, `app/i18n/locales/ru.json`.
- Тесты: unit-тесты (`MonthlyTasks`, `monthly-task-repository`, `task-completion-repository`, `CareHistory`, `care-history-repository`, `MockGardenRepository`, `care-intervals`) и E2E-тесты (`monthly-tasks`, `care-history`, `care-interval-rules`, `task-details-completion`).
