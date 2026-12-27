/**
 * Навигация тестов по разделам FC: вкладка раздела в шапке (в узкой раскладке —
 * внизу экрана), затем карточка карусели экрана второго уровня. Старые имена
 * экранов сохраняются, чтобы сценарии читались как раньше.
 */
import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';

const SECTIONS = ['Центр', 'Уведомления', 'Состав', 'Трансферы', 'Академия', 'Офис'] as const;
type Section = (typeof SECTIONS)[number];

/** Экран → раздел и карточка карусели (без карточки — сам раздел). */
const ROUTES: Readonly<Record<string, readonly [Section, string?]>> = {
  Хаб: ['Центр'],
  Центр: ['Центр'],
  Почта: ['Уведомления'],
  Состав: ['Состав', 'players'],
  'Управление командой': ['Состав', 'team'],
  Тренировки: ['Состав', 'development'],
  Трансферы: ['Трансферы', 'search'],
  'Трансферный центр': ['Трансферы', 'hub'],
  'Скауты рынка': ['Трансферы', 'scouts'],
  'Свободные агенты': ['Трансферы', 'free'],
  'История сделок': ['Трансферы', 'history'],
  Академия: ['Академия', 'youth'],
  'Молодёжные скауты': ['Академия', 'scouts'],
  Таблица: ['Офис', 'standings'],
  Календарь: ['Офис', 'calendar'],
  Финансы: ['Офис', 'finances'],
  Турниры: ['Офис', 'tournaments'],
  Сезон: ['Офис', 'summary'],
  Совет: ['Офис', 'career'],
  Задачи: ['Офис', 'objectives'],
};

/** Открыть раздел: видимая вкладка разделов или цифра раздела на клавиатуре. */
export async function openSection(page: Page, section: Section): Promise<void> {
  const tab = page
    .getByRole('navigation', { name: 'Разделы' })
    .filter({ visible: true })
    .getByRole('button', { name: section });
  if ((await tab.count()) > 0) {
    await tab.first().click();
    return;
  }
  await page.keyboard.press(`Digit${SECTIONS.indexOf(section) + 1}`);
}

export async function open(page: Page, name: string): Promise<void> {
  if (name === 'Настройки') {
    await page.keyboard.press('KeyS');
    return;
  }
  if (name === 'Клавиши') {
    await page.keyboard.press('Slash');
    return;
  }
  if (name === 'Матч') {
    await openSection(page, 'Центр');
    // Итоги матча — по карточке последнего матча в Центре.
    await page.getByRole('button', { name: 'Итоги матча' }).click();
    return;
  }
  const route = ROUTES[name];
  if (route === undefined) {
    throw new Error(`Нет маршрута к экрану «${name}»`);
  }
  const [section, card] = route;
  await openSection(page, section);
  if (card !== undefined) {
    await page.getByTestId(`card-${card}`).click();
  }
}

/** Главная кнопка Центра: «Продолжить», «К матчу» или «Новый сезон». */
export function advanceButton(page: Page) {
  return page.getByTestId('advance');
}

/** День тура: в Центре главная кнопка ведёт к матчу. */
export function matchDayButton(page: Page) {
  return page.getByRole('button', { name: 'К матчу', exact: true });
}

/** Быстрая симуляция тура — из предматча, как в FC; из Центра — через «К матчу». */
export async function quickSim(page: Page, { leave = true }: { readonly leave?: boolean } = {}): Promise<void> {
  const matchDay = matchDayButton(page);
  if (await matchDay.isVisible()) {
    await matchDay.click();
  }
  await page.getByRole('button', { name: 'Быстрая симуляция', exact: true }).click();
  // После матча — его итоги, как в FC; «Продолжить» возвращает в Центр.
  if (leave) {
    await page.getByTestId('post-continue').click();
  }
}

/** Живой матч — «Играть матч» на предматче. */
export async function playLive(page: Page): Promise<void> {
  const matchDay = matchDayButton(page);
  if (await matchDay.isVisible()) {
    await matchDay.click();
  }
  await page.getByRole('button', { name: 'Играть матч', exact: true }).click();
  // Матч начинается сам; тестам удобнее вести минуты вручную.
  await page.getByRole('button', { name: 'Пауза', exact: true }).click();
}

/** Вторичные действия симуляции — в меню рядом с «Продолжить». */
export async function simMenu(page: Page, item: 'До события' | 'Новый сезон') {
  await page.getByTestId('sim-menu').click();
  return page.getByRole('menuitem', { name: item });
}

/** Одно нажатие «До события»: туры до ближайшей остановки. */
export async function toEvent(page: Page): Promise<void> {
  await (await simMenu(page, 'До события')).click();
}

/** Сезон до 31 мая: «До события», пока главная кнопка не станет «Новым сезоном». */
export async function wholeSeason(page: Page): Promise<void> {
  const done = page.getByTestId('advance').filter({ hasText: 'Новый сезон' });
  // Остановок за сезон — около двух десятков; запас на случай щедрого рынка.
  for (let press = 0; press < 80 && !(await done.isVisible()); press += 1) {
    await toEvent(page);
  }
  await expect(done).toBeVisible();
}

/** Разбор сезона: главная кнопка «Новый сезон» после последнего дня сезона, раньше — пункт меню. */
export async function openReview(page: Page): Promise<void> {
  const advance = page.getByRole('button', { name: 'Новый сезон', exact: true });
  if (await advance.isVisible()) {
    await advance.click();
  } else {
    await (await simMenu(page, 'Новый сезон')).click();
  }
}

export async function newSeason(page: Page): Promise<void> {
  await openReview(page);
  // Сначала разбор сезона с вердиктом совета, как в FC; межсезонье — по кнопке на нём.
  await page.getByTestId('review-start').click();
}

/** Фильтр поиска игроков: листать карточку «◄ значение ►», пока не встанет нужное. */
export async function pickFilter(page: Page, label: string, value: string | RegExp): Promise<void> {
  const current = page.getByRole('button', { name: `${label}: сменить значение` });
  for (let step = 0; step < 40; step += 1) {
    const text = await current.innerText();
    if (typeof value === 'string' ? text === value : value.test(text)) {
      return;
    }
    await page.getByRole('button', { name: `${label}: следующее значение` }).click();
  }
  throw new Error(`Фильтр «${label}» не принял значение ${String(value)}`);
}

/** Шаг фильтра вперёд: для списков, где важен не текст, а позиция. */
export async function stepFilter(page: Page, label: string, times = 1): Promise<void> {
  for (let step = 0; step < times; step += 1) {
    await page.getByRole('button', { name: `${label}: следующее значение` }).click();
  }
}

/** Карточка игрока в выдаче поиска и его полное имя из подписи «имя · позиция · рейтинг». */
export async function resultCard(page: Page, index = 0) {
  const card = page.getByRole('group', { name: 'Результаты поиска' }).getByRole('button').nth(index);
  const label = (await card.getAttribute('aria-label')) ?? '';
  return { card, name: label.split(' · ')[0] ?? '', overall: label.split(' · ')[2] ?? '' };
}

/**
 * Строка «◄ значение ►» (настройки): ► (или ◄ для громкости, у неё нет круга)
 * листает, пока код значения в `data-value` не станет нужным. Подписи зависят
 * от языка, коды — нет.
 */
export async function pickRow(row: Locator, value: string, way: 'next' | 'prev' = 'next'): Promise<void> {
  const current = row.locator('[data-value]');
  for (let step = 0; step < 40; step += 1) {
    const now = await current.getAttribute('data-value');
    if (now === value) {
      return;
    }
    await (way === 'next' ? row.locator('.arr').last() : row.locator('.arr').first()).click();
    await expect(current).not.toHaveAttribute('data-value', now ?? '');
  }
  throw new Error(`значение ${value} не найдено в строке`);
}

/** Код текущего значения строки «◄ значение ►». */
export function rowValue(row: Locator): Locator {
  return row.locator('[data-value]');
}
