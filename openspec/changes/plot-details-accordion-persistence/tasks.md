# Tasks

## 1. Хранилище состояния раскрытой категории

- [ ] 1.1 Создать Pinia-хранилище `app/modules/plots/plot-details/opened-category-store.ts` (`usePlotCategoriesAccordionStore`) с персистентностью в `localStorage` под ключом `gardenly.plotDetails.openedCategories` (`Record<string, CultureCategory>`), методами `getOpenedCategory`, `setOpenedCategory` (удаление ключа при `null`), `clearPlot`, валидацией значений по `cultureCategoryOrder`, LRU-ограничением на 200 участков и безопасной обработкой недоступного/повреждённого `localStorage`. Проверка: `npm run test -- test/unit/plot-categories-accordion-store.spec.ts` после добавления тестов в задаче 1.2.
- [ ] 1.2 Добавить unit-тесты в `test/unit/plot-categories-accordion-store.spec.ts` (чтение/запись по `plotId`, независимое хранение для разных участков, удаление ключа при `null` и `clearPlot`, игнорирование битого JSON и невалидных категорий, LRU-вытеснение при > 200 участках, устойчивость при ошибках `localStorage`). Проверка: `npm run test -- test/unit/plot-categories-accordion-store.spec.ts` проходит.

## 2. Интеграция с экраном участка и удалением участка

- [ ] 2.1 Перевести `app/modules/plots/plot-details/components/PlotDetailsContent.vue` на `usePlotCategoriesAccordionStore`: вычислять активную категорию для `store.plot.id` с учётом доступных `orderedSummaries`, автоматически загружать посадки восстановленной категории без `scrollIntoView`, вызывать `scrollIntoView` только при явном клике пользователя и очищать устаревшую запись, если сохранённая категория отсутствует на участке. Проверка: `npm run test -- test/unit/PlotDetails.spec.ts` после добавления тестов в задаче 2.3.
- [ ] 2.2 Очищать запись в `usePlotCategoriesAccordionStore().clearPlot(id)` после успешного удаления участка в `app/modules/plots/garden/store.ts`. Проверка: `npm run test -- test/unit/plots-store.spec.ts` проходит.
- [ ] 2.3 Обновить `test/unit/PlotDetails.spec.ts` (очистка `localStorage` в `beforeEach`) и добавить unit-тесты на восстановление раскрытой категории с автозагрузкой её посадок без прокрутки, сохранение свёрнутого состояния, независимое состояние для разных участков и безопасный откат при недоступной категории; дополнить `test/unit/plots-store.spec.ts` проверкой очистки при удалении участка. Проверка: `npm run test -- test/unit/PlotDetails.spec.ts test/unit/plots-store.spec.ts` проходит.

## 3. Браузерная проверка и обязательные quality gates

- [ ] 3.1 Добавить браузерный сценарий в `test/e2e/garden.spec.ts`: раскрытие категории на `/plots/dacha`, уход в «Мой сад» и возврат (а также перезагрузка страницы `page.reload()`) с восстановлением раскрытой категории и загрузкой её посадок, сохранение свёрнутого состояния и независимое состояние для двух участков. Проверка: `npm run test:e2e -- test/e2e/garden.spec.ts` проходит.
- [ ] 3.2 Выполнить все обязательные quality gates из `openspec/constitution.md` (`npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`) и оформить локальный коммит согласно разделу 12 конституции. Проверка: все перечисленные команды завершаются без ошибок и предупреждений.
