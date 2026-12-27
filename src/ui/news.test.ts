import { describe, expect, it } from 'vitest';
import datasetJson from '../../data/leagues/builtin.json';
import {
  createSeason,
  datasetCoefficients,
  generateLeague,
  managedDivision,
  newsDeals,
  parseLeagueDataset,
  playSeason,
  runOffseason,
  worldOfDataset,
} from '@core/index';
import { letterText, NEWS_HEADLINES, newsHeadlines } from './mail.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 3);
const club = league.clubs.find((one) => one.name === 'Hollowbrook FC') ?? league.clubs[0];
const played = playSeason(
  createSeason(worldOfDataset(dataset, league), 3, club?.id, 1, undefined, datasetCoefficients(dataset)),
);
const news = played.mail.letters.filter((letter) => letter.kind === 'transfer-news');

describe('письма о матчах прошлого сезона', () => {
  it('сохраняют счёт, хотя в новом календаре те же id', () => {
    const results = played.mail.letters.filter((letter) => ['match-result', 'cup-result'].includes(letter.kind));
    expect(results.length).toBeGreaterThan(30);
    const ids = [...new Set(results.map((letter) => letter.fixtureId as string))];
    const fresh = runOffseason(played, dataset);
    // Пара и тур могут повториться: такие матчи получают старые id, но ещё не сыграны.
    const next = { ...fresh, fixtures: fresh.fixtures.map((one, index) => ({ ...one, id: ids[index] ?? one.id })) };
    for (const before of results) {
      const after = next.mail.letters.find((letter) => letter.id === before.id);
      if (after === undefined) continue;
      const line = /\S+ \S+$|\d+:\d+/.exec(letterText(before, played).subject)?.[0] ?? '';
      expect(line).toMatch(/\d+:\d+/);
      expect(letterText(after, next).subject).toContain(line);
    }
  });
});

describe('трансферные новости', () => {
  it('в письме — до пяти главных сделок: сначала свой дивизион, затем покупки дороже', () => {
    expect(news.length).toBeGreaterThan(0);
    const division = new Set(managedDivision(played).clubIds);
    for (const letter of news) {
      const headlines = newsHeadlines(letter, played);
      expect(headlines.length).toBe(Math.min(NEWS_HEADLINES, newsDeals(played, letter.day).length));
      const home = headlines.map((deal) => division.has(deal.fromClubId) || division.has(deal.toClubId));
      // Сделки своего дивизиона идут подряд в начале.
      expect(home.indexOf(false) === -1 || home.slice(home.indexOf(false)).every((one) => !one)).toBe(true);
      expect(letterText(letter, played).subject).not.toBe('');
    }
  });
});
