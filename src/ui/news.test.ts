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
