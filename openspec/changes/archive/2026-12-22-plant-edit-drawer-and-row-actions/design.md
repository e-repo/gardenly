# Design

## Context

Мотивация и объём изменения описаны в [proposal.md](proposal.md), наблюдаемое поведение — в дельта-спецификациях [plant-management](specs/plant-management/spec.md), [plot-details](specs/plot-details/spec.md) и [application-shell](specs/application-shell/spec.md).

Сейчас экран участка `/plots/:plotId` ([index.vue](../../../app/pages/plots/%5BplotId%5D/index.vue)) открывает боковую шторку истории ухода `CareHistory` по необязательному сегменту `:panel(history)?`, сохраняя смонтированным `PlotDetails` вместе с раскрытой категорией и прокруткой. Редактирование посадки живёт на отдельной странице [edit.vue](../../../app/pages/plots/%5BplotId%5D/plants/%5BplantId%5D/edit.vue) с компонентом `PlantEditForm.vue` и полноэкранной шапкой `DetailHeader`, из-за чего переход в редактирование и возврат размонтируют экран участка и сбрасывают раскрытую категорию.

В строке посадки [PlantListItem.vue](../../../app/modules/plots/plot-details/components/PlantListItem.vue) обе icon-кнопки (`mdi-history` и `mdi-pencil-outline`) используют стандартный размер иконок Vuetify (`24 px`) и более тёмный цвет `blue-grey-darken-2`, визуально перетягивая внимание с названия и параметров посадки.

Согласно конституции проекта (§2), `app/modules/` не импортируют друг друга, переиспользуемые UI-компоненты размещаются в `app/shared/`, а композиция экрана и маршрутизация остаются в `app/pages/`.

## Goals / Non-Goals

**Goals:**

- Привести редактирование посадки к единому UX со шторкой истории ухода через общий каркас боковой шторки.
- Сохранить существующий маршрут `/plots/:plotId/plants/:plantId/edit`, прямые ссылки, раскрытую категорию, позицию прокрутки и возврат фокуса.
- Обновлять раскрытую категорию на экране участка сразу после сохранения или удаления посадки из шторки без сворачивания и полной перезагрузки.
- Привести кнопки действий в `PlantListItem.vue` к заданным визуальным параметрам (иконки 20 px, кнопки 44 × 44 px, цвет `blue-grey-lighten-1`, прозрачный фон, зазор 0 px, без рамок и теней, выравнивание по вертикальному центру у правого края).

**Non-Goals:**

- Перенос создания посадки (`/plots/:plotId/plants/new`) или редактирования участка (`/plots/:plotId/edit`) в боковую шторку.
- Изменение логики валидации, сохранения или удаления посадки, контрактов `GardenRepository`, `MockGardenRepository` и `docs/openapi.yaml`.
- Изменение оформления текста посадки, структуры списка категорий или добавление новых цветов/компонентов сверх палитры Vuetify.

## Decisions

### 1. Общий каркас боковой шторки `app/shared/components/DetailDrawer.vue`

**Решение:** Вынести общую оболочку правой боковой шторки из `CareHistory.vue` в `app/shared/components/DetailDrawer.vue` и использовать её как в `CareHistory.vue`, так и в новом `app/modules/plots/plant-edit/components/PlantEditDrawer.vue`.

Контракт `DetailDrawer.vue`:

- пропы: `open: boolean`, `title: string`, `closeLabel: string`, `persistent?: boolean`;
- событие: `close: []`;
- оформление и поведение: `v-navigation-drawer` (`location="right"`, `temporary`, `touchless`, `disable-route-watcher`, `retain-focus`, `color="background"`, ширина `Math.min(720, Math.round(width.value * 0.95))`), фиксированная шапка `#prepend` с `h2.text-h6` и `v-btn` `mdi-close`, граница `teal-lighten-3`, блокировка прокрутки страницы при `aria-modal="true"`, свайп вправо (`offsetX >= 60`), `Escape`, клик по затемнённому фону, захват и возврат `previousFocus` с `{ preventScroll: true }`;
- при `persistent === true` закрытие по крестику (кнопка `disabled`), свайпу, клику по фону и `Escape` игнорируется.

**Почему так:**

- Исключает дублирование ~100 строк нетривиальной логики доступности, фокуса, свайпа и размеров между `CareHistory` и `PlantEditDrawer`, гарантируя полную визуальную и поведенческую идентичность.
- Соблюдает архитектурные границы (§2): общий UI-каркас лежит в `app/shared/components/`, модули `care-history` и `plots` по-прежнему независимы.

**Альтернатива:** Скопировать разметку `v-navigation-drawer` из `CareHistory.vue` в `PlantEditDrawer.vue`. Отклонено: легко допустить расхождение в стилях, доступности или обработке фокуса.

### 2. Маршрутизация редактирования через параметр `:panel` в `app/pages/plots/[plotId]/index.vue`

**Решение:** В `app/pages/plots/[plotId]/index.vue` расширить `definePageMeta`:

- `path: '/plots/:plotId/:panel(history|plants/[^/]+/edit)?'`,
- `key: (route) => String(route.params.plotId)`,
- `scrollToTop: (to, from) => to.name !== from.name || to.params.plotId !== from.params.plotId`.

Отдельную страницу `app/pages/plots/[plotId]/plants/[plantId]/edit.vue` удалить. В `index.vue` вычислять `historyOpen` (`panel === 'history'`) и `editPlantId` (сегмент между `plants/` и `/edit` из `route.params.panel`), монтируя рядом в слоте `PlotDetails` компоненты `CareHistory` и `PlantEditDrawer`. Единая функция `closePanel()` выполняет `router.back()`, если `router.options.history.state.back === plotPath`, иначе `router.replace(plotPath)`.

**Почему так:**

- URL `/plots/:plotId/plants/:plantId/edit`, прямые ссылки и кнопка «Назад» браузера сохраняются без изменений, а другие маршруты (`/plots/:plotId/edit`, `/plots/:plotId/plants/new`) по-прежнему разрешаются своими страницами.
- `PlotDetails` и `PlotDetailsContent` не размонтируются при открытии и закрытии редактирования, поэтому раскрытая категория и прокрутка сохраняются автоматически, точно так же как при открытии истории ухода.
- При неизвестном `plotId` экран `PlotDetails` показывает `PlotNotFound` и не рендерит слот со шторками, что согласовано с поведением `/plots/missing/history`.

**Альтернативы:**

- Использовать `alias: '/plots/:plotId/plants/:plantId/edit'` на записи с `path: '/plots/:plotId/:panel(history)?'`. Отклонено: Vue Router выдаёт ошибку `[VUE_ROUTER_R0102]`, требуя одинаковый набор параметров в `path` и `alias`.
- Сделать вложенный layout-роут `app/pages/plots/[plotId].vue` с `<NuxtPage />`. Отклонено: он затронул бы полноэкранные маршруты `/plots/:plotId/edit` и `/plots/:plotId/plants/new`.

### 3. Адаптация `PlantEditForm.vue` для работы внутри `PlantEditDrawer.vue`

**Решение:**

- Убрать `DetailHeader`, кнопку «Отмена» в форме и прямую навигацию `router.push` из `PlantEditForm.vue` (закрытие без сохранения выполняется штатными способами самой шторки, единообразно с `CareHistory`; кнопка «Отмена» остаётся только в диалоге подтверждения удаления). Форма принимает `plotId: string` и `plantId: string`, отображает контекст «Участок · Культура» (`pages.editPlant.plotAndCulture`) в начале содержимого шторки при `state.status === 'ready'`, сохраняет все текущие поля, валидацию, кнопки «Сохранить изменения», «Удалить растение» и диалог подтверждения удаления.
- `PlantEditForm.vue` эмитит `close` после успешного сохранения или успешного удаления, а также передаёт состояние блокировки закрытия (`isMutating || showDeleteDialog`) в `PlantEditDrawer.vue` через событие `update:blocked`, чтобы `DetailDrawer` устанавливал `persistent` на время мутаций и открытого диалога подтверждения удаления.
- `PlantEditDrawer.vue` монтирует `PlantEditForm` с `:key="plantId"` внутри `v-if="open && plantId"` (аналогично `CareHistoryCard` внутри `CareHistory`), что гарантирует чистую инициализацию при переключении посадки и защиту от устаревших ответов.
- В `app/i18n/locales/ru.json` добавить ключ `pages.editPlant.close` («Закрыть редактирование посадки») для доступного имени кнопки закрытия в шапке шторки.

**Почему так:**

- Повторяет разделение ответственности `CareHistory` / `CareHistoryCard`: оболочка отвечает за шторку и фокус, внутренний компонент — за загрузку, форму и действия.
- Блокировка закрытия при `showDeleteDialog` предотвращает случайное закрытие шторки под открытым диалогом подтверждения удаления по `Escape` или клику.

**Альтернатива:** Оставить `DetailHeader` внутри шторки. Отклонено: визуально дублирует фиксированную шапку шторки с `mdi-close` и расходится со шторкой истории ухода.

### 4. Обновление раскрытой категории после сохранения или удаления посадки

**Решение:** В `PlotDetailsContent.vue` отслеживать изменения `store.categoryPlants[openedCategory]` и `store.categorySummaries`:

- если `openedCategory.value` задана, но исчезла из `store.categorySummaries` (удалена последняя посадка категории), сбрасывать `openedCategory.value = null`;
- если `openedCategory.value` по-прежнему есть в `store.categorySummaries`, но `store.categoryPlants[openedCategory.value]` сброшен (инвалидирован методами `store.updatePlant` / `store.deletePlant`), сбрасывать счётчик `autoLoadedPages[openedCategory.value] = 0` и запускать `store.loadCategory(openedCategory.value)` без сворачивания панели и без лишней автопрокрутки `scrollIntoView`.

**Почему так:**

- Ранее после редактирования/удаления `PlotDetailsContent` монтировался заново со свёрнутыми секциями, поэтому `invalidateCategory` работал сам собой. При сохранении смонтированного `PlotDetailsContent` под шторкой инвалидация без перезагрузки оставила бы раскрытую секцию в состоянии вечного спиннера.
- Перезагрузка инвалидированной категории гарантирует точный порядок сортировки (например, при изменении сорта) и консистентность с репозиторием без ручной пересортировки кэша.

**Альтернатива:** Точечно мутировать массив `plants` в `store.ts`. Отклонено: при изменении `variety` порядок сортировки (`culture.name`, `variety`, `id`) может измениться, и локальная мутация разошлась бы с порядком репозитория.

### 5. Компактное и приглушённое оформление кнопок в `PlantListItem.vue`

**Решение:** В слоте `#append` `PlantListItem.vue` сохранить контейнер `d-flex align-center` без зазоров (`0 px`) у правой границы строки и для обеих кнопок (`mdi-history` и `mdi-pencil-outline`) использовать:

- `v-btn` с `icon`, `variant="text"`, `color="blue-grey-lighten-1"`, `:width="44"`, `:height="44"`, `:min-width="44"`, `:min-height="44"`, `aria-haspopup="dialog"`, без рамок, теней, скруглений-утилит и постоянной заливки;
- внутри каждой кнопки `<v-icon :icon="..." :size="20" />` для точного визуального размера иконки 20 px при сохранении области нажатия 44 × 44 px и штатной реакции Vuetify на нажатие и фокус.
- Проверить отсутствие дополнительных отступов между кнопками и вертикальное центрирование внутри `v-list-item`.

**Почему так:**

- Задание явных `width="44"` и `height="44"` удерживает компактный горизонтальный размер (88 px на пару кнопок вместо 96 px при дефолтном 48 px) и строго соблюдает требование 44 × 44 px.
- Явный `<v-icon :size="20" />` уменьшает только иконку до 20 px, не сжимая touch-область кнопки.
- `blue-grey-lighten-1` (`#78909C`) входит в разрешённую палитру `blue-grey` конституции (§8) и используется для вторичных иконок действий, а не для основного текста.

## Risks / Trade-offs

- **[Возврат фокуса после удаления посадки]** → При закрытии шторки после удаления самой посадки прежняя кнопка редактирования в DOM уже отсутствует; `previousFocus?.isConnected` стоит проверять перед вызовом `focus()` (или вызов на отсоединённом узле безвреден, но проверка `isConnected` чище). При отмене или сохранении посадка остаётся в строке (после перезагрузки категории ссылка с тем же `href` снова в DOM; при перерисовке списка можно мягко переводить фокус на `previousFocus` если он в DOM, иначе не ломать фокус).
- **[Сброс прокрутки при перезагрузке раскрытой категории]** → При обновлении `categoryPlants` не вызывать `scrollIntoView`, чтобы сохранённая позиция прокрутки экрана участка оставалась на месте.
- **[Конфликт `Escape` с вложенным диалогом удаления]** → Передача `:persistent="isBlocked"` (`isMutating || showDeleteDialog`) в `DetailDrawer` гарантирует, что нажатие `Escape` закрывает только диалог подтверждения удаления, не закрывая саму шторку.
- **[Изменение маршрута возврата в существующих E2E-тестах]** → Ранее `PlantEditForm` делал `router.push('/plots/:plotId')` (добавляя запись в стек истории), а шторка закрывается через `router.back()` (не засоряя стек). Существующие тесты `edit-plant.spec.ts` и `delete-plant.spec.ts` будут обновлены под поведение шторки и прямых переходов.
