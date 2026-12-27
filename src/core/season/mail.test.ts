import { describe, expect, it } from 'vitest';
import datasetJson from '../../../data/leagues/default.json';
import { parseLeagueDataset } from '../data/dataset.ts';
import { generateLeague } from '../model/generate.ts';
import type { CareerEventKind } from '../career/types.ts';
import type { Club } from '../model/types.ts';
import { runOffseason } from '../offseason/offseason.ts';
import type { TransferOffer } from '../transfer/types.ts';
import { setManagedClub } from './board.ts';
import { advanceDay, continueToStop, playSeason } from './day.ts';
import type { Letter, LetterDraft, MailKind } from './mail.ts';
import {
  careerLetters,
  EMPTY_MAIL,
  expireMail,
  isAwaitingReply,
  mailCategory,
  markAllRead,
  markMatchesRead,
  markRead,
  MAIL_KINDS,
  newsDeals,
  sendMail,
  unreadCount,
} from './mail.ts';
import type { SeasonState } from './season.ts';
import { createSeason, isMatchDay, playMatchDay } from './season.ts';
import { weekday } from '../time/date.ts';
import { acceptIncoming, rejectIncoming } from './transfers.ts';

const dataset = parseLeagueDataset(datasetJson);
const league = generateLeague(dataset, 2026);
const managedId = (league.clubs[0] as Club).id;
const fresh = createSeason(league, 2026, managedId);

/** Сезон по дням без ответов на письма: всё, что ждёт решения, обязано истечь. */
function playIgnoringMail(state: SeasonState): SeasonState {
  let current = state;
  for (;;) {
    if (isMatchDay(current)) {
      current = playMatchDay(current);
      continue;
    }
    const step = continueToStop(current);
    current = step.season;
    if (step.stop === 'season-end') return current;
  }
}

const ignored = playIgnoringMail(fresh);
const letters = ignored.mail.letters;
const ofKind = (kind: MailKind, list: readonly Letter[] = letters) =>
  list.filter((letter) => letter.kind === kind);

/** День, на который пришло первое входящее предложение, и само предложение. */
function firstOffer(): { state: SeasonState; offer: TransferOffer } {
  let current = playMatchDay(fresh);
  while (current.transfer.incoming.length === 0) {
    const step = advanceDay(current);
    current = isMatchDay(step.season) ? playMatchDay(step.season) : step.season;
  }
  return { state: current, offer: current.transfer.incoming[0] as TransferOffer };
}

describe('почта сезона', () => {
  it('карьера начинается с письма о назначении и задаче', () => {
    expect(fresh.mail.letters.map((letter) => letter.kind)).toEqual(['career-event', 'objective-set']);
    expect(fresh.mail.letters[0]?.careerEvent).toBe('hired');
    expect(fresh.mail.letters[1]?.value).toBe(fresh.career.objective.targetPlace);
    expect(unreadCount(fresh.mail)).toBe(2);
  });

  it('каждый матч клуба — письмо в день матча', () => {
    const results = ofKind('match-result');
    expect(results).toHaveLength(38);
    for (const letter of results) {
      const fixture = ignored.fixtures.find((one) => one.id === letter.fixtureId);
      expect(fixture?.date).toBe(letter.day);
      expect([fixture?.homeId, fixture?.awayId]).toContain(managedId);
    }
  });

  it('каждое входящее предложение и каждая травма клуба приходят письмом', () => {
    const offerIds = new Set(ofKind('offer-received').map((letter) => letter.offerId));
    expect(offerIds.size).toBeGreaterThan(0);
    const injuries = ignored.fixtures.flatMap((fixture) =>
      (fixture.events ?? [])
        .filter((event) => event.kind === 'injury' && event.clubId === managedId)
        .map((event) => ({ day: fixture.date, playerId: event.playerId })),
    );
    const injured = ofKind('player-injured');
    for (const injury of injuries) {
      expect(
        injured.some((letter) => letter.day === injury.day && letter.playerId === injury.playerId),
        `${injury.playerId} в день ${injury.day}`,
      ).toBe(true);
    }
  });

  it('окна: два дедлайна, зимнее открытие и два закрытия', () => {
    expect(ofKind('window-deadline').map((letter) => letter.window)).toEqual(['summer', 'winter']);
    expect(ofKind('window-opened').map((letter) => letter.window)).toEqual(['winter']);
    expect(ofKind('window-closed').map((letter) => letter.window)).toEqual(['summer', 'winter']);
  });

  it('без ответа письмо просрочено, а предложение снято', () => {
    const offers = ofKind('offer-received');
    expect(offers.every((letter) => letter.resolution === 'expired')).toBe(true);
    expect(offers.every((letter) => !letter.read)).toBe(true);
    expect(ignored.transfer.incoming).toHaveLength(0);
    // Открытым может остаться только то, чей срок ещё не вышел: пресса после последнего тура.
    for (const letter of letters.filter(isAwaitingReply)) {
      expect(letter.dueDay).toBeGreaterThanOrEqual(ignored.date);
    }
  });

  it('письма идут по порядку дат с уникальными номерами', () => {
    const days = letters.map((letter) => letter.day);
    expect(days).toEqual([...days].sort((a, b) => a - b));
    expect(new Set(letters.map((letter) => letter.id)).size).toBe(letters.length);
    expect(ignored.mail.nextNo).toBe(letters.length + 1);
  });

  it('каждое письмо относится к одной из четырёх категорий', () => {
    for (const kind of MAIL_KINDS) {
      expect(['board', 'transfers', 'squad', 'league']).toContain(mailCategory(kind));
    }
  });
});

describe('трансферные новости', () => {
  const news = ofKind('transfer-news');

  it('по понедельникам: каждая сделка ИИ-клубов попадает в новости ровно раз', () => {
    expect(news.length).toBeGreaterThan(0);
    expect(news.every((letter) => weekday(letter.day) === 0)).toBe(true);
    for (const letter of news) {
      expect(letter.value).toBe(newsDeals(ignored, letter.day).length);
      expect(mailCategory(letter.kind)).toBe('transfers');
    }
    const reported = news.flatMap((letter) => newsDeals(ignored, letter.day));
    const aiDeals = ignored.transfer.deals.filter(
      (deal) => deal.fromClubId !== managedId && deal.toClubId !== managedId,
    );
    expect(reported).toHaveLength(aiDeals.length);
    expect(new Set(reported)).toEqual(new Set(aiDeals));
  });

  it('сделки клуба тренера в новости не входят — о них свои письма', () => {
    for (const letter of news) {
      for (const deal of newsDeals(ignored, letter.day)) {
        expect(deal.fromClubId).not.toBe(managedId);
        expect(deal.toClubId).not.toBe(managedId);
      }
    }
  });
});

describe('ответ на письмо', () => {
  it('входящее предложение останавливает время до срока ответа', () => {
    const { state, offer } = firstOffer();
    const letter = state.mail.letters.find((one) => one.offerId === offer.id) as Letter;
    expect(isAwaitingReply(letter)).toBe(true);
    expect(letter.dueDay).toBeGreaterThanOrEqual(letter.day);
    expect(letter.playerName).toBeDefined();
  });

  it('принятое и отклонённое закрывают письмо', () => {
    const { state, offer } = firstOffer();
    const accepted = acceptIncoming(state, offer.id);
    expect(accepted.mail.letters.find((one) => one.offerId === offer.id)?.resolution).toBe('accepted');
    const rejected = rejectIncoming(state, offer.id);
    expect(rejected.mail.letters.find((one) => one.offerId === offer.id)?.resolution).toBe('rejected');
  });

  it('после срока принять нельзя: письмо просрочено', () => {
    const { state, offer } = firstOffer();
    const letter = state.mail.letters.find((one) => one.offerId === offer.id) as Letter;
    let current = state;
    while (current.date <= (letter.dueDay as number)) {
      const step = advanceDay(current);
      current = isMatchDay(step.season) ? playMatchDay(step.season) : step.season;
    }
    expect(current.transfer.incoming.some((one) => one.id === offer.id)).toBe(false);
    expect(current.mail.letters.find((one) => one.offerId === offer.id)?.resolution).toBe('expired');
    expect(acceptIncoming(current, offer.id)).toBe(current);
  });
});

describe('прочитанное', () => {
  it('просроченное предложение снова непрочитано, пропущенная пресса — нет', () => {
    const late = (['offer-received', 'press-conference'] as const).map((kind) => ({ kind, day: 1, dueDay: 2, offerId: kind }));
    const mail = sendMail(EMPTY_MAIL, late as unknown as LetterDraft[]);
    const expired = expireMail(mail, 3, new Set(['offer-received', 'press-conference']));
    expect(expired.letters.map((one) => [one.resolution, one.read])).toEqual([
      ['expired', false],
      ['expired', true],
    ]);
  });

  it('отметка одного и всех писем', () => {
    const first = fresh.mail.letters[0] as Letter;
    const one = markRead(fresh.mail, first.id);
    expect(unreadCount(one)).toBe(1);
    expect(markRead(one, first.id)).toBe(one);
    expect(unreadCount(markAllRead(fresh.mail))).toBe(0);
    expect(markAllRead(EMPTY_MAIL)).toBe(EMPTY_MAIL);
  });

  it('показанный матч гасит только письмо о своём счёте', () => {
    const letters = sendMail(EMPTY_MAIL, [
      { day: 1, kind: 'match-result', fixtureId: 'a' },
      { day: 1, kind: 'cup-result', fixtureId: 'b' },
      { day: 1, kind: 'cup-draw', fixtureId: 'a' },
      { day: 1, kind: 'press-conference', fixtureId: 'a', dueDay: 3 },
    ]);
    const seen = markMatchesRead(letters, ['a']);
    expect(seen.letters.map((letter) => letter.read)).toEqual([true, false, false, false]);
    expect(markMatchesRead(seen, ['a'])).toBe(seen);
  });
});

describe('совет и межсезонье', () => {
  it('смена клуба — письма о назначении и задаче, входящие прежнего клуба просрочены', () => {
    const { state, offer } = firstOffer();
    const other = (league.clubs[5] as Club).id;
    const moved = setManagedClub(state, other);
    expect(moved.mail.letters.find((one) => one.offerId === offer.id)?.resolution).toBe('expired');
    const fresh = moved.mail.letters.slice(state.mail.letters.length);
    expect(fresh.map((one) => one.kind)).toEqual(['career-event', 'objective-set']);
    expect(fresh.every((one) => one.clubId === other)).toBe(true);
  });

  it('провал с предупреждением или увольнением — одно письмо о решении', () => {
    const mark = (kind: CareerEventKind) => ({ seasonNo: 1, kind, clubId: fresh.managedClubId, trust: 30 });
    const known = fresh.career.events.length;
    const letters = (...kinds: CareerEventKind[]) =>
      careerLetters({ ...fresh, career: { ...fresh.career, events: [...fresh.career.events, ...kinds.map(mark)] } }, known, 1).map(
        (letter) => letter.careerEvent,
      );
    expect(letters('objective-failed', 'warned')).toEqual(['warned']);
    expect(letters('objective-failed', 'fired')).toEqual(['fired']);
    expect(letters('objective-failed')).toEqual(['objective-failed']);
    expect(letters('objective-met')).toEqual(['objective-met']);
  });

  it('новый сезон приносит итоги, решение совета и задачу', () => {
    const next = runOffseason(playSeason(fresh), dataset);
    const before = playSeason(fresh).mail.letters.length;
    const offseason = next.mail.letters.slice(before);
    expect(offseason.every((letter) => letter.day === next.date)).toBe(true);
    expect(ofKind('season-summary', offseason)).toHaveLength(1);
    // Решение совета — одно письмо, а не «задача провалена» плюс «предупреждение».
    const verdict = ofKind('career-event', offseason).map((letter) => letter.careerEvent);
    expect(verdict).toHaveLength(1);
    expect(['objective-met', 'objective-failed', 'warned', 'fired']).toContain(verdict[0]);
    if (next.career.employed) {
      expect(ofKind('objective-set', offseason)).toHaveLength(1);
    }
    expect(ofKind('job-offer', offseason)).toHaveLength(next.career.offers.length);
    expect(next.mail.letters.filter(isAwaitingReply).every((one) => one.day === next.date)).toBe(true);
  });

  it('письма прошлого сезона помнят свой матч: в новом календаре его уже нет', () => {
    const played = playSeason(fresh);
    const next = runOffseason(played, dataset);
    const results = ofKind('match-result', next.mail.letters.slice(0, played.mail.letters.length));
    expect(results.length).toBeGreaterThan(0);
    for (const letter of results) {
      const fixture = played.fixtures.find((one) => one.id === letter.fixtureId);
      expect(letter.match, letter.id).toEqual({
        homeId: fixture?.homeId,
        awayId: fixture?.awayId,
        round: fixture?.round,
        result: fixture?.result,
      });
    }
  });
});
