# Tasks

## 1. Стандартная шапка редактирования участка и unit-тесты

- [ ] 1.1 Убрать отдельный `<h1>` из `app/pages/plots/[plotId]/edit.vue` и добавить `DetailHeader` с кнопкой возврата слева (`mdi-arrow-left`, `44 × 44 px`, `:active="false"`, `:disabled="isMutating"`) в `app/modules/plots/plot-edit/components/PlotEditForm.vue`: возврат на `/plots/:plotId` («К участку») в состояниях загрузки, ошибки чтения и редактирования, возврат на `/garden` («К списку участков») при неизвестном участке, без дублирующих кнопок возврата в теле ошибки и пустого состояния. Проверка: `npm run test -- test/unit/PlotEditForm.spec.ts` после обновления тестов в задаче 1.2.
- [ ] 1.2 Обновить и дополнить unit-тесты в `test/unit/PlotEditForm.spec.ts`: наличие `DetailHeader` с `h1` «Редактирование участка» и ссылкой `mdi-arrow-left` (`44 × 44 px`), возврат на `/plots/:plotId` без сохранения изменений, возврат на `/garden` для неизвестного участка без дублирования ссылок, блокировка стрелки во время сохранения и удаления. Проверка: `npm run test -- test/unit/PlotEditForm.spec.ts` проходит.

## 2. Браузерная проверка и обязательные quality gates

- [ ] 2.1 Дополнить браузерные тесты в `test/e2e/edit-plot.spec.ts` (и при необходимости проверить `test/e2e/delete-plot.spec.ts`): закреплённая верхняя панель действий на ширине 390 px с фоном страницы и нижней границей `teal-lighten-3`, touch-область стрелки не меньше 44 × 44 px, возврат по стрелке на `/plots/:plotId` без сохранения черновика и возврат на `/garden` для неизвестного участка без горизонтальной прокрутки. Проверка: `npm run test:e2e -- test/e2e/edit-plot.spec.ts test/e2e/delete-plot.spec.ts` проходит.
- [ ] 2.2 Выполнить все обязательные quality gates из `openspec/constitution.md` (`npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test`, `npm run build`) и оформить локальный коммит согласно разделу 12 конституции. Проверка: все перечисленные команды завершаются без ошибок и предупреждений.
