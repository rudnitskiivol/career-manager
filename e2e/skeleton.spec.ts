/**
 * Проверка UI-скелета: экраны открываются, сезон считается одной кнопкой,
 * обе раскладки собираются как задумано. Каждый тест оставляет скриншот.
 */
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from '@playwright/test';

const MIN_TAP = 44;

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.screenshot({
    path: `artifacts/screens/${info.project.name}/${name}.png`,
    fullPage: true,
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('хаб показывает клуб, место и следующий матч', async ({ page }, info) => {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ashford United');
  await expect(page.getByText('Следующий матч')).toBeVisible();
  await expect(page.getByText('Место')).toBeVisible();
  await shot(page, info, 'hub');
});

test('навигация открывает все экраны', async ({ page }, info) => {
  for (const [tab, heading] of [
    ['Матч', 'Матч'],
    ['Таблица', 'Таблица'],
    ['Календарь', 'Календарь'],
    ['Состав', 'Состав'],
    ['Тренировки', 'Тренировки'],
    ['Трансферы', 'Трансферы'],
    ['Сезон', 'Сезон'],
    ['Совет', 'Совет'],
    ['Хаб', 'Ashford United'],
  ] as const) {
    await page.getByRole('navigation').getByRole('button', { name: tab }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  }
  await page.getByRole('navigation').getByRole('button', { name: 'Таблица' }).click();
  await expect(page.getByRole('row')).toHaveCount(21);
  await shot(page, info, 'table-empty');
});

test('сезон симулируется одной кнопкой', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await expect(page.getByText('сезон завершён')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сыграть тур' })).toBeDisabled();
  await shot(page, info, 'hub-finished');

  await page.getByRole('navigation').getByRole('button', { name: 'Таблица' }).click();
  const played = page.getByRole('row').nth(1).getByRole('cell').nth(2);
  await expect(played).toHaveText('38');
  await shot(page, info, 'table-finished');
});

test('один тур двигает календарь и таблицу', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await expect(page.getByText('тур 2 из 38')).toBeVisible();

  await page.getByRole('navigation').getByRole('button', { name: 'Календарь' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Календарь');
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page.getByText('Тур 1 из 38')).toBeVisible();
  await expect(page.getByRole('row').nth(1).getByRole('cell').nth(1)).toHaveText(/^\d+:\d+$/);
  await shot(page, info, 'calendar');
});

test('лента матча появляется после тура', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Матч' }).click();
  await expect(page.getByText('Сыграйте тур, чтобы увидеть ленту матча')).toBeVisible();

  await page.getByRole('navigation').getByRole('button', { name: 'Хаб' }).click();
  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Матч' }).click();

  await expect(page.getByText(/^Тур 1 · /)).toBeVisible();
  await expect(page.getByText(/^\d+:\d+$/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Предыдущий' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Следующий' })).toBeDisabled();
  await shot(page, info, 'match');
});

test('бомбардиры лиги заполняются за сезон', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Таблица' }).click();

  await expect(page.getByRole('heading', { name: 'Бомбардиры' })).toBeVisible();
  const scorers = page.getByRole('table').nth(1);
  await expect(scorers.getByRole('row')).toHaveCount(11);

  const goals = await scorers.getByRole('row').nth(1).getByRole('cell').nth(4).innerText();
  expect(Number(goals)).toBeGreaterThanOrEqual(15);
  await shot(page, info, 'scorers');
});

test('состав показывает расстановку, основу и стоимость', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Состав' }).click();
  // 11 слотов расстановки и 25 игроков состава, у каждой таблицы своя шапка.
  await expect(page.getByRole('row')).toHaveCount(38);
  await expect(page.getByText('да', { exact: true })).toHaveCount(11);
  await expect(page.getByText('зап.', { exact: true })).toHaveCount(7);
  await shot(page, info, 'squad');
});

test('перестановка в слоте и автосостав меняют силу линий', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Состав' }).click();
  const attack = page.getByText('Атака').locator('..').getByText(/^\d+$/);
  const before = Number(await attack.innerText());

  // В слот форварда ставится вратарь: атака обязана просесть.
  const slot = page.getByRole('combobox', { name: /^Слот 11/ });
  const keeperOption = slot.locator('option', { hasText: 'ВРТ' }).first();
  await slot.selectOption((await keeperOption.getAttribute('value')) ?? '');
  const spoiled = Number(await attack.innerText());
  expect(spoiled).toBeLessThan(before);
  await shot(page, info, 'squad-spoiled');

  await page.getByRole('button', { name: 'Автосостав' }).click();
  expect(Number(await attack.innerText())).toBeGreaterThan(spoiled);

  await page.getByRole('combobox', { name: 'Формация' }).selectOption('4-2-3-1');
  await expect(page.getByRole('combobox', { name: /АПЗ/ })).toBeVisible();
  await shot(page, info, 'squad-tactics');
});

test('замены попадают в ленту матча', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Матч' }).click();

  // Счётчик в итоге матча обязан совпадать с числом строк «замена» в ленте.
  const counter = page.getByText('Замен', { exact: true }).locator('..').getByText(/^\d+$/);
  const subs = Number(await counter.innerText());
  await expect(page.getByText('замена', { exact: true })).toHaveCount(subs);
  await shot(page, info, 'match-subs');
});

test('тренировки меняют акцент, карточки копятся за сезон', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Тренировки' }).click();
  await expect(page.getByText('акцент: сбалансированный')).toBeVisible();
  await expect(page.getByText('недоступно игроков: 0')).toBeVisible();

  const focus = page.getByRole('combobox', { name: 'Фокус клуба' });
  await focus.selectOption('recovery');
  await expect(page.getByText('акцент: восстановительный')).toBeVisible();
  await shot(page, info, 'training');

  await page.getByRole('navigation').getByRole('button', { name: 'Хаб' }).click();
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Тренировки' }).click();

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
  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Матч' }).click();

  // Счётчики в итоге матча обязаны совпадать с числом строк в ленте.
  const cards = page.getByText('Карточек', { exact: true }).locator('..').getByText(/^\d+$/);
  const injuries = page.getByText('Травм', { exact: true }).locator('..').getByText(/^\d+$/);
  const cardCount = Number(await cards.innerText());
  const injuryCount = Number(await injuries.innerText());

  const yellow = page.getByText('жёлтая', { exact: true });
  const red = page.getByText('красная', { exact: true });
  expect((await yellow.count()) + (await red.count())).toBe(cardCount);
  await expect(page.getByText('травма', { exact: true })).toHaveCount(injuryCount);
  await shot(page, info, 'match-discipline');
});

test('слот сохранения возвращает сезон на прежний тур', async ({ page }, info) => {
  const autosave = page.getByRole('row').filter({ hasText: 'Автосейв' });
  const slot = page.getByRole('row').filter({ hasText: 'Слот 1' });
  const note = page.getByTestId('save-note');

  await expect(autosave.getByRole('cell').nth(1)).toHaveText('пусто');
  await slot.getByRole('button', { name: 'Сохранить' }).click();
  await expect(note).toHaveText('сохранено: slot1');
  await expect(slot.getByRole('cell').nth(1)).not.toHaveText('пусто');
  await shot(page, info, 'hub-saves');

  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await expect(note).toHaveText('автосохранение: autosave');
  await expect(autosave.getByRole('cell').nth(1)).not.toHaveText('пусто');

  await page.getByRole('button', { name: 'Сыграть тур' }).click();
  await expect(page.getByText('тур 3 из 38')).toBeVisible();

  await slot.getByRole('button', { name: 'Загрузить' }).click();
  await expect(note).toHaveText('загружено: slot1');
  await expect(page.getByText('тур 1 из 38')).toBeVisible();

  await slot.getByRole('button', { name: 'Удалить' }).click();
  await expect(note).toHaveText('удалено: slot1');
  await expect(slot.getByRole('cell').nth(1)).toHaveText('пусто');
});

test('покупка на рынке пополняет состав и ленту переходов', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Трансферы' }).click();
  await expect(page.getByText('летнее окно открыто')).toBeVisible();

  const squad = page.getByText('Игроков', { exact: true }).locator('..').getByText(/из 30$/);
  await expect(squad).toHaveText('25 из 30');
  await expect(page.getByText('Переходов ещё не было')).toBeVisible();

  const market = page.getByRole('table', { name: 'Доступные игроки лиги' });
  const target = market.getByRole('row').nth(1);
  const name = await target.getByRole('cell').nth(1).innerText();
  await target.getByRole('button', { name: 'Купить' }).click();

  await expect(page.getByTestId('transfer-note')).toHaveText('переход оформлен');
  await expect(squad).toHaveText('26 из 30');
  const deals = page.getByRole('table', { name: 'Состоявшиеся переходы' });
  await expect(deals.getByRole('row').nth(1)).toContainText(name);
  await shot(page, info, 'transfers');
});

test('вне окна рынок закрыт, за сезон лига совершает переходы', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Трансферы' }).click();

  await expect(page.getByText('окно закрыто')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Купить' }).first()).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Арендовать' }).first()).toBeDisabled();

  const deals = page.getByRole('table', { name: 'Состоявшиеся переходы' });
  expect(await deals.getByRole('row').count()).toBeGreaterThan(1);
  await shot(page, info, 'transfers-closed');
});

test('межсезонье открывает новый сезон и пишет итоги в историю', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Сезон' }).click();
  await expect(page.getByRole('button', { name: 'Начать новый сезон' })).toBeDisabled();
  await expect(page.getByText('Первый сезон ещё не завершён')).toBeVisible();

  await page.getByRole('navigation').getByRole('button', { name: 'Хаб' }).click();
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Сезон' }).click();
  await expect(page.getByText('сезон 1 · завершён')).toBeVisible();
  await shot(page, info, 'season-finished');

  await page.getByRole('button', { name: 'Начать новый сезон' }).click();
  await expect(page.getByText('сезон 2 · тур 1 из 38')).toBeVisible();

  const history = page.getByRole('table', { name: 'Итоги сезонов' });
  await expect(history.getByRole('row')).toHaveCount(2);
  const departures = page.getByRole('table', { name: 'Ушедшие игроки лиги' });
  expect(await departures.getByRole('row').count()).toBeGreaterThan(1);
  await shot(page, info, 'season-history');

  await page.getByRole('navigation').getByRole('button', { name: 'Хаб' }).click();
  await expect(page.getByText('тур 1 из 38')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сыграть тур' })).toBeEnabled();
});

test('совет ставит задачу и пишет решение по итогам сезона', async ({ page }, info) => {
  await page.getByRole('navigation').getByRole('button', { name: 'Совет' }).click();
  await expect(page.getByText('совет доволен')).toBeVisible();
  await expect(page.getByText('в должности')).toBeVisible();
  await expect(page.getByTestId('career-note')).toHaveText(/^Задача сезона: /);
  await expect(page.getByText('Других клубов тренер пока не интересует')).toBeVisible();

  const events = page.getByRole('table', { name: 'Решения совета' });
  await expect(events.getByRole('row')).toHaveCount(2);
  await expect(events.getByRole('row').nth(1)).toContainText('назначен');
  await shot(page, info, 'career');

  await page.getByRole('navigation').getByRole('button', { name: 'Хаб' }).click();
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await page.getByRole('button', { name: 'Новый сезон' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Совет' }).click();

  await expect(events).toContainText(/задача (выполнена|провалена)/);
  await shot(page, info, 'career-settled');
});

test('клавиши открывают разделы и панель справки', async ({ page }, info) => {
  await page.keyboard.press('Digit3');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Таблица');
  await page.keyboard.press('KeyE');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Календарь');
  await page.keyboard.press('KeyQ');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Таблица');

  await page.keyboard.press('Slash');
  const help = page.getByTestId('hotkeys');
  await expect(help).toBeVisible();
  await expect(help.getByText('Сыграть тур')).toBeVisible();
  // Кнопки геймпада перечислены рядом с клавишами: управление одно и то же.
  await expect(help.getByText('Start', { exact: true })).toBeVisible();
  await shot(page, info, 'hotkeys');

  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();

  await page.getByTestId('help-button').click();
  await expect(help).toBeVisible();
  await help.getByRole('button', { name: 'Закрыть' }).click();
  await expect(help).toBeHidden();
});

test('настройки меняют тему и переживают перезапуск', async ({ page }, info) => {
  await page.keyboard.press('KeyS');
  const panel = page.getByTestId('settings');
  await expect(panel).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await panel.getByTestId('theme-select').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await shot(page, info, 'settings-light');

  await panel.getByTestId('sound-toggle').check();
  await panel.getByTestId('motion-toggle').uncheck();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'off');

  // Настройки лежат отдельно от сохранений, поэтому переживают перезагрузку страницы.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByTestId('settings-button').click();
  await expect(panel.getByTestId('sound-toggle')).toBeChecked();
  await expect(panel.getByTestId('motion-toggle')).not.toBeChecked();

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('включённый звук не мешает сыграть тур', async ({ page }) => {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));

  await page.getByTestId('settings-button').click();
  await page.getByTestId('settings').getByTestId('sound-toggle').check();
  await page.keyboard.press('Escape');

  // Тон матча считается в WebAudio: проверяется, что расчёт не валит страницу.
  await page.keyboard.press('Space');
  await expect(page.getByText('тур 2 из 38')).toBeVisible();
  expect(failures).toEqual([]);
});

test('сезон проходится с клавиатуры', async ({ page }) => {
  await page.keyboard.press('Space');
  await expect(page.getByText('тур 2 из 38')).toBeVisible();

  await page.keyboard.press('Shift+Space');
  await expect(page.getByText('сезон завершён')).toBeVisible();

  await page.keyboard.press('KeyN');
  await expect(page.getByText('тур 1 из 38')).toBeVisible();
  await page.keyboard.press('Digit8');
  await expect(page.getByText('сезон 2 · тур 1 из 38')).toBeVisible();
});

test('раскладка соответствует форм-фактору, область нажатия не меньше 44px', async ({
  page,
}, info) => {
  const nav = await page.getByRole('navigation').boundingBox();
  const main = await page.getByRole('main').boundingBox();
  expect(nav).not.toBeNull();
  expect(main).not.toBeNull();
  if (nav === null || main === null) {
    return;
  }

  if (info.project.name === 'wide') {
    expect(nav.x).toBe(0);
    expect(main.x).toBeGreaterThanOrEqual(nav.width);
  } else {
    expect(nav.y).toBeGreaterThan(main.y);
    expect(nav.width).toBeGreaterThan(main.width - 1);
  }

  const buttons = page.getByRole('navigation').getByRole('button');
  for (let i = 0; i < (await buttons.count()); i += 1) {
    const box = await buttons.nth(i).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
  }
});
