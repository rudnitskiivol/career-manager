/**
 * Действия игрока, связанные с советом: смена управляемого клуба и ответ на
 * предложение работы. Любой из случаев — назначение, поэтому доверие
 * возвращается к стартовому, а задача считается по новому клубу.
 * Здесь же живёт setManagedClub: season.ts не должен зависеть от найма.
 */
import type { ClubId } from '../model/types.ts';
import { hireAt } from '../career/job.ts';
import type { JobOffer } from '../career/types.ts';
import { EMPTY_ACADEMY } from '../academy/academy.ts';
import { EMPTY_SCOUTING } from '../scouting/scouting.ts';
import { EMPTY_DEVELOPMENT } from '../development/development.ts';
import type { SeasonState } from './season.ts';
import { careerLetters, expireOffers, objectiveLetter, resolveOffer, sendMail } from './mail.ts';

/** Сезон с другим клубом под управлением: входящие предложения обнуляются. */
export function setManagedClub(state: SeasonState, clubId: ClubId): SeasonState {
  // Безработного назначают и в тот же клуб: проверка одного идентификатора не хватает.
  if (state.managedClubId === clubId && state.career.employed) {
    return state;
  }
  const hired: SeasonState = {
    ...state,
    managedClubId: clubId,
    transfer: {
      ...state.transfer,
      incoming: [],
      // Запреты и списки — решения по прежнему составу.
      ...(state.managedClubId === clubId ? {} : { blocked: [], saleList: [], loanList: [] }),
    },
    career: hireAt(state.career, state.world, clubId, state.seasonNo),
    // Академия и скауты принадлежат клубу, а не тренеру.
    academy: state.managedClubId === clubId ? state.academy : EMPTY_ACADEMY,
    scouting: state.managedClubId === clubId ? state.scouting : EMPTY_SCOUTING,
    development: state.managedClubId === clubId ? state.development : EMPTY_DEVELOPMENT,
    // Предконтракты — договорённости клубов, они остаются; переговоры тренера — нет.
    contracts: { ...state.contracts, talks: state.managedClubId === clubId ? state.contracts.talks : [] },
  };
  // Входящие по игрокам прежнего клуба снимаются — их письма просрочены, не потеряны.
  const expired = expireOffers(hired, hired.date);
  return {
    ...expired,
    mail: sendMail(expired.mail, [
      ...careerLetters(hired, state.career.events.length, hired.date),
      objectiveLetter(hired),
    ]),
  };
}

/** Предложение работы по номеру; undefined — предложение уже снято. */
export function jobOffer(state: SeasonState, id: string): JobOffer | undefined {
  return state.career.offers.find((offer) => offer.id === id);
}

/** Предложение работы принято: тренер приступает к работе в новом клубе. */
export function acceptJob(state: SeasonState, id: string): SeasonState {
  const offer = jobOffer(state, id);
  if (offer === undefined) {
    return state;
  }
  return setManagedClub({ ...state, mail: resolveOffer(state.mail, id, 'accepted') }, offer.clubId);
}

/** Предложение работы отклонено: остальные остаются в силе. */
export function rejectJob(state: SeasonState, id: string): SeasonState {
  return {
    ...state,
    career: {
      ...state.career,
      offers: state.career.offers.filter((offer) => offer.id !== id),
    },
    mail: resolveOffer(state.mail, id, 'rejected'),
  };
}
