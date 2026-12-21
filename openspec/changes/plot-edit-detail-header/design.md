# Design

## Context

Мотивация и объём изменения описаны в [proposal.md](proposal.md), наблюдаемое поведение — в [plot-management/spec.md](specs/plot-management/spec.md).

Сейчас страница [edit.vue](../../../app/pages/plots/%5BplotId%5D/edit.vue) выводит заголовок `<h1 class="text-h5 pb-5">` и компонент [PlotEditForm.vue](../../../app/modules/plots/plot-edit/components/PlotEditForm.vue) без общей двухуровневой шапки [DetailHeader.vue](../../../app/shared/components/DetailHeader.vue). Остальные детальные экраны ([PlotDetailsContent.vue](../../../app/modules/plots/plot-details/components/PlotDetailsContent.vue) и [TaskDetails.vue](../../../app/modules/tasks/components/TaskDetails.vue)) рендерят `DetailHeader` внутри компонента модуля с закреплённой сверху `v-app-bar` и кнопкой `mdi-arrow-left` в слоте `#leading`.

## Goals / Non-Goals

**Goals:**

- Перевести экран `/plots/:plotId/edit` на общий компонент `DetailHeader` с кнопкой возврата слева (`mdi-arrow-left`, `44 × 44 px`).
- Сохранить доступный возврат во всех состояниях страницы (загрузка, ошибка чтения, не найдено, редактирование) без дублирования ссылок возврата.
- Блокировать стрелку возврата на время сохранения или удаления участка.

**Non-Goals:**

- Удаление кнопки «Отмена» из формы или перенос редактирования участка в боковую шторку.
- Изменение других экранов (`/plots/new`, `/plots/:plotId/plants/new`) или самого `DetailHeader.vue`.
- Изменение логики валидации, сохранения/удаления участка, stores, репозиториев и `docs/openapi.yaml`.

## Decisions

### 1. Размещение `DetailHeader` внутри `PlotEditForm.vue`

**Решение:** Убрать `<h1 class="text-h5 pb-5">` из `app/pages/plots/[plotId]/edit.vue` (оставив только композицию `<PlotEditForm :plot-id="plotId" />`) и разместить `<DetailHeader :title="$t('pages.editPlot.title')">` в корне шаблона `PlotEditForm.vue` со слотом `#leading`:

```vue
<v-btn
  icon="mdi-arrow-left"
  :to="backTo"
  :active="false"
  variant="text"
  color="blue-grey-darken-2"
  :min-width="44"
  :min-height="44"
  :disabled="isMutating"
  :aria-label="backLabel"
/>
```

Где `detailsRoute` вычисляется с `encodeURIComponent(plotId)`:

- при состоянии «участок не найден» (`!isLoading && !hasLoadError && !plot`): `backTo = '/garden'`, `backLabel = t('pages.editPlot.backToGarden')`;
- в остальных состояниях (загрузка, ошибка чтения, готовая форма): `backTo = detailsRoute`, `backLabel = t('pages.editPlot.backToPlot')`.

**Почему так:**

- Совпадает с архитектурой `TaskDetails.vue` и `PlotDetailsContent.vue`: `pages/` остаётся тонкой обёрткой маршрута (§2 конституции), а состояние `isMutating` и выбор целевого маршрута возврата (`/plots/:plotId` vs `/garden`) инкапсулированы внутри `PlotEditForm.vue` без проброса состояния наверх.
- Использование `:to` со стандартной ссылкой Vuetify (`<a>`) и `:active="false"` совпадает с `TaskDetails.vue` и сохраняет семантику навигационной ссылки (`a[href="..."]`) для доступности и существующих тестов.

**Альтернатива:** Разместить `DetailHeader` в `app/pages/plots/[plotId]/edit.vue`. Отклонено: странице пришлось бы знать о состоянии `isMutating` и «участок не найден» внутри `PlotEditForm.vue`, что нарушает разделение ответственности.

### 2. Устранение дублирования кнопок возврата в состояниях ошибки и «не найдено»

**Решение:** В состояниях `hasLoadError` и `!plot` убрать дублирующие нижние кнопки `<v-btn prepend-icon="mdi-arrow-left">` («К участку» и «К списку участков»), так как та же навигационная ссылка с тем же доступным именем (`pages.editPlot.backToPlot` / `pages.editPlot.backToGarden`) уже всегда видна в закреплённой шапке `DetailHeader`.

**Почему так:**

- Исключает два одинаковых элемента возврата на одном маленьком экране (как в `TaskDetails.vue`, где возврат один — в `DetailHeader`).
- Сохраняет уникальность локаторов по роли и доступному имени (`a[href="/garden"]`, `a[href="/plots/dacha"]`, `getByRole('link', { name: 'К списку участков', exact: true })`).

**Альтернатива:** Оставить обе кнопки (в шапке и под сообщением). Отклонено: визуально дублирует действие возврата и создаёт две одинаковые ссылки с одним `aria-label` на странице.

## Risks / Trade-offs

- **[Уровень и класс заголовка `h1`]** → `DetailHeader` использует `<h1 class="text-h6">` вместо `<h1 class="text-h5 pb-5">`, что соответствует конституции (§8) для экранов деталей с двухуровневой шапкой.
- **[Отсутствие `subtitle` в `DetailHeader`]** → На экране редактирования название и локация участка являются редактируемыми полями сразу под шапкой, поэтому подпись не дублируется (`DetailHeader` поддерживает необязательный `subtitle`).
