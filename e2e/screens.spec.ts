/**
 * Проверка интерфейса: экраны открываются, сезон считается одной кнопкой,
 * обе раскладки собираются как задумано. Каждый тест оставляет скриншот.
 */
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';
import {
  matchDayButton,
  openReview,
  open,
  openSection,
  pickFilter,
  playLive,
  quickSim,
  resultCard,
  simMenu,
  stepFilter,
  toEvent,
  wholeSeason,
  pickRow,
  rowValue,
} from './nav.ts';

const MIN_TAP = 44;

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({
    path: `artifacts/screens/${info.project.name}/${name}.png`,
    fullPage: true,
  });
}

/** Сумма строки фактов матча: хозяева и гости. */
async function factTotal(page: Page, label: string): Promise<number> {
  const row = page.locator('.post__fact').filter({ has: page.getByText(label, { exact: true }) });
  const values = await row.locator('b').allInnerTexts();
  return values.reduce((sum, value) => sum + Number(value), 0);
}

/**
 * Карьера начинается из главного меню. Тренер остаётся по умолчанию, клуб —
 * верхний по репутации: остальные проверки ждут Ashford United.
 */
async function startCareer(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Новая карьера' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Новая карьера');
  await page.getByRole('button', { name: 'Выбрать клуб' }).click();
  await page.getByRole('button', { name: 'Начать карьеру' }).click();
}

/**
 * «Продолжить» до дня матча: по пути могут прийти письма — рынок и игроки
 * живут своей жизнью, и тест не должен зависеть от того, остановится ли время.
 */
async function toMatchDay(page: Page): Promise<void> {
  const quick = matchDayButton(page);
  for (let step = 0; step < 15 && !(await quick.isVisible()); step += 1) {
    await page.getByRole('button', { name: 'Продолжить' }).click();
  }
  await expect(quick).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // Проверки идут на мгновенном темпе: шаги симуляции по таймеру проверяет отдельный тест.
  await page.addInitScript(() => {
    if (localStorage.getItem('career.pref.tempo') === null) {
      localStorage.setItem('career.pref.tempo', 'instant');
    }
  });
  await page.goto('/');
  await startCareer(page);
  // Подсказка первого запуска перекрывает экран, поэтому закрывается до проверок.
  const onboarding = page.getByTestId('onboarding');
  await expect(onboarding).toBeVisible();
  await onboarding.getByRole('button', { name: 'Начать' }).click();
  await expect(onboarding).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('главное меню открывает создание карьеры с выбором клуба', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Карьера тренера');
  // Вне игры оболочка идёт без навигации: разделы открывать нечего.
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Продолжить' })).toBeDisabled();
  await shot(page, info, 'menu');

  await page.getByRole('button', { name: 'Новая карьера' }).click();
  const clubs = page.getByRole('group', { name: 'Клубы лиги' });
  const card = page.getByRole('complementary', { name: 'Выбранный клуб' });
  // Встроенная страна — три дивизиона, показан высший: сетка из 20 эмблем.
  await expect(clubs.getByRole('button')).toHaveCount(20);
  // Сверху высший дивизион по убыванию репутации: у первого задача совета тяжелее всех.
  await expect(clubs.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toContainText('тяжёлая');
  await clubs.getByRole('button').last().click();
  await expect(card).toContainText('посильная');

  await clubs.getByRole('button', { name: 'Whitmore Park' }).click();
  await expect(card).toContainText('Whitmore Park');
  await shot(page, info, 'new-career');

  // Второй шаг — тренер: строки «название — ◄ значение ►», как в FC.
  await card.getByRole('button', { name: 'Выбрать клуб' }).click();
  await page.getByRole('textbox', { name: 'Имя' }).fill('Иван Тренер');
  await pickFilter(page, 'Возраст', '51');
  await pickFilter(page, 'Национальность', 'Беларусь');
  await pickFilter(page, 'Стиль', 'атакующий');
  await shot(page, info, 'new-career-manager');

  await page.getByRole('button', { name: 'Начать карьеру' }).click();
  await expect(page.getByTestId('club-name')).toHaveText('Whitmore Park');

  await open(page, 'Совет');
  await expect(page.getByText('Иван Тренер')).toBeVisible();
  await expect(page.getByText('Беларусь · 51 год')).toBeVisible();

  // Стиль меняется по ходу карьеры: выбор сохраняется в состоянии тренера.
  const style = page.getByRole('button', { name: 'Стиль тренера: сменить значение' });
  await expect(style).toHaveText('атакующий');
  await pickFilter(page, 'Стиль тренера', 'защитный');
  await expect(style).toHaveText('защитный');
  await shot(page, info, 'career-manager');
});

test('«Продолжить» в меню возвращает карьеру из автосейва', async ({ page }) => {
  await quickSim(page);
  // Выход в меню и сохранения — в паузе: в хабе только кнопки, двигающие время.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('save-note')).toHaveText('автосохранение');
  await page.getByTestId('pause-menu').getByRole('button', { name: 'Выйти в главное меню' }).click();
  const proceed = page.getByRole('button', { name: 'Продолжить' });
  await expect(proceed).toBeEnabled();
  await proceed.click();
  await expect(page.getByText('тур 2 из 38')).toBeVisible();
});

test('хаб показывает клуб, место и следующий матч', async ({ page }, info) => {
  await expect(page.getByTestId('club-name')).toHaveText('Ashford United');
  // Центр: дата, ближайшее событие и мини-таблица в карусели карточек.
  await expect(page.getByTestId('next-event')).toContainText('Ashford United');
  await expect(page.getByTestId('season-note')).toContainText('тур 1 из 38');
  await shot(page, info, 'hub');
});

test('в день тура Центр ведёт к предматчу, вне его — нет', async ({ page }, info) => {
  // Карьера начинается в день первого тура: главная кнопка Центра — «К матчу», как Advance в FC.
  await matchDayButton(page).click();
  const briefing = page.getByTestId('briefing');
  await expect(briefing).toBeVisible();
  await expect(briefing.getByText(/^Предматч · тур 1, 1 августа · (дома|в гостях) против /)).toBeVisible();
  await expect(briefing.getByText('Не сыграют').first()).toBeVisible();
  await expect(briefing.getByText('Полузащита').first()).toBeVisible();
  await shot(page, info, 'briefing');

  // Клавиша быстрой симуляции работает только на предматче, где видна сводка.
  await open(page, 'Таблица');
  await page.keyboard.press('KeyF');
  await open(page, 'Хаб');
  await expect(page.getByText('тур 1 из 38')).toBeVisible();

  await quickSim(page);
  await expect(page.getByText('тур 2 из 38')).toBeVisible();
  await expect(briefing).toHaveCount(0);
  await expect(matchDayButton(page)).toHaveCount(0);
});

test('навигация открывает все экраны', async ({ page }, info) => {
  for (const [tab, heading] of [
    ['Почта', 'Почта'],
    ['Таблица', 'Таблица'],
    ['Календарь', 'Календарь'],
    ['Состав', 'Игроки'],
    ['Тренировки', 'Развитие'],
    ['Трансферы', 'Поиск игроков'],
    ['Турниры', 'Турниры'],
    ['Сезон', 'Итоги сезона'],
    ['Совет', 'Моя карьера'],
    ['Задачи', 'Задачи'],
    ['Финансы', 'Финансы'],
    ['Академия', 'Молодёжный состав'],
    ['Молодёжные скауты', 'Молодёжные скауты'],
  ] as const) {
    await open(page, tab);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  }
  await open(page, 'Хаб');
  await expect(page.getByTestId('club-name')).toHaveText('Ashford United');
  await open(page, 'Таблица');
  await expect(page.getByRole('row')).toHaveCount(21);
  await shot(page, info, 'table-empty');
});

test('сезон симулируется кнопкой «До события»', async ({ page }, info) => {
  // «До события» играет туры, пока не придёт предложение, окно, травма основы или дедлайн.
  await toEvent(page);
  const stop = page.getByTestId('stop-note');
  await expect(stop).toBeVisible();
  await expect(stop).not.toHaveText('Сезон завершён: впереди межсезонье');
  await expect(page.getByText(/^Сегодня 1 августа 2026 · /)).toHaveCount(0);

  // Прыжок через несколько матчей показывает их все: исход, соперник, турнир, счёт.
  // В трансферное окно прыжки короткие (предложения по игрокам), после него — длиннее.
  const jump = page.getByTestId('jump-summary');
  for (let press = 0; press < 20 && !(await jump.isVisible()); press += 1) {
    await toEvent(page);
  }
  await expect(jump).toBeVisible();
  expect(await jump.getByRole('listitem').count()).toBeGreaterThan(1);
  await expect(jump.getByRole('listitem').first()).toContainText(/\d+:\d+/);
  await shot(page, info, 'hub-jump');

  // Следующий прыжок не повторяет матчи, которые этот уже показал.
  const seen = await jump.getByRole('listitem').allTextContents();
  await toEvent(page);
  for (let press = 0; press < 20 && !(await jump.isVisible()); press += 1) {
    await toEvent(page);
  }
  for (const row of await jump.getByRole('listitem').allTextContents()) expect(seen).not.toContain(row);

  await wholeSeason(page);
  await expect(page.getByTestId('season-note').filter({ hasText: 'сезон завершён' })).toBeVisible();
  await expect(stop).toHaveText('Сезон завершён: впереди межсезонье');
  await expect(page.getByText(/^Сегодня 31 мая 2027 · /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Продолжить' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Новый сезон' })).toBeEnabled();
  await expect(await simMenu(page, 'До события')).toBeDisabled();
  await page.keyboard.press('Escape');
  await shot(page, info, 'hub-finished');

  await open(page, 'Таблица');
  const played = page.getByRole('row').nth(1).getByRole('cell').nth(2);
  await expect(played).toHaveText('38');
  await shot(page, info, 'table-finished');
});

test('один тур двигает календарь и таблицу', async ({ page }, info) => {
  await quickSim(page);
  await expect(page.getByText('тур 2 из 38')).toBeVisible();

  await open(page, 'Календарь');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Календарь');
  await expect(page.getByText('Август 2026 · сегодня 1 августа')).toBeVisible();
  // Сезон начинается в августе: раньше листать некуда.
  await expect(page.getByRole('button', { name: 'Назад' })).toBeDisabled();
  await expect(page.getByText('Тур 2 из 38 · 8 августа')).toBeVisible();

  // Клетка сыгранного тура открывает его матчи.
  await page.getByRole('button', { name: /^1 августа, сегодня, матч, тур 1/ }).click();
  await expect(page.getByText('Тур 1 из 38 · 1 августа')).toBeVisible();
  const round = page.getByRole('table', { name: 'Матчи тура 1' });
  await expect(round.getByRole('row').nth(1).getByRole('cell').nth(1)).toHaveText(/^\d+:\d+$/);
  await expect(page.getByText('дедлайн', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Вперёд' }).click();
  await expect(page.getByText('Сентябрь 2026 · сегодня 1 августа')).toBeVisible();
  await page.getByRole('button', { name: 'Сегодня' }).click();
  await expect(page.getByText('Август 2026 · сегодня 1 августа')).toBeVisible();
  await shot(page, info, 'calendar');
});

test('живой матч идёт по минутам и закрывается в тур', async ({ page }, info) => {
  await playLive(page);
  // Матч занимает экран целиком: разделы сезона открывать нельзя.
  await expect(page.getByRole('navigation')).toHaveCount(0);
  const clock = page.getByTestId('live-clock');
  // Матч начался сам: первая минута уже могла пойти, пока жали паузу.
  await expect(clock).toHaveText(/^[01]'$/);
  await expect(page.getByRole('button', { name: 'Закрыть матч' })).toBeDisabled();

  const minute = page.getByRole('button', { name: 'Минута' });
  await minute.click();
  await minute.click();
  await expect(clock).toHaveText("2'");
  await shot(page, info, 'live');

  // Перестройка по ходу матча: слоты на поле меняются вместе с формацией.
  await page.getByRole('button', { name: 'Замены и тактика' }).click();
  await pickFilter(page, 'Формация', '4-2-3-1');
  const slots = page.getByRole('table', { name: 'Состав на поле' });
  await expect(slots.getByRole('row')).toHaveCount(12);
  await expect(slots).toContainText('АПЗ');
  // Замена на паузе: выбранный запасной выходит, лимит уменьшается.
  await page.getByRole('button', { name: /^Заменить: / }).click();
  await expect(page.getByText('Осталось 2 замены')).toBeVisible();
  await shot(page, info, 'live-subs');
  // «Продолжить матч» возвращает ход, а не паузу.
  await page.getByRole('button', { name: 'Продолжить матч' }).click();
  await expect(page.getByRole('button', { name: 'Пауза', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Досимулировать' }).click();
  await expect(clock).toHaveText('Матч окончен');
  await expect(minute).toBeDisabled();
  await shot(page, info, 'live-finished');

  await page.getByRole('button', { name: 'Закрыть матч' }).click();
  // После финального свистка — итоги матча, «Продолжить» — в Центр.
  await expect(page.getByText('Игрок матча', { exact: true })).toBeVisible();
  await page.getByTestId('post-continue').click();
  await expect(page.getByTestId('club-name')).toHaveText('Ashford United');
  await expect(page.getByText('тур 2 из 38')).toBeVisible();
});

test('живой матч: команды и мяч двигаются, в гостях мы справа, удары — в ленте', async ({ page }, info) => {
  // Второй тур Ashford играет в гостях.
  await quickSim(page);
  await toMatchDay(page);
  await playLive(page);
  // Своя команда подчёркнута в табло справа — и на поле её половина правая.
  await expect(page.locator('.live__team').nth(1)).toHaveAttribute('data-own', '');
  const keeperX = async (side: 'live-home' | 'live-away') => {
    const box = await page.getByTestId(side).locator('.live__dot').first().boundingBox();
    return box?.x ?? 0;
  };
  expect(await keeperX('live-home')).toBeLessThan(await keeperX('live-away'));

  const spots = () =>
    page.locator('.live__dot').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('transform')).join());
  const before = await spots();
  await page.getByRole('button', { name: /^Скорость/ }).click();
  await page.getByRole('button', { name: /^Скорость/ }).click();
  await page.getByRole('button', { name: 'Играть', exact: true }).click();
  await expect(page.getByTestId('live-clock')).toHaveText("6'", { timeout: 20_000 });
  expect(await spots()).not.toBe(before);
  await page.getByRole('button', { name: 'Пауза', exact: true }).click();

  await page.getByRole('button', { name: 'Досимулировать' }).click();
  const feed = page.getByRole('list', { name: 'Лента матча' });
  await expect(feed.locator('[data-kind=saved], [data-kind=wide], [data-kind=blocked]').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Игроки' }).click();
  await expect(page.getByRole('table', { name: 'Ваши игроки на поле' }).getByRole('row')).toHaveCount(12);
  await shot(page, info, 'live-players');
});

test('лента матча появляется после тура', async ({ page }, info) => {
  // До первого тура карточки последнего матча в Центре нет.
  await expect(page.getByRole('button', { name: 'Итоги матча' })).toHaveCount(0);

  await quickSim(page);
  await open(page, 'Матч');

  await expect(page.getByText(/^Тур 1 · /)).toBeVisible();
  const facts = page.getByRole('region', { name: 'Факты матча' });
  await expect(facts).toContainText(/\d+%Владение\d+%/);
  await expect(facts).toContainText(/\d+Удары\d+/);
  await expect(page.getByText(/^\d+:\d+$/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Предыдущий' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Следующий' })).toBeDisabled();

  // Послематч: игрок матча и оценки обеих команд по 11+ игроков.
  await expect(page.getByText('Игрок матча', { exact: true })).toBeVisible();
  const home = page.getByRole('table', { name: /^Оценки игроков / }).first();
  expect(await home.getByRole('row').count()).toBeGreaterThanOrEqual(12);
  await expect(home.getByRole('row').nth(1).getByRole('cell').last()).toHaveText(/^\d+,\d$/);
  await expect(page.getByRole('region', { name: 'Игрок матча' })).toContainText(/\d,\d/);
  await shot(page, info, 'match');

  await open(page, 'Хаб');
  await expect(page.getByText('Игрок матча', { exact: true })).toBeVisible();
});

test('бомбардиры лиги заполняются за сезон', async ({ page }, info) => {
  await wholeSeason(page);
  await open(page, 'Таблица');

  // Бомбардиры — вторая вкладка экрана «Таблица», как Standings → Top Scorers в FC.
  await page.getByRole('navigation', { name: 'Вкладки экрана' }).getByRole('button', { name: 'Бомбардиры' }).click();
  const scorers = page.getByRole('table', { name: 'Лучшие бомбардиры лиги' });
  await expect(scorers.getByRole('row')).toHaveCount(11);

  const goals = await scorers.getByRole('row').nth(1).getByRole('cell').nth(4).innerText();
  expect(Number(goals)).toBeGreaterThanOrEqual(15);
  await shot(page, info, 'scorers');
});

test('состав показывает расстановку, основу и стоимость', async ({ page }, info) => {
  await open(page, 'Состав');
  // «Игроки»: 25 строк с шапкой, основа и запас помечены у строк.
  const list = page.getByRole('table', { name: /^Состав клуба / });
  await expect(list.getByRole('row')).toHaveCount(26);
  await expect(list.locator('tr[data-lineup="xi"]')).toHaveCount(11);
  await expect(list.locator('tr[data-lineup="bench"]')).toHaveCount(7);
  // Выбранная строка раскрывает меню действий тремя группами.
  await list.getByRole('row').nth(2).getByRole('cell').nth(3).click();
  await expect(page.getByRole('menu', { name: /^Действия: / })).toBeVisible();
  await shot(page, info, 'squad');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: /^Действия: / })).toHaveCount(0);

  // Расстановка — 11 слотов на поле в «Управлении командой».
  await open(page, 'Управление командой');
  const pitch = page.getByRole('region', { name: /^Расстановка клуба / });
  await expect(pitch.getByRole('button')).toHaveCount(11);
  await shot(page, info, 'team');
});

test('экран игрока открывается из состава и матча, Esc закрывает', async ({ page }, info) => {
  const panel = page.getByTestId('player-panel');
  await quickSim(page);
  await open(page, 'Состав');
  const first = page.getByRole('table', { name: /^Состав клуба / }).locator('.player-link').first();
  const name = (await first.getAttribute('aria-label')) ?? '';
  await first.click();
  await expect(panel.getByRole('heading', { name })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Атрибуты' })).toBeVisible();
  await expect(panel.getByText('средняя', { exact: true })).toBeVisible();
  await shot(page, info, 'player');
  // Подвкладки листаются L1/R1 (Q/E), соседи по составу — ◄ ►.
  await page.keyboard.press('KeyE');
  await page.keyboard.press('KeyE');
  await expect(panel.getByRole('heading', { name: 'Оценки за сезон' })).toBeVisible();
  await shot(page, info, 'player-stats');
  await panel.getByRole('button', { name: 'Следующий игрок' }).click();
  await expect(panel.getByRole('heading', { name })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await expect(panel).toBeHidden();

  await open(page, 'Матч');
  await page.getByRole('table', { name: /^Оценки игроков / }).first().locator('.player-link').first().click();
  await expect(panel.getByText('Последние оценки')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('контракт своего игрока продлевается переговорами', async ({ page }, info) => {
  await open(page, 'Состав');
  await page.getByRole('navigation', { name: 'Вкладки экрана' }).getByRole('button', { name: 'Контракты' }).click();
  const squad = page.getByRole('table', { name: /^Состав клуба / });
  await expect(squad.getByRole('columnheader', { name: 'Контракт' })).toBeVisible();
  const first = squad.locator('.player-link').first();
  const name = (await first.getAttribute('aria-label')) ?? '';
  await first.click();
  const panel = page.getByTestId('player-panel');
  await panel.getByRole('button', { name: 'Продлить контракт' }).click();

  const contract = page.getByTestId('contract-panel');
  // Скупое предложение — отказ с запросом, затем условия по запросу подписываются.
  await contract.getByRole('spinbutton', { name: /Зарплата в неделю/ }).fill('1000');
  await contract.getByRole('button', { name: 'Продлить контракт' }).click();
  await expect(contract.getByTestId('contract-note')).toContainText('Игрок просит');
  const demand = await contract.getByTestId('contract-demand').getAttribute('data-amount');
  await contract.getByRole('spinbutton', { name: /Зарплата в неделю/ }).fill(demand ?? '0');
  await contract.getByRole('button', { name: 'Срок: следующее значение' }).click();
  await contract.getByRole('button', { name: 'Продлить контракт' }).click();
  await expect(contract.getByTestId('contract-note')).toHaveText('Контракт подписан');
  await shot(page, info, 'contract');
  await contract.getByRole('button', { name: 'Закрыть' }).click();
  await page.keyboard.press('Escape');

  const row = squad.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('до 5');
});

test('свободный агент подписывается в любой день без суммы клубу', async ({ page }, info) => {
  // Стартовые контракты длятся от двух сезонов: пул наполняется со второго межсезонья.
  test.setTimeout(180_000);
  for (let season = 2; season <= 3; season += 1) {
    await open(page, 'Хаб');
    await wholeSeason(page);
    await open(page, 'Сезон');
    await page.getByRole('button', { name: 'Начать новый сезон' }).click();
    await expect(page.getByText(`сезон ${season} · тур 1 из 38`)).toBeVisible();
  }

  await open(page, 'Свободные агенты');
  const { card, name } = await resultCard(page);
  await card.click();
  await page.getByRole('button', { name: 'Подписать', exact: true }).click();

  const contract = page.getByTestId('contract-panel');
  await expect(contract).toContainText('Свободный агент: без клуба');
  const demand = await contract.getByTestId('contract-demand').getAttribute('data-amount');
  await contract.getByRole('spinbutton', { name: /Зарплата в неделю/ }).fill(demand ?? '0');
  await contract.getByRole('button', { name: 'Подписать агента' }).click();
  const signing = page.getByTestId('signing-card');
  await expect(signing).toContainText('Свободный агент подписан');
  await expect(signing).toContainText('Бесплатно');
  await expect(contract).toBeHidden();
  await shot(page, info, 'free-agent');
  await signing.getByTestId('signing-continue').click();

  await expect(page.getByRole('group', { name: 'Результаты поиска' })).not.toContainText(name);
  await open(page, 'Состав');
  await expect(page.getByRole('table', { name: /^Состав клуба / })).toContainText(name);
});

test('финансы: выручка домашнего матча и перенос бюджета', async ({ page }, info) => {
  // Два тура: хотя бы один из них дома.
  for (let round = 0; round < 2; round += 1) {
    await open(page, 'Хаб');
    await toMatchDay(page);
    await quickSim(page);
  }
  await open(page, 'Финансы');
  // Подвкладки как в FC: Обзор · Операции · Бюджет.
  const subtab = (name: string) =>
    page.getByRole('navigation', { name: 'Вкладки экрана' }).getByRole('button', { name });
  await expect(page.getByRole('table', { name: 'Движение денег за сезон' })).toContainText('Выручка матчей');
  await shot(page, info, 'finance');
  await subtab('Операции').click();
  await expect(page.getByRole('table', { name: 'Последние записи' })).toContainText('выручка матча');

  await subtab('Бюджет').click();
  const wage = page.getByTestId('finance-wage');
  const transfer = page.getByTestId('finance-transfer');
  const wageBefore = await wage.innerText();
  const transferBefore = await transfer.innerText();
  await page.getByRole('button', { name: 'В ведомость' }).click();
  await expect(page.getByTestId('finance-note')).toHaveText('бюджет перенесён');
  await expect(wage).not.toHaveText(wageBefore);
  await expect(transfer).not.toHaveText(transferBefore);
  await shot(page, info, 'finance-budget');
  await subtab('Операции').click();
  await expect(page.getByRole('table', { name: 'Последние записи' })).toContainText('перенос бюджета');
});

test('совет ставит дополнительные задачи с прогрессом', async ({ page }, info) => {
  await open(page, 'Задачи');
  const goals = page.getByRole('list', { name: 'Задачи совета' });
  await expect(goals.getByRole('listitem')).toHaveCount(2);
  await expect(goals.getByRole('listitem').nth(0)).toContainText('высокая');
  await expect(goals.getByRole('listitem').nth(1)).toContainText('средняя');
  await shot(page, info, 'board-goals');
  await open(page, 'Почта');
  await page.getByText(/^Задача совета/).first().click();
  await expect(page.getByText(/в Офисе, на экране «Задачи»: от них тоже зависит доверие/).first()).toBeVisible();
  // Письмо ведёт на экран, о котором говорит.
  await page.getByTestId('letter-link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Задачи');

  // Первое письмо карьеры — приветствие совета, а не журнальная строка.
  await open(page, 'Почта');
  await page.getByText(/^Добро пожаловать в /).first().click();
  await expect(page.getByText(/Доверие совета: \d+/)).toHaveCount(0);
});

test('мораль объясняет себя: причины в карточке, атмосфера в составе', async ({ page }, info) => {
  for (let round = 0; round < 2; round += 1) {
    await open(page, 'Хаб');
    await toMatchDay(page);
    await quickSim(page);
  }
  await open(page, 'Состав');
  await expect(page.getByText(/атмосфера \d+/)).toBeVisible();
  const lineup = page.getByRole('table', { name: /^Состав клуба / }).locator('tr[data-lineup="xi"]').first();
  await lineup.locator('.player-link').click();
  const panel = page.getByTestId('player-panel');
  const reasons = panel.getByTestId('morale-reasons');
  await expect(reasons.getByRole('listitem').first()).toBeVisible();
  await expect(reasons).toContainText('регулярно играет');
  await shot(page, info, 'morale');
});

test('номера и черты видны, номер меняется на экране игрока', async ({ page }, info) => {
  const panel = page.getByTestId('player-panel');
  await quickSim(page);
  await open(page, 'Матч');
  await expect(page.locator('.shirt-number').first()).toHaveText(/^\d+$/);

  await open(page, 'Управление командой');
  await expect(page.locator('.pitch-fc .shirt-number[data-number="1"]')).toBeVisible();
  await open(page, 'Состав');
  const table = page.getByRole('table', { name: /^Состав клуба / });
  const links = table.locator('.player-link');
  // Черты есть не у каждого: ищем первого игрока с ними.
  let name = '';
  for (let i = 0; i < (await links.count()); i += 1) {
    name = (await links.nth(i).getAttribute('aria-label')) ?? '';
    await links.nth(i).click();
    if (await panel.getByTestId('player-traits').isVisible()) break;
    await page.keyboard.press('Escape');
  }
  const trait = panel.getByTestId('player-traits').getByRole('listitem').first();
  await expect(trait).toContainText(' — ');

  await panel.getByRole('combobox', { name: 'Номер' }).selectOption('77');
  await expect(panel.locator('.player-card .shirt-number')).toHaveText('77');
  await shot(page, info, 'player-number');
  await page.keyboard.press('Escape');
  await expect(table.getByRole('row').filter({ hasText: name }).locator('.shirt-number').first()).toHaveText('77');
});

test('перестановка в слоте и автосостав меняют силу линий', async ({ page }, info) => {
  await open(page, 'Управление командой');
  const strength = page.getByTestId('team-strength');
  const before = Number(await strength.innerText());

  // Форварда меняют на вратаря со скамейки: сила обязана просесть.
  const pitch = page.getByRole('region', { name: /^Расстановка клуба / });
  await pitch.getByRole('button', { name: / · ФРВ · / }).first().click();
  await page.locator('.benchcard').filter({ hasText: 'ВРТ' }).first().click();
  await expect(pitch.getByRole('button', { name: / · ФРВ · / }).first()).toBeVisible();
  await expect.poll(async () => Number(await strength.innerText())).toBeLessThan(before);
  const spoiled = Number(await strength.innerText());
  await shot(page, info, 'squad-spoiled');

  await page.getByRole('button', { name: 'Автосостав' }).click();
  await expect.poll(async () => Number(await strength.innerText())).toBeGreaterThan(spoiled);

  // Тактика — соседняя подвкладка: схемы листаются, расстановка следует за схемой.
  await page.getByRole('navigation', { name: 'Вкладки экрана' }).getByRole('button', { name: 'Тактика' }).click();
  await page.getByRole('button', { name: /^4-2-3-1/ }).click();
  await expect(page.getByRole('region', { name: 'Расстановка 4-2-3-1' })).toContainText('АПЗ');
  await shot(page, info, 'squad-tactics');
});

test('замены попадают в ленту матча', async ({ page }, info) => {
  await quickSim(page);
  await open(page, 'Матч');

  // Счётчик в фактах матча обязан совпадать с числом строк «замена» в ленте.
  const subs = await factTotal(page, 'Замены');
  await page.getByRole('tab', { name: 'Лента событий' }).click();
  await expect(page.getByText('замена', { exact: true })).toHaveCount(subs);
  await shot(page, info, 'match-subs');
});

test('тренировки меняют акцент, карточки копятся за сезон', async ({ page }, info) => {
  await open(page, 'Тренировки');
  const focus = page.getByRole('combobox', { name: 'Фокус клуба' });
  await expect(focus).toHaveValue('balanced');
  await focus.selectOption('recovery');
  await expect(focus).toHaveValue('recovery');
  const condition = () =>
    page.getByRole('navigation', { name: 'Вкладки экрана' }).getByRole('button', { name: 'Состояние состава' }).click();
  await condition();
  await expect(page.getByText('недоступно игроков: 0')).toBeVisible();
  await shot(page, info, 'training');

  await open(page, 'Хаб');
  await wholeSeason(page);
  await open(page, 'Тренировки');
  await condition();

  // За 38 туров состав обязан набрать жёлтые карточки хотя бы кому-то.
  const squad = page.getByRole('table', { name: /^Травмы и дисциплина клуба / });
  const rows = squad.getByRole('row');
  await expect(rows).toHaveCount(26);
  let yellows = 0;
  for (let i = 1; i < 26; i += 1) {
    yellows += Number(await rows.nth(i).getByRole('cell').nth(4).innerText());
  }
  expect(yellows).toBeGreaterThan(0);
  await shot(page, info, 'training-season');
});

test('карточки и травмы попадают в ленту матча', async ({ page }, info) => {
  await quickSim(page);
  await open(page, 'Матч');

  // Счётчики в фактах матча обязаны совпадать с числом строк в ленте.
  const cardCount = await factTotal(page, 'Карточки');
  const injuryCount = await factTotal(page, 'Травмы');
  await page.getByRole('tab', { name: 'Лента событий' }).click();

  const yellow = page.getByText('жёлтая', { exact: true });
  const red = page.getByText('красная', { exact: true });
  expect((await yellow.count()) + (await red.count())).toBe(cardCount);
  await expect(page.getByText('травма', { exact: true })).toHaveCount(injuryCount);
  await shot(page, info, 'match-discipline');
});

test('игрока можно закрыть для предложений и открыть снова', async ({ page }, info) => {
  await open(page, 'Состав');
  const row = page.locator('.hub-row').first();
  const item = (name: string) => page.getByRole('menuitem', { name, exact: true });
  const choose = async (name: string) => {
    // Первый щелчок выбирает строку, следующий открывает её меню.
    for (let click = 0; click < 2 && !(await item(name).isVisible()); click += 1) {
      await row.locator('td').nth(1).click();
    }
    await shot(page, info, 'squad-menu');
    await item(name).click();
  };
  await choose('Блокировать предложения');
  await row.getByRole('button').first().click();
  const profile = page.getByTestId('player-panel');
  await expect(profile.locator('.prow').filter({ hasText: 'Предложения' })).toContainText('закрыты');
  await page.keyboard.press('Escape');
  await choose('Разрешить предложения');
  await row.getByRole('button').first().click();
  await expect(profile.locator('.prow').filter({ hasText: 'Предложения' })).toContainText('принимаются');
});

test('игрока можно выставить на продажу и снять, а отпустить — с подтверждением', async ({ page }, info) => {
  await open(page, 'Состав');
  // Нижняя строка: меню у края списка обязано остаться видимым целиком.
  const row = page.locator('.hub-row').last();
  const name = await row.getByRole('button').first().innerText();
  const item = (label: string) => page.getByRole('menuitem', { name: label, exact: true });
  const choose = async (label: string) => {
    for (let click = 0; click < 2 && !(await item(label).isVisible()); click += 1) {
      await row.locator('td').nth(1).click();
    }
    await item(label).click();
  };
  await choose('Выставить на продажу');
  await expect(row).toContainText('на продажу');
  await choose('Предложить в аренду');
  await expect(row).toContainText('продажа, аренда');
  await shot(page, info, 'squad-listed');

  await open(page, 'Трансферный центр');
  await page.getByRole('button', { name: 'Выставлены', exact: true }).click();
  await expect(page.locator('.hub-row')).toHaveCount(1);
  await expect(page.getByTestId('listed-note')).toContainText('Предложений пока нет');
  await shot(page, info, 'hub-listed');
  await page.getByRole('button', { name: 'Снять с продажи' }).click();
  await page.getByRole('button', { name: 'Убрать из аренды' }).click();
  await expect(page.getByText('Никто не выставлен')).toBeVisible();

  await open(page, 'Состав');
  const count = await page.locator('.hub-row').count();
  await choose('Отпустить игрока');
  const panel = page.getByTestId('release-panel');
  await expect(panel).toContainText('Компенсация');
  await expect(page.getByTestId('release-cancel')).toBeFocused();
  await shot(page, info, 'release');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('.hub-row')).toHaveCount(count);
  await choose('Отпустить игрока');
  await page.getByTestId('release-confirm').click();
  await expect(panel).toBeHidden();
  await expect(page.locator('.hub-row')).toHaveCount(count - 1);
  await expect(page.locator('.hub-row').filter({ hasText: name })).toHaveCount(0);
});

test('пауза: «Остановки» выбирают, на чём встаёт время, и помнят выбор', async ({ page }, info) => {
  const pause = page.getByTestId('pause-menu');
  const openStops = async () => {
    await page.keyboard.press('Escape');
    await pause.getByRole('button', { name: 'Остановки', exact: true }).click();
  };
  await openStops();
  const offers = pause.getByTestId('stop-offers');
  await expect(offers.locator('[data-value]')).toHaveAttribute('data-value', 'starters');
  await expect(pause.getByTestId('stop-press').locator('[data-value]')).toHaveAttribute('data-value', 'key');
  await expect(pause.getByTestId('stop-matches')).toContainText('Только важные');
  await shot(page, info, 'pause-stops');
  await offers.locator('.vrow__value').click();
  await expect(offers).toContainText('Пропускать');
  await pause.getByTestId('stop-window').locator('.vrow__value').click();
  await page.keyboard.press('Escape');
  await expect(pause).toBeHidden();

  await openStops();
  await expect(offers.locator('[data-value]')).toHaveAttribute('data-value', 'none');
  await expect(pause.getByTestId('stop-window').locator('[data-value]')).toHaveAttribute('data-value', 'off');
});

test('слот сохранения возвращает сезон на прежний тур', async ({ page }, info) => {
  const pause = page.getByTestId('pause-menu');
  await page.keyboard.press('Escape');
  await expect(pause).toBeVisible();
  // Слоты — карточки как в FC: действия под списком относятся к выбранному слоту.
  const autosave = pause.getByTestId('slot-autosave');
  const slot = pause.getByTestId('slot-slot1');
  const note = page.getByTestId('save-note');
  const action = (name: string) => pause.getByRole('button', { name, exact: true });

  await expect(autosave.getByTestId('slot-written')).toHaveText('пусто');
  await slot.click();
  await action('Сохранить сюда').click();
  await expect(note).toHaveText('сохранено: Слот 1');
  await expect(slot.getByTestId('slot-written')).not.toHaveText('пусто');
  // Сводка читается из самого сейва: клуб и тур на карточке слота.
  await expect(slot).toContainText('Ashford United');
  await expect(slot).toContainText('далее:');
  await shot(page, info, 'pause-saves');
  await page.keyboard.press('Escape');
  await expect(pause).toBeHidden();

  await quickSim(page);
  // Тур страны из трёх дивизионов считается заметное время: пауза открывается после него.
  await expect(page.getByText('тур 2 из 38')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(note).toHaveText('автосохранение');
  await expect(autosave.getByTestId('slot-written')).not.toHaveText('пусто');
  await pause.getByRole('button', { name: 'Вернуться в игру' }).click();

  await toMatchDay(page);
  await quickSim(page);
  await expect(page.getByText('тур 3 из 38')).toBeVisible();

  // Загрузка закрывает паузу: виден загруженный сезон.
  await page.keyboard.press('Escape');
  await slot.click();
  await action('Загрузить').click();
  await expect(pause).toBeHidden();
  await expect(page.getByText('тур 1 из 38')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(note).toHaveText('загружено: Слот 1');
  await slot.click();
  await action('Удалить').click();
  await expect(note).toHaveText('удалено: Слот 1');
  await expect(slot.getByTestId('slot-written')).toHaveText('пусто');
});

test('покупка идёт через торг с клубом и контракт с игроком', async ({ page }, info) => {
  await open(page, 'История сделок');
  const squad = page.getByText('Игроков', { exact: true }).locator('..').getByText(/из 30$/);
  await expect(squad).toHaveText('25 из 30');
  await expect(page.getByText('Переходов ещё не было')).toBeVisible();

  await open(page, 'Трансферы');
  await expect(page.getByText('летнее окно открыто')).toBeVisible();
  await pickFilter(page, 'Цена до', 'В пределах бюджета');
  await pickFilter(page, 'Позиция', 'Центральный полузащитник');
  await shot(page, info, 'transfer-search');
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  const { card, name } = await resultCard(page);
  await card.click();
  const side = page.getByRole('complementary', { name: 'Выбранный игрок' });
  await side.getByRole('button', { name: 'В шортлист' }).click();
  await expect(side.getByRole('button', { name: 'Убрать из шортлиста' })).toBeVisible();
  await shot(page, info, 'transfer-results');
  await side.getByRole('button', { name: 'Переговоры', exact: true }).click();

  // Ставка по умолчанию ниже запроса: клуб отвечает встречным, на него соглашаемся.
  const panel = page.getByTestId('negotiation-panel');
  await panel.getByRole('button', { name: 'Сделать предложение' }).click();
  await expect(panel.getByTestId('talk-note')).toContainText('Клуб просит');
  await panel.getByRole('button', { name: /^Согласиться на/ }).click();
  await expect(panel.getByTestId('talk-note')).toContainText('Клуб согласен');
  await shot(page, info, 'negotiation');
  await panel.getByRole('button', { name: 'Предложить контракт' }).click();
  // Подписание — момент: панель переговоров уступает место объявлению.
  const signing = page.getByTestId('signing-card');
  await expect(signing).toContainText('Трансфер завершён');
  await expect(signing).toContainText(name.split(' ').slice(-1)[0] ?? name);
  await expect(panel).toBeHidden();
  // Карточка появляется с анимацией: снимок — после неё.
  await expect(signing.locator('.signing__card')).toHaveCSS('opacity', '1');
  await page.waitForTimeout(400);
  await shot(page, info, 'signing');
  await signing.getByTestId('signing-continue').click();
  await expect(signing).toBeHidden();

  await expect(page.getByTestId('transfer-note')).toHaveText(/^\S.*: контракт подписан, игрок в команде$/);
  await open(page, 'История сделок');
  await expect(squad).toHaveText('26 из 30');
  const deals = page.getByRole('table', { name: 'Состоявшиеся переходы' });
  await expect(deals.getByRole('row').nth(1)).toContainText(name);
  await shot(page, info, 'transfers');
});

test('поиск скрывает тех, кто не пойдёт, а отчёт скаута ведёт к игроку', async ({ page }, info) => {
  // Ashford — сильнейший клуб мира: отказники видны слабому, поэтому клуб — последний во втором дивизионе.
  await page.keyboard.press('Escape');
  await page.getByTestId('pause-menu').getByRole('button', { name: 'Выйти в главное меню' }).click();
  await page.getByRole('button', { name: /Новая карьера/ }).click();
  await page.getByRole('button', { name: /^Второй дивизион/ }).click();
  await page.getByRole('group', { name: 'Клубы лиги' }).getByRole('button').last().click();
  await page.getByRole('button', { name: 'Выбрать клуб' }).click();
  await page.getByRole('button', { name: 'Начать карьеру' }).click();

  await open(page, 'Трансферы');
  const count = async () => Number(await page.getByTestId('search-count').textContent());
  const willing = await count();
  await pickFilter(page, 'Статус', 'Все игроки');
  expect(await count()).toBeGreaterThan(willing);
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  const refused = page.locator('.pc[data-refuses]').first();
  await refused.click();
  const side = page.getByRole('complementary', { name: 'Выбранный игрок' });
  await expect(side.getByTestId('target-join')).toContainText('нет, клуб слабее');
  await expect(side.getByRole('button', { name: 'Переговоры', exact: true })).toBeDisabled();
  await shot(page, info, 'transfer-refuses');

  // Готовый перейти: скаут, письмо с рейтингом и сразу к игроку.
  await open(page, 'Скауты рынка');
  await page.getByRole('button', { name: /^Нанять скаута рынка уровня 1/ }).click();
  await open(page, 'Трансферы');
  await page.getByRole('button', { name: 'Сбросить' }).click();
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  await expect(side.getByTestId('target-join')).toHaveAttribute('data-join', /any|buy|loan/);
  await side.getByRole('button', { name: 'Скаут' }).click();
  const letters = page.getByRole('list', { name: 'Письма' });
  const report = letters.getByRole('button', { name: /Отчёт скаута:/ });
  for (let step = 0; step < 12; step += 1) {
    await open(page, 'Почта');
    if (await report.isVisible()) break;
    await open(page, 'Хаб');
    if (await matchDayButton(page).isVisible()) await quickSim(page);
    else await page.getByRole('button', { name: 'Продолжить' }).click();
  }
  await report.click();
  await expect(page.getByRole('article', { name: 'Письмо' })).toContainText(/сила \d+/);
  await page.getByTestId('letter-link').click();
  await expect(side.getByTestId('target-knowledge')).toContainText('100');
  await shot(page, info, 'scout-report-player');
});

test('новичок из-за границы приходит несыгранным и вживается по ходу туров', async ({ page }, info) => {
  await open(page, 'Трансферы');
  await pickFilter(page, 'Цена до', 'В пределах бюджета');
  await stepFilter(page, 'Страна клуба', 2);
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  const { card, name } = await resultCard(page);
  await card.click();
  await page.getByRole('button', { name: 'Переговоры', exact: true }).click();

  const panel = page.getByTestId('negotiation-panel');
  await expect(panel.getByTestId('talk-integration')).toContainText('старт сыгранности');
  await panel.getByRole('button', { name: 'Сделать предложение' }).click();
  await panel.getByRole('button', { name: /^Согласиться на/ }).click();
  await expect(panel.getByTestId('talk-note')).toContainText('Клуб согласен');
  await panel.getByRole('button', { name: 'Предложить контракт' }).click();
  await page.getByTestId('signing-continue').click();

  // Сыгранность — в карточке выбранного игрока справа от списка.
  const chemistryOf = async () => {
    await open(page, 'Состав');
    const squadTable = page.getByRole('table', { name: /^Состав клуба / });
    await squadTable.getByRole('row').filter({ hasText: name }).getByRole('cell').nth(3).click();
    await page.keyboard.press('Escape');
    const side = page.getByRole('complementary', { name: 'Выбранный игрок' });
    await expect(side).toContainText(name.split(' ').pop() ?? name, { ignoreCase: true });
    const value = await side.locator('.prow').filter({ hasText: 'Сыгранность' }).locator('b').innerText();
    return Number(value.replace('%', ''));
  };
  const before = await chemistryOf();
  expect(before).toBeLessThan(100);
  await shot(page, info, 'chemistry');

  for (let round = 0; round < 2; round += 1) {
    await open(page, 'Хаб');
    await toMatchDay(page);
    await quickSim(page);
  }
  expect(await chemistryOf()).toBeGreaterThan(before);
});

test('скаут рынка разведывает иностранца: диапазон сменяется точной силой', async ({ page }, info) => {
  await open(page, 'Скауты рынка');
  await page.getByRole('button', { name: 'Нанять скаута рынка уровня 5' }).click();
  await expect(page.getByTestId('network-note')).toHaveText('скаут рынка нанят');
  await shot(page, info, 'scouts');

  // Заграница без скаута видна вслепую: сила — диапазоном.
  await open(page, 'Трансферы');
  await stepFilter(page, 'Страна клуба', 2);
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  const { card, name, overall } = await resultCard(page);
  expect(overall).toContain('–');
  await card.click();
  const side = page.getByRole('complementary', { name: 'Выбранный игрок' });
  await side.getByRole('button', { name: 'В шортлист' }).click();
  await side.getByRole('button', { name: 'Скаут', exact: true }).click();
  await expect(page.getByTestId('network-note')).toHaveText('задание скауту обновлено');
  await expect(side).toContainText('полный отчёт примерно через');
  await open(page, 'Скауты рынка');
  await expect(page.getByRole('region', { name: 'Скауты рынка' })).toContainText(name.split(' ').pop() ?? name);

  await open(page, 'Хаб');
  await open(page, 'Почта');
  const report = page.getByText(`Отчёт скаута: ${name}`);
  for (let step = 0; step < 20 && !(await report.isVisible()); step += 1) {
    await open(page, 'Хаб');
    if (await matchDayButton(page).isVisible()) {
      await quickSim(page);
    } else {
      await page.getByRole('button', { name: 'Продолжить' }).click();
    }
    await open(page, 'Почта');
  }
  await expect(report.first()).toBeVisible();

  await open(page, 'Трансферный центр');
  const listed = page.getByRole('table', { name: 'Шортлист' }).getByRole('row').nth(1);
  await expect(listed.getByRole('cell').nth(4)).not.toContainText('–');
  await expect(listed).toContainText('отчёт готов');
  await shot(page, info, 'scouting');
});

test('план развития: нагрузка и переучивание копят прогресс по ходу сезона', async ({ page }, info) => {
  await open(page, 'Тренировки');
  const plans = page.getByRole('table', { name: /Планы развития/ });
  // Самый молодой полевой: ему план даёт больше всего, а вратарь не переучивается.
  await plans.getByRole('row').filter({ hasNotText: 'ВРТ' }).nth(1).getByRole('cell').nth(2).click();
  const editor = page.getByRole('region', { name: 'План развития' });
  await editor.getByRole('button', { name: 'Нагрузка: следующее значение' }).click();
  await editor.getByRole('button', { name: 'Переучить на позицию: следующее значение' }).click();
  await editor.getByRole('button', { name: 'Назначить план' }).click();
  await expect(editor.getByTestId('dev-note')).toHaveText('план развития сохранён');
  await expect(editor.getByTestId('dev-xp')).toHaveText('0% до +1');
  const retrain = editor.getByText(/^\d+% · ещё/);
  await expect(retrain).toHaveText(/^0% /);

  const row = plans.getByRole('row').nth(1);
  await expect(row.getByTestId('dev-plan-row')).toContainText('высокая · 0% · →');

  // Пара туров: опыт и переучивание идут каждый день, не только в межсезонье.
  for (let round = 0; round < 2; round += 1) {
    await open(page, 'Хаб');
    await toMatchDay(page);
    await quickSim(page);
  }
  await open(page, 'Тренировки');
  await expect(row.getByTestId('dev-plan-row')).not.toContainText('· 0%');
  await expect(retrain).not.toHaveText(/^0% /);
  await shot(page, info, 'development');
});

test('скаут находит таланты, игрок подписывается в академию', async ({ page }, info) => {
  await open(page, 'Молодёжные скауты');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Молодёжные скауты');
  // Пустой слот скаута открывает найм, нанятый скаут — свою миссию.
  await page.getByRole('button', { name: 'Нанять', exact: true }).click();
  await expect(page.getByTestId('youth-note')).toHaveText('скаут нанят');
  await pickFilter(page, 'Срок', '1 месяц');
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByTestId('youth-note')).toHaveText('скаут отправлен на миссию');

  // Отчёт приходит через 30 дней: время идёт до сентября турами и «Продолжить».
  await open(page, 'Хаб');
  const date = page.getByTestId('season-note');
  for (let step = 0; step < 40 && (await date.textContent())?.includes('августа') === true; step += 1) {
    if (await matchDayButton(page).isVisible()) {
      await quickSim(page);
    } else {
      await page.getByRole('button', { name: 'Продолжить' }).click();
    }
  }
  await open(page, 'Почта');
  await expect(page.getByText(/Отчёт скаута/).first()).toBeVisible();

  await open(page, 'Молодёжные скауты');
  await page.getByRole('button', { name: 'Подписать' }).first().click();
  await expect(page.getByTestId('youth-note')).toHaveText('игрок подписан в академию');
  await shot(page, info, 'youth-scouts');

  await open(page, 'Академия');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Молодёжный состав');
  const academy = page.getByRole('table', { name: 'Игроки академии' });
  await expect(academy.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Отчислить' })).toBeVisible();
  await shot(page, info, 'academy');
});

test('вне окна рынок закрыт, за сезон лига совершает переходы', async ({ page }, info) => {
  await wholeSeason(page);
  await open(page, 'Трансферы');

  await expect(page.getByText('окно закрыто')).toBeVisible();
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Переговоры', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Аренда', exact: true })).toBeDisabled();
  await open(page, 'История сделок');

  const deals = page.getByRole('table', { name: 'Состоявшиеся переходы' });
  expect(await deals.getByRole('row').count()).toBeGreaterThan(1);
  await shot(page, info, 'transfers-closed');
});

test('межсезонье открывает новый сезон и пишет итоги в историю', async ({ page }, info) => {
  await open(page, 'Сезон');
  await expect(page.getByRole('button', { name: 'Начать новый сезон' })).toBeDisabled();
  await expect(page.getByText('Первый сезон ещё не завершён')).toBeVisible();

  await open(page, 'Хаб');
  await wholeSeason(page);
  await open(page, 'Сезон');
  await expect(page.getByText('сезон 1 · завершён')).toBeVisible();
  // Завершённый сезон не называется незавершённым.
  await expect(page.getByText('Первый сезон ещё не завершён')).toHaveCount(0);
  await expect(page.getByText(/Итоги первого сезона появятся после кнопки/)).toBeVisible();
  await shot(page, info, 'season-finished');

  await page.getByRole('button', { name: 'Начать новый сезон' }).click();
  await expect(page.getByText('сезон 2 · тур 1 из 38')).toBeVisible();
  // До первого тура места нет; итог задачи совета — в блоке карьеры.
  await expect(page.locator('p.stat').filter({ hasText: /^Место/ })).toContainText('—');
  await expect(page.locator('p.stat').filter({ hasText: 'Задачи совета выполнены' })).toContainText(/из 1$/);

  const history = page.getByRole('table', { name: 'Итоги сезонов' });
  await expect(history.getByRole('row')).toHaveCount(2);
  const departures = page.getByRole('table', { name: 'Ушедшие игроки лиги' });
  expect(await departures.getByRole('row').count()).toBeGreaterThan(1);
  // Развитие состава: кто вырос, кто сдал — с силой до и после межсезонья.
  const growth = page.getByRole('table', { name: 'Развитие за межсезонье' });
  expect(await growth.getByRole('row').count()).toBeGreaterThan(10);
  await expect(growth.getByRole('row').nth(1)).toContainText('+');
  await shot(page, info, 'season-history');
  await open(page, 'Почта');
  await expect(page.getByText('Итоги развития за межсезонье').first()).toBeVisible();

  await open(page, 'Хаб');
  await expect(page.getByText('тур 1 из 38')).toBeVisible();
  // 1 августа 2027 — воскресенье: первый тур нового сезона через день.
  await expect(page.getByText(/^Сегодня 1 августа 2027 · /)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Продолжить' })).toBeEnabled();
});

test('совет ставит задачу и пишет решение по итогам сезона', async ({ page }, info) => {
  await open(page, 'Совет');
  await expect(page.getByText('совет доволен')).toBeVisible();
  await expect(page.getByText('в должности')).toBeVisible();
  await expect(page.getByTestId('career-note')).toHaveText(/^Задача сезона: /);
  await expect(page.getByText('Других клубов тренер пока не интересует')).toBeVisible();

  const events = page.getByRole('table', { name: 'Решения совета' });
  await expect(events.getByRole('row')).toHaveCount(2);
  await expect(events.getByRole('row').nth(1)).toContainText('назначен');
  await shot(page, info, 'career');

  await open(page, 'Хаб');
  await wholeSeason(page);
  await openReview(page);
  // Разбор сезона: место, вердикт совета и награды до межсезонья.
  const review = page.getByTestId('season-review');
  await expect(review.getByTestId('review-verdict')).toHaveText(
    /^(Совет доволен сезоном|Задача не выполнена|Совет недоволен: последнее предупреждение|Совет расторгает контракт)$/,
  );
  await expect(review.getByText('Бомбардир лиги')).toBeVisible();
  await shot(page, info, 'season-review');
  await page.getByTestId('review-start').click();
  await open(page, 'Совет');

  await expect(events).toContainText(/задача (выполнена|провалена)/);
  await shot(page, info, 'career-settled');
});

test('клавиши открывают разделы и панель справки', async ({ page }, info) => {
  // Цифры — разделы по порядку, Q/E (L1/R1) листают их по кругу, Esc ведёт назад.
  await page.keyboard.press('Digit4');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Трансферы');
  await page.keyboard.press('KeyE');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Академия');
  await page.keyboard.press('KeyQ');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Трансферы');
  // Любой экран — за два нажатия: раздел и карточка.
  await page.getByTestId('carousel-open').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Поиск игроков');
  await expect(page.getByTestId('card-search')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('card-search')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('club-name')).toHaveText('Ashford United');

  await page.keyboard.press('Slash');
  const help = page.getByTestId('hotkeys');
  await expect(help).toBeVisible();
  await expect(help.getByText('К матчу')).toBeVisible();
  // Кнопки геймпада перечислены рядом с клавишами: управление одно и то же.
  await expect(help.getByText('≡', { exact: true }).first()).toBeVisible();
  await shot(page, info, 'hotkeys');

  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();

  await open(page, 'Клавиши');
  await expect(help).toBeVisible();
  await help.getByRole('button', { name: 'Закрыть' }).click();
  await expect(help).toBeHidden();
});

test('настройки меняют тему и переживают перезапуск', async ({ page }, info) => {
  await page.keyboard.press('KeyS');
  const panel = page.getByTestId('settings');
  await expect(panel).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await pickRow(panel.getByTestId('theme-select'), 'light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  // Фон по умолчанию ровный; узор и акцент — выбор игрока.
  await expect(page.locator('html')).toHaveAttribute('data-bg', 'flat');
  await pickRow(panel.getByTestId('background-select'), 'stripes');
  await pickRow(panel.getByTestId('accent-select'), 'sky');
  await expect(page.locator('html')).toHaveAttribute('data-bg', 'stripes');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'sky');
  await shot(page, info, 'settings-light');

  // Громкость каналов доступна только при включённом звуке.
  await expect(panel.getByTestId('volume-match').locator('.arr').last()).toBeDisabled();
  await pickRow(panel.getByTestId('sound-toggle'), 'on');
  await pickRow(panel.getByTestId('volume-match'), '40', 'prev');
  await expect(panel.getByTestId('volume-match')).toContainText('40%');
  await pickRow(panel.getByTestId('motion-toggle'), 'off');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

  // Настройки лежат отдельно от сохранений, поэтому переживают перезагрузку страницы.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-bg', 'stripes');
  // У светлой темы своя пара для каждого акцента — темнее, чтобы читаться на белом.
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim(),
  );
  expect(accent).toBe('#1f62c4');
  await startCareer(page);
  await open(page, 'Настройки');
  await expect(rowValue(panel.getByTestId('sound-toggle'))).toHaveAttribute('data-value', 'on');
  await expect(rowValue(panel.getByTestId('volume-match'))).toHaveAttribute('data-value', '40');
  await expect(rowValue(panel.getByTestId('volume-ui'))).toHaveAttribute('data-value', '80');
  await expect(rowValue(panel.getByTestId('motion-toggle'))).toHaveAttribute('data-value', 'off');

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('включённый звук не мешает сыграть тур', async ({ page }) => {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));

  await open(page, 'Настройки');
  await pickRow(page.getByTestId('settings').getByTestId('sound-toggle'), 'on');
  await page.keyboard.press('Escape');

  // Тон матча считается в WebAudio: проверяется, что расчёт не валит страницу.
  await quickSim(page);
  await expect(page.getByText('тур 2 из 38')).toBeVisible();

  // Живой матч со звуком: свисток, события минут, фон трибун и финальный свисток.
  await toMatchDay(page);
  await playLive(page);
  const minute = page.getByRole('button', { name: 'Минута' });
  for (let step = 0; step < 45; step += 1) await minute.click();
  await expect(page.getByTestId('live-clock')).toHaveText('Перерыв');
  await page.getByRole('button', { name: 'Второй тайм' }).click();
  for (let step = 0; step < 5; step += 1) await minute.click();
  // Второй тайм уже идёт: часы могли уйти вперёд, пока жали «Минуту».
  await expect(page.getByTestId('live-clock')).toHaveText(/^5\d'$/);
  await page.getByRole('button', { name: 'Досимулировать' }).click();
  await page.getByRole('button', { name: 'Закрыть матч' }).click();
  await page.getByTestId('post-continue').click();
  await expect(page.getByText('тур 3 из 38')).toBeVisible();
  expect(failures).toEqual([]);
});

test('сезон проходится с клавиатуры', async ({ page }) => {
  // X в день тура ведёт к предматчу, F там — быстрая симуляция.
  await page.keyboard.press('KeyX');
  await page.keyboard.press('KeyF');
  // Итоги матча закрываются пробелом, как «Продолжить» в Центре.
  await expect(page.getByTestId('post-continue')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByText('тур 2 из 38')).toBeVisible();
  // Пробел вне дня тура — «Продолжить»: время идёт до ближайшей остановки.
  await page.keyboard.press('Space');
  await expect(page.getByTestId('stop-note')).toBeVisible();
  await expect(page.getByText(/^Сегодня 1 августа 2026 · /)).toHaveCount(0);

  // Shift+Пробел — «До события»: туры до ближайшей остановки, и так до конца сезона.
  const finished = page.getByTestId('season-note').filter({ hasText: 'сезон завершён' });
  for (let press = 0; press < 80 && !(await finished.isVisible()); press += 1) {
    await page.keyboard.press('Shift+Space');
  }
  await expect(finished).toBeVisible();

  await page.keyboard.press('KeyN');
  // N открывает разбор сезона; фокус на «Начать новый сезон», Enter запускает межсезонье.
  await expect(page.getByTestId('review-start')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('тур 1 из 38')).toBeVisible();
  await open(page, 'Сезон');
  await expect(page.getByText('сезон 2 · тур 1 из 38')).toBeVisible();
});

test('сезон проходится главной кнопкой дня, ни одно событие не теряется', async ({ page }, info) => {
  test.setTimeout(120_000);
  const quick = matchDayButton(page);
  const next = page.getByRole('button', { name: 'Продолжить' });
  const stops = new Set<string>();
  // В день тура — быстрая симуляция, в остальные дни — «Продолжить»; на письма не отвечаем.
  let rounds = 0;
  for (let step = 0; step < 200; step += 1) {
    if (await quick.isVisible()) {
      // Каждый тур играется только со сводкой предматча на экране.
      await quick.click();
      await expect(page.getByTestId('briefing')).toBeVisible();
      rounds += 1;
      await quickSim(page);
    } else if (await next.isVisible()) {
      await next.click();
      stops.add((await page.getByTestId('stop-note').textContent()) ?? '');
    } else {
      break;
    }
  }
  await expect(page.getByText(/^Сегодня 31 мая 2027 · .* · сезон завершён$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Новый сезон' })).toBeEnabled();
  expect(rounds).toBe(38);
  expect([...stops]).toEqual(
    expect.arrayContaining([
      'День матча: выходите на поле или доверьте тур симуляции',
      'Пришло письмо, которое ждёт ответа',
      'Последний день трансферного окна',
      'Сезон завершён: впереди межсезонье',
    ]),
  );

  // Все 38 матчей клуба лежат в почте, а неотвеченное не исчезло, а просрочено.
  // Открытой может остаться только пресса после последнего тура: её срок ещё идёт.
  await open(page, 'Почта');
  await expect(page.getByText(/ждут ответа: [01]$/)).toBeVisible();
  const letters = page.getByRole('list', { name: 'Письма' });
  await expect(letters.getByRole('button', { name: /хочет (купить|взять в аренду) игрока/ }).first()).toContainText(
    'просрочено',
  );
  await page.getByRole('group', { name: 'Категории' }).getByRole('button', { name: /^Лига/ }).click();
  // Матчей чемпионата — 38; письма кубков, еврокубка и прессы в той же категории считаются отдельно.
  const cups = /[Кк]уб(ок|ка)|Лига Континента|Пресс-конференция/;
  await expect(letters.getByRole('button').filter({ hasNotText: cups })).toHaveCount(38);
  expect(await letters.getByRole('button').filter({ hasText: /Лига Континента/ }).count()).toBeGreaterThan(0);
  expect(await letters.getByRole('button').filter({ hasText: /[Кк]уб(ок|ка)/ }).count()).toBeGreaterThan(0);
  await shot(page, info, 'mail-season');
});

test('на пресс-конференцию отвечают из письма', async ({ page }, info) => {
  // Пресса собирается не позже пятого тура: играем туры, пока письмо не придёт.
  const letters = page.getByRole('list', { name: 'Письма' });
  const press = letters.getByRole('button', { name: /^.*Пресс-конференция/ }).first();
  for (let round = 0; round < 6; round += 1) {
    await toMatchDay(page);
    await quickSim(page);
    await page.getByRole('button', { name: 'Продолжить' }).click();
    await open(page, 'Почта');
    if (await press.isVisible()) break;
    await open(page, 'Хаб');
  }
  await press.click();
  const letter = page.getByRole('article', { name: 'Письмо' });
  await letter.getByRole('button', { name: 'Выйти к прессе' }).click();
  const panel = page.getByTestId('press-panel');
  const question = panel.getByTestId('press-question');
  // Первый вопрос — о матче; дальше — об игроке и сезоне, каждый со своим откликом.
  await expect(question).toHaveAttribute('data-topic', 'match');
  await shot(page, info, 'press-question');
  await panel.locator('[data-answer="praise"]').click();
  await expect(panel.getByTestId('press-reaction')).toContainText(/Команда [+−-]\d/);
  await expect(question).not.toHaveAttribute('data-topic', 'match');

  // Закрытая на середине конференция ждёт: сказанное не повторяют.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await letter.getByRole('button', { name: 'Выйти к прессе' }).click();
  await expect(question).not.toHaveAttribute('data-topic', 'match');
  for (let step = 0; step < 3 && (await question.isVisible()); step += 1) {
    await panel.locator('[data-answer="demand"]').click();
  }
  await expect(panel.getByTestId('press-done')).toBeVisible();
  await shot(page, info, 'press-done');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  // Ответ прессе — не «принято», а «ответ дан»; молчание — «без комментариев».
  await expect(letter.getByText('ответ дан', { exact: true })).toBeVisible();
  await expect(letter.getByRole('button', { name: 'Выйти к прессе' })).toHaveCount(0);
});

test('в первый день кубки ещё не проиграны, а на скамейке есть вратарь', async ({ page }) => {
  await openSection(page, 'Офис');
  const cups = page.getByTestId('card-tournaments');
  await expect(cups).toContainText('Кубок страны');
  await expect(cups).not.toContainText('Выбыли');

  await open(page, 'Управление командой');
  await expect(page.getByRole('region', { name: 'Запасные' }).locator('.team__grid').first()).toContainText('ВРТ');
});

test('табло живого матча читается в светлой теме', async ({ page }) => {
  await toMatchDay(page);
  await playLive(page);
  const board = page.locator('.live__board');
  await expect(board).toBeVisible();
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  // Текст светлый: фон табло тёмный в любой теме.
  const lightness = await board.locator('.live__team').first().evaluate((node) => {
    const [r = 0, g = 0, b = 0] = (getComputedStyle(node).color.match(/\d+/g) ?? []).map(Number);
    return (r + g + b) / 3;
  });
  expect(lightness).toBeGreaterThan(200);
});

test('почта копит письма, предложение принимается из письма', async ({ page }, info) => {
  // Назначение и задача совета приходят письмами с первого дня.
  // Счётчик есть и в шапке, и в нижней полосе узкой раскладки: виден один.
  await expect(page.getByTestId('unread-count').filter({ visible: true })).toHaveText('2');

  // «Продолжить» идёт до письма, которое ждёт ответа: туры играются по пути. Первым
  // может прийти и пресс-конференция — тогда время идёт дальше, до предложения.
  const stop = page.getByTestId('stop-note');
  const letters = page.getByRole('list', { name: 'Письма' });
  const awaitingOffer = letters
    .getByRole('button', { name: /хочет (купить|взять в аренду) игрока/ })
    .filter({ hasText: /ответить до \d+ / });
  for (let step = 0; step < 60; step += 1) {
    if (await matchDayButton(page).isVisible()) {
      await quickSim(page);
      continue;
    }
    await page.getByRole('button', { name: 'Продолжить' }).click();
    if ((await stop.textContent()) !== 'Пришло письмо, которое ждёт ответа') continue;
    await open(page, 'Почта');
    if ((await awaitingOffer.count()) > 0) break;
    await open(page, 'Хаб');
  }
  await expect(awaitingOffer.first()).toBeVisible();

  const awaiting = async () =>
    Number((await page.getByText(/ждут ответа: \d+$/).textContent())?.match(/\d+$/)?.[0]);
  const before = await awaiting();
  expect(before).toBeGreaterThan(0);
  const offer = awaitingOffer.first();
  await expect(offer).toContainText(/ответить до \d+ /);
  await offer.click();

  const letter = page.getByRole('article', { name: 'Письмо' });
  await expect(letter.getByRole('heading')).toContainText(/хочет (купить|взять в аренду) игрока/);
  await shot(page, info, 'mail');
  // Письмо говорит, много это или мало, и пускает в торг.
  await expect(letter.getByTestId('offer-facts')).toContainText('Стоимость игрока');
  await expect(letter.getByTestId('offer-facts')).toContainText(/Возраст\s*\d+ (год|года|лет)/);
  await expect(letter.getByTestId('offer-facts')).toContainText(/Контракт\s*до сезона \d+/);

  // Задача в Центре открывает само письмо, а не список писем.
  await open(page, 'Хаб');
  const task = page.getByRole('list', { name: 'Задачи' }).getByRole('button', { name: /хочет (купить|взять в аренду) игрока/ });
  const subject = (await task.first().locator('.ctask__text').textContent()) ?? '';
  await task.first().click();
  await expect(letter.getByRole('heading')).toHaveText(subject);
  await open(page, 'Хаб');
  await open(page, 'Почта');
  await expect(letter).toHaveCount(0);
  await offer.click();
  await letter.getByRole('button', { name: 'Торговаться' }).click();
  const haggle = page.getByTestId('haggle-panel');
  await expect(haggle.getByTestId('haggle-patience')).toHaveText('Клуб выслушает ещё 3 запроса');
  await shot(page, info, 'haggle');
  // Несусветный запрос — клуб уходит сразу и снимает предложение.
  await haggle.getByTestId('haggle-ask').getByRole('spinbutton').fill('900000000');
  await haggle.getByRole('button', { name: 'Запросить' }).click();
  await expect(haggle.getByTestId('haggle-note')).toContainText('снял предложение');
  await haggle.getByRole('button', { name: 'Закрыть' }).click();
  await expect(haggle).toBeHidden();
  await expect(letter.getByRole('button', { name: 'Принять' })).toHaveCount(0);
  await expect(page.getByText(new RegExp(`ждут ответа: ${before - 1}$`))).toBeVisible();

  // Фильтр по категории оставляет только письма лиги — по матчам клуба.
  await page.getByRole('group', { name: 'Категории' }).getByRole('button', { name: /^Лига/ }).click();
  // В строке письма — отправитель: матчи клуба пишет помощник, жребии и итоги — лига, вопросы — пресса.
  await expect(letters.getByRole('button').first()).toContainText(/Помощник тренера|Лига|Пресс-служба клуба/);
  // Счёт сыгранного матча уже показан в итогах: письмо о нём новым не считается.
  const result = letters.getByRole('button').filter({ hasText: 'Помощник тренера' }).filter({ hasText: /\d+:\d+/ });
  await expect(result.first()).toBeVisible();
  await expect(letters.locator('[data-unread="true"]').filter({ hasText: 'Помощник тренера' }).filter({ hasText: /\d+:\d+/ })).toHaveCount(0);
  await expect(letters.getByRole('button', { name: /хочет (купить|взять)/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Прочитать все' }).click();
  await expect(page.getByTestId('unread-count')).toHaveCount(0);
});

test('по понедельникам окна приходят трансферные новости со сделками ИИ-клубов', async ({ page }, info) => {
  const letters = page.getByRole('list', { name: 'Письма' });
  const news = letters.getByRole('button', { name: /Рынок за неделю/ });
  for (let press = 0; press < 8; press += 1) {
    await toEvent(page);
    await open(page, 'Почта');
    if ((await news.count()) > 0) break;
    await open(page, 'Хаб');
  }
  await news.first().click();
  await expect(page.getByTestId('letter-from')).toHaveText('От: Трансферные новости');
  await expect(page.getByTestId('transfer-news').getByRole('listitem').first()).toBeVisible();
  await shot(page, info, 'transfer-news');
});

test('раскладка соответствует форм-фактору, область нажатия не меньше 44px', async ({
  page,
}, info) => {
  // Одна навигация разделов на раскладку: в шапке на широком экране, внизу — на узком.
  const sections = page.getByRole('navigation', { name: 'Разделы' }).filter({ visible: true });
  await expect(sections).toHaveCount(1);
  const nav = await sections.boundingBox();
  const main = await page.getByRole('main').boundingBox();
  expect(nav).not.toBeNull();
  expect(main).not.toBeNull();
  if (nav === null || main === null) {
    return;
  }

  if (info.project.name === 'wide') {
    // Широкая раскладка — вкладки разделов в шапке над экраном.
    expect(nav.y + nav.height).toBeLessThanOrEqual(main.y);
  } else {
    // Узкая — полоса табов у нижнего края во всю ширину.
    expect(nav.y).toBeGreaterThan(main.y);
    expect(nav.width).toBeGreaterThan(main.width - 1);
  }

  const buttons = sections.getByRole('button');
  await expect(buttons).toHaveCount(6);
  for (let i = 0; i < (await buttons.count()); i += 1) {
    const box = await buttons.nth(i).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
  }
});

test('подсказка первого запуска показывается один раз', async ({ page }, info) => {
  const onboarding = page.getByTestId('onboarding');
  await expect(onboarding).toBeHidden();

  // Отметка о прочтении лежит в настройках: после их очистки подсказка возвращается.
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.reload();
  // Подсказка ждёт начала карьеры: в меню рассказывать про клуб ещё нечего.
  await expect(onboarding).toBeHidden();
  await startCareer(page);
  await expect(onboarding).toBeVisible();
  await expect(onboarding).toContainText('Ashford United');
  // Подсказка говорит о кнопках, которые есть: «Продолжить» и пауза.
  await expect(onboarding).toContainText('«Продолжить»');
  await expect(onboarding).toContainText('паузу');
  await shot(page, info, 'onboarding');

  await onboarding.getByRole('button', { name: 'Начать' }).click();
  await expect(onboarding).toBeHidden();
  await page.reload();
  await startCareer(page);
  await expect(onboarding).toBeHidden();
});

test('узкая раскладка: все шесть разделов внизу, без «Ещё»', async ({ page }, info) => {
  test.skip(info.project.name !== 'narrow', 'проверка про нижние табы');

  const nav = page.getByRole('navigation', { name: 'Разделы' }).filter({ visible: true });
  // Шесть разделов FC: строка табов помещается целиком и не прокручивается.
  await expect(nav.getByRole('button')).toHaveCount(6);
  const overflow = await nav.getByRole('list').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await shot(page, info, 'dock');

  await nav.getByRole('button', { name: 'Офис' }).click();
  await page.getByTestId('card-career').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Моя карьера');
  // На экране второго уровня табы разделов остаются внизу.
  await expect(nav.getByRole('button')).toHaveCount(6);
});

test('на 1024×768 полоса разделов помещается, страница не прокручивается вбок', async ({ page }, info) => {
  test.skip(info.project.name !== 'wide', 'проверка про верхнюю полосу');
  // Окно ноутбука уже 1280: широкая раскладка, но шапке тесно.
  await page.setViewportSize({ width: 1024, height: 768 });

  for (const tab of ['Хаб', 'Почта', 'Таблица', 'Календарь', 'Состав', 'Тренировки', 'Трансферы', 'Сезон', 'Совет', 'Академия', 'Финансы']) {
    await open(page, tab);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, tab).toBeLessThanOrEqual(0);
  }
  await open(page, 'Хаб');
  const nav = page.getByRole('navigation', { name: 'Разделы' }).filter({ visible: true });
  // Вкладки не переносятся и не прокручиваются, клуб справа виден целиком.
  expect(await nav.getByRole('list').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator('.top__club')).toBeInViewport({ ratio: 1 });
  await shot(page, info, 'nav-1024');
});

test('обычный темп: дни идут заметно, матч и сезон показывают ход симуляции', async ({ page }, info) => {
  // Настройки открываются клавишей в обеих раскладках: в узкой кнопка спрятана в «Ещё».
  await page.keyboard.press('KeyS');
  await pickRow(page.getByTestId('tempo-select'), 'normal');
  await page.keyboard.press('Escape');

  // Первый тур — быстрая симуляция: экран с бегущими минутами, потом хаб с результатом.
  await quickSim(page, { leave: false });
  const match = page.getByTestId('sim-match');
  await expect(match).toBeVisible();
  await shot(page, info, 'sim-match');
  await expect(match).toContainText('Финальный свисток', { timeout: 5000 });
  await expect(match).toBeHidden({ timeout: 5000 });
  await page.getByTestId('post-continue').click();
  await expect(page.getByText('Тур 2 из 38', { exact: false })).toBeVisible();

  // «Продолжить» идёт по дням: плашка видна, пока время не остановится.
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.getByTestId('sim-days')).toBeVisible();
  await shot(page, info, 'sim-days');
  await expect(page.getByTestId('sim-days')).toBeHidden({ timeout: 10000 });

  // «До события» — тур за туром; «Остановить» прерывает её после текущего тура.
  await toEvent(page);
  const season = page.getByTestId('sim-season');
  await expect(season).toBeVisible();
  await expect(season).toContainText('Тур');
  await shot(page, info, 'sim-season');
  // Тур идёт 260 мс: пока под нагрузкой снимается экран, «До события» может сама
  // дойти до события и закрыть плашку — тогда останавливать уже нечего.
  await season
    .getByRole('button', { name: 'Остановить' })
    .click({ timeout: 3000 })
    .catch(() => undefined);
  await expect(season).toBeHidden();
  await expect(await simMenu(page, 'До события')).toBeEnabled();
});

/**
 * Геймпад подменяется в браузере: Gamepad API отдаёт один подключённый пад,
 * а тест нажимает и отпускает кнопки по индексам стандартной раскладки.
 */
async function padPress(page: Page, index: number): Promise<void> {
  await page.evaluate((button) => {
    (window as unknown as { padButtons: Set<number> }).padButtons.add(button);
  }, index);
  await page.waitForTimeout(80);
  await page.evaluate((button) => {
    (window as unknown as { padButtons: Set<number> }).padButtons.delete(button);
  }, index);
  await page.waitForTimeout(80);
}

test('геймпад: тур, «Продолжить», разделы, фокус и «назад» без мыши', async ({ page }, info) => {
  await page.addInitScript(() => {
    const buttons = new Set<number>();
    (window as unknown as { padButtons: Set<number> }).padButtons = buttons;
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [
        {
          connected: true,
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, (_, index) => ({ pressed: buttons.has(index) })),
        },
      ],
    });
  });
  await page.reload();
  await startCareer(page);
  await expect(page.getByTestId('club-name')).toHaveText('Ashford United');

  // X в день тура ведёт к предматчу, там X — быстрая симуляция; после неё интерфейс в режиме геймпада.
  await padPress(page, 2);
  await expect(page.getByTestId('briefing')).toBeVisible();
  await padPress(page, 2);
  // Итоги матча: фокус на «Продолжить», A возвращает в Центр.
  await expect(page.getByTestId('post-continue')).toBeFocused();
  await padPress(page, 0);
  await expect(page.getByText(/тур 2 из 38/)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-input', 'pad');

  // X — «Продолжить»: время идёт до следующей остановки.
  const before = await page.getByText(/тур 2 из 38/).textContent();
  await padPress(page, 2);
  await expect(page.getByText(/тур 2 из 38/)).not.toHaveText(before ?? '');

  // Крестовина ставит фокус на кнопку экрана, A нажимает её.
  await padPress(page, 13);
  const focused = page.locator(':focus');
  await expect(focused).toHaveCount(1);
  await shot(page, info, 'pad-focus');

  // RB — следующий раздел, B — назад в хаб.
  await padPress(page, 5);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Почта');
  await padPress(page, 1);
  await expect(page.getByTestId('club-name')).toHaveText('Ashford United');

  // Menu открывает паузу, B закрывает её, фокус не уходит под панель.
  const pause = page.getByTestId('pause-menu');
  await padPress(page, 9);
  await expect(pause).toBeVisible();
  await padPress(page, 13);
  await expect(pause.locator(':focus')).toHaveCount(1);
  await padPress(page, 1);
  await expect(pause).toBeHidden();
});

test('пауза: перезапуск сезона с подтверждением, кнопка паузы и геймпадная Menu в справке', async ({ page }, info) => {
  await quickSim(page);
  await expect(page.getByText('тур 2 из 38')).toBeVisible();
  // В хабе больше нет служебных кнопок: они в паузе.
  await expect(page.getByRole('button', { name: 'Сбросить' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'В меню' })).toHaveCount(0);

  // Пауза — в полосе подсказок кнопок, как ≡ в FC: мышью и пальцем тоже.
  await page.getByTestId('prompts').getByText('Пауза').click();
  const pause = page.getByTestId('pause-menu');
  await expect(pause).toBeVisible();
  await shot(page, info, 'pause');

  // Первое нажатие только спрашивает: прогресс не теряется случайно.
  await pause.getByRole('button', { name: 'Начать сезон заново' }).click();
  await expect(page.getByText('тур 2 из 38')).toBeAttached();
  await pause.getByRole('button', { name: 'Да, начать заново' }).click();
  await expect(pause).toBeHidden();
  await expect(page.getByText('тур 1 из 38')).toBeVisible();
});
