/**
 * Пирамида: карьера во втором дивизионе Англии. При seed и тренере по
 * умолчанию Dunford Rovers со второго места поднимается напрямую, а
 * плей-офф за третье место играют другие — тест проходит сезон и проверяет
 * повышение и плей-офф на экранах. Если смена движка или баланса сдвинет
 * этот исход, клуб выбирается заново: раньше им был FC Lindhaven, затем
 * Bramley Town через плей-офф с пятого места и напрямую, снова FC Lindhaven;
 * исходы сдвигали сыгранность (итерация 29), мораль от трансферов
 * (итерация 35), вес класса в xG (итерация 38), автосостав без жадности по
 * слотам, интерес ИИ к составу тренера и рынок мира по жребию на 20 клубов
 * (итерация 41), запасной вратарь на скамейке (первое место стало вторым),
 * разведённые однофамильцы (второе снова стало первым); правила аренды
 * сменили клуб на Dunford Rovers — второе место, тоже напрямую.
 */
import { expect, test } from '@playwright/test';
import { open, openSection, wholeSeason } from './nav.ts';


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
  const clubs = page.getByRole('group', { name: 'Клубы лиги' });
  await expect(clubs.getByRole('button')).toHaveCount(20);
  const dunford = clubs.getByRole('button', { name: 'Dunford Rovers' });
  await expect(dunford).toBeVisible();
  await dunford.click();
  await expect(page.getByTestId('club-note')).toHaveText('Ваш клуб: Dunford Rovers · Первый дивизион · Англия');
  await page.getByRole('button', { name: 'Выбрать клуб' }).click();
  await page.getByRole('button', { name: 'Начать карьеру' }).click();
  const onboarding = page.getByTestId('onboarding');
  await onboarding.getByRole('button', { name: 'Начать' }).click();
  await expect(onboarding).toBeHidden();

  await expect(page.getByTestId('club-name')).toHaveText('Dunford Rovers');
  await expect(page.getByText(/ · Первый дивизион · тур 1 из 38/)).toBeVisible();
  // Кубки клуба — на карточке «Турниры» в Офисе.
  await openSection(page, 'Офис');
  await expect(page.getByTestId('card-tournaments')).toContainText('Кубок лиги');
  await openSection(page, 'Центр');

  await wholeSeason(page);
  await expect(page.getByTestId('season-note').filter({ hasText: 'сезон завершён' })).toBeVisible();

  await open(page, 'Таблица');
  const table = page.getByRole('table', { name: 'Таблица лиги' });
  // Напрямую поднимаются двое: строка 0 — заголовок.
  await expect(table.getByRole('row').nth(2)).toContainText('Dunford Rovers');
  await expect(page.getByRole('list', { name: 'Зоны таблицы' })).toHaveText(/повышение.*плей-офф.*вылет/s);
  // Плей-офф дивизиона: два полуфинала и финал, без клуба — он поднялся напрямую.
  const playoff = page.getByRole('table', { name: 'Матчи плей-офф' });
  await expect(playoff.getByRole('row')).toHaveCount(4);
  await expect(playoff).not.toContainText('DUN');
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
  const promoted = moves.getByRole('row').filter({ hasText: 'Dunford Rovers' });
  await expect(promoted).toContainText('Первый дивизионВысший дивизионповышение');
  await expect(promoted).not.toContainText('через плей-офф');
  const history = page.getByRole('table', { name: 'Итоги сезонов' });
  await expect(history.getByRole('row').nth(1)).toContainText('повышение');
  await page.screenshot({ path: `artifacts/screens/${info.project.name}/season-promotion.png`, fullPage: true });

  await open(page, 'Хаб');
  await expect(page.getByText(/ · Высший дивизион · тур 1 из 38/)).toBeVisible();
});
