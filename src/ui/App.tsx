/** Оболочка приложения: навигация, активный экран, справка по клавишам и настройки. */
import { useCallback, useMemo, useState } from 'react';
import { Hotkeys } from './components/Hotkeys.tsx';
import { Nav } from './components/Nav.tsx';
import { Settings } from './components/Settings.tsx';
import { CalendarScreen } from './screens/CalendarScreen.tsx';
import { CareerScreen } from './screens/CareerScreen.tsx';
import { HubScreen } from './screens/HubScreen.tsx';
import { MatchScreen } from './screens/MatchScreen.tsx';
import { SeasonScreen } from './screens/SeasonScreen.tsx';
import { SquadScreen } from './screens/SquadScreen.tsx';
import { TableScreen } from './screens/TableScreen.tsx';
import { TrainingScreen } from './screens/TrainingScreen.tsx';
import { TransfersScreen } from './screens/TransfersScreen.tsx';
import { uiActions } from './state/actions.ts';
import { useGame } from './state/game.ts';
import { useGamepad } from './state/gamepad.ts';
import { useKeyboard } from './state/keyboard.ts';
import { useSettings } from './state/settings.ts';
import { useClickSound, useMatchSound, withClickSound } from './state/sound.ts';

/** Поверх оболочки открыта не более одной панели. */
type PanelId = 'none' | 'help' | 'settings';

export function App(): React.JSX.Element {
  const game = useGame();
  const settings = useSettings();
  const [panel, setPanel] = useState<PanelId>('none');
  const club = game.season.league.clubs.find((item) => item.id === game.clubId);

  const toggleHelp = useCallback(
    () => setPanel((current) => (current === 'help' ? 'none' : 'help')),
    [],
  );
  const toggleSettings = useCallback(
    () => setPanel((current) => (current === 'settings' ? 'none' : 'settings')),
    [],
  );
  const closePanel = useCallback(() => setPanel('none'), []);
  const actions = useMemo(
    () => uiActions(game, { toggleHelp, toggleSettings, closePanel }),
    [game, toggleHelp, toggleSettings, closePanel],
  );
  const keyActions = useMemo(() => withClickSound(actions, settings.sound), [actions, settings.sound]);
  useKeyboard(keyActions);
  useGamepad(keyActions);
  useClickSound(settings.sound);
  useMatchSound(game, settings.sound);

  return (
    <div className="shell">
      <div className="shell__nav">
        <Nav
          current={game.screen}
          clubName={club?.name ?? ''}
          onOpen={game.openScreen}
          onHelp={toggleHelp}
          onSettings={toggleSettings}
        />
      </div>
      {/* Ключ по разделу: React пересоздаёт область, и переход проигрывается заново. */}
      <main className="shell__main" key={game.screen}>
        {game.screen === 'hub' && <HubScreen game={game} />}
        {game.screen === 'match' && <MatchScreen game={game} />}
        {game.screen === 'table' && <TableScreen game={game} />}
        {game.screen === 'calendar' && <CalendarScreen game={game} />}
        {game.screen === 'squad' && <SquadScreen game={game} />}
        {game.screen === 'training' && <TrainingScreen game={game} />}
        {game.screen === 'transfers' && <TransfersScreen game={game} />}
        {game.screen === 'season' && <SeasonScreen game={game} />}
        {game.screen === 'career' && <CareerScreen game={game} />}
      </main>
      {panel === 'help' && <Hotkeys actions={actions} onClose={closePanel} />}
      {panel === 'settings' && <Settings settings={settings} onClose={closePanel} />}
    </div>
  );
}
