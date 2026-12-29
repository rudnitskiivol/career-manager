/**
 * Шаг дня — единственный тик игрового времени (docs/plan.md, раздел 4, пункт 7).
 * День приносит отдых составам, заживление травм и такт трансферного рынка.
 * Матчи тура в шаг не входят: в день тура время останавливается, а играет тур
 * отдельное действие — вручную или быстрой симуляцией.
 *
 * Быстрая симуляция `playRound` — это те же шаги дня до дня тура и его матчи,
 * поэтому один и тот же сезон получается при любом способе прохождения.
 */
import type { Club, League, Player, PlayerId } from '../model/types.ts';
import { developmentDay, recoveryShares } from '../development/development.ts';
import { applyMatchIntegration, integrationDay } from '../chemistry/chemistry.ts';
import { announceRetirements, retirementDay } from '../offseason/retirement.ts';
import { expiringPlayers, poachDay, preContractDay } from './renewal.ts';
import { aiFreeSignings, announceFreeAgents } from './freeAgents.ts';
import { earnedEntry, withEntries } from './finance.ts';
import { createRng } from '../random/rng.ts';
import { runMarketDay } from '../transfer/ai.ts';
import { daysLeftInWindow } from '../transfer/window.ts';
import { seasonEndDay } from '../time/date.ts';
import { applyMatchFitness, restedFitness } from './fitness.ts';
import type { CupDay, CupKind } from './cup.ts';
import { cupLetters, playCupDay } from './cup.ts';
import { domesticAvoid } from '../europe/calendar.ts';
import { euroLetters, playEuroDay } from '../europe/season.ts';
import { payEarnings } from '../europe/rewards.ts';
import { playoffLetters } from './playoffs.ts';
import type { LetterDraft } from './mail.ts';
import { dayLetters, expireOffers, sendMail } from './mail.ts';
import { ignoredRequests, newRequest, pledgesAtRisk } from './pledges.ts';
import { newConference } from './press.ts';
import { revealReports } from '../academy/academy.ts';
import { scoutDay } from '../scouting/scouting.ts';
import type { StopRules } from './stops.ts';
import { DEFAULT_STOP_RULES, eventRules, letterStops, matchStops } from './stops.ts';
import { loudMatchToday, matchAhead, returnedPlayers, slumpToday } from './keyMatches.ts';
import type { PlayedLive, SeasonState } from './season.ts';
import { controlledClubId, isMatchDay, isSeasonFinished, lastRoundDay, playDay, playMatchDay } from './season.ts';

/**
 * Почему время остановилось. `match-day` — сегодня тур; `mail` — пришло то,
 * на что нужно ответить; `deadline` — последний день трансферного окна;
 * `season-end` — сезон сыгран и дошёл до 31 мая; `fired` — тренер уволен;
 * `window` — открылось трансферное окно; `big-match` — впереди важный матч: у
 * кубка и плей-офф накануне. Только у «До события»: `key-injury` — надолго
 * травмирован игрок стартового состава; `returned` — вылечился игрок сильнее
 * основы, а в составе его нет; `slump` — серия поражений; `pledge` — в ближайшем
 * туре сгорит обещание, а игрока нет в составе. Что из этого останавливает, решают
 * правила тренера (`stops.ts`).
 */
export const STOP_REASONS = [
  'match-day',
  'mail',
  'deadline',
  'season-end',
  'fired',
  'window',
  'big-match',
  'key-injury',
  'returned',
  'slump',
  'pledge',
] as const;

export type StopReason = (typeof STOP_REASONS)[number];

export interface DayStep {
  readonly season: SeasonState;
  /** Отсутствует, если день прошёл без событий и можно идти дальше. */
  readonly stop?: StopReason;
}

/** Сколько дней «Продолжить» проходит за раз без остановки — защита от вечного цикла. */
export const MAX_DAYS_PER_CONTINUE = 400;

function restedClub(club: Club, shares: ReadonlyMap<PlayerId, number>): Club {
  let changed = false;
  const squad = club.squad.map((player) => {
    const fitness = restedFitness(player.fitness, shares.get(player.id));
    const injuryDaysLeft = Math.max(player.injuryDaysLeft - 1, 0);
    if (fitness === player.fitness && injuryDaysLeft === player.injuryDaysLeft) {
      return player;
    }
    changed = true;
    return { ...player, fitness, injuryDaysLeft };
  });
  return changed ? { ...club, squad } : club;
}

/**
 * Лига после дня отдыха: фитнес восстанавливается, травмы заживают на день.
 * `shares` — доля восстановления игроков с нагрузкой плана развития, проценты.
 */
export function restDay<T extends League>(league: T, shares: ReadonlyMap<PlayerId, number> = new Map()): T {
  return { ...league, clubs: league.clubs.map((club) => restedClub(club, shares)) };
}

/** Сезон сыгран и дошёл до последнего дня: дальше — межсезонье. */
export function atSeasonEnd(state: SeasonState): boolean {
  return isSeasonFinished(state) && state.date >= seasonEndDay(state.seasonNo);
}

/**
 * Следующий день. Время не идёт мимо несыгранного тура и дальше конца сезона:
 * в этих случаях состояние возвращается без изменений с причиной остановки.
 * Шаг детерминирован: случайность — только PRNG сезона. Правила остановок
 * меняют лишь причину остановки, день проходит одинаково.
 */
export function advanceDay(state: SeasonState, rules: StopRules = DEFAULT_STOP_RULES): DayStep {
  if (isMatchDay(state)) {
    return { season: state, stop: 'match-day' };
  }
  if (atSeasonEnd(state)) {
    return { season: state, stop: 'season-end' };
  }
  const date = state.date + 1;
  const rng = createRng(state.rngState);
  // Отдых до рынка: купленный игрок приходит уже отдохнувшим наравне с остальными.
  const controlled = controlledClubId(state);
  const market = runMarketDay(
    restDay(state.world, recoveryShares(state.development)),
    state.transfer,
    date,
    rng,
    controlled,
  );
  // Кубки играются после рынка: усталость от среды успевает частично уйти к субботе.
  // Кубок лиги по вторникам, кубок страны по средам: в один день они не встречаются.
  const avoid = domesticAvoid(state.world, state.seasonNo);
  const cupDays = state.cups.map((cup) =>
    playCupDay(cup, market.world, date, rng, state.seasonNo, state.managedClubId, avoid),
  );
  // Еврокубки — после кубков стран: в один день они не встречаются.
  const euroDay = playEuroDay(state.europe, market.world, date, rng, state.managedClubId);
  const cupReports = [...cupDays.flatMap((day) => day.reports), ...euroDay.reports];
  const dated: SeasonState = {
    ...state,
    date,
    // Вживание — после рынка: купленный сегодня начинает со стартовой сыгранности.
    world: payEarnings(
      applyMatchIntegration(integrationDay(applyMatchFitness(market.world, cupReports)), cupReports),
      euroDay.earnings,
    ),
    transfer: market.transfer,
    cups: cupDays.map((day) => day.cup),
    ...(euroDay.europe === undefined ? {} : { europe: euroDay.europe }),
  };
  const lettersOf = (kind: CupKind) =>
    state.cups.flatMap((cup, index) =>
      cup.kind === kind ? cupLetters(cup, cupDays[index] as CupDay, state.managedClubId, date) : [],
    );
  // Матчи других дивизионов в дни без тура игрока играются по ходу времени;
  // в день его тура их сыграет тур вместе с ним.
  const background = isMatchDay(dated) ? undefined : playDay(dated, rng);
  // Деньги клуба тренера за день: выручка матчей лиги и еврокубки.
  const earned = withEntries(dated, [
    ...earnedEntry(background?.gate ?? new Map(), state.managedClubId, date, 'gate'),
    ...earnedEntry(euroDay.earnings, state.managedClubId, date, 'europe'),
  ]);
  let moved: SeasonState = {
    ...earned,
    ...(background === undefined
      ? {}
      : { world: background.world, fixtures: background.fixtures, playerStats: background.playerStats }),
    rngState: rng.getState(),
  };
  // 1 марта ветераны объявляют, доиграют ли следующий сезон.
  const spring =
    date === retirementDay(state.seasonNo)
      ? announceRetirements(moved.world, moved.fixtures, moved.playerStats, state.seasonNo)
      : undefined;
  if (spring !== undefined) {
    moved = { ...moved, world: spring.league, freeAgents: announceFreeAgents(moved.freeAgents, state.seasonNo) };
  }
  // По понедельникам окна ИИ-клубы подбирают свободных агентов.
  const freeDay = aiFreeSignings(moved.world, moved.freeAgents, controlled, date, state.seasonNo);
  if (freeDay.signed.length > 0) {
    moved = { ...moved, world: freeDay.league, freeAgents: freeDay.pool };
  }
  // С 1 января ИИ по понедельникам договаривается с истекающими игроками тренера.
  const poached = controlled === '' ? [] : poachDay(moved, date);
  if (poached.length > 0) {
    moved = { ...moved, contracts: { ...moved.contracts, pre: [...moved.contracts.pre, ...poached] } };
  }
  const expiringCount = date === preContractDay(state.seasonNo) ? expiringPlayers(moved).length : 0;
  // Игроки приходят с просьбами на следующий день после тура, когда остыли.
  const afterRound = lastRoundDay(state) === state.date;
  const asked = afterRound ? newRequest(moved) : { season: moved, drafts: [] };
  const pressed = afterRound ? newConference(asked.season) : { season: asked.season, drafts: [] };
  const reports = revealReports(pressed.season.academy, date);
  const network = scoutDay(
    pressed.season.scouting,
    pressed.season.world,
    state.managedClubId,
    new Set(pressed.season.freeAgents.map((agent) => agent.player.id)),
  );
  const managed = pressed.season.world.clubs.find((club) => club.id === state.managedClubId);
  const trained = managed === undefined ? undefined : developmentDay(managed.squad, pressed.season.development);
  const owners = new Map<PlayerId, { readonly club?: Club; readonly player: Player }>(
    network.reports.length === 0
      ? []
      : [
          ...pressed.season.world.clubs.flatMap((club) => club.squad.map((one) => [one.id, { club, player: one }] as const)),
          ...pressed.season.freeAgents.map(({ player }) => [player.id, { player }] as const),
        ],
  );
  const drafts = [
    ...dayLetters(state, pressed.season),
    ...lettersOf('cup'),
    ...playoffLetters(state.fixtures, pressed.season.fixtures, state.managedClubId, date),
    ...lettersOf('league-cup'),
    ...euroLetters(state.europe, euroDay.europe, state.managedClubId, date),
    ...asked.drafts,
    ...pressed.drafts,
    ...(reports.found > 0 ? [{ day: date, kind: 'scout-report' as const, value: reports.found }] : []),
    ...network.reports.map((playerId): LetterDraft => ({
      day: date,
      kind: 'scout-player' as const,
      playerId,
      playerName: owners.get(playerId)?.player.name ?? playerId,
      clubId: owners.get(playerId)?.club?.id ?? '',
      // Рейтинг — главное в отчёте: письмо называет его сразу.
      value: owners.get(playerId)?.player.overall ?? 0,
    })),
    ...(expiringCount > 0
      ? [{ day: date, kind: 'contracts-expiring' as const, clubId: state.managedClubId, value: expiringCount }]
      : []),
    ...poached.map(
      (one): LetterDraft => ({
        day: date,
        kind: 'pre-contract',
        clubId: one.toClubId,
        playerId: one.playerId,
        playerName: one.playerName,
      }),
    ),
    ...(spring?.announced ?? [])
      .filter((one) => one.clubId === state.managedClubId)
      .map(
        ({ player }): LetterDraft => ({
          day: date,
          kind: 'player-retiring',
          clubId: state.managedClubId,
          playerId: player.id,
          playerName: player.name,
          value: player.age,
        }),
      ),
    ...(trained?.learned ?? []).map(
      ({ player, position }): LetterDraft => ({
        day: date,
        kind: 'dev-position',
        clubId: state.managedClubId,
        playerId: player.id,
        playerName: player.name,
        position,
      }),
    ),
  ];
  const lettered = {
    ...pressed.season,
    ...(trained === undefined || trained.development === pressed.season.development
      ? {}
      : {
          world: {
            ...pressed.season.world,
            clubs: pressed.season.world.clubs.map((club) =>
              club.id === state.managedClubId ? { ...club, squad: trained.squad } : club,
            ),
          },
          development: trained.development,
        }),
    academy: reports.academy,
    scouting: network.scouting,
    mail: sendMail(state.mail, drafts),
  };
  const season = ignoredRequests(lettered, expireOffers(lettered, date));
  const watched = watchedPlayers(state);
  const stop: StopReason | undefined = drafts.some((draft) => letterStops(draft, rules, watched))
    ? 'mail'
    : rules.window && daysLeftInWindow(date) === 1
      ? 'deadline'
      : isMatchDay(season)
        ? 'match-day'
        : atSeasonEnd(season)
          ? 'season-end'
          : rules.window && drafts.some((draft) => draft.kind === 'window-opened')
            ? 'window'
            : matchStops(matchAhead(season), rules)
              ? 'big-match'
              : undefined;
  return stop === undefined ? { season } : { season, stop };
}

/**
 * «Продолжить»: дни идут, пока что-то не потребует решения. Возвращает
 * состояние в день остановки и её причину.
 */
export function continueToStop(state: SeasonState, rules: StopRules = DEFAULT_STOP_RULES): Required<DayStep> {
  let current = state;
  for (let day = 0; day < MAX_DAYS_PER_CONTINUE; day += 1) {
    const step = advanceDay(current, rules);
    if (step.stop !== undefined) {
      return { season: step.season, stop: step.stop };
    }
    current = step.season;
  }
  throw new Error(`За ${MAX_DAYS_PER_CONTINUE} дней не нашлось ни одной остановки`);
}

/** С какой травмы игрок основы останавливает «До события»: лёгкие ушибы не в счёт. */
export const KEY_INJURY_DAYS = 14;

/** Стартовый состав клуба тренера: к его игрокам правила остановок внимательнее. */
function startersOf(state: SeasonState): ReadonlySet<PlayerId> {
  return new Set(state.world.clubs.find((club) => club.id === state.managedClubId)?.tactics.lineup ?? []);
}

/** Чьи предложения ждут тренера и при правиле «по основе»: старт и те, кого он сам выставил. */
function watchedPlayers(state: SeasonState): ReadonlySet<PlayerId> {
  return new Set([...startersOf(state), ...state.transfer.saleList, ...state.transfer.loanList]);
}

/** Новости шага, ради которых «До события» встаёт: письмо с ответом, окно, травма основы. */
function eventStop(before: SeasonState, after: SeasonState, rules: StopRules): StopReason | undefined {
  const fresh = after.mail.letters.slice(before.mail.letters.length);
  const starters = startersOf(before);
  const watched = watchedPlayers(before);
  if (fresh.some((letter) => letterStops(letter, rules, watched))) {
    return 'mail';
  }
  if (before.career.employed && !after.career.employed) {
    return 'fired';
  }
  if (
    rules.injuries &&
    fresh.some(
      (letter) =>
        letter.kind === 'player-injured' &&
        (letter.value ?? 0) >= KEY_INJURY_DAYS &&
        letter.playerId !== undefined &&
        starters.has(letter.playerId),
    )
  ) {
    return 'key-injury';
  }
  if (rules.injuries && fresh.some((letter) => letter.kind === 'player-recovered')) {
    const healed = new Set(fresh.filter((letter) => letter.kind === 'player-recovered').map((letter) => letter.playerId));
    if (returnedPlayers(after).some((id) => healed.has(id))) {
      return 'returned';
    }
  }
  return rules.window && fresh.some((letter) => letter.kind === 'window-opened') ? 'window' : undefined;
}

/**
 * Шаг «До события»: дни до тура и его матчи, если раньше ничто не потребовало
 * решения. Тур играется быстрой симуляцией, как у `playRound`, поэтому сезон
 * выходит тем же при любом способе прохождения.
 */
export function eventStep(state: SeasonState, coachRules: StopRules = DEFAULT_STOP_RULES): DayStep {
  let current = state;
  for (let day = 0; day <= MAX_DAYS_PER_CONTINUE; day += 1) {
    const rules = eventRules(coachRules, loudMatchToday(current));
    if (isMatchDay(current)) {
      // Обещание горит, а игрока нет в составе, или матч важный: решать тренеру,
      // тур подождёт. В день тура кнопку нажали уже после предматча — тогда играем.
      if (day > 0 && pledgesAtRisk(current).length > 0) {
        return { season: current, stop: 'pledge' };
      }
      if (day > 0 && matchStops(matchAhead(current), rules)) {
        return { season: current, stop: 'big-match' };
      }
      const played = playMatchDay(current);
      // Кубок сразу наутро после тура: накануне — это сейчас.
      const stop = eventStop(current, played, rules) ?? (matchStops(matchAhead(played), rules) ? 'big-match' : undefined);
      return stop === undefined ? { season: played } : { season: played, stop };
    }
    const step = advanceDay(current, rules);
    if (step.stop === 'season-end') {
      return step;
    }
    // О серии говорим наутро после матча: пресса уже пришла с вопросом о ней же.
    if (rules.matches !== 'none' && slumpToday(current)) {
      return { season: step.season, stop: 'slump' };
    }
    // День тура не повод вставать: его матчи сыграет следующий виток.
    const dayStop = step.stop === 'match-day' ? undefined : step.stop;
    const stop = dayStop ?? eventStop(current, step.season, rules);
    if (stop !== undefined) {
      return { season: step.season, stop };
    }
    current = step.season;
  }
  throw new Error(`За ${MAX_DAYS_PER_CONTINUE} дней не нашлось ни тура, ни события`);
}

/** «До события»: туры играются, пока не случится то, на что тренеру стоит посмотреть. */
export function simToEvent(state: SeasonState, rules: StopRules = DEFAULT_STOP_RULES): Required<DayStep> {
  let current = state;
  // Тур за виток: больше витков, чем дней в сезоне, не бывает.
  for (let round = 0; round <= MAX_DAYS_PER_CONTINUE; round += 1) {
    const step = eventStep(current, rules);
    if (step.stop !== undefined) {
      return { season: step.season, stop: step.stop };
    }
    current = step.season;
  }
  throw new Error(`За ${MAX_DAYS_PER_CONTINUE} туров не нашлось ни одного события`);
}

/** Сезон в день следующего тура: дни идут без остановок на почту и дедлайны. */
export function toMatchDay(state: SeasonState): SeasonState {
  let current = state;
  for (let day = 0; !isMatchDay(current) && !isSeasonFinished(current); day += 1) {
    // Сезон длится меньше года: дольше — значит, какой-то матч не может быть сыгран.
    if (day > MAX_DAYS_PER_CONTINUE) {
      throw new Error(`За ${MAX_DAYS_PER_CONTINUE} дней не нашлось ни тура, ни конца сезона`);
    }
    current = advanceDay(current).season;
  }
  return current;
}

/**
 * Быстрая симуляция тура: дни до дня тура и его матчи. Законченный сезон
 * возвращается без изменений.
 */
export function playRound(state: SeasonState, live?: PlayedLive): SeasonState {
  if (isSeasonFinished(state)) {
    return state;
  }
  return playMatchDay(toMatchDay(state), live);
}

/** Играет все оставшиеся туры. */
export function playSeason(state: SeasonState): SeasonState {
  let current = state;
  while (!isSeasonFinished(current)) {
    current = playRound(current);
  }
  return current;
}
