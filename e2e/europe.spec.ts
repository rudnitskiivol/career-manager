/**
 * Еврокубки: карьера в Ashford United — сильнейшем клубе Англии, он играет в
 * главном еврокубке. При seed и тренере по умолчанию клуб проходит этап лиги
 * (место не ниже 24-го) и играет в плей-офф. Тест видит турнир в хабе, на
 * экране «Таблица» до и после этапа лиги, рейтинг стран и письмо об итоге
 * этапа. Если смена движка или баланса сдвинет этот исход, клуб выбирается заново.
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

test('клуб проходит этап лиги еврокубка', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.getByRole('button', { name: 'Новая карьера' }).click();
  // Страны переключают дивизионы: у Испании свои два, Англия — по умолчанию.
  const countries = page.getByRole('group', { name: 'Страны' });
  await expect(countries.getByRole('button')).toHaveCount(6);
  await countries.getByRole('button', { name: 'Испания' }).click();
  await expect(page.getByRole('group', { name: 'Дивизионы' }).getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('group', { name: 'Клубы лиги' }).getByRole('button')).toHaveCount(18);
  // Справа — клуб выбранной страны, а не прежний; второй дивизион берёт своего.
  const note = page.getByTestId('club-note');
  await expect(note).toHaveText(/^Ваш клуб: .+ · Испания$/);
  const top = await note.textContent();
  await page.getByRole('group', { name: 'Дивизионы' }).getByRole('button').nth(1).click();
  await expect(note).not.toHaveText(top ?? '');
  await countries.getByRole('button', { name: 'Англия' }).click();
  await expect(note).toHaveText('Ваш клуб: Ashford United · Высший дивизион · Англия');
  await page.getByRole('button', { name: 'Выбрать клуб' }).click();
  await page.getByRole('button', { name: 'Начать карьеру' }).click();
  const onboarding = page.getByTestId('onboarding');
  await onboarding.getByRole('button', { name: 'Начать' }).click();
  await expect(onboarding).toBeHidden();

  // Жребий этапа лиги известен со старта: турнир — в карточке «Турниры» Офиса.
  await openSection(page, 'Офис');
  await expect(page.getByTestId('card-tournaments')).toContainText('Лига Континента');

  // Еврокубки и рейтинг стран — вкладки экрана «Турниры», как в FC.
  await open(page, 'Турниры');
  const tournaments = page.getByRole('navigation', { name: 'Вкладки экрана' });
  await tournaments.getByRole('button', { name: 'Лига Континента' }).click();
  const league = page.getByRole('table', { name: 'Таблица этапа лиги' });
  await expect(league.getByRole('row')).toHaveCount(37);
  await expect(page.getByText('Сетка появится после этапа лиги.')).toBeVisible();

  await open(page, 'Хаб');
  await wholeSeason(page);
  await expect(page.getByTestId('season-note').filter({ hasText: 'сезон завершён' })).toBeVisible();

  await open(page, 'Турниры');
  await tournaments.getByRole('button', { name: 'Лига Континента' }).click();
  await expect(league.getByRole('row').filter({ hasText: 'Ashford United' })).toHaveCount(1);
  const position = await league
    .getByRole('row')
    .evaluateAll((rows) => rows.findIndex((row) => row.textContent?.includes('Ashford United') === true));
  expect(position).toBeGreaterThanOrEqual(1);
  expect(position).toBeLessThanOrEqual(24);
  const bracket = page.getByRole('table', { name: /^Пары: / });
  await expect(page.getByRole('table', { name: 'Пары: финал' })).toHaveCount(1);
  await expect(bracket.filter({ hasText: 'ASH' }).first()).toBeVisible();
  await page.screenshot({ path: `artifacts/screens/${info.project.name}/table-europe.png`, fullPage: true });

  await tournaments.getByRole('button', { name: 'Рейтинг стран' }).click();
  await expect(page.getByRole('table', { name: 'Коэффициенты стран' }).getByRole('row')).toHaveCount(7);

  await open(page, 'Почта');
  await expect(page.getByText(/Лига Континента: .*Ashford United/).first()).toBeVisible();
});
