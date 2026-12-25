/**
 * Доменные модели. Все числовые величины — целые: атрибуты 1..99,
 * фитнес и мораль 0..100, деньги в евро, форма −5..+5.
 */
import type { Trait } from './traits.ts';

export type PlayerId = string;
export type ClubId = string;
export type LeagueId = string;

export const POSITIONS = ['GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'] as const;

export type Position = (typeof POSITIONS)[number];

export const ATTRIBUTE_KEYS = [
  'pace',
  'shooting',
  'passing',
  'dribbling',
  'defending',
  'physical',
  'goalkeeping',
] as const;

export type AttributeKey = (typeof ATTRIBUTE_KEYS)[number];

export type Attributes = {
  readonly [K in AttributeKey]: number;
};

/**
 * Роль в составе, обещанная при подписании: ключевой, основной, ротация,
 * резерв, перспективный. Меняет запрос зарплаты и обиду на скамейку.
 */
export const SQUAD_ROLES = ['crucial', 'important', 'rotation', 'sporadic', 'prospect'] as const;

export type SquadRole = (typeof SQUAD_ROLES)[number];

export interface Contract {
  /** Зарплата в евро в неделю. */
  readonly wage: number;
  /** Номер сезона, в конце которого контракт истекает. */
  readonly untilSeason: number;
  /** Роль по контракту; отсутствует — игрок живёт по общему правилу морали. */
  readonly role?: SquadRole;
  /** Отступные в евро: за эту сумму ИИ-клуб забирает игрока без согласия владельца. */
  readonly releaseClause?: number;
}

/** Процент от следующей продажи игрока, который получит прежний клуб. */
export interface SellOn {
  readonly clubId: ClubId;
  readonly pct: number;
}

export interface Loan {
  /** Клуб-владелец: игрок вернётся к нему в межсезонье. */
  readonly fromClubId: ClubId;
}

export interface Player {
  readonly id: PlayerId;
  readonly name: string;
  /** Нация игрока: id из наций датасета или, без них, id страны. */
  readonly nationality: string;
  /** Черты на всю карьеру, по порядку списка TRAITS; 0–3 штуки. */
  readonly traits: readonly Trait[];
  /** Номер 1–99, уникальный в клубе. */
  readonly number: number;
  readonly age: number;
  readonly position: Position;
  readonly altPositions: readonly Position[];
  readonly attributes: Attributes;
  /** Текущая сила 1..99, вычисляется из атрибутов по позиции. */
  readonly overall: number;
  /** Потолок силы 1..99, не ниже overall. */
  readonly potential: number;
  /** Форма −5..+5. */
  readonly form: number;
  /** Физическая готовность 0..100. */
  readonly fitness: number;
  /** Мораль 0..100. */
  readonly morale: number;
  readonly contract: Contract;
  /** Рыночная стоимость в евро. */
  readonly value: number;
  /** Дней до выздоровления; 0 — здоров. */
  readonly injuryDaysLeft: number;
  /** Жёлтые карточки в текущем сезоне: при достижении порога дают дисквалификацию. */
  readonly yellowCards: number;
  /** Пропущенных туров за дисквалификацию; 0 — доступен. */
  readonly suspendedMatches: number;
  /** Условия аренды; отсутствует у игрока в собственности клуба. */
  readonly loan?: Loan;
  /** Доля прежнего клуба от следующей продажи. */
  readonly sellOn?: SellOn;
  /** Сыгранность с нынешним клубом, 0–1000 промилле; отсутствует — полностью свой. */
  readonly integration?: number;
  /** Объявил о завершении карьеры: уйдёт в межсезонье, рынок его не трогает. */
  readonly retiring?: true;
}

export const TRAINING_FOCUS_IDS = ['balanced', 'attacking', 'defending', 'physical', 'recovery'] as const;

export type TrainingFocusId = (typeof TRAINING_FOCUS_IDS)[number];

export const FORMATION_IDS = ['4-3-3', '4-4-2', '4-2-3-1', '3-5-2', '5-3-2'] as const;

export type FormationId = (typeof FORMATION_IDS)[number];

export interface Tactics {
  readonly formation: FormationId;
  /** Игроки по слотам формации: ровно 11 идентификаторов. */
  readonly lineup: readonly PlayerId[];
  /** Порядок выхода на замену. */
  readonly bench: readonly PlayerId[];
}

export interface Budget {
  /** Трансферный бюджет в евро. */
  readonly transfer: number;
  /** Свободная недельная зарплатная ведомость в евро. */
  readonly wage: number;
}

export interface Club {
  readonly id: ClubId;
  readonly name: string;
  readonly shortName: string;
  /** Репутация 1..100: влияет на силу состава, бюджет и трансферы. */
  readonly reputation: number;
  readonly budget: Budget;
  readonly stadiumCapacity: number;
  readonly squad: readonly Player[];
  /** Формация, стартовый состав и порядок запасных. */
  readonly tactics: Tactics;
  /** Акцент тренировок: влияет на риск травм и развитие состава в межсезонье. */
  readonly trainingFocus: TrainingFocusId;
}

export interface League {
  readonly id: LeagueId;
  readonly name: string;
  readonly clubs: readonly Club[];
}

/** Турнир: дивизион страны, позже — кубки и еврокубки. */
export type CompetitionId = string;

/** Дивизион страны: клубы и правила движения между уровнями. */
export interface Division {
  readonly id: CompetitionId;
  readonly name: string;
  /** Уровень в пирамиде, 1 — высший. */
  readonly tier: number;
  readonly clubIds: readonly ClubId[];
  /** Сколько верхних мест поднимаются напрямую. */
  readonly promote: number;
  /** Сколько нижних мест вылетают. */
  readonly relegate: number;
  /** Места 3–6 разыгрывают ещё одну путёвку наверх. */
  readonly playoff: boolean;
}

export interface Country {
  readonly id: string;
  readonly name: string;
  /** Нация клубов страны; отсутствует — нация с id страны. */
  readonly nation?: string;
  /** Дивизионы по уровням: первый — высший. */
  readonly divisions: readonly Division[];
}

/**
 * Мир карьеры. `clubs` — все клубы всех стран: правила, которым всё равно, где
 * играет клуб (форма, мораль, трансферы), работают с общим списком, а дивизионы
 * хранят только ссылки на клубы.
 */
export interface World extends League {
  readonly countries: readonly Country[];
  /** Языки наций; отсутствуют — у каждой нации свой язык без родни. */
  readonly languages?: readonly NationLanguage[];
}

/** Язык нации и его семья: по ним новичок вживается в клуб. */
export interface NationLanguage {
  readonly nation: string;
  readonly language: string;
  readonly family?: string;
}

export type FixtureId = string;

export interface MatchResult {
  readonly homeGoals: number;
  readonly awayGoals: number;
}

/** Серия пенальти после ничьей в матче на выбывание. */
export interface PenaltyScore {
  readonly home: number;
  readonly away: number;
}

/** Виды событий матча. */
export const MATCH_EVENT_KINDS = ['goal', 'substitution', 'yellow-card', 'red-card', 'injury'] as const;

export type MatchEventKind = (typeof MATCH_EVENT_KINDS)[number];

export interface MatchEvent {
  /** Минута 1..90. */
  readonly minute: number;
  readonly kind: MatchEventKind;
  readonly clubId: ClubId;
  /** Автор гола, вышедший на замену, либо игрок, с которым случилось событие. */
  readonly playerId: PlayerId;
  /** Автор передачи; отсутствует, если гол без ассиста. */
  readonly assistId?: PlayerId;
  /** Покинувший поле; только у замены. */
  readonly replacedId?: PlayerId;
  /** Дней вне игры; только у травмы. */
  readonly daysOut?: number;
  /** Счёт хозяев сразу после события. */
  readonly homeGoals: number;
  /** Счёт гостей сразу после события. */
  readonly awayGoals: number;
}

/** Оценка игрока за матч, см. match/ratings.ts. */
export interface PlayerRating {
  readonly playerId: PlayerId;
  readonly clubId: ClubId;
  readonly minutes: number;
  readonly goals: number;
  readonly assists: number;
  /** Оценка в десятых долях: 64 — это «6,4». */
  readonly rating: number;
}

/** Факты матча для табло и итогов; владение гостей — остаток до 100. */
export interface MatchStats {
  readonly homeShots: number;
  readonly awayShots: number;
  readonly homeOnTarget: number;
  readonly awayOnTarget: number;
  readonly homePossession: number;
}

export interface Fixture {
  readonly id: FixtureId;
  /** Турнир матча: дивизион, его плей-офф или стадия еврокубка. */
  readonly competitionId: CompetitionId;
  /** Номер тура, начиная с 1. */
  readonly round: number;
  /** Игровой день матча, см. `time/date.ts`. */
  readonly date: number;
  readonly homeId: ClubId;
  readonly awayId: ClubId;
  /** Отсутствует, пока матч не сыгран. */
  readonly result?: MatchResult;
  /** Только у матчей на выбывание (плей-офф), сыгранных вничью. */
  readonly penalties?: PenaltyScore;
  /** Матч на нейтральном поле (финал еврокубка): у хозяев нет преимущества поля. */
  readonly neutral?: true;
  /** Лента матча в порядке минут; отсутствует, пока матч не сыгран. */
  readonly events?: readonly MatchEvent[];
  /** Игрок матча; отсутствует, пока матч не сыгран. */
  readonly playerOfMatch?: PlayerId;
  /**
   * Оценки обеих команд. Хранятся только у матчей клуба игрока: остальные
   * никто не открывает, а сейв вырос бы на сотни килобайт.
   */
  readonly ratings?: readonly PlayerRating[];
  /** Удары и владение: тоже только у матчей клуба игрока; в сейвах до их появления поля нет. */
  readonly stats?: MatchStats;
}
