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
  MonthlyPlanSummary,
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
      { path: '/plots/:plotId/history', component: { template: '<div />' } },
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

function groupButton(
  wrapper: Awaited<ReturnType<typeof mountTasks>>,
  title: string,
) {
  const button = wrapper
    .findAll('section button.v-expansion-panel-title')
    .find((candidate) => candidate.text().includes(title));
  if (!button) throw new Error(`Missing group button: ${title}`);
  return button;
}

async function openTaskForm(wrapper: Awaited<ReturnType<typeof mountTasks>>) {
  await wrapper
    .get('section button[aria-label="Добавить задачу"]')
    .trigger('click');
  await flushPromises();
  return new DOMWrapper(document.body).get('[role="dialog"]');
}

async function openCompleteConfirmation(
  wrapper: Awaited<ReturnType<typeof mountTasks>>,
) {
  await wrapper.getComponent(TaskDetails).get('button').trigger('click');
  await flushPromises();
  return new DOMWrapper(document.body).get('[role="dialog"]');
}

function dialogButton(
  dialog: Awaited<ReturnType<typeof openCompleteConfirmation>>,
  label: string,
) {
  const button = dialog
    .findAll<HTMLButtonElement>('button')
    .find((candidate) => candidate.text() === label);
  if (!button) throw new Error(`Missing dialog button: ${label}`);
  return button;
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
  localStorage.clear();
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Monthly tasks', () => {
  it('starts with all three accordion groups collapsed, loads lazily and remembers expanded state', async () => {
    const repository = new MockGardenRepository(now);
    const getPage = vi.spyOn(repository, 'getMonthlyTasks');
    const wrapper = await mountTasks(repository, 'dacha');

    const headers = wrapper.findAll('section button.v-expansion-panel-title');
    const [openHeader, waitingHeader, anyHeader] = headers;
    if (!openHeader || !waitingHeader || !anyHeader) {
      throw new Error('Expected three group headers');
    }
    expect(headers).toHaveLength(3);
    expect([openHeader.text(), waitingHeader.text(), anyHeader.text()]).toEqual(
      [
        expect.stringContaining('Подходящее время'),
        expect.stringContaining('Ожидают погоды'),
        expect.stringContaining('В любую погоду'),
      ],
    );
    expect(openHeader.text()).toContain('1');
    expect(waitingHeader.text()).toContain('1');
    expect(anyHeader.text()).toContain('107');
    expect(openHeader.attributes('aria-expanded')).toBe('false');
    expect(waitingHeader.attributes('aria-expanded')).toBe('false');
    expect(anyHeader.attributes('aria-expanded')).toBe('false');
    expect(openHeader.classes('monthly-plan__group-title--accent')).toBe(true);
    expect(waitingHeader.classes('monthly-plan__group-title--accent')).toBe(
      false,
    );
    expect(anyHeader.classes('monthly-plan__group-title--accent')).toBe(false);
    expect(getPage).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('Первичная обработка груш');
    expect(wrapper.text()).not.toContain('Обработка яблони');

    await openHeader.trigger('click');
    await flushPromises();
    expect(openHeader.attributes('aria-expanded')).toBe('true');
    expect(waitingHeader.attributes('aria-expanded')).toBe('false');
    expect(anyHeader.attributes('aria-expanded')).toBe('false');
    expect(wrapper.findAll('section a.bg-deep-orange-lighten-3')).toHaveLength(
      0,
    );
    expect(getPage).toHaveBeenCalledExactlyOnceWith('dacha', '2026-05', {
      group: 'weather-open',
    });
    expect(wrapper.text()).toContain('Первичная обработка груш');

    await waitingHeader.trigger('click');
    await flushPromises();
    expect(openHeader.attributes('aria-expanded')).toBe('true');
    expect(waitingHeader.attributes('aria-expanded')).toBe('true');
    expect(anyHeader.attributes('aria-expanded')).toBe('false');
    expect(getPage).toHaveBeenCalledWith('dacha', '2026-05', {
      group: 'weather-waiting',
    });
    expect(wrapper.text()).toContain('Обработка яблони');

    await openHeader.trigger('click');
    await flushPromises();
    expect(openHeader.attributes('aria-expanded')).toBe('false');
    expect(waitingHeader.attributes('aria-expanded')).toBe('true');
    expect(anyHeader.attributes('aria-expanded')).toBe('false');
    expect(wrapper.get(progressIndicator).attributes('aria-valuetext')).toBe(
      'Выполнено 0 из 109',
    );

    wrapper.unmount();
    const returned = await mountTasks(repository, 'dacha');
    expect(
      groupButton(returned, 'Подходящее время').attributes('aria-expanded'),
    ).toBe('false');
    expect(
      groupButton(returned, 'Ожидают погоды').attributes('aria-expanded'),
    ).toBe('true');
    expect(
      groupButton(returned, 'В любую погоду').attributes('aria-expanded'),
    ).toBe('false');
    expect(returned.text()).toContain('Обработка яблони');

    await groupButton(returned, 'Ожидают погоды').trigger('click');
    await flushPromises();
    returned.unmount();

    const reopened = await mountTasks(repository, 'dacha');
    expect(
      groupButton(reopened, 'Подходящее время').attributes('aria-expanded'),
    ).toBe('false');
    expect(
      groupButton(reopened, 'Ожидают погоды').attributes('aria-expanded'),
    ).toBe('false');
    expect(
      groupButton(reopened, 'В любую погоду').attributes('aria-expanded'),
    ).toBe('false');
  });

  it('paginates 130 tasks inside weather-open without duplicating rows or reloading other groups', async () => {
    const repository = new MockGardenRepository(now);
    const page = await repository.getMonthlyTasks('dacha', '2026-05', {
      group: 'weather-open',
    });
    const [sample] = page.tasks;
    if (!sample) throw new Error('Missing example task');
    const tasks = Array.from({ length: 130 }, (_, index) => ({
      ...sample,
      id: `open-${String(index)}`,
      date: '2026-05-27',
    }));
    vi.spyOn(repository, 'getMonthlyPlanSummary').mockResolvedValue({
      recommendationStatus: 'available',
      progress: { total: 130, completed: 0 },
      groups: [
        { group: 'weather-open', count: 130 },
        { group: 'weather-waiting', count: 0 },
        { group: 'any-weather', count: 0 },
      ],
    });
    const getPage = vi
      .spyOn(repository, 'getMonthlyTasks')
      .mockResolvedValueOnce({
        tasks: tasks.slice(0, 100),
        nextPageToken: 'more',
      })
      .mockResolvedValueOnce({
        tasks: tasks.slice(100),
      });

    const wrapper = await mountTasks(repository, 'dacha');
    expect(getPage).not.toHaveBeenCalled();
    await groupButton(wrapper, 'Подходящее время').trigger('click');
    await flushPromises();
    expect(getPage).toHaveBeenCalledTimes(1);
    expect(wrapper.findAll('section [role="listitem"]')).toHaveLength(100);
    expect(groupButton(wrapper, 'Подходящее время').text()).toContain('130');

    const done = vi.fn();
    wrapper
      .getComponent(VInfiniteScroll)
      .vm.$emit('load', { side: 'end', done });
    await flushPromises();
    expect(done).toHaveBeenCalledWith('empty');
    expect(wrapper.findAll('section [role="listitem"]')).toHaveLength(130);
  });

  it('confirms ordinary task completion, shows timer snackbar with close and history link, and cancels safely', async () => {
    const repository = new MockGardenRepository(now);
    const wrapper = await mountTasks(repository, 'dacha');
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();
    expect(wrapper.find('a[href="/tasks/system-prune-apples"]').exists()).toBe(
      true,
    );
    expect(groupButton(wrapper, 'В любую погоду').text()).toContain('107');

    await wrapper.vm.$router.push('/tasks/system-prune-apples');
    await flushPromises();
    const initialHistory = await repository.getCareRecords('dacha');

    let dialog = await openCompleteConfirmation(wrapper);
    expect(dialog.text()).toContain('Отметить задачу выполненной?');
    expect(dialog.text()).toContain(
      'Задача «Обрезать сухие ветви яблони» будет отмечена выполненной и перенесена в историю ухода.',
    );
    await dialogButton(dialog, 'Отмена').trigger('click');
    await flushPromises();
    expect(new DOMWrapper(document.body).find('[role="dialog"]').exists()).toBe(
      false,
    );
    expect(wrapper.find('a[href="/tasks/system-prune-apples"]').exists()).toBe(
      true,
    );
    expect(await repository.getCareRecords('dacha')).toEqual(initialHistory);

    dialog = await openCompleteConfirmation(wrapper);
    await dialogButton(dialog, 'Подтвердить').trigger('click');
    await flushPromises();

    expect(wrapper.find('a[href="/tasks/system-prune-apples"]').exists()).toBe(
      false,
    );
    expect(groupButton(wrapper, 'В любую погоду').text()).toContain('106');
    expect(wrapper.get(progressIndicator).attributes('aria-valuetext')).toBe(
      'Выполнено 1 из 109',
    );
    expect(wrapper.getComponent(TaskDetails).text()).not.toContain(
      'Подходящее время',
    );

    const body = new DOMWrapper(document.body);
    const snackbar = body.get('.v-snackbar');
    expect(snackbar.find('.v-snackbar__timer').exists()).toBe(true);
    expect(snackbar.text()).toContain('Задача перемещена в историю ухода');
    expect(snackbar.text()).not.toContain('Отменить');
    const historyLink = snackbar.get('a[href="/plots/dacha/history"]');
    expect(historyLink.text()).toBe('историю ухода');
    await snackbar
      .get('button[aria-label="Закрыть уведомление"]')
      .trigger('click');
    await flushPromises();
    expect(body.find('.v-snackbar').exists()).toBe(false);

    await wrapper.setProps({ requestedPlotId: 'home' });
    await flushPromises();
    expect(wrapper.text()).toContain('Сейчас нет подходящих работ по погоде.');
    const openHeader = groupButton(wrapper, 'Подходящее время');
    expect(openHeader.text()).toContain('0');
    expect(openHeader.classes('monthly-plan__group-title--accent')).toBe(false);
  });

  it('shows progress for the whole month before loading remaining pages', async () => {
    const repository = new MockGardenRepository(now);
    const late = await repository.createTask({
      plotId: 'dacha',
      title: 'Inspect the garden fence',
      date: '2026-05-31',
    });
    await repository.completeTask(late.id, {
      performedAt: '2026-05-31T08:00:00Z',
    });
    const readSummary = vi.spyOn(repository, 'getMonthlyPlanSummary');
    const wrapper = await mountTasks(repository, 'dacha');

    expect(readSummary).toHaveBeenCalledExactlyOnceWith('dacha', '2026-05');
    await groupButton(wrapper, 'Подходящее время').trigger('click');
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();
    expect(wrapper.findAll('section [role="listitem"]')).toHaveLength(101);
    expect(wrapper.text()).not.toContain(late.title);
    const progress = wrapper.get(progressIndicator);
    expect(progress.attributes('aria-valuetext')).toBe('Выполнено 1 из 110');
    expect(
      wrapper
        .getComponent(MonthlyProgress)
        .getComponent(VProgressLinear)
        .props('chunkCount'),
    ).toBe(110);
    expect(wrapper.text()).toMatch(/0,9\s*%/);
  });

  it('shows the empty month without a progress indicator or groups', async () => {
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
    expect(
      wrapper.findAll('section button.v-expansion-panel-title'),
    ).toHaveLength(0);
  });

  it('validates treatment fields, hides completed treatment and shows history snackbar without undo', async () => {
    const repository = new MockGardenRepository(now);
    const save = vi
      .spyOn(repository, 'completeTask')
      .mockRejectedValueOnce(new Error('Offline'));
    const wrapper = await mountTasks(repository, 'dacha');
    await groupButton(wrapper, 'Ожидают погоды').trigger('click');
    await flushPromises();
    expect(wrapper.find('a[href="/tasks/system-treat-apples"]').exists()).toBe(
      true,
    );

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
    expect(wrapper.find('a[href="/tasks/system-treat-apples"]').exists()).toBe(
      false,
    );
    expect(groupButton(wrapper, 'Ожидают погоды').text()).toContain('0');

    const snackbar = body.get('.v-snackbar');
    expect(snackbar.find('.v-snackbar__timer').exists()).toBe(true);
    expect(snackbar.text()).toContain('Задача перемещена в историю ухода');
    expect(snackbar.text()).not.toContain('Отменить');
    expect(
      snackbar.find('button[aria-label="Закрыть уведомление"]').exists(),
    ).toBe(true);
    const historyLink = snackbar.get<HTMLAnchorElement>(
      'a[href="/plots/dacha/history"]',
    );
    await historyLink.trigger('click');
    await new Promise((resolve) => setTimeout(resolve, 0));
    await flushPromises();
    expect(wrapper.vm.$router.currentRoute.value.fullPath).toBe(
      '/plots/dacha/history',
    );
    expect(body.find('.v-snackbar').exists()).toBe(false);
  });

  it('shows 100% progress and three zero-count groups when every task is completed', async () => {
    const repository = new MockGardenRepository(now);
    const finish = repository.completeTask.bind(repository);
    const deferred = Promise.withResolvers<undefined>();
    const save = vi
      .spyOn(repository, 'completeTask')
      .mockImplementation(async (id, input) => {
        await deferred.promise;
        return finish(id, input);
      });
    const readSummary = vi.spyOn(repository, 'getMonthlyPlanSummary');
    const wrapper = await mountTasks(repository, 'home');
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();

    expect(wrapper.find('a[href="/tasks/system-feed-beds"]').exists()).toBe(
      true,
    );
    await wrapper.vm.$router.push('/tasks/system-feed-beds');
    await flushPromises();
    const dialog = await openCompleteConfirmation(wrapper);
    const confirmButton = dialogButton(dialog, 'Подтвердить');
    confirmButton.element.click();
    confirmButton.element.click();
    await flushPromises();
    expect(save).toHaveBeenCalledExactlyOnceWith('system-feed-beds', {
      performedAt: '2026-04-30T21:00:00Z',
    });
    expect(confirmButton.element.disabled).toBe(true);
    expect(wrapper.get(progressIndicator).attributes('aria-valuenow')).toBe(
      '0',
    );
    expect(readSummary).toHaveBeenCalledTimes(1);

    deferred.resolve(undefined);
    await flushPromises();

    expect(new DOMWrapper(document.body).find('[role="dialog"]').exists()).toBe(
      false,
    );
    expect(wrapper.find('a[href="/tasks/system-feed-beds"]').exists()).toBe(
      false,
    );
    expect(wrapper.get(progressIndicator).attributes('aria-valuenow')).toBe(
      '1',
    );
    expect(wrapper.text()).toMatch(/100\s*%/);
    expect(groupButton(wrapper, 'Подходящее время').text()).toContain('0');
    expect(groupButton(wrapper, 'Ожидают погоды').text()).toContain('0');
    expect(groupButton(wrapper, 'В любую погоду').text()).toContain('0');
    expect(
      groupButton(wrapper, 'Подходящее время').classes(
        'monthly-plan__group-title--accent',
      ),
    ).toBe(false);
    expect(readSummary).toHaveBeenLastCalledWith('home', '2026-05');

    const body = new DOMWrapper(document.body);
    expect(body.text()).toContain('Задача перемещена в историю ухода');
    expect(await repository.getCareRecords('home')).toHaveLength(1);
  });

  it('ignores an outdated summary refresh that resolves after a newer completion summary', async () => {
    const repository = new MockGardenRepository(now);
    const wrapper = await mountTasks(repository, 'dacha');
    const lateRead = Promise.withResolvers<MonthlyPlanSummary>();
    vi.spyOn(repository, 'getMonthlyPlanSummary').mockReturnValueOnce(
      lateRead.promise,
    );
    await wrapper.vm.$router.push('/tasks/system-prune-apples');
    await flushPromises();
    let dialog = await openCompleteConfirmation(wrapper);
    await dialogButton(dialog, 'Подтвердить').trigger('click');
    await flushPromises();
    expect(wrapper.find(progressIndicator).exists()).toBe(false);
    const firstSummary = await repository.getMonthlyPlanSummary(
      'dacha',
      '2026-05',
    );

    await wrapper.vm.$router.push('/tasks/system-prune-currants');
    await flushPromises();
    dialog = await openCompleteConfirmation(wrapper);
    await dialogButton(dialog, 'Подтвердить').trigger('click');
    await flushPromises();
    lateRead.resolve(firstSummary);
    await flushPromises();

    expect(wrapper.get(progressIndicator).attributes('aria-valuenow')).toBe(
      '2',
    );
  });

  it('retries a failed progress refresh without replacing the loaded plan', async () => {
    const repository = new MockGardenRepository(now);
    const wrapper = await mountTasks(repository, 'dacha');
    await groupButton(wrapper, 'Подходящее время').trigger('click');
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();
    const readSummary = vi
      .spyOn(repository, 'getMonthlyPlanSummary')
      .mockRejectedValueOnce(new Error('Progress unavailable'));
    await wrapper.vm.$router.push('/tasks/system-prune-apples');
    await flushPromises();
    const dialog = await openCompleteConfirmation(wrapper);
    await dialogButton(dialog, 'Подтвердить').trigger('click');
    await flushPromises();

    expect(wrapper.find(progressIndicator).exists()).toBe(false);
    const alert = wrapper.get('section [role="alert"]');
    expect(alert.text()).toBe('Не удалось обновить месячный план.');
    expect(wrapper.findAll('section [role="listitem"]')).toHaveLength(101);
    const retry = wrapper
      .findAll('section button')
      .find((button) => button.text() === 'Повторить');
    if (!retry) throw new Error('Missing retry button');
    await retry.trigger('click');
    await flushPromises();

    expect(readSummary).toHaveBeenLastCalledWith('dacha', '2026-05');
    expect(wrapper.get(progressIndicator).attributes('aria-valuetext')).toBe(
      'Выполнено 1 из 109',
    );
    expect(wrapper.find('.monthly-plan__pagination').exists()).toBe(true);
  });

  it('allows a completion retry from the confirmation dialog after a failure', async () => {
    const repository = new MockGardenRepository(now);
    const save = vi
      .spyOn(repository, 'completeTask')
      .mockRejectedValueOnce(new Error('Offline'));
    const wrapper = await mountTasks(repository, 'home');
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();
    await wrapper.vm.$router.push('/tasks/system-feed-beds');
    await flushPromises();
    const dialog = await openCompleteConfirmation(wrapper);
    const confirmButton = dialogButton(dialog, 'Подтвердить');
    await confirmButton.trigger('click');
    await flushPromises();
    const body = new DOMWrapper(document.body);
    expect(body.get('[role="alert"]').text()).toContain(
      'Не удалось отметить задачу выполненной',
    );
    expect(wrapper.find('a[href="/tasks/system-feed-beds"]').exists()).toBe(
      true,
    );
    expect(confirmButton.element.disabled).toBe(false);
    await confirmButton.trigger('click');
    await flushPromises();
    expect(save).toHaveBeenCalledTimes(2);
    expect(body.find('[role="dialog"]').exists()).toBe(false);
    expect(wrapper.find('a[href="/tasks/system-feed-beds"]').exists()).toBe(
      false,
    );
  });

  it('shows a linked plant below the task title in the plan and in the details header', async () => {
    const wrapper = await mountTasks(new MockGardenRepository(now), 'dacha');
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();
    const link = wrapper.get<HTMLAnchorElement>(
      'a[href="/tasks/system-prune-apples"]',
    );
    expect(link.findAll('span.d-block').map((part) => part.text())).toEqual([
      'Обрезать сухие ветви яблони',
      'Яблоня Антоновка · у забора',
    ]);
    await wrapper.vm.$router.push(link.element.pathname);
    await flushPromises();

    const details = wrapper.getComponent(TaskDetails);
    expect(link.text()).not.toContain('Моя задача');
    expect(details.text()).not.toContain('Моя задача');
    const header = details.get('header');
    expect(details.findAll('h1')).toHaveLength(1);
    expect(header.get('h1').text()).toBe('Обрезать сухие ветви яблони');
    expect(header.get('p').text()).toBe('Дача · Яблоня Антоновка · у забора');
    expect(header.findAll('a, button')).toHaveLength(1);
    expect(details.get('section').attributes('aria-labelledby')).toBe(
      header.get('h1').attributes('id'),
    );
    expect(details.get('section').text()).toContain('Удалите сухие');
    expect(details.text()).not.toContain('Подходящее время');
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
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();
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
    const dialog = await openCompleteConfirmation(wrapper);
    await dialogButton(dialog, 'Подтвердить').trigger('click');
    await flushPromises();
    const snackbar = new DOMWrapper(document.body).get('.v-snackbar');
    expect(snackbar.text()).toContain('Моя задача');
    expect(snackbar.get('a[href="/plots/home/history"]').text()).toBe(
      'историю ухода',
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
    const readSummary = vi.spyOn(repository, 'getMonthlyPlanSummary');
    const wrapper = await mountTasks(repository);

    expect(wrapper.text()).toContain('У вас пока нет участков');
    expect(wrapper.get('a[href="/garden"]').text()).toBe('Мой сад');
    expect(readSummary).not.toHaveBeenCalled();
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
    await groupButton(wrapper, 'В любую погоду').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Подкормить грядки для будущих посадок');
  });

  it('opens the requested plot and switches the location, weather and plan', async () => {
    const repository = new MockGardenRepository(now);
    const readSummary = vi.spyOn(repository, 'getMonthlyPlanSummary');
    const wrapper = await mountTasks(repository, 'home');

    expect(wrapper.get('button[aria-pressed="true"]').text()).toBe('Дом');
    expect(wrapper.text()).toContain('Воронеж, Железнодорожный район');
    expect(wrapper.text()).toContain('+16 °C');
    expect(wrapper.text()).toContain('Задачи на май');
    expect(readSummary).toHaveBeenCalledExactlyOnceWith('home', '2026-05');
    expect(wrapper.text()).not.toContain('Первичная обработка груш');
    await groupButton(wrapper, 'Подходящее время').trigger('click');
    await flushPromises();

    await wrapper.get('button[aria-pressed="false"]').trigger('click');
    expect(wrapper.getComponent(MonthlyTasks).emitted('selectPlot')).toEqual([
      ['dacha'],
    ]);
    await wrapper.setProps({ requestedPlotId: 'dacha' });
    await flushPromises();

    expect(wrapper.get('button[aria-pressed="true"]').text()).toBe('Дача');
    expect(wrapper.text()).toContain('Новая Усмань');
    expect(wrapper.text()).toContain('+18 °C');
    expect(wrapper.text()).toContain('Первичная обработка груш');
    expect(wrapper.text()).not.toContain(
      'Подкормить грядки для будущих посадок',
    );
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
    const readSummary = vi.spyOn(repository, 'getMonthlyPlanSummary');
    const wrapper = await mountTasks(repository, localPlot.id);

    expect(wrapper.text()).toContain('Задачи на апрель');
    expect(readSummary).toHaveBeenCalledExactlyOnceWith(
      localPlot.id,
      '2026-04',
    );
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
    const seededSummary = await repository.getMonthlyPlanSummary(
      'dacha',
      '2026-05',
    );
    const latePlan = Promise.withResolvers<MonthlyPlanSummary>();
    const lateWeather = Promise.withResolvers<WeatherForecast | null>();
    vi.spyOn(repository, 'getMonthlyPlanSummary').mockImplementationOnce(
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
    latePlan.resolve(seededSummary);
    lateWeather.resolve({ condition: 'sunny', temperature: 99 });
    await flushPromises();

    expect(wrapper.text()).toContain('Погода пока недоступна');
    expect(groupButton(wrapper, 'В любую погоду').text()).toContain('1');
    expect(wrapper.text()).not.toContain('Первичная обработка груш');
    expect(wrapper.text()).not.toContain('99 °C');
  });

  it('retries a failed plan read while keeping the weather visible', async () => {
    const repository = new MockGardenRepository(now);
    vi.spyOn(repository, 'getMonthlyPlanSummary').mockRejectedValueOnce(
      new Error('Plan unavailable'),
    );
    const wrapper = await mountTasks(repository, 'dacha');

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Не удалось загрузить задачи',
    );
    expect(wrapper.text()).toContain('+18 °C');
    await wrapper.get('section button:not([aria-label])').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(groupButton(wrapper, 'Подходящее время').text()).toContain('1');
    await groupButton(wrapper, 'Подходящее время').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Первичная обработка груш');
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

  it('shows a global error, retries the draft and adds the user task to any-weather', async () => {
    const repository = new MockGardenRepository(now);
    const createTask = vi
      .spyOn(repository, 'createTask')
      .mockRejectedValueOnce(new Error('Save unavailable'));
    const readSummary = vi.spyOn(repository, 'getMonthlyPlanSummary');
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
    expect(readSummary).toHaveBeenCalledTimes(1);

    await dialog.get('form').trigger('submit');
    await flushPromises();
    expect(createTask).toHaveBeenCalledTimes(2);
    expect(createTask).toHaveBeenLastCalledWith({
      plotId: 'dacha',
      title: 'Подготовить садовый инструмент',
      date: '2026-05-10',
    });
    expect(readSummary).toHaveBeenLastCalledWith('dacha', '2026-05');
    expect(wrapper.get(progressIndicator).attributes('aria-valuemax')).toBe(
      '110',
    );
    expect(groupButton(wrapper, 'В любую погоду').text()).toContain('108');
    expect(
      wrapper
        .findAll('section [role="listitem"]')
        .slice(0, 3)
        .map((row) => [
          row.get('time').attributes('datetime'),
          row.get('a span.d-block').text(),
        ]),
    ).toEqual([
      ['2026-05-05', 'Обрезать сухие ветви яблони'],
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

  it('shows a newly added task beyond the first page of any-weather once', async () => {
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
    expect(rows).toHaveLength(108);
    expect(
      rows.filter((row) => row.get('a span.d-block').text() === title),
    ).toHaveLength(1);
    expect(rows.at(-1)?.get('time').attributes('datetime')).toBe('2026-05-29');
  });

  it('shows unavailable forecast retry while keeping all three groups accessible', async () => {
    let intervals = [
      { start: '2026-04-30T21:00:00Z', end: '2026-04-30T22:00:00Z' },
      {
        start: '2026-04-30T22:00:00Z',
        end: '2026-05-01T03:00:00Z',
        precipitationMm: 0,
        temperatureC: 18,
        windMs: 2,
      },
    ];
    const repository = new MockGardenRepository(now, () => intervals);
    const wrapper = await mountTasks(repository, 'dacha');

    expect(wrapper.text()).toContain(
      'Прогноз для рекомендаций пока недоступен.',
    );
    const openHeader = groupButton(wrapper, 'Подходящее время');
    expect(openHeader.text()).toContain('0');
    expect(openHeader.classes('monthly-plan__group-title--accent')).toBe(false);
    expect(groupButton(wrapper, 'Ожидают погоды').text()).toContain('2');
    expect(groupButton(wrapper, 'В любую погоду').text()).toContain('107');
    await groupButton(wrapper, 'Ожидают погоды').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Первичная обработка груш');

    intervals = [
      {
        start: '2026-04-30T21:00:00Z',
        end: '2026-05-01T03:00:00Z',
        precipitationMm: 0,
        temperatureC: 18,
        windMs: 2,
      },
    ];
    const retry = wrapper
      .findAll('button')
      .find((button) => button.text() === 'Повторить');
    if (!retry) throw new Error('Missing forecast retry action');
    await retry.trigger('click');
    await flushPromises();

    expect(wrapper.text()).not.toContain(
      'Прогноз для рекомендаций пока недоступен.',
    );
    expect(groupButton(wrapper, 'Подходящее время').text()).toContain('1');
    expect(
      groupButton(wrapper, 'Подходящее время').classes(
        'monthly-plan__group-title--accent',
      ),
    ).toBe(true);
  });

  it('shows interval waiting status, updates after a newer manual record, and keeps completion accessible', async () => {
    const repository = new MockGardenRepository(now);
    const wrapper = await mountTasks(repository, 'dacha');

    expect(groupButton(wrapper, 'Подходящее время').text()).toContain('1');
    expect(groupButton(wrapper, 'Ожидают погоды').text()).toContain('1');
    await groupButton(wrapper, 'Ожидают погоды').trigger('click');
    await flushPromises();
    expect(wrapper.find('a[href="/tasks/system-treat-apples"]').exists()).toBe(
      true,
    );

    await wrapper.vm.$router.push('/tasks/system-treat-apples');
    await flushPromises();
    const details = wrapper.getComponent(TaskDetails);
    expect(details.text()).toContain('Проверка интервала');
    expect(details.text()).toContain(
      'Минимальный интервал после предыдущей обработки ещё не завершился.',
    );
    expect(details.text()).toContain(
      'Не раньше 4 мая, 10:45 (по времени участка)',
    );
    expect(details.text()).toContain('Ближайшее подходящее окно: 5–7 мая');
    expect(details.text()).not.toContain('00:00');
    expect(details.text()).toContain('Перед работой проверьте инструкцию');
    expect(details.find('button').text()).toBe('Отметить выполненной');

    await repository.createCareRecord('dacha', {
      type: 'treatment',
      performedDate: '2026-04-22',
      plantId: 'apple-antonovka',
      productName: 'Скор',
      dosage: '2 мл на 10 л воды',
    });

    await wrapper.vm.$router.push('/tasks');
    await flushPromises();
    await wrapper.vm.$router.push('/tasks/system-treat-apples');
    await flushPromises();
    const updatedDetails = wrapper.getComponent(TaskDetails);
    expect(
      updatedDetails.get('.task-details__interval .font-weight-medium').text(),
    ).toBe('Не раньше 7 мая');
    expect(updatedDetails.text()).toContain('Ближайшее подходящее окно: 7 мая');
    expect(updatedDetails.text()).not.toContain('00:00');
  });

  it('places repeat treatment in weather-open when allowed and shows insufficient data when history cannot be verified', async () => {
    const readyNow = new Date('2026-05-05T06:00:00Z');
    vi.setSystemTime(readyNow);
    const readyRepo = new MockGardenRepository(readyNow);
    const readyWrapper = await mountTasks(readyRepo, 'dacha');
    expect(groupButton(readyWrapper, 'Подходящее время').text()).toContain('2');
    expect(groupButton(readyWrapper, 'Ожидают погоды').text()).toContain('0');
    await groupButton(readyWrapper, 'Подходящее время').trigger('click');
    await flushPromises();
    expect(
      readyWrapper.find('a[href="/tasks/system-treat-apples"]').exists(),
    ).toBe(true);

    await readyWrapper.vm.$router.push('/tasks/system-treat-apples');
    await flushPromises();
    const readyDetails = readyWrapper.getComponent(TaskDetails);
    expect(readyDetails.text()).toContain('Подходящее время');
    expect(readyDetails.text()).toContain(
      'Минимальный интервал после предыдущей обработки выдержан.',
    );
    readyWrapper.unmount();

    const brokenRepo = new MockGardenRepository(readyNow, undefined, () => {
      throw new Error('History unavailable');
    });
    const brokenWrapper = await mountTasks(brokenRepo, 'dacha');
    expect(groupButton(brokenWrapper, 'Подходящее время').text()).toContain(
      '1',
    );
    expect(groupButton(brokenWrapper, 'Ожидают погоды').text()).toContain('1');
    await brokenWrapper.vm.$router.push('/tasks/system-treat-apples');
    await flushPromises();
    const brokenDetails = brokenWrapper.getComponent(TaskDetails);
    expect(brokenDetails.text()).toContain('Недостаточно данных');
    expect(brokenDetails.text()).toContain(
      'Не удалось проверить историю ухода участка.',
    );
    expect(brokenDetails.text()).toContain(
      'Перед работой проверьте инструкцию',
    );
    expect(brokenDetails.find('button').text()).toBe('Отметить выполненной');
  });

  it('formats next weather windows without midnight timestamps and preserves real hours', async () => {
    const repository = new MockGardenRepository(now);
    const originalGetTask = repository.getTask.bind(repository);
    const baseTask = await originalGetTask('system-treat-apples');
    if (!baseTask) throw new Error('Expected system-treat-apples task');

    const cases = [
      {
        start: '2026-05-06T07:45:00Z',
        end: '2026-05-07T21:00:00Z',
        expected:
          'Ближайшее подходящее окно: 6 мая, 10:45 – 7 мая по времени участка',
      },
      {
        start: '2026-05-07T07:45:00Z',
        end: '2026-05-07T21:00:00Z',
        expected:
          'Ближайшее подходящее окно: 7 мая, с 10:45 по времени участка',
      },
      {
        start: '2026-05-06T09:00:00Z',
        end: '2026-05-06T12:00:00Z',
        expected:
          'Ближайшее подходящее окно: 6 мая, 12:00–15:00 по времени участка',
      },
    ];

    for (const testCase of cases) {
      vi.spyOn(repository, 'getTask').mockResolvedValueOnce({
        ...baseTask,
        weatherWindow: undefined,
        careInterval: {
          status: 'waiting',
          reason: 'intervalActive',
          earliestAllowedAt: testCase.start,
          nextWeatherWindow: {
            start: testCase.start,
            end: testCase.end,
            reason: 'repeatTreatment',
          },
        },
      });
      const wrapper = await mountTasks(repository, 'dacha');
      await wrapper.vm.$router.push('/tasks/system-treat-apples');
      await flushPromises();
      const details = wrapper.getComponent(TaskDetails);
      expect(details.text()).toContain(testCase.expected);
      expect(details.text()).not.toContain('00:00');
      wrapper.unmount();
    }
  });
});
