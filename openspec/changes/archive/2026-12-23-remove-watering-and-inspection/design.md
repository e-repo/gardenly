# Design

## Context

Мотивация и объём изменения описаны в `proposal.md`. Сейчас `watering` и `inspection` заданы в `careWorkTypes` ([app/domain/garden.ts](../../../app/domain/garden.ts)), продублированы в `docs/openapi.yaml`, локализованы в `app/i18n/locales/ru.json` и используются в нескольких мок-фикстурах:

- `app/data/mock/care-records.json`: запись `dacha-inspection-2026-05-10` (`type: 'inspection'`);
- `app/data/mock/monthly-tasks.ts` и `app/data/mock/task-instructions.ts`: системные задачи `system-inspect-apples`, `system-inspect-roses` (участок «Дача») и `system-inspect-beds` (участок «Дом»);
- `app/data/mock/task-forecast.ts`: ветка `dryInspection` для `inspection`.

UI-компоненты (`CareRecordDialog.vue`, `TaskDetails.vue`) берут допустимые виды работ из `careWorkTypes` и строки из i18n, поэтому не требуют специальной переработки.

## Goals / Non-Goals

**Goals:**

- Полностью убрать `watering`, `inspection` и `dryInspection` из доменных типов, OpenAPI-контракта, мок-данных, логики прогноза, локализации и тестов.
- Сохранить все проверяемые пользовательские сценарии (задача с инструкцией и привязкой к посадке, обычное завершение задачи без формы обработки, задача на участке «Дом», непустая история ухода разных типов, все три погодные группы на «Даче»).

**Non-Goals:**

- Внедрение многоуровневой классификации работ (подвиды, фазы роста, подбор препаратов) — это будет проектироваться отдельными изменениями после проработки backend-модели.
- Изменение погодных правил для подкормки, обрезки или пересадки — в этом change `feeding`, `pruning` и `transplanting` остаются в группе `any-weather`, погодными в моке остаются обработки (`treatment`).

## Decisions

1. **Сохранить `other` («Другое») в `careWorkTypes`.**
   Пользовательские задачи создаются через `createTask` с `type: 'other'`, а ручная запись позволяет фиксировать произвольные работы. Альтернатива — удалить `other` вместе с `watering` и `inspection` — сломала бы пользовательские задачи, поэтому `other` остаётся.

2. **Удалить `dryInspection` из `TaskWeatherWindow['reason']` и `task-forecast.ts`.**
   Причина `dryInspection` использовалась исключительно для `type === 'inspection'`. После удаления `inspection` мёртвую ветку нужно убрать из типа, мок-расчёта, локализации и `docs/openapi.yaml`. Погодозависимыми в текущем моке остаются задачи `treatment` (`initialTreatment` и `repeatTreatment`).

3. **Заменить мок-фикстуры `inspection` на валидные работы вместо полного удаления сценариев.**
   - В `app/data/mock/care-records.json`: заменить `dacha-inspection-2026-05-10` на `dacha-pruning-2026-05-10` (`type: 'pruning'`, посадка `cherry-molodezhnaya`), чтобы в истории «Дачи» сохранялась не-обработка с точным временем `performedAt` на `2026-05-10` (важно для тестов сортировки и истории).
   - В `app/data/mock/monthly-tasks.ts` и `task-instructions.ts`:
     - на «Даче» заменить `system-inspect-apples` на `system-prune-apples` («Обрезать сухие ветви яблони», `type: 'pruning'`, `plantId: 'apple-antonovka'`, день `05`) с инструкцией по обрезке, а `system-inspect-roses` убрать (остаётся `system-first-treatment` в `weather-open`, `system-treat-apples` с интервальным правилом, `system-prune-apples`, `system-prune-currants` и демо-задачи в `any-weather`);
     - на «Доме» заменить `system-inspect-beds` на `system-feed-beds` («Подкормить грядки для будущих посадок», `type: 'feeding'`, день `08`) с инструкцией, чтобы на участке «Дом» сохранялась системная задача с инструкцией и обычным диалогом завершения.
   - Альтернатива — просто удалить задачи `inspection` без замены — оставила бы участок «Дом» с пустым планом и убрала бы системную не-обработку с привязанной посадкой и инструкцией на «Даче».

## Risks / Trade-offs

- [На участке «Дача» в `weather-open` останется 1 задача вместо 3 (`system-first-treatment`)] → Для сценариев погодных рекомендаций и переключения между группами (`weather-open` / `weather-waiting` / `any-weather`) этого достаточно; счётчики в unit- и E2E-тестах обновляются явно.
- [Исторические мок-идентификаторы `system-inspect-*` и `dacha-inspection-*` упоминаются во многих тестах] → Все затронутые unit- и E2E-тесты обновляются на новые фикстуры и проверяются полным прогоном Vitest и Playwright.
