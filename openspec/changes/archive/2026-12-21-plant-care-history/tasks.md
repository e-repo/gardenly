# Tasks

## 1. Кнопка истории ухода в строке посадки

- [x] 1.1 Добавить локализованную доступную подпись для кнопки истории посадки в `app/i18n/locales/ru.json` (`pages.plotDetails.plantHistory`) и разместить иконку `mdi-history` (`44×44 px`, `aria-haspopup="dialog"`, ссылка на `/plots/:plotId/history?plantId=:plantId`) рядом с кнопкой редактирования в `app/modules/plots/plot-details/components/PlantListItem.vue`. Проверка: `npm run test -- test/unit/PlotDetails.spec.ts` после добавления тестов в задаче 1.2.
- [x] 1.2 Добавить unit-тесты в `test/unit/PlotDetails.spec.ts`, проверяющие наличие кнопки истории ухода рядом с редактированием у строки посадки, корректную ссылку `/plots/:plotId/history?plantId=:plantId`, доступную подпись с именем посадки и `aria-haspopup="dialog"`. Проверка: `npm run test -- test/unit/PlotDetails.spec.ts` проходит.

## 2. Предвыбор посадки в шторке истории и форме создания работы

- [x] 2.1 Прокинуть необязательный query-параметр `plantId` из `app/pages/plots/[plotId]/index.vue` в `app/modules/care-history/components/CareHistory.vue` и `app/modules/care-history/components/CareHistoryCard.vue`, чтобы шторка открывалась с предвыбранным фильтром этой посадки (от новых к старым за всё время), допускала смену или сброс фильтра и автоматически сбрасывалась на «Все работы», если `plantId` отсутствует среди посадок текущего участка. Проверка: `npm run test -- test/unit/CareHistory.spec.ts` после добавления тестов в задаче 2.3.
- [x] 2.2 Добавить необязательный проп `defaultPlantId` в `app/modules/care-history/components/CareRecordDialog.vue` и передавать активный фильтр `plantId` из `CareHistoryCard.vue` при открытии формы создания новой работы, не затрагивая режим редактирования существующих ручных записей. Проверка: `npm run test -- test/unit/CareHistory.spec.ts` после добавления тестов в задаче 2.3.
- [x] 2.3 Добавить unit-тесты в `test/unit/CareHistory.spec.ts` на открытие с предвыбранным `initialPlantId` (включая хронологический порядок, смену и сброс фильтра), откат к «Все работы» при неизвестной или чужой посадке и предзаполнение выбранной посадки в форме «Записать работу» с возможностью её изменить. Проверка: `npm run test -- test/unit/CareHistory.spec.ts` проходит.

## 3. Браузерная проверка и обязательные quality gates

- [x] 3.1 Добавить браузерные сценарии в `test/e2e/care-history.spec.ts`: открытие шторки с кнопки истории в строке посадки на узком экране (390 px без горизонтальной прокрутки), отображение работ этой посадки от новых к старым, предзаполнение посадки при создании новой работы, возврат к раскрытой категории, позиции прокрутки и фокусу при закрытии, а также прямую ссылку `/plots/:plotId/history?plantId=...` (валидную и с неизвестной посадкой). Проверка: `npm run test:e2e -- test/e2e/care-history.spec.ts` проходит.
- [x] 3.2 Выполнить все обязательные quality gates из `openspec/constitution.md` (`npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`) и оформить локальный коммит согласно разделу 12 конституции. Проверка: все перечисленные команды завершаются без ошибок и предупреждений.
