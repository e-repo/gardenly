# Tasks

## 1. Предметная модель и mock-набор

- [x] 1.1 Добавить `Plot`, `CareWorkType` и `CareRecord`, включить `transplanting`, сделать `Plant.plotId` обязательным и подготовить mock-файлы участков, посадок, погоды и истории из `design.md`. Обновить существующие ожидания тестов с учётом `plotId`. Проверка: `npm run typecheck` и существующие unit-тесты проходят, все посадки относятся к даче, дом остаётся без посадок, а mock-обработка содержит фактические время, препарат и дозировку.

## 2. Read-only контракт участков

- [x] 2.1 Реализовать `getPlots()`, `getPlantsByPlot()`, `getCurrentWeather()` и `getCareRecords()` в `MockGardenRepository`. Добавить unit-тесты состава участков, фильтрации и пустого участка, погоды и неизвестного id, порядка и содержимого истории, ручной записи и независимости snapshots. Проверка: новые и существующие тесты проходят, typecheck успешен, UI не импортирует `data/` напрямую.
- [x] 2.2 Удалить legacy-контракт: методы `getPlants()`, `getTodayTasks()`, `getTasksByPlant()`, `getTodayWeather()` и `getSettings()`, типы `Task` и `Settings`, файлы `mock/tasks.json` и `mock/settings.json` и связанные тесты и вспомогательный код. `getPlant()` и `getCultures()` сохраняются; `CareRecord.taskId` остаётся необязательной строкой. Проверка: поиск не находит обращений к удалённым символам и файлам, оставшиеся тесты и `npm run typecheck` проходят.

## 3. Интеграционная проверка

- [x] 3.1 Выполнить `npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` и `npm run build`; открыть `/` и `/garden` в Chrome на ширине 390 px. Проверка: все семь команд проходят, текущие экраны сохраняют поведение без горизонтальной прокрутки и ошибок консоли, а новые данные доступны только через `GardenRepository`.
