# Tasks

## 1. Доменный контракт, OpenAPI и локализация

- [x] 1.1 Удалить `watering` и `inspection` из `careWorkTypes` (`CareWorkType`) и `dryInspection` из `TaskWeatherWindow['reason']` в `app/domain/garden.ts`, синхронизировать `CareWorkType` и `TaskWeatherWindowReason` в `docs/openapi.yaml`, а также удалить ключи `watering`, `inspection` и `dryInspection` из `app/i18n/locales/ru.json`. Проверка: `npm run typecheck` указывает только на оставшиеся ссылки в моках и тестах, а поиск `watering|inspection|dryInspection` в `app/domain/`, `app/i18n/` и `docs/openapi.yaml` не даёт совпадений.

## 2. Мок-репозиторий, прогноз и мок-фикстуры

- [x] 2.1 Убрать ветку `dryInspection` / `inspection` из `app/data/mock/task-forecast.ts`, заменить мок-запись `dacha-inspection-2026-05-10` в `app/data/mock/care-records.json` на `dacha-pruning-2026-05-10` (`type: 'pruning'`) и обновить системные задачи и инструкции в `app/data/mock/monthly-tasks.ts` и `app/data/mock/task-instructions.ts` (`system-prune-apples` на «Даче», удаление `system-inspect-roses`, `system-feed-beds` на «Доме»). Проверка: unit-тесты `test/unit/weather-recommendations.spec.ts`, `test/unit/care-intervals.spec.ts`, `test/unit/care-history-repository.spec.ts`, `test/unit/monthly-task-repository.spec.ts`, `test/unit/task-completion-repository.spec.ts` и `test/unit/MockGardenRepository.spec.ts` обновлены (включая проверку отклонения `watering` и `inspection` при записи в историю) и проходят.

## 3. UI-тесты и E2E-сценарии

- [x] 3.1 Обновить компонентные тесты `test/unit/CareHistory.spec.ts` и `test/unit/MonthlyTasks.spec.ts` на оставшиеся виды работ и новые мок-задачи, добавив проверку отсутствия «Полива» и «Осмотра» в выпадающем списке формы истории ухода. Проверка: `npx vitest run test/unit/CareHistory.spec.ts test/unit/MonthlyTasks.spec.ts` проходит.
- [x] 3.2 Обновить E2E-тесты `test/e2e/care-history.spec.ts`, `test/e2e/monthly-tasks.spec.ts` и `test/e2e/task-details-completion.spec.ts` на допустимые виды работ и новые мок-задачи. Проверка: `npm run test:e2e` проходит для обновлённых сценариев.

## 4. Финальная проверка

- [x] 4.1 Убедиться, что в `app/`, `test/` и `docs/openapi.yaml` не осталось непредусмотренных ссылок на `watering`, `inspection` и `dryInspection`, и выполнить все обязательные quality gates (`npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`). Проверка: все команды завершаются с кодом 0 без предупреждений.
