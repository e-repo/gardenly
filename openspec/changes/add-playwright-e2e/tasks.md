# Tasks

## 1. Подключение Playwright

- [x] 1.1 Установить `@playwright/test` как dev-зависимость через npm, зафиксировать изменения в `package.json` и `package-lock.json`; проверить установку командой `npm ls @playwright/test`.
- [x] 1.2 Добавить скрипт `test:e2e` для запуска `playwright test` и исключить `test-results/` и `playwright-report/` из git; проверить наличие скрипта через `npm run` и игнорирование каталогов через `git check-ignore`.

## 2. Конфигурация и smoke-сценарий

- [x] 2.1 Создать `playwright.config.ts` с каталогом `test/e2e/`, установленным Chrome в headless-режиме, base URL `http://127.0.0.1:3100`, viewport 390×844 px, mobile/touch-режимом, screenshots и traces при ошибках; настроить автоматически управляемый dev-сервер на порту 3100 без повторного использования неизвестного сервера.
- [x] 2.2 Добавить smoke-тест `test/e2e/garden.spec.ts`, который открывает `/garden` и проверяет заголовок «Мой сад» и пункты нижней навигации через доступные роли и видимый текст; успешно выполнить `npm run test:e2e`, убедиться, что тест прошёл в Chrome, а созданный dev-сервер остановился после прогона.

## 3. Итоговые проверки

- [x] 3.1 Выполнить из корня проекта `npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` и `npm run build`; все команды должны завершиться успешно без warnings линтера, отклонений форматирования и замечаний audit, а существующие unit-тесты должны остаться отделены от E2E.
