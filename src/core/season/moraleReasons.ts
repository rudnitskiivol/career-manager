/**
 * Причины морали игрока (docs/plan.md, итерация 35): не хранятся, а
 * выводятся из состояния сезона — последние результаты, игровое время,
 * лидеры раздевалки, контракт, конкурент на позиции, желание уйти.
 */
import { matchOutcome } from '../career/trust.ts';
import type { Club, PlayerId } from '../model/types.ts';
import { hasTrait } from '../model/traits.ts';
import { benchPenalty, contractUnrest, corePlayers, leadersMorale, wantsOut } from './morale.ts';
import { preContractDay } from './renewal.ts';
import type { SeasonState } from './season.ts';

export const MORALE_REASONS = ['results', 'playtime', 'bench', 'leaders', 'contract', 'rival', 'wants-out'] as const;
export type MoraleReasonKind = (typeof MORALE_REASONS)[number];

export interface MoraleReason {
  readonly kind: MoraleReasonKind;
  /** Тянет мораль вверх или вниз. */
  readonly up: boolean;
}

/** Сколько последних матчей клуба смотрят причины. */
export const RECENT_MATCHES = 5;
/** Разница с моралью лидеров, с которой их влияние заметно. */
export const LEADER_GAP = 10;

/** Последние сыгранные матчи клуба в своём турнире, от новых к старым. */
function recentFixtures(state: SeasonState, clubId: string) {
  return state.fixtures
    .filter((fixture) => fixture.result !== undefined && (fixture.homeId === clubId || fixture.awayId === clubId))
    .sort((a, b) => b.date - a.date)
    .slice(0, RECENT_MATCHES);
}

export function moraleReasons(state: SeasonState, playerId: PlayerId): MoraleReason[] {
  const club = state.world.clubs.find((one) => one.squad.some((player) => player.id === playerId)) as Club | undefined;
  const player = club?.squad.find((one) => one.id === playerId);
  if (club === undefined || player === undefined) {
    return [];
  }
  const reasons: MoraleReason[] = [];
  const recent = recentFixtures(state, club.id);
  const balance = recent.reduce((sum, fixture) => {
    const outcome = matchOutcome(fixture, club.id);
    return sum + (outcome === 'win' ? 1 : outcome === 'loss' ? -1 : 0);
  }, 0);
  if (balance !== 0) {
    reasons.push({ kind: 'results', up: balance > 0 });
  }
  const core = corePlayers(club);
  const appearances = recent.filter((fixture) => fixture.ratings?.some((rating) => rating.playerId === playerId) === true).length;
  if (recent.length > 0 && appearances * 2 > recent.length) {
    reasons.push({ kind: 'playtime', up: true });
  } else if (recent.length > 0 && appearances === 0 && benchPenalty(player, core.has(playerId)) > 0 && !hasTrait(player, 'professional')) {
    reasons.push({ kind: 'bench', up: false });
  }
  const leaders = leadersMorale(club);
  if (leaders !== undefined && !hasTrait(player, 'leader') && Math.abs(leaders - player.morale) >= LEADER_GAP) {
    reasons.push({ kind: 'leaders', up: leaders > player.morale });
  }
  const context = { seasonNo: state.seasonNo, contractsMatter: state.date >= preContractDay(state.seasonNo) };
  if (contractUnrest(player, core.has(playerId), context)) {
    reasons.push({ kind: 'contract', up: false });
  }
  const rival = state.transfer.deals.some((deal) => {
    if (deal.toClubId !== club.id || deal.playerId === playerId) return false;
    const signed = club.squad.find((one) => one.id === deal.playerId);
    return signed !== undefined && signed.position === player.position && signed.overall > player.overall;
  });
  if (rival && core.has(playerId)) {
    reasons.push({ kind: 'rival', up: false });
  }
  if (wantsOut(player)) {
    reasons.push({ kind: 'wants-out', up: false });
  }
  return reasons;
}

/** Атмосфера в раздевалке: средняя мораль основы клуба. */
export function dressingRoom(club: Club): number {
  const core = corePlayers(club);
  const players = club.squad.filter((player) => core.has(player.id));
  return players.length === 0 ? 0 : Math.trunc(players.reduce((sum, player) => sum + player.morale, 0) / players.length);
}
