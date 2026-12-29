/**
 * Сохранение = состояние + номер версии схемы + миграции. Формат один на всех
 * платформах: путь к файлу решает src/platform, ядро работает только с текстом.
 * См. docs/plan.md, раздел 4, пункт 6.
 */
import { CodedError } from '../errors.ts';
import type { LeagueDataset } from '../data/dataset.ts';
import { parseLeagueDataset } from '../data/dataset.ts';
import type { Club, ClubId } from '../model/types.ts';
import { MANAGER_REPUTATION_START, TRUST_START } from '../career/types.ts';
import { DEFAULT_MANAGER } from '../career/manager.ts';
import { roundDates } from '../league/dates.ts';
import { roundCount } from '../league/schedule.ts';
import { seasonStartDay } from '../time/date.ts';
import type { SeasonState } from '../season/season.ts';
import type { LiveSnapshot } from '../season/live.ts';
import { nationStream, pickNationality } from '../model/nations.ts';
import type { TraitCandidate } from '../model/traits.ts';
import { pickTraits, traitStream } from '../model/traits.ts';
import { numberSquad } from '../model/numbers.ts';
import { formationById } from '../tactics/formations.ts';
import { canonicalJson, parseJson } from './json.ts';
import { readInt, readLiveSnapshot, readObject, readSeasonState, readString } from './validate.ts';

/** Версия схемы сейва. Растёт на единицу вместе с новой миграцией. */
export const SAVE_VERSION = 37;

/** Всё, что нужно, чтобы продолжить карьеру: seed, клуб игрока и сезон. */
export interface SaveGame {
  readonly seed: number;
  readonly clubId: ClubId;
  readonly season: SeasonState;
  /** Недоигранный матч тура, если карьера сохранена по ходу матча. */
  readonly live?: LiveSnapshot;
  /**
   * Датасет лиги карьеры: межсезонье берёт из него пулы имён, а пакет лиги
   * может быть уже удалён. Отсутствует — карьера во встроенной лиге.
   */
  readonly dataset?: LeagueDataset;
}

export type SaveData = Record<string, unknown>;

/**
 * Миграция поднимает сейв на одну версию. Индекс i переводит версию i+1 в i+2,
 * поэтому список нельзя переупорядочивать — только дописывать в конец.
 */
export type SaveMigration = (data: SaveData) => SaveData;

/**
 * Версия 1 не знала о трансферах: клуб игрока хранился только в корне сейва,
 * рынок был пуст. Переносим клуб в сезон и добавляем пустое состояние рынка.
 */
function addTransfers(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return {
    ...data,
    season: {
      ...season,
      managedClubId: readString(data.clubId, 'save.game.clubId'),
      transfer: { incoming: [], deals: [], nextOfferNo: 1 },
    },
  };
}

/**
 * Версия 2 знала только один сезон: номера сезона и истории в ней не было.
 * Считаем такой сейв первым сезоном карьеры с пустой историей.
 */
function addSeasonHistory(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return {
    ...data,
    season: { ...season, seasonNo: 1, history: [] },
  };
}

/**
 * Версия 3 не знала о совете. Восстановить доверие по прошлым сезонам нельзя,
 * поэтому тренер считается только что назначенным: задача — середина таблицы,
 * доверие стартовое, история событий начинается назначением.
 */
function addBoard(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const league = readObject(season.league, 'save.game.season.league');
  const clubCount = Array.isArray(league.clubs) ? league.clubs.length : 0;
  const clubId = readString(season.managedClubId, 'save.game.season.managedClubId');
  const seasonNo = readInt(season.seasonNo, 'save.game.season.seasonNo');
  return {
    ...data,
    season: {
      ...season,
      career: {
        employed: true,
        trust: TRUST_START,
        reputation: MANAGER_REPUTATION_START,
        objective: { seasonNo, clubId, targetPlace: Math.max(1, Math.ceil(clubCount / 2)) },
        events: [{ seasonNo, kind: 'hired', clubId, trust: TRUST_START }],
        offers: [],
        nextJobNo: 1,
      },
    },
  };
}

/**
 * Версия 4 не знала о тренировках и дисциплине: у игроков не было жёлтых карточек
 * и дисквалификаций, у клубов — акцента тренировок. Прошлые составы считаются
 * чистым листом, клубы — со сбалансированным акцентом.
 */
function addTrainingAndDiscipline(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const league = readObject(season.league, 'save.game.season.league');
  const clubs = Array.isArray(league.clubs) ? league.clubs : [];
  const nextClubs = clubs.map((value) => {
    const club = readObject(value, 'save.game.season.league.clubs[]');
    const squad = Array.isArray(club.squad) ? club.squad : [];
    const nextSquad = squad.map((item) => {
      const player = readObject(item, 'save.game.season.league.clubs[].squad[]');
      return { ...player, yellowCards: 0, suspendedMatches: 0 };
    });
    return { ...club, squad: nextSquad, trainingFocus: 'balanced' };
  });
  return {
    ...data,
    season: { ...season, league: { ...league, clubs: nextClubs } },
  };
}

/**
 * Версия 5 не знала о тренере: карьера начиналась сразу с клуба. Имя и облик
 * восстановить нельзя, поэтому берётся тренер по умолчанию — стиль при этом не
 * применяется к клубу, иначе загрузка переписала бы уже выбранную тактику.
 */
function addManager(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const career = readObject(season.career, 'save.game.season.career');
  return {
    ...data,
    season: { ...season, career: { ...career, manager: { ...DEFAULT_MANAGER } } },
  };
}

/**
 * Версия 6 считала время турами. Раскладка туров по датам детерминирована,
 * поэтому дата матча восстанавливается по номеру тура, а текущий день — по
 * последнему сыгранному туру.
 */
function addDates(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const league = readObject(season.league, 'save.game.season.league');
  const clubCount = Array.isArray(league.clubs) ? league.clubs.length : 0;
  const seasonNo = readInt(season.seasonNo, 'save.game.season.seasonNo');
  const nextRound = readInt(season.nextRound, 'save.game.season.nextRound');
  const dates = roundDates(roundCount(clubCount), seasonNo);
  const dateOf = (round: number): number => dates[round - 1] ?? seasonStartDay(seasonNo);
  const fixtures = Array.isArray(season.fixtures) ? season.fixtures : [];
  return {
    ...data,
    season: {
      ...season,
      fixtures: fixtures.map((value) => {
        const fixture = readObject(value, 'save.game.season.fixtures[]');
        return { ...fixture, date: dateOf(readInt(fixture.round, 'save.game.season.fixtures[].round')) };
      }),
      date: nextRound > 1 ? dateOf(Math.min(nextRound - 1, dates.length)) : seasonStartDay(seasonNo),
    },
  };
}

/**
 * Версия 7 помечала предложения и сделки туром. Рынок работал перед туром,
 * поэтому день предложения — дата этого тура из календаря.
 */
function addTransferDays(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const transfer = readObject(season.transfer, 'save.game.season.transfer');
  const fixtures = Array.isArray(season.fixtures) ? season.fixtures : [];
  const roundDays = new Map<number, number>();
  for (const value of fixtures) {
    const fixture = readObject(value, 'save.game.season.fixtures[]');
    roundDays.set(
      readInt(fixture.round, 'save.game.season.fixtures[].round'),
      readInt(fixture.date, 'save.game.season.fixtures[].date'),
    );
  }
  const fallback = readInt(season.date, 'save.game.season.date');
  const withDay = (path: string) => (value: unknown) => {
    const { round, ...rest } = readObject(value, path);
    return { ...rest, day: roundDays.get(readInt(round, `${path}.round`)) ?? fallback };
  };
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  return {
    ...data,
    season: {
      ...season,
      transfer: {
        ...transfer,
        incoming: list(transfer.incoming).map(withDay('save.game.season.transfer.incoming[]')),
        deals: list(transfer.deals).map(withDay('save.game.season.transfer.deals[]')),
      },
    },
  };
}

/** Версия 8 не знала о почте: прошлые события писем не оставили, ящик пуст. */
function addMail(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, mail: { letters: [], nextNo: 1 } } };
}

/**
 * Версия 9 не оценивала игроков. Прошлые матчи не переоцениваются: у строк
 * статистики ноль оценённых матчей, и средняя считается только по новым.
 */
function addRatings(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const stats = Array.isArray(season.playerStats) ? season.playerStats : [];
  return {
    ...data,
    season: {
      ...season,
      playerStats: stats.map((value) => ({
        ...readObject(value, 'save.game.season.playerStats[]'),
        ratingTotal: 0,
        ratedMatches: 0,
      })),
    },
  };
}

/** Версия 10 не знала просьб и обещаний: их не было, списки пустые. */
function addPledges(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, requests: [], pledges: [] } };
}

/** Версия 11 не знала пресс-конференций: ни одна не ждёт ответа. */
function addConferences(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, conferences: [] } };
}

/**
 * Версия 12 не знала кубка. Тянуть жребий задним числом нельзя — поток PRNG
 * сезона уже ушёл вперёд, поэтому в этом сезоне кубка нет, он начнётся со
 * следующего.
 */
function addCup(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, cup: { ties: [], byes: [] } } };
}

/**
 * Версия 13 знала только встроенную лигу, а отсутствие датасета и означает её,
 * поэтому данные не меняются. Версия поднята, чтобы старая сборка отвергла
 * сейв пользовательской лиги, а не загрузила его со встроенными пулами имён.
 */
function addDataset(data: SaveData): SaveData {
  return data;
}

/**
 * Версия 14 знала одну лигу. Она становится миром из одной страны с одним
 * дивизионом без повышения и вылета, а матчи календаря — матчами этого
 * дивизиона: карьера продолжается так же, как шла.
 */
function addWorld(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const league = readObject(season.league, 'save.game.season.league');
  const id = readString(league.id, 'save.game.season.league.id');
  const name = readString(league.name, 'save.game.season.league.name');
  const clubs = Array.isArray(league.clubs) ? league.clubs : [];
  const clubIds = clubs.map((value) =>
    readString(readObject(value, 'save.game.season.league.clubs[]').id, 'save.game.season.league.clubs[].id'),
  );
  const fixtures = Array.isArray(season.fixtures) ? season.fixtures : [];
  const rest: SaveData = { ...season };
  delete rest.league;
  return {
    ...data,
    season: {
      ...rest,
      world: {
        ...league,
        countries: [
          {
            id,
            name,
            divisions: [
              { id, name, tier: 1, clubIds, promote: 0, relegate: 0, playoff: false },
            ],
          },
        ],
      },
      fixtures: fixtures.map((value) => ({
        ...readObject(value, 'save.game.season.fixtures[]'),
        competitionId: id,
      })),
    },
  };
}

/**
 * Версия 15 не знала переходов между дивизионами: в мире из одного дивизиона
 * их и не было, поэтому итоги прошлых сезонов получают пустые списки.
 */
function addDivisionMoves(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const history = Array.isArray(season.history) ? season.history : [];
  return {
    ...data,
    season: {
      ...season,
      history: history.map((value) => ({
        ...readObject(value, 'save.game.season.history[]'),
        moves: [],
        playoffs: [],
      })),
    },
  };
}

/**
 * Версия 16 знала один кубок без вида и числа участников: это кубок страны,
 * и тянули его все клубы мира. Кубка лиги в таких сейвах не было.
 */
function addCupKinds(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const world = readObject(season.world, 'save.game.season.world');
  const clubs = Array.isArray(world.clubs) ? world.clubs.length : 0;
  const cup = readObject(season.cup, 'save.game.season.cup');
  // Пустой кубок (сейв до кубка) не разыгрывался вовсе: участников у него нет.
  const drawn = (Array.isArray(cup.ties) && cup.ties.length > 0) || (Array.isArray(cup.byes) && cup.byes.length > 0);
  return { ...data, season: { ...season, cup: { ...cup, kind: 'cup', entrants: drawn ? clubs : 0 } } };
}

/**
 * Версия 17 хранила кубок страны и кубок лиги отдельными полями: мир тогда
 * состоял из одной страны, ей кубки и принадлежат.
 */
function addCountryCups(data: SaveData): SaveData {
  const { cup, leagueCup, ...season } = readObject(data.season, 'save.game.season');
  const world = readObject(season.world, 'save.game.season.world');
  const countries = Array.isArray(world.countries) ? world.countries : [];
  const countryId = readObject(countries[0], 'save.game.season.world.countries[0]').id;
  const cups = [cup, ...(leagueCup === undefined ? [] : [leagueCup])].map((value) => ({
    ...readObject(value, 'save.game.season.cup'),
    countryId,
  }));
  return { ...data, season: { ...season, cups } };
}

/**
 * Версия 18 не знала национальностей. Нации в её датасетах не задавались,
 * поэтому нация игрока — страна мира: своя страна клуба с той же долей, что
 * у генератора, остальные — из других стран. Поток PRNG — от seed сейва.
 */
function addNationalities(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const world = readObject(season.world, 'save.game.season.world');
  const countries = (Array.isArray(world.countries) ? world.countries : []).map((value) =>
    readObject(value, 'save.game.season.world.countries[]'),
  );
  const ids = countries.map((country) => String(country.id));
  const homes = new Map<unknown, string>();
  for (const country of countries) {
    for (const division of Array.isArray(country.divisions) ? country.divisions : []) {
      const clubIds = readObject(division, 'save.game.season.world.countries[].divisions[]').clubIds;
      for (const clubId of Array.isArray(clubIds) ? clubIds : []) {
        homes.set(clubId, String(country.id));
      }
    }
  }
  const rng = nationStream(typeof data.seed === 'number' ? data.seed : 0);
  const clubs = (Array.isArray(world.clubs) ? world.clubs : []).map((value) => {
    const club = readObject(value, 'save.game.season.world.clubs[]');
    const home = homes.get(club.id) ?? ids[0] ?? '';
    const squad = (Array.isArray(club.squad) ? club.squad : []).map((player) => ({
      ...readObject(player, 'save.game.season.world.clubs[].squad[]'),
      nationality: pickNationality(rng, home, ids),
    }));
    return { ...club, squad };
  });
  return { ...data, season: { ...season, world: { ...world, clubs } } };
}

/**
 * Версия 19 не знала черт: игрокам они выбираются тем же правилом, что у
 * генератора, — по позиции, атрибутам и возрасту, из потока от seed сейва.
 */
function addTraits(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const world = readObject(season.world, 'save.game.season.world');
  const rng = traitStream(typeof data.seed === 'number' ? data.seed : 0);
  const clubs = (Array.isArray(world.clubs) ? world.clubs : []).map((value) => {
    const club = readObject(value, 'save.game.season.world.clubs[]');
    const squad = (Array.isArray(club.squad) ? club.squad : []).map((item) => {
      const player = readObject(item, 'save.game.season.world.clubs[].squad[]');
      return { ...player, traits: pickTraits(rng, player as unknown as TraitCandidate) };
    });
    return { ...club, squad };
  });
  return { ...data, season: { ...season, world: { ...world, clubs } } };
}

/**
 * Версия 20 не знала номеров: каждый клуб раздаёт их как генератор — основа
 * по позициям слотов своей тактики, остальные от 12.
 */
function addNumbers(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const world = readObject(season.world, 'save.game.season.world');
  const clubs = (Array.isArray(world.clubs) ? world.clubs : []).map((value) => {
    const club = readObject(value, 'save.game.season.world.clubs[]') as unknown as Club;
    const squad = club.squad.map((player) => ({ ...player, number: 0 }));
    return { ...club, squad: numberSquad(squad, club.tactics.lineup, formationById(club.tactics.formation).slots) };
  });
  return { ...data, season: { ...season, world: { ...world, clubs } } };
}

/** Версия 21 не знала академии: клуб тренера начинает без скаутов и находок. */
function addAcademy(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, academy: { scouts: [], prospects: [], nextNo: 1 } } };
}

/** Версия 22 не знала шортлиста: он начинается пустым. */
function addShortlist(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, shortlist: [] } };
}

/**
 * Версия 23 не знала переговоров тренера. Роль, отступные и процент от
 * перепродажи — необязательные поля, у прежних игроков их просто нет.
 */
function addTalks(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const transfer = readObject(season.transfer, 'save.game.season.transfer');
  return { ...data, season: { ...season, transfer: { ...transfer, talks: [] } } };
}

/** Версия 24 не знала скаутской сети: скаутов нет, знание — только базовое. */
function addScouting(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, scouting: { scouts: [], knowledge: [], nextNo: 1 } } };
}

/** Версия 25 не знала планов развития: их нет ни у кого. */
function addDevelopment(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, development: { plans: [] } } };
}

/**
 * Версия 26 не знала сыгранности и языков. Оба поля необязательны: игрок без
 * сыгранности — полностью свой, мир без языков — у каждой нации свой язык.
 * Сейв не меняется, версия растёт, чтобы старая игра не открыла новый сейв.
 */
function addIntegration(data: SaveData): SaveData {
  return data;
}

/**
 * Версия 27 не знала объявлений о завершении карьеры и сводки развития: оба
 * поля необязательны, данные не меняются. Сейв, сделанный после 1 марта,
 * в это межсезонье никого на пенсию не проводит — объявления уже прошли.
 */
function addRetirementNotice(data: SaveData): SaveData {
  return data;
}

/** Версия 28 не знала переговоров о продлении и предконтрактов: их нет. */
function addContracts(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, contracts: { talks: [], pre: [] } } };
}

/** Версия 29 не знала свободных агентов: отпущенные прежде ушли из мира, пул пуст. */
function addFreeAgents(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, freeAgents: [] } };
}

/** Версия 30 не вела журнал денег: он начинается пустым. */
function addFinance(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  return { ...data, season: { ...season, finance: { entries: [] } } };
}

/**
 * Версия 31 не знала дополнительных задач совета: задача сезона без них, итоги
 * прошлых сезонов тоже. Оба поля необязательны, данные не меняются.
 */
function addBoardGoals(data: SaveData): SaveData {
  return data;
}

/** Версия 32 не умела закрывать игроков для предложений: открыты все. */
function addBlockedOffers(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const transfer = readObject(season.transfer, 'save.game.season.transfer');
  return { ...data, season: { ...season, transfer: { ...transfer, blocked: [] } } };
}

/** Версия 33 не знала торга по входящим и аренды в письмах: оба поля необязательны, данные не меняются. */
function addHaggle(data: SaveData): SaveData {
  return data;
}

/** Версия 34 не хранила вопросов прессы: в начатой конференции остаётся вопрос о матче. */
function addPressQuestions(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const conferences = (Array.isArray(season.conferences) ? season.conferences : []).map((value) => ({
    ...readObject(value, 'save.game.season.conferences'),
    questions: [{ topic: 'match' }],
    answers: [],
  }));
  return { ...data, season: { ...season, conferences } };
}

/**
 * v36: в живом матче плановые замены делает тренер. Начатый раньше матч шёл с
 * помощником — он доигрывается с ним же, иначе повтор разошёлся бы с сыгранным.
 */
function addLiveAssistant(data: SaveData): SaveData {
  if (data.live === undefined) {
    return data;
  }
  const live = data.live as SaveData;
  const moves = Array.isArray(live.moves) ? (live.moves as readonly unknown[]) : [];
  return { ...data, live: { ...live, moves: [{ kind: 'assistant', minute: 0 }, ...moves] } };
}

/** Версия 36 не знала списков на продажу и в аренду: они начинаются пустыми. */
function addPlayerLists(data: SaveData): SaveData {
  const season = readObject(data.season, 'save.game.season');
  const transfer = readObject(season.transfer, 'save.game.season.transfer');
  return { ...data, season: { ...season, transfer: { ...transfer, saleList: [], loanList: [] } } };
}

export const SAVE_MIGRATIONS: readonly SaveMigration[] = [
  addTransfers,
  addSeasonHistory,
  addBoard,
  addTrainingAndDiscipline,
  addManager,
  addDates,
  addTransferDays,
  addMail,
  addRatings,
  addPledges,
  addConferences,
  addCup,
  addDataset,
  addWorld,
  addDivisionMoves,
  addCupKinds,
  addCountryCups,
  addNationalities,
  addTraits,
  addNumbers,
  addAcademy,
  addShortlist,
  addTalks,
  addScouting,
  addDevelopment,
  addIntegration,
  addRetirementNotice,
  addContracts,
  addFreeAgents,
  addFinance,
  addBoardGoals,
  addBlockedOffers,
  addHaggle,
  addPressQuestions,
  addLiveAssistant,
  addPlayerLists,
];

/** Текст сейва: ключи по алфавиту, поэтому файл побайтово одинаков на всех платформах. */
export function serializeSave(game: SaveGame): string {
  return canonicalJson({ version: SAVE_VERSION, game });
}

/**
 * Последовательно применяет миграции от версии сейва до текущей.
 * Сейв из будущей версии отвергается: угадывать формат вперёд нельзя.
 */
export function applyMigrations(
  data: SaveData,
  version: number,
  migrations: readonly SaveMigration[] = SAVE_MIGRATIONS,
): SaveData {
  const latest = 1 + migrations.length;
  if (version < 1 || version > latest) {
    throw new CodedError(
      'save.version',
      { version, latest },
      `Версия сохранения ${version} не поддерживается: ожидается 1..${latest}`,
    );
  }
  let current = data;
  for (let from = version; from < latest; from += 1) {
    const migration = migrations[from - 1] as SaveMigration;
    current = migration(current);
  }
  return current;
}

/** Разбор сейва: версия, миграции, проверка структуры, связность клуба и лиги. */
export function parseSave(text: string): SaveGame {
  const root = readObject(parseJson(text), 'save');
  const version = readInt(root.version, 'save.version');
  const migrated = applyMigrations(readObject(root.game, 'save.game'), version);
  const live = migrated.live;
  const dataset = migrated.dataset;
  const game: SaveGame = {
    seed: readInt(migrated.seed, 'save.game.seed'),
    clubId: readString(migrated.clubId, 'save.game.clubId'),
    season: readSeasonState(migrated.season, 'save.game.season'),
    ...(live === undefined ? {} : { live: readLiveSnapshot(live, 'save.game.live') }),
    ...(dataset === undefined ? {} : { dataset: parseLeagueDataset(dataset) }),
  };
  if (!game.season.world.clubs.some((club) => club.id === game.clubId)) {
    throw new CodedError('save.club-missing', { club: game.clubId }, `Сохранение повреждено: клуб ${game.clubId} отсутствует в лиге`);
  }
  if (game.dataset !== undefined && game.dataset.id !== game.season.world.id) {
    throw new CodedError(
      'save.dataset-mismatch',
      { dataset: game.dataset.id, league: game.season.world.id },
      `Сохранение повреждено: датасет ${game.dataset.id} не совпадает с лигой ${game.season.world.id}`,
    );
  }
  return game;
}
