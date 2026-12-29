/**
 * Межсезонье целиком: возврат аренд, развитие игроков, контракты, доукомплектование
 * молодёжью, репутация, бюджеты и календарь нового сезона. Состояние PRNG
 * продолжается с конца сезона, поэтому карьера воспроизводима по одному seed.
 */
import { controlledClubId } from '../season/season.ts';
import { MAX_SQUAD_SIZE } from '../transfer/value.ts';
import { goalsProgress } from '../season/goals.ts';
import { earnedEntry, prizeEarnings } from '../season/finance.ts';
import { freeAgentStream, freeAgentsOffseason } from '../season/freeAgents.ts';
import type { PreContract } from '../season/renewal.ts';
import { EMPTY_CONTRACTS, preContractPlayer } from '../season/renewal.ts';
import { START_HOMEGROWN } from '../chemistry/chemistry.ts';
import type { LeagueDataset } from '../data/dataset.ts';
import type { Club, ClubId, League, Player, PlayerId, World } from '../model/types.ts';
import { allDivisions, countryOf, divisionOf } from '../world/world.ts';
import { clubHomeNations, nationIds, nationStream, pickNationality } from '../model/nations.ts';
import type { Trait } from '../model/traits.ts';
import { joinAll, joinSquad } from '../model/numbers.ts';
import { pickTraits, traitStream } from '../model/traits.ts';
import { clampInt } from '../model/rating.ts';
import {
  divisionTransferBudget,
  generateYouth,
  SQUAD_QUOTAS,
  wageBudget,
} from '../model/generate.ts';
import type { Rng } from '../random/rng.ts';
import { createRng } from '../random/rng.ts';
import { autoTactics } from '../tactics/lineup.ts';
import { tablePosition } from '../league/table.ts';
import type { SeasonState } from '../season/season.ts';
import { clubCup, divisionTable, isSeasonFinished, seasonTable } from '../season/season.ts';
import { EMPTY_TRANSFER_STATE } from '../transfer/types.ts';
import { settleCareer } from '../career/job.ts';
import { contractExpired, renewed, willRenew } from './contracts.ts';
import { developPlayer } from './progress.ts';
import { ACADEMY_MINUTES, academyOffseason, academyStream } from '../academy/academy.ts';
import { scoutingOffseason } from '../scouting/scouting.ts';
import type { Departure, DepartureReason, DivisionMoveKind, SeasonSummary } from './summary.ts';
import { applyMoves, divisionMoves, playoffMatches } from './playoff.ts';
import { bestPlayerAward, growthOf, reputationMovers, topScorerAward } from './summary.ts';
import { seasonEndDay, seasonStartDay } from '../time/date.ts';
import { scheduleSeason } from '../season/calendar.ts';
import { europeCups, europeEntryEarnings, startEurope } from '../europe/season.ts';
import { euroReputation, europeGoalMet, payEarnings, withEuropeGoal } from '../europe/rewards.ts';
import { nextCoefficients } from '../europe/places.ts';
import type { LetterDraft } from '../season/mail.ts';
import {
  careerLetters,
  expireOffers,
  jobOfferLetter,
  objectiveLetter,
  archiveLetterMatches,
  sendMail,
} from '../season/mail.ts';

/** Игрок без пометки об аренде: он вернулся к владельцу, который ему знаком. */
function owned(player: Player): Player {
  const result: Player = { ...player, integration: START_HOMEGROWN };
  delete (result as { loan?: unknown }).loan;
  return result;
}

/** Арендованные возвращаются к владельцам: аренда живёт один сезон. */
function returnLoans<T extends League>(league: T): T {
  const back = new Map<ClubId, Player[]>();
  for (const club of league.clubs) {
    for (const player of club.squad) {
      if (player.loan !== undefined) {
        const list = back.get(player.loan.fromClubId) ?? [];
        list.push(owned(player));
        back.set(player.loan.fromClubId, list);
      }
    }
  }
  if (back.size === 0) {
    return league;
  }
  return {
    ...league,
    clubs: league.clubs.map((club) => ({
      ...club,
      squad: joinAll(
        club.squad.filter((player) => player.loan === undefined),
        back.get(club.id) ?? [],
      ),
    })),
  };
}

function departure(clubId: ClubId, player: Player, reason: DepartureReason): Departure {
  return {
    playerId: player.id,
    playerName: player.name,
    clubId,
    age: player.age,
    reason,
  };
}

/**
 * Состав после развития и контрактов. Решения принимаются по уже постаревшему
 * игроку, поэтому развитие идёт первым, а истечение контракта считается
 * по номеру нового сезона.
 */
function settleSquad(
  club: Club,
  seasonNo: number,
  minutes: Map<PlayerId, number>,
  rng: Rng,
  managedClubId: ClubId,
  pre: ReadonlyMap<PlayerId, PreContract>,
): {
  readonly squad: Player[];
  readonly departures: Departure[];
  readonly leaving: Player[];
  readonly released: Player[];
} {
  const developed: Club = {
    ...club,
    squad: club.squad.map((player) =>
      developPlayer(player, minutes.get(player.id) ?? 0, club.trainingFocus, rng),
    ),
  };
  const squad: Player[] = [];
  const departures: Departure[] = [];
  const leaving: Player[] = [];
  const released: Player[] = [];
  for (const player of developed.squad) {
    const agreed = pre.get(player.id);
    // Уходят объявившие весной: о завершении карьеры клуб знает заранее.
    if (player.retiring === true) {
      departures.push(departure(club.id, player, 'retired'));
    } else if (agreed !== undefined && agreed.fromClubId === club.id) {
      // Предконтракт: игрок уходит бесплатно, новый клуб примет его после всех составов.
      departures.push(departure(club.id, player, 'free-transfer'));
      leaving.push(player);
    } else if (!contractExpired(player, seasonNo)) {
      squad.push(player);
    } else if (club.id !== managedClubId && willRenew(developed, player)) {
      squad.push(renewed(player, seasonNo, rng));
    } else {
      // Клуб тренера сам не продлевает никого: не продлённый переговорами уходит.
      departures.push(departure(club.id, player, 'released'));
      released.push(player);
    }
  }
  return { squad, departures, leaving, released };
}

/** Доукомплектование до позиционных квот: за ушедших приходит молодёжь. */
function refill(
  club: Club,
  squad: readonly Player[],
  seasonNo: number,
  names: Set<string>,
  dataset: LeagueDataset,
  rng: Rng,
  nationality: () => string,
  traitsOf: (player: Player) => Trait[],
): Player[] {
  const result = [...squad];
  for (const [position, quota] of SQUAD_QUOTAS) {
    let have = result.filter((player) => player.position === position).length;
    while (have < quota) {
      const id = `${club.id}-s${seasonNo}-${String(result.length + 1).padStart(2, '0')}`;
      const youth = generateYouth(rng, dataset, names, id, position, club.reputation, seasonNo, nationality());
      result.push(joinSquad(result, { ...youth, traits: traitsOf(youth) }));
      have += 1;
    }
  }
  return result;
}

/** Сдвиг репутации по итогам сезона: верх таблицы прибавляет, низ теряет. */
function nextReputation(club: Club, up: readonly ClubId[], down: readonly ClubId[]): number {
  if (up.includes(club.id)) {
    return clampInt(club.reputation + 1, 1, 100);
  }
  return down.includes(club.id) ? clampInt(club.reputation - 1, 1, 100) : club.reputation;
}

/** На каждые столько пунктов отрыва от средней по дивизиону — пункт возврата. */
export const REPUTATION_PULL_STEP = 10;

/**
 * Возврат к середине: репутация сдвигается к средней по дивизиону на пункт
 * за каждые REPUTATION_PULL_STEP отрыва. Без него лидер копил бы +1 за место
 * и еврокубки каждый сезон и упирался в потолок, а аутсайдер — в дно.
 */
export function reputationPull(reputation: number, divisionMean: number): number {
  // `+ 0` убирает «минус ноль»: сравнение в сейве и тестах — побайтовое.
  return Math.trunc((divisionMean - reputation) / REPUTATION_PULL_STEP) + 0;
}

/**
 * Состав в пределах лимита: после возвращения арендованных и прихода игроков
 * по предконтрактам лишние места освобождает сначала слабейшая молодёжь,
 * набранная в это межсезонье, потом — слабейшие без контрактной роли;
 * позиционные квоты при этом не нарушаются.
 * Отпущенные уходят в пул свободных агентов.
 */
function withinLimit(
  squad: readonly Player[],
  before: ReadonlySet<PlayerId>,
): { readonly squad: Player[]; readonly released: Player[] } {
  let result = [...squad];
  const released: Player[] = [];
  // Уходит только тот, без кого позиция остаётся в квоте: иначе лимит состава
  // отнимал бы, например, четвёртого центрального защитника сразу после добора.
  const weakestOf = (pool: readonly Player[]) =>
    pool
      .filter((player) => {
        const quota = SQUAD_QUOTAS.find(([position]) => position === player.position)?.[1] ?? 0;
        return result.filter((one) => one.position === player.position).length > quota;
      })
      .sort((a, b) => a.overall - b.overall || (a.id < b.id ? -1 : 1))[0];
  while (result.length > MAX_SQUAD_SIZE) {
    const recruit = weakestOf(result.filter((player) => !before.has(player.id) && player.contract.role === undefined));
    if (recruit !== undefined) {
      result = result.filter((player) => player !== recruit);
      continue;
    }
    const spare = weakestOf(result.filter((player) => player.contract.role === undefined)) ?? weakestOf(result);
    if (spare === undefined) {
      break;
    }
    result = result.filter((player) => player !== spare);
    released.push(spare);
  }
  return { squad: result, released };
}

/** Прибавка репутации за переход между дивизионами. */
export const MOVE_REPUTATION: Readonly<Record<DivisionMoveKind, number>> = {
  promoted: 2,
  playoff: 2,
  relegated: -2,
};

/** Клуб к новому сезону: состав, тактика, репутация и бюджеты по уровню нового дивизиона. */
function nextClub(club: Club, squad: readonly Player[], reputation: number, tier: number): Club {
  const payroll = squad.reduce((sum, player) => sum + player.contract.wage, 0);
  return {
    ...club,
    reputation,
    squad,
    tactics: autoTactics(squad, club.tactics.formation),
    budget: { transfer: divisionTransferBudget(reputation, tier), wage: wageBudget(payroll) },
  };
}

/** Все занятые имена лиги: новые игроки не должны их повторять. */
function usedNames(league: League): Set<string> {
  const names = new Set<string>();
  for (const club of league.clubs) {
    for (const player of club.squad) {
      names.add(player.name);
    }
  }
  return names;
}

/**
 * Новый сезон после завершённого. Незавершённый сезон возвращается без изменений:
 * межсезонье наступает только после последнего тура.
 */
export function runOffseason(state: SeasonState, dataset: LeagueDataset): SeasonState {
  if (!isSeasonFinished(state)) {
    return state;
  }
  const table = seasonTable(state);
  const champion = table[0];
  if (champion === undefined) {
    throw new Error('Итоги сезона: таблица пуста');
  }
  // Награды сезона — по дивизиону тренера, как чемпион и место в итогах: чужие лиги не его история.
  const ownDivision = new Set(divisionOf(state.world, state.managedClubId).clubIds);
  const topScorer = topScorerAward(
    state.world,
    state.playerStats.filter((row) => ownDivision.has(row.clubId)),
  );
  const bestPlayer = bestPlayerAward({ clubs: state.world.clubs.filter((club) => ownDivision.has(club.id)) });
  // Репутация движется в каждом дивизионе по его собственной таблице.
  const tables = allDivisions(state.world).map((division) =>
    divisionTable(state.world, state.fixtures, division),
  );
  const movers = {
    up: tables.flatMap((one) => reputationMovers(one).up),
    down: tables.flatMap((one) => reputationMovers(one).down),
  };

  const rng = createRng(state.rngState);
  const playoffs = playoffMatches(state.fixtures);
  const moves = divisionMoves(state.world, state.fixtures, playoffs);
  const seasonNo = state.seasonNo + 1;
  const minutes = new Map(state.playerStats.map((row) => [row.playerId, row.minutes]));
  const returned = returnLoans(applyMoves(state.world, moves));
  const tiers = new Map(
    allDivisions(returned).flatMap((division) => division.clubIds.map((id) => [id, division.tier] as const)),
  );
  const names = usedNames(returned);
  // Средняя репутация дивизиона, где клуб играл сезон: к ней тянутся крайние.
  const divisionMeans = new Map<ClubId, number>();
  for (const division of allDivisions(state.world)) {
    const members = state.world.clubs.filter((club) => division.clubIds.includes(club.id));
    const mean = Math.trunc(members.reduce((sum, club) => sum + club.reputation, 0) / Math.max(members.length, 1));
    for (const club of members) divisionMeans.set(club.id, mean);
  }
  const departures: Departure[] = [];
  let recruits = 0;

  const europeBonus = euroReputation(state.europe, state.world.clubs);
  // Нации молодёжи — из своего потока: межсезонье остальным не сдвигается.
  const nationRng = nationStream(state.rngState);
  const traitRng = traitStream(state.rngState);
  const homes = clubHomeNations(dataset);
  const nations = nationIds(dataset);
  const pre = new Map(state.contracts.pre.map((one) => [one.playerId, one] as const));
  const leaving: Player[] = [];
  const released: Player[] = [];
  const settledClubs = returned.clubs.map((club) => {
    const settled = settleSquad(club, seasonNo, minutes, rng, controlledClubId(state), pre);
    departures.push(...settled.departures);
    leaving.push(...settled.leaving);
    released.push(...settled.released);
    const home = homes.get(club.id) ?? countryOf(returned, club.id).id;
    const squad = refill(club, settled.squad, seasonNo, names, dataset, rng, () =>
      pickNationality(nationRng, home, nations),
    (player) => pickTraits(traitRng, player),
    );
    recruits += squad.length - settled.squad.length;
    const move = moves.find((one) => one.clubId === club.id);
    const reputation = clampInt(
      nextReputation(club, movers.up, movers.down) +
        (move === undefined ? 0 : MOVE_REPUTATION[move.kind]) +
        (europeBonus.get(club.id) ?? 0) +
        reputationPull(club.reputation, divisionMeans.get(club.id) ?? club.reputation),
      1,
      100,
    );
    return nextClub(club, squad, reputation, tiers.get(club.id) ?? 1);
  });

  // Предконтракты исполняются после всех составов: порядок клубов не важен.
  const arrivals = new Map<ClubId, Player[]>();
  for (const player of leaving) {
    const agreed = pre.get(player.id) as PreContract;
    arrivals.set(agreed.toClubId, [...(arrivals.get(agreed.toClubId) ?? []), preContractPlayer(returned, player, agreed)]);
  }
  const clubs = settledClubs.map((club) => {
    const incoming = arrivals.get(club.id) ?? [];
    const joined = incoming.length === 0 ? club.squad : joinAll(club.squad, incoming);
    if (joined.length <= MAX_SQUAD_SIZE) {
      return incoming.length === 0 ? club : nextClub(club, joined, club.reputation, tiers.get(club.id) ?? 1);
    }
    const before = new Set((returned.clubs.find((one) => one.id === club.id)?.squad ?? []).map((player) => player.id));
    const limited = withinLimit(joined, before);
    released.push(...limited.released);
    for (const player of limited.released) {
      departures.push(departure(club.id, player, 'released'));
    }
    return nextClub(club, limited.squad, club.reputation, tiers.get(club.id) ?? 1);
  });
  const settledWorld: World = { ...returned, clubs };
  const managedPlace = tablePosition(table, state.managedClubId);
  const cupWinnerId = clubCup(state, 'cup')?.winnerId;
  // Задача нового сезона считается по репутациям после межсезонья и новому дивизиону.
  const managedMove = moves.find((move) => move.clubId === state.managedClubId);
  const goal = state.career.objective.europeStage;
  // Задачи совета оцениваются по сезону, который кончился.
  const goals = state.career.employed ? goalsProgress(state) : [];
  const settled = settleCareer(
    state.career,
    settledWorld,
    managedPlace,
    seasonNo,
    rng,
    managedMove?.kind,
    goal === undefined ? undefined : europeGoalMet(state.europe, state.career.objective.clubId, goal),
    goals.map((one) => one.met),
  );
  const summary: SeasonSummary = {
    seasonNo: state.seasonNo,
    championClubId: champion.clubId,
    championPoints: champion.points,
    managedClubId: state.managedClubId,
    managedPlace,
    ...(topScorer === undefined ? {} : { topScorer }),
    ...(bestPlayer === undefined ? {} : { bestPlayer }),
    departures,
    reputationUp: movers.up,
    reputationDown: movers.down,
    recruits,
    ...(cupWinnerId === undefined ? {} : { cupWinnerId }),
    moves,
    playoffs,
    growth: growthOf(state.world, settledWorld, state.managedClubId),
    ...(goals.length === 0 ? {} : { goals: goals.map((one) => ({ goal: one.goal, met: one.met })) }),
  };

  // Календарь и жребии кубков — до снимка PRNG: иначе сезон начнётся с устаревшего состояния.
  const { fixtures, cups } = scheduleSeason(settledWorld, rng, seasonNo);
  // Путёвки — по местам высших дивизионов в сезоне, который кончился, до переходов.
  const standings = new Map(
    state.world.countries.map((country) => {
      const top = country.divisions[0];
      return [country.id, top === undefined ? [] : divisionTable(state.world, state.fixtures, top).map((row) => row.clubId)];
    }),
  );
  const europe = startEurope(
    settledWorld,
    seasonNo,
    rng,
    nextCoefficients(settledWorld, state.europe?.coefficients ?? [], europeCups(state.europe)),
    standings,
    state.europe?.main?.winnerId,
  );
  // Призовые за выход и за место в лиге — в бюджет нового сезона, задача в еврокубке — к задаче сезона.
  const entry = europeEntryEarnings(europe);
  const prizes = prizeEarnings(allDivisions(state.world).map((division, index) => ({ division, table: tables[index] ?? [] })));
  const world = payEarnings(payEarnings(settledWorld, entry), prizes);
  const career = withEuropeGoal(settled, europe);
  // Академия взрослеет на своём потоке PRNG: межсезонье остальным не сдвигается.
  const academyRng = academyStream(state.rngState, state.academy.nextNo);
  const focus = state.world.clubs.find((club) => club.id === state.managedClubId)?.trainingFocus ?? 'balanced';
  const youth = academyOffseason(state.academy, (player) =>
    developPlayer(player, ACADEMY_MINUTES, focus, academyRng),
  );
  const managedSquad = new Set(
    world.clubs.find((club) => club.id === state.managedClubId)?.squad.map((player) => player.id) ?? [],
  );
  const stays = (id: PlayerId): boolean => managedSquad.has(id);
  const next: SeasonState = {
    world,
    fixtures,
    nextRound: 1,
    date: seasonStartDay(seasonNo),
    rngState: rng.getState(),
    playerStats: [],
    managedClubId: state.managedClubId,
    // Запреты и списки тренера действуют и в новом сезоне — для тех, кто остался в клубе.
    transfer: {
      ...EMPTY_TRANSFER_STATE,
      blocked: state.transfer.blocked.filter(stays),
      saleList: state.transfer.saleList.filter(stays),
      loanList: state.transfer.loanList.filter(stays),
    },
    seasonNo,
    history: [...state.history, summary],
    career,
    mail: archiveLetterMatches(state.mail, [
      ...state.fixtures,
      ...state.cups.flatMap((cup) => {
        const last = Math.max(...cup.ties.map((tie) => tie.round));
        return cup.ties.map((tie) => ({ ...tie, final: tie.round === last }));
      }),
      ...europeCups(state.europe).flatMap((cup) => cup.fixtures),
    ]),
    // Просьбы и обещания живут сезон: их письма в новом сезоне просрочены.
    requests: [],
    pledges: [],
    conferences: [],
    cups,
    ...(europe === undefined ? {} : { europe }),
    academy: youth.academy,
    // Шортлист — тренера, он переживает межсезонье; ушедшие из мира игроки выпадают.
    shortlist: state.shortlist.filter((id) => world.clubs.some((club) => club.squad.some((one) => one.id === id))),
    scouting: scoutingOffseason(state.scouting),
    // Планы — тренера и его игроков: опыт и прогресс переучивания сохраняются.
    development: state.development,
    // Предконтракты исполнены, переговоры о продлении — до следующего сезона.
    contracts: EMPTY_CONTRACTS,
    // Отпущенные не исчезают: они ждут клуб в пуле свободных агентов.
    // Журнал денег начинается заново: первые записи — призовые за прошлый сезон.
    finance: {
      entries: [
        ...earnedEntry(prizes, state.managedClubId, seasonStartDay(seasonNo), 'prize'),
        ...earnedEntry(entry, state.managedClubId, seasonStartDay(seasonNo), 'europe'),
      ],
    },
    freeAgents: freeAgentsOffseason(state.freeAgents, released, seasonStartDay(seasonNo), freeAgentStream(state.rngState)),
  };
  const mailed = withOffseasonMail(state, next, summary);
  const left = youth.left.map(
    (player): LetterDraft => ({
      day: next.date,
      kind: 'academy-left',
      clubId: state.managedClubId,
      playerId: player.id,
      playerName: player.name,
    }),
  );
  return { ...mailed, mail: sendMail(mailed.mail, left) };
}

/**
 * Почта межсезонья приходит в первый день нового сезона: итоги, ушедшие
 * игроки клуба, решения совета и предложения работы. Всё, на что не ответили
 * в прошлом сезоне, к этому дню просрочено.
 */
function withOffseasonMail(
  before: SeasonState,
  next: SeasonState,
  summary: SeasonSummary,
): SeasonState {
  const day = next.date;
  const expired = expireOffers(next, day);
  // Безработному на ответ отводится весь сезон, переманивают — на две недели.
  const jobDue = next.career.employed ? day + 13 : seasonEndDay(next.seasonNo);
  const drafts: LetterDraft[] = [
    { day, kind: 'season-summary', clubId: summary.championClubId, value: summary.managedPlace },
    // Сводка развития: value — сколько игроков прибавили; остальное письмо берёт из истории.
    ...(summary.growth === undefined || summary.growth.length === 0
      ? []
      : [
          {
            day,
            kind: 'development-summary' as const,
            clubId: before.managedClubId,
            value: summary.growth.filter((one) => one.after > one.before).length,
          },
        ]),
    // Переход клуба игрока: +1 — поднялся (напрямую или через плей-офф), −1 — вылетел.
    ...summary.moves
      .filter((move) => move.clubId === before.managedClubId)
      .map(
        (move): LetterDraft => ({
          day,
          kind: 'division-move',
          clubId: move.clubId,
          value: move.kind === 'relegated' ? -1 : 1,
        }),
      ),
    ...summary.departures
      .filter((one) => one.clubId === before.managedClubId)
      .map(
        (one): LetterDraft => ({
          day,
          kind: 'player-departed',
          clubId: one.clubId,
          playerId: one.playerId,
          playerName: one.playerName,
          departure: one.reason,
        }),
      ),
    ...careerLetters(next, before.career.events.length, day),
    ...(next.career.employed ? [objectiveLetter(next)] : []),
    ...next.career.offers.map((offer) => jobOfferLetter(offer, day, jobDue)),
  ];
  return { ...expired, mail: sendMail(expired.mail, drafts) };
}
