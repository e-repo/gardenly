# Tasks

## 1. Предметная модель участка

- [x] 1.1 Перед apply убедиться, что `add-error-notifications` завершён, а `useErrorNotificationsStore` с `showError` и `clearError` доступен в стабильной базе; зафиксировать результат через `openspec list` и чтение `app/shared/error-notifications-store.ts`, не начиная при параллельных правках общих файлов.
- [x] 1.2 Ввести `AdministrativeArea` и `PlotLocation` с `administrativePath`, заменить `locationLabel` в `Plot` и `NewPlotInput`, перевести исходные `plots.json` и `MockGardenRepository` на независимые структурированные локации и добавить `formatPlotLocation` с полным путём от локальной единицы к региону; обновить `test/unit/MockGardenRepository.spec.ts` и успешно проверить через `npm run test -- MockGardenRepository.spec.ts` чтение, создание, обязательные атрибуты и порядок уровней, глубокий snapshot и прежний `null` погоды нового участка.

## 2. Mock-геокодинг

- [x] 2.1 Добавить `GeocodingRepository`, сырой `geocoding.json` в формате Open-Meteo, mapper и `MockGeocodingRepository` с лимитом 10 и без fetch; внедрить реализацию через новые composable и Nuxt plugin, а в `test/unit/MockGeocodingRepository.spec.ts` проверить `id → geonameId`, snake_case, преобразование всех непустых `admin1…admin4` с сохранением исходного `level`, проверенные `region`/`district` и `kind: null` без уверенной классификации, пустой путь, фильтрацию, глубокие независимые снимки и отсутствие сети через `npm run test -- MockGeocodingRepository.spec.ts`.

## 3. Общий поиск локации

- [x] 3.1 Реализовать `use-plot-location-search.ts` с локальным состоянием, debounce 400 мс, минимумом два символа, cleanup и игнорированием устаревших ответов; покрыть fake timers, loading, пустой результат, конкурирующие deferred-запросы и общий ключ ошибки в `test/unit/use-plot-location-search.spec.ts`, затем успешно запустить этот тест.
- [x] 3.2 Добавить `PlotLocationSearch.vue` с `defineModel<PlotLocation | null>`, результатами из названия, полного административного пути и страны, выбором по `geonameId`, сбросом при пользовательском редактировании и доступным изменением; добавить русские i18n-строки и покрыть в `test/unit/PlotLocationSearch.spec.ts` одноимённые результаты в разных регионах и в одном регионе, но разных районах, пустой путь, v-model, начальное значение без сброса, loading/empty/error и доступные действия через `npm run test -- PlotLocationSearch.spec.ts`.

## 4. Создание и отображение участка

- [x] 4.1 Подключить `PlotLocationSearch` к `PlotCreateForm.vue`, требовать выбранный объект, блокировать его изменение во время сохранения и передавать полный `location` вместо строки запроса; обновить `test/unit/PlotCreateForm.spec.ts` и проверить обязательный выбор, сброшенную локацию, полный payload, сохранение значений при ошибке, блокировку повтора и успешный переход через `npm run test -- PlotCreateForm.spec.ts`.
- [x] 4.2 Перевести `PlotCard.vue` и `PlotDetailsContent.vue` на `formatPlotLocation`, удалив обращения к `locationLabel`; обновить тесты обзора и деталей и успешно проверить подпись с несколькими административными уровнями и с пустым путём, отсутствие пустых разделителей, неизменную погоду и переходы через `npm run test -- GardenOverview.spec.ts PlotDetails.spec.ts`.

## 5. Интеграционные проверки

- [x] 5.1 Выполнить из корня `npm run audit`, `npm run audit:production`, `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test` и `npm run build`; завершить задачу только при успехе всех команд, отсутствии warnings линтера, нарушений форматирования и замечаний audit.
- [x] 5.2 Выполнить Chrome-сценарий на ширине 390 px: создание участка → поиск с паузами → выбор одноимённого результата по району, региону и стране → изменение запроса и сброс → новый выбор → сохранение и проверка полного административного пути в карточке и деталях; отдельно проверить длинный и пустой путь, loading, пустой результат, общее уведомление об ошибке без технических деталей, доступные touch-области, отсутствие внешних сетевых запросов и неизменную mock-погоду.
- [x] 5.3 Устранить повторный поиск и открытие списка после выбора результата при частичном запросе: программная подстановка полного названия не должна запускать repository или создавать новую выдачу. Убрать отдельную кнопку «Изменить локацию», сохранив сброс через доступный крестик; добавить регрессионные тесты, повторить quality gates и Chrome-сценарий выбора по частичному запросу на ширине 390 px.
- [x] 5.4 Добавить в ESLint modified cyclomatic complexity не выше 10 и вложенность не выше 3 для JavaScript, TypeScript и Vue; устранить существующие превышения декомпозицией без изменения поведения и отключения правил, успешно повторить quality gates и оформить отдельный локальный коммит.
