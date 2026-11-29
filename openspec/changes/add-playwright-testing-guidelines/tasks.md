# Tasks

## 1. Правила браузерного тестирования

- [x] 1.1 Добавить в `openspec/constitution.md` раздел о Playwright с границами E2E- и Vitest-тестов, расположением `test/e2e/`, командой `npm run test:e2e`, локаторами по доступным ролям и видимому тексту и сохранением E2E вне обязательных quality gates; обновить нумерацию последующих разделов и ссылки на них, затем проверить результат через `git diff --check` и просмотр diff конституции без фиксации версии Playwright.

## 2. Итоговые проверки

- [x] 2.1 Выполнить из корня проекта `npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` и `npm run build`; все команды должны завершиться успешно без warnings линтера, отклонений форматирования и замечаний audit.
