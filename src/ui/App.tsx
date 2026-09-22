/** Оболочка приложения: навигация, активный экран и справка по клавишам. */
import { useCallback, useMemo, useState } from 'react';
import { Hotkeys } from './components/Hotkeys.tsx';
import { Nav } from './components/Nav.tsx';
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

export function App(): React.JSX.Element {
  const game = useGame();
  const [help, setHelp] = useState(false);
  const club = game.season.league.clubs.find((item) => item.id === game.clubId);

  const toggleHelp = useCallback(() => setHelp((open) => !open), []);
  const closeHelp = useCallback(() => setHelp(false), []);
  const actions = useMemo(
    () => uiActions(game, { toggleHelp, closeHelp }),
    [game, toggleHelp, closeHelp],
  );
  useKeyboard(actions);
  useGamepad(actions);

  return (
    <div className="shell">
      <div className="shell__nav">
        <Nav
          current={game.screen}
          clubName={club?.name ?? ''}
          onOpen={game.openScreen}
          onHelp={toggleHelp}
        />
      </div>
      <main className="shell__main">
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
      {help && <Hotkeys actions={actions} onClose={closeHelp} />}
    </div>
  );
}
