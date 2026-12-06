/**
 * Навигация тестов по разделам FC: вкладка раздела в шапке (в узкой раскладке —
 * внизу экрана), затем карточка карусели экрана второго уровня. Старые имена
 * экранов сохраняются, чтобы сценарии читались как раньше.
 */
import type { Page } from '@playwright/test';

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
  Академия: ['Академия', 'youth'],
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
