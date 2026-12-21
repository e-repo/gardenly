# Design

## Context

Мотивация и объём изменения описаны в [proposal.md](proposal.md), наблюдаемое поведение — в [specs/plot-details/spec.md](specs/plot-details/spec.md).

Сейчас [PlotDetailsContent.vue](../../../app/modules/plots/plot-details/components/PlotDetailsContent.vue) хранит `openedCategory` в локальном `ref<CultureCategory | null>(null)`. При каждом размонтировании страницы (уход в «Мой сад», «Задачи», «Добавить растение», редактирование участка или перезагрузка страницы) состояние сбрасывается.

На экране задач аналогичная задача уже решена через выделенное Pinia-хранилище [monthly-plan-groups-store.ts](../../../app/modules/tasks/monthly-plan-groups-store.ts), которое синхронизирует состояние с `localStorage` под ключом `gardenly.tasks.expandedGroups` с валидацией данных и безопасной обработкой недоступного `localStorage`.

## Goals / Non-Goals

**Goals:**

- Сохранять и восстанавливать раскрытую категорию аккордеона отдельно для каждого участка (`plotId`) между переходами и перезагрузками страницы.
- Сохранить режим одной раскрытой категории (`CultureCategory | null`).
- Автоматически загружать посадки восстановленной категории без нежелательной автопрокрутки страницы вниз при открытии экрана.
- Обеспечить компактность и ограниченность данных в `localStorage` даже при большом количестве участков (100+).

**Non-Goals:**

- Переход к одновременному раскрытию нескольких категорий на экране участка.
- Серверная синхронизация UI-состояния аккордеона между устройствами или изменения `GardenRepository` / `docs/openapi.yaml`.
- Изменение логики пагинации или визуального оформления секций.

## Decisions

### 1. Хранилище `usePlotCategoriesAccordionStore` в `app/modules/plots/plot-details/opened-category-store.ts`

**Решение:** Создать небольшое Pinia-хранилище в `app/modules/plots/plot-details/opened-category-store.ts` по аналогии с `app/modules/tasks/monthly-plan-groups-store.ts`:

- ключ `localStorage`: `'gardenly.plotDetails.openedCategories'`;
- формат хранения: JSON-объект `Record<string, CultureCategory>` — словарь `plotId -> category`, содержащий только участки с раскрытой категорией;
- лимит записей: `MAX_STORED_PLOTS = 200` (при записи ключ удаляется и вставляется в конец объекта; при превышении лимита удаляются самые старые записи по порядку вставки, что реализует простой LRU-кэш);
- валидация при чтении: отбрасываются некорректный JSON, не-объекты, пустые ключи и значения, не входящие в `cultureCategoryOrder`; все обращения к `localStorage` обёрнуты в `try/catch`;
- публичный API хранилища:
  - `getOpenedCategory(plotId: string): CultureCategory | null`
  - `setOpenedCategory(plotId: string, category: CultureCategory | null): void` (при `null` удаляет `plotId` из словаря)
  - `clearPlot(plotId: string): void` (удаляет `plotId` при удалении участка).

**Почему так:**

- Для 100 участков словарь занимает ~6 КБ (около 0,1 % от 5 МБ лимита `localStorage`), операции `JSON.parse`/`JSON.stringify` и доступ по ключу `O(1)` не создают заметной нагрузки.
- Удаление ключа при сворачивании (`null`) и при удалении участка + LRU-лимит 200 записей гарантируют, что хранилище не растёт бесконтрольно.
- Повторяет проверенный паттерн `useMonthlyPlanGroupsStore` и соблюдает §2 конституции (предметный store рядом с модулем, текущий маршрут в Pinia не дублируется).

**Альтернатива:** Хранить одно глобальное значение `CultureCategory | null` на все участки. Отклонено: пользователь работает с разными культурами на разных участках (например, плодовые на «Даче» и цветы у «Дома»), а хранение по `plotId` технически просто и легковесно.

### 2. Интеграция с `PlotDetailsContent.vue` и разделение пользовательского клика и восстановления

**Решение:** В `PlotDetailsContent.vue`:

- текущая открытая категория вычисляется как `computed<CultureCategory | null>` из `openedCategoryStore.getOpenedCategory(plotId)` с фильтрацией по доступным `orderedSummaries` (если сохранённая категория отсутствует среди `store.categorySummaries`, возвращается `null`);
- при открытии экрана (или смене `store.plot.id`) `watch` с `{ immediate: true }` загружает посадки для восстановленной доступной категории (`store.loadCategory(category)`), сбрасывая `autoLoadedPages[category] = 0`, **без** вызова `scrollIntoView`;
- `onPanelChange(value)` сохраняет новый выбор через `openedCategoryStore.setOpenedCategory(plotId, nextCategory)` и вызывает `scrollIntoView` только при явном действии пользователя (клике по заголовку секции);
- если для `plotId` была сохранена категория, которой больше нет в `store.categorySummaries` (после загрузки участка и его сводок), stale-запись для этого `plotId` очищается (`setOpenedCategory(plotId, null)`).

**Почему так:**

- Пользователь, вернувшийся на `/plots/:plotId`, видит шапку и погоду сверху и уже раскрытую нужную категорию без резкого прыжка прокрутки.
- Интерактивное переключение секций по-прежнему плавно подкручивает заголовок выбранной секции в видимую область.
- Совместимо с параллельным change `plant-edit-drawer-and-row-actions`: если последняя посадка раскрытой категории будет удалена, `store.categorySummaries` перестанет содержать эту категорию, `openedCategory` автоматически станет `null` и очистит stale-значение.

**Альтернатива:** Вызывать `scrollIntoView` в том же `watch(openedCategory, ...)` с `{ immediate: true }`. Отклонено: при каждом возврате на экран участка страница будет сама прокручиваться вниз, скрывая шапку и погоду.

### 3. Очистка при удалении участка

**Решение:** В `app/modules/plots/garden/store.ts` после успешного `repository.deletePlot(id)` вызывать `usePlotCategoriesAccordionStore().clearPlot(id)`.

**Почему так:**

- Оба хранилища относятся к модулю `app/modules/plots/`, поэтому межмодульные границы (§2 конституции) не нарушаются.
- Удалённый участок не оставляет «мёртвых» ключей в `localStorage`.

## Risks / Trade-offs

- **[Утечка состояния `localStorage` между unit-тестами]** → В `test/unit/PlotDetails.spec.ts` (и в новом тесте хранилища) очищать `localStorage.clear()` в `beforeEach` / `afterEach`, чтобы тесты не влияли друг на друга.
- **[Загрузка посадок сразу при возврате на участок с сохранённой категорией]** → При повторном входе на участок с открытой категорией выполняется один дополнительный запрос первой страницы этой категории (`getPlantsByPlotCategory`), что полностью совпадает с поведением экрана задач (`useMonthlyPlan`) и избавляет пользователя от лишнего клика.
- **[Недоступность `localStorage` в приватном режиме / ограниченной среде]** → Все обращения к `localStorage` обёрнуты в `try/catch`; при недоступности хранилище продолжает работать в памяти в рамках текущей сессии Pinia без ошибок.
