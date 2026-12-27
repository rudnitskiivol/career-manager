/**
 * Тексты писем. Ядро хранит в письме коды и ссылки, здесь из них собираются
 * тема и текст из каталога `letters`: клуб и матч берутся из сезона, имя
 * игрока — из самого письма.
 */
import type {
  CupState,
  EuropeNames,
  Letter,
  MailCategory,
  PenaltyScore,
  SeasonState,
  TransferDeal,
} from '@core/index';
import {
  allDivisions,
  euroFormat,
  isAwaitingReply,
  isDecidingLeg,
  managedDivision,
  newsDeals,
  PLEDGE_ROUNDS,
  PLEDGE_STARTS,
  tieLegs,
  tieWinner,
} from '@core/index';
import type { EuroMatch } from './europe.ts';
import { bracketStage, defaultEuroNames, euroMatches, euroStageLabel, euroZone, stageLabel } from './europe.ts';
import { dayMonth, departureLabel, money, positionLabel, ratingText, score } from './format.ts';
import { capitalize } from './i18n/translator.ts';
import { dataName, i18n, t } from './i18n/index.ts';
import type { ScreenId } from './state/game.ts';

export function categoryLabel(category: MailCategory): string {
  return t(`letters.category.${category}`);
}

export interface LetterText {
  readonly subject: string;
  readonly body: string;
}

/** Строка матча: «Хозяева — Гости 2:1» и пенальти, если были. */
function matchLine(
  club: (id: string | undefined) => string,
  match: { homeId: string; awayId: string; result?: Parameters<typeof score>[0]; penalties?: PenaltyScore },
  withPenalties = true,
): string {
  const line = t('letters.matchLine', { home: club(match.homeId), away: club(match.awayId), score: score(match.result) });
  return match.penalties === undefined || !withPenalties
    ? line
    : line + t('letters.penalties', { home: String(match.penalties.home), away: String(match.penalties.away) });
}

function upperFirst(text: string): string {
  return capitalize(text, i18n().intl);
}

/** Сколько сделок показывает письмо трансферных новостей. */
export const NEWS_HEADLINES = 5;

/**
 * Главные сделки недели для трансферных новостей: сначала дивизион тренера,
 * потом покупки дороже, аренды в конце — как лента новостей FC.
 */
export function newsHeadlines(letter: Letter, season: SeasonState): TransferDeal[] {
  const division = new Set(managedDivision(season).clubIds);
  const home = (deal: TransferDeal) => (division.has(deal.fromClubId) || division.has(deal.toClubId) ? 0 : 1);
  const loan = (deal: TransferDeal) => (deal.kind === 'loan' ? 1 : 0);
  return newsDeals(season, letter.day)
    .sort((a, b) => home(a) - home(b) || loan(a) - loan(b) || b.fee - a.fee || (a.playerId < b.playerId ? -1 : 1))
    .slice(0, NEWS_HEADLINES);
}

export function letterText(letter: Letter, season: SeasonState, europe: EuropeNames = defaultEuroNames()): LetterText {
  const club = (id: string | undefined) =>
    season.world.clubs.find((one) => one.id === id)?.name ?? id ?? '';
  const player = letter.playerName ?? letter.playerId ?? '';
  const value = letter.value ?? 0;
  const window = letter.window ?? 'closed';
  // Матч прошлого сезона письмо хранит само: в новом календаре тот же id у другого матча.
  const archived = letter.match !== undefined;
  // Срок упоминается, только пока на письмо ещё можно ответить.
  const deadline = (offer = false) =>
    isAwaitingReply(letter)
      ? t(offer ? 'letters.deadline.offer' : 'letters.deadline', { date: dayMonth(letter.dueDay ?? letter.day) })
      : '';

  switch (letter.kind) {
    case 'offer-received': {
      // Письма старых сейвов без пометки: вид подскажет предложение, пока оно живо.
      const loan =
        letter.loan === true ||
        season.transfer.incoming.some((offer) => offer.id === letter.offerId && offer.kind === 'loan');
      const kind = loan ? 'loan' : 'buy';
      return {
        subject: t(`letters.offer-received.subject.${kind}`, { club: club(letter.clubId), player }),
        body: t(`letters.offer-received.body.${kind}`, { club: club(letter.clubId), fee: money(value), player, deadline: deadline(true) }),
      };
    }
    case 'window-opened':
      return {
        subject: t(`letters.window-opened.subject.${window}`),
        body: t('letters.window-opened.body', { count: value }),
      };
    case 'window-deadline':
      return {
        subject: t(`letters.window-deadline.subject.${window}`),
        body: t('letters.window-deadline.body'),
      };
    case 'window-closed':
      return {
        subject: t(`letters.window-closed.subject.${window}`),
        body: t('letters.window-closed.body'),
      };
    case 'player-injured':
      return {
        subject: t('letters.player-injured.subject', { player }),
        body: t('letters.player-injured.body', { player, count: value }),
      };
    case 'player-recovered':
      return {
        subject: t('letters.player-recovered.subject', { player }),
        body: t('letters.player-recovered.body', { player }),
      };
    case 'player-suspended':
      return {
        subject: t('letters.player-suspended.subject', { player }),
        body: t('letters.player-suspended.body', { player, count: value }),
      };
    case 'player-departed':
      return {
        subject: t('letters.player-departed.subject', { player }),
        body: t('letters.player-departed.body', {
          player,
          reason: letter.departure === undefined ? t('letters.player-departed.left') : departureLabel(letter.departure),
        }),
      };
    case 'contracts-expiring':
      return {
        subject: t('letters.contracts-expiring.subject', { count: value }),
        body: t('letters.contracts-expiring.body', { count: value }),
      };
    case 'pre-contract':
      return {
        subject: t('letters.pre-contract.subject', { player, club: club(letter.clubId) }),
        body: t('letters.pre-contract.body', { player, club: club(letter.clubId) }),
      };
    case 'player-retiring':
      return {
        subject: t('letters.player-retiring.subject', { player }),
        body: t('letters.player-retiring.body', { player, age: value }),
      };
    case 'transfer-request':
      return {
        subject: t('letters.transfer-request.subject', { player }),
        body: t('letters.transfer-request.body', { player, morale: value }),
      };
    case 'player-request':
      return {
        subject: t('letters.player-request.subject', { player }),
        body: t('letters.player-request.body', {
          player,
          morale: value,
          starts: PLEDGE_STARTS,
          rounds: PLEDGE_ROUNDS,
          deadline: deadline(),
        }),
      };
    case 'pledge-kept':
    case 'pledge-broken':
      return {
        subject: t(`letters.${letter.kind}.subject`, { player }),
        body: t(`letters.${letter.kind}.body`, { player }),
      };
    case 'press-conference': {
      const fixture = letter.match ?? season.fixtures.find((one) => one.id === letter.fixtureId);
      const line = fixture === undefined ? club(letter.clubId) : matchLine(club, fixture, false);
      return {
        subject: t('letters.press-conference.subject', { line }),
        body: t('letters.press-conference.body', { line, deadline: deadline() }),
      };
    }
    case 'cup-result': {
      const cup = cupOfTie(season, letter.fixtureId);
      const tie = archived ? undefined : cup?.ties.find((one) => one.id === letter.fixtureId);
      const played = tie ?? letter.match;
      const line = played === undefined ? club(letter.clubId) : matchLine(club, played);
      const won = value === 1;
      const final =
        tie === undefined
          ? letter.match?.final === true
          : cup?.winnerId !== undefined && tie.winnerId === cup.winnerId;
      const outcome = won ? (final ? 'trophy' : 'through') : 'out';
      // Два кубка за сезон — в теме письма название: «Кубок лиги: вылет» не путается с кубком страны.
      return {
        subject:
          cup === undefined
            ? t(`letters.cup-result.subject.${outcome}`, { line })
            : t(`letters.cup-result.subjectNamed.${outcome}`, { cup: t(`competitions.cup.${cup.kind}`), line }),
        body: t(`letters.cup-result.body.${outcome}`, { line }),
      };
    }
    case 'cup-draw': {
      const drawn = cupOfTie(season, letter.fixtureId);
      const tie = archived ? undefined : drawn?.ties.find((one) => one.id === letter.fixtureId);
      return {
        subject:
          drawn === undefined
            ? t('letters.cup-draw.subject', { club: club(letter.clubId) })
            : t('letters.cup-draw.subjectNamed', { cup: t(`competitions.cup.${drawn.kind}`), club: club(letter.clubId) }),
        body:
          tie === undefined
            ? t('letters.cup-draw.body', { club: club(letter.clubId) })
            : t('letters.cup-draw.bodyDated', { club: club(letter.clubId), date: dayMonth(tie.date) }),
      };
    }
    case 'euro-result': {
      const match = archived ? undefined : euroMatchOf(season, letter.fixtureId);
      if (match === undefined) {
        return {
          subject:
            letter.match === undefined
              ? t('letters.euro-result.unknownSubject', { club: club(letter.clubId) })
              : t('letters.euro-result.archivedSubject', { line: matchLine(club, letter.match) }),
          body: t('letters.euro-result.unknownBody'),
        };
      }
      const { kind, cup, fixture } = match;
      const line = matchLine(club, fixture);
      return {
        subject: t('letters.euro-result.subject', { competition: europe[kind], line }),
        body: t('letters.euro-result.body', {
          stage: upperFirst(euroStageLabel(cup, fixture)),
          line,
          outcome: euroOutcome(match, season.managedClubId),
        }).trim(),
      };
    }
    case 'euro-draw': {
      const match = archived ? undefined : euroMatchOf(season, letter.fixtureId);
      const competition = match === undefined ? t('letters.euro-draw.unknownCompetition') : europe[match.kind];
      const stage = upperFirst(
        match === undefined ? t('letters.euro-draw.unknownStage') : euroStageLabel(match.cup, match.fixture, false),
      );
      return {
        subject: t('letters.euro-draw.subject', { competition, club: club(letter.clubId) }),
        body:
          match === undefined
            ? t('letters.euro-draw.body', { stage, club: club(letter.clubId) })
            : t('letters.euro-draw.bodyDated', { stage, club: club(letter.clubId), date: dayMonth(match.fixture.date) }),
      };
    }
    case 'match-result': {
      const fixture = archived ? undefined : season.fixtures.find((one) => one.id === letter.fixtureId);
      const played = fixture ?? letter.match;
      const line = played === undefined ? club(letter.clubId) : matchLine(club, played, false);
      const bestId = fixture?.playerOfMatch;
      const best = fixture?.ratings?.find((one) => one.playerId === bestId);
      const names = new Map(
        season.world.clubs.flatMap((one) => one.squad.map((p) => [p.id, p.name] as const)),
      );
      const name = bestId === undefined ? '' : (names.get(bestId) ?? bestId);
      const star =
        bestId === undefined
          ? ''
          : best === undefined
            ? t('letters.match-result.star', { player: name })
            : t('letters.match-result.starRated', { player: name, rating: ratingText(best.rating) });
      return {
        subject: line,
        body: t('letters.match-result.body', { round: played?.round ?? '', line, star }),
      };
    }
    case 'season-summary':
      return {
        subject: t('letters.season-summary.subject'),
        body: t('letters.season-summary.body', { club: club(letter.clubId), place: value }),
      };
    case 'development-summary': {
      const growth = season.history.at(-1)?.growth ?? [];
      const down = growth.filter((one) => one.after < one.before).length;
      const line = (one: { playerName: string; before: number; after: number } | undefined) =>
        one === undefined
          ? ''
          : t('letters.growthLine', { player: one.playerName, before: one.before, after: one.after });
      return {
        subject: t('letters.development-summary.subject'),
        body: t('letters.development-summary.body', {
          up: value,
          down,
          best: line(growth[0]),
          worst: line(growth.at(-1)),
        }),
      };
    }
    case 'division-move': {
      // К моменту письма клуб уже в новом дивизионе: название берётся из мира.
      const division = allDivisions(season.world).find((one) => one.clubIds.includes(letter.clubId ?? ''));
      const where =
        division === undefined
          ? ''
          : t('letters.division-move.where', { division: dataName('division', division.id, division.name) });
      const name = club(letter.clubId);
      return value > 0
        ? {
            subject: t('letters.division-move.upSubject', { club: name }),
            body: t('letters.division-move.upBody', { club: name, where }),
          }
        : {
            subject: t('letters.division-move.downSubject', { club: name }),
            body: t('letters.division-move.downBody', { club: name, where }),
          };
    }
    case 'playoff-draw': {
      const fixture = archived ? undefined : season.fixtures.find((one) => one.id === letter.fixtureId);
      const stage = value === 2 ? 'final' : 'semi';
      const when =
        fixture === undefined
          ? ''
          : t(fixture.homeId === season.managedClubId ? 'letters.playoff-draw.home' : 'letters.playoff-draw.away', {
              date: dayMonth(fixture.date),
            });
      return {
        subject: t(`letters.playoff-draw.subject.${stage}`, { club: club(letter.clubId) }),
        body: t(`letters.playoff-draw.body.${stage}`, { club: club(letter.clubId), when }),
      };
    }
    case 'playoff-result': {
      const fixture = letter.match ?? season.fixtures.find((one) => one.id === letter.fixtureId);
      const line = fixture === undefined ? club(letter.clubId) : matchLine(club, fixture);
      const final = fixture?.round === 2;
      const outcome = value === 1 ? (final ? 'promoted' : 'final') : 'out';
      return {
        subject: t(`letters.playoff-result.subject.${outcome}`, { line }),
        body: t(`letters.playoff-result.body.${outcome}`, { line }),
      };
    }
    case 'objective-set':
      return {
        subject: t('letters.objective-set.subject', { place: value }),
        body: t('letters.objective-set.body', { club: club(letter.clubId), place: value, goals: goalsNote(season) }),
      };
    case 'career-event':
      // Совет пишет решением и словами, без голого числа доверия.
      return letter.careerEvent === undefined
        ? {
            subject: t('letters.career-event.subject', { event: t('letters.career-event.decision') }),
            body: t('letters.career-event.body', { club: club(letter.clubId), trust: value }),
          }
        : {
            subject: t(`letters.board.${letter.careerEvent}.subject`, { club: club(letter.clubId) }),
            body: t(`letters.board.${letter.careerEvent}.body`, { club: club(letter.clubId) }),
          };
    case 'job-offer':
      return {
        subject: t('letters.job-offer.subject', { club: club(letter.clubId) }),
        body: t('letters.job-offer.body', { club: club(letter.clubId), place: value, deadline: deadline() }),
      };
    case 'scout-report':
      return {
        subject: t('letters.scout-report.subject', { count: value }),
        body: t('letters.scout-report.body', { count: value }),
      };
    case 'transfer-news': {
      const top = newsHeadlines(letter, season)[0];
      return {
        subject: t('letters.transfer-news.subject', { count: value }),
        body: t('letters.transfer-news.body', {
          count: value,
          top:
            top === undefined
              ? ''
              : t(top.kind === 'loan' ? 'letters.transfer-news.topLoan' : 'letters.transfer-news.top', {
                  player: top.playerName,
                  from: club(top.fromClubId),
                  to: club(top.toClubId),
                  fee: money(top.fee),
                }),
        }),
      };
    }
    case 'release-clause':
      return {
        subject: t('letters.release-clause.subject', { player }),
        body: t('letters.release-clause.body', { club: club(letter.clubId), fee: money(value), player }),
      };
    case 'scout-player':
      return {
        subject: t('letters.scout-player.subject', { player }),
        body:
          letter.value === undefined
            ? t('letters.scout-player.body', { player, club: club(letter.clubId) })
            : t('letters.scout-player.bodyRated', { player, overall: value }),
      };
    case 'dev-position':
      return {
        subject: t('letters.dev-position.subject', { player }),
        body: t('letters.dev-position.body', { player, position: positionLabel(letter.position ?? 'CM') }),
      };
    case 'academy-left':
      return {
        subject: t('letters.academy-left.subject', { player }),
        body: t('letters.academy-left.body', { player }),
      };
  }
}

/** Статус письма со сроком: ждёт ответа, принято, отклонено, просрочено. */
export function letterStatus(letter: Letter): string | undefined {
  if (letter.resolution !== undefined) {
    // Промолчать на пресс-конференции — не «отклонить» предложение.
    if (letter.kind === 'press-conference' && letter.resolution !== 'expired' && letter.resolution !== 'withdrawn') {
      return t(`letters.resolution.press.${letter.resolution}`);
    }
    return t(`letters.resolution.${letter.resolution}`);
  }
  return letter.dueDay === undefined ? undefined : t('letters.dueBy', { date: dayMonth(letter.dueDay) });
}

/** Кубок, в котором сыграна пара письма: у каждой страны свои кубки. */
function cupOfTie(season: SeasonState, tieId: string | undefined): CupState | undefined {
  return season.cups.find((cup) => cup.ties.some((tie) => tie.id === tieId));
}

function euroMatchOf(season: SeasonState, fixtureId: string | undefined): EuroMatch | undefined {
  return euroMatches(season.europe).find((match) => match.fixture.id === fixtureId);
}

/** Что матч значит для клуба: итог пары, этапа лиги или ничего особого. */
function euroOutcome({ cup, fixture }: EuroMatch, clubId: string): string {
  if (isDecidingLeg(cup, fixture)) {
    const winner = tieWinner(tieLegs(cup, fixture));
    if (fixture.neutral === true) {
      return winner === clubId ? t('letters.euroOutcome.trophy') : t('letters.euroOutcome.finalLost');
    }
    return winner === clubId ? t('letters.euroOutcome.through') : t('letters.euroOutcome.out');
  }
  // Последний тур этапа лиги: посев уже известен, и место решает судьбу клуба.
  const position = fixture.competitionId === cup.id ? (cup.seeds?.indexOf(clubId) ?? -1) + 1 : 0;
  if (position === 0 || !euroFormat(cup.entrants.length).leaguePhase) {
    return '';
  }
  const zone = euroZone(cup, position);
  if (zone === 'direct') {
    return t('letters.euroOutcome.direct', { place: position, stage: stageLabel(bracketStage(cup)) });
  }
  return t(zone === 'playoff' ? 'letters.euroOutcome.playoff' : 'letters.euroOutcome.eliminated', { place: position });
}

/** Упоминание дополнительных задач совета в письме о задачах сезона. */
function goalsNote(season: SeasonState): string {
  const count = season.career.objective.goals?.length ?? 0;
  return count === 0 ? '' : t('letters.goalsNote', { count });
}

/** Куда ведёт письмо: экран, где с его поводом можно что-то сделать. */
export interface LetterLink {
  readonly screen: ScreenId;
  readonly tab?: string;
  /** Искать этого игрока: экран результатов откроется на нём одном. */
  readonly player?: string;
}

const LETTER_LINKS: Partial<Record<Letter['kind'], LetterLink>> = {
  'objective-set': { screen: 'objectives' },
  'career-event': { screen: 'objectives' },
  'season-summary': { screen: 'summary' },
  'scout-report': { screen: 'youthScouts' },
  'contracts-expiring': { screen: 'squadHub', tab: 'contracts' },
  'pre-contract': { screen: 'squadHub', tab: 'contracts' },
  'development-summary': { screen: 'summary' },
  'dev-position': { screen: 'development' },
  'player-injured': { screen: 'teamManagement' },
  'player-suspended': { screen: 'teamManagement' },
  'player-request': { screen: 'teamManagement' },
  'pledge-kept': { screen: 'teamManagement' },
  'pledge-broken': { screen: 'teamManagement' },
  'transfer-request': { screen: 'teamManagement' },
  'window-opened': { screen: 'transferHub' },
  'window-deadline': { screen: 'transferHub' },
  'cup-draw': { screen: 'tournaments' },
  'cup-result': { screen: 'tournaments' },
  'euro-draw': { screen: 'tournaments' },
  'euro-result': { screen: 'tournaments' },
  'playoff-draw': { screen: 'standings' },
  'playoff-result': { screen: 'standings' },
  'division-move': { screen: 'standings' },
};

/** Ссылка письма; уволенному тренеру задачи клуба уже не его — ведём в «Мою карьеру». */
export function letterLink(letter: Letter): LetterLink | undefined {
  if (letter.kind === 'career-event' && letter.careerEvent === 'fired') {
    return { screen: 'career' };
  }
  if (letter.kind === 'scout-player') {
    return { screen: 'results', ...(letter.playerName === undefined ? {} : { player: letter.playerName }) };
  }
  return LETTER_LINKS[letter.kind];
}
