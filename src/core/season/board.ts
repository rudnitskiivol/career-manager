/**
 * Действия игрока, связанные с советом: смена управляемого клуба и ответ на
 * предложение работы. Любой из случаев — назначение, поэтому доверие
 * возвращается к стартовому, а задача считается по новому клубу.
 * Здесь же живёт setManagedClub: season.ts не должен зависеть от найма.
 */
import type { ClubId } from '../model/types.ts';
import { hireAt } from '../career/job.ts';
import type { JobOffer } from '../career/types.ts';
import type { SeasonState } from './season.ts';

/** Сезон с другим клубом под управлением: входящие предложения обнуляются. */
export function setManagedClub(state: SeasonState, clubId: ClubId): SeasonState {
  // Безработного назначают и в тот же клуб: проверка одного идентификатора не хватает.
  if (state.managedClubId === clubId && state.career.employed) {
    return state;
  }
  return {
    ...state,
    managedClubId: clubId,
    transfer: { ...state.transfer, incoming: [] },
    career: hireAt(state.career, state.league.clubs, clubId, state.seasonNo),
  };
}

/** Предложение работы по номеру; undefined — предложение уже снято. */
export function jobOffer(state: SeasonState, id: string): JobOffer | undefined {
  return state.career.offers.find((offer) => offer.id === id);
}

/** Предложение работы принято: тренер приступает к работе в новом клубе. */
export function acceptJob(state: SeasonState, id: string): SeasonState {
  const offer = jobOffer(state, id);
  return offer === undefined ? state : setManagedClub(state, offer.clubId);
}

/** Предложение работы отклонено: остальные остаются в силе. */
export function rejectJob(state: SeasonState, id: string): SeasonState {
  return {
    ...state,
    career: {
      ...state.career,
      offers: state.career.offers.filter((offer) => offer.id !== id),
    },
  };
}
