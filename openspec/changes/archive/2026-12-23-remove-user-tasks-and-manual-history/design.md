# Design

## Context

Мотивация и объём изменения описаны в `proposal.md`. Сейчас пользовательские задачи и ручные записи истории ухода связаны между собой общими элементами:

- компонент `UserTaskTag.vue` («Моя задача») используется одновременно в `MonthlyPlan.vue`, `TaskDetails.vue`, `TaskTreatmentDialog.vue`, `TaskCompletionNotice.vue` и `CareTimeline.vue`;
- `Task.source` различает `'system' | 'user'`, а `CareRecord` содержит `source?: 'manual' | 'task'` и `taskSource?: Task['source']`;
- `GardenRepository` и `docs/openapi.yaml` содержат `createTask`, `createCareRecord` и `updateCareRecord`;
- часть тестов (включая `care-interval-rules.spec.ts` и `MonthlyTasks.spec.ts`) использует `createTask` или `createCareRecord` для подготовки сценариев.

Объединение удаления пользовательских задач, ручных записей истории и тега «Моя задача» в один change позволяет убрать эти механизмы чисто и без промежуточных состояний.

## Goals / Non-Goals

**Goals:**

- Полностью удалить UI, методы репозитория, типы, локализацию и OpenAPI-описания для создания пользовательских задач, ручного создания/редактирования записей истории ухода и тега «Моя задача».
- Перевести «Историю ухода» в чистый режим просмотра (с сохранением фильтров по посадке и периоду, боковой шторки и бесконечной прокрутки).
- Сохранить и перевести на актуальные механизмы все тесты пагинации плана, завершения задач и расчёта интервалов.

**Non-Goals:**

- Изменение оставшихся видов работ (`watering`/`inspection` удаляются отдельным change `remove-watering-and-inspection`).
- Добавление новых форм для 3-уровневой классификации, выбора действующего вещества или онбординга прошлых работ — это предмет отдельных будущих изменений.

## Decisions

1. **Упростить типы `Task` и `CareRecord` без ручных/пользовательских источников.**
   - Удалить `NewTaskInput`, `ManualCareInput`, методы `createTask`, `createCareRecord`, `updateCareRecord` из `GardenRepository`, `MockGardenRepository` и `docs/openapi.yaml`.
   - Удалить `source` из `Task` (все задачи системные) и `source` / `taskSource` из `CareRecord` и `CompletionNotice` (все записи создаются из задач), синхронно обновив `docs/openapi.yaml`.
   - Оставить `performedAt?: string` опциональным в `CareRecord` и сохранить в `care-intervals.ts` консервативный fallback от `00:00` следующего дня на случай старых/неполных записей от бэка.

2. **Удалить неиспользуемый код в `use-monthly-plan.ts`, компонентах и словаре `ru.json`.**
   - Удалить файлы `app/shared/components/UserTaskTag.vue`, `app/modules/tasks/components/TaskCreateDialog.vue` и `app/modules/care-history/components/CareRecordDialog.vue`.
   - Убрать параметр `reveal` и `showCreatedTask` в `use-monthly-plan.ts` / `MonthlyPlan.vue`, которые использовались только для прокрутки к только что созданной пользовательской задаче.
   - Очистить неиспользуемые ключи i18n (`pages.tasks.userTag`, `pages.tasks.form.add` / `title` / `titleRequired`, `notifications.errors.createTask`, `notifications.errors.saveCareRecord`, `pages.history.add` / `editing` / `edit` / `type` / `futureDate` и др.), оставив `pages.tasks.form.date`, `dateInvalid`, `cancel`, `save`, которые используются в `TaskTreatmentDialog.vue`!
   - В `pages.history.empty` заменить текст с предложением внести работу на нейтральное пустое состояние («Выполненных работ на этом участке пока нет.»).

3. **Как сохранить покрытие unit- и E2E-тестов без `createTask` и `createCareRecord`.**
   - В unit-тестах репозитория (`monthly-task-repository.spec.ts`, `care-history-repository.spec.ts`, `task-completion-repository.spec.ts`) и `MonthlyTasks.spec.ts`: сценарии, которые раньше создавали тестовые задачи через `createTask`, переводятся на системные задачи (или на параметр начальных задач/записей конструктора `MockGardenRepository`, если нужен специфичный порядок/кол-во).
   - В `test/e2e/care-interval-rules.spec.ts`: проверить оба ключевых пользовательских сценария интервала без ручного внесения записи — (а) ожидание интервала с `earliestAllowedAt` и ближайшим окном из мок-истории (на `2026-04-30T21:00:00Z`), (б) разрешение обработки после истечения интервала (`2026-05-05T06:00:00Z`) и её завершение через форму обработки с переносом в историю ухода.

## Risks / Trade-offs

- [Повторное использование `pages.tasks.form.*` в `TaskTreatmentDialog.vue`] → Перед удалением ключей в `ru.json` проверить все ссылки на `pages.tasks.form.` и удалить только реально неиспользуемые ключи.
- [Пересечение с change `remove-watering-and-inspection` в `garden.ts`, `ru.json`, `openapi.yaml` и тестах] → Применять changes последовательно (сначала `remove-watering-and-inspection`, затем `remove-user-tasks-and-manual-history`), чтобы избежать конфликтов.
