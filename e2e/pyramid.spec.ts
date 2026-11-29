/**
 * Пирамида: карьера во втором дивизионе Англии. При seed и тренере по
 * умолчанию Bramley Town занимает пятое место и выигрывает плей-офф —
 * тест проходит сезон и проверяет повышение на экранах. Если смена движка
 * или баланса сдвинет этот исход, клуб выбирается заново: раньше им был
 * FC Lindhaven, затем Bramley Town; исходы сдвигали сыгранность
 * (итерация 29), мораль от трансферов (итерация 35) и вес класса в xG
 * (итерация 38).
 */
import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

async function open(page: Page, tab: string): Promise<void> {
  const button = page.getByRole('navigation').getByRole('button', { name: tab });
  if (await button.isVisible()) {
    await button.click();
    return;
  }
  await page.getByTestId('more-button').click();
  await page.getByTestId('more-menu').getByRole('button', { name: tab }).click();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('career.pref.tempo') === null) {
      localStorage.setItem('career.pref.tempo', 'instant');
    }
  });
  await page.goto('/');
});

test('сезон во втором дивизионе заканчивается повышением', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.getByRole('button', { name: 'Новая карьера' }).click();
  const divisions = page.getByRole('group', { name: 'Дивизионы' });
  await divisions.getByRole('button', { name: 'Первый дивизион' }).click();
  const clubs = page.getByRole('table', { name: 'Клубы лиги' });
  await expect(clubs.getByRole('row')).toHaveCount(21);
  const bramley = clubs.getByRole('row').filter({ hasText: 'Bramley Town' });
  await expect(bramley).toBeVisible();
  await bramley.getByRole('button', { name: 'Выбрать' }).click();
  await expect(page.getByTestId('club-note')).toHaveText('Ваш клуб: Bramley Town · Первый дивизион · Англия');
  await page.getByRole('button', { name: 'Начать карьеру' }).click();
  const onboarding = page.getByTestId('onboarding');
  await onboarding.getByRole('button', { name: 'Начать' }).click();
  await expect(onboarding).toBeHidden();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bramley Town');
  await expect(page.getByText(/ · Первый дивизион · сезон тур 1 из 38/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Кубок лиги' })).toBeVisible();

  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await expect(page.getByText('сезон завершён')).toBeVisible();

  await open(page, 'Таблица');
  const table = page.getByRole('table', { name: 'Таблица лиги' });
  await expect(table.getByRole('row').nth(5)).toContainText('Bramley Town');
  await expect(page.getByRole('list', { name: 'Зоны таблицы' })).toHaveText(/повышение.*плей-офф.*вылет/s);
  // Плей-офф дивизиона: два полуфинала и финал, клуб прошёл оба раунда.
  const playoff = page.getByRole('table', { name: 'Матчи плей-офф' });
  await expect(playoff.getByRole('row')).toHaveCount(4);
  await expect(playoff.getByRole('row').filter({ hasText: 'финал' }).last()).toContainText(/BRA$/);
  await page.screenshot({ path: `artifacts/screens/${info.project.name}/table-division.png`, fullPage: true });

  await divisions.getByRole('button', { name: 'Высший дивизион' }).click();
  await expect(page.getByText('Высший дивизион · сыграно туров: 38 из 38')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Матчи плей-офф' })).toHaveCount(0);

  await open(page, 'Сезон');
  await page.getByRole('button', { name: 'Начать новый сезон' }).click();
  await expect(page.getByText('сезон 2 · тур 1 из 38')).toBeVisible();
  const moves = page.getByRole('table', { name: 'Переходы между дивизионами' });
  // Англия: по три вниз из высшего и первого, по три наверх из первого и
  // второго; у пяти стран из двух дивизионов — по три в каждую сторону.
  await expect(moves.getByRole('row')).toHaveCount(1 + 12 + 5 * 6);
  await expect(moves.getByRole('row').filter({ hasText: 'Bramley Town' })).toContainText(
    'Первый дивизионВысший дивизионповышение через плей-офф',
  );
  const history = page.getByRole('table', { name: 'Итоги сезонов' });
  await expect(history.getByRole('row').nth(1)).toContainText('повышение');
  await page.screenshot({ path: `artifacts/screens/${info.project.name}/season-promotion.png`, fullPage: true });

  await open(page, 'Хаб');
  await expect(page.getByText(/ · Высший дивизион · сезон тур 1 из 38/)).toBeVisible();
});
