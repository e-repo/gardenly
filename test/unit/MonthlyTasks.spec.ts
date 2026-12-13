import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import {
  DOMWrapper,
  enableAutoUnmount,
  flushPromises,
  mount,
} from '@vue/test-utils';
import { createPinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, type ComponentPublicInstance } from 'vue';
import { createI18n } from 'vue-i18n';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import { VApp, VInfiniteScroll, VProgressLinear } from 'vuetify/components';
import { ru as vuetifyRu } from 'vuetify/locale';
import { MockGardenRepository } from '~/data/mock-garden-repository';
import type {
  GardenRepository,
  MonthlyTasksPage,
  WeatherForecast,
} from '~/domain/garden';
import ru from '~/i18n/locales/ru.json';
import MonthlyProgress from '~/modules/tasks/components/MonthlyProgress.vue';
import MonthlyTasks from '~/modules/tasks/components/MonthlyTasks.vue';
import TaskCompletionNotice from '~/modules/tasks/components/TaskCompletionNotice.vue';
import TaskDetails from '~/modules/tasks/components/TaskDetails.vue';
import AppErrorNotification from '~/shared/components/AppErrorNotification.vue';

const { repositoryRef } = vi.hoisted(() => ({
  repositoryRef: { current: null as GardenRepository | null },
}));

mockNuxtImport('useGardenRepository', () => () => repositoryRef.current);

const TestHost = defineComponent({
  components: {
    AppErrorNotification,
    MonthlyTasks,
    TaskCompletionNotice,
    VApp,
  },
  props: { requestedPlotId: String },
  template:
    '<v-app><RouterView /><MonthlyTasks :requested-plot-id="requestedPlotId" /><TaskCompletionNotice /><AppErrorNotification /></v-app>',
});

const now = new Date('2026-04-30T21:00:00Z');
const progressIndicator =
  '[role="progressbar"][aria-label="Выполнение месячного плана"]';

vi.stubGlobal('visualViewport', {
  scale: 1,
  offsetLeft: 0,
  offsetTop: 0,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

async function mountTasks(
  repository: GardenRepository,
  requestedPlotId?: string,
) {
  repositoryRef.current = repository;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tasks', component: { template: '<div />' } },
      {
        path: '/tasks/:taskId',
        component: defineComponent({
          components: { TaskDetails },
          props: { taskId: String },
          template: '<TaskDetails :task-id="taskId" />',
        }),
        props: true,
      },
      { path: '/garden', component: { template: '<div />' } },
    ],
  });
  await router.push('/tasks');

  const wrapper = mount(TestHost, {
    attachTo: document.body,
    props: { requestedPlotId },
    global: {
      plugins: [
        router,
        createPinia(),
        createVuetify({
          locale: { locale: 'ru', messages: { ru: vuetifyRu } },
        }),
        createI18n({ legacy: false, locale: 'ru', messages: { ru } }),
      ],
    },
  });
  await flushPromises();

  return wrapper;
}

async function openTaskForm(wrapper: Awaited<ReturnType<typeof mountTasks>>) {
  await wrapper
    .get('section button[aria-label="Добавить задачу"]')
    .trigger('click');
  await flushPromises();
  return new DOMWrapper(document.body).get('[role="dialog"]');
}

const dateInput = 'input[aria-haspopup="dialog"]';

function setDateModel(
  wrapper: Awaited<ReturnType<typeof mountTasks>>,
  value: string,
) {
  wrapper
    .getComponent<ComponentPublicInstance>({ name: 'CalendarDateField' })
    .vm.$emit('update:modelValue', value);
}

async function openCalendar() {
  const body = new DOMWrapper(document.body);
  await body.get(dateInput).trigger('click');
  await flushPromises();
  return body.get('[role="dialog"][aria-label="Выбор даты"]');
}

async function selectDay(day: string) {
  const calendar = await openCalendar();
  await calendar.get(`button[aria-label*=" ${day}"]`).trigger('click');
  await flushPromises();
}

enableAutoUnmount(afterEach);

beforeEach(() => {
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Monthly tasks', () => {
  it.each([100, 130])(
    'continues a group of %i suggested tasks across pages with a single break',
    async (count) => {
      const repository = new MockGardenRepository(now);
      const plan = await repository.getMonthlyTasks('dacha', '2026-05');
      const [sample] = plan.tasks;
      if (!sample) throw new Error('Missing example task');
      const tasks = Array.from({ length: count + 1 }, (_, index) => ({
        ...sample,
        id: String(index),
        isWeatherWindowOpen: index < count,
        date: index < count ? '2026-05-27' : '2026-05-05',
      }));
      const progress = { total: tasks.length, completed: 0 };
      const getPage = vi
        .spyOn(repository, 'getMonthlyTasks')
        .mockResolvedValueOnce({
          ...plan,
          progress,
          tasks: tasks.slice(0, 100),
          nextPageToken: 'more',
        })
        .mockResolvedValueOnce({
          progress,
          tasks: tasks.slice(100),
          recommendationStatus: 'available',
        });
      const wrapper = await mountTasks(repository, 'dacha');
      expect(getPage).toHaveBeenCalledTimes(1);
      expect(wrapper.findAll('a.bg-deep-orange-lighten-3')).toHaveLength(100);
      expect(wrapper.find('.monthly-plan__end').exists()).toBe(false);
      const done = vi.fn();
      wrapper
        .getComponent(VInfiniteScroll)
        .vm.$emit('load', { side: 'end', done });
      await flushPromises();
      expect(done).toHaveBeenCalledWith('empty');
      expect(wrapper.findAll('a.bg-deep-orange-lighten-3')).toHaveLength(count);
      expect(wrapper.text().match(/Подходящее время/g)).toHaveLength(1);
      const items = wrapper.findAll('section [role="listitem"]');
      expect(
        items.filter((row) => row.classes('monthly-plan__start')),
      ).toHaveLength(1);
      expect(items[count - 1]?.classes('monthly-plan__end')).toBe(true);
      expect(items[count]?.classes('monthly-plan__start')).toBe(true);
      expect(items[count]?.get('time').text()).toBe('05.05');
    },
  );

  it('refreshes order and recommendations after completing and undoing a suggested task', async () => {
    const wrapper = await mountTasks(new MockGardenRepository(now), 'dacha');
    const links = () => wrapper.findAll('section [role="listitem"] a');
    expect(links()[0]?.text()).toContain('Осмотреть яблони');
    await wrapper.vm.$router.push('/tasks/system-inspect-apples');
    await flushPromises();
    await wrapper.getComponent(TaskDetails).get('button').trigger('click');
    await flushPromises();
    expect(links()[0]?.text()).toContain('Проверить состояние роз');
    expect(links()[2]?.text()).toContain('Осмотреть яблони');
    expect(links()[2]?.classes('bg-deep-orange-lighten-3')).toBe(false);
    expect(wrapper.getComponent(TaskDetails).text()).not.toContain(
      'Подходящее время',
    );
    const undo = new DOMWrapper(document.body)
      .findAll('button')
      .find((button) => button.text() === 'Отменить');
    if (!undo) throw new Error('Missing undo action');
    await undo.trigger('click');
    await flushPromises();
    expect(links()[0]?.text()).toContain('Осмотреть яблони');
    expect(links()[0]?.classes('bg-deep-orange-lighten-3')).toBe(true);
    expect(wrapper.getComponent(TaskDetails).text()).toContain(
      'Подходящее время',
    );
    await wrapper.setProps({ requestedPlotId: 'home' });
    await flushPromises();
    expect(wrapper.text()).toContain('Сейчас нет подходящих работ по погоде.');
    expect(links()[0]?.classes('bg-deep-orange-lighten-3')).toBe(false);
  });

  it('shows progress for the whole month before loading the remaining tasks', async () => {
    const repository = new MockGardenRepository(now);
    const late = await repository.createTask({
      plotId: 'dacha',
      title: 'Inspect the garden fence',
      date: '2026-05-31',
    });
    await repository.completeTask(late.id, {
      performedAt: '2026-05-31T08:00:00Z',
    });
    const readPlan = vi.spyOn(repository, 'getMonthlyTasks');
    const wrapper = await mountTasks(repository, 'dacha');

    expect(readPlan).toHaveBeenCalledExactlyOnceWith('dacha', '2026-05');
    expect(wrapper.findAll('section [role="listitem"]')).toHaveLength(100);
    expect(wrapper.text()).not.toContain(late.title);
    const progress = wrapper.get(progressIndicator);
    expect(progress.attributes('aria-valuetext')).toBe('Выполнено 1 из 111');
    expect(
      wrapper
        .getComponent(MonthlyProgress)
        .getComponent(VProgressLinear)
        .props('chunkCount'),
    ).toBe(111);
    expect(wrapper.text()).toMatch(/0,9\s*%/);
  });

  it('shows the empty month without a progress indicator', async () => {
    const repository = new MockGardenRepository(now);
    const home = await repository.getPlot('home');
    if (!home) throw new Error('Expected the home plot');
    const empty = await repository.createPlot({
      name: 'Empty plot',
      location: home.location,
    });
    const wrapper = await mountTasks(repository, empty.id);

    expect(wrapper.text()).toContain('На этот месяц работ пока нет.');
    expect(wrapper.find(progressIndicator).exists()).toBe(false);
  });

  it('validates treatment fields, keeps the draft on a save failure and sends the plot time as UTC', async () => {
    const repository = new MockGardenRepository(now);
    const save = vi
      .spyOn(repository, 'completeTask')
      .mockRejectedValueOnce(new Error('Offline'));
    const wrapper = await mountTasks(repository, 'dacha');
    const row = wrapper.get('a[href="/tasks/system-treat-apples"]');
    await wrapper.vm.$router.push('/tasks/system-treat-apples');
    await flushPromises();
    const action = wrapper.getComponent(TaskDetails).get('button');
    const body = new DOMWrapper(document.body);
    const initialHistory = await repository.getCareRecords('dacha');
    await action.trigger('click');
    await flushPromises();
    let dialog = body.get('[role="dialog"]');
    expect(dialog.text()).toContain('Дата и время на участке');
    expect(dialog.get<HTMLInputElement>(dateInput).element.value).toBe(
      '01.05.2026',
    );
    expect(
      dialog.get<HTMLInputElement>('input[type="time"]').element.value,
    ).toBe('00:00');
    expect(row.text()).not.toContain('Выполнена');

    await dialog
      .findAll('button')
      .find((button) => button.text() === 'Отмена')
      ?.trigger('click');
    await flushPromises();
    expect(body.find('[role="dialog"]').exists()).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(await repository.getCareRecords('dacha')).toEqual(initialHistory);

    await action.trigger('click');
    await flushPromises();
    dialog = body.get('[role="dialog"]');
    const date = dialog.get<HTMLInputElement>(dateInput);
    expect(dialog.text()).not.toContain('Моя задача');
    const time = dialog.get<HTMLInputElement>('input[type="time"]');
    setDateModel(wrapper, '');
    await time.setValue('');
    await dialog.get('form').trigger('submit');
    expect(dialog.text()).toContain('Укажите корректную дату.');
    expect(dialog.text()).toContain('Укажите корректное время.');
    expect(dialog.text()).toContain('Укажите препарат.');
    expect(dialog.text()).toContain('Укажите дозировку.');
    expect(body.find('.error-notification [role="alert"]').exists()).toBe(
      false,
    );
    expect(save).not.toHaveBeenCalled();

    const [product, dosage] = dialog.findAll<HTMLInputElement>(
      'input[type="text"]:not([readonly])',
    );
    if (!product || !dosage) throw new Error('Missing treatment fields');
    setDateModel(wrapper, '2026-05-01');
    const calendar = await openCalendar();
    expect(calendar.get('button[aria-pressed="true"]').text()).toBe('1');
    await calendar
      .get('button[aria-label="Предыдущий месяц"]')
      .trigger('click');
    await calendar
      .get('button[aria-label*=" 30 апреля 2026"]')
      .trigger('click');
    await flushPromises();
    await time.setValue('00:45');
    await product.setValue('Препарат');
    await dosage.setValue('Записанная дозировка');
    await dialog.get('form').trigger('submit');
    await flushPromises();
    expect(body.get('.error-notification [role="alert"]').text()).toContain(
      'Не удалось отметить задачу выполненной',
    );
    expect(row.text()).not.toContain('Выполнена');
    expect(date.element.value).toBe('30.04.2026');
    expect(time.element.value).toBe('00:45');
    expect(product.element.value).toBe('Препарат');
    expect(dosage.element.value).toBe('Записанная дозировка');
    expect(await repository.getCareRecords('dacha')).toEqual(initialHistory);

    await dialog.get('form').trigger('submit');
    await flushPromises();
    expect(save).toHaveBeenLastCalledWith('system-treat-apples', {
      performedAt: '2026-04-29T21:45:00Z',
      productName: 'Препарат',
      dosage: 'Записанная дозировка',
    });
    expect(body.find('[role="dialog"]').exists()).toBe(false);
    expect(row.text()).toContain('Выполнена');
  });

  it('marks an ordinary task only after saving and undoes the exact record', async () => {
    const repository = new MockGardenRepository(now);
    const finish = repository.completeTask.bind(repository);
    const deferred = Promise.withResolvers<undefined>();
    const save = vi
      .spyOn(repository, 'completeTask')
      .mockImplementation(async (id, input) => {
        await deferred.promise;
        return finish(id, input);
      });
    const undo = vi.spyOn(repository, 'undoTaskCompletion');
    const readPlan = vi.spyOn(repository, 'getMonthlyTasks');
    const wrapper = await mountTasks(repository, 'home');
    const title = 'Осмотреть места для будущих посадок';
    const row = wrapper.get('a[href="/tasks/system-inspect-beds"]');
    await wrapper.vm.$router.push('/tasks/system-inspect-beds');
    await flushPromises();
    const action = wrapper
      .getComponent(TaskDetails)
      .get<HTMLButtonElement>('button');
    action.element.click();
    action.element.click();
    await flushPromises();
    expect(save).toHaveBeenCalledExactlyOnceWith('system-inspect-beds', {
      performedAt: '2026-04-30T21:00:00Z',
    });
    expect(row.text()).not.toContain('Выполнена');
    expect(action.element.disabled).toBe(true);
    expect(wrapper.get(progressIndicator).attributes('aria-valuenow')).toBe(
      '0',
    );
    expect(readPlan).toHaveBeenCalledTimes(1);
    deferred.resolve(undefined);
    await flushPromises();

    expect(row.text()).toContain('Выполнена');
    expect(wrapper.get(progressIndicator).attributes('aria-valuenow')).toBe(
      '1',
    );
    expect(wrapper.text()).toMatch(/100\s*%/);
    expect(readPlan).toHaveBeenLastCalledWith('home', '2026-05');
    const [record] = await repository.getCareRecords('home');
    const body = new DOMWrapper(document.body);
    expect(body.text()).toContain(`Задача «${title}» выполнена`);
    const undoButton = body
      .findAll('button')
      .find((button) => button.text() === 'Отменить');
    await undoButton?.trigger('click');
    await flushPromises();
    expect(undo).toHaveBeenCalledExactlyOnceWith(
      'system-inspect-beds',
      record?.id,
    );
    expect(row.text()).not.toContain('Выполнена');
    expect(wrapper.get(progressIndicator).attributes('aria-valuenow')).toBe(
      '0',
    );
    expect(await repository.getCareRecords('home')).toEqual([]);
  });

  it('ignores a completion summary that arrives after the undo summary', async () => {
    const repository = new MockGardenRepository(now);
    const wrapper = await mountTasks(repository, 'home');
    const lateRead = Promise.withResolvers<MonthlyTasksPage>();
    vi.spyOn(repository, 'getMonthlyTasks').mockReturnValueOnce(
      lateRead.promise,
    );
    await wrapper.vm.$router.push('/tasks/system-inspect-beds');
    await flushPromises();
    await wrapper.getComponent(TaskDetails).get('button').trigger('click');
    await flushPromises();
    expect(wrapper.find(progressIndicator).exists()).toBe(false);
    const completedPage = await repository.getMonthlyTasks('home', '2026-05');

    const undo = new DOMWrapper(document.body)
      .findAll('button')
      .find((button) => button.text() === 'Отменить');
    if (!undo) throw new Error('Expected an undo action');
    await undo.trigger('click');
    await flushPromises();
    lateRead.resolve(completedPage);
    await flushPromises();

    expect(wrapper.get(progressIndicator).attributes('aria-valuenow')).toBe(
      '0',
    );
  });

  it('retries a failed progress refresh without replacing the loaded plan', async () => {
    const repository = new MockGardenRepository(now);
    const wrapper = await mountTasks(repository, 'dacha');
    const readPlan = vi
      .spyOn(repository, 'getMonthlyTasks')
      .mockRejectedValueOnce(new Error('Progress unavailable'));
    await wrapper.vm.$router.push('/tasks/system-inspect-apples');
    await flushPromises();
    await wrapper.getComponent(TaskDetails).get('button').trigger('click');
    await flushPromises();

    expect(wrapper.find(progressIndicator).exists()).toBe(false);
    const alert = wrapper.get('section [role="alert"]');
    expect(alert.text()).toBe('Не удалось обновить месячный план.');
    expect(wrapper.findAll('section [role="listitem"]')).toHaveLength(100);
    await wrapper.get('section button:not([aria-label])').trigger('click');
    await flushPromises();

    expect(readPlan).toHaveBeenLastCalledWith('dacha', '2026-05');
    expect(wrapper.get(progressIndicator).attributes('aria-valuetext')).toBe(
      'Выполнено 1 из 110',
    );
    expect(wrapper.find('.monthly-plan__pagination').exists()).toBe(true);
  });

  it('allows a completion retry and keeps the undo action available after a failure', async () => {
    const repository = new MockGardenRepository(now);
    const save = vi
      .spyOn(repository, 'completeTask')
      .mockRejectedValueOnce(new Error('Offline'));
    const undo = vi
      .spyOn(repository, 'undoTaskCompletion')
      .mockRejectedValueOnce(new Error('Offline'));
    const wrapper = await mountTasks(repository, 'home');
    const row = wrapper.get('a[href="/tasks/system-inspect-beds"]');
    await wrapper.vm.$router.push('/tasks/system-inspect-beds');
    await flushPromises();
    const action = wrapper
      .getComponent(TaskDetails)
      .get<HTMLButtonElement>('button');
    await action.trigger('click');
    await flushPromises();
    const body = new DOMWrapper(document.body);
    expect(body.get('[role="alert"]').text()).toContain(
      'Не удалось отметить задачу выполненной',
    );
    expect(row.text()).not.toContain('Выполнена');
    expect(action.element.disabled).toBe(false);
    await action.trigger('click');
    await flushPromises();
    expect(save).toHaveBeenCalledTimes(2);
    expect(row.text()).toContain('Выполнена');

    const undoButton = body
      .findAll('button')
      .find((button) => button.text() === 'Отменить');
    await undoButton?.trigger('click');
    await flushPromises();
    expect(body.get('[role="alert"]').text()).toContain(
      'Не удалось отменить отметку',
    );
    expect(row.text()).toContain('Выполнена');
    await undoButton?.trigger('click');
    await flushPromises();
    expect(undo).toHaveBeenCalledTimes(2);
    expect(row.text()).not.toContain('Выполнена');
  });

  it('shows a linked plant below the task title in the plan and in the details header', async () => {
    const wrapper = await mountTasks(new MockGardenRepository(now), 'dacha');
    const link = wrapper.get<HTMLAnchorElement>(
      'a[href="/tasks/system-inspect-apples"]',
    );
    expect(link.findAll('span.d-block').map((part) => part.text())).toEqual([
      'Осмотреть яблони',
      'Яблоня Антоновка · у забора',
    ]);
    await wrapper.vm.$router.push(link.element.pathname);
    await flushPromises();

    const details = wrapper.getComponent(TaskDetails);
    expect(link.text()).not.toContain('Моя задача');
    expect(details.text()).not.toContain('Моя задача');
    const header = details.get('header');
    expect(details.findAll('h1')).toHaveLength(1);
    expect(header.get('h1').text()).toBe('Осмотреть яблони');
    expect(header.get('p').text()).toBe('Дача · Яблоня Антоновка · у забора');
    expect(header.findAll('a, button')).toHaveLength(1);
    expect(details.get('section').attributes('aria-labelledby')).toBe(
      header.get('h1').attributes('id'),
    );
    expect(details.get('section').text()).toContain('Осмотрите ствол');
    expect(details.text()).toContain('Сейчас по прогнозу без осадков');
    expect(details.text()).toContain('по времени участка');
    expect(details.get('section').text()).not.toContain('Яблоня Антоновка');
    const back = header.get('a[href="/tasks?plotId=dacha"]');
    expect(back.attributes('aria-label')).toBe('К списку задач');
  });

  it('shows a user task without an instruction and handles an unknown task', async () => {
    const repository = new MockGardenRepository(now);
    const task = await repository.createTask({
      title: 'My garden work',
      plotId: 'home',
      date: '2026-05-01',
    });
    const wrapper = await mountTasks(repository, 'home');
    const link = wrapper.get<HTMLAnchorElement>(`a[href="/tasks/${task.id}"]`);
    expect(link.findAll('span.d-block').map((part) => part.text())).toEqual([
      task.title,
    ]);
    await wrapper.vm.$router.push(link.element.pathname);
    await flushPromises();
    const details = wrapper.getComponent(TaskDetails);
    expect(link.text()).toContain('Моя задача');
    expect(details.text()).toContain('Моя задача');
    expect(details.get('h1').text()).toContain(task.title);
    expect(details.get('header .text-body-2').text()).toBe('Дом');
    expect(details.text()).not.toContain('Инструкция');
    await details.get('button').trigger('click');
    await flushPromises();
    expect(new DOMWrapper(document.body).get('.v-snackbar').text()).toContain(
      'Моя задача',
    );

    await wrapper.vm.$router.push('/tasks/missing');
    await flushPromises();
    expect(details.get('[role="status"]').text()).toBe('Задача не найдена');
    expect(details.find('header p').exists()).toBe(false);
    expect(details.get('a[href="/tasks"]').attributes('aria-label')).toBe(
      'К списку задач',
    );
  });

  it('offers a working garden link when there are no plots', async () => {
    const repository = new MockGardenRepository(now);
    vi.spyOn(repository, 'getPlots').mockResolvedValue([]);
    const readPlan = vi.spyOn(repository, 'getMonthlyTasks');
    const wrapper = await mountTasks(repository);

    expect(wrapper.text()).toContain('У вас пока нет участков');
    expect(wrapper.get('a[href="/garden"]').text()).toBe('Мой сад');
    expect(readPlan).not.toHaveBeenCalled();
  });

  it('shows a single plot by name and falls back from an invalid selection', async () => {
    const repository = new MockGardenRepository(now);
    await repository.deletePlot('dacha');
    const wrapper = await mountTasks(repository, 'deleted');

    expect(wrapper.getComponent(MonthlyTasks).emitted('selectPlot')).toEqual([
      ['home'],
    ]);
    expect(wrapper.get('h2').text()).toBe('Дом');
    expect(wrapper.find('[role="group"][aria-label="Участок"]').exists()).toBe(
      false,
    );
    expect(wrapper.find('input[role="combobox"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('Осмотреть места для будущих посадок');
  });

  it('opens the requested plot and switches the location, weather and plan', async () => {
    const repository = new MockGardenRepository(now);
    const readPlan = vi.spyOn(repository, 'getMonthlyTasks');
    const wrapper = await mountTasks(repository, 'home');

    expect(wrapper.get('button[aria-pressed="true"]').text()).toBe('Дом');
    expect(wrapper.text()).toContain('Воронеж, Железнодорожный район');
    expect(wrapper.text()).toContain('+16 °C');
    expect(wrapper.text()).toContain('Задачи на май');
    expect(readPlan).toHaveBeenCalledExactlyOnceWith('home', '2026-05');
    expect(wrapper.text()).not.toContain('Осмотреть яблони');

    await wrapper.get('button[aria-pressed="false"]').trigger('click');
    expect(wrapper.getComponent(MonthlyTasks).emitted('selectPlot')).toEqual([
      ['dacha'],
    ]);
    await wrapper.setProps({ requestedPlotId: 'dacha' });
    await flushPromises();

    expect(wrapper.get('button[aria-pressed="true"]').text()).toBe('Дача');
    expect(wrapper.text()).toContain('Новая Усмань');
    expect(wrapper.text()).toContain('+18 °C');
    expect(wrapper.text()).toContain('Осмотреть яблони');
    expect(wrapper.text()).not.toContain('Осмотреть места для будущих посадок');
  });

  it('lists every plot as a button and emits the chosen plot ID', async () => {
    const repository = new MockGardenRepository(now);
    const home = await repository.getPlot('home');
    if (!home) throw new Error('Missing test plot');
    const extraPlots = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        repository.createPlot({
          name: 'Garden plot ' + String(index + 1),
          location: home.location,
        }),
      ),
    );
    const lastPlot = extraPlots.at(-1);
    if (!lastPlot) throw new Error('Missing test plot');
    const wrapper = await mountTasks(repository, 'home');
    const selector = wrapper.get('[role="group"][aria-label="Участок"]');
    const buttons = selector.findAll('button[aria-pressed]');
    const lastButton = buttons.at(-1);
    if (!lastButton) throw new Error('Missing plot button');
    const monthlyTasks = wrapper.getComponent(MonthlyTasks);

    expect(buttons.map((button) => button.text())).toEqual([
      'Дача',
      'Дом',
      ...extraPlots.map(({ name }) => name),
    ]);
    expect(selector.findAll('button[aria-pressed="true"]')).toHaveLength(1);
    const homeButton = selector.get('button[aria-pressed="true"]');
    expect(homeButton.text()).toBe('Дом');
    await homeButton.trigger('click');
    expect(monthlyTasks.emitted('selectPlot')).toBeUndefined();

    await lastButton.trigger('click');
    expect(monthlyTasks.emitted('selectPlot')).toEqual([[lastPlot.id]]);
    await wrapper.setProps({ requestedPlotId: lastPlot.id });
    expect(homeButton.attributes('aria-pressed')).toBe('false');
    expect(selector.findAll('button[aria-pressed="true"]')).toHaveLength(1);
    expect(lastButton.attributes('aria-pressed')).toBe('true');
  });

  it('uses the selected plot local month when another plot has crossed midnight', async () => {
    const repository = new MockGardenRepository(now);
    const dacha = await repository.getPlot('dacha');
    if (!dacha) throw new Error('Missing test plot');
    const localPlot = await repository.createPlot({
      name: 'West garden',
      location: { ...dacha.location, timezone: 'America/Los_Angeles' },
    });
    const readPlan = vi.spyOn(repository, 'getMonthlyTasks');
    const wrapper = await mountTasks(repository, localPlot.id);

    expect(wrapper.text()).toContain('Задачи на апрель');
    expect(readPlan).toHaveBeenCalledExactlyOnceWith(localPlot.id, '2026-04');
  });

  it('shows the local date only while the plot and device have different calendar days', async () => {
    const deviceFormat = vi
      .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
      .mockReturnValue({
        locale: 'en-US',
        calendar: 'gregory',
        numberingSystem: 'latn',
        timeZone: 'America/Los_Angeles',
      });

    try {
      const wrapper = await mountTasks(new MockGardenRepository(now), 'dacha');
      expect(wrapper.get('section h2').text()).toBe('Задачи на май');
      expect(wrapper.text()).toContain('Местная дата — 1 мая');

      vi.setSystemTime(new Date('2026-05-01T12:00:00Z'));
      await wrapper.setProps({ requestedPlotId: 'home' });
      await flushPromises();

      expect(wrapper.get('section h2').text()).toBe('Задачи на май');
      expect(wrapper.text()).not.toContain('Местная дата');
    } finally {
      deviceFormat.mockRestore();
    }
  });

  it('ignores late results from the previous plot and keeps the plan when weather fails', async () => {
    const repository = new MockGardenRepository(now);
    const seededTasks = await repository.getMonthlyTasks('dacha', '2026-05');
    const latePlan = Promise.withResolvers<MonthlyTasksPage>();
    const lateWeather = Promise.withResolvers<WeatherForecast | null>();
    vi.spyOn(repository, 'getMonthlyTasks').mockImplementationOnce(
      () => latePlan.promise,
    );
    vi.spyOn(repository, 'getCurrentWeather')
      .mockImplementationOnce(() => lateWeather.promise)
      .mockRejectedValueOnce(new Error('Weather unavailable'));

    const wrapper = await mountTasks(repository, 'dacha');
    expect(wrapper.text()).toContain('Загружаем месячный план');
    expect(wrapper.text()).toContain('Загружаем погоду');
    await wrapper.setProps({ requestedPlotId: 'home' });
    await flushPromises();
    latePlan.resolve(seededTasks);
    lateWeather.resolve({ condition: 'sunny', temperature: 99 });
    await flushPromises();

    expect(wrapper.text()).toContain('Погода пока недоступна');
    expect(wrapper.text()).toContain('Осмотреть места для будущих посадок');
    expect(wrapper.text()).not.toContain('Осмотреть яблони');
    expect(wrapper.text()).not.toContain('99 °C');
  });

  it('retries a failed plan read while keeping the weather visible', async () => {
    const repository = new MockGardenRepository(now);
    vi.spyOn(repository, 'getMonthlyTasks').mockRejectedValueOnce(
      new Error('Plan unavailable'),
    );
    const wrapper = await mountTasks(repository, 'dacha');

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Не удалось загрузить задачи',
    );
    expect(wrapper.text()).toContain('+18 °C');
    await wrapper.get('section button:not([aria-label])').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Осмотреть яблони');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('opens on the plot day and limits selection to the plan month', async () => {
    const wrapper = await mountTasks(new MockGardenRepository(now), 'dacha');
    const dialog = await openTaskForm(wrapper);
    const date = dialog.get<HTMLInputElement>(dateInput);
    expect(date.element.value).toBe('01.05.2026');
    const calendar = await openCalendar();
    expect(calendar.get('button[aria-pressed="true"]').text()).toBe('1');
    expect(
      calendar.findAll('button[aria-label*=" мая 2026"]:not([disabled])'),
    ).toHaveLength(31);
    expect(
      calendar.get<HTMLButtonElement>('button[aria-label="Предыдущий месяц"]')
        .element.disabled,
    ).toBe(true);
    expect(
      calendar.get<HTMLButtonElement>('button[aria-label="Следующий месяц"]')
        .element.disabled,
    ).toBe(true);
  });

  it('checks the month and retains invalid fields for correction', async () => {
    const repository = new MockGardenRepository(now);
    const createTask = vi.spyOn(repository, 'createTask');
    const wrapper = await mountTasks(repository, 'dacha');
    const dialog = await openTaskForm(wrapper);
    const title = dialog.get<HTMLInputElement>('input[type="text"]');
    const date = dialog.get<HTMLInputElement>(dateInput);

    expect(dialog.text()).toContain('Участок: Дача');
    await title.setValue('   ');
    setDateModel(wrapper, '2026-04-30');
    await dialog.get('form').trigger('submit');

    expect(dialog.text()).toContain('Введите название задачи.');
    expect(dialog.text()).toContain('Выберите дату в текущем месячном плане.');
    expect(title.element.value).toBe('   ');
    expect(date.element.value).toBe('30.04.2026');
    expect(createTask).not.toHaveBeenCalled();

    setDateModel(wrapper, '');
    await dialog.get('form').trigger('submit');
    expect(dialog.text()).toContain('Укажите корректную дату.');
  });

  it('shows a global error, retries the draft and updates the selected plan in recommendation order', async () => {
    const repository = new MockGardenRepository(now);
    const createTask = vi
      .spyOn(repository, 'createTask')
      .mockRejectedValueOnce(new Error('Save unavailable'));
    const readPlan = vi.spyOn(repository, 'getMonthlyTasks');
    const wrapper = await mountTasks(repository, 'dacha');
    const dialog = await openTaskForm(wrapper);
    const title = dialog.get<HTMLInputElement>('input[type="text"]');
    const date = dialog.get<HTMLInputElement>(dateInput);
    await title.setValue('  Подготовить садовый инструмент  ');
    await selectDay('10 мая 2026');

    await dialog.get('form').trigger('submit');
    await flushPromises();
    const alerts = new DOMWrapper(document.body).findAll('[role="alert"]');
    expect(alerts.map((alert) => alert.text())).toContain(
      'Не удалось сохранить задачу. Попробуйте ещё раз.',
    );
    expect(title.element.value).toBe('  Подготовить садовый инструмент  ');
    expect(date.element.value).toBe('10.05.2026');
    expect(wrapper.text()).not.toContain('Подготовить садовый инструмент');
    expect(readPlan).toHaveBeenCalledTimes(1);

    await dialog.get('form').trigger('submit');
    await flushPromises();
    expect(createTask).toHaveBeenCalledTimes(2);
    expect(createTask).toHaveBeenLastCalledWith({
      plotId: 'dacha',
      title: 'Подготовить садовый инструмент',
      date: '2026-05-10',
    });
    expect(readPlan).toHaveBeenLastCalledWith('dacha', '2026-05');
    expect(wrapper.get(progressIndicator).attributes('aria-valuemax')).toBe(
      '111',
    );
    expect(
      wrapper
        .findAll('section [role="listitem"]')
        .slice(0, 5)
        .map((row) => [
          row.get('time').attributes('datetime'),
          row.get('a .text-body-1').text(),
        ]),
    ).toEqual([
      ['2026-05-05', 'Осмотреть яблони'],
      ['2026-05-12', 'Проверить состояние роз'],
      ['2026-05-27', 'Первичная обработка груш'],
      ['2026-05-10', 'Подготовить садовый инструмент'],
      ['2026-05-19', 'Санитарная обрезка смородины'],
    ]);
    await wrapper.setProps({ requestedPlotId: 'home' });
    await flushPromises();
    expect(wrapper.text()).not.toContain('Подготовить садовый инструмент');
    await wrapper.setProps({ requestedPlotId: 'dacha' });
    await flushPromises();
    expect(wrapper.text()).toContain('Подготовить садовый инструмент');
  });

  it('shows a newly added task beyond the first page once even after loading its page', async () => {
    const repository = new MockGardenRepository(now);
    const wrapper = await mountTasks(repository, 'dacha');
    const dialog = await openTaskForm(wrapper);
    const title = 'Собрать опавшие листья';
    await dialog.get('input[type="text"]').setValue(title);
    await selectDay('29 мая 2026');
    await dialog.get('form').trigger('submit');
    await flushPromises();

    const rows = wrapper.findAll('section [role="listitem"]');
    expect(wrapper.findComponent(VInfiniteScroll).exists()).toBe(false);
    expect(rows).toHaveLength(111);
    expect(
      rows.filter((row) => row.get('a span.d-block').text() === title),
    ).toHaveLength(1);
    expect(rows.at(-1)?.get('time').attributes('datetime')).toBe('2026-05-29');
  });
});
