/**
 * Еврокубки: карьера в Ashford United — сильнейшем клубе Ардении, он играет в
 * главном еврокубке. При seed и тренере по умолчанию клуб проходит этап лиги
 * (место не ниже 24-го) и играет в плей-офф. Тест видит турнир в хабе, на
 * экране «Таблица» до и после этапа лиги, рейтинг стран и письмо об итоге
 * этапа. Если смена движка или баланса сдвинет этот исход, клуб выбирается заново.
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

test('клуб проходит этап лиги еврокубка', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.getByRole('button', { name: 'Новая карьера' }).click();
  // Страны переключают дивизионы: у Валькарии свои два, Ардения — по умолчанию.
  const countries = page.getByRole('group', { name: 'Страны' });
  await expect(countries.getByRole('button')).toHaveCount(6);
  await countries.getByRole('button', { name: 'Валькария' }).click();
  await expect(page.getByRole('group', { name: 'Дивизионы' }).getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('table', { name: 'Клубы лиги' }).getByRole('row')).toHaveCount(19);
  await expect(page.getByTestId('club-note')).toHaveText('Ваш клуб: Ashford United · Высший дивизион · Ардения');
  await page.getByRole('button', { name: 'Начать карьеру' }).click();
  const onboarding = page.getByTestId('onboarding');
  await onboarding.getByRole('button', { name: 'Начать' }).click();
  await expect(onboarding).toBeHidden();

  // Жребий этапа лиги известен со старта: в хабе плитка турнира с первым соперником.
  await expect(page.getByRole('heading', { name: 'Лига Континента' })).toBeVisible();
  await expect(page.getByText(/этап лиги, тур 1 · \d+ сентября/)).toBeVisible();

  await open(page, 'Таблица');
  const tournaments = page.getByRole('group', { name: 'Турниры' });
  await tournaments.getByRole('button', { name: 'Лига Континента' }).click();
  const league = page.getByRole('table', { name: 'Таблица этапа лиги' });
  await expect(league.getByRole('row')).toHaveCount(37);
  await expect(page.getByText('Сетка появится после этапа лиги.')).toBeVisible();

  await open(page, 'Хаб');
  await page.getByRole('button', { name: 'Сыграть сезон' }).click();
  await expect(page.getByText('сезон завершён')).toBeVisible();

  await open(page, 'Таблица');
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
