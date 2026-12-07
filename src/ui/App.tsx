/** Оболочка приложения: навигация, активный экран, справка по клавишам и настройки. */
import { ScoutsScreen } from './screens/ScoutsScreen.tsx';
import { TransferHubScreen } from './screens/TransferHubScreen.tsx';
import { TransferResultsScreen } from './screens/TransferResultsScreen.tsx';
import { TransferSearchScreen } from './screens/TransferSearchScreen.tsx';
import { useCallback, useMemo, useRef, useState } from 'react';
import { unreadCount } from '@core/index';
import { Hotkeys } from './components/Hotkeys.tsx';
import { HintBar, ScreenHeader, SectionHeader, SectionTabs } from './components/Shell.tsx';
import { Onboarding } from './components/Onboarding.tsx';
import { Settings } from './components/Settings.tsx';
import { CalendarScreen } from './screens/CalendarScreen.tsx';
import { CareerScreen } from './screens/CareerScreen.tsx';
import { AcademyScreen } from './screens/AcademyScreen.tsx';
import { NegotiationPanel } from './components/NegotiationPanel.tsx';
import { ContractPanel } from './components/ContractPanel.tsx';
import { CentralScreen } from './screens/CentralScreen.tsx';
import { PreMatchScreen } from './screens/PreMatchScreen.tsx';
import { LiveScreen } from './screens/LiveScreen.tsx';
import { MailScreen } from './screens/MailScreen.tsx';
import { MatchScreen } from './screens/MatchScreen.tsx';
import { MenuScreen } from './screens/MenuScreen.tsx';
import { NewCareerScreen } from './screens/NewCareerScreen.tsx';
import { SeasonScreen } from './screens/SeasonScreen.tsx';
import { SquadHubScreen } from './screens/SquadHubScreen.tsx';
import { TacticsScreen, TeamManagementScreen } from './screens/TeamScreens.tsx';
import { TableScreen } from './screens/TableScreen.tsx';
import { DevelopmentScreen } from './screens/DevelopmentScreen.tsx';
import type { UiAction } from './state/actions.ts';
import { uiActions } from './state/actions.ts';
import { isSection, SECTION_OF } from './state/game.ts';
import type { GameApi } from './state/game.ts';
import { useGame } from './state/game.ts';
import { flatten, freshLayers, useLayers } from './state/layers.ts';
import { SquadSection } from './screens/SquadSection.tsx';
import { TransfersSection } from './screens/TransfersSection.tsx';
import { AcademySection } from './screens/AcademySection.tsx';
import { OfficeSection } from './screens/OfficeSection.tsx';
import { useLeagueArt, useLeagues } from './state/leagues.ts';
import { PlayerArtContext } from './components/Identity.tsx';
import { nationFlags } from './flag.ts';
import { LogosContext } from './components/Crest.tsx';
import { useGamepad } from './state/gamepad.ts';
import { useKeyboard } from './state/keyboard.ts';
import { useSettings } from './state/settings.ts';
import { useClickSound, useLiveSound, useMailSound, useMatchSound, withClickSound } from './state/sound.ts';
import { PlayerPanel } from './components/PlayerPanel.tsx';
import { SimStatus } from './components/SimStatus.tsx';
import { PauseMenu } from './components/PauseMenu.tsx';
import { useInputMode } from './state/input.ts';
import { useI18n } from './i18n/index.ts';

/** Поверх оболочки открыта не более одной панели. */
type PanelId = 'none' | 'help' | 'settings' | 'pause';

/**
 * Экран второго уровня, ещё не переделанный под FC: старое содержимое под
 * новой шапкой «Раздел · Экран».
 */
function LegacyScreen({
  game,
  children,
}: {
  readonly game: GameApi;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  return (
    <>
      <ScreenHeader screen={game.screen} onSection={() => game.openScreen(SECTION_OF[game.screen])} plain />
      <div className="legacy">{children}</div>
    </>
  );
}

/** Экран раздела или второго уровня по id. */
function Screen({ game }: { readonly game: GameApi }): React.JSX.Element {
  switch (game.screen) {
    case 'hub':
      return <CentralScreen game={game} />;
    case 'inbox':
      return (
        <LegacyScreen game={game}>
          <MailScreen game={game} />
        </LegacyScreen>
      );
    case 'squad':
      return <SquadSection game={game} />;
    case 'transfers':
      return <TransfersSection game={game} />;
    case 'academy':
      return <AcademySection game={game} />;
    case 'office':
      return <OfficeSection game={game} />;
    case 'prematch':
      return <PreMatchScreen game={game} />;
    case 'postmatch':
      return (
        <LegacyScreen game={game}>
          <MatchScreen game={game} />
        </LegacyScreen>
      );
    case 'squadHub':
      return <SquadHubScreen game={game} />;
    case 'teamManagement':
      return <TeamManagementScreen game={game} />;
    case 'tactics':
      return <TacticsScreen game={game} />;
    case 'development':
      return <DevelopmentScreen game={game} />;
    case 'search':
      return <TransferSearchScreen game={game} />;
    case 'results':
      return <TransferResultsScreen game={game} />;
    case 'transferHub':
      return <TransferHubScreen game={game} />;
    case 'scouts':
      return <ScoutsScreen game={game} />;
    case 'youthSquad':
    case 'youthScouts':
      return (
        <LegacyScreen game={game}>
          <AcademyScreen game={game} />
        </LegacyScreen>
      );
    case 'objectives':
    case 'finances':
    case 'career':
      return (
        <LegacyScreen game={game}>
          <CareerScreen game={game} />
        </LegacyScreen>
      );
    case 'standings':
    case 'tournaments':
      return (
        <LegacyScreen game={game}>
          <TableScreen game={game} />
        </LegacyScreen>
      );
    case 'calendar':
      return (
        <LegacyScreen game={game}>
          <CalendarScreen game={game} />
        </LegacyScreen>
      );
    case 'summary':
      return (
        <LegacyScreen game={game}>
          <SeasonScreen game={game} />
        </LegacyScreen>
      );
  }
}

export function App(): React.JSX.Element {
  // Язык — подписка всего дерева: смена перерисовывает интерфейс без перезапуска.
  const { locale, t } = useI18n();
  const settings = useSettings();
  const game = useGame(settings.tempo);
  const leagues = useLeagues();
  const art = useLeagueArt(game.season.world.id, leagues.packs);
  const countries = game.season.world.countries;
  // Названия наций встроенного мира зависят от языка.
  const flags = useMemo(() => nationFlags(game.dataset, { countries }), [game.dataset, countries, locale]);
  const playerArt = useMemo(() => ({ flags, photos: art.photos }), [flags, art.photos]);
  const withLogos = (shell: React.JSX.Element) => (
    <LogosContext.Provider value={art.logos}>
      <PlayerArtContext.Provider value={playerArt}>{shell}</PlayerArtContext.Provider>
    </LogosContext.Provider>
  );
  const [panel, setPanel] = useState<PanelId>('none');
  const club = game.season.world.clubs.find((item) => item.id === game.clubId);

  const toggleHelp = useCallback(() => setPanel((current) => (current === 'help' ? 'none' : 'help')), []);
  const toggleSettings = useCallback(() => setPanel((current) => (current === 'settings' ? 'none' : 'settings')), []);
  const openPause = useCallback(() => setPanel('pause'), []);
  const closePlayer = game.closePlayer;
  const closeTalk = game.closeTalk;
  const closeContract = game.closeContract;
  // Esc закрывает и панели, и экран игрока: он тоже открыт поверх раздела.
  const closePanel = useCallback(() => {
    setPanel('none');
    closePlayer();
    closeTalk();
    closeContract();
  }, [closePlayer, closeTalk, closeContract]);
  // Подсказка первого запуска тоже поверх экрана: пауза под ней не открывается.
  const panelOpen =
    panel !== 'none' ||
    game.viewedPlayer !== undefined ||
    game.negotiation !== undefined ||
    game.contractTalk !== undefined ||
    (game.phase === 'play' && !settings.onboarded);
  const playing = game.phase === 'play' && game.live === undefined;
  const busy = game.busy !== undefined;
  const all = useMemo(
    () =>
      uiActions(game, {
        toggleHelp,
        toggleSettings,
        closePanel,
        openPause,
        panelOpen,
      }),
    // Подписи действий собираются на языке интерфейса.
    [game, toggleHelp, toggleSettings, closePanel, openPause, panelOpen, locale],
  );
  // Вне игры и по ходу матча остаются только панели: тур сезона считается один раз.
  // Пока идёт симуляция, слушается только «Пропустить».
  const actions = useMemo(
    () =>
      busy
        ? all.filter((action) => action.id === 'sim:skip')
        : playing
          ? all
          : all.filter((action) => action.id.startsWith('ui:')),
    [all, playing, busy],
  );
  // Кнопки экранов — слоями поверх общих: верхний слой перекрывает те же кнопки.
  const layers = useLayers();
  const shown = useMemo(
    () => (busy ? actions : [...flatten(layers, panelOpen), ...actions]),
    [busy, layers, panelOpen, actions],
  );
  // Справка перечисляет и кнопки экрана под ней: сама она слоя не открывает.
  const listed = useMemo(() => (busy ? actions : [...flatten(layers, false), ...actions]), [busy, layers, actions]);
  const latest = useRef({ actions, busy, panelOpen, sound: settings.sound });
  latest.current = { actions, busy, panelOpen, sound: settings.sound };
  const pressable = useCallback((): readonly UiAction[] => {
    const now = latest.current;
    return withClickSound(
      now.busy ? now.actions : [...flatten(freshLayers(), now.panelOpen), ...now.actions],
      now.sound,
    );
  }, []);
  const input = useInputMode();
  useKeyboard(pressable);
  useGamepad(pressable, input.onPad);
  useClickSound(settings.sound);
  useMatchSound(game, settings.sound);
  useLiveSound(game.live, game.clubId, settings.sound);
  useMailSound(game.stop, game.season.date, settings.sound);

  if (game.phase !== 'play') {
    return withLogos(
      <div className="app app--plain">
        <main className="app__main" key={game.phase}>
          {game.phase === 'menu' ? (
            <MenuScreen game={game} onSettings={toggleSettings} />
          ) : (
            <NewCareerScreen game={game} leagues={leagues} />
          )}
        </main>
        {panel === 'help' && <Hotkeys actions={listed} onClose={closePanel} />}
        {panel === 'settings' && <Settings settings={settings} onClose={closePanel} />}
        <HintBar mode={input.mode} actions={shown} />
      </div>,
    );
  }

  // Начатый матч занимает экран целиком: разделы сезона открываются после свистка.
  if (game.live !== undefined) {
    return withLogos(
      <div className="app app--plain">
        <main className="app__main">
          <LiveScreen game={game} live={game.live} />
        </main>
        {panel === 'help' && <Hotkeys actions={listed} onClose={closePanel} />}
        {panel === 'settings' && <Settings settings={settings} onClose={closePanel} />}
        <HintBar mode={input.mode} actions={shown} />
      </div>,
    );
  }

  const unread = unreadCount(game.season.mail);
  return withLogos(
    <div className="app">
      {isSection(game.screen) && game.screen !== 'inbox' && <SectionHeader game={game} unread={unread} club={club} />}
      {/* Ключ по экрану: React пересоздаёт область, и переход проигрывается заново. */}
      <main className="app__main" key={game.screen}>
        <Screen game={game} />
      </main>
      <div className="dock">
        <SectionTabs current={SECTION_OF[game.screen]} unread={unread} onOpen={game.openScreen} />
      </div>
      {panel === 'help' && <Hotkeys actions={listed} onClose={closePanel} />}
      {panel === 'settings' && <Settings settings={settings} onClose={closePanel} />}
      {game.viewedPlayer !== undefined && (
        <PlayerPanel
          season={game.season}
          playerId={game.viewedPlayer}
          tab={game.playerTab}
          onOpen={game.openPlayer}
          onNumber={(number) => game.changeNumber(game.viewedPlayer as string, number)}
          onDevelopment={game.development}
          onRenew={() => game.openContract(game.viewedPlayer as string, 'renew')}
          devNote={game.devNote}
          onClose={game.closePlayer}
        />
      )}
      {game.negotiation !== undefined && <NegotiationPanel game={game} />}
      {game.contractTalk !== undefined && <ContractPanel game={game} />}
      {panel === 'pause' && (
        <PauseMenu game={game} onSettings={toggleSettings} onHelp={toggleHelp} onClose={closePanel} />
      )}
      {game.busy !== undefined && <SimStatus busy={game.busy} season={game.season} onSkip={game.skipSim} />}
      <HintBar
        mode={input.mode}
        actions={shown}
        aside={
          game.screen === 'hub' && unread > 0 ? (
            <>
              {t('shell.mail')} <b>{unread}</b>
            </>
          ) : undefined
        }
      />
      {!settings.onboarded && <Onboarding clubName={club?.name ?? ''} onDone={settings.finishOnboarding} />}
    </div>,
  );
}
