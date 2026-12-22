# Tasks

## 1. Доменный контракт, репозиторий и OpenAPI

- [ ] 1.1 Удалить `NewTaskInput`, `ManualCareInput`, `createTask`, `createCareRecord`, `updateCareRecord`, `Task.source`, `CareRecord.source` и `CareRecord.taskSource` из `app/domain/garden.ts`, `app/data/mock-garden-repository.ts`, `app/data/mock/monthly-tasks.ts`, `app/data/mock/care-records.json` (удалить ручную запись `dacha-manual-treatment-2026-04-05`) и синхронно обновить `docs/openapi.yaml`. Проверка: `npx vitest run test/unit/monthly-task-repository.spec.ts test/unit/care-history-repository.spec.ts test/unit/task-completion-repository.spec.ts test/unit/MockGardenRepository.spec.ts test/unit/care-intervals.spec.ts` после актуализации тестов проходит.

## 2. Удаление пользовательских задач и тега «Моя задача» в модуле задач

- [ ] 2.1 Удалить `app/modules/tasks/components/TaskCreateDialog.vue` и `app/shared/components/UserTaskTag.vue`, убрать кнопку добавления задачи, `showCreatedTask`, `reveal` и отображение `UserTaskTag` из `MonthlyPlan.vue`, `use-monthly-plan.ts`, `TaskDetails.vue`, `TaskTreatmentDialog.vue`, `TaskCompletionNotice.vue` и `task-completion-store.ts`, а также очистить неиспользуемые ключи задач в `app/i18n/locales/ru.json` (сохранив ключи, используемые в `TaskTreatmentDialog.vue`). Проверка: `npx vitest run test/unit/MonthlyTasks.spec.ts` после актуализации тестов проходит, в плане и карточках нет кнопки добавления/редактирования и тега «Моя задача».

## 3. Перевод истории ухода в режим только чтения

- [ ] 3.1 Удалить `app/modules/care-history/components/CareRecordDialog.vue`, убрать кнопку «Записать работу», обработчик `saved` и кнопку редактирования из `CareHistoryCard.vue` и `CareTimeline.vue`, обновить `pages.history.empty` и удалить неиспользуемые ключи форм ручной записи в `app/i18n/locales/ru.json`. Проверка: `npx vitest run test/unit/CareHistory.spec.ts` после актуализации тестов проходит, в истории нет кнопок добавления/редактирования и тега «Моя задача», а фильтры по посадке, периоду и подгрузка страниц работают.

## 4. E2E-сценарии и обязательные проверки

- [ ] 4.1 Обновить E2E-тесты `test/e2e/monthly-tasks.spec.ts`, `test/e2e/care-history.spec.ts`, `test/e2e/care-interval-rules.spec.ts` и `test/e2e/task-details-completion.spec.ts` под отсутствие пользовательских задач, ручных записей и тега «Моя задача». Проверка: `npm run test:e2e` проходит для всех обновлённых сценариев.
- [ ] 4.2 Убедиться в отсутствии ссылок на `TaskCreateDialog`, `CareRecordDialog`, `UserTaskTag`, `createTask`, `createCareRecord`, `updateCareRecord` и «Моя задача» в `app/`, `test/` и `docs/openapi.yaml`, и выполнить все обязательные quality gates (`npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`). Проверка: все команды завершаются с кодом 0 без предупреждений.
