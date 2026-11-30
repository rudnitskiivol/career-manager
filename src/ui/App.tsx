/** Оболочка приложения: навигация, активный экран, справка по клавишам и настройки. */
import { useCallback, useMemo, useState } from 'react';
import { unreadCount } from '@core/index';
import { Hotkeys } from './components/Hotkeys.tsx';
import { MoreMenu } from './components/MoreMenu.tsx';
import { Nav } from './components/Nav.tsx';
import { Onboarding } from './components/Onboarding.tsx';
import { Settings } from './components/Settings.tsx';
import { CalendarScreen } from './screens/CalendarScreen.tsx';
import { CareerScreen } from './screens/CareerScreen.tsx';
import { AcademyScreen } from './screens/AcademyScreen.tsx';
import { NegotiationPanel } from './components/NegotiationPanel.tsx';
import { ContractPanel } from './components/ContractPanel.tsx';
import { HubScreen } from './screens/HubScreen.tsx';
import { LiveScreen } from './screens/LiveScreen.tsx';
import { MailScreen } from './screens/MailScreen.tsx';
import { MatchScreen } from './screens/MatchScreen.tsx';
import { MenuScreen } from './screens/MenuScreen.tsx';
import { NewCareerScreen } from './screens/NewCareerScreen.tsx';
import { SeasonScreen } from './screens/SeasonScreen.tsx';
import { SquadScreen } from './screens/SquadScreen.tsx';
import { TableScreen } from './screens/TableScreen.tsx';
import { TrainingScreen } from './screens/TrainingScreen.tsx';
import { TransfersScreen } from './screens/TransfersScreen.tsx';
import { uiActions } from './state/actions.ts';
import type { ScreenId } from './state/game.ts';
import { useGame } from './state/game.ts';
import { useLeagueArt, useLeagues } from './state/leagues.ts';
import { PlayerArtContext } from './components/Identity.tsx';
import { nationFlags } from './flag.ts';
import { LogosContext } from './components/Crest.tsx';
import { useGamepad } from './state/gamepad.ts';
import { useKeyboard } from './state/keyboard.ts';
import { useSettings } from './state/settings.ts';
import {
  useClickSound,
  useLiveSound,
  useMailSound,
  useMatchSound,
  withClickSound,
} from './state/sound.ts';
import { PlayerPanel } from './components/PlayerPanel.tsx';
import { SimStatus } from './components/SimStatus.tsx';
import { PromptBar } from './components/PromptBar.tsx';
import { PauseMenu } from './components/PauseMenu.tsx';
import { useInputMode } from './state/input.ts';
import { useI18n } from './i18n/index.ts';

/** Поверх оболочки открыта не более одной панели. */
type PanelId = 'none' | 'help' | 'settings' | 'more' | 'pause';

export function App(): React.JSX.Element {
  // Язык — подписка всего дерева: смена перерисовывает интерфейс без перезапуска.
  const { locale } = useI18n();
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

  const toggleHelp = useCallback(
    () => setPanel((current) => (current === 'help' ? 'none' : 'help')),
    [],
  );
  const toggleSettings = useCallback(
    () => setPanel((current) => (current === 'settings' ? 'none' : 'settings')),
    [],
  );
  const openPause = useCallback(() => setPanel('pause'), []);
  const toggleMore = useCallback(
    () => setPanel((current) => (current === 'more' ? 'none' : 'more')),
    [],
  );
  const closePlayer = game.closePlayer;
  const closeTalk = game.closeTalk;
  // Esc закрывает и панели, и экран игрока: он тоже открыт поверх раздела.
  const closePanel = useCallback(() => {
    setPanel('none');
    closePlayer();
    closeTalk();
  }, [closePlayer, closeTalk]);
  const playing = game.phase === 'play' && game.live === undefined;
  const busy = game.busy !== undefined;
  const all = useMemo(
    () =>
      uiActions(game, {
        toggleHelp,
        toggleSettings,
        closePanel,
        openPause,
        // Подсказка первого запуска тоже поверх экрана: пауза под ней не открывается.
        panelOpen:
          panel !== 'none' || game.viewedPlayer !== undefined || game.negotiation !== undefined || !settings.onboarded,
      }),
    // Подписи действий собираются на языке интерфейса.
    [game, toggleHelp, toggleSettings, closePanel, openPause, panel, settings.onboarded, locale],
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
  const keyActions = useMemo(
    () => withClickSound(actions, settings.sound),
    [actions, settings.sound],
  );
  const input = useInputMode();
  useKeyboard(keyActions);
  useGamepad(keyActions, input.onPad);
  useClickSound(settings.sound);
  useMatchSound(game, settings.sound);
  useLiveSound(game.live, game.clubId, settings.sound);
  useMailSound(game.stop, game.season.date, settings.sound);

  // Раздел из панели «Ещё» открывается вместе с её закрытием: иначе экран под ней не виден.
  const openFromMore = useCallback(
    (screen: ScreenId) => {
      game.openScreen(screen);
      closePanel();
    },
    [game, closePanel],
  );

  if (game.phase !== 'play') {
    return withLogos(
      <div className="shell shell--plain">
        <main className="shell__main" key={game.phase}>
          {game.phase === 'menu' ? (
            <MenuScreen game={game} onSettings={toggleSettings} />
          ) : (
            <NewCareerScreen game={game} leagues={leagues} />
          )}
        </main>
        {panel === 'help' && <Hotkeys actions={actions} onClose={closePanel} />}
        {panel === 'settings' && <Settings settings={settings} onClose={closePanel} />}
        <PromptBar mode={input.mode} actions={actions} />
      </div>
    );
  }

  // Начатый матч занимает экран целиком: разделы сезона открываются после свистка.
  if (game.live !== undefined) {
    return withLogos(
      <div className="shell shell--plain">
        <main className="shell__main">
          <LiveScreen game={game} live={game.live} />
        </main>
        {panel === 'help' && <Hotkeys actions={actions} onClose={closePanel} />}
        {panel === 'settings' && <Settings settings={settings} onClose={closePanel} />}
        <PromptBar mode={input.mode} actions={actions} />
      </div>
    );
  }

  return withLogos(
    <div className="shell">
      <div className="shell__nav">
        <Nav
          current={game.screen}
          club={club}
          unread={unreadCount(game.season.mail)}
          onOpen={game.openScreen}
          onHelp={toggleHelp}
          onSettings={toggleSettings}
          onMore={toggleMore}
          onPause={openPause}
        />
      </div>
      {/* Ключ по разделу: React пересоздаёт область, и переход проигрывается заново. */}
      <main className="shell__main" key={game.screen}>
        {game.screen === 'hub' && <HubScreen game={game} />}
        {game.screen === 'mail' && <MailScreen game={game} />}
        {game.screen === 'match' && <MatchScreen game={game} />}
        {game.screen === 'table' && <TableScreen game={game} />}
        {game.screen === 'calendar' && <CalendarScreen game={game} />}
        {game.screen === 'squad' && <SquadScreen game={game} />}
        {game.screen === 'training' && <TrainingScreen game={game} />}
        {game.screen === 'transfers' && <TransfersScreen game={game} />}
        {game.screen === 'season' && <SeasonScreen game={game} />}
        {game.screen === 'career' && <CareerScreen game={game} />}
        {game.screen === 'academy' && <AcademyScreen game={game} />}
      </main>
      {panel === 'help' && <Hotkeys actions={actions} onClose={closePanel} />}
      {panel === 'settings' && <Settings settings={settings} onClose={closePanel} />}
      {game.viewedPlayer !== undefined && (
        <PlayerPanel
          season={game.season}
          playerId={game.viewedPlayer}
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
      {panel === 'more' && (
        <MoreMenu
          current={game.screen}
          onOpen={openFromMore}
          onHelp={toggleHelp}
          onSettings={toggleSettings}
          onPause={openPause}
          onClose={closePanel}
        />
      )}
      {game.busy !== undefined && (
        <SimStatus busy={game.busy} season={game.season} onSkip={game.skipSim} />
      )}
      <PromptBar mode={input.mode} actions={actions} />
      {!settings.onboarded && (
        <Onboarding clubName={club?.name ?? ''} onDone={settings.finishOnboarding} />
      )}
    </div>
  );
}
