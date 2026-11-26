/**
 * Мораль игроков по турам. Победа поднимает, поражение опускает всех в составе;
 * сыгравшие получают за игровое время, сильные игроки без игрового времени
 * теряют. Мораль тянется к спокойному уровню, иначе у лидера лиги она быстро
 * упёрлась бы в потолок. Влияние на матч — в tactics/rating.ts.
 */
import type { Club, ClubId, Fixture, League, Player, PlayerId } from '../model/types.ts';
import { clampInt } from '../model/rating.ts';
import { matchOutcome } from '../career/trust.ts';
import type { RoundOutcome } from '../career/trust.ts';
import type { MatchReport } from '../match/minutes.ts';
import { minutesByPlayer } from './fitness.ts';
import { hasTrait, LEADER_LOSS_CUSHION } from '../model/traits.ts';

export const MORALE_MIN = 0;
export const MORALE_MAX = 100;
/** К этому уровню мораль тянется сама. */
export const MORALE_CALM = 65;
/** Каждый тур мораль проходит 1/MORALE_PULL пути к спокойному уровню. */
const MORALE_PULL = 10;

const OUTCOME_MORALE: Record<RoundOutcome, number> = { win: 3, draw: 0, loss: -3 };
/** Сыгравшему хотя бы столько минут — прибавка за доверие тренера. */
const PLAYED_MINUTES = 60;
const PLAYED_BONUS = 1;
/** Сколько сильнейших игроков клуба считают себя основой. */
export const CORE_PLAYERS = 14;
export const BENCHED_PENALTY = 2;
/** Лидеры тянут мораль команды к своей: 1/LEADER_PULL разницы за тур. */
export const LEADER_PULL = 20;
/** Игрок основы с истекающим непродлённым контрактом теряет за тур с 1 января. */
export const CONTRACT_UNREST = 1;
/** Ниже этой морали игрок просит трансфер. */
export const TRANSFER_REQUEST_MORALE = 25;
/** Мораль от продления контракта. */
export const RENEWAL_MORALE = 5;
/** Мораль оставшихся после продажи лидера или игрока основы. */
export const SOLD_TEAMMATE_MORALE = -2;
/** Мораль игрока основы, у которого купили конкурента сильнее на его позицию. */
export const RIVAL_SIGNED_MORALE = -3;

/** Игрок хочет уйти: клуб дешевле продаёт его, продлевать он не станет. */
export function wantsOut(player: Player): boolean {
  return player.morale < TRANSFER_REQUEST_MORALE;
}

/** Контекст тура для морали: с какого дня тревожит истекающий контракт. */
export interface MoraleContext {
  readonly seasonNo: number;
  /** День тура не раньше 1 января сезона. */
  readonly contractsMatter: boolean;
}

/** Тревожит ли игрока истекающий контракт: основа, после 1 января, не продлён. */
export function contractUnrest(player: Player, inCore: boolean, context: MoraleContext | undefined): boolean {
  return (
    context !== undefined &&
    context.contractsMatter &&
    inCore &&
    player.contract.untilSeason <= context.seasonNo &&
    player.loan === undefined &&
    player.retiring !== true
  );
}

/** Средняя мораль лидеров клуба; undefined — лидеров нет. */
export function leadersMorale(club: Club): number | undefined {
  const leaders = club.squad.filter((player) => hasTrait(player, 'leader'));
  return leaders.length === 0 ? undefined : Math.trunc(leaders.reduce((sum, player) => sum + player.morale, 0) / leaders.length);
}

/**
 * Обида на скамейку. Роль по контракту важнее места в составе: ключевому
 * обещали игру — он обижается вдвое, основной — даже вне сильнейших, резерв
 * и перспективный знали, на что шли. Без роли — общее правило по силе.
 */
export function benchPenalty(player: Player, inCore: boolean): number {
  switch (player.contract.role) {
    case 'crucial':
      return BENCHED_PENALTY * 2;
    case 'important':
      return BENCHED_PENALTY;
    case 'sporadic':
    case 'prospect':
      return 0;
    default:
      return inCore ? BENCHED_PENALTY : 0;
  }
}

/** Сильнейшие игроки клуба по OVR: только они обижаются на скамейку. */
export function corePlayers(club: Club): Set<PlayerId> {
  return new Set(
    [...club.squad]
      .sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1))
      .slice(0, CORE_PLAYERS)
      .map((player) => player.id),
  );
}

/** Лига с моралью после тура; вход не меняется. */
export function applyMatchMorale<T extends League>(
  league: T,
  fixtures: readonly Fixture[],
  reports: readonly MatchReport[],
  context?: MoraleContext,
): T {
  const outcomes = new Map<ClubId, RoundOutcome>();
  for (const fixture of fixtures) {
    for (const clubId of [fixture.homeId, fixture.awayId]) {
      const outcome = matchOutcome(fixture, clubId);
      if (outcome !== undefined) outcomes.set(clubId, outcome);
    }
  }
  const minutes = minutesByPlayer(reports);
  const clubs: Club[] = league.clubs.map((club) => {
    const outcome = outcomes.get(club.id);
    if (outcome === undefined) {
      return club;
    }
    const core = corePlayers(club);
    // Лидер, сыгравший в матче, смягчает поражение для всей команды.
    const led = club.squad.some(
      (player) => hasTrait(player, 'leader') && (minutes.get(player.id) ?? 0) >= PLAYED_MINUTES,
    );
    const outcomeDelta =
      outcome === 'loss' && led ? OUTCOME_MORALE.loss + LEADER_LOSS_CUSHION : OUTCOME_MORALE[outcome];
    const leaders = leadersMorale(club);
    return {
      ...club,
      squad: club.squad.map((player) => {
        const played = minutes.get(player.id) ?? 0;
        const available = player.injuryDaysLeft === 0 && player.suspendedMatches === 0;
        let delta = outcomeDelta + Math.trunc((MORALE_CALM - player.morale) / MORALE_PULL);
        // Раздевалка: настроение лидеров передаётся остальным.
        if (leaders !== undefined && !hasTrait(player, 'leader')) {
          delta += Math.trunc((leaders - player.morale) / LEADER_PULL);
        }
        if (contractUnrest(player, core.has(player.id), context)) {
          delta -= CONTRACT_UNREST;
        }
        if (played >= PLAYED_MINUTES) {
          delta += PLAYED_BONUS;
        } else if (played === 0 && available && !hasTrait(player, 'professional')) {
          delta -= benchPenalty(player, core.has(player.id));
        }
        const morale = clampInt(player.morale + delta, MORALE_MIN, MORALE_MAX);
        return morale === player.morale ? player : { ...player, morale };
      }),
    };
  });
  return { ...league, clubs };
}
