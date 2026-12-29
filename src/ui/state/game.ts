/**
 * Состояние интерфейса: какой сезон открыт, какой клуб выбран, какой экран показан.
 * Правила игры живут в ядре — здесь только вызовы его функций и React-обёртка.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import builtinJson from '../../../data/leagues/builtin.json';
import legacyJson from '../../../data/leagues/default.json';
import type {
  Club,
  ClubId,
  FormationId,
  HaggleReply,
  LeagueDataset,
  LiveRound,
  PlayerList,
  Manager,
  ManagerStyle,
  PressAnswer,
  PressConference,
  SeasonState,
  StopReason,
  StopRules,
  Tactics,
  TrainingFocusId,
  TransferKind,
} from '@core/index';
import {
  acceptIncoming,
  acceptJob,
  answerConference,
  leaveConference,
  answerRequest as answerPlayerRequest,
  advanceLive,
  applyLiveRound,
  assignToSlot,
  reshapeTactics,
  clubOf,
  continueToStop,
  DEFAULT_STOP_RULES,
  createSeason,
  finishLive,
  generateLeague,
  isLiveFinished,
  jobOffer,
  liveFormation,
  liveSnapshot,
  liveSubstitute,
  makeOffer,
  matchdayTactics,
  markAllRead,
  markMatchesRead,
  markRead,
  parseLeagueDataset,
  datasetCoefficients,
  worldOfDataset,
  parseSave,
  playRound,
  rejectIncoming,
  haggleIncoming,
  releasePlayer as releaseFromClub,
  setListed,
  setOffersBlocked,
  rejectJob,
  restoreLive,
  runOffseason,
  seedFromString,
  simToEvent,
  serializeSave,
  setClubTactics,
  setManagerStyle,
  setShirtNumber,
  setTrainingFocus as setClubTrainingFocus,
  startLiveRound,
} from '@core/index';
import type { ContractOffer, DevChoice, MissionMonths, Position, ScoutGroup } from '@core/index';
import {
  rebalanceBudget,
  renewContract,
  signFreeAgent,
  signPreContract,
  clearDevPlan,
  setDevPlan,
  setMainPosition,
  fireNetworkScout,
  hireNetworkScout,
  scoutPlayer,
  bidToOwner,
  cancelTalk,
  offerTerms,
  talkFor,
  toggleShortlist,
  fireYouthScout,
  hireYouthScout,
  promoteYouth,
  releaseYouth,
  sendYouthScout,
  signYouth,
} from '@core/index';
import type { SaveSlotInfo } from '@platform/index';
import { platform } from '@platform/index';
import { renewalReplyText, talkReplyText, verdictText } from '../format.ts';
import { errorText } from '../i18n/errors.ts';
import { clubMatches } from '../competitions.ts';
import { shortName } from '../names.ts';
import { i18n, t } from '../i18n/index.ts';
import { capitalize } from '../i18n/translator.ts';
import type { Busy, TempoId } from './tempo.ts';
import { busyDelay, simulatedFixture, skipBusy, stepBusy } from './tempo.ts';

/**
 * Разделы FC 26: Центр, Уведомления, Состав, Трансферы, Академия, Офис. L1/R1
 * переключают их по кругу; внутри раздела — карусель карточек экранов.
 */
export const SECTIONS = ['hub', 'inbox', 'squad', 'transfers', 'academy', 'office'] as const;

export type SectionId = (typeof SECTIONS)[number];

/** Экраны: разделы первого уровня и экраны второго уровня внутри них. */
export const SCREENS = [
  ...SECTIONS,
  'prematch',
  'postmatch',
  'squadHub',
  'teamManagement',
  'tactics',
  'development',
  'search',
  'results',
  'transferHub',
  'scouts',
  'youthSquad',
  'youthScouts',
  'objectives',
  'standings',
  'calendar',
  'finances',
  'tournaments',
  'career',
  'summary',
  'review',
] as const;

export type ScreenId = (typeof SCREENS)[number];

/** Раздел экрана второго уровня: «Назад» ведёт в него, шапка пишет его имя серым. */
export const SECTION_OF: Readonly<Record<ScreenId, SectionId>> = {
  hub: 'hub',
  inbox: 'inbox',
  squad: 'squad',
  transfers: 'transfers',
  academy: 'academy',
  office: 'office',
  prematch: 'hub',
  postmatch: 'hub',
  squadHub: 'squad',
  teamManagement: 'squad',
  tactics: 'squad',
  development: 'squad',
  search: 'transfers',
  results: 'transfers',
  transferHub: 'transfers',
  scouts: 'transfers',
  youthSquad: 'academy',
  youthScouts: 'academy',
  objectives: 'office',
  standings: 'office',
  calendar: 'office',
  finances: 'office',
  tournaments: 'office',
  career: 'office',
  summary: 'office',
  review: 'hub',
};

/** Экран первого уровня: раздел целиком, на нём L1/R1 листают разделы. */
export function isSection(screen: ScreenId): screen is SectionId {
  return (SECTIONS as readonly ScreenId[]).includes(screen);
}

/**
 * Фаза приложения: меню, создание карьеры, игра. Разделы и горячие клавиши
 * сезона живут только в игре, поэтому оболочка смотрит на фазу, а не на экран.
 */
export type PhaseId = 'menu' | 'create' | 'play';

export const DEFAULT_SEED = seedFromString('career-2026');

/** Откуда считать матчи прыжка: сегодняшний, если он уже сыгран и показан, в них не входит. */
function jumpStart(season: SeasonState, clubId: ClubId): number {
  const shown = clubMatches(season, clubId).some((match) => match.date === season.date && match.result !== undefined);
  return shown ? season.date + 1 : season.date;
}

/** Слот автосейва: перезаписывается после каждого сыгранного тура. */
export const AUTOSAVE_SLOT = 'autosave';

/** Слоты для ручного сохранения. */
export const MANUAL_SLOTS = ['slot1', 'slot2', 'slot3'] as const;

/** Встроенная лига: ею начинается карьера и её подразумевают сейвы без датасета. */
export const BUILTIN_DATASET: LeagueDataset = parseLeagueDataset(builtinJson);

/**
 * Лига одного дивизиона, с которой игра начиналась до пирамиды. Сейвы без
 * датасета сделаны в ней: межсезонье берёт пулы имён отсюда.
 */
export const LEGACY_DATASET: LeagueDataset = parseLeagueDataset(legacyJson);

/** id встроенных датасетов: пакетам они запрещены. */
/** «ardenia» — id встроенной страны до мира из шести стран: под ним лежат сейвы итерации 22. */
export const RESERVED_DATASET_IDS: readonly string[] = [BUILTIN_DATASET.id, LEGACY_DATASET.id, 'ardenia'];

export interface Game {
  readonly season: SeasonState;
  readonly clubId: ClubId;
  readonly screen: ScreenId;
  /** Подвкладка экрана второго уровня; undefined — первая. */
  readonly tab: string | undefined;
  readonly seed: number;
  /** Лига карьеры: из неё межсезонье берёт пулы имён, сейв хранит её копию. */
  readonly dataset: LeagueDataset;
  readonly phase: PhaseId;
  /**
   * Начатый матч управляемого клуба. Пока он не закрыт, сезон не тронут:
   * тур считается одним действием после финального свистка.
   */
  readonly live: LiveRound | undefined;
  /** Почему «Продолжить» остановило время; сбрасывается любым другим ходом. */
  readonly stop: StopReason | undefined;
  /** Идущая симуляция; пока она есть, сезон двигает таймер темпа. */
  readonly busy: Busy | undefined;
  /**
   * День, с которого шёл последний прыжок «До события»: Центр показывает
   * сыгранные за него матчи. Сбрасывается любым другим ходом.
   */
  readonly jumpFrom?: number | undefined;
}

/** Подвкладки профиля игрока. */
export type PlayerTab = 'overview' | 'attributes' | 'stats';

export interface GameApi extends Game {
  /** Открыть экран, при необходимости сразу на подвкладке (карточка «Контракты» → «Игроки · Контракты»). */
  readonly openScreen: (screen: ScreenId, tab?: string) => void;
  readonly setTab: (tab: string) => void;
  /** Игрок, чей экран открыт поверх раздела; undefined — экран закрыт. */
  readonly viewedPlayer: string | undefined;
  /** Подвкладка профиля при открытии. */
  readonly playerTab: PlayerTab;
  readonly openPlayer: (playerId: string, tab?: PlayerTab) => void;
  readonly closePlayer: () => void;
  /** Выйти в главное меню: карьера остаётся в состоянии и в автосейве. */
  readonly openMenu: () => void;
  /** Открыть форму создания карьеры. */
  readonly startCreate: () => void;
  /** Сменить лигу будущей карьеры: лига и календарь собираются заново из датасета. */
  readonly chooseLeague: (dataset: LeagueDataset) => void;
  /** Начать карьеру выбранным тренером в выбранном клубе. */
  readonly beginCareer: (manager: Partial<Manager>, clubId: ClubId) => void;
  /** Продолжить карьеру из автосейва. */
  readonly continueCareer: () => void;
  /** Сменить стиль тренера: формация и акцент тренировок пересобираются. */
  readonly changeStyle: (style: ManagerStyle) => void;
  /** Номер игрока своего клуба; занятый номер переходит обменом. */
  readonly changeNumber: (playerId: string, number: number) => void;
  /** Отметить письмо прочитанным. */
  readonly readLetter: (id: string) => void;
  readonly readAllMail: () => void;
  /** Итоги этих матчей игрок увидел на экране: письма о них прочитаны. */
  readonly seeMatches: (matchIds: readonly string[]) => void;
  /** «Продолжить»: дни идут до ближайшего события, которое требует решения. */
  readonly continueDay: () => void;
  readonly nextRound: () => void;
  /** «До события»: туры играются, пока не придёт предложение, окно, травма основы или конец сезона. */
  readonly toEvent: () => void;
  /** Прервать идущую симуляцию: дни и матч досчитываются, сезон встаёт после тура. */
  readonly skipSim: () => void;
  /** Начальный свисток матча управляемого клуба: открывается экран живого матча. */
  readonly beginLive: () => void;
  /** Играет указанное число минут живого матча. */
  readonly liveMinutes: (minutes?: number) => void;
  /** Досимулировать матч до финального свистка. */
  readonly liveToEnd: () => void;
  /** Закрыть доигранный матч: тур считается, экран живого матча закрывается. */
  readonly liveApply: () => void;
  /** Замена в управляемой команде по ходу матча. */
  readonly liveSub: (slot: number, benchIndex: number) => void;
  /** Перестройка управляемой команды по ходу матча. */
  readonly liveShape: (formation: FormationId) => void;
  /** Межсезонье и календарь следующего сезона; доступно только после последнего тура. */
  readonly newSeason: () => void;
  readonly restart: () => void;
  /** Поставить игрока в слот состава выбранного клуба. */
  readonly putInSlot: (slot: number, playerId: string) => void;
  readonly changeFormation: (formation: FormationId) => void;
  readonly autoLineup: () => void;
  /** Сменить акцент тренировок выбранного клуба. */
  readonly setTrainingFocus: (focus: TrainingFocusId) => void;
  /** Предложение клуба игрока по чужому игроку: покупка или аренда. */
  readonly bidFor: (playerId: string, kind: TransferKind) => void;
  readonly acceptOffer: (id: string) => void;
  readonly rejectOffer: (id: string) => void;
  /** Закрыть игрока своего клуба для предложений или открыть снова. */
  readonly blockOffers: (playerId: string, blocked: boolean) => void;
  /** Выставить игрока своего клуба на продажу или в аренду либо снять. */
  readonly listPlayer: (playerId: string, list: PlayerList, listed: boolean) => void;
  /** Игрок, расторжение контракта с которым ждёт подтверждения. */
  readonly releasing: string | undefined;
  readonly openRelease: (playerId: string) => void;
  readonly closeRelease: () => void;
  readonly releasePlayer: (playerId: string) => void;
  /** Итог последнего трансферного действия для показа в интерфейсе. */
  readonly transferNote: string;
  /** Убрать подписи последних действий: выбран другой игрок. */
  readonly clearNotes: () => void;
  /** Переговоры, открытые в панели: игрок и вид сделки. */
  readonly negotiation: Negotiation | undefined;
  readonly openTalk: (playerId: string, kind: TransferKind) => void;
  readonly closeTalk: () => void;
  /** Торг по входящему предложению; ответ клуба остаётся, даже когда предложения уже нет. */
  readonly haggle: Haggling | undefined;
  readonly openHaggle: (offerId: string) => void;
  readonly closeHaggle: () => void;
  /** Запросить у покупателя больше; согласие продаёт игрока сразу. */
  readonly askBuyer: (ask: number) => void;
  /** Открытые переговоры о контракте: продление своего или предконтракт с чужим. */
  readonly contractTalk: ContractTalk | undefined;
  readonly openContract: (playerId: string, kind: ContractTalk['kind']) => void;
  readonly closeContract: () => void;
  readonly submitContract: (terms: ContractOffer) => void;
  /** Ответ игрока на последнее предложение контракта. */
  readonly contractNote: string;
  /** Подписание, о котором объявляет карточка поверх экрана; undefined — карточки нет. */
  readonly signing: Signing | undefined;
  readonly closeSigning: () => void;
  /** Ставка клубу-владельцу в открытых переговорах. */
  readonly bid: (fee: number, sellOnPct: number) => void;
  /** Контракт игроку в открытых переговорах. */
  readonly sign: (terms: ContractOffer) => void;
  readonly cancelNegotiation: () => void;
  /** Ответ на последнюю ставку для показа в панели переговоров. */
  readonly talkNote: string;
  readonly toggleShortlist: (playerId: string) => void;
  /** Действие со скаутами рынка: найм, назначение, увольнение. */
  readonly network: (action: NetworkAction) => void;
  /** Итог последнего действия со скаутами рынка. */
  readonly networkNote: string;
  /** Перенос бюджета: плюс — в недельную ведомость из трансферного, минус — обратно. */
  readonly rebalance: (toWage: number) => void;
  /** Итог последнего переноса бюджета. */
  readonly financeNote: string;
  /** Действие с планом развития своего игрока. */
  readonly development: (action: DevAction) => void;
  /** Итог последнего действия с планом развития. */
  readonly devNote: string;
  /** Действие с академией: скауты, отчёты, игроки академии. */
  readonly youth: (action: YouthAction) => void;
  /** Итог последнего действия с академией для показа в интерфейсе. */
  readonly youthNote: string;
  /** Принять предложение работы: тренер уходит в клуб из предложения. */
  readonly takeJob: (id: string) => void;
  readonly declineJob: (id: string) => void;
  /** Ответ игроку, просящему места в составе: обещать или отказать. */
  readonly answerRequest: (id: string, promise: boolean) => void;
  /** Ответ на пресс-конференции. */
  /** Открытая пресс-конференция; снимок остаётся и после последнего ответа — для итога. */
  readonly press: PressSession | undefined;
  readonly openPress: (id: string) => void;
  /** Закрыть экран: вопросы без ответа ждут до срока письма. */
  readonly closePress: () => void;
  /** Ответ на очередной вопрос открытой конференции. */
  readonly answerPress: (answer: PressAnswer) => void;
  /** Уйти без комментариев: оставшиеся вопросы остаются без ответа. */
  readonly leavePress: () => void;
  /** Итог последнего разговора с советом для показа в интерфейсе. */
  readonly careerNote: string;
  /** Занятые слоты сохранений с временем записи и размером. */
  readonly slots: readonly SaveSlotInfo[];
  /** Итог последней операции с сохранениями для показа в интерфейсе. */
  readonly saveNote: string;
  readonly saveTo: (id: string) => void;
  readonly loadFrom: (id: string) => void;
  readonly removeSlot: (id: string) => void;
}

/**
 * Лига и календарь от seed. В меню игра нужна заготовкой: форма создания
 * карьеры берёт из неё список клубов с репутацией и задачей совета.
 */
function buildGame(
  seed: number,
  phase: PhaseId,
  clubId?: ClubId,
  manager?: Partial<Manager>,
  dataset: LeagueDataset = BUILTIN_DATASET,
): Game {
  const league = generateLeague(dataset, seed);
  const first = league.clubs[0];
  if (first === undefined) {
    throw new Error('В датасете нет клубов');
  }
  const id = clubId ?? first.id;
  return {
    season: createSeason(worldOfDataset(dataset, league), seed, id, 1, manager, datasetCoefficients(dataset)),
    clubId: id,
    screen: 'hub',
    tab: undefined,
    seed,
    dataset,
    phase,
    live: undefined,
    stop: undefined,
    busy: undefined,
  };
}

/** Ответ клуба или агента стоит сам по себе — начинается с заглавной. */
function sentence(text: string): string {
  return capitalize(text, i18n().intl);
}

/** Подпись сделки с именем: иначе она висит под любым выбранным игроком. */
function playerNote(season: SeasonState, playerId: string | undefined, note: string): string {
  const player = season.world.clubs.flatMap((club) => club.squad).find((one) => one.id === playerId);
  return player === undefined ? note : t('notes.forPlayer', { player: shortName(player.name), note });
}

function offerNote(season: SeasonState, offerId: string, note: string): string {
  return playerNote(season, season.transfer.incoming.find((one) => one.id === offerId)?.playerId, note);
}

/** Название слота в списке сохранений: «Автосейв», «Слот 1». */
export function slotTitle(id: string): string {
  const index = (MANUAL_SLOTS as readonly string[]).indexOf(id);
  return index < 0 ? t('menu.slots.autosave') : t('menu.slots.manual', { number: index + 1 });
}

function slotNote(action: string, id: string): string {
  return t('notes.slot', { action, slot: slotTitle(id) });
}

export function useGame(
  tempo: TempoId = 'instant',
  stops: StopRules = DEFAULT_STOP_RULES,
  seed: number = DEFAULT_SEED,
): GameApi {
  const [game, setGame] = useState<Game>(() => buildGame(seed, 'menu'));
  const paced = tempo !== 'instant';
  const [slots, setSlots] = useState<readonly SaveSlotInfo[]>([]);
  const [saveNote, setSaveNote] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [youthNote, setYouthNote] = useState('');
  const [negotiation, setNegotiation] = useState<Negotiation | undefined>(undefined);
  const [talkNote, setTalkNote] = useState('');
  const [haggle, setHaggle] = useState<Haggling | undefined>(undefined);
  const [press, setPress] = useState<PressSession | undefined>(undefined);
  const [contractTalk, setContractTalk] = useState<ContractTalk | undefined>(undefined);
  const [contractNote, setContractNote] = useState('');
  const [signing, setSigning] = useState<Signing | undefined>(undefined);
  const closeSigning = useCallback(() => setSigning(undefined), []);
  const [networkNote, setNetworkNote] = useState('');
  const [financeNote, setFinanceNote] = useState('');
  const [devNote, setDevNote] = useState('');
  const [careerNote, setCareerNote] = useState('');
  // Автосейв делается не в обработчике, а в эффекте: обработчик обязан быть
  // чистой заменой состояния, иначе повторный вызов в StrictMode пишет файл дважды.
  const autosaveArmed = useRef(false);
  const seenPending = useRef(false);
  const latest = useRef(game);
  latest.current = game;

  const refreshSlots = useCallback(() => {
    platform()
      .storage.list()
      .then(setSlots)
      .catch((error: unknown) => setSaveNote(errorText(error)));
  }, []);

  useEffect(refreshSlots, [refreshSlots]);

  const writeSlot = useCallback(
    (id: string, value: Game, action: string) => {
      const text = serializeSave({
        seed: value.seed,
        clubId: value.clubId,
        season: value.season,
        dataset: value.dataset,
        ...(value.live === undefined ? {} : { live: liveSnapshot(value.live) }),
      });
      platform()
        .storage.write(id, text)
        .then(() => {
          // Автосохранение называет себя само: «автосохранение: Автосейв» — масло масляное.
          setSaveNote(id === AUTOSAVE_SLOT ? action : slotNote(action, id));
          refreshSlots();
        })
        .catch((error: unknown) => setSaveNote(errorText(error)));
    },
    [refreshSlots],
  );

  useEffect(() => {
    // Посреди симуляции сезон ещё не дошёл до итога: пишется только конечный.
    // Экран только что отметил показанные счета прочитанными: пишется следующее
    // состояние, иначе после загрузки те же письма снова были бы непрочитанными.
    const settling = seenPending.current;
    seenPending.current = false;
    if (!autosaveArmed.current || game.busy !== undefined || settling) {
      return;
    }
    autosaveArmed.current = false;
    writeSlot(AUTOSAVE_SLOT, game, t('notes.autosave'));
  }, [game, writeSlot]);

  const [viewedPlayer, setViewedPlayer] = useState<string | undefined>(undefined);
  const [playerTab, setPlayerTab] = useState<PlayerTab>('overview');
  const openPlayer = useCallback((playerId: string, tab: PlayerTab = 'overview') => {
    setViewedPlayer(playerId);
    setPlayerTab(tab);
  }, []);
  const closePlayer = useCallback(() => setViewedPlayer(undefined), []);

  // Подписи последнего действия живут до следующего шага: новый экран, другой игрок или новый день.
  const clearNotes = useCallback(() => {
    setTransferNote('');
    setYouthNote('');
    setNetworkNote('');
    setDevNote('');
    setFinanceNote('');
  }, []);
  useEffect(clearNotes, [game.season.date, clearNotes]);

  // Переход в другой раздел закрывает экран игрока: он открыт поверх прежнего.
  const openScreen = useCallback((screen: ScreenId, tab?: string) => {
    setViewedPlayer(undefined);
    clearNotes();
    setGame((current) => ({ ...current, screen, tab }));
  }, []);

  const setTab = useCallback((tab: string) => {
    setGame((current) => ({ ...current, tab }));
  }, []);

  const openMenu = useCallback(() => {
    setGame((current) => ({ ...current, phase: 'menu' }));
  }, []);

  // Форма начинается со встроенной лиги: в состоянии может быть брошенная карьера
  // уже другого сезона или лига удалённого пакета.
  const startCreate = useCallback(() => {
    setGame((current) => buildGame(current.seed, 'create'));
  }, []);

  const chooseLeague = useCallback((dataset: LeagueDataset) => {
    setGame((current) =>
      current.phase === 'create' ? buildGame(current.seed, 'create', undefined, undefined, dataset) : current,
    );
  }, []);

  // Клуб фиксируется при старте: управляемый клуб и открытый в интерфейсе — один.
  const beginCareer = useCallback((manager: Partial<Manager>, clubId: ClubId) => {
    setGame((current) => buildGame(current.seed, 'play', clubId, manager, current.dataset));
  }, []);

  const changeStyle = useCallback((style: ManagerStyle) => {
    setGame((current) => ({
      ...current,
      season: setManagerStyle(current.season, style),
    }));
  }, []);

  const changeNumber = useCallback((playerId: string, number: number) => {
    setGame((current) => ({
      ...current,
      season: setShirtNumber(current.season, playerId, number),
    }));
  }, []);

  const readLetter = useCallback((id: string) => {
    setGame((current) => ({
      ...current,
      season: { ...current.season, mail: markRead(current.season.mail, id) },
    }));
  }, []);

  const seeMatches = useCallback((matchIds: readonly string[]) => {
    const before = latest.current.season.mail;
    if (markMatchesRead(before, matchIds) === before) return;
    seenPending.current = true;
    setGame((current) => {
      const mail = markMatchesRead(current.season.mail, matchIds);
      return mail === current.season.mail ? current : { ...current, season: { ...current.season, mail } };
    });
  }, []);

  const readAllMail = useCallback(() => {
    setGame((current) => ({
      ...current,
      season: { ...current.season, mail: markAllRead(current.season.mail) },
    }));
  }, []);

  // Шаг симуляции — по таймеру темпа; каждый шаг меняет сезон или часы, и
  // эффект заводит следующий, пока симуляция не кончится.
  useEffect(() => {
    const busy = game.busy;
    if (busy === undefined) {
      return;
    }
    const id = setTimeout(
      () => {
        setGame((current) => (current.busy === undefined ? current : { ...current, ...stepBusy(current, stops) }));
      },
      busyDelay(busy, tempo),
    );
    return () => clearTimeout(id);
  }, [game.busy, game.season, tempo, stops]);

  /** Запуск симуляции; новая не начинается поверх идущей. */
  const begin = useCallback((make: (current: Game) => Busy, jump = false) => {
    autosaveArmed.current = true;
    setGame((current) =>
      current.busy === undefined
        ? { ...current, stop: undefined, busy: make(current), jumpFrom: jump ? jumpStart(current.season, current.clubId) : undefined }
        : current,
    );
  }, []);

  const continueDay = useCallback(() => {
    if (paced) {
      begin((current) => ({ kind: 'days', fromDay: current.season.date }));
      return;
    }
    autosaveArmed.current = true;
    setGame((current) => {
      const step = continueToStop(current.season, stops);
      return { ...current, season: step.season, stop: step.stop, jumpFrom: undefined };
    });
  }, [paced, begin, stops]);

  const nextRound = useCallback(() => {
    if (paced) {
      begin((current) => {
        const target = playRound(current.season);
        return {
          kind: 'match',
          minute: 0,
          target,
          fixture: simulatedFixture(current.season, target, current.clubId),
        };
      });
      return;
    }
    autosaveArmed.current = true;
    setGame((current) => ({
      ...current,
      season: playRound(current.season),
      stop: undefined,
      jumpFrom: undefined,
    }));
  }, [paced, begin]);

  const toEvent = useCallback(() => {
    if (paced) {
      begin(
        (current) => ({
          kind: 'season',
          fromRound: current.season.nextRound,
        }),
        true,
      );
      return;
    }
    autosaveArmed.current = true;
    setGame((current) => {
      const step = simToEvent(current.season, stops);
      return { ...current, season: step.season, stop: step.stop, jumpFrom: jumpStart(current.season, current.clubId) };
    });
  }, [paced, begin, stops]);

  const newSeason = useCallback(() => {
    if (paced) {
      begin((current) => ({
        kind: 'offseason',
        target: runOffseason(current.season, current.dataset),
      }));
      return;
    }
    autosaveArmed.current = true;
    setGame((current) => ({
      ...current,
      season: runOffseason(current.season, current.dataset),
      stop: undefined,
      jumpFrom: undefined,
    }));
  }, [paced, begin]);

  const skipSim = useCallback(() => {
    setGame((current) => (current.busy === undefined ? current : { ...current, ...skipBusy(current, stops) }));
  }, [stops]);

  const beginLive = useCallback(() => {
    setGame((current) => {
      const live = startLiveRound(current.season);
      return live === undefined ? current : { ...current, live };
    });
  }, []);

  const liveMinutes = useCallback((minutes = 1) => {
    setGame((current) =>
      current.live === undefined ? current : { ...current, live: advanceLive(current.live, minutes) },
    );
  }, []);

  const liveToEnd = useCallback(() => {
    setGame((current) => (current.live === undefined ? current : { ...current, live: finishLive(current.live) }));
  }, []);

  const liveApply = useCallback(() => {
    autosaveArmed.current = true;
    setGame((current) => {
      if (current.live === undefined || !isLiveFinished(current.live)) {
        return current;
      }
      return {
        ...current,
        season: applyLiveRound(current.season, current.live),
        live: undefined,
        stop: undefined,
        jumpFrom: undefined,
        // После финального свистка — итоги матча, как в FC.
        screen: 'postmatch',
        tab: undefined,
      };
    });
  }, []);

  const liveSub = useCallback((slot: number, benchIndex: number) => {
    setGame((current) =>
      current.live === undefined ? current : { ...current, live: liveSubstitute(current.live, slot, benchIndex) },
    );
  }, []);

  const liveShape = useCallback((formation: FormationId) => {
    setGame((current) =>
      current.live === undefined ? current : { ...current, live: liveFormation(current.live, formation) },
    );
  }, []);

  const saveTo = useCallback(
    (id: string) => {
      writeSlot(id, latest.current, t('notes.saved'));
    },
    [writeSlot],
  );

  const loadFrom = useCallback((id: string) => {
    platform()
      .storage.read(id)
      .then((text) => {
        if (text === null) {
          setSaveNote(slotNote(t('notes.slotEmpty'), id));
          return;
        }
        const loaded = parseSave(text);
        setGame((current) => ({
          season: loaded.season,
          clubId: loaded.clubId,
          seed: loaded.seed,
          dataset: loaded.dataset ?? LEGACY_DATASET,
          screen: current.screen,
          tab: current.tab,
          phase: 'play',
          live: loaded.live === undefined ? undefined : restoreLive(loaded.season, loaded.live),
          stop: undefined,
          busy: undefined,
        }));
        setSaveNote(slotNote(t('notes.loaded'), id));
      })
      .catch((error: unknown) => setSaveNote(errorText(error)));
  }, []);

  const continueCareer = useCallback(() => {
    loadFrom(AUTOSAVE_SLOT);
  }, [loadFrom]);

  const removeSlot = useCallback(
    (id: string) => {
      platform()
        .storage.remove(id)
        .then(() => {
          setSaveNote(slotNote(t('notes.removed'), id));
          refreshSlots();
        })
        .catch((error: unknown) => setSaveNote(errorText(error)));
    },
    [refreshSlots],
  );

  // Сброс начинает ту же карьеру заново: тренер и клуб сохраняются.
  const restart = useCallback(() => {
    setGame((current) =>
      buildGame(current.seed, 'play', current.clubId, current.season.career.manager, current.dataset),
    );
  }, []);

  const changeTactics = useCallback((make: (tactics: Tactics, squad: Club['squad']) => Tactics) => {
    setGame((current) => {
      const club = clubOf(current.season, current.clubId);
      if (club === undefined) {
        return current;
      }
      return {
        ...current,
        season: setClubTactics(current.season, club.id, make(club.tactics, club.squad)),
      };
    });
  }, []);

  const putInSlot = useCallback(
    (slot: number, playerId: string) => {
      changeTactics((tactics) => assignToSlot(tactics, slot, playerId));
    },
    [changeTactics],
  );

  const changeFormation = useCallback(
    (formation: FormationId) => {
      changeTactics((tactics, squad) => reshapeTactics(squad, tactics, formation));
    },
    [changeTactics],
  );

  const autoLineup = useCallback(() => {
    setGame((current) => {
      const club = clubOf(current.season, current.clubId);
      return club === undefined
        ? current
        : {
            ...current,
            season: setClubTactics(current.season, club.id, matchdayTactics(current.season, club, club.tactics.formation)),
          };
    });
  }, []);

  const setTrainingFocus = useCallback((focus: TrainingFocusId) => {
    setGame((current) => ({
      ...current,
      season: setClubTrainingFocus(current.season, current.clubId, focus),
    }));
  }, []);

  // Ответ владельца нужен в подписи, поэтому сделка считается до setGame,
  // от текущего состояния из ref: обработчик остаётся чистой заменой состояния.
  const bidFor = useCallback((playerId: string, kind: TransferKind) => {
    const outcome = makeOffer(latest.current.season, playerId, kind);
    setGame((current) => ({ ...current, season: outcome.season }));
    setTransferNote(playerNote(latest.current.season, playerId, verdictText(outcome.verdict)));
  }, []);

  const openTalk = useCallback((playerId: string, kind: TransferKind) => {
    setNegotiation({ playerId, kind });
    setTalkNote('');
  }, []);
  const closeTalk = useCallback(() => setNegotiation(undefined), []);

  const openHaggle = useCallback((offerId: string) => setHaggle({ offerId }), []);
  const closeHaggle = useCallback(() => setHaggle(undefined), []);
  const askBuyer = useCallback(
    (ask: number) => {
      if (haggle === undefined) return;
      const before = latest.current.season;
      const outcome = haggleIncoming(before, haggle.offerId, ask);
      setGame((current) => ({ ...current, season: outcome.season }));
      setHaggle({ offerId: haggle.offerId, reply: outcome.reply });
      if (outcome.reply.kind === 'agreed') setTransferNote(offerNote(before, haggle.offerId, t('notes.offerAccepted')));
    },
    [haggle],
  );

  const openContract = useCallback((playerId: string, kind: ContractTalk['kind']) => {
    setContractTalk({ playerId, kind });
    setContractNote('');
  }, []);
  const closeContract = useCallback(() => setContractTalk(undefined), []);
  const submitContract = useCallback(
    (terms: ContractOffer) => {
      if (contractTalk === undefined) return;
      const run =
        contractTalk.kind === 'renew' ? renewContract : contractTalk.kind === 'pre' ? signPreContract : signFreeAgent;
      const before = latest.current.season;
      const step = run(before, contractTalk.playerId, terms);
      setGame((current) => ({ ...current, season: step.season }));
      setContractNote(sentence(renewalReplyText(step.reply)));
      // Новый игрок — момент, как в FC: панель уступает место объявлению. Продление — нет.
      if (step.reply.kind === 'signed' && contractTalk.kind !== 'renew') {
        const from = before.world.clubs.find((club) => club.squad.some((one) => one.id === contractTalk.playerId));
        setSigning({
          playerId: contractTalk.playerId,
          kind: contractTalk.kind,
          fee: 0,
          terms,
          ...(from === undefined ? {} : { fromClubId: from.id }),
        });
        setContractTalk(undefined);
      }
    },
    [contractTalk],
  );

  const bid = useCallback(
    (fee: number, sellOnPct: number) => {
      if (negotiation === undefined) return;
      const outcome = bidToOwner(latest.current.season, negotiation.playerId, negotiation.kind, fee, sellOnPct);
      setGame((current) => ({ ...current, season: outcome.season }));
      setTalkNote(sentence(talkReplyText(outcome.reply)));
    },
    [negotiation],
  );

  const sign = useCallback(
    (terms: ContractOffer) => {
      if (negotiation === undefined) return;
      const talk = talkFor(latest.current.season, negotiation.playerId);
      if (talk === undefined) return;
      const outcome = offerTerms(latest.current.season, talk.id, terms);
      setGame((current) => ({ ...current, season: outcome.season }));
      setTalkNote(sentence(talkReplyText(outcome.reply)));
      if (outcome.reply.kind === 'signed') {
        setTransferNote(playerNote(outcome.season, negotiation.playerId, talkReplyText(outcome.reply)));
        const deal = [...outcome.season.transfer.deals].reverse().find((one) => one.playerId === negotiation.playerId);
        setSigning({
          playerId: negotiation.playerId,
          kind: negotiation.kind,
          fee: deal?.fee ?? 0,
          terms,
          ...(deal === undefined ? {} : { fromClubId: deal.fromClubId }),
        });
        setNegotiation(undefined);
      }
    },
    [negotiation],
  );

  const cancelNegotiation = useCallback(() => {
    if (negotiation === undefined) return;
    const talk = talkFor(latest.current.season, negotiation.playerId);
    if (talk !== undefined) {
      setGame((current) => ({
        ...current,
        season: cancelTalk(current.season, talk.id),
      }));
    }
    setNegotiation(undefined);
  }, [negotiation]);

  const development = useCallback((action: DevAction) => {
    const outcome = runDevelopment(latest.current.season, action);
    if (outcome.error === undefined) {
      setGame((value) => ({
        ...value,
        season: runDevelopment(value.season, action).season,
      }));
    }
    setDevNote(outcome.error === undefined ? t(`notes.dev.${action.kind}`) : t(`notes.devError.${outcome.error}`));
  }, []);

  const rebalance = useCallback((toWage: number) => {
    const outcome = rebalanceBudget(latest.current.season, toWage);
    if (outcome.error === undefined) {
      setGame((value) => ({
        ...value,
        season: rebalanceBudget(value.season, toWage).season,
      }));
    }
    setFinanceNote(outcome.error === undefined ? t('notes.budgetMoved') : t(`notes.rebalance.${outcome.error}`));
  }, []);

  const network = useCallback((action: NetworkAction) => {
    const current = latest.current;
    const outcome = runNetwork(current.season, current.dataset, action);
    if (outcome.error === undefined) {
      setGame((value) => ({
        ...value,
        season: runNetwork(value.season, value.dataset, action).season,
      }));
    }
    setNetworkNote(
      outcome.error === undefined ? t(`notes.network.${action.kind}`) : t(`notes.networkError.${outcome.error}`),
    );
  }, []);

  const toggleShortlistOf = useCallback((playerId: string) => {
    setGame((current) => ({
      ...current,
      season: toggleShortlist(current.season, playerId),
    }));
  }, []);

  const youth = useCallback((action: YouthAction) => {
    const current = latest.current;
    const outcome = runYouth(current.season, current.dataset, action);
    if (outcome.error === undefined) {
      setGame((value) => ({
        ...value,
        season: runYouth(value.season, value.dataset, action).season,
      }));
    }
    setYouthNote(
      outcome.error === undefined ? t(`notes.youth.${action.kind}`) : t(`notes.youthError.${outcome.error}`),
    );
  }, []);

  const acceptOffer = useCallback((id: string) => {
    // Окно могло закрыться, а покупатель — потратиться: подпись говорит, что вышло.
    const before = latest.current.season;
    const season = acceptIncoming(before, id);
    setGame((current) => ({ ...current, season }));
    const sold = season.transfer.deals.length > before.transfer.deals.length;
    setTransferNote(offerNote(before, id, t(sold ? 'notes.offerAccepted' : 'notes.offerGone')));
  }, []);

  const blockOffers = useCallback((playerId: string, blocked: boolean) => {
    setGame((current) => ({
      ...current,
      season: setOffersBlocked(current.season, playerId, blocked),
    }));
  }, []);

  const listPlayer = useCallback((playerId: string, list: PlayerList, listed: boolean) => {
    setGame((current) => ({
      ...current,
      season: setListed(current.season, playerId, list, listed),
    }));
  }, []);

  const [releasing, setReleasing] = useState<string | undefined>(undefined);
  const openRelease = useCallback((playerId: string) => setReleasing(playerId), []);
  const closeRelease = useCallback(() => setReleasing(undefined), []);
  const releasePlayer = useCallback((playerId: string) => {
    setGame((current) => ({
      ...current,
      season: releaseFromClub(current.season, playerId).season,
    }));
    setReleasing(undefined);
  }, []);

  const rejectOffer = useCallback((id: string) => {
    setGame((current) => ({
      ...current,
      season: rejectIncoming(current.season, id),
    }));
    setTransferNote(offerNote(latest.current.season, id, t('notes.offerRejected')));
  }, []);

  // Клуб предложения нужен и в state, и в подписи, поэтому берётся до setGame.
  const takeJob = useCallback((id: string) => {
    const offer = jobOffer(latest.current.season, id);
    if (offer === undefined) {
      setCareerNote(t('notes.offerGone'));
      return;
    }
    setGame((current) => ({
      ...current,
      clubId: offer.clubId,
      season: acceptJob(current.season, id),
    }));
    const club = latest.current.season.world.clubs.find((item) => item.id === offer.clubId);
    setCareerNote(t('notes.newClub', { club: club?.name ?? offer.clubId }));
  }, []);

  const declineJob = useCallback((id: string) => {
    setGame((current) => ({
      ...current,
      season: rejectJob(current.season, id),
    }));
    setCareerNote(t('notes.offerRejected'));
  }, []);

  const answerRequest = useCallback((id: string, promise: boolean) => {
    setGame((current) => ({
      ...current,
      season: answerPlayerRequest(current.season, id, promise),
    }));
  }, []);

  const openPress = useCallback((id: string) => {
    const conference = latest.current.season.conferences.find((one) => one.id === id);
    if (conference !== undefined) setPress({ conference });
  }, []);
  const closePress = useCallback(() => setPress(undefined), []);
  const answerPress = useCallback(
    (answer: PressAnswer) => {
      if (press === undefined) return;
      const { conference } = press;
      const season = answerConference(latest.current.season, conference.id, answer);
      // Срок мог выйти, пока экран был открыт: тогда отвечать уже некому.
      if (season === latest.current.season) return;
      setGame((current) => ({ ...current, season }));
      setPress({ conference: { ...conference, answers: [...conference.answers, answer] } });
    },
    [press],
  );
  const leavePress = useCallback(() => {
    if (press === undefined) return;
    const season = leaveConference(latest.current.season, press.conference.id);
    setGame((current) => ({ ...current, season }));
    setPress(undefined);
  }, [press]);

  return useMemo(
    () => ({
      ...game,
      openScreen,
      setTab,
      viewedPlayer,
      playerTab,
      openPlayer,
      closePlayer,
      openMenu,
      startCreate,
      chooseLeague,
      beginCareer,
      continueCareer,
      changeStyle,
      changeNumber,
      readLetter,
      readAllMail,
      seeMatches,
      continueDay,
      nextRound,
      toEvent,
      skipSim,
      beginLive,
      liveMinutes,
      liveToEnd,
      liveApply,
      liveSub,
      liveShape,
      newSeason,
      restart,
      putInSlot,
      changeFormation,
      autoLineup,
      setTrainingFocus,
      bidFor,
      acceptOffer,
      rejectOffer,
      blockOffers,
      listPlayer,
      releasing,
      openRelease,
      closeRelease,
      releasePlayer,
      transferNote,
      clearNotes,
      youth,
      youthNote,
      negotiation,
      openTalk,
      closeTalk,
      haggle,
      openHaggle,
      closeHaggle,
      askBuyer,
      contractTalk,
      openContract,
      closeContract,
      submitContract,
      contractNote,
      signing,
      closeSigning,
      bid,
      sign,
      cancelNegotiation,
      talkNote,
      toggleShortlist: toggleShortlistOf,
      network,
      networkNote,
      rebalance,
      financeNote,
      development,
      devNote,
      takeJob,
      declineJob,
      answerRequest,
      press,
      openPress,
      closePress,
      answerPress,
      leavePress,
      careerNote,
      slots,
      saveNote,
      saveTo,
      loadFrom,
      removeSlot,
    }),
    [
      game,
      openScreen,
      setTab,
      viewedPlayer,
      playerTab,
      openPlayer,
      closePlayer,
      openMenu,
      startCreate,
      chooseLeague,
      beginCareer,
      continueCareer,
      changeStyle,
      changeNumber,
      readLetter,
      readAllMail,
      seeMatches,
      continueDay,
      nextRound,
      toEvent,
      skipSim,
      beginLive,
      liveMinutes,
      liveToEnd,
      liveApply,
      liveSub,
      liveShape,
      newSeason,
      restart,
      putInSlot,
      changeFormation,
      autoLineup,
      setTrainingFocus,
      bidFor,
      acceptOffer,
      rejectOffer,
      blockOffers,
      listPlayer,
      releasing,
      openRelease,
      closeRelease,
      releasePlayer,
      transferNote,
      clearNotes,
      youth,
      youthNote,
      negotiation,
      openTalk,
      closeTalk,
      haggle,
      openHaggle,
      closeHaggle,
      askBuyer,
      contractTalk,
      openContract,
      closeContract,
      submitContract,
      contractNote,
      signing,
      closeSigning,
      bid,
      sign,
      cancelNegotiation,
      talkNote,
      toggleShortlistOf,
      network,
      networkNote,
      rebalance,
      financeNote,
      development,
      devNote,
      takeJob,
      declineJob,
      answerRequest,
      press,
      openPress,
      closePress,
      answerPress,
      leavePress,
      careerNote,
      slots,
      saveNote,
      saveTo,
      loadFrom,
      removeSlot,
    ],
  );
}

/** Действие тренера с академией из интерфейса. */
export type YouthAction =
  | {
      readonly kind: 'hire';
      readonly nationality: string;
      readonly experience: number;
      readonly judgement: number;
    }
  | { readonly kind: 'fire'; readonly scoutId: string }
  | {
      readonly kind: 'send';
      readonly scoutId: string;
      readonly nation: string;
      readonly group: ScoutGroup;
      readonly months: MissionMonths;
    }
  | {
      readonly kind: 'sign' | 'release' | 'promote';
      readonly playerId: string;
    };

function runYouth(season: SeasonState, dataset: LeagueDataset, action: YouthAction) {
  switch (action.kind) {
    case 'hire':
      return hireYouthScout(season, dataset, action.nationality, action.experience, action.judgement);
    case 'fire':
      return fireYouthScout(season, action.scoutId);
    case 'send':
      return sendYouthScout(season, dataset, action.scoutId, action.nation, action.group, action.months);
    case 'sign':
      return signYouth(season, action.playerId);
    case 'release':
      return releaseYouth(season, action.playerId);
    case 'promote':
      return promoteYouth(season, action.playerId);
  }
}

export interface PressSession {
  readonly conference: PressConference;
}

export interface Haggling {
  readonly offerId: string;
  readonly reply?: HaggleReply;
}

export interface Negotiation {
  readonly playerId: string;
  readonly kind: TransferKind;
}

/** Действие тренера со скаутами рынка из интерфейса. */
export type NetworkAction =
  | {
      readonly kind: 'hire';
      readonly nationality: string;
      readonly level: number;
    }
  | { readonly kind: 'fire'; readonly scoutId: string }
  | {
      readonly kind: 'assign';
      readonly scoutId: string;
      readonly playerId: string | undefined;
    };

function runNetwork(season: SeasonState, dataset: LeagueDataset, action: NetworkAction) {
  switch (action.kind) {
    case 'hire':
      return hireNetworkScout(season, dataset, action.nationality, action.level);
    case 'fire':
      return fireNetworkScout(season, action.scoutId);
    case 'assign':
      return scoutPlayer(season, action.scoutId, action.playerId);
  }
}

/** Действие тренера с планом развития из интерфейса. */
export type DevAction =
  | {
      readonly kind: 'set';
      readonly playerId: string;
      readonly choice: DevChoice;
    }
  | { readonly kind: 'clear'; readonly playerId: string }
  | {
      readonly kind: 'main';
      readonly playerId: string;
      readonly position: Position;
    };

function runDevelopment(season: SeasonState, action: DevAction) {
  switch (action.kind) {
    case 'set':
      return setDevPlan(season, action.playerId, action.choice);
    case 'clear':
      return clearDevPlan(season, action.playerId);
    case 'main':
      return setMainPosition(season, action.playerId, action.position);
  }
}

/** Объявление о подписании: сделка уже исполнена, карточка показывает её условия. */
export interface Signing {
  readonly playerId: string;
  readonly kind: TransferKind | 'free' | 'pre';
  readonly fee: number;
  readonly terms: ContractOffer;
  /** Клуб, откуда пришёл игрок; у свободного агента нет. */
  readonly fromClubId?: ClubId;
}

/** Переговоры о контракте: продление своего игрока или предконтракт с чужим. */
export interface ContractTalk {
  readonly playerId: string;
  readonly kind: 'renew' | 'pre' | 'free';
}
